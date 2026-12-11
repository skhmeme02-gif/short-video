// Episode 2: Why Every Giant Dam Curves Upstream
import { THREE, toon, smooth, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, addGround, addTrees, addRocks, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  // Deep canyon gorge
  addGround(scene, 130, 40, (x, y, z, c) => {
    if (y > -0.3) c.set('#8db852');
    else if (y > -11.5) c.set(z < 0 ? '#9c7858' : '#b28862');
    else c.set('#6e6252');
  }, (x, z) => {
    const d = Math.abs(x);
    if (d >= 8.5) return 0;
    if (d <= 4.5) return -12;
    return -12 * Math.pow(1 - (d - 4.5) / 4.0, 0.65);
  });

  // Upstream reservoir (z < 0, high turquoise water!) and downstream low river (z > 0)
  const resWater = new THREE.Mesh(new THREE.PlaneGeometry(18, 60).rotateX(-PI / 2), toon('#4fb8cb', { flat: false }));
  resWater.position.set(0, -1.8, -30);
  const lowRiver = new THREE.Mesh(new THREE.PlaneGeometry(12, 60).rotateX(-PI / 2), toon('#6fc3cf', { flat: false }));
  lowRiver.position.set(0, -10.8, 30);
  scene.add(resWater, lowRiver);

  addTrees(scene, [
    [-13, 0, -10, 1.2], [-17, 0, 4, 1.1], [-14, 0, 12, 1.0], [-20, 0, -5, 1.3],
    [13, 0, -9, 1.1], [17, 0, 5, 1.2], [14, 0, 13, 1.0], [21, 0, -4, 1.3],
  ], 202);
  addRocks(scene, [
    [-9.5, 0.2, 2, 0.8], [9.5, 0.2, 2.5, 0.85], [-2, -10.7, 12, 0.7], [2.4, -10.7, 16, 0.9],
  ], '#9c8f84', 22);

  // 1) Straight concrete dam (two halves that bow & crack forward!)
  const flatGroup = new THREE.Group();
  const flatMat = toon('#d5cbb8');
  const flatL = new THREE.Group(); flatL.position.set(-8.6, -6, 0);
  const fLm = box(8.6, 11.4, 1.6, '#d5cbb8', 0.04, { receive: true }); fLm.position.x = 4.3; flatL.add(fLm);
  const flatR = new THREE.Group(); flatR.position.set(8.6, -6, 0);
  const fRm = box(8.6, 11.4, 1.6, '#d5cbb8', 0.04, { receive: true }); fRm.position.x = -4.3; flatR.add(fRm);
  flatGroup.add(flatL, flatR);
  scene.add(flatGroup);

  // 2) Curved Arch Dam (thick at bottom, curves upstream toward -Z!)
  const archDam = new THREE.Group();
  const archMat = toon('#dfd6c5');
  const segs = 12;
  const damSlices = [];
  for (let i = 0; i < segs; i++) {
    const u0 = -1 + (2 * (i + 0.5)) / segs;
    const x = u0 * 8.4;
    const zCurve = -4.4 * (1 - u0 * u0); // bends upstream (-Z)
    const ang = Math.atan2(8.8 * u0, 8.4);
    // Tapered trapezoid slice (wide bottom, slim top!)
    const s = new THREE.Shape();
    s.moveTo(-2.2, -6); s.lineTo(2.2, -6); s.lineTo(0.55, 5.8); s.lineTo(-0.55, 5.8); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.75, bevelEnabled: false });
    g.translate(0, 0, -0.875);
    g.rotateY(PI / 2);
    const slice = part(smooth(g), archMat, 0.035, { receive: true });
    slice.position.set(x, -6.0, zCurve);
    slice.rotation.y = -ang;
    archDam.add(slice);
    damSlices.push(slice);
  }
  scene.add(archDam);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const particles = new ParticlePool(scene, 75, 0.14, '#7fd6e3');

  return {
    sky: '#dfe5cc',
    update(c) {
      const { u, d, sceneId } = c;
      const bursts = [];
      flatGroup.visible = false;
      archDam.visible = false;
      setHL(archMat, '#dfd6c5', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'flat_wall') {
        flatGroup.visible = true;
        flatL.rotation.y = flatR.rotation.y = 0;
        camPath(c, [[0, [8, 4.5, 22], [0, -5.0, 0]], [d, [5.5, 3.5, 19.5], [0, -5.2, 0]]]);
        hiker.pose({ x: -10.0, y: 0.0, z: 1.2, rotY: PI * 0.65, ...standPose(u, { headX: 0.2 }) });
      } else if (sceneId === 'water_push') {
        flatGroup.visible = true;
        const tCr = c.wt('cracks', 0, 3.2);
        const bow = ez((u - 0.4) / Math.max(1, tCr));
        flatL.rotation.y = -bow * 0.18;
        flatR.rotation.y = bow * 0.18;
        camPath(c, [[0, [11, 2.0, 18], [0, -5.5, 0]], [d, [9, 0.5, 16], [0, -6.0, 0]]]);
        // Triangular hydrostatic water pressure arrows (small at top, huge at bottom!)
        c.fx.push({ type: 'arrow', a: c.P(V([0, -2.5, -2.5])), b: c.P(V([0, -2.5, 0.6])), w: 12, color: '#2f8ae0', t0: c.T(0.2) });
        c.fx.push({ type: 'arrow', a: c.P(V([0, -5.8, -4.5])), b: c.P(V([0, -5.8, 1.0])), w: 18, color: '#2f8ae0', t0: c.T(0.5) });
        c.fx.push({ type: 'arrow', a: c.P(V([0, -9.2, -6.5])), b: c.P(V([0, -9.2, 1.8])), w: 26, color: '#e8242f', t0: c.T(0.8) });
        if (u > tCr) {
          c.shake = Math.max(0, 1 - (u - tCr) / 0.6) * 0.16;
          bursts.push({ o: V([0, -6.0, 1.6]), age: u - tCr, seed: 3, n: 26, color: '#8de2ee', spread: 3.5, up: 3.5 });
          c.fx.push({ type: 'alert', t0: c.T(tCr), ...c.P(V([0, -3.0, 1.6])) });
        }
      } else if (sceneId === 'curve_in') {
        archDam.visible = true;
        const k = ez(u / 1.4);
        damSlices.forEach((sl, idx) => {
          const u0 = -1 + (2 * (idx + 0.5)) / segs;
          sl.position.z = -4.4 * k * (1 - u0 * u0);
        });
        setHL(archMat, '#dfd6c5', ez((u - 0.5) / 0.7));
        camPath(c, [[0, [0, 16, 17], [0, -4, -2]], [d, [0, 14, 15], [0, -4, -2]]]);
        if (u > 1.2) c.fx.push({ type: 'check', t0: c.T(1.3), ...c.P(V([0, 0.5, -4.4])) });
      } else if (sceneId === 'dam_card') {
        archDam.visible = true;
        damSlices.forEach((sl, idx) => { const u0 = -1 + (2 * (idx + 0.5)) / segs; sl.position.z = -4.4 * (1 - u0 * u0); });
        setHL(archMat, '#dfd6c5', 0.4);
        camPath(c, [[0, [0, 14, 18], [0, -5, -2]], [d, [0, 13, 17], [0, -5, -2]]]);
        c.fx.push({ type: 'card', kind: 'dam_pressure', x: 540, y: 560, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'thick_base') {
        archDam.visible = true;
        damSlices.forEach((sl, idx) => { const u0 = -1 + (2 * (idx + 0.5)) / segs; sl.position.z = -4.4 * (1 - u0 * u0); });
        camPath(c, [[0, [-13, 1.5, 14], [0, -4.5, -2], 50], [d, [-9, -3.5, 12.5], [0, -5.8, -2], 46]]);
        c.fx.push({ type: 'dim', a: c.P(V([0, -0.5, -5.0])), b: c.P(V([0, -0.5, -3.8])), label: 'SLIM TOP', ly: -55, color: '#ffffff', t0: c.T(0.25) });
        c.fx.push({ type: 'dim', a: c.P(V([0, -7.8, -6.4])), b: c.P(V([0, -7.8, -2.0])), label: '10× THICK', ly: -55, color: '#ffd21f', t0: c.T(0.65) });
      } else { // dam_outro
        archDam.visible = true;
        damSlices.forEach((sl, idx) => { const u0 = -1 + (2 * (idx + 0.5)) / segs; sl.position.z = -4.4 * (1 - u0 * u0); });
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-9, 4.5, 20], [0, -4.5, -1], 48], [d, [9, 8.5, 25], [0, -4.5, -1], 54]]);
        hiker.pose({ x: 0, y: -0.1, z: -4.4, rotY: 0, ...standPose(u) });
        c.fx.push({ type: 'title', small: 'the', big: 'ARCH DAM', x: 540, y: 450, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      particles.update(bursts);
    },
  };
}
