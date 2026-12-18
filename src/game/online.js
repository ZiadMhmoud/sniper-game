// اللعب أونلاين: الاتصال بالسيرفر ورسايل اللاعب التاني
import * as THREE from 'three';
import { ROOF_GAP } from '../world/map.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { me, foe, foeBody } from './actors.js';
import { tracers, work, bang } from './effects.js';
import { land } from './combat.js';
import { newGame } from './match.js';
import { ov, waiting } from './hud.js';
import { state } from './state.js';

const across = ([x, y, z]) => new THREE.Vector3(-x, y, ROOF_GAP - z);
function peerShot({ from, to, part }) {
  const start = across(from), end = across(to);
  let hit = part ? { object: me.userData[part] } : null;
  if (!part) {                                          // find the wall it met, for the mark
    scene.updateMatrixWorld();
    ray.set(start, end.clone().sub(start).normalize());
    const wall = ray.intersectObjects(solidForBullets, false)[0];
    if (wall && wall.distance <= start.distanceTo(end) + .2) hit = wall;
  }
  foe.userData.character?.userData.fire();
  setTimeout(() => work(foe.userData.character), 450);
  bang(.45);
  const near = new THREE.Line3(start, end).closestPointToPoint(camera.position, true, new THREE.Vector3()).distanceTo(camera.position);
  tracers.fire(start, end, () => land(hit, near));
}
function alone(text) { state.peer = null; foe.visible = false; state.message = text; if (state.online !== null) waiting(text); }
export async function goOnline() {
  state.message = 'بيتصل بالسيرفر'; waiting('بيتصل بالسيرفر');
  try {
    const { connect } = await import('../shared/net.js');
    state.net = await connect(state.online || `ws://${location.hostname}:2567`, {
      ready: () => { newGame(); state.message = 'الخصم دخل'; ov('waiting', false); },
      move: m => { if (!state.peer) { foeBody.pos.set(m.x, m.y, m.z); foe.visible = true; ov('waiting', false); } state.peer = m; },
      shot: peerShot,
      reload: () => foe.userData.character?.userData.reload(),
      taunt: m => foe.userData.character?.userData.taunt(m.i),
      new: () => newGame(),
      left: () => alone('الخصم خرج'),
      closed: () => { state.net = null; alone('الاتصال اتقطع'); },
    });
    state.message = 'مستني الخصم'; waiting('متصل بالسيرفر · لاعب واحد من اتنين');
  } catch (e) {
    console.error(e);
    alone('السيرفر مش شغال: pnpm server');
  }
}
