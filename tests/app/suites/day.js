// 다른 날 할 일·일정 보기 (로그인된 가짜 체크메이트)
const k = (n) => shiftDay(checkmate.dateKey(), n);
const u = await T.login([
  { id: 'y1', title: '영어 단어 50개', done: true, date: k(-1) }, { id: 'y2', title: '국어 비문학', date: k(-1) },
  { id: 't1', title: '물리 3단원', memo: '문제집 30쪽까지\n둘째 줄' },
  { id: 'b1', title: '수학 문제집 4단원', date: k(1) }, { id: 'b2', title: '화학 탐구 보고서', date: k(1) },
]);
T.cm.db.day_events.push({ id: 'e1', user_id: u.id, title: '영어 학원', date: k(1), start_time: '15:00:00', end_time: '17:00:00' });
const card = async () => ({ title: (await T.text('#bubble .t-title'))[0], todos: await T.text('#bubble .t-todo-title') });
const press = async (label) => {
  await js(`[...document.querySelectorAll('#bubble .t-day')].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click(); true`);
  await wait(900);
};
await check('"내일 할 일 뭐야" → 내일 카드', async () => {
  const r = await answer('내일 할 일 뭐야');
  await wait(900);
  assert.match(r.text, /내일엔 할 일 2개, 일정 1개/);
  assert.deepEqual((await card()).todos, ['수학 문제집 4단원', '화학 탐구 보고서']);
});
await check('‹ › 로 하루씩 넘긴다', async () => {
  await press('오늘');
  assert.match((await card()).title, /오늘/);
  await press('‹');
  assert.deepEqual((await card()).todos, ['국어 비문학']); // 끝낸 것은 접혀 있다
  assert.match((await T.text('#bubble .t-more')).join(), /완료 1|끝낸.*1|1개/);
  await press('›');
  await press('›');
  assert.match((await card()).title, /내일/);
});
await check('할 일 메모 첫 줄이 보인다', async () => {
  await press('오늘');
  const t = await js("document.getElementById('bubble').innerText");
  assert.match(t, /문제집 30쪽까지/);
  assert.doesNotMatch(t, /둘째 줄/);
});
await check('큰 카드는 안쪽을 눌러도 안 닫힌다', async () => {
  await js("document.querySelector('#bubble .t-title').click(); true");
  await wait(600);
  assert.equal(await T.hidden(), false);
});
await check('내일 카드에서 미루면 모레로 간다', async () => {
  await press('›');
  await js("document.querySelector('#bubble .t-todo').click(); true");
  await wait(600);
  await js("[...document.querySelectorAll('#bubble .t-menu .t-mbtn')].find((b) => /다음 날로/.test(b.textContent)).click(); true");
  assert.ok(await until(() => T.cm.db.todos.find((t) => t.id === 'b1').date === k(2), 4000));
});
await check('"다음주 월요일 …추가해줘" → 그 날짜에 저장된다', async () => {
  const r = await answer('다음주 월요일 수학 숙제 추가해줘');
  const row = T.cm.db.todos.find((t) => t.title === '수학 숙제');
  assert.equal(row.date, intent.dayOf('다음주 월요일'));
  assert.equal(new Date(row.date + 'T00:00:00').getDay(), 1);
  assert.match(r.sub, new RegExp(dayLabel(row.date)));
});
await check('AI 의 get_day: 며칠 치를 한꺼번에, 다른 날 할 일도 끝낸다', async () => {
  const d = await agentTool('get_day', { date: 'tomorrow', days: 3 }, '이번 주말 뭐 있어', []);
  assert.deepEqual(d.days.map((x) => x.date), [k(1), k(2), k(3)]);
  assert.equal(d.days[0].events[0].title, '영어 학원');
  await agentTool('update_todo', { id: 'b2', action: 'done' }, '내일 화학 보고서 다 했어', []);
  assert.equal(T.cm.db.todos.find((t) => t.id === 'b2').done, true);
});
await check('남의 할 일은 못 본다', async () => {
  T.cm.db.todos.push({ id: 'other', user_id: 'someone', title: '남의 것', date: k(0), done: false });
  await assert.rejects(checkmate.setTodoDone('other', true), /찾을 수 없어/);
});
