// 시험용 시작점: electron tests/app/entry.js <시험 이름>
// - 시험마다 자기만의 임시 폴더를 쓴다 → 진짜 설정·키·알람·캐릭터를 절대 안 건드리고, 여러 개를 같이 돌릴 수 있다.
// - 진짜 앱 파일(main.js)은 그대로 읽고, 시험 코드(tests/app/suites/<이름>.js)를 그 뒤에 붙여서 돌린다.
//   그래서 배포용 코드에는 시험이 한 줄도 없어도, 시험은 창·타이머 같은 앱 안쪽을 볼 수 있다.
'use strict';
const { app } = require('electron');
process.on('uncaughtException', (e) => finish(e));
process.on('unhandledRejection', (e) => finish(e));
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const name = process.argv[process.argv.length - 1];
const TOOL = process.argv.includes('--tool'); // 시험이 아니라 재는 도구 (tools/)
const suite = path.join(__dirname, TOOL ? 'tools' : 'suites', `${name}.js`);
const TMP = process.env.AIBISEO_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), `aibiseo-test-${name}-`));
app.setPath('userData', TMP);
app.setAppPath && app.setAppPath(ROOT);
// 화면 밖 창도 '가려진 창'으로 여겨 멈추지 않게
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

function out(o) {
  o.at = Math.round(process.uptime());
  fs.writeSync(1, `@@TEST ${JSON.stringify(o)}\n`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
var count = 0;
var failed = 0;
const T = {
  assert,
  wait,
  TMP,
  ROOT,
  path,
  // 캐릭터 창 안에서 실행 (누르기·읽기)
  js: (code) => T.win().webContents.executeJavaScript(code),
  // 하나를 확인한다. 틀려도 다음 것을 이어서 보고, 끝에 실패로 끝낸다.
  async check(title, fn) {
    count++;
    try {
      await fn();
      out({ name: title, ok: true });
    } catch (e) {
      failed++;
      out({ name: title, ok: false, error: String((e && e.stack) || e).slice(0, 1500) });
    }
  },
  // 조건이 맞을 때까지 기다린다 (바쁜 컴퓨터에서도 흔들리지 않게)
  async until(fn, ms = 8000, step = 50) {
    ms *= 3; // 다른 일로 바쁜 컴퓨터에서는 서너 배 느려진다. 되는 순간 바로 넘어가니까 평소엔 안 느려진다
    const t0 = Date.now();
    for (;;) {
      const v = await fn();
      if (v || Date.now() - t0 > ms) return v;
      await wait(step);
    }
  },
};
var finished = false;
function finish(error) {
  if (finished) return;
  finished = true;
  if (error) {
    failed++;
    out({ name: '시험이 끝까지 돌기', ok: false, error: String((error && error.stack) || error).slice(0, 1500) });
  }
  out({ done: true, count, failed });
  app.exit(failed || (!count && !TOOL) ? 1 : 0);
}
setTimeout(() => finish(new Error('시간이 너무 오래 걸림')), Number(process.env.AIBISEO_TEST_LIMIT || 240) * 1000);
global.__T = T;
global.__finish = finish;

const source = fs.readFileSync(suite, 'utf8');

if (source.startsWith('// @standalone')) {
  // 앱 없이 크로뮴 창만 쓰는 시험
  app.whenReady().then(() => require(suite)(T)).then(() => finish(), finish);
} else {
  const MAIN = path.join(ROOT, 'main.js');
  const setup = fs.readFileSync(path.join(__dirname, 'setup.js'), 'utf8');
  const fakeNet = require('../helpers/fake-net');
  T.net = globalThis.fetch = fakeNet.make(globalThis.fetch);
  T.fakeNet = fakeNet;

  // 체크메이트 주소는 가짜 서버로
  const cm = require('../helpers/fake-checkmate').start().then((c) => (T.cm = c));
  const read = fs.readFileSync;
  fs.readFileSync = function (file, ...rest) {
    if (typeof file === 'string' && path.basename(file) === 'checkmate.config.json') return JSON.stringify(T.cm ? { url: T.cm.url, key: T.cm.key } : { url: 'http://127.0.0.1:1', key: 'x' });
    return read.call(this, file, ...rest);
  };

  // 화면·단축키·밖으로 여는 것은 가짜로: 시험이 사용자의 화면과 브라우저를 건드리지 않게
  const real = require('electron');
  T.opened = [];
  T.shortcuts = new Map();
  function TestWindow(opts = {}) {
    const main = opts.transparent && opts.alwaysOnTop && opts.skipTaskbar && opts.width === 320;
    if (!main) {
      // 설정 창은 초점을 잃으면 닫힌다. 같이 도는 다른 시험 창이 초점을 가져가도 안 닫히게
      const p = new real.BrowserWindow(opts);
      const on = p.on.bind(p);
      p.on = (ev, fn) => (ev === 'blur' ? p : on(ev, fn));
      return p;
    }
    const w = new real.BrowserWindow({ ...opts, x: -4000, y: 0 });
    const open = w.loadFile.bind(w);
    w.loadFile = () => open(patchedPage());
    return w;
  }
  Object.setPrototypeOf(TestWindow, real.BrowserWindow);
  const fake = Object.create(real, {
    BrowserWindow: { value: TestWindow },
    globalShortcut: { value: { register: (k, fn) => (T.shortcuts.set(k, fn), true), unregisterAll: () => T.shortcuts.clear() } },
    shell: { value: { openExternal: async (u) => void T.opened.push(u), openPath: async (p) => void T.opened.push(p), trashItem: async (p) => fs.rmSync(p) } },
  });
  const load = Module._load;
  Module._load = function (request, parent, ...rest) {
    if (request === 'electron' && parent && path.resolve(parent.filename) === MAIN) return fake;
    return load.call(this, request, parent, ...rest);
  };

  // 앱 파일은 디스크에서 그대로 읽고, 시험에 필요한 창구만 읽는 순간에 끼워 넣는다 (파일은 안 바뀐다)
  const patch = (text, from, to, file) => {
    text = text.replaceAll('\r\n', '\n'); // GitHub 의 윈도우는 받을 때 줄 끝을 바꾼다
    if (text.split(from).length !== 2) throw new Error(`${file} 에서 시험이 붙을 자리를 못 찾았어: ${from}`);
    return text.replace(from, () => to);
  };
  // 시험하는 동안 사용자가 진짜 마우스를 움직여도 시험 창에는 안 닿게 (시험이 보내는 입력은 그대로 닿는다)
  app.on('browser-window-created', (_e, w) => w.setIgnoreMouseEvents(true));

  // 캐릭터 화면(index.html)만 임시 폴더에 복사해서 창구를 붙인다. 다른 화면은 진짜 파일을 그대로 연다.
  function patchedPage() {
    const from = path.join(ROOT, 'renderer');
    const to = path.join(TMP, 'renderer');
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) fs.writeFileSync(path.join(to, f), read(path.join(from, f))); // cpSync 는 한글 경로에서 꺼진다
    const edit = (f, fn) => fs.writeFileSync(path.join(to, f), fn(read(path.join(from, f), 'utf8')));
    edit('renderer.js', (t) => t + '\nwindow.__t = { on: () => homeOn, idle: () => (lastUsed = -1e9), used: () => (lastUsed = performance.now()), sleep: () => setSleeping(true) };\n');
    const three = require('node:url').pathToFileURL(path.join(ROOT, 'node_modules', 'three')).href;
    edit('char3d.js', (t) => patch(patch(t, '    lastDraw = t;\n', '    lastDraw = t;\n    window.__draws = (window.__draws || 0) + 1;\n', 'char3d.js'), "'../node_modules/three/", `'${three}/`, 'char3d.js'));
    return path.join(to, 'index.html');
  }

  const compile = Module.prototype._compile;
  Module.prototype._compile = function (content, file, ...rest) {
    if (path.resolve(file) !== MAIN) return compile.call(this, content, file, ...rest);
    content = patch(content, "const CHAR_DIR = path.join(__dirname, 'characters');", 'const CHAR_DIR = global.__T.path.join(global.__T.TMP, "characters");', 'main.js');
    const tail = `\n;(() => { const T = global.__T; const { assert, wait, check, until, js } = T;\nT.name = ${JSON.stringify(name)};\n${setup}\n;(async () => { await __ready();\n${source}\n})().then(() => global.__finish(), global.__finish); })();`;
    return compile.call(this, content + tail, file, ...rest);
  };
  cm.catch(finish);
  require(MAIN);
}
