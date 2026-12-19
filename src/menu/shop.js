// المتجر
import { $, toast } from './ui.js';
import { me, save, showCoins } from './session.js';
import { screens } from './nav.js';
import { owns, activateChar } from './loadout.js';
import { CHARS, OUTFITS, GUNS } from './menu-data.js';

// ---- shop: every item in one place, buy only
let shopTab = 'char';
const SHOP = { char: CHARS, outfit: OUTFITS, weapon: GUNS };
function renderShop() {
  document.querySelectorAll('[data-shop]').forEach((b) => b.classList.toggle('on', b.dataset.shop === shopTab));
  $('sgrid').replaceChildren(...SHOP[shopTab].map((x, i) => {
    const b = document.createElement('button');
    b.className = 'card';
    b.innerHTML = `<i style="background:${x.c ?? '#2a3038'}"></i><b>${x.name}</b><small>${owns(shopTab, i) ? 'ملكك' : x.price + ' عملة'}</small>`;
    b.disabled = owns(shopTab, i);
    b.onclick = async () => {
      if (me.coins < x.price) return toast('عملات مش كفاية');
      if (shopTab === 'char') {
        if (await activateChar(i, false)) { renderShop(); toast('اشتريت ' + x.name); }
        return;
      }
      me.coins -= x.price; me.owned[shopTab].push(i); save(); showCoins(); renderShop(); toast('اشتريت ' + x.name);
    };
    return b;
  }));
}
document.querySelectorAll('[data-shop]').forEach((b) => (b.onclick = () => { shopTab = b.dataset.shop; renderShop(); }));

screens.shop = renderShop;
