import { AWARD_DEFS, MISSION_DEFS, selectDailyMissions, rewardLabel } from '../shared/missions.js';
import { CHAR_DEFS, OUTFIT_DEFS } from '../shared/characters.js';
// Menu catalog. Characters and outfits come from shared/characters.js; a rifle's v = [range, reload speed, steadiness] counts in the match (game/arsenal.js).
// Names marked "مؤقت" are placeholders until real items exist.
export const CHARS = CHAR_DEFS;
export const OUTFITS = OUTFIT_DEFS;
export const GUNS = [
  { name: 'دراجونوف SVD', price: 0, v: [70, 50, 60], img: true },
  { name: 'الكاسر', price: 400, v: [75, 55, 65], pic: 'assets/weapons/q-guns50-sniperrifle-1.png' },
  { name: 'العقرب', price: 800, v: [82, 62, 72], pic: 'assets/weapons/q-guns50-sniperrifle-3.png' },
  { name: 'النمر', price: 1300, v: [89, 70, 80], pic: 'assets/weapons/q-guns50-sniperrifle-2.png' },
  { name: 'الملك', price: 2000, v: [96, 80, 90], pic: 'assets/weapons/q-guns50-sniperrifle-5.png' },
  { name: 'AWP العلم', price: 2500, v: [98, 85, 92], pic: 'assets/skins/awp-flag.png', skin: 'flag' },   // the in-game AWP with a skin
];
export const STAT_LABELS = ['المدى', 'سرعة التعبئة', 'ثبات اليد'];
export const cooldownOf = gun => 2.5 * (1.5 - gun.v[1] / 100);     // seconds between shots; the duel server checks it too
export const START = { loadout: { char: 0, outfit: 0, weapon: 0 }, owned: { char: [0], outfit: [0, 2], weapon: [0] }, missions: [0, 0, 0], missionProgress: {}, missionsClaimed: [], awardsClaimed: [] };
// What reaching a level gives (levels 2..8), then LEVEL_COINS for every level after. item = [kind, index in its list].
export const REWARDS = [{ title: 'قنّاص مبتدئ' }, { coins: 50 }, { item: ['outfit', 3] }, { coins: 100 }, { title: 'صقر السطوح' }, { item: ['outfit', 1] }, { coins: 150 }];
export const LEVEL_COINS = 100;
export const rewardName = (r) => (r.title ? 'لقب: ' + r.title : r.item ? 'لبس: ' + OUTFITS[r.item[1]].name : r.coins + ' عملة');
export const titleOf = (level) => REWARDS.slice(0, level - 1).findLast((r) => r.title)?.title ?? '';
// Re-exported from src/shared/missions.js (the single place to add/remove missions & awards).
export const AWARDS = AWARD_DEFS;
export const MISSION_POOL = MISSION_DEFS;
export const missionRewardText = rewardLabel;
export const missionsForDay = (day, opts) => selectDailyMissions(day, opts);
export const MISSIONS = missionsForDay();
export const QUALITY = [['low', 'واطية'], ['mid', 'متوسطة'], ['high', 'عالية']];
