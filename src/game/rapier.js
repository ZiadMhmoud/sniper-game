import { DECKS } from './physics.js';

let RAPIER = null;
let world = null;
let staticColliders = new Map();
let ready = false;

export const rapierReady = () => ready;

export async function initRapier() {
  if (world) return world;
  if (!RAPIER) {
    RAPIER = (await import('@dimforge/rapier3d-compat')).default;
  }
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  ready = true;
  syncRapierFloors();
  return world;
}

function boxKey(box) {
  return box.min.join(',') + ':' + box.max.join(',');
}

function syncRapierFloors() {
  if (!world || staticColliders.has('__decks')) return;
  for (const deck of DECKS) {
    const width = deck.x1 - deck.x0;
    const depth = deck.z1 - deck.z0;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, .05, depth / 2)
      .setTranslation((deck.x0 + deck.x1) / 2, -.05, (deck.z0 + deck.z1) / 2), body);
  }
  staticColliders.set('__decks', true);
}

export function syncRapierBoxes(boxes) {
  if (!world) return;
  syncRapierFloors();
  const live = new Set();
  for (const box of boxes) {
    const key = boxKey(box);
    live.add(key);
    if (staticColliders.has(key)) continue;
    const cx = (box.min[0] + box.max[0]) / 2;
    const cy = (box.min[1] + box.max[1]) / 2;
    const cz = (box.min[2] + box.max[2]) / 2;
    const hx = (box.max[0] - box.min[0]) / 2;
    const hy = (box.max[1] - box.min[1]) / 2;
    const hz = (box.max[2] - box.min[2]) / 2;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
    staticColliders.set(key, { body, collider });
  }
  for (const [key, entry] of staticColliders) {
    if (key === '__decks' || live.has(key)) continue;
    world.removeCollider(entry.collider, true);
    world.removeRigidBody(entry.body);
    staticColliders.delete(key);
  }
}

export function createRapierObject(kind, position, velocity) {
  if (!world) return null;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(position.x, position.y, position.z)
    .setLinvel(velocity.x, velocity.y, velocity.z)
    .setLinearDamping(.18)
    .setAngularDamping(.25));
  const collider = kind === 'grenade'
    ? RAPIER.ColliderDesc.ball(.09)
    : RAPIER.ColliderDesc.cuboid(kind === 'brick' ? .12 : .04, kind === 'brick' ? .04 : .12, kind === 'brick' ? .06 : .04);
  collider.setRestitution(kind === 'brick' ? .25 : .45).setFriction(.55);
  world.createCollider(collider, body);
  return body;
}

export function stepRapier(dt) {
  if (!world) return;
  world.timestep = Math.min(dt, .05);
  world.step();
}

export function removeRapierObject(body) {
  if (world && body) world.removeRigidBody(body);
}
