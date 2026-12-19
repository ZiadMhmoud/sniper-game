import { dailyRule } from '../shared/daily.js';
import { MODE_DEFS } from './modes.js';
// الحالة المشتركة للماتش: أي متغير أكتر من ملف بيقراه أو بيغيّره بيبقى هنا
export const MAG = 5, ZOOM = [20, 9];                      // الخزنة، زاوية السكوب (قبل مدى السلاح)
export const keys = {};                                    // الأزرار المضغوطة (كيبورد ولمس)
export const $ = id => document.getElementById(id);

const params = new URLSearchParams(location.search), online = params.get('online');
// اختيار المود يعتمد على سجل MODE_DEFS: ?mode=hawine أو ?hawine، ومع أونلاين ?room=Q للحفاظ على القديم.
const requestedMode = params.get('mode');
const queriedMode = Object.values(MODE_DEFS).find(def => def.query && params.has(def.query))?.id;
const mode = requestedMode && MODE_DEFS[requestedMode] ? requestedMode : (queriedMode ?? 'duel');
const quick = mode === 'quick' || (online !== null && !!params.get('room')?.startsWith('Q'));
const resolvedMode = quick ? 'quick' : mode;
const hawine = resolvedMode === 'hawine';

export const state = {
  quick, hawine, mode: resolvedMode,
  revives: hawine ? 2 : 0,
  enemiesLeft: hawine ? 5 : 0,
  daily: params.has('daily') && online === null && !quick && !hawine ? dailyRule() : null,
  // ?online بيلعب ضد شخص (عن طريق apps/game-server) بدل البوت؛ ?online=ws://address:8080/ws لجهاز تاني
  online,
  net: null, peer: null,               // peer = آخر حاجة اللاعب التاني قالها
  // أنا
  ammo: MAG, cooldown: 0, myHp: 100, myDead: -1,           // myDead / dead: ثواني من ساعة الوقوع، -1 = عايش
  scoped: false, zoom: 0, winded: 0, yaw: 0, pitch: 0, recoil: 0, headKill: false, earned: { xp: 0, coins: 0 }, firstPerson: false, noLock: false,
  shake: 0,                            // اهتزاز الكاميرا بعد انفجار
  tauntUntil: 0, wheel: false,         // wheel: عجلة الأسلحة مفتوحة
  // الخصم
  hp: 100, dead: -1,
  // الماتش
  inSight: false,                      // الخصم شايفني دلوقتي؟
  fighting: false, myScore: 0, foeScore: 0, heads: 0, matchOver: 0, rounds: [],
  paused: false, pausedAt: 0, time: 0,
  message: '',                         // رسالة تظهر في الـHUD أول فريم جاي
};
export const failed = () => state.message = 'مجسم متحمّلش';


