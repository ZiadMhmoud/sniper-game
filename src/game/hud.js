// واجهة الماتش: الدم والذخيرة والنقط، شاشة التحميل، الإيقاف المؤقت، استنى الخصم، ونتيجة الماتش
import * as THREE from 'three';
import * as sfx from '../effects/sfx.js';
import { settings, saveSettings } from '../shared/settings.js';
import { renderer, cfg } from './renderer.js';
import { foe } from './actors.js';
import { exposed } from './opponent.js';
import { newGame } from './match.js';
import { startGyro } from './aim.js';
import { askBrain } from './learning.js';
import { current, mag } from './arsenal.js';
import { state, $ } from './state.js';
import { on } from './events.js';
import { getRulePolicy } from './rules.js';
import { getMode } from './modes.js';

// ردود فعل الواجهة على أحداث اللعب (DIP): combat.js لا يلمس الـ DOM مباشرة
on('hurt', () => {
  const flash = $('hurt');
  if (!flash) return;
  flash.style.opacity = 1;
  clearTimeout(flash._t);
  flash._t = setTimeout(() => (flash.style.opacity = 0), 250);
});

$('rAgain').onclick = () => { $('result').classList.remove('on'); newGame(); state.net?.send('new'); };
$('rHome').onclick = () => { location.href = './menu.html'; };
for (const t of ['mousedown', 'mouseup', 'wheel']) $('result').addEventListener(t, e => e.stopPropagation());
$('rounds').innerHTML = '<svg viewBox="0 0 10 30" aria-hidden="true"><path class="tip" d="M5 0C8 3 9 7 9 11H1c0-4 1-8 4-11z"/><path d="M1 12h8v13H1zM0 27h10v3H0z"/></svg>'.repeat(mag);
if (state.daily) {
  $('ruleChip').textContent = getRulePolicy(state).chipLabel(state.daily);
  $('ruleChip').hidden = false;
}
$('rShare').onclick = async () => {
  const text = $('rText').textContent;
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); $('rShare').textContent = 'اتنسخت'; } }
  catch (e) { if (e.name !== 'AbortError') $('rShare').textContent = 'انسخها من فوق'; }   // no clipboard over plain http
};
let drawn = '', toastUntil = 0;
export const redrawHud = () => { drawn = ''; };      // for the self test
export function drawHud() {
  document.querySelector('p').hidden = state.fighting;     // the help goes away once you start
  if (state.message) { $('toast').textContent = state.message; toastUntil = state.time + 2.2; state.message = ''; }
  $('toast').classList.toggle('on', state.time < toastUntil);
  state.inSight = exposed();
  const held = current(), thrown = held.kind !== 'rifle';
  const now = [state.myScore, state.foeScore, Math.max(0, state.myHp), Math.max(0, state.hp), thrown ? held.left : state.ammo, state.cooldown > 0, !state.inSight, state.winded > 0, held.name];
  if (String(now) === drawn) return;          // touch the page only when something changed
  drawn = String(now);
  const [mine, theirs, health, enemy, left, waiting, hiding, tired, name] = now;
  $('points').textContent = mine + ' : ' + theirs;
  $('hpText').textContent = health;
  $('health').dataset.level = health > 60 ? '' : health > 30 ? 'mid' : 'crit';
  $('hpBar').style.setProperty('--v', health + '%');           // the pale trail follows it
  for (const [id, value] of [['hpBar', health], ['foeBar', enemy]]) {
    $(id).firstElementChild.style.width = value + '%';
    $(id).classList.toggle('low', id === 'foeBar');
  }
  $('ammoText').textContent = left;
  $('gunName').textContent = name;
  $('ammoState').textContent = thrown ? '×' : '/ ' + mag;
  $('hawineHud').hidden = true;
  getMode(state.mode)?.hud?.(state);
  $('ammo').classList.toggle('busy', waiting);             // reloading, or working the bolt
  $('ammo').classList.toggle('last', !thrown && left <= 1);
  $('rounds').hidden = thrown;
  [...$('rounds').children].forEach((round, i) => round.classList.toggle('used', i >= left));
  $('hidden').hidden = !hiding;
  $('winded').hidden = !tired;
}
// ---------- loading screen: closes when the assets are in, the frame rate holds 60 and the opponent is ready ----------
const load = { total: 1, loaded: 0, last: performance.now(), frames: [], shown: 0, since: 0, start: performance.now() };
THREE.DefaultLoadingManager.onStart = THREE.DefaultLoadingManager.onProgress = (url, loaded, total) => { Object.assign(load, { loaded, total, last: performance.now() }); };
export function loadingTick() {
  const el = $('loading');
  if (!el || el.classList.contains('done')) return;
  const now = performance.now();
  load.frames.push(now); while (load.frames.length > 60) load.frames.shift();
  const fps = load.frames.length > 10 ? 1000 * (load.frames.length - 1) / (now - load.frames[0]) : 0;
  const assets = load.loaded >= load.total && now - load.last > 700;            // nothing new requested for a moment
  const modeReady = getMode(state.mode)?.ready;
  const bot = state.online !== null || (modeReady ? modeReady() : !!foe.userData.character);
  load.since ||= assets && bot ? now : 0;
  const steady = fps >= 58 || (load.since && now - load.since > 10000);          // a slow machine is let in after 10 s
  const p = .6 * Math.min(1, load.loaded / load.total) + .25 * (assets ? Math.min(1, fps / 60) : 0) + .15 * (bot ? 1 : 0);
  load.shown = Math.max(load.shown, steady && assets && bot ? 1 : Math.min(p, .99));
  $('lfill').style.width = load.shown * 100 + '%'; $('lpct').textContent = Math.round(load.shown * 100) + '%';
  $('lstate').textContent = !assets ? 'بنحمّل الموارد' : !bot ? 'بنجهّز الخصم' : fps < 58 ? 'بنثبّت الأداء (' + Math.round(fps) + ' إطار/ث)' : 'جاهز';
  if (load.shown >= 1 && now - load.start > 1200) { if (state.online === null) { state.fighting = true; if (!state.quick) askBrain(); state.message = state.daily?.hint ?? state.message; }   // the bot starts as soon as the screen opens
    el.classList.add('done'); setTimeout(() => el.remove(), 700); }
}
// ---------- pause (Esc) and waiting-for-opponent overlays
export const ov = (id, on) => $(id).classList.toggle('on', on);
for (const id of ['pause', 'waiting']) for (const t of ['mousedown', 'mouseup', 'wheel']) $(id).addEventListener(t, e => e.stopPropagation());
export function openPause() {
  if (state.paused || state.matchOver || $('loading') || $('waiting').classList.contains('on')) return;
  state.paused = true; state.pausedAt = performance.now();
  $('pRound').textContent = 'الجولة ' + (state.myScore + state.foeScore + 1);
  $('pScore').textContent = state.myScore + ' : ' + state.foeScore;
  $('pNote').hidden = state.online === null;
  $('pSet').hidden = true; ov('pause', true);
}
export function closePause() {
  if (!state.paused) return;
  state.paused = false; ov('pause', false);
  if (!state.noLock) renderer.domElement.requestPointerLock()?.catch?.(() => {});   // right after Esc the browser may refuse; a click locks again
}
$('pResume').onclick = closePause;
$('pExit').onclick = () => { location.href = './menu.html'; };
$('pSettings').onclick = () => {
  const box = $('pSet'); box.hidden = !box.hidden;
  for (const k of ['volume', 'aim', 'scope', 'scope2', 'smooth', 'gyroSens']) {
    const el = $('p-' + k); el.value = cfg[k];
    el.oninput = () => { cfg[k] = Number(el.value); saveSettings({ ...settings(), [k]: cfg[k] }); if (k === 'volume') sfx.setVolume(cfg.volume); };   // applies at once
  }
  const gyro = $('p-gyro'); gyro.checked = cfg.gyro;
  gyro.onchange = () => { cfg.gyro = gyro.checked; saveSettings({ ...settings(), gyro: cfg.gyro }); startGyro(); };
};
export function waiting(text) {
  document.getElementById('wState').textContent = text;
  document.getElementById('waiting').classList.add('on');
}
{
  const code = new URLSearchParams(location.search).get('room');
  $('wCode').replaceChildren(...(/^[A-Z0-9]{4}$/.test(code ?? '') ? [...code].map(c => Object.assign(document.createElement('b'), { textContent: c })) : [Object.assign(document.createElement('span'), { className: 'sub', textContent: 'ماتش عام: أول لاعب يدخل يلعب معاك' })]));
  $('wCopy').hidden = !code;
  $('wCopy').onclick = () => navigator.clipboard.writeText(code).then(() => { $('wCopy').textContent = 'اتنسخ'; }, () => {});
  $('wCancel').onclick = () => { location.href = './menu.html'; };
}
