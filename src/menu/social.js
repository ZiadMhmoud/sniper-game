// الأصدقاء والطلبات وأفضل 10 (بيكلموا server/api.js بالـtoken المحفوظ)
import { $, toast, el, btn } from './ui.js';
import { me } from './session.js';
import { screens, open } from './nav.js';
import { api, token } from '../shared/api-client.js';

// ---- social: friends, requests, top 10 (all talk to api.js through the saved token)

const SOCIAL = [['friends', 'الأصدقاء'], ['requests', 'الطلبات'], ['leader', 'أفضل 10']];
let pending = 0;
function drawTabs(on) {
  document.querySelectorAll(`#${on} .stabs`).forEach((nav) => nav.replaceChildren(...SOCIAL.map(([id, t]) => {
    const b = el('button', 'stab' + (id === on ? ' on' : ''), t);
    b.type = 'button';
    if (id === 'requests' && pending) b.append(el('span', 'badge', pending));
    b.onclick = () => open(id);
    return b;
  })));
}
const offline = (box, msg) => box.replaceChildren(el('p', 'note', msg));
const needLogin = (box) => (token() ? false : (offline(box, 'سجّل دخول بحساب (والسيرفر شغال) عشان الأصدقاء وأفضل 10.'), true));
export async function refreshBadge() {
  if (!token()) return;
  try {
    pending = (await api('GET', '/requests')).incoming.length;
    $('homebadge').textContent = pending; $('homebadge').hidden = !pending;
  } catch { /* shown when a social screen opens */ }
}
const rowOf = (name, sub, ...btns) => {
  const r = el('div', 'frow'), t = el('div', 'ft');
  t.append(el('b', '', name), el('span', 'sub', sub));
  r.append(el('div', 'av', [...name][0]), t, ...btns);
  return r;
};

async function run(fn, after) { try { await fn(); await after(); } catch (e) { toast(e.message); } }

async function renderFriends() {
  drawTabs('friends');
  const box = $('flist');
  if (needLogin(box)) return;
  try {
    const list = await api('GET', '/friends');
    await refreshBadge(); drawTabs('friends');
    box.replaceChildren(...(list.length ? list.map((f) => rowOf(f.name, `${f.online ? 'أونلاين' : 'أوفلاين'} · المستوى ${f.level}`, btn('تحدّي', f.online ? 'mini p' : 'mini ghost', () => { open('online'); toast('ابعت الكود لـ' + f.name + ' وخليه يدخل بيه'); }), btn('حذف', 'mini ghost', () => confirm('تشيل ' + f.name + ' من أصحابك؟') && run(() => api('POST', '/unfriend', { name: f.name }), renderFriends)))) : [el('p', 'note', 'لسه معندكش أصدقاء. ابعت طلب من الجنب.')]), el('span', 'note', list.filter((f) => f.online).length + ' من ' + list.length + ' أونلاين دلوقتي'));
  } catch (e) { offline(box, e.message); }
}
$('fsend').onclick = () => run(async () => { await api('POST', '/request', { name: $('fname').value.trim() }); $('fname').value = ''; toast('اتبعت الطلب'); }, renderFriends);

async function renderRequests() {
  drawTabs('requests');
  if (needLogin($('rin'))) return;
  try {
    const r = await api('GET', '/requests');
    pending = r.incoming.length; drawTabs('requests'); $('homebadge').hidden = !pending; $('homebadge').textContent = pending;
    const again = () => renderRequests();
    $('rin').replaceChildren(...(r.incoming.length ? r.incoming.map((x) => rowOf(x.name, 'المستوى ' + x.level, btn('قبول', 'mini p', () => run(() => api('POST', '/accept', { name: x.name }), again)), btn('رفض', 'mini ghost', () => run(() => api('POST', '/decline', { name: x.name }), again)))) : [el('p', 'note', 'مفيش طلبات جديدة.')]));
    $('rout').replaceChildren(...(r.outgoing.length ? r.outgoing.map((x) => rowOf(x.name, 'مستني الرد', btn('إلغاء', 'mini ghost', () => run(() => api('POST', '/cancel', { name: x.name }), again)))) : [el('p', 'note', 'مفيش طلبات مبعوتة.')]));
  } catch (e) { offline($('rin'), e.message); $('rout').replaceChildren(); }
}

async function renderLeader() {
  drawTabs('leader');
  const box = $('toplist'), mine = $('mine');
  mine.hidden = true;
  if (needLogin(box)) return;
  try {
    const { top, me: you } = await api('GET', '/top');
    const row = (rank, u, cls) => { const r = el('div', 'trow ' + (cls ?? '') + (rank <= 3 ? ' hi' : '')); r.append(el('b', 'rk', rank), el('span', 'tn', u.name), el('span', 'sub', 'م ' + u.level + ' · ' + u.wins + ' فوز'), el('b', 'tw', u.kills + ' قتلة')); return r; };
    const col = (a, from) => { const c = el('div', 'tcol'); c.append(...a.map((u, i) => row(from + i + 1, u))); return c; };
    box.replaceChildren(col(top.slice(0, 5), 0), col(top.slice(5), 5));
    mine.replaceChildren(...row(you.rank, { ...you, name: 'إنت' }, 'me').children); mine.className = 'trow me'; mine.hidden = false;
  } catch (e) { offline(box, e.message); }
}

// keep this player shown as online while the menu is open
setInterval(() => token() && me && api('POST', '/sync', { level: me.level }).then(refreshBadge, () => {}), 30_000);

Object.assign(screens, { friends: renderFriends, requests: renderRequests, leader: renderLeader });
