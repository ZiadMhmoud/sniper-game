// نقطة بداية المنيو (menu.html): كل شاشة في ملفها
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/noto-kufi-arabic/800.css';
import './menu.css';
import '../shared/register-sw.js';
import { mountScene } from './menu-scene.js';
import { $ } from './ui.js';
import { open } from './nav.js';
import { showCoins } from './session.js';
import { mountHero } from './hero.js';
import './auth.js';
import { previewLoadout } from './loadout.js';
import './shop.js';
import './progress-screen.js';
import './social.js';
import './room.js';
import './settings-screen.js';
import { dailyRule, loadDays, streakOf } from '../shared/daily.js';
import { MODE_DEFS } from '../game/modes.js';

sessionStorage.setItem('sniper.menu', '1');   // lets index.html know the player came through the menu
mountScene($('scene'));

mountHero($('hero'));
mountHero($('preview'), 'char', previewLoadout);

// daily challenge card: today's rule, the streak, and the hours left (the day turns at midnight UTC, like dayOf)
const days = loadDays(), rule = dailyRule(), streak = streakOf(days);
const count = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : many}`);
$('dailyNote').textContent = `${rule.name} · ${rule.hint}`;
$('dailyStreak').textContent = streak ? count(streak, 'يوم', 'يومين', 'أيام', 'يوم') + ' ورا بعض' : '';
$('dailyLeft').textContent = days[rule.day] ? '✓ لعبته' : 'باقي ' + count(Math.ceil((86_400_000 - (Date.now() % 86_400_000)) / 3_600_000), 'ساعة', 'ساعتين', 'ساعات', 'ساعة');

// match type picker above the play button
const MODES = {
  bot: ['./index.html', MODE_DEFS.duel.rule],
  online: ['#online', MODE_DEFS.online.rule],
  quick: [`./index.html?${MODE_DEFS.quick.query}`, MODE_DEFS.quick.rule],
  hawine: [`./index.html?${MODE_DEFS.hawine.query}`, MODE_DEFS.hawine.rule],
};
const picks = document.querySelectorAll('[data-play]');
picks.forEach((b) => (b.onclick = () => {
  picks.forEach((x) => x.setAttribute('aria-pressed', x === b));
  [$('play').href, $('rule').textContent] = MODES[b.dataset.play];
}));
$('play').onclick = (e) => {
  if ($('play').getAttribute('href') !== '#online') return;
  e.preventDefault();
  showCoins();
  open('online');
};

// The 844x390 stage scales to the window, like most landscape mobile games.
const fit = () => document.documentElement.style.setProperty('--s', Math.min(innerWidth / 844, innerHeight / 390));
addEventListener('resize', fit);
fit();
