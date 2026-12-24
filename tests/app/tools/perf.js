// 속도 재기 (시험이 아니라 재는 도구): npx electron tests/app/entry.js --tool perf   (짧게: PERF_QUICK=1)
// 프로세스별 CPU(가만히 있을 때·커서 움직일 때), 캐릭터 화면 초당 그림 수, 창 여는 시간
const cpu = () => {
  const by = {};
  for (const m of app.getAppMetrics()) by[m.type] = Math.round(((by[m.type] || 0) + m.cpu.percentCPUUsage) * 10) / 10;
  return by;
};
const fps = () =>
  Promise.race([
    win.webContents.executeJavaScript('new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(Math.round(n / 2)); }; requestAnimationFrame(f); })'),
    wait(4000).then(() => 'rAF stopped'),
  ]);
const draws = async (ms) => {
  const a = await win.webContents.executeJavaScript('window.__draws || 0');
  await wait(ms);
  const b = await win.webContents.executeJavaScript('window.__draws || 0');
  return Math.round(((b - a) * 1000) / ms);
};
// 코어 하나 = 100% 로 센 CPU (모든 프로세스 합)
const coreSum = () => app.getAppMetrics().reduce((t, m) => t + m.cpu.cumulativeCPUUsage, 0);
const measure = async (label, setup) => {
  await win.webContents.executeJavaScript(setup);
  await wait(1500);
  cpu();
  const c0 = coreSum();
  const d = await draws(6000);
  const core = Math.round(((coreSum() - c0) / 6) * 1000) / 10;
  console.log(`PERF ${label}: draws/s ${d} | one core ${core}% | cpu %`, JSON.stringify(cpu()));
};
await wait(4000);
if (process.env.PERF_QUICK) {
  await wait(14000); // 켤 때 인사·말풍선이 끝날 때까지
  // 짧게: 가만히 12초 · 커서 움직임 8초 (코어 하나 = 100%)
  const sum = () => app.getAppMetrics().reduce((t, m) => t + m.cpu.cumulativeCPUUsage, 0);
  const d0 = await win.webContents.executeJavaScript('window.__draws || 0');
  let c0 = sum();
  await wait(12000);
  const idle = Math.round(((sum() - c0) / 12) * 1000) / 10;
  const d1 = await win.webContents.executeJavaScript('window.__draws || 0');
  c0 = sum();
  const t0 = Date.now();
  for (let i = 0; Date.now() - t0 < 8000; i++) {
    win.webContents.send('cursor', { x: 60 + (i % 40) * 4, y: 80 + Math.sin(i / 5) * 40 });
    await wait(33);
  }
  const mv = Math.round(((sum() - c0) / 8) * 1000) / 10;
  const d2 = await win.webContents.executeJavaScript('window.__draws || 0');
  console.log(`PERFQ idle ${idle}% (${Math.round((d1 - d0) / 12)}/s) | cursor ${mv}% (${Math.round((d2 - d1) / 8)}/s)`);
  return;
}
{
  const snap = () => Object.fromEntries(app.getAppMetrics().map((m) => [m.pid, { t: m.type + (m.name ? ':' + m.name : ''), c: m.cpu.cumulativeCPUUsage }]));
  const a0 = snap();
  await wait(8000);
  const a1 = snap();
  const rows = Object.entries(a1).map(([pid, v]) => `${v.t} ${Math.round(((v.c - ((a0[pid] || {}).c || 0)) / 8) * 1000) / 10}%`);
  console.log('PERF by process (one core %):', rows.join(' | '));
}
await measure('idle', 'true');
// 커서가 움직이는 동안
const moveFor = async (ms) => {
  const t0 = Date.now();
  let i = 0;
  while (Date.now() - t0 < ms) {
    win.webContents.send('cursor', { x: 60 + (i % 40) * 4, y: 80 + Math.sin(i / 5) * 40 });
    i++;
    await wait(30);
  }
};
cpu();
const m0 = coreSum();
const mv = draws(4000);
await moveFor(4000);
console.log('PERF moving cursor (new): draws/s', await mv, `| one core ${Math.round(((coreSum() - m0) / 4) * 1000) / 10}%`, '| cpu %', JSON.stringify(cpu()));
// 창 여는 시간 (누른 순간 → 화면에 보일 때까지)
const untilVisible = async (get) => {
  for (let i = 0; i < 250; i++) {
    const w = get();
    if (w && !w.isDestroyed() && w.isVisible()) return;
    await wait(20);
  }
};
await wait(4000); // 미리 만들어 두기를 기다린다
for (let i = 0; i < 3; i++) {
  const t0 = Date.now();
  toggleSettings();
  await untilVisible(() => settingsWin);
  console.log(`PERF settings open #${i + 1}: ${Date.now() - t0}ms`);
  closeSettings();
  await wait(2500);
}
for (let i = 0; i < 2; i++) {
  const t0 = Date.now();
  openAsk();
  await untilVisible(() => askWin);
  console.log(`PERF ask open #${i + 1}: ${Date.now() - t0}ms`);
  closeAsk();
  await wait(2500);
}
// 잠든 상태
await measure('sleeping (new)', 'window.__t.sleep(); true');
