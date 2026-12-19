// كل اللي بيحصل في العالم حوالين الضرب: الطيارات، التكسير، الإزاز، الفوارغ، الناس في الشارع، أثر الطلقة، وأصوات الطلقة
import * as THREE from 'three';
import { makePlanes } from '../actors/planes.js';
import { makeBirds } from '../actors/birds.js';
import { makePeople } from '../actors/people.js';
import { makeDestruction } from '../effects/destruction.js';
import { makeHitFx } from '../effects/hitfx.js';
import { makeTracers } from '../effects/tracer.js';
import { makeScars } from '../effects/scars.js';
import * as sfx from '../effects/sfx.js';
import { ROOF_GAP, STREET_Y, ROOM } from '../world/map.js';
import { boxes, onDeck } from './physics.js';
import { scene, ray } from './renderer.js';
import { solidForBullets, breakable, neighbours } from './level.js';
import { player, foe } from './actors.js';
import { state } from './state.js';

export const tracers = makeTracers(scene);
function support(x, y, z) {
  const hit = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0), 0, 80).intersectObjects(solidForBullets, false)[0];
  return Math.max(hit ? hit.point.y : STREET_Y, destruction.topAt(x, z));
}
// planes: shoot one and it comes down on the other player (and the bot does the same to you). Offline only
export const planes = makePlanes(scene, {
  active: () => state.online === null && state.fighting,
  hooks: {
    // where a falling plane meets the roofs, walls and cover, and what is under a point
    collide(from, to) {
      const d = to.clone().sub(from), length = d.length(), caster = new THREE.Raycaster(from, d.divideScalar(length), 0, length);
      const hit = caster.intersectObjects(solidForBullets, false)[0], house = destruction.hitBuilding(from, to);
      if (house && (!hit || house.d < hit.distance)) return house;
      return hit && { point: hit.point, normal: hit.face.normal.clone().transformDirection(hit.object.matrixWorld) };
    },
    support,
    spawn: () => sfx.flyby(),
    fall: plane => sfx.fall(3),
    warn: plane => { if (plane.landing.distanceTo(player.pos) < 22) state.message = 'طيارة بتقع قريب منك! اجري بره الدايرة الحمرا'; },
    boom(at, radius) {
      sfx.boom(); state.shake = 1; destruction.blast(at, radius);
      if (state.hp > 0 && foe.visible && foe.position.distanceTo(at) < radius) { state.hp = 0; state.dead = 0; state.myScore++; state.message = 'الطيارة وقعت على الخصم!'; }
      if (state.myDead < 0 && player.pos.distanceTo(at) < radius) { state.myHp = 0; state.myDead = 0; state.foeScore++; state.scoped = false; state.message = 'الطيارة وقعت عليك!'; }
    },
  },
});
export const birds = makeBirds(scene, { hooks: { support, puff: planes.puff } });
export const destruction = makeDestruction(scene, { solid: solidForBullets, boxes, puff: planes.puff, enabled: () => state.online === null, sound: sfx.hit,
  floor: (x, z) => onDeck(x, z, 0) ? 0 : STREET_Y });
destruction.setNeighbours(neighbours);
export const fx = makeHitFx(scene, { sound: sfx.hit, floor: (x, z) => onDeck(x, z, 0) ? 0 : STREET_Y });   // glass shards and ejected brass
// the room's window (one per roof) gets a pane of glass
for (const [roofZ, flip] of [[0, 1], [ROOF_GAP, -1]]) {
  const { x, z, d, t, window: w } = ROOM;
  fx.pane((x + w.u) * flip, w.sill + w.high / 2, roofZ + (z + d / 2 - t / 2) * flip, w.wide, w.high);
}
// a window pane breaks and lets the bullet through: cast again without it
export function castShot(objects) {
  for (;;) {
    const hit = ray.intersectObjects(objects, false)[0];
    if (!hit?.object.userData.glass) return hit;
    fx.shatter(hit.object, hit.point, ray.ray.direction);
    objects = objects.filter(o => o !== hit.object);
  }
}
// bolt stroke on somebody's rifle; an empty case pops out at the back of it
export const work = (character) => { const rifle = character?.userData.rifle; rifle?.userData.cycle?.(() => fx.eject(rifle)); };
for (const [c, e] of breakable) destruction.register(e.meshes, e.extras, e.hp, c.look === 'tank' ? 'metal' : 'stone');
export const people = makePeople(scene, { mid: ROOF_GAP / 2, y: STREET_Y });
export const scars = makeScars(scene);   // the opponent's misses stay until you die
export function puff(point, color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(.1, 6, 4), new THREE.MeshBasicMaterial({ color }));
  m.position.copy(point); scene.add(m);
  setTimeout(() => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }, 600);
}
let audio;
export function whizz() {                            // a bullet cracking past
  audio ??= new AudioContext();
  const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(2400, now); osc.frequency.exponentialRampToValueAtTime(300, now + .22);
  gain.gain.setValueAtTime(.12, now); gain.gain.exponentialRampToValueAtTime(.001, now + .25);
  osc.connect(gain).connect(audio.destination); osc.start(now); osc.stop(now + .25);
}
export const bang = (volume = 1) => sfx.gun(volume, volume < .9);     // a quieter shot is somebody else's, far away
