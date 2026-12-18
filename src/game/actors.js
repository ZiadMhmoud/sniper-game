// الشخصيتين في الماتش: أنا (player / me) والخصم (foeBody / foe / bot). الـfigure هو مجسم مؤقت وهو هدف الرصاص
import * as THREE from 'three';
import { loadCharacter } from '../actors/character.js';
import { buildRifle } from '../actors/rifle.js';
import { makeBot, SPOTS } from '../actors/bot.js';
import { GUNS } from '../menu/menu-data.js';
import { R, STAND, newPlayer } from './physics.js';
import { scene } from './renderer.js';
import { state, failed } from './state.js';

function figure(color) {
  const g = new THREE.Group(), m = c => new THREE.MeshLambertMaterial({ color: c });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(R, .8, 4, 10), m(color)); body.position.y = .7;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.15, 12, 8), m(0xb9825a)); head.position.y = 1.56;
  const gun = new THREE.Mesh(new THREE.BoxGeometry(.07, .09, 1.1), m(0x22252a)); gun.position.set(-.25, 1.1, .5);
  g.add(body, head, gun);
  g.traverse(o => o.castShadow = true);
  scene.add(g);
  Object.assign(g.userData, { head, body, placeholder: [body, head, gun] });
  return g;
}
export const player = newPlayer(0, -3);
export const me = figure(0x2f5a78);              // placeholder until the FBX characters arrive
export const foe = figure(0x7a2f28);
foe.position.set(1.5, 0, 30); foe.rotation.y = Math.PI;

// ---------- real characters ----------
function dress(figureGroup, tint, skin) {
  loadCharacter('Swat.fbx', buildRifle(skin), tint).then(c => {
    figureGroup.add(c);
    figureGroup.userData.character = c;
    for (const p of figureGroup.userData.placeholder) { p.material.visible = false; p.castShadow = false; } // still hit by rays
  }, e => { console.error(e); failed(); });
}
let equipped; try { equipped = GUNS[JSON.parse(localStorage.getItem('sniper.session'))?.loadout?.weapon]?.skin; } catch {}   // the weapon picked in the menu
dress(me, undefined, equipped);
dress(foe, 0xff8a7a);
if (state.online !== null) foe.visible = false;

export const bot = makeBot();
export const foeBody = newPlayer(...SPOTS[0].hide);      // on the first roof; mirrored onto the second
export function fitHitbox(who, h) {                      // hit boxes shrink when crouching
  const k = h / STAND, { head, body } = who.userData;
  head.position.y = 1.56 * k; body.position.y = .7 * k; body.scale.y = k;
}
export const eyeOf = (pos, h) => new THREE.Vector3(pos.x, pos.y + h - .15, pos.z);
