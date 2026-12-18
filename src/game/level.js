// بناء أرض اللعب من map.js: السطحين والسواتر وأوضة السلم وسطح الجيران. كل صندوق ممكن يوقف الحركة أو الرصاص
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROOF, ROOF_GAP, STREET_Y, COVER, SCENERY, BRIDGE, PERCH, ROOM } from '../world/map.js';
import { egypt } from '../world/egypt.js';
import { city } from '../world/city.js';
import { grove } from '../world/palms.js';
import { dress as dressProp, roomTrim } from '../world/props.js';
import { boxes, WALL } from './physics.js';
import { scene } from './renderer.js';
import { failed } from './state.js';
import './bridge.js';

function block(x, y, z, w, h, d, color, solid, wood) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true;
  m.userData.color = color;
  scene.add(m);
  if (!wood) solidForBullets.push(m);
  if (solid) boxes.push(m.userData.box = { min: [x - w / 2, y, z - d / 2], max: [x + w / 2, y + h, z + d / 2] });
  return m;
}

export const solidForBullets = [];          // everything except wood stops a bullet
// models are decoration only: collision and bullets use the boxes, so a missing file breaks nothing
const loader = new GLTFLoader(), cache = {};
async function model(name) {
  cache[name] ??= loader.loadAsync(`assets/retro-town/models/${name}.glb`);
  const m = (await cache[name]).scene.clone();
  m.traverse(o => o.castShadow = o.receiveShadow = true);
  scene.add(m);
  return m;
}
function fit(name, x, z, w, h, d, placeholder, y = 0) {      // stretch a model to fill a cover box
  model(name).then(m => {
    const bounds = new THREE.Box3().setFromObject(m), size = bounds.getSize(new THREE.Vector3()), c = bounds.getCenter(new THREE.Vector3());
    m.scale.set(w / size.x, h / size.y, d / size.z);
    m.position.set(x - c.x * m.scale.x, y - bounds.min.y * m.scale.y, z - c.z * m.scale.z);
    placeholder.visible = false;
  }, failed);
}
export const breakable = new Map();           // cover -> its mesh on each roof, so both break together
for (const roofZ of [0, ROOF_GAP]) {      // second roof mirrors the first
  const flip = roofZ ? -1 : 1;
  block(0, STREET_Y, roofZ, ROOF.x * 2, -STREET_Y - .02, ROOF.z * 2, 0x9c5a44).visible = false; // stops bullets
  dressProp(scene, block(0, -.03, roofZ, ROOF.x * 2, .02, ROOF.z * 2, 0xcbb48f), 'deck');
  for (const s of [-1, 1]) {
    dressProp(scene, block(0, 0, roofZ + s * (ROOF.z - WALL / 2), ROOF.x * 2, .9, WALL, 0xbfa27d), 'parapet');
    const side = (a, b) => dressProp(scene, block(s * (ROOF.x - WALL / 2), 0, (a + b) / 2, WALL, .9, b - a, 0xbfa27d), 'parapet');
    if (s === -flip) { const door = roofZ + flip * BRIDGE.z; side(roofZ - ROOF.z, door - BRIDGE.door); side(door + BRIDGE.door, roofZ + ROOF.z); }   // the bridge door
    else side(roofZ - ROOF.z, roofZ + ROOF.z);
  }
  for (const c of COVER) {
    const x = c.x * flip, z = roofZ + c.z * flip;
    const mesh = block(x, c.y ?? 0, z, c.w, c.h, c.d, c.color ?? 0x8a5a30, !roofZ, c.wood);
    const trim = c.look && dressProp(scene, mesh, c.look, c, x, z, flip);
    if (c.look && !c.wood && !c.y) { const e = breakable.get(c) ?? breakable.set(c, { meshes: [], extras: [], hp: { wall: 3, store: 4, tank: 3 }[c.look] ?? 5 }).get(c); e.meshes.push(mesh); e.extras.push(trim); }
    if (c.model) fit(c.model, x, z, c.w, c.h, c.d, mesh, c.y);
  }
  // the room: walls with a doorway (back) and a small window (front), a ceiling, trim and a few things inside
  const { x: rx, z: rz, w: rw, d: rd, h: rh, t, ceiling, door, window: win } = ROOM, X = u => (rx + u) * flip, Z = v => roofZ + (rz + v) * flip;
  const piece = (u0, u1, v0, v1, y0, y1) => y1 > y0 + .001 && u1 > u0 + .001 && v1 > v0 + .001 && dressProp(scene, block(X((u0 + u1) / 2), y0, Z((v0 + v1) / 2), u1 - u0, y1 - y0, v1 - v0, 0xcdb08a, true), 'room');
  const hw = rw / 2, hd = rd / 2, top = rh - ceiling;
  const du0 = door.u - door.wide / 2, du1 = door.u + door.wide / 2, wu0 = win.u - win.wide / 2, wu1 = win.u + win.wide / 2;
  piece(-hw, hw, -hd, -hd + t, door.high, top);                                // over the door
  piece(-hw, du0, -hd, -hd + t, 0, door.high); piece(du1, hw, -hd, -hd + t, 0, door.high);
  piece(-hw, hw, hd - t, hd, 0, win.sill); piece(-hw, hw, hd - t, hd, win.sill + win.high, top);   // under and over the window
  piece(-hw, wu0, hd - t, hd, win.sill, win.sill + win.high); piece(wu1, hw, hd - t, hd, win.sill, win.sill + win.high);
  piece(-hw, -hw + t, -hd + t, hd - t, 0, top); piece(hw - t, hw, -hd + t, hd - t, 0, top);        // the two sides
  dressProp(scene, block(X(0), top, Z(0), rw + .2, ceiling, rd + .2, 0xcdb08a, true), 'room');      // ceiling slab
  roomTrim(scene, ROOM, rx * flip, roofZ + rz * flip, flip);
  const none = { visible: true };
  fit('oil_drum', X(1.05), Z(-.8), .5, .85, .5, none); fit('folding_chair', X(.2), Z(.55), .5, .85, .5, none);
  fit('fire_extinguisher', X(.55), Z(-hd + t + .1), .16, .5, .16, none);
}
// the neighbour's roof: same deck and parapets as ours, but a doorway on the bridge side
for (const [roofZ, flip] of [[0, 1], [ROOF_GAP, -1]]) {
  const { x0, x1, z0, z1, y } = PERCH, X = x => flip * x, Z = z => roofZ + flip * z;
  dressProp(scene, block(X((x0 + x1) / 2), y - .03, Z((z0 + z1) / 2), x1 - x0, .02, z1 - z0, 0xcbb48f), 'deck');
  const wall = (cx, cz, w, d) => dressProp(scene, block(X(cx), y, Z(cz), w, .9, d, 0xbfa27d), 'parapet');
  wall((x0 + x1) / 2, z0 + WALL / 2, x1 - x0, WALL); wall((x0 + x1) / 2, z1 - WALL / 2, x1 - x0, WALL); wall(x0 + WALL / 2, (z0 + z1) / 2, WALL, z1 - z0);
  const lo = BRIDGE.z - BRIDGE.door, hi = BRIDGE.z + BRIDGE.door;
  wall(x1 - WALL / 2, (z0 + lo) / 2, WALL, lo - z0); wall(x1 - WALL / 2, (hi + z1) / 2, WALL, z1 - hi);
}
export const { neighbours } = egypt(scene, { ROOF, ROOF_GAP, STREET_Y }); // buildings, street and skyline: looks only
export const traffic = city(scene, { ROOF_GAP, STREET_Y });
grove(scene, SCENERY.map(o => [o.x, STREET_Y, o.z, 9]));
