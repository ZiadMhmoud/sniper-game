import { settings } from './settings.js';
// sound: Kenney Impact Sounds (CC0, public/assets/sfx) for hits and crashes, and a synthesised rifle shot
// (no licensed gunshot or traffic recording was found on GitHub)
const KINDS = { stone: 'impactMining_00', plate: 'impactPlate_heavy_00', metal: 'impactMetal_heavy_00', tin: 'impactMetal_light_00', wood: 'impactWood_heavy_00', punch: 'impactPunch_heavy_00', soft: 'impactSoft_heavy_00' };
const COUNT = { stone: 5 }, buffers = {};
let ctx, master, reverb;
export const setVolume = (v) => { if (master) master.gain.value = .9 * v / 80; };   // live, from the pause menu

function start() {
  if (ctx) return ctx;
  ctx = new AudioContext();
  master = ctx.createGain(); master.gain.value = .9 * settings().volume / 80; master.connect(ctx.destination);   // menu volume 80 = the original level
  // a short noisy tail: the rooftops echo
  const len = ctx.sampleRate * 1.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.5; }
  reverb = ctx.createConvolver(); reverb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = .5; reverb.connect(wet).connect(master);
  for (const [kind, name] of Object.entries(KINDS)) {
    buffers[kind] = [];
    for (let i = 0; i < (COUNT[kind] ?? 3); i++) {
      fetch(`assets/sfx/${name}${i}.ogg`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(b => buffers[kind].push(b), () => {});
    }
  }
  // recorded gunshots and explosion (CC0, public/assets/sfx/gun)
  for (const [kind, names] of Object.entries({ shot: ['gun/a1', 'gun/a2', 'gun/b1', 'gun/b2', 'gun/b3', 'mixkit/gunshot', 'mixkit/shatter'], blast: ['gun/explosion', 'mixkit/explosion', 'mixkit/explosion2'], plane: ['mixkit/plane'] })) {
    buffers[kind] = [];
    for (const n of names) fetch(`assets/sfx/${n}.${n.startsWith('mixkit') ? 'mp3' : 'ogg'}`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(b => buffers[kind].push(b), () => {});
  }
  return ctx;
}
addEventListener('pointerdown', start, { once: true }); addEventListener('keydown', start, { once: true });

// one of the recorded hits, a little different every time (speed = pitch)
export function hit(kind, { volume = 1, rate = 1, wet = .25 } = {}) {
  start();
  const list = buffers[kind]; if (!list?.length) return;
  const src = ctx.createBufferSource(), gain = ctx.createGain(), send = ctx.createGain();
  src.buffer = list[Math.floor(Math.random() * list.length)]; src.playbackRate.value = rate * (.92 + Math.random() * .16);
  gain.gain.value = volume; send.gain.value = wet;
  src.connect(gain).connect(master); gain.connect(send).connect(reverb); src.start();
}

const noise = seconds => {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b; return s;
};
// a rifle shot: sharp crack, a low thump, a rumbling tail. far = somebody else's shot, muffled and quieter
export function gun(volume = 1, far = false) {
  start(); const t = ctx.currentTime, out = ctx.createGain(), tone = ctx.createBiquadFilter();
  tone.type = 'lowpass'; tone.frequency.value = far ? 1500 : 9000; out.gain.value = volume * (far ? .6 : 1);
  out.connect(tone); tone.connect(master); const send = ctx.createGain(); send.gain.value = far ? .9 : .55; tone.connect(send).connect(reverb);
  const crack = noise(.12), hp = ctx.createBiquadFilter(), cg = ctx.createGain();
  hp.type = 'highpass'; hp.frequency.value = 1800; cg.gain.setValueAtTime(1.1, t); cg.gain.exponentialRampToValueAtTime(.001, t + .09);
  crack.connect(hp).connect(cg).connect(out); crack.start(t);
  const body = noise(.5), lp = ctx.createBiquadFilter(), bg = ctx.createGain();
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(220, t + .35);
  bg.gain.setValueAtTime(.9, t); bg.gain.exponentialRampToValueAtTime(.001, t + .42);
  body.connect(lp).connect(bg).connect(out); body.start(t);
  const thump = ctx.createOscillator(), tg = ctx.createGain();
  thump.frequency.setValueAtTime(170, t); thump.frequency.exponentialRampToValueAtTime(38, t + .18);
  tg.gain.setValueAtTime(1.3, t); tg.gain.exponentialRampToValueAtTime(.001, t + .22);
  thump.connect(tg).connect(out); thump.start(t); thump.stop(t + .25);
  hit('punch', { volume: .35 * volume, rate: 1.6, wet: 0 });
  // the recorded shot on top: lower and wetter when it is far away
  hit('shot', { volume: (far ? .7 : 1.25) * volume, rate: far ? .8 : .9, wet: far ? .9 : .5 });
}
// an explosion: the recorded punch and rumble slowed right down, with the shot's rumbling noise under them
// a plane passing overhead (Mixkit, free licence)
// returns { stop } so the sound can be cut when the plane is shot down
export function flyby(volume = .7) {
  start(); const list = buffers.plane; if (!list?.length) return { stop() {} };
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = list[0]; gain.gain.value = volume; src.connect(gain).connect(master); src.start();
  return { stop() { gain.gain.setTargetAtTime(0, ctx.currentTime, .12); src.stop(ctx.currentTime + .6); } };
}
// a falling plane: a whistle that drops in pitch with a wind roar, rising in volume as it nears the ground (synthesised)
export function fall(seconds = 3, volume = 1) {
  start(); const t = ctx.currentTime, out = ctx.createGain();
  out.gain.setValueAtTime(.001, t); out.gain.exponentialRampToValueAtTime(.7 * volume, t + seconds * .8); out.connect(master); out.connect(reverb);
  const whistle = ctx.createOscillator(); whistle.type = 'sawtooth';
  whistle.frequency.setValueAtTime(1500, t); whistle.frequency.exponentialRampToValueAtTime(300, t + seconds);
  const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.Q.value = 6; wf.frequency.setValueAtTime(1800, t); wf.frequency.exponentialRampToValueAtTime(450, t + seconds);
  whistle.connect(wf).connect(out); whistle.start(t);
  const wind = noise(seconds + 1), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const wg = ctx.createGain(); wg.gain.value = .8; wind.connect(lp).connect(wg).connect(out); wind.start(t);
  return { stop() { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0, ctx.currentTime, .05); whistle.stop(ctx.currentTime + .4); wind.stop(ctx.currentTime + .4); } };
}
export function boom(volume = 1) {
  start(); gun(volume * .8);
  hit('blast', { volume: volume * 1.4, rate: .85, wet: .6 });
  hit('punch', { volume: volume * 1.2, rate: .45, wet: .6 }); hit('plate', { volume: volume * .8, rate: .4, wet: .5 });
  setTimeout(() => hit('soft', { volume: volume * .9, rate: .5, wet: .5 }), 220);
}
