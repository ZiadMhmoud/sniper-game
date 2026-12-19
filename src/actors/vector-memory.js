// Lightweight local Vector Memory (cosine similarity) stored in localStorage.
// Zero cost, zero external database, works offline on phones.
// When scaling online later, the exact same 6D vector maps directly to PostgreSQL `pgvector` (vector(6)).

const KEY = 'sniper.bot.vectors';
const MAX_ENTRIES = 40;
const clamp01 = v => Math.min(1, Math.max(0, v));

export function encodePlayerVector(summary) {
  const s = summary ?? {};
  const [myScore = 0, botScore = 0] = Array.isArray(s.score) ? s.score : [];
  const shots = Math.max(0, s.shots || 0);
  const hits = Math.max(0, s.hits || 0);
  const accuracy = clamp01(shots >= 3 ? hits / shots : 0.35);
  const exposed = Math.max(0, s.exposedSeconds || 0);
  const exposure = clamp01(exposed / 45);
  const scopeTunnel = clamp01(s.scopedShare || 0);
  const favs = Array.isArray(s.favouritePlaces) ? s.favouritePlaces : [];
  const camping = favs.length > 0 ? clamp01(favs[0][2] / Math.max(8, exposed || 1)) : 0;
  const deaths = Array.isArray(s.diedAt) ? s.diedAt : [];
  let repeatDeaths = 0;
  for (let i = 0; i < deaths.length; i++) for (let j = i + 1; j < deaths.length; j++) {
    if (Math.hypot((deaths[i][0] ?? 0) - (deaths[j][0] ?? 0), (deaths[i][1] ?? 0) - (deaths[j][1] ?? 0)) <= 3) repeatDeaths++;
  }
  const pressure = clamp01((myScore - botScore + 5) / 10);
  return [
    +accuracy.toFixed(3),
    +exposure.toFixed(3),
    +scopeTunnel.toFixed(3),
    +camping.toFixed(3),
    +clamp01(repeatDeaths / 3).toFixed(3),
    +pressure.toFixed(3),
  ];
}

export function cosineSimilarity(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}

export function loadVectors(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = JSON.parse(storage.getItem(KEY));
    return Array.isArray(raw) ? raw.filter(e => Array.isArray(e?.vec) && e.vec.length === 6) : [];
  } catch {
    return [];
  }
}

export function saveVectorMemory(entry, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || !entry?.vec || entry.vec.length !== 6) return;
  const list = [...loadVectors(storage), { ...entry, t: Date.now() }].slice(-MAX_ENTRIES);
  try { storage.setItem(KEY, JSON.stringify(list)); } catch {}
}

// Finds the most similar past encounters via cosine similarity and returns the best-performing strategy seen against them
export function recallBestStrategy(vec, storage = typeof localStorage !== 'undefined' ? localStorage : null, minSim = 0.8) {
  const list = loadVectors(storage);
  if (!list.length) return null;
  const matches = list
    .map(e => ({ ...e, sim: cosineSimilarity(vec, e.vec) }))
    .filter(e => e.sim >= minSim)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 6);
  if (!matches.length) return null;
  const scores = {};
  for (const m of matches) {
    if (!m.name) continue;
    const reward = (m.reward ?? 0) * m.sim;
    scores[m.name] = (scores[m.name] ?? { total: 0, count: 0 });
    scores[m.name].total += reward;
    scores[m.name].count++;
  }
  const ranked = Object.entries(scores)
    .map(([name, { total, count }]) => ({ name, avg: total / count }))
    .sort((a, b) => b.avg - a.avg);
  return ranked.length && ranked[0].avg > 0 ? ranked[0].name : null;
}
