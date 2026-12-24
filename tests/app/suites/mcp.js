// 다른 AI 앱 연결: Claude 앱이 하듯이 MCP 서버를 따로 띄워서 불러 본다
const { spawn } = require('child_process');
const http = require('http');
await until(() => fs.existsSync(bridgeFile()), 5000);
const info = JSON.parse(fs.readFileSync(bridgeFile(), 'utf8'));
const raw = (headers) => new Promise((res) => {
  const r = http.request({ host: '127.0.0.1', port: info.port, path: '/tool', method: 'POST', headers: { 'content-type': 'application/json', ...headers } }, (x) => res(x.statusCode));
  r.on('error', () => res('error'));
  r.end(JSON.stringify({ name: 'show_message', args: { title: '몰래' } }));
});
const auth = { authorization: `Bearer ${info.token}` };
await check('비밀 토큰이 없으면 막는다', async () => assert.ok([401, 403].includes(await raw({}))));
await check('웹페이지에서 부르면 토큰이 맞아도 막는다', async () => assert.equal(await raw({ ...auth, origin: 'https://evil.example' }), 403));
await check('다른 이름으로 찾아와도 막는다', async () => assert.equal(await raw({ ...auth, host: 'evil.example' }), 403));
await check('토큰이 맞으면 된다', async () => assert.equal(await raw(auth), 200));

const ent = connect.entry(T.ROOT);
const launch = (bridgePath) => {
  const child = spawn(ent.command, ent.args, { env: { ...process.env, ...ent.env, AIBISEO_BRIDGE: bridgePath }, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  let buf = '';
  let id = 0;
  const badLines = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
      try {
        const m = JSON.parse(buf.slice(0, i));
        if (waiting.has(m.id)) waiting.get(m.id)(m);
      } catch {
        badLines.push(buf.slice(0, i));
      }
    }
  });
  const rpc = (method, params) => new Promise((res, rej) => {
    waiting.set(++id, res);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    setTimeout(() => rej(new Error(method + ' 대답이 없어')), 60000);
  });
  const call = async (name, args = {}) => {
    const r = await rpc('tools/call', { name, arguments: args });
    const text = r.result.content[0].text;
    if (r.result.isError) return { err: text };
    try { return { data: JSON.parse(text) }; } catch { return { data: text }; }
  };
  return { child, rpc, call, badLines };
};
const m = launch(bridgeFile());
await check('인사하고 도구 9개를 알려 준다', async () => {
  const r = await m.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Claude 시험', version: '0' } });
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.equal((await m.rpc('tools/list', {})).result.tools.length, 9);
});
await check('집중 시작·멈추기', async () => {
  await m.call('start_focus', { minutes: 30 });
  assert.equal(timerState().total, 1800);
  await m.call('stop_timer');
  assert.equal(timerState(), null);
});
await check('알림을 맞추고, 보고, 하나만 지운다', async () => {
  const a = (await m.call('add_reminder', { what: '하나', in_minutes: 90 })).data;
  const b = (await m.call('add_reminder', { what: '둘', at: '23:59', alarm: true })).data;
  assert.deepEqual((await m.call('get_today')).data.reminders.map((r) => r.id).sort(), [a.id, b.id].sort());
  await m.call('cancel_reminder', { id: a.id });
  assert.deepEqual(loadAlarms().map((x) => x.id), [b.id]);
  saveAlarms([]);
});
await check('말풍선에 누가 부탁했는지 보인다', async () => {
  await m.call('show_message', { title: '계획 다 짰어!', detail: '수학 → 영어' });
  assert.ok(await until(() => js('(() => { const t = document.getElementById("bubble").innerText; return /계획 다 짰어/.test(t) && /Claude 시험/.test(t); })()'), 4000));
});
await check('로그인 안 함·이상한 시각·모르는 도구는 오류로 답한다', async () => {
  assert.match((await m.call('add_todo', { title: 'x' })).err, /로그인/);
  assert.ok((await m.call('add_reminder', { what: 'x', at: '내일쯤' })).err);
  assert.ok((await m.rpc('tools/call', { name: 'rm_rf', arguments: {} })).error);
});
await check('Claude 앱이 끄면 같이 꺼지고, 이상한 글을 안 뱉는다', async () => {
  m.child.stdin.end();
  assert.ok(await until(() => m.child.exitCode !== null || m.child.signalCode, 20000));
  assert.deepEqual(m.badLines, []);
});
await check('비서가 꺼져 있으면 켜라고 알려 준다', async () => {
  const off = launch(path.join(T.TMP, 'no-such-bridge.json'));
  await off.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x' } });
  assert.match((await off.call('get_today')).err, /꺼져 있어서/);
  off.child.kill();
});

const dirs = [path.join(T.TMP, 'fake-claude')];
fs.mkdirSync(dirs[0], { recursive: true });
const cfg = path.join(dirs[0], 'claude_desktop_config.json');
const readCfg = () => JSON.parse(fs.readFileSync(cfg, 'utf8'));
await check('Claude 설정 파일: 다른 연결은 그대로 두고 우리 것만 넣고 뺀다', () => {
  const orig = { mcpServers: { other: { command: 'x', args: ['y'] } }, globalShortcut: 'Ctrl+Q' };
  fs.writeFileSync(cfg, JSON.stringify(orig));
  connect.install(T.ROOT, { dirs });
  assert.ok(readCfg().mcpServers['ai-biseo']);
  assert.deepEqual(readCfg().mcpServers.other, orig.mcpServers.other);
  assert.ok(fs.existsSync(cfg + '.bak'));
  connect.remove({ dirs });
  assert.deepEqual(readCfg(), orig);
});
await check('설정 파일이 깨져 있으면 건드리지 않는다', () => {
  fs.writeFileSync(cfg, '{ broken');
  assert.throws(() => connect.install(T.ROOT, { dirs }));
  assert.equal(fs.readFileSync(cfg, 'utf8'), '{ broken');
});
