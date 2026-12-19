// التصويب: حساسية كل تقريب، تنعيم اللمس، الجيرو، ومساعدة خفيفة ضد البوت
import * as THREE from 'three';
import { sensitivity } from '../shared/settings.js';
import { camera, cfg } from './renderer.js';
import { gunNow } from './arsenal.js';
import { state, ZOOM } from './state.js';

// radians of view per radian asked for: narrower view = slower, each scope step has its own slider
export const zoomScale = () => state.scoped
  ? ZOOM[state.zoom] * gunNow().zoom / 70 * sensitivity(state.zoom ? cfg.scope2 : cfg.scope)
  : sensitivity(cfg.aim);
export function turn(yaw, pitch) {
  state.yaw += yaw;
  state.pitch = THREE.MathUtils.clamp(state.pitch + pitch, -1.2, 1.2);
}
// thumb and gyro go through here: the same total turn, spread over a few frames so a shaky hand does not show
let yawLeft = 0, pitchLeft = 0;
export function softTurn(yaw, pitch) { yawLeft += yaw; pitchLeft += pitch; }
export const share = (dt, smooth) => 1 - Math.exp(-dt / (smooth * .0008));   // smooth 0..100 = 0..80 ms; 0 gives 1
export function aimTick(dt) {
  if (state.paused) { yawLeft = pitchLeft = 0; return; }
  const k = share(dt, cfg.smooth);
  turn(yawLeft * k, pitchLeft * k);
  yawLeft *= 1 - k; pitchLeft *= 1 - k;
}

// ---------- gyro ----------
const euler = new THREE.Euler(), quat = new THREE.Quaternion(), screenTurn = new THREE.Quaternion(), ahead = new THREE.Vector3();
const UPRIGHT = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), Z = new THREE.Vector3(0, 0, 1);
// where the back of the phone points, from the browser's three angles (degrees) and how the screen is turned
export function heading(alpha, beta, gamma, screenAngle) {
  const rad = THREE.MathUtils.degToRad;
  quat.setFromEuler(euler.set(rad(beta), rad(alpha), -rad(gamma), 'YXZ')).multiply(UPRIGHT).multiply(screenTurn.setFromAxisAngle(Z, -rad(screenAngle)));
  ahead.set(0, 0, -1).applyQuaternion(quat);
  return { yaw: Math.atan2(-ahead.x, -ahead.z), pitch: Math.asin(THREE.MathUtils.clamp(ahead.y, -1, 1)) };
}
// slow hands get less than 1:1 (fine aim), fast flicks get more. speed in degrees per second
export const gyroGain = speed => THREE.MathUtils.clamp((speed / 40) ** .4, .35, 1.6);
let last = null, seen = false;
export const gyroOn = () => cfg.gyro && seen;
function tilt(e) {
  if (e.alpha === null) return;
  seen = true;
  const now = { ...heading(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0), at: e.timeStamp };
  const before = last; last = now;
  const dt = before && (now.at - before.at) / 1000;
  if (!cfg.gyro || state.paused || state.wheel || !before || !(dt > 0) || dt > .2) return;
  const yaw = THREE.MathUtils.euclideanModulo(now.yaw - before.yaw + Math.PI, Math.PI * 2) - Math.PI, pitch = now.pitch - before.pitch;
  const k = gyroGain(THREE.MathUtils.radToDeg(Math.hypot(yaw, pitch)) / dt) * sensitivity(cfg.gyroSens) * zoomScale();
  softTurn(yaw * k, pitch * k);
}
// iOS only hands out the gyro from inside a tap, and every browser wants https (or localhost)
let asked = false;
export function startGyro() {
  if (asked || !cfg.gyro) return;
  asked = true;
  const listen = () => addEventListener('deviceorientation', tilt);
  if (typeof DeviceOrientationEvent?.requestPermission !== 'function') return listen();
  DeviceOrientationEvent.requestPermission().then(answer => answer === 'granted' ? listen() : state.message = 'الجيرو مرفوض من المتصفح', () => asked = false);
}

// PRD: light help against the bot only, off with the gyro. It never moves the view, it only slows the thumb over the target
const toFoe = new THREE.Vector3(), looking = new THREE.Vector3();
export function assist(foe) {
  if (state.online !== null || gyroOn() || state.hp <= 0 || !foe.visible || !state.inSight) return 1;
  toFoe.copy(foe.position).setY(foe.position.y + .9).sub(camera.position);
  return camera.getWorldDirection(looking).angleTo(toFoe) < Math.atan2(.8, toFoe.length()) ? .55 : 1;
}
