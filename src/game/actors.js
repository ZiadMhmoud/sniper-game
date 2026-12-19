// الشخصيتين في الماتش: أنا (player / me) والخصم (foeBody / foe / bot). الـfigure هو مجسم مؤقت وهو هدف الرصاص
import * as THREE from 'three';
import { loadCharacter } from '../actors/character.js';
import { buildRifle } from '../actors/rifle.js';
import { makeBot, SPOTS } from '../actors/bot.js';
import { GUNS } from '../menu/menu-data.js';
import { resolveAppearance, readSavedLoadout } from '../shared/characters.js';
import { STAND, newPlayer } from './physics.js';
import { scene } from './renderer.js';
import { state, failed } from './state.js';

export function makeFigure(color) {
  const g = new THREE.Group(), m = c => new THREE.MeshLambertMaterial({ color: c });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.28, 1.08, 4, 10), m(color)); body.position.y = .7;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.15, 12, 8), m(0xb9825a)); head.position.y = 1.56;
  const gun = new THREE.Mesh(new THREE.BoxGeometry(.07, .09, 1.1), m(0x22252a)); gun.position.set(-.25, 1.1, .5);
  g.add(body, head, gun);
  g.traverse(o => o.castShadow = true);
  scene.add(g);
  Object.assign(g.userData, { head, body, placeholder: [body, head, gun], dressId: 0, lookSig: '' });
  return g;
}
export const player = newPlayer(0, -3);
export const me = makeFigure(0x2f5a78);              // placeholder until the real character arrives
export const foe = makeFigure(0x7a2f28);
foe.position.set(1.5, 0, 30); foe.rotation.y = Math.PI;

// ---------- real characters (driven by shared/characters.js) ----------
export function dressActor(figureGroup, loadout, { extraTint = null } = {}) {
  const look = resolveAppearance(loadout, { guns: GUNS, extraTint });
  if (figureGroup.userData.lookSig === look.signature && figureGroup.userData.character) return look;
  const id = ++figureGroup.userData.dressId;
  figureGroup.userData.lookSig = look.signature;
  loadCharacter(look.model, buildRifle(look.weaponSkin), look.tint, { height: look.height }).then(c => {
    if (id !== figureGroup.userData.dressId) return;     // newer appearance arrived while loading
    if (figureGroup.userData.character) figureGroup.remove(figureGroup.userData.character);
    figureGroup.add(c);
    figureGroup.userData.character = c;
    for (const p of figureGroup.userData.placeholder) { p.material.visible = false; p.castShadow = false; } // still hit by rays
  }, e => { console.error(e); failed(); });
  return look;
}
export const myLoadout = readSavedLoadout();
dressActor(me, myLoadout);
dressActor(foe, { char: 0, outfit: 0, weapon: 0 }, { extraTint: state.online === null ? '#ff8a7a' : null });
if (state.online !== null) foe.visible = false;

export const bot = makeBot();
export const foeBody = newPlayer(...SPOTS[0].hide);      // on the first roof; mirrored onto the second
export function fitHitbox(who, h) {                      // hit boxes shrink when crouching
  const k = h / STAND, { head, body } = who.userData;
  head.position.y = 1.56 * k; body.position.y = .7 * k; body.scale.y = k;
}
export const eyeOf = (pos, h) => new THREE.Vector3(pos.x, pos.y + h - .15, pos.z);
