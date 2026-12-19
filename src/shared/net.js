// الاتصال بسيرفر الماتش (Rust: apps/game-server). بيتحمل بس لما تفتح اللعبة بـ ?online
import { token } from './api-client.js';

export const AUTH_FAILED = 4001;                   // the server refused the session
const SEAT_GONE = 4002;                            // asked to resume a match that is over
const GIVE_UP_MS = 10_000, RETRY_MS = 200;         // the server holds a dropped seat for 10 s

export function connect(url, handlers) {
  const asked = new URLSearchParams(location.search).get('room');   // ?room=K7QM joins that private room
  const code = /^[A-Z0-9]{4}$/.test(asked ?? '') ? asked : '';
  const session = token();                                          // the server only lets signed-in players in
  return new Promise((resolve, reject) => {
    let ws, joined = false, lostAt = 0;
    const room = { send: (t, data) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...data, t })); } };
    const open = () => {
      ws = new WebSocket(url);
      ws.onopen = () => ws.send(JSON.stringify({ token: session, code, resume: joined }));
      ws.onmessage = ({ data }) => {
        const msg = JSON.parse(data);
        if (msg.t !== 'joined') return handlers[msg.t]?.(msg);
        lostAt = 0;
        if (joined) return handlers.back();
        joined = true; resolve(room);
      };
      ws.onclose = ({ code }) => {
        if (!joined) return reject(Object.assign(new Error('match server: ' + code), { code }));
        if (!lostAt) { lostAt = Date.now(); handlers.dropped(); }
        if (code === AUTH_FAILED || code === SEAT_GONE || Date.now() - lostAt > GIVE_UP_MS) return handlers.closed();
        setTimeout(open, RETRY_MS);
      };
    };
    open();
  });
}
