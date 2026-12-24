// "물어보기"에 들어온 말을 알아듣는다. (인터넷·AI 없이 비서가 직접 처리하는 것들)
// 결과: { type, ... } — main.js 가 type 에 따라 실제로 실행한다.

const { josa } = require('./josa');

const NUM_WORDS = {
  한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9,
  열: 10, 스무: 20, 스물: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60,
};

// "1시간 30분", "90분", "30초", "한 시간 반", "반 시간" → 초
function parseDuration(text) {
  const t = text.replace(/\s+/g, '');
  let sec = 0;
  let found = false;
  const num = (s) => (/^\d+(\.\d+)?$/.test(s) ? Number(s) : NUM_WORDS[s]);
  const h = t.match(/(\d+(?:\.\d+)?|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)시간(반)?/);
  if (h) {
    sec += num(h[1]) * 3600 + (h[2] ? 1800 : 0);
    found = true;
  }
  const m = t.match(/(\d+|[가-힣]+?)분/);
  if (m && num(m[1]) != null) {
    sec += num(m[1]) * 60;
    found = true;
  }
  const s = t.match(/(\d+|[가-힣]+?)초/);
  if (s && num(s[1]) != null) {
    sec += num(s[1]);
    found = true;
  }
  return found && sec > 0 ? sec : null;
}

const HOUR_WORDS = {
  한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12,
};

// 말 속의 시각을 차례대로 모두: "오후 4시 수업인데 3시 40분에" → 4시(오후), 3시 40분
// "3시간"은 시각이 아니다. 오전·오후는 바로 앞 시각과 이 시각 사이에서만 찾는다.
function parseClocks(text) {
  const t = text.replace(/\s+/g, ' ');
  const list = [];
  const re = /(\d{1,2}|열두|열한|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?!간)\s*(반|(\d{1,2})\s*분)?/g;
  let from = 0;
  for (let m; (m = re.exec(t)); ) {
    const hour = /^\d+$/.test(m[1]) ? Number(m[1]) : HOUR_WORDS[m[1]];
    const minute = m[2] === '반' ? 30 : m[3] ? Number(m[3]) : 0;
    if (hour > 23 || minute > 59) continue;
    const before = t.slice(from, m.index);
    const part = /(새벽|아침|오전)/.test(before) ? 'am' : /(낮|오후|저녁|밤)/.test(before) ? 'pm' : null;
    list.push({ hour, minute, part, before, rest: t.slice(m.index + m[0].length) });
    from = m.index + m[0].length;
  }
  return list;
}

// 시각 → 실제 날짜 (오전/오후를 안 말하면 가장 가까운 다음 시각)
function alarmDate(c, now = new Date()) {
  const at = (h) => {
    const d = new Date(now);
    d.setSeconds(0, 0);
    d.setDate(d.getDate() + c.dayOffset);
    d.setHours(h, c.minute);
    return d;
  };
  let candidates;
  if (c.hour >= 13 || c.hour === 0) candidates = [at(c.hour)];
  else if (c.part === 'am') candidates = [at(c.hour % 12)];
  else if (c.part === 'pm') candidates = [at((c.hour % 12) + 12)];
  else if (c.hour === 12) candidates = [at(12)]; // "12시"는 보통 낮 12시
  else candidates = [at(c.hour % 12), at((c.hour % 12) + 12)];
  let best = candidates.filter((d) => d > now).sort((a, b) => a - b)[0];
  if (!best) {
    // 오늘은 이미 지났으면 내일 같은 시각
    best = new Date(candidates.sort((a, b) => a - b)[0]);
    best.setDate(best.getDate() + 1);
  }
  return best;
}

function clean(text) {
  return text
    .trim()
    .replace(/[?？!！.。~]+$/g, '')
    .trim();
}

// 검색어 정리: "고양이 사료 검색해줘" → "고양이 사료"
function searchQuery(text) {
  return clean(text)
    .replace(/(을|를)?\s*(네이버|구글|유튜브)?(에서|로)?\s*(검색|찾아)\s*(해\s*줘|해\s*줄래|줘|줄래|해|좀|봐)?$/, '')
    .replace(/^(네이버|구글|유튜브)(에서|로)\s*/, '')
    .trim();
}

// "내일", "모레", "어제", "금요일", "다음주 월요일", "12월 10일", "12/10", "3일 뒤" → 'YYYY-MM-DD' (못 찾으면 null)
const WEEKDAYS = '일월화수목금토';
function dayOf(text, now = new Date()) {
  const t = String(text || '').replace(/\s+/g, '');
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const key = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const plus = (n) => (d.setDate(d.getDate() + n), key(d));
  let m = t.match(/(\d{1,2})월(\d{1,2})일/) || t.match(/(?:^|[^\d])(\d{1,2})\/(\d{1,2})(?![\d/])/);
  if (m) {
    const mo = Number(m[1]) - 1;
    const day = Number(m[2]);
    if (mo > 11 || day < 1 || day > 31) return null;
    let x = new Date(d.getFullYear(), mo, day);
    if (x.getMonth() !== mo) return null;
    // 두 달 넘게 지난 날짜면 내년 (12월에 "1월 5일")
    if (d - x > 60 * 86400000) x = new Date(d.getFullYear() + 1, mo, day);
    return key(x);
  }
  m = t.match(/(\d{1,2})일(뒤|후|있다가)/);
  if (m) return plus(Number(m[1]));
  m = t.match(/(\d{1,2})일전/);
  if (m) return plus(-Number(m[1]));
  m = t.match(/(지난주|저번주|이번주|담주|다음주|다다음주)?([일월화수목금토])요일/);
  if (m) {
    const want = WEEKDAYS.indexOf(m[2]);
    const mon = (x) => (x + 6) % 7; // 월요일 = 0
    const cur = mon(d.getDay());
    const week = { 지난주: -1, 저번주: -1, 이번주: 0, 다음주: 1, 담주: 1, 다다음주: 2 }[m[1]];
    if (week == null) return plus((want - d.getDay() + 7) % 7); // 그냥 "금요일" → 오늘이거나 다음에 오는 그 요일
    return plus(week * 7 + mon(want) - cur);
  }
  if (/(그저께|그제)/.test(t)) return plus(-2);
  if (/어제/.test(t)) return plus(-1);
  if (/글피/.test(t)) return plus(3);
  if (/모레/.test(t)) return plus(2);
  if (/(내일|낼)/.test(t)) return plus(1);
  if (/오늘/.test(t)) return key(d);
  return null;
}

// ---------- 확실하지 않으면 실행하지 말고 물어본다 ----------
const clarify = (text, sub = '') => ({ type: 'clarify', text, sub });
const NEGATIVE = /지마($|세요|요|라|줘)|지말(고|아|라)|말고|안해도|필요없|하지않/; // "끄지 마", "안 해도 돼" ("공지 마감"은 아님)
const HOWTO = /(방법|하는법|는법|어떻게|왜|기능|할수있|되나|되는거)/; // 하는 법을 묻는 말
const REPEAT = /(매일|매주|매달|매월|매년|날마다|마다|평일|주말에는)/;
const NO_REPEAT = clarify('반복해서 울리는 건 아직 못 해 😥', '한 번만이면 돼. 예: "내일 아침 7시에 깨워줘"');

const dayDiff = (key, now) => Math.round((new Date(key + 'T00:00:00') - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
// 날을 말하긴 했는데 며칠인지는 모르는 말: "다음주에", "주말에", "30일에"
function vagueDay(t) {
  if (dayOf(t)) return false;
  return /(다음주|담주|다다음주|이번주|주말|다음달|이번달|월말|연말|크리스마스|성탄절|설날|추석|생일|수능|개학|방학)/.test(t) || /날(에|\d|오전|오후|아침|저녁|새벽|밤)/.test(t) || /\d{1,2}일(?!동안|간|치)/.test(t);
}

// 오전·오후를 안 말했을 때, 다들 그렇게 알아듣는 경우만 정하고 나머지는 null (→ 물어본다)
function assumePart(hour, verb) {
  if (hour >= 12 || hour === 0) return 'pm'; // 12시는 낮, 13~23시·0시는 그대로
  if (verb === 'wake') return hour >= 4 ? 'am' : null;
  if (verb === 'alarm') return hour >= 7 ? 'am' : hour <= 4 ? 'pm' : null;
  return hour <= 6 ? 'pm' : null;
}

// "7시에 알람", "내일 아침 7시에 깨워줘", "오후 3시 반에 학원 알려줘", "내일 3시 학원인데 2시 반에 알려줘"
// → { type: 'alarm' } | { type: 'clarify' } | null (알람 부탁이 아님)
function parseAlarm(text, t, now) {
  const verb = /깨워/.test(t) ? 'wake' : /알람/.test(t) ? 'alarm' : /(알려|말해|불러)/.test(t) ? 'tell' : null;
  if (!verb || NEGATIVE.test(t) || HOWTO.test(t)) return null;
  if (/(울렸|맞췄|맞춰져|맞춰놨|했어$|했지$|였어$|됐어$)/.test(t)) return null; // 부탁이 아니라 이야기
  const clocks = parseClocks(text);

  // "시험 3시간 전에 알려줘": 그게 몇 시인지 모르면 계산할 수 없다
  const ahead = t.match(/^(.*?)(?:\d+|한|두|세|네|다섯|여섯|열)(?:시간|분)(?:반)?전/);
  if (ahead) {
    const what = ahead[1].replace(/(시작|하기)$/, '');
    if (clocks.length) return clarify('그럼 몇 시에 알려주면 돼? ⏰', '알려줄 시각으로 말해 줘. 예: "내일 오후 2시에 알려줘"');
    return clarify(`${what || '그게'}${what ? josa(what, '이', '가') : ''} 언제 몇 시인데? ⏰`, '알려줄 시각으로 말해 줘. 예: "내일 오전 7시에 시험 알려줘"');
  }

  const setting = /(맞춰|설정|깨워|울려)/.test(t);
  if (!clocks.length) {
    if (verb === 'tell' || !setting) return null;
    return REPEAT.test(t) ? NO_REPEAT : clarify('몇 시에 울릴까? ⏰', '예: "내일 아침 7시에 깨워줘"');
  }
  const c = clocks[clocks.length - 1];
  const rest = c.rest;
  if (verb === 'tell') {
    // "3시에 뭐 있는지 알려줘", "내일 3시에 날씨 알려줘"는 알람이 아니라 물어보는 말
    if (/(뭐|무엇|뭘|어디|누구|언제|몇|무슨|는지|인지|을지|할지|날씨|시간표|급식|일정|할일|뉴스)/.test(rest.replace(/\s+/g, ''))) return null;
  }
  if (REPEAT.test(t)) return NO_REPEAT;
  if (/^\s*(까지|부터|전|되기|이전|이후|넘어)/.test(rest)) return clarify('딱 몇 시에 알려줄까? ⏰', '예: "오후 6시 30분에 알려줘"');
  if (verb === 'tell' && !/^\s*(쯤|정각|즈음)?\s*에/.test(rest)) {
    return /^\d/.test(text.trim()) || clocks.length > 1 ? clarify(`${c.hour}시에 알려 달라는 거야?`, `맞으면 "${c.hour}시에 알려줘"라고 말해 줘`) : null;
  }
  if (clocks.length > 2 || (clocks.length === 2 && !/(인데|이라|라서|니까|는데|있어서|있고|가야|시작)/.test(c.before))) {
    return clarify('한 번에 하나씩 맞춰 줄게 🙂', '예: "7시에 알람"이라고 먼저 말해 줘');
  }

  // "밤 12시"는 그날 끝인지 시작인지 사람마다 달라서 물어본다
  if (c.hour === 12 && /(밤|저녁|새벽|오전|자정)/.test(c.before)) return clarify('낮 12시야, 밤 12시(자정)야? ⏰', '자정이면 날짜랑 같이 "내일 0시에 알려줘", 낮이면 "낮 12시에 알려줘"');

  // 날짜
  if (vagueDay(t)) return clarify('며칠에 알려줄까? 📅', '예: "다음주 화요일 8시에 깨워줘", "12월 30일 7시에 알람"');
  const key = dayOf(text, now);
  const dayOffset = key ? dayDiff(key, now) : 0;
  if (dayOffset < 0) return clarify('그날은 벌써 지났어 😅 며칠에 알려줄까?');

  // 오전·오후: 말했으면 그대로, 앞 시각에 말했으면 이어받고, 아니면 분명할 때만 정한다
  let part = c.part || (clocks.length === 2 ? clocks[0].part : null);
  if (!part && (dayOffset > 0 || verb === 'wake')) {
    part = assumePart(c.hour, verb);
    if (!part && !(verb === 'wake' && !dayOffset)) return clarify(`오전 ${c.hour}시야, 오후 ${c.hour}시야? ⏰`, `예: "${key ? dayWord(text) + ' ' : ''}오전 ${c.hour}시에 알려줘"`);
  }
  const clock = { hour: c.hour, minute: c.minute, part, dayOffset };
  if (key && dayOffset === 0 && dateKeyOf(alarmDate(clock, now)) !== key) return clarify('오늘 그 시각은 벌써 지났어 😅 언제 알려줄까?');

  // 무엇을: "에 ~ 알려줘" 사이, 없으면 앞 시각 뒤의 "~인데"
  let what = rest
    .replace(/^\s*(쯤|정각|즈음)?\s*(에다|에는|에|으로|로)?\s*/, '')
    .replace(/\s*(알람|깨워|알려|말해|불러).*$/, '')
    .replace(/\s*(맞춰|맞춰줘|설정|해줘|좀)\s*$/g, '')
    .replace(/라고\s*$/, '기') // "약 먹으라고" → "약 먹기"
    .replace(/(이|가|을|를)\s*$/, '')
    .trim();
  what = what.replace(/([가-힣])으기$/, '$1기');
  if (!what && clocks.length === 2) what = c.before.replace(/^\s*에?\s*/, '').replace(/\s*(시작)?(이)?(인데|이라서|라서|이니까|니까|있는데|있어서|있고|이라|가야\s*하는데|가야\s*돼서|시작).*$/, '').replace(/\s*(이|가)\s*$/, '').trim();
  return { type: 'alarm', clock, what };
}

// 알람 지우기: "다"라고 할 때만 전부. 아니면 말한 시각·날·이름에 맞는 것만 (match), 아무것도 안 말했으면 물어본다
function parseAlarmClear(text, t, now) {
  if (NEGATIVE.test(t) || HOWTO.test(t) || !/(꺼(?!졌|져|지)|끄|취소|지워|없애|삭제)/.test(t)) return null;
  const all = /(^|\s)(다|모두|전부|전체|싹|몽땅|모든)(?=\s|$)/.test(text) || /알람(들)?(을|은)?(다|모두|전부|전체|싹|몽땅)(꺼|끄|취소|지워|없애|삭제)/.test(t) || /^모든알람/.test(t);
  if (vagueDay(t)) return clarify('며칠 알람을 지울까? 📅', '예: "내일 알람 지워줘"');
  const key = dayOf(text, now);
  const clocks = parseClocks(text);
  if (clocks.length > 1) return clarify('한 번에 하나씩 지워 줄게 🙂', '예: "7시 알람 꺼줘"라고 먼저 말해 줘');
  const c = clocks[0];
  const what = text
    .replace(/(\d{1,2}|열두|열한|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?!간)\s*(반|\d{1,2}\s*분)?/g, ' ')
    .replace(DAY_WORDS, ' ')
    .replace(/(새벽|아침|오전|낮|오후|저녁|밤)/g, ' ')
    .replace(/(꺼|끄|취소|지워|없애|삭제).*$/, ' ')
    .replace(/알람(들)?/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^(다|모두|전부|전체|싹|몽땅|모든|거|것|꺼|거만|것만|만|좀|에|의|을|를|은|는|이|가|맞춘|맞춰둔|맞춰|둔|있는|그|저|이거|그거|이제|에맞춘|짜리|하나|하나만|한개|한개만)$/.test(w))
    .join(' ')
    .replace(/\s*(거|것)?(만|을|를|은|는)?$/, '')
    .trim();
  const match = {};
  if (c) Object.assign(match, { hour: c.hour, minute: c.minute, part: c.part });
  else if (/(새벽|아침|오전)/.test(t)) match.part = 'am';
  else if (/(낮|오후|저녁|밤)/.test(t)) match.part = 'pm';
  if (key) match.dayOffset = dayDiff(key, now);
  if (what) match.what = what;
  return { type: 'alarm-clear', all, ...(Object.keys(match).length ? { match } : {}) };
}

// 지울 알람 고르기 (PC·폰 같이). { hits } 를 지운다. ask 가 있으면 아무것도 지우지 말고 물어본다.
function pickAlarms(list, r, now = new Date()) {
  if (!list.length) return { hits: [] };
  if (r.all && !r.match) return { hits: [...list] };
  const m = r.match;
  if (!m) return list.length === 1 ? { hits: [...list] } : { hits: [], ask: '어느 걸 끌까?' };
  const squash = (s) => String(s || '').replace(/\s+/g, '');
  const hits = list.filter((a) => {
    const d = new Date(a.at);
    if (m.hour != null) {
      if (d.getMinutes() !== m.minute) return false;
      const h = d.getHours();
      if (m.hour > 12 || m.hour === 0 ? h !== m.hour : h % 12 !== m.hour % 12) return false;
    }
    if (m.part && !(m.hour > 12 || m.hour === 0) && (d.getHours() < 12 ? 'am' : 'pm') !== m.part) return false;
    if (m.dayOffset != null && dayDiff(dateKeyOf(d), now) !== m.dayOffset) return false;
    return !m.what || squash(a.what).includes(squash(m.what));
  });
  if (!hits.length) return { hits: [], ask: '그런 알람은 없어. 어느 걸 끌까?' };
  if (hits.length > 1 && !r.all) return { hits: [], ask: `비슷한 게 ${hits.length}개야. 어느 걸 끌까?` };
  return { hits };
}

// 집중·타이머: 켜 달라는 말만 남는지 본다. 다른 말이 섞이면(싫어·계획·했어…) 켜지 않는다.
const START_VERB = /(시작|하자|할래|할게|켜|맞춰|돌려|재줘|설정|해줘|고고|ㄱㄱ)/;
function parseTimer(text, t) {
  if (!/(타이머|집중|뽀모도로|공부|스톱워치)/.test(t) || NEGATIVE.test(t) || HOWTO.test(t)) return null;
  const sec = parseDuration(text);
  const left = t
    .replace(/(\d+(\.\d+)?|[한두세네]|다섯|여섯|일곱|여덟|아홉|열|스무|서른|마흔|쉰|예순)(시간|분|초)(반)?/g, '')
    .replace(/(타이머|집중|뽀모도로|공부|스톱워치)(모드)?/g, '')
    .replace(/(시작|하자|할래|할게|켜|맞춰|돌려|재|설정|부탁)(해)?(줘|줄래|주세요|봐|해)?|^해(줘)?$|고고|ㄱㄱ/g, '')
    .replace(/(지금|바로|이제|우리|나|좀|부터|동안|만|짜리|으로|로|을|를|해줘|줘)/g, '');
  const kind = /(집중|공부|뽀모도로)/.test(t) ? 'focus' : 'timer';
  if (sec) {
    // "수학 공부 50분 시작해줘"처럼 앞에 과목이 붙는 건 괜찮고, 끝이 켜 달라는 말이어야 한다
    const asks = /(시작|하자|할래|할게|켜|맞춰|돌려|재|설정)(해)?(줘|줄래|주세요)?$/.test(t);
    if (left === '' || (asks && !/(계획|추천|했|하면|언제|얼마)/.test(t))) return { type: kind, seconds: sec };
    return null;
  }
  if (left !== '') return null;
  if (/뽀모도로/.test(t)) return { type: 'focus', seconds: 25 * 60 };
  if (/집중/.test(t) || (/공부/.test(t) && START_VERB.test(t))) return { type: 'focus', seconds: null };
  return null;
}

// 날짜로 읽는 말 (dayOf 와 같은 것들)
const DAY_WORDS = /((이번|다음|담|다다음|지난|저번)\s*주\s*)?[일월화수목금토]요일|\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\/\d{1,2}|\d{1,2}\s*일\s*(뒤|후)|오늘|내일\s*모레|내일|낼|글피|모레/g;
const DAY_AT_START = new RegExp(`^(${DAY_WORDS.source})\\s*(까지|에|의)?\\s*`);
const DAY_AT_END = new RegExp(`\\s*(${DAY_WORDS.source})\\s*(까지|에|로|으로)?\\s*$`);
const dayWord = (text) => (text.match(DAY_WORDS) || [''])[0];
const dateKeyOf = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;

function parseTodoAdd(text, t, now) {
  if (/(알람|타이머)/.test(t) || NEGATIVE.test(t)) return null;
  const addEnds = /((추가|등록)(해|해서)?(줘|줄래|주세요|둬|놔)?|(넣어|적어)(줘|줄래|주세요|둬|놔))$/.test(t);
  const addStarts = /^(오늘|내일|낼|모레)?(할일|투두)(에|로)?(추가|등록)/.test(t) && !HOWTO.test(t);
  if (!addEnds && !addStarts) return null;
  if (/적어(줘|줄래|주세요|둬|놔)$/.test(t) && !/(할일|투두)/.test(t)) return clarify('할 일로 넣을까? ✍️', '맞으면 "○○ 할 일로 추가해줘"라고 말해 줘');
  if (REPEAT.test(t)) return clarify('반복되는 할 일은 아직 못 넣어 😥', '하루씩은 돼. 예: "내일 영어 단어 추가해줘"');

  let rest = text.trim();
  const start = rest.match(DAY_AT_START);
  if (start) rest = rest.slice(start[0].length);
  rest = rest
    .replace(/^(할\s*일|할일|투두)\s*(에|로|으로)?\s*(추가|등록)?\s*(해\s*줘|해줘|해)?\s*[:：]?\s*/, '')
    .replace(/\s*(을|를)?\s*(할\s*일|할일|투두)?\s*(에|로|으로)?\s*(추가|넣어|등록|적어)\s*(해|해서)?\s*(줘|줄래|주세요|둬|놔)?\s*$/, '')
    .replace(/\s*(을|를)\s*$/, '')
    .trim();
  let day = start;
  if (!day) {
    const end = rest.match(DAY_AT_END); // "수학 숙제 다음주 월요일에 추가해줘"
    if (end && end.index > 0) {
      day = end;
      rest = rest.slice(0, end.index).replace(/\s*(을|를)\s*$/, '').trim();
    }
  }
  if (!day && vagueDay(rest.replace(/\s+/g, '').slice(0, 5))) return clarify('며칠에 넣을까? 📅', '예: "다음주 월요일 수학 숙제 추가해줘"');
  const dayOffset = day ? dayDiff(dayOf(day[0], now), now) : 0;
  if (dayOffset < 0) return clarify('그날은 벌써 지났어 😅 며칠에 넣을까?');
  return { type: 'todo-add', title: rest, dayOffset }; // 이름이 비어 있으면 "뭘 추가할까?" 하고 되묻는다
}

function parse(input, now = new Date()) {
  const asked = /[?？]\s*$/.test(String(input || '')); // "타이머 꺼?" 처럼 묻는 말
  const text = clean(input || '');
  const t = text.replace(/\s+/g, '');
  if (!t) return { type: 'empty' };

  // 화면 봐 주기 ("이 화면 봐줘", "화면에 이거 뭐야", "이 문제 풀어줘")
  if (
    (/(화면|스크린|모니터|스샷|캡처|캡쳐)/.test(t) && /(봐|보고|보여|분석|설명|읽어|알려|뭐|해석|풀어|번역|요약|어때|도와|찍어|확인|고쳐|넣어|등록|추가)/.test(t)) ||
    // "이 공지 할 일로 넣어줘", "여기 과제 마감 등록해줘" (화면에 보이는 걸 할 일로)
    (/^(이|이거|요|저|여기)(공지|안내문?|가정통신문|페이지|글|과제|수행평가|메일)?(에|에서|의)?(있는|나온)?/.test(t) &&
      /(할일로|할일에|마감|체크메이트에|일정으로)/.test(t) &&
      /(넣어|등록|추가|정리|만들어)/.test(t)) ||
    /^(이|요|이거)?문제(좀)?(풀어|알려|설명|해설|어떻게)/.test(t) ||
    /^(이거|이것|요거)(좀)?(봐줘|봐봐|풀어줘|번역해줘|해석해줘|요약해줘)/.test(t) ||
    // "이 오류 뭐야", "이 에러 어떻게 고쳐"
    /^(이|요|저|이거)?(오류|에러|경고|에러메시지|오류메시지)(가|는|좀)?(뭐|왜|어떻게|해결|고쳐|고치|알려|봐|무슨)/.test(t) ||
    // "이 부분만 요약해줘", "여기 영역 번역해줘"
    /^(이|요|저|여기)?(부분|영역)(만)?(좀)?(요약|번역|해석|설명|봐|풀어|알려|읽어|정리)/.test(t) ||
    // "지금 창 설명해줘", "이 창만 번역해줘"
    /^(지금|이|요)창(만)?(좀|에)?(설명|요약|번역|해석|봐|알려|뭐|정리|읽어)/.test(t)
  ) {
    return { type: 'screen', query: text };
  }

  // 타이머 멈추기
  if (!asked && (/^(지금|이제)?(타이머|집중|뽀모도로)(모드|시간)?(을|를|은|는|좀|이제)?(그만|멈춰|끝|취소|중지|정지|꺼)(해|할래|하자|내|내자)?(줘|줄래|주세요)?$/.test(t) || /^(그만|멈춰|취소)$/.test(t))) {
    return { type: 'timer-stop' };
  }

  // 할 일 추가: "수학 숙제 추가해줘", "다음주 월요일 영어 단어 할 일 추가", "공부에 화학 복습 넣어줘"
  const add = !asked || /(줘|줄래|주세요)$/.test(t) ? parseTodoAdd(text, t, now) : null;
  if (add) return add;

  // 알람 목록 / 끄기
  if (/알람/.test(t)) {
    if (/(목록|뭐|몇개|있어|확인|보여)/.test(t) && !/(맞춰|설정|깨워|울려)/.test(t)) return { type: 'alarm-list' };
    const clear = parseAlarmClear(text, t, now);
    if (clear) return clear;
  }

  if (!/(분|시간|초|반)(뒤|후|있다가)/.test(t)) {
    const alarm = parseAlarm(text, t, now);
    if (alarm) return alarm;
  }

  // "10분 뒤에 빨래 알려줘" / "30분 후에 알려줘" / "5분 뒤에 물 마시라고 해줘"
  const later = text.match(/^(.+?)\s*(뒤|후|있다가)에?\s*(.*?)\s*(알려\s*줘|알려줄래|알려|깨워\s*줘|말해\s*줘|불러\s*줘|해\s*줘)?$/);
  if (later && /(알려|깨워|말해|불러|알람|라고\s*해)/.test(t) && !NEGATIVE.test(t)) {
    const sec = parseDuration(later[1]);
    if (sec) {
      if (REPEAT.test(t)) return NO_REPEAT;
      if ((t.match(/(분|시간|초|반)(뒤|후)/g) || []).length > 1) return clarify('한 번에 하나씩 맞춰 줄게 🙂', '예: "10분 뒤에 알려줘"라고 먼저 말해 줘');
      const what = (later[3] || '')
        .replace(/\s*알람\s*(맞춰|해)?\s*$/, '')
        .replace(/라고\s*$/, '기') // "물 마시라고" → "물 마시기", "숙제하라고" → "숙제하기"
        .replace(/(이|가|을|를)?\s*$/, '')
        .trim();
      return { type: 'remind', seconds: sec, what: what || '말한 시간' };
    }
  }

  // "이번 주 공부 얼마나 했어", "집중 기록 보여줘", "주간 리포트" → 집중 기록 리포트
  if (
    /(주간리포트|공부리포트|집중리포트|공부기록|집중기록|공부통계|집중통계)/.test(t) ||
    (/(공부|집중)/.test(t) && /(얼마나|몇시간|몇분)/.test(t) && /(했|해써|함|하고있)/.test(t))
  ) {
    return { type: 'study-report', last: /지난주/.test(t) };
  }

  // "집중 시간 45분으로 바꿔줘", "기본 집중 50분으로 해줘" → 기본 집중 시간만 바꾸기
  if (/집중(시간|타이머)?.*(으로|로).*(바꿔|바꾸|설정|정해|맞춰|해줘|해둬|해놔|변경)/.test(t) || /^(기본)집중/.test(t)) {
    const sec = parseDuration(text);
    if (sec) return { type: 'focus-set', seconds: sec };
  }

  // "25분 타이머", "집중 50분", "뽀모도로", "집중 시작"(시간 없으면 설정한 기본 집중 시간)
  const timer = asked && !/(줘|줄래|할래)$/.test(t) ? null : parseTimer(text, t);
  if (timer) return timer;

  // "카톡 열어줘", "크롬 켜", "계산기 실행해", "유튜브 틀어줘"
  const open = text.match(/^(.+?)\s*(?:좀\s*)?(?:열어|켜|실행해|실행|틀어|띄워)\s*(?:줘|줄래|봐|라|주세요)?$/);
  if (open && !/(에서|로)\s/.test(open[1] + ' ')) {
    const name = open[1].replace(/\s*(을|를|좀|앱|어플|프로그램)\s*$/g, '').replace(/\s*(을|를)\s*$/, '').trim();
    if (/^(타이머|알람|집중|뽀모도로|스톱워치)$/.test(name)) return { type: 'need-time', what: name };
    if (name) return { type: 'open', name };
  }
  const openIn = text.match(/^(유튜브|네이버|구글)에서\s*(.+?)\s*(?:틀어|찾아|검색해|보여)\s*(?:줘|줄래)?$/);
  if (openIn) return { type: 'search', engine: { 유튜브: 'youtube', 네이버: 'naver', 구글: 'google' }[openIn[1]], query: openIn[2] };

  // 검색 ("~ 검색해줘", "네이버에서 ~")
  if (/(검색|찾아)/.test(t) || /^(네이버|구글|유튜브)(에서|로)/.test(t)) {
    let engine = 'naver';
    if (/구글/.test(t)) engine = 'google';
    if (/유튜브/.test(t)) engine = 'youtube';
    const q = searchQuery(text);
    if (q) return { type: 'search', engine, query: q };
  }

  // 학교: "오늘 점심 뭐야", "내일 급식", "석식 메뉴", "시간표 알려줘", "다음 수업 뭐야", "3교시 뭐야"
  const dayOffset = /(모레)/.test(t) ? 2 : /(내일|낼)/.test(t) ? 1 : /(어제)/.test(t) ? -1 : 0;
  const mealChat = /(맛있|맛없|먹었|먹어서|별로|최고|좋았|싫어)/.test(t) && !/(뭐|메뉴|알려|나와|나오|\?)/.test(t); // "급식 맛있었어" 같은 수다는 빼기
  if (!mealChat && ((/(급식|학식|조식|중식|석식)/.test(t)) || /(아침|점심|저녁)(밥)?(메뉴|뭐|머|모야|뭐야|뭐나와|나와|나오)/.test(t))) {
    const meal = /(아침|조식)/.test(t) ? 'breakfast' : /(저녁|석식)/.test(t) ? 'dinner' : /(점심|중식)/.test(t) ? 'lunch' : 'all';
    return { type: 'meal', meal, dayOffset };
  }
  if (/(시간표|다음수업|지금수업|무슨수업|수업뭐|수업몇|몇교시)/.test(t) || /\d교시(가|에|는|은)?(뭐|무슨|모|머)/.test(t)) {
    const p = t.match(/(\d)교시/);
    return { type: 'timetable', dayOffset, period: p ? Number(p[1]) : null, next: /(다음|지금)수업/.test(t) };
  }

  if (/(몇시|지금시간|시간알려|현재시간)/.test(t)) return { type: 'time' };
  if (/(며칠|몇월|무슨요일|오늘날짜|날짜)/.test(t)) return { type: 'date' };
  if (/(일정|할일|할거|스케줄|해야할|숙제뭐)/.test(t)) return { type: 'today', date: dayOf(text) };
  if (/(날씨|우산|미세먼지|기온|몇도|비와|비올|비오|눈와|눈올|추워|더워|추울|더울)/.test(t)) {
    return { type: 'weather', when: /(내일|낼)/.test(t) ? 'tomorrow' : 'today' };
  }
  if (/(브리핑|하루요약|오늘요약|오늘어때)/.test(t)) return { type: 'brief' };
  if (/^(안녕|하이|헬로|ㅎㅇ|반가워)/.test(t)) return { type: 'hello' };
  if (/(사랑해|귀여워|예뻐|최고|좋아해)/.test(t)) return { type: 'love' };
  if (/(심심|놀아줘|춤)/.test(t)) return { type: 'dance' };
  if (/(고마워|감사)/.test(t)) return { type: 'thanks' };
  if (/(피곤|힘들|졸려|지쳐)/.test(t)) return { type: 'tired' };
  if (/(뭐할수있|도움말|기능|할수있는)/.test(t)) return { type: 'help' };

  // "블랙홀이 뭐야", "세종대왕 누구야", "광합성 뜻", "임진왜란에 대해 알려줘" → 위키백과로 찾아보기
  const ask = text.match(
    /^(.+)\s*(?:뭐야|뭔데|뭐지|뭐예요|뭐에요|뭐임|무엇인가요|무엇이야|누구야|누구지|누구예요|누구에요|누구임|뜻이\s*뭐야|뜻|에\s*대해\s*(?:알려\s*줘|설명해\s*줘|말해\s*줘)|(?:알려|설명해)\s*줘)$/,
  );
  if (ask) {
    let topic = ask[1]
      .trim()
      .replace(/\s*(?:의|에\s*대해)$/, '')
      .trim();
    if (/^(너|넌|니|너는|당신)$/.test(topic)) return { type: 'me' };
    if (topic && !/^(이거|그거|저거|이게|그게|뭐|무엇|오늘|지금|나|내|이건|그건)$/.test(topic)) {
      // 붙어 있는 조사 떼기. 가·은·는은 거의 항상 조사라 먼저 떼고 찾고,
      // 이·란은 고양이·임진왜란처럼 낱말 끝일 수도 있어서 그대로 먼저 찾은 뒤 떼고 한 번 더 찾는다.
      const p = topic.match(/^(.{2,}?)\s*(이란|란|가|은|는|이)$/);
      let topics = [topic];
      if (p) topics = /^(가|은|는)$/.test(p[2]) ? [p[1].trim(), topic] : [topic, p[1].trim()];
      return { type: 'wiki', topic: topics[0], topics, query: text };
    }
  }

  // 계산 "12*34", "3+4는"
  const calc = t.replace(/(는|은|이야|얼마|이에요|일까|계산해줘|계산)$/g, '').replace(/[x×]/g, '*').replace(/÷/g, '/');
  if (/^[\d.+\-*/()%]+$/.test(calc) && /[+\-*/%]/.test(calc)) {
    try {
      // 숫자와 연산자만 남겼으므로 안전하게 계산할 수 있다
      const v = Function(`"use strict"; return (${calc});`)();
      if (Number.isFinite(v)) return { type: 'calc', expr: calc, value: Math.round(v * 1e8) / 1e8 };
    } catch {
      /* 계산 못 하면 아래로 */
    }
  }

  return { type: 'unknown', query: text };
}

function searchUrl(engine, query) {
  const q = encodeURIComponent(query);
  if (engine === 'google') return `https://www.google.com/search?q=${q}`;
  if (engine === 'youtube') return `https://www.youtube.com/results?search_query=${q}`;
  return `https://search.naver.com/search.naver?query=${q}`;
}

function formatDuration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h ? `${h}시간` : '', m ? `${m}분` : '', s && !h ? `${s}초` : ''].filter(Boolean).join(' ') || '0초';
}

module.exports = { parse, dayOf, parseDuration, parseClocks, pickAlarms, alarmDate, searchUrl, formatDuration };
