// شاشة الإعدادات
import { $ } from './ui.js';
import { screens } from './nav.js';
import { settings, saveSettings } from '../shared/settings.js';
import { QUALITY } from './menu-data.js';

// ---- settings (read by the game through settings.js)
function renderSettings() {
  const s = settings();
  for (const k of ['volume', 'aim', 'scope', 'scope2', 'smooth', 'gyroSens']) {
    const el = $('s-' + k);
    el.value = s[k];
    el.oninput = () => saveSettings({ ...settings(), [k]: Number(el.value) });
  }
  const gyro = $('s-gyro');
  gyro.checked = s.gyro;
  gyro.onchange = () => saveSettings({ ...settings(), gyro: gyro.checked });
  $('quality').replaceChildren(...QUALITY.map(([k, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = k === s.quality ? 'on' : '';
    b.onclick = () => { saveSettings({ ...settings(), quality: k }); renderSettings(); };
    return b;
  }));
}

screens.settings = renderSettings;
