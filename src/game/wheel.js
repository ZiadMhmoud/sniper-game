// عجلة الأسلحة: امسك Q ووجّه بالماوس وسيب (أو اضغط على القطعة). الأرقام وبكرة الماوس بتبدّل من غيرها
import { items, select, current, currentIndex, THROW_LABELS, mag } from './arsenal.js';
import { STAT_LABELS } from '../menu/menu-data.js';
import { state, $ } from './state.js';

const ICONS = {
  rifle: '<path d="M2 24h20l4-4h14v-5h10v5h6l2 3h16v3H58l-3 4H42l-4 9h-7l3-9h-8l-6 6H2z"/>',
  grenade: '<path d="M34 8h12v6h8v5h-7l-1 3a15 15 0 1 1-12 0v-3h-2z"/>',
  brick: '<path d="M14 14h24v10H14zm27 0h25v10H41zM14 27h12v10H14zm15 0h24v10H29zm27 0h10v10H56z"/>',
  molotov: '<path d="M36 17h8v7l5 7v13H31V31l5-7zM38 14c-4-5 1-7 2-12 6 5 6 10 2 12z"/>',
};
const icon = item => item.icon ? `<img src="${item.icon}" alt="">` : `<svg viewBox="0 0 80 48" aria-hidden="true">${ICONS[item.kind]}</svg>`;

// a shop picture is a rifle in the middle of a pale card: keep only what differs from the card, in white, cropped to it
function silhouette(img) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  const w = (canvas.width = img.naturalWidth), h = (canvas.height = img.naturalHeight);
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h), p = data.data, card = [p[0], p[1], p[2], p[3]];
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < p.length; i += 4) {
    const gun = p[i + 3] > 127 && (card[3] < 128 || Math.abs(p[i] - card[0]) + Math.abs(p[i + 1] - card[1]) + Math.abs(p[i + 2] - card[2]) > 40);
    p.set(gun ? [239, 230, 212, 255] : [0, 0, 0, 0], i);
    if (!gun) continue;
    const x = (i / 4) % w, y = Math.floor(i / 4 / w);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x1 < x0) return;                              // an empty picture: the drawn icon stays
  g.putImageData(data, 0, 0);
  const cut = document.createElement('canvas');
  cut.width = x1 - x0 + 1; cut.height = y1 - y0 + 1;
  cut.getContext('2d').drawImage(canvas, -x0, -y0);
  return cut.toDataURL();
}
for (const item of items) if (item.pic) {
  const img = new Image();
  img.onload = () => (item.icon = silhouette(img));
  img.src = item.pic;
}
const note = item => `\u2066${item.kind === 'rifle' ? `${item === current() ? state.ammo : item.ammo} / ${mag}` : `× ${item.left}`}\u2069`;   // isolated: "3 / 5" must not flip to "5 / 3"

const root = $('wheel'), R = 190, HUB = 72;
const point = (angle, r) => `${(Math.sin(angle) * r).toFixed(1)} ${(-Math.cos(angle) * r).toFixed(1)}`;
const slice = 2 * Math.PI / items.length;
const wedge = i => {
  const a = (i - .5) * slice + .012, b = (i + .5) * slice - .012, big = slice > Math.PI ? 1 : 0;
  return `M${point(a, HUB)} L${point(a, R)} A${R} ${R} 0 ${big} 1 ${point(b, R)} L${point(b, HUB)} A${HUB} ${HUB} 0 ${big} 0 ${point(a, HUB)}Z`;
};
root.innerHTML = `<div class="disc"><svg viewBox="-200 -200 400 400">${items.map((_, i) => `<path d="${wedge(i)}" data-i="${i}"/>`).join('')}</svg>${
  items.map((_, i) => `<div class="slot" style="left:${50 + Math.sin(i * slice) * 33}%;top:${50 - Math.cos(i * slice) * 33}%"></div>`).join('')
}<div class="hub"></div></div>`;
const wedges = [...root.querySelectorAll('path')], slots = [...root.querySelectorAll('.slot')], hub = root.querySelector('.hub');

let over = 0, x = 0, y = 0;                        // over: the lit wedge; x, y: a virtual cursor while the mouse is locked
function light(i) {
  over = i;
  wedges.forEach((w, k) => { w.classList.toggle('over', k === i); w.classList.toggle('held', k === currentIndex()); });
  const item = items[i], labels = item.kind === 'rifle' ? STAT_LABELS : THROW_LABELS;
  hub.innerHTML = `<b>${item.name}</b>` + item.stats.map((v, k) => `<span>${labels[k]}<i><em style="width:${v}%"></em></i></span>`).join('');
}
export function openWheel() {
  if (state.wheel || state.paused || state.matchOver || state.myDead >= 0 || $('loading') || $('waiting').classList.contains('on')) return;
  state.wheel = true; x = y = 0;
  slots.forEach((el, i) => (el.innerHTML = `${icon(items[i])}<small>${items[i].kind === 'rifle' ? items[i].name : note(items[i])}</small><small>${items[i].kind === 'rifle' ? note(items[i]) : items[i].name}</small>`));
  light(currentIndex());
  root.hidden = false;
}
export function closeWheel(choose = false) {
  if (!state.wheel) return;
  state.wheel = false; root.hidden = true;
  if (choose) select(over);
}
export function aimWheel(dx, dy) {                 // mouse movement while the pointer is locked
  x += dx; y += dy;
  const far = Math.hypot(x, y);
  if (far > 120) { x *= 120 / far; y *= 120 / far; }
  if (far > 28) light((Math.round(Math.atan2(x, -y) / slice) + items.length) % items.length);
}
export const cycle = way => select((currentIndex() + way + items.length) % items.length);

// a finger or a free mouse picks a wedge directly
for (const w of wedges) {
  w.addEventListener('pointerenter', () => light(Number(w.dataset.i)));
  w.addEventListener('pointerdown', e => { e.preventDefault(); light(Number(w.dataset.i)); closeWheel(true); });   // no mouse click after it: that would shoot
}
// a click on the wheel or its button never reaches the game: it would lock the mouse or shoot
for (const t of ['mousedown', 'mouseup', 'pointerdown']) for (const el of [root, $('wheelBtn')]) el.addEventListener(t, e => e.stopPropagation());
$('wheelBtn').addEventListener('click', e => { e.currentTarget.blur(); openWheel(); });
root.addEventListener('pointerdown', e => { e.preventDefault(); if (e.target === root) closeWheel(); });
addEventListener('keydown', e => {
  if (e.code === 'KeyQ' && !e.repeat) openWheel();
  const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
  if (n && !state.paused && !e.repeat) { closeWheel(); select(n - 1); }
});
addEventListener('keyup', e => { if (e.code === 'KeyQ') closeWheel(true); });
// middle button: held, aimed and let go it picks like Q; a plain click leaves the wheel open for a second click
addEventListener('mouseup', e => { if (e.button === 1 && over !== currentIndex()) closeWheel(true); });
addEventListener('blur', () => closeWheel());
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) closeWheel(); });
