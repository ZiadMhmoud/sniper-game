// فحص ذاتي: افتح اللعبة بـ index.html#test واقرا الـconsole
import * as THREE from 'three';
import { makeBot, SPOTS } from '../actors/bot.js';
import { ROOF, BRIDGE, PERCH, BRIDGE2, ANNEX, ROOF_GAP } from '../world/map.js';
import { R, WALL, STAND, CROUCH, step, newPlayer } from './physics.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me, foe, foeBody, fitHitbox } from './actors.js';
import { people, birds, scars, tracers } from './effects.js';
import { drawHud, redrawHud } from './hud.js';
import { memory } from './learning.js';
import { drops, stains } from './blood.js';
import { shoot, fire, land, incoming } from './combat.js';
import { exposed, placeFoe, moveFoe } from './opponent.js';
import { respawn, newGame } from './match.js';
import { items, select, currentIndex } from './arsenal.js';
import { throwCurrent, toss, updateThrows, clearThrows } from './throwables.js';
import { pullBack, updateCamera } from './camera.js';
import { stickKeys } from './touch.js';
import { heading, gyroGain, share } from './aim.js';
import { makeGovernor, STEPS } from './quality.js';
import { state, MAG } from './state.js';
import { updateMedkits, mine, SPOT, BACK_IN } from './medkit.js';

// ---------- self-check: open the game with #test and read the console ----------
export function selfTest() {
  const run = (p, input, seconds) => { for (let i = 0; i < seconds * 60; i++) step(p, { x: 0, z: 0, ...input }, 1 / 60); return p; };
  let bad = 0;
  const check = (ok, name) => { if (!ok) { bad++; console.error('FAIL', name); } };
  let p = run(newPlayer(0, 0), { z: 1 }, 3);
  check(Math.abs(p.pos.z - (2.4 - R)) < .01, 'crate stops the player');
  p = run(newPlayer(-5, 0), { x: -1 }, 2);
  check(Math.abs(p.pos.x - (-ROOF.x + WALL + R)) < .001, 'the parapet stops the body at its face');
  p = newPlayer(8.5, 4); p.pos.y = 3; run(p, {}, 2);
  check(p.pos.y === 0 && p.grounded, 'gravity lands on the floor');
  p = run(newPlayer(0, 3), {}, 0); p.pos.y = 2; run(p, {}, 2);
  check(Math.abs(p.pos.y - 1) < .001 && p.grounded, 'lands on top of a crate');
  p = newPlayer(8.5, 4); let top = 0;
  for (let i = 0; i < 60; i++) { step(p, { x: 0, z: 0, jump: i === 0 }, 1 / 60); top = Math.max(top, p.pos.y); }
  check(top > .7 && top < 1.1 && p.pos.y === 0, 'jump goes up and comes down');
  // vaulting: the short wall (1.2 high, too tall to jump onto) is gone over, feet clear of its top
  p = newPlayer(-2.5, -2); step(p, { x: 0, z: 1, jump: true }, 1 / 60); check(p.vault, 'jumping at a high wall vaults it');
  let peak = 0; for (let i = 0; i < 60; i++) { step(p, { x: 0, z: 0 }, 1 / 60); peak = Math.max(peak, p.pos.y); }
  check(!p.vault && p.grounded && p.pos.y === 0 && p.pos.z > -.8 + R - .01 && peak > .85, 'and lands behind it');
  p = newPlayer(1.5, 1.7); step(p, { x: 0, z: 1, jump: true }, 1 / 60); check(!p.vault, 'walking at low cover still just jumps');
  p = newPlayer(1.5, 1.7); step(p, { x: 0, z: 1, jump: true, run: true }, 1 / 60); check(p.vault, 'running at it goes over');
  p = newPlayer(-5, ROOF.z - WALL - R); step(p, { x: 0, z: 1, jump: true, run: true }, 1 / 60); check(!p.vault, 'no vaulting off the roof');
  p = run(newPlayer(8.5, 4), { crouch: true }, .1);
  check(p.h === CROUCH, 'crouch');
  const walked = slow => run(newPlayer(-5, 0), { x: -1, slow }, .2).pos.x + 5;
  check(Math.abs(walked(true) - walked(false) / 4) < .001 && walked(true) < 0, 'the scope slows walking to a quarter');
  player.pos.set(0, 0, ROOF.z - WALL - R); player.h = CROUCH; check(!exposed(), 'crouching behind the parapet hides you');
  player.h = STAND; check(exposed(), 'standing up shows you');
  player.pos.set(0, 0, -3);
  const at = (from, to) => { foe.rotation.x = 0; state.cooldown = 0; state.ammo = MAG; const o = new THREE.Vector3(...from); return shoot(o, new THREE.Vector3(...to).sub(o).normalize()); };
  state.hp = 100; check(at([1.5, 1.52, 25], [1.5, 1.52, 30]) === 'head' && state.hp === 0, 'headshot kills');
  state.hp = 100; check(at([1.5, 1.1, 25], [1.5, 1.1, 30]) === 'body' && state.hp === 50, 'body shot takes half');
  state.hp = 100; check(at([-5.5, 1, 20], [-5.5, 1, 40]) === 'wall', 'concrete stops the bullet');
  foe.position.set(0, 0, 33); state.hp = 100; check(at([0, .7, 29], [0, .7, 33]) === 'body', 'wood lets the bullet through');
  foe.position.set(1.5, 0, 30); state.hp = 100;
  state.ammo = 1; state.cooldown = 0; shoot(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  state.cooldown = 0; check(shoot(new THREE.Vector3(), new THREE.Vector3(0, 1, 0)) === null, 'empty rifle does not fire');
  state.ammo = MAG; state.cooldown = 0; state.hp = 100; foe.rotation.x = 0; state.dead = -1;
  // one bullet brings a bird down, and a falling bird no longer stops bullets
  const flying = birds.targets.length, bird = birds.targets[0].userData.bird;
  scene.updateMatrixWorld(true);
  const aim = bird.hull.getWorldPosition(new THREE.Vector3()), under = aim.clone().add(new THREE.Vector3(.05, -1, .05));   // off the pole: a ray through a sphere's vertex can slip between its faces
  state.cooldown = 0; state.ammo = MAG;
  check(shoot(under, aim.sub(under).normalize()) === 'bird' && birds.targets.length === flying - 1 && bird.state === 'fall', 'a bird is shot down');
  for (let i = 0; i < 600 && bird.state === 'fall'; i++) birds.update(1 / 60);
  check(bird.state === 'down', 'it lands');
  birds.clear(); check(birds.targets.length === flying && bird.state === 'fly', 'a new game brings the flock back');
  state.cooldown = 0; state.ammo = MAG;
  for (const d of drops.splice(0)) scene.remove(d.m);        // the checks shoot the foe: clean up after them
  for (const m of stains.splice(0)) m.removeFromParent();
  // the opponent can walk from every spot to every other one without getting stuck on cover
  for (let from = 0; from < SPOTS.length; from++) for (let i = 0; i < 6; i++) {
    const b = makeBot(), body = newPlayer(...SPOTS[from].hide);
    b.spot = from; b.scare();
    for (let t = 0; t < 900 && b.state === 'move'; t++) step(body, b.think(1 / 60, body.pos, { sees: () => false }), 1 / 60);
    check(b.state !== 'move', 'bot reaches spot ' + b.spot + ' from ' + from);
  }
  player.pos.set(0, 0, -ROOF.z + WALL + R); player.h = STAND; camera.rotation.set(0, Math.PI, 0);   // looking along +Z, so 'behind' is the back parapet
  camera.position.set(player.pos.x, player.h - .15, player.pos.z); pullBack();
  check(camera.position.z > -ROOF.z + WALL - .01, 'the camera is pulled in front of the wall');
  player.pos.set(0, 0, -3);
  p = run(newPlayer(-5, BRIDGE.z), { x: -1 }, 8);
  check(p.pos.x < PERCH.x1 - 1 && Math.abs(p.pos.y - PERCH.y) < .02, "the player crosses the bridge and stands on the neighbour's roof");
  p = newPlayer(-19.5, 1.8); p.pos.y = PERCH.y;                 // hop up the crates to the top of the tower
  for (const z of [.6, -.25, -1.65]) for (let i = 0; i < 120 && p.pos.z > z; i++) step(p, { x: 0, z: -1, jump: true }, 1 / 60);
  run(p, {}, 1);
  check(Math.abs(p.pos.y - (PERCH.y + 2)) < .01 && p.grounded, 'the tower can be climbed');
  player.pos.copy(p.pos); foeBody.h = STAND; foe.position.set(1.5, 0, 30);
  check(exposed(), 'the top of the tower sees the opponent'); player.pos.set(0, 0, -3);
  p = run(newPlayer(-10, BRIDGE.z), { z: 1 }, 2);
  check(Math.abs(p.pos.z - (BRIDGE.z + BRIDGE.half)) < .01, 'the bridge has no way off its sides');
  p = run(newPlayer(5, BRIDGE2.z), { x: 1 }, 3);
  check(p.pos.x > ANNEX.x0 + 1 && p.pos.y === 0, "the player crosses the footbridge onto the right-hand roof");
  p = run(newPlayer(10, BRIDGE2.z), { z: 1 }, 2);
  check(Math.abs(p.pos.z - (BRIDGE2.z + BRIDGE2.half)) < .01, 'the footbridge has no way off its sides');
  p = newPlayer(18, 1.25);                                     // the same climb on that roof
  for (let i = 0; i < 120 && p.pos.x < 19.7; i++) step(p, { x: 1, z: 0, jump: true }, 1 / 60);
  for (const z of [2.1, 3.5]) for (let i = 0; i < 120 && p.pos.z < z; i++) step(p, { x: 0, z: 1, jump: true }, 1 / 60);
  run(p, {}, 1);
  check(Math.abs(p.pos.y - 2) < .01 && p.grounded, 'the right-hand tower can be climbed');
  // behind the cover of both side roofs the opponent cannot see you, from any of its places
  for (const [name, x, y, z, h] of [['right tall wall', 16.45, 0, .2, STAND], ['right low wall', 16.6, 0, 3.9, CROUCH],
    ['left tall wall', -17.4, PERCH.y, .9, STAND], ['left parapet', -17, PERCH.y, 4.2, CROUCH]]) {
    player.pos.set(x, y, z); player.h = h; foeBody.h = STAND;
    const seen = SPOTS.map((spot, i) => { const [sx, sz] = spot.hide; foe.position.set(-sx, sx < PERCH.x1 ? PERCH.y : 0, ROOF_GAP - sz); return exposed() ? i : null; }).filter(i => i !== null);
    check(!seen.length, `behind the ${name} you are hidden (seen from spots ${seen})`);
  }
  player.pos.set(0, 0, -3); player.h = STAND;
  p = run(newPlayer(-6, -3.5), { x: -1 }, 2);
  check(p.pos.x > -ROOF.x + WALL + R - .01, 'the side parapet holds you back away from the bridge door');
  for (const [i, spot] of SPOTS.entries()) for (const at of [spot.hide, spot.peek]) {   // a spot that touches cover would lift the opponent on top of it
    const body = newPlayer(...at); run(body, {}, 1);
    check(Math.abs(body.pos.y - (at[0] < PERCH.x1 ? PERCH.y : 0)) < .01, 'spot ' + i + ' does not put the opponent on top of cover');
  }
  state.myScore = 0; placeFoe();
  scene.updateMatrixWorld();
  ray.set(new THREE.Vector3(0, .5, -3), new THREE.Vector3(0, 0, -1));
  land(ray.intersectObjects(solidForBullets, false)[0], 9);
  check(scars.marks.length === 1 && Math.abs(scars.marks[0].position.z + ROOF.z - WALL) < .02, 'a miss leaves a mark on the wall');
  respawn(); check(scars.marks.length === 0, 'marks go when you die');
  // a bullet at me is judged where I am when it gets to me, not where I was when it left
  const atMe = aside => {
    newGame(); player.pos.set(0, 0, -3); me.position.copy(player.pos);
    incoming(new THREE.Vector3(0, 1, 5), new THREE.Vector3(0, 1, -8));
    tracers.update(.05); me.position.x += aside; tracers.update(.3);
    return state.myHp;
  };
  check(atMe(1) === 100, 'stepping aside dodges a bullet in flight');
  check(atMe(0) === 50, 'standing in its way does not');
  newGame();
  const nurse = newPlayer(SPOT.x, SPOT.z); step(nurse, { x: 0, z: 0 }, .02);
  check(nurse.pos.x === SPOT.x && nurse.pos.z === SPOT.z && nurse.pos.y === 0, 'the medkit stands on free floor');
  player.pos.set(SPOT.x, 0, SPOT.z); state.myHp = 50; updateMedkits(0);
  check(state.myHp === 100 && !mine.group.visible, 'walking to the medkit heals');
  state.myHp = 50; updateMedkits(1); check(state.myHp === 50, 'a used one is gone for a while');
  updateMedkits(BACK_IN); check(state.myHp === 100, 'and comes back');
  newGame();
  people.update(0); scene.updateMatrixWorld();
  const walker = people.list[0], chest = walker.root.position.clone().setY(walker.root.position.y + 1);
  state.cooldown = 0; state.ammo = MAG;
  check(shoot(chest.clone().setY(chest.y + 5), new THREE.Vector3(0, -1, 0)) === 'passer' && walker.dead, 'a passer-by can be shot');
  respawn(); check(walker.dead, 'stays down after the player dies');
  newGame(); check(!walker.dead, 'a new game brings everyone back');
  // third person: the camera is behind the shoulder, and the bullet still goes to what the crosshair is on
  let marked = null;
  for (const mark of people.targets()) {
    const spot = mark.getWorldPosition(new THREE.Vector3());
    player.pos.set(THREE.MathUtils.clamp(spot.x, -6, 6), 3, ROOF.z - .6);      // high enough to see the street
    for (let i = 0; i < 6; i++) { updateCamera(0); const d = spot.clone().sub(camera.position); state.yaw = Math.atan2(d.x, d.z); state.pitch = Math.asin(d.y / d.length()); }
    updateCamera(0); camera.updateMatrixWorld(); scene.updateMatrixWorld();   // no frame has been drawn yet
    ray.set(camera.position, camera.getWorldDirection(new THREE.Vector3()));
    if (ray.intersectObjects([...people.targets(), ...solidForBullets], false)[0]?.object === mark) { marked = mark; break; }
  }
  state.cooldown = 0; state.ammo = MAG; fire();
  check(marked && !people.targets().includes(marked), 'the bullet goes where the crosshair is');
  let landed = 0; tracers.fire(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, 50, 30), () => landed++);
  tracers.update(.2); check(!landed, 'a tracer takes time to arrive');
  tracers.update(.3); tracers.update(.3); check(landed === 1, 'and arrives once');
  newGame(); player.pos.set(0, 0, -3); state.yaw = state.pitch = 0;
  // the camera eases: no jumps into the scope or out from a wall, and the recoil gives the aim back
  const frames = n => { for (let i = 0; i < n; i++) updateCamera(0, 1 / 60); };
  const away = () => camera.position.distanceTo(player.pos.clone().setY(player.pos.y + player.h - .15));
  updateCamera(0); const far = away();
  player.pos.z = -ROOF.z + WALL + R; frames(1); const near = away();
  check(near < far / 2, 'a wall behind pulls the camera in at once');
  player.pos.z = -3; frames(1); check(away() < far - .5, 'it lets go gradually');
  frames(120); check(Math.abs(away() - far) < .01, 'and gets all the way back');
  state.scoped = true; frames(1); check(camera.fov < 70 && camera.fov > 30, 'the zoom glides in');
  frames(60); check(camera.fov < 25, 'and arrives'); state.scoped = false;
  state.recoil = .035; frames(60); check(state.recoil < .001 && state.pitch === 0, 'the aim comes back after the kick');
  updateCamera(0);
  for (const d of drops.splice(0)) scene.remove(d.m);
  // standing in the open: the opponent finds you, shoots, and learns the place
  newGame(); state.fighting = false; player.pos.set(-2, 0, 3.5); player.h = STAND; redrawHud();
  me.position.copy(player.pos); fitHitbox(me, STAND);          // normally done by the frame loop
  let seconds = 0;
  for (; seconds < 60 && state.myDead < 0; seconds += 1 / 30) { drawHud(); moveFoe(1 / 30); tracers.update(1 / 30); }
  check(state.myDead >= 0, 'the opponent puts down a player who stands in the open (hp ' + state.myHp + ')');
  check(memory.habit(player.pos) > 0 || memory.data.seen < 4, 'it remembers where you stood');
  console.log('open player down after', seconds.toFixed(1), 's');
  newGame();
  // the weapon wheel: a rifle keeps its magazine while you throw, and throws do what they should
  newGame(); scene.updateMatrixWorld();
  const rifle = currentIndex(), grenade = items.findIndex(i => i.kind === 'grenade');
  state.ammo = 2; select(grenade); state.cooldown = 0;
  check(throwCurrent() && items[grenade].left === items[grenade].count - 1, 'a throw uses one up');
  select(rifle); check(state.ammo === 2, 'the rifle keeps its rounds while you throw');
  const land3 = (kind, from, vel) => {
    clearThrows(); state.hp = 100; state.dead = -1; foe.visible = true; foe.position.set(1.5, 0, 30); foeBody.h = STAND; fitHitbox(foe, STAND); scene.updateMatrixWorld();
    toss(kind, new THREE.Vector3(...from), new THREE.Vector3(...vel));
    for (let t = 0; t < 4; t += 1 / 30) updateThrows(1 / 30);
    return state.hp;
  };
  check(land3('grenade', [1.5, .1, 29], [0, 0, 0]) <= 0, 'a grenade at their feet drops the opponent');
  check(land3('brick', [1.5, 1.2, 27], [0, 1, 18]) === 75, 'a brick to the body takes a quarter');
  check(land3('molotov', [1.5, 1, 28.5], [0, 0, 3]) <= 40, 'fire under them keeps burning');
  clearThrows(); newGame(); check(items[grenade].left === items[grenade].count, 'a new life refills the throwables');
  for (const d of drops.splice(0)) scene.remove(d.m);
  const held = (dx, dy) => Object.entries(stickKeys(dx, dy)).filter(([, on]) => on).map(([k]) => k).join();
  check(held(5, 5) === '' && held(0, -40) === 'KeyW' && held(40, -40) === 'KeyW,KeyD' && held(-40, 0) === 'KeyA' && held(0, 90) === 'KeyS,TouchRun', 'the touch stick maps to the movement keys');
  const rad = Math.PI / 180, same = (a, b) => Math.abs(a - b) < .001;
  check(same(heading(0, 90, 0, 0).yaw, 0) && same(heading(10, 90, 0, 0).yaw, 10 * rad) && same(heading(0, 100, 0, 0).pitch, 10 * rad) && same(heading(0, 0, -90, 90).pitch, 0), 'phone angles turn into view angles');
  check(gyroGain(5) < 1 && gyroGain(40) === 1 && gyroGain(200) > 1, 'slow tilts are finer than fast ones');
  check(share(1 / 60, 0) === 1 && share(1 / 60, 100) < .5, 'smoothing spreads a turn over frames, 0 = none');
  const steps = [], govern = makeGovernor(step => steps.push(step)), feed = (ms, seconds) => { for (let t = 0; t < seconds * 1000; t += ms) govern(ms); };
  feed(16.7, 10); feed(400, 10);
  check(!steps.length, 'a fast phone and loading hitches keep full quality');
  feed(33, 4.2); check(steps.length === 1 && steps[0] === STEPS[1], 'four slow seconds drop one step');
  feed(33, 60); check(steps.length === STEPS.length - 1, 'it stops at the lowest step');
  console.log(bad ? `${bad} failed` : 'all checks passed');
}
