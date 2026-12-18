// الكاميرا: أول / تالت شخص، السكوب، الترنح والاهتزاز، ومتدخلش جوه الحيطان
import * as THREE from 'three';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me } from './actors.js';
import { onDeck } from './physics.js';
import { state, $, ZOOM } from './state.js';

// third-person camera sits behind the shoulder; a wall in between pulls it in so it never ends up inside one
const BEHIND = new THREE.Vector3(-.7, .4, 2.6), WALL_GAP = .35;
export function pullBack() {
  scene.updateMatrixWorld();
  const way = BEHIND.clone().applyEuler(camera.rotation), len = way.length();
  ray.set(camera.position, way.normalize()); ray.far = len + WALL_GAP;
  const hit = ray.intersectObjects(solidForBullets, false)[0];
  ray.far = Infinity;
  let reach = hit ? Math.max(0, hit.distance - WALL_GAP) : len;
  // the parapet is low: a camera above it would hang outside the building, so stay inside the roof walls too
  for (let t = .15; t <= reach; t += .15) {
    if (!onDeck(camera.position.x + way.x * t, camera.position.z + way.z * t, .2)) { reach = Math.max(0, t - .15); break; }
  }
  camera.position.addScaledVector(way, reach);
}

export function updateCamera(sway) {
  const eyeView = (state.firstPerson || state.scoped) && state.myDead < 0 && performance.now() / 1000 > state.tauntUntil;   // a taunt is watched from outside
  me.visible = !eyeView;
  camera.rotation.set(state.pitch + Math.sin(state.time * 2.3) * sway, state.yaw + Math.PI + Math.sin(state.time * 1.4) * sway, 0);
  camera.fov = state.scoped ? ZOOM[state.zoom] : 70; camera.updateProjectionMatrix();
  camera.position.copy(player.pos); camera.position.y += player.h - .15;
  if (!eyeView) pullBack();
  $('scope').style.display = state.scoped && !state.firstPerson ? 'block' : 'none';
  $('sight').style.display = state.scoped && state.firstPerson ? 'block' : 'none';
  $('dot').style.display = state.scoped ? 'none' : 'block';
  document.body.classList.toggle('scoped', state.scoped);   // shows the breath and zoom buttons on phones
}
export function shakeCamera(dt) {
  if (state.shake > 0) { camera.position.x += (Math.random() - .5) * .4 * state.shake; camera.position.y += (Math.random() - .5) * .4 * state.shake; state.shake = Math.max(0, state.shake - dt * 1.6); }
}
