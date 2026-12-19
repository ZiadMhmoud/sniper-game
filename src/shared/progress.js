// Match rewards, shared by the game and the menu through the 'sniper.session' record in localStorage.
// shortcut: client-side and trusted, so anyone can edit their own coins; move to the server before there is a leaderboard or real money.
import { REWARDS, LEVEL_COINS, OUTFITS, START, rewardName } from '../menu/menu-data.js';
import { AWARD_DEFS, getDailyMissions, getMissionProgress, applyStatDelta, todayKey } from './missions.js';
import { api, token } from './api-client.js';
export const XP_PER_LEVEL = 100, WIN_SCORE = 3, WELCOME_COINS = 100, KEY = 'sniper.session';
// the account's copy of the progress (everything in the session except the name and token)
const PROGRESS = ['level', 'xp', 'coins', 'loadout', 'owned', 'missions', 'missionProgress', 'missionsClaimed', 'awardsClaimed', 'day', 'claimed', 'stats', 'daily', 'streak', 'welcomed', 'updated'];
export const pickProgress = (s) => Object.fromEntries(PROGRESS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
export const pushProgress = (s) => { if (s.token) api('POST', '/progress', { progress: pickProgress(s) }, s.token).catch(() => {}); };   // offline: the local copy stays newest and goes up next time
export const dayOf = todayKey;

// resets daily mission counters and claims when the UTC day rolls over
export function ensureToday(s, now = Date.now()) {
  const today = dayOf(now);
  if (s.day !== today) return { ...s, day: today, missions: [0, 0, 0], missionProgress: {}, missionsClaimed: [], awardsClaimed: [...(s.awardsClaimed ?? [])] };
  return {
    ...s,
    missions: [0, 1, 2].map((i) => s.missions?.[i] ?? 0),
    missionProgress: { ...(s.missionProgress ?? {}) },
    missionsClaimed: [...(s.missionsClaimed ?? [])],
    awardsClaimed: [...(s.awardsClaimed ?? [])],
  };
}

// pays the level rewards not yet given (levels reached before rewards existed too); returns their names
function claimLevels(s) {
  const got = [];
  for (let level = (s.claimed ?? 1) + 1; level <= s.level; level++) {
    const r = REWARDS[level - 2] ?? { coins: LEVEL_COINS };
    if (r.coins) s.coins += r.coins;
    if (r.item) {
      const [kind, i] = r.item, owned = s.owned?.[kind] ?? START.owned[kind];
      if (owned.includes(i)) s.coins += OUTFITS[i].price;      // bought it already: the money back instead
      else s.owned = { ...START.owned, ...s.owned, [kind]: [...owned, i] };
    }
    got.push(rewardName(r));
  }
  s.claimed = s.level;
  return got;
}
// every XP, coin and count goes in through here -> level ups, level rewards and ready notifications (awards & missions are claimed manually)
export function earn(s, { xp = 0, coins = 0, add = {} }, now = Date.now()) {
  const out = ensureToday({ ...s, stats: { ...s.stats } }, now), awards = [], ready = [];
  for (const [stat, n] of Object.entries(add)) {
    const before = out.stats[stat] ?? 0;
    out.stats[stat] = before + n;
    for (const a of AWARD_DEFS) {
      if (a.stat === stat && before < a.n && before + n >= a.n && !out.awardsClaimed.includes(a.id)) {
        ready.push(a.name);
        awards.push('جايزة جاهزة: ' + a.name);
      }
    }
  }
  const liveReady = applyStatDelta(out, 'live', add);
  for (const name of liveReady) { ready.push(name); awards.push('مهمة جاهزة: ' + name); }
  out.xp += xp; out.coins += coins;
  while (out.xp >= XP_PER_LEVEL) { out.xp -= XP_PER_LEVEL; out.level++; }
  awards.push(...claimLevels(out));
  return { session: out, xp, coins, awards, ready, leveled: out.level > s.level };
}
// claim a completed daily mission by mission id (or legacy slot index 0..2); returns null if not ready or already claimed
export function claimMission(s, idOrIndex, now = Date.now()) {
  const out = ensureToday(s, now);
  const active = getDailyMissions(out, out.day);
  const m = typeof idOrIndex === 'number' ? active[idOrIndex] : active.find((x) => x.id === idOrIndex);
  if (!m || getMissionProgress(out, m) < m.n || out.missionsClaimed.includes(m.id)) return null;
  out.missionsClaimed.push(m.id);
  return { ...earn(out, { xp: m.xp ?? 0, coins: m.coins ?? 0 }, now), mission: m };
}
// claim a completed one-time award by id; returns null if not ready or already claimed
export function claimAward(s, id, now = Date.now()) {
  const a = AWARD_DEFS.find((x) => x.id === id);
  const claimed = [...(s.awardsClaimed ?? [])];
  if (!a || (s.stats?.[a.stat] ?? 0) < a.n || claimed.includes(a.id)) return null;
  claimed.push(a.id);
  return { ...earn({ ...s, awardsClaimed: claimed }, { coins: a.coins }, now), award: a };
}
// count of finished missions and awards waiting to be clicked and claimed
export function countClaimable(s, now = Date.now()) {
  if (!s) return 0;
  const cur = ensureToday(s, now);
  const mCount = getDailyMissions(cur, cur.day).filter((m) => getMissionProgress(cur, m) >= m.n && !cur.missionsClaimed.includes(m.id)).length;
  const aCount = AWARD_DEFS.filter((a) => (cur.stats?.[a.stat] ?? 0) >= a.n && !cur.awardsClaimed.includes(a.id)).length;
  return mCount + aCount;
}
// a takedown (streak = how many in a row, this one included) and something shot out of the sky
export const killReward = (head, streak) => ({ xp: head ? 15 : 10, coins: (head ? 10 : 5) + 5 * (streak - 1), add: { kills: 1, heads: head ? 1 : 0 } });
export const HUNT = { xp: 2, coins: 3, add: { hunts: 1 } };
// one-time welcome bonus on the very first login: 100 coins, null once already granted
export function applyWelcome(s, now = Date.now()) {
  if (s.welcomed) return null;
  return earn({ ...s, welcomed: true }, { coins: WELCOME_COINS }, now);
}
// the first visit of the day: 20 coins, 10 more for every day in a row, up to 80. null when already taken
// shortcut: the device clock decides the day, check it on the server once coins matter
export function applyDaily(s, now = Date.now()) {
  if (s.daily === dayOf(now)) return null;
  const streak = s.daily === dayOf(now - 86_400_000) ? (s.streak ?? 0) + 1 : 1;
  return earn({ ...s, daily: dayOf(now), streak }, { coins: 10 + 10 * Math.min(streak, 7) }, now);
}

// a match result -> new session, or null when nobody is signed in. Daily missions update here and are claimed manually.
export function applyMatch(s, { won, heads }, now = Date.now()) {
  const out = ensureToday(s, now);
  const ready = applyStatDelta(out, 'match', { matches: 1, wins: won ? 1 : 0, heads: heads ?? 0 });
  const r = earn(out, { xp: won ? 30 : 10, coins: won ? 40 : 10, add: { matches: 1, wins: won ? 1 : 0 } }, now);
  for (const name of ready) { r.ready.push(name); r.awards.push('مهمة جاهزة: ' + name); }
  return r;
}
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const keep = (s) => { s.updated = Date.now(); localStorage.setItem(KEY, JSON.stringify(s)); };
// pays a reward to whoever is signed in; null when nobody is
export function recordEvent(reward) {
  const s = load();
  if (!s) return null;
  const r = earn(s, reward);
  keep(r.session); pushProgress(r.session);
  return r;
}
// one takedown, for the top 10. shortcut: offline or server down and it is not counted
export const recordKill = (head, streak) => {
  if (token()) api('POST', '/sync', { kill: true }).catch(() => {});
  return recordEvent(killReward(head, streak));
};
export function recordMatch(result) {
  const s = load();
  if (!s) return null;
  const r = applyMatch(s, result);
  keep(r.session);
  if (token()) api('POST', '/sync', { level: r.session.level, won: result.won }).then(() => pushProgress(r.session), () => {});   // wins for the leaderboard, then the progress itself
  return r;
}
