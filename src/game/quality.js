// جودة بتتظبط لوحدها: لو الفريم أتقل من 20 مللي، دقة الرسم والعشب بينزلوا درجة
// ?stats بيعرض وقت الفريم وأرقام renderer.info (للقياس على موبايل حقيقي)
import { renderer, setResolution } from './renderer.js';
import { thinGrass } from '../world/grass.js';

export const STEPS = [[1, 1], [.85, .7], [.7, .45], [.6, .25]];   // [resolution, grass]
// shortcut: only ever steps down until the next match; step back up if players report staying blurry after one slow spell
export function makeGovernor(apply) {
  let level = 0, sum = 0, frames = 0, slow = 0;
  return ms => {
    if (ms > 250) return level;                       // a hitch (tab switch, loading) is not the frame rate
    sum += ms; frames++;
    if (sum < 2000) return level;                     // judged two seconds at a time, two slow ones in a row
    slow = sum / frames > 20 ? slow + 1 : 0;
    sum = frames = 0;
    if (slow === 2 && level < STEPS.length - 1) { slow = 0; apply(STEPS[++level]); }
    return level;
  };
}
const govern = makeGovernor(([resolution, grass]) => { setResolution(resolution); thinGrass(grass); });

let panel, shown = 0, count = 0, since = 0;
if (new URLSearchParams(location.search).has('stats')) {
  panel = Object.assign(document.createElement('div'), { dir: 'ltr' });
  panel.style.cssText = 'direction:ltr;position:fixed;left:50%;translate:-50%;bottom:4px;white-space:nowrap;z-index:50;font:12px monospace;color:#fff;background:#000a;padding:4px 8px;pointer-events:none';
  document.body.append(panel);
  renderer.info.autoReset = false;                    // count every post-processing pass, not just the last
}
export function qualityTick(ms) {
  const level = govern(ms);
  if (!panel) return;
  shown += ms; count++;
  if (shown - since > 500) {
    const { render, memory } = renderer.info;
    panel.textContent = `${((shown - since) / count).toFixed(1)} ms · level ${level} · ${render.calls} calls · ${Math.round(render.triangles / 1000)}k tris · ${memory.textures} tex`;
    since = shown; count = 0;
  }
  renderer.info.reset();
}
