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
