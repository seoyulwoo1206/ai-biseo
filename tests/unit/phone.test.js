// 폰 두뇌: 가짜 체크메이트에 진짜로 로그인해서, 가짜 Claude 가 도구를 부르게 해 본다
'use strict';
const { test, before, after, afterEach, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fakeCheckmate = require('../helpers/fake-checkmate');
const fakeClaude = require('../helpers/fake-claude');
const phone = require('../helpers/phone');

let cm, claude, user, p, plan = [], broken = false;
const localDay = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
before(async () => {
  cm = await fakeCheckmate.start();
  // 처음엔 plan 의 도구를 부르고, 결과를 받으면 말로 대답한다
  claude = await fakeClaude.start((b) => {
    const last = b.messages[b.messages.length - 1];
    const isResult = Array.isArray(last.content) && last.content[0].type === 'tool_result';
    if (isResult && broken) return null;
    return isResult || !plan.length ? [{ type: 'text', text: '대답' }] : plan.map((t, i) => ({ type: 'tool_use', id: 'tu' + i, ...t }));
  });
});
after(async () => { await claude.close(); await cm.close(); });
beforeEach(() => {
  user = cm.addUser('u@example.test', 'pw');
  cm.db.todos = [{ id: 't1', user_id: user.id, title: '영어 단어', done: false, date: localDay(), remind_at: null, goal_id: null, memo: null, position: 1 }];
  claude.calls.length = 0;
  plan = [];
  broken = false;
});
afterEach(() => p && p.stop());
const lastResult = () => { const m = claude.calls[claude.calls.length - 1].messages; return m[m.length - 1].content[0]; };
const withAI = async (native) => {
  p = phone.start({ checkmateUrl: cm.url, claudeUrl: claude.url, native, config: { ai: { provider: 'claude' } } });
  assert.equal((await p.login('u@example.test', 'pw')).ok, true);
};

test('지우라고 안 했으면 AI 가 지우려 해도 안 지운다 (로그인된 상태)', async () => {
  await withAI();
  plan = [{ name: 'update_todo', input: { id: 't1', action: 'delete' } }];
  await p.ai.answer('영어 단어 끝났어');
  assert.equal(lastResult().is_error, true);
  assert.match(String(lastResult().content), /지우라고 하지 않았어/); // 로그인 오류가 아니라 보호 때문에 막혀야 한다
  assert.equal(cm.db.todos.length, 1);
});
test('지우라고 하면 진짜로 지워진다 (위 시험이 로그인 문제로 통과한 게 아니다)', async () => {
  await withAI();
  plan = [{ name: 'update_todo', input: { id: 't1', action: 'delete' } }];
  await p.ai.answer('영어 단어 할 일 지워줘');
  assert.equal(cm.db.todos.length, 0);
});
test('AI 가 알람을 맞춘 뒤 끊겨도 같은 부탁을 두 번 하지 않는다', async () => {
  await withAI();
  plan = [{ name: 'add_reminder', input: { what: '학원', at: '23:59' } }];
  broken = true; // 도구 결과를 보낸 뒤부터 Claude 가 고장
  const r = await p.ai.answer('오늘 밤 11시 59분에 학원 알려줘');
  assert.equal(p.config().alarms.length, 1);
  assert.match(r.text, /여기까지/);
});

const noAI = (native, config = {}) => (p = phone.start({ native, config }));
test('확실하지 않으면 알람도 할 일도 안 만들고 물어본다', async () => {
  noAI();
  for (const s of ['매일 7시에 깨워줘', '시험 3시간 전에 알려줘']) assert.match((await p.ai.answer(s)).text, /(못 해|몇 시)/, s);
  assert.equal((p.config().alarms || []).length, 0);
});
test('"7시 거"는 7시 것만 끄고, 폰에 맡긴 알람도 그것만 뺀다', async () => {
  const cancelled = [];
  const at = (h) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d.getTime(); };
  noAI({ cancelAlarm: (id) => cancelled.push(id), scheduleAlarm() {} }, { alarms: [{ id: 'a', at: at(7), what: '', kind: 'alarm' }, { id: 'b', at: at(9), what: '', kind: 'alarm' }] });
  assert.equal((await p.ai.answer('알람 꺼줘')).text, '어느 걸 끌까?');
  assert.equal(p.config().alarms.length, 2);
  await p.ai.answer('알람 7시 거 꺼줘');
  assert.deepEqual(p.config().alarms.map((a) => a.id), ['b']);
  assert.deepEqual(cancelled, ['a']);
  await p.ai.answer('알람 다 꺼줘');
  assert.deepEqual(p.config().alarms, []);
});

test('정확한 알람이 꺼져 있으면 왜 필요한지 알리고 설정 화면을 연다', async () => {
  let opened = 0;
  noAI({ canExactAlarm: () => false, openExactAlarmSettings: () => opened++, scheduleAlarm() {}, cancelAlarm() {} });
  const r = await p.ai.answer('내일 아침 7시에 깨워줘');
  assert.match(r.sub, /늦게 울릴 수 있어/);
  const b = r.buttons.find((x) => x.label === '설정 열기');
  assert.equal(opened, 0); // 알리기 전에 멋대로 열지 않는다
  p.ai.assistantFor('ask').ask.link(b.url);
  assert.equal(opened, 1);
  const card = p.cards.find((c) => /늦게 울릴/.test(c.title || ''));
  assert.match(card.sub, /알람 및 리마인더/);
});
test('정확한 알람이 켜져 있거나 아이폰이면 아무 말도 안 한다', async () => {
  noAI({ canExactAlarm: () => true, scheduleAlarm() {}, cancelAlarm() {} });
  assert.equal((await p.ai.answer('내일 아침 7시에 깨워줘')).buttons, undefined);
  p.stop();
  noAI(null);
  assert.equal((await p.ai.answer('내일 아침 7시에 깨워줘')).buttons, undefined);
});
test('앱을 켜면 남은 알람을 폰에 다시 맡긴다', async () => {
  const given = [];
  noAI({ scheduleAlarm: (id, at) => given.push(id) }, { alarms: [{ id: 'old', at: Date.now() - 3600e3, what: '', kind: 'alarm' }, { id: 'next', at: Date.now() + 3600e3, what: '', kind: 'alarm' }] });
  p.ai.start();
  assert.deepEqual(given, ['next']);
  assert.deepEqual(p.config().alarms.map((a) => a.id), ['next']);
});
