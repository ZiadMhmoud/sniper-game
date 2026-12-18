// الدم: النقط الطايرة، الجرح اللي بيلزق في العضمة، والبقع على الأرض
import * as THREE from 'three';
import { ROOF, ROOF_GAP, STREET_Y } from '../world/map.js';
import { scene } from './renderer.js';
import { foe } from './actors.js';

// ---------- blood (light, as in the PRD) ----------
export const drops = [], stains = [];
const dropGeo = new THREE.SphereGeometry(.022, 5, 4), bloodMat = new THREE.MeshBasicMaterial({ color: 0x7a0606 });
const stainGeo = new THREE.CircleGeometry(1, 12);
export function spray(point, dir, count) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(dropGeo, bloodMat);
    m.position.copy(point);
    const v = dir.clone().multiplyScalar(1 + Math.random() * 3).add(new THREE.Vector3((Math.random() - .5) * 2.5, Math.random() * 2.5, (Math.random() - .5) * 2.5));
    scene.add(m); drops.push({ m, v });
  }
}
export function bleed(point, dir, part) {
  spray(point, dir, part === 'head' ? 24 : 14);
  // wound stuck to the nearest bone, so it moves with the body
  const character = foe.userData.character;
  if (character) {
    const b = character.userData.bones;
    const bone = part === 'head' ? b.Head : [b.Spine2, b.Spine1, b.Spine, b.Hips].filter(Boolean)
      .reduce((best, x) => x.getWorldPosition(new THREE.Vector3()).distanceTo(point) < best.getWorldPosition(new THREE.Vector3()).distanceTo(point) ? x : best);
    const wound = new THREE.Mesh(new THREE.SphereGeometry(.055, 7, 5), bloodMat);
    wound.position.copy(point).addScaledVector(dir, part === 'head' ? .04 : .12);
    wound.scale.set(1, 1.3, .6);
    scene.add(wound); bone.attach(wound); wound.userData.wound = true; stains.push(wound);
    character.userData.flinch(part === 'head' ? 1 : .7);
  }
}
export function stain(x, z, size, y = 0, list = stains) {
  const m = new THREE.Mesh(stainGeo, bloodMat);
  m.rotation.x = -Math.PI / 2; m.position.set(x, y + .01 + Math.random() * .004, z); m.scale.setScalar(size);
  scene.add(m); list.push(m);
  if (list.length > 80) list.shift().removeFromParent();
}

export function updateDrops(dt) {
  for (let i = drops.length - 1; i >= 0; i--) {
    const { m, v } = drops[i];
    v.y -= 9 * dt; m.position.addScaledVector(v, dt);
    const onRoof = Math.abs(m.position.x) < ROOF.x && Math.abs(m.position.z - ROOF_GAP) < ROOF.z;
    if (m.position.y <= (onRoof ? 0 : STREET_Y)) { if (onRoof && Math.random() < .5) stain(m.position.x, m.position.z, .03 + Math.random() * .08); }
    else continue;
    scene.remove(m); drops.splice(i, 1);
  }
}
