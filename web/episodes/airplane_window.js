// Episode 5: Why Every Airplane Window Is Round
import { THREE, toon, texToon, smooth, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addSkyDome, addClouds, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  const skyDome = addSkyDome(scene, '#5fa8df', '#d2e9fa', '#e8f3fb');
  const clouds = addClouds(scene, [
    [-14, -5, -18, 3.4], [12, -3, -24, 4.2], [-4, -9, -14, 3.0], [18, 5, -28, 3.6],
    [-18, 6, -26, 3.5], [3, -8, -32, 4.6], [-26, -4, -36, 4.8], [26, -6, -34, 4.5],
  ], '#ffffff');

  // Sleek riveted brushed-aluminum airliner fuselage (receiveShadow=false -> zero sawtooth shadow stripes!)
  const plane = new THREE.Group();
  const bodyMat = texToon('metal', '#f4f2ec', { repX: 5, repY: 2 });
  const fuse = cyl(2.65, 2.65, 16, 24, '#f4f2ec', 0.042, { receive: false });
  fuse.children[0].material = bodyMat;
  fuse.rotation.z = PI / 2;
  plane.add(fuse);

  // Sleek flush navy-blue + gold double livery stripe
  const stripe = box(16.02, 0.34, 0.08, '#3674b0', 0.01, { cast: false, receive: false });
  stripe.position.set(0, -0.78, 2.54);
  const goldTrim = box(16.02, 0.08, 0.09, '#f2b838', 0, { cast: false, receive: false });
  goldTrim.position.set(0, -0.58, 2.57);
  plane.add(stripe, goldTrim);

  // Swept wing + jet engine nacelle + tail fin hint
  const wing = box(4.6, 0.28, 8.2, '#e2e7ed', 0.032, { tex: 'metal', repX: 2, repY: 2 });
  wing.position.set(2.0, -1.25, -4.4); wing.rotation.y = -0.28;
  const eng = cyl(0.58, 0.54, 2.4, 14, '#d1d8e0', 0.025);
  eng.rotation.z = PI / 2; eng.position.set(1.4, -1.75, -3.5);
  const tail = box(2.4, 3.4, 0.3, '#3674b0', 0.03);
  tail.position.set(-7.6, 2.5, 0); tail.rotation.z = 0.35;
  plane.add(wing, eng, tail);

  // Two swappable window sets mounted cleanly on +Z fuselage wall
  const sqWinGroup = new THREE.Group();
  const rdWinGroup = new THREE.Group();
  const sqFrameMat = toon('#788794', { flat: false });
  const rdFrameMat = toon('#788794', { flat: false });
  const glassMat = toon('#75cae6', { flat: false });

  for (const wx of [-3.2, 0, 3.2]) {
    const sw = new THREE.Group();
    sw.position.set(wx, 0.35, 2.63);
    const frame = box(1.26, 1.38, 0.14, '#788794', 0.024); frame.children[0].material = sqFrameMat;
    const glass = box(1.04, 1.16, 0.18, '#75cae6', 0.012, { cast: false }); glass.children[0].material = glassMat;
    sw.add(frame, glass);
    sqWinGroup.add(sw);

    const rw = new THREE.Group();
    rw.position.set(wx, 0.35, 2.63);
    const rOuter = (s, w, h, r) => {
      s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    };
    const fShape = new THREE.Shape(); rOuter(fShape, 1.22, 1.44, 0.52);
    const fGeo = smooth(new THREE.ExtrudeGeometry(fShape, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -0.07));
    const gShape = new THREE.Shape(); rOuter(gShape, 0.98, 1.2, 0.44);
    const gGeo = smooth(new THREE.ExtrudeGeometry(gShape, { depth: 0.18, bevelEnabled: false }).translate(0, 0, -0.09));
    rw.add(part(fGeo, rdFrameMat, 0.024), part(gGeo, glassMat, 0.012, { cast: false }));
    rdWinGroup.add(rw);
  }
  plane.add(sqWinGroup, rdWinGroup);

  const crackGrp = new THREE.Group();
  const c1 = box(0.95, 0.07, 0.08, '#1e1614', 0); c1.position.set(-0.85, 1.18, 2.72); c1.rotation.z = -0.68;
  const c2 = box(0.75, 0.07, 0.08, '#1e1614', 0); c2.position.set(-1.38, 1.54, 2.68); c2.rotation.z = -0.35;
  crackGrp.add(c1, c2);
  plane.add(crackGrp);
  scene.add(plane);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const particles = new ParticlePool(scene, 60, 0.07, '#ffffff');

  return {
    sky: '#c9e3f7',
    skyDome,
    fog: [40, 175],
    update(c) {
      const { u, d, t, sceneId } = c;
      const bursts = [];
      clouds.position.x = -((t * 1.6) % 28) + 14;
      plane.scale.set(1, 1, 1);
      sqWinGroup.visible = false;
      rdWinGroup.visible = false;
      crackGrp.visible = false;
      setHL(sqFrameMat, '#788794', 0);
      setHL(rdFrameMat, '#788794', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'square_plane') {
        sqWinGroup.visible = true;
        camPath(c, [[0, [-3.0, 0.9, 10.6], [0, 0.2, 1.5], 50], [d, [1.8, 0.6, 9.2], [0, 0.2, 1.5], 46]]);
      } else if (sceneId === 'cabin_inflate') {
        sqWinGroup.visible = true;
        const swell = 1 + 0.08 * Math.sin(u * 4.5) * ez(u / 0.5);
        plane.scale.set(1, swell, swell);
        camPath(c, [[0, [-1.5, 0.7, 11.4], [0, 0.2, 1.5], 50], [d, [1.5, 0.5, 10.2], [0, 0.2, 1.5], 46]]);
        c.fx.push({ type: 'arrow', a: c.P(V([0, 2.2, 2.0])), b: c.P(V([0, 3.8, 2.0])), w: 18, color: '#e8242f', t0: c.T(0.3) });
        c.fx.push({ type: 'arrow', a: c.P(V([0, -1.8, 2.0])), b: c.P(V([0, -3.4, 2.0])), w: 18, color: '#e8242f', t0: c.T(0.4) });
      } else if (sceneId === 'corner_crack') {
        sqWinGroup.visible = true;
        const tCr = c.wt('crack', 0, 2.4);
        crackGrp.visible = u > tCr - 0.3;
        const crK = ez((u - tCr + 0.3) / 0.4);
        crackGrp.scale.setScalar(Math.max(0.01, crK));
        camPath(c, [[0, [-0.4, 0.6, 6.2], [-0.4, 0.55, 2.6], 48], [d, [-0.8, 0.85, 5.2], [-0.55, 0.75, 2.6], 42]]);
        if (u > tCr - 0.3) {
          c.shake = Math.max(0, 1 - (u - tCr + 0.3) / 0.5) * 0.1;
          bursts.push({ o: V([-0.65, 1.05, 2.8]), age: u - (tCr - 0.3), seed: 19, n: 18, color: '#e6eef5', spread: 1.8, up: 1.5 });
          c.fx.push({ type: 'alert', t0: c.T(tCr - 0.2), ...c.P(V([-0.75, 1.45, 2.8])) });
        }
      } else if (sceneId === 'window_card') {
        sqWinGroup.visible = true;
        crackGrp.visible = true; crackGrp.scale.setScalar(1);
        camPath(c, [[0, [0, 0.5, 9.6], [0, 0.2, 2.0], 50], [d, [0, 0.5, 9.0], [0, 0.2, 2.0], 48]]);
        c.fx.push({ type: 'card', kind: 'window_stress', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'round_fix') {
        rdWinGroup.visible = true;
        setHL(rdFrameMat, '#788794', ez((u - 0.3) / 0.6));
        camPath(c, [[0, [-1.4, 0.7, 6.8], [0, 0.35, 2.6], 48], [d, [1.2, 0.5, 6.0], [0, 0.35, 2.6], 44]]);
        c.fx.push({ type: 'check', t0: c.T(0.8), ...c.P(V([0, 1.5, 2.8])) });
      } else { // window_outro
        rdWinGroup.visible = true;
        setHL(rdFrameMat, '#788794', 0.45);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-3.6, 0.9, 10.6], [0, 0.2, 1.5], 48], [d, [3.8, 1.4, 12.2], [0, 0.2, 1.5], 54]]);
        c.fx.push({ type: 'title', small: 'the', big: 'CURVE', x: 540, y: 450, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      particles.update(bursts);
    },
  };
}
