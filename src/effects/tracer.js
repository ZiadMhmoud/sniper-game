// شكل الطلقة وهي طايرة (طلقتي وطلقة الخصم): وميض، رصاصة منوّرة بذيل، وشرار عند الخبطة
import * as THREE from 'three';

export const SPEED = 80;                     // متر في الثانية: أبطأ من الحقيقة عشان تتشاف
const MINE = 220;                       // my own: quick enough to feel instant, slow enough to watch it arrive
const TAIL = 6;                         // metres of streak behind the bullet
const canvas = document.createElement('canvas');
canvas.width = canvas.height = 64;
const g = canvas.getContext('2d'), fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
for (const [stop, color] of [[0, '#fffdf0'], [.25, '#ffe14d'], [.55, '#ffab00cc'], [1, '#ff7a0000']]) fade.addColorStop(stop, color);
g.fillStyle = fade; g.fillRect(0, 0, 64, 64);
const map = new THREE.CanvasTexture(canvas);
const glowing = { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, toneMapped: false };
const glowMat = new THREE.SpriteMaterial({ map, ...glowing });
// a solid yellow core (glow alone washes out against the bright sky) inside a soft gold halo, tapering to the tail
const streak = radius => new THREE.CylinderGeometry(radius, 0, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -.5);
const coreGeo = streak(.05), coreMat = new THREE.MeshBasicMaterial({ color: 0xffdd1f, fog: false, toneMapped: false });
const haloGeo = streak(.14), haloMat = new THREE.MeshBasicMaterial({ color: 0xffa200, opacity: .5, ...glowing });
const brass = new THREE.MeshBasicMaterial({ color: 0xffd76a });
const bulletGeo = new THREE.CylinderGeometry(.025, .025, .14, 8).rotateX(Math.PI / 2);

const glow = size => { const s = new THREE.Sprite(glowMat); s.scale.setScalar(size); return s; };

export function makeTracers(scene) {
  const flying = [], fading = [];
  const flash = (at, size, life) => {
    const s = glow(size); s.position.copy(at); scene.add(s);
    fading.push({ object: s, life, v: null });
  };
  // mine: seen from behind the rifle. muzzle: size of the flash, 0 for none. spark: false when it hit nothing
  // sweep(a, b): asked about each stretch flown; a point it returns is where the bullet stops
  function fire(from, to, arrive, { mine = false, muzzle = 1.6, spark = true, sweep } = {}) {
    const dir = to.clone().sub(from), length = dir.length();
    dir.normalize();
    const object = new THREE.Group(), trail = new THREE.Group(), slug = new THREE.Mesh(bulletGeo, brass), head = glow(.7);
    trail.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(haloGeo, haloMat));
    object.add(slug, trail, head);
    object.position.copy(from);
    object.lookAt(to);
    scene.add(object);
    flying.push({ object, trail, slug, head, from: from.clone(), dir, length, gone: 0, speed: mine ? MINE : SPEED, mine, spark, sweep, arrive, landed: false });
    if (muzzle) flash(from.clone().addScaledVector(dir, mine ? .2 : .9), muzzle, .08);
  }
  function update(dt) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const b = flying[i], was = Math.min(b.length, b.gone);
      b.gone += b.speed * dt;
      const struck = b.sweep && !b.landed && b.sweep(b.from.clone().addScaledVector(b.dir, was), b.from.clone().addScaledVector(b.dir, Math.min(b.length, b.gone)));
      if (struck) { b.length = b.from.distanceTo(struck); b.spark = true; b.sweep = null; }
      // the head stops at the target and the tail runs into it: the streak is seen to get all the way there
      const tip = Math.min(b.length, b.gone), tail = Math.max(0, b.gone - TAIL);
      b.object.position.copy(b.from).addScaledVector(b.dir, tip);
      b.trail.scale.z = Math.max(.01, tip - tail);
      if (b.mine) b.head.scale.setScalar(Math.min(.7, .03 + tip * .03));   // a big glow right in front of my eye would blind
      if (tip === b.length && !b.landed) {
        b.landed = true; b.slug.visible = b.head.visible = false;
        if (b.spark) {
          const at = b.object.position;
          flash(at.clone(), .9, .12);
          for (let n = 0; n < 10; n++) {                            // sparks bounce back
            const s = glow(.09); s.position.copy(at); scene.add(s);
            const v = new THREE.Vector3(Math.random() - .5, Math.random(), Math.random() - .5).multiplyScalar(5).addScaledVector(b.dir, -2);
            fading.push({ object: s, life: .35, v });
          }
        }
        b.arrive?.();
      }
      if (tail >= b.length) { scene.remove(b.object); flying.splice(i, 1); }
    }
    for (let i = fading.length - 1; i >= 0; i--) {
      const f = fading[i];
      if (f.v) { f.v.y -= 12 * dt; f.object.position.addScaledVector(f.v, dt); }
      if ((f.life -= dt) <= 0) { scene.remove(f.object); fading.splice(i, 1); }
    }
  }
  return { fire, update };
}
