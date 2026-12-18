// shot feedback: window panes that shatter (the bullet goes on through) and brass that pops out of the rifle
import * as THREE from 'three';

const r = n => (Math.random() - .5) * n;
const GRAVITY = 9.8, MAX_SHARDS = 60, MAX_BRASS = 24;
const shardGeo = new THREE.BoxGeometry(1, 1, .006);
const brassGeo = new THREE.CylinderGeometry(.006, .006, .045, 8);

// hooks: floor(x, z) height of the ground under a point, sound(kind, opts)
export function makeHitFx(scene, { floor, sound }) {
  const panes = [], loose = [];      // loose = shards and casings, anything still moving or lying about
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xd2ecf5, transparent: true, opacity: .35, roughness: .03, clearcoat: 1, depthWrite: false });
  const shardMat = new THREE.MeshPhysicalMaterial({ color: 0xc8e6f0, transparent: true, opacity: .55, roughness: .05, side: THREE.DoubleSide });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: .9, roughness: .3 });

  const add = (mesh, v, spin, kind) => {
    scene.add(mesh); loose.push({ mesh, v, spin, kind, rest: false, bounced: false });
    const count = loose.filter(l => l.kind === kind).length, cap = kind === 'brass' ? MAX_BRASS : MAX_SHARDS;
    if (count > cap) { const i = loose.findIndex(l => l.kind === kind); scene.remove(loose[i].mesh); loose.splice(i, 1); }
  };

  return {
    panes,
    // a pane of glass centred at x, y, z (thin in z), w wide and h high
    pane(x, y, z, w, h) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .02), glassMat);
      m.position.set(x, y, z); m.userData.glass = { w, h }; scene.add(m); panes.push(m);
      return m;
    },
    // the bullet hit `pane` at `point`, travelling along `dir`
    shatter(pane, point, dir) {
      if (!pane.visible) return;
      pane.visible = false;
      sound('glass', { volume: 1, wet: .4 });
      const { w, h } = pane.userData.glass;
      for (let i = 0; i < 26; i++) {
        const s = new THREE.Mesh(shardGeo, shardMat), size = .05 + Math.random() * .1;
        s.scale.set(size, size * (.6 + Math.random() * .8), 1);
        s.position.copy(pane.position).add(new THREE.Vector3(r(w), r(h), 0));
        s.rotation.set(r(2), r(2), r(2));
        // most of it goes the way the bullet was going, the rest drops where it stood
        add(s, dir.clone().multiplyScalar(1 + Math.random() * 2.5).add(new THREE.Vector3(r(2), Math.random() * 1.5, r(2))), new THREE.Vector3(r(10), r(10), r(10)), 'shard');
      }
    },
    // one empty case out of the rifle's ejection port (right side, over the magazine well)
    eject(rifle) {
      const at = rifle.localToWorld(new THREE.Vector3(-.045, 1.13, .38));
      const side = new THREE.Vector3(1, 0, 0).transformDirection(rifle.matrixWorld);
      const m = new THREE.Mesh(brassGeo, brassMat); m.position.copy(at); m.rotation.set(r(3), r(3), r(3));
      add(m, side.multiplyScalar(1.6 + Math.random() * .6).add(new THREE.Vector3(r(.4), 1.2 + Math.random() * .5, r(.4))), new THREE.Vector3(r(25), r(25), r(25)), 'brass');
    },
    update(dt) {
      for (const l of loose) {
        if (l.rest) continue;
        l.v.y -= GRAVITY * dt; l.mesh.position.addScaledVector(l.v, dt);
        l.mesh.rotation.x += l.spin.x * dt; l.mesh.rotation.y += l.spin.y * dt; l.mesh.rotation.z += l.spin.z * dt;
        const ground = floor(l.mesh.position.x, l.mesh.position.z) + .01;
        if (l.mesh.position.y > ground) continue;
        l.mesh.position.y = ground;
        if (!l.bounced && l.v.y < -1.5) {         // one bounce with a little ring for brass
          l.bounced = true; l.v.y *= -.35; l.v.x *= .5; l.v.z *= .5; l.spin.multiplyScalar(.4);
          sound(l.kind === 'brass' ? 'tin' : 'glass', { volume: l.kind === 'brass' ? .15 : .12, rate: l.kind === 'brass' ? 3.2 : 2, wet: .1 });
        } else { l.rest = true; l.mesh.rotation.x = l.kind === 'brass' ? Math.PI / 2 : -Math.PI / 2; }   // lies flat
      }
    },
    reset() {
      for (const l of loose.splice(0)) scene.remove(l.mesh);
      for (const p of panes) p.visible = true;
    },
  };
}
