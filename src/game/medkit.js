// شنطة الإسعاف على السطح: تمشي عندها وإنت متصاب فترجع صحتك 100، وبترجع تاني بعد شوية
import * as THREE from 'three';
import { gltfLoader } from '../world/gltf.js';
import * as sfx from '../effects/sfx.js';
import { ROOF_GAP } from '../world/map.js';
import { scene } from './renderer.js';
import { player } from './actors.js';
import { state, failed } from './state.js';

export const SPOT = { x: -4.5, z: -3.4 };    // at the back of my roof; the opponent's is its mirror
export const BACK_IN = 30;                   // seconds until a used one is back
const REACH = .9, SIZE = .7;                 // metres

function kit(x, z) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.5, .58, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x4fd06a, transparent: true, opacity: .6, depthWrite: false }));
  ring.position.y = .02;
  group.add(ring);
  scene.add(group);
  return { group, away: 0 };
}
export const mine = kit(SPOT.x, SPOT.z), theirs = kit(-SPOT.x, ROOF_GAP - SPOT.z);

gltfLoader().loadAsync('assets/medkit/scene.glb').then(({ scene: model }) => {
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  model.scale.multiplyScalar(SIZE / Math.max(size.x, size.y, size.z));
  const box = new THREE.Box3().setFromObject(model), middle = box.getCenter(new THREE.Vector3());
  model.position.set(-middle.x, -box.min.y, -middle.z);
  model.traverse(o => o.castShadow = o.receiveShadow = true);
  for (const { group } of [mine, theirs]) group.add(model.clone());
  mine.group.rotation.y = -Math.PI / 2; theirs.group.rotation.y = Math.PI / 2;   // the green cross faces the roof
}, failed);

function take(used) { used.away = BACK_IN; used.group.visible = false; }
export function resetMedkits() { for (const k of [mine, theirs]) { k.away = 0; k.group.visible = true; } }
// online: the opponent used theirs
export function peerHealed() { if (state.hp > 0) state.hp = 100; take(theirs); }

export function updateMedkits(dt) {
  for (const k of [mine, theirs]) if (!k.group.visible && (k.away -= dt) <= 0) k.group.visible = true;
  if (!mine.group.visible || state.myDead >= 0 || state.myHp >= 100 || player.pos.y > 1) return;
  if (Math.hypot(player.pos.x - SPOT.x, player.pos.z - SPOT.z) > REACH) return;
  state.myHp = 100; take(mine);
  state.message = 'صحتك رجعت 100'; sfx.hit('soft');
  state.net?.send('heal');
}
