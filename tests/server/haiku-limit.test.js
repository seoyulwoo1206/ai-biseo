// 공용 Haiku: 승인·하루 횟수·크기 한도는 서버가 지킨다 (앱을 고쳐도 못 넘는다)
'use strict';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
process.env.AIBISEO_AI_DAILY = '3';
process.env.ANTHROPIC_API_KEY = 'fake-key-for-tests';
const fakeCheckmate = require('../helpers/fake-checkmate');
const fakeClaude = require('../helpers/fake-claude');
const serverApp = require('../helpers/server-app');

let cm, claude, app, n = 0, me;
before(async () => {
  cm = await fakeCheckmate.start();
  claude = await fakeClaude.start();
  process.env.ANTHROPIC_BASE_URL = claude.url;
  app = await serverApp.start(cm);
});
after(async () => {
  await app.close();
  await claude.close();
  await cm.close();
});
const person = (status) => {
  const email = `p${++n}@example.test`;
  const u = cm.addUser(email, 'x');
  if (status) cm.db.access.push({ user_id: u.id, email, status });
  return { u, token: cm.signIn(email).access_token };
};
beforeEach(() => {
  me = person('approved');
  claude.calls.length = 0;
  cm.opt.noUsageFunction = false;
});
const ask = async (body, token = me.token) => {
  const r = await fetch(`${app.base}/api/ai`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ op: 'ask', ...body }) });
  return { status: r.status, ...(await r.json()) };
};

test('승인 안 된 사람은 Claude 를 못 부른다', async () => {
  for (const s of [null, 'pending', 'denied']) assert.equal((await ask({ question: '안녕' }, person(s).token)).code, 'NOT_APPROVED');
  assert.equal((await ask({ question: '안녕' }, 'bogus')).status, 401);
  assert.equal(claude.calls.length, 0);
});

test('하루 한도를 넘으면 막고, 다른 사람은 그대로 쓴다', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await ask({ question: '안녕' })).status, 200);
  const r = await ask({ question: '안녕' });
  assert.equal(r.status, 429);
  assert.equal(r.code, 'DAILY_LIMIT');
  assert.equal(claude.calls.length, 3);
  assert.equal((await ask({ question: '안녕' }, person('approved').token)).status, 200);
});

test('관리자도 하루 한도가 있다', async () => {
  const a = person(null);
  cm.db.admins.add(a.u.email);
  for (let i = 0; i < 3; i++) assert.equal((await ask({ question: '안녕' }, a.token)).status, 200);
  assert.equal((await ask({ question: '안녕' }, a.token)).code, 'DAILY_LIMIT');
});

test('앱을 고쳐 수다·도구 결과인 척하거나 한도를 적어 보내도 똑같이 센다', async () => {
  const cont = { messages: [{ role: 'user', content: '안녕' }, { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'get_today', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: '{}' }] }] };
  assert.equal((await ask({ chat: true, question: '안녕' })).status, 200);
  assert.equal((await ask(cont)).status, 200);
  assert.equal((await ask({ question: '안녕', p_limit: 9999, daily: 9999 })).status, 200);
  assert.equal((await ask({ ...cont, p_limit: 9999 })).code, 'DAILY_LIMIT');
});

test('다음 날이 되면 다시 쓸 수 있다', async () => {
  cm.db.usage.set(me.u.id, { day: '2020-01-01', count: 3 });
  assert.equal((await ask({ question: '안녕' })).status, 200);
});

test('횟수를 셀 수 없으면 통과시키지 않는다', async () => {
  cm.opt.noUsageFunction = true;
  assert.equal((await ask({ question: '안녕' })).status, 503);
  assert.equal(claude.calls.length, 0);
});

test('너무 큰 요청은 세기 전에 막는다', async () => {
  const big = 'a'.repeat(100001);
  const img = (len) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'a'.repeat(len) } });
  const msg = (...content) => ({ messages: [{ role: 'user', content }] });
  const cases = [
    { question: big },
    { question: 'x', system: big },
    { question: 'x', history: [{ role: 'user', text: big }] },
    { messages: [{ role: 'user', content: big }] },
    msg({ type: 'text', text: big }),
    msg({ type: 'tool_result', tool_use_id: 'a', content: big }),
    msg(img(10), img(10)),
    msg(img(4 * 1024 * 1024 + 1)),
    { question: 'x', junk: 'a'.repeat(400001) },
  ];
  for (const [i, c] of cases.entries()) assert.equal((await ask(c)).status, 413, `case ${i}`);
  assert.equal(claude.calls.length, 0);
  assert.equal(cm.db.usage.has(me.u.id), false);
});

test('인터넷 주소나 문서를 끼워 넣어 크기를 속일 수 없다', async () => {
  for (const b of [
    { type: 'image', source: { type: 'url', url: 'https://example.test/huge.png' } },
    { type: 'document', source: { type: 'url', url: 'https://example.test/huge.pdf' } },
    { type: 'tool_result', tool_use_id: 'a', content: [{ type: 'document', source: { type: 'url', url: 'https://example.test/x' } }] },
  ]) assert.equal((await ask({ messages: [{ role: 'user', content: [b] }] })).status, 400);
  assert.equal(claude.calls.length, 0);
});

test('평소 크기의 질문·사진·도구 결과는 그대로 간다', async () => {
  const r = await ask({ question: '이 사진 뭐야', image: { mime: 'image/png', data: 'a'.repeat(3 * 1024 * 1024) }, system: '가'.repeat(8000) });
  assert.equal(r.text, '가짜 대답', JSON.stringify(r));
  assert.equal(claude.calls[0].model, 'claude-haiku-5-5');
});

test('질문 내용은 체크메이트에 저장하지 않는다', async () => {
  cm.log.length = 0;
  await ask({ question: '비밀-질문-내용', history: [{ role: 'user', text: '비밀-지난-말' }] });
  assert.doesNotMatch(JSON.stringify(cm.log), /비밀/);
  assert.deepEqual(Object.keys(cm.db.usage.get(me.u.id)).sort(), ['count', 'day']);
});

test('SQL: 표는 사용자가 못 만지고, 함수는 로그인한 사람만 부른다', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'mobile', 'server', 'ai_usage.sql'), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.aibiseo_ai_usage from public, anon, authenticated/);
  assert.doesNotMatch(sql, /grant (select|insert|update|delete|all)/i);
  assert.doesNotMatch(sql, /create policy/i);
  assert.match(sql, /security definer set search_path = ''/);
  assert.doesNotMatch(sql, /question|content|prompt/i);
});
