// the game's own net.js against the Rust match server: pnpm rust-check
import assert from 'assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signSession } from '../server/accounts.js';
import { GUNS, cooldownOf } from '../src/menu/menu-data.js';

const source = fs.readFileSync('apps/game-server/src/lobby.rs', 'utf8');
assert.equal(Number(/RELOAD: Duration = Duration::from_millis\((\d+)\)/.exec(source)[1]),
  Math.round(Math.min(...GUNS.map(cooldownOf)) * 1000 - 100), 'the server rate of fire matches the fastest rifle');

process.env.JWT_SECRET = 'test-only-secret';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rust-check-'));
const data = path.join(dir, 'data.json');
const revoked = await signSession('gone', 60_000);
fs.writeFileSync(data, JSON.stringify({ revoked: { [JSON.parse(Buffer.from(revoked.split('.')[1], 'base64url')).jti]: 9e9 }, users: { ali: { progress: { owned: { char: [0, 6] } } } } }));
const exe = path.resolve('apps/game-server/target/debug/game-server' + (process.platform === 'win32' ? '.exe' : ''));
const server = spawn(exe, { env: { ...process.env, PORT: '2597', DATA_FILE: data }, stdio: ['ignore', 'pipe', 'inherit'] });
process.on('exit', () => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
process.on('uncaughtException', e => { console.error(e); process.exit(1); });
await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('error', reject); server.once('exit', reject); });

const URL_ = 'ws://127.0.0.1:2597/ws';
const sockets = [], Native = globalThis.WebSocket;
globalThis.WebSocket = class extends Native { constructor(url) { super(url); sockets.push(this); } };
let current;
globalThis.localStorage = { getItem: () => JSON.stringify({ token: current }) };
globalThis.location = { search: '' };
const { connect, AUTH_FAILED } = await import('../src/shared/net.js');

const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(test, what) { const at = Date.now(); while (!test()) { assert.ok(Date.now() - at < 1000, what + ' took over a second'); await wait(5); } }
async function join(name, code = '', session) {
  current = session ?? await signSession(name, 60_000);
  location.search = code ? '?room=' + code : '';
  const got = [];
  const handlers = Object.fromEntries(['ready', 'move', 'shot', 'hit', 'heal', 'throw', 'damage', 'reload', 'taunt', 'new', 'left', 'lag', 'dropped', 'back', 'closed', 'look']
    .map(t => [t, m => got.push([t, m])]));
  const room = await connect(URL_, handlers);
  return { room, got, socket: sockets.at(-1), of: t => got.filter(g => g[0] === t).map(g => g[1]) };
}

await assert.rejects(join('x', '', ''), e => e.code === AUTH_FAILED, 'no session, no room');
await assert.rejects(join('x', '', 'not.a.token'), e => e.code === AUTH_FAILED, 'a made-up session');
await assert.rejects(join('gone', '', revoked), e => e.code === AUTH_FAILED, 'a logged-out session');

const a = await join('ali'), b = await join('bob');
await until(() => a.of('ready').length && b.of('ready').length, 'ready');
assert.deepEqual([a.of('ready')[0].name, b.of('ready')[0].name], ['bob', 'ali'], 'each side is told who it faces');

a.room.send('move', { x: 'bad', y: 0, z: 0, yaw: 0 });
a.room.send('move', { x: 1, y: 0, z: -3, yaw: 0, crouch: true });
await until(() => b.of('move').length, 'move');
a.room.send('shot', { from: [0, 1, 0], to: [0, 1, 30], part: 'body' });
a.room.send('shot', { from: [0, 1, 0], to: [0, 1, 30], part: 'head' });      // too soon: rifle still cycling
a.room.send('damage', { amount: 100 });                                      // nothing thrown yet
a.room.send('throw', { kind: 'nuke', from: [0, 1, 0], vel: [0, 3, 20] });
a.room.send('throw', { kind: 'grenade', from: [0, 1, 0], vel: [0, 3, 20] });
a.room.send('damage', { amount: 50 });
a.room.send('damage', { amount: 500 });
a.room.send('reload');
a.room.send('taunt', { i: 2 });
a.room.send('heal');
a.room.send('heal');
a.room.send('new');
await until(() => b.of('new').length, 'messages');
b.room.send('hit', { part: 'leg' });
b.room.send('hit', { part: 'body' });
b.room.send('hit', { part: 'head' });                                        // one bullet, one answer
b.room.send('new');
await until(() => a.of('new').length, 'hit');
assert.deepEqual(a.of('hit').map(m => m.part), ['body'], 'the one shot at confirms the hit');
assert.equal(b.of('move').length, 1, 'bad move dropped');
assert.deepEqual(b.of('shot').map(m => m.part), ['body'], 'rate of fire enforced');
assert.deepEqual(b.of('throw').map(m => m.kind), ['grenade']);
assert.deepEqual(b.of('damage').map(m => [m.amount, m.self]), [[50, false]], 'damage only after a throw, within bounds');
assert.deepEqual([b.of('reload').length, b.of('taunt')[0].i], [1, 2]);
assert.equal(b.of('heal').length, 1, 'a heal is passed on, not spammed');

// only a bought character is shown to the other side
for (const char of [6, 11]) a.room.send('look', { char, outfit: 1, weapon: 2 });
b.room.send('look', { char: 6, outfit: 0, weapon: 0 });
await until(() => b.of('look').length === 2 && a.of('look').length, 'look');
assert.deepEqual([b.of('look').map(m => m.char), a.of('look')[0].char, b.of('look')[0].weapon], [[6, 0], 0, 2]);

// a network drop keeps the match
const droppedAt = Date.now();
a.socket.close(4010);                                                        // any code but 1000/1001 = not on purpose
await until(() => a.of('back').length && b.of('lag').length === 2, 'reconnect');
console.log('reconnected in', Date.now() - droppedAt, 'ms');
assert.deepEqual([b.of('lag').map(m => m.away), b.of('left').length, a.of('closed').length, b.of('ready').length], [[true, false], 0, 0, 1]);
const sentAt = Date.now();
a.room.send('move', { x: 2, y: 0, z: 0, yaw: 0, vault: .5 });
await until(() => b.of('move').length === 2, 'move after reconnect');
assert.equal(b.of('move')[1].vault, .5, 'the other side sees a vault');
console.log('move delivered in', Date.now() - sentAt, 'ms');

// leaving on purpose ends it at once
sockets.filter(s => s.readyState === Native.OPEN)[0].close(1000);             // the player who is still there learns right away
await until(() => a.of('left').length + b.of('left').length === 1, 'left');

const p1 = await join('p1', 'K7QM'), p2 = await join('p2', 'K7QM'), p3 = await join('p3', 'WXYZ');
await until(() => p1.of('ready').length && p2.of('ready').length, 'private room');
await wait(100);
assert.equal(p3.of('ready').length, 0, 'another code is another room');
console.log('rust server ok');
process.exit(0);
