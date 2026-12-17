// Rear alley, side alleys, perimeter fences, backdrop skyline and neon signs.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';
import {
  addGlow, colliderRot, signZ, signX, graffitiZ, graffitiX, puddle, papers, floorDebris, glassShards, bloodFloor,
  registerFakeFlicker, addCrate, addCone, addDumpster, addBarrier, addLampPost, addTacticalVan,
  addCar, addBodyBagFloor, addBarrel, addHangingCable,
} from './props_common.js';

// Bright, semi-realistic daytime palette shared by the alley and skyline props.
function streetPalette(m) {
  if (m._streetMatCache) return m._streetMatCache;
  const P = (key, color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.12, ...extra });
  m._streetMatCache = {
    ac: P('ac', 0x9cc7d9, { roughness: 0.5, metalness: 0.35 }),
    gen: P('gen', 0xf2b84b, { roughness: 0.48, metalness: 0.3 }),
    trim: P('trim', 0xf5f7fa, { roughness: 0.5, metalness: 0.2 }),
    vent: P('vent', 0x33475b, { roughness: 0.6, metalness: 0.4 }),
    bag: P('bag', 0x3f5f7a, { roughness: 0.88, metalness: 0.0 }),
    bag2: P('bag2', 0x4f7a5a, { roughness: 0.88, metalness: 0.0 }),
    fence: P('fence', 0x8fb4c9, { roughness: 0.45, metalness: 0.55 }),
    fenceBase: P('fenceBase', 0xd8d2c4, { roughness: 0.9, metalness: 0.02 }),
    post: P('post', 0x3f566e, { roughness: 0.5, metalness: 0.5 }),
    gold: P('gold', 0xffc23a, { roughness: 0.4, metalness: 0.45 }),
    pot: P('pot', 0xe07a4a, { roughness: 0.8, metalness: 0.02 }),
    leaf: P('leaf', 0x4fbf5a, { roughness: 0.85, metalness: 0.0 }),
    leaf2: P('leaf2', 0x7bd957, { roughness: 0.85, metalness: 0.0 }),
    trunk: P('trunk', 0x8b5a36, { roughness: 0.9, metalness: 0.0 }),
    awnings: [
      P('awn1', 0xff7a3a, { roughness: 0.62 }), P('awn2', 0x2f9be8, { roughness: 0.62 }),
      P('awn3', 0xffc23a, { roughness: 0.62 }), P('awn4', 0x2ec4a6, { roughness: 0.62 }),
    ],
    glass: P('glass', 0x8fd6ff, { roughness: 0.12, metalness: 0.35, emissive: 0x2a7fb0, emissiveIntensity: 0.18 }),
    soil: P('soil', 0x5a3f2a, { roughness: 0.95, metalness: 0.0 }),
    flowerPink: P('flowerPink', 0xff6fa8, { roughness: 0.7, emissive: 0x3a0c1e, emissiveIntensity: 0.2 }),
    flowerYellow: P('flowerYellow', 0xffd24a, { roughness: 0.7, emissive: 0x3a2a08, emissiveIntensity: 0.2 }),
    flowerWhite: P('flowerWhite', 0xfff6e6, { roughness: 0.75 }),
    bulbWarm: new THREE.MeshBasicMaterial({ color: 0xffe2a0 }),
    bulbCool: new THREE.MeshBasicMaterial({ color: 0x9fe8ff }),
  };
  return m._streetMatCache;
}

// Striped fabric awning over a side exit. Group origin sits on the wall; local +Z points outward.
function addAwning(m, x, y, z, ry, w, depth, matA, matB) {
  const C = streetPalette(m);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true, lod: 1 };
  m.box(w, 0.08, depth, matA, 0, 0.22, depth / 2, { ...O, rx: 0.16 });
  const n = Math.max(3, Math.round(w / 0.52));
  const bw = w / n;
  for (let i = 0; i < n; i++) {
    if (i % 2 === 0) m.box(bw, 0.03, depth + 0.02, matB, -w / 2 + bw * (i + 0.5), 0.248, depth / 2, { ...O, rx: 0.16, lod: 2, cast: false });
  }
  // Scalloped valance + slim support arms.
  m.box(w + 0.08, 0.14, 0.055, C.trim, 0, 0.1, depth + 0.02, { parent: g, lod: 1 });
  for (let i = 0; i < n; i++) m.box(bw * 0.82, 0.13, 0.05, i % 2 ? matB : matA, -w / 2 + bw * (i + 0.5), -0.02, depth + 0.02, { parent: g, lod: 2 });
  for (const sx of [-1, 1]) m.box(0.045, 0.045, depth, C.vent, sx * (w / 2 - 0.12), -0.02, depth / 2, { parent: g, lod: 2 });
  return g;
}

// Raised flower box with bright blooms; adds small colliders.
function addFlowerBox(m, x, z, ry = 0, w = 1.5, d = 0.55, seed = 0) {
  const C = streetPalette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true, lod: 1 };
  m.box(w, 0.46, d, C.fenceBase, 0, 0.23, 0, O);
  m.box(w + 0.08, 0.07, d + 0.08, C.gold, 0, 0.47, 0, { ...O, lod: 2 });
  m.box(w - 0.14, 0.05, d - 0.14, C.soil, 0, 0.5, 0, { ...O, lod: 2, cast: false });
  const n = Math.max(2, Math.round(w / 0.52));
  const flowers = [C.flowerPink, C.flowerYellow, C.flowerWhite];
  for (let i = 0; i < n; i++) {
    const fx = -w / 2 + 0.24 + (i / Math.max(1, n - 1)) * (w - 0.48);
    const r = 0.17 + ((i + seed) % 2) * 0.04;
    m.sphere(r, (i + seed) % 2 ? C.leaf : C.leaf2, fx, 0.62 + r * 0.2, (i % 2 ? 0.06 : -0.05), { ...O, sx: 1.1, sy: 0.85, sz: 0.95, ws: 9, hs: 6, lod: 1 });
    m.sphere(0.07, flowers[(i + seed) % flowers.length], fx + 0.05, 0.82 + r * 0.25, 0.1, { ...O, lod: 1, cast: false });
  }
  m.addCollider(x, z, w / 2, d / 2, 0.55, { tag: 'prop' });
  return g;
}

// Sagging string lights across an alley; visual only.
function addStringLights(m, x1, y1, z1, x2, y2, z2, sag = 0.8, count = 8) {
  const C = streetPalette(m);
  addHangingCable(m, x1, y1, z1, x2, y2, z2, sag, 6, C.vent);
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / (count + 1);
    const bx = x1 + (x2 - x1) * t;
    const bz = z1 + (z2 - z1) * t;
    const by = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * sag - 0.06;
    m.sphere(0.06, i % 2 ? C.bulbCool : C.bulbWarm, bx, by, bz, { lod: 1, cast: false });
    if (i % 2 === 0) addGlow(m, bx, by, bz, i % 4 === 0 ? 0xffd27a : 0x9fe8ff, 0.9, 0.22, 1);
  }
}

// Small potted street tree for alley corners (non-blocking, with a small collider).
function addTree(m, x, z, s = 1) {
  const C = streetPalette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  m.cyl(0.42 * s, 0.34 * s, 0.55 * s, 10, C.pot, 0, 0.275 * s, 0, { ...O, lod: 1 });
  m.cyl(0.3 * s, 0.3 * s, 0.08 * s, 10, C.trim, 0, 0.56 * s, 0, { ...O, lod: 2 });
  m.cyl(0.1 * s, 0.14 * s, 1.5 * s, 8, C.trunk, 0, 1.25 * s, 0, { ...O, lod: 1 });
  m.sphere(0.72 * s, C.leaf, 0, 2.25 * s, 0, { ...O, sx: 1.0, sy: 0.9, sz: 1.0, lod: 1 });
  m.sphere(0.5 * s, C.leaf2, 0.35 * s, 2.55 * s, 0.15 * s, { ...O, lod: 1 });
  m.sphere(0.45 * s, C.leaf, -0.38 * s, 2.45 * s, -0.2 * s, { ...O, lod: 1 });
  m.sphere(0.4 * s, C.leaf2, 0.05 * s, 2.85 * s, -0.1 * s, { ...O, lod: 2 });
  m.addCollider(x, z, 0.42 * s, 0.42 * s, 1.6 * s, { tag: 'prop' });
}

// ---- Alley detail helpers ---------------------------------------------------
function addSecurityBarsZ(m, x, y, zFace, nz, w, h) {
  const z = zFace + nz * 0.2;
  m.box(w + 0.18, 0.06, 0.06, m.M.metalBlack, x, y + h / 2, z, { lod: 2 });
  m.box(w + 0.18, 0.06, 0.06, m.M.metalBlack, x, y - h / 2, z, { lod: 2 });
  for (let i = -2; i <= 2; i++) m.box(0.045, h, 0.045, m.M.metalBlack, x + i * (w / 5), y, z, { lod: 2 });
  for (const sx of [-1, 1]) m.box(0.07, h + 0.12, 0.07, m.M.metalBlack, x + sx * (w / 2 + 0.09), y, z, { lod: 2 });
}
function addSecurityBarsX(m, xFace, z, y, nx, w, h) {
  const x = xFace + nx * 0.2;
  m.box(0.06, 0.06, w + 0.18, m.M.metalBlack, x, y + h / 2, z, { lod: 2 });
  m.box(0.06, 0.06, w + 0.18, m.M.metalBlack, x, y - h / 2, z, { lod: 2 });
  for (let i = -2; i <= 2; i++) m.box(0.045, h, 0.045, m.M.metalBlack, x, y, z + i * (w / 5), { lod: 2 });
  for (const sz of [-1, 1]) m.box(0.07, h + 0.12, 0.07, m.M.metalBlack, x, y, z + sz * (w / 2 + 0.09), { lod: 2 });
}
function addWallVentZ(m, x, y, zFace, nz, w = 0.85, h = 0.55) {
  const z = zFace + nz * 0.08;
  m.box(w, h, 0.06, m.M.metal, x, y, z, { lod: 1 });
  for (const sy of [-1, 1]) m.box(w + 0.1, 0.07, 0.09, m.M.metalBlack, x, y + sy * h / 2, z + nz * 0.01, { lod: 2 });
  for (let i = 0; i < 4; i++) m.box(w - 0.1, 0.045, 0.03, m.M.metalBlack, x, y - h * 0.3 + i * h * 0.2, z + nz * 0.045, { lod: 2 });
}
function addWallVentX(m, xFace, z, y, nx, w = 0.85, h = 0.55) {
  const x = xFace + nx * 0.08;
  m.box(0.06, h, w, m.M.metal, x, y, z, { lod: 1 });
  for (const sy of [-1, 1]) m.box(0.09, 0.07, w + 0.1, m.M.metalBlack, x + nx * 0.01, y + sy * h / 2, z, { lod: 2 });
  for (let i = 0; i < 4; i++) m.box(0.03, 0.045, w - 0.1, m.M.metalBlack, x + nx * 0.045, y - h * 0.3 + i * h * 0.2, z, { lod: 2 });
}
function addUtilityBoxZ(m, x, y, zFace, nz) {
  const z = zFace + nz * 0.11;
  m.box(0.42, 0.56, 0.18, m.M.metalPainted, x, y, z, { lod: 1, cast: true });
  m.box(0.46, 0.06, 0.2, m.M.metal, x, y + 0.29, z, { lod: 2 });
  m.box(0.28, 0.2, 0.02, m.M.metalBlack, x, y + 0.07, z + nz * 0.1, { lod: 2 });
  m.cyl(0.08, 0.08, 0.025, 12, m.M.metal, x - 0.09, y - 0.08, z + nz * 0.1, { rx: Math.PI / 2, lod: 2 });
  m.box(0.05, 1.25, 0.05, m.M.metal, x + 0.12, y + 0.9, z, { lod: 2 });
}
function addUtilityBoxX(m, xFace, z, y, nx) {
  const x = xFace + nx * 0.11;
  m.box(0.18, 0.56, 0.42, m.M.metalPainted, x, y, z, { lod: 1, cast: true });
  m.box(0.2, 0.06, 0.46, m.M.metal, x, y + 0.29, z, { lod: 2 });
  m.box(0.02, 0.2, 0.28, m.M.metalBlack, x + nx * 0.1, y + 0.07, z, { lod: 2 });
  m.cyl(0.08, 0.08, 0.025, 12, m.M.metal, x + nx * 0.1, y - 0.08, z - 0.09, { rz: Math.PI / 2, lod: 2 });
  m.box(0.05, 1.25, 0.05, m.M.metal, x, y + 0.9, z + 0.12, { lod: 2 });
}
function addWallLadderZ(m, x, zFace, nz, yTop = 4.5, yBottom = 1.25) {
  const z = zFace + nz * 0.3;
  for (const sx of [-0.28, 0.28]) m.box(0.055, yTop - yBottom, 0.055, m.M.metalBlack, x + sx, (yTop + yBottom) / 2, z, { lod: 1, cast: true });
  const rungs = Math.max(4, Math.floor((yTop - yBottom) / 0.36));
  for (let i = 0; i < rungs; i++) m.box(0.62, 0.04, 0.04, m.M.metal, x, yBottom + 0.14 + i * 0.36, z, { lod: 2 });
  for (const by of [yTop - 0.15, yBottom + 0.2]) for (const sx of [-0.28, 0.28]) m.box(0.06, 0.06, 0.26, m.M.metalBlack, x + sx, by, zFace + nz * 0.15, { lod: 2 });
}
function addWallLadderX(m, xFace, z, nx, yTop = 4.5, yBottom = 1.25) {
  const x = xFace + nx * 0.3;
  for (const sz of [-0.28, 0.28]) m.box(0.055, yTop - yBottom, 0.055, m.M.metalBlack, x, (yTop + yBottom) / 2, z + sz, { lod: 1, cast: true });
  const rungs = Math.max(4, Math.floor((yTop - yBottom) / 0.36));
  for (let i = 0; i < rungs; i++) m.box(0.04, 0.04, 0.62, m.M.metal, x, yBottom + 0.14 + i * 0.36, z, { lod: 2 });
  for (const by of [yTop - 0.15, yBottom + 0.2]) for (const sz of [-0.28, 0.28]) m.box(0.26, 0.06, 0.06, m.M.metalBlack, xFace + nx * 0.15, by, z + sz, { lod: 2 });
}
function addBollard(m, x, z, mat) {
  const body = mat || m.M.metalPainted;
  m.cyl(0.09, 0.11, 0.9, 10, body, x, 0.45, z, { cast: true, lod: 1 });
  m.cyl(0.11, 0.11, 0.1, 10, m.M.hazardYellow, x, 0.84, z, { lod: 2 });
  m.sphere(0.095, body, x, 0.93, z, { ws: 10, hs: 6, lod: 2 });
  m.addCollider(x, z, 0.12, 0.12, 0.98, { tag: 'post' });
}
function addPallet(m, x, z, ry = 0, y = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
  for (const dz of [-0.46, 0, 0.46]) m.box(1.22, 0.08, 0.1, m.M.woodDark, 0, 0.04, dz, { parent: g, lod: 2 });
  for (let i = 0; i < 5; i++) m.box(0.2, 0.035, 1.1, m.M.wood, -0.5 + i * 0.25, 0.1, 0, { parent: g, lod: 2 });
  return g;
}
function addStreetSign(m, x, z, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  m.cyl(0.045, 0.055, 2.9, 8, m.M.metal, 0, 1.45, 0, { parent: g, cast: true, lod: 1 });
  m.box(0.98, 0.18, 0.035, m.M.plasticBlue, 0.4, 2.72, 0, { parent: g, lod: 1 });
  m.box(0.84, 0.15, 0.04, m.M.plasticWhite, 0.32, 2.48, 0.01, { parent: g, lod: 2 });
  m.box(0.36, 0.04, 0.05, m.M.paper, 0.55, 2.72, 0.02, { parent: g, lod: 2 });
  m.box(0.34, 0.035, 0.05, m.M.plasticDark, 0.45, 2.48, 0.02, { parent: g, lod: 2 });
  m.addCollider(x, z, 0.1, 0.1, 2.6, { tag: 'post' });
}

// ============================================================================
// REAR ALLEY
// ============================================================================
export function buildRearAlley(m) {
  const M = m.M, C = streetPalette(m), rng = mulberry32(401);
  // Puddles
  for (const [px, pz, pw, pd, pr] of [[7.2, -19.8, 4.2, 2.0, 0.2], [-5.6, -14.8, 2.9, 1.4, 0.5], [18.6, -16.4, 3.0, 1.5, 0.15], [-19.0, -20.8, 3.2, 1.6, 0.4], [2.2, -20.8, 2.4, 1.2, 0.8]]) {
    puddle(m, px, pz, pw, pd, pr);
  }
  // Transport van along the rear of the precinct
  addTacticalVan(m, { x: -13.0, z: -18.6, ry: Math.PI / 2 - 0.04, short: true, bodyMat: M.metalPainted, dimBar: true });
  // Abandoned car
  addCar(m, { x: 1.5, z: -15.7, ry: 0.12, mat: M.plasticBlue, headlightsOff: true });
  // Dumpsters
  addDumpster(m, 11.8, -15.7, 0.12, {});
  addDumpster(m, 22.6, -14.8, Math.PI / 2, { lidMat: M.metalBlack });
  // Barriers
  addBarrier(m, -4.2, -17.4, 0.12);
  addBarrier(m, 7.6, -17.6, 0.08);
  addBarrier(m, -21.5, -15.4, 1.5);
  addBarrier(m, 9.5, -21.2, 0.0);
  addBarrier(m, 22.8, -21.3, 0.12);
  addBarrier(m, -2.5, -21.4, 1.52);
  // Crates at Bravo staging
  addCrate(m, 18.4, -14.6, 0.26, { w: 1.0, h: 0.8, d: 0.8, lod: 1 });
  addCrate(m, 18.45, -14.55, 0.4, { w: 0.72, h: 0.5, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, 14.2, -19.3, -0.1, { w: 0.84, h: 0.56, d: 0.6, mat: M.metalPainted, lod: 1 });
  m.box(0.55, 0.03, 0.38, M.hazardYellow, 14.2, 0.575, -19.3, { ry: -0.1, lod: 2 });
  m.pickupSpawns.push({ x: 14.2, z: -19.3, y: 1.1, type: 'ammo' });
  // Bravo chem lights
  for (const [gx, gz] of [[13.1, -19.9], [15.2, -18.7], [20.9, -19.5], [22.0, -16.2]]) {
    m.box(0.05, 0.045, 0.16, new THREE.MeshBasicMaterial({ color: 0xff3524 }), gx, 0.06, gz, { lod: 2, ry: rng() * 3 });
    addGlow(m, gx, 0.12, gz, 0xff2a18, 0.95, 0.32, 1);
  }

  // Rear wall mechanical units, generator, conduits
  const wallUnit = (x, w, h, d, mat, kind = 'ac') => {
    const z = -12.25 - d / 2;
    m.box(w, h, d, mat, x, 0.2 + h / 2, z, { tile: 1.3, cast: true, receive: true });
    m.box(w + 0.12, 0.12, d + 0.12, C.vent, x, 0.2 + h + 0.04, z, { lod: 1 });
    m.box(w + 0.16, 0.07, d + 0.16, C.trim, x, 0.2 + h + 0.12, z, { lod: 1 });
    m.box(w - 0.2, 0.16, 0.06, C.vent, x, 0.3, z - d / 2 - 0.02, { lod: 1 });
    const fz = z - d / 2 - 0.02;
    if (kind === 'ac') {
      m.cyl(0.42, 0.42, 0.05, 16, C.vent, x - w * 0.16, 0.2 + h * 0.56, fz, { rx: Math.PI / 2, lod: 1 });
      m.box(0.78, 0.035, 0.035, C.trim, x - w * 0.16, 0.2 + h * 0.56, fz - 0.04, { lod: 2, rz: 0.5 });
      m.box(0.78, 0.035, 0.035, C.trim, x - w * 0.16, 0.2 + h * 0.56, fz - 0.04, { lod: 2, rz: -1.0 });
      m.box(w * 0.24, h * 0.22, 0.03, C.vent, x + w * 0.27, 0.2 + h * 0.66, fz, { lod: 2 });
      m.box(w * 0.24, h * 0.08, 0.035, C.gold, x + w * 0.27, 0.2 + h * 0.84, fz - 0.005, { lod: 2 });
      m.box(0.07, 0.03, 0.02, M.emitGreen, x + w * 0.27, 0.2 + h * 0.4, fz - 0.01, { lod: 2 });
    } else {
      // generator: vents, warning plate, status lights
      for (let i = 0; i < 4; i++) m.box(w * 0.45, 0.05, 0.025, C.vent, x + w * 0.18, 0.5 + i * 0.15, fz, { lod: 2 });
      m.box(0.3, 0.22, 0.03, C.gold, x - w * 0.26, 0.2 + h * 0.55, fz, { lod: 1 });
      const gmat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.2) });
      m.box(0.07, 0.07, 0.025, gmat, x - w * 0.26, 0.2 + h * 0.72, fz - 0.01, { lod: 1 });
      m.box(0.07, 0.07, 0.025, new THREE.MeshBasicMaterial({ color: 0x39ff88 }), x - w * 0.17, 0.2 + h * 0.72, fz - 0.01, { lod: 1 });
      const gl = addGlow(m, x - w * 0.24, 0.2 + h * 0.7, fz - 0.3, 0xffa63a, 1.7, 0.26, 1);
      m.fakeFlickers.push({ mat: gmat, color: gmat.color.clone(), glows: [gl], type: 'soft', seed: 8.6 });
    }
    m.addCollider(x, z, w / 2, d / 2, h + 0.2, { tag: 'prop' });
  };
  wallUnit(-8.4, 2.2, 1.5, 0.95, C.ac, 'ac');
  wallUnit(2.45, 1.9, 1.4, 0.9, C.ac, 'ac');
  wallUnit(8.2, 2.1, 1.55, 1.0, C.gen, 'gen');
  wallUnit(11.65, 1.9, 1.35, 0.9, C.ac, 'ac');
  wallUnit(17.6, 1.8, 1.45, 0.9, C.ac, 'ac');
  // Conduits and pipes on the wall
  for (const px of [-7.0, -5.2, 4.9, 6.5, 10.3, 12.9, 13.6, 16.3, 18.9]) {
    m.cyl(0.035, 0.035, 6.3, 6, M.metal, px, 3.25, -12.3, { lod: 2 });
  }
  for (const py of [2.5, 4.8]) m.box(37.2, 0.07, 0.07, M.metalBlack, 0, py, -12.32, { lod: 2 });
  // Barred ground windows, wall vents, meters and a fire ladder add layered facade detail.
  addSecurityBarsZ(m, -11.6, 1.95, -12.25, -1, 1.4, 1.55);
  addSecurityBarsZ(m, -1.4, 1.95, -12.25, -1, 1.4, 1.55);
  addWallVentZ(m, -13.8, 3.62, -12.25, -1, 0.95, 0.58);
  addWallVentZ(m, 4.4, 3.62, -12.25, -1, 0.95, 0.58);
  addWallVentZ(m, 13.2, 3.62, -12.25, -1, 0.95, 0.58);
  addUtilityBoxZ(m, 0.2, 1.52, -12.25, -1);
  addUtilityBoxZ(m, -13.6, 1.52, -12.25, -1);
  addWallLadderZ(m, -15.8, -12.25, -1, 4.35, 1.25);
  addBollard(m, -2.75, -13.0);
  addBollard(m, -5.05, -13.0);
  addBollard(m, 4.65, -13.0);
  addBollard(m, 6.55, -13.0);
  addPallet(m, 12.4, -20.6, 0.12, 0);
  addPallet(m, 12.45, -20.55, -0.08, 0.14);
  m.addCollider(12.4, -20.55, 0.64, 0.58, 0.28, { tag: 'prop' });
  addStreetSign(m, 24.4, -12.9, 0);
  // Graffiti
  graffitiZ(m, 'noOneLeaves', -5.9, 2.25, -12.26, 2.55, 0.8, -1, 0.78);
  graffitiZ(m, 'theyHear', -1.0, 3.25, -12.26, 2.4, 0.75, -1, 0.74);
  // Street lamp + burning barrel + signs
  addLampPost(m, 16.2, -18.0, Math.PI + 0.15, { lit: true, height: 5.3, color: 0xb98c52, glowColor: 0xffb870 });
  addLampPost(m, -22.0, -13.8, 0.2, { lit: false, height: 5.2, color: 0x635238, glowColor: 0xffb870, flicker: 'bad' });
  addBarrel(m, -5.8, -22.0, { fire: true, mat: M.metalPainted });
  // Dumpster body bags and debris
  addBodyBagFloor(m, 13.6, -14.3, 0.35);
  addBodyBagFloor(m, -7.4, -20.9, -0.6);
  addCone(m, 12.9, -13.4, { ry: 0.3 });
  addCone(m, 13.5, -13.2, { ry: 1.0, tipped: true });
  addCone(m, -9.2, -17.0, { ry: 0.4 });
  // Trash bags near dumpsters
  for (const [bx, bz, s] of [[10.4, -15.2, 0.33], [13.0, -16.3, 0.3], [23.5, -13.5, 0.34], [24.0, -15.9, 0.28]]) {
    m.sphere(s, C.bag, bx, s * 0.75, bz, { sx: 1.15, sy: 0.8, sz: 1.0, lod: 1, cast: true });
  }
  addTree(m, -17.4, -21.6, 1.0);
  addTree(m, 25.0, -21.5, 0.95);
  // Blood trails from the back doors
  bloodFloor(m, -3.9, -13.3, 1.0, 0.2, 0.68, 0, 0.04);
  bloodFloor(m, -4.8, -14.7, 0.9, 1.4, 0.6, 2, 0.04);
  bloodFloor(m, 5.6, -13.5, 1.05, 0.3, 0.72, 1, 0.04);
  bloodFloor(m, 5.2, -15.1, 1.2, 0.8, 0.66, 0, 0.04);
  bloodFloor(m, 6.2, -17.0, 0.95, 1.6, 0.62, 2, 0.04);
  bloodFloor(m, 13.3, -14.6, 1.7, 0.6, 0.72, 1, 0.04);
  bloodFloor(m, 14.4, -13.2, 0.9, 1.8, 0.58, 2, 0.04);
  papers(m, rng, -20, 24, -22, -13.2, 20, { y: 0.04 });
  floorDebris(m, rng, 5.8, -15.4, 4, 2.0);
  glassShards(m, rng, 0.8, -14.2, 5, 1.6);
  // Striped awnings over the rear exits, flower boxes and festoon lights.
  addAwning(m, -3.9, 3.2, -12.27, Math.PI, 2.2, 0.85, C.awnings[1], C.awnings[3]);
  addAwning(m, 5.6, 3.2, -12.27, Math.PI, 2.0, 0.8, C.awnings[3], C.awnings[2]);
  addAwning(m, 14.85, 3.2, -12.27, Math.PI, 2.0, 0.8, C.awnings[0], C.awnings[1]);
  addFlowerBox(m, -11.4, -12.95, 0, 1.6, 0.55, 1);
  addFlowerBox(m, 19.4, -12.95, 0, 1.5, 0.55, 2);
  addStringLights(m, -19.0, 4.9, -16.2, 19.0, 5.0, -16.2, 1.05, 11);
}

// ============================================================================
// WEST ALLEY
// ============================================================================
export function buildWestAlley(m) {
  const M = m.M, C = streetPalette(m), rng = mulberry32(411);
  for (const [px, pz, pw, pd, pr] of [[-22.8, -5.2, 2.8, 1.5, 0.2], [-24.8, -0.2, 3.2, 1.8, 0.8], [-21.6, 6.8, 2.3, 1.2, 0.5], [-25.6, 9.4, 2.4, 1.1, 0.2]]) puddle(m, px, pz, pw, pd, pr);
  addDumpster(m, -23.0, 2.4, Math.PI / 2 + 0.06, {});
  addCrate(m, -21.6, -5.4, 0.2, { w: 0.9, h: 0.75, d: 0.8, lod: 1 });
  addCrate(m, -21.58, -5.38, 0.42, { w: 0.62, h: 0.48, d: 0.58, y: 0.75, collide: false, lod: 1 });
  addCrate(m, -25.8, -7.6, -0.2, { w: 1.0, h: 0.85, d: 0.9, lod: 1 });
  addCrate(m, -25.76, -7.55, -0.05, { w: 0.7, h: 0.5, d: 0.6, y: 0.85, collide: false, mat: M.cardboard, lod: 1 });
  addBarrier(m, -22.4, -1.8, 0.1);
  addBarrier(m, -25.2, 5.8, 1.52);
  addLampPost(m, -26.8, -5.2, 0.1, { lit: false, height: 5.3, color: 0x67553a, glowColor: 0xffb870, flicker: 'bad' });
  // AC units on the west facade (normal -X)
  const wallUnitX = (xFace, z, w, h, d, nx) => {
    const x = xFace + nx * (d / 2 + 0.02);
    m.box(d, h, w, C.ac, x, 0.2 + h / 2, z, { tile: 1.3, cast: true, receive: true });
    m.box(d + 0.1, 0.11, w + 0.12, C.vent, x, 0.2 + h + 0.04, z, { lod: 1 });
    m.box(d + 0.14, 0.07, w + 0.16, C.trim, x, 0.2 + h + 0.12, z, { lod: 1 });
    const fx = x + nx * (d / 2 + 0.025);
    m.cyl(0.4, 0.4, 0.05, 16, C.vent, fx, 0.2 + h * 0.56, z - w * 0.16, { rz: Math.PI / 2, lod: 1 });
    m.box(0.035, 0.035, 0.74, C.trim, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: 0.5 });
    m.box(0.035, 0.035, 0.74, C.trim, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: -1.0 });
    m.box(0.035, h * 0.1, w * 0.34, C.gold, fx + nx * 0.01, 0.2 + h * 0.84, z + w * 0.24, { lod: 2 });
    m.addCollider(x, z, d / 2, w / 2, h + 0.2, { tag: 'prop' });
  };
  wallUnitX(-19.25, -8.2, 1.9, 1.4, 0.7, -1);
  wallUnitX(-19.25, -1.2, 2.2, 1.5, 0.75, -1);
  wallUnitX(-19.25, 8.0, 1.6, 1.3, 0.65, -1);
  // Wall ladder
  for (const dz of [-0.28, 0.28]) m.box(0.05, 5.4, 0.05, M.metalBlack, -19.31, 3.45, -5.1 + dz, { lod: 1 });
  for (let i = 0; i < 10; i++) m.box(0.045, 0.04, 0.56, M.metal, -19.31, 0.9 + i * 0.54, -5.1, { lod: 2 });
  // Utility pole + wires
  m.cyl(0.09, 0.12, 6.2, 8, M.woodDark, -27.95, 3.1, -2.6, { lod: 1 });
  m.box(1.5, 0.08, 0.08, M.woodDark, -27.95, 5.7, -2.6, { lod: 1 });
  m.box(0.08, 0.1, 0.2, M.metalWhite, -27.5, 5.85, -2.6, { lod: 2 });
  m.box(0.08, 0.1, 0.2, M.metalWhite, -28.35, 5.85, -2.6, { lod: 2 });
  addHangingCable(m, -19.3, 5.7, -2.8, -27.95, 5.85, -2.6, 0.7, 6, M.rubber);
  addHangingCable(m, -19.3, 5.85, 2.4, -27.95, 5.85, -2.6, 0.95, 8, M.rubber);
  addHangingCable(m, -19.3, 5.6, 8.5, -27.95, 5.7, -2.6, 1.1, 9, M.rubber);
  // Barred windows, vents, meters, fire ladder, bollards and pallets.
  addSecurityBarsX(m, -19.25, -3.6, 1.95, -1, 1.5, 1.55);
  addSecurityBarsX(m, -19.25, 0.8, 1.95, -1, 1.5, 1.55);
  addWallVentX(m, -19.25, -6.3, 3.62, -1, 0.92, 0.58);
  addWallVentX(m, -19.25, 2.9, 3.62, -1, 0.92, 0.58);
  addWallVentX(m, -19.25, 6.6, 3.62, -1, 0.92, 0.58);
  addUtilityBoxX(m, -19.25, -6.4, 1.52, -1);
  addUtilityBoxX(m, -19.25, 6.6, 1.52, -1);
  addWallLadderX(m, -19.25, 3.6, -1, 4.35, 1.25);
  addBollard(m, -19.65, 4.05);
  addBollard(m, -19.65, 6.0);
  addPallet(m, -24.25, -4.55, 0.25, 0);
  addPallet(m, -24.3, -4.5, 0.1, 0.14);
  m.addCollider(-24.27, -4.52, 0.66, 0.56, 0.28, { tag: 'prop' });
  // Trash bags, cones, body bag
  m.sphere(0.34, C.bag, -21.8, 0.27, 3.8, { sx: 1.1, sy: 0.8, sz: 1.0, lod: 1, cast: true });
  m.sphere(0.28, C.bag2, -21.6, 0.22, 4.5, { lod: 2, cast: true });
  addTree(m, -26.5, 9.7, 0.95);
  addTree(m, -26.4, -10.8, 0.9);
  addBodyBagFloor(m, -20.4, -9.6, 0.55);
  addCone(m, -23.9, 7.15, { ry: 0.4 });
  addCone(m, -24.4, 6.8, { ry: 0.9, tipped: true });
  // Blood from the side exit toward the dumpster
  bloodFloor(m, -19.6, 5.05, 0.95, 0.2, 0.68, 1, 0.04);
  bloodFloor(m, -20.7, 4.5, 1.05, 1.2, 0.64, 0, 0.04);
  bloodFloor(m, -21.8, 3.7, 1.25, 0.6, 0.68, 2, 0.04);
  bloodFloor(m, -21.9, -9.3, 1.5, 0.4, 0.62, 0, 0.04);
  // Med pickup
  m.box(0.32, 0.24, 0.24, M.metalWhite, -19.66, 0.85, -3.9, { lod: 1 });
  m.box(0.02, 0.12, 0.045, M.plasticRed, -19.48, 0.85, -3.9, { lod: 2 });
  m.box(0.02, 0.045, 0.12, M.plasticRed, -19.48, 0.85, -3.9, { lod: 2 });
  m.pickupSpawns.push({ x: -19.95, z: -3.9, y: 0.95, type: 'med' });
  papers(m, rng, -27, -20, -11.5, 10, 12, { y: 0.04 });
  glassShards(m, rng, -20.2, 6.4, 5, 1.6);
  // Colourful side-exit awning, flower boxes and festoon lights.
  addAwning(m, -19.27, 3.2, 4.75, -Math.PI / 2, 2.1, 0.8, C.awnings[2], C.awnings[1]);
  addFlowerBox(m, -19.95, -4.6, Math.PI / 2, 1.5, 0.55, 2);
  addFlowerBox(m, -20.0, 6.4, Math.PI / 2, 1.4, 0.55, 0);
  addStringLights(m, -27.8, 4.9, -6.2, -19.3, 5.0, -6.4, 0.72, 6);
}

// ============================================================================
// EAST ALLEY
// ============================================================================
export function buildEastAlley(m) {
  const M = m.M, C = streetPalette(m), rng = mulberry32(421);
  for (const [px, pz, pw, pd, pr] of [[23.8, -2.2, 3.4, 1.6, 0.2], [24.8, 7.8, 2.6, 1.3, 0.7], [20.6, 2.9, 2.0, 1.1, 0.4], [21.0, -9.9, 2.2, 1.1, 0.1]]) puddle(m, px, pz, pw, pd, pr);
  const carGreen = new THREE.MeshStandardMaterial({ color: 0x2f9e8a, roughness: 0.38, metalness: 0.5 });
  addCar(m, { x: 24.7, z: 2.0, ry: Math.PI / 2 + 0.04, mat: carGreen, headlightsOff: true });
  addDumpster(m, 21.8, -8.7, Math.PI / 2, {});
  addCrate(m, 25.7, 7.3, 0.2, { w: 1.0, h: 0.8, d: 0.8, lod: 1 });
  addCrate(m, 25.74, 7.35, 0.42, { w: 0.72, h: 0.5, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, 20.6, 5.0, -0.1, { w: 0.9, h: 0.65, d: 0.75, mat: M.cardboard, lod: 1 });
  addBarrier(m, 24.6, -5.2, 1.5);
  addBarrier(m, 21.4, 5.9, 0.1);
  addLampPost(m, 27.05, 6.7, Math.PI - 0.1, { lit: false, height: 5.3, color: 0x695538, glowColor: 0xffb870, flicker: 'bad' });
  // AC units on the east facade (normal +X)
  const unitX = (xFace, z, w, h, d, nx) => {
    const x = xFace + nx * (d / 2 + 0.02);
    m.box(d, h, w, C.ac, x, 0.2 + h / 2, z, { tile: 1.3, cast: true, receive: true });
    m.box(d + 0.1, 0.11, w + 0.12, C.vent, x, 0.2 + h + 0.04, z, { lod: 1 });
    m.box(d + 0.14, 0.07, w + 0.16, C.trim, x, 0.2 + h + 0.12, z, { lod: 1 });
    const fx = x + nx * (d / 2 + 0.025);
    m.cyl(0.4, 0.4, 0.05, 16, C.vent, fx, 0.2 + h * 0.56, z - w * 0.16, { rz: Math.PI / 2, lod: 1 });
    m.box(0.035, 0.035, 0.72, C.trim, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: 0.5 });
    m.box(0.035, 0.035, 0.72, C.trim, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: -1.0 });
    m.box(0.035, h * 0.1, w * 0.34, C.gold, fx + nx * 0.01, 0.2 + h * 0.84, z + w * 0.24, { lod: 2 });
    m.addCollider(x, z, d / 2, w / 2, h + 0.2, { tag: 'prop' });
  };
  unitX(19.25, -11.0, 1.2, 1.2, 0.65, 1);
  unitX(19.25, -6.3, 1.6, 1.4, 0.7, 1);
  unitX(19.25, -1.3, 1.7, 1.45, 0.7, 1);
  unitX(19.25, 9.0, 1.2, 1.2, 0.6, 1);
  // Wall ladder
  for (const dz of [-0.28, 0.28]) m.box(0.05, 5.4, 0.05, M.metalBlack, 19.31, 3.45, 2.1 + dz, { lod: 1 });
  for (let i = 0; i < 10; i++) m.box(0.045, 0.04, 0.56, M.metal, 19.31, 0.9 + i * 0.54, 2.1, { lod: 2 });
  // Utility pole + wires
  m.cyl(0.09, 0.12, 6.2, 8, M.woodDark, 27.95, 3.1, 9.4, { lod: 1 });
  m.box(1.5, 0.08, 0.08, M.woodDark, 27.95, 5.7, 9.4, { lod: 1 });
  addHangingCable(m, 19.3, 5.7, 0.4, 27.95, 5.85, 9.4, 1.0, 8, M.rubber);
  addHangingCable(m, 19.3, 5.85, 5.6, 27.95, 5.85, 9.4, 0.6, 6, M.rubber);
  // Barred windows, vents, meters, fire ladder, bollards, pallets and a street sign.
  addSecurityBarsX(m, 19.25, -4.0, 1.95, 1, 1.5, 1.55);
  addSecurityBarsX(m, 19.25, 1.2, 1.95, 1, 1.5, 1.55);
  addWallVentX(m, 19.25, -8.9, 3.62, 1, 0.92, 0.58);
  addWallVentX(m, 19.25, -3.1, 3.62, 1, 0.92, 0.58);
  addWallVentX(m, 19.25, 4.8, 3.62, 1, 0.92, 0.58);
  addUtilityBoxX(m, 19.25, -9.7, 1.52, 1);
  addUtilityBoxX(m, 19.25, 4.4, 1.52, 1);
  addWallLadderX(m, 19.25, -5.2, 1, 4.35, 1.25);
  addBollard(m, 19.65, 6.7);
  addBollard(m, 19.65, 8.6);
  addPallet(m, 25.6, 5.6, -0.15, 0);
  addPallet(m, 25.65, 5.55, 0.05, 0.14);
  m.addCollider(25.62, 5.58, 0.65, 0.56, 0.28, { tag: 'prop' });
  addStreetSign(m, 25.4, -9.2, Math.PI);
  // Trash bags + body bag + cones
  m.sphere(0.34, C.bag, 22.8, 0.27, -7.9, { sx: 1.1, sy: 0.8, sz: 1.0, lod: 1, cast: true });
  m.sphere(0.27, C.bag2, 22.0, 0.21, -7.2, { lod: 2, cast: true });
  addTree(m, 26.4, -10.8, 0.9);
  addTree(m, 26.2, 9.8, 0.95);
  addBodyBagFloor(m, 23.7, -7.3, 1.05);
  addCone(m, 20.9, -4.9, { ry: 0.4 });
  addCone(m, 21.3, -4.5, { ry: 0.9, tipped: true });
  addCone(m, 22.4, 5.2, { ry: 0.2 });
  // Ammo pickup crate near the AC unit
  addCrate(m, 20.65, -4.1, 0.1, { w: 0.78, h: 0.52, d: 0.56, mat: M.metalPainted, lod: 1 });
  m.pickupSpawns.push({ x: 20.65, z: -4.1, y: 1.05, type: 'ammo' });
  // Blood from evidence exit
  bloodFloor(m, 19.55, 7.65, 0.95, 0.2, 0.68, 1, 0.04);
  bloodFloor(m, 20.9, 7.25, 1.0, 1.4, 0.64, 0, 0.04);
  bloodFloor(m, 22.1, 5.1, 1.15, 0.6, 0.66, 2, 0.04);
  bloodFloor(m, 23.9, -7.2, 1.45, 0.3, 0.66, 1, 0.04);
  papers(m, rng, 19.8, 27, -11.5, 10, 11, { y: 0.04 });
  glassShards(m, rng, 20.0, 6.9, 5, 1.6);
  // Colourful side-exit awning, flower boxes and festoon lights.
  addAwning(m, 19.27, 3.2, 7.3, Math.PI / 2, 2.0, 0.8, C.awnings[0], C.awnings[1]);
  addFlowerBox(m, 19.95, -3.8, Math.PI / 2, 1.5, 0.55, 1);
  addFlowerBox(m, 19.95, 4.2, Math.PI / 2, 1.4, 0.55, 2);
  addStringLights(m, 19.3, 4.9, 3.2, 27.8, 5.0, 3.4, 0.72, 6);
}

// ============================================================================
// PERIMETER FENCE
// ============================================================================
function addFenceSide(m, ax, az, bx, bz, height = 3.05) {
  const C = streetPalette(m);
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  const cx = (ax + bx) / 2, cz = (az + bz) / 2;
  const ry = Math.atan2(-dz, dx);
  // Chain link fabric
  const map = m.T.chainlink.clone();
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(len * 1.25, height * 1.25);
  map.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map, color: 0x9fc0d4, alphaTest: 0.25, side: THREE.DoubleSide });
  m.plane(len, height, mat, cx, 0.4 + height / 2, cz, { ry, lod: 0 });
  // low concrete base + top rail
  const grp = new THREE.Group(); grp.position.set(cx, 0, cz); grp.rotation.y = ry; m.root.add(grp);
  m.box(len, 0.5, 0.2, C.fenceBase, 0, 0.25, 0, { parent: grp, tile: 2.4, receive: true, cast: false });
  m.box(len, 0.06, 0.06, C.gold, 0, 0.4 + height + 0.02, 0, { parent: grp, lod: 1 });
  const nPosts = Math.max(2, Math.round(len / 5.6));
  for (let i = 0; i <= nPosts; i++) {
    const t = i / nPosts;
    const px = ax + dx * t, pz = az + dz * t;
    m.box(0.1, height + 0.36, 0.1, C.post, px, 0.4 + (height + 0.36) / 2 - 0.1, pz, { lod: 1, ry });
    m.box(0.16, 0.1, 0.16, C.gold, px, 0.4 + height + 0.08, pz, { lod: 2 });
  }
}
export function buildPerimeter(m) {
  addFenceSide(m, -28.35, 23.35, 28.35, 23.35);
  addFenceSide(m, 28.35, 23.35, 28.35, -23.35);
  addFenceSide(m, 28.35, -23.35, -28.35, -23.35);
  addFenceSide(m, -28.35, -23.35, -28.35, 23.35);
}

// ============================================================================
// BACKDROP SKYLINE + NEON
// ============================================================================
function neonTexture(text, hex, vertical = false) {
  const len = Math.max(1, text.length);
  const w = vertical ? 256 : 640;
  const h = vertical ? len * 210 + 70 : 240;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${vertical ? 168 : 170}px Impact, "Arial Black", sans-serif`;
  const drawText = () => {
    ctx.shadowColor = hex; ctx.shadowBlur = 38;
    ctx.fillStyle = hex; ctx.fillText(text, w / 2, vertical ? 35 + 105 : h / 2 + 6);
    ctx.shadowBlur = 14; ctx.fillStyle = '#ffffff'; ctx.fillText(text, w / 2, vertical ? 35 + 105 : h / 2 + 6);
  };
  if (vertical) {
    for (let i = 0; i < len; i++) {
      const ch = text[i];
      const cy = 35 + i * 210 + 105;
      ctx.shadowColor = hex; ctx.shadowBlur = 36; ctx.fillStyle = hex; ctx.fillText(ch, w / 2, cy);
      ctx.shadowBlur = 12; ctx.fillStyle = '#ffffff'; ctx.fillText(ch, w / 2, cy);
    }
  } else {
    ctx.shadowColor = hex; ctx.shadowBlur = 36; ctx.fillStyle = hex; ctx.fillText(text, w / 2, h / 2 + 6);
    ctx.shadowBlur = 12; ctx.fillStyle = '#ffffff'; ctx.fillText(text, w / 2, h / 2 + 6);
  }
  // tube outline pass
  ctx.shadowBlur = 10; ctx.lineWidth = 4; ctx.strokeStyle = hex; if (!vertical) ctx.strokeText(text, w / 2, h / 2 + 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return { tex: t, ratio: w / h };
}

export function buildBackdrop(m) {
  const C = streetPalette(m);
  const rng = mulberry32(431);
  // Bright, colourful daytime skyline materials.
  const matA = new THREE.MeshStandardMaterial({ map: m.T.brick, color: 0xd98a6a, roughness: 0.88, metalness: 0.02 });
  const matB = new THREE.MeshStandardMaterial({ map: m.T.concrete, color: 0xf0e6d2, roughness: 0.86, metalness: 0.02 });
  const matC = new THREE.MeshStandardMaterial({ map: m.T.concreteDark, color: 0x7f9bb5, roughness: 0.84, metalness: 0.04 });
  const matD = new THREE.MeshStandardMaterial({ map: m.T.brick, color: 0xe6a15a, roughness: 0.88, metalness: 0.02 });
  const mats = [matA, matB, matC, matD];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x51657d, roughness: 0.85, metalness: 0.05 });
  const windowData = { glass: [], warm: [], cool: [], red: [] };
  const dummy = new THREE.Object3D();
  const addWin = (x, y, z, ry, ww, hh, type) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(ww, hh, 1);
    dummy.updateMatrix();
    windowData[type].push(dummy.matrix.clone());
  };
  const addTower = (face, front, along, width, height, depth, mi, litProb = 0.24) => {
    let x, z, boxW, boxD, frontCoord, ry, alongAxis;
    if (face === '-z') { x = along; z = front + depth / 2; boxW = width; boxD = depth; frontCoord = front; ry = Math.PI; alongAxis = 'x'; }
    else if (face === '+z') { x = along; z = front - depth / 2; boxW = width; boxD = depth; frontCoord = front; ry = 0; alongAxis = 'x'; }
    else if (face === '-x') { x = front + depth / 2; z = along; boxW = depth; boxD = width; frontCoord = front; ry = -Math.PI / 2; alongAxis = 'z'; }
    else { x = front - depth / 2; z = along; boxW = depth; boxD = width; frontCoord = front; ry = Math.PI / 2; alongAxis = 'z'; }
    m.box(boxW, height, boxD, mats[mi % mats.length], x, height / 2, z, { tile: 3.0, cast: true, receive: true });
    // parapet + bright cornice trim
    m.box(boxW + 0.35, 0.55, boxD + 0.35, matC, x, height + 0.25, z, { tile: 2.5, lod: 1, cast: true });
    m.box(boxW + 0.5, 0.16, boxD + 0.5, C.trim, x, height + 0.58, z, { lod: 1 });
    // Floor ledges and corner pilasters break up the flat tower faces.
    for (let by = 5.6; by < height - 1.2; by += 4.9) m.box(boxW + 0.2, 0.18, boxD + 0.2, C.trim, x, by, z, { lod: 1 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(0.34, height - 0.9, 0.34, matC, x + sx * (boxW / 2 - 0.05), (height - 0.9) / 2, z + sz * (boxD / 2 - 0.05), { lod: 1 });
    // Colourful ground-floor band + striped awning on the street face.
    const accent = C.awnings[mi % C.awnings.length];
    m.box(boxW + 0.08, 0.34, boxD + 0.08, accent, x, 2.72, z, { lod: 1 });
    const aw = Math.min(width * 0.62, 6.2), out = 0.9;
    if (face === '-z') {
      m.box(aw, 0.3, out, accent, x, 3.12, frontCoord - out / 2, { cast: true, receive: true, lod: 1 });
      m.box(aw, 0.08, out + 0.04, C.trim, x, 3.31, frontCoord - out / 2, { lod: 2 });
    } else if (face === '+z') {
      m.box(aw, 0.3, out, accent, x, 3.12, frontCoord + out / 2, { cast: true, receive: true, lod: 1 });
      m.box(aw, 0.08, out + 0.04, C.trim, x, 3.31, frontCoord + out / 2, { lod: 2 });
    } else if (face === '-x') {
      m.box(out, 0.3, aw, accent, frontCoord - out / 2, 3.12, z, { cast: true, receive: true, lod: 1 });
      m.box(out + 0.04, 0.08, aw, C.trim, frontCoord - out / 2, 3.31, z, { lod: 2 });
    } else {
      m.box(out, 0.3, aw, accent, frontCoord + out / 2, 3.12, z, { cast: true, receive: true, lod: 1 });
      m.box(out + 0.04, 0.08, aw, C.trim, frontCoord + out / 2, 3.31, z, { lod: 2 });
    }
    // Ground-floor shopfront glazing under the awning.
    const shopCols = Math.max(2, Math.floor((width - 1.6) / 3.1));
    for (let cIdx = 0; cIdx < shopCols; cIdx++) {
      const a = -((shopCols - 1) / 2) * 3.1 + cIdx * 3.1;
      if (alongAxis === 'x') addWin(x + a, 1.55, frontCoord + (face === '-z' ? -0.035 : 0.035), ry, 2.2, 1.8, 'glass');
      else addWin(frontCoord + (face === '-x' ? -0.035 : 0.035), 1.55, z + a, ry, 2.2, 1.8, 'glass');
    }
    // window grid: every window is visible as sky-blue glass; a few are lit.
    const cols = Math.max(2, Math.floor((width - 1.8) / 2.3));
    const rows = Math.max(2, Math.floor((height - 4.5) / 2.9));
    for (let r = 0; r < rows; r++) {
      const y = 4.2 + r * 2.9;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const a = -((cols - 1) / 2) * 2.3 + cIdx * 2.3;
        const q = rng();
        const type = q < litProb * 0.5 ? 'warm' : q < litProb * 0.8 ? 'cool' : q < litProb ? 'red' : 'glass';
        const ww = 1.05 + rng() * 0.25, hh = 1.35 + rng() * 0.3;
        if (alongAxis === 'x') addWin(x + a, y, frontCoord + (face === '-z' ? -0.04 : 0.04), ry, ww, hh, type);
        else addWin(frontCoord + (face === '-x' ? -0.04 : 0.04), y, z + a, ry, ww, hh, type);
      }
    }
    return { x, z, height, frontCoord, face, boxW, boxD, width };
  };
  // South skyline (faces -Z)
  addTower('-z', 25.7, -21.5, 15, 19, 9, 0, 0.22);
  addTower('-z', 25.7, -5.5, 14, 25, 10, 1, 0.26);
  addTower('-z', 25.7, 9.0, 13, 16, 9, 2, 0.25);
  addTower('-z', 25.7, 22.8, 13, 21, 10, 3, 0.22);
  // North skyline (faces +Z)
  addTower('+z', -25.7, -21.5, 15, 21, 10, 3, 0.22);
  addTower('+z', -25.7, -5.5, 14, 16, 9, 0, 0.25);
  addTower('+z', -25.7, 9.5, 15, 23, 10, 1, 0.24);
  addTower('+z', -25.7, 23.0, 12, 18, 9, 2, 0.23);
  // East skyline (faces -X)
  addTower('-x', 29.1, -14.6, 12.5, 19, 11, 1, 0.24);
  addTower('-x', 29.1, 0.0, 14, 26, 12, 2, 0.26);
  addTower('-x', 29.1, 14.2, 12.5, 17, 10, 0, 0.22);
  // West skyline (faces +X)
  addTower('+x', -29.1, -14.6, 12.5, 18, 10, 2, 0.22);
  addTower('+x', -29.1, 0.0, 14, 23, 12, 3, 0.25);
  addTower('+x', -29.1, 14.2, 12, 16, 10, 0, 0.24);

  // Rooftop billboards on three skyline towers.
  const billboard = (x, y, z, ry, w, signKey, frameH) => {
    const nx = Math.sin(ry), nz = Math.cos(ry), cx = Math.cos(ry), sxAxis = -Math.sin(ry);
    m.box(w + 0.5, frameH + 0.5, 0.22, roofMat, x, y, z, { lod: 1, cast: true, ry });
    m.plane(w, frameH, m.M.sign(signKey, 0.28), x + nx * 0.13, y, z + nz * 0.13, { ry, lod: 1, renderOrder: 2 });
    for (const s of [-1, 1]) m.box(0.16, 1.5, 0.16, m.M.metalBlack, x + s * w * 0.32 * cx - nx * 0.2, y - frameH / 2 - 0.75, z + s * w * 0.32 * sxAxis - nz * 0.2, { lod: 1 });
    m.box(w + 0.7, 0.09, 0.3, C.gold, x, y + frameH / 2 + 0.34, z, { lod: 1, ry });
    addGlow(m, x + nx * 0.5, y + frameH / 2 + 0.45, z + nz * 0.5, 0xffe2a8, w * 0.55, 0.16, 1);
  };
  billboard(9.0, 18.15, 26.35, Math.PI, 6.8, 'precinct', 2.0);
  billboard(-5.5, 18.0, -26.35, 0, 6.9, 'calder', 1.33);
  billboard(30.0, 28.15, 0.0, -Math.PI / 2, 6.2, 'calder', 1.2);

  // Instanced windows
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const winMats = {
    glass: new THREE.MeshStandardMaterial({ color: 0x8fd6ff, roughness: 0.14, metalness: 0.4, emissive: 0x2a7fb0, emissiveIntensity: 0.2, side: THREE.DoubleSide }),
    warm: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.8, 0.45), side: THREE.DoubleSide }),
    cool: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.82, 1.0), side: THREE.DoubleSide }),
    red: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.25, 0.18), side: THREE.DoubleSide }),
  };
  for (const key of Object.keys(windowData)) {
    const arr = windowData[key];
    if (!arr.length) continue;
    const inst = new THREE.InstancedMesh(planeGeo, winMats[key], arr.length);
    arr.forEach((mat4, i) => inst.setMatrixAt(i, mat4));
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    m.root.add(inst);
  }

  // Rooftop silhouettes: water towers, AC blocks, aerials
  const roofDressing = (x, topY, z, w, d, seed = 1) => {
    m.box(w, 1.1, d, roofMat, x, topY + 0.55, z, { lod: 1 });
    m.box(w * 0.45, 0.6, d * 0.5, roofMat, x + w * 0.2, topY + 1.35, z - d * 0.1, { lod: 2 });
    if (seed % 2 === 0) {
      m.cyl(0.05, 0.06, 4.6, 6, m.M.metalBlack, x - w * 0.3, topY + 2.3, z, { lod: 1 });
      m.box(0.9, 0.04, 0.04, m.M.metalBlack, x - w * 0.3, topY + 3.8, z, { lod: 2 });
      addGlow(m, x - w * 0.3, topY + 4.65, z, 0xff2a18, 0.7, 0.35, 2);
      m.sphere(0.05, m.M.emitRed, x - w * 0.3, topY + 4.65, z, { lod: 2 });
    }
  };
  roofDressing(-5.5, 25.0, 30.7, 3.6, 2.6, 2);
  roofDressing(9.0, 16.0, 30.2, 2.8, 2.2, 1);
  roofDressing(-21.5, 19.0, 30.2, 2.6, 2.0, 2);
  roofDressing(22.8, 21.0, 30.7, 3.0, 2.2, 1);
  roofDressing(-5.5, 16.0, -30.2, 3.0, 2.2, 2);
  roofDressing(9.5, 23.0, -30.7, 3.4, 2.4, 1);
  roofDressing(23.0, 18.0, -30.2, 2.6, 2.0, 2);
  // Water tower on north skyline
  const wtX = 9.0, wtZ = -31.5, wtBase = 23.0;
  for (const [sx, sz] of [[-1.2, -1.0], [1.2, -1.0], [-1.2, 1.0], [1.2, 1.0]]) m.box(0.14, 3.0, 0.14, m.M.metalBlack, wtX + sx, wtBase + 1.5, wtZ + sz, { lod: 1 });
  m.cyl(1.7, 1.7, 2.4, 12, m.M.woodDark, wtX, wtBase + 3.9, wtZ, { lod: 1 });
  m.cyl(0.2, 1.95, 1.1, 12, m.M.metalBlack, wtX, wtBase + 5.65, wtZ, { lod: 1 });

  // Neon signs
  const neon = (text, hex, x, y, z, ry, w, vertical = false, opts = {}) => {
    const { tex, ratio } = neonTexture(text, hex, vertical);
    const h = w / ratio;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const p = m.plane(w, h, mat, x, y, z, { ry, lod: 0, renderOrder: 3 });
    const gl = addGlow(m, x, y, z, new THREE.Color(hex), Math.max(w, h) * 1.25, opts.glow !== undefined ? opts.glow : 0.18, 0);
    if (opts.flicker) m.fakeFlickers.push({ mat, color: new THREE.Color(1, 1, 1), glows: [gl], type: opts.flicker, seed: opts.seed || 3.2 });
    return p;
  };
  neon('24H', '#38d6ff', -5.5, 8.1, 25.62, Math.PI, 3.1);
  neon('DINER', '#ffb02e', 9.0, 6.0, 25.62, Math.PI, 4.0, false, { flicker: 'soft', seed: 2.4 });
  neon('MOTEL', '#ff2f6d', 22.8, 11.4, 25.62, Math.PI, 1.35, true, { flicker: 'bad', seed: 5.1 });
  neon('BAR', '#ff4a2e', -21.5, 5.4, 25.62, Math.PI, 2.0);
  neon('PHARMACY', '#58ff9d', 9.5, 8.4, -25.62, 0, 5.2);
  neon('HOTEL', '#ff3b5b', 29.02, 11.2, 0.0, -Math.PI / 2, 1.35, true, { flicker: 'soft', seed: 1.6 });
  neon('PARKING', '#3aa8ff', 29.02, 5.6, -14.6, -Math.PI / 2, 3.8);
  neon('BAR', '#39e6ff', -29.02, 9.2, 0.0, Math.PI / 2, 1.15, true, { flicker: 'bad', seed: 4.4 });
  neon('OPEN', '#ffb02e', -29.02, 5.4, 14.2, Math.PI / 2, 2.2);

  // Distant bright sky haze
  addGlow(m, 0, 20, 44, 0xbfe8ff, 80, 0.16, 2);
  addGlow(m, 0, 18, -46, 0xffe6b8, 70, 0.14, 2);
}
