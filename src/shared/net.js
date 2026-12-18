// الاتصال بسيرفر Colyseus. بيتحمل بس لما تفتح اللعبة بـ ?online
import { Client } from '@colyseus/sdk';

export async function connect(url, handlers) {
  const code = new URLSearchParams(location.search).get('room');   // ?room=K7QM joins that private room
  const room = await new Client(url).joinOrCreate('duel', /^[A-Z0-9]{4}$/.test(code ?? '') ? { code } : {});
  for (const [type, handle] of Object.entries(handlers)) room.onMessage(type, handle);
  room.onLeave(() => handlers.closed());
  return room;
}
