// Calder City expansion: road grid, perimeter skyline, six combat districts and landmarks.
import * as THREE from 'three';
import {
  addGlow as addGlowRaw, addBarrier, addCrate, addBarrel, addCone, addLampPost, addTrafficLight, addCar,
  addTacticalVan, addOverheadWire, addBench, addDumpster, puddle, colliderRot,
} from './props_common.js';
import { CAPTURE_POINTS, VEHICLE_SPAWNS, OUTER_PICKUPS } from './citydata.js';

const facCache = new Map();
const signCache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
}
function canvasTexture(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
function seeded(seed) {
  let s = seed | 0;
  return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) % 100000) / 100000; };
}

// A full facade texture (albedo + emissive window mask) painted once and cached.
function facadeMaterial(cols, rows, style) {
  cols = Math.max(2, Math.min(14, cols)); rows = Math.max(2, Math.min(10, rows));
  const key = `${style}|${cols}|${rows}`;
  let mat = facCache.get(key);
  if (mat) return mat;
  const rng = seeded(cols * 137 + rows * 53 + style.length * 911);
  const cw = Math.min(512, Math.max(160, cols * 46)), ch = Math.min(512, Math.max(160, rows * 56));
  const c = makeCanvas(cw, ch), e = makeCanvas(cw, ch);
  const ctx = c.getContext('2d'), em = e.getContext('2d');
  const palettes = {
    brick: ['#c97a5a', '#b86a4c', '#d98b6a', '#7a4a3a', '#ffe0a8', '#9fd4ff'],
    concrete: ['#c9d2d8', '#b7c2ca', '#dbe3e8', '#7f8d99', '#ffe1a8', '#9fd0ff'],
    teal: ['#4fa8b8', '#3f93a3', '#63bccb', '#2f6f7c', '#ffe0a0', '#b8f0ff'],
    dark: ['#6f7890', '#5f6880', '#8089a0', '#3f465c', '#ffd9a0', '#a8c4ff'],
    industrial: ['#b8a58f', '#a8947e', '#c9b7a2', '#7a6a5a', '#ffd9a0', '#b8dcf0'],
    coral: ['#e88a7a', '#d97868', '#f39c8c', '#9a4f46', '#ffe2b0', '#a8dcff'],
    cream: ['#f0dfc0', '#e2cfae', '#f8ead0', '#b09a78', '#ffdca0', '#a8d8ff'],
    sky: ['#8fc4e8', '#7bb3d8', '#a5d4f2', '#4f7f9f', '#ffe0a8', '#d0f0ff'],
    mint: ['#8fd4b8', '#7bc2a6', '#a4e2c8', '#4f8f78', '#ffe2a8', '#c8f4ff'],
    sunset: ['#e8a878', '#d89666', '#f2ba8c', '#9f6a48', '#ffe6b8', '#b0dcff'],
  };
  const pal = palettes[style] || palettes.concrete;
  ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, cw, ch);
  em.fillStyle = '#000'; em.fillRect(0, 0, cw, ch);
  // wall texture bands / bricks
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = pal[1 + Math.floor(rng() * 3)] + '';
    ctx.globalAlpha = 0.12 + rng() * 0.25;
    const bw = cw * (0.08 + rng() * 0.35), bh = ch * (0.015 + rng() * 0.05);
    ctx.fillRect(rng() * cw, rng() * ch, bw, bh);
  }
  ctx.globalAlpha = 1;
  // floor slabs (soft daylight shadow bands)
  for (let r = 0; r <= rows; r++) {
    ctx.fillStyle = 'rgba(35,45,60,0.26)'; ctx.fillRect(0, (r / rows) * ch - 2, cw, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.24)'; ctx.fillRect(0, (r / rows) * ch + 2, cw, 2);
    ctx.fillStyle = 'rgba(35,45,60,0.16)'; ctx.fillRect(0, ((r + 1) / rows) * ch - 9, cw, 9);
  }
  // vertical pilasters
  ctx.fillStyle = 'rgba(35,45,60,0.18)';
  for (let cI = 0; cI <= cols; cI++) ctx.fillRect((cI / cols) * cw - 2, 0, 4, ch);
  // windows
  const cellW = cw / cols, cellH = ch / rows;
  for (let r = 0; r < rows; r++) {
    for (let cI = 0; cI < cols; cI++) {
      const x = cI * cellW + cellW * 0.2, y = r * cellH + cellH * 0.2;
      const ww = cellW * 0.6, wh = cellH * 0.52;
      // frame
      ctx.fillStyle = pal[3]; ctx.fillRect(x - 3, y - 3, ww + 6, wh + 6);
      const lit = rng() < 0.16;
      const col = rng() < 0.58 ? pal[4] : pal[5];
      if (lit) {
        ctx.fillStyle = col; ctx.fillRect(x, y, ww, wh);
        ctx.fillStyle = 'rgba(40,50,70,0.34)';
        ctx.fillRect(x + ww * 0.48, y, 2, wh); ctx.fillRect(x, y + wh * 0.48, ww, 2);
        // blinds / interior silhouettes
        ctx.fillStyle = 'rgba(40,50,70,0.24)';
        const blind = rng() * wh * 0.45; ctx.fillRect(x, y, ww, blind);
        if (rng() < 0.35) ctx.fillRect(x + ww * (0.15 + rng() * 0.5), y + wh * 0.5, ww * 0.18, wh * 0.5);
        em.fillStyle = col; em.fillRect(x, y, ww, wh);
        em.fillStyle = 'rgba(0,0,0,0.42)';
        em.fillRect(x + ww * 0.48, y, 2, wh); em.fillRect(x, y + wh * 0.48, ww, 2);
        em.fillStyle = 'rgba(0,0,0,0.35)'; em.fillRect(x, y, ww, blind);
      } else {
        // Daylight sky-reflecting glass
        const glass = ctx.createLinearGradient(x, y, x + ww, y + wh);
        glass.addColorStop(0, '#bfe6ff'); glass.addColorStop(0.45, '#7fb8e2'); glass.addColorStop(1, '#3f7aa8');
        ctx.fillStyle = glass; ctx.fillRect(x, y, ww, wh);
        ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.beginPath();
        ctx.moveTo(x, y + wh); ctx.lineTo(x + ww * 0.55, y); ctx.lineTo(x + ww * 0.78, y); ctx.lineTo(x, y + wh); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(x + ww * 0.48, y, 2, wh); ctx.fillRect(x, y + wh * 0.48, ww, 2);
        em.fillStyle = '#0a1622'; em.fillRect(x, y, ww, wh);
      }
      // AC unit below some windows
      if (rng() < 0.18) {
        ctx.fillStyle = '#2a3238'; ctx.fillRect(x + ww * 0.25, y + wh + 7, ww * 0.5, wh * 0.16);
        ctx.fillStyle = 'rgba(160,180,190,0.25)'; ctx.fillRect(x + ww * 0.32, y + wh + 8, ww * 0.36, 2);
      }
    }
  }
  // soft weather streaks
  for (let i = 0; i < 10; i++) {
    const sx = rng() * cw, sy = rng() * ch * 0.4, sh = ch * (0.15 + rng() * 0.35);
    const grd = ctx.createLinearGradient(0, sy, 0, sy + sh);
    grd.addColorStop(0, 'rgba(40,50,60,0.16)'); grd.addColorStop(1, 'rgba(40,50,60,0)');
    ctx.fillStyle = grd; ctx.fillRect(sx, sy, 2 + rng() * 5, sh);
  }
  const map = canvasTexture(c), emap = canvasTexture(e);
  mat = new THREE.MeshStandardMaterial({
    map, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 0.2,
    roughness: 0.72, metalness: 0.12,
  });
  facCache.set(key, mat);
  return mat;
}

function signMaterial(text, opts = {}) {
  const key = `${text}|${opts.bg || ''}|${opts.fg || ''}|${opts.accent || ''}|${opts.sub || ''}`;
  let mat = signCache.get(key);
  if (mat) return mat;
  const c = makeCanvas(768, 192), ctx = c.getContext('2d');
  const bg = opts.bg || '#164a86', fg = opts.fg || '#fff7e8', accent = opts.accent || '#ffb43a';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 768, 192);
  const grd = ctx.createLinearGradient(0, 0, 768, 192);
  grd.addColorStop(0, 'rgba(255,255,255,0.07)'); grd.addColorStop(0.5, 'rgba(255,255,255,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 768, 192);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, 14, 192); ctx.fillRect(0, 0, 768, 7); ctx.fillRect(0, 185, 768, 7);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2; ctx.strokeRect(24, 20, 724, 152);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let size = opts.sub ? 82 : 100;
  ctx.font = `900 ${size}px Impact, "Arial Black", sans-serif`;
  while (ctx.measureText(text).width > 690 && size > 36) { size -= 4; ctx.font = `900 ${size}px Impact, "Arial Black", sans-serif`; }
  ctx.shadowColor = accent; ctx.shadowBlur = 14;
  ctx.fillStyle = fg; ctx.fillText(text, opts.sub ? 398 : 392, opts.sub ? 84 : 98);
  ctx.shadowBlur = 0;
  if (opts.sub) {
    ctx.font = '600 26px "Courier New", monospace'; ctx.fillStyle = accent;
    ctx.fillText(opts.sub, 392, 150);
  }
  const tex = canvasTexture(c);
  mat = new THREE.MeshStandardMaterial({
    map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.24,
    roughness: 0.62, metalness: 0.12,
  });
  signCache.set(key, mat);
  return mat;
}

export function buildCity(m) {
  const M = m.M, T = m.texPack.tex;
  const R = seeded(20261216);
  // Daylight: keep glow sprites as soft accents instead of heavy night halos.
  const addGlow = (mm, x, y, z, color, scale = 2.5, opacity = 0.45, lod = 0) => addGlowRaw(mm, x, y, z, color, scale, opacity * 0.5, lod);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const basic = (c) => new THREE.MeshBasicMaterial({ color: c });
  m.citySmoke = [];

  // ---- shared city materials (bright daylight palette) ----
  const roadMat = std({ map: T.asphalt, color: 0xc2ccd8, roughness: 0.68, metalness: 0.12 });
  const lotMat = std({ map: T.concreteDark, color: 0xd0d5d8, roughness: 0.86 });
  const mudMat = std({ color: 0x9a7a55, roughness: 0.96 });
  const scorchMat = (() => {
    const c = makeCanvas(256, 256), x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 8, 128, 128, 124);
    g.addColorStop(0, 'rgba(38,32,28,0.72)'); g.addColorStop(0.5, 'rgba(52,44,38,0.42)'); g.addColorStop(1, 'rgba(52,44,38,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    return new THREE.MeshBasicMaterial({ map: canvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  })();
  const winDark = std({ color: 0x6fb4e2, roughness: 0.12, metalness: 0.5, emissive: 0x1c3a52, emissiveIntensity: 0.25 });
  const winWarm = basic(0xffd58a), winWarmDim = basic(0xe8b06a), winCool = basic(0xb8e0ff), winRed = basic(0xff6a52), winGreen = basic(0x8ff2c0);
  const containerMats = [
    std({ map: T.corrugated, color: 0xd85a3a, roughness: 0.58, metalness: 0.3 }),
    std({ map: T.corrugated, color: 0x3f86c8, roughness: 0.58, metalness: 0.3 }),
    std({ map: T.corrugated, color: 0x4fa878, roughness: 0.58, metalness: 0.3 }),
    std({ map: T.corrugated, color: 0xf0a030, roughness: 0.58, metalness: 0.3 }),
    std({ map: T.corrugated, color: 0x9aa8b8, roughness: 0.58, metalness: 0.35 }),
    std({ map: T.corrugated, color: 0xd8c48a, roughness: 0.6, metalness: 0.28 }),
  ];
  const containerTop = std({ map: T.corrugated, color: 0x7f8b98, roughness: 0.56, metalness: 0.35 });
  const olive = std({ color: 0x7f9058, roughness: 0.7, metalness: 0.2 });
  const oliveDark = std({ color: 0x4f5c3a, roughness: 0.76, metalness: 0.18 });
  const bronze = std({ color: 0xb08a4a, roughness: 0.42, metalness: 0.55 });
  const tankWhite = std({ map: T.metal, color: 0xf2f4f0, roughness: 0.48, metalness: 0.3 });
  const craneMat = std({ color: 0xffc23a, roughness: 0.58, metalness: 0.3 });
  const stallMats = [std({ color: 0x2f7fd0, roughness: 0.82 }), std({ color: 0xe85a3a, roughness: 0.82 }), std({ color: 0xf2b63a, roughness: 0.82 })];
  const flameMat = basic(0xff8a2a), flameCore = basic(0xffe08a);
  const treeLeafMats = [
    std({ color: 0x4fb85a, roughness: 0.82, metalness: 0.02 }),
    std({ color: 0x6fd06a, roughness: 0.82, metalness: 0.02 }),
    std({ color: 0x3fa878, roughness: 0.82, metalness: 0.02 }),
    std({ color: 0x9ad85a, roughness: 0.82, metalness: 0.02 }),
  ];
  const treeTrunkMat = std({ color: 0x8a5a3a, roughness: 0.9, metalness: 0.02 });
  const planterMat = std({ color: 0xf2e6d0, roughness: 0.78, metalness: 0.05 });
  const soilMat = std({ color: 0x6a4a34, roughness: 0.96, metalness: 0.0 });
  const awningMats = [
    std({ color: 0xff7a3a, roughness: 0.72, metalness: 0.05 }),
    std({ color: 0x2f8fe8, roughness: 0.72, metalness: 0.05 }),
    std({ color: 0xffd04a, roughness: 0.72, metalness: 0.05 }),
    std({ color: 0x3fc8a8, roughness: 0.72, metalness: 0.05 }),
    std({ color: 0xf25a6a, roughness: 0.72, metalness: 0.05 }),
  ];
  const roofUnitMat = std({ color: 0xc8d2da, roughness: 0.62, metalness: 0.3 });
  const roofDarkMat = std({ color: 0x6f7f8f, roughness: 0.66, metalness: 0.3 });
  const solarMat = std({ color: 0x2f5fa8, roughness: 0.22, metalness: 0.55, emissive: 0x102a4a, emissiveIntensity: 0.25 });
  const busGlass = std({ color: 0x8fd4ff, roughness: 0.16, metalness: 0.38, emissive: 0x1a4a6a, emissiveIntensity: 0.28 });
  const bannerMats = [
    std({ color: 0xff7a3a, roughness: 0.78, metalness: 0.04 }),
    std({ color: 0x2f8fe8, roughness: 0.78, metalness: 0.04 }),
    std({ color: 0xffd04a, roughness: 0.78, metalness: 0.04 }),
    std({ color: 0x3fc8a8, roughness: 0.78, metalness: 0.04 }),
    std({ color: 0xf25a6a, roughness: 0.78, metalness: 0.04 }),
  ];
  const bannerTrimMat = std({ color: 0xfff1d0, roughness: 0.6, metalness: 0.12 });

  // ---- helpers ----
  const addSign = (text, x, y, z, w, ry = 0, opts = {}) => {
    const mat = signMaterial(text, opts);
    const h = opts.h || w / 4;
    return m.plane(w, h, mat, x, y, z, { ry, lod: opts.lod !== undefined ? opts.lod : 0, renderOrder: 2 });
  };
  // Daylight keeps only a soft hint of the old night glow sprites.
  const addGlowSign = (x, y, z, color, scale = 5, opacity = 0.22, lod = 1) => addGlow(m, x, y, z, color, scale, opacity * 0.8, lod);

  // ---- Daylight city dressing: stylized trees, planters, awnings and rooftop details ----
  const addTree = (x, z, s = 1, variant = 0) => {
    const g = new THREE.Group(); g.position.set(x, 0.05, z); g.rotation.y = R() * Math.PI * 2; m.root.add(g);
    const leaf = treeLeafMats[variant % treeLeafMats.length];
    const leaf2 = treeLeafMats[(variant + 1) % treeLeafMats.length];
    m.cyl(0.15 * s, 0.24 * s, 2.3 * s, 8, treeTrunkMat, 0, 1.15 * s, 0, { parent: g, cast: true, lod: 0 });
    m.cyl(0.07 * s, 0.1 * s, 1.25 * s, 6, treeTrunkMat, 0.36 * s, 2.2 * s, 0.08 * s, { parent: g, rz: -0.55, cast: true, lod: 0 });
    m.cyl(0.07 * s, 0.1 * s, 1.15 * s, 6, treeTrunkMat, -0.32 * s, 2.15 * s, -0.12 * s, { parent: g, rz: 0.6, cast: true, lod: 0 });
    m.sphere(1.2 * s, leaf, 0, 3.45 * s, 0, { parent: g, cast: true, lod: 0, sx: 1.15, sy: 0.92, sz: 1.08, ws: 10, hs: 7 });
    m.sphere(0.88 * s, leaf2, 0.85 * s, 3.05 * s, 0.25 * s, { parent: g, cast: true, lod: 0, sx: 1.05, sy: 0.9, sz: 1.0, ws: 9, hs: 6 });
    m.sphere(0.82 * s, leaf, -0.78 * s, 3.12 * s, -0.3 * s, { parent: g, cast: true, lod: 0, sx: 1.0, sy: 0.9, sz: 1.05, ws: 9, hs: 6 });
    m.sphere(0.72 * s, leaf2, 0.12 * s, 4.12 * s, -0.2 * s, { parent: g, cast: true, lod: 0, sx: 1.0, sy: 0.88, sz: 1.0, ws: 9, hs: 6 });
    m.sphere(0.66 * s, leaf, -0.2 * s, 2.95 * s, 0.82 * s, { parent: g, cast: true, lod: 0, sx: 1.0, sy: 0.9, sz: 1.0, ws: 9, hs: 6 });
    return g;
  };

  const addPlanter = (x, z, w = 2.4, d = 1.1, ry = 0, withTree = true, variant = 0) => {
    const g = new THREE.Group(); g.position.set(x, 0.05, z); g.rotation.y = ry; m.root.add(g);
    m.box(w, 0.62, d, planterMat, 0, 0.31, 0, { parent: g, cast: true, receive: true, lod: 0 });
    m.box(w + 0.12, 0.12, d + 0.12, roofDarkMat, 0, 0.64, 0, { parent: g, cast: true, lod: 0 });
    m.box(w - 0.28, 0.08, d - 0.28, soilMat, 0, 0.68, 0, { parent: g, lod: 0 });
    const leaf = treeLeafMats[(variant + 2) % treeLeafMats.length];
    for (let i = 0; i < 5; i++) {
      const fx = (i / 4 - 0.5) * (w - 0.6), fz = (i % 2 ? 0.18 : -0.18) * d;
      m.sphere(0.2 + (i % 2) * 0.05, i % 3 === 0 ? awningMats[2] : leaf, fx, 0.86, fz, { parent: g, cast: true, lod: 0, sx: 1.0, sy: 0.8, sz: 1.0, ws: 7, hs: 5 });
    }
    if (withTree) {
      const t = addTree(0, 0, 0.82, variant);
      g.add(t); t.position.set(0, 0.66, 0);
    }
    return g;
  };

  const addAwning = (x, y, z, w, d, ry = 0, matIdx = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
    const a = awningMats[matIdx % awningMats.length], b = awningMats[(matIdx + 2) % awningMats.length];
    const n = Math.max(3, Math.round(w / 0.55));
    for (let i = 0; i < n; i++) {
      const sw = w / n, sx = -w / 2 + sw * (i + 0.5);
      m.box(sw + 0.01, 0.09, d, i % 2 ? b : a, sx, 0, 0, { parent: g, rx: -0.18, cast: true, lod: 0 });
      m.box(sw + 0.01, 0.26, 0.07, i % 2 ? b : a, sx, -0.2, d * 0.48, { parent: g, cast: true, lod: 0 });
    }
    m.box(w + 0.08, 0.1, 0.1, roofDarkMat, 0, 0.08, -d * 0.48, { parent: g, cast: true, lod: 0 });
    return g;
  };

  // Vertical civic banner mounted on a facade. Local +Z is the outward face.
  const addBanner = (x, y, z, ry = 0, matIdx = 0, w = 0.92, h = 2.25) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; m.root.add(g);
    const mat = bannerMats[matIdx % bannerMats.length];
    m.plane(w, h, mat, 0, 0, 0.035, { parent: g, lod: 1, renderOrder: 2 });
    m.box(w + 0.1, 0.075, 0.06, bannerTrimMat, 0, h / 2 + 0.035, 0.02, { parent: g, lod: 1 });
    m.box(w + 0.1, 0.075, 0.06, bannerTrimMat, 0, -h / 2 - 0.035, 0.02, { parent: g, lod: 1 });
    m.box(w * 0.16, h * 0.86, 0.025, bannerTrimMat, -w * 0.28, 0, 0.052, { parent: g, lod: 2 });
    m.box(w * 0.16, h * 0.86, 0.025, bannerTrimMat, w * 0.28, 0, 0.052, { parent: g, lod: 2 });
    m.sphere(0.075, bannerTrimMat, 0, h / 2 + 0.12, 0.02, { parent: g, lod: 2 });
    return g;
  };

  // Keep added street furniture clear of pickups, vehicle spawns and existing colliders.
  const clearOfPoints = (x, z, r = 1.2) => {
    for (const p of (m.pickupSpawns || [])) if (Math.hypot(p.x - x, p.z - z) < r + 1.2) return false;
    for (const v of VEHICLE_SPAWNS) if (Math.hypot(v.x - x, v.z - z) < r + 2.4) return false;
    return true;
  };
  const placeBench = (x, z, ry = 0, len = 2.3) => {
    if (m.isBlocked(x, z, 1.45) || !clearOfPoints(x, z, 1.3)) return false;
    addBench(m, x, z, ry, len);
    return true;
  };
  const placeDumpster = (x, z, ry = 0, opts = {}) => {
    if (m.isBlocked(x, z, 1.55) || !clearOfPoints(x, z, 1.4)) return false;
    addDumpster(m, x, z, ry, opts);
    return true;
  };
  const placeFlowerPlanter = (x, z, w = 2.0, d = 1.0, ry = 0, variant = 0) => {
    if (m.isBlocked(x, z, 1.0) || !clearOfPoints(x, z, 1.0)) return false;
    addPlanter(x, z, w, d, ry, false, variant);
    return true;
  };

  // Colorful sidewalk cafe set: round table, two chairs and a striped octagonal umbrella.
  const addCafeSet = (x, z, matIdx = 0, ry = 0) => {
    const g = new THREE.Group(); g.position.set(x, 0.06, z); g.rotation.y = ry; m.root.add(g);
    const a = awningMats[matIdx % awningMats.length], b = bannerTrimMat;
    const metal = std({ color: 0xe8eef2, roughness: 0.35, metalness: 0.65 });
    // Table and base
    m.cyl(0.56, 0.56, 0.07, 14, planterMat, 0, 0.76, 0, { parent: g, cast: true, lod: 1 });
    m.cyl(0.62, 0.62, 0.035, 14, awningMats[(matIdx + 2) % awningMats.length], 0, 0.725, 0, { parent: g, lod: 1 });
    m.cyl(0.055, 0.07, 0.72, 8, metal, 0, 0.38, 0, { parent: g, cast: true, lod: 1 });
    m.cyl(0.3, 0.34, 0.06, 10, metal, 0, 0.03, 0, { parent: g, lod: 1 });
    // Umbrella pole, finial and alternating wedge panels
    m.cyl(0.045, 0.055, 2.55, 8, metal, 0, 1.3, 0, { parent: g, cast: true, lod: 1 });
    for (let i = 0; i < 8; i++) {
      const wg = new THREE.Group(); wg.rotation.y = (i / 8) * Math.PI * 2; g.add(wg);
      m.box(0.6, 0.045, 1.18, i % 2 ? b : a, 0, 2.34, 0.56, { parent: wg, rx: 0.36, cast: true, lod: 1 });
      // scalloped valance drop
      m.box(0.6, 0.16, 0.035, i % 2 ? a : b, 0, 2.07, 1.14, { parent: wg, lod: 2 });
    }
    m.sphere(0.085, awningMats[(matIdx + 2) % awningMats.length], 0, 2.72, 0, { parent: g, cast: true, lod: 1, ws: 8, hs: 6 });
    // Two simple chairs opposite each other
    for (const side of [-1, 1]) {
      const cg = new THREE.Group(); cg.position.set(0, 0, side * 0.95); cg.rotation.y = side > 0 ? 0 : Math.PI; g.add(cg);
      m.box(0.48, 0.07, 0.46, planterMat, 0, 0.46, 0, { parent: cg, cast: true, lod: 1 });
      m.box(0.48, 0.48, 0.07, planterMat, 0, 0.72, -0.22, { parent: cg, cast: true, lod: 1 });
      for (const lx of [-0.2, 0.2]) for (const lz of [-0.19, 0.19]) m.box(0.055, 0.46, 0.055, metal, lx, 0.23, lz, { parent: cg, lod: 2 });
    }
    return g;
  };
  const placeCafeSet = (x, z, matIdx = 0, ry = 0) => {
    if (m.isBlocked(x, z, 1.55) || !clearOfPoints(x, z, 1.55)) return false;
    addCafeSet(x, z, matIdx, ry);
    return true;
  };

  const addRoofDressing = (o) => {
    const { x1, x2, z1, z2, h } = o;
    const w = x2 - x1, d = z2 - z1;
    if (w < 7 || d < 7) return;
    const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    const y0 = h + 0.22;
    // AC / ventilation units
    const acCount = w * d > 150 ? 3 : 2;
    for (let i = 0; i < acCount; i++) {
      const ax = x1 + 1.6 + R() * Math.max(0.5, w - 3.2);
      const az = z1 + 1.5 + R() * Math.max(0.5, d - 3.0);
      const aw = 1.1 + R() * 0.5, ah = 0.75 + R() * 0.3, ad = 0.9 + R() * 0.4;
      m.box(aw, ah, ad, roofUnitMat, ax, y0 + ah / 2, az, { cast: true, receive: true, lod: 1 });
      m.box(aw * 0.72, 0.06, ad * 0.72, roofDarkMat, ax, y0 + ah + 0.03, az, { lod: 1 });
      m.cyl(0.26, 0.26, 0.08, 10, roofDarkMat, ax, y0 + ah + 0.08, az, { lod: 1 });
    }
    // solar panels on some roofs
    if (R() < 0.55 && w > 10 && d > 9) {
      const px = x1 + 2.0 + R() * Math.max(0.5, w - 7.5), pz = z1 + 2.0 + R() * Math.max(0.5, d - 6.0);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        m.box(1.55, 0.07, 1.0, solarMat, px + c * 1.72, y0 + 0.45, pz + r * 1.2, { rx: -0.32, cast: true, lod: 1 });
        m.box(1.62, 0.05, 0.08, roofUnitMat, px + c * 1.72, y0 + 0.28, pz + r * 1.2 - 0.42, { lod: 2 });
      }
    }
    // water tank on larger roofs
    if (w > 13 && d > 10 && R() < 0.65) {
      const tx = x2 - 2.4, tz = z2 - 2.4;
      for (const [lx, lz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) m.box(0.12, 1.1, 0.12, roofDarkMat, tx + lx, y0 + 0.55, tz + lz, { cast: true, lod: 1 });
      m.cyl(0.9, 0.9, 1.7, 12, roofUnitMat, tx, y0 + 1.95, tz, { cast: true, lod: 1 });
      m.cyl(0.98, 0.98, 0.12, 12, roofDarkMat, tx, y0 + 2.82, tz, { lod: 1 });
      m.cyl(0.1, 0.98, 0.5, 12, roofUnitMat, tx, y0 + 3.1, tz, { lod: 1 });
    }
    // roof access hatch + vent pipe
    m.box(1.0, 0.55, 1.0, roofDarkMat, cx + (R() - 0.5) * Math.max(0.5, w - 4), y0 + 0.275, cz + (R() - 0.5) * Math.max(0.5, d - 4), { cast: true, lod: 1 });
    m.cyl(0.1, 0.12, 1.2, 8, roofUnitMat, x1 + 1.2, y0 + 0.6, z2 - 1.2, { cast: true, lod: 1 });
    // roof-edge planter boxes
    if (R() < 0.5) {
      const leaf = treeLeafMats[Math.floor(R() * treeLeafMats.length)];
      const px = x1 + 1.4 + R() * Math.max(0.5, w - 4.0);
      m.box(1.8, 0.4, 0.55, planterMat, px, y0 + 0.2, z1 + 0.55, { cast: true, lod: 1 });
      for (let i = 0; i < 3; i++) m.sphere(0.28, leaf, px - 0.55 + i * 0.55, y0 + 0.58, z1 + 0.55, { sx: 1.0, sy: 0.8, sz: 1.0, ws: 7, hs: 5, cast: true, lod: 1 });
    }
  };

  const addSmokeColumn = (x, y, z, opts = {}) => {
    const count = opts.count || 5, color = opts.color || 0x7b828a;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: m.texPack.U.smoke, color, transparent: true, opacity: 0, depthWrite: false, fog: true,
      });
      const sp = new THREE.Sprite(mat);
      const phase = i / count + R() * 0.08;
      sp.position.set(x, y, z);
      m.detailRoot.add(sp);
      m.citySmoke.push({
        sprite: sp, x: x + (R() - 0.5) * 0.4, y0: y, z: z + (R() - 0.5) * 0.4, phase,
        rise: opts.rise || 9, spread: opts.spread || 2.4, scale: (opts.scale || 2.6) * (0.75 + i * 0.13),
        opacity: opts.opacity || 0.34, drift: (R() - 0.5) * 0.6,
      });
    }
  };
  const addFire = (x, y, z, opts = {}) => {
    const s = opts.scale || 1;
    const g = new THREE.Group(); g.position.set(x, y, z); m.root.add(g);
    m.cyl(0.02 * s, 0.26 * s, 0.9 * s, 7, flameMat, 0, 0.45 * s, 0, { parent: g, lod: 0 });
    m.cyl(0.01 * s, 0.13 * s, 0.65 * s, 6, flameCore, 0.04, 0.38 * s, 0.02, { parent: g, lod: 0 });
    const gl = addGlow(m, x, y + 0.55 * s, z, opts.color || 0xff7a24, 3.4 * s, 0.42, opts.lod !== undefined ? opts.lod : 1);
    m.fakeFlickers.push({ mat: flameMat, color: flameMat.color.clone(), glows: [gl], type: 'bad', seed: x * 0.31 + z * 0.17 });
    return g;
  };

  // Enterable building shell with real wall gaps + colliders. Openings are wall gaps without doors.
  const addShell = (o) => {
    const { x1, x2, z1, z2, h } = o;
    const t = o.t || 0.42, mat = o.wallMat || M.brick, tile = o.tile || 2.4, doorH = o.doorH || 2.8;
    const wallOpts = { t, h, mat, tile };
    const gapsFor = (side) => (o.openings?.[side] || []).map((g) => ({
      a: g.at - g.w / 2, b: g.at + g.w / 2, doorH: g.doorH || doorH, lintel: g.lintel !== false,
    }));
    m.wallZ(z2, x1, x2, { ...wallOpts, gaps: gapsFor('s') });
    m.wallZ(z1, x1, x2, { ...wallOpts, gaps: gapsFor('n') });
    m.wallX(x1, z1, z2, { ...wallOpts, gaps: gapsFor('w') });
    m.wallX(x2, z1, z2, { ...wallOpts, gaps: gapsFor('e') });
    m.floorPad(x1 + t * 0.5, x2 - t * 0.5, z1 + t * 0.5, z2 - t * 0.5, o.floorMat || M.concreteDark, 0.052, o.floorTile || 2.1);
    // roof slab + parapet cap
    const roofMat = o.roofMat || M.concreteDark;
    m.box(x2 - x1 + 0.34, 0.22, z2 - z1 + 0.34, roofMat, (x1 + x2) / 2, h + 0.11, (z1 + z2) / 2, { tile: 2.6, lod: 'struct' });
    m.box(x2 - x1 + 0.42, 0.2, 0.3, roofMat, (x1 + x2) / 2, h + 0.3, z1, { lod: 1 });
    m.box(x2 - x1 + 0.42, 0.2, 0.3, roofMat, (x1 + x2) / 2, h + 0.3, z2, { lod: 1 });
    m.box(0.3, 0.2, z2 - z1 + 0.42, roofMat, x1, h + 0.3, (z1 + z2) / 2, { lod: 1 });
    m.box(0.3, 0.2, z2 - z1 + 0.42, roofMat, x2, h + 0.3, (z1 + z2) / 2, { lod: 1 });
    if (o.zoneName) m.indoorZones.push({ name: o.zoneName, x1, x2, z1, z2 });
    addRoofDressing(o);
    // interior ceiling tubes + soft fake light
    if (o.lights !== false) {
      const step = Math.max(4.5, Math.min(x2 - x1, z2 - z1) * 0.65);
      const color = o.lightColor || 0xffc98a, emMat = o.lightMat || M.emitWarm;
      for (let lx = x1 + step * 0.55; lx < x2 - 1; lx += step) {
        const lz = (z1 + z2) / 2;
        m.box(1.25, 0.08, 0.2, emMat, lx, h - 0.16, lz, { lod: 1 });
        addGlow(m, lx, h - 0.38, lz, color, 3.4, 0.2, 1);
      }
    }
    return o;
  };

  // Window strip along a shell wall. side: 's' (+z face), 'n' (-z), 'e' (+x), 'w' (-x)
  const addWindows = (side, fixed, list, y, opts = {}) => {
    const w = opts.w || 1.15, h = opts.h || 1.35;
    for (let i = 0; i < list.length; i++) {
      const pos = list[i];
      const q = opts.mats ? opts.mats[i % opts.mats.length] : (R() < 0.35 ? winWarm : R() < 0.55 ? winCool : R() < 0.85 ? winDark : winWarmDim);
      const n = opts.n !== undefined ? opts.n : 1;
      if (side === 's') m.plane(w, h, q, pos, y, fixed + 0.035 * n, { ry: n > 0 ? 0 : Math.PI, lod: 1 });
      else if (side === 'n') m.plane(w, h, q, pos, y, fixed - 0.035 * n, { ry: n > 0 ? Math.PI : 0, lod: 1 });
      else if (side === 'e') m.plane(w, h, q, fixed + 0.035 * n, y, pos, { ry: n > 0 ? Math.PI / 2 : -Math.PI / 2, lod: 1 });
      else m.plane(w, h, q, fixed - 0.035 * n, y, pos, { ry: n > 0 ? -Math.PI / 2 : Math.PI / 2, lod: 1 });
      // sill
      if (opts.sill !== false) {
        if (side === 's' || side === 'n') m.box(w + 0.18, 0.07, 0.16, M.concreteDark, pos, y - h / 2 - 0.04, fixed + (side === 's' ? 0.07 : -0.07) * (n > 0 ? 1 : -1), { lod: 2 });
        else m.box(0.16, 0.07, w + 0.18, M.concreteDark, fixed + (side === 'e' ? 0.07 : -0.07) * (n > 0 ? 1 : -1), y - h / 2 - 0.04, pos, { lod: 2 });
      }
    }
  };

  // Solid background/midground building with painted windowed facades (3 material groups).
  const addBlockBuilding = (x, z, w, d, h, style, opts = {}) => {
    const rows = Math.max(2, Math.round(h / 3.1));
    const matX = facadeMaterial(Math.max(2, Math.round(d / 2.7)), rows, style);
    const matZ = facadeMaterial(Math.max(2, Math.round(w / 2.9)), rows, style);
    const roof = opts.roofMat || M.concreteDark;
    const mesh = new THREE.Mesh(m.geoBox(w, h, d), [matX, matX, roof, roof, matZ, matZ]);
    mesh.position.set(x, h / 2, z);
    m.structRoot.add(mesh);
    if (opts.collide !== false) m.addAABB(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h, { tag: 'building' });
    if (opts.cap !== false) m.box(w + 0.4, 0.34, d + 0.4, roof, x, h + 0.12, z, { lod: 1 });
    if (opts.roofBox !== false) {
      m.box(w * 0.24, 1.15, d * 0.34, roofUnitMat, x - w * 0.18, h + 0.75, z - d * 0.1, { lod: 1 });
      m.box(w * 0.14, 0.65, d * 0.2, roofDarkMat, x + w * 0.22, h + 0.5, z + d * 0.12, { lod: 2 });
    }
    if (opts.antenna) {
      m.cyl(0.05, 0.07, 4.8, 6, roofDarkMat, x + w * 0.3, h + 2.6, z, { lod: 1 });
      addGlow(m, x + w * 0.3, h + 5.05, z, 0xff2a18, 0.9, 0.4, 2);
    }
    return mesh;
  };

  const addStorageTank = (x, z, r, h, mat, bandMat) => {
    m.cyl(r * 0.98, r, h, 18, mat, x, h / 2 + 0.04, z, { lod: 0, receive: true });
    m.cyl(r * 0.99, r * 0.99, 0.34, 18, bandMat, x, h * 0.6, z, { lod: 1 });
    m.cyl(r * 0.2, r * 0.98, r * 0.34, 18, mat, x, h + r * 0.15, z, { lod: 1 });
    // ladder
    for (let i = 0; i < 5; i++) m.box(0.06, 0.05, 0.5, M.metalBlack, x + r * 0.55, 0.9 + i * 1.1, z - r - 0.03, { lod: 2 });
    m.box(0.06, h * 0.9, 0.06, M.metalBlack, x + r * 0.55 - 0.18, h * 0.45, z - r - 0.03, { lod: 2 });
    m.box(0.06, h * 0.9, 0.06, M.metalBlack, x + r * 0.55 + 0.18, h * 0.45, z - r - 0.03, { lod: 2 });
    addGlow(m, x, h + r * 0.35, z, 0xffb35a, 1.4, 0.22, 2);
    m.addCollider(x, z, r * 0.84, r * 0.84, h, { tag: 'tank' });
  };

  const addContainer = (x, z, ry, opts = {}) => {
    const len = 6.1, w = 2.45, h = 2.6, stack = opts.stack || 1;
    const base = opts.color !== undefined ? opts.color : Math.floor(R() * containerMats.length);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
    for (let s = 0; s < stack; s++) {
      const mat = containerMats[(base + s) % containerMats.length], y = s * (h + 0.02) + h / 2 + 0.03;
      m.box(len, h, w, mat, 0, y, 0, { parent: g, tile: 2.2, receive: true });
      m.box(len + 0.06, 0.1, w + 0.06, containerTop, 0, y - h / 2 + 0.03, 0, { parent: g, lod: 1 });
      m.box(len + 0.05, 0.12, w + 0.05, containerTop, 0, y + h / 2, 0, { parent: g, lod: 1 });
      // rib strips
      for (const sx of [-2.2, -1.1, 0, 1.1, 2.2]) {
        m.box(0.1, h * 0.84, 0.06, containerTop, sx, y, w / 2 + 0.015, { parent: g, lod: 1 });
        m.box(0.1, h * 0.84, 0.06, containerTop, sx, y, -w / 2 - 0.015, { parent: g, lod: 1 });
      }
      // door bars on the -x end
      for (const sz of [-0.55, 0.55]) m.box(0.06, h * 0.82, 0.07, M.metal, -len / 2 - 0.02, y, sz, { parent: g, lod: 1 });
      for (const sx of [-1.8, 1.8]) for (const sz of [-0.88, 0.88]) { m.box(0.2, 0.16, 0.2, M.metalBlack, sx, y - h / 2 + 0.1, sz, { parent: g, lod: 2 }); }
    }
    colliderRot(m, x, z, len, w, h * stack + 0.04, ry, { tag: 'container' });
  };

  const addStall = (x, z, ry, matIdx = 0) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
    for (const sx of [-1.25, 1.25]) for (const sz of [-0.85, 0.85]) m.box(0.08, 2.45, 0.08, M.woodDark, sx, 1.22, sz, { parent: g, cast: true, lod: 1 });
    // awning (sloped)
    m.box(3.1, 0.07, 2.5, stallMats[matIdx % stallMats.length], 0, 2.5, 0.12, { parent: g, rx: -0.1, cast: true });
    m.box(3.1, 0.2, 0.05, stallMats[(matIdx + 1) % stallMats.length], 0, 2.33, 1.36, { parent: g, lod: 1 });
    // counter
    m.box(2.55, 0.92, 0.72, M.wood, 0, 0.48, -0.3, { parent: g, cast: true });
    m.box(2.65, 0.08, 0.86, M.woodDark, 0, 0.97, -0.3, { parent: g, cast: true });
    for (const sx of [-0.8, -0.2, 0.45, 0.9]) {
      m.box(0.32, 0.26 + R() * 0.16, 0.32, R() < 0.5 ? M.cardboard : M.plasticTan, sx, 1.15 + R() * 0.04, -0.32, { parent: g, cast: true, lod: 1 });
    }
    colliderRot(m, x, z, 2.7, 1.1, 1.15, ry, { tag: 'prop' });
    addGlow(m, x, 1.95, z, 0xffb45e, 2.6, 0.24, 1);
    m.box(0.35, 0.06, 0.06, M.emitWarm, x + Math.sin(ry) * 0.1, 2.22, z + Math.cos(ry) * 0.1, { parent: null, lod: 1 });
  };

  const addBus = (x, z, ry, colorMat) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
    const P = { parent: g, cast: false, receive: true };
    m.box(2.95, 1.2, 9.4, colorMat, 0, 1.0, 0, { ...P, tile: 2.2 });
    m.box(2.85, 1.55, 9.0, colorMat, 0, 2.3, 0, { ...P, tile: 2.2 });
    m.box(2.9, 0.14, 9.35, M.metalWhite, 0, 3.12, 0, { ...P, lod: 1 });
    m.box(2.6, 0.34, 3.4, roofUnitMat, 0, 3.34, 1.2, { ...P, lod: 1 });
    // bright side stripe + roof AC pod for a readable stylized city bus
    m.box(0.05, 0.34, 8.8, awningMats[2], -1.49, 1.42, 0, { parent: g, lod: 1 });
    m.box(0.05, 0.34, 8.8, awningMats[2], 1.49, 1.42, 0, { parent: g, lod: 1 });
    m.box(1.5, 0.28, 2.2, roofDarkMat, 0, 3.38, -2.2, { ...P, lod: 1 });
    for (const sx of [-1.47, 1.47]) {
      for (let i = -3; i <= 3; i++) m.box(0.04, 0.82, 0.95, busGlass, sx, 2.32, i * 1.18, { parent: g, lod: 1 });
      m.box(0.07, 0.92, 8.6, M.metalBlack, sx * 1.01, 1.58, 0, { parent: g, lod: 1 });
    }
    m.box(2.5, 0.95, 0.05, busGlass, 0, 2.32, -4.52, { ...P, lod: 1 });
    m.box(2.5, 0.95, 0.05, busGlass, 0, 2.32, 4.52, { ...P, lod: 1 });
    m.box(1.6, 0.3, 0.06, M.emitWarm, 0, 2.92, -4.56, { ...P, lod: 1 });
    for (const sx of [-1.25, 1.25]) for (const wz of [-3.0, 2.7]) {
      m.cyl(0.52, 0.52, 0.3, 12, M.rubber, sx, 0.52, wz, { parent: g, rz: Math.PI / 2 });
      m.cyl(0.26, 0.26, 0.32, 10, M.metal, sx * 1.03, 0.52, wz, { parent: g, rz: Math.PI / 2, lod: 1 });
    }
    m.box(2.9, 0.22, 0.2, M.metalBlack, 0, 0.62, -4.75, { parent: g });
    addGlow(m, x, 1.0, z, 0xffb45e, 4.2, 0.18, 1);
    colliderRot(m, x, z, 3.05, 9.5, 3.25, ry, { tag: 'vehicle' });
    return g;
  };

  const addHeloWreck = (x, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; m.root.add(g);
    // tail boom
    m.box(0.72, 0.7, 5.6, olive, 0.55, 1.75, 4.1, { parent: g, cast: false, ry: -0.08, rz: 0.05 });
    m.box(0.12, 2.2, 1.25, oliveDark, 1.05, 2.85, 6.55, { parent: g, rz: 0.28 });
    m.box(0.06, 0.22, 1.8, oliveDark, 1.1, 3.1, 6.9, { parent: g, ry: 0.55 });
    m.box(0.06, 1.7, 0.24, oliveDark, 1.1, 3.1, 6.9, { parent: g, ry: 0.55, rz: 0.2 });
    // main fuselage (two broken sections, tilted)
    m.box(2.45, 2.0, 4.4, olive, 0, 1.28, 0.3, { parent: g, rz: 0.1, rx: -0.04, cast: false, tile: 1.8 });
    m.box(2.2, 0.45, 4.0, oliveDark, 0, 2.3, 0.3, { parent: g, rz: 0.1, rx: -0.04, lod: 1 });
    // cockpit nose, crumpled
    m.box(1.9, 1.35, 1.85, olive, 0.12, 1.05, -2.55, { parent: g, rz: -0.13, rx: -0.16, cast: false });
    m.box(1.5, 0.7, 0.08, M.glassDark, 0.12, 1.34, -3.4, { parent: g, rx: -0.42, rz: -0.12 });
    m.box(0.08, 0.62, 1.35, M.glassDark, -0.82, 1.42, -2.62, { parent: g, rz: 0.14, lod: 1 });
    m.box(0.08, 0.62, 1.35, M.glassDark, 1.05, 1.42, -2.62, { parent: g, rz: -0.12, lod: 1 });
    // open cabin door / interior
    m.box(0.06, 1.25, 1.4, M.metalBlack, 1.26, 1.32, 0.1, { parent: g, lod: 1 });
    m.box(1.4, 1.1, 0.06, M.emitOff, 0, 1.35, 2.5, { parent: g, lod: 1 });
    // rotor mast + broken blades
    m.cyl(0.22, 0.28, 0.7, 10, M.metalBlack, 0, 2.65, 0.3, { parent: g, lod: 1 });
    m.box(8.8, 0.07, 0.34, M.metalBlack, -2.3, 2.95, 0.0, { parent: g, ry: 0.34, rz: 0.09, lod: 1 });
    m.box(6.4, 0.07, 0.34, M.metal, 1.7, 2.9, 2.2, { parent: g, ry: -0.5, rz: -0.08, lod: 1 });
    m.box(4.4, 0.06, 0.3, M.metalBlack, 2.2, 2.55, -1.4, { parent: g, ry: 0.95, rz: 0.22, lod: 1 });
    // skids
    for (const sx of [-1.1, 1.1]) {
      m.box(0.12, 0.12, 3.6, M.metalBlack, sx, 0.14, 0.3, { parent: g, rz: 0.06 });
      m.box(0.1, 0.5, 0.1, M.metalBlack, sx, 0.45, -0.6, { parent: g, rz: sx * 0.2 });
      m.box(0.1, 0.5, 0.1, M.metalBlack, sx, 0.45, 1.2, { parent: g, rz: sx * 0.2 });
    }
    // engine fire glow on the torn side
    addGlow(m, x + Math.cos(ry) * -0.6 - Math.sin(ry) * -1.2, 1.9, z - Math.sin(ry) * -0.6 + Math.cos(ry) * -1.2, 0xff7b2a, 4.8, 0.38, 0);
    // colliders: body + tail
    colliderRot(m, x, z, 5.4, 4.2, 2.35, ry, { tag: 'wreck' });
    const tx = x + Math.sin(ry) * 4.3, tz = z + Math.cos(ry) * 4.3;
    colliderRot(m, tx, tz, 1.2, 4.8, 1.9, ry, { tag: 'wreck' });
    return g;
  };

  const addRailcar = (cx, len, z, mat, opts = {}) => {
    const g = new THREE.Group(); g.position.set(cx, 0, z); m.root.add(g);
    const H = opts.loco ? 3.75 : 3.35;
    m.box(len, 0.38, 2.45, M.metalBlack, 0, 0.95, 0, { parent: g, tile: 1.6 });
    if (opts.loco) {
      m.box(len, 1.9, 2.85, mat, -1.2, 2.05, 0, { parent: g, tile: 2.0 });
      m.box(len * 0.3, 2.5, 2.85, mat, len * 0.33, 2.55, 0, { parent: g, tile: 2.0 });
      m.box(len * 0.3 + 0.06, 0.2, 2.9, M.metalBlack, len * 0.33, 3.86, 0, { parent: g, lod: 1 });
      for (const sx of [-0.55, 0.55]) m.box(len * 0.3 * 0.62, 0.65, 0.05, M.glassDark, len * 0.33 + 0.1, 3.1, sx * 2.58, { parent: g, lod: 1 });
      m.box(len * 0.26, 0.9, 2.0, M.emitOff, len * 0.33, 3.1, 0, { parent: g, rx: 0, ry: 0, lod: 1 });
      m.box(0.7, 0.55, 2.2, mat, len * 0.33, 3.1, 0, { parent: g, lod: 2 });
      addGlow(m, cx + len * 0.33, 3.2, z, 0xffd08a, 4.5, 0.3, 1);
      m.cyl(0.16, 0.2, 1.1, 8, M.metalBlack, cx - len * 0.42, 3.45, z, { lod: 1 });
    } else {
      m.box(len, 2.45, 2.85, mat, 0, 2.25, 0, { parent: g, tile: 2.2 });
      m.box(len + 0.1, 0.18, 2.95, M.metalBlack, 0, 3.52, 0, { parent: g, lod: 1 });
      for (let x = -len / 2 + 0.9; x < len / 2; x += 1.2) {
        m.box(0.13, 2.2, 0.05, M.metalBlack, x, 2.25, 1.45, { parent: g, lod: 1 });
        m.box(0.13, 2.2, 0.05, M.metalBlack, x, 2.25, -1.45, { parent: g, lod: 1 });
      }
      m.box(0.06, 2.1, 1.3, M.metalPainted, len / 2 + 0.02, 2.2, 0.6, { parent: g, lod: 1 });
      m.box(0.06, 2.1, 1.3, M.metalPainted, len / 2 + 0.02, 2.2, -0.6, { parent: g, lod: 1 });
      m.box(len * 0.8, 0.18, 1.9, mat, 0, 3.75, 0, { parent: g, rx: 0, lod: 1 });
    }
    for (const dx of [-len * 0.34, -len * 0.2, len * 0.2, len * 0.34]) for (const sz of [-0.88, 0.88]) {
      m.cyl(0.46, 0.46, 0.22, 12, M.metal, dx, 0.46, sz, { parent: g, rz: Math.PI / 2, lod: 1 });
    }
    m.box(len, 0.16, 0.3, M.metalBlack, 0, 0.72, 0, { parent: g, lod: 2 });
    if (!opts.loco) addGlow(m, cx, 1.2, z, 0xffb45e, 5.0, 0.14, 1);
    m.addAABB(cx - len / 2, cx + len / 2, z - 1.55, z + 1.55, H, { tag: 'train' });
    return g;
  };

  // ---- 1. Ground pads & road grid ----
  m.floorPad(-81, -37, 32, 70, lotMat, 0.028, 2.8);      // SW container yard
  m.floorPad(37, 81, 32, 70, lotMat, 0.028, 2.8);        // SE construction
  m.floorPad(-28, 28, 32, 70, lotMat, 0.028, 2.8);       // S crash site
  m.floorPad(-81, -37, -70, -32, lotMat, 0.028, 2.8);    // NW factory / old town
  m.floorPad(37, 81, -70, -32, lotMat, 0.028, 2.8);      // NE fuel / depot
  m.floorPad(-28, 28, -70, -32, lotMat, 0.028, 2.8);     // N north square
  // Core city now reaches the 128 m ring road; outer districts continue from there.
  m.floorPad(-128, 128, -128, 128, lotMat, 0.006, 2.8);
  // Ring sidewalks just inside the perimeter road.
  for (const [x1, x2, z1, z2] of [
    [-123.5, -118.6, -118.6, 118.6], [118.6, 123.5, -118.6, 118.6],
    [-118.6, 118.6, -123.5, -118.6], [-118.6, 118.6, 118.6, 123.5],
  ]) m.floorPad(x1, x2, z1, z2, M.concrete, 0.03, 2.4);
  // road surfaces (non-overlapping strips: horizontal roads, then ring, then vertical avenues)
  for (const [x1, x2, z1, z2] of [
    [-123.5, 123.5, -79, -70], [-123.5, 123.5, -32, -23], [-123.5, 123.5, 23, 32], [-123.5, 123.5, 70, 79],
  ]) m.floorPad(x1, x2, z1, z2, roadMat, 0.014, 4.2);
  for (const [x1, x2, z1, z2] of [
    [-128, -123.5, -128, 128], [123.5, 128, -128, 128],
    [-123.5, 123.5, -128, -123.5], [-123.5, 123.5, 123.5, 128],
  ]) m.floorPad(x1, x2, z1, z2, roadMat, 0.014, 4.2);
  for (const [x1, x2] of [[-90, -81], [-37, -28], [28, 37], [81, 90]]) {
    for (const [z1, z2] of [[-123.5, -79], [-70, -32], [-23, 23], [32, 70], [79, 123.5]]) m.floorPad(x1, x2, z1, z2, roadMat, 0.014, 4.2);
  }
  // lane dashes + crosswalks as two instanced meshes
  {
    const marks = [];
    const vCx = [-85.5, -32.5, 32.5, 85.5], hCz = [-74.5, -27.5, 27.5, 74.5];
    for (const zc of hCz) for (let x = -120; x <= 120; x += 6.4) {
      if (vCx.some((c) => Math.abs(x - c) < 8.8)) continue;
      if (Math.abs(x) > 88 && Math.abs(x) < 93) continue;
      marks.push({ x, z: zc, ry: 0, len: 2.7, w: 0.17 });
    }
    for (const xc of vCx) for (let z = -120; z <= 120; z += 6.4) {
      if (hCz.some((c) => Math.abs(z - c) < 8.8)) continue;
      if (Math.abs(z) > 77 && Math.abs(z) < 82) continue;
      marks.push({ x: xc, z, ry: Math.PI / 2, len: 2.7, w: 0.17 });
    }
    const geo = new THREE.BoxGeometry(1, 0.012, 1);
    const mat = std({ color: 0xfff0b8, roughness: 0.78, metalness: 0.04 });
    const inst = new THREE.InstancedMesh(geo, mat, marks.length);
    const dummy = new THREE.Object3D();
    marks.forEach((mk, i) => {
      dummy.position.set(mk.x, 0.026, mk.z); dummy.rotation.set(0, mk.ry, 0); dummy.scale.set(mk.len, 1, mk.w);
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true; m.structRoot.add(inst);
    // crosswalks at every avenue junction (core plus outer districts)
    const cw = [];
    for (const vx of vCx) for (const hz of hCz) {
      for (const side of [-6.2, 6.2]) {
        for (let k = -2.4; k <= 2.4; k += 1.2) cw.push({ x: vx + side, z: hz + k, ry: 0, len: 2.3, w: 0.55 });
        for (let k = -2.4; k <= 2.4; k += 1.2) cw.push({ x: vx + k, z: hz + side, ry: Math.PI / 2, len: 2.3, w: 0.55 });
      }
    }
    const cgeo = new THREE.BoxGeometry(1, 0.012, 1);
    const cmat = std({ color: 0xfff8e8, roughness: 0.78, metalness: 0.04 });
    const cinst = new THREE.InstancedMesh(cgeo, cmat, cw.length);
    cw.forEach((mk, i) => {
      dummy.position.set(mk.x, 0.027, mk.z); dummy.rotation.set(0, mk.ry, 0); dummy.scale.set(mk.len, 1, mk.w);
      dummy.updateMatrix(); cinst.setMatrixAt(i, dummy.matrix);
    });
    cinst.instanceMatrix.needsUpdate = true; m.structRoot.add(cinst);
  }
  // a few wet puddles for atmosphere
  puddle(m, 14, 27.5, 4.2, 1.8, 0.2); puddle(m, -70, 74.4, 4.6, 2.0, 0.1); puddle(m, 32.5, -9, 2.2, 4.2, 0.05);
  puddle(m, -2, 52.6, 3.6, 1.8, 0.4); puddle(m, -59, -27.5, 3.2, 2.0, 0.2); puddle(m, 0, -27.4, 4.0, 1.7, 0.1);

  // ---- 2. Crash Site (center south) ----
  m.floorPad(-27, 27, 33.2, 69.4, M.concrete, 0.042, 3.1);
  m.plane(15, 15, scorchMat, -4.5, 0.056, 49.5, { rx: -Math.PI / 2, rz: 0.4, lod: 1, renderOrder: 1 });
  addHeloWreck(-4.5, 49.5, 0.5);
  addFire(-5.9, 1.35, 51.2, { scale: 1.15 }); addFire(-3.2, 1.05, 51.9, { scale: 0.8 });
  addSmokeColumn(-4.6, 3.1, 51.5, { count: 6, scale: 3.0, rise: 13, opacity: 0.3 });
  // market hall
  addShell({
    name: 'CALDER MARKET', x1: -27.6, x2: -14.0, z1: 34.2, z2: 46.0, h: 4.9, wallMat: M.brick, floorMat: M.concreteDark,
    openings: { s: [{ at: -20.8, w: 3.2, doorH: 3.0 }], e: [{ at: 40.2, w: 3.0, doorH: 2.9 }] },
    zoneName: 'market', lightColor: 0xffc27a,
  });
  addSign('CALDER MARKET', -13.92, 4.15, 40.2, 6.6, Math.PI / 2, { sub: 'FRESH GOODS // OPEN LATE', accent: '#ffb43a' });
  addSign('MARKET', -20.8, 4.3, 46.08, 4.8, 0, { accent: '#ffb43a' });
  addWindows('e', -14.0, [36.3, 44.2], 2.35, { mats: [winWarm, winWarmDim] });
  addWindows('s', 46.0, [-25.3, -23.2, -16.2], 2.4, { mats: [winWarm, winDark, winWarm] });
  m.box(1.0, 1.9, 7.0, M.woodDark, -26.6, 1.0, 40.0, { tile: 1.2, lod: 1 }); m.addCollider(-26.6, 40.0, 0.55, 3.5, 1.95, { tag: 'prop' });
  m.box(4.6, 1.0, 0.8, M.wood, -20.6, 0.55, 37.0, { tile: 1.2, lod: 1 }); m.addCollider(-20.6, 37.0, 2.3, 0.45, 1.05, { tag: 'prop' });
  addCrate(m, -16.2, 44.6, 0.2, { w: 0.8, h: 0.7, d: 0.8 }); addCrate(m, -23.8, 44.6, -0.1, { w: 0.7, h: 0.55, d: 0.7, mat: M.cardboard });
  addGlow(m, -24.2, 2.9, 44.8, 0xffb45e, 2.6, 0.26, 1);
  // pharmacy shell
  addShell({
    name: 'PHARMACY', x1: 14.2, x2: 27.5, z1: 34.2, z2: 44.0, h: 4.4, wallMat: M.plaster, floorMat: M.concreteDark,
    openings: { w: [{ at: 38.8, w: 2.9, doorH: 2.8 }], s: [{ at: 21.2, w: 3.0, doorH: 2.8 }] },
    zoneName: 'pharmacy', lightColor: 0x9be8c8, lightMat: M.emitCool,
  });
  addSign('PHARMACY', 14.12, 3.72, 38.8, 5.6, -Math.PI / 2, { accent: '#4be394', fg: '#e9fff3' });
  addSign('PHARMACY', 21.2, 3.85, 44.08, 4.6, 0, { accent: '#4be394' });
  addWindows('s', 44.0, [16.6, 18.8, 24.2, 26.0], 2.3, { mats: [winGreen, winDark, winCool, winDark] });
  addGlow(m, 13.8, 3.0, 38.8, 0x52e69a, 3.6, 0.24, 0);
  m.box(0.9, 1.1, 4.4, M.metalWhite, 26.6, 0.6, 39.0, { lod: 1 }); m.addCollider(26.6, 39.0, 0.5, 2.2, 1.15, { tag: 'prop' });
  addCrate(m, 16.2, 42.6, 0.2, { w: 0.7, h: 0.6, d: 0.7, mat: M.cardboard });
  // market stalls + cover
  addStall(-23.6, 51.4, -Math.PI / 2 + 0.03, 0);
  addStall(-23.6, 57.0, -Math.PI / 2 - 0.02, 1);
  addBus(21.4, 54.8, 0.06, std({ color: 0xf2b63a, roughness: 0.7, metalness: 0.2 }));
  addBarrier(m, -10.0, 38.6, 0.05); addBarrier(m, 10.2, 38.9, -0.08);
  addBarrier(m, 6.4, 61.2, 1.55); addBarrier(m, -10.8, 61.8, 1.5);
  addBarrier(m, 13.6, 55.4, 0.04);
  addCrate(m, 12.4, 49.8, 0.15, { w: 0.9, h: 0.8, d: 0.85 }); addCrate(m, 12.5, 49.84, 0.2, { w: 0.65, h: 0.5, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, 4.9, 62.4, -0.2, { w: 0.85, h: 0.7, d: 0.8, mat: M.metalPainted });
  addCrate(m, -3.4, 38.2, 0.1, { w: 0.8, h: 0.65, d: 0.7, mat: M.cardboard });
  addBarrel(m, -12.6, 49.0, { fire: true });
  addBarrel(m, 9.4, 44.4, { mat: M.plasticBlue }); addBarrel(m, 10.2, 45.1, { mat: M.plasticBlue });
  addCone(m, 7.6, 62.0, { tipped: true }); addCone(m, -8.2, 39.4, {});
  addGlow(m, 0, 3.2, 46, 0xff8b3d, 10, 0.16, 1);
  addLampPost(m, -12.6, 64.6, -Math.PI / 2, { lit: true, lod: 1, height: 5.4, glowColor: 0xffb46a });
  addLampPost(m, 13.2, 64.8, Math.PI / 2, { lit: true, lod: 1, height: 5.4, glowColor: 0xffb46a });
  m.pickupSpawns.push({ x: -17.6, z: 48.0, type: 'ammo' }, { x: 25.5, z: 46.2, type: 'med' });

  // ---- 3. Container Yard (south-west) ----
  m.floorPad(-79.4, -38.6, 33.4, 68.8, M.concreteDark, 0.044, 2.7);
  addShell({
    name: 'PIER 13 FREIGHT', x1: -52.5, x2: -41.5, z1: 33.4, z2: 40.4, h: 3.6, wallMat: M.metalPainted, floorMat: M.concreteDark,
    tile: 2.0, openings: { s: [{ at: -47.0, w: 2.8, doorH: 2.7 }] }, zoneName: 'freightOffice', lightColor: 0xbfe0ff, lightMat: M.emitCool,
  });
  addSign('PIER 13 FREIGHT', -47.0, 3.12, 40.48, 6.8, 0, { accent: '#ffb43a', sub: 'CONTAINER YARD B' });
  addWindows('s', 40.4, [-50.9, -43.6], 1.95, { mats: [winCool, winWarm], w: 1.0, h: 1.1, sill: false });
  addGlow(m, -47.0, 2.8, 41.2, 0xffb45e, 3.0, 0.26, 0);
  // containers
  addContainer(-75.5, 38.5, 0, { stack: 2, color: 0 });
  addContainer(-75.5, 46.0, Math.PI / 2, { color: 1 });
  addContainer(-75.5, 53.5, 0, { stack: 2, color: 2 });
  addContainer(-75.5, 62.0, Math.PI / 2, { color: 3 });
  addContainer(-43.0, 44.5, Math.PI / 2, { color: 4 });
  addContainer(-43.0, 52.0, Math.PI / 2, { stack: 2, color: 0 });
  addContainer(-43.0, 60.0, Math.PI / 2, { color: 5 });
  addContainer(-63.4, 35.6, 0, { stack: 2, color: 1 });
  addContainer(-59.0, 67.4, 0, { color: 2 });
  addContainer(-46.5, 67.2, 0, { stack: 2, color: 3 });
  // reach-stacker / yard clutter
  addCrate(m, -62.4, 46.6, 0.2, { w: 1.0, h: 0.85, d: 0.9, mat: M.metalPainted });
  addCrate(m, -62.35, 46.62, 0.35, { w: 0.7, h: 0.55, d: 0.6, y: 0.85, collide: false, lod: 1 });
  addCrate(m, -54.9, 55.7, -0.15, { w: 0.95, h: 0.8, d: 0.85 });
  addCrate(m, -55.0, 55.75, -0.1, { w: 0.7, h: 0.5, d: 0.6, y: 0.8, collide: false, mat: M.cardboard, lod: 1 });
  addBarrier(m, -59.2, 43.2, 0.04); addBarrier(m, -58.9, 59.4, -0.04);
  addBarrier(m, -67.8, 51.0, Math.PI / 2); addBarrier(m, -50.2, 51.2, Math.PI / 2);
  addBarrel(m, -60.8, 56.8, { mat: M.plasticRed }); addBarrel(m, -61.6, 57.5, { mat: M.plasticRed });
  addBarrel(m, -39.4, 43.2, { mat: M.plasticBlue }); addBarrel(m, -39.4, 44.0, { mat: M.plasticBlue });
  addCone(m, -58.2, 34.4, {}); addCone(m, -69.2, 65.6, { tipped: true });
  addLampPost(m, -79.0, 34.2, 0.3, { lit: true, lod: 1, height: 5.6, color: 0xc49658 });
  addLampPost(m, -79.2, 68.4, -0.4, { lit: false, lod: 1, height: 5.6, flicker: 'bad' });
  addLampPost(m, -38.8, 68.4, Math.PI + 0.3, { lit: true, lod: 1, height: 5.6 });
  addTacticalVan(m, { x: -39.9, z: 65.6, ry: 0, short: true, dimBar: true });
  m.pickupSpawns.push({ x: -52.8, z: 48.6, type: 'ammo' }, { x: -66.2, z: 58.8, type: 'med' });

  // ---- 4. Construction Site (south-east) ----
  m.floorPad(38.6, 79.4, 33.4, 68.8, M.concreteDark, 0.044, 2.7);
  // dirt patches
  for (const [px, pz, pw, pd, pr] of [[55, 44, 14, 7, 0.2], [46, 57, 9, 8, -0.25], [66, 63, 13, 6, 0.1]]) {
    m.plane(pw, pd, mudMat, px, 0.051, pz, { rx: -Math.PI / 2, rz: pr, lod: 1 });
  }
  addShell({
    name: 'SITE OFFICE', x1: 41.4, x2: 52.0, z1: 34.2, z2: 40.2, h: 3.4, wallMat: M.corrugated, tile: 2.0, floorMat: M.concreteDark,
    openings: { s: [{ at: 46.7, w: 2.7, doorH: 2.6 }], e: [{ at: 37.2, w: 2.6, doorH: 2.6 }] },
    zoneName: 'siteOffice', lightColor: 0xffc27a,
  });
  addSign('CALDER CONSTRUCTION', 52.08, 2.8, 37.2, 5.8, Math.PI / 2, { accent: '#f2b705', sub: 'SITE 9 // HARD HAT AREA' });
  addWindows('s', 40.2, [43.2, 50.1], 2.05, { mats: [winWarm, winDark], w: 1.1, h: 1.0 });
  // unfinished concrete frame
  {
    const x1 = 62, x2 = 78, z1 = 35, z2 = 47, fh = 2.7;
    const wo = { t: 0.36, h: fh, mat: M.concreteWall, tile: 2.2 };
    m.wallZ(z1, x1, x2, { ...wo, gaps: [{ a: 68.2, b: 73.2, lintel: false }] });
    m.wallZ(z2, x1, x2, { ...wo, gaps: [{ a: 66.4, b: 70.8, lintel: false }] });
    m.wallX(x1, z1, z2, { ...wo, gaps: [{ a: 40.2, b: 43.4, lintel: false }] });
    m.wallX(x2, z1, z2, { ...wo, gaps: [{ a: 39.4, b: 42.6, lintel: false }] });
    for (const [cx, cz] of [[62, 35], [70, 35], [78, 35], [62, 41], [70, 41], [78, 41], [62, 47], [70, 47], [78, 47]]) {
      m.box(0.52, 8.2, 0.52, M.concrete, cx, 4.1, cz, { tile: 1.6, lod: 2 });
      if (cx === 70 || cz === 41) m.addCollider(cx, cz, 0.3, 0.3, 8.2, { tag: 'wall' });
    }
    for (const bz of [35, 41, 47]) m.box(16.4, 0.42, 0.46, M.concreteDark, 70, 8.1, bz, { lod: 1 });
    for (const bx of [62, 70, 78]) m.box(0.46, 0.42, 12.4, M.concreteDark, bx, 8.1, 41, { lod: 1 });
    // rebar / material stacks inside
    for (let i = 0; i < 4; i++) m.box(3.2, 0.08, 0.08, M.metal, 74.6, 0.2 + i * 0.1, 44.6, { ry: 0.18, lod: 2 });
    addCrate(m, 73.8, 38.0, 0.2, { w: 1.0, h: 0.9, d: 0.9, mat: M.concrete });
  }
  // tower crane
  {
    const cx = 76.2, cz = 54.6;
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = 0.55; m.root.add(g);
    for (const sx of [-0.62, 0.62]) for (const sz of [-0.62, 0.62]) m.box(0.13, 20, 0.13, craneMat, sx, 10, sz, { parent: g, cast: false, lod: 1 });
    for (let y = 1; y < 20; y += 1.6) {
      m.box(1.26, 0.08, 0.08, craneMat, 0, y, 0.62, { parent: g, lod: 2 });
      m.box(1.26, 0.08, 0.08, craneMat, 0, y, -0.62, { parent: g, lod: 2 });
      m.box(0.08, 1.9, 0.08, craneMat, 0.62, y + 0.6, 0, { parent: g, rz: 0.62, lod: 2 });
    }
    m.box(1.7, 0.3, 1.7, M.concreteDark, 0, 0.16, 0, { parent: g, lod: 1 });
    m.box(1.9, 1.5, 2.0, M.metalWhite, 0, 19.8, 0.4, { parent: g, lod: 1 });
    m.box(1.5, 0.9, 0.05, M.glassDark, 0, 20.0, 1.42, { parent: g, lod: 1 });
    // jib (+ local -z extends toward site), counter-jib (+z)
    m.box(0.75, 0.55, 25.0, craneMat, 0, 20.9, -11.2, { parent: g, lod: 1 });
    m.box(1.2, 0.5, 7.0, craneMat, 0, 20.9, 4.2, { parent: g, lod: 1 });
    for (const sz of [-22, -10, 6]) m.box(0.07, 0.08, 1.0, craneMat, 0, 20.42, sz, { parent: g, lod: 2 });
    m.box(2.2, 1.25, 1.7, M.concreteDark, 0, 20.5, 7.2, { parent: g, lod: 1 });
    // apex + tie cables
    m.box(0.3, 3.4, 0.3, craneMat, 0, 22.8, 0, { parent: g, lod: 1 });
    m.box(0.06, 0.06, 1.0, M.metalBlack, 0, 24.3, -0.1, { parent: g, lod: 2 });
    for (const [a, b] of [[-22.8, -0.1], [-10, -0.1], [6.8, -0.1]]) { /* tie bars visual */ }
    m.cyl(0.035, 0.035, 7.4, 5, M.metalBlack, 0, 17.1, -21.5, { parent: g, lod: 1 });
    m.box(0.5, 0.6, 0.5, M.hazardYellow, 0, 13.3, -21.5, { parent: g, lod: 1 });
    addGlow(m, cx, 25.4, cz, 0xff2a18, 1.5, 0.45, 0);
    addGlow(m, cx + Math.sin(0.55) * 6, 20.9, cz + Math.cos(0.55) * 6, 0xffb347, 4.2, 0.3, 1);
    m.addCollider(cx, cz, 1.15, 1.15, 20, { tag: 'prop' });
  }
  addSign('SITE 9', 69.4, 1.7, 35.0 + 0.06, 3.4, 0, { accent: '#f2b705', sub: 'HARD HAT AREA' });
  // pipes / cover / cabins
  for (const [py, pz] of [[0.97, 46.6], [0.97, 49.0], [2.6, 47.8]]) {
    m.cyl(0.86, 0.86, 3.3, 14, M.concrete, 47.2, py, pz, { rz: Math.PI / 2, cast: false, ry: 0.08 });
  }
  colliderRot(m, 47.2, 47.8, 3.5, 4.4, 1.85, 0.08, { tag: 'prop' });
  m.box(7.2, 2.65, 2.9, M.metalPainted, 72.2, 1.36, 66.3, { tile: 2.0, lod: 1 }); m.addCollider(72.2, 66.3, 3.6, 1.45, 2.72, { tag: 'prop' });
  addGlow(m, 72.2, 2.3, 64.8, 0xffb45e, 2.2, 0.2, 1);
  addCrate(m, 44.5, 60.0, 0.25, { w: 1.0, h: 0.85, d: 0.9, mat: M.cardboard });
  addCrate(m, 45.6, 60.5, -0.1, { w: 0.8, h: 0.65, d: 0.75, mat: M.cardboard });
  addBarrier(m, 54.6, 42.4, 0.04); addBarrier(m, 60.4, 57.8, Math.PI / 2); addBarrier(m, 50.5, 56.6, 0.2);
  addBarrel(m, 60.2, 44.8, { mat: M.plasticBlue }); addBarrel(m, 61.0, 44.7, { mat: M.plasticRed });
  addCone(m, 58.4, 64.2, {}); addCone(m, 63.2, 58.4, { tipped: true }); addCone(m, 48.4, 43.4, {});
  addCar(m, { x: 64.2, z: 56.0, ry: 1.22, mat: M.hazardYellow, headlightsOff: true, wrecked: false });
  addGlow(m, 55.2, 4.4, 44.0, 0xffca7a, 9.0, 0.15, 1);
  addLampPost(m, 39.4, 55.4, 0.4, { lit: true, lod: 1, height: 5.6, glowColor: 0xffc27a });
  addLampPost(m, 79.4, 68.5, Math.PI - 0.4, { lit: true, lod: 1, height: 5.6 });
  m.pickupSpawns.push({ x: 57.8, z: 41.2, type: 'ammo' }, { x: 44.8, z: 42.6, type: 'med' });

  // ---- 5. Old Town (north-west, south half z -50..-32) ----
  m.floorPad(-80.4, -37.6, -50.0, -32.2, M.concrete, 0.046, 2.1);
  addShell({
    name: 'THE OLD CROWN', x1: -80.4, x2: -68.0, z1: -50.0, z2: -32.2, h: 4.9, wallMat: M.brick, floorMat: M.woodDark, floorTile: 2.2,
    openings: { e: [{ at: -41.5, w: 3.0, doorH: 2.9 }] }, zoneName: 'oldTownPub', lightColor: 0xffb35c,
  });
  addSign('THE OLD CROWN', -67.92, 4.2, -41.5, 7.0, Math.PI / 2, { accent: '#ffb43a', sub: 'EST. 1968 // ALES & SPIRITS' });
  addWindows('e', -68.0, [-47.6, -45.2, -37.9, -35.5], 2.25, { mats: [winWarm, winWarmDim, winWarm, winDark] });
  addWindows('e', -68.0, [-47.6, -45.2, -37.9, -35.5], 4.05 + 0.64, { mats: [winDark, winWarmDim, winDark, winWarm], h: 0.85 });
  addGlow(m, -67.6, 3.25, -41.5, 0xffb24e, 4.2, 0.28, 1);
  m.box(1.0, 1.08, 4.8, M.woodDark, -79.4, 0.58, -42.0, { tile: 1.2, lod: 1 }); m.addCollider(-79.4, -42.0, 0.55, 2.4, 1.12, { tag: 'prop' });
  m.box(2.4, 0.78, 1.5, M.wood, -74.0, 0.43, -47.8, { tile: 1.1, lod: 1 }); m.addCollider(-74.0, -47.8, 1.25, 0.8, 0.82, { tag: 'prop' });
  addCrate(m, -75.4, -47.7, 0.15, { w: 0.7, h: 0.55, d: 0.65, y: 0.82, collide: false, mat: M.cardboard, lod: 1 });
  addCrate(m, -70.6, -35.2, 0.2, { w: 0.8, h: 0.65, d: 0.7 });
  addGlow(m, -74.0, 2.9, -41.0, 0xffb45e, 3.0, 0.24, 1);
  addShell({
    name: 'ARCADE', x1: -50.0, x2: -37.6, z1: -50.0, z2: -32.2, h: 4.2, wallMat: M.plasterDark, floorMat: M.concreteDark,
    openings: { w: [{ at: -41.5, w: 3.0, doorH: 2.8 }] }, zoneName: 'arcade', lightColor: 0x66c8ff, lightMat: M.emitCool,
  });
  addSign('ARCADE', -50.08, 3.5, -41.5, 5.6, -Math.PI / 2, { accent: '#39d5ff', fg: '#e7fbff' });
  addWindows('w', -50.0, [-47.6, -45.2, -37.9, -35.5], 2.2, { mats: [winCool, winWarm, winCool, winRed] });
  addWindows('w', -50.0, [-47.6, -45.2, -37.9, -35.5], 4.05 + 0.45, { mats: [winRed, winDark, winCool, winDark], h: 0.8 });
  addGlow(m, -50.4, 2.8, -41.5, 0x3ec8ff, 4.0, 0.3, 0);
  m.box(2.6, 0.95, 1.0, M.metalBlack, -44.2, 0.52, -46.4, { lod: 1 }); m.addCollider(-44.2, -46.4, 1.3, 0.55, 1.0, { tag: 'prop' });
  addGlow(m, -44.2, 2.2, -42.2, 0x52b8ff, 2.8, 0.24, 1);
  addCrate(m, -47.8, -34.6, 0.2, { w: 0.8, h: 0.65, d: 0.7, mat: M.metalPainted });
  // courtyard cover and ambience
  addOverheadWire(m, -68.0, 4.6, -37.0, -50.0, 4.3, -44.5, 0.7); addOverheadWire(m, -68.0, 4.5, -45.5, -50.0, 4.4, -38.0, 0.75);
  for (const [gx, gy, gz] of [[-62.6, 4.08, -39.4], [-59.0, 3.96, -41.5], [-55.4, 4.0, -43.0], [-61.4, 4.02, -42.6], [-56.6, 4.04, -39.8]]) addGlow(m, gx, gy, gz, 0xffb65e, 1.3, 0.34, 1);
  addBarrier(m, -64.7, -44.4, Math.PI / 2); addBarrier(m, -53.4, -37.6, Math.PI / 2);
  addCrate(m, -62.6, -47.2, 0.25, { w: 0.95, h: 0.8, d: 0.85 }); addCrate(m, -62.65, -47.24, 0.15, { w: 0.7, h: 0.52, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, -56.2, -34.4, -0.1, { w: 0.85, h: 0.7, d: 0.75, mat: M.cardboard });
  addBarrel(m, -66.2, -36.8, { fire: true });
  addCar(m, { x: -65.5, z: -35.4, ry: Math.PI / 2, mat: M.plasticRed, wrecked: true, tilt: 0.04 });
  addCar(m, { x: -54.2, z: -47.7, ry: Math.PI / 2 + 0.05, mat: M.plasticBlue, headlightsOff: true });
  addLampPost(m, -67.2, -48.8, 0.2, { lit: true, lod: 1, height: 5.0, glowColor: 0xffb870 });
  addLampPost(m, -50.8, -33.2, Math.PI, { lit: true, lod: 1, height: 5.0, glowColor: 0xffb870 });
  m.pickupSpawns.push({ x: -64.2, z: -38.3, type: 'ammo' }, { x: -52.9, z: -44.9, type: 'med' });

  // ---- 6. Train Depot (north-east, south half z -50..-32) ----
  m.floorPad(38.0, 80.4, -49.8, -32.2, M.concreteDark, 0.046, 2.5);
  m.floorPad(39.2, 80.6, -49.6, -44.4, M.concreteDark, 0.054, 1.8);
  for (const rz of [-47.55, -45.95]) m.box(41.5, 0.05, 0.14, M.metal, 60, 0.085, rz, { lod: 1 });
  // sleepers (instanced for low draw calls)
  {
    const geo = new THREE.BoxGeometry(0.34, 0.05, 2.5); const mat = M.woodDark;
    const inst = new THREE.InstancedMesh(geo, mat, 87); const d = new THREE.Object3D(); let i = 0;
    for (let x = 39.6; x <= 80.2 && i < 87; x += 0.48, i++) { d.position.set(x, 0.065, -46.75); d.updateMatrix(); inst.setMatrixAt(i, d.matrix); }
    inst.count = i; inst.instanceMatrix.needsUpdate = true; m.structRoot.add(inst);
  }
  addRailcar(47.2, 13.4, -46.7, containerMats[0]);
  addRailcar(61.9, 13.4, -46.7, containerMats[1]);
  addRailcar(74.8, 10.8, -46.7, M.metalPainted, { loco: true });
  // station canopy
  m.box(27.4, 0.16, 3.5, M.corrugated, 53.2, 4.25, -43.2, { tile: 2.2, lod: 1 });
  for (const px of [40.2, 46.0, 52.0, 58.0, 63.0, 66.4]) {
    m.box(0.18, 4.2, 0.18, M.metalPainted, px, 2.1, -44.4, { cast: false, lod: 1 });
    m.box(0.16, 0.12, 3.2, M.metalPainted, px, 4.08, -43.2, { lod: 2 });
    m.addCollider(px, -44.4, 0.13, 0.13, 2.4, { tag: 'post' });
  }
  addGlow(m, 46, 3.7, -43.0, 0xffbd72, 5.0, 0.24, 1); addGlow(m, 58, 3.7, -43.0, 0xffbd72, 5.0, 0.24, 1);
  addSign('CALDER STATION', 53.2, 4.95, -41.35, 7.6, 0, { accent: '#ffca63', sub: 'TRAIN DEPOT // PLATFORM 2' });
  // depot office
  addShell({
    name: 'DEPOT OFFICE', x1: 68.2, x2: 80.4, z1: -42.0, z2: -33.0, h: 4.3, wallMat: M.brick, floorMat: M.concreteDark,
    openings: { w: [{ at: -37.2, w: 2.9, doorH: 2.8 }] }, zoneName: 'depotOffice', lightColor: 0xffc27a,
  });
  addSign('TRAIN DEPOT', 68.12, 3.68, -37.2, 6.4, -Math.PI / 2, { accent: '#ffb43a', sub: 'CALDER STATION // PLATFORM 2' });
  addWindows('w', 68.2, [-40.2, -34.0], 2.2, { mats: [winWarm, winDark], w: 1.0, h: 1.25 });
  addWindows('s', -33.0, [71.2, 74.6, 77.8], 2.2, { mats: [winDark, winWarm, winCool], w: 1.15, h: 1.25 });
  m.box(1.0, 1.05, 3.6, M.woodDark, 69.4, 0.56, -39.6, { tile: 1.2, lod: 1 }); m.addCollider(69.4, -39.6, 0.55, 1.85, 1.1, { tag: 'prop' });
  addCrate(m, 72.4, -40.8, 0.2, { w: 0.8, h: 0.65, d: 0.7, mat: M.cardboard });
  // courtyard cover
  addBarrier(m, 53.4, -40.6, 0.08); addBarrier(m, 63.2, -35.6, 0.06);
  addCrate(m, 60.2, -41.6, 0.2, { w: 0.9, h: 0.8, d: 0.85 }); addCrate(m, 60.25, -41.64, 0.1, { w: 0.65, h: 0.5, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, 49.6, -35.4, -0.1, { w: 0.85, h: 0.7, d: 0.75, mat: M.metalPainted });
  addCar(m, { x: 44.4, z: -35.8, ry: Math.PI / 2 - 0.04, mat: M.plasticBlue, headlightsOff: true });
  addBarrel(m, 66.6, -33.4, { mat: M.plasticRed }); addBarrel(m, 66.5, -34.2, { mat: M.plasticBlue });
  addCone(m, 56.2, -34.6, {}); addCone(m, 50.0, -43.2, { tipped: true });
  addLampPost(m, 39.2, -34.4, 0.3, { lit: true, lod: 1, height: 5.4, glowColor: 0xffc27a });
  addLampPost(m, 66.8, -49.2, -Math.PI / 2 - 0.3, { lit: false, lod: 1, height: 5.4, flicker: 'bad' });
  m.pickupSpawns.push({ x: 63.6, z: -41.0, type: 'ammo' }, { x: 46.4, z: -34.4, type: 'med' });

  // ---- 7. Factory (north-west, north half z -70..-52) ----
  m.floorPad(-80.4, -37.6, -69.6, -51.6, M.concreteDark, 0.044, 2.6);
  addShell({
    name: 'CALDER WORKS', x1: -80.4, x2: -58.0, z1: -69.6, z2: -53.0, h: 6.4, wallMat: M.corrugated, tile: 2.8, floorMat: M.concreteDark,
    openings: { s: [{ at: -72.4, w: 4.8, doorH: 4.1 }, { at: -63.4, w: 4.2, doorH: 3.8 }] }, zoneName: 'factoryHall', lightColor: 0xbfe0ff, lightMat: M.emitCool,
  });
  addSign('CALDER WORKS', -67.4, 5.45, -52.92, 9.2, 0, { accent: '#ffb43a', sub: 'HEAVY INDUSTRIES // EST. 1954' });
  addGlow(m, -72.4, 3.4, -52.6, 0xffbf76, 4.6, 0.22, 1); addGlow(m, -63.4, 3.2, -52.6, 0xffbf76, 4.6, 0.22, 1);
  addGlow(m, -69.2, 5.1, -60.8, 0xa8d4ff, 8.0, 0.2, 1);
  // hall interior machinery
  for (const [mx, mz, mw, md, mh] of [[-78.0, -63.0, 3.2, 7.8, 2.5], [-70.7, -66.8, 5.4, 2.4, 2.1], [-66.4, -57.2, 2.8, 2.6, 1.8]]) {
    m.box(mw, mh, md, M.metalBlack, mx, mh / 2 + 0.06, mz, { tile: 1.7, lod: 1 });
    m.box(mw * 0.7, 0.3, md * 0.7, M.metalPainted, mx, mh + 0.2, mz, { lod: 1 });
    m.addCollider(mx, mz, mw / 2, md / 2, mh, { tag: 'prop' });
  }
  for (let i = 0; i < 3; i++) m.cyl(0.28, 0.28, 3.2, 8, M.metal, -76.4 + i * 1.2, 4.6, -61.0, { rz: Math.PI / 2, lod: 1 });
  addCrate(m, -60.2, -56.2, 0.2, { w: 0.9, h: 0.8, d: 0.85 }); addCrate(m, -60.3, -56.24, 0.1, { w: 0.7, h: 0.55, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, -61.2, -64.8, -0.1, { w: 0.85, h: 0.7, d: 0.75, mat: M.metalPainted });
  addStorageTank(-49.8, -65.8, 3.0, 8.5, M.metalPainted, M.hazardYellow);
  addStorageTank(-43.0, -64.6, 2.4, 6.8, M.metal, M.hazardYellow);
  m.cyl(0.3, 0.3, 11.0, 10, M.metal, -54.6, 4.6, -65.6, { rz: Math.PI / 2, lod: 1 });
  m.cyl(0.3, 0.3, 4.0, 10, M.metal, -51.8, 6.5, -65.8, { rz: 0, lod: 2 });
  // chimney
  m.cyl(0.6, 0.8, 14.0, 12, M.brick, -56.2, 7.0, -68.2, { tile: 0, lod: 1 });
  m.addCollider(-56.2, -68.2, 0.72, 0.72, 14, { tag: 'prop' });
  addGlow(m, -56.2, 14.2, -68.2, 0xff3b22, 1.4, 0.4, 1);
  addSmokeColumn(-56.2, 14.4, -68.2, { count: 5, scale: 3.1, rise: 12, opacity: 0.24, color: 0x5d646d });
  addBarrier(m, -55.0, -56.0, 0.06); addBarrier(m, -39.6, -58.0, Math.PI / 2);
  addBarrel(m, -40.6, -59.2, { mat: M.plasticRed }); addBarrel(m, -41.4, -59.5, { mat: M.plasticRed });
  addCrate(m, -53.2, -55.4, 0.15, { w: 0.9, h: 0.75, d: 0.8, mat: M.cardboard });
  addLampPost(m, -55.8, -54.2, 0.1, { lit: true, lod: 1, height: 5.8, glowColor: 0xd7e6ff });
  m.pickupSpawns.push({ x: -60.6, z: -59.4, type: 'med' }, { x: -45.6, z: -58.4, type: 'ammo' });

  // ---- 8. Fuel Depot (north-east, north half z -70..-52) ----
  m.floorPad(38.6, 80.4, -69.6, -52.0, M.concreteDark, 0.044, 2.6);
  addStorageTank(45.5, -65.5, 2.5, 6.4, tankWhite, M.hazardYellow);
  addStorageTank(52.5, -66.3, 2.2, 5.8, tankWhite, M.plasticRed);
  // horizontal tank on saddles
  for (const sz of [-65.4, -63.1]) m.box(3.6, 0.55, 0.5, M.concreteDark, 75.4, 0.3, sz, { lod: 1 });
  m.cyl(1.85, 1.85, 6.4, 16, tankWhite, 75.4, 2.35, -64.2, { rz: Math.PI / 2, ry: 0, lod: 0 });
  m.cyl(1.88, 1.88, 0.3, 16, M.plasticRed, 75.4, 2.35, -64.2, { rz: Math.PI / 2, lod: 2 });
  colliderRot(m, 75.4, -64.2, 6.6, 3.8, 4.2, 0, { tag: 'tank' });
  // low bund walls
  m.box(16.0, 1.0, 0.32, M.concreteWall, 49.0, 0.5, -61.2, { tile: 2, lod: 1 }); m.addAABB(41.0, 57.0, -61.36, -61.04, 1.0, { tag: 'prop' });
  m.box(0.32, 1.0, 8.2, M.concreteWall, 57.0, 0.5, -65.4, { tile: 2, lod: 1 }); m.addAABB(56.84, 57.16, -69.6, -61.2, 1.0, { tag: 'prop' });
  m.cyl(0.22, 0.22, 8.6, 8, M.metal, 49.0, 1.4, -62.0, { rz: Math.PI / 2, lod: 1 });
  m.cyl(0.22, 0.22, 3.2, 8, M.metal, 50.5, 2.7, -63.8, { rz: 0, lod: 2 });
  // fuel kiosk
  addShell({
    name: 'FUEL KIOSK', x1: 61.0, x2: 71.0, z1: -68.6, z2: -60.2, h: 3.8, wallMat: M.plaster, floorMat: M.concreteDark,
    openings: { s: [{ at: 66.0, w: 2.8, doorH: 2.7 }] }, zoneName: 'fuelKiosk', lightColor: 0xffc27a,
  });
  addSign('FUEL DEPOT', 66.0, 3.25, -60.12, 6.6, 0, { accent: '#ffad33', sub: 'NO SMOKING // FLAMMABLE' });
  addWindows('s', -60.2, [62.8, 69.2], 2.0, { mats: [winWarm, winCool], w: 1.0, h: 1.05, sill: false });
  addGlow(m, 66.0, 2.9, -59.6, 0xffb043, 3.4, 0.26, 0);
  m.box(0.9, 1.05, 3.4, M.metalWhite, 70.1, 0.58, -64.4, { lod: 1 }); m.addCollider(70.1, -64.4, 0.5, 1.75, 1.1, { tag: 'prop' });
  addCrate(m, 63.2, -66.6, 0.1, { w: 0.8, h: 0.65, d: 0.7, mat: M.cardboard });
  // fuel tanker wreck
  {
    const x = 58.4, z = -56.2;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = 0.10; m.root.add(g);
    m.box(2.3, 2.2, 5.0, M.metalWhite, 0, 2.05, 0.6, { parent: g, tile: 2.0, lod: 1 });
    m.cyl(1.16, 1.16, 4.9, 14, M.metal, 0, 2.2, 0.6, { parent: g, rx: Math.PI / 2, rz: Math.PI / 2 });
    m.box(2.2, 1.9, 1.7, M.plasticRed, 0, 1.6, -2.55, { parent: g, tile: 1.8 });
    m.box(2.0, 0.75, 0.06, M.glassDark, 0, 2.05, -3.42, { parent: g, rx: -0.15 });
    m.box(2.35, 0.35, 0.25, M.metalBlack, 0, 0.62, -3.48, { parent: g });
    m.box(2.35, 0.35, 0.25, M.metalBlack, 0, 0.62, 3.2, { parent: g });
    for (const sx of [-1.05, 1.05]) for (const wz of [-2.6, 1.2, 2.2]) {
      m.cyl(0.48, 0.48, 0.3, 12, M.rubber, sx, 0.48, wz, { parent: g, rz: Math.PI / 2 });
    }
    m.box(0.5, 0.18, 0.06, M.hazardYellow, 0, 2.2, 3.12, { parent: g, lod: 2 });
    addGlow(m, x, 2.4, z + 1.2, 0xffb24a, 3.8, 0.18, 1);
    colliderRot(m, x, z, 2.5, 6.8, 3.3, 0.10, { tag: 'vehicle' });
  }
  addBarrel(m, 59.8, -60.8, { mat: M.plasticRed }); addBarrel(m, 60.4, -61.4, { mat: M.plasticRed });
  addBarrel(m, 42.2, -55.2, { mat: M.plasticBlue });
  addBarrier(m, 60.4, -54.4, Math.PI / 2); addBarrier(m, 51.4, -53.8, 0.05); addBarrier(m, 72.8, -55.4, 0.1);
  addCone(m, 65.0, -56.8, {}); addCone(m, 55.4, -60.2, { tipped: true });
  addLampPost(m, 59.0, -68.8, -0.3, { lit: true, lod: 1, height: 5.6, glowColor: 0xffc27a });
  addLampPost(m, 79.4, -53.0, Math.PI - 0.2, { lit: false, lod: 1, height: 5.6, flicker: 'bad' });
  m.pickupSpawns.push({ x: 79.0, z: -56.6, type: 'med' }, { x: 73.2, z: -53.4, type: 'ammo' });

  // ---- 9. North Square / Hotel District (center north) ----
  m.floorPad(-27.0, 27.0, -69.4, -33.0, M.concrete, 0.046, 2.3);
  m.plane(10, 10, scorchMat, 3.6, 0.056, -56.2, { rx: -Math.PI / 2, lod: 1, renderOrder: 1 });
  addShell({
    name: 'HOTEL CALDER', x1: -27.5, x2: -11.5, z1: -69.5, z2: -58.5, h: 5.6, wallMat: M.brick, floorMat: M.carpet, floorTile: 2.0,
    openings: { s: [{ at: -19.5, w: 3.4, doorH: 3.1 }] }, zoneName: 'hotelLobby', lightColor: 0xffc88a,
  });
  addSign('HOTEL CALDER', -19.5, 4.82, -58.42, 9.2, 0, { accent: '#ffb43a', sub: 'ROOMS // LOUNGE // VACANCY' });
  addGlow(m, -19.5, 4.2, -57.8, 0xffbf6c, 5.6, 0.3, 0);
  addWindows('s', -58.5, [-25.5, -23.1, -15.9, -13.5], 2.2, { mats: [winWarm, winDark, winWarm, winCool] });
  addWindows('s', -58.5, [-25.5, -23.1, -15.9, -13.5], 4.55, { mats: [winDark, winWarm, winCool, winDark] });
  addWindows('e', -11.5, [-66.5, -61.5], 2.3, { mats: [winWarm, winDark] });
  addWindows('e', -11.5, [-66.5, -61.5], 4.55, { mats: [winCool, winWarm] });
  // lobby interior
  m.box(4.8, 1.08, 0.8, M.woodDark, -19.5, 0.6, -64.6, { tile: 1.2, lod: 1 }); m.addCollider(-19.5, -64.6, 2.4, 0.45, 1.12, { tag: 'prop' });
  m.box(0.38, 5.6, 0.38, M.brick, -24.6, 2.8, -62.4, { lod: 1 }); m.addCollider(-24.6, -62.4, 0.24, 0.24, 5.6, { tag: 'wall' });
  m.box(0.38, 5.6, 0.38, M.brick, -14.4, 2.8, -62.4, { lod: 1 }); m.addCollider(-14.4, -62.4, 0.24, 0.24, 5.6, { tag: 'wall' });
  addCrate(m, -12.8, -67.8, 0.15, { w: 0.85, h: 0.72, d: 0.75, mat: M.cardboard });
  addGlow(m, -19.5, 4.6, -62.0, 0xffc27a, 4.2, 0.25, 1);
  // theatre
  addShell({
    name: 'CALDER THEATRE', x1: 12.0, x2: 27.2, z1: -69.5, z2: -60.0, h: 4.8, wallMat: M.concreteDark, floorMat: M.carpet,
    openings: { s: [{ at: 19.6, w: 3.2, doorH: 3.0 }] }, zoneName: 'theatre', lightColor: 0xff9b5e, lightMat: M.emitAmber,
  });
  m.box(6.6, 0.3, 1.9, M.metalBlack, 19.6, 3.72, -59.15, { lod: 1 });
  for (let i = -2; i <= 2; i++) for (const bz of [-58.25, -60.05]) m.box(0.16, 0.08, 0.16, M.emitWarm, 19.6 + i * 1.25, 3.55, bz, { lod: 2 });
  addSign('CALDER THEATRE', 19.6, 4.46, -59.94, 7.4, 0, { accent: '#ff8f3a', fg: '#fff1dd', sub: 'TONIGHT // MIDNIGHT DOUBLE' });
  addGlow(m, 19.6, 3.4, -58.4, 0xffa04a, 5.4, 0.3, 0);
  addWindows('s', -60.0, [14.2, 25.0], 2.35, { mats: [winWarm, winWarmDim] });
  addCrate(m, 24.8, -66.8, 0.2, { w: 0.8, h: 0.65, d: 0.7, mat: M.cardboard });
  // monument
  {
    const sx = 3.6, sz = -56.2;
    m.box(2.0, 0.4, 2.0, M.concreteDark, sx, 0.22, sz, { tile: 1.5, lod: 1 });
    m.box(1.5, 0.7, 1.5, M.concrete, sx, 0.75, sz, { tile: 1.3, lod: 1 });
    m.box(0.85, 3.9, 0.85, bronze, sx, 3.05, sz, { lod: 1 });
    m.box(0.6, 1.5, 0.42, bronze, sx, 5.75, sz, { lod: 1 });
    m.sphere(0.27, bronze, sx, 6.85, sz, { lod: 1 });
    m.box(1.25, 0.24, 0.28, bronze, sx - 0.1, 6.1, sz, { rz: 0.25, lod: 1 });
    m.box(0.18, 1.15, 0.22, bronze, sx + 0.55, 6.65, sz, { rz: -0.65, lod: 1 });
    m.addCollider(sx, sz, 1.0, 1.0, 7.1, { tag: 'prop' });
    addGlow(m, sx, 1.6, sz, 0xffc27a, 3.2, 0.22, 1);
  }
  // plaza cover & wrecks
  addBus(-22.6, -47.5, Math.PI / 2 + 0.04, std({ color: 0x3f86c8, roughness: 0.7, metalness: 0.22 }));
  addCar(m, { x: 20.8, z: -37.4, ry: 0.12, mat: M.plasticBlue, wrecked: true, tilt: 0.04 });
  addCar(m, { x: -20.6, z: -37.6, ry: -0.1, mat: M.metalPainted, headlightsOff: true });
  addBarrier(m, -6.4, -42.6, 0.05); addBarrier(m, 6.4, -42.3, -0.05);
  addBarrier(m, -10.4, -50.2, Math.PI / 2); addBarrier(m, 11.2, -53.4, Math.PI / 2);
  addCrate(m, 9.8, -53.6, 0.18, { w: 0.9, h: 0.8, d: 0.85 }); addCrate(m, 9.86, -53.64, 0.1, { w: 0.65, h: 0.5, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, -8.8, -57.4, -0.12, { w: 0.85, h: 0.7, d: 0.75, mat: M.metalPainted });
  addBarrel(m, 9.6, -60.6, { mat: M.plasticBlue }); addBarrel(m, 10.3, -61.0, { mat: M.plasticBlue });
  addCone(m, 0.4, -41.6, {}); addCone(m, 13.2, -57.8, { tipped: true });
  for (const [px, pz, pr] of [[-14.5, -44.5, 0.2], [14.0, -44.2, -0.15], [-15.4, -53.0, 0.05], [14.8, -52.4, 0.1]]) {
    m.box(3.6, 0.5, 1.1, M.concreteDark, px, 0.27, pz, { ry: pr, tile: 1.5, lod: 1 });
    m.box(3.3, 0.5, 0.85, bronze, px, 0.66, pz, { ry: pr, tile: 1.4, lod: 2 });
    colliderRot(m, px, pz, 3.7, 1.2, 0.92, pr, { tag: 'prop' });
  }
  addLampPost(m, -10.6, -57.2, 0.2, { lit: true, lod: 1, height: 5.3, glowColor: 0xffbd72 });
  addLampPost(m, 10.8, -58.8, Math.PI - 0.2, { lit: true, lod: 1, height: 5.3, glowColor: 0xffbd72 });
  addLampPost(m, -26.4, -34.6, -0.3, { lit: false, lod: 1, height: 5.3, flicker: 'bad' });
  addLampPost(m, 26.2, -34.6, Math.PI + 0.3, { lit: true, lod: 1, height: 5.3 });
  m.pickupSpawns.push({ x: -25.4, z: -67.4, type: 'med' }, { x: 25.6, z: -57.2, type: 'ammo' }, { x: 8.0, z: -46.4, type: 'ammo' });

  // ---- 10. Road wrecks, street props ----
  addCar(m, { x: -29.4, z: -4.0, ry: 0.02, mat: M.plasticRed, wrecked: true, tilt: 0.04 });
  addCar(m, { x: 36.0, z: 4.2, ry: -0.02, mat: M.metalPainted, headlightsOff: true });
  addCar(m, { x: -45.0, z: 24.0, ry: Math.PI / 2 + 0.03, mat: M.plasticBlue, headlightsOff: true });
  addCar(m, { x: 43.0, z: -30.8, ry: Math.PI / 2 - 0.03, mat: M.plasticRed, wrecked: true, tilt: 0.035 });
  addCar(m, { x: 48.0, z: 77.5, ry: Math.PI / 2 + 0.02, mat: M.plasticRed, wrecked: true, tilt: 0.04 });
  addCar(m, { x: -52.0, z: -77.5, ry: Math.PI / 2 - 0.02, mat: M.plasticBlue, wrecked: true, tilt: 0.035 });
  addCar(m, { x: 88.0, z: 24.0, ry: 0.02, mat: M.metalPainted, headlightsOff: true });
  addTacticalVan(m, { x: -88.5, z: -16.0, ry: 0.0, short: true, dimBar: true });
  // inner junction traffic lights
  addTrafficLight(m, -37.8, 32.8, -0.15); addTrafficLight(m, 37.8, 32.8, 0.15);
  addTrafficLight(m, -37.8, -32.8, 0.15); addTrafficLight(m, 37.8, -32.8, -0.15);
  // outer street lamps (inside block edges, arms toward sidewalks)
  addLampPost(m, -90.8, 44.0, 0.0, { lit: true, lod: 1, height: 6.0, glowColor: 0xffbe78 });
  addLampPost(m, -90.8, 0.0, 0.0, { lit: false, lod: 1, height: 6.0, flicker: 'bad' });
  addLampPost(m, 90.8, 14.0, Math.PI, { lit: true, lod: 1, height: 6.0 });
  addLampPost(m, 90.8, 52.0, Math.PI, { lit: false, lod: 1, height: 6.0, flicker: 'soft' });
  addLampPost(m, -20.0, 70.8, -Math.PI / 2, { lit: true, lod: 1, height: 6.0 });
  addLampPost(m, 62.0, 70.8, -Math.PI / 2, { lit: false, lod: 1, height: 6.0, flicker: 'bad' });
  addLampPost(m, 14.0, -70.8, Math.PI / 2, { lit: true, lod: 1, height: 6.0 });
  addLampPost(m, -46.0, -70.8, Math.PI / 2, { lit: false, lod: 1, height: 6.0, flicker: 'soft' });

  // ---- 11. City gateway arches on the ring road (outer districts start at ±128 m) ----
  const gateway = (x, z, ry) => {
    for (const s of [-1, 1]) {
      const px = x + Math.cos(ry) * s * 4.9, pz = z - Math.sin(ry) * s * 4.9;
      m.box(0.42, 7.6, 0.42, M.metalBlack, px, 3.8, pz, { lod: 1 });
      m.addCollider(px, pz, 0.24, 0.24, 7.6, { tag: 'post' });
    }
    m.box(ry === 0 || ry === Math.PI ? 10.2 : 0.34, 0.34, ry === 0 || ry === Math.PI ? 0.34 : 10.2, M.metalBlack, x, 7.45, z, { lod: 1 });
    addGlow(m, x, 6.3, z, 0xffc27a, 5.0, 0.2, 1);
  };
  gateway(0, 120.4, Math.PI); gateway(0, -120.4, 0); gateway(120.4, 0, -Math.PI / 2); gateway(-120.4, 0, Math.PI / 2);
  addSign('CALDER CITY', 0, 6.3, 120.1, 9.2, Math.PI, { accent: '#ffb43a', fg: '#fff3dd', lod: 'struct' });
  addSign('DISTRICT 13', 0, 6.3, -120.1, 9.2, 0, { accent: '#ff5540', lod: 'struct' });
  addSign('EAST DISTRICT', 120.1, 6.3, 0, 9.6, -Math.PI / 2, { accent: '#39d5ff', lod: 'struct' });
  addSign('WEST DISTRICT', -120.1, 6.3, 0, 9.6, Math.PI / 2, { accent: '#39d5ff', lod: 'struct' });
  // Warm perimeter lamps and glow where the core meets the outer city.
  for (const a of [-60, 0, 60]) {
    addLampPost(m, a, 124.8, Math.PI / 2, { lit: true, lod: 1, height: 6.0, glowColor: 0xffb46a });
    addLampPost(m, a, -124.8, -Math.PI / 2, { lit: true, lod: 1, height: 6.0, glowColor: 0xffb46a });
    addLampPost(m, 124.8, a, Math.PI, { lit: true, lod: 1, height: 6.0, glowColor: 0xffb46a });
    addLampPost(m, -124.8, a, 0, { lit: true, lod: 1, height: 6.0, glowColor: 0xffb46a });
  }
  addGlow(m, 0, 34, 150, 0x9fd8ff, 90, 0.07, 2);
  addGlow(m, 0, 32, -150, 0x9fd8ff, 90, 0.07, 2);
  addGlow(m, 150, 30, 0, 0x9fd8ff, 84, 0.07, 2);
  addGlow(m, -150, 30, 0, 0x9fd8ff, 84, 0.07, 2);

  // ---- 11b. Daylight street dressing: awnings, plaza trees and sidewalk planters ----
  // Storefront awnings over the enterable building doors.
  addAwning(-13.35, 3.35, 40.2, 3.8, 1.25, Math.PI / 2, 0);   // Calder Market east door
  addAwning(-20.8, 3.3, 46.65, 3.8, 1.25, 0, 1);              // Calder Market south door
  addAwning(13.55, 3.15, 38.8, 3.6, 1.2, -Math.PI / 2, 3);    // Pharmacy west door
  addAwning(21.2, 3.15, 44.65, 3.6, 1.2, 0, 3);               // Pharmacy south door
  addAwning(-67.35, 3.55, -41.5, 3.8, 1.25, Math.PI / 2, 2);  // Old Crown east door
  addAwning(-50.65, 3.1, -41.5, 3.8, 1.25, -Math.PI / 2, 4);  // Arcade west door
  addAwning(-19.5, 3.7, -57.85, 4.2, 1.35, 0, 2);             // Hotel Calder south door
  addAwning(19.6, 3.5, -59.35, 4.0, 1.3, 0, 4);               // Calder Theatre south door
  addAwning(67.55, 3.1, -37.2, 3.6, 1.2, -Math.PI / 2, 1);    // Depot Office west door
  addAwning(-47.0, 2.85, 41.05, 3.6, 1.2, 0, 0);              // Pier 13 Freight south door
  addAwning(46.7, 2.8, 40.85, 3.4, 1.15, 0, 2);               // Site Office south door
  addAwning(66.0, 3.0, -59.55, 3.6, 1.2, 0, 3);               // Fuel Kiosk south door
  addAwning(-72.4, 4.2, -52.35, 5.2, 1.5, 0, 1);              // Calder Works south door
  addAwning(-63.4, 4.05, -52.35, 4.6, 1.45, 0, 4);            // Calder Works second door

  // Plaza trees and planters (non-colliding decor, clear of doors and spawn points).
  addPlanter(-25.2, 35.2, 2.2, 1.0, 0, true, 0);
  addPlanter(25.2, 35.2, 2.2, 1.0, 0, true, 1);
  addPlanter(-25.2, 67.2, 2.2, 1.0, 0, true, 2);
  addPlanter(25.2, 67.2, 2.2, 1.0, 0, true, 3);
  addTree(11.8, 36.2, 0.95, 1);
  addTree(-12.2, 64.5, 0.95, 2);
  addTree(9.8, 58.0, 0.9, 0);
  addPlanter(-77.8, 34.8, 2.0, 1.0, 0, true, 1);
  addTree(-39.2, 36.2, 0.9, 2);
  addTree(-64.5, 65.8, 0.9, 0);
  addPlanter(40.2, 66.8, 2.0, 1.0, 0, true, 3);
  addTree(40.2, 43.0, 0.9, 1);
  addPlanter(-66.2, -33.6, 2.0, 1.0, 0, true, 0);
  addTree(-52.2, -33.4, 0.9, 2);
  addTree(-66.0, -49.0, 0.9, 3);
  addPlanter(39.4, -49.0, 2.0, 1.0, 0, true, 1);
  addTree(66.8, -33.2, 0.9, 0);
  addTree(42.0, -33.0, 0.9, 2);
  addTree(-40.2, -53.2, 0.9, 3);
  addPlanter(-78.2, -52.2, 2.0, 1.0, 0, true, 0);
  addTree(40.2, -53.2, 0.9, 1);
  addPlanter(77.0, -53.0, 2.0, 1.0, 0, true, 2);
  addPlanter(-25.8, -34.2, 2.0, 1.0, 0, true, 0);
  addPlanter(25.8, -34.2, 2.0, 1.0, 0, true, 1);
  addTree(-25.8, -56.2, 0.95, 2);
  addTree(25.8, -56.2, 0.95, 3);
  addTree(-8.8, -66.8, 0.9, 0);
  addTree(8.8, -66.8, 0.9, 1);
  // Ring-road sidewalk trees.
  for (const [tx, tz, tv] of [
    [120.5, 50, 0], [120.5, -50, 1], [-120.5, 50, 2], [-120.5, -50, 3],
    [50, 120.5, 1], [-50, 120.5, 0], [50, -120.5, 2], [-50, -120.5, 3],
    [120.5, 20, 2], [120.5, -20, 0], [-120.5, 20, 1], [-120.5, -20, 3],
    [20, 120.5, 2], [-20, 120.5, 1], [20, -120.5, 0], [-20, -120.5, 3],
    [120.5, 85, 0], [120.5, -85, 2], [-120.5, 85, 1], [-120.5, -85, 3],
    [85, 120.5, 3], [-85, 120.5, 0], [85, -120.5, 1], [-85, -120.5, 2],
  ]) addTree(tx, tz, 0.95, tv);

  // ---- 11c. Civic banners, benches, flower planters and alley dumpsters ----
  // Banners sit on storefront walls beside the doors and awnings (non-colliding).
  addBanner(-13.9, 3.55, 37.0, Math.PI / 2, 0);
  addBanner(-13.9, 3.55, 43.4, Math.PI / 2, 1);
  addBanner(14.1, 3.35, 41.6, -Math.PI / 2, 3);
  addBanner(14.1, 3.35, 36.2, -Math.PI / 2, 2);
  addBanner(-67.9, 3.75, -44.2, Math.PI / 2, 2);
  addBanner(-67.9, 3.75, -38.8, Math.PI / 2, 4);
  addBanner(-50.1, 3.3, -44.2, -Math.PI / 2, 1);
  addBanner(-50.1, 3.3, -38.8, -Math.PI / 2, 0);
  addBanner(-22.2, 3.9, -58.42, 0, 2);
  addBanner(-16.8, 3.9, -58.42, 0, 1);
  addBanner(16.2, 3.75, -59.92, 0, 4);
  addBanner(23.0, 3.75, -59.92, 0, 3);
  addBanner(68.12, 3.5, -40.2, -Math.PI / 2, 0);
  addBanner(68.12, 3.5, -34.2, -Math.PI / 2, 1);
  addBanner(-49.4, 3.0, 40.48, 0, 2);
  addBanner(-44.6, 3.0, 40.48, 0, 3);
  addBanner(48.8, 2.95, 40.28, 0, 0);
  addBanner(44.6, 2.95, 40.28, 0, 4);
  addBanner(63.2, 3.15, -60.12, 0, 2);
  addBanner(68.8, 3.15, -60.12, 0, 1);
  addBanner(-76.0, 4.4, -52.92, 0, 0);
  addBanner(-59.0, 4.4, -52.92, 0, 3);

  // Benches and dumpsters are placed only where they stay clear of pickups, spawns and existing colliders.
  placeBench(-11.2, 47.2, Math.PI / 2, 2.2);
  placeBench(11.4, 47.4, -Math.PI / 2, 2.2);
  placeBench(-1.2, -53.2, 0, 2.4);
  placeBench(8.4, -53.2, 0, 2.4);
  placeBench(-1.2, -59.2, Math.PI, 2.4);
  placeBench(8.4, -59.2, Math.PI, 2.4);
  placeBench(-66.2, -43.4, Math.PI / 2, 2.2);
  placeBench(-52.0, -43.4, -Math.PI / 2, 2.2);
  placeBench(50.2, -42.2, 0, 2.4);
  placeBench(58.2, -42.2, 0, 2.4);
  placeBench(-40.2, 42.2, -Math.PI / 2, 2.2);
  placeBench(53.2, 37.2, Math.PI / 2, 2.2);
  placeBench(60.2, -62.2, -Math.PI / 2, 2.2);
  placeBench(-10.4, -59.2, -Math.PI / 2, 2.2);
  placeBench(11.2, -59.2, Math.PI / 2, 2.2);

  placeDumpster(-26.2, 47.4, 0.08);
  placeDumpster(26.8, 45.2, -0.1);
  placeDumpster(-66.8, -49.2, Math.PI / 2);
  placeDumpster(-51.2, -33.2, 0);
  placeDumpster(67.2, -42.6, 0);
  placeDumpster(40.2, -48.2, Math.PI / 2);
  placeDumpster(79.0, -67.8, 0);
  placeDumpster(40.2, -67.2, Math.PI / 2);
  placeDumpster(79.0, 66.2, 0);
  placeDumpster(40.2, 45.2, Math.PI / 2);
  placeDumpster(-79.0, 55.2, Math.PI / 2);
  placeDumpster(-40.2, 50.2, -Math.PI / 2);
  placeDumpster(-26.8, -68.0, 0);
  placeDumpster(26.8, -68.0, 0);

  // Flower planters frame the North Square monument and the market plaza (non-colliding).
  placeFlowerPlanter(-1.6, -56.2, 2.0, 1.0, 0, 0);
  placeFlowerPlanter(8.8, -56.2, 2.0, 1.0, 0, 1);
  placeFlowerPlanter(3.6, -51.6, 2.0, 1.0, Math.PI / 2, 2);
  placeFlowerPlanter(3.6, -60.8, 2.0, 1.0, Math.PI / 2, 3);
  placeFlowerPlanter(-12.8, 62.8, 2.0, 1.0, 0, 1);
  placeFlowerPlanter(12.8, 62.8, 2.0, 1.0, 0, 2);

  // Sidewalk cafe corners bring color and life to the south plaza and North Square.
  placeCafeSet(-19.2, 52.0, 0, 0.35);
  placeCafeSet(18.8, 56.2, 1, -0.5);
  placeCafeSet(1.2, 63.4, 3, 0.2);
  placeCafeSet(-10.2, 40.4, 2, 0.7);
  placeCafeSet(20.2, 38.8, 4, -0.3);
  placeCafeSet(-18.2, -41.8, 1, 0.5);
  placeCafeSet(18.2, -41.0, 0, -0.6);
  placeCafeSet(-8.2, -45.2, 3, 0.25);
  placeCafeSet(12.0, -45.8, 2, -0.35);
  placeCafeSet(-8.0, 78.8, 0, 0.2);
  placeCafeSet(8.4, 78.8, 4, -0.2);

  // ---- 12. Capture beacons (visual markers for the six core zones; outer flags live in chunks) ----
  // Place each beacon on the outer ring of its capture zone, well clear of spawn posts.
  for (const cp of CAPTURE_POINTS) {
    if (cp.ix !== undefined) continue;
    let bx = cp.x + 6.4, bz = cp.z + 0.4;
    for (let i = 0; i < 16; i++) {
      const a = 0.25 + (i / 16) * Math.PI * 2;
      const tx = cp.x + Math.cos(a) * 6.4, tz = cp.z + Math.sin(a) * 6.4;
      if (!m.isBlocked(tx, tz, 0.6)) { bx = tx; bz = tz; break; }
    }
    m.cyl(0.11, 0.16, 4.2, 8, M.metal, bx, 2.1, bz, { lod: 1 });
    m.box(0.7, 0.7, 0.12, M.metalBlack, bx, 4.2, bz, { lod: 1 });
    addGlow(m, bx, 4.2, bz, 0xffc43a, 2.4, 0.3, 1);
    m.addCollider(bx, bz, 0.14, 0.14, 2.0, { tag: 'post' });
  }

  // Outer-city pickup caches on chunk-corner sidewalks.
  for (const p of OUTER_PICKUPS) m.pickupSpawns.push({ x: p.x, z: p.z, y: 0.05, type: p.type });
  // Vehicle starting positions are consumed by VehicleManager.
  m.vehicleSpawns = VEHICLE_SPAWNS.map((v) => ({ ...v }));
}
