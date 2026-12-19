// الماتش السريع: الاتنين واقفين في مكشوف والسكوب مفتوح، عد 3، وأول إصابة تكسب. من غير رمي، وجولة واحدة
import { ROOF_GAP } from '../world/map.js';
import { STAND } from './physics.js';
import { player, foe, foeBody, eyeOf } from './actors.js';
import { foeFires } from './opponent.js';
import { items, select, gunNow } from './arsenal.js';
import { state, $ } from './state.js';
import { registerMode } from './modes.js';

export const SPOT = { x: 0, z: 5 };          // near the front parapet; the other roof's is its mirror, in plain sight
export const COUNT = 3, LIMIT = 30;
const SETTLE = 1.2;                          // after a hit: wait, the other bullet may land too
let clock = -1, shots = 0, nextShot = 0, hitAt = 0, pressed = false;
export const armQuick = () => { clock = -1; pressed = false; $('count').hidden = true; };
// offline the countdown waits for the player: the game may still be in the background
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { if (state.quick && !$('loading')) pressed = true; }, true);

function set() {
  clock = 0; shots = hitAt = 0; nextShot = COUNT + 1.3 + Math.random() * 1.7;
  select(items.indexOf(gunNow()));           // a grenade left in hand goes away
  player.pos.set(SPOT.x, 0, SPOT.z); player.h = STAND; player.vy = 0; player.vault = null;
  state.yaw = (Math.random() - .5) * .25; state.pitch = (Math.random() - .5) * .08;   // near the other one, not on them
  state.scoped = true; state.zoom = 0; state.cooldown = COUNT;
  if (state.online === null) { foeBody.pos.set(SPOT.x, 0, SPOT.z); foeBody.h = STAND; foe.position.set(-SPOT.x, 0, ROOF_GAP - SPOT.z); }
}
function finish(title, lost, line) {
  state.matchOver = 1; state.scoped = false; $('count').hidden = true; document.exitPointerLock?.();
  $('rTitle').textContent = title; $('rTitle').className = lost ? 'lost' : '';
  $('rRounds').replaceChildren(); $('rLevel').textContent = line; $('rGain').textContent = '';
  $('rShare').hidden = $('rText').hidden = true;
  $('result').classList.add('on');
}
const say = text => { $('count').hidden = !text; $('count').textContent = text; };

export function updateQuick(dt) {
  if (!state.quick || state.matchOver || $('loading') || $('waiting').classList.contains('on')) return void ($('count').hidden = true);
  if (clock < 0) {
    if (state.online === null && !pressed) return say('دوس للبدء');
    set();
  }
  clock += dt;
  if (state.myScore + state.foeScore > 0) {
    hitAt ||= clock;
    say('');
    if (clock - hitAt < SETTLE) return;
    const time = `\u2066${(hitAt - COUNT).toFixed(1)}\u2069 ثانية`;
    if (state.myScore && state.foeScore) return finish('تعادل', false, 'ضربتوا في نفس اللحظة');
    return state.myScore ? finish('فزت', false, `في ${time}`) : finish('خسرت', true, `الخصم ضربك في ${time}`);
  }
  if (clock < COUNT) return say(String(Math.ceil(COUNT - clock)));
  if (clock > COUNT + LIMIT) return finish('تعادل', false, `${LIMIT} ثانية ومحدش اتصاب`);
  say(clock < COUNT + .7 ? 'اضرب!' : '');
  if (state.online === null && clock >= nextShot) {      // the bot: slow to draw, and wild at first
    nextShot = clock + 1.9 + Math.random() * .6;
    foeFires(eyeOf(foe.position, foeBody.h), eyeOf(player.pos, player.h).setY(player.h * .6), Math.max(.2, 1.7 * .6 ** shots++));
  }
}

registerMode({
  id: 'quick',
  managedMatch: true,
  allowsMovement: false,
  reset: armQuick,
  update: updateQuick,
  rules: () => ({
    lockReason: item => item.kind !== 'rifle' ? 'من غير رمي في النمط ده' : '',
  }),
  damageFor: () => 100,
});
