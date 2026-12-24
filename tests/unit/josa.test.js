'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { josa } = require('../../lib/josa');
test('받침에 맞는 말', () => {
  for (const [w, want] of [['미술', '이야'], ['체육', '이야'], ['영어', '야'], ['공통국어2', '야'], ['공통국어1', '이야'], ['수학(가)', '이야'], ['수학Ⅱ', '야']]) assert.equal(josa(w, '이야', '야'), w + want, w);
  assert.equal(josa('제주', '은', '는'), '제주는');
});
