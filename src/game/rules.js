// سياسات قواعد اللعب بنظام Open/Closed:
// لإضافة قاعدة يومية جديدة، أضف تعريفها هنا فقط بدل تعديل 6 ملفات مختلفة في نواة اللعبة.
import { getMode } from './modes.js';

const DEFAULT_POLICY = Object.freeze({
  mag: (base) => base,
  allowReload: true,
  noAmmoEndsRound: false,
  lockReason: () => '',
  windAngle: () => 0,
  botRoughness: 1,
  fog: false,
  chipLabel: (daily) => `تحدي اليوم: ${daily.name}`,
});

export const WIND_RADIANS = 0.018;   // حوالي 60 سم عبر الشارع

export const RULE_POLICIES = {
  wind: {
    windAngle: (daily) => (daily?.wind ?? 1) * WIND_RADIANS,
    botRoughness: 1.4,
    chipLabel: (daily) => `تحدي اليوم: ${daily.name}${daily.wind > 0 ? ' · بيزق شمال ←' : ' · بيزق يمين →'}`,
  },
  three: {
    mag: () => 3,
    allowReload: false,
    noAmmoEndsRound: true,
    lockReason: () => 'سلاح واحد و3 طلقات النهارده',
  },
  fog: {
    fog: true,
    botRoughness: 1.4,
  },
  nothrow: {
    lockReason: (item) => (item.kind !== 'rifle' ? 'من غير رمي في النمط ده' : ''),
  },
};

// إرجاع السياسة الكاملة للماتش الحالي (مع دمج قيود النمط السريع إن وجد)
export function getRulePolicy(state, defs = RULE_POLICIES) {
  const daily = state?.daily;
  const base = daily && defs[daily.id] ? { ...DEFAULT_POLICY, ...defs[daily.id] } : { ...DEFAULT_POLICY };
  const modePolicy = getMode(state?.mode)?.rules?.(state) ?? {};
  Object.assign(base, modePolicy);
  return base;
}

// حساب الضرر الموحّد حسب نمط الماتش (في النمط السريع أي إصابة تنهي الجولة)
export const damageFor = (state, amount) =>
  getMode(state?.mode)?.damageFor?.(state, amount) ?? amount;
