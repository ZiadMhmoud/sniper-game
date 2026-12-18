// التحكم: الكيبورد والماوس واللمس، وقايمة الاستفزاز
import * as THREE from 'three';
import * as sfx from '../effects/sfx.js';
import { sensitivity } from '../shared/settings.js';
import { renderer, cfg } from './renderer.js';
import { me } from './actors.js';
import { fire, reload } from './combat.js';
import { newGame } from './match.js';
import { openPause, closePause } from './hud.js';
import { makeTouch } from './touch.js';
import { state, keys, ZOOM } from './state.js';

let menuAt = -1;     // الحركة المتعلّمة والقايمة مفتوحة، -1 = مقفولة

addEventListener('keydown', e => { if (e.code === 'KeyN' && !e.repeat) { newGame(); state.net?.send('new'); } });
const menu = document.getElementById('tauntMenu'), items = [...menu.children];
function showMenu(i) {
  menuAt = i;
  menu.hidden = i < 0;
  items.forEach((el, k) => el.classList.toggle('on', k === i));
}
function taunt(i) {
  const character = me.userData.character;
  showMenu(-1);
  if (!character || state.myDead >= 0 || performance.now() / 1000 < state.tauntUntil) return;
  state.tauntUntil = performance.now() / 1000 + character.userData.taunt(i);
  state.net?.send('taunt', { i });
}
items.forEach((el, k) => el.addEventListener('click', () => taunt(k)));
document.getElementById('taunt').addEventListener('click', e => { showMenu(menuAt < 0 ? 0 : -1); e.target.blur(); });
addEventListener('keydown', e => {
  if (menuAt >= 0) {      // the taunt menu has the keyboard: up / down to choose, Enter to play, Y or Esc to close
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') showMenu((menuAt + (e.code === 'ArrowDown' ? 1 : items.length - 1)) % items.length);
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') taunt(menuAt);
    else if (e.code === 'KeyY' || e.code === 'Escape') showMenu(-1);
    else return;
    e.preventDefault(); return;
  }
  keys[e.code] = true;
  state.fighting = true;                 // the opponent waits for your first input
  if (e.code === 'KeyV') state.firstPerson = !state.firstPerson;
  if (e.code === 'KeyY' && !e.repeat) showMenu(0);
  if (e.code === 'KeyR') reload();
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const touch = matchMedia('(pointer: coarse)').matches;   // a phone or tablet: on-screen controls, no pointer lock
state.noLock = touch;
let dragged = 0;
function look(dx, dy) {
  const sens = (state.scoped ? .0022 * ZOOM[state.zoom] / 70 : .0022) * sensitivity(state.scoped ? cfg.scope : cfg.aim);
  state.yaw -= dx * sens;
  state.pitch = THREE.MathUtils.clamp(state.pitch - dy * sens, -1.2, 1.2);
}
addEventListener('mousedown', e => {
  if (touch) return;               // taps also send mouse events; the on-screen buttons handle them
  dragged = 0;
  state.fighting = true;
  if (!document.pointerLockElement && !state.noLock) return renderer.domElement.requestPointerLock()?.catch(() => state.noLock = true);
  if (e.button === 0 && !state.noLock) fire();
  if (e.button === 2) { state.scoped = !state.scoped; sfx.click(); }
});
document.addEventListener('pointerlockerror', () => state.noLock = true);
addEventListener('mouseup', e => { if (!touch && state.noLock && e.button === 0 && dragged < 5) fire(); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (state.scoped) state.zoom = e.deltaY < 0 ? 1 : 0; });
addEventListener('mousemove', e => {
  const dragging = state.noLock && e.buttons & 1;
  if (!document.pointerLockElement && !dragging) return;
  dragged += Math.abs(e.movementX) + Math.abs(e.movementY);
  look(e.movementX, e.movementY);
});
if (touch) {
  document.body.classList.add('touch');
  document.querySelector('p').textContent = 'العصاية على الشمال للحركة (زقّها للآخر عشان تجري) · اسحب في أي حتة للتصويب';
  document.getElementById('taunt').textContent = '😜 استفزاز';
  makeTouch(document.getElementById('touch'), {
    keys, fire,
    look: (dx, dy) => look(dx * 2.5, dy * 2.5),     // a thumb travels far less than a mouse
    scope: () => { state.scoped = !state.scoped; sfx.click(); },
    zoom: () => state.zoom = state.zoom ? 0 : 1,
    pause: () => openPause(),
  });
}

document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) openPause(); });
addEventListener('keydown', e => {
  if (e.code !== 'Escape' || e.repeat) return;
  if (state.paused) { if (performance.now() - state.pausedAt > 300) closePause(); }       // some browsers send Esc as well as the lock change
  else if (menuAt < 0 && !document.pointerLockElement) openPause();
});
