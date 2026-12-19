// سير الماتش: الوقوع والرجوع، جيم جديد، عدّ الجولات ونتيجة الماتش
import { recordMatch, recordKill, WIN_SCORE } from '../shared/progress.js';
import { player, foe } from './actors.js';
import { people, planes, birds, destruction, fx, scars } from './effects.js';
import { stains } from './blood.js';
import { placeFoe } from './opponent.js';
import { refill } from './arsenal.js';
import { clearThrows } from './throwables.js';
import { closeWheel } from './wheel.js';
import { state, $ } from './state.js';
import { resetMedkits } from './medkit.js';
import { armQuick } from './quick.js';
import { hurtMe } from './combat.js';
import { getRulePolicy } from './rules.js';
import { KEY, addResult, loadDays, streakOf, shareText } from '../shared/daily.js';
import './hawine.js';
import { resetActiveMode, activeModeManagesMatch } from './modes.js';

export function respawn() {
  state.myDead = -1; state.myHp = 100; refill(); state.cooldown = 0; state.message = '';
  scars.clear();
  player.pos.set(0, 0, -3); player.vy = 0; player.vault = null; state.yaw = 0; state.pitch = 0;
  placeFoe();
}
// N: a new game. Everyone shot in the street gets up again
export function newGame() {
  people.revive(); planes.clear(); birds.clear(); destruction.reset(); fx.reset(); clearThrows();
  $('result').classList.remove('on'); armQuick();
  state.myScore = state.foeScore = state.heads = state.matchOver = 0; state.earned = { xp: 0, coins: 0 }; resetMedkits(); state.rounds = []; state.dead = -1; state.hp = 100; foe.rotation.x = 0;
  for (const m of stains.splice(0)) m.removeFromParent();
  respawn();
  resetActiveMode(state);
}

// counts it for the result screen and says it on screen
export function pay(r, what) {
  state.earned.xp += r.xp; state.earned.coins += r.coins;
  state.message = [what, `\u2066+${r.xp} XP\u2069`, `\u2066+${r.coins}\u2069 عملة`, ...r.awards].join(' · ');
}
export function updateMatch() {
  if (activeModeManagesMatch(state)) return;
  const three = getRulePolicy(state).noAmmoEndsRound;
  if (three && !state.matchOver && !state.ammo && state.cooldown <= 0 && state.hp > 0 && state.myDead < 0) hurtMe(100, 'خلصت طلقاتك: الجولة للخصم');
  if (!state.matchOver && (state.myScore + state.foeScore) > state.rounds.length) {
    if (three) refill();
    const mine = state.myScore > state.rounds.filter(Boolean).length;
    state.rounds.push(mine);
    if (mine) {
      const last = state.rounds.lastIndexOf(false), r = recordKill(state.headKill, state.rounds.length - 1 - last);
      if (r) pay(r, state.headKill ? 'إصابة في الراس!' : 'وقّعته!');
    }
  }
  if (!state.matchOver && (state.myScore >= WIN_SCORE || state.foeScore >= WIN_SCORE)) {      // first to 3 wins the match: pay out, then start over
    const won = state.myScore > state.foeScore, r = recordMatch({ won, heads: state.heads });
    state.matchOver = 1; closeWheel(); document.exitPointerLock?.();
    $('rTitle').textContent = won ? 'فزت بالماتش' : 'خسرت الماتش'; $('rTitle').className = won ? '' : 'lost';
    $('rRounds').replaceChildren(...state.rounds.map((w, i) => Object.assign(document.createElement('b'), { className: w ? 'w' : '', textContent: `الجولة ${i + 1} ${w ? 'فوز' : 'خسارة'}` })));
    $('rLevel').textContent = r ? [r.leveled && 'وصلت المستوى ' + r.session.level, ...r.awards].filter(Boolean).join(' · ') : '';
    $('rGain').textContent = r ? `+${r.xp + state.earned.xp} XP  ·  +${r.coins + state.earned.coins} coins` : 'سجّل دخول من القايمة عشان تكسب XP وعملات';
    showDaily(won);
    $('result').classList.add('on');
  }
}
// the day's challenge: keep the first result, and offer it as text to share
function showDaily(won) {
  $('rShare').hidden = $('rText').hidden = !state.daily;
  if (!state.daily) return;
  const days = addResult(loadDays(), state.daily.day, { won, mine: state.myScore, theirs: state.foeScore, heads: state.heads, rounds: [...state.rounds] });
  localStorage.setItem(KEY, JSON.stringify(days));
  $('rText').textContent = shareText(state.daily, days[state.daily.day], streakOf(days, state.daily.day));
  $('rShare').textContent = 'شارك النتيجة';
}
