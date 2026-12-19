// node tests/missions-check.mjs
import assert from 'assert/strict';
import { MISSION_DEFS, AWARD_DEFS, selectDailyMissions, validateCatalog, applyStatDelta, getMissionProgress } from '../src/shared/missions.js';

// 1. Real catalog passes validation
const check = validateCatalog();
assert.equal(check.ok, true, 'real catalog valid: ' + check.errors.join(', '));

// 2. Validator catches common mistakes immediately
assert.equal(validateCatalog({ missions: [{ id: 'a', name: 'x', stat: 'bogus', n: 1, coins: 10 }, { id: 'a', name: 'y', stat: 'wins', n: 0, coins: 0 }], awards: [] }).ok, false);
assert.equal(validateCatalog({ missions: MISSION_DEFS.slice(0, 2), awards: AWARD_DEFS }).ok, false, 'needs >= 3 enabled missions');

// 3. Enabled / pinned / minLevel options work as expected
const custom = [
  { id: 'off_1', name: 'disabled', stat: 'wins', n: 1, coins: 10, enabled: false, pinned: true },
  { id: 'pin_1', name: 'pinned', stat: 'hunts', n: 1, coins: 20, pinned: true },
  { id: 'hi_1',  name: 'lvl5', stat: 'kills', n: 5, coins: 50, minLevel: 5 },
  { id: 'm1',    name: 'm1', stat: 'matches', n: 1, coins: 10 },
  { id: 'm2',    name: 'm2', stat: 'heads', n: 1, coins: 10 },
];
const low = selectDailyMissions('2026-12-19', { level: 1, defs: custom });
assert.equal(low[0].id, 'pin_1', 'pinned mission always selected first');
assert.ok(!low.some((m) => m.id === 'off_1'), 'disabled mission excluded');
assert.ok(!low.some((m) => m.id === 'hi_1'), 'minLevel hides high-level mission');
const high = selectDailyMissions('2026-12-19', { level: 5, defs: custom, slots: 4 });
assert.ok(high.some((m) => m.id === 'hi_1'), 'minLevel unlocks at required level');
const weighted = [
  { id: 'heavy', name: 'heavy', stat: 'kills', n: 1, coins: 10, weight: 20 },
  { id: 'light', name: 'light', stat: 'wins', n: 1, coins: 10, weight: 0.1 },
  { id: 'a', name: 'a', stat: 'matches', n: 1, coins: 10 },
  { id: 'b', name: 'b', stat: 'heads', n: 1, coins: 10 },
];
let heavyWins = 0;
for (let d = 1; d <= 30; d++) {
  const day = `2026-12-${String(d).padStart(2, '0')}`;
  if (selectDailyMissions(day, { defs: weighted, slots: 1 })[0].id === 'heavy') heavyWins++;
}
assert.ok(heavyWins >= 25, 'higher weight is selected far more often');

// 4. Stability: deleting an unselected mission never changes today's picks; deleting an active one preserves the other 2
const dayPick = selectDailyMissions('2026-12-19', { defs: MISSION_DEFS });
const pickIds = new Set(dayPick.map((m) => m.id));
const unused = MISSION_DEFS.find((m) => !pickIds.has(m.id));
assert.deepEqual(
  selectDailyMissions('2026-12-19', { defs: MISSION_DEFS.filter((m) => m.id !== unused.id) }).map((m) => m.id),
  dayPick.map((m) => m.id),
  'deleting an unselected mission does not change today\'s picks'
);
const withoutActive = selectDailyMissions('2026-12-19', { defs: MISSION_DEFS.filter((m) => m.id !== dayPick[1].id) }).map((m) => m.id);
assert.ok(withoutActive.includes(dayPick[0].id) && withoutActive.includes(dayPick[2].id), 'deleting an active mission preserves the other 2');

// 5. ID-keyed progress survives catalog updates without shifting
const session = { level: 1, day: '2026-12-19', missions: [0, 0, 0], missionProgress: {}, missionsClaimed: [] };
applyStatDelta(session, 'live', { kills: 2 });
const killMission = selectDailyMissions('2026-12-19', { level: 1 }).find((m) => m.stat === 'kills');
if (killMission) assert.equal(getMissionProgress(session, killMission), 2, 'tracked by id');

console.log('missions ok');
