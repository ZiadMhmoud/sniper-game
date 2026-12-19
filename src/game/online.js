// اللعب أونلاين: الاتصال بالسيرفر ورسايل اللاعب التاني
import * as THREE from 'three';
import { ROOF_GAP } from '../world/map.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { me, foe, foeBody, dressActor, myLoadout } from './actors.js';
import { sanitizeLoadout } from '../shared/characters.js';
import { tracers, work, bang } from './effects.js';
import { newGame } from './match.js';
import { ov, waiting } from './hud.js';
import { incoming, confirmHit, hurtFoe, hurtMe } from './combat.js';
import { peerHealed } from './medkit.js';
import { peerThrow } from './throwables.js';
import { state, $ } from './state.js';
import { token, playerName } from '../shared/api-client.js';

const AUTH_FAILED = 4001;                       // the match server refused the session
const across = ([x, y, z]) => new THREE.Vector3(-x, y, ROOF_GAP - z);
function peerShot({ from, to }) {          // where they thought I was does not count: the bullet has to reach me
  const start = across(from), dir = across(to).sub(start).normalize();
  scene.updateMatrixWorld();
  ray.set(start, dir);
  const wall = ray.intersectObjects(solidForBullets, false)[0];
  foe.userData.character?.userData.fire();
  setTimeout(() => work(foe.userData.character), 450);
  bang(.45);
  incoming(start, wall?.point ?? start.clone().addScaledVector(dir, 60), wall, part => state.net?.send('hit', { part }));
}
function alone(text) { if (practice) return; state.peer = null; foe.visible = false; state.message = text; if (state.online !== null) waiting(text); }
// لسه مستني صاحبك: ماتش سريع ضد البوت، والأوضة فاتحة. أول ما يدخل الماتش الأصلي يبدأ
let practice = null;
$('wPractice').onclick = () => {
  practice = { online: state.online, quick: state.quick };
  state.online = null; state.quick = state.fighting = true;
  ov('waiting', false); foe.visible = true; newGame();
};
export async function goOnline() {
  if (!token()) return alone('سجّل دخول بحسابك من القايمة الأول');
  state.message = 'بيتصل بالسيرفر'; waiting('بيتصل بالسيرفر');
  try {
    const { connect } = await import('../shared/net.js');
    const defaultMatchUrl = location.protocol === 'https:'
      ? `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/game/1/ws`
      : `ws://${location.hostname}:8080/ws`;
    const configuredUrl = state.online
      ? (location.protocol === 'https:' ? state.online.replace(/^ws:/i, 'wss:') : state.online)
      : defaultMatchUrl;
    state.net = await connect(configuredUrl, {
      ready: m => {
        if (practice) { Object.assign(state, practice); practice = null; foe.visible = false; }
        newGame();
        state.net?.send('look', myLoadout);          // tell opponent my character, outfit and rifle skin
        // arrived while this tab was in the background: start the countdown again for both once it is back
        if (state.quick && document.hidden) document.addEventListener('visibilitychange', () => { newGame(); state.net?.send('new'); }, { once: true });
        state.message = `${m.name} دخل`; ov('waiting', false);
        document.querySelectorAll('.foename').forEach(el => (el.textContent = m.name));
      },
      look: m => dressActor(foe, sanitizeLoadout(m)),
      move: m => { if (!state.peer) { foeBody.pos.set(m.x, m.y, m.z); foe.visible = true; ov('waiting', false); } state.peer = m; },
      shot: peerShot,
      hit: ({ part }) => confirmHit(part),          // my bullet reached them
      throw: peerThrow,
      // their throw reached me, or (self) reached them
      damage: ({ amount, self }) => self ? hurtFoe(amount) : hurtMe(amount, state.myHp > amount ? 'اتصبت!' : 'وقعت! هترجع بعد ثواني'),
      reload: () => foe.userData.character?.userData.reload(),
      heal: () => peerHealed(),
      taunt: m => foe.userData.character?.userData.taunt(m.i),
      new: () => newGame(),
      left: () => alone('الخصم خرج'),
      lag: ({ away }) => { state.message = away ? 'اتصال الخصم بيقطع' : 'الخصم رجع'; },
      dropped: () => { state.message = 'النت قطع، بيحاول يرجع'; },
      back: () => { state.net?.send('look', myLoadout); state.message = 'رجعت للماتش'; },
      closed: () => { state.net = null; $('wPractice').hidden = true; alone('الاتصال اتقطع'); },
    });
    state.message = 'مستني الخصم'; waiting(`متصل باسم ${playerName()} · مستني الخصم`);
  } catch (e) {
    console.error(e);
    alone(e.code === AUTH_FAILED ? 'سجّل دخول تاني من القايمة' : 'السيرفر مش شغال: pnpm match');
  }
}
