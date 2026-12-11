// Episode 7: Why Every Wind Turbine Has Exactly 3 Blades
import { THREE, toon, smooth, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addGround, addTrees, addClouds } from '../kit.js';

export function createEpisode(scene) {
  // Rolling sunlit green hill
  addGround(scene, 140, 34, (x, y, z, c) => c.set(y > 0.4 ? '#8fc052' : '#7dae46'),
    (x, z) => 2.2 * Math.exp(-(x * x + z * z) / 260) - 0.6);

  addTrees(scene, [
    [-12, 0.2, -10, 1.0], [11, 0.3, -12, 1.1], [-16, -0.1, 4, 0.9], [15, 0.0, 6, 1.0],
    [-8, 0.5, -18, 1.2], [9, 0.4, -19, 1.1],
  ], 707);
  const clouds = addClouds(scene, [[-10, 16, -24, 3.0], [12, 18, -28, 3.5], [0, 20, -32, 3.8]], '#ffffff');

  // Turbine tower + yawable nacelle + swappable 1 / 2 / 3 / 6 blade rotors!
  const towerPivot = new THREE.Group();
  towerPivot.position.set(0, 1.5, 0);
  const tower = cyl(0.34, 0.62, 10.5, 12, '#eef0ec', 0.035, { receive: true });
  tower.position.y = 5.25;
  towerPivot.add(tower);

  const nacelle = new THREE.Group();
  nacelle.position.y = 10.6;
  const nacBox = box(1.0, 0.95, 2.2, '#e6eae6', 0.035);
  nacelle.add(nacBox);

  const hub = new THREE.Group();
  hub.position.z = 1.25;
  const nose = cyl(0.08, 0.46, 0.9, 10, '#f4f6f2', 0.03);
  nose.rotation.x = PI / 2; nose.position.z = 0.25;
  hub.add(nose);

  const bladeMat = toon('#f4f6f2');
  const makeRotor = (count) => {
    const grp = new THREE.Group();
    const bShape = new THREE.Shape();
    bShape.moveTo(-0.22, 0); bShape.lineTo(0.22, 0); bShape.lineTo(0.08, 4.7); bShape.lineTo(-0.08, 4.7); bShape.closePath();
    const bGeo = smooth(new THREE.ExtrudeGeometry(bShape, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -0.07));
    for (let i = 0; i < count; i++) {
      const b = part(bGeo, bladeMat, 0.025);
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
    update(c) {
      const { u, d, t, sceneId } = c;
      clouds.position.x = ((t * 0.8) % 24) - 12;
      towerPivot.rotation.set(0, 0, 0);
      nacelle.rotation.set(0, 0, 0);
      setHL(bladeMat, '#f4f6f2', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'one_blade') {
        showRotor(1);
        hub.rotation.z = -u * 5.2;
        towerPivot.rotation.z = Math.sin(u * 5.2) * 0.14;
        camPath(c, [[0, [0, 9.5, 19.5], [0, 9.2, 0]], [d, [1.5, 9.2, 18.0], [0, 9.2, 0]]]);
        hiker.pose({ x: -3.2, y: 1.5, z: 3.0, rotY: PI * 0.35, ...standPose(u, { headX: -0.45 }) });
        c.fx.push({ type: 'alert', t0: c.T(0.45), ...c.P(V([0, 14.5, 1.0])) });
        c.shake = 0.04;
      } else if (sceneId === 'two_blades') {
        showRotor(2);
        hub.rotation.z = -u * 4.5;
        const yaw = ez((u - 1.4) / 1.5) * 0.55;
        nacelle.rotation.y = yaw;
        camPath(c, [[0, [5.5, 11.2, 16.5], [0, 10.5, 0]], [d, [6.5, 11.0, 15.0], [0, 10.5, 0]]]);
      } else if (sceneId === 'gyro_jerk') {
        showRotor(2);
        const a = u * 4.2;
        hub.rotation.z = -a;
        nacelle.rotation.y = 0.35 + Math.sin(u * 1.4) * 0.3;
        // Sharp gyroscopic shudder every time blades cross vertical (sin(2a))
        towerPivot.rotation.z = Math.sin(a * 2) * 0.09;
        towerPivot.rotation.x = Math.cos(a * 2) * 0.06;
        camPath(c, [[0, [3.2, 12.0, 14.5], [0, 11.2, 0]], [d, [2.0, 11.8, 13.5], [0, 11.2, 0]]]);
        c.fx.push({ type: 'cross', t0: c.T(0.4), ...c.P(V([0, 13.8, 1.5])) });
        c.fx.push({ type: 'curl', x: 540, y: 780, r: 170, a0: -2.2, a1: -0.5, w: 14, color: '#e8242f', t0: c.T(0.6) });
      } else if (sceneId === 'turbine_card') {
        showRotor(3);
        hub.rotation.z = -u * 3.6;
        setHL(bladeMat, '#f4f6f2', 0.65);
        camPath(c, [[0, [0, 11.2, 18.0], [0, 10.2, 0]], [d, [0, 11.0, 17.0], [0, 10.2, 0]]]);
        c.fx.push({ type: 'card', kind: 'turbine_3', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'too_many') {
        showRotor(6);
        hub.rotation.z = -u * 2.2;
        camPath(c, [[0, [-3.0, 11.5, 16.5], [0, 11.0, 0]], [d, [2.5, 11.5, 15.5], [0, 11.0, 0]]]);
        c.fx.push({ type: 'cross', t0: c.T(0.45), ...c.P(V([0, 14.5, 1.5])) });
        c.fx.push({ type: 'label', text: 'heavy + drag', bg: '#e8242f', fg: '#fff', t0: c.T(0.75), ...c.P(V([0, 15.6, 1.5])) });
      } else { // turbine_outro
        showRotor(3);
        hub.rotation.z = -u * 3.4;
        setHL(bladeMat, '#f4f6f2', 0.35);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-4.5, 8.8, 20.5], [0, 10.2, 0]], [d, [4.5, 9.6, 21.5], [0, 10.5, 0]]]);
        hiker.pose({ x: -3.2, y: 1.5, z: 3.0, rotY: PI * 0.35, ...standPose(u, { headX: -0.35 }) });
        c.fx.push({ type: 'title', small: 'exact', big: '3 BLADES', x: 540, y: 440, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
    },
  };
}
