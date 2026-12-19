// سيرفر 1 ضد 1 بـ Colyseus: غرفة لاعبين، بينقل الحركة والضرب بينهم
import { Server, Room } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { pathToFileURL } from 'url';
import { makeApi } from './api.js';
import Anthropic from '@anthropic-ai/sdk';
import { makeBrain } from './bot-brain.js';
import { postgresStore, readSession } from './accounts.js';
import { GUNS, cooldownOf } from '../src/menu/menu-data.js';

const number = v => Number.isFinite(v) && Math.abs(v) < 500;
const point = v => Array.isArray(v) && v.length === 3 && v.every(number);
const RELOAD = Math.min(...GUNS.map(cooldownOf)) * 1000 - 100;   // the fastest rifle there is, less network jitter
const THROWS = ['grenade', 'brick', 'molotov'];
const RECONNECT_S = 10;          // a dropped player's seat is held this long
const GOING_AWAY = 1001;         // the tab was closed or left the page: not a network drop

// shortcut: players are trusted for where they stand and what they hit; move hit tests here before playing with strangers
class Duel extends Room {
  maxClients = 2;
  maxMessagesPerSecond = 60;

  onCreate() {
    const last = new Map();
    const pass = (from, type, data) => this.clients.forEach(c => c !== from && c.send(type, data));
    this.onMessage('move', (client, m) => {
      if (m && [m.x, m.y, m.z, m.yaw].every(number)) pass(client, 'move', { x: m.x, y: m.y, z: m.z, yaw: m.yaw, crouch: !!m.crouch });
    });
    this.onMessage('shot', (client, m) => {
      if (!m || !point(m.from) || !point(m.to) || ![null, 'head', 'body'].includes(m.part)) return;
      if (Date.now() - (last.get(client.sessionId) ?? 0) < RELOAD) return;
      last.set(client.sessionId, Date.now());
      pass(client, 'shot', { from: m.from, to: m.to, part: m.part });
    });
    const thrown = new Map();           // sessionId -> when they last threw
    this.onMessage('throw', (client, m) => {
      if (!m || !THROWS.includes(m.kind) || !point(m.from) || !point(m.vel) || Date.now() - (thrown.get(client.sessionId) ?? 0) < 800) return;
      thrown.set(client.sessionId, Date.now());
      pass(client, 'throw', { kind: m.kind, from: m.from, vel: m.vel });
    });
    // what a throw did: to the other player, or (self) to the thrower
    this.onMessage('damage', (client, m) => {
      // only while something they threw can still be flying or burning
      if (!Number.isInteger(m?.amount) || m.amount < 1 || m.amount > 100 || Date.now() - (thrown.get(client.sessionId) ?? 0) > 15000) return;
      pass(client, 'damage', { amount: m.amount, self: !!m.self });
    });
    this.onMessage('reload', client => pass(client, 'reload'));
    this.onMessage('new', client => pass(client, 'new'));
    this.onMessage('taunt', (client, m) => pass(client, 'taunt', { i: Number.isInteger(m?.i) ? m.i & 3 : 0 }));
    this.onMessage('look', (client, m) => {
      const idx = v => (Number.isInteger(v) && v >= 0 && v <= 99 ? v : 0);
      pass(client, 'look', { char: idx(m?.char), outfit: idx(m?.outfit), weapon: idx(m?.weapon) });
    });
  }
  // each side is told who it is facing
  onJoin() { if (this.clients.length === 2) for (const c of this.clients) c.send('ready', { name: this.clients.find(o => o !== c).auth.name }); }
  // a network blip keeps the match: the SDK retries from 100 ms
  // shortcut: shots sent during the gap are not replayed, so health can differ; move health to the server to fix
  onDrop(client, code) {
    if (code === GOING_AWAY) return;                       // no seat held, onLeave runs now
    this.broadcast('lag', true, { except: client });
    this.allowReconnection(client, RECONNECT_S).catch(() => {});   // expiry ends in onLeave
  }
  onReconnect(client) {
    const other = this.clients.find(c => c !== client);
    if (other) other.send('lag', false);
    else if (this.over) client.send('left');               // they quit while this one was away
  }
  onLeave() { this.over = true; this.broadcast('left'); }
}

// session(token) -> the signed-in player, or null: only they get into a room
export async function start(port, { session = readSession } = {}) {
  const server = new Server({ transport: new WebSocketTransport(), greet: false });
  class SignedInDuel extends Duel { static async onAuth(token) { return (await session(token)) ?? false; } }
  server.define('duel', SignedInDuel).filterBy(['code']);   // a 4-character code picks the room; no code = open matchmaking
  await server.listen(port);
  return server;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 2567;        // read before .env: its PORT belongs to apps/api
  try { process.loadEnvFile('.env'); } catch { /* the variables may be set already */ }
  if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) throw new Error('set DATABASE_URL and JWT_SECRET in .env (see .env.example)');
  const store = await postgresStore(process.env.DATABASE_URL);
  const apiPort = Number(process.env.API_PORT) || 2568;
  const brain = makeBrain(new Anthropic({ timeout: 20_000, maxRetries: 1 }));
  const api = makeApi(process.env.DATA_FILE || 'data.json', { brain, store });
  await start(port, { session: api.session });
  api.listen(apiPort, () => console.log('accounts API on port', apiPort));
  console.log('duel server ready on port', port);
}
