// شاشة الشخصية واللبس وشاشة السلاح: شراء وتجهيز
import { $, toast } from './ui.js';
import { me, save, showCoins, storeSession } from './session.js';
import { api } from '../shared/api-client.js';
import { pickProgress } from '../shared/progress.js';
import { screens } from './nav.js';
import { CHARS, OUTFITS, GUNS, STAT_LABELS } from './menu-data.js';

export const owns = (kind, i) => me.owned[kind].includes(i);
// characters are bought and put on by the server only
let busy = false;
export async function activateChar(i, equip = true) {
  if (!me.token) return toast('الشخصيات بتتفعّل من السيرفر: سجّل دخول وهو شغال'), false;
  if (busy) return false;
  busy = true;
  try {
    await api('POST', '/progress', { progress: pickProgress(me) });   // the coins earned on this device go up first
    const { progress } = await api('POST', '/char', { i, equip });
    Object.assign(me, progress);
    storeSession(me);
    showCoins();
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  } finally { busy = false; }
}

function act(kind, list, i, after) {
  if (kind === 'char') return void activateChar(i).then((ok) => ok && after());
  const item = list[i];
  if (!owns(kind, i)) {
    if (me.coins < item.price) return toast('عملات مش كفاية');
    me.coins -= item.price;
    me.owned[kind].push(i);
    showCoins();
  }
  me.loadout[kind] = i;
  save();
  after();
}
const status = (kind, i, price) => (me.loadout[kind] === i ? 'مجهّز' : owns(kind, i) ? 'ملكك' : price + ' عملة');
const label = (kind, i, price) => (me.loadout[kind] === i ? 'مجهّز' : owns(kind, i) ? 'تجهيز' : `شراء بـ ${price} عملة`);

let tab = 'char';
const pick = { char: 0, outfit: 0, weapon: 0 }; // highlighted card, not necessarily equipped
const LISTS = { char: CHARS, outfit: OUTFITS };
// what the 3D preview wears: the highlighted card on top of what is equipped
export const previewLoadout = () => ({ ...me.loadout, [tab]: pick[tab] });

function renderChar() {
  const list = LISTS[tab];
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('cgrid').replaceChildren(...list.map((x, i) => {
    const b = document.createElement('button');
    b.className = 'card' + (i === pick[tab] ? ' sel' : '');
    b.innerHTML = `<i style="background:${x.c}"></i><b>${x.name}</b><small>${status(tab, i, x.price)}</small>`;
    b.onclick = () => { pick[tab] = i; renderChar(); };
    return b;
  }));
  const i = pick[tab];
  $('cact').textContent = label(tab, i, list[i].price);
  $('cact').disabled = me.loadout[tab] === i;
  $('cact').onclick = () => act(tab, list, i, renderChar);
}
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; pick[tab] = me.loadout[tab]; renderChar(); }));

function renderWeapon() {
  const i = pick.weapon, g = GUNS[i];
  $('glist').replaceChildren(...GUNS.map((x, j) => {
    const b = document.createElement('button');
    b.className = 'gun' + (j === i ? ' sel' : '');
    b.innerHTML = `<b>${x.name}</b><small>${status('weapon', j, x.price)}</small>`;
    b.onclick = () => { pick.weapon = j; renderWeapon(); };
    return b;
  }));
  const img = $('gimg');
  img.className = 'gunimg' + (g.img ? ' svd' : '');
  img.textContent = g.img || g.pic ? '' : 'صورة السلاح';
  img.style.background = g.pic ? `url(${g.pic}) 26px -120px / 340px auto no-repeat #e8ecf4` : '';
  $('gstats').innerHTML = g.v.map((v, k) => `<div><span>${STAT_LABELS[k]}</span><div class="bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`).join('');
  $('gact').textContent = label('weapon', i, g.price);
  $('gact').disabled = me.loadout.weapon === i;
  $('gact').onclick = () => act('weapon', GUNS, i, renderWeapon);
}

screens.char = () => { pick[tab] = me.loadout[tab]; renderChar(); };
screens.weapon = () => { pick.weapon = me.loadout.weapon; renderWeapon(); };
