// 던지기: 빠르기만큼 날아가고, 화면 끝에서 튕기고, 화면 안에 남는다
keepOnScreen = T.keepOnScreen;
const events = [];
const send = win.webContents.send.bind(win.webContents);
win.webContents.send = (ch, d) => {
  if (ch === 'fling') events.push(d.type);
  return send(ch, d);
};
await until(() => charRect, 5000);
const area = screen.getPrimaryDisplay().workArea;
const on = () => {
  const [x, y] = win.getPosition();
  return { left: x + charRect.x - area.x, right: area.x + area.width - (x + charRect.x + charRect.width), bottom: area.y + area.height - (y + charRect.y + charRect.height) };
};
const throwBy = async (sx, sy, dx, dy) => {
  win.setPosition(Math.round(sx), Math.round(sy));
  await wait(300);
  events.length = 0;
  const t0 = Date.now() - 100;
  dragTrail = [];
  for (let i = 0; i <= 10; i++) dragTrail.push({ t: t0 + i * 10, x: Math.round(sx + (dx * i) / 10), y: Math.round(sy + (dy * i) / 10) });
  win.setPosition(Math.round(sx + dx), Math.round(sy + dy));
  const v = releaseVelocity();
  const p0 = win.getPosition();
  startFling(v.vx, v.vy);
  await until(() => !flingTimer, 10000);
  const p1 = win.getPosition();
  return { dist: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), events: [...events], on: on() };
};
const mid = { x: area.x + area.width / 2 - WIN_W / 2, y: area.y + area.height / 2 - WIN_H / 2 };
const slow = await throwBy(mid.x, mid.y, 30, 0);
const medium = await throwBy(mid.x - 200, mid.y, 90, 0);
const fast = await throwBy(mid.x - 400, mid.y, 200, 0);
const huge = await throwBy(mid.x - 400, mid.y, 600, 0);
await check('빠를수록 멀리 간다', () => assert.ok(slow.dist < medium.dist && medium.dist < fast.dist, `${slow.dist} ${medium.dist} ${fast.dist}`));
await check('아무리 세게 던져도 너무 멀리는 안 간다', () => assert.ok(huge.dist < 650, String(huge.dist)));
await check('오른쪽 끝에서 튕기고 화면 안에 남는다', async () => {
  const r = await throwBy(area.x + area.width - (charRect.x + charRect.width) - 350, mid.y, 200, 0);
  assert.ok(r.events.some((e) => e.startsWith('bounce')), r.events.join());
  assert.ok(r.on.right >= 0, String(r.on.right));
});
await check('아래로 던져도 화면 안에 남는다', async () => {
  const r = await throwBy(mid.x, area.y + area.height - WIN_H - 100, 0, 220);
  assert.ok(r.on.bottom >= 0, String(r.on.bottom));
});
await check('날아가는 중에 잡으면 멈춘다', async () => {
  win.setPosition(Math.round(mid.x - 300), Math.round(mid.y));
  startFling(2000, 0);
  assert.ok(flingTimer);
  await wait(100);
  ipcMain.emit('drag-start');
  assert.ok(!flingTimer);
  ipcMain.emit('drag-end');
  assert.ok(!flingTimer);
});
