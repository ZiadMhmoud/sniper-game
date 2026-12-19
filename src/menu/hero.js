// الشخصية الـ3D في الصفحة الرئيسية: نفس جندي اللعبة، وسلاحه بالشكل المجهّز
import * as THREE from 'three';
import { loadCharacter } from '../actors/character.js';
import { buildRifle } from '../actors/rifle.js';
import { ktx2 } from '../world/gltf.js';
import { GUNS } from './menu-data.js';
import { resolveAppearance } from '../shared/characters.js';
import { me } from './session.js';

export function mountHero(canvas, screen = 'home', loadout = () => me?.loadout) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  ktx2.detectSupport(renderer);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, .1, 20);
  camera.position.set(0, 1.1, screen === 'home' ? 4 : 4.4);   // the preview box is shorter: step back to keep the feet in
  camera.lookAt(0, .9, 0);
  scene.add(new THREE.HemisphereLight(0xdfe4ff, 0x3a2a2a, 1.5));
  const key = new THREE.DirectionalLight(0xffe2bd, 2.2), rim = new THREE.DirectionalLight(0xff9a4a, 2);
  key.position.set(1, 2, 3);
  rim.position.set(2, 1.5, -2);
  scene.add(key, rim);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sig = '', soldier, last = 0, size = '';
  async function dress(look) {
    sig = look.signature;
    const c = await loadCharacter(look.model, buildRifle(look.weaponSkin), look.tint, { height: look.height });
    if (look.signature !== sig) return;     // appearance changed again while loading
    if (soldier) scene.remove(soldier);
    c.rotation.y = -.9;                     // three quarters, aiming to the left
    scene.add(soldier = c);
  }
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, .1);
    last = now;
    if (!document.body.classList.contains('on-' + screen)) return;
    const look = resolveAppearance(loadout(), { guns: GUNS });
    if (look.signature !== sig) dress(look).catch(console.error);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const ratio = Math.min(3, devicePixelRatio * (parseFloat(document.documentElement.style.getPropertyValue('--s')) || 1));
    if (size !== `${w} ${h} ${ratio}`) {    // the stage is CSS-scaled: render at the size actually on screen
      size = `${w} ${h} ${ratio}`;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    soldier?.userData.pose(still ? 0 : dt);
    renderer.render(scene, camera);
  });
}
