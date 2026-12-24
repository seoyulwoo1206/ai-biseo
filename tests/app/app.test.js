// 진짜 앱을 띄워서 하는 시험들. 시험마다 자기 임시 폴더를 쓰니까 몇 개씩 같이 돌린다.
'use strict';
const { describe, test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const electron = require('electron');

const dir = path.join(__dirname, 'suites');
const only = (process.env.SUITES || '').split(',').filter(Boolean);
const names = fs.readdirSync(dir).map((f) => f.replace(/\.js$/, '')).filter((n) => !only.length || only.includes(n));

function run(name) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `aibiseo-test-${name}-`)); // 이 시험만의 설정·키·기록
    const env = { ...process.env, AIBISEO_TEST_DIR: dir };
    delete env.ELECTRON_RUN_AS_NODE;
    const p = spawn(electron, [path.join(__dirname, 'entry.js'), name], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    const kill = setTimeout(() => p.kill(), 270000);
    p.on('close', (code) => {
      clearTimeout(kill);
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch {
        /* 아직 붙잡고 있는 파일이 있으면 임시 폴더에 남겨 둔다 */
      }
      const lines = out.split('\n').filter((l) => l.startsWith('@@TEST ')).map((l) => JSON.parse(l.slice(7)));
      resolve({ code, results: lines.filter((l) => l.name), done: lines.find((l) => l.done), out });
    });
  });
}

describe('앱', { concurrency: Number(process.env.TEST_JOBS || 3) }, () => {
  for (const name of names) {
    test(name, async (t) => {
      const r = await run(name);
      for (const x of r.results) await t.test(x.name, () => { if (!x.ok) throw new Error(x.error); });
      // 중간에 꺼졌거나 확인한 게 하나도 없으면 그것도 실패
      if (!r.done || r.code !== 0 && !r.results.some((x) => !x.ok) || !r.results.length) throw new Error(`시험이 끝까지 안 돌았어 (종료 ${r.code})\n${r.out.slice(-1500)}`);
    });
  }
});
