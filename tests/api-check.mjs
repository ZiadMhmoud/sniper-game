// accounts, friends and the leaderboard: node tests/api-check.mjs
import assert from 'assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeApi } from '../server/api.js';
import { memoryStore } from '../server/accounts.js';

process.env.JWT_SECRET = 'test-only-secret';
const store = memoryStore();          // the real @colyseus/auth, without a database

const file = path.join(os.tmpdir(), `sniper-api-${Date.now()}.json`);
const server = makeApi(file, { store });
await new Promise((r) => server.listen(2598, '127.0.0.1', r));
const call = async (method, url, body, token) => {
  const res = await fetch('http://127.0.0.1:2598' + url, { method, body: body && JSON.stringify(body), headers: token ? { authorization: 'Bearer ' + token } : {} });
  return Object.assign(await res.json(), { code: res.status });   // arrays keep working: code rides along as a property
};
const mail = (name) => name.toLowerCase() + '@x.test';
const reg = async (name) => (await call('POST', '/register', { name, email: mail(name), pass: 'secret1' })).token;

const a = await reg('Ahmed'), b = await reg('Boda'), c = await reg('Cairo');
assert.equal((await call('POST', '/register', { name: 'ahmed', email: 'other@x.test', pass: 'secret1' })).code, 409, 'names are unique, any case');
assert.equal((await call('POST', '/register', { name: 'Dina', email: 'AHMED@x.test', pass: 'secret1' })).code, 409, 'e-mails are unique, any case');
assert.equal((await call('POST', '/register', { name: 'x', email: 'x@x.test', pass: 'secret1' })).code, 400);
assert.equal((await call('POST', '/register', { name: 'Dina', email: 'not-an-email', pass: 'secret1' })).code, 400);
assert.equal((await call('POST', '/login', { email: mail('Ahmed'), pass: 'wrong!!' })).code, 401);
assert.equal((await call('POST', '/login', { email: 'nobody@x.test', pass: 'secret1' })).code, 401);
assert.equal((await call('GET', '/me', null, 'not.a.token')).code, 401, 'a made-up token');
assert.ok((await call('POST', '/login', { email: 'Ahmed@X.test', pass: 'secret1' })).token, 'login works');
assert.equal((await call('GET', '/friends')).code, 401, 'no token, no data');

assert.equal((await call('POST', '/request', { name: 'Ahmed' }, a)).code, 400, 'not yourself');
assert.equal((await call('POST', '/request', { name: 'nobody' }, a)).code, 404);
await call('POST', '/request', { name: 'Boda' }, a);
assert.equal((await call('POST', '/request', { name: 'Boda' }, a)).code, 409, 'no duplicate request');
assert.equal((await call('GET', '/requests', null, b)).incoming[0].name, 'Ahmed');
assert.equal((await call('GET', '/requests', null, a)).outgoing[0].name, 'Boda');
assert.equal((await call('POST', '/accept', { name: 'Cairo' }, b)).code, 404, 'cannot accept a request that does not exist');
await call('POST', '/accept', { name: 'Ahmed' }, b);
assert.equal((await call('GET', '/friends', null, a))[0].name, 'Boda');
assert.equal((await call('GET', '/friends', null, b))[0].name, 'Ahmed', 'friendship goes both ways');

await call('POST', '/request', { name: 'Cairo' }, a); await call('POST', '/decline', { name: 'Ahmed' }, c);
assert.equal((await call('GET', '/requests', null, c)).incoming.length, 0, 'declined');
await call('POST', '/request', { name: 'Cairo' }, a); await call('POST', '/cancel', { name: 'Cairo' }, a);
assert.equal((await call('GET', '/requests', null, c)).incoming.length, 0, 'cancelled');
await call('POST', '/request', { name: 'Ahmed' }, c);
await call('POST', '/request', { name: 'Cairo' }, a);
assert.equal((await call('GET', '/friends', null, c)).length, 1, 'crossed requests become a friendship');

await call('POST', '/sync', { level: 5, won: true }, b); await call('POST', '/sync', { level: 3, won: true }, b); await call('POST', '/sync', { level: 2, won: true }, a);
await call('POST', '/sync', { kill: true }, c); await call('POST', '/sync', { kill: true }, c);
const top = await call('GET', '/top', null, c);
assert.deepEqual(top.top.map((u) => u.name), ['Cairo', 'Boda', 'Ahmed'], 'kills come first, then wins');
assert.equal(top.top[0].kills, 1, 'two kills in the same instant count once');
assert.equal(top.me.rank, 1);
assert.equal((await call('GET', '/friends', null, a)).find((f) => f.name === 'Boda').online, true, 'recent sync = online');
assert.ok(!fs.readFileSync(file, 'utf8').includes('secret1'), 'passwords are never stored');
await call('POST', '/unfriend', { name: 'Cairo' }, a);
assert.equal((await call('GET', '/friends', null, c)).length, 0, 'unfriending goes both ways');
assert.deepEqual((await call('GET', '/friends', null, a)).map((f) => f.name), ['Boda'], 'other friends stay');
assert.equal((await call('POST', '/unfriend', { name: 'Cairo' }, a)).code, 404);
assert.equal((await call('POST', '/request', { name: 'constructor' }, a)).code, 404, 'not a player');
// progress is stored per account, validated, and an older save never overwrites a newer one
const prog = (o = {}) => ({ progress: { level: 3, xp: 40, coins: 250, updated: 1000, day: '2026-12-17', loadout: { char: 1, outfit: 0, weapon: 0 }, owned: { char: [0, 1], outfit: [0, 2], weapon: [0] }, missions: [1, 0, 2], ...o } });
assert.equal((await call('GET', '/progress', null, a)).progress, null, 'new account has none');
await call('POST', '/progress', prog(), a);
assert.equal((await call('GET', '/progress', null, a)).progress.coins, 250);
assert.equal((await call('POST', '/progress', prog({ coins: -5 }), a)).code, 400, 'negative coins rejected');
assert.equal((await call('POST', '/progress', prog({ owned: { char: ['x'], outfit: [], weapon: [] } }), a)).code, 400, 'bad item list rejected');
await call('POST', '/progress', prog({ coins: 999, updated: 500 }), a);
assert.equal((await call('GET', '/progress', null, a)).progress.coins, 250, 'older save loses');
await call('POST', '/progress', prog({ coins: 300, updated: 2000 }), a);
assert.equal((await call('GET', '/progress', null, a)).progress.coins, 300, 'newer save wins');
assert.equal((await call('GET', '/progress', null, b)).progress, null, 'other accounts are untouched');
await call('POST', '/progress', prog({ updated: 3000, claimed: 3, streak: 2, daily: '2026-12-19', stats: { kills: 4, extra: 9 } }), a);
const kept = (await call('GET', '/progress', null, a)).progress;
assert.deepEqual([kept.claimed, kept.streak, kept.daily, kept.stats.kills, kept.stats.wins, kept.stats.extra], [3, 2, '2026-12-19', 4, 0, undefined], 'rewards state is stored');
assert.equal((await call('POST', '/progress', prog({ updated: 4000, stats: { kills: -1 } }), a)).code, 400, 'bad counts rejected');
await call('POST', '/progress', prog({ updated: 5000, missionsClaimed: ['win_1'], awardsClaimed: ['kills_1'] }), a);
const kept2 = (await call('GET', '/progress', null, a)).progress;
assert.deepEqual([kept2.missionsClaimed, kept2.awardsClaimed], [['win_1'], ['kills_1']], 'claimed lists are stored');
assert.equal((await call('POST', '/progress', prog({ updated: 6000, missionsClaimed: [123] }), a)).code, 400, 'bad claimed list rejected');
await call('POST', '/progress', prog({ updated: 7000, welcomed: true, missionProgress: { win_1: 1 } }), a);
const kept3 = (await call('GET', '/progress', null, a)).progress;
assert.deepEqual([kept3.welcomed, kept3.missionProgress.win_1], [true, 1], 'welcomed & missionProgress stored');
assert.equal((await call('POST', '/progress', prog({ updated: 8000, welcomed: 'yes' }), a)).code, 400, 'bad welcomed rejected');
assert.equal((await call('POST', '/progress', prog({ updated: 9000, missionProgress: { win_1: -1 } }), a)).code, 400, 'bad missionProgress rejected');

// characters: only POST /char adds or puts one on; the price comes from the server's catalog
const d = b, ch = async (body) => call('POST', '/char', body, d);
assert.equal((await ch({ i: 6 })).code, 409, 'nothing saved yet: nothing to pay with');
const mine = (o) => prog({ loadout: { char: 6, outfit: 0, weapon: 0 }, owned: { char: [0, 6, 11], outfit: [0], weapon: [0] }, ...o });
const first = (await call('POST', '/progress', mine({ coins: 1500 }), d)).progress;
assert.deepEqual([first.owned.char, first.loadout.char], [[0], 0], 'a save cannot grant itself a character');
assert.equal((await ch({ i: 6 })).code, 402, 'not enough coins');
assert.equal((await ch({ i: 99 })).code, 400, 'no such character');
assert.equal((await ch({ i: '6' })).code, 400);
const got = (await ch({ i: 11 })).progress;
assert.deepEqual([got.coins, got.owned.char, got.loadout.char, got.updated], [1000, [0, 11], 11, 1001], 'bought and worn at the server price');
assert.equal((await ch({ i: 11 })).progress.coins, 1000, 'paid once');
assert.equal((await ch({ i: 0, equip: false })).progress.loadout.char, 11, 'buying without equipping');
assert.equal((await ch({ i: 0 })).progress.loadout.char, 0);
assert.equal((await call('POST', '/progress', mine({ coins: 1500, updated: 1000 }), d)).progress.coins, 1000, 'a copy from before the purchase loses');

// sessions: /me, logout revokes the token, tokens expire, sign-ups are limited per address
assert.equal((await call('GET', '/me', null, a)).name, 'Ahmed');
await call('POST', '/logout', null, a);
assert.equal((await call('GET', '/me', null, a)).code, 401, 'logout kills the token on the server');
const short = makeApi(file + '.short', { ttlMs: 50, store: memoryStore() });
await new Promise((r) => short.listen(2597, '127.0.0.1', r));
const reg2 = await (await fetch('http://127.0.0.1:2597/register', { method: 'POST', body: JSON.stringify({ name: 'Temp', email: 'temp@x.test', pass: 'secret1' }) })).json();
await new Promise((r) => setTimeout(r, 120));
assert.equal((await fetch('http://127.0.0.1:2597/me', { headers: { authorization: 'Bearer ' + reg2.token } })).status, 401, 'expired token');
short.close();
await reg('User4'); await reg('User5');
assert.equal((await call('POST', '/register', { name: 'User6', email: 'u6@x.test', pass: 'secret1' })).code, 429, 'sign-up limit per address');
for (let i = 0; i < 10; i++) await call('POST', '/login', { email: mail('Boda'), pass: 'wrong!!' });
assert.equal((await call('POST', '/login', { email: mail('Boda'), pass: 'secret1' })).code, 429, 'guessing is slowed down');
console.log('api ok');
server.close(); fs.rmSync(file); fs.rmSync(file + '.short', { force: true });
process.exit(0);
