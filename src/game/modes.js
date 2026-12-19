// مصدر واحد لتعريف المودات العامة وإدارة البلجنز الخاصة بكل مود.
// لإضافة مود جديد: أضف تعريفاً للواجهة هنا، وأنشئ ملفاً يسجّل plugin.behaviors
// ثم اربط عنصر المينيو بنفس الـ id. لا تعدّل حلقة الفريم أو الملفات العامة.

export const MODE_DEFS = Object.freeze({
  duel: Object.freeze({
    id: 'duel',
    name: 'ضد البوت',
    query: null,
    rule: 'اللي يكسب 3 جولات الأول يكسب الماتش',
  }),
  quick: Object.freeze({
    id: 'quick',
    name: 'ماتش سريع',
    query: 'quick',
    rule: 'أول إصابة تكسب',
  }),
  hawine: Object.freeze({
    id: 'hawine',
    name: 'مود الهاوين',
    query: 'hawine',
    rule: '5 زومبي وقناصين بعيدين · عندك محاولتان للرجوع للحياة',
  }),
  online: Object.freeze({
    id: 'online',
    name: 'أونلاين 1 ضد 1',
    query: 'online',
    rule: 'العب صاحبك بكود من 4 حروف',
  }),
});

const plugins = new Map();

export function registerMode(plugin) {
  if (!plugin?.id) throw new Error('Mode plugin requires an id');
  if (plugins.has(plugin.id)) throw new Error(`Duplicate mode plugin: ${plugin.id}`);
  plugins.set(plugin.id, Object.freeze(plugin));
  return plugin;
}

export const getMode = id => plugins.get(id) ?? null;
export const isRegisteredMode = id => plugins.has(id);
export function updateActiveMode(state, dt) {
  return getMode(state.mode)?.update?.(state, dt) ?? false;
}
export function resetActiveMode(state) {
  getMode(state.mode)?.reset?.(state);
}
export function activeModeTargets(state) {
  return getMode(state.mode)?.targets?.(state) ?? [];
}
export function classifyActiveModeHit(state, hit) {
  return getMode(state.mode)?.classifyHit?.(state, hit) ?? null;
}
export function hurtActiveModeEnemy(state, index, amount, head) {
  return getMode(state.mode)?.hurtEnemy?.(state, index, amount, head) ?? false;
}
export function activeModeManagesMatch(state) {
  return getMode(state.mode)?.managedMatch === true;
}
