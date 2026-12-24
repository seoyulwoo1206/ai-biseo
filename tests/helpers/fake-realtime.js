// 가짜 실시간 채널(Supabase Realtime): 같은 채널을 듣는 쪽끼리 말을 전해 준다.
'use strict';
const crypto = require('node:crypto');

function attach(server) {
  const socks = new Set();
  const frame = (text) => {
    const b = Buffer.from(text);
    const h = b.length < 126 ? Buffer.from([0x81, b.length]) : b.length < 65536 ? Buffer.from([0x81, 126, b.length >> 8, b.length & 255]) : null;
    if (!h) throw new Error('too long for the fake');
    return Buffer.concat([h, b]);
  };
  server.on('upgrade', (req, socket) => {
    const v2 = /vsn=2/.test(req.url);
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const topics = new Map(); // 채널 → join_ref
    const me = {
      topics,
      drop: () => socket.destroy(),
      send: (topic, event, payload, ref = null) => {
        if (socket.destroyed) return;
        socket.write(frame(JSON.stringify(v2 ? [topics.get(topic) ?? null, ref, topic, event, payload] : { topic, event, payload, ref })));
      },
    };
    socks.add(me);
    const handle = (m) => {
      if (m.event === 'phx_join') topics.set(m.topic, m.join_ref ?? m.ref);
      if (m.event === 'phx_leave') topics.delete(m.topic);
      if (m.event === 'broadcast') {
        for (const s of socks) if (s !== me && s.topics.has(m.topic)) s.send(m.topic, 'broadcast', m.payload);
        return;
      }
      if (['phx_join', 'phx_leave', 'heartbeat', 'access_token'].includes(m.event)) me.send(m.topic, 'phx_reply', { status: 'ok', response: m.event === 'phx_join' ? { postgres_changes: [] } : {} }, m.ref);
    };
    let buf = Buffer.alloc(0);
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 6) {
        const op = buf[0] & 15;
        let len = buf[1] & 127;
        let at = 2;
        if (len === 126) { len = buf.readUInt16BE(2); at = 4; }
        if (buf.length < at + 4 + len) return;
        const mask = buf.subarray(at, at + 4);
        const data = Buffer.from(buf.subarray(at + 4, at + 4 + len)).map((x, i) => x ^ mask[i % 4]);
        buf = buf.subarray(at + 4 + len);
        if (op === 8) { socket.end(Buffer.from([0x88, 0])); continue; }
        if (op === 1) {
          const j = JSON.parse(data.toString());
          handle(Array.isArray(j) ? { join_ref: j[0], ref: j[1], topic: j[2], event: j[3], payload: j[4] } : j);
        } else if (op === 2 && data[0] === 3) {
          // supabase-js 가 방송을 보내는 모양: [종류, 길이 5개, 부호화] + 글자들 + 내용
          const [, a, b, c, e, meta] = data;
          let o = 7 + a + b;
          const topic = data.subarray(o, (o += c)).toString();
          const event = data.subarray(o, (o += e)).toString();
          handle({ topic, event: 'broadcast', payload: { type: 'broadcast', event, payload: JSON.parse(data.subarray(o + meta).toString()) } });
        }
      }
    });
    const gone = () => socks.delete(me);
    socket.on('close', gone);
    socket.on('error', gone);
  });
  return { dropAll: () => socks.forEach((s) => s.drop()), listening: (channel) => [...socks].some((s) => s.topics.has(`realtime:aibiseo-${channel}`)) };
}
module.exports = { attach };
