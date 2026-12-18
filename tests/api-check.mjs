// accounts, friends and the leaderboard: node tests/api-check.mjs
import assert from 'assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeApi } from '../server/api.js';

const file = path.join(os.tmpdir(), `sniper-api-${Date.now()}.json`);
const server = makeApi(file);
await new Promise((r) => server.listen(2598, '127.0.0.1', r));
const call = async (method, url, body, token) => {
  const res = await fetch('http://127.0.0.1:2598' + url, { method, body: body && JSON.stringify(body), headers: token ? { authorization: 'Bearer ' + token } : {} });
  return Object.assign(await res.json(), { code: res.status });   // arrays keep working: code rides along as a property
};
const reg = async (name) => (await call('POST', '/register', { name, pass: 'secret1' })).token;

const a = await reg('Ahmed'), b = await reg('Boda'), c = await reg('Cairo');
assert.equal((await call('POST', '/register', { name: 'ahmed', pass: 'secret1' })).code, 409, 'names are unique, any case');
assert.equal((await call('POST', '/register', { name: 'x', pass: 'secret1' })).code, 400);
assert.equal((await call('POST', '/login', { name: 'Ahmed', pass: 'wrong!!' })).code, 401);
assert.ok((await call('POST', '/login', { name: 'ahmed', pass: 'secret1' })).token, 'login works');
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
const top = await call('GET', '/top', null, c);
assert.deepEqual(top.top.map((u) => u.name), ['Boda', 'Ahmed', 'Cairo']);
assert.equal(top.me.rank, 3);
assert.equal((await call('GET', '/friends', null, a)).find((f) => f.name === 'Boda').online, true, 'recent sync = online');
assert.ok(!fs.readFileSync(file, 'utf8').includes('secret1'), 'passwords are never stored');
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

// sessions: /me, logout revokes the token, tokens expire, sign-ups are limited per address
assert.equal((await call('GET', '/me', null, a)).name, 'Ahmed');
await call('POST', '/logout', null, a);
assert.equal((await call('GET', '/me', null, a)).code, 401, 'logout kills the token on the server');
const short = makeApi(file + '.short', { ttlMs: 50 });
await new Promise((r) => short.listen(2597, '127.0.0.1', r));
const reg2 = await (await fetch('http://127.0.0.1:2597/register', { method: 'POST', body: JSON.stringify({ name: 'Temp', pass: 'secret1' }) })).json();
await new Promise((r) => setTimeout(r, 120));
assert.equal((await fetch('http://127.0.0.1:2597/me', { headers: { authorization: 'Bearer ' + reg2.token } })).status, 401, 'expired token');
short.close();
await reg('User4'); await reg('User5');
assert.equal((await call('POST', '/register', { name: 'User6', pass: 'secret1' })).code, 429, 'sign-up limit per address');
console.log('api ok');
server.close(); fs.rmSync(file); fs.rmSync(file + '.short', { force: true });
process.exit(0);
