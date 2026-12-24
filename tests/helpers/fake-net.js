// 가짜 인터넷: 날씨·나이스·위키백과·제미나이가 돌려주는 모양만 흉내 낸다. 모르는 주소는 막고 적어 둔다.
'use strict';
const pad = (n) => String(n).padStart(2, '0');
const json = (obj, headers = {}, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...headers } });

const SCHOOLS = [
  { ATPT_OFCDC_SC_CODE: 'T1', SD_SCHUL_CODE: '100', SCHUL_NM: '시험고등학교', SCHUL_KND_SC_NM: '고등학교', ORG_RDNMA: '서울특별시 시험구' },
  { ATPT_OFCDC_SC_CODE: 'T1', SD_SCHUL_CODE: '200', SCHUL_NM: '시험과학고등학교', SCHUL_KND_SC_NM: '고등학교', ORG_RDNMA: '경기도 시험시' },
];
const PLAIN = ['국어', '수학', '영어', '미술', '공통국어2', '체육', '한국사'].map((s, i) => ({ PERIO: String(i + 1), ITRT_CNTNT: s, CLASS_NM: '1' }));
const ROOMS = [
  { PERIO: '1', ITRT_CNTNT: '수학Ⅱ', CLRM_NM: ' M301(1)', CLASS_NM: null },
  { PERIO: '1', ITRT_CNTNT: '국어Ⅱ', CLRM_NM: 'M202(2)', CLASS_NM: null },
  { PERIO: '2', ITRT_CNTNT: '일반물리학', CLRM_NM: 'M406(1)', CLASS_NM: null },
  { PERIO: '2', ITRT_CNTNT: '인공지능', CLRM_NM: 'S726(1)', CLASS_NM: null },
  { PERIO: '5', ITRT_CNTNT: '자율연구Ⅱ1', CLRM_NM: 'AAaa1-1', CLASS_NM: null },
  { PERIO: '5', ITRT_CNTNT: '자율연구Ⅱ2', CLRM_NM: 'AAaa1-2', CLASS_NM: null },
];
function neis(q) {
  const ep = q.get('ep');
  let rows = [];
  if (ep === 'schoolInfo') rows = SCHOOLS.filter((s) => s.SCHUL_NM.includes(q.get('SCHUL_NM')));
  if (ep === 'mealServiceDietInfo') rows = [{ MMEAL_SC_NM: '중식', DDISH_NM: '보리밥1<br/>돈강정2,5,6<br/>된장찌개 (5.6)<br/>우유1k-', CAL_INFO: '812.3 Kcal' }];
  if (ep === 'hisTimetable') rows = q.get('SD_SCHUL_CODE') === '200' ? (q.get('CLASS_NM') ? [] : ROOMS) : PLAIN;
  const h = { 'x-aibiseo-neis': 'key' };
  return rows.length ? json({ [ep]: [{ head: [{ list_total_count: rows.length }, { RESULT: { CODE: 'INFO-000' } }] }, { row: rows }] }, h) : json({ RESULT: { CODE: 'INFO-200' } }, h);
}
function forecast() {
  const d = new Date(Date.now() + 9 * 3600e3);
  const day = d.toISOString().slice(0, 10);
  const time = Array.from({ length: 48 }, (_, i) => new Date(Date.parse(day + 'T00:00:00Z') + i * 3600e3).toISOString().slice(0, 16));
  return json({
    current: { time: d.toISOString().slice(0, 16), temperature_2m: 3.2, apparent_temperature: 0.8, weather_code: 0, is_day: 1 },
    hourly: { time, temperature_2m: time.map(() => 3), precipitation_probability: time.map(() => 10), weather_code: time.map(() => 0) },
    daily: { weather_code: [0, 61], temperature_2m_max: [5, 7], temperature_2m_min: [-2, 1], precipitation_probability_max: [10, 80] },
  });
}

// real: 진짜 fetch (이 컴퓨터 안의 가짜 서버로 갈 때만 쓴다)
function make(real) {
  const blocked = [];
  const fake = async (input, init) => {
    const u = new URL(typeof input === 'string' ? input : input.url || String(input));
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return real(input, init);
    if (u.hostname === 'api.open-meteo.com') return forecast();
    if (u.hostname === 'air-quality-api.open-meteo.com') return json({ current: { pm10: 20, pm2_5: 10 } });
    if (u.hostname === 'ai-biseo-mocha.vercel.app' && u.pathname === '/api/neis') return neis(u.searchParams);
    if (u.hostname === 'ko.wikipedia.org') {
      if (u.pathname.includes('/w/api.php')) return json({ query: { search: [{ title: u.searchParams.get('srsearch') }] } });
      return json({ type: 'standard', title: decodeURIComponent(u.pathname.split('/').pop()), extract: '시험용 요약 문장이야. 이 글은 가짜 위키백과가 돌려준 거야.' });
    }
    if (u.hostname === 'generativelanguage.googleapis.com') return json({ error: { message: 'API key not valid' } }, {}, 400);
    blocked.push(u.hostname + u.pathname);
    throw new TypeError('blocked by test: ' + u.hostname);
  };
  fake.blocked = blocked;
  return fake;
}
module.exports = { make, pad, ROOMS };
