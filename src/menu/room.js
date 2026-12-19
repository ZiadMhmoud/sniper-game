// شاشة الأونلاين: عمل أوضة بكود أو الدخول بكود
import { $, toast } from './ui.js';
import { screens } from './nav.js';
import { token } from '../shared/api-client.js';

// ---- online: a 4-character room code. The game (net.js) reads ?room=CODE and the server matches on it.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O/1/I
let myCode = '';
function newCode() {
  // a first letter of Q is what makes a room a quick match (src/game/state.js), for whoever types the code too
  const first = ALPHABET.replace('Q', '');
  myCode = Array.from(crypto.getRandomValues(new Uint8Array(4)), (n, i) => (i ? ALPHABET[n % ALPHABET.length] : $('quickRoom').checked ? 'Q' : first[n % first.length])).join('');
  $('mycode').replaceChildren(...[...myCode].map((c) => Object.assign(document.createElement('div'), { className: 'code', textContent: c })));
}
const goRoom = (code) => {
  if (!token()) return toast('سجّل دخول بحسابك الأول عشان تلعب أونلاين');
  location.href = `./index.html?online&room=${code}`;
};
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

$('quickRoom').onchange = newCode;
screens.online = newCode;
