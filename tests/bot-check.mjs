// the opponent's personalities really play differently: node tests/bot-check.mjs
import { makeBot, STYLES } from '../src/actors/bot.js';

function shotsPerMinute(style, open = false) {
  const bot = makeBot(), pos = { x: -2.5, z: -1.75 };
  let shots = 0;
  bot.style = style;
  for (let t = 0; t < 60 * 60 * 30; t++) {          // half an hour in plain sight
    const move = bot.think(1 / 60, pos, { sees: () => true, open: () => open, shoot: () => shots++ }), len = Math.hypot(move.x, move.z);
    if (len) { pos.x += move.x / len * .1; pos.z += move.z / len * .1; }
  }
  return shots / 30;
}
const rate = Object.fromEntries(Object.entries(STYLES).map(([name, style]) => [name, shotsPerMinute(style)]));
if (!(rate.reckless > rate.patient * 1.12 && rate.reckless > rate.trickster)) throw new Error('styles play alike: ' + JSON.stringify(rate));

const bot = makeBot(), seen = new Set();
for (let i = 0; i < 200; i++) { bot.reset(); seen.add(bot.style); }
if (seen.size !== 3) throw new Error('a new round does not draw from all the styles');
console.log('bot ok', rate);

// a player who cannot fire back gets punished
const free = shotsPerMinute(STYLES.patient), punished = shotsPerMinute(STYLES.patient, true);
if (!(punished > free * 1.2)) throw new Error(`no punishment for an empty rifle: ${free} -> ${punished}`);
console.log('punishes ok', { free, punished });
