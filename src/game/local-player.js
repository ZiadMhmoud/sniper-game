// أنا كل فريم: الحركة من الأزرار، كتم النفس في السكوب، وحركة المجسم
import { step, STAND } from './physics.js';
import { player, me, fitHitbox } from './actors.js';
import * as sfx from '../effects/sfx.js';
import { state, keys } from './state.js';

let breath = 3;


// returns the scope sway for the camera
export function updatePlayer(dt) {
  const alive = state.myDead < 0 ? 1 : 0;
  const f = alive * ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0));
  const s = alive * ((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0));
  step(player, {
    x: Math.sin(state.yaw) * f - Math.cos(state.yaw) * s,
    z: Math.cos(state.yaw) * f + Math.sin(state.yaw) * s,
    jump: alive && keys.Space, crouch: alive && (keys.KeyC || keys.ControlLeft), run: (keys.ShiftLeft || keys.TouchRun) && !state.scoped, slow: state.scoped,
  }, dt);
  // sway: hold breath for up to 3s, then shake harder for 3s
  const holding = state.scoped && keys.ShiftLeft && !state.winded && breath > 0;
  if (holding) { if (breath >= 3) sfx.breath('in'); breath -= dt; if (breath <= 0) { state.winded = 3; sfx.breath('gasp'); } }
  else { state.winded = Math.max(0, state.winded - dt); if (!state.winded) breath = Math.min(3, breath + dt); }
  const sway = !state.scoped ? 0 : holding ? .0006 : state.winded ? .012 : .004;
  const moving = player.grounded && Math.hypot(player.pos.x - me.position.x, player.pos.z - me.position.z) > .005;
  me.position.copy(player.pos); me.rotation.y = state.yaw;
  me.userData.character?.userData.die(state.myDead);
  me.userData.character?.userData.pose(dt, { moving: moving ? { x: -s, z: f } : null, drop: player.h < STAND ? .72 : 0, vy: player.grounded ? null : player.vy });
  fitHitbox(me, player.h);
  if (!me.userData.character) me.scale.y = player.h / STAND;
  return sway;
}
