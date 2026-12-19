import * as THREE from 'three';
import { makeFigure, dressActor, eyeOf, fitHitbox } from './actors.js';
import { scene } from './renderer.js';
import { player, me } from './actors.js';
import { ROOF_GAP } from '../world/map.js';
import { STAND } from './physics.js';
import { state, $ } from './state.js';
import { foeFires } from './opponent.js';
import { registerMode } from './modes.js';

const SPAWN = [
  { x: -7, z: 5, sniper: false },
  { x: -3, z: 7, sniper: true },
  { x: 1, z: 5, sniper: false },
  { x: 5, z: 7, sniper: true },
  { x: 8, z: 4, sniper: false },
];

export const enemies = state.hawine ? SPAWN.map((spawn, i) => ({
  figure: makeFigure(i === 2 ? 0x3d4a32 : 0x6e2b24),
  spawn,
  hp: 100,
  alive: true,
  nextShot: 3 + i * .7,
  pose: i,
})) : [];

if (state.hawine) {
  for (const enemy of enemies) {
    const p = enemy.spawn;
    enemy.figure.position.set(-p.x, 0, ROOF_GAP - p.z);
    enemy.figure.rotation.y = Math.PI;
    dressActor(enemy.figure, { char: 8, outfit: 0, weapon: 0 }, { extraTint: enemy.spawn.sniper ? '#76808a' : '#7a342c' });
  }
}

let started = false;
let matchShown = false;

export function resetHawine() {
  if (!state.hawine) return;
  state.revives = 2;
  state.enemiesLeft = 5;
  matchShown = false;
  started = false;
  enemies.forEach((enemy, i) => {
    enemy.hp = 100;
    enemy.alive = true;
    enemy.figure.visible = true;
    enemy.figure.position.set(-enemy.spawn.x, 0, ROOF_GAP - enemy.spawn.z);
    enemy.nextShot = 3 + i * .7;
  });
  player.pos.set(0, 0, -3);
  me.position.copy(player.pos);
  state.myDead = -1;
  state.myHp = 100;
  state.scoped = false;
}

export function hurtHawineEnemy(index, amount) {
  const enemy = enemies[index];
  if (!enemy?.alive) return false;
  enemy.hp -= amount;
  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.alive = false;
    enemy.figure.visible = false;
    state.enemiesLeft = enemies.filter(e => e.alive).length;
  }
  return true;
}

export function updateHawine(dt) {
  if (!state.hawine || $('loading') || state.matchOver) return;
  if (!started) {
    started = true;
    state.fighting = true;
  }

  if (state.myDead >= 0) {
    state.myDead += dt;
    if (state.myDead >= 2 && state.revives > 0) {
      state.revives--;
      state.myDead = -1;
      state.myHp = 100;
      state.scoped = false;
      player.pos.set(0, 0, -3);
      me.position.copy(player.pos);
      state.message = `رجعت للحياة · متبقاش إلا ${state.revives} محاولتين`;
    } else if (state.myDead >= 2 && state.revives <= 0) {
      finishHawine(false);
    }
    return;
  }

  if (state.enemiesLeft <= 0) return finishHawine(true);

  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    enemy.nextShot -= dt;
    if (!enemy.spawn.sniper) {
      const target = new THREE.Vector3(-player.pos.x, 0, ROOF_GAP - player.pos.z);
      const direction = target.clone().sub(enemy.figure.position).setY(0);
      const distance = direction.length();
      if (distance > 8) {
        direction.normalize();
        enemy.figure.position.addScaledVector(direction, dt * .75);
      }
      enemy.figure.rotation.y = Math.atan2(player.pos.x - enemy.figure.position.x, player.pos.z - enemy.figure.position.z);
    }
    const at = eyeOf(player.pos, player.h);
    const origin = enemy.figure.position.clone().add(new THREE.Vector3(0, 1.55, 0));
    const distance = origin.distanceTo(at);

    if (enemy.spawn.sniper) {
      if (enemy.nextShot <= 0 && distance < 55) {
        enemy.nextShot = 3.2 + Math.random() * 2.2;
        foeFires(origin, at, enemy.spawn.x % 2 ? .18 : .28);
      }
    } else if (distance < 12 && enemy.nextShot <= 0) {
      enemy.nextShot = 2.4 + Math.random() * 1.8;
      foeFires(origin, at, .38);
    }

    fitHitbox(enemy.figure, STAND);
  }
}

function finishHawine(won) {
  if (matchShown) return;
  matchShown = true;
  state.matchOver = 1;
  state.scoped = false;
  document.exitPointerLock?.();
  $('count').hidden = true;
  $('rTitle').textContent = won ? 'فزت على الهاوين' : 'خسرت الهاوين';
  $('rTitle').className = won ? '' : 'lost';
  $('rRounds').replaceChildren();
  $('rLevel').textContent = won ? `خلصت كل الزومبي · متبقاش ${state.revives} محاولات` : 'خلصت محاولات الرجوع للحياة';
  $('rGain').textContent = won ? '+5 أهداف' : '';
  $('rShare').hidden = $('rText').hidden = true;
  $('result').classList.add('on');
}

export const hawineMode = Object.freeze({
  id: 'hawine',
  managedMatch: true,
  allowsMovement: true,
  ready: () => enemies.every(enemy => !!enemy.figure.userData.character),
  hud: state => {
    $('hawineHud').hidden = false;
    $('hawineEnemies').textContent = state.enemiesLeft ? `${state.enemiesLeft} زومبي متبقين` : 'خلصت الأعداء';
    $('hawineRevives').textContent = state.revives === 2 ? 'محاولتان للعودة' : state.revives === 1 ? 'محاولة واحدة للعودة' : 'مفيش محاولات';
  },
  rules: () => ({
    lockReason: item => item.kind !== 'rifle' ? 'استخدم البنادق في مود الهاوين' : '',
  }),
  damageFor: (_state, amount) => amount,
  reset: resetHawine,
  update: updateHawine,
  targets: () => enemies.filter(enemy => enemy.alive).flatMap(enemy => [enemy.figure.userData.head, enemy.figure.userData.body]),
  classifyHit: (_state, hit) => {
    if (!hit) return null;
    const index = enemies.findIndex(enemy =>
      enemy.alive && (hit.object === enemy.figure.userData.head || hit.object === enemy.figure.userData.body));
    if (index < 0) return null;
    return {
      index,
      head: hit.object === enemies[index].figure.userData.head,
      kind: 'enemy',
    };
  },
  hurtEnemy: (_state, index, amount, head) => hurtHawineEnemy(index, head ? 100 : amount),
});

registerMode(hawineMode);
