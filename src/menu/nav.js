// التنقل بين الشاشات: كل شاشة بتسجل دالة رسمها في screens، و open() بينادي عليها ويعرضها
import { $, show } from './ui.js';
import { showCoins } from './session.js';

export const screens = {};
export function open(id) {
  screens[id]?.();
  show(id === 'online' ? 'online-screen' : id);
}

document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { showCoins(); open(b.dataset.go); }));
document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => show('home')));
