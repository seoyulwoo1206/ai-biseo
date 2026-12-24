// 물어보기 창, 집중 시간, 알람, 집중 지킴이 (AI 연결 없이)
openAsk();
await until(() => askWin && askWin.isVisible() && !askWin.webContents.isLoading());
await wait(1000);
const ask = askWin.webContents;
await ask.executeJavaScript('speechSynthesis.speak = () => {}; true');
const type = async (q) => {
  const n = await ask.executeJavaScript("document.querySelectorAll('.msg.bot .b-text').length");
  await ask.executeJavaScript(`document.getElementById('input').value = ${JSON.stringify(q)}; document.getElementById('form').requestSubmit(); true`);
  await until(() => ask.executeJavaScript(`document.querySelectorAll('.msg.bot .b-text').length > ${n} && !document.querySelector('.typing')`));
  return ask.executeJavaScript("[...document.querySelectorAll('.msg.bot .b-text')].pop().textContent");
};
await check('계산에 답한다', async () => assert.match(await type('12*34는'), /408/));
await check('AI 가 없으면 위키백과로 답한다', async () => assert.match(await type('광합성이 뭐야'), /시험용 요약/));
await check('창 왼쪽을 끌면 줄어들고 오른쪽 끝은 그대로, 크기를 기억한다', async () => {
  const b0 = askWin.getBounds();
  const m = (t, dx, held) => ask.sendInputEvent({ type: t, x: 4 + dx, y: 200, globalX: b0.x + 4 + dx, globalY: b0.y + 200, button: 'left', clickCount: 1, modifiers: held ? ['leftButtonDown'] : [] });
  m('mouseMove', 0);
  m('mouseDown', 0);
  for (let i = 1; i <= 6; i++) {
    m('mouseMove', i * 10, true);
    await wait(40);
  }
  m('mouseUp', 60);
  await until(() => loadConfig().askSize, 3000);
  const b1 = askWin.getBounds();
  assert.ok(Math.abs(b0.width - b1.width - 60) <= 4, `${b0.width} → ${b1.width}`);
  assert.ok(Math.abs(b0.x + b0.width - b1.x - b1.width) <= 1);
  assert.equal(loadConfig().askSize[0], b1.width);
});
await check('너무 작거나 크게는 안 된다', () => {
  dragAskSize({ phase: 'start', edge: 'tl' });
  dragAskSize({ phase: 'end', edge: 'tl', dx: 5000, dy: 5000 });
  const b = askWin.getBounds();
  assert.ok(b.width >= ASK_MIN[0] - 1 && b.height >= ASK_MIN[1] - 1, `${b.width}x${b.height}`);
});
await check('⤢ 를 누르면 커진다', async () => {
  const w0 = askWin.getBounds().width;
  await ask.executeJavaScript("document.getElementById('grow').click(); true");
  assert.ok(await until(() => askWin.getBounds().width > w0, 3000));
});
closeAsk();

await check('"집중 시간 40분으로" → 기억하고, 집중 시작에 쓴다', async () => {
  await answer('집중 시간 40분으로 바꿔줘');
  assert.equal(loadConfig().focusMinutes, 40);
  await answer('집중 시작');
  assert.equal(timerState().total, 2400);
  assert.equal(timerState().mode, 'focus');
  await answer('타이머 그만');
  assert.equal(timerState(), null);
  assert.equal(breakMinutesFor(90 * 60), 15);
});
await check('설정에서 집중 시간을 고르면 저장된다', async () => {
  const s = await T.openSettings();
  await s("[...document.querySelectorAll('#focusLen button')].find((b) => b.textContent === '45').click(); true");
  assert.ok(await until(() => loadConfig().focusMinutes === 45, 4000));
  closeSettings();
});
await check('하기 싫다는 말에는 타이머를 안 켠다', async () => {
  for (const q of ['공부하기 싫어', '집중이 안 돼', '공부 계획 짜줘']) await answer(q);
  assert.equal(timerState(), null);
});

await check('확실하지 않은 알람은 안 만들고 물어본다', async () => {
  assert.match((await answer('시험 3시간 전에 알려줘')).text, /몇 시/);
  assert.match((await answer('매일 7시에 깨워줘')).text, /못 해/);
  assert.equal(loadAlarms().length, 0);
});
await check('"7시 거"는 7시 것만, "다"라고 하면 전부 끈다', async () => {
  await answer('내일 오전 7시에 알람');
  await answer('내일 오전 9시에 알람');
  assert.equal(loadAlarms().length, 2);
  assert.equal((await answer('알람 꺼줘')).text, '어느 걸 끌까?');
  assert.equal(loadAlarms().length, 2);
  await answer('알람 7시 거 꺼줘');
  assert.deepEqual(loadAlarms().map((a) => new Date(a.at).getHours()), [9]);
  assert.match((await answer('알람 뭐 있어')).sub, /9시/);
  await answer('알람 다 꺼줘');
  assert.equal(loadAlarms().length, 0);
});
await check('시간이 되면 울리고, "5분 뒤"를 누르면 5분 뒤에 다시 맞춘다', async () => {
  addAlarm(Date.now() + 1200, '시험 알람', 'alarm');
  assert.ok(await until(async () => (await T.text('.s-act')).length === 2, 8000));
  assert.equal(loadAlarms().length, 0);
  await js("document.querySelector('.s-act.primary').click(); true");
  assert.ok(await until(() => loadAlarms().length === 1, 3000));
  const left = (loadAlarms()[0].at - Date.now()) / 1000;
  assert.ok(left > 290 && left <= 300, String(left));
  saveAlarms([]);
});

await check('집중하는데 유튜브를 6초 넘게 보면 말린다', async () => {
  winwatch.foreground = async () => ({ title: '고양이 영상 - YouTube - Chrome', proc: 'chrome' });
  startTimer('focus', 1500);
  await wait(400);
  await tickGuard();
  guard.since = Date.now() - 7000;
  guard.nagAt = 0;
  await tickGuard();
  assert.equal(timer.distractions, 1);
  assert.ok(await until(async () => (await T.text('.s-act')).length >= 2, 3000));
  stopTimer(false);
});

await check('날씨에 답한다', async () => {
  assert.match((await answer('날씨 어때')).text, /3°|3도/);
  assert.match((await answer('내일 날씨')).text, /7/);
});
await check('가짜 AI 키는 거절한다', () => assert.rejects(ai.PROVIDERS.gemini.mod.verifyAndSave('AIzaSyFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE00'), /키가 맞지 않아/));
await check('로그인 안 했으면 할 일을 못 넣는다고 말한다', async () => {
  assert.match((await answer('수학 숙제 추가해줘')).text, /로그인해야/);
  await assert.rejects(checkmate.addTodo('숙제'), /로그인/);
});
await check('사이트 열기는 정해 둔 주소로', async () => {
  await answer('유튜브 열어줘');
  assert.deepEqual(T.opened, ['https://www.youtube.com']);
});
