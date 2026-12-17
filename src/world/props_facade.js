// Exterior facade + front plaza (Alpha staging area, SWAT van, wrecks, street dressing).
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';
import {
  addGlow, colliderRot, signZ, signX, posterZ, posterX, graffitiZ, graffitiX,
  bloodFloor, papers, floorDebris, glassShards, registerFakeFlicker,
  addCrate, addCone, addDumpster, addBarrier, addLampPost, addTrafficLight,
  addTacticalVan, addCar, addBodyBagFloor, addTable, addBench,
} from './props_common.js';

// ---- Stylized facade helpers -------------------------------------------------
function addPlanter(m, x, z, w = 2.2, d = 0.9, opts = {}) {
  const stone = opts.stone || m._facadeStone || (m._facadeStone = new THREE.MeshStandardMaterial({ color: 0xd9d2c2, roughness: 0.82, metalness: 0.02 }));
  const soil = opts.soil || m._facadeSoil || (m._facadeSoil = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.98 }));
  const leafA = opts.leafA || m._facadeLeafA || (m._facadeLeafA = new THREE.MeshStandardMaterial({ color: 0x3fa34d, roughness: 0.85 }));
  const leafB = opts.leafB || m._facadeLeafB || (m._facadeLeafB = new THREE.MeshStandardMaterial({ color: 0x6fd36b, roughness: 0.85 }));
  const bloom = opts.bloom || m._facadeBloom || (m._facadeBloom = new THREE.MeshStandardMaterial({ color: 0xff6b5a, roughness: 0.7, emissive: 0x3a0d08, emissiveIntensity: 0.25 }));
  const gold = opts.gold || m._facadeGold || (m._facadeGold = new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.35, metalness: 0.55 }));
  const g = new THREE.Group(); g.position.set(x, 0, z); m.root.add(g);
  const P = { parent: g, cast: true, receive: true };
  m.box(w, 0.56, d, stone, 0, 0.28, 0, { ...P, tile: 1.2 });
  m.box(w + 0.08, 0.09, d + 0.08, gold, 0, 0.58, 0, { ...P, lod: 1 });
  m.box(w - 0.18, 0.06, d - 0.18, soil, 0, 0.6, 0, { ...P, lod: 1 });
  const n = Math.max(2, Math.round(w / 0.55));
  for (let i = 0; i < n; i++) {
    const bx = -w / 2 + 0.3 + (i / Math.max(1, n - 1)) * (w - 0.6);
    const r = 0.26 + (i % 2) * 0.05;
    m.sphere(r, i % 2 ? leafB : leafA, bx, 0.86 + (i % 2) * 0.06, (i % 2 ? 0.08 : -0.06), { ...P, sx: 1.05, sy: 0.95, sz: 0.95, ws: 10, hs: 7, lod: 1 });
    m.sphere(0.075, bloom, bx + 0.12, 1.08 + (i % 2) * 0.05, 0.14, { ...P, lod: 2 });
    m.sphere(0.06, gold, bx - 0.14, 1.03, -0.1, { ...P, lod: 2 });
  }
  // Optional small tree rising from the planter to frame the entrance.
  if (opts.tree) {
    const ts = opts.treeScale || 1;
    const trunk = opts.trunk || m._facadeTrunk || (m._facadeTrunk = new THREE.MeshStandardMaterial({ color: 0x8b5a36, roughness: 0.9 }));
    m.cyl(0.1 * ts, 0.14 * ts, 1.7 * ts, 8, trunk, 0, 1.35 * ts, 0, { ...P, lod: 1 });
    m.sphere(0.72 * ts, leafA, 0, 2.45 * ts, 0, { ...P, sx: 1.05, sy: 0.9, sz: 1.0, ws: 10, hs: 7, lod: 1 });
    m.sphere(0.52 * ts, leafB, 0.38 * ts, 2.72 * ts, 0.16 * ts, { ...P, sx: 1.0, sy: 0.9, sz: 1.0, ws: 10, hs: 7, lod: 1 });
    m.sphere(0.46 * ts, leafA, -0.4 * ts, 2.62 * ts, -0.2 * ts, { ...P, sx: 1.0, sy: 0.9, sz: 1.0, ws: 10, hs: 7, lod: 1 });
    m.sphere(0.4 * ts, leafB, 0.05 * ts, 3.05 * ts, -0.08 * ts, { ...P, ws: 10, hs: 7, lod: 1 });
  }
  if (opts.collide !== false) m.addCollider(x, z, w / 2, d / 2, 0.62, { tag: 'prop' });
  return g;
}

function addFlag(m, x, z, opts = {}) {
  const h = opts.height || 4.4;
  const c1 = opts.c1 || m._facadeFlagBlue || (m._facadeFlagBlue = new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.72, side: THREE.DoubleSide }));
  const c2 = opts.c2 || m._facadeFlagGold || (m._facadeFlagGold = new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.62, metalness: 0.15, side: THREE.DoubleSide }));
  const poleMat = opts.poleMat || m._facadePole || (m._facadePole = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.3, metalness: 0.65 }));
  const g = new THREE.Group(); g.position.set(x, opts.y || 0, z); g.rotation.y = opts.ry || 0; m.root.add(g);
  const P = { parent: g, cast: true };
  m.cyl(0.055, 0.075, h, 10, poleMat, 0, h / 2, 0, P);
  m.cyl(0.16, 0.2, 0.16, 10, poleMat, 0, 0.08, 0, { ...P, lod: 1 });
  m.sphere(0.11, c2, 0, h + 0.08, 0, { ...P, lod: 1 });
  const fw = opts.w || 1.15, fh = opts.h || 0.72;
  m.box(fw, fh * 0.5, 0.035, c1, fw / 2 + 0.06, h - 0.2, 0, { ...P, lod: 1 });
  m.box(fw, fh * 0.25, 0.035, c2, fw / 2 + 0.06, h - 0.2 - fh * 0.375, 0, { ...P, lod: 1 });
  m.box(fw, fh * 0.25, 0.035, c1, fw / 2 + 0.06, h - 0.2 + fh * 0.375, 0, { ...P, lod: 1 });
  m.box(fw * 0.28, fh * 0.28, 0.045, c2, fw * 0.42, h - 0.2, 0.01, { ...P, lod: 2 });
  if (opts.collide !== false) m.addCollider(x, z, 0.14, 0.14, 2.2, { tag: 'post' });
  return g;
}

// ---- Facade helpers ---------------------------------------------------------
function windowZ(m, x, y, zFace, nz, w, h, matKey = 'dark', boards = 0, rng = Math.random) {
  const M = m.M;
  m.box(w + 0.2, h + 0.2, 0.09, M.metalPainted, x, y, zFace + nz * 0.045, { lod: 1 });
  const mat = matKey === 'warm' ? M.glassLitWarm : matKey === 'red' ? M.glassLitRed : (m._facadeGlass || M.glassDark);
  m.plane(w, h, mat, x, y, zFace + nz * 0.1, { ry: nz > 0 ? 0 : Math.PI, lod: 1 });
  m.box(0.045, h, 0.045, M.white, x, y, zFace + nz * 0.115, { lod: 2 });
  m.box(w, 0.045, 0.045, M.white, x, y, zFace + nz * 0.115, { lod: 2 });
  m.box(w + 0.34, 0.1, 0.22, M.concrete, x, y - h / 2 - 0.13, zFace + nz * 0.11, { lod: 1 });
  for (let i = 0; i < boards; i++) {
    m.box(w + 0.38, 0.15, 0.035, M.wood, x, y - h * 0.28 + i * h * 0.42, zFace + nz * 0.15, { rz: (i % 2 ? 0.07 : -0.09) + (rng() - 0.5) * 0.05, lod: 1 });
  }
  if (matKey !== 'dark') addGlow(m, x, y, zFace + nz * 0.5, matKey === 'warm' ? 0xffc46e : 0xff5a3a, w * 1.6, 0.14, 1);
}
function windowX(m, xFace, z, y, nx, w, h, matKey = 'dark', boards = 0, rng = Math.random) {
  const M = m.M;
  m.box(0.09, h + 0.2, w + 0.2, M.metalPainted, xFace + nx * 0.045, y, z, { lod: 1 });
  const mat = matKey === 'warm' ? M.glassLitWarm : matKey === 'red' ? M.glassLitRed : (m._facadeGlass || M.glassDark);
  m.plane(w, h, mat, xFace + nx * 0.1, y, z, { ry: nx > 0 ? Math.PI / 2 : -Math.PI / 2, lod: 1 });
  m.box(0.045, h, 0.045, M.white, xFace + nx * 0.115, y, z, { lod: 2 });
  m.box(0.045, 0.045, w, M.white, xFace + nx * 0.115, y, z, { lod: 2 });
  m.box(0.22, 0.1, w + 0.34, M.concrete, xFace + nx * 0.11, y - h / 2 - 0.13, z, { lod: 1 });
  for (let i = 0; i < boards; i++) {
    m.box(0.035, 0.15, w + 0.38, M.wood, xFace + nx * 0.15, y - h * 0.28 + i * h * 0.42, z, { rz: 0, rx: (i % 2 ? 0.06 : -0.08) + (rng() - 0.5) * 0.05, lod: 1 });
  }
  if (matKey !== 'dark') addGlow(m, xFace + nx * 0.5, y, z, matKey === 'warm' ? 0xffc46e : 0xff5a3a, w * 1.6, 0.14, 1);
}
function wallLampZ(m, key, x, y, zFace, nz, type = 'soft') {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.86, 0.62) });
  m.box(0.26, 0.42, 0.13, m.M.metalPainted, x, y, zFace + nz * 0.065, {});
  m.box(0.19, 0.13, 0.2, mat, x, y + 0.03, zFace + nz * 0.17, {});
  m.box(0.3, 0.05, 0.26, m.M.metalPainted, x, y + 0.13, zFace + nz * 0.15, { lod: 1 });
  const gl = addGlow(m, x, y + 0.02, zFace + nz * 0.35, 0xffd27a, 2.2, 0.34, 0);
  m.fixtures[key] = { key, tubeMat: mat, glows: [gl], baseColor: mat.color.clone(), colorArr: [1, 0.86, 0.62] };
  registerFakeFlicker(m, key, type, (x * 0.37 + 1.3) % 7);
}
function wallLampX(m, key, xFace, z, y, nx, type = 'soft') {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.86, 0.62) });
  m.box(0.13, 0.42, 0.26, m.M.metalPainted, xFace + nx * 0.065, y, z, {});
  m.box(0.2, 0.13, 0.19, mat, xFace + nx * 0.17, y + 0.03, z, {});
  m.box(0.26, 0.05, 0.3, m.M.metalPainted, xFace + nx * 0.15, y + 0.13, z, { lod: 1 });
  const gl = addGlow(m, xFace + nx * 0.35, y + 0.02, z, 0xffd27a, 2.2, 0.34, 0);
  m.fixtures[key] = { key, tubeMat: mat, glows: [gl], baseColor: mat.color.clone(), colorArr: [1, 0.86, 0.62] };
  registerFakeFlicker(m, key, type, (z * 0.41 + 2.1) % 7);
}

// ============================================================================
// FACADE
// ============================================================================
export function buildFacade(m) {
  const M = m.M, rng = mulberry32(301);
  // Bright semi-realistic Fortnite-style facade palette
  const facadeBlue = new THREE.MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.72, metalness: 0.08 });
  const facadeCream = new THREE.MeshStandardMaterial({ color: 0xefe3c8, roughness: 0.82, metalness: 0.02 });
  const facadeGold = new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.36, metalness: 0.55 });
  const facadeWhite = new THREE.MeshStandardMaterial({ color: 0xf7f4ea, roughness: 0.7, metalness: 0.02 });
  const awningBlue = new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.75, metalness: 0.04 });
  const awningCream = new THREE.MeshStandardMaterial({ color: 0xfff1d2, roughness: 0.8, metalness: 0.02 });
  m._facadeGlass = new THREE.MeshStandardMaterial({ color: 0x7fc4f0, roughness: 0.12, metalness: 0.55, emissive: 0x2a6fa8, emissiveIntensity: 0.28, transparent: true, opacity: 0.84 });

  // Blue wainscot, cream cornice and gold trim give the precinct a clean civic look.
  for (const sx of [-1, 1]) {
    m.box(15.9, 0.95, 0.1, facadeBlue, sx * 11.25, 0.52, 10.31, { lod: 1, receive: true });
    m.box(15.9, 0.06, 0.12, facadeGold, sx * 11.25, 1.02, 10.33, { lod: 1 });
    m.box(0.1, 0.95, 22.4, facadeBlue, sx * 19.31, 0.52, -1.0, { lod: 1 });
    m.box(0.12, 0.06, 22.4, facadeGold, sx * 19.33, 1.02, -1.0, { lod: 1 });
    m.box(0.14, 0.24, 22.5, facadeCream, sx * 19.32, 3.9, -1.0, { lod: 1 });
    m.box(0.16, 0.06, 22.5, facadeGold, sx * 19.34, 4.05, -1.0, { lod: 1 });
  }
  m.box(38.5, 0.24, 0.14, facadeCream, 0, 3.9, 10.32, { lod: 1 });
  m.box(38.5, 0.06, 0.16, facadeGold, 0, 4.05, 10.34, { lod: 1 });
  for (const px of [-13.65, -9.5, 9.5, 13.65]) {
    m.box(0.4, 3.9, 0.16, facadeCream, px, 1.98, 10.33, { lod: 1, cast: true });
    m.box(0.55, 0.14, 0.22, facadeGold, px, 3.9, 10.35, { lod: 1 });
    m.box(0.52, 0.22, 0.2, facadeBlue, px, 0.12, 10.34, { lod: 1 });
  }

  // Main sign with gold frame and a bright civic badge above it.
  signZ(m, 'precinct', 0, 5.1, 10.25, 8.7, 2.55, 1, { glow: 0.34 });
  for (const sy of [-1, 1]) m.box(9.08, 0.14, 0.14, facadeGold, 0, 5.1 + sy * 1.34, 10.34, { lod: 1 });
  for (const sx of [-1, 1]) m.box(0.14, 2.82, 0.14, facadeGold, sx * 4.42, 5.1, 10.34, { lod: 1 });
  m.cyl(0.5, 0.5, 0.1, 16, facadeGold, 0, 6.86, 10.32, { rx: Math.PI / 2, lod: 1 });
  m.cyl(0.36, 0.36, 0.06, 16, facadeBlue, 0, 6.86, 10.38, { rx: Math.PI / 2, lod: 1 });
  m.sphere(0.12, facadeGold, 0, 6.86, 10.43, { lod: 1 });
  // Blue/gold banners flank the sign between the upper windows.
  for (const sx of [-1, 1]) {
    m.box(0.82, 2.2, 0.05, facadeBlue, sx * 5.45, 5.1, 10.34, { lod: 1 });
    m.box(0.9, 0.08, 0.07, facadeGold, sx * 5.45, 6.24, 10.36, { lod: 1 });
    m.box(0.9, 0.08, 0.07, facadeGold, sx * 5.45, 3.96, 10.36, { lod: 1 });
    m.sphere(0.17, facadeGold, sx * 5.45, 5.35, 10.39, { lod: 1 });
    m.box(0.5, 0.06, 0.06, facadeWhite, sx * 5.45, 4.95, 10.39, { lod: 2 });
  }
  addGlow(m, -3.8, 5.1, 10.7, 0xffd27a, 3.4, 0.14, 1);
  addGlow(m, 3.8, 5.1, 10.7, 0xffd27a, 3.4, 0.14, 1);
  wallLampZ(m, 'facade_sign_l', -4.8, 5.1, 10.25, 1, 'soft');
  wallLampZ(m, 'facade_sign_r', 4.8, 5.1, 10.25, 1, 'soft');

  // Entrance canopy
  m.box(6.4, 0.26, 2.5, M.metalPainted, 0, 3.2, 11.4, { tile: 1.8, cast: true, receive: true });
  m.box(6.46, 0.3, 0.12, facadeBlue, 0, 3.2, 12.66, { lod: 1, cast: true });
  m.box(6.5, 0.07, 0.14, facadeGold, 0, 3.37, 12.67, { lod: 1 });
  // Striped awning above the canopy with a scalloped valance.
  m.box(6.6, 0.08, 1.5, awningBlue, 0, 3.62, 11.85, { rx: 0.16, cast: true, lod: 1 });
  for (let i = -2; i <= 2; i++) m.box(0.54, 0.035, 1.52, awningCream, i * 1.2, 3.67, 11.85, { rx: 0.16, lod: 1 });
  for (let i = 0; i < 12; i++) m.box(0.55, 0.24, 0.05, i % 2 ? awningCream : awningBlue, -3.025 + i * 0.55 + 0.275, 3.43, 12.58, { lod: 1 });
  m.box(6.7, 0.05, 0.06, facadeGold, 0, 3.72, 12.58, { lod: 1 });
  // Wide bright entrance steps with gold nosing.
  m.box(5.8, 0.12, 0.5, facadeCream, 0, 0.06, 11.05, { lod: 1, receive: true });
  m.box(6.2, 0.06, 0.55, M.concrete, 0, 0.03, 11.4, { lod: 1, receive: true });
  m.box(5.8, 0.025, 0.06, facadeGold, 0, 0.125, 11.3, { lod: 2 });
  m.box(6.2, 0.02, 0.06, facadeGold, 0, 0.065, 11.68, { lod: 2 });
  m.box(6.46, 0.07, 0.1, M.hazardYellow, 0, 3.09, 12.66, { lod: 1 });
  for (const sx of [-2.95, 2.95]) {
    m.box(0.36, 3.06, 0.36, M.concrete, sx, 1.53, 12.35, { tile: 1.4, cast: true, receive: true });
    m.box(0.52, 0.24, 0.52, M.concreteDark, sx, 0.12, 12.35, {});
    m.box(0.46, 0.16, 0.46, M.concreteDark, sx, 2.95, 12.35, { lod: 1 });
    m.addCollider(sx, 12.35, 0.24, 0.24, 3.1, { tag: 'pillar' });
  }
  // canopy tube light
  const canMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.8, 0.55) });
  m.box(1.8, 0.07, 0.2, M.metalBlack, 0, 3.05, 11.4, { lod: 1 });
  m.box(1.6, 0.045, 0.12, canMat, 0, 3.0, 11.4, {});
  const canGlow = addGlow(m, 0, 2.8, 11.4, new THREE.Color(1.0, 0.78, 0.5), 3.2, 0.26, 0);
  m.fixtures.canopy = { key: 'canopy', tubeMat: canMat, glows: [canGlow], baseColor: canMat.color.clone(), colorArr: [1, 0.8, 0.55] };
  registerFakeFlicker(m, 'canopy', 'bad', 3.1);
  // landing
  m.box(6.1, 0.06, 1.0, M.concrete, 0, 0.03, 10.75, { tile: 1.6, receive: true, lod: 1 });

  // Fixed open double doors (breached inward)
  const makeDoorLeaf = (hx, dir, angle, width = 1.04) => {
    const g = new THREE.Group(); g.position.set(hx, 0, 9.9); g.rotation.y = angle; m.root.add(g);
    const P = { parent: g, cast: true, receive: true };
    m.box(width, 2.56, 0.075, M.metalPainted, dir * width / 2, 1.28, 0, { ...P, tile: 1.2 });
    m.box(width * 0.62, 1.18, 0.03, M.glassDark, dir * width / 2, 1.78, 0.045, { ...P, lod: 1 });
    m.box(width * 0.62, 1.18, 0.03, M.glassDark, dir * width / 2, 1.78, -0.045, { ...P, lod: 1 });
    m.box(width - 0.14, 0.34, 0.02, M.metal, dir * width / 2, 0.3, 0.05, { ...P, lod: 1 });
    m.box(0.16, 0.04, 0.2, M.metal, dir * (width - 0.17), 1.05, 0, { ...P, lod: 1 });
    // glass shards stuck in frame
    m.box(0.16, 0.34, 0.015, M.glassDark, dir * (width * 0.36), 1.2, 0.055, { ...P, rz: 0.5, lod: 2 });
  };
  makeDoorLeaf(-2.16, 1, 1.2);
  makeDoorLeaf(2.16, -1, -1.36);
  // column handprints + entrance debris
  graffitiZ(m, 'handprints', 2.86, 1.55, 12.55, 1.3, 0.65, 1, 0.75);
  glassShards(m, rng, 0.2, 10.1, 12, 3.4);
  glassShards(m, rng, 0.1, 11.5, 7, 2.2);

  // Security camera
  m.box(0.09, 0.09, 0.36, M.metalBlack, 3.55, 3.66, 10.42, { lod: 1 });
  m.box(0.15, 0.11, 0.22, M.metal, 3.52, 3.58, 10.62, { lod: 1, rx: 0.25 });
  m.box(0.04, 0.04, 0.02, M.emitRed, 3.48, 3.53, 10.74, { lod: 2 });
  addGlow(m, 3.48, 3.53, 10.78, 0xff2a18, 0.6, 0.3, 1);

  // Upper windows
  const upperS = [[-15.8, 'dark'], [-11.6, 'warm'], [-7.4, 'dark'], [7.4, 'dark'], [11.6, 'warm'], [15.8, 'dark']];
  for (const [x, t] of upperS) windowZ(m, x, 5.25, 10.25, 1, 1.85, 1.4, t, 0, rng);
  const upperN = [[-15.8, 'dark'], [-11.4, 'dark'], [-7.0, 'warm'], [-2.6, 'dark'], [1.8, 'red'], [6.2, 'dark'], [10.6, 'dark'], [15.9, 'warm']];
  for (const [x, t] of upperN) windowZ(m, x, 5.25, -12.25, -1, 1.7, 1.4, t, 0, rng);
  const upperE = [[-9.6, 'dark'], [-5.2, 'red'], [-0.8, 'dark'], [3.6, 'warm'], [8.0, 'dark']];
  for (const [z, t] of upperE) windowX(m, 19.25, z, 5.25, 1, 1.7, 1.4, t, 0, rng);
  const upperW = [[-9.6, 'warm'], [-5.2, 'dark'], [-0.8, 'dark'], [3.6, 'dark'], [8.0, 'warm']];
  for (const [z, t] of upperW) windowX(m, -19.25, z, 5.25, -1, 1.7, 1.4, t, 0, rng);

  // Ground windows
  const groundS = [[-15.7, 'dark', 1], [-11.6, 'warm', 0], [-5.5, 'dark', 1], [5.5, 'dark', 0], [11.2, 'red', 2], [14.5, 'dark', 1], [17.4, 'warm', 0]];
  for (const [x, t, b] of groundS) windowZ(m, x, 1.95, 10.25, 1, 1.35, 1.55, t, b, rng);
  const groundN = [[-11.6, 'dark', 1], [-7.6, 'dark', 2], [-1.4, 'warm', 0], [2.4, 'dark', 0], [8.6, 'warm', 1], [11.6, 'dark', 0], [17.2, 'red', 1]];
  for (const [x, t, b] of groundN) windowZ(m, x, 1.95, -12.25, -1, 1.4, 1.55, t, b, rng);
  const groundE = [[-8.6, 'dark', 1], [-4.0, 'warm', 0], [1.2, 'red', 0]];
  for (const [z, t, b] of groundE) windowX(m, 19.25, z, 1.95, 1, 1.5, 1.55, t, b, rng);
  const groundW = [[-8.5, 'dark', 1], [-3.6, 'dark', 0], [0.8, 'warm', 1], [8.2, 'dark', 0]];
  for (const [z, t, b] of groundW) windowX(m, -19.25, z, 1.95, -1, 1.5, 1.55, t, b, rng);

  // Wall lamps + exit signs at exterior doors
  wallLampX(m, 'lamp_west_ext', -19.25, 5.05, 3.38, -1, 'soft');
  signX(m, 'exit', -19.25, 2.72, 4.75, 1.02, 0.33, -1, { glow: 0.85 });
  addGlow(m, -19.5, 2.68, 4.75, 0x62ffa6, 1.3, 0.2, 1);

  wallLampX(m, 'lamp_east_ext', 19.25, 7.65, 3.38, 1, 'soft');
  signX(m, 'exit', 19.25, 2.72, 7.3, 1.02, 0.33, 1, { glow: 0.85 });
  addGlow(m, 19.5, 2.68, 7.3, 0x62ffa6, 1.3, 0.2, 1);

  wallLampZ(m, 'lamp_morgue_ext', -3.9, 3.32, -12.25, -1, 'bad');
  signZ(m, 'exit', -3.9, 2.72, -12.25, 1.0, 0.32, -1, { glow: 0.85 });
  addGlow(m, -3.9, 2.68, -12.55, 0x62ffa6, 1.2, 0.18, 1);
  wallLampZ(m, 'lamp_armory_ext', 5.6, 3.32, -12.25, -1, 'soft');
  signZ(m, 'exit', 5.6, 2.72, -12.25, 1.0, 0.32, -1, { glow: 0.85 });
  addGlow(m, 5.6, 2.68, -12.55, 0x62ffa6, 1.2, 0.18, 1);
  wallLampZ(m, 'lamp_archive_ext', 14.85, 3.32, -12.25, -1, 'bad');
  signZ(m, 'exit', 14.85, 2.72, -12.25, 1.0, 0.32, -1, { glow: 0.85 });
  addGlow(m, 14.85, 2.68, -12.55, 0x62ffa6, 1.2, 0.18, 1);

  // Exterior wall graffiti
  graffitiZ(m, 'noOneLeaves', -8.55, 1.9, 10.26, 2.55, 0.8, 1, 0.76);
  graffitiX(m, 'noOneLeaves', 19.26, 1.95, 5.0, 2.95, 0.92, 1, 0.76);
  graffitiX(m, 'theyHear', -19.26, 1.95, 3.0, 2.25, 0.7, -1, 0.74);
  graffitiZ(m, 'handprints', 1.9, 1.25, 10.26, 1.5, 0.75, 1, 0.7);

  // Downspouts at corners
  for (const [px, pz] of [[-19.3, 10.3], [19.3, 10.3], [-19.3, -12.3], [19.3, -12.3]]) {
    m.cyl(0.065, 0.065, 6.45, 8, M.metalPainted, px, 3.255, pz, { lod: 1 });
    m.cyl(0.085, 0.085, 0.12, 8, facadeGold, px, 1.3, pz, { lod: 2 });
    m.cyl(0.085, 0.085, 0.12, 8, facadeGold, px, 4.4, pz, { lod: 2 });
  }

  // Rooftop mechanical units
  for (const [rx, rz, rw, rh, rd] of [[-7.5, -4.5, 2.4, 1.15, 1.7], [6.2, 2.2, 2.0, 1.0, 1.6], [12.5, -8.0, 1.8, 0.95, 1.5]]) {
    m.box(rw, rh, rd, M.metalPainted, rx, 4.4 + rh / 2, rz, { cast: false, lod: 1, tile: 1.4 });
    m.box(rw + 0.06, 0.16, rd + 0.06, facadeBlue, rx, 4.4 + rh * 0.72, rz, { lod: 1 });
    m.cyl(rd * 0.32, rd * 0.32, 0.08, 12, facadeGold, rx, 4.4 + rh + 0.04, rz, { lod: 2 });
    m.box(rw + 0.1, 0.09, rd + 0.1, M.metalPainted, rx, 4.4 + rh, rz, { lod: 2 });
  }

  // Planters, flags and a rooftop flagpole dress the entrance.
  addPlanter(m, -8.6, 11.65, 2.3, 0.9, { tree: true, treeScale: 1.0 });
  addPlanter(m, 8.6, 11.65, 2.3, 0.9, { tree: true, treeScale: 1.0 });
  addPlanter(m, -13.65, 11.65, 1.8, 0.85, { tree: true, treeScale: 0.88 });
  addPlanter(m, 12.85, 11.65, 1.7, 0.85, { tree: true, treeScale: 0.85 });
  addFlag(m, -6.35, 11.75, { height: 4.6, w: 1.2, h: 0.75 });
  addFlag(m, 6.35, 11.75, { height: 4.6, w: 1.2, h: 0.75 });
  addFlag(m, 0, 9.0, { y: 4.4, height: 3.8, w: 1.5, h: 0.95, collide: false });
}

// ============================================================================
// FRONT PLAZA
// ============================================================================
export function buildPlaza(m) {
  const M = m.M, rng = mulberry32(311);
  const brass = new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 0.72, roughness: 0.28 });
  const plazaGold = new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.36, metalness: 0.55 });
  const plazaOrange = new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.62, metalness: 0.08 });
  // Sidewalk + curb + markings
  m.box(59.2, 0.045, 2.0, M.concrete, 0, 0.022, 11.25, { tile: 1.6, receive: true, lod: 1 });
  m.box(59.2, 0.08, 0.2, M.concreteDark, 0, 0.04, 12.36, { lod: 1, receive: true });
  for (let i = 0; i < 6; i++) m.box(0.42, 0.012, 3.0, M.white, -2.15 + i * 0.86, 0.013, 14.3, { lod: 1 });
  for (let x = -24; x <= 24; x += 4.8) m.box(2.2, 0.012, 0.14, M.hazardYellow, x, 0.014, 19.1, { lod: 2 });
  // Bright sky-reflecting puddles (one shared material).
  const puddleMat = new THREE.MeshPhongMaterial({ color: 0x4b8fc7, specular: 0xffffff, shininess: 180, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [px, pz, pw, pd, pr] of [[5.0, 17.6, 3.2, 1.6, 0.3], [-8.6, 15.3, 2.8, 1.4, 0.9], [14.8, 15.4, 4.2, 1.9, 0.2], [-14.5, 21.6, 3.1, 1.5, 0.4], [21.2, 15.2, 2.6, 1.3, 1.1], [-1.5, 12.9, 2.2, 0.9, 0.1]]) {
    m.plane(pw, pd, puddleMat, px, 0.036, pz, { rx: -Math.PI / 2, rz: pr, lod: 1, renderOrder: 1 });
  }

  // Civic plaza medallion inlaid in front of the entrance: bright blue, cream and gold rings.
  const medBlue = new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.42, metalness: 0.18 });
  const medCream = new THREE.MeshStandardMaterial({ color: 0xfff1d2, roughness: 0.55, metalness: 0.04 });
  const medGold = new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.34, metalness: 0.55 });
  const medX = 0, medZ = 17.45;
  m.cyl(2.2, 2.2, 0.008, 40, medBlue, medX, 0.026, medZ, { receive: true, lod: 1 });
  m.cyl(2.0, 2.0, 0.009, 40, medCream, medX, 0.028, medZ, { receive: true, lod: 1 });
  m.cyl(1.8, 1.8, 0.01, 40, medGold, medX, 0.03, medZ, { receive: true, lod: 1 });
  m.cyl(1.6, 1.6, 0.011, 40, medBlue, medX, 0.031, medZ, { receive: true, lod: 1 });
  // Eight-point compass star inside the medallion.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 ? 0.84 : 1.3;
    m.box(i % 2 ? 0.26 : 0.36, 0.012, r, i % 2 ? medCream : medGold, medX + Math.sin(a) * (r / 2 + 0.12), 0.034, medZ + Math.cos(a) * (r / 2 + 0.12), { ry: a, receive: true, lod: 1 });
  }
  m.cyl(0.32, 0.32, 0.013, 24, medGold, medX, 0.035, medZ, { receive: true, lod: 1 });
  m.cyl(0.18, 0.18, 0.014, 20, medCream, medX, 0.036, medZ, { receive: true, lod: 1 });

  // SWAT van in bright tactical blue, parked closer to the west side of the facade so it does not block the entrance view from Alpha spawn.
  const swatBlue = new THREE.MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.42, metalness: 0.35 });
  addTacticalVan(m, { x: -14.4, z: 14.7, ry: Math.PI / 2 - 0.05, bodyMat: swatBlue });

  // Bright benches flank the entrance and face the plaza.
  addBench(m, -4.3, 12.35, Math.PI, 2.0);
  addBench(m, 4.4, 12.3, Math.PI, 2.0);

  // Police cruisers + vibrant civilian cars.
  const carNavy = new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.34, metalness: 0.45 });
  const carRust = new THREE.MeshStandardMaterial({ color: 0x9a4a2a, roughness: 0.52, metalness: 0.35 });
  const carTeal = new THREE.MeshStandardMaterial({ color: 0x1fa7a0, roughness: 0.32, metalness: 0.42 });
  const carYellow = new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.34, metalness: 0.38 });
  addCar(m, { x: 8.4, z: 16.6, ry: 0.14, mat: carNavy, police: true });
  addCar(m, { x: 20.2, z: 18.4, ry: Math.PI / 2 + 0.06, mat: carNavy, police: true });
  addCar(m, { x: -3.2, z: 20.5, ry: -0.32, mat: carRust, wrecked: true, tilt: 0.05 });
  addCar(m, { x: 22.8, z: 13.5, ry: 0.04, mat: carTeal, headlightsOff: true });
  addCar(m, { x: -24.9, z: 17.5, ry: 0.08, mat: carYellow, headlightsOff: true });

  // Jersey barriers
  addBarrier(m, -5.6, 13.7, 0.04);
  addBarrier(m, 5.4, 13.65, -0.05);
  addBarrier(m, -8.0, 20.85, 0.1);
  addBarrier(m, 13.4, 20.7, 0.08);
  addBarrier(m, 24.8, 11.3, 1.52);
  addBarrier(m, -22.8, 15.0, 1.5);
  addBarrier(m, 0.3, 21.9, 0.02);
  addBarrier(m, -13.2, 22.1, 1.5);

  // Alpha staging canopy
  const tx = -21.8, tz = 21.4;
  for (const [sx, sz] of [[-1.8, -1.2], [1.8, -1.2], [-1.8, 1.2], [1.8, 1.2]]) {
    m.box(0.055, 2.36, 0.055, M.metal, tx + sx, 1.18, tz + sz, { lod: 1 });
  }
  const tarpMat = new THREE.MeshStandardMaterial({ color: 0x2f7fd0, roughness: 0.78, metalness: 0.02 });
  m.box(3.95, 0.07, 2.72, tarpMat, tx, 2.4, tz, { cast: true, lod: 1 });
  m.box(4.02, 0.1, 0.1, plazaOrange, tx, 2.4, tz + 1.34, { lod: 1 });
  m.box(4.02, 0.1, 0.1, plazaOrange, tx, 2.4, tz - 1.34, { lod: 1 });
  m.box(0.1, 0.1, 2.72, plazaOrange, tx - 1.98, 2.4, tz, { lod: 1 });
  m.box(0.1, 0.1, 2.72, plazaOrange, tx + 1.98, 2.4, tz, { lod: 1 });
  m.box(3.7, 0.05, 0.08, plazaGold, tx, 2.33, tz - 1.3, { lod: 1 });
  // Warm string lights along the staging canopy edge.
  const bulbWarm = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  const bulbCool = new THREE.MeshBasicMaterial({ color: 0x9fe8ff });
  for (let i = 0; i < 7; i++) {
    const bx = tx - 1.65 + i * 0.55;
    m.sphere(0.055, i % 2 ? bulbCool : bulbWarm, bx, 2.27 - Math.sin((i / 6) * Math.PI) * 0.06, tz + 1.3, { lod: 1 });
  }
  addGlow(m, tx - 0.9, 2.25, tz + 1.3, 0xffd27a, 1.4, 0.24, 1);
  addGlow(m, tx + 0.9, 2.25, tz + 1.3, 0x9fe8ff, 1.4, 0.22, 1);
  addTable(m, tx, tz, 0.02, { w: 1.5, d: 0.75, h: 0.8, mat: M.woodDark });
  m.box(0.5, 0.025, 0.36, M.paper, tx - 0.25, 0.86, tz + 0.08, { ry: 0.2, lod: 1 });
  m.box(0.3, 0.035, 0.22, M.paperYellow, tx + 0.3, 0.865, tz - 0.05, { ry: -0.25, lod: 2 });
  m.box(0.22, 0.1, 0.16, M.plasticDark, tx + 0.42, 0.9, tz + 0.17, { ry: 0.4, lod: 1 });
  const tentMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.72, 0.42) });
  m.box(1.5, 0.05, 0.12, M.metalBlack, tx, 2.15, tz, { lod: 1 });
  m.box(1.36, 0.035, 0.08, tentMat, tx, 2.11, tz, { lod: 1 });
  const tentGlow = addGlow(m, tx, 1.95, tz, new THREE.Color(1.0, 0.7, 0.4), 2.6, 0.26, 0);
  m.fixtures.tent = { key: 'tent', tubeMat: tentMat, glows: [tentGlow], baseColor: tentMat.color.clone(), colorArr: [1, 0.7, 0.4] };
  registerFakeFlicker(m, 'tent', 'soft', 2.4);
  // staging crates + ammo pickup
  addCrate(m, tx + 1.45, tz - 0.9, 0.1, { w: 0.7, h: 0.55, d: 0.6, mat: M.metalPainted, lod: 1 });
  addCrate(m, -12.1, 19.5, 0.15, { w: 0.84, h: 0.56, d: 0.6, mat: M.metalPainted, lod: 1 });
  m.box(0.55, 0.03, 0.38, M.hazardYellow, -12.1, 0.575, 19.5, { ry: 0.15, lod: 2 });
  m.pickupSpawns.push({ x: -12.1, z: 19.5, y: 1.1, type: 'ammo' });
  // chem lights at staging
  for (const [gx, gz, gc] of [[-12.9, 19.9, 0x38c7ff], [-11.4, 19.1, 0x38c7ff], [-19.8, 20.5, 0x38c7ff]]) {
    m.box(0.045, 0.045, 0.16, new THREE.MeshBasicMaterial({ color: gc }), gx, 0.06, gz, { lod: 2, ry: rng() * 3 });
    addGlow(m, gx, 0.12, gz, gc, 0.9, 0.3, 1);
  }

  // Street lamps + traffic light (outside play boundary)
  addLampPost(m, -25.0, 11.35, 0.42, { lit: true, height: 5.4, color: 0xffe2a8, glowColor: 0xffd27a });
  addLampPost(m, 26.6, 11.6, Math.PI - 0.32, { lit: false, height: 5.4, color: 0xd9b36a, glowColor: 0xffd27a, flicker: 'bad' });
  addLampPost(m, 1.8, 23.02, Math.PI / 2, { lit: true, height: 5.0, color: 0xffe2a8, glowColor: 0xffd27a });
  addTrafficLight(m, 11.4, 22.95, Math.PI);

  // Bus stop / shelter on far west of plaza? Small bench and ad panel
  m.box(2.6, 0.1, 0.9, M.metalBlack, -25.3, 0.06, 14.3, { lod: 1 });
  addBarrier(m, -25.4, 12.7, 0.04);

  // Hydrant (bright red with gold caps)
  const hydrantRed = new THREE.MeshStandardMaterial({ color: 0xe23b2e, roughness: 0.45, metalness: 0.15 });
  m.cyl(0.15, 0.17, 0.14, 10, hydrantRed, -7.3, 0.07, 12.9, {});
  m.cyl(0.105, 0.11, 0.52, 10, hydrantRed, -7.3, 0.38, 12.9, { cast: true });
  m.sphere(0.125, hydrantRed, -7.3, 0.66, 12.9, { theta: Math.PI / 2, ws: 10, hs: 6 });
  m.box(0.44, 0.1, 0.1, hydrantRed, -7.3, 0.44, 12.9, { lod: 1 });
  m.cyl(0.07, 0.07, 0.06, 10, plazaGold, -7.3, 0.73, 12.9, { lod: 1 });
  m.cyl(0.075, 0.075, 0.05, 10, plazaGold, -7.55, 0.44, 12.9, { rz: Math.PI / 2, lod: 1 });
  m.cyl(0.075, 0.075, 0.05, 10, plazaGold, -7.05, 0.44, 12.9, { rz: Math.PI / 2, lod: 1 });
  m.addCollider(-7.3, 12.9, 0.17, 0.17, 0.7, { tag: 'prop' });

  // Dumpster, recycling bins, cones, trash bags
  const dumpsterGreen = new THREE.MeshStandardMaterial({ color: 0x2f8f6a, roughness: 0.58, metalness: 0.22 });
  const dumpsterLid = new THREE.MeshStandardMaterial({ color: 0x1f6f52, roughness: 0.55, metalness: 0.25 });
  addDumpster(m, 24.2, 21.3, 0.22, { mat: dumpsterGreen, lidMat: dumpsterLid });
  // Bright recycling bins beside the dumpster.
  const binBlue = new THREE.MeshStandardMaterial({ color: 0x2f7fd0, roughness: 0.55, metalness: 0.12 });
  const binYellow = new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.55, metalness: 0.12 });
  for (const [bx, bz, bm, br] of [[21.7, 21.85, binBlue, 0.12], [22.45, 21.9, binYellow, -0.08]]) {
    m.box(0.62, 0.86, 0.62, bm, bx, 0.45, bz, { ry: br, cast: true, receive: true, lod: 1 });
    m.box(0.68, 0.08, 0.68, plazaGold, bx, 0.9, bz, { ry: br, lod: 1 });
    m.box(0.3, 0.05, 0.04, M.metalBlack, bx, 0.96, bz + 0.3, { ry: br, lod: 2 });
    m.addCollider(bx, bz, 0.34, 0.34, 0.95, { tag: 'prop' });
  }
  m.sphere(0.36, M.fabricDark, 22.9, 0.3, 22.0, { sx: 1.15, sy: 0.8, sz: 1.0, lod: 1 });
  m.sphere(0.3, M.fabricDark, 25.6, 0.26, 22.3, { sx: 1.2, sy: 0.8, sz: 0.95, lod: 1 });
  m.sphere(0.26, M.fabricDark, 22.5, 0.22, 22.25, { lod: 2 });
  addCone(m, 6.5, 12.95, { ry: 0.2 });
  addCone(m, 6.95, 13.25, {});
  addCone(m, -11.2, 14.2, { ry: 0.5, tipped: true });
  addCone(m, 15.2, 19.1, { ry: 1.1 });
  addCone(m, -22.5, 19.2, {});

  // Clutter near the entrance
  m.box(0.34, 0.14, 0.24, M.plasticDark, 2.7, 0.09, 11.9, { ry: 0.6, rz: 0.1, lod: 1 }); // abandoned bag
  m.box(0.4, 0.06, 0.3, M.cardboard, -3.8, 0.05, 12.4, { ry: -0.3, lod: 1 });
  m.box(0.28, 0.06, 0.22, M.paper, 1.2, 0.04, 12.6, { ry: 0.8, lod: 2 });
  m.box(0.24, 0.05, 0.2, M.paperYellow, 1.45, 0.05, 12.2, { ry: -0.4, lod: 2 });
  floorDebris(m, rng, 0.4, 11.9, 5, 2.4);
  papers(m, rng, -6.5, 6.5, 12.8, 17.2, 12, { y: 0.035 });
  papers(m, rng, 11, 23, 14.5, 19.5, 7, { y: 0.035 });
  // blood & shell casings around the entrance
  bloodFloor(m, 1.25, 13.9, 1.45, 0.4, 0.72, 1, 0.038);
  bloodFloor(m, 3.6, 16.1, 1.05, 1.8, 0.62, 2, 0.038);
  bloodFloor(m, 7.1, 12.95, 0.95, 2.3, 0.64, 0, 0.038);
  bloodFloor(m, -1.2, 15.45, 0.8, 0.9, 0.55, 1, 0.038);
  for (let i = 0; i < 16; i++) {
    const cx = 1.5 + (rng() - 0.5) * 7.5, cz = 12.7 + rng() * 4.2;
    m.cyl(0.012, 0.012, 0.055, 6, brass, cx, 0.02, cz, { rx: Math.PI / 2, ry: rng() * 3, rz: rng() * 3, lod: 2 });
  }
  // evidence markers
  for (const [mx, mz, mr] of [[1.4, 14.2, 0.4], [3.9, 16.4, 1.1], [7.1, 13.2, 2.0], [-1.5, 15.6, 0.7], [-9.6, 17.3, 1.6]]) {
    m.box(0.14, 0.12, 0.016, M.paperYellow, mx, 0.075, mz, { ry: mr, rx: 0.14, lod: 1 });
    m.box(0.14, 0.12, 0.016, M.paperYellow, mx + 0.02, 0.075, mz + 0.02, { ry: mr + 0.2, rx: -0.14, lod: 1 });
  }
  // body under a sheet near barrier
  addBodyBagFloor(m, -8.9, 19.3, 0.55);
  bloodFloor(m, -8.6, 19.0, 1.5, 0.8, 0.7, 2, 0.04);

  // Sidewalk lamp glints / scattered glass
  glassShards(m, rng, 9.6, 13.3, 6, 2.0);
  glassShards(m, rng, 20.6, 15.3, 5, 1.8);

  // Bright corner planters frame the plaza.
  addPlanter(m, -26.0, 21.6, 1.8, 0.85);
  addPlanter(m, 26.2, 22.0, 1.6, 0.8);
}
