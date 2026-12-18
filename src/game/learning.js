// اللي البوت اتعلمه عنك (بيتحفظ بين الزيارات)، وخطة الجولة من Claude لو السيرفر شغال بمفتاح
import { makeMemory, clampPlan } from '../actors/brain.js';
import { SPOTS } from '../actors/bot.js';
import { api, token } from '../shared/api-client.js';
import { bot } from './actors.js';
import { state } from './state.js';

// what it has learnt about you stays between visits
export const MEMORY = 'sniper.bot.memory';
let learnt; try { learnt = JSON.parse(localStorage.getItem(MEMORY)); } catch {}
export const memory = makeMemory(learnt);
// Claude plans the round from your habits (server side). No server, no key or not signed in: the bot keeps its own head
let brainOff = state.online !== null || !token(), asked = 0;
export async function askBrain() {
  if (brainOff || !memory.data.seen) return;          // nothing learnt yet: nothing to ask about
  const mine = ++asked;
  try {
    const plan = clampPlan(await api('POST', '/bot-brain', { summary: memory.summary([state.myScore, state.foeScore], SPOTS.length) }), SPOTS.length);
    if (plan && mine === asked) { const { spots, ...style } = plan; bot.style = style; bot.favour = spots; console.log('bot plan', plan); }
  } catch (e) { if (e.status !== 429) brainOff = true; console.log('bot plays without Claude:', e.message); }
}
