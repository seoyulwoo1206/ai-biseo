// 다른 날 할 일·일정 보기에 쓰는 날짜 도우미 (PC·폰 같이)
const pad2 = (n) => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const isKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(new Date(k + 'T00:00:00'));

// 'YYYY-MM-DD' 에서 n 일 뒤
function shiftDay(key, n) {
  const d = new Date(key + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

// 오늘 기준으로 부르는 이름: 오늘 · 내일 · 모레 · 어제 · 그저께 · 12월 10일
function dayLabel(key, todayKey = dateKey()) {
  const diff = Math.round((new Date(key + 'T00:00:00') - new Date(todayKey + 'T00:00:00')) / 86400000);
  const named = { 0: '오늘', 1: '내일', 2: '모레', [-1]: '어제', [-2]: '그저께' }[diff];
  if (named) return named;
  const d = new Date(key + 'T00:00:00');
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

// 오늘이 아닌 날 카드의 한 줄
function dayCheer(key, todayKey, done, total, events) {
  if (key < todayKey) return total ? (done === total ? '이날 할 일 다 끝냈었어 🎉' : `${total}개 중에 ${done}개 했었어`) : '이날은 할 일이 없었어';
  if (!total && !events) return '아직 비어 있어. 미리 넣어 둘래? ✍️';
  return `할 일 ${total}개${events ? ` · 일정 ${events}개` : ''} 있어`;
}

// 카드 머리에 붙는 것들 (제목 · 날짜 · ‹ › 로 갈 날)
function dayHead(key, todayKey = dateKey()) {
  const d = new Date(key + 'T00:00:00');
  const isToday = key === todayKey;
  const label = dayLabel(key, todayKey);
  return {
    title: isToday ? '오늘의 할 일' : `${label} 할 일`,
    sub: `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`,
    date: key,
    isToday,
    prev: shiftDay(key, -1),
    next: shiftDay(key, 1),
    empty: isToday ? '오늘은 할 일이 없어 🌿' : `${label}은 할 일도 일정도 없어 🌿`,
  };
}

// 물어보기 대답 한 줄: "내일엔 할 일 3개, 일정 1개 있어."
function dayAnswer(card) {
  const label = dayLabel(card.date);
  const n = card.todos.length;
  const ev = card.events.length;
  if (!n && !ev) return `${label}은 아직 할 일도 일정도 없어.`;
  const evs = ev ? ` (${card.events.slice(0, 2).map((e) => `${e.time} ${e.title}`).join(', ')})` : '';
  if (card.date < dateKey()) {
    const done = card.todos.filter((t) => t.done).length;
    return `${label}엔 할 일 ${n}개 중에 ${done}개 했어.${ev ? ` 일정은 ${ev}개 있었어.${evs}` : ''}`;
  }
  return `${label}엔 할 일 ${n}개${ev ? `, 일정 ${ev}개` : ''} 있어.${evs}`;
}

module.exports = { dateKey, isKey, shiftDay, dayLabel, dayCheer, dayHead, dayAnswer };
