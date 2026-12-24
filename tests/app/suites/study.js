// 집중 기록과 주간 리포트
today = { date: checkmate.dateKey(), events: [], dDays: [], goals: [{ id: 'g1', name: '수학' }], todos: [{ id: 't1', title: '수학 문제집 3쪽', done: false, goal: '수학' }, { id: 't2', title: '영어 단어', done: false, goal: '영어' }] };
const buttons = async (n) => { await until(async () => (await T.text('.s-act')).length >= n, 5000); return T.text('.s-act'); };
await check('집중을 시작할 때 할 일을 고른다', async () => {
  startTimer('focus', 1500);
  assert.match((await buttons(2)).join(), /수학 문제집/);
  await js("document.querySelector('.s-act').click(); true");
  assert.ok(await until(() => timer && timer.todo, 3000));
  assert.equal(timer.todo.title, '수학 문제집 3쪽');
});
await check('끝까지 하면 기록하고 "끝냈어"를 묻는다', async () => {
  timer.startedAt = Date.now() - 25 * 60000;
  timer.endsAt = Date.now() - 1;
  tickTimer();
  assert.ok(await until(async () => /끝냈/.test((await T.text('.s-act')).join()), 5000));
  const log = loadConfig().focusLog;
  assert.equal(log.length, 1);
  assert.equal(log[0].goal, '수학');
  assert.equal(log[0].full, true);
  stopTimer(false);
});
await check('중간에 멈추면 한 만큼만, 1분은 안 남긴다', () => {
  startTimer('focus', 3000, { todo: { id: 't2', title: '영어 단어', goal: '영어' } });
  timer.startedAt = Date.now() - 12 * 60000;
  stopTimer(false);
  startTimer('focus', 1500);
  timer.startedAt = Date.now() - 60000;
  stopTimer(false);
  assert.deepEqual(loadConfig().focusLog.map((e) => [Math.round(e.min), e.goal, e.full]), [[25, '수학', true], [12, '영어', false]]);
});
await check('주간 리포트: 합계·과목·지난주 비교', async () => {
  saveConfig({ focusLog: [...loadConfig().focusLog, { at: Date.now() - 7 * 86400000, min: 20, todo: null, goal: '국어', dz: 1, full: true }] });
  const a = await answer('이번 주 공부 얼마나 했어');
  assert.match(a.text, /37분/);
  assert.match(a.sub, /수학 25분/);
  assert.ok(await until(async () => (await T.text('.rp-goal-name')).length === 2, 4000));
  assert.equal((await T.text('.rp-col')).length, 7);
  assert.match((await answer('지난주 집중 얼마나 했어')).text, /20분/);
});
await check('다른 AI 앱에도 이번 주 시간을 준다', async () => {
  const g = await bridgeTool('get_today', {}, 'x');
  assert.equal(g.study_this_week.minutes, 37);
});
