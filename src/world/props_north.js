// Interior content: corridor, holding block, morgue, armory, archive.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';
import {
  addGlow, colliderRot, signZ, signX, posterZ, posterX, graffitiZ, graffitiX, screenPlane,
  bloodFloor, bloodWallZ, papers, floorDebris, glassShards, addFixture, registerFakeFlicker,
  addChair, addDesk, addMonitor, addKeyboard, addBench, addLocker, addTable, addShelf, addGurney,
  addCrate, addBodyBagFloor, addServerRack, addCableTray, addHangingCable, addHangingCable as cable,
} from './props_common.js';

export function addAlarmBeacon(m, x, y, z, seed = 1, scale = 1.2) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.1, 0.06) });
  const g = new THREE.Group(); g.position.set(x, y, z); m.root.add(g);
  m.box(0.26, 0.2, 0.12, m.M.metalBlack, 0, 0, -0.05, { parent: g, lod: 1 });
  m.box(0.16, 0.12, 0.16, mat, 0, 0, 0.05, { parent: g, lod: 0 });
  const gl = addGlow(m, x, y, z + 0.22, 0xff2c1c, scale, 0.4, 0);
  m.fakeFlickers.push({ mat, color: mat.color.clone(), glows: [gl], type: 'alarm', seed });
  return g;
}

// ============================================================================
// CORRIDOR x[-19,19] z[-2,1]
// ============================================================================
function buildCorridor(m) {
  const M = m.M, rng = mulberry32(241);
  // Door signs — corridor faces
  signZ(m, 'bullpen', -13.95, 3.02, 0.86, 1.85, 0.52, -1, { glow: 0.5 });
  signZ(m, 'lobby', 0, 3.27, 0.86, 2.2, 0.62, -1, { glow: 0.55 });
  signZ(m, 'briefing', 11.05, 3.02, 0.86, 2.0, 0.56, -1, { glow: 0.5 });
  signZ(m, 'holding', -14.45, 3.03, -1.86, 2.2, 0.62, 1, { glow: 0.42 });
  signZ(m, 'morgue', -3.65, 3.03, -1.86, 1.7, 0.48, 1, { glow: 0.42 });
  signZ(m, 'armory', 5.65, 3.03, -1.86, 1.7, 0.48, 1, { glow: 0.42 });
  signZ(m, 'archive', 14.75, 3.03, -1.86, 2.2, 0.62, 1, { glow: 0.42 });

  // Gurney by the north wall
  addGurney(m, 1.65, -1.42, 0, { body: true });
  // Filing cabinets along the north wall between morgue and armory
  const cab = (x) => {
    m.box(0.66, 1.34, 0.48, M.metalPainted, x, 0.67, -1.58, { cast: true });
    for (let i = 0; i < 4; i++) {
      m.box(0.58, 0.28, 0.025, M.metalPainted, x, 0.22 + i * 0.32, -1.33, { lod: 1 });
      m.box(0.2, 0.03, 0.03, M.metal, x, 0.28 + i * 0.32, -1.305, { lod: 2 });
    }
    m.addCollider(x, -1.58, 0.35, 0.26, 1.36, { tag: 'furniture' });
  };
  cab(-1.25); cab(-0.53);
  // Crates against the south wall
  addCrate(m, -8.6, 0.52, 0, { w: 0.82, h: 0.66, d: 0.58, lod: 1 });
  addCrate(m, -8.56, 0.52, 0.3, { w: 0.62, h: 0.42, d: 0.5, y: 0.66, collide: false, lod: 1 });
  addCrate(m, -9.5, 0.54, -0.05, { w: 0.68, h: 0.5, d: 0.56, y: 0, mat: M.cardboard, lod: 1 });
  // Bench against the south wall east of the lobby arch
  addBench(m, 4.8, 0.58, 0, 2.0);

  // Emergency alarm beacons
  addAlarmBeacon(m, -10.4, 3.52, -1.83, 1.4, 1.25);
  addAlarmBeacon(m, 10.4, 3.52, -1.83, 2.9, 1.25);
  addAlarmBeacon(m, -6.2, 3.62, 0.83, 4.2, 1.0);
  addAlarmBeacon(m, 6.4, 3.62, 0.83, 5.7, 1.0);

  // Graffiti and handprints
  graffitiZ(m, 'handprints', -6.4, 1.62, 0.865, 2.0, 1.0, -1, 0.82);
  graffitiZ(m, 'theyHear', 7.2, 2.05, 0.865, 2.55, 0.8, -1, 0.8);
  graffitiZ(m, 'thirteen', -17.1, 2.25, 0.865, 1.25, 0.78, -1, 0.7);

  // Blood trail
  const trail = [[-0.2, -0.25, 0.9, 0.4, 0.7, 0], [-2.5, -0.55, 1.0, 1.3, 0.66, 1], [-5.6, -0.25, 0.85, 2.2, 0.62, 2], [-8.7, -0.55, 0.95, 0.9, 0.68, 0], [-12.4, -0.65, 0.92, 1.8, 0.7, 1], [-14.35, -1.1, 0.85, 0.9, 0.7, 2], [-17.2, 0.1, 0.8, 2.4, 0.5, 1]];
  for (const [x, z, s, r, o, v] of trail) bloodFloor(m, x, z, s, r, o, v);
  papers(m, rng, -18, 18, -1.5, 0.6, 24, { y: 0.055 });
  glassShards(m, rng, -5.6, -0.1, 7, 2.2);
  floorDebris(m, rng, 8.6, -0.9, 3, 1.6);
  // Hazard tape strip hanging near armory door
  m.box(2.3, 0.09, 0.02, M.hazardYellow, 5.65, 2.45, -1.88, { lod: 1, rz: -0.08 });
  m.box(0.36, 0.09, 0.022, M.rubber, 5.4, 2.45, -1.875, { lod: 1, rz: -0.08 });
  m.box(0.36, 0.09, 0.022, M.rubber, 5.95, 2.45, -1.875, { lod: 1, rz: -0.08 });

  // Dangling cable
  addHangingCable(m, -2.2, 3.95, -0.4, 0.4, 3.95, -0.2, 0.45, 5, M.rubber);

  // Real fixture visuals (some linked to the corridor real light)
  addFixture(m, 'corr_1', -12.0, 3.94, -0.45, { len: 1.25, color: [0.82, 0.9, 0.96], glowScale: 2.0, glowOpacity: 0.16 });
  registerFakeFlicker(m, 'corr_1', 'bad', 2.1);
  addFixture(m, 'corr_2', -4.0, 3.94, -0.45, { len: 1.25, color: [0.82, 0.9, 0.96], glowScale: 2.1, glowOpacity: 0.18 });
  addFixture(m, 'corr_3', 4.0, 3.94, -0.45, { len: 1.25, color: [0.82, 0.9, 0.96], glowScale: 2.0, glowOpacity: 0.16 });
  registerFakeFlicker(m, 'corr_3', 'bad', 4.3);
  addFixture(m, 'corr_4', 12.0, 3.94, -0.45, { len: 1.25, color: [0.82, 0.9, 0.96], glowScale: 2.0, glowOpacity: 0.16 });
  registerFakeFlicker(m, 'corr_4', 'soft', 3.7);
  signX(m, 'exit', -18.74, 2.76, 8.6, 0.95, 0.32, 1, { glow: 0.75 });
}

// ============================================================================
// HOLDING BLOCK x[-19,-9] z[-12,-2]
// ============================================================================
function barRun(m, x1, x2, z, opts = {}) {
  const M = m.M;
  const len = x2 - x1;
  if (len <= 0.04) return;
  const yB = 0.08, yT = 2.72;
  const count = Math.max(2, Math.round(len / 0.165));
  for (let i = 0; i < count; i++) {
    const bx = x1 + ((i + 0.5) / count) * len;
    m.box(0.036, yT - yB, 0.036, M.metal, bx, (yT + yB) / 2, z, { lod: opts.lod !== undefined ? opts.lod : 1 });
  }
  m.box(len, 0.065, 0.07, M.metal, (x1 + x2) / 2, yT, z, { lod: 1 });
  m.box(len, 0.065, 0.07, M.metal, (x1 + x2) / 2, yB, z, { lod: 1 });
  m.box(len, 0.045, 0.045, M.metal, (x1 + x2) / 2, 1.35, z, { lod: 2 });
  if (opts.collide !== false) m.addAABB(x1, x2, z - 0.07, z + 0.07, yT, { tag: 'bars' });
}

function buildHolding(m) {
  const M = m.M, rng = mulberry32(251);
  const zFront = -9.2, zBackSplit = -9.2;
  // Cell dividing walls
  const dividers = [-15.72, -12.66];
  for (const dx of dividers) {
    m.box(0.24, 4.0, 2.55, M.plasterDark, dx, 2.0, -10.475, { tile: 1.7, receive: true, lod: 'struct' });
    m.addAABB(dx - 0.12, dx + 0.12, -11.75, zBackSplit, 4.0, { tag: 'wall' });
  }
  // Cell boundaries: left cell [-18.75,-15.84] available, mid [-15.6,-12.78], right [-12.54,-9.14]
  // Bar fronts with 1.4m openings in mid and right cells; left cell is gated shut.
  const cellDefs = [
    { cL: -18.75, cR: -15.84, cx: -17.295, closed: true },
    { cL: -15.6, cR: -12.78, cx: -14.19, closed: false },
    { cL: -12.54, cR: -9.14, cx: -10.84, closed: false },
  ];
  for (const c of cellDefs) {
    const oL = c.cx - 0.7, oR = c.cx + 0.7;
    barRun(m, c.cL, oL, zFront);
    barRun(m, oR, c.cR, zFront);
    // frame posts at opening
    m.box(0.085, 2.78, 0.085, M.metal, oL, 1.39, zFront, { lod: 1 });
    m.box(0.085, 2.78, 0.085, M.metal, oR, 1.39, zFront, { lod: 1 });
    m.box(1.49, 0.08, 0.085, M.metal, c.cx, 2.78, zFront, { lod: 1 });
    if (c.closed) {
      // riveted bar door blocking the opening
      barRun(m, oL + 0.03, oR - 0.03, zFront - 0.13, { collide: true, lod: 0 });
      m.box(0.14, 0.12, 0.04, M.metalBlack, oL + 0.62, 1.18, zFront - 0.19, { lod: 2 });
      m.box(0.05, 0.22, 0.06, M.metal, oL + 0.96, 1.25, zFront - 0.2, { lod: 2 });
      m.box(0.3, 0.2, 0.03, M.metalBlack, c.cx, 1.62, zFront - 0.19, { lod: 2 });
    }
  }
  // Small high windows in cells (dark glass + bars)
  for (const c of cellDefs) {
    m.box(1.15, 0.86, 0.05, M.metalBlack, c.cx, 3.25, -11.73, { lod: 1 });
    m.box(0.98, 0.7, 0.03, M.glassDark, c.cx, 3.25, -11.7, { lod: 1 });
    for (let k = -1; k <= 1; k++) m.box(0.035, 0.72, 0.035, M.metal, c.cx + k * 0.26, 3.25, -11.67, { lod: 2 });
  }

  // ---- Left cell (gated) ----
  graffitiZ(m, 'thirteen', -17.3, 2.25, -11.73, 1.25, 0.8, 1, 0.84);
  // Slumped figure against the back wall
  m.sphere(0.32, M.fabricDark, -17.15, 0.62, -11.15, { sx: 0.95, sy: 1.55, sz: 0.72, cast: true });
  m.sphere(0.16, M.rubber, -17.15, 1.33, -11.2, { cast: true });
  m.box(0.52, 0.16, 0.5, M.fabricDark, -17.5, 0.12, -10.85, { lod: 1, ry: 0.3 });
  bloodFloor(m, -17.15, -10.8, 1.4, 0.4, 0.8, 1);
  const cg = addGlow(m, -17.0, 1.2, -10.8, 0xff2a18, 1.5, 0.14, 1);

  // ---- Middle cell ----
  const cot = (x) => {
    m.box(0.84, 0.08, 1.95, M.metal, x, 0.36, -10.42, { lod: 1 });
    m.box(0.78, 0.13, 1.86, M.fabricDark, x, 0.46, -10.42, { lod: 1 });
    m.box(0.5, 0.08, 0.28, M.metalWhite, x, 0.56, -11.12, { lod: 2, ry: 0.1 });
    for (const sx of [-0.36, 0.36]) for (const sz of [-0.86, 0.86]) m.box(0.045, 0.32, 0.045, M.metal, x + sx, 0.16, -10.42 + sz, { lod: 2 });
    colliderRot(m, x, -10.42, 0.86, 2.02, 0.58, 0, { tag: 'furniture' });
  };
  cot(-15.08);
  m.box(0.3, 0.54, 0.38, M.metalWhite, -12.9, 0.28, -11.3, { lod: 1 });
  m.box(0.12, 0.12, 0.26, M.metal, -12.72, 0.7, -11.3, { lod: 2 });
  graffitiX(m, 'tally', -12.77, 1.95, -10.5, 1.4, 0.7, 1, 0.8);
  bloodFloor(m, -14.75, -9.75, 0.85, 0.2, 0.68, 0);

  // ---- Right cell ----
  cot(-11.74);
  graffitiZ(m, 'wakeUp', -10.75, 2.35, -11.73, 2.2, 0.73, 1, 0.84);
  graffitiX(m, 'tally', -9.15, 1.95, -10.4, 1.6, 0.8, -1, 0.78);
  bloodFloor(m, -10.45, -10.15, 1.0, 1.1, 0.72, 2);
  bloodWallZ(m, -9.6, 1.25, -9.23, 1.1, -1, 0.3, 1, 0.62);
  m.box(0.38, 0.045, 0.56, M.metalWhite, -10.15, 0.55, -9.55, { lod: 1, ry: 0.2 }); // tray left on floor

  // ---- Main guard area ----
  // Guard station desk (near east wall, facing into the room)
  addDesk(m, -10.12, -4.2, -Math.PI / 2, { w: 1.6, d: 0.75, h: 0.76, mat: M.woodDark });
  addMonitor(m, -10.14, 0.795, -4.55, -Math.PI / 2, { screen: 'cctv', gain: 0.8 });
  addMonitor(m, -10.14, 0.795, -3.85, -Math.PI / 2, { screen: 'off' });
  addKeyboard(m, -9.96, 0.8, -4.2, -Math.PI / 2);
  m.box(0.3, 0.05, 0.22, M.paper, -10.2, 0.805, -3.55, { ry: 0.4, lod: 2 });
  addChair(m, -9.63, -4.2, Math.PI / 2, {});
  addChair(m, -11.9, -3.3, 0.7, { tipped: true });

  // Lockers on the east wall
  for (const lz of [-8.55, -7.86, -7.17]) addLocker(m, -9.42, lz, -Math.PI / 2, { h: 2.0, d: 0.46, w: 0.68 });
  // Steel table in the middle
  addTable(m, -12.8, -5.6, 0, { w: 1.85, d: 0.85, h: 0.8, mat: M.metal, legMat: M.metalBlack });
  m.box(0.3, 0.03, 0.22, M.paper, -13.2, 0.86, -5.55, { ry: 0.3, lod: 2 });
  m.box(0.24, 0.02, 0.2, M.paperYellow, -12.2, 0.84, -5.42, { ry: -0.2, lod: 2 });
  m.cyl(0.05, 0.045, 0.11, 10, M.metalWhite, -12.55, 0.865, -5.9, { lod: 2 });
  m.box(0.09, 0.03, 0.11, M.metal, -13.05, 0.83, -5.42, { lod: 2 });
  bloodFloor(m, -12.5, -5.74, 0.6, 0.8, 0.72, 1, 0.842);
  // Bench on the west wall
  addBench(m, -18.32, -5.4, -Math.PI / 2, 2.0);
  // Mop bucket
  m.cyl(0.23, 0.2, 0.4, 12, M.metalPainted, -17.7, 0.2, -2.9, { cast: true });
  m.cyl(0.018, 0.018, 1.25, 6, M.woodDark, -17.62, 0.85, -2.85, { rz: 0.32 });
  m.addCollider(-17.7, -2.9, 0.25, 0.25, 0.65, { tag: 'prop' });

  // Body bags and blood
  addBodyBagFloor(m, -16.75, -7.7, 0.3);
  addBodyBagFloor(m, -12.3, -8.3, -0.5);
  addBodyBagFloor(m, -15.5, -3.5, 1.1);
  bloodFloor(m, -13.3, -7.05, 1.5, 0.5, 0.78, 1);
  bloodFloor(m, -11.5, -4.9, 1.0, 1.7, 0.62, 0);
  bloodFloor(m, -16.1, -3.8, 0.9, 2.3, 0.64, 2);
  bloodFloor(m, -14.45, -2.7, 1.0, 0.1, 0.55, 0);
  papers(m, rng, -18.2, -9.6, -8.8, -2.5, 16, { y: 0.055 });
  floorDebris(m, rng, -11.4, -5.9, 3, 1.4);

  graffitiX(m, 'noOneLeaves', -18.73, 2.25, -8.0, 3.0, 0.94, 1, 0.82, { tilt: 0.03 });
  graffitiZ(m, 'handprints', -16.7, 1.72, -2.15, 1.9, 0.95, -1, 0.8);
  // Signage inside above corridor door
  signZ(m, 'holding', -14.45, 3.05, -2.15, 2.15, 0.6, -1, { glow: 0.42 });
  m.box(0.2, 0.3, 0.05, M.metalBlack, -16.25, 2.72, -2.16, { lod: 2 });
  m.box(0.07, 0.07, 0.02, M.emitRed, -16.25, 2.78, -2.125, { lod: 2 });

  // Fixtures
  addFixture(m, 'holding_alarm', -14.3, 3.75, -5.2, { shape: 'box', w: 0.36, color: [1.0, 0.12, 0.08], glowScale: 2.3, glowOpacity: 0.3 });
  addFixture(m, 'holding_dim', -17.0, 3.94, -2.8, { len: 1.0, color: [0.25, 0.16, 0.13], glowScale: 1.4, glowOpacity: 0.08 });
}

// ============================================================================
// MORGUE x[-9,1] z[-12,-2]
// ============================================================================
function buildMorgue(m) {
  const M = m.M, rng = mulberry32(263);
  // Gurneys with body bags along the west side
  addGurney(m, -7.35, -9.2, Math.PI / 2, { body: true });
  addGurney(m, -7.35, -4.8, Math.PI / 2, { body: true });

  // Autopsy table
  addTable(m, -1.05, -7.6, 0, { w: 2.1, d: 1.0, h: 0.85, mat: M.metalWhite, legMat: M.metal });
  m.sphere(0.5, M.rubber, -1.05, 0.955, -7.62, { sx: 1.82, sy: 0.34, sz: 0.74, cast: true });
  m.box(1.35, 0.016, 0.03, M.metal, -0.98, 1.128, -7.62, { lod: 1 });
  bloodFloor(m, -0.72, -7.58, 0.72, 0.2, 0.74, 1, 0.9);
  // Recorder prop (mission objective) + tray
  m.interactAnchors.evidence = { x: -2.42, z: -7.5, y: 0.98 };
  m.box(0.25, 0.075, 0.17, M.plasticDark, -1.3, 0.938, -7.38, { ry: 0.15, cast: false });
  m.cyl(0.03, 0.03, 0.018, 10, M.metal, -1.36, 0.985, -7.38, { lod: 2 });
  m.cyl(0.03, 0.03, 0.018, 10, M.metal, -1.24, 0.985, -7.38, { lod: 2 });
  m.box(0.05, 0.012, 0.03, M.emitRed, -1.18, 0.985, -7.32, { lod: 2 });
  addGlow(m, -1.2, 0.99, -7.34, 0xff2a18, 0.5, 0.32, 0);
  m.box(0.1, 0.012, 0.06, M.paperYellow, -1.3, 0.902, -7.45, { lod: 2 });
  // surgical tray
  m.cyl(0.2, 0.2, 0.03, 12, M.metal, -0.2, 0.885, -7.95, { lod: 1 });
  m.box(0.28, 0.02, 0.05, M.metal, -0.22, 0.91, -7.95, { ry: 0.3, lod: 2 });
  m.box(0.2, 0.02, 0.04, M.metal, -0.16, 0.91, -8.0, { ry: -0.25, lod: 2 });

  // Cold drawer bank on the east wall
  const bank = new THREE.Group(); bank.position.set(0.44, 0, -8.55); bank.rotation.y = -Math.PI / 2; m.root.add(bank);
  m.box(5.45, 2.3, 0.72, M.metalWhite, 0, 1.18, 0, { parent: bank, tile: 1.4, cast: true, receive: true });
  m.box(5.47, 0.09, 0.78, M.metal, 0, 2.37, 0, { parent: bank, lod: 1 });
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const px = -1.79 + col * 1.79, py = 0.48 + row * 0.7;
      m.box(1.64, 0.58, 0.035, (row + col) % 3 === 0 ? M.metal : M.metalWhite, px, py, 0.377, { parent: bank, lod: 1 });
      m.box(0.36, 0.045, 0.045, M.metal, px, py + 0.18, 0.41, { parent: bank, lod: 1 });
      m.box(0.2, 0.085, 0.015, (row === 2 && col === 1) ? M.paperYellow : M.paper, px - 0.5, py - 0.16, 0.4, { parent: bank, lod: 2 });
      m.box(0.06, 0.06, 0.018, M.metalBlack, px + 0.64, py - 0.18, 0.4, { parent: bank, lod: 2 });
    }
  }
  m.addCollider(0.43, -8.55, 0.43, 2.75, 2.42, { tag: 'furniture' });
  // one drawer pulled open with a sheet hanging out
  m.box(1.3, 0.5, 0.6, M.metalWhite, -0.12, 0.42, -8.55, { lod: 1 });
  m.box(1.22, 0.04, 0.7, M.metalWhite, -0.3, 0.69, -8.55, { lod: 1, ry: 0 });
  m.box(1.1, 0.012, 0.5, M.metalWhite, -0.42, 0.65, -8.55, { lod: 2, ry: 0.05, rz: 0.03 });
  bloodFloor(m, -0.5, -8.2, 0.9, 0.6, 0.6, 2, 0.055);

  // Stainless counter and sink on the west wall
  m.box(0.62, 0.86, 1.9, M.metal, -8.42, 0.43, -3.0, { cast: true, receive: true });
  m.box(0.66, 0.06, 1.96, M.metalWhite, -8.4, 0.89, -3.0, {});
  m.box(0.36, 0.04, 0.52, M.metalBlack, -8.36, 0.925, -3.25, { lod: 1 });
  m.cyl(0.025, 0.025, 0.26, 8, M.metal, -8.56, 1.02, -3.55, { lod: 1 });
  m.box(0.24, 0.04, 0.04, M.metal, -8.45, 1.14, -3.55, { lod: 1 });
  colliderRot(m, -8.42, -3.0, 0.66, 1.96, 0.93, 0, { tag: 'furniture' });
  // upper cabinets
  m.box(0.32, 0.72, 1.9, M.metalWhite, -8.58, 2.3, -3.0, { lod: 1 });
  m.box(0.02, 0.64, 0.02, M.metalBlack, -8.41, 2.3, -3.0, { lod: 2 });

  // Biohazard bin + tray stand + body bag on floor
  m.cyl(0.25, 0.23, 0.64, 12, M.hazardYellow, -8.28, 0.33, -10.95, { cast: true });
  m.cyl(0.27, 0.27, 0.06, 12, M.plasticRed, -8.28, 0.67, -10.95, { lod: 1 });
  m.box(0.2, 0.02, 0.01, M.plasticDark, -8.24, 0.4, -10.7, { lod: 2, ry: 0.2 });
  m.addCollider(-8.28, -10.95, 0.27, 0.27, 0.7, { tag: 'prop' });
  addBodyBagFloor(m, -5.7, -10.95, 0.2);
  // tray stand
  m.cyl(0.2, 0.23, 0.03, 12, M.metal, -0.25, 0.03, -6.45, {});
  m.cyl(0.02, 0.02, 0.9, 8, M.metal, -0.25, 0.47, -6.45, {});
  m.box(0.46, 0.03, 0.32, M.metalWhite, -0.25, 0.94, -6.45, { lod: 1 });
  m.box(0.3, 0.02, 0.035, M.metal, -0.25, 0.97, -6.45, { ry: 0.2, lod: 2 });

  // Signage, posters, blood
  signZ(m, 'morgue', -3.65, 3.05, -2.145, 1.7, 0.48, -1, { glow: 0.42 });
  signZ(m, 'exit', -3.9, 2.76, -11.745, 1.0, 0.34, 1, { glow: 0.82 });
  addGlow(m, -2.9, 2.7, -11.55, 0x62ffa6, 1.3, 0.18, 1);
  posterX(m, 'curfew', -8.845, 2.0, -6.3, 0.68, 0.9, 1, 0.03);
  posterX(m, 'biohazard', -8.845, 2.05, -7.3, 0.7, 0.7, 1, -0.04);
  posterZ(m, 'biohazard', -7.2, 1.95, -11.74, 0.95, 0.95, 1, 0.02);
  graffitiZ(m, 'thirteen', -1.8, 2.5, -11.735, 1.35, 0.84, 1, 0.72);
  graffitiZ(m, 'handprints', -5.4, 1.9, -2.155, 1.9, 0.95, -1, 0.8);
  bloodFloor(m, -2.5, -6.4, 1.25, 0.4, 0.7, 1);
  bloodFloor(m, -6.2, -8.9, 0.95, 1.2, 0.6, 0);
  bloodFloor(m, -4.75, -3.55, 1.0, 2.2, 0.64, 2);
  bloodFloor(m, -3.5, -5.1, 0.8, 0.2, 0.5, 0);
  bloodFloor(m, -1.55, -9.35, 0.85, 1.7, 0.55, 0);
  papers(m, rng, -8.2, -0.5, -11, -2.8, 14, { y: 0.05 });
  floorDebris(m, rng, -4.9, -8.6, 3, 1.4);

  addFixture(m, 'morgue_main', -3.85, 3.94, -6.8, { len: 1.5, color: [0.72, 0.9, 1.0], glowScale: 2.9, glowOpacity: 0.27 });
  addFixture(m, 'morgue_back', -6.6, 3.94, -10.1, { len: 1.0, color: [0.42, 0.52, 0.58], glowScale: 1.7, glowOpacity: 0.1 });
  registerFakeFlicker(m, 'morgue_back', 'bad', 6.1);
}

// ============================================================================
// ARMORY x[1,10] z[-12,-2]
// ============================================================================
function buildArmory(m) {
  const M = m.M, rng = mulberry32(271);
  // Gear table on the east side
  addTable(m, 7.35, -5.2, 0, { w: 1.8, d: 1.0, h: 0.85, mat: M.woodDark, legMat: M.metalBlack });
  m.box(0.95, 0.2, 0.55, M.plasticDark, 7.1, 0.985, -5.2, { lod: 1 });
  m.box(0.9, 0.03, 0.5, M.metalBlack, 7.1, 1.095, -5.2, { lod: 1 });
  m.box(0.55, 0.1, 0.36, M.plasticTan, 7.8, 0.935, -5.0, { ry: -0.2, lod: 1 });
  m.box(0.3, 0.16, 0.22, M.metal, 7.55, 0.96, -5.48, { ry: 0.25, lod: 1 });
  m.box(0.16, 0.1, 0.12, M.hazardYellow, 7.85, 0.93, -5.48, { ry: -0.1, lod: 2 });
  m.box(0.22, 0.012, 0.3, M.paper, 6.75, 0.9, -4.94, { ry: 0.35, lod: 2 });
  // Helmet on the table
  m.sphere(0.14, M.fabricDark, 6.72, 0.99, -5.42, { theta: Math.PI / 2, ws: 12, hs: 8, cast: false, lod: 1 });
  m.box(0.3, 0.04, 0.16, M.plasticDark, 6.72, 0.955, -5.42, { lod: 2 });

  // Weapon racks on the east wall
  m.box(0.08, 2.15, 3.15, M.woodDark, 9.79, 1.6, -9.75, { cast: true });
  m.box(0.1, 1.6, 3.0, M.metalBlack, 9.7, 1.6, -9.75, { lod: 1 });
  const rows = [1.15, 1.55, 1.95, 2.35];
  for (let r = 0; r < rows.length; r++) {
    for (const gz of [-9.05, -10.5]) {
      if (r === 2 && gz > -10) continue; // one missing rifle
      const gy = rows[r], gx = 9.63;
      m.box(0.05, 0.055, 0.58, M.metalBlack, gx, gy, gz - 0.22, { lod: 1 });
      m.box(0.085, 0.13, 0.34, M.metalBlack, gx, gy, gz + 0.2, { lod: 1 });
      m.box(0.065, 0.15, 0.34, r % 2 ? M.plasticDark : M.woodDark, gx, gy - 0.005, gz + 0.52, { lod: 1 });
      m.box(0.06, 0.19, 0.11, M.metalBlack, gx, gy - 0.13, gz + 0.23, { lod: 2, rx: 0.2 });
      m.box(0.04, 0.1, 0.2, M.metalBlack, gx, gy + 0.09, gz + 0.2, { lod: 2 });
    }
  }
  m.addCollider(9.62, -9.75, 0.26, 1.62, 2.45, { tag: 'furniture' });

  // Lockers along the west wall
  for (const lz of [-10.9, -10.2, -9.5, -8.8]) addLocker(m, 1.48, lz, Math.PI / 2, { h: 2.0, d: 0.48, w: 0.68 });
  // Bench along the west wall further south
  addBench(m, 1.5, -5.2, Math.PI / 2, 2.0);
  // Poster on the west wall
  posterX(m, 'curfew', 1.155, 2.05, -3.4, 0.66, 0.88, 1, 0.02, { lod: 1 });
  signX(m, 'authorized', 1.155, 2.95, -3.4, 1.35, 0.3, 1, { glow: 0.3 });

  // Crates / ammo
  addCrate(m, 2.65, -10.85, 0.2, { w: 0.9, h: 0.64, d: 0.7, lod: 1 });
  addCrate(m, 2.66, -10.85, 0.35, { w: 0.64, h: 0.42, d: 0.54, y: 0.64, collide: false, lod: 1 });
  addCrate(m, 8.45, -10.8, -0.15, { w: 0.88, h: 0.72, d: 0.68, lod: 1 });
  addCrate(m, 2.35, -3.0, 0.08, { w: 0.9, h: 0.52, d: 0.62, mat: M.cardboard, lod: 1 });
  // Ammo cans
  m.box(0.3, 0.2, 0.16, M.metalPainted, 8.35, 0.1, -10.25, { lod: 2, ry: 0.3 });
  m.box(0.3, 0.2, 0.16, M.metalPainted, 8.04, 0.1, -10.1, { lod: 2, ry: -0.2 });

  // Signage
  signZ(m, 'armory', 5.65, 3.05, -2.145, 1.7, 0.48, -1, { glow: 0.42 });
  signZ(m, 'exit', 5.6, 2.76, -11.745, 1.0, 0.34, 1, { glow: 0.82 });
  addGlow(m, 6.6, 2.7, -11.55, 0x62ffa6, 1.3, 0.18, 1);
  graffitiX(m, 'stillRecording', 9.845, 3.15, -5.3, 2.7, 0.9, -1, 0.72);

  // Bloody floor circle (boss encounter)
  bloodFloor(m, 5.6, -7.7, 2.5, 0.2, 0.68, 1);
  bloodFloor(m, 4.2, -6.2, 1.4, 1.6, 0.66, 0);
  bloodFloor(m, 7.0, -8.6, 1.4, 2.3, 0.64, 2);
  bloodFloor(m, 5.5, -10.4, 1.1, 0.8, 0.6, 0);
  addBodyBagFloor(m, 3.8, -8.8, 0.4);
  addBodyBagFloor(m, 7.35, -9.7, -0.8);
  papers(m, rng, 1.8, 9.2, -11.2, -2.6, 14, { y: 0.05 });
  floorDebris(m, rng, 6.5, -8.0, 3, 1.5);

  addFixture(m, 'armory_main', 5.25, 3.94, -6.7, { len: 1.35, color: [1.0, 0.72, 0.42], glowScale: 2.8, glowOpacity: 0.25, extra: true });
  addFixture(m, 'armory_red', 5.6, 3.78, -8.6, { shape: 'box', w: 0.34, color: [1.0, 0.1, 0.07], glowScale: 2.2, glowOpacity: 0.28 });
  registerFakeFlicker(m, 'armory_red', 'bad', 8.2);
}

// ============================================================================
// ARCHIVE / SERVER ROOM x[10,19] z[-12,-2]
// ============================================================================
function buildArchive(m) {
  const M = m.M, rng = mulberry32(281);
  // Server racks along the west wall, facing east
  for (let i = 0; i < 6; i++) addServerRack(m, 10.62, -10.5 + i * 0.77, Math.PI / 2, { seed: 400 + i });
  // Server racks along the east wall, facing west
  for (let i = 0; i < 5; i++) addServerRack(m, 18.38, -9.8 + i * 0.77, -Math.PI / 2, { seed: 420 + i });
  // Central-low rack pair on the west side of the lane
  addServerRack(m, 12.45, -8.64, Math.PI / 2, { seed: 440 });
  addServerRack(m, 12.45, -7.87, Math.PI / 2, { seed: 441 });

  // Archive shelving along the south wall either side of the corridor door
  addShelf(m, 11.25, -2.52, Math.PI, { w: 2.0, d: 0.55, h: 2.25, seed: 451 });
  addShelf(m, 17.0, -2.52, Math.PI, { w: 2.0, d: 0.55, h: 2.25, seed: 452 });

  // Relay console (mission 3 objective) in the north-east corner
  m.interactAnchors.relay = { x: 16.0, z: -9.95, y: 1.1 };
  addTable(m, 16.9, -10.95, 0, { w: 1.6, d: 0.8, h: 0.95, mat: M.metalBlack, legMat: M.metalBlack });
  // console housing, screen and keyboard
  m.box(1.45, 0.85, 0.34, M.metalBlack, 16.9, 1.36, -11.12, { cast: true });
  m.box(1.3, 0.68, 0.03, M.plasticDark, 16.9, 1.36, -10.94, { lod: 1 });
  screenPlane(m, 'server', 16.9, 1.38, -10.92, 1.16, 0.58, 0, 0.95);
  addGlow(m, 16.9, 1.36, -10.8, 0x52d6ff, 1.7, 0.22, 1);
  addKeyboard(m, 16.9, 1.015, -10.65, 0, null);
  m.box(0.34, 0.16, 0.24, M.metalPainted, 16.1, 1.095, -10.95, { lod: 1 });
  for (let i = 0; i < 4; i++) m.box(0.08, 0.02, 0.04, i < 2 ? M.emitGreen : M.emitAmber, 15.98 + (i % 2) * 0.13, 1.13, -10.87 + Math.floor(i / 2) * 0.08, { lod: 2 });
  // portable relay case on the floor beside the console
  m.box(0.5, 0.34, 0.36, M.plasticBlue, 15.76, 0.19, -10.95, { lod: 1, ry: 0.2 });
  m.addCollider(15.76, -10.95, 0.27, 0.2, 0.38, { tag: 'prop' });
  m.box(0.05, 0.05, 0.05, M.emitAmber, 15.62, 0.36, -10.78, { lod: 2 });
  addGlow(m, 15.62, 0.38, -10.78, 0xffae2b, 0.8, 0.28, 1);

  // Cables & trays
  addCableTray(m, 10.5, 18.4, -8.6, 3.78);
  addCableTray(m, 10.5, 18.4, -5.2, 3.78);
  for (const [cx, cz] of [[11.2, -8.6], [13.4, -8.6], [15.8, -8.6], [17.7, -8.6]]) {
    m.box(0.05, 1.7, 0.05, M.rubber, cx, 3.0, cz, { lod: 2, rz: (rng() - 0.5) * 0.2 });
  }
  // Floor cables
  m.box(2.6, 0.025, 0.035, M.rubber, 13.4, 0.06, -7.4, { lod: 2, ry: 0.5 });
  m.box(2.0, 0.025, 0.035, M.rubber, 15.2, 0.06, -6.4, { lod: 2, ry: -0.3 });

  // Signage
  signZ(m, 'archive', 14.75, 3.05, -2.145, 2.15, 0.62, -1, { glow: 0.45 });
  signZ(m, 'exit', 14.85, 2.76, -11.745, 1.0, 0.34, 1, { glow: 0.82 });
  addGlow(m, 15.8, 2.7, -11.55, 0x62ffa6, 1.3, 0.18, 1);
  graffitiX(m, 'stillRecording', 18.845, 3.05, -5.0, 2.7, 0.9, -1, 0.78);
  graffitiX(m, 'thirteen', 10.155, 3.1, -4.4, 1.1, 0.7, 1, 0.72);
  posterZ(m, 'biohazard', 13.0, 2.0, -2.145, 0.58, 0.58, -1, 0.02, { glow: 0.1, lod: 1 });

  // Clutter and blood
  addChair(m, 13.75, -4.25, 0.6, { tipped: true, mat: M.plasticDark });
  m.box(0.55, 0.4, 0.42, M.cardboard, 11.7, 0.2, -4.9, { ry: 0.25, lod: 1 });
  m.addCollider(11.7, -4.9, 0.31, 0.27, 0.42, { tag: 'prop' });
  bloodFloor(m, 14.9, -5.5, 1.45, 0.7, 0.68, 1);
  bloodFloor(m, 13.65, -8.3, 1.05, 1.8, 0.62, 0);
  bloodFloor(m, 15.8, -3.4, 1.0, 2.4, 0.62, 2);
  bloodFloor(m, 16.4, -9.4, 1.1, 0.4, 0.66, 1);
  bloodFloor(m, 12.0, -6.6, 1.2, 0.9, 0.56, 0);
  papers(m, rng, 10.2, 18.2, -11, -3.1, 16, { y: 0.05 });
  floorDebris(m, rng, 13.9, -7.2, 3, 1.5);

  addFixture(m, 'archive_main', 14.8, 3.94, -6.9, { len: 1.35, color: [0.58, 0.82, 1.0], glowScale: 2.8, glowOpacity: 0.24, extra: true });
  addFixture(m, 'archive_dim', 12.6, 3.94, -10.4, { len: 1.0, color: [0.4, 0.56, 0.7], glowScale: 1.7, glowOpacity: 0.1, extra: true });
  registerFakeFlicker(m, 'archive_dim', 'bad', 9.4);
}

export function buildInteriorsNorth(m) {
  buildCorridor(m);
  buildHolding(m);
  buildMorgue(m);
  buildArmory(m);
  buildArchive(m);
}
