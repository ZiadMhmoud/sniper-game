// اللي البوت اتعلمه عنك (بيتحفظ بين الزيارات)، ومخ Yuka (Mugen87/yuka) + ذاكرة Vectors محلية مجانية
import { makeMemory } from '../actors/brain.js';
import { makeMasterPlan, adaptPlan } from '../actors/yuka-brain.js';
import { encodePlayerVector, recallBestStrategy, saveVectorMemory } from '../actors/vector-memory.js';
import { SPOTS } from '../actors/bot.js';
import { bot } from './actors.js';
import { state } from './state.js';

// what it has learnt about you stays between visits
export const MEMORY = 'sniper.bot.memory';
let learnt; try { learnt = JSON.parse(localStorage.getItem(MEMORY)); } catch {}
export const memory = makeMemory(learnt);

// One coherent master plan per match; sticks to it until the match ends and only nudges it subtly
let lastScore = [0, 0];
export async function askBrain() {
  if (state.online !== null) return;   // playing a real person
  const score = [state.myScore, state.foeScore];
  const summary = memory.summary(score, SPOTS.length);
  const vec = encodePlayerVector(summary);
  const isNewMatch = !bot.masterPlan || (score[0] === 0 && score[1] === 0 && (lastScore[0] > 0 || lastScore[1] > 0));

  let plan;
  if (isNewMatch) {
    // Save how well the previous master plan did as a vector before starting the next match
    if (bot.masterPlan && (lastScore[0] > 0 || lastScore[1] > 0)) {
      const reward = lastScore[1] - lastScore[0];   // positive when the bot outperformed the player
      saveVectorMemory({ vec, name: bot.masterPlan.name, reward });
    }
    const recalled = recallBestStrategy(vec);
    bot.masterPlan = makeMasterPlan(summary, SPOTS.length, recalled);
    plan = bot.masterPlan;
    console.log('bot master plan', plan.name, { recalled, vec, plan });
  } else {
    plan = adaptPlan(bot.masterPlan, summary, SPOTS.length);
    console.log('bot adapted master plan', plan.name, plan);
  }

  lastScore = score;
  if (plan) {
    const { name, spots, ...style } = plan;
    bot.style = style;
    bot.favour = spots;
  }
}
