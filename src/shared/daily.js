// تحدي اليوم: القاعدة من تاريخ اليوم (نفسها للكل)، والنتايج والستريك في localStorage. من غير سيرفر
export const KEY = 'sniper.daily';
export const RULES = [
  { id: 'wind', name: 'هوا شديد', hint: 'الهوا بيزق رصاصتك' },
  { id: 'three', name: '3 طلقات بس', hint: 'خلصوا ومحدش وقع = الجولة للخصم' },
  { id: 'fog', name: 'غروب ضبابي', hint: 'الرؤية قليلة' },
  { id: 'nothrow', name: 'من غير رمي', hint: 'قناصة بس: لا قنابل ولا طوب ولا مولوتوف' },
];
export const dayOf = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
const before = day => dayOf(Date.parse(day) - 86_400_000);

export function dailyRule(day = dayOf()) {
  let h = 2166136261;                                      // FNV-1a
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return { ...RULES[h % RULES.length], day, wind: h & 256 ? 1 : -1 };   // wind: 1 pushes bullets left, -1 right
}
// days: { 'YYYY-MM-DD': { won, mine, theirs, heads, rounds } }. Only the first finished match of a day counts
export const addResult = (days, day, result) => days[day] ? days : { ...days, [day]: result };
// wins in a row ending today, or yesterday while today is not played yet
export function streakOf(days, today = dayOf()) {
  let n = 0;
  for (let d = days[today] ? today : before(today); days[d]?.won; d = before(d)) n++;
  return n;
}
export const loadDays = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
export function shareText(rule, r, streak) {
  return [
    `قنّاص السطوح 🎯 تحدي \u2066${rule.day}\u2069`,
    `القاعدة: ${rule.name}`,
    `${r.won ? 'كسبت' : 'خسرت'}: إنت ${r.mine} · الخصم ${r.theirs}${r.heads ? ` · في الراس ${r.heads}` : ''}`,
    r.rounds.map(w => (w ? '🟩' : '🟥')).join(''),
    ...(streak > 1 ? [`🔥 ستريك ${streak}`] : []),
  ].join('\n');
}
