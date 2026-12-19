// حمام وخربان بيلفّوا فوق السطوح. اضرب واحد يقع، ويرجع بعد شوية طاير من بعيد.
// المجسمين من github.com/slopwarefactory/terra (MIT، شوف CREDITS.md). كل لاعب بيشوف طيوره: أونلاين مش متزامنين
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ROOF_GAP } from '../world/map.js';

const SCALE = 2;                        // life size is too small to see across the street
const GRAVITY = 9.8, REST = 8;          // REST: seconds on the ground before a new one flies in
const between = (a, b) => a + Math.random() * (b - a);
const unseen = new THREE.MeshBasicMaterial({ visible: false });
const KINDS = [                          // tall: model height x SCALE; hit: radius of the invisible target
  { file: 'pigeon', count: 3, tall: .56, hit: .35, circle: [4, 9], height: [10, 14], speed: [4, 6] },
  { file: 'crow', count: 2, tall: .86, hit: .45, circle: [8, 12], height: [14, 18], speed: [3, 5] },
];

// hooks: support(x, y, z) -> ground height under that spot, puff(at, look) for feathers
export function makeBirds(scene, { hooks }) {
  const birds = [], targets = [];

  function play(bird) {
    if (!bird.mixer) return;
    const action = bird.mixer.clipAction(THREE.AnimationClip.findByName(bird.clips, bird.state === 'fly' ? 'Fly' : 'Death'));
    bird.mixer.stopAllAction();
    action.reset().setLoop(bird.state === 'fly' ? THREE.LoopRepeat : THREE.LoopOnce).play();
    action.clampWhenFinished = true;
    if (bird.state === 'fly') action.time = Math.random();         // so the flock does not flap in step
  }
  // away: how far out it starts; it closes in on its circle from there
  function reset(bird, away = 0) {
    const { kind, root } = bird;
    Object.assign(bird, { state: 'fly', away, angle: between(0, Math.PI * 2), dir: Math.random() < .5 ? 1 : -1,
      cx: between(-5, 5), cz: between(5, ROOF_GAP - 5), circle: between(...kind.circle), height: between(...kind.height), speed: between(...kind.speed) });
    if (!targets.includes(bird.hull)) targets.push(bird.hull);
    play(bird); fly(bird, 0); root.visible = true;
  }
  function fly(bird, dt) {
    const r = bird.circle + bird.away;
    bird.angle += bird.dir * bird.speed / r * dt;
    bird.away *= Math.exp(-dt * .5);
    const { angle: a, dir } = bird;
    bird.root.position.set(bird.cx + r * Math.cos(a), bird.height + bird.away * .3 + Math.sin(a * 3) * .4, bird.cz + r * Math.sin(a));
    bird.root.rotation.set(0, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir), .25 * dir, 'YXZ');   // face the way it goes, banked into the turn
  }

  for (const kind of KINDS) {
    const loading = new GLTFLoader().loadAsync(`assets/birds/${kind.file}.glb`);
    for (let i = 0; i < kind.count; i++) {
      const root = new THREE.Group(), hull = new THREE.Mesh(new THREE.SphereGeometry(kind.hit, 8, 6), unseen);
      hull.position.y = kind.tall / 2; root.add(hull); scene.add(root);
      const bird = { kind, root, hull, v: new THREE.Vector3() };
      hull.userData.bird = bird; birds.push(bird); reset(bird);
      loading.then(({ scene: model, animations }) => {
        const body = clone(model); body.scale.setScalar(SCALE); root.add(body);
        bird.mixer = new THREE.AnimationMixer(body); bird.clips = animations; play(bird);
      }, () => { birds.splice(birds.indexOf(bird), 1); targets.splice(targets.indexOf(hull), 1); scene.remove(root); });   // no model: no invisible target left behind
    }
  }

  function shoot(bird, bulletDir) {
    if (bird.state !== 'fly') return;
    bird.state = 'fall'; targets.splice(targets.indexOf(bird.hull), 1);
    bird.v.set(0, 0, bird.speed * .4).applyQuaternion(bird.root.quaternion).addScaledVector(bulletDir, 3);
    play(bird);
    const at = bird.hull.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 10; i++) hooks.puff(at, { color: bird.kind.file === 'crow' ? 0x17171c : 0x9aa6b4, from: .07, to: .03, life: between(.6, 1.4),
      vel: new THREE.Vector3(between(-2, 2), between(-.5, 2), between(-2, 2)), gravity: 3, opacity: .95 });
  }
  function update(dt) {
    for (const bird of birds) {
      const p = bird.root.position;
      if (bird.state === 'fly') fly(bird, dt);
      else if (bird.state === 'fall') {
        const from = p.y + .1;
        bird.v.y -= GRAVITY * dt; p.addScaledVector(bird.v, dt);
        const floor = hooks.support(p.x, from, p.z);
        if (p.y <= floor) { p.y = floor; bird.root.rotation.z = 0; bird.state = 'down'; bird.left = REST; }
      } else if ((bird.left -= dt) <= 0) reset(bird, 40);
      bird.mixer?.update(dt);
    }
  }
  const clear = () => birds.forEach(bird => reset(bird));
  return { targets, birds, update, shoot, clear };
}
