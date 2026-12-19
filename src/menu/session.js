// اللاعب المسجّل (me): بيتحفظ في localStorage ويتزامن مع الحساب لو السيرفر شغال
import { START } from './menu-data.js';
import { pushProgress } from '../shared/progress.js';
import { api } from '../shared/api-client.js';

const KEY = 'sniper.session';

// ---- session. shortcut: browser-only stub, no server yet and no password check; swap for real auth (JWT) when the API exists.
export let me = null; // the signed-in session; mutate then save()
const withDefaults = (s) => ({ ...structuredClone(START), ...s });
export const getSession = () => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return s && withDefaults(s); } catch { return null; } };
export const save = () => { me.updated = Date.now(); localStorage.setItem(KEY, JSON.stringify(me)); pushProgress(me); };
export let synced = false;   // the account's copy was read: only then may the menu add to it on its own
// bring in the account's progress when the server has a newer copy than this device (or send ours if it has none)
export async function syncProgress(s) {
  try {
    const { progress } = await api('GET', '/progress', null, s.token);
    if (progress && progress.updated > (s.updated ?? 0)) { Object.assign(s, withDefaults(progress)); localStorage.setItem(KEY, JSON.stringify(s)); }
    else if (!progress || progress.updated < (s.updated ?? 0)) pushProgress(s);
    // the server decides which characters are owned and worn
    s.owned = { ...s.owned, char: progress?.owned.char ?? [0] };
    if (!s.owned.char.includes(s.loadout.char)) s.loadout = { ...s.loadout, char: 0 };
    localStorage.setItem(KEY, JSON.stringify(s));
    synced = true;
  } catch { /* offline: keep the local copy */ }
  return s;
}
export const saveSession = (name) => { me = withDefaults({ name, level: 1, xp: 0, coins: 0 }); save(); return me; };

export const setMe = (s) => { me = s; };
export const logoutSession = () => localStorage.removeItem(KEY);
export const storeSession = (s) => localStorage.setItem(KEY, JSON.stringify(s));

export const showCoins = () => document.querySelectorAll('.coinval').forEach((el) => (el.textContent = me.coins));
