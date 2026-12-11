// Episode 5: Why Every Airplane Window Is Round
import { THREE, toon, smooth, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addClouds, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  // High-altitude sunlit clouds floating past the fuselage
  const clouds = addClouds(scene, [
    [-12, -5, -16, 3.2], [11, -3, -22, 4.0], [-4, -9, -12, 2.8], [16, 5, -26, 3.5], [-16, 6, -24, 3.4], [2, -7, -28, 4.2],
  ], '#fbf8f2');

  // Airplane fuselage section (bright white cel-shaded tube + stripe + wing stub)
  const plane = new THREE.Group();
  const bodyMat = toon('#f4f1ea');
  const fuse = cyl(2.65, 2.65, 16, 18, '#f4f1ea', 0.045, { receive: true });
  fuse.children[0].material = bodyMat;
  fuse.rotation.z = PI / 2;
  plane.add(fuse);

  // Sleek accent livery stripe flush along the lower fuselage side (never protruding!)
  const stripe = box(16.02, 0.34, 0.08, '#3d79b3', 0.012, { cast: false });
  stripe.position.set(0, -0.78, 2.54);
  plane.add(stripe);

  // Wing stub + jet engine pod for unmistakable airliner silhouette
  const wing = box(4.4, 0.28, 7.6, '#dde2e8', 0.035);
  wing.position.set(1.8, -1.25, -4.2); wing.rotation.y = -0.28;
  const eng = cyl(0.55, 0.52, 2.2, 12, '#cfd6de', 0.025);
  eng.rotation.z = PI / 2; eng.position.set(1.4, -1.75, -3.5);
  plane.add(wing, eng);

  // Two swappable window sets mounted cleanly on the +Z side of the fuselage!
  const sqWinGroup = new THREE.Group();
  const rdWinGroup = new THREE.Group();
  const sqFrameMat = toon('#7e8c99');
  const rdFrameMat = toon('#7e8c99');
  const glassMat = toon('#6fc3e0', { flat: false });

  for (const wx of [-3.2, 0, 3.2]) {
    // Square window + sharp 90° frame
    const sw = new THREE.Group();
    sw.position.set(wx, 0.35, 2.63);
    const frame = box(1.26, 1.38, 0.14, '#7e8c99', 0.025); frame.children[0].material = sqFrameMat;
    const glass = box(1.04, 1.16, 0.18, '#6fc3e0', 0.015); glass.children[0].material = glassMat;
    sw.add(frame, glass);
    sqWinGroup.add(sw);

    // Oval / rounded window
    const rw = new THREE.Group();
    rw.position.set(wx, 0.35, 2.63);
    const fShape = new THREE.Shape();
    const rOuter = (s, w, h, r) => {
      s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    };
    rOuter(fShape, 1.22, 1.44, 0.52);
    const fGeo = smooth(new THREE.ExtrudeGeometry(fShape, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -0.07));
    const gShape = new THREE.Shape(); rOuter(gShape, 0.98, 1.2, 0.44);
    const gGeo = smooth(new THREE.ExtrudeGeometry(gShape, { depth: 0.18, bevelEnabled: false }).translate(0, 0, -0.09));
    rw.add(part(fGeo, rdFrameMat, 0.025), part(gGeo, glassMat, 0.015));
    rdWinGroup.add(rw);
  }
  plane.add(sqWinGroup, rdWinGroup);

  // Crack zig-zag mesh on center square window corner
  const crackGrp = new THREE.Group();
  const c1 = box(0.95, 0.07, 0.08, '#1e1614', 0); c1.position.set(-0.85, 1.18, 2.72); c1.rotation.z = -0.68;
  const c2 = box(0.75, 0.07, 0.08, '#1e1614', 0); c2.position.set(-1.38, 1.54, 2.68); c2.rotation.z = -0.35;
  crackGrp.add(c1, c2);
  plane.add(crackGrp);
  scene.add(plane);

  // Hiker peeking inside cabin / standing on wing inspecting
  const hiker = new Hiker();
  scene.add(hiker.root);
  const particles = new ParticlePool(scene, 60, 0.07, '#ffffff');

  return {
    sky: '#cfe3f5',
    fog: [35, 140],
    update(c) {
      const { u, d, t, sceneId } = c;
      const bursts = [];
      clouds.position.x = -((t * 1.4) % 24) + 12;
      plane.scale.set(1, 1, 1);
      sqWinGroup.visible = false;
      rdWinGroup.visible = false;
      crackGrp.visible = false;
      setHL(sqFrameMat, '#7e8c99', 0);
      setHL(rdFrameMat, '#7e8c99', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'square_plane') {
        sqWinGroup.visible = true;
        camPath(c, [[0, [-2.5, 0.8, 10.5], [0, 0.2, 1.5]], [d, [1.5, 0.6, 9.2], [0, 0.2, 1.5]]]);
        hiker.pose({ x: 0, y: -0.75, z: 1.9, rotY: 0, ...standPose(u) });
      } else if (sceneId === 'cabin_inflate') {
        sqWinGroup.visible = true;
        const swell = 1 + 0.08 * Math.sin(u * 4.5) * ez(u / 0.5);
        plane.scale.set(1, swell, swell);
        camPath(c, [[0, [0, 0.6, 11.2], [0, 0.2, 1.5]], [d, [0, 0.5, 10.2], [0, 0.2, 1.5]]]);
        // Outward air pressure arrows
        c.fx.push({ type: 'arrow', a: c.P(V([0, 2.2, 2.0])), b: c.P(V([0, 3.8, 2.0])), w: 18, color: '#e8242f', t0: c.T(0.3) });
        c.fx.push({ type: 'arrow', a: c.P(V([0, -1.8, 2.0])), b: c.P(V([0, -3.4, 2.0])), w: 18, color: '#e8242f', t0: c.T(0.4) });
      } else if (sceneId === 'corner_crack') {
        sqWinGroup.visible = true;
        const tCr = c.wt('crack', 0, 2.4);
        crackGrp.visible = u > tCr - 0.3;
        const crK = ez((u - tCr + 0.3) / 0.4);
        crackGrp.scale.setScalar(Math.max(0.01, crK));
        camPath(c, [[0, [-0.4, 0.6, 6.2], [-0.4, 0.55, 2.6]], [d, [-0.7, 0.85, 5.4], [-0.55, 0.75, 2.6]]]);
        if (u > tCr - 0.3) {
          c.shake = Math.max(0, 1 - (u - tCr + 0.3) / 0.5) * 0.1;
          bursts.push({ o: V([-0.65, 1.05, 2.8]), age: u - (tCr - 0.3), seed: 19, n: 18, color: '#e6eef5', spread: 1.8, up: 1.5 });
          c.fx.push({ type: 'alert', t0: c.T(tCr - 0.2), ...c.P(V([-0.75, 1.45, 2.8])) });
        }
      } else if (sceneId === 'window_card') {
        sqWinGroup.visible = true;
        crackGrp.visible = true; crackGrp.scale.setScalar(1);
        camPath(c, [[0, [0, 0.5, 9.5], [0, 0.2, 2.0]], [d, [0, 0.5, 9.0], [0, 0.2, 2.0]]]);
        c.fx.push({ type: 'card', kind: 'window_stress', x: 540, y: 560, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'round_fix') {
        rdWinGroup.visible = true;
        setHL(rdFrameMat, '#7e8c99', ez((u - 0.3) / 0.6));
        camPath(c, [[0, [-1.0, 0.6, 6.6], [0, 0.35, 2.6]], [d, [0.8, 0.5, 6.2], [0, 0.35, 2.6]]]);
        c.fx.push({ type: 'check', t0: c.T(0.8), ...c.P(V([0, 1.5, 2.8])) });
      } else { // window_outro
        rdWinGroup.visible = true;
        setHL(rdFrameMat, '#7e8c99', 0.45);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-3.0, 0.8, 10.5], [0, 0.2, 1.5]], [d, [3.2, 1.2, 11.8], [0, 0.2, 1.5]]]);
        c.fx.push({ type: 'title', small: 'the', big: 'CURVE', x: 540, y: 450, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      particles.update(bursts);
    },
  };
}
