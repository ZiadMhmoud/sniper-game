// الخصم في الماتش: البوت (أو اللاعب التاني) بيتحرك ويشوف ويضرب. قراراته نفسها في src/actors/bot.js
import * as THREE from 'three';
import { SPOTS } from '../actors/bot.js';
import { ROOF_GAP } from '../world/map.js';
import { STAND, CROUCH, step } from './physics.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me, foe, foeBody, bot, eyeOf, fitHitbox } from './actors.js';
import { planes, fx, tracers, castShot, bang } from './effects.js';
import { stains, stain, updateDrops } from './blood.js';
import { incoming } from './combat.js';
import { SPEED } from '../effects/tracer.js';
import { memory, MEMORY, askBrain } from './learning.js';
import { state, keys } from './state.js';
import { getRulePolicy } from './rules.js';
import { activeModeManagesMatch } from './modes.js';

let aimedShots = 0, lastSeen = new THREE.Vector3();   // the opponent zeroes in while you stay put
function clear(from, to) {                            // nothing solid between the two points
  const line = to.clone().sub(from);
  ray.set(from, line.clone().normalize());
  const hit = ray.intersectObjects(solidForBullets, false)[0];
  return !hit || hit.distance > line.length();
}
// a good spot hides the opponent from you and lets it see you when it steps out
bot.hidden = spot => {              // is this spot's hiding place still out of your sight?
  const yours = eyeOf(player.pos, player.h);
  return !clear(yours, new THREE.Vector3(-spot.hide[0], (spot.crouch ? CROUCH : STAND) - .15, ROOF_GAP - spot.hide[1]));
};
bot.rate = spot => {
  scene.updateMatrixWorld();
  const yours = eyeOf(player.pos, player.h);
  const at = ([x, z], h) => new THREE.Vector3(-x, h - .15, ROOF_GAP - z);
  const i = SPOTS.indexOf(spot);
  return (clear(yours, at(spot.hide, spot.crouch ? CROUCH : STAND)) ? 0 : 1.5) + (clear(at(spot.peek, STAND), yours) ? 2 : 0)
    + (bot.favour?.includes(i) ? 1.5 : 0) - memory.heat(i) * 2;        // not where you keep aiming
};
// is your scope on it?
function watched() {
  if (!state.scoped || state.myDead >= 0) return false;
  const to = eyeOf(foe.position, foeBody.h).sub(camera.position).normalize();
  return camera.getWorldDirection(new THREE.Vector3()).angleTo(to) < .05;
}
export function placeFoe() {
  if (state.online !== null || activeModeManagesMatch(state)) return;
  bot.reset();
  aimedShots = 0;
  if (state.fighting) { localStorage.setItem(MEMORY, JSON.stringify(memory.data)); askBrain(); }
  foeBody.pos.set(SPOTS[bot.spot].hide[0], 0, SPOTS[bot.spot].hide[1]);
}
const still = new THREE.Vector3(); let stillAt = 0;
const playerVel = new THREE.Vector3(), prevPlayer = new THREE.Vector3();
export function moveFoe(dt) {
  const eye = () => eyeOf(foe.position, foeBody.h), chest = () => eyeOf(player.pos, player.h).add(new THREE.Vector3(0, -.3, 0));
  const sees = () => {
    if (state.myDead >= 0) return false;
    scene.updateMatrixWorld();
    return clear(eye(), chest());
  };
  if (state.myDead < 0 && state.inSight) memory.note(dt, player.pos, state.scoped);
  // hard from the start, and harder when it is behind on kills
  bot.skill = 1.3 + THREE.MathUtils.clamp(state.myScore - state.foeScore, -3, 3) * .12;
  // a player who sits still for long, or dances in the open, gets hit harder
  if (player.pos.distanceTo(still) > .5) { still.copy(player.pos); stillAt = performance.now(); }
  if (performance.now() - stillAt > 9000) bot.skill *= 1.25;
  if (performance.now() / 1000 < state.tauntUntil) bot.skill *= 1.5;
  playerVel.lerp(player.pos.clone().sub(prevPlayer).divideScalar(Math.max(dt, 1e-3)).setY(0), .2); prevPlayer.copy(player.pos);
  const before = foeBody.pos.clone();
  step(foeBody, bot.think(dt, foeBody.pos, { sees, watched, moving: () => playerVel.length() > .4,
    open: () => state.myDead < 0 && (state.cooldown > .4 || state.ammo <= 0), blind: () => state.scoped && state.myDead < 0 && camera.getWorldDirection(new THREE.Vector3()).angleTo(eyeOf(foe.position, foeBody.h).sub(camera.position)) > .35,
    shoot: () => foeFires(eye(), chest()) }), dt);
  foe.position.set(-foeBody.pos.x, foeBody.pos.y, ROOF_GAP - foeBody.pos.z);
  const yawFoe = Math.atan2(player.pos.x - foe.position.x, player.pos.z - foe.position.z);
  foe.rotation.y = yawFoe;
  return stepDirection(before, yawFoe);
}
// world velocity, seen from the foe's own facing
function stepDirection(before, yawFoe) {
  const vx = before.x - foeBody.pos.x, vz = before.z - foeBody.pos.z, len = Math.hypot(vx, vz);
  return len > .002 ? { x: (vx * Math.cos(yawFoe) - vz * Math.sin(yawFoe)) / len, z: (vx * Math.sin(yawFoe) + vz * Math.cos(yawFoe)) / len } : null;
}
function movePeer(dt) {
  if (!state.peer) return null;
  const before = foeBody.pos.clone();
  foeBody.pos.lerp(new THREE.Vector3(state.peer.x, state.peer.y, state.peer.z), 1 - Math.exp(-dt * 15));
  foeBody.h = state.peer.crouch ? CROUCH : STAND;
  foe.position.set(-foeBody.pos.x, foeBody.pos.y, ROOF_GAP - foeBody.pos.z);
  foe.rotation.y = state.peer.yaw + Math.PI;
  return state.dead < 0 ? stepDirection(before, foe.rotation.y) : null;
}
export function updateFoe(dt) {
  updateDrops(dt);
  const character = foe.userData.character;
  if (state.dead >= 0) {
    const before = state.dead;
    state.dead += dt;
    const fall = Math.min(1, Math.max(0, state.dead - .35) / .8);
    if (!character) foe.rotation.x = fall * fall * Math.PI / 2;   // the capsule has no clip
    if (before < 2 && state.dead >= 2) {
      const at = character ? character.userData.bones.Hips.getWorldPosition(new THREE.Vector3()) : foe.position;
      stain(at.x, at.z, .55);
    }
    if (!activeModeManagesMatch(state) && state.dead > (state.online === null ? 5 : 4)) {
      state.dead = -1; state.hp = 100; foe.rotation.x = 0;
      for (const m of stains.splice(0)) m.removeFromParent();
      placeFoe();
    }
  }
  if (activeModeManagesMatch(state) && state.online === null) foe.rotation.y = Math.atan2(player.pos.x - foe.position.x, player.pos.z - foe.position.z);
  const moving = state.online !== null ? movePeer(dt) : state.fighting && !activeModeManagesMatch(state) && state.dead < 0 ? moveFoe(dt) : null;
  character?.userData.die(state.dead);
  const vault = state.dead < 0 ? state.peer?.vault ?? null : null;     // only a person online vaults
  const crouched = foeBody.h < STAND;
  character?.userData.pose(dt, { vault, moving: vault === null ? moving : null, drop: crouched && state.dead < 0 ? .72 : 0, relaxed: state.online === null && state.fighting && !activeModeManagesMatch(state) && bot.state === 'hide' });
  fitHitbox(foe, state.dead < 0 ? foeBody.h : STAND);
}
export function exposed() {                            // can the opponent see your head or chest?
  scene.updateMatrixWorld();
  const from = eyeOf(foe.position, foeBody.h);
  return [.9, .55].some(k => clear(from, player.pos.clone().setY(player.pos.y + player.h * k)));
}
// the bot picks its moment: it shoots a plane when the crash would land on you, and runs when one is coming down on it
export function botPlane(dt) {
  if (state.online !== null || activeModeManagesMatch(state) || !state.fighting || state.hp <= 0 || state.myDead >= 0) return;
  for (const plane of planes.planes) {
    if (plane.state === 'fall') {
      if (!plane.botSaw && plane.landing.distanceTo(foe.position) < planes.BLAST + 2) { plane.botSaw = true; bot.scare(true); }
      continue;
    }
    if (Math.abs(plane.root.position.x) > 90) continue;
    const from = eyeOf(foe.position, foeBody.h), dir = plane.root.position.clone().sub(from).normalize();
    const onYou = planes.predict(plane, dir).distanceTo(player.pos) < 8;
    if (Math.random() > dt * (onYou ? 6 : .02)) continue;
    foe.userData.character?.userData.fire(); bang(.45);
    tracers.fire(from, plane.root.position.clone(), () => { if (planes.planes.includes(plane)) planes.shoot(plane, plane.root.position.clone().sub(from).normalize()); });
  }
}
export function foeFires(from, at, wild) {
  const running = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || !player.grounded;
  aimedShots = player.pos.distanceTo(lastSeen) < 1 ? aimedShots + 1 : 0;
  lastSeen.copy(player.pos);
  const known = memory.habit(player.pos);
  const rough = getRulePolicy(state).botRoughness;       // the weather bothers it too
  const spread = wild ?? rough * (running ? .55 : Math.max(.08, .42 * .6 ** aimedShots) * (1 - .4 * known));   // moving makes you harder to hit, habits easier
  at.addScaledVector(playerVel, from.distanceTo(at) / SPEED);                  // leads a walking target; changing direction dodges it
  if (!running && (state.scoped || known > .5) && Math.random() < .35) at.y += .3;        // a still target in a place it knows: go for the head
  at.x += (Math.random() - .5) * spread; at.y += (Math.random() - .5) * spread;
  scene.updateMatrixWorld();
  const dir = at.sub(from).normalize();
  ray.set(from, dir);
  const wall = castShot([...fx.panes, ...solidForBullets]);
  const end = wall?.point ?? from.clone().addScaledVector(dir, 60);
  foe.userData.character?.userData.fire();
  bang(.45);
  incoming(from, end, wall);                        // whether it hits me is settled when it gets to me
}
