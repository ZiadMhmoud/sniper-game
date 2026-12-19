// اللي معاك في الماتش: كل قناصة اشتريتها، والحاجات اللي بتترمي. ومين فيهم في إيدك
import { GUNS, cooldownOf } from '../menu/menu-data.js';
import { state, MAG } from './state.js';
import { getRulePolicy } from './rules.js';

// count: كام واحدة في كل حياة
export const THROWS = [
  { kind: 'grenade', name: 'قنبلة', count: 2, stats: [95, 60, 45] },
  { kind: 'brick', name: 'طوبة', count: 5, stats: [30, 10, 85] },
  { kind: 'molotov', name: 'مولوتوف', count: 2, stats: [65, 55, 45] },
];
export const THROW_LABELS = ['الضرر', 'المساحة', 'سرعة الرمي'];
export const mag = getRulePolicy(state).mag(MAG);
// why an item cannot be picked or used right now, or ''
export const locked = item => getRulePolicy(state).lockReason(item);

// المتجر بيعرض [المدى، سرعة التعبئة، ثبات اليد]: المدى = سكوب أقرب، والثبات = ترنح أقل
const rifle = gun => ({
  kind: 'rifle', name: gun.name, pic: gun.pic, stats: gun.v, ammo: mag,
  cooldown: cooldownOf(gun), zoom: 1.7 - gun.v[0] / 100, sway: 1.6 - gun.v[2] / 100,
});

let saved; try { saved = JSON.parse(localStorage.getItem('sniper.session')); } catch {}
const owned = [...new Set([0, ...(saved?.owned?.weapon ?? [])])].filter(i => GUNS[i]).sort((a, b) => a - b);

export const items = [...owned.map(i => rifle(GUNS[i])), ...THROWS.map(t => ({ ...t, left: t.count }))];
let index = Math.max(0, owned.indexOf(saved?.loadout?.weapon));
let lastRifle = items[index];                       // state.ammo belongs to this one

state.ammo = mag;
export const current = () => items[index];
export const currentIndex = () => index;
export const gunNow = () => lastRifle;              // the rifle in hand, or the one put away to throw something

export function select(i) {
  const next = items[i];
  if (!next || i === index || state.myDead >= 0) return false;
  if (locked(next)) { state.message = locked(next); return false; }
  lastRifle.ammo = state.ammo;                      // each rifle keeps its own magazine
  index = i;
  if (next.kind === 'rifle') { lastRifle = next; state.ammo = next.ammo; }
  state.scoped = false; state.zoom = 0;
  state.cooldown = Math.max(state.cooldown, .6);    // drawing it takes a moment, and switching never skips a reload
  state.message = next.name;
  return true;
}
export function refill() {                          // a new life
  for (const item of items) if (item.kind === 'rifle') item.ammo = mag; else item.left = item.count;
  state.ammo = mag;
}
