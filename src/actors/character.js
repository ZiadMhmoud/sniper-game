// شخصية Mixamo بحركاتها؛ القعدة والنط بـ IK فوق الحركة
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const HEIGHT = 1.72;
const CLIP_HIPS = 96.37;   // hips height of the rig the clips move (Swat); other rigs are resized to it
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const world = o => o.getWorldPosition(V());
const sources = new Map();
let clips;

// تحميل مجسم شخصية حسب الامتداد (.glb/.gltf أو .fbx) مع كاش لكل مسار مستقل
function loadModel(url) {
  let cached = sources.get(url);
  if (!cached) {
    cached = /\.gl(?:b|tf)(?:$|\?)/i.test(url)
      ? new GLTFLoader().loadAsync(url).then(g => g.scene)
      : new FBXLoader().loadAsync(url);
    cached.catch(() => sources.delete(url));     // لا تحفظ فشل التحميل في الكاش
    sources.set(url, cached);
  }
  return cached;
}

// Mixamo animation files: keep the longest clip of each
const CLIPS = {
  aim: 'rifle/rifle_aiming_idle', relaxed: 'rifle/rifle_idle', walk: 'rifle/walking', run: 'rifle/rifle_run',
  right: 'rifle/strafe', left: 'rifle/strafe_2', fire: 'rifle/firing_rifle', reload: 'rifle/reloading',
  hit: 'spat_in_face', death: 'pulled_from_seat',
};
// taunts (Mixamo, GLB, from github.com/MisterYI/deevid-mixamo-assets): taunt0..taunt3
export const TAUNTS = ['Taunt', 'Standing_Taunt_Battlecry', 'Standing_Taunt_Chest_Thump', 'Dismissing_Gesture'];
async function loadClips() {
  const loader = new FBXLoader(), glb = new GLTFLoader();
  const longest = animations => animations.reduce((a, b) => b.duration > a.duration ? b : a);
  const [main, taunts] = await Promise.all([
    Promise.all(Object.entries(CLIPS).map(async ([key, file]) => [key, longest((await loader.loadAsync('anim/' + file + '.fbx')).animations)])),
    Promise.all(TAUNTS.map(async (file, i) => ['taunt' + i, longest((await glb.loadAsync('anim/taunt/' + file + '.glb')).animations)])),
  ]);
  return Object.fromEntries([...main, ...taunts]);
}
// read a clip at a given time straight into bones (no mixer: the pose is rebuilt every frame)
function player(clip, bones, only, size) {
  const tracks = clip.tracks.map(track => {
    const [node, property] = track.name.split('.');
    const bone = bones[node.replace(/^mixamorig\d*:?/, '')];
    return bone && (!only || only.test(node)) && { bone, property, at: track.createInterpolant() };
  }).filter(Boolean);
  const hips = clip.tracks.find(t => /Hips\.position$/.test(t.name)).createInterpolant();
  return {
    duration: clip.duration,
    hips: t => new THREE.Vector3().fromArray(hips.evaluate(t)).multiplyScalar(size),
    // hips position is left to the caller, which decides how much the clip may travel
    apply(t, weight) {
      for (const { bone, property, at } of tracks)
        if (property === 'quaternion') bone.quaternion.slerp(new THREE.Quaternion().fromArray(at.evaluate(t)), weight);
    },
  };
}

// turn a bone so that its child points along dir (world space)
function aim(bone, child, dir) {
  const current = world(child).sub(world(bone)).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(current, dir.clone().normalize());
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  bone.updateMatrixWorld(true);
}
// two-bone IK: put the end (hand/foot) on target, bending the middle joint toward pole
function reach(upper, middle, end, target, pole) {
  const start = world(upper), a = start.distanceTo(world(middle)), b = world(middle).distanceTo(world(end));
  const dir = target.clone().sub(start);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + .001, a + b - .001);
  dir.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const joint = start.clone().addScaledVector(dir, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
  aim(upper, middle, joint.clone().sub(start));
  aim(middle, end, start.clone().addScaledVector(dir, d).sub(joint));
}

export async function loadCharacter(url, rifle, tint, { height = HEIGHT, fallbackUrl = 'Swat.fbx' } = {}) {
  clips ??= loadClips();
  let original;
  try {
    original = await loadModel(url);
  } catch (err) {
    if (!fallbackUrl || url === fallbackUrl) throw err;
    console.warn(`character model "${url}" failed, falling back to "${fallbackUrl}"`, err);
    original = await loadModel(fallbackUrl);
  }
  const animations = await clips;
  const model = SkeletonUtils.clone(original);
  const bones = {};
  model.traverse(o => {
    if (o.isBone) bones[o.name.replace(/^mixamorig\d*:?/, '')] ??= o;
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      const dyed = m => { const c = m.clone(); c.color.multiply(new THREE.Color(tint)); return c; };
      if (tint) o.material = Array.isArray(o.material) ? o.material.map(dyed) : dyed(o.material);
    }
  });
  const need = ['Hips', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand',
                'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftUpLeg', 'LeftLeg', 'LeftFoot'];
  const missing = need.filter(n => !bones[n]);
  if (missing.length) throw new Error('bones missing: ' + missing);

  const box = new THREE.Box3().setFromObject(model);
  model.scale.multiplyScalar(height / (box.max.y - box.min.y));
  const root = new THREE.Group();
  root.add(model);
  root.updateMatrixWorld(true);
  const rest = Object.values(bones).map(b => [b, b.quaternion.clone(), b.position.clone()]);
  const feet = { Right: world(bones.RightFoot), Left: world(bones.LeftFoot) };
  const hipsRest = world(bones.Hips);

  const SCALE = .85, GRIP = V(-.09, 1.045, .23).multiplyScalar(SCALE);   // pistol grip, rifle space
  rifle.scale.setScalar(SCALE);
  root.add(rifle);
  root.userData.rifle = rifle;

  const UPPER = /Spine|Neck|Head|Shoulder|Arm|Hand/;
  const size = bones.Hips.position.y / CLIP_HIPS;
  const clip = Object.fromEntries(Object.entries(animations).map(([k, v]) =>
    [k, player(v, bones, k === 'fire' || k === 'reload' ? UPPER : null, size)]));
  // metres covered by one loop of each step clip
  const stride = Object.fromEntries(['walk', 'run', 'right', 'left'].map(k =>
    [k, clip[k].hips(clip[k].duration).distanceTo(clip[k].hips(0)) * model.scale.y]));
  // the death clip starts seated: begin where the hips are highest (on the feet)
  let standing = 0;
  for (let t = 0; t < clip.death.duration; t += .1) if (clip.death.hips(t).y > clip.death.hips(standing).y) standing = t;

  const smooth = (from, to, dt) => from + (to - from) * (1 - Math.exp(-dt * 10));
  let phase = 0, gait = 0, low = 0, run = 0, rest_ = 0, air = 0, land = 0, time = 0, last = null;
  let hitTime = -1, fireTime = -1, reloadTime = -1, deadTime = -1, tauntTime = -1, tauntName = '';
  const walk = { x: 0, z: 1 };
  root.userData.flinch = () => hitTime = 0;
  root.userData.fire = () => fireTime = 0;
  root.userData.reload = () => reloadTime = 0;
  root.userData.taunt = i => { tauntName = 'taunt' + (i % TAUNTS.length); tauntTime = 0; return clip[tauntName].duration; };
  root.userData.die = seconds => deadTime = seconds;   // -1 = alive
  const lay = (name, t, weight) => {
    if (weight < .01) return;
    clip[name].apply(t, weight);
    if (name !== 'fire' && name !== 'reload' && !name.startsWith('taunt'))
      bones.Hips.position.y += (clip[name].hips(t).y - bones.Hips.position.y) * weight;
  };

  // moving: null or walk direction {x, z} in the character's space; drop: crouch depth in metres
  // vy: vertical speed while in the air, else null; relaxed: rifle held low
  // vault: 0..1 on the way over cover, else null
  root.userData.pose = (dt, { moving = null, drop = 0, vy = null, relaxed = false, vault = null } = {}) => {
    for (const [b, q, p] of rest) { b.quaternion.copy(q); b.position.copy(p); }
    const here = world(root), moved = last ? Math.min(here.distanceTo(last), .3) : 0;
    last = here;
    time += dt;
    if (air > .5 && vy === null) land = 1;
    air = vy === null ? smooth(air, 0, dt) : smooth(air, 1, dt * 1.6);
    land = Math.max(0, land - dt * 4);
    gait = smooth(gait, moving && vy === null ? 1 : 0, dt);
    low = smooth(low, drop, dt);
    run = smooth(run, moved / (dt || 1) > 2.5 ? 1 : 0, dt);
    rest_ = smooth(rest_, relaxed ? 1 : 0, dt * .5);
    if (moving) { walk.x = smooth(walk.x, moving.x, dt); walk.z = smooth(walk.z, moving.z, dt); }

    lay('aim', time % clip.aim.duration, 1);
    lay('relaxed', time % clip.relaxed.duration, Math.max(rest_, Math.min(1, low / .72)));
    // blend forward / sideways steps; the feet follow the distance walked
    const side = Math.abs(walk.x) / (Math.abs(walk.x) + Math.abs(walk.z) || 1);
    const ahead = run > .5 ? 'run' : 'walk', sideways = walk.x < 0 ? 'right' : 'left';
    const metres = stride[ahead] * (1 - side) + stride[sideways] * side || 1.5;
    const back = walk.z < -.1 && side < .5 ? -1 : 1;
    phase = THREE.MathUtils.euclideanModulo(phase + back * Math.min(moved / metres, dt * 2.5), 1);
    lay(ahead, phase * clip[ahead].duration, gait);
    lay(sideways, phase * clip[sideways].duration, gait * side);

    if (fireTime >= 0) { lay('fire', fireTime, 1); if ((fireTime += dt) > clip.fire.duration) fireTime = -1; }
    let reloading = 0;
    if (reloadTime >= 0) {
      reloading = Math.min(1, reloadTime * 6, (2.5 - reloadTime) * 4);
      lay('reload', Math.min(1, reloadTime / 2.5) * clip.reload.duration, reloading);
      if ((reloadTime += dt) > 2.5) reloadTime = -1;
    }
    if (hitTime >= 0 && deadTime < 0) lay('hit', hitTime, Math.min(1, hitTime * 8, (1.3 - hitTime) * 2.5));
    if (hitTime >= 0 && (hitTime += dt) > 1.3) hitTime = -1;
    if (tauntTime >= 0 && deadTime < 0) {
      const d = clip[tauntName].duration;
      lay(tauntName, tauntTime, Math.min(1, tauntTime * 5, (d - tauntTime) * 5));
      rifle.visible = tauntTime < .2 || tauntTime > d - .2;      // the rifle goes on his back for the taunt
      if ((tauntTime += dt) > d) tauntTime = -1;
    } else rifle.visible = !root.userData.unarmed;                // hands full of something to throw
    const dying = deadTime >= 0 ? Math.min(1, deadTime * 5) : 0;
    lay('death', Math.min(clip.death.duration - .02, standing + Math.max(0, deadTime)), dying);
    model.position.z = -.12 * Math.min(1, low / .72);   // lean forward lightly while crouching
    root.updateMatrixWorld(true);

    // crouch = kneel on the right knee and bend over; jump and landing tuck the legs (IK)
    const bend = Math.min(1, low / .72) * (1 - air) * (1 - dying);
    const space = root.getWorldQuaternion(new THREE.Quaternion());
    const tilt = (bone, angle) => {           // rotate around the character's left-right axis
      const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      const turn = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0).applyQuaternion(space), angle);
      bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
      bone.updateMatrixWorld(true);
    };
    const sink = low * .66 * (1 - air) + land * .16, tuck = air * (1 - dying);
    if (sink > .01 || tuck > .01) {
      const feet = ['Right', 'Left'].map(n => root.worldToLocal(world(bones[n + 'Foot'])));
      const hips = world(bones.Hips); hips.y -= sink;
      bones.Hips.position.copy(bones.Hips.parent.worldToLocal(hips));
      bones.Hips.updateMatrixWorld(true);
      // lean the back over, keep the eyes forward
      for (const n of ['Spine', 'Spine1', 'Spine2']) if (bones[n]) tilt(bones[n], bend * .54);
      if (bones.Neck) tilt(bones.Neck, -bend * .85);
      const rising = THREE.MathUtils.clamp((vy ?? 0) / 6, -1, 1);
      const still = bend * (1 - gait);
      ['Right', 'Left'].forEach((n, i) => {
        const foot = feet[i];
        // Crouch: the right foot stays back with the knee down, the left leg plants forward.
        // This is an IK target rather than a fake whole-body offset, so walking and crouching blend cleanly.
        foot.lerp(i ? V(.24, .08, .58) : V(-.22, .12, -.42), still);
        foot.z += tuck * (i ? .18 : -.16);
        foot.y += tuck * (.22 + Math.max(0, rising) * (i ? .28 : .05));
        const knee = i ? V(.28, -.05, .35) : V(-.18, -.34, -.18);
        reach(bones[n + 'UpLeg'], bones[n + 'Leg'], bones[n + 'Foot'], root.localToWorld(foot), knee.applyQuaternion(space));
      });
    }

    // over cover: lean in, the left hand down on it, both legs swung across to the right
    const over = vault === null ? 0 : Math.sin(Math.PI * vault) * (1 - dying);
    if (over > .01) {
      const at = n => root.worldToLocal(world(bones[n]));
      const feet = [at('RightFoot'), at('LeftFoot')], hand = at('LeftHand');
      const hips = world(bones.Hips); hips.y -= .4 * over;
      bones.Hips.position.copy(bones.Hips.parent.worldToLocal(hips));
      bones.Hips.updateMatrixWorld(true);
      for (const n of ['Spine', 'Spine1', 'Spine2']) if (bones[n]) tilt(bones[n], over * .28);
      if (bones.Neck) tilt(bones.Neck, -over * .4);
      ['Right', 'Left'].forEach((n, i) => {
        const foot = feet[i].lerp(i ? V(-.4, .62, .4) : V(-.72, .55, -.05), over);
        reach(bones[n + 'UpLeg'], bones[n + 'Leg'], bones[n + 'Foot'], root.localToWorld(foot), V(-.2, .3, 1).applyQuaternion(space));
      });
      reach(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, root.localToWorld(hand.lerp(V(.45, .35, .15), over)), V(1, 0, -.5).applyQuaternion(space));
    }

    // the rifle goes where the hands are: grip in the right, barrel toward the left
    const right = root.worldToLocal(world(bones.RightHand)), left = root.worldToLocal(world(bones.LeftHand));
    const dir = left.sub(right).normalize().lerp(V(0, -.1, 1), Math.max(reloading, dying, over)).normalize();
    dir.lerp(V(1, .1, .1), .85 * bend).normalize();      // crouched: barrel along the wall, not through it
    rifle.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(dir, V(), V(0, 1, 0)));
    rifle.position.copy(right).addScaledVector(dir, .06).sub(GRIP.clone().applyQuaternion(rifle.quaternion));
  };
  root.userData.bones = bones;
  root.userData.pose(0);
  return root;
}
