// Match rewards, shared by the game and the menu through the 'sniper.session' record in localStorage.
// shortcut: client-side and trusted, so anyone can edit their own coins; move to the server before there is a leaderboard or real money.
import { MISSIONS } from '../menu/menu-data.js';
import { api, token } from './api-client.js';
export const XP_PER_LEVEL = 100, WIN_SCORE = 3, KEY = 'sniper.session';
// the account's copy of the progress (everything in the session except the name and token)
const PROGRESS = ['level', 'xp', 'coins', 'loadout', 'owned', 'missions', 'day', 'updated'];
export const pickProgress = (s) => Object.fromEntries(PROGRESS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
export const pushProgress = (s) => { if (s.token) api('POST', '/progress', { progress: pickProgress(s) }, s.token).catch(() => {}); };   // offline: the local copy stays newest and goes up next time
const today = () => new Date().toISOString().slice(0, 10);

// a match result -> new session, or null when nobody is signed in. Missions: win once, 3 headshots, play 3 matches.
export function applyMatch(s, { won, heads }) {
  const out = { ...s, missions: [...(s.missions ?? [0, 0, 0])] };
  if (out.day !== today()) { out.day = today(); out.missions = [0, 0, 0]; }
  const before = out.missions.map((v, i) => v >= MISSIONS[i].n);
  out.missions[0] += won ? 1 : 0; out.missions[1] += heads; out.missions[2] += 1;
  let xp = won ? 30 : 10, coins = won ? 40 : 10;
  out.missions.forEach((v, i) => {
    if (before[i] || v < MISSIONS[i].n) return;
    const [, amount, unit] = MISSIONS[i].reward.match(/(\d+) (XP|عملة)/);
    unit === 'XP' ? xp += +amount : coins += +amount;
  });
  out.xp += xp; out.coins += coins;
  while (out.xp >= XP_PER_LEVEL) { out.xp -= XP_PER_LEVEL; out.level++; }
  return { session: out, xp, coins, leveled: out.level > s.level };
}
export function recordMatch(result) {
  let s; try { s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { s = null; }
  if (!s) return null;
  const r = applyMatch(s, result);
  r.session.updated = Date.now();
  localStorage.setItem(KEY, JSON.stringify(r.session));
  if (token()) api('POST', '/sync', { level: r.session.level, won: result.won }).then(() => pushProgress(r.session), () => {});   // wins for the leaderboard, then the progress itself
  return r;
}
