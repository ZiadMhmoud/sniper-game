// نقطة البداية: بتجمع أجزاء اللعبة وتشغّل حلقة الفريم. ترتيب النداءات جوه الحلقة مهم
import * as THREE from 'three';
import '../shared/register-sw.js';
import { renderer, scene, camera, clouds, render } from './renderer.js';
import { boxes, DECKS, STAND, vaultProgress } from './physics.js';
import { solidForBullets, breakable, neighbours, traffic } from './level.js';
import { player, me, foe, foeBody, bot } from './actors.js';
import { planes, birds, destruction, fx, people, tracers } from './effects.js';
import { shoot, fire } from './combat.js';
import { updateFoe, botPlane } from './opponent.js';
import { respawn, updateMatch } from './match.js';
import { api, token } from '../shared/api-client.js';
import { updatePlayer } from './local-player.js';
import { updateCamera, shakeCamera } from './camera.js';
import { drawHud, loadingTick } from './hud.js';
import { updateThrows, toss } from './throwables.js';
import { items, select, current } from './arsenal.js';
import { openWheel, closeWheel } from './wheel.js';
import { goOnline } from './online.js';
import './input.js';
import './quick.js';
import { aimTick } from './aim.js';
import { qualityTick } from './quality.js';
import { updateMedkits } from './medkit.js';
import { selfTest } from './selftest.js';
import { state, keys, MAG, $ } from './state.js';
import './hawine.js';
import { updateActiveMode } from './modes.js';
import { activeModeManagesMatch } from './modes.js';
import { initRapier, syncRapierBoxes, stepRapier } from './rapier.js';

initRapier().catch(error => console.error('Rapier failed to initialize', error));

// a quick match joins only once loaded, so both countdowns start on equal terms
let connect = state.online !== null;
const isLoading = () => Boolean($('loading'));
const clock = new THREE.Clock();
let sent = 0;

function syncNetPosition(dt) {
  if (!state.net || (sent += dt) <= .05) return;     // 20 times a second
  sent = 0;
  state.net.send('move', { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: me.rotation.y, crouch: player.h < STAND, vault: vaultProgress(player) });
}

// أنظمة الفريم بالترتيب (Open/Closed): إضافة نظام جديد = سطر جديد في القائمة دون تعقيد حلقة الفريم
const SYSTEMS = [
  (dt) => { state.time += dt; state.cooldown = Math.max(0, state.cooldown - dt); },
  (dt) => { syncRapierBoxes(boxes); stepRapier(dt); },
  () => updateMatch(),
  (dt) => updateActiveMode(state, dt),
  (dt) => { if (state.myDead >= 0 && (state.myDead += dt) > 4 && !activeModeManagesMatch(state)) respawn(); },
  (dt) => aimTick(dt),
  (dt) => updateCamera(updatePlayer(dt), dt),
  (dt) => updateMedkits(dt),
  () => drawHud(),
  syncNetPosition,
  (dt) => updateFoe(dt),
  (dt) => traffic(dt),
  (dt) => people.update(dt),
  (dt) => clouds(dt),
  (dt) => tracers.update(dt),
  (dt) => fx.update(dt),
  (dt) => planes.update(dt),
  (dt) => birds.update(dt),
  (dt) => destruction.update(dt),
  (dt) => updateThrows(dt),
  (dt) => botPlane(dt),
  (dt) => shakeCamera(dt),
  (dt) => render(dt),
];

renderer.setAnimationLoop(() => {
  loadingTick();
  if (connect && !(state.quick && isLoading())) { connect = false; goOnline(); }
  if (state.paused && state.online === null) { clock.getDelta(); return; }     // offline the match stands still; online it cannot
  // capped so a slow frame cannot tunnel through walls; offline the world slows down while you choose a weapon
  const frame = clock.getDelta();
  if (!isLoading()) qualityTick(frame * 1000);
  const dt = Math.min(frame, .05) * (state.wheel && state.online === null ? .25 : 1);
  for (const step of SYSTEMS) step(dt);
});

// friends see a player as online while in a match too, not only in the menu
const beat = () => token() && api('POST', '/sync', {}).catch(() => {});
beat(); setInterval(beat, 30_000);

if (location.hash === '#test') selfTest();
window.game = { items, select, current, toss, openWheel, closeWheel, fx, boxes, solidForBullets, DECKS, planes, birds, destruction, neighbours, breakable, player, keys, tracers, bot, foeBody, state: () => ({ myHp: state.myHp, myDead: state.myDead, myScore: state.myScore, foeScore: state.foeScore, hp: state.hp }), start: () => { state.fighting = true; }, foeShot: (from, to) => { state.cooldown = 0; state.ammo = MAG; const o = new THREE.Vector3(...from); return shoot(o, new THREE.Vector3(...to).sub(o).normalize()); }, me, foe, view: { scene, camera, renderer }, fire, look: (y, p) => { state.yaw = y; state.pitch = p; }, scope: v => { state.scoped = v; }, eyeMode: v => { state.firstPerson = v; } };
