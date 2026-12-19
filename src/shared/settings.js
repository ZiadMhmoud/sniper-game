// Menu settings, shared by the menu and the game through localStorage. Sensitivity 50 keeps the original feel.
const KEY = 'sniper.settings';
export const DEFAULTS = { volume: 80, aim: 50, scope: 50, scope2: 50, smooth: 25, gyro: false, gyroSens: 50, quality: 'high' };
export const settings = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; } };
export const saveSettings = (s) => localStorage.setItem(KEY, JSON.stringify(s));
export const sensitivity = (v) => .4 + v * .012;                       // 0..100 -> x0.4..x1.6
export const PIXEL_CAP = { low: 1, mid: 1.5, high: Infinity };          // high = the game's own cap
