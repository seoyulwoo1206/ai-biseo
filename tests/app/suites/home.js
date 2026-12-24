// 집 모드: 들어가기·나오기·한동안 안 쓰면 들어가기
const st = async () => ({ visible: win.isVisible(), homeIn, state: await js('document.getElementById("stage").dataset.home') });
const isIn = () => until(() => homeIn && !win.isVisible(), 9000);
const isOut = () => until(async () => !homeIn && win.isVisible() && (await js('document.getElementById("stage").dataset.home')) === 'out', 9000);
await T.close();
await wait(2500);
await check('단축키가 등록돼 있다', () => assert.ok(T.shortcuts.has(HOME_KEY)));
await check('누르면 집에 들어가고 창이 숨는다', async () => {
  T.shortcuts.get(HOME_KEY)();
  assert.ok(await isIn(), JSON.stringify(await st()));
});
await check('또 누르면 나온다', async () => {
  T.shortcuts.get(HOME_KEY)();
  assert.ok(await isOut(), JSON.stringify(await st()));
});
await wait(1000);
await check('한동안 안 쓰면 스스로 들어간다', async () => {
  await js('window.__t.idle(); true');
  assert.ok(await isIn(), JSON.stringify(await st()));
});
await check('집에 있을 때 알림이 오면 나와서 말한다', async () => {
  say({ title: '10분 뒤 영어 학원!', tone: 'alert', icon: '⏰' }, 10);
  assert.ok(await isOut(), JSON.stringify(await st()));
  assert.ok(await until(() => js('/영어 학원/.test(document.getElementById("bubble").innerText)'), 4000));
});
await check('설정에서 끄면 안 들어간다', async () => {
  ipcMain.emit('settings:toggle', {}, { key: 'homeMode', on: false });
  await wait(300);
  await T.close();
  await js('window.__t.idle(); true');
  await wait(4500);
  assert.equal(homeIn, false);
  assert.equal(await js('window.__t.on()'), false);
  await js('window.__t.used(); true'); // 켜자마자 스스로 들어가지 않게
  ipcMain.emit('settings:toggle', {}, { key: 'homeMode', on: true });
  assert.ok(await until(() => js('window.__t.on()'), 3000));
});
await check('들어가는 중에 또 누르면 다시 나온다', async () => {
  await wait(600);
  await js('window.__t.used(); true');
  toggleHome();
  assert.ok(await until(async () => (await js('document.getElementById("stage").dataset.home')) !== 'out', 3000, 20));
  toggleHome();
  await wait(3500);
  assert.equal(homeIn, false, JSON.stringify(await st()));
  assert.equal(win.isVisible(), true);
});
