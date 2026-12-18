// شاشة المستوى والمكافآت والمهمات اليومية
import { $ } from './ui.js';
import { me } from './session.js';
import { screens } from './nav.js';
import { REWARDS, MISSIONS } from './menu-data.js';
import { XP_PER_LEVEL } from '../shared/progress.js';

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

screens.progress = renderProgress;
