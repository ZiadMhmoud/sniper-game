// نقطة البداية: بتجمع أجزاء اللعبة وتشغّل حلقة الفريم. ترتيب النداءات جوه الحلقة مهم
import * as THREE from 'three';
import '../shared/register-sw.js';
import { renderer, scene, camera, clouds, render } from './renderer.js';
import { boxes, DECKS, STAND } from './physics.js';
import { solidForBullets, breakable, neighbours, traffic } from './level.js';
import { player, me, foe, foeBody, bot } from './actors.js';
import { planes, destruction, fx, people, tracers } from './effects.js';
import { shoot, fire } from './combat.js';
import { updateFoe, botPlane } from './opponent.js';
import { respawn, updateMatch } from './match.js';
import { updatePlayer } from './local-player.js';
import { updateCamera, shakeCamera } from './camera.js';
import { drawHud, loadingTick } from './hud.js';
import { goOnline } from './online.js';
import './input.js';
import { selfTest } from './selftest.js';
import { state, keys, MAG } from './state.js';

if (state.online !== null) goOnline();

const clock = new THREE.Clock();
let sent = 0;
renderer.setAnimationLoop(() => {
  loadingTick();
  if (state.paused && state.online === null) { clock.getDelta(); return; }     // offline the match stands still; online it cannot
  const dt = Math.min(clock.getDelta(), .05); // capped so a slow frame cannot tunnel through walls
  state.time += dt; state.cooldown = Math.max(0, state.cooldown - dt);
  updateMatch();
  if (state.myDead >= 0 && (state.myDead += dt) > 4) respawn();
  updateCamera(updatePlayer(dt));
  drawHud();
  if (state.net && (sent += dt) > .05) {                  // 20 times a second
    sent = 0;
    state.net.send('move', { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: state.yaw, crouch: player.h < STAND });
  }
  updateFoe(dt);
  traffic(dt);
  people.update(dt);
  clouds(dt);
  tracers.update(dt); fx.update(dt);
  planes.update(dt); destruction.update(dt);
  botPlane(dt);
  shakeCamera(dt);
  render(dt);
});

if (location.hash === '#test') selfTest();
window.game = { fx, boxes, solidForBullets, DECKS, planes, destruction, neighbours, breakable, player, keys, tracers, bot, foeBody, state: () => ({ myHp: state.myHp, myDead: state.myDead, myScore: state.myScore, foeScore: state.foeScore, hp: state.hp }), start: () => { state.fighting = true; }, foeShot: (from, to) => { state.cooldown = 0; state.ammo = MAG; const o = new THREE.Vector3(...from); return shoot(o, new THREE.Vector3(...to).sub(o).normalize()); }, me, foe, view: { scene, camera, renderer }, fire, look: (y, p) => { state.yaw = y; state.pitch = p; }, scope: v => { state.scoped = v; }, eyeMode: v => { state.firstPerson = v; } };
