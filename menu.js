import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/noto-kufi-arabic/800.css';
import './menu.css';
import { mountScene } from './menu-scene.js';
import { CHARS, OUTFITS, GUNS, STAT_LABELS, START, REWARDS, MISSIONS, QUALITY } from './menu-data.js';
import { settings, saveSettings } from './settings.js';
import { XP_PER_LEVEL, pushProgress } from './progress.js';
import { api, token } from './api-client.js';
import './register-sw.js';

const $ = (id) => document.getElementById(id);
const KEY = 'sniper.session';

sessionStorage.setItem('sniper.menu', '1');   // lets index.html know the player came through the menu
mountScene($('scene'));

// The 844x390 stage scales to the window, like most landscape mobile games.
const fit = () => document.documentElement.style.setProperty('--s', Math.min(innerWidth / 844, innerHeight / 390));
addEventListener('resize', fit);
fit();

// ---- session. shortcut: browser-only stub, no server yet and no password check; swap for real auth (JWT) when the API exists.
let me = null; // the signed-in session; mutate then save()
const withDefaults = (s) => ({ ...structuredClone(START), ...s });
const getSession = () => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return s && withDefaults(s); } catch { return null; } };
const save = () => { me.updated = Date.now(); localStorage.setItem(KEY, JSON.stringify(me)); pushProgress(me); };
// bring in the account's progress when the server has a newer copy than this device (or send ours if it has none)
async function syncProgress(s) {
  try {
    const { progress } = await api('GET', '/progress', null, s.token);
    if (progress && progress.updated > (s.updated ?? 0)) { Object.assign(s, withDefaults(progress)); localStorage.setItem(KEY, JSON.stringify(s)); }
    else if (!progress || progress.updated < (s.updated ?? 0)) pushProgress(s);
  } catch { /* offline: keep the local copy */ }
  return s;
}
const saveSession = (name) => { me = withDefaults({ name, level: 1, xp: 0, coins: 0 }); save(); return me; };

function validate(user, pass) {
  if (!/^[\p{L}\p{N}_-]{3,16}$/u.test(user)) return 'اسم المستخدم من 3 لـ16 حرف أو رقم';
  if (pass.length < 6) return 'كلمة السر لازم تكون 6 حروف على الأقل';
  return '';
}

// ---- screens
function show(id) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === id));
  document.body.className = 'on-' + id;
}
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 1800);
}
const showCoins = () => document.querySelectorAll('.coinval').forEach((el) => (el.textContent = me.coins));
function enterHome(s) {
  queueMicrotask(() => token() && api('POST', '/sync', { level: s.level }).then(refreshBadge, () => {}));
  me = s;
  $('name').textContent = s.name;
  $('lvl').textContent = 'المستوى ' + s.level;
  showCoins();
  $('xpfill').style.width = (s.xp / XP_PER_LEVEL) * 100 + '%';
  $('xptext').textContent = `${s.xp}/${XP_PER_LEVEL} XP`;
  show('home');
}

// ---- splash: bar fills while fonts and the hero image load (at least ~1.2s so it does not flash)
const heroReady = new Promise((res) => { const i = new Image(); i.onload = i.onerror = res; i.src = new URL('./sniper-design.png', import.meta.url).href; });
const ready = Promise.all([document.fonts.ready, heroReady]).then(() => true);
let done = false, p = 0;
ready.then(() => (done = true));
const timer = setInterval(() => {
  p = Math.min(done ? 100 : 90, p + 3 + Math.random() * 5);
  $('load').style.width = p + '%';
  if (p >= 100) { clearInterval(timer); $('tap').hidden = false; $('tap').focus(); }
}, 80);
const proceed = async () => {
  if ($('tap').hidden) return;
  const s = getSession();
  if (s?.token) {
    // a token the server no longer knows (expired or logged out elsewhere) sends the player back to the login screen
    try { await api('GET', '/me', null, s.token); } catch (e) { if (e.status === 401) { localStorage.removeItem(KEY); return show('login'); } }
  }
  s ? enterHome(s?.token ? await syncProgress(s) : s) : show('login');
};
$('tap').onclick = proceed;
addEventListener('keydown', (e) => { if (e.key === 'Enter' && $('splash').classList.contains('active')) proceed(); });

// ---- login
let mode = 'login';
document.querySelectorAll('.tab').forEach((b) => (b.onclick = () => {
  mode = b.dataset.mode;
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === b));
  $('submit').textContent = mode === 'login' ? 'دخول' : 'إنشاء الحساب';
  $('err').textContent = '';
}));
$('form').onsubmit = async (e) => {
  e.preventDefault();
  const user = $('user').value.trim(), pass = $('pass').value;
  const err = validate(user, pass);
  $('err').textContent = err;
  if (err) return;
  $('submit').disabled = true;
  try {
    const r = await api('POST', mode === 'login' ? '/login' : '/register', { name: user, pass }, null);
    const s = saveSession(r.user.name);
    s.token = r.token; s.updated = 0; localStorage.setItem(KEY, JSON.stringify(s));
    enterHome(await syncProgress(s));
  } catch (e2) {
    // the server is down: play offline (no friends or leaderboard); a wrong password or taken name stays an error
    if (/السيرفر/.test(e2.message)) { toast('السيرفر مش شغال، هتلعب أوفلاين'); enterHome(saveSession(user)); }
    else $('err').textContent = e2.message;
  } finally { $('submit').disabled = false; }
};

// ---- home
document.querySelectorAll('[data-soon]').forEach((b) => (b.onclick = () => toast('قريباً')));
$('gear').onclick = (e) => { e.stopPropagation(); $('dd').hidden = !$('dd').hidden; };
addEventListener('click', () => ($('dd').hidden = true));
$('logout').onclick = () => {
  if (token()) api('POST', '/logout').catch(() => {});   // the token stops working on the server, not just here
  localStorage.removeItem(KEY); $('pass').value = ''; show('login');
};

// ---- character / outfit / weapon screens
document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { showCoins(); open(b.dataset.go); }));
document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => show('home')));

const owns = (kind, i) => me.owned[kind].includes(i);
function act(kind, list, i, after) {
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

function open(id) {
  if (id === 'char') { pick[tab] = me.loadout[tab]; renderChar(); }
  else if (id === 'weapon') { pick.weapon = me.loadout.weapon; renderWeapon(); }
  else if (id === 'shop') renderShop();
  else if (id === 'progress') renderProgress();
  else if (id === 'friends') renderFriends();
  else if (id === 'requests') renderRequests();
  else if (id === 'leader') renderLeader();
  else if (id === 'online') { newCode(); id = 'online-screen'; }
  else if (id === 'settings') renderSettings();
  show(id);
}

// ---- social: friends, requests, top 10 (all talk to api.js through the saved token)
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls ?? '', textContent: text ?? '' });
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
async function refreshBadge() {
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
const btn = (text, cls, fn) => Object.assign(el('button', cls, text), { type: 'button', onclick: fn });
async function run(fn, after) { try { await fn(); await after(); } catch (e) { toast(e.message); } }

async function renderFriends() {
  drawTabs('friends');
  const box = $('flist');
  if (needLogin(box)) return;
  try {
    const list = await api('GET', '/friends');
    await refreshBadge(); drawTabs('friends');
    box.replaceChildren(...(list.length ? list.map((f) => rowOf(f.name, `${f.online ? 'أونلاين' : 'أوفلاين'} · المستوى ${f.level}`, btn('تحدّي', f.online ? 'mini p' : 'mini ghost', () => { open('online'); toast('ابعت الكود لـ' + f.name + ' وخليه يدخل بيه'); }))) : [el('p', 'note', 'لسه معندكش أصدقاء. ابعت طلب من الجنب.')]), el('span', 'note', list.filter((f) => f.online).length + ' من ' + list.length + ' أونلاين دلوقتي'));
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
    const row = (rank, u, cls) => { const r = el('div', 'trow ' + (cls ?? '') + (rank <= 3 ? ' hi' : '')); r.append(el('b', 'rk', rank), el('span', 'tn', u.name), el('span', 'sub', 'م ' + u.level), el('b', 'tw', u.wins + ' فوز')); return r; };
    const col = (a, from) => { const c = el('div', 'tcol'); c.append(...a.map((u, i) => row(from + i + 1, u))); return c; };
    box.replaceChildren(col(top.slice(0, 5), 0), col(top.slice(5), 5));
    mine.replaceChildren(...row(you.rank, { ...you, name: 'إنت' }, 'me').children); mine.className = 'trow me'; mine.hidden = false;
  } catch (e) { offline(box, e.message); }
}

// keep this player shown as online while the menu is open
setInterval(() => token() && me && api('POST', '/sync', { level: me.level }).then(refreshBadge, () => {}), 30_000);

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
    b.onclick = () => {
      if (me.coins < x.price) return toast('عملات مش كفاية');
      me.coins -= x.price; me.owned[shopTab].push(i); save(); showCoins(); renderShop(); toast('اشتريت ' + x.name);
    };
    return b;
  }));
}
document.querySelectorAll('[data-shop]').forEach((b) => (b.onclick = () => { shopTab = b.dataset.shop; renderShop(); }));

// ---- progress: level, reward track, daily missions
function renderProgress() {
  $('plvl').textContent = me.level;
  $('pt').textContent = 'المستوى ' + me.level;
  $('px').textContent = `${me.xp} / ${XP_PER_LEVEL} XP`;
  $('pbar').style.width = (me.xp / XP_PER_LEVEL) * 100 + '%';
  $('track').replaceChildren(...REWARDS.map((r, i) => {
    const lvl = i + 2, d = document.createElement('div');
    d.className = 'node' + (me.level >= lvl ? ' got' : lvl === me.level + 1 ? ' next' : '');
    d.innerHTML = `<i>${lvl}</i><span>${r}</span>`;
    return d;
  }));
  $('mlist').replaceChildren(...MISSIONS.map((m, i) => {
    const done = Math.min(me.missions[i] ?? 0, m.n), d = document.createElement('div');
    d.className = 'mrow';
    d.innerHTML = `<span>${m.name}</span><div class="bar4"><i style="width:${(done / m.n) * 100}%"></i></div><em>${done}/${m.n}</em><b>${m.reward}</b>`;
    return d;
  }));
}

// ---- online: a 4-character room code. The game (net.js) reads ?room=CODE and the server matches on it.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O/1/I
let myCode = '';
function newCode() {
  myCode = Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => ALPHABET[n % ALPHABET.length]).join('');
  $('mycode').replaceChildren(...[...myCode].map((c) => Object.assign(document.createElement('div'), { className: 'code', textContent: c })));
}
const goRoom = (code) => { location.href = `./index.html?online&room=${code}`; };
$('create').onclick = () => goRoom(myCode);
$('copy').onclick = () => navigator.clipboard.writeText(myCode).then(() => toast('اتنسخ الكود'), () => toast('ماقدرتش أنسخ، اكتبه بإيدك'));
const boxes = Array.from({ length: 4 }, (_, i) => {
  const el = Object.assign(document.createElement('input'), { className: 'code', maxLength: 1, autocomplete: 'off' });
  el.setAttribute('aria-label', 'حرف ' + (i + 1));
  el.oninput = () => { el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (el.value && boxes[i + 1]) boxes[i + 1].focus(); };
  el.onkeydown = (e) => { if (e.key === 'Backspace' && !el.value && boxes[i - 1]) boxes[i - 1].focus(); if (e.key === 'Enter') $('enter').click(); };
  el.onpaste = (e) => { e.preventDefault(); const s = (e.clipboardData.getData('text') || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); boxes.forEach((b, k) => (b.value = s[k] ?? '')); };
  return el;
});
$('join').replaceChildren(...boxes);
$('enter').onclick = () => {
  const code = boxes.map((b) => b.value).join('');
  /^[A-Z0-9]{4}$/.test(code) ? goRoom(code) : toast('الكود 4 حروف أو أرقام');
};

// ---- settings (read by the game through settings.js)
function renderSettings() {
  const s = settings();
  for (const k of ['volume', 'aim', 'scope']) {
    const el = $('s-' + k);
    el.value = s[k];
    el.oninput = () => saveSettings({ ...settings(), [k]: Number(el.value) });
  }
  $('quality').replaceChildren(...QUALITY.map(([k, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = k === s.quality ? 'on' : '';
    b.onclick = () => { saveSettings({ ...settings(), quality: k }); renderSettings(); };
    return b;
  }));
}
