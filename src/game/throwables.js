// القنبلة والطوبة والمولوتوف: الطيران والارتداد والانفجار والنار، وخط التنشين
// اللي بيرمي هو اللي بيحسب الضرر ويبعته؛ رمية اللاعب التاني عندنا شكل بس
import * as THREE from 'three';
import * as sfx from '../effects/sfx.js';
import { ROOF_GAP, STREET_Y } from '../world/map.js';
import { boxes, onDeck, floorAt } from './physics.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me, foe, foeBody, bot, eyeOf } from './actors.js';
import { planes, destruction, fx, people } from './effects.js';
import { hurtFoe, hurtMe } from './combat.js';
import { current, locked } from './arsenal.js';
import { state } from './state.js';
import { createRapierObject, removeRapierObject } from './rapier.js';

const GRAVITY = 9.8, SPEED = 21, FUSE = 2.5, BURN = 5, FIRE = 1.8;
const flip = v => new THREE.Vector3(-v.x, v.y, ROOF_GAP - v.z);      // the far roof is roof 1, mirrored
const flying = [], fires = [];

function floorY(x, z) {
  if (z > ROOF_GAP / 2) { x = -x; z = ROOF_GAP - z; }
  return onDeck(x, z, 0) ? floorAt({ x, z }) : STREET_Y;
}
// the first thing between two points: walls (bullet meshes), cover including wood (physics boxes), or the floor
function firstSolid(from, to) {
  const way = to.clone().sub(from), length = way.length();
  if (!length) return null;
  ray.set(from, way.divideScalar(length)); ray.far = length;
  const wall = ray.intersectObjects(solidForBullets, false)[0];
  ray.far = Infinity;
  let best = wall && { d: wall.distance, point: wall.point, normal: wall.face.normal.clone().transformDirection(wall.object.matrixWorld), mesh: wall.object };
  const far = from.z > ROOF_GAP / 2, a = far ? flip(from) : from, b = far ? flip(to) : to;
  const local = new THREE.Ray(a, b.clone().sub(a).normalize()), box = new THREE.Box3();
  for (const solid of boxes) {
    box.min.fromArray(solid.min); box.max.fromArray(solid.max);
    const at = local.intersectBox(box, new THREE.Vector3()), d = at?.distanceTo(a);
    if (!at || box.containsPoint(a) || d > length || (best && d >= best.d)) continue;
    const out = at.clone().sub(box.getCenter(new THREE.Vector3())), half = box.getSize(new THREE.Vector3()).multiplyScalar(.5);
    const k = [Math.abs(out.x) / half.x, Math.abs(out.y) / half.y, Math.abs(out.z) / half.z], axis = k.indexOf(Math.max(...k));
    const normal = new THREE.Vector3().setComponent(axis, Math.sign(out.getComponent(axis)));
    if (far) { normal.x *= -1; normal.z *= -1; }
    best = { d, point: far ? flip(at) : at, normal };
  }
  let floor = floorY(to.x, to.z);
  if (from.y < floor - .05) floor = STREET_Y;       // already below that roof: no jumping back up onto it
  if (!best && to.y < floor) best = { d: length, point: to.clone().setY(floor), normal: new THREE.Vector3(0, 1, 0) };
  return best;
}

const material = color => new THREE.MeshLambertMaterial({ color });
const SHAPES = {
  grenade: () => new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), material(0x3d5229)),
  brick: () => new THREE.Mesh(new THREE.BoxGeometry(.24, .08, .12), material(0xa8502f)),
  molotov: () => {
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(.04, .07, .24, 8), material(0x4f7d4a));
    const rag = new THREE.Mesh(new THREE.SphereGeometry(.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffa030 }));
    rag.position.y = .15; bottle.add(rag);
    return bottle;
  },
};
export function toss(kind, from, vel, mine = true) {
  const mesh = SHAPES[kind](); mesh.position.copy(from); scene.add(mesh);
  const body = createRapierObject(kind, from, vel);
  flying.push({ kind, mesh, body, vel: vel.clone(), age: 0, mine, spent: false });
}
const drop = item => { removeRapierObject(item.body); scene.remove(item.mesh); item.mesh.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); };

// ---- damage (only for your own throws)
const chestOf = () => eyeOf(player.pos, player.h).add(new THREE.Vector3(0, -.45, 0));
const foeChest = () => eyeOf(foe.position, foeBody.h).add(new THREE.Vector3(0, -.45, 0));
function damageFoe(amount) {
  if (!hurtFoe(amount)) return;
  state.net?.send('damage', { amount });
  state.message = state.hp > 0 ? 'صبته!' : 'وقع!';
}
function damageMe(amount) {
  if (state.myDead >= 0) return;
  hurtMe(amount, state.myHp > amount ? 'اتصبت من رميتك!' : 'رميتك وقعتك! هترجع بعد ثواني');
  state.net?.send('damage', { amount, self: true });
}
function explode(item) {
  const at = item.mesh.position.clone(), away = at.distanceTo(player.pos);
  sfx.boom(THREE.MathUtils.clamp(1 - away / 60, .25, 1));
  state.shake = Math.max(state.shake, THREE.MathUtils.clamp(1 - away / 14, 0, 1));
  for (let i = 0; i < 14; i++) planes.puff(at.clone().add(new THREE.Vector3(Math.random() - .5, Math.random() * .6, Math.random() - .5)), {
    color: i < 6 ? 0xffa23a : 0x5c5248, from: .4, to: i < 6 ? 2.6 : 3.8, life: i < 6 ? .45 : 1.6, opacity: .8,
    vel: new THREE.Vector3(Math.random() - .5, Math.random(), Math.random() - .5).multiplyScalar(4),
  });
  if (!item.mine) return;
  destruction.blast(at, 3, false);                   // cover breaks; buildings are for planes
  const from = at.clone().setY(at.y + .3);
  const hurt = chest => { const d = from.distanceTo(chest); return d > 4.5 || firstSolid(from, chest) ? 0 : d < 2.2 ? 100 : 50; };
  if (foe.visible) { const n = hurt(foeChest()); if (n) damageFoe(n); else if (state.online === null && from.distanceTo(foeChest()) < 8) bot.scare(false); }
  const mine = hurt(chestOf()); if (mine) damageMe(mine);
  for (const p of people.list) if (!p.dead && p.root.position.distanceTo(at) < 4) people.kill(p);
}
function ignite(point, mine) {
  const ground = firstSolid(point.clone().setY(point.y + .3), point.clone().setY(point.y - 40))?.point ?? point;   // off a wall it runs down
  const group = new THREE.Group(); group.position.copy(ground); scene.add(group);
  const flame = new THREE.ConeGeometry(.22, .8, 6);
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(flame, new THREE.MeshBasicMaterial({ color: [0xff5a10, 0xff9a20, 0xffd25a][i % 3], transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false }));
    const angle = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * FIRE * .85;
    m.position.set(Math.cos(angle) * r, .35, Math.sin(angle) * r);
    group.add(m);
  }
  fires.push({ mesh: group, left: BURN, tick: 0, mine });
  sfx.hit('glass', { volume: .8 }); sfx.hit('soft', { volume: 1, rate: .45, wet: .5 });
}
function burn(fire, dt) {
  fire.left -= dt;
  for (const m of fire.mesh.children) m.scale.set(1, (.6 + Math.random() * .8) * Math.min(1, fire.left), 1);
  if ((fire.tick -= dt) > 0) return;
  fire.tick = .5;
  if (!fire.mine) return;
  const at = fire.mesh.position;
  const inside = pos => Math.hypot(pos.x - at.x, pos.z - at.z) < FIRE && Math.abs(pos.y - at.y) < 1.2;
  if (foe.visible && inside(foe.position)) damageFoe(20);
  if (inside(player.pos)) damageMe(20);
  for (const p of people.list) if (!p.dead && inside(p.root.position)) people.kill(p);
}

// a brick or a bottle meeting the opponent on the way
function struck(from, to) {
  const way = to.clone().sub(from);
  ray.set(from, way.clone().normalize()); ray.far = way.length();
  const hit = ray.intersectObjects([foe.userData.head, foe.userData.body], false)[0];
  ray.far = Infinity;
  return hit;
}
function move(item, dt) {
  item.age += dt;
  if (item.kind === 'grenade' && item.age >= FUSE) { explode(item); return false; }
  if (item.age > 8) return false;
  if (item.resting) return true;
  if (item.body) {
    const position = item.body.translation();
    const velocity = item.body.linvel();
    const from = item.mesh.position.clone();
    item.mesh.position.set(position.x, position.y, position.z);
    item.vel.set(velocity.x, velocity.y, velocity.z);
    item.mesh.rotation.x += dt * 9;
    item.mesh.rotation.z += dt * 6;
    if (item.kind !== 'grenade' && !item.spent && item.mine && foe.visible && state.hp > 0) {
      const to = item.mesh.position.clone().add(item.vel.clone().multiplyScalar(dt));
      const hit = struck(from, to);
      if (hit) {
        if (item.kind === 'molotov') { ignite(hit.point, true); return false; }
        damageFoe(hit.object === foe.userData.head ? 50 : 25);
        item.spent = true; sfx.hit('punch');
        item.body.setLinvel(item.vel.x * -.15, item.vel.y * -.15, item.vel.z * -.15, true);
        return true;
      }
    }
    if (item.kind === 'molotov' && item.mesh.position.y < floorY(item.mesh.position.x, item.mesh.position.z) + .12) {
      ignite(item.mesh.position.clone(), item.mine);
      return false;
    }
    return true;
  }
  item.vel.y -= GRAVITY * dt;
  const from = item.mesh.position, to = from.clone().addScaledVector(item.vel, dt);
  if (item.kind !== 'grenade' && !item.spent && item.mine && foe.visible && state.hp > 0) {
    const hit = struck(from, to);
    if (hit) {
      if (item.kind === 'molotov') { ignite(hit.point, true); return false; }
      damageFoe(hit.object === foe.userData.head ? 50 : 25);
      item.spent = true; sfx.hit('punch'); item.vel.multiplyScalar(-.15);
      return true;
    }
  }
  const solid = firstSolid(from, to);
  if (!solid) { from.copy(to); item.mesh.rotation.x += dt * 9; item.mesh.rotation.z += dt * 6; return true; }
  if (solid.mesh?.userData.glass) { fx.shatter(solid.mesh, solid.point, item.vel.clone().normalize()); from.copy(to); return true; }
  if (item.kind === 'molotov') { ignite(solid.point, item.mine); return false; }
  from.copy(solid.point).addScaledVector(solid.normal, .08);
  if (item.kind === 'brick' && !item.spent) {
    item.spent = true; sfx.hit('stone');
    if (item.mine && solid.mesh) destruction.chip(solid.mesh, solid.point);
    if (item.mine && state.online === null && from.distanceTo(foeChest()) < 6) bot.scare(false);     // a noise next to it
  } else if (item.vel.length() > 2) sfx.hit('tin', { volume: .3 });
  item.vel.reflect(solid.normal).multiplyScalar(item.kind === 'brick' ? .25 : .45);
  if (item.vel.length() < 1.2 && solid.normal.y > .5) item.resting = true;
  return true;
}
export function updateThrows(dt) {
  for (let i = flying.length - 1; i >= 0; i--) if (!move(flying[i], dt)) drop(flying.splice(i, 1)[0]);
  for (let i = fires.length - 1; i >= 0; i--) { burn(fires[i], dt); if (fires[i].left <= 0) drop(fires.splice(i, 1)[0]); }
  aimLine();
}
export function clearThrows() { for (const item of [...flying.splice(0), ...fires.splice(0)]) drop(item); }

// ---- throwing
function launch() {
  const aim = camera.getWorldDirection(new THREE.Vector3());
  const from = eyeOf(player.pos, player.h).add(new THREE.Vector3(-aim.z, 0, aim.x).multiplyScalar(.25));   // from the right hand
  return { from, vel: aim.multiplyScalar(SPEED).add(new THREE.Vector3(0, 3, 0)) };
}
export function throwCurrent() {
  const item = current();
  if (item.kind === 'rifle' || state.cooldown > 0 || state.myDead >= 0) return false;
  if (locked(item)) { state.message = locked(item); return false; }
  if (!item.left) { state.message = 'خلصت ' + item.name; return false; }
  item.left--; state.cooldown = 1;
  const { from, vel } = launch();
  toss(item.kind, from, vel);
  sfx.hit('soft', { volume: .6, rate: 1.8 });
  state.net?.send('throw', { kind: item.kind, from: from.toArray(), vel: vel.toArray() });
  return true;
}
export const peerThrow = ({ kind, from, vel }) => toss(kind, flip(new THREE.Vector3(...from)), new THREE.Vector3(-vel[0], vel[1], -vel[2]), false);

// a dotted arc to where it would land
const STEPS = 36, dots = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(STEPS * 3), 3)),
  new THREE.PointsMaterial({ color: 0xffe2a0, size: .09, depthTest: false, transparent: true, opacity: .85 }));
dots.frustumCulled = false; dots.renderOrder = 5; scene.add(dots);
function aimLine() {
  dots.visible = current().kind !== 'rifle' && current().left > 0 && state.myDead < 0;
  if (!dots.visible) return;
  const { from, vel } = launch(), at = dots.geometry.attributes.position;
  let n = 0;
  for (const dt = .07; n < STEPS; n++) {
    vel.y -= GRAVITY * dt;
    const to = from.clone().addScaledVector(vel, dt), solid = firstSolid(from, to);
    from.copy(solid ? solid.point : to);
    at.setXYZ(n, from.x, from.y, from.z);
    if (solid) { n++; break; }
  }
  dots.geometry.setDrawRange(0, n); at.needsUpdate = true;
}
