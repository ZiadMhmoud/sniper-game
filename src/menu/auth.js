// شاشة البداية وتسجيل الدخول والصفحة الرئيسية
import { $, show, toast } from './ui.js';
import { setMe, getSession, syncProgress, saveSession, logoutSession, storeSession, showCoins } from './session.js';
import { refreshBadge } from './social.js';
import { XP_PER_LEVEL } from '../shared/progress.js';
import { api, token } from '../shared/api-client.js';

function validate(user, pass) {
  if (!/^[\p{L}\p{N}_-]{3,16}$/u.test(user)) return 'اسم المستخدم من 3 لـ16 حرف أو رقم';
  if (pass.length < 6) return 'كلمة السر لازم تكون 6 حروف على الأقل';
  return '';
}

export function enterHome(s) {
  queueMicrotask(() => token() && api('POST', '/sync', { level: s.level }).then(refreshBadge, () => {}));
  setMe(s);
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
    s.token = r.token; s.updated = 0; storeSession(s);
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
  logoutSession(); $('pass').value = ''; show('login');
};
