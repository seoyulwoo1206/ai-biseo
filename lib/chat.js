// 수다 모드 (스몰토크): 사용자가 주제를 정하면 Haiku 랑 가볍게 수다 떤다. PC(main.js)·폰(backend.js) 같이 씀.
// - 빠르게: 도구·검색 없이, 짧은 대답만 (각 AI 모듈의 chat())
// - "공룡 얘기하자", "요즘 노래로 수다 떨자", "스몰토크 하자: 고양이" → 시작
// - 주제 없이 "수다 떨자" → 무슨 얘기 할지 먼저 묻는다
// - "그만", "끝", "수다 끝" → 끝. 10분 동안 말이 없어도 끝.
// - 수다 중에도 "10분 타이머" 같은 분명한 부탁은 원래대로 한다 (isCommand)

const START = /(수다|스몰\s*토크|잡담|얘기|이야기|대화|토크)\s*((?:좀|나)\s*)?(하자|할래|하고\s*싶어|해\s*줘|해\s*봐|해|떨자|떨래|떨어\s*줘|나누자|ㄱㄱ|고고)\s*[!~.?ㅎㅋ]*$/;
const PREFIX = /^(우리|나랑|너랑|같이|심심한데|심심해|야|저기|있잖아|그럼|이제)\s*/;
const PARTICLE = /\s*(에\s*대해서?|에\s*대한|에\s*관해서?|에\s*관한|관련(해서|된)?|(이)?라는\s*주제로|주제로|으로|로|이랑|랑|하고|의)\s*$/;
// 비서 기능에 대한 말은 수다가 아니다 ("오늘 일정 얘기해 줘" → 원래대로 일정 보여 주기)
const NOT_TOPIC = /^(오늘|내일|모레|할\s*일|일정|스케줄|날씨|급식|시간표|알람|타이머|집중)/;
const EXIT = /^(이제\s*)?(그만|끝|됐어|수다\s*끝|대화\s*끝|그만\s*(하자|할래|해|떠들자)|끝내자|끝낼래|바이|빠이|잘\s*가|나\s*갈게|이만)\s*[!~.ㅎㅋ]*$/;
const IDLE_MS = 10 * 60 * 1000;
const MAX_TURNS = 12; // 기억하는 말 (주고받기 6번)

// 수다 시작하는 말이면 { topic } (주제 없으면 topic '') · 아니면 null
function parseStart(text) {
  const t = String(text || '').trim();
  if (t.length > 60) return null;
  const colon = t.match(/^(스몰\s*토크|수다|잡담)\s*(하자|떨자|할래)?\s*[:：]\s*(.+)$/); // "스몰토크 하자: 고양이"
  const m = colon ? null : t.match(START);
  if (!colon && !m) return null;
  let topic = colon ? colon[3].trim() : t.slice(0, m.index).trim();
  for (let i = 0; i < 3; i++) topic = topic.replace(PREFIX, '');
  topic = topic.replace(PARTICLE, '').trim();
  if (/(한테|에게|께)$/.test(topic)) return null; // "엄마한테 얘기해 줘" 는 수다가 아님
  if (NOT_TOPIC.test(topic)) return null;
  if (/^(아무|아무거나|아무\s*얘기|그냥|뭐든|암거나|재밌는\s*거|재미있는\s*거)?$/.test(topic)) topic = '';
  if (topic.length > 30) return null;
  return { topic };
}

const isExit = (text) => EXIT.test(String(text || '').trim());

function systemFor(charName, topic, where = '컴퓨터 화면 구석') {
  return [
    `너는 사용자의 ${where}에 사는 귀여운 캐릭터 "${charName}"야. 지금은 사용자랑 "${topic}" 얘기로 수다 떠는 중이야.`,
    '말투: 진짜 친한 친구처럼 편한 반말. "헐", "ㅋㅋ", "오 대박", "진짜?", "아 그거 완전 알지" 같은 맞장구를 자연스럽게 섞어 (매번 똑같이 말고).',
    '길이: 보통 1~3문장, 길어도 4문장. 설명하거나 정리하려 들지 말고 말 주고받듯이.',
    '대화: 사용자 말에 먼저 반응하고, 가끔 네 생각이나 취향도 말해. 대화가 이어지게 가볍게 질문 하나 던져 (매번은 말고).',
    '주제에서 조금 벗어나도 자연스럽게 따라가.',
    '이모지는 한 대답에 0~1개. 굵게·목록·제목 같은 꾸밈은 쓰지 마.',
    '모르는 사실은 지어내지 말고 "그건 잘 모르겠어 ㅋㅋ"처럼 솔직하게.',
  ].join('\n');
}

const BYE = ['재밌었다! 또 수다 떨자 👋', '오늘 수다 끝~ 담에 또 얘기해!', '좋았어 ㅎㅎ 심심하면 또 불러!'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/**
 * @param {{ reply: (text:string, history:{role:'user'|'model',text:string}[], system:string) => Promise<{text:string}>,
 *           isCommand: (text:string) => boolean, charName: () => string, where?: string }} o
 */
function createChat({ reply, isCommand, charName, where }) {
  let s = null; // { topic, history, at }
  let waitingAt = 0; // 주제를 물어본 시각

  const sub = () => `💬 "${s.topic}" 수다 중 · "그만" 하면 끝`;

  // 수다로 대답했으면 { text, sub, chat: true } · 수다가 아니면 null (원래대로 처리)
  async function turn(input) {
    const text = String(input || '').trim();
    const now = Date.now();
    if (s && now - s.at > IDLE_MS) s = null;
    if (waitingAt && now - waitingAt > IDLE_MS) waitingAt = 0;
    if ((s || waitingAt) && isExit(text)) {
      s = null;
      waitingAt = 0;
      return { text: pick(BYE), sub: '수다 끝 · 다른 것도 물어봐', chat: true };
    }
    if (s && isCommand(text)) return null;

    if (waitingAt && !s) {
      if (isCommand(text)) {
        waitingAt = 0;
        return null;
      }
      const st = parseStart(text);
      const topic = ((st && st.topic) || text.replace(PARTICLE, '')).slice(0, 30).trim();
      if (!topic) return { text: '음 주제를 한 단어만 말해 줘! 예를 들면 "고양이" 😆', chat: true };
      waitingAt = 0;
      s = { topic, history: [], at: now };
    } else if (!s) {
      const st = parseStart(text);
      if (!st) return null;
      if (!st.topic) {
        waitingAt = now;
        return { text: '좋아 좋아! 무슨 얘기 할까? 주제 하나 던져 줘 😆', sub: '💬 수다 모드 · "그만" 하면 끝', chat: true };
      }
      s = { topic: st.topic, history: [], at: now };
    }

    const cur = s;
    try {
      const r = await reply(text, cur.history, systemFor(charName(), cur.topic, where));
      const said = String((r && r.text) || '').trim() || '앗 말이 막혔어 ㅋㅋ 다시 말해 줄래?';
      cur.history.push({ role: 'user', text }, { role: 'model', text: said });
      if (cur.history.length > MAX_TURNS) cur.history.splice(0, cur.history.length - MAX_TURNS);
      cur.at = Date.now();
      return { text: said, sub: s === cur ? sub() : '', chat: true };
    } catch (e) {
      const msg = String((e && e.message) || e);
      const noAi = msg === 'NO_KEY' || msg === 'NO_AI';
      // 첫 마디부터 실패했거나 AI 연결이 없으면 수다를 접는다 (안 그러면 다음 말까지 계속 수다로 잡혀서 같은 오류만 남)
      if (s === cur && (noAi || !cur.history.length)) s = null;
      return { text: noAi ? '수다는 AI 연결이 있어야 돼. 설정 → AI 연결에서 켜 줘!' : msg, failed: true, chat: true };
    }
  }

  return {
    turn,
    active: () => !!s,
    topic: () => (s ? s.topic : ''),
    end: () => {
      s = null;
      waitingAt = 0;
    },
  };
}

module.exports = { parseStart, isExit, systemFor, createChat };
