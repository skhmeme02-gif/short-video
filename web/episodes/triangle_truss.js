// Episode 9: Why Every Bridge Tower Is Made of Triangles
import { THREE, texToon, Hiker, walkPose, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addGround, addMeadowBackdrop, addRocks, addClouds } from '../kit.js';

export function createEpisode(scene) {
  addGround(scene, 160, 40, (x, y, z, c) => {
    c.set(Math.abs(x) < 10.5 && Math.abs(z) < 6.5 ? '#c1a173' : '#89b64f');
  }, null, 'grass');

  const skyDome = addMeadowBackdrop(scene, {
    excludeFn: (x, z) => (Math.abs(x) < 12.5 && Math.abs(z) < 8.5),
    treeCount: 72, bushCount: 80, grassCount: 220, seed: 909,
  });
  const clouds = addClouds(scene, [[-18, 20, -40, 3.8], [16, 22, -48, 4.4]], '#fffdf8');
  addRocks(scene, [
    [-11.5, 0.2, 4.5, 0.75], [11.8, 0.2, -4.8, 0.85], [-10.5, 0.2, -6.2, 0.7], [11.2, 0.2, 5.2, 0.8],
  ], '#9c9085', 91);

  // 1) Interactive hinged 4-bar steel square frame (riveted metal beams!)
  const frameGrp = new THREE.Group();
  const beamMat = texToon('metal', '#cf563b', { repX: 3, repY: 1 });
  const diagMat = texToon('metal', '#e6ad3c', { repX: 4, repY: 1 });
  const boltMat = texToon('metal', '#4b525a', { repX: 1, repY: 1 });
  const S = 3.8;

  const bBot = box(S, 0.30, 0.30, '#cf563b', 0.025); bBot.children[0].material = beamMat; bBot.position.set(0, 0.15, 0);
  const bLeft = new THREE.Group(); bLeft.position.set(-S / 2, 0.15, 0);
  const bLm = box(0.30, S, 0.30, '#cf563b', 0.025); bLm.children[0].material = beamMat; bLm.position.y = S / 2; bLeft.add(bLm);
  const bRight = new THREE.Group(); bRight.position.set(S / 2, 0.15, 0);
  const bRm = box(0.30, S, 0.30, '#cf563b', 0.025); bRm.children[0].material = beamMat; bRm.position.y = S / 2; bRight.add(bRm);
  const bTop = box(S, 0.30, 0.30, '#cf563b', 0.025); bTop.children[0].material = beamMat;

  // Heavy steel corner hinge pins with bright silver washers
  const bolts = [0, 1, 2, 3].map(() => {
    const bg = new THREE.Group();
    const bt = cyl(0.20, 0.20, 0.42, 12, '#4b525a', 0.018);
    bt.children[0].material = boltMat;
    bt.rotation.x = PI / 2;
    const cap = cyl(0.11, 0.11, 0.46, 10, '#cfd6dc', 0.008);
    cap.rotation.x = PI / 2;
    bg.add(bt, cap);
    frameGrp.add(bg);
    return bg;
  });

  // Golden diagonal bracing strut (locks the square into 2 rigid triangles!)
  const diagLen = Math.hypot(S, S);
  const bDiag = box(diagLen, 0.26, 0.26, '#e6ad3c', 0.025);
  bDiag.children[0].material = diagMat;
  bDiag.position.set(0, 0.15 + S / 2, 0);
  bDiag.rotation.z = PI / 4;

  frameGrp.add(bBot, bLeft, bRight, bTop, bDiag);
  scene.add(frameGrp);

  // 2) Full multi-bay Warren Truss Bridge showcase with concrete abutments & overhead portals!
  const trussGrp = new THREE.Group();
  const trussMat = texToon('metal', '#cf563b', { repX: 4, repY: 1 });
  const deck = box(18, 0.38, 3.2, '#7d838a', 0.03, { tex: 'asphalt', repX: 6, repY: 2, receive: true });
  deck.position.set(0, 0.22, 0);
  trussGrp.add(deck);
  for (const ax of [-9.4, 9.4]) {
    const ab = box(1.4, 0.9, 3.6, '#b8afa2', 0.03, { tex: 'concrete', repX: 1, repY: 1, receive: true });
    ab.position.set(ax, 0.0, 0);
    trussGrp.add(ab);
  }
  for (const sz of [-1.52, 1.52]) {
    const topChord = box(15, 0.24, 0.24, '#cf563b', 0.02); topChord.children[0].material = trussMat;
    topChord.position.set(0, 3.22, sz); trussGrp.add(topChord);
    const botChord = box(18, 0.24, 0.24, '#cf563b', 0.02); botChord.children[0].material = trussMat;
    botChord.position.set(0, 0.38, sz); trussGrp.add(botChord);
    for (let k = 0; k < 6; k++) {
      const x0 = -9 + k * 3.0, xm = x0 + 1.5, x1 = x0 + 3.0;
      const diag1 = box(Math.hypot(1.5, 2.84), 0.19, 0.19, '#cf563b', 0.02);
      diag1.children[0].material = trussMat;
      diag1.position.set((x0 + xm) / 2, 1.80, sz); diag1.rotation.z = Math.atan2(2.84, 1.5);
      const diag2 = box(Math.hypot(1.5, 2.84), 0.19, 0.19, '#cf563b', 0.02);
      diag2.children[0].material = trussMat;
      diag2.position.set((xm + x1) / 2, 1.80, sz); diag2.rotation.z = -Math.atan2(2.84, 1.5);
      trussGrp.add(diag1, diag2);
    }
  }
  // Overhead steel cross-beams tying top chords together
  for (let k = 0; k < 6; k++) {
    const xm = -7.5 + k * 3.0;
    const cross = box(0.20, 0.20, 3.05, '#cf563b', 0.018);
    cross.children[0].material = trussMat;
    cross.position.set(xm, 3.22, 0);
    trussGrp.add(cross);
  }
  scene.add(trussGrp);

  const hiker = new Hiker();
  scene.add(hiker.root);

  const setSquareSkew = (ang) => {
    bLeft.rotation.z = -ang;
    bRight.rotation.z = -ang;
    const dx = Math.sin(ang) * S, dy = Math.cos(ang) * S;
    bTop.position.set(dx, 0.15 + dy, 0);
    bolts[0].position.set(-S / 2, 0.15, 0);
    bolts[1].position.set(S / 2, 0.15, 0);
    bolts[2].position.set(-S / 2 + dx, 0.15 + dy, 0);
    bolts[3].position.set(S / 2 + dx, 0.15 + dy, 0);
  };

  return {
    sky: '#dfe5cc',
    skyDome,
    update(c) {
      const { u, d, t, sceneId } = c;
      clouds.position.x = Math.sin(t * 0.08) * 3;
      frameGrp.visible = false;
      trussGrp.visible = false;
      bDiag.visible = false;
      setHL(diagMat, '#ffffff', 0);
      setHL(trussMat, '#ffffff', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'square_frame') {
        frameGrp.visible = true;
        setSquareSkew(0);
        camPath(c, [[0, [-2.2, 3.4, 10.6], [0, 2.6, 0], 50], [d, [1.8, 3.0, 9.6], [0, 2.6, 0], 46]]);
        hiker.pose({ x: 0, y: 4.1, z: 0, rotY: 0, expr: 'happy', ...standPose(t) });
        c.fx.push({ type: 'arrow', a: c.P(V([0, 7.6, 0])), b: c.P(V([0, 6.25, 0])), w: 18, color: '#4fd14a', t0: c.T(0.5) });
      } else if (sceneId === 'side_push') {
        frameGrp.visible = true;
        const tFold = c.wt('folds', 0, 2.4);
        const fold = ez((u - 0.6) / Math.max(1.2, tFold));
        setSquareSkew(fold * 1.18);
        camPath(c, [[0, [-1.8, 3.0, 12.6], [0.2, 1.8, 0], 52], [d, [1.6, 2.4, 11.4], [0.6, 1.5, 0], 48]]);
        hiker.pose({
          x: -3.2 + fold * 1.5, y: 0, z: 0.4, rotY: PI / 2, t, expr: 'strain',
          lean: 0.35, shL: -1.35, shR: -1.35, elL: -0.2, elR: -0.2,
        });
        c.fx.push({ type: 'arrow', a: c.P(V([-4.2, 3.9, 0])), b: c.P(V([-2.0, 3.9, 0])), w: 20, color: '#e8242f', t0: c.T(0.25) });
        if (fold > 0.65) c.fx.push({ type: 'cross', t0: c.T(tFold), ...c.P(V([1.2, 2.2, 0.5])) });
      } else if (sceneId === 'add_diagonal') {
        frameGrp.visible = true;
        setSquareSkew(0);
        bDiag.visible = true;
        const k = ez(u / 0.8);
        bDiag.scale.set(Math.max(0.01, k), 1, 1);
        setHL(diagMat, '#ffffff', ez((u - 0.3) / 0.5));
        camPath(c, [[0, [-1.6, 2.8, 12.2], [-0.4, 2.0, 0], 50], [d, [1.0, 2.5, 11.0], [-0.2, 2.0, 0], 46]]);
        hiker.pose({
          x: -3.1, y: 0, z: 0.4, rotY: PI / 2, t, expr: u > 1.0 ? 'happy' : 'strain',
          lean: 0.32, shL: -1.3, shR: -1.3, elL: -0.2, elR: -0.2,
        });
        if (u > 1.0) c.fx.push({ type: 'check', t0: c.T(1.1), ...c.P(V([0, 4.6, 0])) });
      } else if (sceneId === 'truss_card') {
        frameGrp.visible = true; bDiag.visible = true; bDiag.scale.set(1, 1, 1);
        setSquareSkew(0);
        setHL(diagMat, '#ffffff', 0.7);
        camPath(c, [[0, [-0.6, 2.6, 10.6], [0, 2.0, 0], 50], [d, [0.6, 2.6, 10.2], [0, 2.0, 0], 48]]);
        c.fx.push({ type: 'card', kind: 'truss_shape', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'truss_bridge') {
        trussGrp.visible = true;
        setHL(trussMat, '#ffffff', ez(u / 0.7) * 0.55);
        camPath(c, [[0, [-6.5, 3.8, 13.8], [0, 1.6, 0], 50], [d, [5.8, 3.2, 12.6], [0, 1.6, 0], 46]]);
        const hx = -6 + ez(u / d) * 12;
        hiker.pose({ x: hx, y: 0.42, z: 0, rotY: PI / 2, expr: 'happy', ...walkPose(u * 7) });
      } else { // truss_outro
        trussGrp.visible = true;
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-4.8, 4.0, 15.6], [0, 1.8, 0], 48], [d, [5.2, 5.4, 17.8], [0, 1.8, 0], 54]]);
        hiker.pose({ x: 0, y: 0.42, z: 0, rotY: 0, expr: 'happy', ...standPose(t, { shL: -2.4, elL: -0.35 }) });
        c.fx.push({ type: 'title', small: 'the', big: 'TRIANGLE', x: 540, y: 440, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
    },
  };
}
