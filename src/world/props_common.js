// Reusable prop builders and decoration helpers for the world.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';

const M_ = { cache: new Map() };

export function addGlow(m, x, y, z, color, scale = 2.5, opacity = 0.45, lod = 0) {
  const c = new THREE.Color(color);
  const mat = new THREE.SpriteMaterial({
    map: m.texPack.U.glow, color: c, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
  });
  const s = new THREE.Sprite(mat);
  s.position.set(x, y, z);
  s.scale.set(scale, scale, 1);
  s.userData.baseOpacity = opacity;
  const parent = lod === 'extra' ? m.detailRoot : lod === 1 ? m.detailRoot : lod === 2 ? m.fineRoot : m.propsRoot;
  parent.add(s);
  return s;
}

export function colliderRot(m, x, z, w, d, h, ry = 0, opts = {}) {
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
  return m.addCollider(x, z, hx, hz, h, opts);
}

// ---- Wall-mounted planes ----------------------------------------------------
export function signZ(m, key, x, y, z, w, h, nz = 1, opts = {}) {
  const mat = opts.basic ? m.M.basicSign(key) : m.M.sign(key, opts.glow !== undefined ? opts.glow : 0.45);
  return m.plane(w, h, mat, x, y, z + nz * 0.025, { ry: nz > 0 ? 0 : Math.PI, rz: opts.tilt || 0, lod: 'struct', renderOrder: 2 });
}
export function signX(m, key, x, y, z, w, h, nx = 1, opts = {}) {
  const mat = opts.basic ? m.M.basicSign(key) : m.M.sign(key, opts.glow !== undefined ? opts.glow : 0.45);
  return m.plane(w, h, mat, x + nx * 0.025, y, z, { ry: nx > 0 ? Math.PI / 2 : -Math.PI / 2, rz: opts.tilt || 0, lod: 'struct', renderOrder: 2 });
}
export function posterZ(m, key, x, y, z, w, h, nz = 1, tilt = 0, opts = {}) {
  return m.plane(w, h, m.M.poster(key, opts.glow !== undefined ? opts.glow : 0.12), x, y, z + nz * 0.02, { ry: nz > 0 ? 0 : Math.PI, rz: tilt, lod: opts.lod || 0, renderOrder: 1 });
}
export function posterX(m, key, x, y, z, w, h, nx = 1, tilt = 0, opts = {}) {
  return m.plane(w, h, m.M.poster(key, opts.glow !== undefined ? opts.glow : 0.12), x + nx * 0.02, y, z, { ry: nx > 0 ? Math.PI / 2 : -Math.PI / 2, rz: tilt, lod: opts.lod || 0, renderOrder: 1 });
}
export function graffitiZ(m, key, x, y, z, w, h, nz = 1, opacity = 0.86, opts = {}) {
  return m.plane(w, h, m.M.graffiti(key, opacity), x, y, z + nz * 0.015, { ry: nz > 0 ? 0 : Math.PI, rz: opts.tilt || 0, lod: opts.lod || 0, renderOrder: 1 });
}
export function graffitiX(m, key, x, y, z, w, h, nx = 1, opacity = 0.86, opts = {}) {
  return m.plane(w, h, m.M.graffiti(key, opacity), x + nx * 0.015, y, z, { ry: nx > 0 ? Math.PI / 2 : -Math.PI / 2, rz: opts.tilt || 0, lod: opts.lod || 0, renderOrder: 1 });
}
export function screenPlane(m, key, x, y, z, w, h, ry = 0, gain = 0.9, opts = {}) {
  return m.plane(w, h, m.M.screen(key, gain), x, y, z, { ry, rx: opts.rx || 0, rz: opts.rz || 0, lod: opts.lod || 0, renderOrder: 1 });
}

// ---- Floor decals -----------------------------------------------------------
export function bloodMat(m, variant = 0, opacity = 0.82) {
  const key = `blood|${variant}|${opacity}`;
  if (!m._decalCache) m._decalCache = new Map();
  let mat = m._decalCache.get(key);
  if (!mat) { mat = m.M.decal(m.texPack.U.bloodSplat[variant % 3], opacity); m._decalCache.set(key, mat); }
  return mat;
}
export function bloodFloor(m, x, z, size = 1.3, rot = 0, opacity = 0.82, variant = 0, y = 0.045) {
  return m.plane(size, size, bloodMat(m, variant, opacity), x, y, z, { rx: -Math.PI / 2, rz: rot, lod: 1, renderOrder: 2 });
}
export function bloodWallZ(m, x, y, z, size = 1.1, nz = 1, rot = 0, variant = 1, opacity = 0.7) {
  const mat = bloodMat(m, variant, opacity).clone(); mat.side = THREE.DoubleSide; mat.map = m.texPack.U.bloodSplat[2];
  return m.plane(size, size, mat, x, y, z + nz * 0.02, { ry: nz > 0 ? 0 : Math.PI, rz: rot, lod: 1, renderOrder: 2 });
}
export function puddle(m, x, z, w = 2.6, d = 1.4, rot = 0) {
  if (!m._puddleMat) {
    m._puddleMat = new THREE.MeshPhongMaterial({ color: 0x0a1218, specular: 0x9cc7ff, shininess: 150, transparent: true, opacity: 0.58, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  }
  return m.plane(w, d, m._puddleMat, x, 0.035, z, { rx: -Math.PI / 2, rz: rot, lod: 1, renderOrder: 1 });
}
export function papers(m, rng, x1, x2, z1, z2, count, opts = {}) {
  const y = opts.y || 0.045;
  for (let i = 0; i < count; i++) {
    const x = x1 + rng() * (x2 - x1), z = z1 + rng() * (z2 - z1);
    if (m.isBlockedForSpawn && m.isBlockedForSpawn(x, z, 0.03)) continue;
    const yellow = rng() < 0.16;
    m.box(0.21, 0.004, 0.297, yellow ? m.M.paperYellow : m.M.paper, x, y + rng() * 0.008, z, { ry: rng() * 6.28, lod: rng() < 0.65 ? 2 : 1 });
  }
}
export function floorDebris(m, rng, x, z, count = 4, spread = 1.4) {
  for (let i = 0; i < count; i++) {
    const px = x + (rng() - 0.5) * spread, pz = z + (rng() - 0.5) * spread;
    m.box(0.25 + rng() * 0.35, 0.025, 0.18 + rng() * 0.3, m.M.plasterDark, px, 0.06, pz, { ry: rng() * 6.28, rz: (rng() - 0.5) * 0.2, lod: 2 });
  }
}
export function glassShards(m, rng, x, z, count = 9, spread = 1.8) {
  for (let i = 0; i < count; i++) {
    const px = x + (rng() - 0.5) * spread, pz = z + (rng() - 0.5) * spread;
    m.box(0.12 + rng() * 0.2, 0.025, 0.08 + rng() * 0.18, m.M.glassDark, px, 0.06, pz, { ry: rng() * 6.28, rz: (rng() - 0.5) * 0.4, lod: 2 });
  }
}

// ---- Ceiling fixtures -------------------------------------------------------
// colorArr: linear RGB triple. `extra` fixtures live in detailRoot so they vanish with lower lighting.
export function addFixture(m, key, x, y, z, opts = {}) {
  const len = opts.len || 1.25, w = opts.w || 0.16, rotY = opts.ry || 0;
  const colorArr = opts.color || [1.0, 0.82, 0.6];
  const extra = !!opts.extra;
  const parent = extra ? m.detailRoot : m.propsRoot;
  const tubeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorArr[0], colorArr[1], colorArr[2]) });
  const shape = opts.shape || 'tube';
  if (shape === 'tube') {
    m.box(len + 0.14, 0.07, 0.25, m.M.metalBlack, x, y, z, { ry: rotY, parent });
    m.box(len, 0.055, 0.14, tubeMat, x, y - 0.065, z, { ry: rotY, parent });
    m.box(len + 0.02, 0.02, 0.18, m.M.metal, x, y - 0.1, z, { ry: rotY, lod: 1, parent });
  } else if (shape === 'box') {
    m.box(w || 0.34, 0.16, w || 0.34, m.M.metalBlack, x, y, z, { ry: rotY, parent });
    m.box((w || 0.34) - 0.1, 0.04, (w || 0.34) - 0.1, tubeMat, x, y - 0.1, z, { ry: rotY, parent });
  } else if (shape === 'round') {
    m.cyl(0.2, 0.26, 0.12, 12, m.M.metalBlack, x, y, z, { parent });
    m.cyl(0.16, 0.18, 0.05, 12, tubeMat, x, y - 0.08, z, { parent });
  }
  const glows = [];
  const gscale = opts.glowScale || Math.max(1.8, len * 1.7);
  const g = addGlow(m, x, y - 0.2, z, new THREE.Color(colorArr[0], colorArr[1], colorArr[2]), gscale, opts.glowOpacity !== undefined ? opts.glowOpacity : 0.3, extra ? 1 : (opts.glowLod || 0));
  glows.push(g);
  const fixture = { key, tubeMat, glows, baseColor: tubeMat.color.clone(), colorArr };
  m.fixtures[key] = fixture;
  return fixture;
}
export function registerFakeFlicker(m, keyOrFixture, type = 'soft', seed = 1) {
  const f = typeof keyOrFixture === 'string' ? m.fixtures[keyOrFixture] : keyOrFixture;
  if (!f) return;
  m.fakeFlickers.push({ mat: f.tubeMat, color: f.tubeMat.color.clone(), glows: f.glows, type, seed });
}

// ---- Furniture --------------------------------------------------------------
export function addChair(m, x, z, ry = 0, opts = {}) {
  const mat = opts.mat || m.M.plasticDark;
  const g = new THREE.Group(); g.position.set(x, opts.y || 0, z); g.rotation.y = ry;
  if (opts.tipped) { g.rotation.z = 1.32; g.position.y += 0.22; g.rotation.y += 0.4; }
  m.root.add(g);
  const P = { parent: g, cast: true };
  m.box(0.46, 0.06, 0.46, mat, 0, 0.45, 0, P);
  m.box(0.44, 0.48, 0.055, mat, 0, 0.78, 0.21, { ...P, rx: -0.08, lod: opts.lod || 0 });
  m.box(0.05, 0.44, 0.05, m.M.metalBlack, -0.19, 0.22, -0.19, { ...P, lod: 1 });
  m.box(0.05, 0.44, 0.05, m.M.metalBlack, 0.19, 0.22, -0.19, { ...P, lod: 1 });
  m.box(0.05, 0.44, 0.05, m.M.metalBlack, -0.19, 0.22, 0.19, { ...P, lod: 1 });
  m.box(0.05, 0.44, 0.05, m.M.metalBlack, 0.19, 0.22, 0.19, { ...P, lod: 1 });
  return g;
}

export function addDesk(m, x, z, ry = 0, opts = {}) {
  const w = opts.w || 1.8, d = opts.d || 0.8, mat = opts.mat || m.M.wood, h = opts.h || 0.76;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const P = { parent: g, cast: true, receive: true };
  m.box(w, 0.06, d, mat, 0, h, 0, { ...P, tile: 0 });
  m.box(0.05, h - 0.06, d - 0.08, m.M.woodDark, -w / 2 + 0.06, (h - 0.06) / 2, 0, P);
  m.box(0.05, h - 0.06, d - 0.08, m.M.metalBlack, w / 2 - 0.06, (h - 0.06) / 2, 0, P);
  m.box(w - 0.16, 0.46, 0.035, m.M.woodDark, 0, h - 0.32, d / 2 - 0.08, P);
  m.box(0.42, 0.52, d - 0.14, m.M.metalPainted, w / 2 - 0.32, 0.38, 0, P);
  for (let i = 0; i < 3; i++) m.box(0.3, 0.025, 0.02, m.M.metal, w / 2 - 0.32, 0.22 + i * 0.16, d / 2 - 0.055, { ...P, lod: 1 });
  if (opts.collide !== false) colliderRot(m, x, z, w, d, h + 0.02, ry, { tag: 'furniture' });
  return g;
}

export function addMonitor(m, x, y, z, ry = 0, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const P = { parent: g, lod: opts.lod || 0 };
  m.box(0.2, 0.025, 0.15, m.M.metalBlack, 0, 0.012, 0, P);
  m.box(0.05, 0.16, 0.04, m.M.metalBlack, 0, 0.1, -0.02, P);
  m.box(0.62, 0.38, 0.055, m.M.metalBlack, 0, 0.34, 0.02, { ...P, cast: opts.cast || false });
  if (opts.screen === 'off') {
    m.box(0.54, 0.3, 0.01, opts.mat || m.M.plasticDark, 0, 0.34, 0.052, P);
  } else {
    m.plane(0.54, 0.3, m.M.screen(opts.screen || 'cctv', opts.gain || 0.78), 0, 0.34, 0.056, { ...P, renderOrder: 1 });
  }
  return g;
}

export function addKeyboard(m, x, y, z, ry = 0, parent = null) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; if (parent) parent.add(g); else m.root.add(g);
  m.box(0.42, 0.025, 0.14, m.M.plasticDark, 0, 0.012, 0, { parent: g, lod: 1 });
}

export function addBench(m, x, z, ry = 0, len = 2.3) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const P = { parent: g, cast: true };
  m.box(len, 0.075, 0.5, m.M.wood, 0, 0.46, 0, P);
  m.box(len, 0.42, 0.065, m.M.wood, 0, 0.78, 0.25, { ...P, rx: 0.12 });
  m.box(0.07, 0.44, 0.48, m.M.metalBlack, -len / 2 + 0.18, 0.23, 0, P);
  m.box(0.07, 0.44, 0.48, m.M.metalBlack, len / 2 - 0.18, 0.23, 0, P);
  m.box(len - 0.2, 0.05, 0.06, m.M.metalBlack, 0, 0.68, 0.17, { ...P, lod: 1 });
  colliderRot(m, x, z, len, 0.56, 0.9, ry, { tag: 'furniture' });
  return g;
}

export function addLocker(m, x, z, ry = 0, opts = {}) {
  const mat = opts.mat || m.M.metalPainted, w = opts.w || 0.7, h = opts.h || 2.05, d = opts.d || 0.5;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const P = { parent: g, cast: true, lod: opts.lod !== undefined ? opts.lod : 0 };
  m.box(w, h, d, mat, 0, h / 2 + 0.04, 0, P);
  m.box(w - 0.1, h - 0.14, 0.025, opts.doorMat || mat, 0, h / 2 + 0.04, d / 2 + 0.012, P);
  // vents
  for (let i = 0; i < 3; i++) m.box(w * 0.5, 0.022, 0.02, m.M.metalBlack, 0, h - 0.28 - i * 0.055, d / 2 + 0.03, { ...P, lod: 1 });
  // handle
  m.box(0.035, 0.16, 0.04, m.M.metal, w * 0.32, h * 0.52, d / 2 + 0.04, { ...P, lod: 1 });
  m.box(w + 0.02, 0.07, d + 0.02, m.M.metalBlack, 0, 0.035, 0, { ...P, lod: 1 });
  if (opts.collide !== false) colliderRot(m, x, z, w, d, h + 0.05, ry, { tag: 'furniture' });
  return g;
}

export function addTable(m, x, z, ry = 0, opts = {}) {
  const w = opts.w || 2.2, d = opts.d || 1.0, h = opts.h || 0.76, mat = opts.mat || m.M.woodDark;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const P = { parent: g, cast: true, receive: true };
  m.box(w, 0.075, d, mat, 0, h, 0, { ...P, tile: 1.6 });
  m.box(w - 0.3, 0.08, 0.09, m.M.metalBlack, 0, h - 0.09, d / 2 - 0.18, { ...P, lod: 1 });
  m.box(w - 0.3, 0.08, 0.09, m.M.metalBlack, 0, h - 0.09, -d / 2 + 0.18, { ...P, lod: 1 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.box(0.07, h - 0.07, 0.07, opts.legMat || m.M.metalBlack, sx * (w / 2 - 0.14), (h - 0.07) / 2, sz * (d / 2 - 0.12), P);
  }
  if (opts.collide !== false) colliderRot(m, x, z, w, d, h + 0.02, ry, { tag: 'furniture' });
  return g;
}

export function addShelf(m, x, z, ry = 0, opts = {}) {
  const w = opts.w || 2.0, d = opts.d || 0.55, h = opts.h || 2.2;
  const rng = mulberry32(opts.seed || Math.floor(x * 31 + z * 17 + 99));
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const P = { parent: g, cast: opts.cast !== undefined ? opts.cast : true, lod: opts.lod !== undefined ? opts.lod : 0 };
  const uprightMat = opts.mat || m.M.metalPainted;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.box(0.055, h, 0.055, uprightMat, sx * (w / 2 - 0.04), h / 2 + 0.03, sz * (d / 2 - 0.04), P);
  }
  const levels = [0.2, 0.75, 1.3, 1.85];
  for (const y of levels) {
    m.box(w - 0.05, 0.04, d, opts.shelfMat || m.M.metalPainted, 0, y, 0, { ...P, lod: 1 });
    if (!opts.empty) {
      const n = 2 + Math.floor(rng() * 3);
      let cx = -w / 2 + 0.18;
      for (let i = 0; i < n && cx < w / 2 - 0.2; i++) {
        const bw = 0.22 + rng() * 0.34, bh = 0.22 + rng() * 0.28, bd = d * (0.55 + rng() * 0.25);
        if (cx + bw > w / 2 - 0.08) break;
        const mat = opts.boxMat || (rng() < 0.45 ? m.M.cardboard : rng() < 0.5 ? m.M.paper : m.M.plasticWhite);
        m.box(bw, bh, bd, mat, cx + bw / 2, y + 0.02 + bh / 2, (rng() - 0.5) * (d - bd - 0.04), { ...P, lod: 1, ry: (rng() - 0.5) * 0.15 });
        if (rng() < 0.6) m.box(bw * 0.5, 0.05, 0.012, rng() < 0.5 ? m.M.paperYellow : m.M.white, cx + bw / 2, y + 0.02 + bh * 0.55, (d - bd) / 2 + 0.01, { ...P, lod: 2 });
        cx += bw + 0.08 + rng() * 0.12;
      }
    }
  }
  if (opts.collide !== false) colliderRot(m, x, z, w, d + 0.06, h, ry, { tag: 'furniture' });
  return g;
}

export function addGurney(m, x, z, ry = 0, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const P = { parent: g, cast: true };
  // frame rails
  m.box(2.0, 0.055, 0.05, m.M.metal, 0, 0.72, 0.32, P); m.box(2.0, 0.055, 0.05, m.M.metal, 0, 0.72, -0.32, P);
  m.box(0.05, 0.055, 0.64, m.M.metal, -0.95, 0.72, 0, P); m.box(0.05, 0.055, 0.64, m.M.metal, 0.95, 0.72, 0, P);
  for (const sx of [-0.78, 0.78]) for (const sz of [-0.28, 0.28]) {
    m.box(0.045, 0.64, 0.045, m.M.metal, sx, 0.38, sz, { ...P, lod: 1 });
    m.cyl(0.07, 0.07, 0.05, 10, m.M.rubber, sx, 0.075, sz, { parent: g, rz: Math.PI / 2, lod: 1 });
  }
  m.box(1.9, 0.09, 0.68, opts.sheetMat || m.M.metalWhite, 0, 0.81, 0, { ...P, lod: 0 });
  if (opts.body !== false) {
    // zipped body bag with a human silhouette
    m.sphere(0.5, m.M.rubber, 0, 0.93, 0, { parent: g, sx: 1.65, sy: 0.3, sz: 0.64, cast: true, ws: 12, hs: 8 });
    m.box(1.35, 0.018, 0.035, m.M.metal, 0.05, 1.085, 0, { parent: g, lod: 1 });
    m.box(0.015, 0.02, 0.035, m.M.metal, 0.1, 1.095, 0, { parent: g, lod: 1 });
  }
  if (opts.collider !== false) colliderRot(m, x, z, 2.05, 0.8, 0.95, ry, { tag: 'furniture' });
  return g;
}

export function addBodyBagFloor(m, x, z, ry = 0, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, 0.04, z); g.rotation.y = ry; m.root.add(g);
  m.sphere(0.5, m.M.rubber, 0, 0.15, 0, { parent: g, sx: 1.72, sy: 0.3, sz: 0.62, cast: true, lod: 1 });
  m.box(1.32, 0.014, 0.035, m.M.metal, 0.04, 0.315, 0, { parent: g, lod: 2 });
  if (opts.blood !== false) bloodFloor(m, x + 0.15, z + 0.1, 1.7, ry * 0.7 + 0.4, 0.72, Math.floor(Math.abs(x * 11)) % 3);
  return g;
}

export function addCrate(m, x, z, ry = 0, opts = {}) {
  const w = opts.w || 0.8, h = opts.h || 0.7, d = opts.d || 0.8, mat = opts.mat || m.M.wood;
  const g = new THREE.Group(); g.position.set(x, opts.y || 0, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const P = { parent: g, cast: true, lod: opts.lod !== undefined ? opts.lod : 0 };
  m.box(w - 0.05, h - 0.04, d - 0.05, mat, 0, h / 2, 0, { ...P, tile: mat === m.M.wood ? 0.9 : 0 });
  const slat = opts.slatMat || m.M.woodDark;
  if (mat !== m.M.cardboard) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(0.07, h, 0.07, slat, sx * (w / 2 - 0.035), h / 2, sz * (d / 2 - 0.035), P);
    m.box(w, 0.07, 0.06, slat, 0, h - 0.03, d / 2 - 0.03, { ...P, lod: 1 });
    m.box(w, 0.07, 0.06, slat, 0, 0.04, d / 2 - 0.03, { ...P, lod: 1 });
  } else {
    m.box(w * 0.55, 0.02, 0.012, m.M.paper, 0, h * 0.62, d / 2 - 0.02, { ...P, lod: 2 });
  }
  if (opts.collide !== false) colliderRot(m, x, z, w, d, (opts.y || 0) + h, ry, { tag: 'prop' });
  return g;
}

export function addBarrel(m, x, z, opts = {}) {
  const mat = opts.mat || m.M.plasticBlue;
  const g = new THREE.Group(); g.position.set(x, 0, z); m.root.add(g);
  const P = { parent: g, cast: true };
  m.cyl(0.3, 0.3, 0.9, 12, mat, 0, 0.45, 0, P);
  m.cyl(0.32, 0.32, 0.045, 12, m.M.metal, 0, 0.28, 0, { ...P, lod: 1 });
  m.cyl(0.32, 0.32, 0.045, 12, m.M.metal, 0, 0.66, 0, { ...P, lod: 1 });
  m.cyl(0.27, 0.27, 0.03, 12, opts.fire ? m.M.metalBlack : mat, 0, 0.91, 0, { ...P, lod: 1 });
  if (opts.fire) {
    const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.45, 0.1) });
    m.cyl(0.02, 0.2, 0.55, 8, flameMat, 0, 1.2, 0, { parent: g, lod: 0 });
    m.cyl(0.01, 0.11, 0.4, 7, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.8, 0.35) }), 0.03, 1.15, 0.02, { parent: g, lod: 0 });
    const gl = addGlow(m, x, 1.25, z, 0xff7a22, 3.2, 0.42, 0);
    m.fakeFlickers.push({ mat: flameMat, color: flameMat.color.clone(), glows: [gl], type: 'bad', seed: 7.3 });
    m.fakeFlickers.push({ glows: [gl], type: 'bad', seed: 7.3 });
  }
  m.addCollider(x, z, 0.32, 0.32, 0.92, { tag: 'prop' });
  return g;
}

export function addCone(m, x, z, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = opts.ry || 0; if (opts.tipped) { g.rotation.z = 1.45; g.position.y = 0.14; } m.root.add(g);
  m.box(0.34, 0.035, 0.34, m.M.orange, 0, 0.02, 0, { parent: g, lod: 1 });
  m.cyl(0.035, 0.14, 0.5, 8, m.M.orange, 0, 0.28, 0, { parent: g, cast: false, lod: 1 });
  m.cyl(0.07, 0.095, 0.075, 8, m.M.white, 0, 0.31, 0, { parent: g, lod: 2 });
  return g;
}

export function addDumpster(m, x, z, ry = 0, opts = {}) {
  const mat = opts.mat || m.M.metalPainted;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const P = { parent: g, cast: true, receive: true };
  m.box(2.0, 1.06, 1.12, mat, 0, 0.72, 0, { ...P, tile: 0 });
  // angled rim + lid
  m.box(2.08, 0.08, 1.2, m.M.metalBlack, 0, 1.29, 0, P);
  m.box(2.04, 0.07, 1.15, opts.lidMat || mat, 0, 1.36, -0.14, { ...P, rx: -0.16 });
  m.box(0.06, 0.72, 0.05, m.M.metalBlack, -1.03, 0.75, 0.58, { ...P, lod: 1 });
  m.box(0.06, 0.72, 0.05, m.M.metalBlack, 1.03, 0.75, 0.58, { ...P, lod: 1 });
  m.box(0.08, 0.7, 1.06, m.M.metalBlack, -0.95, 0.72, 0, { ...P, lod: 1 });
  m.box(0.08, 0.7, 1.06, m.M.metalBlack, 0.95, 0.72, 0, { ...P, lod: 1 });
  for (const sx of [-0.75, 0.75]) {
    m.cyl(0.11, 0.11, 0.07, 10, m.M.rubber, sx, 0.11, 0.4, { ...P, rz: Math.PI / 2, lod: 1 });
    m.cyl(0.11, 0.11, 0.07, 10, m.M.rubber, sx, 0.11, -0.4, { ...P, rz: Math.PI / 2, lod: 1 });
  }
  // garbage bags poking out
  if (opts.trash !== false) {
    m.sphere(0.28, m.M.fabricDark, -0.45, 1.34, 0.12, { parent: g, sx: 1.1, sy: 0.8, sz: 0.95, lod: 1 });
    m.sphere(0.23, m.M.fabricDark, 0.3, 1.38, -0.1, { parent: g, lod: 1 });
  }
  colliderRot(m, x, z, 2.08, 1.2, 1.4, ry, { tag: 'prop' });
  return g;
}

export function addBarrier(m, x, z, ry = 0, len = 2.0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const P = { parent: g, cast: true, receive: true, tile: 1.2 };
  m.box(len, 0.32, 0.58, m.M.concrete, 0, 0.16, 0, P);
  m.box(len, 0.62, 0.24, m.M.concrete, 0, 0.62, 0, P);
  m.box(len, 0.12, 0.38, m.M.concrete, 0, 0.38, 0, P);
  for (const sx of [-len * 0.3, len * 0.3]) {
    m.box(0.34, 0.16, 0.015, m.M.hazardYellow, sx, 0.66, 0.128, { parent: g, lod: 1 });
    m.box(0.34, 0.16, 0.015, m.M.hazardYellow, sx, 0.66, -0.128, { parent: g, lod: 1 });
  }
  colliderRot(m, x, z, len, 0.58, 0.93, ry, { tag: 'prop' });
  return g;
}

export function addLampPost(m, x, z, ry = 0, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const h = opts.height || 5.2;
  m.cyl(0.075, 0.11, h, 10, m.M.metalBlack, 0, h / 2, 0, { parent: g, cast: true });
  m.cyl(0.2, 0.25, 0.3, 10, m.M.metalBlack, 0, 0.15, 0, { parent: g, cast: true });
  m.box(1.25, 0.065, 0.065, m.M.metalBlack, 0.55, h - 0.08, 0, { parent: g, lod: 1 });
  m.box(0.5, 0.11, 0.24, m.M.metalBlack, 1.12, h - 0.16, 0, { parent: g, lod: 1 });
  const emitterColor = opts.color !== undefined ? opts.color : 0x6b5940;
  const emitMat = new THREE.MeshBasicMaterial({ color: emitterColor });
  m.box(0.4, 0.035, 0.17, emitMat, 1.12, h - 0.23, 0, { parent: g, lod: 0 });
  const wx = x + Math.cos(ry) * 1.12, wz = z - Math.sin(ry) * 1.12;
  const gl = addGlow(m, wx, h - 0.32, wz, opts.glowColor || 0xffb870, opts.lit ? 4.4 : 2.0, opts.lit ? 0.4 : 0.16, opts.lod || 0);
  m.fakeFlickers.push({ mat: emitMat, color: emitMat.color.clone(), glows: [gl], type: opts.flicker || 'soft', seed: (x * 0.37 + z * 0.21) % 9 });
  m.addCollider(x, z, 0.16, 0.16, 2.2, { tag: 'post' });
  return g;
}

export function addTrafficLight(m, x, z, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  m.cyl(0.07, 0.1, 4.6, 8, m.M.metalBlack, 0, 2.3, 0, { parent: g });
  m.box(0.26, 0.72, 0.24, m.M.metalBlack, 0, 4.1, 0.16, { parent: g, lod: 1 });
  m.sphere(0.07, m.M.emitRed, 0, 4.34, 0.29, { parent: g, lod: 1 });
  m.sphere(0.07, m.M.emitOff, 0, 4.1, 0.29, { parent: g, lod: 1 });
  m.sphere(0.07, m.M.emitOff, 0, 3.86, 0.29, { parent: g, lod: 1 });
  addGlow(m, x + Math.sin(ry) * 0.3, 4.34, z + Math.cos(ry) * 0.3, 0xff2a18, 1.5, 0.25, 1);
  m.addCollider(x, z, 0.14, 0.14, 2.5, { tag: 'post' });
  return g;
}

export function addServerRack(m, x, z, ry = 0, opts = {}) {
  const w = opts.w || 0.72, d = opts.d || 0.74, h = opts.h || 2.05;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const P = { parent: g, cast: true, lod: 0 };
  m.box(w, h, d, m.M.metalBlack, 0, h / 2 + 0.03, 0, P);
  m.box(w - 0.1, h - 0.2, 0.03, m.M.metal, 0, h / 2 + 0.03, d / 2, { ...P, lod: 1 });
  // LED and drive bays on the front (+Z local)
  const rng = mulberry32(opts.seed || Math.floor(x * 13 + z * 7 + 31));
  const ledMats = [m.M.emitGreen, m.M.emitAmber, m.M.emitCool, m.M.emitBlue];
  for (let row = 0; row < 7; row++) {
    const y = 0.3 + row * 0.23;
    m.box(w - 0.16, 0.035, 0.02, m.M.metalBlack, 0, y, d / 2 + 0.025, { parent: g, lod: 2 });
    m.box(w - 0.16, 0.1, 0.012, m.M.plasticDark, 0, y + 0.065, d / 2 + 0.018, { parent: g, lod: 2 });
    for (let k = 0; k < 3; k++) {
      const em = ledMats[Math.floor(rng() * ledMats.length)];
      m.box(0.035, 0.022, 0.012, rng() < 0.25 ? m.M.emitOff : em, -w / 2 + 0.16 + k * 0.085, y + 0.09, d / 2 + 0.03, { parent: g, lod: 2 });
    }
    m.box(0.05, 0.022, 0.012, rng() < 0.5 ? m.M.emitGreen : m.M.emitOff, w / 2 - 0.16, y + 0.09, d / 2 + 0.03, { parent: g, lod: 2 });
  }
  if (rng() < 0.5) addGlow(m, x, 1.2, z, rng() < 0.5 ? 0x3dff9a : 0x3da8ff, 1.3, 0.14, 1);
  colliderRot(m, x, z, w, d, h, ry, { tag: 'furniture' });
  return g;
}

export function addCableTray(m, x1, x2, z, y = 3.6) {
  const len = x2 - x1;
  m.box(len, 0.08, 0.32, m.M.metalBlack, (x1 + x2) / 2, y, z, { lod: 1 });
  m.box(len, 0.04, 0.05, m.M.metal, (x1 + x2) / 2, y + 0.07, z - 0.1, { lod: 1 });
  m.box(len, 0.04, 0.05, m.M.metal, (x1 + x2) / 2, y + 0.07, z + 0.1, { lod: 1 });
}

// Hanging cable curve made of a few stretched boxes (cheap Catmull-free sag)
export function addHangingCable(m, x1, y1, z1, x2, y2, z2, sag = 0.5, segments = 5, mat = null) {
  const mm = mat || m.M.rubber;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments, t1 = (i + 1) / segments, tm = (t0 + t1) / 2;
    const ax = x1 + (x2 - x1) * t0, bx = x1 + (x2 - x1) * t1;
    const az = z1 + (z2 - z1) * t0, bz = z1 + (z2 - z1) * t1;
    const ay = y1 + (y2 - y1) * t0 - Math.sin(Math.PI * t0) * sag;
    const by = y1 + (y2 - y1) * t1 - Math.sin(Math.PI * t1) * sag;
    const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const mesh = m.box(0.035, 0.035, len, mm, mx, my, mz, { lod: 1, parent: m.propsRoot });
    mesh.lookAt(new THREE.Vector3(mx + (bx - ax), my + (by - ay), mz + (bz - az)));
  }
}

// SWAT / tactical van. Local front is +Z.
export function addTacticalVan(m, opts = {}) {
  const x = opts.x || 0, z = opts.z || 0, ry = opts.ry || 0;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const bodyMat = opts.bodyMat || m.M.metalBlack;
  const len = opts.short ? 4.5 : 5.3;
  const P = { parent: g, cast: true, receive: true };
  // main box body
  m.box(2.2, 1.95, len, bodyMat, 0, 1.46, -0.35, { ...P, tile: 1.4 });
  // cab / hood
  m.box(2.14, 1.32, 1.35, bodyMat, 0, 1.07, len / 2 + 0.12, P);
  m.box(2.08, 0.28, 1.1, bodyMat, 0, 0.55, len / 2 + 0.98, P);
  // window band
  m.box(1.4, 0.56, 0.04, m.M.glassDark, 0, 1.58, len / 2 + 0.56, { ...P, rx: -0.16, ry: 0 });
  m.box(0.04, 0.5, 0.8, m.M.glassDark, 1.105, 1.5, len / 2 - 0.05, P);
  m.box(0.04, 0.5, 0.8, m.M.glassDark, -1.105, 1.5, len / 2 - 0.05, P);
  // roof & vents
  m.box(2.15, 0.09, len - 0.4, m.M.metalBlack, 0, 2.47, -0.42, P);
  m.box(0.7, 0.11, 0.8, m.M.metal, 0, 2.56, -1.2, { ...P, lod: 1 });
  // side stripe & panel ribs
  for (const sx of [-1, 1]) {
    m.box(0.025, 0.22, len - 0.7, m.M.white, sx * 1.11, 1.32, -0.35, { ...P, lod: 1 });
    m.box(0.025, 0.06, len - 0.7, m.M.hazardYellow, sx * 1.115, 1.12, -0.35, { ...P, lod: 1 });
    for (const pz of [-len / 2 + 0.5, -0.5, 0.6]) m.box(0.035, 1.3, 0.04, m.M.metal, sx * 1.115, 1.55, pz, { ...P, lod: 2 });
    m.box(0.2, 0.08, 2.4, m.M.metalBlack, sx * 1.1, 0.48, 0.6, { ...P, lod: 1 }); // steps
    m.box(0.04, 0.7, 2.5, m.M.metalBlack, sx * 1.115, 0.82, -1.0, { ...P, lod: 2 }); // armor plates
  }
  // bumper / ram bar
  m.box(2.26, 0.24, 0.22, m.M.metalBlack, 0, 0.55, len / 2 + 1.56, P);
  m.box(1.6, 0.07, 0.07, m.M.metal, 0, 0.86, len / 2 + 1.64, { ...P, lod: 1 });
  m.box(1.6, 0.07, 0.07, m.M.metal, 0, 0.42, len / 2 + 1.64, { ...P, lod: 1 });
  m.box(0.07, 0.56, 0.07, m.M.metal, -0.74, 0.64, len / 2 + 1.64, { ...P, lod: 1 });
  m.box(0.07, 0.56, 0.07, m.M.metal, 0.74, 0.64, len / 2 + 1.64, { ...P, lod: 1 });
  // rear doors detail
  m.box(0.035, 1.62, 0.025, m.M.metalBlack, 0, 1.44, -0.35 - len / 2 - 0.014, { ...P, lod: 1 });
  m.box(0.05, 0.2, 0.04, m.M.metal, -0.15, 1.3, -0.35 - len / 2 - 0.04, { ...P, lod: 2 });
  m.box(0.05, 0.2, 0.04, m.M.metal, 0.15, 1.3, -0.35 - len / 2 - 0.04, { ...P, lod: 2 });
  // wheels
  for (const sx of [-1, 1]) for (const wz of [len / 2 - 0.45, -len / 2 + 0.55]) {
    m.cyl(0.43, 0.43, 0.3, 14, m.M.rubber, sx * 1.02, 0.43, wz, { parent: g, rz: Math.PI / 2, cast: true });
    m.cyl(0.2, 0.2, 0.32, 10, m.M.metal, sx * 1.04, 0.43, wz, { parent: g, rz: Math.PI / 2, lod: 1 });
  }
  // lights
  const headMat = opts.lightsOff ? m.M.emitOff : m.M.emitHeadlight;
  for (const sx of [-0.68, 0.68]) {
    m.box(0.32, 0.16, 0.035, headMat, sx, 0.88, len / 2 + 1.535, { parent: g, lod: 1 });
    m.box(0.22, 0.3, 0.035, m.M.emitTail, sx * 1.25, 1.25, -0.35 - len / 2 - 0.02, { parent: g, lod: 1 });
    if (!opts.lightsOff) addGlow(m, x + Math.cos(ry) * sx - Math.sin(ry) * (len / 2 + 1.9), 0.95, z - Math.sin(ry) * sx - Math.cos(ry) * (len / 2 + 1.9), 0xffe2b0, 2.6, 0.25, 1);
  }
  // roof light bar
  m.box(1.3, 0.1, 0.34, m.M.metalBlack, 0, 2.6, len / 2 - 0.3, { parent: g, cast: true });
  addLightBar(m, g, x, z, ry, 0, 2.7, len / 2 - 0.3, opts.dimBar ? 0.22 : 0.34);
  // "police" grill flashers
  const gr = new THREE.MeshBasicMaterial({ color: 0x550a08 }), gb = new THREE.MeshBasicMaterial({ color: 0x081c55 });
  m.box(0.26, 0.1, 0.03, gr, -0.35, 0.98, len / 2 + 1.57, { parent: g, lod: 1 });
  m.box(0.26, 0.1, 0.03, gb, 0.35, 0.98, len / 2 + 1.57, { parent: g, lod: 1 });
  m.beacons.push({ mat: gr, color: 'red' }, { mat: gb, color: 'blue' });

  colliderRot(m, x, z, 2.42, len + 2.0, 2.65, ry, { tag: 'vehicle' });
  return g;
}

// Adds alternating red/blue roof light bar and registers materials with beacon animation.
export function addLightBar(m, parent, gx, gz, ry, lx, ly, lz, glowOp = 0.32) {
  const red = new THREE.MeshBasicMaterial({ color: 0x4a0806 });
  const blue = new THREE.MeshBasicMaterial({ color: 0x07174a });
  m.box(0.56, 0.14, 0.28, red, lx - 0.3, ly, lz - 0.17, { parent });
  m.box(0.56, 0.14, 0.28, blue, lx + 0.3, ly, lz + 0.17, { parent });
  m.box(0.14, 0.14, 0.28, red, lx - 0.68, ly, lz - 0.17, { parent, lod: 1 });
  m.box(0.14, 0.14, 0.28, blue, lx + 0.68, ly, lz + 0.17, { parent, lod: 1 });
  // world position of glows
  const wx = gx + lx * Math.cos(ry) + lz * Math.sin(ry);
  const wz = gz - lx * Math.sin(ry) + lz * Math.cos(ry);
  const gr = addGlow(m, wx - 0.35 * Math.cos(ry), ly + 0.12, wz + 0.35 * Math.sin(ry), 0xff2418, 2.2, glowOp, 1);
  const gb = addGlow(m, wx + 0.35 * Math.cos(ry), ly + 0.12, wz - 0.35 * Math.sin(ry), 0x1f6dff, 2.2, glowOp, 1);
  m.beacons.push({ mat: red, color: 'red', glow: gr, baseOpacity: glowOp }, { mat: blue, color: 'blue', glow: gb, baseOpacity: glowOp });
}

export function addCar(m, opts = {}) {
  const x = opts.x || 0, z = opts.z || 0, ry = opts.ry || 0;
  const bodyMat = opts.mat || m.M.metalBlack;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; if (opts.wrecked) { g.rotation.z = opts.tilt || 0.055; g.position.y = 0.02; } m.root.add(g);
  const P = { parent: g, cast: true, receive: true };
  // body
  m.box(1.86, 0.58, 4.3, bodyMat, 0, 0.64, 0, P);
  m.box(1.8, 0.18, 1.25, bodyMat, 0, 0.96, 1.42, P);
  m.box(1.8, 0.16, 0.95, bodyMat, 0, 0.96, -1.55, P);
  // cabin
  m.box(1.66, 0.54, 2.22, bodyMat, 0, 1.2, -0.18, P);
  m.box(1.6, 0.055, 1.88, bodyMat, 0, 1.49, -0.2, P);
  // windows
  m.box(1.46, 0.4, 0.035, m.M.glassDark, 0, 1.24, 0.95, { ...P, rx: -0.5, lod: 1 });
  m.box(1.46, 0.4, 0.035, m.M.glassDark, 0, 1.24, -1.3, { ...P, rx: 0.5, lod: 1 });
  for (const sx of [-1, 1]) {
    m.box(0.03, 0.34, 0.84, m.M.glassDark, sx * 0.84, 1.25, 0.15, { ...P, lod: 1 });
    m.box(0.03, 0.34, 0.72, m.M.glassDark, sx * 0.84, 1.25, -0.75, { ...P, lod: 1 });
    m.box(0.035, 0.09, 3.15, opts.wrecked ? m.M.metalBlack : (opts.police ? m.M.white : m.M.plasticDark), sx * 0.94, 0.82, 0, { ...P, lod: 1 });
  }
  // bumpers
  m.box(1.9, 0.18, 0.18, m.M.metalBlack, 0, 0.46, 2.18, P);
  m.box(1.9, 0.18, 0.18, m.M.metalBlack, 0, 0.46, -2.18, P);
  // wheels
  for (const sx of [-1, 1]) for (const wz of [1.36, -1.38]) {
    m.cyl(0.34, 0.34, 0.24, 14, m.M.rubber, sx * 0.9, 0.34, wz, { parent: g, rz: Math.PI / 2, cast: true });
    m.cyl(0.17, 0.17, 0.25, 10, m.M.metal, sx * 0.92, 0.34, wz, { parent: g, rz: Math.PI / 2, lod: 1 });
  }
  // lights
  const headMat = opts.headlightsOff || opts.wrecked ? m.M.emitOff : m.M.emitHeadlight;
  for (const sx of [-0.62, 0.62]) {
    m.box(0.34, 0.14, 0.035, headMat, sx, 0.74, 2.16, { parent: g, lod: 1 });
    m.box(0.3, 0.13, 0.035, m.M.emitTail, sx, 0.76, -2.16, { parent: g, lod: 1 });
  }
  // plates
  m.box(0.44, 0.13, 0.025, m.M.white, 0, 0.56, 2.28, { parent: g, lod: 2 });
  if (opts.police) {
    // roof light bar + spotlight + door shield
    m.box(1.25, 0.09, 0.32, m.M.metalBlack, 0, 1.56, -0.15, { parent: g, lod: 1 });
    addLightBar(m, g, x, z, ry, 0, 1.65, -0.15, 0.32);
    m.box(0.16, 0.1, 0.1, m.M.metalBlack, 0.72, 1.42, 0.22, { parent: g, lod: 2 });
    for (const sx of [-1, 1]) m.box(0.02, 0.3, 0.3, m.M.white, sx * 0.955, 0.86, 0.45, { parent: g, lod: 2 });
  }
  if (opts.wrecked) {
    // popped hood and debris
    m.box(1.7, 0.06, 1.2, bodyMat, 0, 1.3, 1.55, { parent: g, rx: -0.45, lod: 1 });
    m.box(1.76, 0.16, 0.2, m.M.metalBlack, 0, 0.86, 2.05, { parent: g, lod: 1 });
  }
  colliderRot(m, x, z, 2.0, 4.45, 1.48, ry, { tag: 'vehicle' });
  return g;
}

export function addOverheadWire(m, x1, y1, z1, x2, y2, z2, sag = 0.8) {
  addHangingCable(m, x1, y1, z1, x2, y2, z2, sag, 7, m.M.rubber);
}
