// node tests/progress-check.mjs
import assert from 'assert/strict';
import { applyMatch } from '../src/shared/progress.js';
const base = { level: 1, xp: 95, coins: 0, missions: [0, 0, 0] };
let r = applyMatch(base, { won: true, heads: 1 });
assert.equal(r.session.level, 2, 'level up'); assert.equal(r.leveled, true);
assert.equal(r.xp, 60, '30 win + 30 mission'); assert.equal(r.coins, 40);
r = applyMatch(r.session, { won: false, heads: 3 });
assert.equal(r.xp, 50, '10 + 40 headshot mission'); assert.equal(r.session.missions[1], 4);
r = applyMatch(r.session, { won: false, heads: 0 });
assert.equal(r.coins, 30, '10 + 20 third-match mission'); 
r = applyMatch(r.session, { won: false, heads: 0 });
assert.equal(r.coins, 10, 'missions pay once');
console.log('progress ok');
