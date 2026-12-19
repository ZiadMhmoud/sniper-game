// الكاميرا: أول / تالت شخص، السكوب، الترنح والاهتزاز، ومتدخلش جوه الحيطان. كل الانتقالات ناعمة
import * as THREE from 'three';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me } from './actors.js';
import { onDeck, STAND } from './physics.js';
import { gunNow } from './arsenal.js';
import { state, keys, $, ZOOM } from './state.js';

// third-person camera sits behind the shoulder; a wall in between pulls it in so it never ends up inside one
const BEHIND = new THREE.Vector3(-.7, .4, 2.6), WALL_GAP = .35;
// what eases from frame to frame. With no dt (a single still shot) everything jumps to where it is going
let back = 0, height = STAND, fov = 70;
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
export function pullBack(dt = Infinity) {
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
  back = reach < back ? reach : ease(back, reach, 6, dt);     // a wall pushes it in at once, letting go is gradual
  camera.position.addScaledVector(way, back);
}

export function updateCamera(sway, dt = Infinity) {
  const eyeView = (state.firstPerson || state.scoped) && state.myDead < 0 && performance.now() / 1000 > state.tauntUntil;   // a taunt is watched from outside
  me.visible = !eyeView;
  state.recoil = ease(state.recoil, 0, 7, dt);                // the kick settles back to where you were aiming
  camera.rotation.set(state.pitch + state.recoil + Math.sin(state.time * 2.3) * sway, state.yaw + Math.PI + Math.sin(state.time * 1.4) * sway, 0);
  const running = (keys.ShiftLeft || keys.TouchRun) && state.myDead < 0 && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(k => keys[k]);
  fov = ease(fov, state.scoped ? ZOOM[state.zoom] * gunNow().zoom : running ? 77 : 70, 14, dt);
  camera.fov = fov; camera.updateProjectionMatrix();
  height = ease(height, player.h, 14, dt);                     // crouching and standing glide instead of jumping
  camera.position.copy(player.pos); camera.position.y += height - .15;
  if (eyeView) back = 0; else pullBack(dt);                    // leaving the scope glides out from the eye
  $('scope').style.display = state.scoped && !state.firstPerson ? 'block' : 'none';
  $('sight').style.display = state.scoped && state.firstPerson ? 'block' : 'none';
  $('dot').style.display = state.scoped ? 'none' : 'block';
  document.body.classList.toggle('scoped', state.scoped);   // shows the breath and zoom buttons on phones
}
export function shakeCamera(dt) {
  if (state.shake > 0) { camera.position.x += (Math.random() - .5) * .4 * state.shake; camera.position.y += (Math.random() - .5) * .4 * state.shake; state.shake = Math.max(0, state.shake - dt * 1.6); }
}
