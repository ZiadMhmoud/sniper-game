// شاشة البداية وتسجيل الدخول والصفحة الرئيسية
import { $, show, toast } from './ui.js';
import { setMe, save, synced, getSession, syncProgress, saveSession, logoutSession, storeSession, showCoins } from './session.js';
import { refreshBadge } from './social.js';
import { XP_PER_LEVEL, applyDaily, applyWelcome, countClaimable } from '../shared/progress.js';
import { titleOf } from './menu-data.js';
import { api, token } from '../shared/api-client.js';

function validate(user, email, pass) {
  if (mode === 'signup' && !/^[\p{L}\p{N}_-]{3,16}$/u.test(user)) return 'اسم اللاعب من 3 لـ16 حرف أو رقم';
  if (!/^\S+@\S+\.\S+$/.test(email)) return 'اكتب إيميل صحيح';
  if (pass.length < 6) return 'كلمة السر لازم تكون 6 حروف على الأقل';
  return '';
}

const WELCOMED_KEY = 'sniper.welcomed';
const hasOfflineWelcome = (name) => { try { return JSON.parse(localStorage.getItem(WELCOMED_KEY) ?? '[]').includes(name.toLowerCase()); } catch { return false; } };
const markOfflineWelcome = (name) => {
  try {
    const list = JSON.parse(localStorage.getItem(WELCOMED_KEY) ?? '[]'), k = name.toLowerCase();
    if (!list.includes(k)) localStorage.setItem(WELCOMED_KEY, JSON.stringify([...list, k]));
  } catch { /* ignore storage errors */ }
};

export function enterHome(s) {
  // an account that could not be read may be older here than on the server: leave it as it is
  const canGrant = !s.token || synced;
  const welcome = canGrant && (s.token || !hasOfflineWelcome(s.name)) && applyWelcome(s);
  if (welcome) { s = welcome.session; if (!s.token) markOfflineWelcome(s.name); }
  const daily = canGrant && applyDaily(s);
  if (daily) s = daily.session;
  queueMicrotask(() => token() && api('POST', '/sync', { level: s.level }).then(refreshBadge, () => {}));
  setMe(s);
  if (welcome || daily) {
    save();
    const parts = [];
    if (welcome) parts.push(`مكافأة أول دخول`, `\u2066+${welcome.coins}\u2069 عملة`, ...welcome.awards);
    if (daily) parts.push(`مكافأة دخول اليوم ${s.streak}`, `\u2066+${daily.coins}\u2069 عملة`, ...daily.awards);
    toast(parts.join(' · '));
  }
  $('name').textContent = s.name;
  $('lvl').textContent = ['المستوى ' + s.level, titleOf(s.level)].filter(Boolean).join(' · ');
  showCoins();
  $('xpfill').style.width = (s.xp / XP_PER_LEVEL) * 100 + '%';
  $('xptext').textContent = `${s.xp} / ${XP_PER_LEVEL} XP`;
  $('herotag').textContent = `\u2068${s.name}\u2069 · ${titleOf(s.level) || 'قنّاص'}`;
  const badge = $('progbadge'), pending = countClaimable(s);
  if (badge) { badge.textContent = pending; badge.hidden = !pending; }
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
    try { await api('GET', '/me', null, s.token); } catch (e) { if (e.status === 401) { logoutSession(); return show('login'); } }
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
  $('user').hidden = mode === 'login';                       // the name is chosen once, when the account is made
  $('pass').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  $('err').textContent = '';
}));
$('form').onsubmit = async (e) => {
  e.preventDefault();
  const user = $('user').value.trim(), pass = $('pass').value, email = $('email').value.trim();
  const err = validate(user, email, pass);
  $('err').textContent = err;
  if (err) return;
  $('submit').disabled = true;
  try {
    const r = await api('POST', mode === 'login' ? '/login' : '/register', mode === 'login' ? { email, pass } : { name: user, email, pass }, null);
    const s = saveSession(r.user.name);
    s.token = r.token; s.updated = 0; storeSession(s);
    enterHome(await syncProgress(s));
  } catch (e2) {
    // the server is down: play offline (no friends or leaderboard); a wrong password or taken name stays an error
    if (/السيرفر/.test(e2.message)) { toast('السيرفر مش شغال، هتلعب أوفلاين'); enterHome(saveSession(mode === 'signup' ? user : email.split('@')[0].slice(0, 16))); }
    else $('err').textContent = e2.message;
  } finally { $('submit').disabled = false; }
};

// ---- home
document.querySelectorAll('[data-soon]').forEach((b) => (b.onclick = () => toast('قريباً')));
$('gear').onclick = (e) => { e.stopPropagation(); $('dd').hidden = !$('dd').hidden; };
addEventListener('click', () => ($('dd').hidden = true));
$('logout').onclick = () => {
  if (token()) api('POST', '/logout').catch(() => {});   // the token stops working on the server, not just here
  logoutSession(); $('pass').value = ''; show('login');
};
