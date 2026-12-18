// الضرب: طلقتي (shoot / fire)، التعمير، وطلقة الخصم لما توصلني (land)
import * as THREE from 'three';
import * as sfx from '../effects/sfx.js';
import { STREET_Y } from '../world/map.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me, foe, foeBody, bot, eyeOf } from './actors.js';
import { planes, destruction, fx, people, scars, tracers, castShot, work, puff, bang, whizz } from './effects.js';
import { spray, bleed, stain } from './blood.js';
import { memory } from './learning.js';
import { state, MAG, COOLDOWN } from './state.js';

export function shoot(origin, dir) {
  if (state.cooldown > 0 || state.ammo <= 0) return null;
  state.ammo--; state.cooldown = COOLDOWN;
  scene.updateMatrixWorld();
  ray.set(origin, dir);
  const targets = state.hp > 0 && foe.visible ? [foe.userData.head, foe.userData.body] : [];
  const hit = castShot([...targets, ...people.targets(), ...planes.targets, ...fx.panes, ...solidForBullets]);
  if (hit?.object.userData.plane) { planes.shoot(hit.object.userData.plane, dir.clone()); puff(hit.point, 0xffb050); sfx.hit('tin', { volume: 1.2, wet: .5 }); return 'plane'; }
  // a bullet cracking past the opponent sends it down
  state.net?.send('shot', { from: origin.toArray(), to: (hit?.point ?? origin.clone().addScaledVector(dir, 60)).toArray(),
    part: hit?.object === foe.userData.head ? 'head' : hit?.object === foe.userData.body ? 'body' : null });
  if (state.online === null && state.hp > 0 && hit?.object !== foe.userData.head && hit?.object !== foe.userData.body) {
    const path = new THREE.Line3(origin.clone(), hit?.point.clone() ?? origin.clone().addScaledVector(dir, 100));
    const chest = eyeOf(foe.position, foeBody.h);
    if (path.closestPointToPoint(chest, true, new THREE.Vector3()).distanceTo(chest) < 1.2) bot.scare(false);
  }
  if (state.online === null && !hit?.object.userData.person) memory.shot(bot.spot, hit?.object === foe.userData.head || hit?.object === foe.userData.body);
  if (!hit) return 'miss';
  const passer = hit.object.userData.person;
  if (passer) { people.kill(passer); spray(hit.point, dir, 16); setTimeout(() => passer.dead && stain(passer.root.position.x, passer.root.position.z, .5, STREET_Y + .06, passer.stains), 1500); return 'passer'; }
  const part = hit.object === foe.userData.head ? 'head' : hit.object === foe.userData.body ? 'body' : 'wall';
  if (part === 'wall') { sfx.hit('stone', { volume: .5, wet: .4 }); sfx.ricochet(); puff(hit.point, 0x8a7a6a); destruction.chip(hit.object, hit.point); }
  else bleed(hit.point, dir, part);
  if (part === 'head') state.heads++;
  if (part !== 'wall') {
    state.hp -= part === 'head' ? 100 : 50;
    if (state.hp <= 0) { state.dead = 0; state.myScore++; }
    else if (state.online === null) bot.scare(true);
  }
  return part;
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
  state.myHp -= head ? 100 : 50;
  me.userData.character?.userData.flinch();
  const flash = document.getElementById('hurt');
  flash.style.opacity = 1;
  setTimeout(() => flash.style.opacity = 0, 250);
  state.message = 'اتصبت!';
  if (state.myHp <= 0) { memory.died(player.pos); state.myDead = 0; state.foeScore++; state.scoped = false; state.message = 'وقعت! هترجع بعد ثواني'; }
}
// aim at what the camera sees, but fire from the eye so the third-person camera can't shoot over cover
export function fire() {
  if (state.myDead >= 0) return;
  scene.updateMatrixWorld();
  const eye = player.pos.clone(); eye.y += player.h - .15;
  ray.setFromCamera(new THREE.Vector2(), camera);
  const aim = ray.intersectObjects([foe.userData.head, foe.userData.body, ...solidForBullets], false)[0]?.point
    ?? ray.ray.at(100, new THREE.Vector3());
  const result = shoot(eye, aim.sub(eye).normalize());
  if (!result) return;
  bang();
  setTimeout(() => { sfx.bolt(); work(me.userData.character); }, 450);   // cycling the bolt after the shot
  me.userData.character?.userData.fire();
  state.pitch += .03; // recoil
  state.message = { head: 'إصابة في الراس!', body: state.hp > 0 ? 'إصابة في الجسم' : 'وقع!', wall: 'في الساتر', miss: 'طاشت' }[result];
}

export function reload() {
  if (state.ammo >= MAG) return;
  state.ammo = MAG; state.cooldown = COOLDOWN; state.message = 'بيعمّر';
  me.userData.character?.userData.reload(); sfx.bolt(); state.net?.send('reload');
}
