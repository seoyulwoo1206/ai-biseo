// @standalone
// 진짜 크로뮴 창으로 로그인 → 등록된 다른 사이트로 돌아가는지 (크롬은 form-action 을 돌아가는 주소에도 따진다)
'use strict';
const http = require('node:http');
const { BrowserWindow } = require('electron');
const fakeCheckmate = require('../../helpers/fake-checkmate');
const serverApp = require('../../helpers/server-app');

module.exports = async ({ check, assert, until }) => {
  const cm = await fakeCheckmate.start();
  cm.addUser('user@example.test', 'test-pass');
  const server = await serverApp.start(cm);
  const site = http.createServer((req, res) => res.end('back'));
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const back = `http://localhost:${site.address().port}/cb`; // 로그인 서버(127.0.0.1)와 다른 주소

  const c = await server.register(back);
  const w = new BrowserWindow({ show: false });
  await w.loadURL(server.authorizeUrl(c.client_id, back, server.pkce().challenge));
  await w.webContents.executeJavaScript("document.getElementById('e').value='user@example.test'; document.getElementById('p').value='test-pass'; document.querySelector('button').click(); true");
  await until(() => w.webContents.getURL().startsWith(back), 5000);
  await check('로그인하면 등록된 사이트로 코드와 함께 돌아간다', () => assert.match(w.webContents.getURL(), /^http:\/\/localhost:\d+\/cb\?code=.+&state=s1$/));
  w.destroy();
  site.close();
  await server.close();
  await cm.close();
};
