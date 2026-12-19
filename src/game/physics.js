// حركة اللاعب والخصم: صناديق تصادم، أسطح مسموح الوقوف عليها، الكوبري، الجاذبية، النط والقفز فوق الحواجز
import * as THREE from 'three';
import { ROOF, BRIDGE, PERCH, BRIDGE2, ANNEX } from '../world/map.js';

// ---------- physics (player = box, world = boxes; no engine) ----------
export const R = .42, WALL = .2, STAND = 1.7, CROUCH = .8;
const GRAVITY = 20, JUMP = 6;
const JUMP_HEIGHT = JUMP * JUMP / (2 * GRAVITY);                 // what a plain jump can get onto
const VAULT_TIME = .65, VAULT_LOW = .35, VAULT_HIGH = 1.45;      // seconds; how high the cover you can get over may be
export const boxes = [];                      // {min:[x,y,z], max:[x,y,z]}

const hits = (pos, h) => boxes.find(b =>
  pos.x + R > b.min[0] && pos.x - R < b.max[0] &&
  pos.y + h > b.min[1] && pos.y     < b.max[1] &&
  pos.z + R > b.min[2] && pos.z - R < b.max[2]);

// where a body may stand: the roof, a bridge on each side of it, and the neighbour's roof at the end of each
const rect = (x0, x1, z0, z1) => ({ x0, x1, z0, z1 });
export const DECKS = [
  rect(-ROOF.x + WALL + R, ROOF.x - WALL - R, -ROOF.z + WALL + R, ROOF.z - WALL - R),
  rect(PERCH.x1 - WALL - R - .6, -ROOF.x + WALL + R + .6, BRIDGE.z - BRIDGE.half, BRIDGE.z + BRIDGE.half),
  rect(PERCH.x0 + WALL + R, PERCH.x1 - WALL - R, PERCH.z0 + WALL + R, PERCH.z1 - WALL - R),
  // wider aprons at both ends of the bridge, so you slide into it instead of hunting for the gap
  rect(-ROOF.x - .5, -ROOF.x + WALL + R + .6, BRIDGE.z - (BRIDGE.door - R), BRIDGE.z + (BRIDGE.door - R)),
  rect(PERCH.x1 - WALL - R - .6, PERCH.x1 + .5, BRIDGE.z - (BRIDGE.door - R), BRIDGE.z + (BRIDGE.door - R)),
  // the same on the right: the footbridge, its roof and both aprons
  rect(ROOF.x - WALL - R - .6, ANNEX.x0 + WALL + R + .6, BRIDGE2.z - BRIDGE2.half, BRIDGE2.z + BRIDGE2.half),
  rect(ANNEX.x0 + WALL + R, ANNEX.x1 - WALL - R, ANNEX.z0 + WALL + R, ANNEX.z1 - WALL - R),
  rect(ROOF.x - WALL - R - .6, ROOF.x + .5, BRIDGE2.z - (BRIDGE2.door - R), BRIDGE2.z + (BRIDGE2.door - R)),
  rect(ANNEX.x0 - .5, ANNEX.x0 + WALL + R + .6, BRIDGE2.z - (BRIDGE2.door - R), BRIDGE2.z + (BRIDGE2.door - R)),
];
function keepOnDeck(pos) {                        // outside every deck: move to the nearest point of the nearest one
  let best, nearest = Infinity;
  for (const r of DECKS) {
    const x = THREE.MathUtils.clamp(pos.x, r.x0, r.x1), z = THREE.MathUtils.clamp(pos.z, r.z0, r.z1), d = (x - pos.x) ** 2 + (z - pos.z) ** 2;
    if (!d) return;
    if (d < nearest) { nearest = d; best = [x, z]; }
  }
  [pos.x, pos.z] = best;
}
export const onDeck = (x, z, margin) => DECKS.some(r => x >= r.x0 - (R - margin) && x <= r.x1 + (R - margin) && z >= r.z0 - (R - margin) && z <= r.z1 + (R - margin));
// the rope bridge slopes up to the neighbour's roof. sag = [[x, y]...] read off the model once it has loaded
let sag = null;
export const setSag = samples => { sag = samples; };
export function floorAt(pos) {
  if (pos.x <= PERCH.x1) return PERCH.y;
  if (pos.x >= -ROOF.x + WALL) return 0;
  if (!sag) return PERCH.y * THREE.MathUtils.clamp((-ROOF.x + WALL - pos.x) / (-ROOF.x + WALL - PERCH.x1), 0, 1);
  let i = sag.findIndex(([x]) => x >= pos.x);
  if (i < 0) return sag.at(-1)[1];
  if (i === 0) return sag[0][1];
  const [x0, y0] = sag[i - 1], [x1, y1] = sag[i];
  return y0 + (y1 - y0) * (pos.x - x0) / (x1 - x0);
}
// cover right ahead that can be vaulted, and where you come down behind it; null when there is none
function vaultPlan(p, x, z) {
  const len = Math.hypot(x, z);
  if (!len) return null;
  const ahead = s => new THREE.Vector3(p.pos.x + x / len * s, p.pos.y, p.pos.z + z / len * s);
  let s = .1, box = null;
  while (s <= .8 && !(box = hits(ahead(s), p.h))) s += .1;
  const rise = box && box.max[1] - p.pos.y;
  if (!box || rise < VAULT_LOW || rise > VAULT_HIGH) return null;
  for (; s <= 3; s += .1) {
    const to = ahead(s);
    if (hits(to.clone().setY(box.max[1] + .02), CROUCH)) return null;     // something taller stands on the way
    if (!onDeck(to.x, to.z, R)) return null;                             // never over the edge of the roof
    to.y = floorAt(to);
    if (to.y <= p.pos.y + .1 && !hits(to, STAND)) return { from: p.pos.clone(), to, top: box.max[1], rise, t: 0 };
  }
  return null;
}
export const vaultProgress = p => p.vault ? Math.min(1, p.vault.t / VAULT_TIME) : null;
// the vault is a set path: up over the top and down behind, no steering on the way
function glide(p, dt) {
  const v = p.vault;
  v.t += dt;
  const k = vaultProgress(p);
  p.pos.lerpVectors(v.from, v.to, k);
  p.pos.y += (v.top - .3 - p.pos.y) * Math.min(1, Math.sin(Math.PI * k) * 1.7);
  p.vy = 0; p.grounded = false;
  if (k === 1) { p.pos.copy(v.to); p.grounded = true; p.vault = null; }
}
export function step(p, input, dt) {
  if (p.vault) return glide(p, dt);
  if (input.jump && p.grounded && p.h === STAND && !input.crouch && !input.slow) {
    const plan = vaultPlan(p, input.x, input.z);
    // low cover is still climbed by walking into the jump; running at it goes over
    if (plan && (input.run || plan.rise > JUMP_HEIGHT)) { p.vault = plan; return glide(p, dt); }
  }
  // stand up only if there is room
  if (input.crouch) p.h = CROUCH; else if (!hits(p.pos, STAND)) p.h = STAND;
  const speed = (p.h === CROUCH ? 2 : input.run ? 6 : 4) * (input.slow ? .25 : 1);   // slow: looking through the scope
  const len = Math.hypot(input.x, input.z) || 1;
  const move = [input.x / len * speed * dt, input.z / len * speed * dt];
  // one axis at a time, so the player slides along cover instead of sticking
  for (const [axis, i, d] of [['x', 0, move[0]], ['z', 2, move[1]]]) {
    p.pos[axis] += d;
    const b = d && hits(p.pos, p.h);
    if (b) p.pos[axis] = d > 0 ? b.min[i] - R : b.max[i] + R;
  }
  keepOnDeck(p.pos);

  if (input.jump && p.grounded) p.vy = JUMP;
  p.vy -= GRAVITY * dt;
  p.pos.y += p.vy * dt;
  p.grounded = false;
  const b = hits(p.pos, p.h);
  if (b) {
    if (p.vy < 0) { p.pos.y = b.max[1]; p.grounded = true; } else p.pos.y = b.min[1] - p.h;
    p.vy = 0;
  }
  const floor = floorAt(p.pos);
  if (p.pos.y <= floor + (p.vy <= 0 ? .12 : 0)) { p.pos.y = floor; p.vy = 0; p.grounded = true; }   // a little slack keeps you glued going down the slope
}
export const newPlayer = (x, z) => ({ pos: new THREE.Vector3(x, 0, z), vy: 0, h: STAND, grounded: true });
