// شكل طلقة الخصم وهي جاية: وميض، رصاصة منوّرة بذيل، وشرار عند الخبطة
import * as THREE from 'three';

const SPEED = 80;                       // متر في الثانية: أبطأ من الحقيقة عشان تتشاف
const canvas = document.createElement('canvas');
canvas.width = canvas.height = 64;
const g = canvas.getContext('2d'), fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
for (const [stop, color] of [[0, '#fff'], [.25, '#ffe9a0'], [.55, '#ff8a1ecc'], [1, '#ff5a0000']]) fade.addColorStop(stop, color);
g.fillStyle = fade; g.fillRect(0, 0, 64, 64);
const map = new THREE.CanvasTexture(canvas);
const glowing = { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false };
const glowMat = new THREE.SpriteMaterial({ map, ...glowing });
const trailGeo = new THREE.CylinderGeometry(.03, 0, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -.5);
const trailMat = new THREE.MeshBasicMaterial({ color: 0xffb347, opacity: .75, ...glowing });
const brass = new THREE.MeshBasicMaterial({ color: 0xffd76a });
const bulletGeo = new THREE.CylinderGeometry(.025, .025, .14, 8).rotateX(Math.PI / 2);

const glow = size => { const s = new THREE.Sprite(glowMat); s.scale.setScalar(size); return s; };

export function makeTracers(scene) {
  const flying = [], fading = [];
  const flash = (at, size, life) => {
    const s = glow(size); s.position.copy(at); scene.add(s);
    fading.push({ object: s, life, v: null });
  };
  function fire(from, to, arrive) {
    const dir = to.clone().sub(from), length = dir.length();
    dir.normalize();
    const object = new THREE.Group(), trail = new THREE.Mesh(trailGeo, trailMat);
    object.add(new THREE.Mesh(bulletGeo, brass), trail, glow(.65));
    object.position.copy(from);
    object.lookAt(to);
    scene.add(object);
    flying.push({ object, trail, from: from.clone(), dir, length, gone: 0, arrive });
    flash(from.clone().addScaledVector(dir, .9), 1.6, .08);      // muzzle
  }
  function update(dt) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const b = flying[i];
      b.gone = Math.min(b.length, b.gone + SPEED * dt);
      b.object.position.copy(b.from).addScaledVector(b.dir, b.gone);
      b.trail.scale.z = Math.max(.01, Math.min(5, b.gone));
      if (b.gone < b.length) continue;
      scene.remove(b.object);
      flying.splice(i, 1);
      flash(b.object.position, .9, .12);
      for (let n = 0; n < 10; n++) {                              // sparks bounce back
        const s = glow(.09); s.position.copy(b.object.position); scene.add(s);
        const v = new THREE.Vector3(Math.random() - .5, Math.random(), Math.random() - .5).multiplyScalar(5).addScaledVector(b.dir, -2);
        fading.push({ object: s, life: .35, v });
      }
      b.arrive();
    }
    for (let i = fading.length - 1; i >= 0; i--) {
      const f = fading[i];
      if (f.v) { f.v.y -= 12 * dt; f.object.position.addScaledVector(f.v, dt); }
      if ((f.life -= dt) <= 0) { scene.remove(f.object); fading.splice(i, 1); }
    }
  }
  return { fire, update };
}
