// سير الماتش: الوقوع والرجوع، جيم جديد، عدّ الجولات ونتيجة الماتش
import { recordMatch, WIN_SCORE } from '../shared/progress.js';
import { player, foe } from './actors.js';
import { people, planes, destruction, fx, scars } from './effects.js';
import { stains } from './blood.js';
import { placeFoe } from './opponent.js';
import { state, $, MAG } from './state.js';

export function respawn() {
  state.myDead = -1; state.myHp = 100; state.ammo = MAG; state.cooldown = 0; state.message = '';
  scars.clear();
  player.pos.set(0, 0, -3); player.vy = 0; state.yaw = 0; state.pitch = 0;
  placeFoe();
}
// N: a new game. Everyone shot in the street gets up again
export function newGame() {
  people.revive(); planes.clear(); destruction.reset(); fx.reset();
  state.myScore = state.foeScore = state.heads = state.matchOver = 0; state.rounds = []; state.dead = -1; state.hp = 100; foe.rotation.x = 0;
  for (const m of stains.splice(0)) m.removeFromParent();
  respawn();
}

export function updateMatch() {
  if (!state.matchOver && (state.myScore + state.foeScore) > state.rounds.length) state.rounds.push(state.myScore > state.rounds.filter(Boolean).length);
  if (!state.matchOver && (state.myScore >= WIN_SCORE || state.foeScore >= WIN_SCORE)) {      // first to 3 wins the match: pay out, then start over
    const won = state.myScore > state.foeScore, r = recordMatch({ won, heads: state.heads });
    state.matchOver = 1; document.exitPointerLock?.();
    $('rTitle').textContent = won ? 'فزت بالماتش' : 'خسرت الماتش'; $('rTitle').className = won ? '' : 'lost';
    $('rRounds').replaceChildren(...state.rounds.map((w, i) => Object.assign(document.createElement('b'), { className: w ? 'w' : '', textContent: `الجولة ${i + 1} ${w ? 'فوز' : 'خسارة'}` })));
    $('rLevel').textContent = r?.leveled ? 'وصلت المستوى ' + JSON.parse(localStorage.getItem('sniper.session')).level : '';
    $('rGain').textContent = r ? `+${r.xp} XP  ·  +${r.coins} coins` : 'سجّل دخول من القايمة عشان تكسب XP وعملات';
    $('result').classList.add('on');
  }
}
