// 가짜 Claude: 받은 요청을 적어 두고, 정해 준 대답을 돌려준다 (null 이면 고장). 진짜 Claude 는 부르지 않는다.
'use strict';
const http = require('node:http');

async function start(reply = () => [{ type: 'text', text: '가짜 대답' }]) {
  const calls = [];
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const body = JSON.parse(raw || '{}');
      calls.push(body);
      const content = await reply(body, calls.length);
      if (!content) return res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'broken' } }));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content, stop_reason: content.some((c) => c.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
    });
  });
  srv.keepAliveTimeout = 120000; // 느린 컴퓨터에서 쓰던 연결이 중간에 끊기지 않게
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, calls, close: () => new Promise((r) => (srv.closeAllConnections(), srv.close(r))) };
}
module.exports = { start };
