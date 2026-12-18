// عقل البوت على السيرفر: بياخد ملخص أخطاء اللاعب ويرجّع خطة الجولة من Claude. المفتاح هنا بس، عمره ما يروح للمتصفح
import { clampPlan } from '../src/actors/brain.js';
import { SPOTS } from '../src/actors/bot.js';

const SYSTEM = `You plan the next round for the enemy sniper in a 1v1 rooftop duel video game. The player wants it to be very hard to beat.
You get statistics about the player, in the player's own roof coordinates (metres; the enemy roof is towards +z), and the list of the bot's hiding spots in the bot's mirrored roof coordinates.
Find the player's habits and mistakes and answer with the settings that punish them.
hide: multiplier on time spent in cover (${'0.4'} to 1.5). aim: multiplier on time before firing, lower is faster (0.5 to 1.1).
fake: chance of showing itself without firing, to draw a wasted shot (0 to 0.6). move: chance to change spot after firing (0.2 to 0.9).
again: chance of a quick second shot (0.2 to 0.7). spots: up to 3 spot indices to favour, avoiding the ones the player keeps aiming at.`;
const number = { type: 'number' };
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['hide', 'aim', 'fake', 'move', 'again', 'spots'],
  properties: { hide: number, aim: number, fake: number, move: number, again: number, spots: { type: 'array', items: { type: 'integer' } } },
};

// whatever the browser sends goes into a prompt: keep numbers only, and few of them
const num = v => Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
const list = (v, max, f) => Array.isArray(v) ? v.slice(0, max).map(f) : [];
const clean = s => ({
  score: list(s?.score, 2, num), shots: num(s?.shots), hits: num(s?.hits), exposedSeconds: num(s?.exposedSeconds), scopedShare: num(s?.scopedShare),
  favouritePlaces: list(s?.favouritePlaces, 4, p => list(p, 3, num)), shotsAtSpot: list(s?.shotsAtSpot, SPOTS.length, num), diedAt: list(s?.diedAt, 5, p => list(p, 2, num)),
});
const fail = (code, msg) => Object.assign(new Error(msg), { code });

// client: an Anthropic client. gapMs and perDay cap what the game can spend
export function makeBrain(client, { model = process.env.BOT_MODEL || 'claude-opus-5-5', gapMs = 5000, perDay = 300 } = {}) {
  let last = 0, day = '', used = 0;
  // a declined request is retried by the API on another model (these two models support it)
  const fallback = /^claude-(opus|sonnet)-5-5$/.test(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};
  return async summary => {
    const now = Date.now(), today = new Date(now).toISOString().slice(0, 10);
    if (today !== day) { day = today; used = 0; }
    if (now - last < gapMs || used >= perDay) throw fail(429, 'bot brain busy');
    last = now; used++;
    try {
      const res = await client.beta.messages.create({
        model, max_tokens: 4000, ...fallback,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content: JSON.stringify({ player: clean(summary), spots: SPOTS.map((s, i) => ({ i, at: s.hide, crouch: s.crouch })) }) }],
      });
      if (res.stop_reason !== 'end_turn') throw new Error('stopped: ' + res.stop_reason);
      const plan = clampPlan(JSON.parse(res.content.find(b => b.type === 'text').text), SPOTS.length);
      if (!plan) throw new Error('unusable plan');
      return plan;
    } catch (e) {
      console.error('bot brain:', e.message);
      throw fail(503, 'bot brain unavailable');
    }
  };
}
