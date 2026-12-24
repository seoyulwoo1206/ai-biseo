// 캐릭터 누르기, 말풍선 카드, 할 일 메뉴, 크기, 그림 캐릭터 지우기
const x = Math.round(WIN_W / 2);
const y = Math.round(WIN_H - stagePx() * 0.5);
const press = async (ms) => {
  win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  await wait(ms);
  win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
};
const isOpen = () => !!settingsWin && !settingsWin.isDestroyed();
// 누르기와 떼기를 붙여 보낸다: 사이가 0.45초를 넘으면 앱은 꾹 누르기로 본다 (느린 컴퓨터)
await press(0);
await check('한 번 누르면 설정 창이 열린다', async () => assert.ok(await until(isOpen)));
await wait(800);
await check('또 누르면 닫힌다', async () => {
  assert.equal(isOpen(), true); // 안 열렸으면 '닫혔다'고 통과하지 않게
  await press(0);
  assert.ok(await until(() => !isOpen()));
});
await wait(800);
await press(1400);
await wait(600);
await check('꾹 누르면(애교) 설정 창은 안 열린다', () => assert.equal(isOpen(), false));

say({
  kind: 'today', title: '오늘의 할 일', sub: '시험', progress: { done: 1, total: 8 }, cheer: '좋아!',
  events: [{ time: '18:30', end: '20:00', title: '수학 학원', state: 'next', inMin: 40 }],
  todos: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `fake-${n}`, title: `할 일 ${n}`, time: n === 1 ? '08:00' : '', done: n === 8, color: '#3B82F6', goal: '공부', memo: n === 1 ? '메모 첫 줄' : '' })),
  goals: [{ id: 'g1', name: '공부', color: '#3B82F6' }, { id: 'g2', name: '건강', color: '#FF3B5C' }, { id: 'g3', name: '연구', color: '#22C55E' }],
}, 60);
await until(() => js("!!document.querySelector('.t-more')"));
await check('더보기를 누르면 할 일이 다 보이고 카드는 그대로다', async () => {
  const n = (await T.text('.t-todo')).length;
  await js("document.querySelector('.t-more').click(); true");
  await until(async () => (await T.text('.t-todo')).length === 8);
  assert.ok(n < 8);
  assert.equal((await T.text('.t-todo')).length, 8);
  assert.equal(await T.hidden(), false);
});
await check('할 일을 누르면 완료·수정·내일로·지우기가 나오고, 수정 칸에 이름이 들어 있다', async () => {
  await js("document.querySelector('.t-todo.tappable').click(); true");
  await until(async () => (await T.text('.t-menu .t-mbtn')).length);
  const b = await T.text('.t-menu .t-mbtn');
  assert.equal(b.length, 4);
  assert.match(b.join(' '), /완료.*수정.*내일로.*🗑️/);
  await js("document.querySelectorAll('.t-menu .t-mbtn')[1].click(); true");
  await until(() => js("!!document.querySelector('.t-medit')"));
  assert.equal(await js("document.querySelector('.t-medit').value"), '할 일 1');
});
await check('할 일 추가 칸에서 목표를 고를 수 있다', async () => {
  await js("document.querySelector('.t-add').click(); true");
  await until(async () => (await T.text('.t-goal')).length);
  await js("document.querySelectorAll('.t-goal')[1].click(); true");
  assert.equal((await T.text('.t-goal')).length, 3);
  assert.match((await T.text('.t-goal.on')).join(), /건강/);
});
await check('✕ 를 누르면 닫힌다', async () => {
  await T.close();
  assert.equal(await T.hidden(), true);
});
await check('바깥을 누르면 닫힌다', async () => {
  say({ title: '바깥 누르기', sub: '닫혀야 해' }, 20);
  await wait(500);
  T.blur();
  assert.ok(await until(T.hidden, 3000));
});
await check('짧은 말은 4.5초엔 떠 있고 몇 초 안에 저절로 닫힌다', async () => {
  // 떠 있는 시간은 화면 안에서 잰다 (밖에서 물어보면 느린 컴퓨터에서 묻는 시간까지 들어간다)
  await js(`window.__up = null; (() => {
    const b = document.getElementById('bubble');
    let t0 = 0;
    new MutationObserver((_m, o) => {
      const hidden = b.classList.contains('hidden');
      if (!hidden && !t0) t0 = performance.now();
      if (hidden && t0) { window.__up = performance.now() - t0; o.disconnect(); }
    }).observe(b, { attributes: true, attributeFilter: ['class'] });
  })(); true`);
  say({ title: '짧은 말', sub: '금방 닫혀야 해' }, 20);
  const up = await until(() => js('window.__up'), 7000);
  assert.ok(up >= 4500 && up < 15000, `${Math.round(up)}ms`); // 부탁한 20초보다 훨씬 먼저
});
await check('울리는 알람은 바깥을 눌러도 안 닫힌다', async () => {
  say({ title: '알람!', ring: 'soft', actions: [{ id: 'dismiss', label: '끄기' }] }, 20);
  await wait(500);
  T.blur();
  await wait(700);
  assert.equal(await T.hidden(), false);
});
await T.close();

await check('손가락 쪽으로 고개를 돌린다 (그림이 바뀐다)', async () => {
  const touch = (side) => js(`(() => { const r = document.getElementById('stage').getBoundingClientRect(); window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', isPrimary: true, pointerId: 9, clientX: ${side < 0 ? 'r.left + 12' : 'r.right - 12'}, clientY: r.top + r.height * 0.45 })); return true; })()`);
  const shot = async () => {
    const r = await js('(() => { const b = document.getElementById("stage").getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), width: Math.round(b.width), height: Math.round(b.height) }; })()');
    // 화면 밖 창은 캡처가 늦게 나오고, 컴퓨터가 바쁘면 가끔 대답이 아예 안 온다 → 5초까지만 기다리고 다시 그리게 해서 또 찍는다
    let got = 0;
    let img = null;
    for (let i = 0; i < 12 && got < 4; i++) {
      win.webContents.invalidate();
      const one = await Promise.race([win.webContents.capturePage(r), wait(5000)]);
      if (one && !one.isEmpty()) [img, got] = [one, got + 1];
    }
    assert.ok(got === 4, '화면을 못 찍었어');
    return img.toBitmap();
  };
  await touch(-1);
  await wait(900);
  const a = await shot();
  await touch(1);
  await wait(900);
  const b = await shot();
  let diff = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 4) if (Math.abs(a[i] - b[i]) > 30) diff++;
  assert.ok(diff > 200, `바뀐 점 ${diff}개`);
});
await check('크기를 1.5배로 하면 창도 커진다', async () => {
  const w0 = win.getBounds().width;
  setSize(1.5);
  await wait(600);
  assert.ok(win.getBounds().width > w0);
  assert.equal(loadConfig().size, 1.5);
  setSize(1);
});
await check('할 일을 끝내면 경험치가 오르고, 같은 것은 두 번 안 준다', () => {
  const before = growth.view(loadConfig().growth).xp;
  assert.equal(grow([['todo', 'a'], ['focus', 'b']]), before ? 30 : 35); // 그날 처음이면 출석 5점도
  assert.equal(grow([['todo', 'a']]), 0);
  assert.ok(growth.view(loadConfig().growth).xp - before >= 30);
});
await check('그림 캐릭터 ✕ → 지우기: 파일과 목록에서 사라지고 원래 캐릭터로 돌아간다', async () => {
  fs.mkdirSync(CHAR_DIR, { recursive: true });
  assert.ok(CHAR_DIR.startsWith(T.TMP)); // 진짜 캐릭터 폴더가 아니어야 한다
  const file = path.join(CHAR_DIR, '지우기 시험.png');
  fs.copyFileSync(path.join(T.ROOT, 'mobile', 'web', 'icons', 'icon-192.png'), file);
  chooseCharacter('지우기 시험.png');
  const s = await T.openSettings();
  await s("document.querySelector('#charsImg .chip-x').click(); true");
  await wait(300);
  assert.equal(fs.existsSync(file), true); // 묻기만 하고 아직 안 지운다
  await s("document.querySelector('#charsImg .chip-confirm .yes').click(); true");
  assert.ok(await until(() => !fs.existsSync(file), 5000));
  assert.match(currentCharacter(), /^3d:/);
  closeSettings();
});
