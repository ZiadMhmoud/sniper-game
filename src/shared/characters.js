// سجل الشخصيات واللبس الموحّد + خوارزمية تحويل الـ loadout إلى مظهر جاهز للرسم (أوفلاين وأونلاين).
//
// لإضافة شخصية جديدة مستقبلاً (بدون تعديل أي كود في اللعبة أو السيرفر):
//   1. ضع ملف المجسم (.fbx أو .glb أو .gltf) داخل مجلد public/ (مثلاً public/chars/ninja.glb)
//   2. أضف سطر واحد داخل CHAR_DEFS مع id و name و c و price و model
//
// خصائص اختيارية لكل شخصية:
//   model: 'chars/ninja.glb'   -> مسار المجسم داخل public/ (الافتراضي 'Swat.fbx')
//   tint:  '#60a0ff'           -> لون مميز يُضرب في الخامة (اختياري)
//   height: 1.72               -> ارتفاع الشخصية بالمتر (الافتراضي 1.72)
//   useOutfitTint: true        -> تطبيق لون اللبس فوق الشخصية (الافتراضي true)

export const DEFAULT_MODEL = 'Swat.fbx';
export const DEFAULT_HEIGHT = 1.72;

// قائمة الشخصيات (إضافة سطر هنا فقط = شخصية جديدة شغّالة في المنيو والأوفلاين والأونلاين)
export const CHAR_DEFS = [
  { id: 'sniper',  name: 'القنّاص',  c: '#1b2430', price: 0,    model: DEFAULT_MODEL },
  { id: 'falcon',  name: 'الصقر',    c: '#4a5a2a', price: 400,  model: DEFAULT_MODEL, tint: '#9ab868' },
  { id: 'shadow',  name: 'الظل',     c: '#2b2a4a', price: 600,  model: DEFAULT_MODEL, tint: '#8d88cc' },
  { id: 'guard',   name: 'الحارس',   c: '#6b5a3a', price: 800,  model: DEFAULT_MODEL, tint: '#c8b080' },
  { id: 'char_5',  name: 'شخصية 5',  c: '#8a8f94', price: 800,  model: DEFAULT_MODEL, tint: '#cfd6dc' },
  { id: 'char_6',  name: 'شخصية 6',  c: '#7a2a1e', price: 1000, model: DEFAULT_MODEL, tint: '#e08070' },
  // Mixamo: السعر على حسب جمال الشكل (الزخرفة والألوان)، مش عدد المثلثات. أضف دايماً في الآخر: الحفظ بيعتمد على الترتيب
  { id: 'maria',    name: 'ماريا',    c: '#b8902e', price: 3500, model: 'chars/maria.fbx' },     // درع دهبي مزخرف
  { id: 'paladin',  name: 'الفارس',   c: '#3d4148', price: 3000, model: 'chars/paladin.fbx' },   // درع فارس كامل وخوذة
  { id: 'zombie',   name: 'الزومبي',  c: '#6e2b24', price: 1800, model: 'chars/zombie.fbx' },    // لبس عسكري ممزق
  { id: 'medea',    name: 'ميديا',    c: '#9c3b4a', price: 2500, model: 'chars/medea.fbx' },     // زي خيالي علمي
  { id: 'ghost',    name: 'الشبح',    c: '#14161a', price: 900,  model: 'chars/ch44.fbx' },      // أسود سادة
  { id: 'engineer', name: 'المهندس',  c: '#d9661f', price: 500,  model: 'chars/soldier.fbx' },   // لبس شغل عادي
];

// قائمة اللبس (الأول الافتراضي بدون تغيير خامة الشخصية الأساسية)
export const OUTFIT_DEFS = [
  { id: 'cap_dark',   name: 'كاب غامق',   c: '#2a2118', price: 0 },
  { id: 'shemagh',    name: 'شماغ أحمر',  c: '#9a2f22', price: 150, tint: '#e07a6c' },
  { id: 'jacket',     name: 'جاكيت كحلي', c: '#1b2430', price: 0,   tint: '#8fa8c8' },
  { id: 'olive',      name: 'زيتي',       c: '#4a5a2a', price: 200, tint: '#a4b878' },
  { id: 'gray',       name: 'رمادي',      c: '#8a8f94', price: 200, tint: '#c6ccd2' },
  { id: 'sand',       name: 'رملي',       c: '#b99a66', price: 250, tint: '#dfc694' },
];

const parseHex = (hex) => {
  if (typeof hex !== 'string') return null;
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

// رفع سطوع الألوان الغامقة حتى لا تختفي تفاصيل الخامة تحت الإضاءة
function liftTint(hex, minLuma = 0.55) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const max = Math.max(...rgb) / 255;
  if (max <= 0) return null;
  if (max >= minLuma) return toHex(rgb);
  const k = minLuma / max;
  return toHex(rgb.map((v) => Math.min(255, v * k)));
}

// دمج لون الشخصية مع لون اللبس عند اختيار الاثنين معاً
function blendTints(a, b, ratio = 0.45) {
  const ra = parseHex(a), rb = parseHex(b);
  if (!ra && !rb) return null;
  if (!ra) return liftTint(b);
  if (!rb) return liftTint(a);
  return liftTint(toHex(ra.map((v, i) => v * (1 - ratio) + rb[i] * ratio)));
}

const clampInt = (v, max) => (Number.isInteger(v) && v >= 0 && v < max ? v : 0);

// تنظيف الـ loadout القادم من localStorage أو السيرفر أو اللاعب الخصم أونلاين
export function sanitizeLoadout(raw, { chars = CHAR_DEFS, outfits = OUTFIT_DEFS, weaponMax = 99 } = {}) {
  return {
    char: clampInt(raw?.char, chars.length),
    outfit: clampInt(raw?.outfit, outfits.length),
    weapon: Number.isInteger(raw?.weapon) && raw.weapon >= 0 && raw.weapon <= weaponMax ? raw.weapon : 0,
  };
}

// قراءة الـ loadout المحفوظ للاعب الحالي بأمان
export function readSavedLoadout() {
  try { return sanitizeLoadout(JSON.parse(localStorage.getItem('sniper.session'))?.loadout); }
  catch { return { char: 0, outfit: 0, weapon: 0 }; }
}

// خوارزمية تحويل الـ loadout إلى مظهر جاهز للرسم + بصمة (signature) لمنع إعادة التحميل بدون داعي
export function resolveAppearance(rawLoadout, { chars = CHAR_DEFS, outfits = OUTFIT_DEFS, guns = [], extraTint = null } = {}) {
  const loadout = sanitizeLoadout(rawLoadout, { chars, outfits, weaponMax: guns.length ? guns.length - 1 : 99 });
  const charDef = chars[loadout.char] ?? chars[0];
  const outfitDef = outfits[loadout.outfit] ?? outfits[0];
  const model = charDef?.model || DEFAULT_MODEL;
  const height = charDef?.height ?? DEFAULT_HEIGHT;
  const baseTint = charDef?.tint ?? null;
  const outfitTint = charDef?.useOutfitTint === false ? null : (outfitDef?.tint ?? null);
  let tint = blendTints(baseTint, outfitTint);
  if (extraTint) tint = blendTints(tint, extraTint, 0.35);
  const weaponSkin = guns[loadout.weapon]?.skin ?? null;
  return {
    loadout,
    char: charDef,
    outfit: outfitDef,
    model,
    height,
    tint,
    weaponSkin,
    signature: `${model}|${tint ?? ''}|${height}|${weaponSkin ?? ''}`,
  };
}

// فحص صحة كتالوج الشخصيات واللبس (يكشف أي id مكرر أو بيانات ناقصة)
export function validateCharacters({ chars = CHAR_DEFS, outfits = OUTFIT_DEFS } = {}) {
  const errors = [];
  const check = (list, kind) => {
    const seen = new Set();
    for (const item of list) {
      if (!item?.id || typeof item.id !== 'string') errors.push(`${kind}: missing id`);
      else if (seen.has(item.id)) errors.push(`${kind}: duplicate id ${item.id}`);
      else seen.add(item.id);
      if (!item?.name) errors.push(`${kind}(${item?.id}): missing name`);
      if (!Number.isFinite(item?.price) || item.price < 0) errors.push(`${kind}(${item?.id}): invalid price`);
    }
  };
  check(chars, 'char');
  check(outfits, 'outfit');
  return { ok: errors.length === 0, errors };
}
