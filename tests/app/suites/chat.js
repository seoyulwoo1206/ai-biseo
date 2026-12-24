// 수다 모드가 앱에 붙어서 도는지 (자세한 규칙은 tests/unit/chat.test.js)
const claude = await require('./tests/helpers/fake-claude').start(() => [{ type: 'text', text: '헐 진짜? 나도 **좋아**해!' }]);
process.env.ANTHROPIC_BASE_URL = claude.url;
keys.save('claude', 'sk-ant-api03-selftest-not-a-real-key-000000000000');
saveConfig({ ai: { provider: 'claude', claudeModel: 'claude-opus-5-6' } });
await check('수다는 고른 모델과 상관없이 Haiku 로, 도구 없이 짧게', async () => {
  const r = await answer('공룡 얘기하자');
  assert.equal(r.chat, true);
  assert.equal(r.text, '헐 진짜? 나도 좋아해!');
  const b = claude.calls[0];
  assert.match(b.model, /haiku/);
  assert.equal((b.tools || []).length, 0);
  assert.ok(b.max_tokens <= 400);
});
await check('수다 중에도 타이머 부탁은 들어준다', async () => {
  await answer('10분 타이머');
  assert.equal(timerState().total, 600);
  stopTimer(false);
  assert.equal((await answer('티라노가 좋아')).chat, true);
});
await check('"그만"은 타이머가 아니라 수다를 끝낸다', async () => {
  startTimer('timer', 600);
  assert.equal((await answer('그만')).chat, true);
  assert.ok(timerState());
  stopTimer(false);
});
await claude.close();
