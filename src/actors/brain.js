// ذاكرة البوت عن أخطاءك، وتنضيف خطة Claude. من غير متصفح ولا سيرفر، عشان اللعبة والسيرفر الاتنين يستخدموه
const square = pos => `${Math.round(pos.x / 2)},${Math.round(pos.z / 2)}`;     // 2 m squares
const FADE = .7;                                                              // old habits count less every visit

export function makeMemory(saved) {
  const data = { places: {}, aimed: {}, shots: 0, hits: 0, seen: 0, scoped: 0, deaths: [] };
  for (const key of ['places', 'aimed']) for (const [k, v] of Object.entries(saved?.[key] ?? {})) if (v * FADE > .5) data[key][k] = v * FADE;
  for (const key of ['shots', 'hits', 'seen', 'scoped']) data[key] = (saved?.[key] || 0) * FADE;
  if (Array.isArray(saved?.deaths)) data.deaths = saved.deaths.slice(-5);
  const most = () => Math.max(0, ...Object.values(data.places));
  return {
    data,
    // the player is in the open at pos for dt seconds
    note(dt, pos, scoped) {
      data.places[square(pos)] = (data.places[square(pos)] ?? 0) + dt;
      data.seen += dt;
      if (scoped) data.scoped += dt;
    },
    // 0..1: how much of a favourite this place is (nothing until there is something to learn from)
    habit: pos => most() > 4 ? (data.places[square(pos)] ?? 0) / most() : 0,
    shot(spot, hit) {
      data.shots++; if (hit) data.hits++;
      data.aimed[spot] = (data.aimed[spot] ?? 0) + 1;
    },
    heat: spot => (data.aimed[spot] ?? 0) / Math.max(4, data.shots),          // share of the player's shots aimed at a bot spot
    died(pos) { data.deaths = [...data.deaths, [Math.round(pos.x), Math.round(pos.z)]].slice(-5); },
    // what Claude is told: numbers only
    summary(score, spots) {
      return {
        score, shots: Math.round(data.shots), hits: Math.round(data.hits),
        exposedSeconds: Math.round(data.seen), scopedShare: data.seen ? +(data.scoped / data.seen).toFixed(2) : 0,
        favouritePlaces: Object.entries(data.places).sort((a, b) => b[1] - a[1]).slice(0, 4)
          .map(([k, v]) => { const [x, z] = k.split(',').map(n => n * 2); return [x, z, Math.round(v)]; }),
        shotsAtSpot: Array.from({ length: spots }, (_, i) => Math.round(data.aimed[i] ?? 0)),
        diedAt: data.deaths,
      };
    },
  };
}

// hard limits on what a plan may change: it can shape the bot, not break it
export const RANGES = { hide: [.4, 1.5], aim: [.5, 1.1], fake: [0, .6], move: [.2, .9], again: [.2, .7] };
export function clampPlan(plan, spots) {
  if (!plan || !Object.keys(RANGES).every(k => Number.isFinite(plan[k]))) return null;
  return {
    ...Object.fromEntries(Object.entries(RANGES).map(([k, [lo, hi]]) => [k, Math.min(hi, Math.max(lo, plan[k]))])),
    spots: (Array.isArray(plan.spots) ? plan.spots : []).filter(i => Number.isInteger(i) && i >= 0 && i < spots).slice(0, 3),
  };
}

// free local AI planner: builds the bot's round strategy directly from the player's mistakes, habits and movement
export function planLocally(summary, spotsCount) {
  const s = summary ?? {};
  const [myScore = 0, botScore = 0] = Array.isArray(s.score) ? s.score : [];
  const shots = Math.max(0, s.shots || 0);
  const hits = Math.max(0, s.hits || 0);
  const hitRate = shots >= 3 ? hits / shots : 0.35;
  const exposed = Math.max(0, s.exposedSeconds || 0);
  const scoped = Math.min(1, Math.max(0, s.scopedShare || 0));
  const deaths = Array.isArray(s.diedAt) ? s.diedAt : [];
  const favs = Array.isArray(s.favouritePlaces) ? s.favouritePlaces : [];
  const aimed = Array.from({ length: spotsCount }, (_, i) => (Array.isArray(s.shotsAtSpot) ? s.shotsAtSpot[i] : 0) || 0);

  // detect repeated-mistake camping: died multiple times near the same spot
  let repeatDeaths = 0;
  for (let i = 0; i < deaths.length; i++) for (let j = i + 1; j < deaths.length; j++) {
    if (Math.hypot((deaths[i][0] ?? 0) - (deaths[j][0] ?? 0), (deaths[i][1] ?? 0) - (deaths[j][1] ?? 0)) <= 3) repeatDeaths++;
  }
  const camps = favs.length > 0 && favs[0][2] > Math.max(6, exposed * 0.4);
  const behind = myScore > botScore ? Math.min(1, (myScore - botScore) / 4) : 0;

  // punish exposed / scoped / repeat-mistake players; play evasive against sharp shooters
  const hide = 1.05 + hitRate * 0.35 - Math.min(0.45, exposed / 60) - (camps ? 0.15 : 0) + (Math.random() - 0.5) * 0.12;
  const aim = 0.96 - hitRate * 0.25 - scoped * 0.18 - behind * 0.12 - Math.min(0.15, repeatDeaths * 0.06) + (Math.random() - 0.5) * 0.08;
  const fake = 0.12 + hitRate * 0.32 + scoped * 0.22 + behind * 0.1 + (Math.random() - 0.5) * 0.08;
  const move = 0.42 + hitRate * 0.35 + scoped * 0.14 + behind * 0.12 + (Math.random() - 0.5) * 0.1;
  const again = 0.25 + (1 - hitRate) * 0.2 + scoped * 0.15 + Math.min(0.2, repeatDeaths * 0.07) + (camps ? 0.1 : 0);

  // pick the 3 safest spots the player rarely pre-aims (with tiny jitter so it stays unpredictable)
  const ranked = aimed
    .map((count, i) => ({ i, heat: count / Math.max(4, shots) + Math.random() * 0.08 }))
    .sort((a, b) => a.heat - b.heat)
    .slice(0, 3)
    .map(o => o.i);

  return clampPlan({ hide, aim, fake, move, again, spots: ranked }, spotsCount);
}
