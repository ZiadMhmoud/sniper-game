// on-screen controls for phones: a stick on the left, drag anywhere to aim, buttons for the rest.
// Movement and actions go through the same key events as the keyboard, so every game rule stays in one place.

const DEAD = 14, REACH = 55, RUN = 75;   // pixels of thumb travel

// which movement keys a stick offset holds: 8 ways, and pushed past the ring = run
export function stickKeys(dx, dy) {
  const d = Math.hypot(dx, dy), on = d > DEAD, side = d * .38;
  return { KeyW: on && dy < -side, KeyS: on && dy > side, KeyA: on && dx < -side, KeyD: on && dx > side, TouchRun: d > RUN };
}

export function makeTouch(root, { keys, look, fire, scope, zoom, pause, wheel }) {
  const press = (code, down) => { if (!!keys[code] !== down) dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code })); };
  const pointers = new Map(), stick = root.querySelector('#stick'), knob = stick.firstElementChild;
  let walking = null;                                   // the pointer on the stick
  const actions = { fire, scope, zoom, pause, wheel,
    KeyC: el => { press('KeyC', !keys.KeyC); el.classList.toggle('on', !!keys.KeyC); },     // crouch stays down until tapped again
    KeyR: () => { press('KeyR', true); press('KeyR', false); } };
  const held = new Set(['Space', 'ShiftLeft']);

  root.addEventListener('pointerdown', e => {
    e.preventDefault();                                 // no emulated mouse clicks, no page gestures
    const b = e.target.dataset.b, p = { b, x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, p);
    root.setPointerCapture(e.pointerId);
    if (!b && walking === null && e.clientX < innerWidth * .45) {   // the stick comes to the thumb
      walking = e.pointerId;
      Object.assign(stick.style, { left: e.clientX + 'px', top: e.clientY + 'px', bottom: 'auto', translate: '-50% -50%' });
    } else if (held.has(b)) press(b, true);
    else actions[b]?.(e.target);
  });

  root.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (e.pointerId === walking) {
      for (const [code, down] of Object.entries(stickKeys(dx, dy))) press(code, down);
      const k = Math.min(1, REACH / (Math.hypot(dx, dy) || 1));
      knob.style.translate = `${dx * k}px ${dy * k}px`;
    } else { look(dx, dy); p.x = e.clientX; p.y = e.clientY; }   // a thumb on a button aims too: fire and drag
  });

  const release = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (e.pointerId === walking) {
      walking = null;
      for (const code in stickKeys(0, 0)) press(code, false);
      stick.style.cssText = knob.style.cssText = '';
    } else if (held.has(p.b)) press(p.b, false);
  };
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);
  addEventListener('blur', () => root.querySelector('[data-b=KeyC]').classList.remove('on'));   // the game drops all keys on blur
  root.hidden = false;
}
