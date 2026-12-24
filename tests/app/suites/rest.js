// 쉬기: 잠금·자리 비움·절전이면 숨고 그리기를 멈춘다
const draws = async (ms) => {
  const a = await js('window.__draws || 0');
  await wait(ms);
  return (await js('window.__draws || 0')) - a;
};
const shown = (v) => until(() => win.isVisible() === v, 4000);
await wait(1500);
await check('평소에는 보이고 그린다', async () => {
  assert.equal(win.isVisible(), true);
  assert.ok((await draws(1500)) > 5);
});
await check('화면을 잠그면 숨고 그리기를 멈춘다', async () => {
  powerMonitor.emit('lock-screen');
  assert.ok(await shown(false));
  await wait(600);
  assert.equal(await draws(1500), 0);
});
await check('잠긴 동안 온 알림은 모았다가 한꺼번에 보여 준다', async () => {
  say({ title: '5분 뒤에 수학 학원!', tone: 'alert' }, 10);
  say({ title: '알람 시간이야!', tone: 'alert' }, 10);
  assert.equal(win.isVisible(), false);
  assert.equal(rest.missed.length, 2);
  powerMonitor.emit('unlock-screen');
  assert.ok(await shown(true));
  assert.ok(await until(() => js('/알림 2개/.test(document.getElementById("bubble").innerText)'), 4000));
  assert.ok((await draws(1500)) > 5);
});
let idle = REST_IDLE_SEC + 5;
powerMonitor.getSystemIdleTime = () => idle;
const tick = () => ((restCheckAt = 0), tickRest());
await check('10분 넘게 자리를 비우면 숨고, 돌아오면 나온다', async () => {
  tick();
  assert.ok(await shown(false));
  idle = 1;
  tick();
  assert.ok(await shown(true));
});
await check('자리를 비워도 알림이 오면 나온다', async () => {
  idle = REST_IDLE_SEC + 5;
  tick();
  assert.ok(await shown(false));
  say({ title: '물 마실 시간', tone: 'alert' }, 5);
  assert.ok(await shown(true));
});
idle = 0;
await check('절전에 들어가면 숨고, 깨면 나온다', async () => {
  powerMonitor.emit('suspend');
  assert.ok(await shown(false));
  powerMonitor.emit('resume');
  assert.ok(await shown(true));
});
