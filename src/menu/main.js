// نقطة بداية المنيو (menu.html): كل شاشة في ملفها
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/noto-kufi-arabic/800.css';
import './menu.css';
import '../shared/register-sw.js';
import { mountScene } from './menu-scene.js';
import { $ } from './ui.js';
import './auth.js';
import './loadout.js';
import './shop.js';
import './progress-screen.js';
import './social.js';
import './room.js';
import './settings-screen.js';

sessionStorage.setItem('sniper.menu', '1');   // lets index.html know the player came through the menu
mountScene($('scene'));

// The 844x390 stage scales to the window, like most landscape mobile games.
const fit = () => document.documentElement.style.setProperty('--s', Math.min(innerWidth / 844, innerHeight / 390));
addEventListener('resize', fit);
fit();
