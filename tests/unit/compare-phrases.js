// 고치기 전·후 비교표: node tests/unit/compare-phrases.js <예전 intent.js>
'use strict';
const { ASKED, SIMILAR, describe } = require('./phrases');
const oldI = require(require('node:path').resolve(process.argv[2]));
const newI = require('../../lib/intent');
let a = 0, b = 0;
for (const [title, list] of [['부탁받은 말', ASKED], ['비슷한 말 30개', SIMILAR]]) {
  console.log(`\n### ${title}\n\n| 말 | 고치기 전 | 고친 뒤 |\n| --- | --- | --- |`);
  for (const [s, want] of list) {
    const o = describe(oldI, s), n = describe(newI, s);
    a += o === want; b += n === want;
    console.log(`| ${s} | ${o === want ? '✅' : '❌'} ${o} | ${n === want ? '✅' : '❌'} ${n} |`);
  }
}
console.log(`\n맞은 것: ${a} → ${b} / ${ASKED.length + SIMILAR.length}`);
