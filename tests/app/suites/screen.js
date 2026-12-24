// 화면 봐 주기: 찍기·영역 고르기 (AI 에는 안 보내고, 찍은 것도 파일로 남기지 않는다)
const PRE = { preload: path.join(T.ROOT, 'preload.js') };
openAsk();
await until(() => askWin && askWin.isVisible() && !askWin.webContents.isLoading());
await wait(800);
await check('말로 모드와 범위를 고른다', () => assert.deepEqual(['이 화면 봐줘', '이 문제 풀어줘', '이 오류 뭐야', '화면 번역해줘', '이 부분만 요약해줘', '지금 창 설명해줘'].map((q) => [intent.parse(q).type, screenshot.detectMode(q), screenshot.detectKind(q)].join('/')), ['screen/auto/full', 'screen/solve/full', 'screen/error/full', 'screen/translate/full', 'screen/summary/region', 'screen/explain/window']));
await check('📸 를 누르면 범위 3개와 모드가 나온다', async () => {
  const w = askWin.webContents;
  await w.executeJavaScript("document.getElementById('shot').click(); true");
  await wait(400);
  assert.equal(await w.executeJavaScript("document.getElementById('shotPanel').classList.contains('off')"), false);
  assert.equal(await w.executeJavaScript("document.querySelectorAll('#spKinds button').length"), 3);
  await w.executeJavaScript("document.getElementById('shot').click(); true");
});
const disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
const near = (size, w, h) => assert.ok(Math.abs(size.width - w * disp.scaleFactor) <= 4 && Math.abs(size.height - h * disp.scaleFactor) <= 4, `${size.width}x${size.height}`);
await check('전체 화면을 원본 크기로 찍고, AI 에게는 줄여 보내고, 비서 창은 다시 나온다', async () => {
  const s = await screenshot.capture('full', PRE);
  near(s.native.getSize(), disp.size.width, disp.size.height);
  const f = screenshot.fitForAI(s.native);
  assert.ok(Math.max(f.width, f.height) <= 2576 && f.width * f.height <= 3.76e6, `${f.width}x${f.height}`);
  assert.ok(win.isVisible() && askWin.isVisible());
  assert.ok(screenshot.zoomer(s.native, f)({ x: 10, y: 10, width: 200, height: 120 }).note);
});
// 영역 고르기를 시작하고 창이 뜰 때까지. 창이 안 뜨면 왜 그런지 (찍기가 안 끝났는지, 벌써 닫혔는지) 알려 준다
let result;
// 버튼은 setTimeout 으로 누른다: 누르면 창이 바로 닫혀서, 느린 컴퓨터에서는 executeJavaScript 의 대답이 영영 안 온다
const snip = async () => {
  const before = screenshot._snipWindow();
  const t0 = Date.now();
  let ended = '';
  result = screenshot.capture('region', PRE);
  result.then((r) => (ended = r ? '잘림' : '취소됨'), (e) => (ended = e.message));
  let w = null;
  await until(() => { const x = screenshot._snipWindow(); if (x !== before) w = x; return ended || (w && !w.isDestroyed() && w.isVisible()); }, 12000);
  assert.ok(w && !w.isDestroyed() && w.isVisible(), `영역 고르기 창이 안 떴어: ${w ? '창은 만들어짐' : '아직 찍는 중'}, ${ended || '안 끝남'}, ${Date.now() - t0}ms`);
  await wait(500);
  return w;
};
const tools = (w) => w.webContents.executeJavaScript("(() => { const t = document.getElementById('tools'); const r = t.getBoundingClientRect(); return !t.classList.contains('off') && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()");
await check('마우스로 끌면 확인 버튼이 뜨고, ✅ 를 눌러야 잘린다', async () => {
  let done = false;
  const w = await snip();
  const p = result.then((r) => ((done = true), r));
  w.webContents.sendInputEvent({ type: 'mouseDown', x: 100, y: 120, button: 'left', clickCount: 1 });
  for (let i = 1; i <= 5; i++) {
    w.webContents.sendInputEvent({ type: 'mouseMove', x: 100 + i * 60, y: 120 + i * 30, button: 'left' });
    await wait(30);
  }
  w.webContents.sendInputEvent({ type: 'mouseUp', x: 400, y: 270, button: 'left', clickCount: 1 });
  await wait(400);
  assert.equal(await tools(w), true);
  assert.equal(done, false);
  await w.webContents.executeJavaScript("setTimeout(() => document.getElementById('ok').click(), 0); true");
  near((await p).native.getSize(), 300, 150);
});
await check('손가락으로 끌고 확인 버튼을 눌러도 된다', async () => {
  const w = await snip();
  const p = result;
  const d = w.webContents.debugger;
  d.attach('1.3');
  const touch = (type, x, y) => d.sendCommand('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await touch('touchStart', 200, 200);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', 200 + i * 50, 200 + i * 25);
    await wait(25);
  }
  await touch('touchEnd');
  await wait(400);
  const ok = await w.webContents.executeJavaScript("(() => { const r = document.getElementById('ok').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
  await touch('touchStart', ok.x, ok.y).catch(() => {}); // 누르자마자 창이 닫힐 수 있다
  await touch('touchEnd').catch(() => {});
  near((await p).native.getSize(), 400, 200);
});
await check('✕ 와 Esc 는 취소, 🖥️ 는 화면 전체', async () => {
  await (await snip()).webContents.executeJavaScript("setTimeout(() => document.getElementById('cancel').click(), 0); true");
  assert.equal(await result, null);
  (await snip()).webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  assert.equal(await result, null);
  await (await snip()).webContents.executeJavaScript("setTimeout(() => document.getElementById('whole').click(), 0); true");
  near((await result).native.getSize(), disp.size.width, disp.size.height);
});
await check('AI 가 없으면 연결하라고 안내한다', async () => assert.match((await screenAnswer({ mode: 'solve', kind: 'full' })).text, /AI|연결/));
closeAsk();
