// 공용 Haiku: POST /api/ai  { op, ... }   (Authorization: Bearer <체크메이트 로그인 토큰>)
// - 관리자가 승인한 사람만 서버의 Anthropic 키(Vercel 환경 변수 ANTHROPIC_API_KEY)로 Claude Haiku 에게 물어본다.
// - 신청·승인은 체크메이트 Supabase 의 aibiseo_ai_access 표에 (mobile/server/ai_access.sql).
//   표는 그 사람 토큰으로만 읽고 쓴다 → 체크메이트 보안 규칙(RLS)이 "자기 신청만 / 승인은 관리자만"을 지켜 준다.
// - 키는 응답·로그에 절대 넣지 않는다.
// op: status | request | cancel | list(관리자) | decide(관리자) | ask
'use strict';
const SDK = require('@anthropic-ai/sdk');
const { readBody, json, cors, sbUser, sbRest } = require('./_lib');

const Anthropic = SDK.Anthropic || SDK.default;
const MODEL = 'claude-haiku-5-5';
const TABLE = 'aibiseo_ai_access';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const TOOL_NAME = /^[a-z][a-z0-9_]{0,39}$/;

// PC·폰이 보낸 비서 기능 도구 정의 (실행은 PC·폰이 한다. 서버는 Claude 에게 건네기만)
function clientTools(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 16)
    .filter((t) => t && TOOL_NAME.test(t.name) && t.name !== 'web_search' && t.input_schema && typeof t.input_schema === 'object' && JSON.stringify(t.input_schema).length < 4000)
    .map((t) => ({ name: t.name, description: String(t.description || '').slice(0, 1200), input_schema: t.input_schema }));
}

// 도구를 쓰는 대화는 PC·폰이 메시지 전체(도구 결과 포함)를 들고 다닌다
function rawMessages(list) {
  if (!Array.isArray(list) || !list.length || list.length > 40) return null;
  const ok = list.every((m) => m && (m.role === 'user' || m.role === 'assistant') && (typeof m.content === 'string' || Array.isArray(m.content)));
  return ok ? list.map((m) => ({ role: m.role, content: m.content })) : null;
}

function fail(res, code, errCode, message) {
  return json(res, code, { code: errCode, message });
}

// 표·함수를 아직 안 만들었을 때 나는 오류
const noTable = (e) => /aibiseo_ai_(access|is_admin)/.test(String(e.message)) && /does not exist|Could not find|schema cache/i.test(String(e.message));

async function isAdmin(token) {
  try {
    return (await sbRest(token, 'POST', 'rpc/aibiseo_ai_is_admin', {})) === true;
  } catch (e) {
    if (noTable(e)) return false;
    throw e;
  }
}

async function myStatus(token, uid) {
  const rows = await sbRest(token, 'GET', `${TABLE}?select=status&user_id=eq.${uid}`);
  return Array.isArray(rows) && rows[0] ? rows[0].status : 'none';
}

function friendly(e) {
  const m = String((e && e.message) || e);
  if (e instanceof Anthropic.AuthenticationError) return '서버의 Claude 키가 맞지 않아. 관리자에게 알려 줘.';
  if (/usage limit|credit|balance|billing|spend/i.test(m)) return '이번 달 공용 Haiku 사용 한도가 다 찼어. 관리자에게 알려 줘.';
  if (e instanceof Anthropic.RateLimitError) return '지금 너무 많이 물어보고 있나 봐. 조금 있다가 다시 해 줘.';
  if (e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError) return 'Claude 서버가 잠깐 아픈가 봐. 조금 있다가 다시 해 줘.';
  if (e instanceof Anthropic.BadRequestError) return `요청이 거절됐어: ${m.slice(0, 100)}`;
  return `Claude 오류: ${m.slice(0, 100)}`;
}

async function askHaiku(body) {
  const key = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (!key) {
    const e = new Error('관리자가 아직 서버에 Claude 키를 안 넣었어.');
    e.code = 'NO_SERVER_KEY';
    throw e;
  }
  const raw = rawMessages(body.messages);
  const question = String(body.question || '').slice(0, 4000).trim();
  if (!question && !raw) throw Object.assign(new Error('질문이 비었어.'), { code: 'BAD' });
  const history = (Array.isArray(body.history) ? body.history : [])
    .slice(-8)
    .filter((h) => h && typeof h.text === 'string' && h.text.trim())
    .map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text.slice(0, 4000) }));
  const img = body.image && typeof body.image.data === 'string' && MIMES.has(body.image.mime) ? body.image : null;
  const content = img ? [{ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.data } }, { type: 'text', text: question }] : question;
  const messages = raw || [...history, { role: 'user', content }];
  // 대화가 user 로 시작하고 번갈아 오게 (앞쪽이 assistant 면 뺀다)
  while (messages.length > 1 && messages[0].role !== 'user') messages.shift();
  const extra = clientTools(body.tools);
  const effort = ['low', 'medium', 'high'].includes(body.effort) ? body.effort : 'low';
  const api = new Anthropic({ apiKey: key, timeout: (img ? 55 : 45) * 1000, maxRetries: 1 });
  const chat = body.chat === true; // 수다 모드: 도구·검색 없이 짧게 (빠르게)
  const params = {
    model: MODEL,
    max_tokens: chat ? 400 : 8000,
    system: String(body.system || '').slice(0, 8000),
    output_config: { effort },
    tools: chat ? [] : [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }, ...extra],
  };
  if (chat) delete params.tools;
  let res;
  try {
    res = await api.beta.messages.create({ ...params, messages });
    for (let i = 0; i < 3 && res.stop_reason === 'pause_turn'; i++) {
      messages.push({ role: 'assistant', content: res.content });
      res = await api.beta.messages.create({ ...params, messages });
    }
  } catch (e) {
    throw Object.assign(new Error(friendly(e)), { code: 'CLAUDE' });
  }
  if (res.stop_reason === 'refusal') return { text: '그건 내가 대답하기 어려운 질문이야. 다른 걸 물어봐 줄래?', sources: [], model: res.model };
  // 비서 기능 도구를 부르면: 그대로 돌려줘서 PC·폰이 실행하고 결과를 붙여 다시 묻게 한다
  if (res.stop_reason === 'tool_use') return { stop_reason: 'tool_use', content: res.content, model: res.model };
  const texts = [];
  const sources = [];
  for (const block of res.content) {
    if (block.type !== 'text') continue;
    texts.push(block.text);
    for (const c of block.citations || []) {
      if (c.url && /^https?:\/\//.test(c.url) && !sources.some((s) => s.url === c.url)) sources.push({ title: String(c.title || '출처').slice(0, 30), url: c.url });
    }
  }
  return { text: texts.join('').trim(), sources: sources.slice(0, 3), model: res.model };
}

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return json(res, 204, {});
  if (req.method !== 'POST') return fail(res, 405, 'METHOD', 'POST only');
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return fail(res, 401, 'LOGIN', '체크메이트에 로그인해야 써.');
  let body;
  try {
    body = await readBody(req, 6 * 1024 * 1024);
  } catch {
    return fail(res, 413, 'TOO_BIG', '사진이 너무 커. 영역을 좁혀서 다시 찍어 줘.');
  }
  const user = await sbUser(token).catch(() => null);
  if (!user || !user.id) return fail(res, 401, 'LOGIN', '로그인이 끝났어. 체크메이트에 다시 로그인해 줘.');
  const uid = user.id;
  try {
    switch (body.op) {
      case 'status': {
        const [status, admin] = await Promise.all([myStatus(token, uid), isAdmin(token)]);
        return json(res, 200, { status, admin, ready: !!(process.env.ANTHROPIC_API_KEY || '').trim() });
      }
      case 'request': {
        const status = await myStatus(token, uid);
        if (status === 'pending' || status === 'approved') return json(res, 200, { status });
        if (status === 'denied') await sbRest(token, 'DELETE', `${TABLE}?user_id=eq.${uid}`); // 거절됐으면 다시 신청
        await sbRest(token, 'POST', TABLE, { user_id: uid, email: user.email || '', status: 'pending' }, 'return=minimal');
        return json(res, 200, { status: 'pending' });
      }
      case 'cancel':
        await sbRest(token, 'DELETE', `${TABLE}?user_id=eq.${uid}`);
        return json(res, 200, { status: 'none' });
      case 'list': {
        if (!(await isAdmin(token))) return fail(res, 403, 'NOT_ADMIN', '관리자만 볼 수 있어.');
        const list = await sbRest(token, 'GET', `${TABLE}?select=user_id,email,status,requested_at,decided_at&order=requested_at.desc&limit=200`);
        return json(res, 200, { list });
      }
      case 'decide': {
        if (!(await isAdmin(token))) return fail(res, 403, 'NOT_ADMIN', '관리자만 승인할 수 있어.');
        const target = String(body.user_id || '');
        if (!UUID.test(target)) return fail(res, 400, 'BAD', '누구인지 모르겠어.');
        if (body.status === 'remove') await sbRest(token, 'DELETE', `${TABLE}?user_id=eq.${target}`);
        else if (body.status === 'approved' || body.status === 'denied') {
          await sbRest(token, 'PATCH', `${TABLE}?user_id=eq.${target}`, { status: body.status, decided_at: new Date().toISOString() }, 'return=minimal');
        } else return fail(res, 400, 'BAD', '승인·거절만 할 수 있어.');
        return json(res, 200, { ok: true });
      }
      case 'ask': {
        const [status, admin] = await Promise.all([myStatus(token, uid), isAdmin(token)]);
        if (status !== 'approved' && !admin) return fail(res, 403, 'NOT_APPROVED', status === 'pending' ? '아직 관리자가 승인 안 했어. 조금만 기다려 줘.' : '공용 Haiku 는 관리자 승인을 받아야 써. 설정 → AI 연결에서 신청해 줘.');
        return json(res, 200, await askHaiku(body));
      }
      default:
        return fail(res, 400, 'BAD', '알 수 없는 요청이야.');
    }
  } catch (e) {
    if (noTable(e)) return fail(res, 503, 'NO_TABLE', '관리자가 아직 신청 표를 안 만들었어.');
    if (e.code === 'NO_SERVER_KEY') return fail(res, 503, e.code, e.message);
    if (e.code === 'CLAUDE' || e.code === 'BAD') return fail(res, e.code === 'BAD' ? 400 : 502, e.code, e.message);
    return fail(res, 500, 'SERVER', `서버 오류: ${String(e.message).slice(0, 120)}`);
  }
};
