// 원격 연결 처음부터 끝까지: 로그인 화면 → 토큰 → 원격 서버 → 실시간 채널 → 진짜 PC 코드 (모두 이 컴퓨터 안)
const EMAIL = 'user@example.test';
const user = await T.login([{ id: 't1', title: '영어 단어' }]);
const server = await require('./tests/helpers/server-app').start(T.cm, { realPc: true });
const listen = () => remote.start({ handle: remoteHandle, onChange: () => {} });
startRemote = listen;
await listen();
const on = () => until(() => remote.status().state === 'on', 10000);
await check('PC 가 채널을 듣기 시작한다', async () => assert.ok(await on(), JSON.stringify(remote.status())));
const t1 = await server.connect(EMAIL, 'test-pass');
await check('밖에서 부탁하면 캐릭터가 말하고, 누가 부탁했는지 보인다', async () => {
  const r = await server.mcp(t1.access_token, 'show_message', { title: '원격 시험이야' });
  assert.equal(r.isError, false, r.text);
  assert.ok(await until(() => js('(() => { const t = document.getElementById("bubble").innerText; return /원격 시험이야/.test(t) && /ChatGPT/.test(t); })()'), 4000));
});
await check('집중을 켜고 끈다', async () => {
  const r = await server.mcp(t1.access_token, 'start_focus', { minutes: 20 });
  assert.equal(r.isError, false, r.text);
  assert.equal(timerState().total, 1200);
  await server.mcp(t1.access_token, 'stop_timer');
  assert.equal(timerState(), null);
});
await check('정해 둔 것 말고는 PC 가 안 한다', async () => {
  const r = await server.L.askPc(remote._channel(), 'update_todo', { id: 't1', action: 'delete' }, 'evil');
  assert.equal(r.ok, false);
  assert.equal(T.cm.db.todos.length, 1);
});
await check('채널 이름을 모르면 닿지 않는다', async () => assert.equal((await server.L.askPc('0'.repeat(32), 'show_message', { title: 'x' }, 'evil', 1200)).offline, true));
await check('갑자기 끊겨도 저절로 다시 붙는다', async () => {
  T.cm.realtime.dropAll();
  await until(() => !T.cm.realtime.listening(remote._channel()), 3000);
  assert.ok(await until(() => remote.status().state === 'on' && T.cm.realtime.listening(remote._channel()), 40000, 200));
  assert.equal((await server.mcp(t1.access_token, 'show_message', { title: '다시 붙었어' })).isError, false);
});
const old = remote._channel();
await check('"원격 연결 끊고 새로 만들기" 뒤에는 옛 연결이 전부 거절된다', async () => {
  const r = await ipcMain._invokeHandlers.get('remote:reset')({});
  assert.equal(r.ok, true, r.message);
  assert.ok(await until(() => remote.status().state === 'on' && remote._channel() !== old, 10000));
  const bubble = await js('document.getElementById("bubble").innerText');
  for (const [name, args] of [['show_message', { title: '몰래 말하기' }], ['get_today', {}], ['update_todo', { id: 't1', action: 'delete' }]]) assert.equal((await server.mcp(t1.access_token, name, args)).status, 401, name);
  assert.equal((await server.token({ grant_type: 'refresh_token', refresh_token: t1.refresh_token })).status, 400);
  assert.equal(T.cm.db.todos.length, 1);
  await wait(500);
  assert.doesNotMatch(await js('document.getElementById("bubble").innerText'), /몰래/, bubble);
});
await check('PC 비서의 체크메이트 로그인은 그대로다', async () => {
  const { data, error } = await checkmate.client().auth.getUser();
  assert.equal(error, null);
  assert.equal(data.user.id, user.id);
  assert.equal((await checkmate.fetchToday()).todos.length, 1);
});
await check('다시 연결하면 된다', async () => {
  const t2 = await server.connect(EMAIL, 'test-pass');
  assert.equal((await server.mcp(t2.access_token, 'show_message', { title: '새 연결' })).isError, false);
});
await check('PC 에서 끄면 닿지 않는다', async () => {
  const ch = remote._channel();
  await remote.stop();
  assert.equal((await server.L.askPc(ch, 'show_message', { title: 'x' }, 'x', 1200)).offline, true);
});
await server.close();
