// 공용 Haiku: 관리자가 승인한 사람은 자기 키 없이 우리 서버(/api/ai)를 거쳐 Claude Haiku 로 물어본다.
// - 누구인지는 체크메이트 로그인으로 확인한다 (로그인 토큰을 서버에 보낸다).
// - Anthropic 키는 서버(Vercel 환경 변수)에만 있고, 이 PC·폰에는 절대 오지 않는다.
// - PC(main.js)와 폰(backend.js)이 같이 쓴다: init(로그인 토큰 꺼내는 함수) 로 연결한다.
const URL_AI = (typeof process !== 'undefined' && process.env && process.env.AIBISEO_AI_URL) || 'https://ai-biseo-mocha.vercel.app/api/ai';

let getToken = async () => null;
// status: 'none'(신청 안 함) | 'pending' | 'approved' | 'denied' | 'unknown'(아직 모름·서버 오류)
let state = { status: 'unknown', admin: false, loggedIn: false, ready: false, error: '' };

function init(fn) {
  getToken = fn;
}

async function call(op, body = {}, timeoutMs = 20000) {
  const token = await getToken().catch(() => null);
  if (!token) {
    const e = new Error('체크메이트에 로그인해야 쓸 수 있어. 설정 → 일정 · 체크메이트에서 로그인해 줘.');
    e.code = 'LOGIN';
    throw e;
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(URL_AI, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ op, ...body }),
      signal: ctrl.signal,
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* 빈 응답 */
    }
    if (!res.ok) {
      const e = new Error(data.message || `서버 오류 (${res.status})`);
      e.code = data.code || String(res.status);
      throw e;
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('서버가 너무 오래 대답이 없어. 조금 있다가 다시 해 줘.');
    if (e instanceof TypeError) throw new Error('인터넷 연결을 확인해 줘.');
    throw e;
  } finally {
    clearTimeout(t);
  }
}

// 내 신청 상태 새로 받아 오기
async function refresh() {
  try {
    const r = await call('status');
    state = { status: r.status || 'none', admin: !!r.admin, loggedIn: true, ready: !!r.ready, error: '' };
  } catch (e) {
    state = { status: e.code === 'LOGIN' ? 'none' : 'unknown', admin: false, loggedIn: e.code !== 'LOGIN', ready: false, error: e.code === 'LOGIN' ? '' : e.message };
  }
  return state;
}

const view = () => ({ ...state });
const hasKey = () => state.status === 'approved' || state.admin;

async function request() {
  await call('request');
  return refresh();
}
async function cancel() {
  await call('cancel');
  return refresh();
}
// 관리자: 신청 목록 [{ user_id, email, status, requested_at }]
async function list() {
  return (await call('list')).list || [];
}
async function decide(userId, status) {
  await call('decide', { user_id: userId, status });
  return list();
}

/**
 * 물어보기 (lib/claude.js 의 ask 와 같은 모양)
 * @param {string} question
 * @param {{ history?: {role:'user'|'model', text:string}[], system?: string, image?: {mime:string,data:string}|null, effort?: string,
 *           tools?: object[], runTool?: (name:string, input:object) => Promise<any> }} opts
 *   tools·runTool: 비서 기능 도구 (lib/agent.js). 서버는 Claude 가 도구를 부르면 돌려주고, 여기서 실행해서 결과를 붙여 다시 묻는다.
 */
async function ask(question, { history = [], system = '', image = null, effort = 'low', tools = [], runTool = null } = {}) {
  if (runTool && tools.length) return askWithTools(question, { history, system, image, effort, tools, runTool });
  try {
    const r = await call(
      'ask',
      {
        question: String(question).slice(0, 4000),
        history: history.slice(-8).map((h) => ({ role: h.role === 'model' ? 'model' : 'user', text: String(h.text).slice(0, 4000) })),
        system: String(system).slice(0, 8000),
        image: image && image.data ? { mime: image.mime, data: image.data } : null,
        effort,
      },
      image ? 90000 : 60000,
    );
    return { text: r.text || '음… 대답을 못 만들었어. 다시 물어봐 줄래?', sources: r.sources || [], model: r.model };
  } catch (e) {
    if (e.code === 'NOT_APPROVED') state.status = 'none';
    throw e;
  }
}

async function askWithTools(question, { history, system, image, effort, tools, runTool }) {
  const content = image && image.data ? [{ type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data } }, { type: 'text', text: String(question).slice(0, 4000) }] : String(question).slice(0, 4000);
  const messages = [
    ...history.slice(-8).map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: String(h.text).slice(0, 4000) })),
    { role: 'user', content },
  ];
  while (messages.length > 1 && messages[0].role !== 'user') messages.shift();
  try {
    for (let i = 0; i < 8; i++) {
      const r = await call('ask', { messages, tools, system: String(system).slice(0, 8000), effort }, image ? 90000 : 60000);
      if (r.stop_reason !== 'tool_use') return { text: r.text || '음… 대답을 못 만들었어. 다시 물어봐 줄래?', sources: r.sources || [], model: r.model };
      messages.push({ role: 'assistant', content: r.content });
      const results = [];
      for (const block of r.content || []) {
        if (block.type !== 'tool_use') continue;
        try {
          const out = await runTool(block.name, block.input || {});
          results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(out === undefined ? { ok: true } : out).slice(0, 12000) });
        } catch (err) {
          results.push({ type: 'tool_result', tool_use_id: block.id, content: `실패: ${String((err && err.message) || err).slice(0, 300)}`, is_error: true });
        }
      }
      messages.push({ role: 'user', content: results });
    }
    return { text: '일이 너무 길어져서 여기서 멈췄어. 한 번에 조금씩 부탁해 줄래?', sources: [] };
  } catch (e) {
    if (e.code === 'NOT_APPROVED') state.status = 'none';
    throw e;
  }
}

// 수다 모드: 서버도 도구·검색 없이 짧게 (빠르게)
async function chat(text, { history = [], system = '' } = {}) {
  try {
    const r = await call(
      'ask',
      {
        chat: true,
        question: String(text).slice(0, 2000),
        history: history.slice(-12).map((h) => ({ role: h.role === 'model' ? 'model' : 'user', text: String(h.text).slice(0, 2000) })),
        system: String(system).slice(0, 4000),
      },
      25000,
    );
    return { text: r.text || '', model: r.model };
  } catch (e) {
    if (e.code === 'NOT_APPROVED') state.status = 'none';
    throw e;
  }
}

// 키를 넣는 방식이 아니어서 쓰지 않음 (ai.js 의 다른 AI 와 모양만 맞춘다)
const verifyAndSave = async () => {
  throw new Error('공용 Haiku 는 키 대신 관리자 승인으로 써. 설정에서 "신청하기"를 눌러 줘.');
};
const clearKey = () => {};

module.exports = { init, refresh, view, hasKey, request, cancel, list, decide, ask, chat, verifyAndSave, clearKey, MODEL: 'claude-haiku-5-5' };
