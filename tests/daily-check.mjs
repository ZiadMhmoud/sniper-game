// node tests/daily-check.mjs
import assert from 'assert/strict';
import { RULES, dayOf, dailyRule, addResult, streakOf, shareText } from '../src/shared/daily.js';

assert.deepEqual(dailyRule('2026-12-19'), dailyRule('2026-12-19'), 'same day, same rule');
const month = Array.from({ length: 60 }, (_, i) => dailyRule(dayOf(Date.parse('2027-01-01') + i * 86_400_000)));
assert.equal(new Set(month.map(r => r.id)).size, RULES.length, 'every rule turns up');
assert.equal(new Set(month.map(r => r.wind)).size, 2, 'wind blows both ways');

const win = { won: true, mine: 3, theirs: 1, heads: 2, rounds: [true, false, true, true] };
let days = addResult({}, '2027-02-28', win);
days = addResult(days, '2027-03-01', win);
assert.equal(addResult(days, '2027-03-01', { ...win, won: false }), days, 'a replay does not overwrite');
assert.equal(streakOf(days, '2027-03-01'), 2, 'across a month end');
assert.equal(streakOf(days, '2027-03-02'), 2, 'still alive before today is played');
assert.equal(streakOf(days, '2027-03-03'), 0, 'a missed day ends it');
assert.equal(streakOf(addResult(days, '2027-03-02', { ...win, won: false }), '2027-03-02'), 0, 'a loss ends it');
const text = shareText(dailyRule('2027-03-01'), win, 2);
assert.match(text, /🟩🟥🟩🟩/); assert.match(text, /إنت 3 · الخصم 1/); assert.match(text, /ستريك 2/);
console.log('daily-check ok');
