// شاشة المستوى والمكافآت والمهمات اليومية الديناميكية (الاستلام بالضغط)
import { $, toast } from './ui.js';
import { me, setMe, save, showCoins } from './session.js';
import { screens } from './nav.js';
import { REWARDS, rewardName, titleOf } from './menu-data.js';
import { AWARD_DEFS, getDailyMissions, getMissionProgress, rewardLabel } from '../shared/missions.js';
import { XP_PER_LEVEL, ensureToday, claimMission, claimAward, countClaimable } from '../shared/progress.js';

function syncHeader(s) {
  const lvlText = ['المستوى ' + s.level, titleOf(s.level)].filter(Boolean).join(' · ');
  $('lvl').textContent = lvlText;
  $('xpfill').style.width = (s.xp / XP_PER_LEVEL) * 100 + '%';
  $('xptext').textContent = `${s.xp} / ${XP_PER_LEVEL} XP`;
  $('herotag').textContent = `\u2068${s.name}\u2069 · ${titleOf(s.level) || 'قنّاص'}`;
  const badge = $('progbadge'), n = countClaimable(s);
  if (badge) { badge.textContent = n; badge.hidden = !n; }
  showCoins();
}

function handleClaim(r, label) {
  if (!r) return;
  setMe(r.session);
  save();
  syncHeader(r.session);
  const parts = [`استلمت: ${label}`];
  if (r.coins) parts.push(`\u2066+${r.coins}\u2069 عملة`);
  if (r.xp) parts.push(`\u2066+${r.xp} XP\u2069`);
  if (r.leveled) parts.push(`وصلت المستوى ${r.session.level}`);
  parts.push(...r.awards);
  toast(parts.join(' · '));
  renderProgress();
}

function hoursLeftText() {
  const h = Math.ceil((86_400_000 - (Date.now() % 86_400_000)) / 3_600_000);
  return `تتجدد بعد ${h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : `${h} ${h <= 10 ? 'ساعات' : 'ساعة'}`}`;
}

// ---- progress: level, reward track, dynamic daily missions, one-time awards
function renderProgress() {
  const cur = ensureToday(me);
  if (cur.day !== me.day) { setMe(cur); save(); }
  $('plvl').textContent = cur.level;
  $('pt').textContent = ['المستوى ' + cur.level, titleOf(cur.level)].filter(Boolean).join(' · ');
  $('px').textContent = `${cur.xp} / ${XP_PER_LEVEL} XP`;
  $('pbar').style.width = (cur.xp / XP_PER_LEVEL) * 100 + '%';
  $('track').replaceChildren(...REWARDS.map((r, i) => {
    const lvl = i + 2, d = document.createElement('div');
    d.className = 'node' + (cur.level >= lvl ? ' got' : lvl === cur.level + 1 ? ' next' : '');
    d.innerHTML = `<i>${lvl}</i><span>${rewardName(r)}</span>`;
    return d;
  }));
  const todayMissions = getDailyMissions(cur, cur.day);
  $('mlist').replaceChildren(...todayMissions.map((m) => {
    const claimed = cur.missionsClaimed.includes(m.id);
    return row(m, getMissionProgress(cur, m), rewardLabel(m), claimed, () => handleClaim(claimMission(me, m.id), m.name));
  }));
  $('alist').replaceChildren(...AWARD_DEFS.map((a) => {
    const claimed = cur.awardsClaimed.includes(a.id);
    return row(a, cur.stats?.[a.stat] ?? 0, a.coins + ' عملة', claimed, () => handleClaim(claimAward(me, a.id), a.name));
  }));
  $('streak').textContent = [hoursLeftText(), cur.streak ? `دخول ${cur.streak} يوم ورا بعض` : ''].filter(Boolean).join(' · ');
  syncHeader(cur);
}

function row({ name, n }, count, prize, claimed, onClaim) {
  const done = Math.min(count, n);
  const ready = done >= n && !claimed;
  const d = document.createElement(ready ? 'button' : 'div');
  if (ready) {
    d.type = 'button';
    d.onclick = onClaim;
    d.setAttribute('aria-label', `استلم ${name}: ${prize}`);
  }
  d.className = 'mrow' + (claimed ? ' claimed' : ready ? ' done claimable' : '');
  const label = claimed ? '✓ اتستلمت' : ready ? `استلم · ${prize.replace(/\+\d+/, '\u2066$&\u2069')}` : prize.replace(/\+\d+/, '\u2066$&\u2069');
  d.innerHTML = `<span>${name}</span><div class="bar4"><i style="width:${(done / n) * 100}%"></i></div><em>${done}/${n}</em><b>${label}</b>`;
  return d;
}

screens.progress = renderProgress;
