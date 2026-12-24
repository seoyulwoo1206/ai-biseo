// "원격 연결 끊고 새로 만들기"를 누르면 옛 연결은 전부 거절돼야 한다 (가짜 체크메이트로만)
'use strict';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fakeCheckmate = require('../helpers/fake-checkmate');
const serverApp = require('../helpers/server-app');

const EMAIL = 'user@example.test';
const PASS = 'test-pass';
let cm, app, user;

// PC 에서 버튼을 누른 것과 같다 (lib/remote.js resetChannel → 다시 듣기)
const reset = () => (app.pc.channel = user.meta.aibiseo_channel = crypto.randomBytes(16).toString('hex'));

before(async () => {
  cm = await fakeCheckmate.start();
  app = await serverApp.start(cm);
});
after(async () => {
  await app.close();
  await cm.close();
});
beforeEach(() => {
  user = cm.addUser(EMAIL, PASS);
  reset();
  app.pc.calls.length = 0;
  cm.db.todos = [{ id: 't1', user_id: user.id, title: '영어 단어', done: false, date: cm.today(), remind_at: null, goal_id: null }];
});

test('연결하면 PC 부탁과 할 일 보기가 된다', async () => {
  const t = await app.connect(EMAIL, PASS);
  assert.equal((await app.mcp(t.access_token, 'show_message', { title: '안녕' })).isError, false);
  assert.deepEqual(app.pc.calls.map((c) => c.name), ['show_message']);
  app.pc.channel = null; // PC 꺼짐
  assert.match((await app.mcp(t.access_token, 'get_today')).text, /영어 단어/);
});

test('새로 만들면 옛 연결의 PC 부탁이 거절된다', async () => {
  const t = await app.connect(EMAIL, PASS);
  reset();
  const r = await app.mcp(t.access_token, 'show_message', { title: '몰래' });
  assert.equal(r.status, 401);
  assert.deepEqual(app.pc.calls, []);
});

test('새로 만들면 옛 연결은 할 일을 못 보고 못 고친다', async () => {
  const t = await app.connect(EMAIL, PASS);
  reset();
  const before = JSON.stringify(cm.db.todos);
  for (const [name, args] of [['get_today', {}], ['add_todo', { title: '몰래 추가' }], ['update_todo', { id: 't1', action: 'delete' }]]) {
    const r = await app.mcp(t.access_token, name, args);
    assert.equal(r.status, 401, name);
    assert.doesNotMatch(JSON.stringify(r.body), /영어 단어/, name);
  }
  assert.equal(JSON.stringify(cm.db.todos), before);
});

test('새로 만들면 옛 연결은 토큰을 새로 못 받는다', async () => {
  const t = await app.connect(EMAIL, PASS);
  reset();
  const r = await app.token({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'invalid_grant');
  assert.equal(r.body.access_token, undefined);
});

test('로그인 화면만 지나고 새로 만들면 그 코드로 받은 토큰도 거절된다', async () => {
  const l = await app.login(EMAIL, PASS);
  reset();
  const t = (await app.token({ ...l.form, code: l.code })).body;
  assert.equal((await app.mcp(t.access_token || 'none', 'get_today')).status, 401);
});

test('옛 연결을 거절해도 체크메이트 앱 로그인은 그대로다', async () => {
  const phone = cm.signIn(EMAIL);
  const t = await app.connect(EMAIL, PASS);
  reset();
  await app.mcp(t.access_token, 'get_today');
  await app.token({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
  assert.equal(cm.alive(phone), true);
});

test('새로 만든 뒤 다시 연결하면 되고, 토큰도 새로 받을 수 있다', async () => {
  await app.connect(EMAIL, PASS);
  reset();
  const t = await app.connect(EMAIL, PASS);
  const r = await app.token({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
  assert.equal(r.status, 200);
  assert.equal((await app.mcp(r.body.access_token, 'show_message', { title: '다시' })).isError, false);
});

test('PC 를 한 번도 안 켠 계정도, 나중에 PC 를 켰을 때 연결이 안 끊긴다', async () => {
  delete user.meta.aibiseo_channel;
  const t = await app.connect(EMAIL, PASS);
  // PC(lib/remote.js ensureChannel)는 이미 있는 이름이 32자리 16진수면 그대로 쓴다
  assert.match(user.meta.aibiseo_channel || '', /^[0-9a-f]{32}$/);
  app.pc.channel = user.meta.aibiseo_channel;
  assert.equal((await app.mcp(t.access_token, 'show_message', { title: '안녕' })).isError, false);
});

test('체크메이트가 잠깐 아프면 통과시키지 않고, 다시 로그인하라고도 하지 않는다', async () => {
  const t = await app.connect(EMAIL, PASS);
  cm.opt.userStatus = 503;
  try {
    assert.equal((await app.mcp(t.access_token, 'get_today')).status, 503);
  } finally {
    cm.opt.userStatus = 0;
  }
});
