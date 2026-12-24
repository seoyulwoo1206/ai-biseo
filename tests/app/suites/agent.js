// AI 가 비서 기능을 직접 쓰기: 가짜 Claude + 로그인된 가짜 체크메이트
let plan = [];
let broken = false;
const claude = await require('./tests/helpers/fake-claude').start((b) => {
  const last = b.messages[b.messages.length - 1];
  const isResult = Array.isArray(last.content) && last.content[0].type === 'tool_result';
  if (isResult && broken) return null;
  return isResult || !plan.length ? [{ type: 'text', text: '**알겠어!**' }] : plan.map((t, i) => ({ type: 'tool_use', id: 'tu' + i, ...t }));
});
process.env.ANTHROPIC_BASE_URL = claude.url;
keys.save('claude', 'sk-ant-api03-selftest-not-a-real-key-000000000000');
saveConfig({ ai: { provider: 'claude', claudeModel: 'claude-haiku-5-5' } });
const say1 = async (q, tools = []) => {
  plan = tools;
  claude.calls.length = 0;
  return answer(q);
};
const result = () => {
  const m = claude.calls[claude.calls.length - 1].messages;
  return m[m.length - 1].content[0];
};
const tomorrow = shiftDay(checkmate.dateKey(), 1);
const user = await T.login([{ id: 't1', title: '영어 단어', memo: '50개' }, { id: 't2', title: '수학 숙제' }]);

await check('짧고 분명한 말은 AI 를 안 부른다', async () => {
  await say1('10분 타이머');
  await say1('지금 몇 시야');
  assert.equal(claude.calls.length, 0);
  stopTimer(true);
});
await check('한 문장에 부탁 두 개: 알람과 타이머를 다 한다', async () => {
  const r = await say1('내일 3시 학원인데 2시 반에 알려주고 25분 타이머도', [{ name: 'add_reminder', input: { what: '학원', at: `${tomorrow} 14:30` } }, { name: 'start_timer', input: { minutes: 25 } }]);
  const a = loadAlarms();
  assert.equal(a.length, 1);
  assert.equal(new Date(a[0].at).getHours(), 14);
  assert.equal(timerState().total, 1500);
  assert.match(r.sub, /14|2시/);
  stopTimer(true);
});
await check('AI 에게 오늘 상황·쓰는 법·도구 12개를 알려 준다', () => {
  const b = claude.calls[0];
  assert.match(b.system, /오늘 상황/);
  assert.match(b.system, /영어 단어/);
  assert.match(b.system, /비서 기능 쓰기/);
  assert.deepEqual(agent.TOOLS.filter((t) => !b.tools.some((x) => x.name === t.name)), []);
});
await check('할 일을 끝냈다고 하면 체크메이트에 저장된다', async () => {
  await say1('수학 숙제 끝났어', [{ name: 'update_todo', input: { id: 't2', action: 'done' } }]);
  assert.equal(T.cm.db.todos.find((t) => t.id === 't2').done, true);
});
await check('지우라고 안 했으면 AI 가 지우려 해도 안 지운다 (로그인된 상태)', async () => {
  await say1('영어 단어 끝났어', [{ name: 'update_todo', input: { id: 't1', action: 'delete' } }]);
  assert.equal(result().is_error, true);
  assert.match(String(result().content), /지우라고 하지 않았어/); // 로그인 오류가 아니라 보호 때문에 막혀야 한다
  assert.ok(T.cm.db.todos.some((t) => t.id === 't1'));
});
await check('지우라고 하면 진짜로 지워진다', async () => {
  await say1('영어 단어 할 일 지워줘', [{ name: 'update_todo', input: { id: 't1', action: 'delete' } }]);
  assert.ok(!T.cm.db.todos.some((t) => t.id === 't1'));
});
await check('없는 할 일은 고치지 않고 AI 에게 알려 준다', async () => {
  await say1('그거 했어', [{ name: 'update_todo', input: { id: 'nope', action: 'done' } }]);
  assert.equal(result().is_error, true);
});
await check('말한 알람만 지운다', async () => {
  const keep = addAlarm(Date.now() + 9e6, '남을 것', 'alarm');
  const gone = loadAlarms().find((a) => a.what === '학원');
  await say1('학원 알람 취소해', [{ name: 'cancel_reminder', input: { id: gone.id } }]);
  assert.deepEqual(loadAlarms().map((a) => a.id), [keep.id]);
  saveAlarms([]);
});
await check('AI 가 알람을 맞춘 뒤 끊겨도 같은 부탁을 두 번 하지 않는다', async () => {
  broken = true;
  const r = await say1('내일 오전 7시에 알람', [{ name: 'add_reminder', input: { what: '기상', at: `${tomorrow} 07:00`, alarm: true } }]);
  broken = false;
  assert.equal(loadAlarms().length, 1);
  assert.match(r.text, /여기까지/);
  saveAlarms([]);
});
await check('날씨가 필요하면 가져다준다', async () => {
  await say1('오늘 날씨에 뭐 입을까', [{ name: 'get_weather', input: {} }]);
  assert.match(String(result().content), /advice/);
});
await check('기록에 키가 안 남는다', () => assert.doesNotMatch(fs.readFileSync(path.join(T.TMP, 'aibiseo.log'), 'utf8'), /sk-ant/));
await claude.close();
void user;
