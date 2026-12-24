// 물어보기 AI 가 비서 기능을 직접 쓰게 하는 도구들 (Claude · 공용 Haiku)
// - 도구 이름·모양은 다른 AI 앱 연결(MCP)과 거의 같다. 실제 실행은 main.js 의 agentTool 이 한다.
// - "할 일 지우기"처럼 되돌리기 어려운 건 사용자가 이번 말에서 분명히 지우라고 했을 때만 된다 (main.js 에서 한 번 더 확인).

const DATE = "'today', 'tomorrow', or YYYY-MM-DD. Work out dates like '다음주 월요일' yourself from the current date in the system prompt.";

const TOOLS = [
  {
    name: 'get_today',
    description: "Refresh and read today's to-dos (with ids), schedule, goals, D-days, reminders/alarms, running timer and this week's study time. The system prompt already has a snapshot; call this only if you need fresh data (e.g. after changes) or more detail.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_day',
    description: "Read the to-dos (with ids) and schedule of another day, or several days in a row (e.g. '내일 뭐 있어?', '다음주 월요일 일정', '이번 주말', '어제 뭐 했지'). Today is already in the snapshot.",
    input_schema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: `First day. ${DATE}` },
        days: { type: 'integer', description: 'How many days from that date (1-14). Default 1. e.g. a whole week = 7.' },
      },
      required: ['date'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_todo',
    description: 'Add ONE to-do to the user\'s Checkmate list. For several to-dos call it once per item. Put only the task itself in the title (no dates, no "추가해줘").',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short task title in Korean, e.g. "물리 문제집 3단원".' },
        date: { type: 'string', description: `Which day. ${DATE} Default today.` },
        goal: { type: 'string', description: 'Optional goal (category) name exactly as listed in the snapshot. Omit if unsure.' },
        remind_at: { type: 'string', description: 'Optional reminder time "HH:MM" (24h) on that day.' },
      },
      required: ['title'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_todo',
    description: "Change one to-do by id (today's ids are in the snapshot, other days' come from get_day): mark done/undone, rename, move to another day, or delete. Only delete when the user explicitly asked to delete/remove it.",
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'To-do id from the snapshot / get_today / get_day.' },
        action: { type: 'string', enum: ['done', 'undone', 'rename', 'move', 'delete'] },
        title: { type: 'string', description: 'New title (rename only).' },
        date: { type: 'string', description: `Target day (move only). ${DATE}` },
      },
      required: ['id', 'action'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_reminder',
    description: 'Make the character pop up and remind the user at a time. Use alarm=true for wake-up style alarms (rings with sound). Give either in_minutes or at.',
    input_schema: {
      type: 'object',
      properties: {
        what: { type: 'string', description: 'What to say, short Korean, e.g. "수학 학원 갈 준비".' },
        in_minutes: { type: 'integer', description: 'Minutes from now (1-10080).' },
        at: { type: 'string', description: '"HH:MM" 24h (next time it comes) or "YYYY-MM-DD HH:MM". Resolve 오전/오후 yourself: "점심 먹고 1시" = 13:00.' },
        alarm: { type: 'boolean', description: 'true = alarm with sound, false = gentle reminder (default).' },
      },
      required: ['what'],
      additionalProperties: false,
    },
  },
  {
    name: 'cancel_reminder',
    description: 'Cancel one reminder/alarm by id (ids are in the snapshot).',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'start_focus',
    description: 'Start a focus (pomodoro) session; a break reminder follows automatically. Optionally link it to a to-do.',
    input_schema: {
      type: 'object',
      properties: {
        minutes: { type: 'integer', description: '1-180. Omit to use the user\'s default focus length.' },
        todo_id: { type: 'string', description: 'Optional to-do id being worked on.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'start_timer',
    description: 'Start a plain countdown timer (not focus).',
    input_schema: { type: 'object', properties: { minutes: { type: 'integer', description: '1-600' } }, required: ['minutes'], additionalProperties: false },
  },
  {
    name: 'stop_timer',
    description: 'Stop the running focus session or timer.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_school',
    description: "Read the user's school timetable (with bell times; '공강' = free period) and/or school meals for a day.",
    input_schema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: `${DATE} Default today.` },
        what: { type: 'string', enum: ['timetable', 'meal', 'both'], description: 'Default both.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_weather',
    description: "Current weather, the next 12 hours (2-hour steps), fine dust and tomorrow, for the user's town.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'open_app',
    description: 'Open a website or an app on this PC by name (e.g. "유튜브", "카카오톡", "크롬", "네이버 웹툰"). Only when the user asks to open something.',
    input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false },
  },
];

// 시스템 안내에 덧붙이는 말: 도구를 언제 어떻게 쓰는지
const GUIDE = [
  '[비서 기능 쓰기]',
  '너는 대답만 하는 게 아니라 도구로 실제로 일을 해 줄 수 있어. 사용자가 할 일·알림·알람·집중·타이머·앱 열기를 부탁하면 말로만 하지 말고 꼭 도구를 불러서 해.',
  '- 한 문장에 부탁이 여러 개면 (예: "물리 3단원이랑 영어 단어 할 일로 넣어줘") 하나씩 다 해.',
  '- "다 했어/끝냈어" → 맞는 할 일을 done 으로. "미뤄줘" → move. 어느 할 일인지 애매하면 하지 말고 물어봐.',
  '- 날짜·시각은 아래 [지금] 기준으로 네가 계산해. "내일 3시 학원인데 2시 반에 알려줘" → 내일 14:30 알림.',
  '- 날짜·시각·어느 것인지가 확실하지 않으면 도구를 쓰지 말고 먼저 물어봐. "시험 3시간 전에 알려줘"인데 시험 시각을 모르면 몇 시인지 물어봐.',
  '- 반복 알람(매일·매주)은 만들 수 없어. 한 번짜리를 대신 만들지 말고, 못 한다고 먼저 말해.',
  '- 지우기는 사용자가 이번 말에서 분명히 지우라고 한 것만. 여러 개를 한꺼번에 지우라는 말은 먼저 어떤 것들인지 확인해.',
  '- 공부 계획·추천·설명처럼 물어보는 말이면 도구 없이 대답만 해도 돼 (필요하면 할 일 목록·시간표를 보고 맞춰서).',
  '- 도구로 뭔가 했으면 대답 첫 줄에 한 일을 짧게 알려 줘 (예: "**내일 14:30**에 알려줄게!"). 도구가 실패하면 왜 안 됐는지 솔직히 말해.',
  '- 다른 날 할 일·일정을 물으면 (내일, 다음주 월요일, 이번 주, 어제…) get_day 로 보고 대답해. 다른 날 할 일을 고칠 때도 get_day 의 id 를 써.',
  '- 시간표·급식·날씨가 필요하면 get_school / get_weather 를 써. 웹 검색은 최신 정보가 필요할 때만.',
].join('\n');

module.exports = { TOOLS, GUIDE };

// ---------- PC·폰 같이 쓰는 규칙 ----------
// 지우기는 사용자가 이번 말에서 이런 말을 했을 때만
const DELETE_WORDS = /지워|지우|삭제|없애|제거|빼\s*줘|빼\s*주|취소/;

// 패턴으로 바로 해도 틀릴 일이 없는 짧고 분명한 말만 빠른 길로 (나머지는 AI 가 알아듣고 직접 한다)
const FAST_TYPES = new Set(['empty', 'time', 'date', 'calc', 'hello', 'love', 'dance', 'thanks', 'help', 'me', 'brief', 'screen', 'search', 'timer-stop', 'study-report']);
function fastPath(r, input) {
  if (FAST_TYPES.has(r.type)) return true;
  const s = String(input).trim();
  if (r.type === 'open') return s.length <= 16;
  if (r.type === 'timer') return /^\d+\s*(초|분|시간)\s*(짜리\s*)?타이머/.test(s) && s.length <= 16;
  if (r.type === 'focus') return /^(\d+\s*분\s*)?(집중|뽀모도로)(\s*(시작|하자|할래|모드|해\s*줘|켜\s*줘))?[!.~]*$/.test(s);
  if (r.type === 'today') return TODAY_ASK.test(s);
  if (r.type === 'meal') return s.length <= 14 && !/추천|먹을까|먹지|어때/.test(s);
  if (r.type === 'timetable') return s.length <= 14 && !/준비물|정리|계획|어때/.test(s);
  if (r.type === 'weather') return s.length <= 12 && !/입을까|옷|할까|갈까/.test(s);
  return false;
}

// "내일 할 일", "금요일 일정 뭐야", "12월 10일 할 일 보여줘", "다음주 월요일 일정" 처럼 날짜 + 할 일/일정만 있는 말
const DAY_WORD = String.raw`(오늘|내일|낼|모레|글피|어제|그제|그저께|(?:이번|다음|담|다다음|지난|저번)?\s*주?\s*[일월화수목금토]요일|\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\/\d{1,2}|\d{1,2}\s*일\s*(?:뒤|후))`;
const TODAY_ASK = new RegExp(String.raw`^(${DAY_WORD}\s*(에|의|은|는)?\s*)?(할\s*일|일정|스케줄)(\s*(이랑|하고|랑|과|와)\s*(할\s*일|일정))?\s*(은|는)?\s*(뭐야|뭐\s*있어|있어|알려\s*줘|보여\s*줘|봐\s*줘)?\??$`);

const pad2 = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// 'today' | 'tomorrow' | 'YYYY-MM-DD' → 날짜 키
function dayKeyFrom(v, now = new Date()) {
  const s = String(v == null ? '' : v).trim().slice(0, 20).toLowerCase();
  const d = new Date(now);
  if (!s || s === 'today' || s === '오늘') return dateKey(d);
  if (s === 'tomorrow' || s === '내일') return (d.setDate(d.getDate() + 1), dateKey(d));
  if (s === 'day_after' || s === '모레') return (d.setDate(d.getDate() + 2), dateKey(d));
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m && !isNaN(new Date(`${s}T00:00:00`))) return s;
  throw new Error(`date must be 'today', 'tomorrow' or YYYY-MM-DD (got "${v}")`);
}

// add_reminder 의 in_minutes / at("HH:MM" · "YYYY-MM-DD HH:MM") → ms
function reminderTime(args, now = Date.now()) {
  if (args.in_minutes != null) {
    const n = Math.round(Number(args.in_minutes));
    if (!(n >= 1 && n <= 7 * 24 * 60)) throw new Error('in_minutes must be 1..10080');
    return now + n * 60000;
  }
  const s = String(args.at || '').trim().slice(0, 30);
  let m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    const d = new Date(now);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (m) {
    const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).getTime();
    if (!(at > now)) throw new Error('that time has already passed');
    if (at - now > 366 * 86400000) throw new Error('too far in the future');
    return at;
  }
  throw new Error('give in_minutes, or at as "HH:MM" or "YYYY-MM-DD HH:MM"');
}

// get_day 결과 한 날치 (PC·폰 같이)
function dayResult(key, d) {
  const hm = (x) => `${pad2(x.getHours())}:${pad2(x.getMinutes())}`;
  return {
    date: key,
    weekday: '일월화수목금토'[new Date(key + 'T00:00:00').getDay()],
    events: d ? d.events.map((e) => ({ title: e.title, start: e.start, end: e.end })) : [],
    todos: d ? d.todos.map((t) => ({ id: t.id, title: t.title, done: t.done, goal: t.goal || null, memo: t.memo || undefined, remind_at: t.remindAt ? hm(t.remindAt) : null })) : [],
  };
}

module.exports.dayResult = dayResult;
module.exports.DELETE_WORDS = DELETE_WORDS;
module.exports.fastPath = fastPath;
module.exports.dayKeyFrom = dayKeyFrom;
module.exports.reminderTime = reminderTime;
