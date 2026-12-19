// الضرب: طلقتي (shoot / fire)، التعمير، وطلقة الخصم وهي جاية عليا (incoming / land)
import * as THREE from 'three';
import * as sfx from '../effects/sfx.js';
import { STREET_Y } from '../world/map.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me, foe, foeBody, bot, eyeOf } from './actors.js';
import { planes, birds, destruction, fx, people, scars, tracers, castShot, work, puff, bang, whizz } from './effects.js';
import { spray, bleed, stain } from './blood.js';
import { memory } from './learning.js';
import { current, gunNow, mag } from './arsenal.js';
import { throwCurrent } from './throwables.js';
import { state } from './state.js';
import { pay } from './match.js';
import { emit } from './events.js';
import { getRulePolicy, damageFor } from './rules.js';
import { recordEvent, HUNT } from '../shared/progress.js';
import { activeModeTargets, classifyActiveModeHit, hurtActiveModeEnemy } from './modes.js';
import { activeModeManagesMatch } from './modes.js';

// everything a bullet of mine can meet (window panes aside: it goes through those)
const inTheWay = () => [
  ...(state.hp > 0 && foe.visible ? [foe.userData.head, foe.userData.body] : []),
  ...activeModeTargets(state),
  ...people.targets(), ...planes.targets, ...birds.targets, ...solidForBullets,
];
// the streak leaves beside the rifle and ends exactly where the bullet stopped
function streak(origin, dir, hit) {
  const side = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
  const muzzle = origin.clone().addScaledVector(dir, .9).addScaledVector(side, .18);
  muzzle.y -= .14;
  const end = hit?.point ?? origin.clone().addScaledVector(dir, 80);
  if (origin.distanceTo(end) > 1.5) tracers.fire(muzzle, end.clone(), null, { mine: true, muzzle: state.scoped ? 0 : .35, spark: !!hit });
}

const UP = new THREE.Vector3(0, 1, 0);
const notifyShot = (origin, dir, hit) => state.net?.send('shot', {
  from: origin.toArray(),
  to: (hit?.point ?? origin.clone().addScaledVector(dir, 60)).toArray(),
  part: hit?.object === foe.userData.head ? 'head' : hit?.object === foe.userData.body ? 'body' : null,
});
const scareBotOnNearMiss = (origin, dir, hit) => {
  if (state.online !== null || state.hp <= 0) return;
  const path = new THREE.Line3(origin.clone(), hit?.point.clone() ?? origin.clone().addScaledVector(dir, 100));
  const chest = eyeOf(foe.position, foeBody.h);
  if (path.closestPointToPoint(chest, true, new THREE.Vector3()).distanceTo(chest) < 1.2) bot.scare(false);
};
const classifyHit = (hit) => {
  if (!hit) return 'miss';
  const u = hit.object.userData;
  if (u.plane) return 'plane';
  if (u.bird) return 'bird';
  if (u.person) return 'passer';
  if (hit.object === foe.userData.head) return 'head';
  if (hit.object === foe.userData.body) return 'body';
  if (classifyActiveModeHit(state, hit)) return 'modeEnemy';
  return 'wall';
};
// استراتيجية التعامل مع كل نوع هدف (Open/Closed): إضافة هدف جديد = سطر جديد هنا
const HIT_HANDLERS = {
  plane: (hit, dir) => { planes.shoot(hit.object.userData.plane, dir.clone()); puff(hit.point, 0xffb050); sfx.hit('tin', { volume: 1.2, wet: .5 }); },
  bird: (hit, dir) => { birds.shoot(hit.object.userData.bird, dir); sfx.hit('soft', { rate: 1.6 }); },
  passer: (hit, dir) => {
    const passer = hit.object.userData.person;
    people.kill(passer); spray(hit.point, dir, 16);
    setTimeout(() => passer.dead && stain(passer.root.position.x, passer.root.position.z, .5, STREET_Y + .06, passer.stains), 1500);
  },
  wall: (hit) => { sfx.hit('stone', { volume: .5, wet: .4 }); sfx.ricochet(); puff(hit.point, 0x8a7a6a); destruction.chip(hit.object, hit.point); },
  // online the one shot at decides, when the bullet reaches them (confirmHit)
  head: (hit, dir) => { if (state.online === null) { bleed(hit.point, dir, 'head'); hurtFoe(100, true); } },
  body: (hit, dir) => { if (state.online === null) { bleed(hit.point, dir, 'body'); hurtFoe(50, false); } },
  miss: () => {},
};
export function shoot(origin, dir) {
  if (state.cooldown > 0 || state.ammo <= 0) return null;
  state.ammo--; state.cooldown = gunNow().cooldown;
  scene.updateMatrixWorld();
  const wind = getRulePolicy(state).windAngle(state.daily);
  if (wind) dir = dir.clone().applyAxisAngle(UP, wind);
  ray.set(origin, dir);
  const hit = castShot([...inTheWay(), ...fx.panes]);
  streak(origin, dir, hit);
  let kind = classifyHit(hit);
  let modeEnemyHit = false;
  if (kind === 'modeEnemy') {
    modeEnemyHit = true;
    const modeHit = classifyActiveModeHit(state, hit);
    const head = modeHit.head;
    if (hit) bleed(hit.point, dir, head ? 'head' : 'body');
    hurtActiveModeEnemy(state, modeHit.index, 50, head);
    state.message = head ? 'ضربت الهدف في الراس!' : 'ضربت الهدف!';
    kind = head ? 'head' : 'body';
  }
  if (kind !== 'plane') notifyShot(origin, dir, hit);
  if (kind !== 'plane' && kind !== 'bird') {
    if (kind !== 'head' && kind !== 'body') scareBotOnNearMiss(origin, dir, hit);
    if (state.online === null && !activeModeManagesMatch(state) && kind !== 'passer') memory.shot(bot.spot, kind === 'head' || kind === 'body');
  }
  if (!modeEnemyHit) HIT_HANDLERS[kind](hit, dir);
  return kind;
}
// a bullet or a throw of mine that reaches the opponent
export function hurtFoe(amount, head = false) {
  if (state.hp <= 0) return false;
  if (head) state.heads++;
  state.hp -= damageFor(state, amount);            // quick match: any hit ends it
  if (state.hp <= 0) { state.dead = 0; state.myScore++; state.headKill = head; }
  else if (state.online === null) bot.scare(true);
  return true;
}
// online: the opponent says my bullet reached them
export function confirmHit(part) {
  const head = part === 'head', at = (head ? foe.userData.head : foe.userData.body).getWorldPosition(new THREE.Vector3());
  bleed(at, at.clone().sub(eyeOf(player.pos, player.h)).normalize(), part);
  if (hurtFoe(head ? 100 : 50, head)) state.message = head ? 'إصابة في الراس!' : state.hp > 0 ? 'إصابة في الجسم' : 'وقع!';
}
export function hurtMe(amount, message) {
  if (state.myDead >= 0) return;
  state.myHp -= damageFor(state, amount);
  if (activeModeManagesMatch(state)) message = 'وقعت!';
  me.userData.character?.userData.flinch();
  emit('hurt', { amount, hp: state.myHp });
  state.message = message;
  if (state.myHp <= 0) { if (!activeModeManagesMatch(state)) memory.died(player.pos); state.myDead = 0; state.foeScore++; state.scoped = false; }
}
// a bullet flying at me: cover (wall) stops it, and it hits only if I am in its way when it gets to me
const meRay = new THREE.Raycaster();
export function incoming(from, end, wall, onHit) {
  let mine;
  const near = new THREE.Line3(from, end).closestPointToPoint(camera.position, true, new THREE.Vector3()).distanceTo(camera.position);
  const sweep = (a, b) => {
    if (state.myDead >= 0) return null;
    me.updateMatrixWorld();
    const step = b.clone().sub(a), length = step.length();
    meRay.set(a, step.normalize()); meRay.far = length;
    mine = meRay.intersectObjects([me.userData.head, me.userData.body], false)[0];
    return mine?.point;
  };
  tracers.fire(from, end, () => { const part = land(mine ?? wall, near); if (part) onHit?.(part); }, { spark: !!wall, sweep });
}
export function land(hit, near) {
  const head = hit?.object === me.userData.head;
  if (!head && hit?.object !== me.userData.body) {
    if (hit) { puff(hit.point, 0x8a7a6a); if (near < 12) { sfx.hit('stone', { volume: .4 }); sfx.ricochet(.7); } if (state.myDead < 0) scars.add(hit); destruction.chip(hit.object, hit.point); }
    if (near < 2.5) whizz();
    state.message = 'الخصم ضرب وماصابكش';
    return;
  }
  if (state.myDead >= 0) return;
  const amount = head ? 100 : 50;
  hurtMe(amount, state.myHp > amount ? 'اتصبت!' : 'وقعت! هترجع بعد ثواني');
  return head ? 'head' : 'body';
}
// aim at what the camera sees, but fire from the eye so the third-person camera can't shoot over cover
export function fire() {
  if (state.myDead >= 0) return;
  if (current().kind !== 'rifle') return void throwCurrent();
  scene.updateMatrixWorld();
  const eye = player.pos.clone(); eye.y += player.h - .15;
  ray.setFromCamera(new THREE.Vector2(), camera);
  // look from level with the eye on: something beside or behind me must not pull the bullet back
  ray.near = Math.max(0, eye.clone().sub(ray.ray.origin).dot(ray.ray.direction));
  const aim = ray.intersectObjects(inTheWay(), false)[0]?.point ?? ray.ray.at(100, new THREE.Vector3());
  ray.near = 0;
  const result = shoot(eye, aim.sub(eye).normalize());
  if (!result) return;
  bang();
  setTimeout(() => { sfx.bolt(); work(me.userData.character); }, 450);   // cycling the bolt after the shot
  me.userData.character?.userData.fire();
  state.recoil += .035;
  const unsure = state.online !== null && (result === 'head' || result === 'body');   // confirmHit says it
  state.message = unsure ? '' : { head: 'إصابة في الراس!', body: state.hp > 0 ? 'إصابة في الجسم' : 'وقع!', wall: 'في الساتر', miss: 'طاشت', bird: 'وقّعت طائر!', plane: 'وقّعت طيارة!' }[result];
  const hunted = (result === 'bird' || result === 'plane') && recordEvent(HUNT);
  if (hunted) pay(hunted, state.message);
}

export function reload() {
  if (current().kind !== 'rifle' || state.ammo >= mag) return;
  if (!getRulePolicy(state).allowReload) { state.message = 'مفيش تعمير النهارده'; return; }
  state.ammo = mag; state.cooldown = gunNow().cooldown; state.message = 'بيعمّر';
  me.userData.character?.userData.reload(); sfx.bolt(); state.net?.send('reload');
}
