// Yuka (github.com/Mugen87/yuka) Fuzzy Logic AI brain for the sniper bot.
// Runs 100% locally in the browser (mobile & desktop), zero API keys, zero cost.
import {
  FuzzyModule,
  FuzzyVariable,
  FuzzyRule,
  FuzzyAND,
  LeftShoulderFuzzySet,
  TriangularFuzzySet,
  RightShoulderFuzzySet,
} from '../../vendor/yuka/yuka.module.js';
import { clampPlan } from './brain.js';

function buildFuzzyBrain() {
  const fm = new FuzzyModule();

  // --- Inputs (from the player's mistakes & movement habits) ---
  const accuracy = new FuzzyVariable();
  const accLow = new LeftShoulderFuzzySet(0, 0.2, 0.45);
  const accMed = new TriangularFuzzySet(0.25, 0.5, 0.75);
  const accHigh = new RightShoulderFuzzySet(0.55, 0.8, 1);
  accuracy.add(accLow).add(accMed).add(accHigh);
  fm.addFLV('accuracy', accuracy);

  const exposure = new FuzzyVariable();
  const expSafe = new LeftShoulderFuzzySet(0, 0.2, 0.45);
  const expMod = new TriangularFuzzySet(0.25, 0.5, 0.75);
  const expReckless = new RightShoulderFuzzySet(0.55, 0.8, 1);
  exposure.add(expSafe).add(expMod).add(expReckless);
  fm.addFLV('exposure', exposure);

  const scopeTunnel = new FuzzyVariable();
  const scopeLow = new LeftShoulderFuzzySet(0, 0.2, 0.45);
  const scopeMed = new TriangularFuzzySet(0.25, 0.5, 0.75);
  const scopeHigh = new RightShoulderFuzzySet(0.55, 0.8, 1);
  scopeTunnel.add(scopeLow).add(scopeMed).add(scopeHigh);
  fm.addFLV('scopeTunnel', scopeTunnel);

  // --- Outputs (tactical decisions for the bot) ---
  const aggression = new FuzzyVariable();
  const aggLow = new LeftShoulderFuzzySet(0, 0.2, 0.45);
  const aggMed = new TriangularFuzzySet(0.25, 0.5, 0.75);
  const aggHigh = new RightShoulderFuzzySet(0.55, 0.8, 1);
  aggression.add(aggLow).add(aggMed).add(aggHigh);
  fm.addFLV('aggression', aggression);

  const evasion = new FuzzyVariable();
  const evaLow = new LeftShoulderFuzzySet(0, 0.2, 0.45);
  const evaMed = new TriangularFuzzySet(0.25, 0.5, 0.75);
  const evaHigh = new RightShoulderFuzzySet(0.55, 0.8, 1);
  evasion.add(evaLow).add(evaMed).add(evaHigh);
  fm.addFLV('evasion', evasion);

  // --- Tactical Rules ---
  // Punish exposed or repeat-mistake players aggressively
  fm.addRule(new FuzzyRule(new FuzzyAND(accLow, expReckless), aggHigh));
  fm.addRule(new FuzzyRule(new FuzzyAND(accLow, expMod), aggMed));
  fm.addRule(new FuzzyRule(new FuzzyAND(accMed, expReckless), aggHigh));
  fm.addRule(new FuzzyRule(expSafe, aggLow));
  fm.addRule(new FuzzyRule(new FuzzyAND(expMod, scopeHigh), aggHigh));
  fm.addRule(new FuzzyRule(new FuzzyAND(accMed, expMod), aggMed));

  // Play evasive (feints + relocating) against sharp shooters & heavy scopers
  fm.addRule(new FuzzyRule(accHigh, evaHigh));
  fm.addRule(new FuzzyRule(scopeHigh, evaHigh));
  fm.addRule(new FuzzyRule(new FuzzyAND(accMed, scopeMed), evaMed));
  fm.addRule(new FuzzyRule(new FuzzyAND(accLow, scopeLow), evaLow));
  fm.addRule(new FuzzyRule(new FuzzyAND(accHigh, expSafe), evaHigh));

  return fm;
}

const brain = buildFuzzyBrain();
const clamp01 = v => Math.min(1, Math.max(0, v));

export const STRATEGIES = {
  hunter:   { name: 'hunter',   hide: 0.62, aim: 0.66, fake: 0.14, move: 0.45, again: 0.62 },
  ghost:    { name: 'ghost',    hide: 1.28, aim: 0.80, fake: 0.52, move: 0.82, again: 0.25 },
  flanker:  { name: 'flanker',  hide: 0.85, aim: 0.74, fake: 0.36, move: 0.86, again: 0.42 },
  balanced: { name: 'balanced', hide: 0.96, aim: 0.82, fake: 0.26, move: 0.58, again: 0.38 },
};

const pickSafestSpots = (shotsAtSpot, shots, count) =>
  Array.from({ length: count }, (_, i) => ({
    i,
    heat: ((Array.isArray(shotsAtSpot) ? shotsAtSpot[i] : 0) || 0) / Math.max(4, shots) + Math.random() * 0.08,
  }))
    .sort((a, b) => a.heat - b.heat)
    .slice(0, 3)
    .map(o => o.i);

function evaluateFuzzy(summary) {
  const s = summary ?? {};
  const shots = Math.max(0, s.shots || 0);
  const hits = Math.max(0, s.hits || 0);
  const hitRate = clamp01(shots >= 3 ? hits / shots : 0.35);
  const exposed = Math.max(0, s.exposedSeconds || 0);
  const scoped = clamp01(s.scopedShare || 0);
  const deaths = Array.isArray(s.diedAt) ? s.diedAt : [];
  const favs = Array.isArray(s.favouritePlaces) ? s.favouritePlaces : [];

  let repeatDeaths = 0;
  for (let i = 0; i < deaths.length; i++) for (let j = i + 1; j < deaths.length; j++) {
    if (Math.hypot((deaths[i][0] ?? 0) - (deaths[j][0] ?? 0), (deaths[i][1] ?? 0) - (deaths[j][1] ?? 0)) <= 3) repeatDeaths++;
  }
  const camps = favs.length > 0 && favs[0][2] > Math.max(6, exposed * 0.4);
  const exposureScore = clamp01(exposed / 45 + repeatDeaths * 0.2 + (camps ? 0.25 : 0));

  brain.fuzzify('accuracy', hitRate);
  brain.fuzzify('exposure', exposureScore);
  brain.fuzzify('scopeTunnel', scoped);

  const agg = clamp01(brain.defuzzify('aggression') || 0.5);
  const eva = clamp01(brain.defuzzify('evasion') || 0.5);
  return { agg, eva, shots, scoped, hitRate };
}

// Created ONCE before the match starts: picks a coherent master strategy and sticks to it until the match ends
export function makeMasterPlan(summary, spotsCount, recalledName = null) {
  const { agg, eva, shots, scoped } = evaluateFuzzy(summary);
  let chosen = recalledName && STRATEGIES[recalledName] ? recalledName : null;
  if (!chosen) {
    if (eva >= 0.62 && agg < 0.55) chosen = 'ghost';
    else if (agg >= 0.62 && eva < 0.58) chosen = 'hunter';
    else if (scoped >= 0.55 || eva >= 0.58) chosen = 'flanker';
    else chosen = 'balanced';
  }
  const base = STRATEGIES[chosen];
  const clamped = clampPlan({
    hide: base.hide + (eva - agg) * 0.14,
    aim: base.aim - agg * 0.08,
    fake: base.fake + eva * 0.08,
    move: base.move + eva * 0.06,
    again: base.again + agg * 0.06,
    spots: pickSafestSpots(summary?.shotsAtSpot, shots, spotsCount),
  }, spotsCount);
  return { name: chosen, ...clamped };
}

// Called between rounds inside the SAME match: keeps the master plan intact and only nudges it subtly
export function adaptPlan(master, summary, spotsCount) {
  if (!master) return makeMasterPlan(summary, spotsCount);
  const { agg, eva, shots } = evaluateFuzzy(summary);
  const [myScore = 0, botScore = 0] = Array.isArray(summary?.score) ? summary.score : [];
  const behind = myScore > botScore ? Math.min(1, (myScore - botScore) / 4) : 0;
  const clamped = clampPlan({
    hide: master.hide * (0.94 + (eva - agg) * 0.08),
    aim: master.aim * (1 - behind * 0.08 - agg * 0.04),
    fake: master.fake + eva * 0.06,
    move: master.move + behind * 0.06,
    again: master.again + agg * 0.05,
    spots: pickSafestSpots(summary?.shotsAtSpot, shots, spotsCount),
  }, spotsCount);
  return { name: master.name, ...clamped };
}

export function planWithYuka(summary, spotsCount) {
  return makeMasterPlan(summary, spotsCount);
}
