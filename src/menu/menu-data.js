// Menu catalog. Cosmetics only; the guns trade stats against each other (every row sums to 180) so the duel stays fair.
// Names marked "مؤقت" are placeholders until real items exist.
export const CHARS = [
  { name: 'القنّاص', c: '#1b2430', price: 0 }, { name: 'الصقر', c: '#4a5a2a', price: 400 }, { name: 'الظل', c: '#2b2a4a', price: 600 },
  { name: 'الحارس', c: '#6b5a3a', price: 800 }, { name: 'شخصية 5', c: '#8a8f94', price: 800 }, { name: 'شخصية 6', c: '#7a2a1e', price: 1000 },
];
export const OUTFITS = [
  { name: 'كاب غامق', c: '#2a2118', price: 0 }, { name: 'شماغ أحمر', c: '#9a2f22', price: 150 }, { name: 'جاكيت كحلي', c: '#1b2430', price: 0 },
  { name: 'زيتي', c: '#4a5a2a', price: 200 }, { name: 'رمادي', c: '#8a8f94', price: 200 }, { name: 'رملي', c: '#b99a66', price: 250 },
];
export const GUNS = [
  { name: 'دراجونوف SVD', price: 0, v: [70, 50, 60], img: true },
  { name: 'الكاسر', price: 400, v: [75, 55, 65], pic: 'assets/weapons/q-guns50-sniperrifle-1.png' },
  { name: 'العقرب', price: 800, v: [82, 62, 72], pic: 'assets/weapons/q-guns50-sniperrifle-3.png' },
  { name: 'النمر', price: 1300, v: [89, 70, 80], pic: 'assets/weapons/q-guns50-sniperrifle-2.png' },
  { name: 'الملك', price: 2000, v: [96, 80, 90], pic: 'assets/weapons/q-guns50-sniperrifle-5.png' },
  { name: 'AWP العلم', price: 2500, v: [98, 85, 92], pic: 'assets/skins/awp-flag.png', skin: 'flag' },   // the in-game AWP with a skin
];
export const STAT_LABELS = ['المدى', 'سرعة التعبئة', 'ثبات اليد'];
export const START = { loadout: { char: 0, outfit: 0, weapon: 0 }, owned: { char: [0], outfit: [0, 2], weapon: [0] }, missions: [0, 0, 0] };
// Level rewards (placeholders; nothing grants them yet) and daily missions (progress stays 0 until the game reports results).
export const REWARDS = ['لقب جديد', '50 عملة', 'لبس: زيتي', '100 عملة', 'لقب جديد', 'لبس: شماغ', '150 عملة'];   // levels 2..8
export const MISSIONS = [{ name: 'فوز بماتش واحد', n: 1, reward: '+30 XP' }, { name: '3 إصابات في الراس', n: 3, reward: '+40 XP' }, { name: 'العب 3 ماتشات', n: 3, reward: '+20 عملة' }];
export const QUALITY = [['low', 'واطية'], ['mid', 'متوسطة'], ['high', 'عالية']];
