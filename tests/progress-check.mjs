// node tests/progress-check.mjs
import assert from 'assert/strict';
import { applyMatch, earn, applyDaily, applyWelcome, killReward, claimMission, claimAward, countClaimable, ensureToday, dayOf } from '../src/shared/progress.js';
import { missionsForDay } from '../src/menu/menu-data.js';

const t1 = Date.UTC(2026, 0, 1, 12), t2 = Date.UTC(2026, 0, 2, 12);
const m1 = missionsForDay(dayOf(t1)), m2 = missionsForDay(dayOf(t2));
assert.equal(m1.length, 3, '3 daily missions');
assert.equal(new Set(m1.map((m) => m.stat)).size, 3, 'distinct stat types per day');
assert.deepEqual(missionsForDay(dayOf(t1)), m1, 'deterministic for the same day');
assert.notDeepEqual(m1.map((m) => m.id), m2.map((m) => m.id), 'rotates across days');

// match rewards pay base xp/coins only; completed missions and awards wait to be claimed manually
const base = { level: 1, xp: 95, coins: 0, missions: [0, 0, 0], day: dayOf(t1) };
let r = applyMatch(base, { won: true, heads: 1 }, t1);
assert.equal(r.session.level, 2, 'level up'); assert.equal(r.leveled, true);
assert.equal(r.xp, 30, 'base win xp only (missions wait for click)');
assert.equal(r.coins, 40, 'base win coins only (first-win award waits for click)');
assert.ok(r.awards.includes('لقب: قنّاص مبتدئ'), 'level reward still granted');
assert.ok(r.awards.includes('جايزة جاهزة: أول فوز'), 'first-win award announced as ready');

// claiming the first-win award pays its 50 coins once
assert.equal(claimAward(r.session, 'wins_10', t1), null, 'cannot claim unfinished award');
const aClaim = claimAward(r.session, 'wins_1', t1);
assert.equal(aClaim.coins, 50, 'first-win coins paid on click');
assert.equal(aClaim.session.coins, 90, '40 win + 50 claimed');
assert.equal(claimAward(aClaim.session, 'wins_1', t1), null, 'award claimed once');

// a takedown pays base kill reward; first-kill award waits to be clicked
const fresh = { level: 1, xp: 0, coins: 0, day: dayOf(t1) };
let k = earn(fresh, killReward(true, 2), t1);
assert.deepEqual([k.xp, k.coins, k.session.coins, k.session.stats.kills, k.session.stats.heads], [15, 15, 15, 1, 1], '10 head + 5 streak only');
assert.ok(k.ready.includes('أول قتلة'), 'first kill marked ready');
assert.equal(claimAward(k.session, 'kills_1', t1).coins, 30, 'first kill paid on click');
assert.equal(fresh.stats, undefined, 'the input is left alone');

// drive a daily mission to completion through real events, then claim it once
const winIdx = m1.findIndex((m) => m.stat === 'wins');
const targetDay = winIdx >= 0 ? t1 : Date.UTC(2026, 0, 3, 12);
const targetMissions = missionsForDay(dayOf(targetDay));
let s = ensureToday({ level: 1, xp: 0, coins: 0 }, targetDay);
for (let i = 0; i < 10; i++) s = applyMatch(s, { won: true, heads: 5 }, targetDay).session;
for (let i = 0; i < 10; i++) s = earn(s, killReward(false, 1), targetDay).session;
for (let i = 0; i < 10; i++) s = earn(s, { xp: 2, coins: 3, add: { hunts: 1 } }, targetDay).session;
assert.ok(countClaimable(s, targetDay) >= 3, 'all 3 daily missions ready to claim');
const beforeCoins = s.coins;
const mc = claimMission(s, 0, targetDay);
assert.equal(mc.coins, targetMissions[0].coins, 'exact mission coins paid on click');
assert.equal(mc.xp, targetMissions[0].xp, 'exact mission xp paid on click');
assert.equal(mc.session.coins >= beforeCoins + targetMissions[0].coins, true, 'coins added to session');
assert.equal(claimMission(mc.session, 0, targetDay), null, 'mission claimed once');

// next day resets daily mission counters and claimed list while keeping claimed awards
const nextDay = ensureToday(mc.session, targetDay + 86_400_000);
assert.deepEqual(nextDay.missions, [0, 0, 0], 'daily counters reset on new day');
assert.deepEqual(nextDay.missionsClaimed, [], 'daily claims reset on new day');

// level rewards: paid once each, also for levels reached before they existed; an item already owned pays its price
const old = earn({ level: 4, xp: 0, coins: 0 }, {}, t1);
assert.deepEqual([old.session.coins, old.session.claimed, old.session.owned.outfit], [50, 4, [0, 2, 3]]);
assert.equal(earn(old.session, {}, t1).session.coins, 50);
assert.equal(earn({ level: 3, claimed: 3, xp: 0, coins: 0, owned: { char: [0], outfit: [0, 2, 3], weapon: [0] } }, { xp: 100 }, t1).session.coins, 200, 'owned outfit -> its 200 back');
assert.equal(earn({ level: 8, claimed: 8, xp: 0, coins: 0 }, { xp: 100 }, t1).session.coins, 100, 'past the list, every level pays');

const day = (n) => Date.UTC(2026, 0, n, 12);
// first-time welcome bonus: 100 coins once only
const w = applyWelcome(fresh, day(1));
assert.equal(w.coins, 100, 'welcome gives 100 coins');
assert.equal(w.session.welcomed, true, 'marked as welcomed');
assert.equal(applyWelcome(w.session, day(2)), null, 'welcome granted once only');
assert.equal(fresh.welcomed, undefined, 'input left alone');
// daily bonus: once a day, growing with the streak up to 80, back to 20 after a missed day
let d = applyDaily(fresh, day(1));
assert.equal(d.coins, 20); assert.equal(applyDaily(d.session, day(1)), null, 'once a day');
for (let n = 2; n <= 9; n++) d = applyDaily(d.session, day(n));
assert.deepEqual([d.coins, d.session.streak], [80, 9]);
assert.equal(applyDaily(d.session, day(11)).coins, 20, 'a missed day starts over');
console.log('progress ok');
