// محرك المهام الديناميكية والجوايز — المصدر الوحيد لإضافة/تعديل/حذف أي مهمة بسطر واحد.
//
// لإضافة مهمة جديدة: أضف سطر واحد داخل MISSION_DEFS (أو AWARD_DEFS للجوايز الدائمة).
// لحذف مهمة: امسح السطر أو حط enabled: false لو عايز تعطّلها مؤقتاً من غير ما تحذفها.
// خصائص اختيارية لكل مهمة يومية:
//   enabled: false  -> تعطيل المهمة بدون حذفها
//   pinned: true    -> تثبيت المهمة عشان تظهر دايماً في مهام اليوم (بحد أقصى DAILY_SLOTS)
//   weight: 2       -> مضاعفة فرصة ظهور المهمة (الافتراضي 1)
//   minLevel: 3     -> المهمة بتظهر فقط للاعبين من المستوى ده فما فوق

export const DAILY_SLOTS = 3;

// خريطة الأحداث اللي اللعبة بتسجلها فعلياً (source: 'live' أثناء الماتش، 'match' في نهاية الماتش)
export const STAT_SOURCES = {
  kills: 'live',
  hunts: 'live',
  matches: 'match',
  wins: 'match',
  heads: 'match',
};

// قائمة المهام اليومية (إضافة/حذف سطر هنا فقط)
export const MISSION_DEFS = [
  { id: 'win_1',   name: 'فوز بماتش واحد',          stat: 'wins',    n: 1, xp: 30, coins: 30 },
  { id: 'win_2',   name: 'فوز بماتشين',             stat: 'wins',    n: 2, xp: 50, coins: 60 },
  { id: 'match_2', name: 'العب ماتشين',             stat: 'matches', n: 2, xp: 20, coins: 25 },
  { id: 'match_3', name: 'العب 3 ماتشات',           stat: 'matches', n: 3, xp: 30, coins: 40 },
  { id: 'head_2',  name: 'إصابتين في الراس',        stat: 'heads',   n: 2, xp: 30, coins: 35 },
  { id: 'head_3',  name: '3 إصابات في الراس',       stat: 'heads',   n: 3, xp: 40, coins: 50 },
  { id: 'head_5',  name: '5 إصابات في الراس',       stat: 'heads',   n: 5, xp: 60, coins: 80 },
  { id: 'kill_3',  name: 'وقّع الخصم 3 مرات',        stat: 'kills',   n: 3, xp: 25, coins: 30 },
  { id: 'kill_5',  name: 'وقّع الخصم 5 مرات',        stat: 'kills',   n: 5, xp: 40, coins: 55 },
  { id: 'kill_8',  name: 'وقّع الخصم 8 مرات',        stat: 'kills',   n: 8, xp: 60, coins: 90 },
  { id: 'hunt_2',  name: 'اصطاد طائرين أو طيارتين', stat: 'hunts',   n: 2, xp: 20, coins: 30 },
  { id: 'hunt_4',  name: 'اصطاد 4 طيور أو طيارات',  stat: 'hunts',   n: 4, xp: 35, coins: 50 },
];

// قائمة الجوايز الدائمة (مرة واحدة عند الوصول للرقم n)
export const AWARD_DEFS = [
  { id: 'kills_1',  name: 'أول قتلة',                stat: 'kills', n: 1,  coins: 30 },
  { id: 'kills_10', name: '10 قتلات',                stat: 'kills', n: 10, coins: 100 },
  { id: 'kills_50', name: '50 قتلة',                 stat: 'kills', n: 50, coins: 300 },
  { id: 'heads_5',  name: '5 إصابات راس',            stat: 'heads', n: 5,  coins: 80 },
  { id: 'heads_25', name: '25 إصابة راس',            stat: 'heads', n: 25, coins: 250 },
  { id: 'wins_1',   name: 'أول فوز',                 stat: 'wins',  n: 1,  coins: 50 },
  { id: 'wins_10',  name: '10 انتصارات',             stat: 'wins',  n: 10, coins: 200 },
  { id: 'hunts_10', name: 'صيّاد: 10 طيور وطيارات',  stat: 'hunts', n: 10, coins: 60 },
];

export const todayKey = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);

// نص عرض المكافأة للمستخدم
export const rewardLabel = (m) => [m.coins ? `${m.coins} عملة` : '', m.xp ? `+${m.xp} XP` : ''].filter(Boolean).join(' · ');

// hash مستقر لكل (يوم + معرف مهمة) بحيث إضافة/حذف مهمة واحدة لا يغيّر ترتيب باقي المهام
function hashUnit(key) {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 || 1e-9;
}

// خوارزمية Efraimidis-Spirakis لاختيار مهام اليوم بأوزان + تثبيت + مستوى + تنوّع الإحصائيات
export function selectDailyMissions(day = todayKey(), { level = 1, defs = MISSION_DEFS, slots = DAILY_SLOTS } = {}) {
  const eligible = defs.filter((m) => m.enabled !== false && (m.minLevel ?? 1) <= level);
  const rank = (m) => ({
    m,
    pinned: Boolean(m.pinned),
    score: Math.pow(hashUnit(`${day}:${m.id}`), 1 / Math.max(0.01, m.weight ?? 1)),
  });
  const ranked = eligible.map(rank).sort((a, b) => (b.pinned - a.pinned) || (b.score - a.score));

  const picked = [], usedStats = new Set(), usedIds = new Set();
  const tryAdd = (m) => { picked.push(m); usedStats.add(m.stat); usedIds.add(m.id); };

  // أولاً: المهام المثبتة (مع تفضيل التنوّع)
  for (const { m, pinned } of ranked) {
    if (picked.length >= slots) break;
    if (pinned && !usedIds.has(m.id)) tryAdd(m);
  }
  // ثانياً: مهام بإحصائيات مختلفة قدر الإمكان
  for (const { m } of ranked) {
    if (picked.length >= slots) break;
    if (!usedIds.has(m.id) && !usedStats.has(m.stat)) tryAdd(m);
  }
  // ثالثاً: لو عدد الإحصائيات المتاحة أقل من عدد الخانات، نكمّل بأعلى تقييم
  for (const { m } of ranked) {
    if (picked.length >= slots) break;
    if (!usedIds.has(m.id)) tryAdd(m);
  }
  return picked;
}

// جلب مهام اليوم للاعب معيّن (يدعم minLevel تلقائياً)
export const getDailyMissions = (session, day = session?.day || todayKey()) =>
  selectDailyMissions(day, { level: session?.level ?? 1 });

// قراءة تقدم مهمة بالاعتماد على id (مقاوم لتغيير ترتيب أو حذف أي مهمة في نص اليوم)
export function getMissionProgress(session, mission) {
  if (!mission) return 0;
  return session?.missionProgress?.[mission.id] ?? 0;
}

// تحديث تقدم المهام اليومية لحدث معيّن ('live' أو 'match') وإرجاع أسماء المهام اللي لسه خلصانة
export function applyStatDelta(out, source, delta) {
  const active = getDailyMissions(out, out.day);
  const progress = { ...(out.missionProgress ?? {}) };
  const ready = [];
  active.forEach((m, i) => {
    if (STAT_SOURCES[m.stat] !== source) return;
    const inc = delta[m.stat] ?? 0;
    if (inc <= 0) return;
    const before = progress[m.id] ?? 0;
    const after = Math.min(1000, before + inc);
    progress[m.id] = after;
    if (before < m.n && after >= m.n && !(out.missionsClaimed ?? []).includes(m.id)) ready.push(m.name);
    if (i < DAILY_SLOTS) out.missions[i] = after;
  });
  out.missionProgress = progress;
  // مزامنة مصفوفة missions للعرض/التوافق مع الخادم القديم
  out.missions = active.map((m) => Math.min(1000, progress[m.id] ?? 0));
  while (out.missions.length < DAILY_SLOTS) out.missions.push(0);
  return ready;
}

// فحص صحة الكتالوج — يمنع أي خطأ إملائي أو id مكرر أو إحصائية غير مدعومة
export function validateCatalog({ missions = MISSION_DEFS, awards = AWARD_DEFS } = {}) {
  const errors = [];
  const check = (list, kind, requireReward = true) => {
    const seen = new Set();
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 32) errors.push(`${kind}: invalid id ${item?.id}`);
      else if (seen.has(item.id)) errors.push(`${kind}: duplicate id ${item.id}`);
      else seen.add(item.id);
      if (!item?.name || typeof item.name !== 'string') errors.push(`${kind}(${item?.id}): missing name`);
      if (!(item?.stat in STAT_SOURCES)) errors.push(`${kind}(${item?.id}): unknown stat ${item?.stat}`);
      if (!Number.isInteger(item?.n) || item.n < 1 || item.n > 1000) errors.push(`${kind}(${item?.id}): invalid target n=${item?.n}`);
      if (item?.weight !== undefined && !(typeof item.weight === 'number' && item.weight > 0)) errors.push(`${kind}(${item?.id}): invalid weight`);
      if (item?.minLevel !== undefined && !Number.isInteger(item.minLevel)) errors.push(`${kind}(${item?.id}): invalid minLevel`);
      const coins = item?.coins ?? 0, xp = item?.xp ?? 0;
      if (coins < 0 || xp < 0 || (requireReward && coins + xp <= 0)) errors.push(`${kind}(${item?.id}): invalid reward`);
    }
  };
  check(missions, 'mission');
  check(awards, 'award');
  if (missions.filter((m) => m.enabled !== false).length < DAILY_SLOTS) errors.push(`mission: need at least ${DAILY_SLOTS} enabled missions`);
  return { ok: errors.length === 0, errors };
}
