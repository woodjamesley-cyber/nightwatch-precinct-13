// Reusable prop builders and decoration helpers for the world.
// Stylised semi-realistic "Fortnite-like" daytime props: chunky silhouettes,
// bright readable colours, clean trim and strong light/dark contrast.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';

const M_ = { cache: new Map() };

// Shared prop materials. Cached on the map so static optimisation can merge
// every prop that uses the same colour into one draw call. Each family gets a
// small tiled bump map from the world texture pack so flat painted props catch
// the sun with subtle surface relief.
const PROP_BUMP = {
  p_blue: ['paintBump', 0.18], p_navy: ['paintBump', 0.18], p_sky: ['paintBump', 0.18],
  p_cyan: ['paintBump', 0.18], p_teal: ['paintBump', 0.18], p_orange: ['paintBump', 0.2],
  p_amber: ['paintBump', 0.2], p_yellow: ['paintBump', 0.2], p_red: ['paintBump', 0.2],
  p_green: ['paintBump', 0.2], p_lime: ['paintBump', 0.2], p_cream: ['paintBump', 0.16],
  p_white: ['paintBump', 0.14], p_paper: ['paintBump', 0.12], p_paper_yellow: ['paintBump', 0.12],
  p_steel: ['metalBump', 0.22], p_chrome: ['metalBump', 0.18], p_hub: ['metalBump', 0.22],
  p_dark: ['metalBump', 0.24], p_darker: ['metalBump', 0.24], p_hazard: ['paintBump', 0.2],
  p_hazard_dark: ['metalBump', 0.22], p_tire: ['rubberBump', 0.36], p_rubber: ['rubberBump', 0.36],
  p_wood: ['woodBump', 0.4], p_wood_dark: ['woodBump', 0.42], p_wood_light: ['woodBump', 0.38],
  p_cardboard: ['cardboardBump', 0.36], p_concrete: ['concreteBump', 0.34], p_concrete_dark: ['concreteBump', 0.34],
  p_fabric: ['fabricBump', 0.3], p_fabric_dark: ['fabricBump', 0.3],
};
function propBump(m, name, repeat = 3) {
  const src = m.texPack?.tex?.[name];
  if (!src) return null;
  if (!m._propBumpTex) m._propBumpTex = new Map();
  const key = `${name}|${repeat}`;
  let t = m._propBumpTex.get(key);
  if (!t) {
    t = src.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = Math.min(4, src.anisotropy || 1);
    t.needsUpdate = true;
    m._propBumpTex.set(key, t);
  }
  return t;
}
function P(m, key, color, extra = {}) {
  if (!m._propMatCache) m._propMatCache = new Map();
  let mat = m._propMatCache.get(key);
  if (!mat) {
    const opts = { color, roughness: 0.58, metalness: 0.12, ...extra };
    if (!opts.bumpMap && !opts.map) {
      const entry = PROP_BUMP[key];
      if (entry) {
        const bump = propBump(m, entry[0], entry[1] > 0.3 ? 2 : 3);
        if (bump) {
          opts.bumpMap = bump;
          if (opts.bumpScale === undefined) opts.bumpScale = entry[1];
        }
      }
    }
    mat = new THREE.MeshStandardMaterial(opts);
    m._propMatCache.set(key, mat);
  }
  return mat;
}
function B(m, key, color) {
  if (!m._propMatCache) m._propMatCache = new Map();
  let mat = m._propMatCache.get(key);
  if (!mat) { mat = new THREE.MeshBasicMaterial({ color, toneMapped: false }); m._propMatCache.set(key, mat); }
  return mat;
}
function palette(m) {
  return {
    blue: P(m, 'p_blue', 0x2f73e8),
    navy: P(m, 'p_navy', 0x1b3a6b),
    sky: P(m, 'p_sky', 0x4fb7ff),
    cyan: P(m, 'p_cyan', 0x22d3d3),
    teal: P(m, 'p_teal', 0x1aa6a6),
    orange: P(m, 'p_orange', 0xff8a1f),
    amber: P(m, 'p_amber', 0xffb52e),
    yellow: P(m, 'p_yellow', 0xffcf33),
    red: P(m, 'p_red', 0xe8483a),
    green: P(m, 'p_green', 0x45b85a),
    lime: P(m, 'p_lime', 0x8bd94a),
    cream: P(m, 'p_cream', 0xf4ead2),
    white: P(m, 'p_white', 0xf5f7fa, { roughness: 0.45 }),
    steel: P(m, 'p_steel', 0xb9c6d4, { roughness: 0.35, metalness: 0.65 }),
    chrome: P(m, 'p_chrome', 0xe3edf5, { roughness: 0.18, metalness: 0.85 }),
    dark: P(m, 'p_dark', 0x2f3c4c, { roughness: 0.55, metalness: 0.35 }),
    darker: P(m, 'p_darker', 0x1d2733, { roughness: 0.6, metalness: 0.3 }),
    tire: P(m, 'p_tire', 0x14171b, { roughness: 0.95, metalness: 0.0 }),
    hub: P(m, 'p_hub', 0xd7e0e8, { roughness: 0.3, metalness: 0.75 }),
    glass: P(m, 'p_glass', 0x7fd0ff, { roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.72, emissive: 0x1c5a80, emissiveIntensity: 0.22 }),
    glassDark: P(m, 'p_glass_dark', 0x1e3d57, { roughness: 0.1, metalness: 0.45, transparent: true, opacity: 0.82, emissive: 0x0c2a3d, emissiveIntensity: 0.2 }),
    wood: P(m, 'p_wood', 0xc98d4f, { roughness: 0.72, metalness: 0.02 }),
    woodDark: P(m, 'p_wood_dark', 0x8b5c34, { roughness: 0.78, metalness: 0.02 }),
    woodLight: P(m, 'p_wood_light', 0xe2b477, { roughness: 0.68, metalness: 0.02 }),
    cardboard: P(m, 'p_cardboard', 0xc99a62, { roughness: 0.92, metalness: 0.0 }),
    concrete: P(m, 'p_concrete', 0xc6ccd2, { roughness: 0.88, metalness: 0.02 }),
    concreteDark: P(m, 'p_concrete_dark', 0x8d969e, { roughness: 0.9, metalness: 0.02 }),
    rubber: P(m, 'p_rubber', 0x1b1f24, { roughness: 0.94, metalness: 0.0 }),
    fabric: P(m, 'p_fabric', 0x39424e, { roughness: 0.92, metalness: 0.0 }),
    fabricDark: P(m, 'p_fabric_dark', 0x303c4a, { roughness: 0.94, metalness: 0.0 }),
    paper: P(m, 'p_paper', 0xf1ead8, { roughness: 0.9, metalness: 0.0 }),
    paperYellow: P(m, 'p_paper_yellow', 0xffd84a, { roughness: 0.85, metalness: 0.0 }),
    hazard: P(m, 'p_hazard', 0xffc928, { roughness: 0.55, metalness: 0.08 }),
    hazardDark: P(m, 'p_hazard_dark', 0x2b2f36, { roughness: 0.6, metalness: 0.1 }),
    emitWarm: B(m, 'p_emit_warm', 0xffe6b8),
    emitCool: B(m, 'p_emit_cool', 0xc9efff),
    emitRed: B(m, 'p_emit_red', 0xff3a2a),
    emitGreen: B(m, 'p_emit_green', 0x66ff9e),
    emitAmber: B(m, 'p_emit_amber', 0xffb43a),
    emitBlue: B(m, 'p_emit_blue', 0x4a9bff),
    emitWhite: B(m, 'p_emit_white', 0xffffff),
    emitOff: B(m, 'p_emit_off', 0x2a3038),
  };
}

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
    m._puddleMat = new THREE.MeshPhongMaterial({ color: 0x4f9bd0, specular: 0xe6f7ff, shininess: 200, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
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
  const colorArr = opts.color || [1.0, 0.9, 0.74];
  const extra = !!opts.extra;
  const parent = extra ? m.detailRoot : m.propsRoot;
  const tubeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorArr[0], colorArr[1], colorArr[2]) });
  const shape = opts.shape || 'tube';
  const C = palette(m);
  if (shape === 'tube') {
    m.box(len + 0.14, 0.07, 0.25, C.dark, x, y, z, { ry: rotY, parent, cast: true });
    m.box(len, 0.055, 0.14, tubeMat, x, y - 0.065, z, { ry: rotY, parent });
    m.box(len + 0.02, 0.02, 0.18, C.steel, x, y - 0.1, z, { ry: rotY, lod: 1, parent });
  } else if (shape === 'box') {
    m.box(w || 0.34, 0.16, w || 0.34, C.dark, x, y, z, { ry: rotY, parent, cast: true });
    m.box((w || 0.34) - 0.1, 0.04, (w || 0.34) - 0.1, tubeMat, x, y - 0.1, z, { ry: rotY, parent });
  } else if (shape === 'round') {
    m.cyl(0.2, 0.26, 0.12, 12, C.dark, x, y, z, { parent, cast: true });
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
  const C = palette(m);
  const mat = opts.mat || C.blue;
  const g = new THREE.Group(); g.position.set(x, opts.y || 0, z); g.rotation.y = ry;
  if (opts.tipped) { g.rotation.z = 1.32; g.position.y += 0.22; g.rotation.y += 0.4; }
  m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  // chunky rounded seat + back cushion
  m.box(0.48, 0.07, 0.48, mat, 0, 0.45, 0, O);
  m.box(0.42, 0.06, 0.42, C.cream, 0, 0.5, 0, { ...O, lod: opts.lod || 0 });
  m.box(0.44, 0.5, 0.07, mat, 0, 0.79, 0.21, { ...O, rx: -0.08, lod: opts.lod || 0 });
  m.box(0.34, 0.34, 0.045, C.cream, 0, 0.8, 0.17, { ...O, rx: -0.08, lod: 1 });
  // tubular legs with bright feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.cyl(0.028, 0.032, 0.43, 8, C.steel, sx * 0.19, 0.22, sz * 0.19, { ...O, lod: 1 });
    m.cyl(0.04, 0.04, 0.035, 8, C.dark, sx * 0.19, 0.02, sz * 0.19, { ...O, lod: 2 });
  }
  m.box(0.38, 0.035, 0.035, C.steel, 0, 0.16, -0.19, { ...O, lod: 2 });
  return g;
}

export function addDesk(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const w = opts.w || 1.8, d = opts.d || 0.8, mat = opts.mat || C.wood, h = opts.h || 0.76;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  m.box(w, 0.07, d, mat, 0, h, 0, { ...O, tile: 0 });
  m.box(w + 0.06, 0.035, d + 0.06, C.woodDark, 0, h - 0.045, 0, { ...O, lod: 1 });
  m.box(0.06, h - 0.08, d - 0.08, C.steel, -w / 2 + 0.07, (h - 0.08) / 2, 0, O);
  m.box(0.06, h - 0.08, d - 0.08, C.steel, w / 2 - 0.07, (h - 0.08) / 2, 0, O);
  // bright modesty panel + drawer pedestal
  m.box(w - 0.2, 0.42, 0.045, C.blue, 0, h - 0.3, d / 2 - 0.08, O);
  m.box(0.46, 0.56, d - 0.14, C.cream, w / 2 - 0.34, 0.36, 0, O);
  for (let i = 0; i < 3; i++) {
    m.box(0.34, 0.035, 0.025, C.steel, w / 2 - 0.34, 0.2 + i * 0.16, d / 2 - 0.055, { ...O, lod: 1 });
    m.box(0.12, 0.025, 0.03, C.dark, w / 2 - 0.34, 0.24 + i * 0.16, d / 2 - 0.05, { ...O, lod: 2 });
  }
  // cable grommet + desk mat
  m.cyl(0.055, 0.055, 0.012, 10, C.dark, -w / 2 + 0.32, h + 0.04, -d / 2 + 0.16, { ...O, lod: 2 });
  m.box(w * 0.42, 0.008, d * 0.42, C.teal, -w * 0.12, h + 0.04, 0.02, { ...O, lod: 2 });
  if (opts.collide !== false) colliderRot(m, x, z, w, d, h + 0.02, ry, { tag: 'furniture' });
  return g;
}

export function addMonitor(m, x, y, z, ry = 0, opts = {}) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const O = { parent: g, lod: opts.lod || 0 };
  m.box(0.24, 0.03, 0.17, C.dark, 0, 0.015, 0, { ...O, cast: true });
  m.box(0.06, 0.17, 0.045, C.steel, 0, 0.1, -0.02, O);
  m.box(0.66, 0.42, 0.065, C.darker, 0, 0.35, 0.02, { ...O, cast: opts.cast || true });
  m.box(0.7, 0.025, 0.08, C.cyan, 0, 0.575, 0.02, { ...O, lod: 1 });
  if (opts.screen === 'off') {
    m.box(0.56, 0.32, 0.012, opts.mat || C.glassDark, 0, 0.35, 0.056, O);
  } else {
    m.plane(0.56, 0.32, m.M.screen(opts.screen || 'cctv', opts.gain || 0.82), 0, 0.35, 0.058, { ...O, renderOrder: 1 });
  }
  m.box(0.035, 0.02, 0.012, C.emitGreen, 0.27, 0.16, 0.058, { ...O, lod: 2 });
  return g;
}

export function addKeyboard(m, x, y, z, ry = 0, parent = null) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; if (parent) parent.add(g); else m.root.add(g);
  m.box(0.44, 0.03, 0.15, C.dark, 0, 0.015, 0, { parent: g, lod: 1, cast: true });
  for (let i = 0; i < 5; i++) m.box(0.36, 0.012, 0.018, C.steel, 0, 0.035, -0.05 + i * 0.025, { parent: g, lod: 2 });
  m.box(0.1, 0.012, 0.05, C.cyan, 0.13, 0.036, 0.045, { parent: g, lod: 2 });
}

export function addBench(m, x, z, ry = 0, len = 2.3) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  // slatted wood seat + back
  for (let i = 0; i < 3; i++) m.box(len, 0.055, 0.14, i === 1 ? C.woodLight : C.wood, 0, 0.47, -0.16 + i * 0.16, O);
  for (let i = 0; i < 3; i++) m.box(len, 0.12, 0.055, i === 1 ? C.woodLight : C.wood, 0, 0.68 + i * 0.15, 0.25 + i * 0.025, { ...O, rx: 0.12 });
  for (const sx of [-1, 1]) {
    m.box(0.08, 0.46, 0.5, C.dark, sx * (len / 2 - 0.2), 0.23, 0, O);
    m.box(0.1, 0.08, 0.56, C.steel, sx * (len / 2 - 0.2), 0.04, 0, { ...O, lod: 1 });
    m.box(0.07, 0.5, 0.07, C.steel, sx * (len / 2 - 0.2), 0.72, 0.26, { ...O, lod: 1 });
  }
  m.box(len - 0.2, 0.05, 0.06, C.steel, 0, 0.68, 0.17, { ...O, lod: 1 });
  colliderRot(m, x, z, len, 0.56, 0.9, ry, { tag: 'furniture' });
  return g;
}

export function addLocker(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const mat = opts.mat || C.blue, w = opts.w || 0.7, h = opts.h || 2.05, d = opts.d || 0.5;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const O = { parent: g, cast: true, receive: true, lod: opts.lod !== undefined ? opts.lod : 0 };
  m.box(w, h, d, mat, 0, h / 2 + 0.04, 0, O);
  m.box(w - 0.1, h - 0.14, 0.03, opts.doorMat || C.cream, 0, h / 2 + 0.04, d / 2 + 0.016, O);
  m.box(w - 0.16, 0.06, 0.035, C.steel, 0, h - 0.12, d / 2 + 0.03, { ...O, lod: 1 });
  for (let i = 0; i < 3; i++) m.box(w * 0.5, 0.025, 0.022, C.dark, 0, h - 0.3 - i * 0.06, d / 2 + 0.036, { ...O, lod: 1 });
  m.box(0.04, 0.18, 0.045, C.steel, w * 0.32, h * 0.52, d / 2 + 0.045, { ...O, lod: 1 });
  m.box(0.14, 0.09, 0.02, C.orange, -w * 0.22, h * 0.78, d / 2 + 0.036, { ...O, lod: 2 });
  m.box(w + 0.02, 0.08, d + 0.02, C.dark, 0, 0.04, 0, { ...O, lod: 1 });
  if (opts.collide !== false) colliderRot(m, x, z, w, d, h + 0.05, ry, { tag: 'furniture' });
  return g;
}

export function addTable(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const w = opts.w || 2.2, d = opts.d || 1.0, h = opts.h || 0.76, mat = opts.mat || C.wood;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  m.box(w, 0.08, d, mat, 0, h, 0, { ...O, tile: 1.6 });
  m.box(w + 0.05, 0.035, d + 0.05, C.woodDark, 0, h - 0.05, 0, { ...O, lod: 1 });
  m.box(w - 0.3, 0.09, 0.1, C.steel, 0, h - 0.1, d / 2 - 0.18, { ...O, lod: 1 });
  m.box(w - 0.3, 0.09, 0.1, C.steel, 0, h - 0.1, -d / 2 + 0.18, { ...O, lod: 1 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.box(0.08, h - 0.08, 0.08, opts.legMat || C.dark, sx * (w / 2 - 0.14), (h - 0.08) / 2, sz * (d / 2 - 0.12), O);
    m.box(0.12, 0.04, 0.12, C.steel, sx * (w / 2 - 0.14), 0.02, sz * (d / 2 - 0.12), { ...O, lod: 2 });
  }
  if (opts.collide !== false) colliderRot(m, x, z, w, d, h + 0.02, ry, { tag: 'furniture' });
  return g;
}

export function addShelf(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const w = opts.w || 2.0, d = opts.d || 0.55, h = opts.h || 2.2;
  const rng = mulberry32(opts.seed || Math.floor(x * 31 + z * 17 + 99));
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const O = { parent: g, cast: opts.cast !== undefined ? opts.cast : true, receive: true, lod: opts.lod !== undefined ? opts.lod : 0 };
  const uprightMat = opts.mat || C.blue;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.box(0.065, h, 0.065, uprightMat, sx * (w / 2 - 0.04), h / 2 + 0.03, sz * (d / 2 - 0.04), O);
  }
  m.box(w, 0.07, 0.06, uprightMat, 0, h - 0.02, d / 2 - 0.03, { ...O, lod: 1 });
  m.box(w, 0.07, 0.06, uprightMat, 0, h - 0.02, -d / 2 + 0.03, { ...O, lod: 1 });
  const levels = [0.2, 0.75, 1.3, 1.85];
  const boxMats = [C.cardboard, C.cream, C.orange, C.teal, C.paperYellow];
  for (const y of levels) {
    m.box(w - 0.05, 0.045, d, opts.shelfMat || C.cream, 0, y, 0, { ...O, lod: 1 });
    m.box(w - 0.05, 0.025, 0.03, C.steel, 0, y + 0.03, d / 2 - 0.02, { ...O, lod: 2 });
    if (!opts.empty) {
      const n = 2 + Math.floor(rng() * 3);
      let cx = -w / 2 + 0.18;
      for (let i = 0; i < n && cx < w / 2 - 0.2; i++) {
        const bw = 0.22 + rng() * 0.34, bh = 0.22 + rng() * 0.28, bd = d * (0.55 + rng() * 0.25);
        if (cx + bw > w / 2 - 0.08) break;
        const mat = opts.boxMat || boxMats[Math.floor(rng() * boxMats.length)];
        const boxZ = (rng() - 0.5) * (d - bd - 0.04);
        m.box(bw, bh, bd, mat, cx + bw / 2, y + 0.025 + bh / 2, boxZ, { ...O, lod: 1, ry: (rng() - 0.5) * 0.15 });
        if (rng() < 0.65) m.box(bw * 0.5, 0.055, 0.014, rng() < 0.5 ? C.paperYellow : C.white, cx + bw / 2, y + 0.025 + bh * 0.55, boxZ + bd / 2 + 0.012, { ...O, lod: 2 });
        cx += bw + 0.08 + rng() * 0.12;
      }
    }
  }
  if (opts.collide !== false) colliderRot(m, x, z, w, d + 0.06, h, ry, { tag: 'furniture' });
  return g;
}

export function addGurney(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  // chunky frame rails
  m.box(2.0, 0.07, 0.07, C.steel, 0, 0.72, 0.32, O); m.box(2.0, 0.07, 0.07, C.steel, 0, 0.72, -0.32, O);
  m.box(0.07, 0.07, 0.68, C.steel, -0.95, 0.72, 0, O); m.box(0.07, 0.07, 0.68, C.steel, 0.95, 0.72, 0, O);
  for (const sx of [-0.78, 0.78]) for (const sz of [-0.28, 0.28]) {
    m.box(0.055, 0.64, 0.055, C.steel, sx, 0.38, sz, { ...O, lod: 1 });
    m.cyl(0.085, 0.085, 0.06, 12, C.tire, sx, 0.085, sz, { parent: g, rz: Math.PI / 2, lod: 1, cast: true });
    m.cyl(0.04, 0.04, 0.065, 10, C.hub, sx, 0.085, sz, { parent: g, rz: Math.PI / 2, lod: 2 });
  }
  // padded mattress + bright blanket
  m.box(1.92, 0.12, 0.7, C.cream, 0, 0.82, 0, { ...O, lod: 0 });
  m.box(1.86, 0.035, 0.64, C.teal, 0, 0.895, 0, { ...O, lod: 1 });
  m.box(0.42, 0.09, 0.56, C.white, -0.68, 0.94, 0, { ...O, lod: 1 });
  if (opts.body !== false) {
    // zipped body bag with a human silhouette
    m.sphere(0.5, C.fabricDark, 0, 0.98, 0, { parent: g, sx: 1.62, sy: 0.3, sz: 0.62, cast: true, ws: 12, hs: 8 });
    m.box(1.3, 0.02, 0.04, C.steel, 0.05, 1.13, 0, { parent: g, lod: 1 });
    m.box(0.02, 0.025, 0.045, C.hazard, 0.1, 1.145, 0, { parent: g, lod: 2 });
  }
  if (opts.collider !== false) colliderRot(m, x, z, 2.05, 0.8, 0.95, ry, { tag: 'furniture' });
  return g;
}

export function addBodyBagFloor(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, 0.04, z); g.rotation.y = ry; m.root.add(g);
  m.sphere(0.5, C.fabricDark, 0, 0.15, 0, { parent: g, sx: 1.72, sy: 0.3, sz: 0.62, cast: true, lod: 1 });
  m.box(1.32, 0.016, 0.04, C.steel, 0.04, 0.315, 0, { parent: g, lod: 2 });
  m.box(0.02, 0.02, 0.045, C.hazard, 0.1, 0.33, 0, { parent: g, lod: 2 });
  if (opts.blood !== false) bloodFloor(m, x + 0.15, z + 0.1, 1.7, ry * 0.7 + 0.4, 0.72, Math.floor(Math.abs(x * 11)) % 3);
  return g;
}

export function addCrate(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const w = opts.w || 0.8, h = opts.h || 0.7, d = opts.d || 0.8;
  const mat = opts.mat || C.wood;
  const g = new THREE.Group(); g.position.set(x, opts.y || 0, z); g.rotation.y = ry; if (opts.parent) opts.parent.add(g); else m.root.add(g);
  const O = { parent: g, cast: true, receive: true, lod: opts.lod !== undefined ? opts.lod : 0 };
  const isCardboard = mat === m.M.cardboard || mat === C.cardboard;
  m.box(w - 0.06, h - 0.05, d - 0.06, mat, 0, h / 2, 0, { ...O, tile: mat === m.M.wood || mat === C.wood ? 0.9 : 0 });
  const slat = opts.slatMat || C.woodDark;
  if (!isCardboard) {
    // chunky corner posts + top/bottom rails + diagonal brace
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(0.085, h, 0.085, slat, sx * (w / 2 - 0.04), h / 2, sz * (d / 2 - 0.04), O);
    for (const sy of [0.045, h - 0.045]) {
      m.box(w, 0.085, 0.075, slat, 0, sy, d / 2 - 0.035, { ...O, lod: 1 });
      m.box(w, 0.085, 0.075, slat, 0, sy, -d / 2 + 0.035, { ...O, lod: 1 });
      m.box(0.075, 0.085, d, slat, w / 2 - 0.035, sy, 0, { ...O, lod: 1 });
      m.box(0.075, 0.085, d, slat, -w / 2 + 0.035, sy, 0, { ...O, lod: 1 });
    }
    m.box(w * 0.9, 0.055, 0.035, slat, 0, h * 0.5, d / 2 - 0.02, { ...O, lod: 2, rz: 0.62 });
    m.box(0.16, 0.11, 0.02, C.orange, w * 0.24, h * 0.7, d / 2 + 0.005, { ...O, lod: 2 });
  } else {
    m.box(w * 0.55, 0.025, 0.014, C.paper, 0, h * 0.62, d / 2 - 0.02, { ...O, lod: 2 });
    m.box(w * 0.16, 0.06, 0.016, C.orange, 0, h * 0.62, d / 2 - 0.015, { ...O, lod: 2 });
    m.box(w * 0.9, 0.03, 0.06, C.cream, 0, h - 0.02, 0, { ...O, lod: 2 });
  }
  if (opts.collide !== false) colliderRot(m, x, z, w, d, (opts.y || 0) + h, ry, { tag: 'prop' });
  return g;
}

export function addBarrel(m, x, z, opts = {}) {
  const C = palette(m);
  const mat = opts.mat || C.blue;
  const g = new THREE.Group(); g.position.set(x, 0, z); m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  m.cyl(0.3, 0.3, 0.9, 14, mat, 0, 0.45, 0, O);
  m.cyl(0.325, 0.325, 0.055, 14, C.steel, 0, 0.25, 0, { ...O, lod: 1 });
  m.cyl(0.325, 0.325, 0.055, 14, C.steel, 0, 0.65, 0, { ...O, lod: 1 });
  m.cyl(0.31, 0.31, 0.04, 14, C.dark, 0, 0.02, 0, { ...O, lod: 1 });
  m.cyl(0.275, 0.275, 0.035, 14, opts.fire ? C.darker : C.cream, 0, 0.915, 0, { ...O, lod: 1 });
  m.cyl(0.06, 0.06, 0.045, 10, C.dark, 0.14, 0.94, 0, { ...O, lod: 2 });
  m.box(0.22, 0.16, 0.02, C.hazard, 0, 0.46, 0.3, { ...O, lod: 2 });
  if (opts.fire) {
    const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.5, 0.12) });
    m.cyl(0.02, 0.2, 0.55, 8, flameMat, 0, 1.2, 0, { parent: g, lod: 0 });
    m.cyl(0.01, 0.11, 0.4, 7, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.85, 0.4) }), 0.03, 1.15, 0.02, { parent: g, lod: 0 });
    const gl = addGlow(m, x, 1.25, z, 0xff8a2a, 3.4, 0.45, 0);
    m.fakeFlickers.push({ mat: flameMat, color: flameMat.color.clone(), glows: [gl], type: 'bad', seed: 7.3 });
  }
  m.addCollider(x, z, 0.32, 0.32, 0.92, { tag: 'prop' });
  return g;
}

export function addCone(m, x, z, opts = {}) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = opts.ry || 0; if (opts.tipped) { g.rotation.z = 1.45; g.position.y = 0.14; } m.root.add(g);
  m.box(0.38, 0.045, 0.38, C.orange, 0, 0.025, 0, { parent: g, lod: 1, cast: true, receive: true });
  m.box(0.3, 0.025, 0.3, C.darker, 0, 0.055, 0, { parent: g, lod: 2 });
  m.cyl(0.035, 0.15, 0.52, 10, C.orange, 0, 0.31, 0, { parent: g, cast: true, receive: true, lod: 1 });
  m.cyl(0.075, 0.1, 0.085, 10, C.white, 0, 0.34, 0, { parent: g, lod: 2 });
  m.cyl(0.05, 0.065, 0.06, 10, C.white, 0, 0.48, 0, { parent: g, lod: 2 });
  return g;
}

export function addDumpster(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const mat = opts.mat || C.green;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  // main tub with sloped front + chunky ribs
  m.box(2.0, 1.06, 1.12, mat, 0, 0.72, 0, { ...O, tile: 0 });
  m.box(2.08, 0.12, 1.2, C.dark, 0, 1.29, 0, O);
  m.box(2.04, 0.08, 1.16, opts.lidMat || C.dark, 0, 1.38, -0.14, { ...O, rx: -0.16 });
  m.box(2.04, 0.06, 0.08, C.steel, 0, 1.43, -0.72, { ...O, lod: 1 });
  for (const sx of [-0.72, 0, 0.72]) {
    m.box(0.1, 0.86, 0.06, C.dark, sx, 0.72, 0.58, { ...O, lod: 1 });
    m.box(0.1, 0.86, 0.06, C.dark, sx, 0.72, -0.58, { ...O, lod: 1 });
  }
  m.box(1.7, 0.16, 0.025, C.hazard, 0, 0.42, 0.585, { ...O, lod: 2 });
  m.box(1.7, 0.16, 0.025, C.hazard, 0, 0.42, -0.585, { ...O, lod: 2 });
  for (const sx of [-1.03, 1.03]) m.box(0.08, 0.74, 1.06, C.steel, sx, 0.72, 0, { ...O, lod: 1 });
  for (const sx of [-0.75, 0.75]) for (const sz of [-0.4, 0.4]) {
    m.cyl(0.12, 0.12, 0.08, 12, C.tire, sx, 0.12, sz, { ...O, rz: Math.PI / 2, lod: 1 });
    m.cyl(0.055, 0.055, 0.085, 10, C.hub, sx, 0.12, sz, { ...O, rz: Math.PI / 2, lod: 2 });
  }
  if (opts.trash !== false) {
    m.sphere(0.28, C.fabricDark, -0.45, 1.36, 0.12, { parent: g, sx: 1.1, sy: 0.8, sz: 0.95, lod: 1, cast: true });
    m.sphere(0.23, C.fabric, 0.3, 1.4, -0.1, { parent: g, lod: 1, cast: true });
    m.box(0.28, 0.2, 0.22, C.cardboard, 0.72, 1.38, 0.2, { parent: g, lod: 2, ry: 0.3, cast: true });
  }
  colliderRot(m, x, z, 2.08, 1.2, 1.4, ry, { tag: 'prop' });
  return g;
}

export function addBarrier(m, x, z, ry = 0, len = 2.0) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true, tile: 1.2 };
  // jersey barrier profile built from three stacked slabs
  m.box(len, 0.3, 0.62, C.concrete, 0, 0.15, 0, O);
  m.box(len, 0.34, 0.42, C.concrete, 0, 0.47, 0, O);
  m.box(len, 0.42, 0.26, C.concrete, 0, 0.85, 0, O);
  m.box(len + 0.04, 0.08, 0.3, C.concreteDark, 0, 1.08, 0, { ...O, lod: 1 });
  for (const sx of [-len * 0.3, 0, len * 0.3]) {
    m.box(0.34, 0.18, 0.02, C.hazard, sx, 0.86, 0.135, { parent: g, lod: 1 });
    m.box(0.34, 0.18, 0.02, C.hazard, sx, 0.86, -0.135, { parent: g, lod: 1 });
    m.box(0.1, 0.1, 0.02, C.orange, sx, 0.86, 0.14, { parent: g, lod: 2 });
  }
  m.box(0.16, 0.08, 0.02, C.emitAmber, -len * 0.36, 1.13, 0.1, { parent: g, lod: 2 });
  m.box(0.16, 0.08, 0.02, C.emitAmber, len * 0.36, 1.13, 0.1, { parent: g, lod: 2 });
  colliderRot(m, x, z, len, 0.58, 0.93, ry, { tag: 'prop' });
  return g;
}

export function addLampPost(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const h = opts.height || 5.2;
  m.cyl(0.075, 0.12, h, 12, C.dark, 0, h / 2, 0, { parent: g, cast: true, receive: true });
  m.cyl(0.22, 0.28, 0.34, 12, C.dark, 0, 0.17, 0, { parent: g, cast: true, receive: true });
  m.cyl(0.16, 0.2, 0.08, 12, C.steel, 0, 0.38, 0, { parent: g, lod: 1 });
  m.box(1.25, 0.075, 0.075, C.dark, 0.55, h - 0.08, 0, { parent: g, lod: 1, cast: true });
  m.box(0.5, 0.12, 0.26, C.dark, 1.12, h - 0.16, 0, { parent: g, lod: 1, cast: true });
  m.box(0.56, 0.045, 0.3, C.steel, 1.12, h - 0.1, 0, { parent: g, lod: 2 });
  const emitterColor = opts.color !== undefined ? opts.color : 0xffd28a;
  const emitMat = new THREE.MeshBasicMaterial({ color: emitterColor });
  m.box(0.42, 0.04, 0.19, emitMat, 1.12, h - 0.235, 0, { parent: g, lod: 0 });
  const wx = x + Math.cos(ry) * 1.12, wz = z - Math.sin(ry) * 1.12;
  const gl = addGlow(m, wx, h - 0.34, wz, opts.glowColor || 0xffc070, opts.lit ? 4.8 : 2.2, opts.lit ? 0.42 : 0.18, opts.lod || 0);
  m.fakeFlickers.push({ mat: emitMat, color: emitMat.color.clone(), glows: [gl], type: opts.flicker || 'soft', seed: (x * 0.37 + z * 0.21) % 9 });
  m.addCollider(x, z, 0.16, 0.16, 2.2, { tag: 'post' });
  return g;
}

export function addTrafficLight(m, x, z, ry = 0) {
  const C = palette(m);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  m.cyl(0.075, 0.11, 4.6, 10, C.dark, 0, 2.3, 0, { parent: g, cast: true, receive: true });
  m.cyl(0.2, 0.24, 0.22, 10, C.dark, 0, 0.11, 0, { parent: g, cast: true });
  m.box(0.34, 0.86, 0.3, C.darker, 0, 4.1, 0.16, { parent: g, lod: 1, cast: true });
  m.box(0.38, 0.08, 0.34, C.yellow, 0, 4.56, 0.16, { parent: g, lod: 2 });
  m.sphere(0.085, C.emitRed, 0, 4.36, 0.32, { parent: g, lod: 1 });
  m.sphere(0.085, C.emitOff, 0, 4.1, 0.32, { parent: g, lod: 1 });
  m.sphere(0.085, C.emitOff, 0, 3.84, 0.32, { parent: g, lod: 1 });
  addGlow(m, x + Math.sin(ry) * 0.34, 4.36, z + Math.cos(ry) * 0.34, 0xff3a24, 1.7, 0.28, 1);
  m.addCollider(x, z, 0.14, 0.14, 2.5, { tag: 'post' });
  return g;
}

export function addServerRack(m, x, z, ry = 0, opts = {}) {
  const C = palette(m);
  const w = opts.w || 0.72, d = opts.d || 0.74, h = opts.h || 2.05;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const O = { parent: g, cast: true, receive: true, lod: 0 };
  m.box(w, h, d, C.darker, 0, h / 2 + 0.03, 0, O);
  m.box(w + 0.04, 0.08, d + 0.04, C.blue, 0, h + 0.02, 0, { ...O, lod: 1 });
  m.box(w - 0.1, h - 0.2, 0.035, C.glassDark, 0, h / 2 + 0.03, d / 2 + 0.02, { ...O, lod: 1 });
  m.box(0.05, h - 0.16, 0.05, C.steel, w / 2 - 0.06, h / 2 + 0.03, d / 2 + 0.045, { ...O, lod: 1 });
  m.box(0.05, h - 0.16, 0.05, C.steel, -w / 2 + 0.06, h / 2 + 0.03, d / 2 + 0.045, { ...O, lod: 1 });
  const rng = mulberry32(opts.seed || Math.floor(x * 13 + z * 7 + 31));
  const ledMats = [C.emitGreen, C.emitAmber, C.emitCool, C.emitBlue];
  for (let row = 0; row < 7; row++) {
    const y = 0.3 + row * 0.23;
    m.box(w - 0.18, 0.04, 0.025, C.dark, 0, y, d / 2 + 0.045, { parent: g, lod: 2 });
    m.box(w - 0.18, 0.11, 0.016, C.dark, 0, y + 0.07, d / 2 + 0.04, { parent: g, lod: 2 });
    for (let k = 0; k < 3; k++) {
      const em = ledMats[Math.floor(rng() * ledMats.length)];
      m.box(0.04, 0.026, 0.014, rng() < 0.22 ? C.emitOff : em, -w / 2 + 0.17 + k * 0.09, y + 0.095, d / 2 + 0.052, { parent: g, lod: 2 });
    }
    m.box(0.055, 0.026, 0.014, rng() < 0.5 ? C.emitGreen : C.emitOff, w / 2 - 0.17, y + 0.095, d / 2 + 0.052, { parent: g, lod: 2 });
  }
  if (rng() < 0.5) {
    const gx = x + Math.sin(ry) * (d / 2 + 0.14), gz = z + Math.cos(ry) * (d / 2 + 0.14);
    addGlow(m, gx, 1.2, gz, rng() < 0.5 ? 0x3dff9a : 0x3da8ff, 1.3, 0.14, 1);
  }
  colliderRot(m, x, z, w, d, h, ry, { tag: 'furniture' });
  return g;
}

export function addCableTray(m, x1, x2, z, y = 3.6) {
  const C = palette(m);
  const len = x2 - x1;
  m.box(len, 0.09, 0.34, C.dark, (x1 + x2) / 2, y, z, { lod: 1, cast: true });
  m.box(len, 0.045, 0.055, C.steel, (x1 + x2) / 2, y + 0.075, z - 0.11, { lod: 1 });
  m.box(len, 0.045, 0.055, C.steel, (x1 + x2) / 2, y + 0.075, z + 0.11, { lod: 1 });
  for (let x = Math.min(x1, x2) + 1; x < Math.max(x1, x2); x += 2.4) m.box(0.06, 0.12, 0.38, C.steel, x, y + 0.02, z, { lod: 2 });
}

// Hanging cable curve made of a few stretched boxes (cheap Catmull-free sag)
export function addHangingCable(m, x1, y1, z1, x2, y2, z2, sag = 0.5, segments = 5, mat = null) {
  const mm = mat || m.M.rubber;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments, t1 = (i + 1) / segments;
    const ax = x1 + (x2 - x1) * t0, bx = x1 + (x2 - x1) * t1;
    const az = z1 + (z2 - z1) * t0, bz = z1 + (z2 - z1) * t1;
    const ay = y1 + (y2 - y1) * t0 - Math.sin(Math.PI * t0) * sag;
    const by = y1 + (y2 - y1) * t1 - Math.sin(Math.PI * t1) * sag;
    const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const mesh = m.box(0.04, 0.04, len, mm, mx, my, mz, { lod: 1, parent: m.propsRoot, cast: true });
    mesh.lookAt(new THREE.Vector3(mx + (bx - ax), my + (by - ay), mz + (bz - az)));
  }
}

// SWAT / tactical van. Local front is +Z.
export function addTacticalVan(m, opts = {}) {
  const C = palette(m);
  const x = opts.x || 0, z = opts.z || 0, ry = opts.ry || 0;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
  const bodyMat = opts.bodyMat || C.navy;
  const len = opts.short ? 4.5 : 5.3;
  const O = { parent: g, cast: true, receive: true };
  // main box body with beveled roof and lower skirt
  m.box(2.2, 1.95, len, bodyMat, 0, 1.46, -0.35, { ...O, tile: 1.4 });
  m.box(2.26, 0.22, len + 0.06, C.dark, 0, 0.52, -0.35, O);
  m.box(2.16, 0.12, len - 0.2, C.steel, 0, 2.48, -0.35, { ...O, lod: 1 });
  // cab / hood with chunky fenders
  m.box(2.14, 1.32, 1.35, bodyMat, 0, 1.07, len / 2 + 0.12, O);
  m.box(2.08, 0.3, 1.1, bodyMat, 0, 0.55, len / 2 + 0.98, O);
  m.box(2.2, 0.16, 0.24, C.dark, 0, 0.42, len / 2 + 1.5, O);
  // windshield + side glass (windshield sits on the cab front face, not inside the cab)
  m.box(1.5, 0.62, 0.05, C.glass, 0, 1.5, len / 2 + 0.8, { ...O, rx: -0.12, ry: 0, lod: 1 });
  m.box(0.05, 0.52, 0.86, C.glass, 1.105, 1.52, len / 2 - 0.05, { ...O, lod: 1 });
  m.box(0.05, 0.52, 0.86, C.glass, -1.105, 1.52, len / 2 - 0.05, { ...O, lod: 1 });
  m.box(1.56, 0.06, 0.06, C.steel, 0, 1.9, len / 2 + 0.58, { ...O, lod: 2 });
  // roof rack + vents + antenna
  m.box(2.16, 0.1, len - 0.4, C.dark, 0, 2.5, -0.42, O);
  m.box(0.74, 0.12, 0.84, C.steel, 0, 2.6, -1.2, { ...O, lod: 1 });
  m.box(0.5, 0.08, 0.5, C.cyan, 0, 2.68, -1.2, { ...O, lod: 2 });
  m.cyl(0.025, 0.025, 1.1, 8, C.dark, -0.85, 3.05, -1.9, { parent: g, cast: true, lod: 1 });
  // side stripe, hazard band, ribs, steps, armor plates
  for (const sx of [-1, 1]) {
    m.box(0.03, 0.26, len - 0.7, C.white, sx * 1.115, 1.36, -0.35, { ...O, lod: 1 });
    m.box(0.03, 0.09, len - 0.7, C.orange, sx * 1.12, 1.14, -0.35, { ...O, lod: 1 });
    for (const pz of [-len / 2 + 0.5, -0.5, 0.6]) m.box(0.045, 1.3, 0.05, C.steel, sx * 1.12, 1.55, pz, { ...O, lod: 2 });
    m.box(0.22, 0.09, 2.4, C.dark, sx * 1.1, 0.46, 0.6, { ...O, lod: 1 });
    m.box(0.05, 0.72, 2.5, C.dark, sx * 1.12, 0.82, -1.0, { ...O, lod: 2 });
    m.box(0.06, 0.14, 0.22, C.steel, sx * 1.16, 1.38, len / 2 - 0.2, { ...O, lod: 2 });
    m.box(0.16, 0.12, 0.08, C.dark, sx * 1.2, 1.62, len / 2 + 0.2, { ...O, lod: 2 });
  }
  // bumper / ram bar
  m.box(2.3, 0.26, 0.24, C.dark, 0, 0.55, len / 2 + 1.56, O);
  m.box(1.66, 0.08, 0.08, C.steel, 0, 0.88, len / 2 + 1.66, { ...O, lod: 1 });
  m.box(1.66, 0.08, 0.08, C.steel, 0, 0.42, len / 2 + 1.66, { ...O, lod: 1 });
  for (const sx of [-0.76, 0.76]) m.box(0.08, 0.58, 0.08, C.steel, sx, 0.65, len / 2 + 1.66, { ...O, lod: 1 });
  // grille on the cab face + a lower hood grille strip
  for (let i = 0; i < 4; i++) m.box(1.1, 0.045, 0.04, C.steel, 0, 0.78 + i * 0.09, len / 2 + 0.81, { ...O, lod: 2 });
  for (let i = 0; i < 2; i++) m.box(1.2, 0.035, 0.035, C.steel, 0, 0.56 + i * 0.07, len / 2 + 1.53, { ...O, lod: 2 });
  // rear doors + handles + spare
  m.box(0.04, 1.62, 0.03, C.dark, 0, 1.44, -0.35 - len / 2 - 0.016, { ...O, lod: 1 });
  for (const sx of [-0.16, 0.16]) m.box(0.06, 0.22, 0.05, C.steel, sx, 1.3, -0.35 - len / 2 - 0.045, { ...O, lod: 2 });
  m.box(0.9, 0.08, 0.04, C.orange, 0, 2.1, -0.35 - len / 2 - 0.02, { ...O, lod: 2 });
  // wheels with bright hubs
  for (const sx of [-1, 1]) for (const wz of [len / 2 - 0.45, -len / 2 + 0.55]) {
    m.cyl(0.45, 0.45, 0.32, 16, C.tire, sx * 1.02, 0.45, wz, { parent: g, rz: Math.PI / 2, cast: true, receive: true });
    m.cyl(0.22, 0.22, 0.34, 12, C.hub, sx * 1.04, 0.45, wz, { parent: g, rz: Math.PI / 2, lod: 1 });
    m.cyl(0.09, 0.09, 0.36, 10, C.dark, sx * 1.05, 0.45, wz, { parent: g, rz: Math.PI / 2, lod: 2 });
  }
  // lights
  const headMat = opts.lightsOff ? C.emitOff : C.emitWarm;
  for (const sx of [-0.68, 0.68]) {
    m.box(0.34, 0.18, 0.04, headMat, sx, 0.92, len / 2 + 0.81, { parent: g, lod: 1 });
    m.box(0.24, 0.32, 0.04, C.emitRed, sx * 0.92, 1.25, -0.35 - len / 2 - 0.025, { parent: g, lod: 1 });
    if (!opts.lightsOff) {
      const lz = len / 2 + 0.9;
      addGlow(m, x + Math.cos(ry) * sx + Math.sin(ry) * lz, 0.95, z - Math.sin(ry) * sx + Math.cos(ry) * lz, 0xffe2b0, 2.8, 0.26, 1);
    }
  }
  // roof light bar
  m.box(1.34, 0.11, 0.36, C.dark, 0, 2.62, len / 2 - 0.3, { parent: g, cast: true });
  addLightBar(m, g, x, z, ry, 0, 2.73, len / 2 - 0.3, opts.dimBar ? 0.22 : 0.36);
  // "police" grill flashers
  const gr = new THREE.MeshBasicMaterial({ color: 0xff3a2a }), gb = new THREE.MeshBasicMaterial({ color: 0x3a8bff });
  m.box(0.28, 0.11, 0.035, gr, -0.36, 1.0, len / 2 + 1.58, { parent: g, lod: 1 });
  m.box(0.28, 0.11, 0.035, gb, 0.36, 1.0, len / 2 + 1.58, { parent: g, lod: 1 });
  m.beacons.push({ mat: gr, color: 'red' }, { mat: gb, color: 'blue' });

  colliderRot(m, x, z, 2.42, len + 2.0, 2.65, ry, { tag: 'vehicle' });
  return g;
}

// Adds alternating red/blue roof light bar and registers materials with beacon animation.
export function addLightBar(m, parent, gx, gz, ry, lx, ly, lz, glowOp = 0.32) {
  const red = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
  const blue = new THREE.MeshBasicMaterial({ color: 0x3a8bff });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  m.box(0.58, 0.15, 0.3, red, lx - 0.32, ly, lz - 0.17, { parent, cast: true });
  m.box(0.58, 0.15, 0.3, blue, lx + 0.32, ly, lz + 0.17, { parent, cast: true });
  m.box(0.16, 0.15, 0.3, red, lx - 0.72, ly, lz - 0.17, { parent, lod: 1 });
  m.box(0.16, 0.15, 0.3, blue, lx + 0.72, ly, lz + 0.17, { parent, lod: 1 });
  m.box(0.2, 0.16, 0.32, white, lx, ly + 0.01, lz, { parent, lod: 1 });
  // world position of glows
  const wx = gx + lx * Math.cos(ry) + lz * Math.sin(ry);
  const wz = gz - lx * Math.sin(ry) + lz * Math.cos(ry);
  const gr = addGlow(m, wx - 0.35 * Math.cos(ry), ly + 0.12, wz + 0.35 * Math.sin(ry), 0xff3a24, 2.4, glowOp, 1);
  const gb = addGlow(m, wx + 0.35 * Math.cos(ry), ly + 0.12, wz - 0.35 * Math.sin(ry), 0x3a8bff, 2.4, glowOp, 1);
  m.beacons.push({ mat: red, color: 'red', glow: gr, baseOpacity: glowOp }, { mat: blue, color: 'blue', glow: gb, baseOpacity: glowOp });
}

export function addCar(m, opts = {}) {
  const C = palette(m);
  const x = opts.x || 0, z = opts.z || 0, ry = opts.ry || 0;
  const bodyMat = opts.mat || C.blue;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; if (opts.wrecked) { g.rotation.z = opts.tilt || 0.055; g.position.y = 0.02; } m.root.add(g);
  const O = { parent: g, cast: true, receive: true };
  // lower chassis + chunky fenders
  m.box(1.9, 0.3, 4.34, C.dark, 0, 0.42, 0, O);
  m.box(1.88, 0.56, 4.3, bodyMat, 0, 0.72, 0, O);
  m.box(1.84, 0.2, 1.3, bodyMat, 0, 1.0, 1.42, O);
  m.box(1.84, 0.18, 1.0, bodyMat, 0, 1.0, -1.55, O);
  // cabin with bright roof
  m.box(1.68, 0.58, 2.24, bodyMat, 0, 1.24, -0.18, O);
  m.box(1.62, 0.075, 1.92, C.cream, 0, 1.56, -0.2, { ...O, lod: 1 });
  m.box(1.7, 0.07, 2.28, C.dark, 0, 0.98, -0.18, { ...O, lod: 1 });
  // windows
  m.box(1.48, 0.42, 0.04, C.glass, 0, 1.28, 0.96, { ...O, rx: -0.5, lod: 1 });
  m.box(1.48, 0.42, 0.04, C.glass, 0, 1.28, -1.32, { ...O, rx: 0.5, lod: 1 });
  for (const sx of [-1, 1]) {
    m.box(0.04, 0.36, 0.86, C.glass, sx * 0.85, 1.29, 0.15, { ...O, lod: 1 });
    m.box(0.04, 0.36, 0.74, C.glass, sx * 0.85, 1.29, -0.75, { ...O, lod: 1 });
    m.box(0.045, 0.11, 3.2, opts.wrecked ? C.dark : (opts.police ? C.white : C.cream), sx * 0.955, 0.86, 0, { ...O, lod: 1 });
    m.box(0.06, 0.05, 0.22, C.steel, sx * 0.97, 1.02, 0.42, { ...O, lod: 2 });
    m.box(0.06, 0.05, 0.22, C.steel, sx * 0.97, 1.02, -0.72, { ...O, lod: 2 });
    m.box(0.14, 0.045, 0.05, C.dark, sx * 0.91, 1.18, 0.78, { ...O, lod: 2 });
    m.box(0.16, 0.11, 0.08, C.dark, sx * 1.0, 1.2, 0.78, { ...O, lod: 2 });
  }
  // bumpers + grille + plates
  m.box(1.96, 0.2, 0.2, C.dark, 0, 0.46, 2.2, O);
  m.box(1.96, 0.2, 0.2, C.dark, 0, 0.46, -2.2, O);
  m.box(1.2, 0.18, 0.04, C.steel, 0, 0.74, 2.17, { ...O, lod: 1 });
  for (let i = 0; i < 3; i++) m.box(1.0, 0.035, 0.05, C.dark, 0, 0.68 + i * 0.06, 2.19, { ...O, lod: 2 });
  m.box(0.46, 0.14, 0.03, C.white, 0, 0.56, 2.31, { parent: g, lod: 2 });
  // wheels with bright hubs
  for (const sx of [-1, 1]) for (const wz of [1.36, -1.38]) {
    m.cyl(0.36, 0.36, 0.26, 16, C.tire, sx * 0.9, 0.36, wz, { parent: g, rz: Math.PI / 2, cast: true, receive: true });
    m.cyl(0.18, 0.18, 0.28, 12, C.hub, sx * 0.92, 0.36, wz, { parent: g, rz: Math.PI / 2, lod: 1 });
    m.cyl(0.07, 0.07, 0.3, 10, C.dark, sx * 0.93, 0.36, wz, { parent: g, rz: Math.PI / 2, lod: 2 });
  }
  // lights
  const headMat = opts.headlightsOff || opts.wrecked ? C.emitOff : C.emitWarm;
  for (const sx of [-0.62, 0.62]) {
    m.box(0.36, 0.16, 0.04, headMat, sx, 0.76, 2.17, { parent: g, lod: 1 });
    m.box(0.32, 0.15, 0.04, C.emitRed, sx, 0.78, -2.17, { parent: g, lod: 1 });
  }
  if (opts.police) {
    // roof light bar + spotlight + door shield + white livery
    m.box(1.3, 0.1, 0.34, C.dark, 0, 1.62, -0.15, { parent: g, lod: 1, cast: true });
    addLightBar(m, g, x, z, ry, 0, 1.72, -0.15, 0.34);
    m.box(0.18, 0.12, 0.12, C.dark, 0.74, 1.46, 0.22, { parent: g, lod: 2 });
    for (const sx of [-1, 1]) {
      m.box(0.03, 0.34, 0.34, C.white, sx * 0.97, 0.86, 0.45, { parent: g, lod: 2 });
      m.box(0.035, 0.12, 0.12, C.blue, sx * 0.985, 0.86, 0.45, { parent: g, lod: 2 });
    }
    m.box(1.2, 0.12, 0.04, C.blue, 0, 0.86, 2.17, { parent: g, lod: 2 });
  }
  if (opts.wrecked) {
    // popped hood and debris
    m.box(1.72, 0.07, 1.2, bodyMat, 0, 1.34, 1.55, { parent: g, rx: -0.45, lod: 1, cast: true });
    m.box(1.78, 0.18, 0.22, C.dark, 0, 0.88, 2.06, { parent: g, lod: 1 });
    m.box(0.5, 0.12, 0.4, C.dark, 0.4, 0.2, 2.4, { parent: g, lod: 2, ry: 0.4 });
  }
  colliderRot(m, x, z, 2.0, 4.45, 1.48, ry, { tag: 'vehicle' });
  return g;
}

export function addOverheadWire(m, x1, y1, z1, x2, y2, z2, sag = 0.8) {
  addHangingCable(m, x1, y1, z1, x2, y2, z2, sag, 7, m.M.rubber);
}
