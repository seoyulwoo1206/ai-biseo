// main.js 바로 뒤에 붙는다. 앱 안쪽 이름(win, say, answer …)을 그대로 쓸 수 있다.
T.win = () => win;
ensureAutoStart = () => {}; // 시험이 '컴퓨터 켤 때 자동 실행'을 등록하지 않게
// 15초 동안 안 쓰면 집에 들어가서 창이 숨는다. 느린 컴퓨터에서는 시험 중간에 들어가 버리니까 집 모드 시험에서만 켠다
if (T.name !== 'home') saveConfig({ homeMode: false });
startRemote = () => {}; // 원격 연결은 remote 시험에서만
tickBrief = async () => {}; // 켜고 나서 저절로 뜨는 브리핑이 시험 화면을 덮지 않게
ipcMain.on('drag-start', () => clearInterval(dragTimer)); // 진짜 마우스를 따라가지 않게
apps.launch = (a) => void T.opened.push(a.name);
powerMonitor.getSystemIdleTime = () => 0; // 사람이 자리에 있다고 친다
const keep = keepOnScreen;
T.keepOnScreen = keep;
keepOnScreen = (x, y) => ({ x, y }); // 창을 화면 밖에 둔 채로

// 켜지고, 인사가 끝나고, 미리 만드는 창이 준비될 때까지
async function __ready() {
  await until(() => win && !win.isDestroyed() && !win.webContents.isLoading(), 30000);
  await until(() => js('!!window.__t && !!document.querySelector("#stage")').catch(() => false), 20000);
  win.webContents.setAudioMuted(true);
  // 다른 시험 창이 초점을 가져가도 '바깥을 눌렀다'고 여기지 않게, 바깥 누르기는 T.blur() 로만
  const blur = win.listeners('blur');
  win.removeAllListeners('blur');
  T.blur = () => blur.forEach((f) => f());
  await wait(1500);
  // 처음 3D 를 그리느라 화면이 멈칫하는 동안에는 시작하지 않는다: 빨리 대답하는 게 다섯 번 이어질 때까지 (느린 컴퓨터는 길어야 60초)
  let calm = 0;
  await until(async () => {
    const t0 = Date.now();
    await js('1');
    calm = Date.now() - t0 < 100 ? calm + 1 : 0;
    return calm >= 5;
  }, 20000, 100);
}
T.hidden = () => js('document.getElementById("bubble").classList.contains("hidden")');
T.close = async () => {
  await js('document.querySelector("#bubble .b-close")?.click(); true');
  await until(T.hidden, 3000);
};
T.text = (sel) => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
T.openSettings = async () => {
  for (let i = 0; i < 5 && (!settingsWin || settingsWin.isDestroyed()); i++) {
    toggleSettings();
    await wait(900);
  }
  await until(() => settingsWin && !settingsWin.webContents.isLoading() && settingsWin.isVisible(), 8000);
  await wait(400);
  return (code) => settingsWin.webContents.executeJavaScript(code);
};
// 로그인된 가짜 체크메이트
T.login = async (todos = []) => {
  const u = T.cm.addUser('user@example.test', 'test-pass');
  T.cm.db.todos = todos.map((t, i) => ({ user_id: u.id, done: false, remind_at: null, memo: null, goal_id: T.cm.db.goals.find((g) => g.user_id === u.id).id, date: checkmate.dateKey(), position: i, ...t }));
  await checkmate.signIn('user@example.test', 'test-pass');
  await refresh();
  return u;
};
