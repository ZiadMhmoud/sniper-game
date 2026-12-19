// أنا كل فريم: الحركة من الأزرار، كتم النفس في السكوب، وحركة المجسم
import { step, vaultProgress, STAND } from './physics.js';
import { player, me, fitHitbox } from './actors.js';
import * as sfx from '../effects/sfx.js';
import { current, gunNow } from './arsenal.js';
import { state, keys } from './state.js';
import { getMode } from './modes.js';

let breath = 3;


// returns the scope sway for the camera
export function updatePlayer(dt) {
  const allowsMovement = getMode(state.mode)?.allowsMovement !== false;
  const alive = state.myDead < 0 && allowsMovement ? 1 : 0;
  const f = alive * ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0));
  const s = alive * ((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0));
  const crouching = alive && (keys.KeyC || keys.ControlLeft || keys.ControlRight);
  step(player, {
    x: Math.sin(state.yaw) * f - Math.cos(state.yaw) * s,
    z: Math.cos(state.yaw) * f + Math.sin(state.yaw) * s,
    jump: alive && keys.Space, crouch: crouching, run: (keys.ShiftLeft || keys.TouchRun) && !state.scoped, slow: state.scoped,
  }, dt);
  // sway: hold breath for up to 3s, then shake harder for 3s
  const holding = state.scoped && keys.ShiftLeft && !state.winded && breath > 0;
  if (holding) { if (breath >= 3) sfx.breath('in'); breath -= dt; if (breath <= 0) { state.winded = 3; sfx.breath('gasp'); } }
  else { state.winded = Math.max(0, state.winded - dt); if (!state.winded) breath = Math.min(3, breath + dt); }
  const sway = !state.scoped ? 0 : (holding ? .0006 : state.winded ? .012 : .004) * gunNow().sway;
  const moving = player.grounded && Math.hypot(player.pos.x - me.position.x, player.pos.z - me.position.z) > .005;
  const vault = vaultProgress(player);
  me.position.copy(player.pos);
  me.rotation.y = player.vault ? Math.atan2(player.vault.to.x - player.vault.from.x, player.vault.to.z - player.vault.from.z) : state.yaw;   // the body faces the way it goes over
  if (me.userData.character) me.userData.character.userData.unarmed = current().kind !== 'rifle';
  me.userData.character?.userData.die(state.myDead);
  me.userData.character?.userData.pose(dt, { moving: moving && vault === null ? { x: -s, z: f } : null, drop: player.h < STAND ? .72 : 0, vy: player.grounded || vault !== null ? null : player.vy, vault });
  fitHitbox(me, player.h);
  if (!me.userData.character) me.scale.y = player.h / STAND;
  return sway;
}
