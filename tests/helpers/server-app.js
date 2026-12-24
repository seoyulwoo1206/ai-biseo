// mobile/server/api 의 진짜 서버 코드를 이 컴퓨터에서 띄운다 (주소 연결은 mobile/build.mjs 의 vercel.json 과 같다).
'use strict';
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');

const API = path.join(__dirname, '..', '..', 'mobile', 'server', 'api');
const STEP = {
  '/register': 'register',
  '/authorize': 'authorize',
  '/token': 'token',
  '/.well-known/oauth-protected-resource': 'meta-pr',
  '/.well-known/oauth-authorization-server': 'meta-as',
};

// realPc: 가짜 PC 대신 진짜 실시간 채널로 부탁한다 (진짜 PC 코드까지 이어서 시험할 때)
async function start(checkmate, { realPc = false } = {}) {
  process.env.AIBISEO_SECRET = 'test-secret-only-for-npm-test-0123456789';
  // 배포할 때 만들어지는 _sb.json 대신 가짜 체크메이트 주소
  const load = Module._load;
  Module._load = function (request, ...rest) {
    if (request === './_sb.json') return { url: checkmate.url, key: checkmate.key };
    return load.call(this, request, ...rest);
  };
  for (const f of Object.keys(require.cache)) if (f.startsWith(API)) delete require.cache[f];
  const L = require(path.join(API, '_lib.js'));
  const mods = { oauth: require(path.join(API, 'oauth.js')), mcp: require(path.join(API, 'mcp.js')), ai: require(path.join(API, 'ai.js')) };
  Module._load = load;

  // PC 비서: 지금 듣고 있는 채널로 온 부탁만 받는다
  const pc = { channel: null, calls: [] };
  // 진짜 서버는 PC 대답을 7초까지만 기다린다. 느린 컴퓨터에서 시험할 때는 더 기다린다 (일부러 짧게 준 것은 그대로)
  const askPc = L.askPc;
  if (realPc) L.askPc = (channel, name, args, client, ms = 7000) => askPc(channel, name, args, client, ms >= 2500 ? 40000 : ms);
  else L.askPc = async (channel, name, args, client) => {
    if (!channel || channel !== pc.channel) return { offline: true };
    pc.calls.push({ name, args, client });
    return { ok: true, result: { done: name } };
  };

  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (STEP[url.pathname]) {
      url.searchParams.set('step', STEP[url.pathname]);
      req.url = '/api/oauth' + url.search;
      return mods.oauth(req, res);
    }
    if (url.pathname === '/mcp') return mods.mcp(req, res);
    if (url.pathname === '/api/ai') return mods.ai(req, res);
    res.statusCode = 404;
    res.end();
  });
  srv.keepAliveTimeout = 120000; // 느린 컴퓨터에서 쓰던 연결이 중간에 끊기지 않게
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;

  const register = async (redirect, name = 'ChatGPT') => {
    const r = await fetch(`${base}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: [redirect] }) });
    return { status: r.status, ...(await r.json()) };
  };
  const pkce = () => {
    const verifier = crypto.randomBytes(32).toString('base64url');
    return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
  };
  const authorizeUrl = (client_id, redirect, challenge, extra = {}) =>
    `${base}/authorize?` + new URLSearchParams({ response_type: 'code', client_id, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state: 's1', ...extra });
  const token = async (form) => {
    const r = await fetch(`${base}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
    return { status: r.status, body: await r.json() };
  };
  // 로그인 화면을 거쳐 코드까지 (토큰으로 바꾸기 전)
  const login = async (email, password, redirect = 'https://chatgpt.com/cb') => {
    const c = await register(redirect);
    const p = pkce();
    const r = await fetch(`${base}/authorize`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: c.client_id, redirect_uri: redirect, code_challenge: p.challenge, code_challenge_method: 'S256', state: 's1', email, password }),
    });
    const loc = r.headers.get('location');
    return { status: r.status, code: loc && new URL(loc).searchParams.get('code'), form: { grant_type: 'authorization_code', client_id: c.client_id, redirect_uri: redirect, code_verifier: p.verifier } };
  };
  const connect = async (email, password) => {
    const l = await login(email, password);
    return (await token({ ...l.form, code: l.code })).body;
  };
  const mcp = async (access, name, args = {}) => {
    const r = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const body = await r.json();
    return { status: r.status, body, isError: !!(body.result && body.result.isError), text: body.result ? body.result.content[0].text : '' };
  };
  return { base, L, pc, register, pkce, authorizeUrl, token, login, connect, mcp, close: () => new Promise((r) => (srv.closeAllConnections(), srv.close(r))) };
}

module.exports = { start };
