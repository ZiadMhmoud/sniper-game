import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const mat = c => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: .85 });
const metal = mat(0x22252a), wood = mat(0xa8481c), leather = mat(0x4a2c1c), steel = mat(0x8c8f8a),
      glass = new THREE.MeshStandardMaterial({ color: 0x66ccff, emissive: 0x225577 });

// AWP model (public/assets/weapons/awp.glb) fitted into the rifle space below; the code-built Dragunov is the fallback
const SCALE = 1.25, OFFSET = new THREE.Vector3(-.09, 1.12, .52), BOLT = new THREE.Vector3(-.09, 1.12, .3);   // model is 1.15 long, muzzle toward -Z; grip lands at (-.09,1.045,.23)
// "flag" skin: the stock + forend mesh (material aiStandardSurface5SG) is painted from the US flag SVG (hjnilsson/country-flags, public domain), projected from the side by position:
// stars on the stock (z > FLAG_SPLIT), stripes on the forend. The model's own UVs are one packed atlas, so they can't carry a flag.
const FLAG_SPLIT = .12;
const flagTex = () => new Promise((ok, no) => {
  const img = new Image(), c = document.createElement('canvas'); c.width = 2048; c.height = 1024;
  img.onerror = no;
  img.onload = () => {
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 2964, 2100, 0, 0, 1024, 1024);        // left half: star field
    x.drawImage(img, 2964, 2100, 4446, 1800, 1024, 0, 1024, 1024); // right half: stripes
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; ok(t);
  };
  img.src = 'assets/skins/us-flag.svg';
});
function flagify(m, flag) {
  m.onBeforeCompile = sh => {
    sh.uniforms.flag = { value: flag };
    sh.vertexShader = 'varying vec3 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    sh.fragmentShader = 'varying vec3 vP; uniform sampler2D flag;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      bool stock = vP.z > ${FLAG_SPLIT.toFixed(2)};
      vec2 fuv = vec2(stock ? fract((vP.z - ${FLAG_SPLIT.toFixed(2)}) / .2) * .5 : .5 + (vP.z + .11) / .23 * .5, (vP.y + .11) / .14);
      diffuseColor *= texture2D(flag, fuv);`);
  };
}

export function buildRifle(skin) {
  const g = new THREE.Group();
  const flag = skin === 'flag' ? flagTex().catch(() => null) : Promise.resolve(null);   // a failed skin leaves the plain AWP
  Promise.all([new GLTFLoader().loadAsync("assets/weapons/awp.glb"), flag]).then(([{ scene }, flag]) => {
    if (flag) scene.traverse(o => { if (o.isMesh && o.material.name === 'aiStandardSurface5SG') flagify(o.material, flag); });
    scene.rotation.x = Math.PI / 2;   // the file's WeaponGrip node leaves the muzzle on +Y and the scope on -Z: tip it so the muzzle is +Z and up is +Y
    scene.scale.setScalar(SCALE);
    scene.position.copy(OFFSET).sub(BOLT);
    scene.traverse(o => { o.castShadow = o.receiveShadow = true; });
    const pivot = new THREE.Group(); pivot.position.copy(BOLT); pivot.add(scene); g.add(pivot);
    // working the bolt: the rifle rolls (handle up), slides back and forward, rolls down. The model's bolt is part of the body mesh, so the whole rifle moves.
    // onEject fires at the back of the stroke, which is when the empty case comes out
    g.userData.cycle = (onEject) => {
      const t0 = performance.now(); let ejected = false;
      const ease = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
      const step = () => {
        const t = (performance.now() - t0) / 700;
        pivot.rotation.z = .45 * (ease(0, .2, t) - ease(.75, 1, t));
        pivot.position.z = BOLT.z - .05 * Math.sin(Math.min(1, Math.max(0, (t - .2) / .55)) * Math.PI);
        if (!ejected && t > .4) { ejected = true; onEject?.(); }
        if (t < 1) requestAnimationFrame(step); else { pivot.rotation.z = 0; pivot.position.z = BOLT.z; }
      };
      step();
    };
  }, e => { console.error(e); g.add(buildDragunov()); });
  return g;
}

// SVD Dragunov, built along +Z
function buildDragunov() {
  const g = new THREE.Group(), x = -.09;
  const add = (geo, m, y, z, dx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x + dx, y, z); g.add(o); return o; };
  const box = (w, h, d, m, y, z, dx) => add(new THREE.BoxGeometry(w, h, d), m, y, z, dx);
  const tube = (r1, r2, len, m, y, z) => { const o = add(new THREE.CylinderGeometry(r2, r1, len, 8), m, y, z); o.rotation.x = Math.PI / 2; return o; };
  // skeleton stock: side profile as (z, y) with the thumb hole cut out
  const path = (p, pts) => { p.moveTo(...pts[0]); pts.slice(1).forEach(q => p.lineTo(...q)); return p; };
  const profile = path(new THREE.Shape(), [[-.08,1.0],[-.08,1.13],[.02,1.148],[.14,1.135],[.25,1.148],[.25,1.09],[.235,1.0],[.195,.995],[.175,1.055],[.11,1.035]]);
  profile.holes.push(path(new THREE.Path(), [[-.035,1.04],[-.035,1.105],[.14,1.108],[.17,1.085],[.10,1.06]]));
  add(new THREE.ExtrudeGeometry(profile, { depth: .046, bevelEnabled: false }), wood, 0, 0, .023).rotation.y = -Math.PI / 2;
  box(.052, .135, .015, metal, 1.065, -.087);
  box(.058, .035, .13, leather, 1.16, .04);
  // receiver, trigger guard, curved magazine
  box(.056, .065, .27, metal, 1.12, .385);
  box(.012, .008, .115, metal, 1.035, .30);
  box(.04, .075, .085, metal, 1.055, .40);
  box(.04, .06, .08, metal, .998, .412).rotation.x = -.3;
  // wooden handguard with vent slots
  box(.058, .062, .26, wood, 1.108, .65);
  box(.04, .03, .24, wood, 1.152, .65);
  for (const dx of [-.03, .03]) for (let i = 0; i < 5; i++) box(.004, .014, .03, metal, 1.108, .555 + i * .047, dx);
  box(.064, .075, .018, metal, 1.118, .788);
  // long barrel, front sight, slotted flash hider
  tube(.015, .013, .46, metal, 1.118, 1.02);
  tube(.008, .008, .16, metal, 1.15, .87);
  box(.022, .075, .03, metal, 1.15, 1.21);
  tube(.022, .022, .11, metal, 1.118, 1.30);
  for (const dx of [-.022, .022]) box(.004, .01, .07, steel, 1.118, 1.30, dx);
  // PSO-1 scope on its side mount
  box(.03, .02, .15, metal, 1.165, .36);
  box(.018, .045, .07, metal, 1.185, .36);
  tube(.028, .028, .2, metal, 1.225, .38);
  tube(.03, .039, .09, metal, 1.225, .52);
  tube(.04, .03, .07, leather, 1.225, .25);
  tube(.032, .032, .006, glass, 1.225, .568);
  box(.03, .035, .045, metal, 1.262, .39);
  tube(.02, .02, .012, steel, 1.283, .39).rotation.x = 0;
  const dial = tube(.024, .024, .02, steel, 1.22, .39); dial.rotation.set(0, 0, Math.PI / 2); dial.position.x -= .035;
  g.traverse(o => { o.castShadow = o.receiveShadow = true; });
  return g;
}
