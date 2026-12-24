// 로그인 화면: 어디로 돌아가는지 보여 주고, 등록된 주소로만 돌아갈 수 있어야 한다
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fakeCheckmate = require('../helpers/fake-checkmate');
const serverApp = require('../helpers/server-app');

let cm, app;
before(async () => {
  cm = await fakeCheckmate.start();
  app = await serverApp.start(cm);
});
after(async () => {
  await app.close();
  await cm.close();
});

const open = async (redirect, name) => {
  const c = await app.register(redirect, name);
  const r = await fetch(app.authorizeUrl(c.client_id, redirect, app.pkce().challenge));
  const csp = r.headers.get('content-security-policy') || '';
  return { html: await r.text(), formAction: ((csp.match(/form-action ([^;]*)/) || [])[1] || '').split(' ').filter(Boolean) };
};

test('form-action 은 내 주소와 등록된 주소 하나만', async () => {
  assert.deepEqual((await open('https://chatgpt.com/connector/cb?x=1')).formAction, ["'self'", 'https://chatgpt.com']);
  assert.deepEqual((await open('http://localhost:33418/cb')).formAction, ["'self'", 'http://localhost:33418']);
});

test('보안 규칙을 넓히려는 이상한 주소는 등록이 안 된다', async () => {
  for (const u of ['https://*.com/cb', 'https://a;form-action/cb', 'https://a,b.com/cb', "https://a'b.com/cb", 'http://evil.example/cb', 'javascript:alert(1)', 'https://user:pw@chatgpt.com/cb']) {
    assert.equal((await app.register(u)).status, 400, u);
  }
});

test('등록 안 된 주소로는 화면도 안 뜬다', async () => {
  const c = await app.register('https://chatgpt.com/cb');
  const r = await fetch(app.authorizeUrl(c.client_id, 'https://evil.example/cb', app.pkce().challenge));
  assert.equal(r.status, 400);
});

test('연결될 사이트 주소를 보여 주고, 앱 이름은 스스로 적은 것이라고 알린다', async () => {
  const { html } = await open('https://evil.example/cb', 'ChatGPT <b>공식</b>');
  assert.match(html, /class="site">evil\.example</);
  assert.match(html, /스스로 적은 이름/);
  assert.doesNotMatch(html, /<b>공식<\/b>/);
});

test('할 일을 지우고 고칠 수 있다고 적혀 있다', async () => {
  const { html } = await open('https://chatgpt.com/cb');
  assert.match(html, /지우기/);
  assert.match(html, /고치기/);
});
