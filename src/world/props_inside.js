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
// Bright interior art-pass helpers (Fortnite-style semi-realistic palette)
// ============================================================================
function insideMats(m) {
  if (m._insideMats) return m._insideMats;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.05, ...o });
  const A = {
    navy: std(0x173a6b, { roughness: 0.55 }),
    blue: std(0x1f6fd1, { roughness: 0.45 }),
    sky: std(0x49b8f2, { roughness: 0.4 }),
    cyan: std(0x38d6e8, { roughness: 0.35, emissive: 0x0b4a5a, emissiveIntensity: 0.35 }),
    orange: std(0xff8a1f, { roughness: 0.5 }),
    amber: std(0xffc23d, { roughness: 0.5 }),
    yellow: std(0xffd84a, { roughness: 0.55 }),
    teal: std(0x1fb89a, { roughness: 0.5 }),
    green: std(0x4fbf5a, { roughness: 0.7 }),
    leaf: std(0x3fae4f, { roughness: 0.8 }),
    leafDark: std(0x237a3b, { roughness: 0.85 }),
    leafLight: std(0x7bd65c, { roughness: 0.8 }),
    coral: std(0xff5d5d, { roughness: 0.55 }),
    purple: std(0x7a5bd6, { roughness: 0.55 }),
    cream: std(0xf4efe2, { roughness: 0.75 }),
    wood: std(0xc98f55, { roughness: 0.72 }),
    woodDark: std(0x7a4f2c, { roughness: 0.78 }),
    white: std(0xf7f9fc, { roughness: 0.5 }),
    steel: std(0xb9c6d6, { roughness: 0.35, metalness: 0.65 }),
    dark: std(0x1d2a3a, { roughness: 0.6 }),
    pot: std(0xd86a3a, { roughness: 0.75 }),
    potBlue: std(0x2c6fb5, { roughness: 0.7 }),
    rugBlue: std(0x245fa8, { roughness: 0.95 }),
    rugOrange: std(0xf58a2b, { roughness: 0.95 }),
    rugCream: std(0xf1e3c2, { roughness: 0.95 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff0c2 }),
  };
  m._insideMats = A;
  return A;
}

function wrapPosterText(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy); yy += lineH; line = word;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

function insidePosterMat(m, key, title, sub, bg, accent, fg = '#ffffff') {
  if (!m._insidePosterCache) m._insidePosterCache = new Map();
  if (m._insidePosterCache.has(key)) return m._insidePosterCache.get(key);
  let mat;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 256; c.height = 384;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 384);
    g.addColorStop(0, bg); g.addColorStop(1, accent);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 384);
    ctx.globalAlpha = 0.16; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(205, 68, 92, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(38, 334, 74, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.88)'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, 236, 364);
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(128, 112, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(128, 112, 33, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 30px Arial, sans-serif'; ctx.fillText(key.slice(0, 2).toUpperCase(), 128, 114);
    ctx.font = '900 30px Arial, sans-serif';
    wrapPosterText(ctx, title, 128, 206, 204, 34);
    ctx.font = '700 18px Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.92)';
    wrapPosterText(ctx, sub, 128, 318, 204, 24);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.14 });
  } else {
    mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(bg), roughness: 0.8 });
  }
  m._insidePosterCache.set(key, mat);
  return mat;
}

function addFramedPoster(m, x, y, z, w, h, ry, key, title, sub, bg, accent, fg = '#ffffff') {
  const A = insideMats(m);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
  m.box(w + 0.14, h + 0.14, 0.055, A.woodDark, 0, 0, -0.035, { parent: g, cast: true, lod: 1 });
  m.box(w + 0.04, h + 0.04, 0.02, A.cream, 0, 0, -0.005, { parent: g, lod: 1 });
  m.plane(w, h, insidePosterMat(m, key, title, sub, bg, accent, fg), 0, 0, 0.012, { parent: g, lod: 1, renderOrder: 1 });
  return g;
}

function addPlant(m, x, z, opts = {}) {
  const A = insideMats(m);
  const s = opts.scale || 1;
  const g = new THREE.Group(); g.position.set(x, opts.y || 0, z); g.rotation.y = opts.ry || 0; m.root.add(g);
  const P = { parent: g, cast: true, receive: true };
  const potMat = opts.potMat || (opts.bluePot ? A.potBlue : A.pot);
  m.cyl(0.26 * s, 0.2 * s, 0.42 * s, 12, potMat, 0, 0.21 * s, 0, P);
  m.cyl(0.29 * s, 0.29 * s, 0.07 * s, 12, A.cream, 0, 0.42 * s, 0, { ...P, lod: 1 });
  m.cyl(0.045 * s, 0.06 * s, 0.55 * s, 8, A.woodDark, 0, 0.7 * s, 0, { ...P, lod: 1 });
  const leaves = [
    [0, 1.08, 0, 0.34, 0.46, 0.34, A.leaf],
    [0.24, 0.95, 0.08, 0.24, 0.34, 0.24, A.leafDark],
    [-0.22, 0.98, -0.06, 0.25, 0.36, 0.25, A.leafLight],
    [0.06, 1.28, -0.1, 0.22, 0.3, 0.22, A.leafLight],
    [-0.08, 1.2, 0.2, 0.2, 0.28, 0.2, A.leaf],
    [0.18, 1.2, -0.2, 0.18, 0.26, 0.18, A.leafDark],
  ];
  for (const [lx, ly, lz, sx, sy, sz, mat] of leaves) {
    m.sphere(0.34 * s, mat, lx * s, ly * s, lz * s, { parent: g, sx: sx / 0.34, sy: sy / 0.34, sz: sz / 0.34, cast: true, lod: 1 });
  }
  if (opts.collide) m.addCollider(x, z, 0.3 * s, 0.3 * s, 1.2 * s, { tag: 'prop' });
  return g;
}

function addFloorLamp(m, x, z, opts = {}) {
  const A = insideMats(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); m.root.add(g);
  const P = { parent: g, cast: true };
  m.cyl(0.22, 0.26, 0.05, 12, A.dark, 0, 0.025, 0, { ...P, lod: 1 });
  m.cyl(0.025, 0.03, 1.55, 8, A.steel, 0, 0.8, 0, { ...P, lod: 1 });
  m.cyl(0.16, 0.28, 0.34, 12, opts.shadeMat || A.amber, 0, 1.68, 0, { ...P, lod: 1 });
  m.cyl(0.13, 0.13, 0.03, 12, A.lamp, 0, 1.5, 0, { parent: g, lod: 1 });
  addGlow(m, x, 1.52, z, 0xffd27a, 1.8, 0.28, 1);
  return g;
}

function addRug(m, x, z, w, d, opts = {}) {
  const A = insideMats(m);
  const y = opts.y || 0.024;
  m.box(w, 0.012, d, opts.mat || A.rugBlue, x, y, z, { lod: 1, receive: true });
  m.box(w - 0.28, 0.014, d - 0.28, opts.inner || A.rugCream, x, y + 0.004, z, { lod: 1, receive: true });
  m.box(w - 0.5, 0.016, d - 0.5, opts.center || A.rugOrange, x, y + 0.008, z, { lod: 1, receive: true });
}

function addWallStripe(m, x1, z1, x2, z2, y, h, mat, thick = 0.035) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const ry = Math.atan2(x2 - x1, z2 - z1);
  m.box(thick, h, len, mat, (x1 + x2) / 2, y, (z1 + z2) / 2, { ry, lod: 1 });
}

function addEvidenceBoard(m, x, y, z, ry, w = 2.2, h = 1.25) {
  const A = insideMats(m);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
  m.box(w + 0.16, h + 0.16, 0.06, A.woodDark, 0, 0, -0.04, { parent: g, cast: true, lod: 1 });
  m.box(w, h, 0.025, A.cream, 0, 0, -0.005, { parent: g, lod: 1 });
  const notes = [
    [-0.32, 0.26, 0.34, 0.24, A.yellow], [0.02, 0.3, 0.3, 0.22, A.sky], [0.34, 0.22, 0.3, 0.26, A.coral],
    [-0.28, -0.04, 0.3, 0.26, A.white], [0.06, -0.02, 0.36, 0.24, A.amber], [0.36, -0.1, 0.26, 0.22, A.leafLight],
    [-0.12, -0.34, 0.34, 0.22, A.sky], [0.26, -0.36, 0.3, 0.2, A.coral],
  ];
  for (const [nx, ny, nw, nh, mat] of notes) {
    m.box(nw, nh, 0.012, mat, nx * w, ny * h, 0.018, { parent: g, lod: 2, rz: (nx * 7 % 0.12) - 0.06 });
    m.box(0.035, 0.035, 0.02, A.coral, nx * w, ny * h + nh * 0.38, 0.026, { parent: g, lod: 2 });
  }
  m.box(w * 0.62, 0.012, 0.012, A.coral, 0.02, 0.12 * h, 0.03, { parent: g, lod: 2, rz: 0.22 });
  m.box(w * 0.5, 0.012, 0.012, A.coral, -0.02, -0.14 * h, 0.03, { parent: g, lod: 2, rz: -0.3 });
  return g;
}

function addLockerRow(m, xs, z, ry, opts = {}) {
  const A = insideMats(m);
  const mats = [A.blue, A.orange, A.teal, A.sky];
  xs.forEach((x, i) => addLocker(m, x, z, ry, { ...opts, mat: mats[i % mats.length], doorMat: A.cream }));
}

// ---- Interior detail helpers ------------------------------------------------
function addWallClock(m, x, y, z, ry = 0) {
  const A = insideMats(m);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
  m.cyl(0.34, 0.34, 0.06, 20, A.dark, 0, 0, 0, { parent: g, rx: Math.PI / 2, lod: 1, cast: true });
  m.cyl(0.27, 0.27, 0.07, 20, A.cream, 0, 0, 0.012, { parent: g, rx: Math.PI / 2, lod: 2 });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    m.box(0.025, i % 3 === 0 ? 0.085 : 0.045, 0.02, A.dark, Math.sin(a) * 0.21, Math.cos(a) * 0.21, 0.06, { parent: g, lod: 2, rz: -a });
  }
  m.box(0.03, 0.16, 0.02, A.dark, 0.025, 0.06, 0.07, { parent: g, lod: 2, rz: -0.45 });
  m.box(0.022, 0.2, 0.02, A.orange, -0.055, 0.02, 0.075, { parent: g, lod: 2, rz: 0.6 });
  m.cyl(0.035, 0.035, 0.03, 10, A.dark, 0, 0, 0.08, { parent: g, rx: Math.PI / 2, lod: 2 });
  return g;
}
function addCeilingVent(m, x, z, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, 3.965, z); g.rotation.y = ry; m.root.add(g);
  m.box(0.8, 0.035, 0.8, m.M.metalBlack, 0, 0, 0, { parent: g, lod: 1 });
  m.box(0.7, 0.025, 0.7, m.M.metal, 0, -0.018, 0, { parent: g, lod: 2 });
  for (let i = -2; i <= 2; i++) m.box(0.62, 0.02, 0.055, m.M.metalBlack, 0, -0.034, i * 0.12, { parent: g, lod: 2 });
  return g;
}
function addExtinguisher(m, x, y, z, ry = 0) {
  const A = insideMats(m);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
  m.box(0.16, 0.06, 0.06, m.M.metalBlack, 0, 0.28, 0.05, { parent: g, lod: 2 });
  m.cyl(0.095, 0.095, 0.46, 12, A.coral, 0, 0, 0.14, { parent: g, lod: 1, cast: true });
  m.sphere(0.095, A.coral, 0, 0.23, 0.14, { parent: g, ws: 10, hs: 6, lod: 2 });
  m.cyl(0.035, 0.045, 0.1, 8, m.M.metalBlack, 0, 0.32, 0.14, { parent: g, lod: 2 });
  m.box(0.15, 0.035, 0.035, m.M.metalBlack, 0.05, 0.37, 0.14, { parent: g, lod: 2 });
  m.box(0.13, 0.16, 0.012, m.M.paper, 0, -0.03, 0.242, { parent: g, lod: 2 });
  return g;
}
function addWastebasket(m, x, z, mat) {
  const A = insideMats(m);
  m.cyl(0.17, 0.14, 0.34, 10, mat || A.steel, x, 0.18, z, { lod: 1, cast: true });
  m.cyl(0.145, 0.145, 0.02, 10, A.dark, x, 0.335, z, { lod: 2 });
}
function addDirectoryStand(m, x, z, ry = 0) {
  const A = insideMats(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  m.cyl(0.28, 0.32, 0.06, 16, A.dark, 0, 0.03, 0, { parent: g, lod: 1, cast: true });
  m.cyl(0.035, 0.045, 1.15, 8, A.steel, 0, 0.6, 0, { parent: g, lod: 1, cast: true });
  m.box(0.86, 0.58, 0.07, A.blue, 0, 1.36, 0.02, { parent: g, lod: 1, cast: true, rx: -0.2 });
  m.box(0.92, 0.06, 0.1, A.amber, 0, 1.66, -0.04, { parent: g, lod: 2, rx: -0.2 });
  m.plane(0.78, 0.5, m.M.sign('calder', 0.24), 0, 1.36, 0.065, { parent: g, lod: 1, renderOrder: 1, rx: -0.2 });
  m.addCollider(x, z, 0.3, 0.3, 1.7, { tag: 'prop' });
  return g;
}
function addUmbrellaStand(m, x, z) {
  const A = insideMats(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); m.root.add(g);
  m.cyl(0.2, 0.18, 0.55, 12, A.steel, 0, 0.275, 0, { parent: g, lod: 1, cast: true });
  m.cyl(0.22, 0.22, 0.05, 12, A.dark, 0, 0.56, 0, { parent: g, lod: 2 });
  const cols = [A.blue, A.coral, A.orange];
  for (let i = 0; i < 3; i++) {
    m.cyl(0.018, 0.018, 0.8, 6, m.M.metalBlack, -0.09 + i * 0.09, 0.76, 0, { parent: g, lod: 2, rz: (i - 1) * 0.16, rx: i === 1 ? 0.08 : -0.05 });
    m.sphere(0.07, cols[i], -0.09 + i * 0.09 - (i - 1) * 0.06, 1.17, 0, { parent: g, lod: 2, ws: 8, hs: 6 });
  }
  m.addCollider(x, z, 0.22, 0.22, 0.75, { tag: 'prop' });
}

// ============================================================================
// LOBBY  x[-7,7] z[1,10]
// ============================================================================
function buildLobby(m) {
  const M = m.M, rng = mulberry32(201);
  const A = insideMats(m);
  // Reception desk against the north-east wall
  addDesk(m, 4.5, 2.38, 0, { w: 3.35, d: 0.95, h: 1.06, mat: A.wood });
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
  // Bright reception front panels and trim
  m.box(0.5, 0.52, 0.045, A.blue, 3.1, 0.7, 2.88, { lod: 1, cast: true });
  m.box(0.5, 0.52, 0.045, A.orange, 5.9, 0.7, 2.88, { lod: 1, cast: true });
  m.box(3.2, 0.08, 0.06, A.amber, 4.5, 1.0, 2.885, { lod: 1 });
  m.box(3.2, 0.07, 0.06, A.blue, 4.5, 0.38, 2.885, { lod: 1 });
  addPlant(m, 5.72, 2.42, { y: 1.09, scale: 0.34, bluePot: true });

  // Columns
  for (const px of [-3.6, 3.6]) {
    m.box(0.56, 4.0, 0.56, M.concrete, px, 2.0, 6.2, { tile: 1.5, receive: true, cast: true });
    m.box(0.72, 0.26, 0.72, M.concreteDark, px, 0.13, 6.2, {});
    m.box(0.72, 0.24, 0.72, M.concreteDark, px, 3.86, 6.2, {});
    m.addCollider(px, 6.2, 0.3, 0.3, 4, { tag: 'pillar' });
  }

  // Reception desk extras, wall clock, directory, umbrella stand, vents and baseboards.
  m.box(0.28, 0.06, 0.22, A.dark, 3.6, 1.15, 2.32, { lod: 1, cast: true });
  m.box(0.25, 0.045, 0.065, A.blue, 3.6, 1.2, 2.24, { lod: 2 });
  m.box(0.2, 0.09, 0.15, A.dark, 3.6, 1.2, 2.36, { lod: 2 });
  m.box(0.32, 0.03, 0.24, M.paper, 5.05, 1.13, 2.42, { ry: -0.2, lod: 2 });
  m.box(0.16, 0.1, 0.12, A.coral, 3.85, 1.15, 2.2, { ry: 0.4, lod: 2 });
  addWallClock(m, -2.7, 3.2, 1.12, 0);
  addDirectoryStand(m, 3.25, 9.1, -0.25);
  addUmbrellaStand(m, -2.85, 9.2);
  addWastebasket(m, 6.55, 3.0, A.blue);
  addCeilingVent(m, -4.4, 3.6);
  addCeilingVent(m, 2.6, 7.7);
  addExtinguisher(m, 6.85, 1.0, 4.95, -Math.PI / 2);
  addWallStripe(m, -6.8, 1.12, -2.8, 1.12, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, 2.8, 1.12, 6.8, 1.12, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, 6.84, 1.4, 6.84, 9.6, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, -6.84, 1.4, -6.84, 4.2, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, -6.84, 6.8, -6.84, 9.6, 0.12, 0.2, A.navy, 0.035);

  // Waiting benches with bright cushions
  addBench(m, -5.05, 8.95, 0, 2.2);
  addBench(m, 5.05, 8.95, 0, 2.2);
  for (const bx of [-5.05, 5.05]) {
    m.box(1.95, 0.07, 0.42, A.orange, bx, 0.53, 8.95, { lod: 1, cast: true });
    m.box(0.9, 0.075, 0.42, A.blue, bx - 0.5, 0.535, 8.95, { lod: 1 });
    m.box(0.9, 0.075, 0.42, A.blue, bx + 0.5, 0.535, 8.95, { lod: 1 });
    m.box(1.9, 0.28, 0.06, A.blue, bx, 0.8, 9.16, { rx: 0.12, lod: 1 });
    m.box(0.55, 0.28, 0.065, A.amber, bx, 0.8, 9.165, { rx: 0.12, lod: 1 });
  }
  addRug(m, 0, 7.15, 4.6, 2.8, { mat: A.rugBlue, inner: A.rugCream, center: A.rugOrange });
  addPlant(m, -3.05, 5.5, { scale: 1.05, bluePot: true });
  addPlant(m, 3.05, 5.5, { scale: 1.05 });
  addPlant(m, -6.25, 9.35, { scale: 0.95, bluePot: true });
  addPlant(m, 6.25, 9.35, { scale: 0.95 });
  addFloorLamp(m, -6.2, 7.55);
  addFloorLamp(m, 6.2, 7.55, { shadeMat: A.blue });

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

  // Colorful framed posters, wall stripes and a bright welcome board
  addFramedPoster(m, -4.55, 2.2, 1.16, 0.82, 1.1, 0, 'NW', 'NIGHT WATCH', 'SECTOR 13', '#173a6b', '#38d6e8');
  addFramedPoster(m, 3.05, 1.95, 1.16, 0.75, 0.95, 0, 'CP', 'COMMUNITY', 'SAFETY FIRST', '#ff8a1f', '#ffd84a');
  addFramedPoster(m, -6.8, 2.15, 7.05, 0.82, 1.12, Math.PI / 2, 'PD', 'STAY ALERT', 'CALDER PD', '#1f6fd1', '#ff8a1f');
  addFramedPoster(m, -6.8, 2.15, 8.6, 0.82, 1.12, Math.PI / 2, 'P13', 'PRECINCT 13', 'CALDER POLICE', '#1fb89a', '#173a6b');
  addWallStripe(m, -6.82, 1.3, -6.82, 4.2, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, -6.82, 1.3, -6.82, 4.2, 1.04, 0.05, A.orange, 0.03);
  addWallStripe(m, -6.82, 6.8, -6.82, 9.7, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, -6.82, 6.8, -6.82, 9.7, 1.04, 0.05, A.orange, 0.03);
  addWallStripe(m, 6.82, 1.3, 6.82, 6.6, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, 6.82, 1.3, 6.82, 6.6, 1.04, 0.05, A.orange, 0.03);
  addWallStripe(m, 6.82, 8.6, 6.82, 9.7, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, 6.82, 8.6, 6.82, 9.7, 1.04, 0.05, A.orange, 0.03);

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
  addFixture(m, 'lobby_main', 0.9, 3.94, 6.2, { len: 1.55, color: [1.0, 0.93, 0.78], glowScale: 3.4, glowOpacity: 0.3 });
  addFixture(m, 'lobby_reception', 4.45, 3.94, 3.15, { len: 1.15, color: [1.0, 0.9, 0.72], glowScale: 2.2, glowOpacity: 0.22, glowLod: 1 });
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
  const A = insideMats(m);
  // Cubicle block (south side)
  addDesk(m, -16.05, 8.15, 0, { w: 2.25, d: 1.0, h: 0.76, mat: A.wood });
  addDesk(m, -13.35, 8.15, 0, { w: 2.25, d: 1.0, h: 0.76, mat: A.wood });
  // partition panels around the cubicles
  m.box(6.1, 1.25, 0.08, A.woodDark, -14.72, 0.63, 7.5, { cast: true });
  m.box(5.86, 0.82, 0.025, A.blue, -14.72, 0.72, 7.45, { lod: 1 });
  m.box(6.1, 0.08, 0.1, A.orange, -14.72, 1.28, 7.5, { lod: 1, cast: true });
  for (const px of [-17.79, -11.65]) {
    m.box(0.08, 1.25, 1.95, A.woodDark, px, 0.63, 8.45, { cast: true });
    m.box(0.025, 0.82, 1.72, px < -15 ? A.teal : A.blue, px + (px < -15 ? 0.045 : -0.045), 0.72, 8.45, { lod: 1 });
    m.box(0.1, 0.08, 1.95, A.orange, px, 1.28, 8.45, { lod: 1 });
  }
  addRug(m, -14.7, 8.65, 5.3, 1.55, { mat: A.rugBlue, inner: A.rugCream, center: A.rugOrange });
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
  // Desk pedestals, task lamps, mugs, bins, coat rack, clock, vents and baseboards.
  for (const dx of [-16.05, -13.35]) {
    m.box(0.58, 0.6, 0.42, A.woodDark, dx + 0.62, 0.34, 8.42, { lod: 1, cast: true });
    for (let i = 0; i < 3; i++) {
      m.box(0.46, 0.15, 0.03, A.wood, dx + 0.62, 0.18 + i * 0.19, 8.64, { lod: 2 });
      m.box(0.15, 0.025, 0.035, A.steel, dx + 0.62, 0.18 + i * 0.19, 8.665, { lod: 2 });
    }
  }
  for (const [lx, lmat] of [[-16.82, A.orange], [-12.6, A.blue]]) {
    m.cyl(0.09, 0.11, 0.03, 10, A.dark, lx, 0.785, 8.05, { lod: 2, cast: true });
    m.cyl(0.018, 0.018, 0.38, 6, A.steel, lx, 0.96, 8.05, { lod: 2, rz: 0.18 });
    m.cyl(0.11, 0.16, 0.13, 10, lmat, lx - 0.06, 1.16, 8.05, { lod: 2, rx: 0.3 });
    m.sphere(0.06, A.lamp, lx - 0.06, 1.11, 8.02, { lod: 2, ws: 8, hs: 6 });
    addGlow(m, lx - 0.06, 1.1, 8.02, 0xffd27a, 1.1, 0.22, 1);
  }
  for (const [mx, mz, mm] of [[-15.55, 8.34, A.blue], [-13.85, 8.42, A.coral], [-15.88, 8.5, A.white]]) {
    m.cyl(0.045, 0.04, 0.1, 10, mm, mx, 0.81, mz, { lod: 2 });
    m.box(0.15, 0.025, 0.015, A.dark, mx + 0.12, 0.79, mz + 0.06, { ry: 0.5, lod: 2 });
  }
  addWastebasket(m, -15.0, 9.28, A.orange);
  addWastebasket(m, -12.35, 9.3, A.steel);
  // Coat rack near the breaker wall.
  m.cyl(0.26, 0.3, 0.05, 12, A.dark, -18.15, 0.025, 3.85, { lod: 1, cast: true });
  m.cyl(0.035, 0.045, 1.85, 8, A.woodDark, -18.15, 0.95, 3.85, { lod: 1, cast: true });
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2;
    m.sphere(0.055, A.steel, -18.15 + Math.sin(a) * 0.2, 1.82, 3.85 + Math.cos(a) * 0.2, { lod: 2, ws: 8, hs: 6 });
  }
  m.box(0.42, 0.72, 0.22, A.navy, -18.05, 1.34, 3.85, { lod: 1, cast: true, ry: 0.3 });
  m.box(0.34, 0.42, 0.18, A.orange, -17.99, 1.42, 3.78, { lod: 2, ry: -0.2 });
  m.addCollider(-18.15, 3.85, 0.24, 0.24, 1.9, { tag: 'prop' });
  addWallClock(m, -10.2, 3.2, 1.12, 0);
  addCeilingVent(m, -9.4, 3.7);
  addCeilingVent(m, -16.8, 5.8);
  addExtinguisher(m, -7.16, 1.0, 4.5, -Math.PI / 2);
  addWallStripe(m, -18.6, 1.12, -7.4, 1.12, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, -18.62, 1.3, -18.62, 9.6, 0.12, 0.2, A.navy, 0.035);
  // blood on the cubicle partition
  graffitiZ(m, 'handprints', -14.5, 1.18, 7.43, 1.9, 0.95, -1, 0.8);
  m.plane(0.21, 0.3, M.paper, -15.6, 1.02, 7.43, { ry: Math.PI, lod: 2, renderOrder: 1 });
  m.plane(0.21, 0.3, M.paperYellow, -14.95, 0.98, 7.43, { ry: Math.PI, rz: 0.1, lod: 2, renderOrder: 1 });

  // Filing cabinets along the corridor wall
  const cabinet = (x, z, ry = 0) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
    const frontMat = [A.blue, A.teal, A.orange, A.sky][Math.floor(Math.abs(x) * 3) % 4];
    m.box(0.66, 1.36, 0.5, A.steel, 0, 0.68, 0, { parent: g, cast: true, receive: true });
    for (let i = 0; i < 4; i++) {
      m.box(0.58, 0.29, 0.025, frontMat, 0, 0.22 + i * 0.32, 0.262, { parent: g, lod: 1 });
      m.box(0.2, 0.03, 0.035, A.amber, 0, 0.28 + i * 0.32, 0.285, { parent: g, lod: 2 });
    }
    colliderRot(m, x, z, 0.68, 0.52, 1.38, ry, { tag: 'furniture' });
  };
  cabinet(-17.5, 1.5); cabinet(-16.78, 1.5); cabinet(-9.25, 1.5); cabinet(-8.53, 1.5);
  m.box(0.26, 0.035, 0.34, M.paper, -16.78, 1.38, 1.48, { ry: 0.2, lod: 2 });
  m.box(0.2, 0.03, 0.28, M.paperYellow, -9.25, 1.38, 1.5, { ry: -0.15, lod: 2 });

  // Copier
  m.box(1.12, 0.96, 0.72, A.white, -10.15, 0.48, 2.14, { cast: true, receive: true });
  m.box(1.04, 0.08, 0.64, A.dark, -10.15, 1.0, 2.14, { lod: 1 });
  m.box(1.0, 0.12, 0.03, A.blue, -10.15, 0.72, 2.51, { lod: 1 });
  m.box(0.4, 0.02, 0.28, M.paper, -10.15, 1.05, 2.14, { lod: 2 });
  m.box(0.24, 0.14, 0.03, A.dark, -9.82, 0.84, 2.5, { lod: 1 });
  m.box(0.08, 0.03, 0.012, M.emitGreen, -9.86, 0.87, 2.52, { lod: 2 });
  m.addCollider(-10.15, 2.14, 0.58, 0.38, 1.04, { tag: 'furniture' });

  // Water cooler
  m.cyl(0.22, 0.24, 0.95, 12, A.white, -8.0, 0.48, 1.62, { cast: true });
  m.cyl(0.17, 0.19, 0.42, 12, A.sky, -8.0, 1.2, 1.62, { lod: 1 });
  m.box(0.16, 0.12, 0.06, A.orange, -8.0, 0.82, 1.86, { lod: 1 });
  m.addCollider(-8.0, 1.62, 0.23, 0.23, 1.4, { tag: 'prop' });

  // Breaker panel (mission 1 objective) on west wall
  m.interactAnchors.breaker = { x: -18.05, z: 2.7, y: 1.45 };
  m.box(0.18, 1.18, 1.02, A.steel, -18.8, 1.5, 2.7, { cast: true });
  m.box(0.03, 1.0, 0.86, A.blue, -18.7, 1.5, 2.7, { lod: 0 });
  m.box(0.035, 0.07, 1.14, A.amber, -18.69, 2.12, 2.7, { lod: 1 });
  m.box(0.035, 0.07, 1.14, A.amber, -18.69, 0.88, 2.7, { lod: 1 });
  m.box(0.035, 1.3, 0.07, A.amber, -18.69, 1.5, 2.16, { lod: 1 });
  m.box(0.035, 1.3, 0.07, A.amber, -18.69, 1.5, 3.24, { lod: 1 });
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
  m.box(0.05, 1.35, 2.55, A.woodDark, -18.74, 2.02, 7.1, { lod: 0 });
  m.box(0.025, 1.2, 2.38, A.white, -18.7, 2.02, 7.1, { lod: 0 });
  const markerMats = [A.blue, A.coral, A.green, A.orange, A.purple];
  for (let i = 0; i < 5; i++) m.box(0.012, 0.018, 0.55 + rng() * 0.9, markerMats[i], -18.68, 2.46 - i * 0.18, 6.9 + (rng() - 0.5) * 0.7, { lod: 2, ry: (rng() - 0.5) * 0.15 });
  posterX(m, 'missing', -18.68, 1.95, 8.0, 0.36, 0.52, 1, 0.06, { lod: 1 });
  addFramedPoster(m, -18.7, 2.2, 3.85, 0.72, 0.98, Math.PI / 2, 'BP', 'BULLPEN', 'CALDER PD', '#1f6fd1', '#ff8a1f');
  addEvidenceBoard(m, -7.21, 2.1, 8.2, -Math.PI / 2, 1.9, 1.1);
  addPlant(m, -18.2, 9.35, { scale: 0.95, bluePot: true });
  addPlant(m, -7.8, 9.35, { scale: 0.95 });
  addFloorLamp(m, -18.15, 5.95, { shadeMat: A.blue });
  addWallStripe(m, -18.6, 1.17, -14.7, 1.17, 1.2, 0.12, A.blue, 0.03);
  addWallStripe(m, -18.6, 1.17, -14.7, 1.17, 1.06, 0.05, A.orange, 0.03);
  addWallStripe(m, -13.2, 1.17, -7.4, 1.17, 1.2, 0.12, A.blue, 0.03);
  addWallStripe(m, -13.2, 1.17, -7.4, 1.17, 1.06, 0.05, A.orange, 0.03);
  signZ(m, 'bullpen', -13.1, 3.0, 1.16, 2.0, 0.56, 1, { glow: 0.5 });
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
  addFixture(m, 'bullpen_main', -13.1, 3.94, 4.55, { len: 1.45, color: [0.96, 0.98, 1.0], glowScale: 2.9, glowOpacity: 0.25, extra: true });
  addFixture(m, 'bullpen_bad', -15.5, 3.94, 8.5, { len: 1.15, color: [0.86, 0.92, 0.98], glowScale: 2.2, glowOpacity: 0.16, extra: true });
}
// ============================================================================
// BRIEFING ROOM x[7,19] z[1,5.5]
// ============================================================================
function buildBriefing(m) {
  const M = m.M, rng = mulberry32(223);
  const A = insideMats(m);
  // Big emergency TV on the east wall
  m.box(0.1, 2.06, 3.46, A.dark, 18.7, 2.24, 3.25, { cast: true });
  m.box(0.12, 0.1, 3.7, A.blue, 18.68, 3.32, 3.25, { lod: 1 });
  m.box(0.12, 0.1, 3.7, A.orange, 18.68, 1.16, 3.25, { lod: 1 });
  screenPlane(m, 'emergency', 18.635, 2.24, 3.25, 3.12, 1.82, -Math.PI / 2, 0.95);
  addGlow(m, 18.2, 2.24, 3.25, 0x6f9cd6, 3.6, 0.2, 1);
  // small wall speakers
  m.box(0.12, 0.28, 0.2, M.metalBlack, 18.7, 3.45, 2.1, { lod: 1 });
  m.box(0.12, 0.28, 0.2, M.metalBlack, 18.7, 3.45, 4.4, { lod: 1 });

  // Conference table and chairs
  addRug(m, 15.3, 3.55, 4.5, 2.45, { mat: A.rugBlue, inner: A.rugCream, center: A.rugOrange });
  addTable(m, 15.3, 3.55, 0, { w: 3.45, d: 1.25, h: 0.76, mat: A.wood });
  const chairMats = [A.blue, A.orange, A.teal, A.sky, A.coral, A.blue, A.teal];
  const chairs = [
    [13.95, 2.72, Math.PI], [15.3, 2.68, Math.PI + 0.06], [16.65, 2.72, Math.PI - 0.04],
    [14.05, 4.44, 0.03], [15.35, 4.46, -0.05], [16.7, 4.42, 0.08], [13.0, 3.55, Math.PI / 2],
  ];
  chairs.forEach(([cx, cz, cr], i) => addChair(m, cx, cz, cr, { mat: chairMats[i % chairMats.length] }));
  addChair(m, 17.55, 4.35, 0.6, { tipped: true, mat: A.coral });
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

  // Lockers on the north wall (bright color-blocked doors)
  const lockers = [16.2, 16.91, 17.62, 18.33];
  addLockerRow(m, lockers, 1.46, 0, { h: 2.0, d: 0.48, w: 0.69 });
  addEvidenceBoard(m, 13.8, 2.1, 1.16, 0, 2.6, 1.2);
  addPlant(m, 7.8, 4.9, { scale: 0.95, bluePot: true });
  addPlant(m, 18.2, 4.9, { scale: 0.95 });
  addFloorLamp(m, 7.8, 1.85, { shadeMat: A.blue });
  addFramedPoster(m, 7.9, 2.2, 5.3, 0.72, 0.98, Math.PI, 'BR', 'BRIEFING', 'SRT TEAM 7', '#173a6b', '#38d6e8');
  addFramedPoster(m, 17.9, 2.2, 5.3, 0.78, 1.05, Math.PI, 'SR', 'STAY READY', 'CALDER PD', '#ff8a1f', '#ffd84a');
  addWallStripe(m, 7.3, 5.33, 11.7, 5.33, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, 7.3, 5.33, 11.7, 5.33, 1.04, 0.05, A.orange, 0.03);
  addWallStripe(m, 13.2, 5.33, 18.7, 5.33, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, 13.2, 5.33, 18.7, 5.33, 1.04, 0.05, A.orange, 0.03);

  // Cork board / tactical board on the west wall
  m.box(0.05, 1.45, 2.75, A.woodDark, 7.17, 2.05, 3.15, {});
  m.box(0.025, 1.25, 2.52, A.cream, 7.21, 2.05, 3.15, { lod: 1 });
  posterX(m, 'missing', 7.24, 2.25, 2.35, 0.5, 0.75, 1, -0.03);
  posterX(m, 'curfew', 7.24, 2.12, 3.05, 0.56, 0.74, 1, 0.04);
  for (let i = 0; i < 4; i++) {
    m.box(0.06, 0.03, 0.8 + rng() * 0.5, M.plasticRed, 7.25, 2.3 - i * 0.22, 3.6 + (i % 2) * 0.25, { rz: (rng() - 0.5) * 0.5, lod: 2 });
  }

  // Credenza with coffee station, ceiling projector, clock, vent, bin and baseboards.
  // Placed east of the briefing-room door (gap x 10.4-11.7) so the doorway is not blocked.
  m.box(2.2, 0.78, 0.45, A.wood, 14.6, 0.42, 1.43, { cast: true, lod: 1 });
  m.box(2.24, 0.05, 0.5, A.woodDark, 14.6, 0.83, 1.43, { lod: 1 });
  for (const dx of [13.9, 14.6, 15.3]) {
    m.box(0.62, 0.3, 0.03, A.blue, dx, 0.28, 1.665, { lod: 2 });
    m.box(0.16, 0.025, 0.035, A.steel, dx, 0.34, 1.69, { lod: 2 });
    m.box(0.62, 0.3, 0.03, A.orange, dx, 0.61, 1.665, { lod: 2 });
    m.box(0.16, 0.025, 0.035, A.steel, dx, 0.67, 1.69, { lod: 2 });
  }
  m.box(0.36, 0.48, 0.34, A.dark, 13.85, 1.09, 1.4, { cast: true, lod: 1 });
  m.box(0.28, 0.22, 0.02, A.steel, 13.85, 1.12, 1.58, { lod: 2 });
  m.box(0.24, 0.04, 0.22, A.steel, 13.85, 0.89, 1.6, { lod: 2 });
  m.cyl(0.1, 0.08, 0.16, 10, A.steel, 13.85, 0.99, 1.6, { lod: 2 });
  m.cyl(0.05, 0.045, 0.11, 10, A.white, 14.4, 0.91, 1.46, { lod: 2 });
  m.cyl(0.05, 0.045, 0.11, 10, A.white, 14.53, 0.91, 1.5, { lod: 2 });
  m.cyl(0.07, 0.07, 0.3, 10, A.steel, 15.55, 1.0, 1.45, { lod: 2, cast: true });
  m.box(0.28, 0.18, 0.2, A.teal, 15.25, 0.95, 1.46, { lod: 2 });
  m.cyl(0.05, 0.05, 0.02, 10, A.orange, 14.78, 0.87, 1.55, { lod: 2 });
  m.addCollider(14.6, 1.43, 1.12, 0.26, 0.9, { tag: 'furniture' });
  m.cyl(0.035, 0.035, 0.42, 8, A.steel, 13.2, 3.8, 3.25, { lod: 1 });
  m.box(0.42, 0.16, 0.34, A.dark, 13.2, 3.56, 3.25, { lod: 1, cast: true });
  m.cyl(0.06, 0.07, 0.08, 12, A.steel, 13.44, 3.56, 3.25, { rz: Math.PI / 2, lod: 2 });
  m.sphere(0.035, A.lamp, 13.49, 3.56, 3.25, { lod: 2, ws: 8, hs: 6 });
  addGlow(m, 13.5, 3.56, 3.25, 0xbfe4ff, 0.9, 0.2, 1);
  addWallClock(m, 10.5, 3.15, 5.34, Math.PI);
  addCeilingVent(m, 9.0, 2.3);
  addCeilingVent(m, 16.6, 2.6);
  addWastebasket(m, 12.0, 4.9, A.blue);
  addExtinguisher(m, 12.05, 1.0, 1.14, 0);
  addWallStripe(m, 7.2, 5.32, 11.7, 5.32, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, 13.2, 5.32, 18.7, 5.32, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, 7.2, 1.12, 12.3, 1.12, 0.12, 0.2, A.navy, 0.035);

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
  addFixture(m, 'briefing_main', 11.4, 3.94, 3.2, { len: 1.25, color: [0.96, 0.97, 1.0], glowScale: 2.4, glowOpacity: 0.16, extra: true });
  addFixture(m, 'briefing_flicker', 8.9, 3.94, 4.4, { len: 1.2, color: [0.9, 0.94, 0.98], glowScale: 2.0, glowOpacity: 0.14, extra: true });
}

// ============================================================================
// EVIDENCE LOCKUP x[7,19] z[5.5,10]
// ============================================================================
function buildEvidence(m) {
  const M = m.M, rng = mulberry32(227);
  const A = insideMats(m);
  // Shelving along the south wall
  for (let i = 0; i < 4; i++) addShelf(m, 9.95 + i * 2.02, 9.36, 0, { w: 1.98, d: 0.62, h: 2.25, seed: 301 + i, mat: A.steel, shelfMat: i % 2 ? A.teal : A.blue });
  // Freestanding shelf north-east
  addShelf(m, 16.45, 6.2, 0, { w: 3.45, d: 0.6, h: 2.1, seed: 311, mat: A.steel, shelfMat: A.blue });
  // Evidence examination table
  addRug(m, 10.25, 6.45, 2.8, 1.6, { mat: A.rugBlue, inner: A.rugCream, center: A.rugOrange });
  addTable(m, 10.25, 6.15, 0, { w: 1.8, d: 0.8, h: 0.85, mat: A.white, legMat: A.steel });
  m.box(1.8, 0.05, 0.06, A.blue, 10.25, 0.84, 6.55, { lod: 1 });
  m.box(0.06, 0.05, 0.8, A.orange, 11.15, 0.84, 6.15, { lod: 1 });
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
  m.cyl(0.015, 0.015, 0.34, 6, A.steel, 9.25, 0.9, 5.9, { lod: 2 });
  m.cyl(0.1, 0.13, 0.08, 10, A.amber, 9.22, 1.04, 5.9, { lod: 2 });
  addGlow(m, 9.22, 1.02, 5.9, 0xffd27a, 1.2, 0.25, 1);

  // Evidence pegboard, rolling cart, tripod camera, clock, vents, boxes and baseboards.
  m.box(2.4, 1.1, 0.06, A.woodDark, 14.6, 2.08, 5.62, { lod: 1, cast: true });
  m.box(2.26, 0.96, 0.03, A.cream, 14.6, 2.08, 5.655, { lod: 1 });
  for (let i = 0; i < 5; i++) {
    const bx = 13.62 + i * 0.49, by = 2.08 + (i % 2 ? -0.09 : 0.06), br = i % 2 ? 0.06 : -0.05;
    m.box(0.32, 0.4, 0.035, i % 2 ? M.plasticBlue : A.white, bx, by, 5.685, { lod: 2, rz: br });
    m.box(0.24, 0.28, 0.02, M.paper, bx, by, 5.71, { lod: 2, rz: br });
    m.box(0.06, 0.035, 0.03, A.coral, bx, by + 0.22, 5.69, { lod: 2 });
  }
  // Rolled south of the evidence-link doorway (gap x 11.8-13.1 at z=5.5) so the doorway stays passable.
  for (let i = 0; i < 2; i++) m.box(0.72, 0.05, 0.5, A.steel, 12.2, i ? 0.22 : 0.62, 7.6, { lod: 1, cast: true });
  for (const sx of [-0.32, 0.32]) for (const sz of [-0.21, 0.21]) m.box(0.04, 0.6, 0.04, A.dark, 12.2 + sx, 0.42, 7.6 + sz, { lod: 2 });
  for (const sx of [-0.33, 0.33]) {
    m.cyl(0.07, 0.07, 0.04, 10, A.dark, 12.2 + sx, 0.08, 7.44, { rx: Math.PI / 2, lod: 2 });
    m.cyl(0.07, 0.07, 0.04, 10, A.dark, 12.2 + sx, 0.08, 7.76, { rx: Math.PI / 2, lod: 2 });
  }
  m.box(0.42, 0.28, 0.32, M.cardboard, 12.12, 0.8, 7.6, { ry: 0.15, lod: 1, cast: true });
  m.box(0.36, 0.22, 0.28, M.cardboard, 12.28, 0.8, 7.63, { ry: -0.2, lod: 2 });
  m.box(0.44, 0.18, 0.3, M.paperYellow, 12.1, 0.36, 7.6, { ry: 0.1, lod: 2 });
  m.addCollider(12.2, 7.6, 0.4, 0.3, 0.95, { tag: 'prop' });
  // Tripod evidence camera near the shelves.
  m.cyl(0.025, 0.03, 0.9, 8, A.dark, 14.7, 0.55, 8.55, { lod: 1 });
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    m.box(0.04, 0.95, 0.04, A.dark, 14.7 + Math.sin(a) * 0.14, 0.47, 8.55 + Math.cos(a) * 0.14, { lod: 2, rx: Math.cos(a) * 0.3, rz: -Math.sin(a) * 0.3 });
  }
  m.box(0.24, 0.17, 0.17, A.dark, 14.7, 1.05, 8.55, { lod: 1, cast: true });
  m.cyl(0.06, 0.07, 0.12, 12, A.steel, 14.7, 1.05, 8.67, { rx: Math.PI / 2, lod: 2 });
  m.sphere(0.02, M.emitRed, 14.62, 1.12, 8.64, { lod: 2, ws: 8, hs: 6 });
  addGlow(m, 14.62, 1.12, 8.65, 0xff2a18, 0.45, 0.3, 1);
  m.addCollider(14.7, 8.55, 0.24, 0.24, 1.2, { tag: 'prop' });
  addWallClock(m, 14.6, 3.28, 5.62, 0);
  addCeilingVent(m, 8.9, 6.2);
  addCeilingVent(m, 15.9, 8.7);
  addWastebasket(m, 8.5, 6.9, A.orange);
  for (const [bx, bm] of [[9.75, M.cardboard], [12.05, A.white], [14.05, M.cardboard], [15.95, A.yellow]]) {
    m.box(0.46, 0.3, 0.4, bm, bx, 2.4, 9.34, { ry: (bx % 2 ? 0.12 : -0.08), lod: 1, cast: true });
    m.box(0.2, 0.04, 0.012, M.paper, bx, 2.4, 9.115, { lod: 2 });
  }
  addWallStripe(m, 7.3, 5.62, 11.7, 5.62, 0.12, 0.2, A.navy, 0.035);
  addWallStripe(m, 13.2, 5.62, 18.7, 5.62, 0.12, 0.2, A.navy, 0.035);

  // Evidence lockers on the east wall, south of exit door
  addLocker(m, 18.36, 9.02, -Math.PI / 2, { h: 2.0, w: 1.25, d: 0.48, mat: A.blue, doorMat: A.cream });
  // Crates near the lobby arch
  addCrate(m, 8.05, 9.14, 0.1, { w: 0.82, h: 0.7, d: 0.8, lod: 1, mat: A.wood, slatMat: A.woodDark });
  addCrate(m, 8.1, 9.16, 0.35, { w: 0.6, h: 0.42, d: 0.55, y: 0.7, collide: false, lod: 1, mat: A.wood, slatMat: A.woodDark });
  // A stack of archive boxes by the north shelf
  m.box(0.46, 0.3, 0.34, M.cardboard, 14.15, 0.16, 6.15, { ry: 0.15, lod: 1 });
  m.box(0.44, 0.26, 0.32, M.cardboard, 14.16, 0.44, 6.16, { ry: -0.12, lod: 1 });

  // Signage
  signX(m, 'evidence', 7.14, 3.25, 7.6, 2.15, 0.6, 1, { glow: 0.5 });
  signX(m, 'exit', 18.75, 2.72, 7.65, 1.1, 0.36, -1, { glow: 0.85 });
  addGlow(m, 18.55, 2.68, 7.65, 0x62ffa6, 1.4, 0.2, 1);
  m.plane(1.3, 0.3, M.sign('authorized', 0.3), 11.0, 2.0, 5.635, { lod: 1, renderOrder: 1 });
  addEvidenceBoard(m, 12.5, 3.15, 9.72, Math.PI, 2.6, 0.95);
  addFramedPoster(m, 8.4, 2.55, 5.64, 0.8, 1.05, 0, 'EV', 'EVIDENCE', 'LOCKUP', '#173a6b', '#38d6e8');
  addFramedPoster(m, 17.3, 2.55, 5.64, 0.8, 1.05, 0, 'CC', 'CHAIN OF CUSTODY', 'CALDER PD', '#1fb89a', '#173a6b');
  addFramedPoster(m, 7.21, 2.2, 6.25, 0.8, 1.05, Math.PI / 2, 'SE', 'SECURE', 'EVIDENCE', '#ff8a1f', '#ffd84a');
  addPlant(m, 18.5, 5.9, { scale: 0.9, bluePot: true });
  addPlant(m, 7.7, 5.95, { scale: 0.9 });
  addFloorLamp(m, 11.45, 6.85, { shadeMat: A.blue });
  addWallStripe(m, 7.3, 5.64, 11.7, 5.64, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, 7.3, 5.64, 11.7, 5.64, 1.04, 0.05, A.orange, 0.03);
  addWallStripe(m, 13.2, 5.64, 18.7, 5.64, 1.18, 0.12, A.blue, 0.03);
  addWallStripe(m, 13.2, 5.64, 18.7, 5.64, 1.04, 0.05, A.orange, 0.03);
  m.box(0.05, 0.012, 2.4, A.yellow, 12.4, 0.042, 7.85, { ry: 0.35, lod: 1 });
  m.box(0.05, 0.012, 1.5, A.blue, 14.2, 0.042, 7.25, { ry: -0.5, lod: 1 });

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
  addFixture(m, 'evidence_bad', 12.9, 3.94, 7.7, { len: 1.25, color: [0.82, 0.88, 0.94], glowScale: 2.0, glowOpacity: 0.14, extra: true });
  registerFakeFlicker(m, 'evidence_bad', 'bad', 5.4);
  addFixture(m, 'evidence_dim', 8.6, 3.94, 7.4, { len: 1.0, color: [0.68, 0.74, 0.8], glowScale: 1.4, glowOpacity: 0.1 });
}

export function buildInteriorsSouth(m) {
  buildLobby(m);
  buildBullpen(m);
  buildBriefing(m);
  buildEvidence(m);
}
