// المشهد والكاميرا والإضاءة والسما، وتأثيرات الصورة (post-processing) حسب إعداد الجودة
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from 'n8ao';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { makeSky } from '../world/sky.js';
import { ktx2 } from '../world/gltf.js';
import { settings, PIXEL_CAP } from '../shared/settings.js';
import { state } from './state.js';
import { getRulePolicy } from './rules.js';

// ---------- scene ----------
export const cfg = settings();
export const renderer = new THREE.WebGLRenderer({ antialias: true });
const RATIO = Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2, PIXEL_CAP[cfg.quality] ?? Infinity);
renderer.setPixelRatio(RATIO);
ktx2.detectSupport(renderer);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;   // highlights roll off instead of clipping
document.body.append(renderer.domElement);
export const scene = new THREE.Scene();
export const clouds = makeSky(scene);
scene.fog = new THREE.Fog(0xcfa588, 60, 230);   // matches the sky near the horizon
export const camera = new THREE.PerspectiveCamera(70, 1, .1, 200);
camera.rotation.order = 'YXZ';
// desktop only, and not on 'low': multisampled HDR target + a soft bloom on fire, sparks and the sun. Phones and 'low' draw straight (cheaper)
let composer, grade, shafts;
const sunDir = new THREE.Vector3(), sunNdc = new THREE.Vector3();
if (!matchMedia('(pointer: coarse)').matches && cfg.quality !== 'low') {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  if (cfg.quality === 'high') {
    // ambient occlusion (N8AO, replaces the render pass): darkens creases, wall bases and under cars/props so the flat Lambert boxes gain depth
    const ao = new N8AOPass(scene, camera, innerWidth, innerHeight);
    ao.configuration.gammaCorrection = false;   // OutputPass below does the tone mapping and sRGB
    Object.assign(ao.configuration, { aoRadius: 1.5, distanceFalloff: 1, intensity: 2.5 });
    composer.addPass(ao);
  } else composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), .3, .55, .95));
  // sun shafts: bright pixels smeared radially toward the sun's screen position, faded out when the sun is behind the camera
  shafts = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, sun: { value: new THREE.Vector2(.5, .5) }, strength: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 sun; uniform float strength; varying vec2 vUv;
      void main(){
        vec3 base = texture2D(tDiffuse, vUv).rgb, acc = vec3(0.);
        vec2 step = (sun - vUv) / 40. * .9; vec2 p = vUv; float w = 1.;
        for (int i = 0; i < 40; i++) { p += step; vec3 s = texture2D(tDiffuse, p).rgb; acc += max(s - 1.1, 0.) * w; w *= .94; }
        gl_FragColor = vec4(base + acc * strength * vec3(1., .82, .55) * .12, 1.);
      }`,
  });
  composer.addPass(shafts);
  composer.addPass(new OutputPass());
  // colour grade after tone mapping: a touch of contrast and warmth, a vignette, and a little film grain
  grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        c = (c - .5) * 1.08 + .5;
        float l = dot(c, vec3(.299, .587, .114)); c = mix(vec3(l), c, 1.12);
        c *= mix(vec3(.97, .98, 1.03), vec3(1.04, 1., .95), l);
        vec2 q = vUv - .5; c *= 1. - dot(q, q) * .9;
        c += (fract(sin(dot(vUv * 800. + time, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .025;
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  composer.addPass(grade);
  composer.addPass(new SMAAPass(innerWidth, innerHeight));   // last: it needs the final LDR image
}
{ // image based light from the evening sky: glossy parts of the models pick up its colour
  const envScene = new THREE.Scene(); makeSky(envScene);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(envScene).texture; scene.environmentIntensity = .45;
}
scene.add(new THREE.HemisphereLight(0xfff1dd, 0x6a4a3a, 1.6));
const sun = new THREE.DirectionalLight(0xffd29a, 2);
sun.position.set(-15, 25, 10); sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;   // without these the floor shows stripes
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 50, bottom: -50, far: 90 });
scene.add(sun);
if (getRulePolicy(state).fog) {             // تحدي الضباب: the other roof fades into the dusk
  scene.fog = new THREE.Fog(0xb07a60, 5, 58);
  sun.color.set(0xff9a5a); sun.intensity = 1.5; renderer.toneMappingExposure = .95;
}

export const ray = new THREE.Raycaster();   // واحد بيتشارك لكل فحوصات الرصاص والرؤية

const resize = () => { renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

export const setResolution = part => { renderer.setPixelRatio(RATIO * part); composer?.setPixelRatio(RATIO * part); };

export function render(dt) {
  composer ? (grade.uniforms.time.value = performance.now() % 1000,
    sunNdc.copy(sunDir.copy(sun.position).normalize().multiplyScalar(1000).add(camera.position)).project(camera),
    shafts.uniforms.sun.value.set(sunNdc.x / 2 + .5, sunNdc.y / 2 + .5),
    shafts.uniforms.strength.value = sunNdc.z < 1 ? 1 : 0,
    composer.render(dt)) : renderer.render(scene, camera);
}
