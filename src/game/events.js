// ناقل أحداث بسيط لفصل منطق اللعب عن الواجهة (DIP / SRP):
// الأنظمة الأساسية (زي combat.js) بتبعت حدث بس، والـ HUD أو الصوت هما اللي بيتصرفوا معاه.
const listeners = new Map();

export function on(event, handler) {
  let set = listeners.get(event);
  if (!set) listeners.set(event, (set = new Set()));
  set.add(handler);
  return () => off(event, handler);
}

export function off(event, handler) {
  listeners.get(event)?.delete(handler);
}

export function emit(event, payload) {
  const set = listeners.get(event);
  if (!set) return;
  for (const handler of set) handler(payload);
}

export function clearEvents(event) {
  if (event === undefined) listeners.clear();
  else listeners.delete(event);
}
