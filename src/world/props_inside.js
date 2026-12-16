// Interior content: lobby, bullpen, briefing room, evidence lockup.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';
import {
  addGlow, colliderRot, signZ, signX, posterZ, posterX, graffitiZ, graffitiX, screenPlane,
  bloodFloor, bloodWallZ, papers, floorDebris, glassShards, addFixture, registerFakeFlicker,
  addChair, addDesk, addMonitor, addKeyboard, addBench, addLocker, addTable, addShelf, addGurney,
  addCrate, addBodyBagFloor, addShelf as shelf,
} from './props_common.js';

// ============================================================================
// LOBBY  x[-7,7] z[1,10]
// ============================================================================
function buildLobby(m) {
  const M = m.M, rng = mulberry32(201);
  // Reception desk against the north-east wall
  addDesk(m, 4.5, 2.38, 0, { w: 3.35, d: 0.95, h: 1.06, mat: M.wood });
  addMonitor(m, 4.02, 1.09, 2.24, 0.12, { screen: 'cctv', gain: 0.82 });
  addMonitor(m, 5.2, 1.09, 2.22, -0.18, { screen: 'server', gain: 0.7 });
  addKeyboard(m, 4.1, 1.09, 2.58, 0.1);
  addKeyboard(m, 5.15, 1.09, 2.56, -0.12);
  // desk clutter
  m.box(0.28, 0.035, 0.2, M.paper, 3.2, 1.11, 2.42, { ry: 0.2, lod: 1 });
  m.box(0.24, 0.025, 0.18, M.paperYellow, 3.15, 1.14, 2.48, { ry: -0.15, lod: 2 });
  m.cyl(0.045, 0.04, 0.1, 10, M.metalWhite, 5.78, 1.14, 2.55, { lod: 2 });
  m.box(0.2, 0.08, 0.24, M.plasticDark, 3.62, 1.13, 2.56, { ry: 0.3, lod: 2 });
  m.cyl(0.16, 0.19, 0.05, 10, M.metalBlack, 3.15, 1.17, 2.2, {});
  m.cyl(0.022, 0.022, 0.34, 8, M.metal, 3.15, 1.33, 2.2, { rz: 0.35 });
  addGlow(m, 3.02, 1.22, 2.2, 0xffc47a, 0.9, 0.25, 1);
  // Calder PD emblem on the front of the desk
  m.plane(1.55, 0.31, M.sign('calder', 0.28), 4.5, 0.72, 2.875, { lod: 1, renderOrder: 1 });

  // Columns
  for (const px of [-3.6, 3.6]) {
    m.box(0.56, 4.0, 0.56, M.concrete, px, 2.0, 6.2, { tile: 1.5, receive: true, cast: true });
    m.box(0.72, 0.26, 0.72, M.concreteDark, px, 0.13, 6.2, {});
    m.box(0.72, 0.24, 0.72, M.concreteDark, px, 3.86, 6.2, {});
    m.addCollider(px, 6.2, 0.3, 0.3, 4, { tag: 'pillar' });
  }

  // Waiting benches
  addBench(m, -5.05, 8.95, 0, 2.2);
  addBench(m, 5.05, 8.95, 0, 2.2);

  // Cork bulletin board on the west wall
  m.box(0.06, 1.42, 2.7, M.woodDark, -6.84, 2.08, 2.9, { lod: 0 });
  m.box(0.025, 1.2, 2.46, M.cardboard, -6.8, 2.08, 2.9, { lod: 1 });
  posterX(m, 'missing', -6.775, 2.12, 2.1, 0.58, 0.85, 1, 0.03);
  posterX(m, 'curfew', -6.77, 2.05, 2.86, 0.62, 0.82, 1, -0.05);
  m.box(0.012, 0.34, 0.26, M.paper, -6.77, 2.3, 3.52, { lod: 1, ry: 0.1 });
  m.box(0.012, 0.22, 0.3, M.paperYellow, -6.77, 1.82, 3.55, { lod: 2 });
  m.box(0.012, 0.2, 0.28, M.paper, -6.77, 1.72, 2.45, { lod: 2 });
  posterZ(m, 'curfew', 0.2, 1.95, 9.745, 0.68, 0.5, -1, 0.02, { glow: 0.12, lod: 1 });
  m.plane(1.5, 0.31, M.sign('curfewSmall', 0.25), 5.2, 2.1, 1.165, { lod: 1, renderOrder: 1 });

  // Signage
  signZ(m, 'lobby', 0, 3.26, 1.14, 2.2, 0.62, 1, { glow: 0.55 });
  signZ(m, 'calder', 4.55, 2.98, 1.14, 3.1, 0.6, 1, { glow: 0.35 });
  signZ(m, 'precinct', 0, 3.46, 9.745, 4.0, 1.17, -1, { glow: 0.32 });
  signX(m, 'evidence', 6.86, 3.25, 7.6, 2.0, 0.56, -1, { glow: 0.45 });

  // Handprints near the corridor arch
  graffitiZ(m, 'handprints', -1.55, 1.84, 1.165, 1.85, 0.92, 1, 0.78);

  // Fallen ceiling panels and glass
  m.box(0.65, 0.035, 1.25, M.ceiling, 2.4, 0.075, 5.1, { ry: 0.55, rz: 0.12, lod: 1 });
  m.box(0.5, 0.03, 0.9, M.ceiling, -4.2, 0.07, 4.2, { ry: -0.4, lod: 2 });
  glassShards(m, rng, 0.2, 8.9, 11, 3.0);
  floorDebris(m, rng, 2.4, 5.2, 4, 1.6);
  addChair(m, 3.2, 3.45, 0.5, { tipped: true });
  addChair(m, 5.3, 3.3, -0.2, {});
  addChair(m, -4.3, 2.2, 1.4, { mat: M.plasticBlue });

  // Blood trail from the bullpen toward the corridor
  bloodFloor(m, 1.75, 8.1, 0.95, 0.3, 0.76, 0);
  bloodFloor(m, 1.0, 6.55, 1.05, 1.1, 0.72, 1);
  bloodFloor(m, 0.15, 4.75, 1.12, 2.2, 0.72, 2);
  bloodFloor(m, -0.08, 2.85, 0.92, 0.8, 0.66, 0);
  bloodFloor(m, -1.9, 3.9, 0.7, 1.9, 0.55, 1);
  papers(m, rng, -6.2, 6.2, 1.6, 9.2, 18, { y: 0.05 });

  // Ceiling fixtures (visuals; real lights are attached in lighting.js)
  addFixture(m, 'lobby_main', 0.9, 3.94, 6.2, { len: 1.55, color: [1.0, 0.8, 0.55], glowScale: 3.4, glowOpacity: 0.3 });
  addFixture(m, 'lobby_reception', 4.45, 3.94, 3.15, { len: 1.15, color: [1.0, 0.78, 0.5], glowScale: 2.2, glowOpacity: 0.22, glowLod: 1 });
  registerFakeFlicker(m, 'lobby_reception', 'soft', 1.7);
  // dead fixture near the entrance
  m.box(1.5, 0.07, 0.25, M.metalBlack, -3.2, 3.94, 8.4, {});
  m.box(1.35, 0.055, 0.14, M.emitOff, -3.2, 3.875, 8.4, {});
  addHangingCableFrom(m, -3.2, 3.88, 8.4, -2.8, 3.4, 8.55);
}

// small local helper for dangling cables
function addHangingCableFrom(m, x, y, z, x2, y2, z2) {
  const mx = (x + x2) / 2, my = (y + y2) / 2, mz = (z + z2) / 2;
  const len = Math.hypot(x2 - x, y2 - y, z2 - z);
  const mesh = m.box(0.03, 0.03, len, m.M.rubber, mx, my, mz, { lod: 1, parent: m.propsRoot });
  mesh.lookAt(new THREE.Vector3(x2, y2, z2));
}

// ============================================================================
// BULLPEN x[-19,-7] z[1,10]
// ============================================================================
function buildBullpen(m) {
  const M = m.M, rng = mulberry32(211);
  // Cubicle block (south side)
  addDesk(m, -16.05, 8.15, 0, { w: 2.25, d: 1.0, h: 0.76, mat: M.wood });
  addDesk(m, -13.35, 8.15, 0, { w: 2.25, d: 1.0, h: 0.76, mat: M.wood });
  // partition panels around the cubicles
  m.box(6.1, 1.25, 0.08, M.woodDark, -14.72, 0.63, 7.5, { cast: true });
  m.box(5.86, 0.82, 0.025, M.fabric, -14.72, 0.72, 7.45, { lod: 1 });
  for (const px of [-17.79, -11.65]) {
    m.box(0.08, 1.25, 1.95, M.woodDark, px, 0.63, 8.45, { cast: true });
    m.box(0.025, 0.82, 1.72, M.fabric, px + (px < -15 ? 0.045 : -0.045), 0.72, 8.45, { lod: 1 });
  }
  m.addCollider(-14.72, 8.45, 3.12, 1.03, 1.28, { tag: 'cubicle' });
  addMonitor(m, -16.05, 0.795, 7.98, 0.06, { screen: 'cctv', gain: 0.82 });
  addMonitor(m, -13.35, 0.795, 7.98, -0.08, { screen: 'off' });
  addKeyboard(m, -16.05, 0.8, 8.42, 0.04);
  addKeyboard(m, -13.35, 0.8, 8.42, -0.03);
  // desk clutter
  m.box(0.3, 0.05, 0.22, M.paper, -15.25, 0.81, 8.28, { ry: 0.3, lod: 2 });
  m.box(0.26, 0.02, 0.2, M.paperYellow, -15.2, 0.85, 8.3, { ry: -0.2, lod: 2 });
  m.cyl(0.045, 0.04, 0.1, 10, M.plasticRed, -14.45, 0.835, 8.2, { lod: 2 });
  m.box(0.32, 0.06, 0.24, M.plasticDark, -12.15, 0.82, 8.2, { ry: -0.1, lod: 2 });
  m.box(0.24, 0.035, 0.32, M.paper, -12.45, 0.81, 8.55, { ry: 0.5, lod: 2 });
  addChair(m, -16.05, 9.02, 0.04, {});
  addChair(m, -13.35, 9.02, -0.06, {});
  addChair(m, -11.1, 9.15, 0.8, { tipped: true });
  // blood on the cubicle partition
  graffitiZ(m, 'handprints', -14.5, 1.18, 7.43, 1.9, 0.95, -1, 0.8);
  m.plane(0.21, 0.3, M.paper, -15.6, 1.02, 7.43, { ry: Math.PI, lod: 2, renderOrder: 1 });
  m.plane(0.21, 0.3, M.paperYellow, -14.95, 0.98, 7.43, { ry: Math.PI, rz: 0.1, lod: 2, renderOrder: 1 });

  // Filing cabinets along the corridor wall
  const cabinet = (x, z, ry = 0) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
    m.box(0.66, 1.36, 0.5, M.metalPainted, 0, 0.68, 0, { parent: g, cast: true, receive: true });
    for (let i = 0; i < 4; i++) {
      m.box(0.58, 0.29, 0.025, M.metalPainted, 0, 0.22 + i * 0.32, 0.262, { parent: g, lod: 1 });
      m.box(0.2, 0.03, 0.035, M.metal, 0, 0.28 + i * 0.32, 0.285, { parent: g, lod: 2 });
    }
    colliderRot(m, x, z, 0.68, 0.52, 1.38, ry, { tag: 'furniture' });
  };
  cabinet(-17.5, 1.5); cabinet(-16.78, 1.5); cabinet(-9.25, 1.5); cabinet(-8.53, 1.5);
  m.box(0.26, 0.035, 0.34, M.paper, -16.78, 1.38, 1.48, { ry: 0.2, lod: 2 });
  m.box(0.2, 0.03, 0.28, M.paperYellow, -9.25, 1.38, 1.5, { ry: -0.15, lod: 2 });

  // Copier
  m.box(1.12, 0.96, 0.72, M.metalWhite, -10.15, 0.48, 2.14, { cast: true, receive: true });
  m.box(1.04, 0.08, 0.64, M.plasticDark, -10.15, 1.0, 2.14, { lod: 1 });
  m.box(0.4, 0.02, 0.28, M.paper, -10.15, 1.05, 2.14, { lod: 2 });
  m.box(0.24, 0.14, 0.03, M.plasticDark, -9.82, 0.84, 2.5, { lod: 1 });
  m.box(0.08, 0.03, 0.012, M.emitGreen, -9.86, 0.87, 2.52, { lod: 2 });
  m.addCollider(-10.15, 2.14, 0.58, 0.38, 1.04, { tag: 'furniture' });

  // Water cooler
  m.cyl(0.22, 0.24, 0.95, 12, M.metalWhite, -8.0, 0.48, 1.62, { cast: true });
  m.cyl(0.17, 0.19, 0.42, 12, M.plasticBlue, -8.0, 1.2, 1.62, { lod: 1 });
  m.addCollider(-8.0, 1.62, 0.23, 0.23, 1.4, { tag: 'prop' });

  // Breaker panel (mission 1 objective) on west wall
  m.interactAnchors.breaker = { x: -18.05, z: 2.7, y: 1.45 };
  m.box(0.18, 1.18, 1.02, M.metal, -18.8, 1.5, 2.7, { cast: true });
  m.box(0.03, 1.0, 0.86, M.metalPainted, -18.7, 1.5, 2.7, { lod: 0 });
  m.box(0.035, 0.32, 0.48, M.plasticDark, -18.68, 1.7, 2.7, { lod: 1 });
  for (let i = 0; i < 3; i++) m.box(0.03, 0.1, 0.05, M.plasticDark, -18.67, 1.34, 2.5 + i * 0.2, { lod: 1 });
  const ledG = new THREE.MeshBasicMaterial({ color: 0x163b1f });
  const ledR = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.12, 0.08) });
  m.box(0.025, 0.06, 0.06, ledG, -18.655, 1.86, 2.38, { lod: 1 });
  m.box(0.025, 0.06, 0.06, ledR, -18.655, 1.86, 2.52, { lod: 1 });
  m.box(0.025, 0.06, 0.06, ledR, -18.655, 1.86, 2.66, { lod: 1 });
  m.box(0.03, 0.09, 0.1, M.hazardYellow, -18.67, 1.56, 2.9, { lod: 2 });
  const bGlow = addGlow(m, -18.5, 1.78, 2.56, 0xff2a18, 1.2, 0.3, 1);
  m.box(0.01, 0.14, 0.36, M.metalBlack, -18.65, 1.88, 2.53, { lod: 2 });
  m.cyl(0.035, 0.035, 1.9, 8, M.metal, -18.8, 3.0, 2.36, { lod: 1 });
  m.cyl(0.035, 0.035, 1.9, 8, M.metal, -18.8, 3.0, 3.04, { lod: 1 });
  signX(m, 'authorized', -18.74, 2.62, 2.7, 1.35, 0.3, 1, { glow: 0.3 });

  // Whiteboard on west wall
  m.box(0.05, 1.35, 2.55, M.woodDark, -18.74, 2.02, 7.1, { lod: 0 });
  m.box(0.025, 1.2, 2.38, M.metalWhite, -18.7, 2.02, 7.1, { lod: 0 });
  for (let i = 0; i < 5; i++) m.box(0.012, 0.018, 0.55 + rng() * 0.9, i === 3 ? M.plasticRed : M.metalBlack, -18.68, 2.46 - i * 0.18, 6.9 + (rng() - 0.5) * 0.7, { lod: 2, ry: (rng() - 0.5) * 0.15 });
  posterX(m, 'missing', -18.68, 1.95, 8.0, 0.36, 0.52, 1, 0.06, { lod: 1 });
  // Tacked notes + string on the whiteboard

  // Exit sign over the west door, inside
  signX(m, 'exit', -18.75, 2.74, 5.05, 1.15, 0.38, 1, { glow: 0.85 });
  addGlow(m, -18.55, 2.7, 5.05, 0x62ffa6, 1.5, 0.2, 1);

  // Bullpen-side wall graffiti
  graffitiX(m, 'stillRecording', -7.16, 2.4, 2.75, 2.2, 0.74, -1, 0.82);

  // Blood and clutter
  bloodFloor(m, -12.4, 6.35, 1.4, 0.6, 0.76, 1);
  bloodFloor(m, -11.35, 5.85, 0.95, 1.8, 0.62, 2);
  bloodFloor(m, -15.9, 5.5, 0.8, 0.4, 0.55, 0);
  bloodFloor(m, -10.8, 3.2, 0.9, 2.4, 0.62, 0);
  bloodWallZ(m, -11.8, 1.3, 9.74, 1.2, -1, 0.4, 2, 0.6);
  papers(m, rng, -18, -7.8, 2.4, 9.2, 22, { y: 0.05 });
  floorDebris(m, rng, -11.6, 5.4, 4, 1.8);
  // toppled plant
  m.cyl(0.24, 0.2, 0.42, 10, M.plasticTan, -17.2, 0.2, 5.2, { rz: 1.35, lod: 1 });
  m.sphere(0.26, M.plasticDark, -17.55, 0.32, 5.2, { sx: 1.2, sy: 0.8, sz: 1.2, lod: 2 });

  // Fixtures
  addFixture(m, 'bullpen_main', -13.1, 3.94, 4.55, { len: 1.45, color: [0.84, 0.92, 1.0], glowScale: 2.9, glowOpacity: 0.25, extra: true });
  addFixture(m, 'bullpen_bad', -15.5, 3.94, 8.5, { len: 1.15, color: [0.7, 0.8, 0.9], glowScale: 2.2, glowOpacity: 0.14, extra: true });
}
// ============================================================================
// BRIEFING ROOM x[7,19] z[1,5.5]
// ============================================================================
function buildBriefing(m) {
  const M = m.M, rng = mulberry32(223);
  // Big emergency TV on the east wall
  m.box(0.1, 2.06, 3.46, M.metalBlack, 18.7, 2.24, 3.25, { cast: true });
  screenPlane(m, 'emergency', 18.635, 2.24, 3.25, 3.12, 1.82, -Math.PI / 2, 0.95);
  addGlow(m, 18.2, 2.24, 3.25, 0x6f9cd6, 3.6, 0.2, 1);
  // small wall speakers
  m.box(0.12, 0.28, 0.2, M.metalBlack, 18.7, 3.45, 2.1, { lod: 1 });
  m.box(0.12, 0.28, 0.2, M.metalBlack, 18.7, 3.45, 4.4, { lod: 1 });

  // Conference table and chairs
  addTable(m, 15.3, 3.55, 0, { w: 3.45, d: 1.25, h: 0.76, mat: M.woodDark });
  const chairs = [
    [13.95, 2.72, Math.PI], [15.3, 2.68, Math.PI + 0.06], [16.65, 2.72, Math.PI - 0.04],
    [14.05, 4.44, 0.03], [15.35, 4.46, -0.05], [16.7, 4.42, 0.08], [13.0, 3.55, Math.PI / 2],
  ];
  for (const [cx, cz, cr] of chairs) addChair(m, cx, cz, cr, {});
  addChair(m, 17.55, 4.35, 0.6, { tipped: true });
  // table clutter
  m.box(0.54, 0.025, 0.36, M.plasticDark, 14.15, 0.81, 3.35, { ry: 0.2, lod: 1 }); // laptop base
  m.box(0.54, 0.34, 0.025, M.plasticDark, 14.12, 0.97, 3.16, { rx: -0.22, ry: 0.2, lod: 1 });
  screenPlane(m, 'server', 14.13, 0.975, 3.175, 0.47, 0.28, 0.2, 0.75, { rx: -0.22, lod: 1 });
  m.box(0.3, 0.035, 0.22, M.paper, 15.6, 0.81, 3.6, { ry: -0.25, lod: 1 });
  m.box(0.3, 0.02, 0.22, M.paperYellow, 15.62, 0.84, 3.57, { ry: 0.1, lod: 2 });
  m.cyl(0.05, 0.045, 0.11, 10, M.plasticWhite, 16.2, 0.845, 3.22, { lod: 2 });
  m.cyl(0.05, 0.045, 0.11, 10, M.plasticRed, 14.7, 0.845, 3.9, { lod: 2 });
  m.box(0.2, 0.05, 0.14, M.metalBlack, 16.45, 0.815, 3.75, { ry: 0.5, lod: 1 });
  // Folded evidence bags and a recorder on the table
  m.box(0.3, 0.04, 0.22, M.cardboard, 14.95, 0.82, 3.95, { ry: 0.3, lod: 2 });
  m.box(0.18, 0.05, 0.12, M.plasticBlue, 15.05, 0.855, 3.92, { lod: 2 });
  bloodFloor(m, 16.9, 4.15, 0.8, 0.5, 0.5, 1, 0.79);

  // Lockers on the north wall
  const lockers = [16.2, 16.91, 17.62, 18.33];
  for (const lx of lockers) addLocker(m, lx, 1.46, 0, { h: 2.0, d: 0.48, w: 0.69 });

  // Cork board / tactical board on the west wall
  m.box(0.05, 1.45, 2.75, M.woodDark, 7.17, 2.05, 3.15, {});
  m.box(0.025, 1.25, 2.52, M.cardboard, 7.21, 2.05, 3.15, { lod: 1 });
  posterX(m, 'missing', 7.24, 2.25, 2.35, 0.5, 0.75, 1, -0.03);
  posterX(m, 'curfew', 7.24, 2.12, 3.05, 0.56, 0.74, 1, 0.04);
  for (let i = 0; i < 4; i++) {
    m.box(0.06, 0.03, 0.8 + rng() * 0.5, M.plasticRed, 7.25, 2.3 - i * 0.22, 3.6 + (i % 2) * 0.25, { rz: (rng() - 0.5) * 0.5, lod: 2 });
  }

  // Signage
  signZ(m, 'briefing', 12.45, 3.08, 5.36, 1.85, 0.5, -1, { glow: 0.5 });
  signZ(m, 'authorized', 9.3, 1.9, 5.36, 1.3, 0.3, -1, { glow: 0.25 });
  graffitiZ(m, 'noOneLeaves', 15.0, 2.55, 5.355, 3.7, 1.15, -1, 0.8);

  // Blood & mess
  bloodFloor(m, 12.1, 4.2, 1.1, 0.8, 0.68, 2);
  bloodFloor(m, 17.4, 1.8, 0.9, 0.2, 0.6, 0);
  papers(m, rng, 8.0, 18.2, 1.6, 5.1, 13, { y: 0.045 });
  floorDebris(m, rng, 17.2, 4.4, 3, 1.1);

  // Fixtures
  addFixture(m, 'briefing_main', 11.4, 3.94, 3.2, { len: 1.25, color: [0.74, 0.84, 0.92], glowScale: 2.4, glowOpacity: 0.14, extra: true });
  addFixture(m, 'briefing_flicker', 8.9, 3.94, 4.4, { len: 1.2, color: [0.68, 0.78, 0.86], glowScale: 2.0, glowOpacity: 0.12, extra: true });
}

// ============================================================================
// EVIDENCE LOCKUP x[7,19] z[5.5,10]
// ============================================================================
function buildEvidence(m) {
  const M = m.M, rng = mulberry32(227);
  // Shelving along the south wall
  for (let i = 0; i < 4; i++) addShelf(m, 9.95 + i * 2.02, 9.36, 0, { w: 1.98, d: 0.62, h: 2.25, seed: 301 + i });
  // Freestanding shelf north-east
  addShelf(m, 16.45, 6.2, 0, { w: 3.45, d: 0.6, h: 2.1, seed: 311 });
  // Evidence examination table
  addTable(m, 10.25, 6.15, 0, { w: 1.8, d: 0.8, h: 0.85, mat: M.metalWhite, legMat: M.metal });
  m.box(0.42, 0.2, 0.3, M.cardboard, 9.75, 0.97, 6.15, { ry: 0.2, lod: 1 });
  m.box(0.48, 0.05, 0.34, M.cardboard, 9.72, 1.095, 6.15, { ry: 0.2, rz: 0.1, lod: 1 });
  m.box(0.34, 0.16, 0.26, M.paperYellow, 10.35, 0.95, 6.1, { ry: -0.2, lod: 1 });
  m.box(0.24, 0.025, 0.32, M.plasticBlue, 10.92, 0.88, 6.14, { ry: 0.5, lod: 1 }); // sealed bag
  m.box(0.17, 0.02, 0.24, M.paper, 10.92, 0.9, 6.14, { ry: 0.5, lod: 2 });
  m.sphere(0.08, M.rubber, 9.35, 0.94, 6.02, { sx: 1.2, sy: 0.7, sz: 1.4, lod: 1 });
  m.box(0.2, 0.055, 0.12, M.plasticDark, 10.55, 0.9, 6.42, { ry: -0.3, lod: 2 });
  m.box(0.03, 0.01, 0.03, M.emitRed, 10.62, 0.93, 6.37, { lod: 2 });
  addGlow(m, 10.62, 0.95, 6.37, 0xff2a18, 0.55, 0.28, 1);
  // table lamp
  m.cyl(0.015, 0.015, 0.34, 6, M.metal, 9.25, 0.9, 5.9, { lod: 2 });
  m.cyl(0.1, 0.13, 0.08, 10, M.metalBlack, 9.22, 1.04, 5.9, { lod: 2 });

  // Evidence lockers on the east wall, south of exit door
  addLocker(m, 18.36, 9.02, -Math.PI / 2, { h: 2.0, w: 1.25, d: 0.48, mat: M.metal, doorMat: M.metalPainted });
  // Crates near the lobby arch
  addCrate(m, 8.05, 9.14, 0.1, { w: 0.82, h: 0.7, d: 0.8, lod: 1 });
  addCrate(m, 8.1, 9.16, 0.35, { w: 0.6, h: 0.42, d: 0.55, y: 0.7, collide: false, lod: 1 });
  // A stack of archive boxes by the north shelf
  m.box(0.46, 0.3, 0.34, M.cardboard, 14.15, 0.16, 6.15, { ry: 0.15, lod: 1 });
  m.box(0.44, 0.26, 0.32, M.cardboard, 14.16, 0.44, 6.16, { ry: -0.12, lod: 1 });

  // Signage
  signX(m, 'evidence', 7.14, 3.25, 7.6, 2.15, 0.6, 1, { glow: 0.5 });
  signX(m, 'exit', 18.75, 2.72, 7.65, 1.1, 0.36, -1, { glow: 0.85 });
  addGlow(m, 18.55, 2.68, 7.65, 0x62ffa6, 1.4, 0.2, 1);
  m.plane(1.3, 0.3, M.sign('authorized', 0.3), 11.0, 2.0, 5.635, { lod: 1, renderOrder: 1 });

  // Evidence markers on the floor (small yellow tents)
  const marks = [[8.8, 7.9, 0.4], [11.9, 7.2, 1.2], [13.4, 8.2, 0.1], [15.6, 7.5, 2.0], [17.2, 8.1, 0.8]];
  for (const [mx, mz, rot] of marks) {
    m.box(0.13, 0.11, 0.015, M.paperYellow, mx, 0.075, mz, { ry: rot, rx: 0.15, lod: 1 });
    m.box(0.13, 0.11, 0.015, M.paperYellow, mx + 0.02, 0.075, mz + 0.02, { ry: rot + 0.2, rx: -0.15, lod: 1 });
  }
  // Smears and blood
  bloodFloor(m, 9.5, 8.0, 1.25, 1.2, 0.6, 2);
  bloodFloor(m, 12.7, 7.65, 0.9, 0.5, 0.62, 0);
  bloodFloor(m, 15.9, 7.9, 1.5, 2.4, 0.66, 1);
  bloodFloor(m, 17.9, 6.9, 1.0, 0.2, 0.58, 2);
  bloodFloor(m, 11.2, 5.95, 0.7, 0.9, 0.5, 0, 0.87);
  graffitiX(m, 'tally', 7.16, 1.9, 9.4, 1.6, 0.8, 1, 0.78);
  papers(m, rng, 7.8, 18.2, 5.9, 9.1, 16, { y: 0.045 });
  floorDebris(m, rng, 15.5, 8.2, 3, 1.4);

  // Fixtures
  addFixture(m, 'evidence_bad', 12.9, 3.94, 7.7, { len: 1.25, color: [0.52, 0.58, 0.62], glowScale: 2.0, glowOpacity: 0.1, extra: true });
  registerFakeFlicker(m, 'evidence_bad', 'bad', 5.4);
  addFixture(m, 'evidence_dim', 8.6, 3.94, 7.4, { len: 1.0, color: [0.35, 0.38, 0.4], glowScale: 1.4, glowOpacity: 0.08 });
}

export function buildInteriorsSouth(m) {
  buildLobby(m);
  buildBullpen(m);
  buildBriefing(m);
  buildEvidence(m);
}
