// 급식·시간표·공강·브리핑 (가짜 나이스)
const one = async (name) => (await school.search(name)).find((s) => s.name === name);
const conf = async (name, over = {}) => saveConfig({ school: { school: await one(name), grade: 1, cls: 1, start: '08:40', classMin: 50, mealBrief: true, classAlert: false, ...over } });
await check('학교를 안 골랐으면 고르라고 한다', async () => assert.match((await answer('오늘 점심 뭐야')).text, /학교를 먼저/));
await conf('시험고등학교');
await check('급식: 알레르기 번호와 꼬리 표시를 지운다', async () => assert.match((await answer('오늘 점심 뭐야')).text, /🍚 보리밥, 돈강정, 된장찌개, 우유 \(812kcal\)/));
await check('시간표와 교시, 받침에 맞는 말', async () => {
  assert.match((await answer('시간표 알려줘')).text, /7교시까지[\s\S]*4교시 미술/);
  assert.match((await answer('4교시 뭐야')).text, /4교시는 미술이야/);
  assert.match((await answer('5교시 뭐야')).text, /5교시는 공통국어2야/);
});
await check('다른 AI 앱에도 학교 정보를 준다', async () => assert.equal((await bridgeTool('get_today', {}, 'x')).school.timetable.length, 7));
await check('설정 창에 고른 학교가 보인다', async () => {
  const s = await T.openSettings();
  assert.ok(await until(() => s("document.getElementById('schoolName').textContent.includes('시험고등학교')"), 5000));
  assert.equal(await s("(document.querySelector('#schoolGrade .on') || {}).textContent"), '1');
  closeSettings();
});
await conf('시험과학고등학교');
await check('반 번호가 없는 학교: 분반으로 맞추고 빈 시간은 공강', async () => {
  const r = await dayTimetable(0);
  assert.deepEqual(r.map((x) => x.subject), ['수학Ⅱ', '일반물리학 / 인공지능', '공강', '공강', '자율연구Ⅱ']);
  assert.match((await answer('3교시 뭐야')).text, /공강/);
});
await conf('시험과학고등학교', { mine: ['인공지능|1'] });
await check('내 수업을 고르면 그것만, 나머지는 공강', async () => assert.deepEqual((await dayTimetable(0)).map((x) => x.subject), ['인공지능', '공강', '공강', '자율연구Ⅱ']));

await conf('시험고등학교');
await showBrief();
await until(() => js("!!document.querySelector('.br-card')"), 5000);
for (const [label, sel, want] of [
  ['수업', "[...document.querySelectorAll('.br-row.tap')].find((e) => e.textContent.includes('오늘 수업'))", /미술/],
  ['급식', "[...document.querySelectorAll('.br-row.tap')].find((e) => e.textContent.includes('점심'))", /돈강정/],
  ['날씨', "document.querySelector('.br-weather.tap')", /°|도/],
]) {
  await check(`브리핑에서 ${label} 줄을 누르면 자세히, ← 로 돌아온다`, async () => {
    await js(`${sel}.click(); true`);
    assert.ok(await until(() => js("!!document.querySelector('.dt-card')"), 5000));
    assert.match(await js("document.querySelector('.dt-card').innerText"), want);
    await js("document.querySelector('.dt-actions button').click(); true");
    assert.ok(await until(() => js("!!document.querySelector('.br-card')"), 5000));
  });
}
