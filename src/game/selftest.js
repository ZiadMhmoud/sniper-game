// فحص ذاتي: افتح اللعبة بـ index.html#test واقرا الـconsole
import * as THREE from 'three';
import { makeBot, SPOTS } from '../actors/bot.js';
import { ROOF, BRIDGE, PERCH } from '../world/map.js';
import { R, WALL, STAND, CROUCH, step, newPlayer } from './physics.js';
import { scene, camera, ray } from './renderer.js';
import { solidForBullets } from './level.js';
import { player, me, foe, foeBody, fitHitbox } from './actors.js';
import { people, scars, tracers } from './effects.js';
import { drawHud, redrawHud } from './hud.js';
import { memory } from './learning.js';
import { drops, stains } from './blood.js';
import { shoot, land } from './combat.js';
import { exposed, placeFoe, moveFoe } from './opponent.js';
import { respawn, newGame } from './match.js';
import { pullBack } from './camera.js';
import { stickKeys } from './touch.js';
import { state, MAG } from './state.js';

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
  people.update(0); scene.updateMatrixWorld();
  const walker = people.list[0], chest = walker.root.position.clone().setY(walker.root.position.y + 1);
  state.cooldown = 0; state.ammo = MAG;
  check(shoot(chest.clone().setY(chest.y + 5), new THREE.Vector3(0, -1, 0)) === 'passer' && walker.dead, 'a passer-by can be shot');
  respawn(); check(walker.dead, 'stays down after the player dies');
  newGame(); check(!walker.dead, 'a new game brings everyone back');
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
  const held = (dx, dy) => Object.entries(stickKeys(dx, dy)).filter(([, on]) => on).map(([k]) => k).join();
  check(held(5, 5) === '' && held(0, -40) === 'KeyW' && held(40, -40) === 'KeyW,KeyD' && held(-40, 0) === 'KeyA' && held(0, 90) === 'KeyS,TouchRun', 'the touch stick maps to the movement keys');
  console.log(bad ? `${bad} failed` : 'all checks passed');
}
