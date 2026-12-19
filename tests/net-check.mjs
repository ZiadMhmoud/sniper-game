// two players through a real server: node tests/net-check.mjs
import assert from 'assert/strict';
import { Client } from '@colyseus/sdk';
import { start } from '../server/server.js';
import { signSession } from '../server/accounts.js';

process.env.JWT_SECRET = 'test-only-secret';
const player = async name => { const c = new Client('ws://127.0.0.1:2599'); c.auth.token = await signSession(name, 60_000); return c; };

const server = await start(2599), wait = ms => new Promise(r => setTimeout(r, ms));
const got = [];
let joined = 0;
const join = async code => (await player('p' + ++joined)).joinOrCreate('duel', code ? { code } : {});
const anyone = new Client('ws://127.0.0.1:2599'); anyone.auth.token = '';
await assert.rejects(anyone.joinOrCreate('duel', {}), e => e.code === 525, 'no session, no room');
const forger = new Client('ws://127.0.0.1:2599'); forger.auth.token = 'not.a.token';
await assert.rejects(forger.joinOrCreate('duel', {}), e => e.code === 525, 'a made-up session');
const a = await join(), seen = [];
a.onMessage('ready', m => seen.push(m.name));
const b = await join();
assert.equal(a.roomId, b.roomId, 'both in one room');
for (const type of ['ready', 'move', 'shot', 'left', 'reload', 'new', 'throw', 'damage']) b.onMessage(type, m => got.push([type, m]));
a.onMessage('*', () => {});
await wait(200);
assert.deepEqual([seen, got.filter(g => g[0] === 'ready').map(g => g[1].name)], [['p2'], ['p1']], 'each side is told who it faces');
a.send('move', { x: 1, y: 0, z: -3, yaw: 0, crouch: true });
a.send('move', { x: 'bad', y: 0, z: 0, yaw: 0 });
a.send('shot', { from: [0, 1, 0], to: [0, 1, 30], part: 'body' });
a.send('shot', { from: [0, 1, 0], to: [0, 1, 30], part: 'head' });      // too soon: rifle still cycling
await wait(300);
const of = type => got.filter(g => g[0] === type);
assert.equal(of('move').length, 1, 'bad move dropped');
assert.equal(of('shot').length, 1, 'rate of fire enforced');
assert.equal(of('shot')[0][1].part, 'body');
const lob = { kind: 'grenade', from: [0, 1, 0], vel: [0, 3, 20] };
a.send('damage', { amount: 100 });                                      // nothing thrown yet
a.send('throw', { ...lob, kind: 'nuke' });
a.send('throw', lob);
a.send('throw', lob);                                                   // too soon
a.send('damage', { amount: 50 });
a.send('damage', { amount: 20 });                                       // two hits at the same moment both count
a.send('damage', { amount: 20, self: true });
a.send('damage', { amount: 500 });
await wait(300);
assert.deepEqual(of('throw').map(g => g[1]), [lob], 'one good throw gets through');
assert.deepEqual(of('damage').map(g => [g[1].amount, g[1].self]), [[50, false], [20, false], [20, true]], 'damage only after a throw, within bounds');
// a move reaches the opponent in under a second (localhost, so this guards the server, not the internet)
const before = of('move').length, sentAt = Date.now();
a.send('move', { x: 2, y: 0, z: 0, yaw: 0 });
while (of('move').length === before) { assert.ok(Date.now() - sentAt < 1000, 'move took over a second'); await wait(5); }
console.log('move delivered in', Date.now() - sentAt, 'ms');
// a network drop keeps the match: same seat, back within a second
b.onMessage('lag', m => got.push(['lag', m]));
a.reconnection.minUptime = 0;                        // the SDK won't retry a room younger than 5 s
const back = new Promise(r => a.onReconnect(r));
const droppedAt = Date.now();
a.connection.close(4010);                            // MAY_TRY_RECONNECT: what a broken link looks like
await back;
console.log('reconnected in', Date.now() - droppedAt, 'ms');
assert.ok(Date.now() - droppedAt < 1000, 'reconnect took over a second');
await wait(200);
assert.deepEqual([of('lag').map(g => g[1]), of('left').length], [[true, false], 0], 'the other player waits instead of losing the match');
const moves = of('move').length;
a.send('move', { x: 3, y: 0, z: 0, yaw: 0 });
await wait(200);
assert.equal(of('move').length, moves + 1, 'the match goes on after reconnect');
const third = await join();
assert.notEqual(third.roomId, a.roomId, 'a room holds two');
await third.leave();
await a.leave();
await wait(300);
assert.equal(of('left').length, 1, 'the other player is told');
const p1 = await join('K7QM'), p2 = await join('K7QM'), p3 = await join('WXYZ'), open1 = await join();
assert.equal(p1.roomId, p2.roomId, 'same code, same room');
assert.notEqual(p3.roomId, p1.roomId, 'other code, other room');
assert.notEqual(open1.roomId, p1.roomId, 'no code never lands in a private room');
for (const c of [p1, p2, p3, open1]) await c.leave();
console.log('net ok');
await b.leave();
await server.gracefullyShutdown(false);
process.exit(0);
