// 가짜 체크메이트(Supabase): 로그인·계정 정보·할 일 표·Haiku 횟수 함수를 이 컴퓨터 안에서만 흉내 낸다.
// 진짜 서버에는 절대 묻지 않는다.
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const realtime = require('./fake-realtime');

const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

async function start() {
  const users = new Map(); // email → { id, email, password, meta }
  const sessions = new Map(); // access → { sid, uid }  /  refresh → { sid, uid }
  const refreshes = new Map();
  const live = new Set(); // 살아 있는 로그인(세션) id
  const db = { todos: [], goals: [], day_events: [], d_days: [], access: [], admins: new Set(), usage: new Map() };
  const log = [];
  const opt = { noUsageFunction: false, userStatus: 0 };

  const addUser = (email, password, meta = {}) => {
    const u = { id: crypto.randomUUID(), email, password, meta };
    users.set(email, u);
    db.goals.push({ id: crypto.randomUUID(), user_id: u.id, name: '공부', archived_at: null });
    return u;
  };
  const byId = (id) => [...users.values()].find((u) => u.id === id);
  const view = (u) => ({ id: u.id, email: u.email, user_metadata: { ...u.meta } });
  const mint = (u, sid = crypto.randomUUID()) => {
    live.add(sid);
    const access_token = 'at-' + crypto.randomBytes(12).toString('hex');
    const refresh_token = 'rt-' + crypto.randomBytes(12).toString('hex');
    sessions.set(access_token, { sid, uid: u.id });
    refreshes.set(refresh_token, { sid, uid: u.id });
    return { access_token, refresh_token, expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: view(u) };
  };

  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const body = raw ? JSON.parse(raw) : {};
      if (req.method === 'OPTIONS') return res.writeHead(200).end();
      const single = /pgrst\.object/.test(req.headers.accept || ''); // supabase-js 의 .single()
      const send = (code, obj) => {
        if (single && Array.isArray(obj)) {
          if (obj.length !== 1) [code, obj] = [406, { message: 'no rows' }];
          else obj = obj[0];
        }
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(obj === undefined ? '' : JSON.stringify(obj));
      };
      log.push({ method: req.method, path: url.pathname, search: url.search, body: raw });
      const token = String(req.headers.authorization || '').replace('Bearer ', '');
      const s = sessions.get(token);
      const me = s && live.has(s.sid) ? byId(s.uid) : null;

      if (url.pathname === '/auth/v1/token') {
        if (url.searchParams.get('grant_type') === 'password') {
          const u = users.get(body.email);
          return u && u.password === body.password ? send(200, mint(u)) : send(400, { error_description: 'Invalid login credentials' });
        }
        const r = refreshes.get(body.refresh_token);
        if (!r || !live.has(r.sid)) return send(400, { error_description: 'Invalid Refresh Token' });
        refreshes.delete(body.refresh_token);
        return send(200, mint(byId(r.uid), r.sid));
      }
      if (url.pathname === '/auth/v1/user' && opt.userStatus) return send(opt.userStatus, { msg: 'down' });
      if (!me) return send(401, { message: 'JWT invalid' });
      if (url.pathname === '/auth/v1/user') {
        if (req.method === 'PUT') Object.assign(me.meta, body.data || {});
        return send(200, view(me));
      }
      if (url.pathname === '/auth/v1/logout') {
        // 진짜와 같다: scope 를 안 적으면 모든 기기에서 로그아웃
        const scope = url.searchParams.get('scope') || 'global';
        if (scope === 'local') live.delete(s.sid);
        else for (const x of sessions.values()) if (x.uid === me.id) live.delete(x.sid);
        return send(204);
      }
      const m = url.pathname.match(/^\/rest\/v1\/(.+)$/);
      if (!m) return send(404, { message: 'not found' });
      const eq = (k) => (url.searchParams.get(k) || '').replace(/^eq\./, '');
      if (m[1] === 'rpc/aibiseo_ai_is_admin') return send(200, db.admins.has(me.email));
      if (m[1] === 'rpc/aibiseo_ai_take') {
        if (opt.noUsageFunction) return send(404, { message: 'Could not find the function public.aibiseo_ai_take(p_limit) in the schema cache' });
        // mobile/server/ai_access.sql 의 함수와 같은 규칙
        const u = db.usage.get(me.id);
        const used = u && u.day === today() ? u.count : 0;
        if (used >= body.p_limit) return send(200, null);
        db.usage.set(me.id, { day: today(), count: used + 1 });
        return send(200, used + 1);
      }
      if (m[1] === 'aibiseo_ai_access') return send(200, db.access.filter((a) => a.user_id === me.id));
      const table = db[m[1]];
      if (!Array.isArray(table)) return send(404, { message: 'no table ' + m[1] });
      // 보안 규칙(RLS): 자기 것만
      let rows = table.filter((r) => !r.user_id || r.user_id === me.id);
      for (const k of ['id', 'date']) if (eq(k) && /^eq\./.test(url.searchParams.get(k))) rows = rows.filter((r) => r[k] === eq(k));
      if (req.method === 'GET') return send(200, rows);
      if (req.method === 'POST') {
        const row = { id: crypto.randomUUID(), done: false, remind_at: null, memo: null, ...body };
        table.push(row);
        return send(201, [row]);
      }
      if (req.method === 'PATCH') {
        rows.forEach((r) => Object.assign(r, body));
        return send(200, rows);
      }
      if (req.method === 'DELETE') {
        db[m[1]] = table.filter((r) => !rows.includes(r));
        return send(200, rows);
      }
      send(405, {});
    });
  });
  const live2 = realtime.attach(srv);
  srv.keepAliveTimeout = 120000; // 느린 컴퓨터에서 쓰던 연결이 중간에 끊기지 않게
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    realtime: live2,
    url: `http://127.0.0.1:${srv.address().port}`,
    key: 'fake-publishable-key',
    db, users, log, opt, addUser, today,
    signIn: (email) => mint(users.get(email)), // 체크메이트 앱이나 PC 비서가 로그인한 것
    alive: (session) => live.has((sessions.get(session.access_token) || {}).sid),
    close: () => new Promise((r) => (srv.closeAllConnections(), srv.close(r))),
  };
}

module.exports = { start, today };
