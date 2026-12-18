// الكوبري بين سطحك وسطح الجيران: بيظبط المجسم ويقرا ارتفاع أرضيته عشان الفيزياء
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROOF, ROOF_GAP, BRIDGE, PERCH } from '../world/map.js';
import { setSag } from './physics.js';
import { scene } from './renderer.js';

const loader = new GLTFLoader();

// the rope bridge (Mint, CC0): posts end on our roof, stone end on the neighbour's. Its deck height is read off the model for the physics
loader.loadAsync('assets/city/rope-bridge.glb').then(({ scene: model }) => {
  model.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshLambertMaterial({ map: o.material.map }); o.receiveShadow = true; } });
  const from = -ROOF.x + .2, to = PERCH.x1 - .3, down = new THREE.Raycaster();
  model.scale.set(3.7, 2.8, (from - to) / 1.9); model.rotation.y = Math.PI / 2; model.position.set((from + to) / 2, 0, BRIDGE.z);
  const deck = x => { model.updateMatrixWorld(true); down.set(new THREE.Vector3(x, 8, BRIDGE.z), new THREE.Vector3(0, -1, 0)); return down.intersectObject(model, true)[0]?.point.y; };
  model.scale.y *= PERCH.y / (deck(-13.6) - deck(-8.2));         // stone end exactly at the neighbour's roof height
  model.position.y = -deck(-8.2);                                // posts end exactly at ours
  // saw off the crossbars between the gate posts at both ends: they blocked the way (triangles above the deck, between the posts)
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position, index = o.geometry.index, v = new THREE.Vector3(), keep = [];
    for (let i = 0; i < index.count; i += 3) {
      v.set(0, 0, 0); for (let k = 0; k < 3; k++) v.add(new THREE.Vector3().fromBufferAttribute(pos, index.getX(i + k)).applyMatrix4(o.matrixWorld));
      v.multiplyScalar(1 / 3);
      const bar = Math.abs(v.z - BRIDGE.z) < .46 && ((v.x > from - 2 && v.y > .75) || (v.x < to + 2 && v.y > PERCH.y + .3));   // one bar at each end
      if (!bar) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    }
    o.geometry = o.geometry.clone(); o.geometry.setIndex(keep);
  });
  const samples = [];
  // stop short of the gate posts: a ray there lands on the crossbar, not the deck
  for (let x = to; x <= from - .6; x += .2) { const y = deck(x); if (y !== undefined) samples.push([x, y]); }
  setSag(samples);
  const twin = model.clone();                                    // the other roof has the mirror image
  twin.rotation.y += Math.PI; twin.position.set(-model.position.x, model.position.y, ROOF_GAP - model.position.z);
  scene.add(model, twin);
});
