// AI 가 비서 기능을 쓸 때의 규칙 (PC·폰 같이 쓰는 lib/agent.js)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const agent = require('../../lib/agent');
const I = require('../../lib/intent');
const NOW = new Date(2026, 11, 24, 12, 0, 0);

const fast = (s) => agent.fastPath(I.parse(s, NOW), s);

test('짧고 분명한 말만 AI 없이 바로 한다', () => {
  for (const s of ['10분 타이머', '집중 시작', '25분 집중', '타이머 그만', '지금 몇 시야', '3+4는', '내일 할 일', '금요일 일정 뭐야', '12월 10일 할 일 보여줘']) assert.equal(fast(s), true, s);
});
test('알람·할 일·애매한 말은 AI 에게 넘긴다', () => {
  for (const s of ['7시에 알람', '알람 다 꺼줘', '수학 숙제 추가해줘', '매일 7시에 깨워줘', '공부하기 싫어', '공부 계획 짜줘', '집중 끝나면 뭐 할까', '내일 할 일 정리해서 계획 짜줘']) assert.equal(fast(s), false, s);
});
test('지우라는 말만 지우라는 말로 친다', () => {
  for (const s of ['영어 단어 지워줘', '그거 삭제해', '숙제 빼줘', '취소해줘', '없애줘']) assert.match(s, agent.DELETE_WORDS);
  for (const s of ['영어 단어 끝났어', '숙제 내일로 미뤄줘', '다 했어', '이름 바꿔줘']) assert.doesNotMatch(s, agent.DELETE_WORDS);
});
test('알림 시각 계산', () => {
  const now = NOW.getTime();
  assert.equal(agent.reminderTime({ in_minutes: 5 }, now), now + 300000);
  assert.equal(agent.reminderTime({ at: '14:30' }, now), new Date(2026, 11, 24, 14, 30).getTime());
  assert.equal(agent.reminderTime({ at: '07:00' }, now), new Date(2026, 11, 25, 7, 0).getTime());
  assert.equal(agent.reminderTime({ at: '2026-12-30 07:00' }, now), new Date(2026, 11, 30, 7, 0).getTime());
  for (const bad of [{ at: '내일쯤' }, { at: '2026-12-01 07:00' }, { at: '2028-12-01 07:00' }, { in_minutes: 0 }, { in_minutes: 99999 }, {}]) assert.throws(() => agent.reminderTime(bad, now), undefined, JSON.stringify(bad));
});
test('날짜는 정해 둔 모양만 받는다', () => {
  assert.equal(agent.dayKeyFrom('tomorrow', NOW), '2026-12-25');
  assert.equal(agent.dayKeyFrom('2027-01-02', NOW), '2027-01-02');
  for (const bad of ['next week', '2026-13-40', '12/30']) assert.throws(() => agent.dayKeyFrom(bad, NOW), undefined, bad);
});
test('도구 이름은 겹치지 않고 모두 설명이 있다', () => {
  const names = agent.TOOLS.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const t of agent.TOOLS) assert.ok(t.description && t.input_schema.type === 'object', t.name);
});
