// 수다 모드 (lib/chat.js)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const chat = require('../../lib/chat');

const make = (over = {}) => {
  const said = [];
  const c = chat.createChat({
    reply: async (text, history, system) => (said.push({ text, history: [...history], system }), { text: `대답 ${said.length}` }),
    isCommand: (t) => /타이머/.test(t),
    charName: () => '하늘냥',
    ...over,
  });
  return { c, said };
};

test('주제를 말하면 시작하고 "그만" 하면 끝난다', async () => {
  const { c, said } = make();
  assert.equal((await c.turn('공룡 얘기하자')).chat, true);
  assert.equal(c.topic(), '공룡');
  await c.turn('난 티라노가 좋아');
  assert.equal(said[1].history.length, 2);
  assert.match(said[1].system, /"공룡"/);
  assert.equal((await c.turn('그만')).chat, true);
  assert.equal(c.active(), false);
  assert.equal(await c.turn('난 티라노가 좋아'), null);
});
test('주제 없이 시작하면 무슨 얘기 할지 먼저 묻는다', async () => {
  const { c, said } = make();
  await c.turn('수다 떨자');
  assert.equal(said.length, 0);
  await c.turn('고양이');
  assert.equal(c.topic(), '고양이');
});
test('비서에게 하는 부탁은 수다가 아니다', async () => {
  const { c } = make();
  for (const s of ['오늘 일정 얘기해 줘', '엄마한테 얘기해 줘', '10분 타이머', '안녕']) assert.equal(await c.turn(s), null, s);
  await c.turn('공룡 얘기하자');
  assert.equal(await c.turn('10분 타이머'), null);
  assert.equal(c.active(), true);
});
test('첫 마디부터 실패하면 수다를 접고, 중간 실패면 이어 간다', async () => {
  let fail = true;
  const { c } = make({ reply: async () => { if (fail) throw new Error('인터넷 연결을 확인해 줘.'); return { text: '응' }; } });
  assert.equal((await c.turn('공룡 얘기하자')).failed, true);
  assert.equal(c.active(), false);
  fail = false;
  await c.turn('공룡 얘기하자');
  fail = true;
  await c.turn('티라노');
  assert.equal(c.active(), true);
});
test('AI 연결이 없으면 언제든 접는다', async () => {
  let err = null;
  const { c } = make({ reply: async () => { if (err) throw new Error(err); return { text: '응' }; } });
  await c.turn('공룡 얘기하자');
  err = 'NO_KEY';
  assert.match((await c.turn('티라노')).text, /AI 연결/);
  assert.equal(c.active(), false);
});
test('기억하는 말은 12개까지', async () => {
  const { c, said } = make();
  await c.turn('공룡 얘기하자');
  for (let i = 0; i < 12; i++) await c.turn('말 ' + i);
  assert.equal(said[said.length - 1].history.length, 12);
});
