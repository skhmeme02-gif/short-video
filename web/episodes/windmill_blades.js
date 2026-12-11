// Episode 7: Why Every Wind Turbine Has Exactly 3 Blades
import { THREE, toon, smooth, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, cyl, sphere, addGround, addMeadowBackdrop, addRocks, addClouds } from '../kit.js';

export function createEpisode(scene) {
  // Rolling sunlit green hilltop
  const heightFn = (x, z) => 2.2 * Math.exp(-(x * x + z * z) / 260) - 0.6 + 0.16 * Math.sin(x * 0.08) * Math.cos(z * 0.09);
  addGround(scene, 160, 44, (x, y, z, c) => {
    const r = Math.hypot(x, z);
    c.set(r < 4.5 ? '#b3a384' : (y > 0.35 ? '#91c254' : '#7cae46'));
  }, heightFn, 'grass');

  const skyDome = addMeadowBackdrop(scene, {
    excludeFn: (x, z) => Math.hypot(x, z) < 12.0 || (z > 3.0 && Math.abs(x) < 24.0),
    heightFn, treeCount: 68, bushCount: 72, grassCount: 240, seed: 707,
  });
  const clouds = addClouds(scene, [[-14, 17, -30, 3.4], [16, 19, -36, 4.0], [-2, 22, -44, 4.4]], '#fffdf8');
  addRocks(scene, [[-5.2, 1.3, 2.8, 0.65], [4.8, 1.4, -3.5, 0.72], [-4.5, 1.3, -4.8, 0.6]], '#9c9286', 70);

  // Subtle distant background wind-farm turbines for rich horizon depth
  const bgHubs = [];
  const bgBladeGeo = new THREE.BoxGeometry(0.24, 3.6, 0.08).translate(0, 1.8, 0);
  const bgMat = toon('#e6ece8', { flat: false });
  for (const [bx, bz, sc] of [[-24, -30, 0.85], [25, -36, 0.78]]) {
    const g = new THREE.Group();
    g.position.set(bx, heightFn(bx, bz), bz);
    g.scale.setScalar(sc);
    const t = cyl(0.26, 0.48, 8.8, 10, '#e6ece8', 0.025); t.position.y = 4.4;
    const h = new THREE.Group(); h.position.set(0, 8.8, 0.55);
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Group(); w.rotation.z = (i / 3) * PI * 2;
      w.add(part(bgBladeGeo, bgMat, 0.018, { cast: false }));
      h.add(w);
    }
    g.add(t, h);
    scene.add(g);
    bgHubs.push(h);
  }

  // Hero Turbine: concrete foundation pad + sleek tapered steel tower (receive:false -> zero shadow stripes!)
  const pad = cyl(1.6, 1.9, 0.5, 14, '#b8b2a6', 0.03, { tex: 'concrete', repX: 2, repY: 1, receive: true });
  pad.position.set(0, 1.55, 0);
  scene.add(pad);

  const towerPivot = new THREE.Group();
  towerPivot.position.set(0, 1.65, 0);
  const tower = cyl(0.36, 0.68, 10.5, 18, '#eef2ee', 0.035, { tex: 'metal', repX: 2, repY: 6, receive: false });
  tower.position.y = 5.25;
  const door = box(0.36, 0.85, 0.16, '#5c6670', 0.012);
  door.position.set(0, 0.55, 0.62);
  towerPivot.add(tower, door);

  const nacelle = new THREE.Group();
  nacelle.position.y = 10.6;
  const nacBox = box(1.05, 0.96, 2.25, '#e6ece8', 0.032, { tex: 'metal', repX: 2, repY: 1 });
  const beacon = sphere(0.11, 1, '#e8382f', 0.008);
  beacon.position.set(0, 0.62, -0.65);
  nacelle.add(nacBox, beacon);

  const hub = new THREE.Group();
  hub.position.z = 1.28;
  const nose = cyl(0.06, 0.48, 0.95, 14, '#f4f7f4', 0.028);
  nose.rotation.x = PI / 2; nose.position.z = 0.25;
  hub.add(nose);

  const bladeMat = toon('#f5f7f4', { flat: false });
  const makeRotor = (count) => {
    const grp = new THREE.Group();
    const bShape = new THREE.Shape();
    bShape.moveTo(-0.22, 0); bShape.lineTo(0.22, 0); bShape.lineTo(0.08, 4.75); bShape.lineTo(-0.08, 4.75); bShape.closePath();
    const bGeo = smooth(new THREE.ExtrudeGeometry(bShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }).translate(0, 0, -0.07));
    for (let i = 0; i < count; i++) {
      const b = part(bGeo, bladeMat, 0.024, { receive: false });
      const wrap = new THREE.Group();
      wrap.rotation.z = (i / count) * PI * 2;
      b.position.y = 0.3;
      b.rotation.y = 0.22;
      wrap.add(b);
      grp.add(wrap);
    }
    hub.add(grp);
    return grp;
  };
  const rotors = { 1: makeRotor(1), 2: makeRotor(2), 3: makeRotor(3), 6: makeRotor(6) };
  nacelle.add(hub);
  towerPivot.add(nacelle);
  scene.add(towerPivot);

  const hiker = new Hiker();
  scene.add(hiker.root);

  const showRotor = (n) => { for (const k of [1, 2, 3, 6]) rotors[k].visible = (k === n); };

  return {
    sky: '#d9e6d8',
    skyDome,
    update(c) {
      const { u, d, t, sceneId } = c;
      clouds.position.x = ((t * 0.7) % 28) - 14;
      bgHubs.forEach((h, idx) => { h.rotation.z = -t * (2.2 + idx * 0.4) - idx; });
      towerPivot.rotation.set(0, 0, 0);
      nacelle.rotation.set(0, 0, 0);
      setHL(bladeMat, '#f5f7f4', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'one_blade') {
        showRotor(1);
        hub.rotation.z = -u * 5.2;
        towerPivot.rotation.z = Math.sin(u * 5.2) * 0.14;
        camPath(c, [[0, [-2.2, 9.2, 20.0], [0, 9.0, 0], 50], [d, [2.2, 8.8, 17.8], [0, 9.0, 0], 46]]);
        hiker.pose({ x: -3.2, y: heightFn(-3.2, 3.0), z: 3.0, rotY: PI * 0.35, expr: 'shock', ...standPose(t, { headX: -0.45 }) });
        c.fx.push({ type: 'alert', t0: c.T(0.45), ...c.P(V([0, 14.5, 1.0])) });
        c.shake = 0.04;
      } else if (sceneId === 'two_blades') {
        showRotor(2);
        hub.rotation.z = -u * 4.5;
        nacelle.rotation.y = ez((u - 1.4) / 1.5) * 0.55;
        camPath(c, [[0, [4.5, 11.2, 16.8], [0, 10.5, 0], 50], [d, [7.2, 10.8, 14.8], [0, 10.5, 0], 45]]);
      } else if (sceneId === 'gyro_jerk') {
        showRotor(2);
        const a = u * 4.2;
        hub.rotation.z = -a;
        nacelle.rotation.y = 0.35 + Math.sin(u * 1.4) * 0.3;
        towerPivot.rotation.z = Math.sin(a * 2) * 0.09;
        towerPivot.rotation.x = Math.cos(a * 2) * 0.06;
        camPath(c, [[0, [3.6, 12.2, 14.8], [0, 11.2, 0], 48], [d, [1.4, 11.6, 13.2], [0, 11.2, 0], 44]]);
        c.fx.push({ type: 'cross', t0: c.T(0.4), ...c.P(V([0, 13.8, 1.5])) });
        c.fx.push({ type: 'curl', x: 540, y: 780, r: 170, a0: -2.2, a1: -0.5, w: 14, color: '#e8242f', t0: c.T(0.6) });
      } else if (sceneId === 'turbine_card') {
        showRotor(3);
        hub.rotation.z = -u * 3.6;
        setHL(bladeMat, '#f5f7f4', 0.65);
        camPath(c, [[0, [-1.5, 11.2, 18.2], [0, 10.2, 0], 50], [d, [1.5, 10.8, 17.0], [0, 10.2, 0], 48]]);
        c.fx.push({ type: 'card', kind: 'turbine_3', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'too_many') {
        showRotor(6);
        hub.rotation.z = -u * 2.2;
        camPath(c, [[0, [-3.4, 11.6, 16.8], [0, 11.0, 0], 50], [d, [2.8, 11.4, 15.2], [0, 11.0, 0], 46]]);
        c.fx.push({ type: 'cross', t0: c.T(0.45), ...c.P(V([0, 14.5, 1.5])) });
        c.fx.push({ type: 'label', text: 'heavy + drag', bg: '#e8242f', fg: '#fff', t0: c.T(0.75), ...c.P(V([0, 15.6, 1.5])) });
      } else { // turbine_outro
        showRotor(3);
        hub.rotation.z = -u * 3.4;
        setHL(bladeMat, '#f5f7f4', 0.35);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-5.2, 8.8, 20.5], [0, 10.2, 0], 48], [d, [5.5, 9.8, 22.0], [0, 10.5, 0], 54]]);
        hiker.pose({ x: -3.2, y: heightFn(-3.2, 3.0), z: 3.0, rotY: PI * 0.32, expr: 'happy', ...standPose(t, { headX: -0.32, shL: -2.3, elL: -0.35 }) });
        c.fx.push({ type: 'title', small: 'exact', big: '3 BLADES', x: 540, y: 440, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
    },
  };
}
