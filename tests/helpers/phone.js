// 폰 두뇌(mobile/web/backend.js)를 화면 없이 띄운다. 체크메이트와 Claude 는 가짜 서버로 보낸다.
'use strict';
const path = require('node:path');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

let code = null;
function bundle() {
  if (!code) {
    code = buildSync({
      entryPoints: [path.join(__dirname, '..', '..', 'mobile', 'web', 'backend.js')],
      bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome100', logLevel: 'error',
      define: { CHECKMATE_URL: '__TEST_CHECKMATE_URL', CHECKMATE_KEY: '"fake-publishable-key"' },
    }).outputFiles[0].text;
  }
  return code;
}

function start({ checkmateUrl = 'http://127.0.0.1:1', claudeUrl = null, native = null, config = {}, hidden = false } = {}) {
  const store = new Map([['aibiseo.config', JSON.stringify(config)]]);
  if (claudeUrl) store.set('aibiseo.key.claude', JSON.stringify('sk-ant-fake-for-tests'));
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: (k) => void store.delete(k),
    key: (i) => [...store.keys()][i],
    get length() { return store.size; },
  };
  const timers = new Set();
  const g = {
    console, URL, URLSearchParams, Headers, Request, Response, AbortController, AbortSignal, TextEncoder, TextDecoder, Blob, FormData, ReadableStream, TransformStream, WebSocket, Event, EventTarget, crypto, atob, btoa, structuredClone, queueMicrotask, performance,
    setTimeout: (...a) => { const t = setTimeout(...a); timers.add(t); return t; },
    clearTimeout, clearInterval,
    setInterval: (...a) => { const t = setInterval(...a); timers.add(t); return t; },
    localStorage, __TEST_CHECKMATE_URL: checkmateUrl,
    navigator: { userAgent: 'test', onLine: true },
    location: { href: 'http://localhost/', protocol: 'http:', hostname: 'localhost', search: '', hash: '' },
    document: { hidden, visibilityState: hidden ? 'hidden' : 'visible', addEventListener() {}, removeEventListener() {} },
    addEventListener() {}, removeEventListener() {}, open() {},
    // 이 컴퓨터 밖으로는 절대 안 나간다
    fetch: (u, o) => {
      const url = new URL(typeof u === 'string' ? u : u.url || String(u));
      if (url.hostname === 'api.anthropic.com' && claudeUrl) return fetch(claudeUrl + url.pathname + url.search, o);
      if (url.hostname !== '127.0.0.1') return Promise.reject(new TypeError('blocked by test: ' + url.hostname));
      return fetch(u, o);
    },
  };
  g.window = g.self = g.globalThis = g;
  vm.runInNewContext(bundle(), g);
  const ai = g.createAIBackend({ kind: native ? 'android-app' : 'pwa', native, openSheet() {}, closeSheet() {} });
  const cards = [];
  const main = ai.assistantFor('main');
  if (main && main.onSay) main.onSay((d) => cards.push(d.card || d));
  return {
    ai, main, cards,
    config: () => JSON.parse(store.get('aibiseo.config') || '{}'),
    login: (email, password) => ai.assistantFor('login').login(email, password),
    stop: () => timers.forEach((t) => (clearTimeout(t), clearInterval(t))),
  };
}
module.exports = { start };
