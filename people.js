// المارة: شخصيات Mixamo بتلف على الرصيف، ولو اتقنصت بتفضل واقعة لحد جيم جديد
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const LOOKS = ['aj', 'remy', 'girl', 'prisoner'];
const PER_SIDE = 6, END = 52, NEAR = 4.6, FAR = 5.15, SPEED = 1.05, HEIGHT = 1.72, PAVEMENT = .035;

// a long thin loop on one pavement: up the inner line, turn, back down the outer one. Nobody overlaps or teleports
function loop(mid, side) {
  const length = 4 * END, turn = Math.PI * (FAR - NEAR) / 2, total = length + 2 * turn, r = (FAR - NEAR) / 2, centre = (FAR + NEAR) / 2;
  return { total, at(s, out) {
    s = THREE.MathUtils.euclideanModulo(s, total);
    let x, d, dx, dd;
    if (s < 2 * END) { x = -END + s; d = NEAR; dx = 1; dd = 0; }
    else if (s < 2 * END + turn) { const a = (s - 2 * END) / r; x = END + Math.sin(a) * r; d = centre - Math.cos(a) * r; dx = Math.cos(a); dd = Math.sin(a); }
    else if (s < length + turn) { x = END - (s - 2 * END - turn); d = FAR; dx = -1; dd = 0; }
    else { const a = (s - length - turn) / r; x = -END - Math.sin(a) * r; d = centre + Math.cos(a) * r; dx = -Math.cos(a); dd = -Math.sin(a); }
    out.x = x; out.z = mid + side * d;
    out.heading = Math.atan2(dx, side * dd);              // models face +Z
  } };
}

// Mixamo ships 4096px maps plus normal and gloss: far too much for someone seen across a street
function slim(source) {
  const done = new Map();
  const lighter = m => {
    if (!done.has(m)) {
      let map = null;
      if (m.map?.image) {
        const c = document.createElement('canvas'); c.width = c.height = Math.min(512, m.map.image.width);
        c.getContext('2d').drawImage(m.map.image, 0, 0, c.width, c.height);
        map = new THREE.CanvasTexture(c);
        map.colorSpace = THREE.SRGBColorSpace; map.wrapS = m.map.wrapS; map.wrapT = m.map.wrapT;
      }
      done.set(m, new THREE.MeshLambertMaterial({ map, color: map ? 0xffffff : m.color, alphaTest: m.transparent ? .5 : 0 }));
    }
    return done.get(m);
  };
  source.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(lighter) : lighter(o.material); });
  return source;
}

// keep the bone turns and the hips height only, resized to this body
function retarget(clip, hipsHeight, from, bones) {
  const tracks = [];
  for (const t of clip.tracks) {
    if (t.name.endsWith('.quaternion') && bones.has(t.name.split('.')[0])) tracks.push(t);   // not every body has every finger
    if (/Hips\.position$/.test(t.name)) {
      const values = t.values.slice(), scale = hipsHeight / from;
      for (let i = 0; i < values.length; i += 3) { values[i] = 0; values[i + 1] *= scale; values[i + 2] = 0; }
      tracks.push(new THREE.VectorKeyframeTrack(t.name, t.times, values));
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}
const longest = list => list.reduce((a, b) => b.duration > a.duration ? b : a);
const hipsTrack = clip => clip.tracks.find(t => /Hips\.position$/.test(t.name));

// the model is parsed before its pictures are decoded: wait for the manager before shrinking them
const loadLook = name => new Promise((done, fail) => {
  const manager = new THREE.LoadingManager();
  let model;
  manager.onLoad = () => model && done(slim(model));
  new FBXLoader(manager).load(`npc/${name}.fbx`, m => model = m, undefined, fail);
});

export function makePeople(scene, { mid, y }) {
  const loader = new FBXLoader();
  const walkFile = loader.loadAsync('npc/walk.fbx'), deathFile = loader.loadAsync('anim/pulled_from_seat.fbx');
  const models = Object.fromEntries(LOOKS.map(n => [n, loadLook(n)]));
  const proxy = new THREE.CapsuleGeometry(.28, 1.2, 4, 8), hidden = new THREE.MeshBasicMaterial({ visible: false });
  const list = [];

  for (let i = 0; i < PER_SIDE * 2; i++) {
    const side = i < PER_SIDE ? -1 : 1, path = loop(mid, side);
    const root = new THREE.Group(), hit = new THREE.Mesh(proxy, hidden);   // bullets test the capsule, shown or not
    hit.position.y = .9; root.add(hit); scene.add(root);
    const person = { root, hit, path, at: (i % PER_SIDE + (side > 0 ? .5 : 0)) * path.total / PER_SIDE, dead: false, mixer: null, stains: [] };
    hit.userData.person = person;
    list.push(person);
    const name = LOOKS[(i + (i / LOOKS.length | 0)) % LOOKS.length];
    Promise.all([models[name], walkFile, deathFile]).then(([source, walk, death]) => {
      const model = SkeletonUtils.clone(source);
      const box = new THREE.Box3().setFromObject(model);
      model.scale.multiplyScalar(HEIGHT / (box.max.y - box.min.y));
      let hips;
      const bones = new Set();
      model.traverse(o => {
        if (o.isBone) bones.add(o.name);
        if (o.isBone && !hips && /Hips$/.test(o.name)) hips = o;
      });
      root.add(model);
      const step = longest(walk.animations), from = hipsTrack(step).values[1];
      const walking = retarget(step, hips.position.y, from, bones);
      // natural speed of this body, so the feet do not slide
      const travel = hipsTrack(step).values, stride = (travel[travel.length - 1] - travel[2]) * hips.position.y / from * model.scale.y;
      const fall = longest(death.animations), up = hipsTrack(fall);
      let start = 0;                                          // the clip begins seated: start on the feet
      for (let k = 0; k < up.times.length; k++) if (up.values[k * 3 + 1] > up.values[start * 3 + 1]) start = k;
      person.mixer = new THREE.AnimationMixer(model);
      person.walk = person.mixer.clipAction(walking);
      person.walk.timeScale = SPEED / (stride / step.duration);
      person.walk.play().time = (i * .37) % step.duration;
      person.death = person.mixer.clipAction(retarget(fall, hips.position.y, up.values[start * 3 + 1], bones));
      person.death.setLoop(THREE.LoopOnce); person.death.clampWhenFinished = true;
      person.deathStart = up.times[start];
      person.model = model;
      person.mixer.update(0);
      if (person.dead) fallDown(person);
    }, e => console.error(e));
  }

  function fallDown(p) {
    if (!p.mixer) return;
    p.death.reset().play().time = p.deathStart;
    p.death.crossFadeFrom(p.walk, .2, false);
    p.model.traverse(o => o.frustumCulled = false);          // lying down, it leaves its old bounds
  }
  const place = {};
  function update(dt) {
    for (const p of list) {
      p.mixer?.update(dt);
      if (p.dead) continue;
      p.at += SPEED * dt;
      p.path.at(p.at, place);
      p.root.position.set(place.x, y + PAVEMENT, place.z);
      p.root.rotation.y = place.heading;
    }
  }
  update(0);
  return {
    list,
    targets: () => list.filter(p => !p.dead).map(p => p.hit),
    kill(p) { if (!p.dead) { p.dead = true; fallDown(p); } },
    revive() {
      for (const p of list) {
        for (const m of p.stains.splice(0)) m.removeFromParent();
        if (!p.dead) continue;
        p.dead = false;
        if (p.mixer) { p.death.stop(); p.walk.reset().play(); }
      }
    },
    update,
  };
}
