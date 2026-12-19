// Drivable armed vehicles: Humvee, technical, APC and tank with third-person camera, mounted guns and armor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { raycastEntity } from './combat.js';
import { ASSAULT_VEHICLE_SPAWNS } from './world/citydata.js';
import { applyPBR } from './pbr.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export const VEHICLE_SPECS = {
  humvee: {
    id: 'humvee', name: 'M1025 HUMVEE', short: 'HUMVEE', className: 'LIGHT ARMOR',
    hp: 380, maxSpeed: 17.5, reverseSpeed: 7.0, accel: 9.0, turn: 1.5, pivot: false,
    radius: 1.55, capOff: 1.35, capR: 1.28, camDist: 8.8, camPivot: 3.4,
    gunName: 'M2 .50 CAL', weapon: 'mg', rpm: 520, dmg: 28, spread: 0.9, range: 88, mag: 160, reload: 2.5,
    splash: 0, splashDmg: 0, directHeadMult: 1.25, playerDamage: 0.28, noiseR: 60, recoil: 0.016, shake: 0.12,
  },
  technical: {
    id: 'technical', name: 'TECHNICAL PICKUP', short: 'TECHNICAL', className: 'LIGHT ARMOR',
    hp: 250, maxSpeed: 20.5, reverseSpeed: 8.0, accel: 10.5, turn: 1.85, pivot: false,
    radius: 1.48, capOff: 1.3, capR: 1.16, camDist: 8.3, camPivot: 3.2,
    gunName: 'DShK 12.7MM', weapon: 'mg', rpm: 460, dmg: 24, spread: 1.15, range: 82, mag: 120, reload: 2.3,
    splash: 0, splashDmg: 0, directHeadMult: 1.25, playerDamage: 0.42, noiseR: 56, recoil: 0.02, shake: 0.14,
  },
  apc: {
    id: 'apc', name: 'BTR-13 APC', short: 'APC', className: 'ARMORED PERSONNEL CARRIER',
    hp: 740, maxSpeed: 12.4, reverseSpeed: 5.6, accel: 6.2, turn: 1.08, pivot: false,
    radius: 1.95, capOff: 2.15, capR: 1.55, camDist: 10.4, camPivot: 4.3,
    gunName: '2A14 AUTOCANNON', weapon: 'autocannon', rpm: 150, dmg: 88, spread: 0.6, range: 110, mag: 24, reload: 3.0,
    splash: 2.8, splashDmg: 40, directHeadMult: 1.0, playerDamage: 0.16, noiseR: 76, recoil: 0.042, shake: 0.28,
  },
  tank: {
    id: 'tank', name: 'M1 WARDEN TANK', short: 'TANK', className: 'MAIN BATTLE TANK',
    hp: 1150, maxSpeed: 9.4, reverseSpeed: 4.6, accel: 4.8, turn: 0.92, pivot: true,
    radius: 2.3, capOff: 2.2, capR: 1.72, camDist: 12.2, camPivot: 5.1,
    gunName: '120MM CANNON', weapon: 'cannon', rpm: 17, dmg: 250, spread: 0.25, range: 145, mag: 1, reload: 3.6,
    splash: 5.6, splashDmg: 135, directHeadMult: 1.0, playerDamage: 0.10, noiseR: 110, recoil: 0.075, shake: 0.55,
  },
};

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _muzzle = new THREE.Vector3(), _camPos = new THREE.Vector3(), _aim = new THREE.Vector3(), _dir = new THREE.Vector3();
// Oriented hull boxes (half width, half length, height) for camera/bullet/boarding ray tests.
const VEHICLE_HULL = {
  humvee: { hx: 1.32, hz: 2.62, h: 3.15 },
  technical: { hx: 1.22, hz: 2.5, h: 2.55 },
  apc: { hx: 1.58, hz: 3.82, h: 2.95 },
  tank: { hx: 1.95, hz: 4.05, h: 2.85 },
};

export class VehicleManager {
  constructor(game) {
    this.game = game;
    this.vehicles = [];
    this.current = null;
    this.nearVeh = null;
    this.aimBlend = 0;
    this.uiT = 0;
    this.inited = false;
    this.root = new THREE.Group();
    this.root.name = 'vehicles';
    game.scene.add(this.root);
    this._geo = new Map();
    this._buildMaterials();
    this.spawnAll();
  }

  // ---------------------------------------------------------------- materials / geometry helpers
  _buildMaterials() {
    const T = this.game.map.T, U = this.game.map.texPack.U;
    const std = (o) => new THREE.MeshStandardMaterial(o), basic = (c) => new THREE.MeshBasicMaterial({ color: c });
    const surf = this._makeSurfaceMaps();
    const paint = {
      olive: this._makePaintTexture('olive'), tan: this._makePaintTexture('tan'),
      apc: this._makePaintTexture('apc'), tank: this._makePaintTexture('tank'),
    };
    const surfOpt = (extra = {}) => ({
      ...(surf.bump ? { bumpMap: surf.bump, bumpScale: 0.022 } : {}),
      ...(surf.rough ? { roughnessMap: surf.rough } : {}), ...extra,
    });
    const paintMap = (key, fallback) => paint[key] || fallback;
    this.baseMats = {
      tire: std(surfOpt({ color: 0x15171b, roughness: 0.94, metalness: 0.02 })),
      tireTread: std({ color: 0x0b0d10, roughness: 0.98, metalness: 0.0 }),
      rim: std({ color: 0xd9e3ec, roughness: 0.26, metalness: 0.86 }),
      rimDark: std({ color: 0x4b5866, roughness: 0.4, metalness: 0.7 }),
      hub: std({ color: 0x4b5866, roughness: 0.42, metalness: 0.72 }),
      // Deep tinted automotive glass: glossy and reflective, with no self-glow.
      glass: std({ color: 0x2a4254, roughness: 0.07, metalness: 0.62, envMapIntensity: 1.45 }),
      glassDark: std({ color: 0x14222d, roughness: 0.1, metalness: 0.6, envMapIntensity: 1.3 }),
      dark: std(surfOpt({ color: 0x1c232c, roughness: 0.62, metalness: 0.45 })),
      rubber: std(surfOpt({ color: 0x22272e, roughness: 0.9, metalness: 0.05 })),
      steel: std(surfOpt({ color: 0x9aa7b4, roughness: 0.42, metalness: 0.72 })),
      chrome: std({ color: 0xe6edf3, roughness: 0.18, metalness: 0.92 }),
      gun: std(surfOpt({ color: 0x2b323b, roughness: 0.34, metalness: 0.8 })),
      gunDark: std(surfOpt({ color: 0x171c22, roughness: 0.42, metalness: 0.75 })),
      // Muted tactical paint palettes. Bright accent trim and markings supply the hero colour.
      olive: std(surfOpt({ map: paintMap('olive', T.metalPainted), color: 0x5e7049, roughness: 0.66, metalness: 0.22 })),
      oliveDark: std(surfOpt({ map: paintMap('olive', T.metalPainted), color: 0x333e2a, roughness: 0.76, metalness: 0.2 })),
      tan: std(surfOpt({ map: paintMap('tan', T.metalPainted), color: 0xb38c57, roughness: 0.68, metalness: 0.2 })),
      tanDark: std(surfOpt({ map: paintMap('tan', T.metalPainted), color: 0x6c5738, roughness: 0.8, metalness: 0.18 })),
      apcGreen: std(surfOpt({ map: paintMap('apc', T.metalPainted), color: 0x506975, roughness: 0.64, metalness: 0.28 })),
      tankTan: std(surfOpt({ map: paintMap('tank', T.metalPainted), color: 0x998a5c, roughness: 0.66, metalness: 0.28 })),
      accentOrange: std({ color: 0xff8a1f, roughness: 0.45, metalness: 0.25, emissive: 0x5a2600, emissiveIntensity: 0.35 }),
      accentYellow: std({ color: 0xffd23f, roughness: 0.42, metalness: 0.22, emissive: 0x5a3d00, emissiveIntensity: 0.35 }),
      accentCyan: std({ color: 0x35d7ff, roughness: 0.35, metalness: 0.3, emissive: 0x0b5f7a, emissiveIntensity: 0.7 }),
      accentRed: std({ color: 0xff4b3e, roughness: 0.42, metalness: 0.25, emissive: 0x6a120a, emissiveIntensity: 0.5 }),
      accentBlue: std({ color: 0x2f7de1, roughness: 0.45, metalness: 0.3, emissive: 0x0a2a5a, emissiveIntensity: 0.35 }),
      white: std({ color: 0xf2f6fa, roughness: 0.5, metalness: 0.1 }),
      canvas: std(surfOpt({ color: 0x8f9a6a, roughness: 0.9, metalness: 0.02 })),
      crate: std(surfOpt({ color: 0x6f8f4a, roughness: 0.72, metalness: 0.12 })),
      exhaust: std(surfOpt({ color: 0x5a636d, roughness: 0.55, metalness: 0.7 })),
      light: basic(0xfff4c8), tail: basic(0xff3b2f), amber: basic(0xffb52e), cyanLight: basic(0x7fe9ff),
    };
    // CC0 Poly Haven PBR maps: real rubber, diamond-plate metal, leather/fabric canvas and painted-metal relief.
    const M = this.baseMats;
    const metalSpec = { diff: 'metal_gray', nor: 'metal', rough: 'metal' };
    const rubberSpec = { diff: 'rubber', nor: 'rubber', rough: 'rubber' };
    applyPBR(M.tire, rubberSpec, 2, 2, { color: 0x1a1c20, normalScale: 0.9, roughness: 1.0 });
    applyPBR(M.tireTread, { nor: 'rubber', rough: 'rubber' }, 3, 3, { normalScale: 0.8, roughness: 1.0 });
    applyPBR(M.rim, metalSpec, 2, 2, { color: 0xe2ebf3, normalScale: 0.4, roughness: 0.85, metalness: 0.86 });
    applyPBR(M.rimDark, metalSpec, 2, 2, { color: 0x566472, normalScale: 0.45, roughness: 0.85, metalness: 0.7 });
    applyPBR(M.hub, metalSpec, 2, 2, { color: 0x566472, normalScale: 0.45, roughness: 0.85, metalness: 0.72 });
    applyPBR(M.dark, metalSpec, 2, 2, { color: 0x222a34, normalScale: 0.5, roughness: 0.9, metalness: 0.45 });
    applyPBR(M.rubber, rubberSpec, 2, 2, { color: 0x2a3038, normalScale: 0.7, roughness: 1.0 });
    applyPBR(M.steel, metalSpec, 2, 2, { color: 0xa9b6c3, normalScale: 0.5, roughness: 0.85, metalness: 0.72 });
    applyPBR(M.chrome, { nor: 'metal', rough: 'metal' }, 2, 2, { normalScale: 0.25, roughness: 0.7, metalness: 0.92 });
    applyPBR(M.gun, metalSpec, 2.4, 2.4, { color: 0x333b45, normalScale: 0.4, roughness: 0.82, metalness: 0.8 });
    applyPBR(M.gunDark, metalSpec, 2.4, 2.4, { color: 0x1c2229, normalScale: 0.4, roughness: 0.85, metalness: 0.75 });
    applyPBR(M.exhaust, metalSpec, 2, 2, { color: 0x646d77, normalScale: 0.5, roughness: 0.85, metalness: 0.7 });
    for (const k of ['olive', 'oliveDark', 'tan', 'tanDark', 'apcGreen', 'tankTan']) applyPBR(M[k], { nor: 'rust', rough: 'rust' }, 2.2, 2.2, { normalScale: 0.5, roughness: 0.95 });
    applyPBR(M.canvas, { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, 3, 3, { color: 0xa8b184, normalScale: 0.8, roughness: 1.0 });
    applyPBR(M.crate, { nor: 'wood', rough: 'wood' }, 2.5, 2.5, { normalScale: 0.7, roughness: 0.95 });
    const glow = (color, opacity) => new THREE.SpriteMaterial({ map: U.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
    this.glowWarm = glow(0xffe0ac, 0.3); this.glowRed = glow(0xff3a22, 0.26); this.glowAmber = glow(0xffb02e, 0.3); this.glowCyan = glow(0x5fe4ff, 0.28);
    // Crisp unit markings painted on the vehicles (skipped in headless/Node environments).
    this.decal13 = this._makeDecalMat('13', '#ffffff', null);
    this.decalSRT = this._makeDecalMat('SRT', '#ffd23f', null);
    this.decalUnit = this._makeDecalMat('PRECINCT 13', '#ffffff', 'rgba(18,42,92,0.88)', 512, 128);
    this.decalTank = this._makeDecalMat('SRT-7', '#ffd23f', 'rgba(30,36,28,0.82)', 384, 128);
  }
  _rng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Subtle grayscale camo/grime map; the material color stays free for damage flashes and respawns.
  _makePaintTexture(kind) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d'); if (!ctx) return null;
    const seed = { olive: 11, tan: 23, apc: 37, tank: 53 }[kind] || 7;
    const rnd = this._rng(seed);
    ctx.fillStyle = '#e4e4e2'; ctx.fillRect(0, 0, 256, 256);
    const camo = kind === 'tan' ? ['rgba(96,78,52,0.26)', 'rgba(255,244,214,0.20)', 'rgba(58,52,40,0.16)']
      : kind === 'apc' ? ['rgba(42,66,84,0.26)', 'rgba(210,238,252,0.18)', 'rgba(24,36,48,0.16)']
      : kind === 'tank' ? ['rgba(70,64,44,0.28)', 'rgba(232,224,190,0.20)', 'rgba(40,38,28,0.16)']
      : ['rgba(58,74,44,0.28)', 'rgba(236,246,214,0.20)', 'rgba(36,46,30,0.16)'];
    for (let i = 0; i < 34; i++) {
      ctx.save(); ctx.translate(rnd() * 256, rnd() * 256); ctx.rotate(rnd() * Math.PI); ctx.beginPath();
      ctx.ellipse(0, 0, 14 + rnd() * 38, 7 + rnd() * 19, 0, 0, Math.PI * 2);
      ctx.fillStyle = camo[i % camo.length]; ctx.fill(); ctx.restore();
    }
    // Panel seams and rivet lines.
    ctx.strokeStyle = 'rgba(26,30,34,0.20)'; ctx.lineWidth = 1;
    for (let p = 64; p < 256; p += 64) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(32,36,40,0.40)';
    for (let p = 64; p < 256; p += 64) for (let q = 10; q < 256; q += 22) {
      ctx.beginPath(); ctx.arc(p, q, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(q, p, 1.3, 0, Math.PI * 2); ctx.fill();
    }
    // Vertical grime streaks, road spatter and light scratches.
    for (let i = 0; i < 46; i++) {
      const x = rnd() * 256, y = rnd() * 256, h = 12 + rnd() * 54;
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, 'rgba(52,46,36,0.10)'); grad.addColorStop(1, 'rgba(52,46,36,0)');
      ctx.fillStyle = grad; ctx.fillRect(x, y, 1 + rnd() * 3, h);
    }
    for (let i = 0; i < 520; i++) { ctx.fillStyle = `rgba(30,26,20,${0.02 + rnd() * 0.05})`; ctx.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
    ctx.strokeStyle = 'rgba(255,255,255,0.20)'; ctx.lineWidth = 0.8;
    for (let i = 0; i < 18; i++) { const x = rnd() * 256, y = rnd() * 256; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 32, y + (rnd() - 0.5) * 10); ctx.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2, 2); tex.anisotropy = 4;
    return tex;
  }
  _makeSurfaceMaps() {
    if (typeof document === 'undefined') return { bump: null, rough: null };
    const make = (mode) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const ctx = c.getContext('2d'); if (!ctx) return null;
      const img = ctx.createImageData(128, 128), d = img.data, rnd = this._rng(mode === 'bump' ? 91 : 97);
      for (let i = 0; i < 128 * 128; i++) {
        const n = rnd(), v = mode === 'bump' ? 110 + n * 80 : 165 + n * 70;
        d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      if (mode === 'bump') {
        ctx.strokeStyle = 'rgba(40,40,40,0.55)'; ctx.lineWidth = 1;
        for (let i = 0; i < 12; i++) { const x = rnd() * 128, y = rnd() * 128; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 6); ctx.stroke(); }
      }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 3); tex.anisotropy = 2;
      return tex;
    };
    return { bump: make('bump'), rough: make('rough') };
  }
  _bolts(parent, mat, x, y, z, count, dx, dy, dz, size = 0.045) {
    for (let i = 0; i < count; i++) this._b(parent, mat, size, size, size, x + dx * i, y + dy * i, z + dz * i);
  }
  _makeDecalMat(text, fg, bg, w = 256, h = 128) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); }
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.floor(h * 0.62)}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText(text, w / 2, h * 0.52);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  }
  _decal(parent, mat, w, h, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (!mat) return null;
    const key = `p|${w.toFixed(2)}|${h.toFixed(2)}`;
    let geo = this._geo.get(key);
    if (!geo) { geo = new THREE.PlaneGeometry(w, h); this._geo.set(key, geo); }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = false; m.receiveShadow = false; m.renderOrder = 2;
    parent.add(m); return m;
  }
  _gBox(w, h, d) {
    const key = `b|${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
    let g = this._geo.get(key); if (!g) { g = new THREE.BoxGeometry(w, h, d); this._geo.set(key, g); } return g;
  }
  _gCyl(rt, rb, h, seg) {
    const key = `c|${rt.toFixed(2)}|${rb.toFixed(2)}|${h.toFixed(2)}|${seg}`;
    let g = this._geo.get(key); if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg); this._geo.set(key, g); } return g;
  }
  _gSphere(r, ws = 12, hs = 8) {
    const key = `s|${r.toFixed(2)}|${ws}|${hs}`;
    let g = this._geo.get(key); if (!g) { g = new THREE.SphereGeometry(r, ws, hs); this._geo.set(key, g); } return g;
  }
  _gCapsule(r, len, radial = 8) {
    const key = `k|${r.toFixed(2)}|${len.toFixed(2)}|${radial}`;
    let g = this._geo.get(key); if (!g) { g = new THREE.CapsuleGeometry(r, len, 4, radial); this._geo.set(key, g); } return g;
  }
  _b(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(this._gBox(w, h, d), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  _c(parent, mat, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(this._gCyl(rt, rb, h, seg), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  _s(parent, mat, r, x, y, z, sx = 1, sy = 1, sz = 1, ws = 12, hs = 8) {
    const m = new THREE.Mesh(this._gSphere(r, ws, hs), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  _cap(parent, mat, r, len, x, y, z, rx = 0, ry = 0, rz = 0, radial = 8) {
    const m = new THREE.Mesh(this._gCapsule(r, len, radial), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  _sprite(parent, mat, x, y, z, sx, sy) {
    const s = new THREE.Sprite(mat); s.position.set(x, y, z); s.scale.set(sx, sy, 1); parent.add(s); return s;
  }
  // Real wheel arch: a band of thick segments wrapped over the upper half of the tire.
  _arch(g, mat, x, y, z, r, depth = 0.36, th = 0.17, segs = 11) {
    // Smooth half-torus wheel flare: spans the wheel in Z, sits over the top and stretches to fender depth along X.
    const tube = Math.max(0.045, th * 0.62);
    const geo = new THREE.TorusGeometry(r, tube, 6, Math.max(14, segs + 5), Math.PI);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.PI / 2;
    mesh.scale.z = Math.max(1, depth / (2 * tube));
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    // Small end caps close the open tube mouths at wheel-centre height.
    this._b(g, mat, depth, th * 0.9, 0.1, x, y - 0.01, z + r * 0.97);
    this._b(g, mat, depth, th * 0.9, 0.1, x, y - 0.01, z - r * 0.97);
  }
  _wheel(g, wheels, matTire, matHub, x, y, z, r, w) {
    const wg = new THREE.Group(); wg.position.set(x, y, z); g.add(wg);
    const B = this.baseMats;
    const tire = new THREE.Mesh(this._gCyl(r, r, w, 20), matTire); tire.rotation.z = Math.PI / 2; tire.castShadow = true; tire.receiveShadow = true; wg.add(tire);
    for (const side of [-1, 1]) {
      // rounded tire shoulders make the wheel read as rubber, not a flat disc.
      const shoulder = new THREE.Mesh(this._gCyl(r * 0.975, r * 0.975, 0.05, 20), matTire);
      shoulder.rotation.z = Math.PI / 2; shoulder.position.x = side * (w * 0.5 - 0.03); shoulder.castShadow = true; wg.add(shoulder);
      // Tall rubber sidewall with a smaller deep-dish steel rim: recessed bowl, five tapered spokes and lug nuts.
      const bead = new THREE.Mesh(this._gCyl(r * 0.62, r * 0.62, 0.028, 16), B.tireTread);
      bead.rotation.z = Math.PI / 2; bead.position.x = side * (w * 0.5 + 0.008); wg.add(bead);
      const rim = new THREE.Mesh(this._gCyl(r * 0.53, r * 0.53, 0.035, 16), B.rim); rim.rotation.z = Math.PI / 2; rim.position.x = side * (w * 0.5 + 0.024); rim.castShadow = true; wg.add(rim);
      const dish = new THREE.Mesh(this._gCyl(r * 0.46, r * 0.46, 0.03, 16), B.dark); dish.rotation.z = Math.PI / 2; dish.position.x = side * (w * 0.5 + 0.034); wg.add(dish);
      const hub = new THREE.Mesh(this._gCyl(r * 0.22, r * 0.22, 0.045, 12), matHub); hub.rotation.z = Math.PI / 2; hub.position.x = side * (w * 0.5 + 0.052); hub.castShadow = true; wg.add(hub);
      const cap = new THREE.Mesh(this._gCyl(r * 0.11, r * 0.11, 0.03, 10), B.chrome); cap.rotation.z = Math.PI / 2; cap.position.x = side * (w * 0.5 + 0.072); wg.add(cap);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.31;
        const spoke = new THREE.Mesh(this._gBox(0.045, r * 0.46, r * 0.14), B.rimDark);
        spoke.position.set(side * (w * 0.5 + 0.044), Math.cos(a) * r * 0.27, Math.sin(a) * r * 0.27);
        spoke.rotation.x = a; spoke.castShadow = true; wg.add(spoke);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const bolt = new THREE.Mesh(this._gCyl(r * 0.05, r * 0.05, 0.03, 6), B.chrome);
        bolt.rotation.z = Math.PI / 2; bolt.position.set(side * (w * 0.5 + 0.062), Math.cos(a) * r * 0.28, Math.sin(a) * r * 0.28); wg.add(bolt);
      }
    }
    // Fewer, bigger staggered off-road tread blocks plus chunky shoulder lugs.
    const nT = 14;
    for (let i = 0; i < nT; i++) {
      const a = (i / nT) * Math.PI * 2;
      const tb = new THREE.Mesh(this._gBox(w * 0.84, r * 0.13, r * 0.24), B.tireTread);
      tb.position.set(i % 2 ? w * 0.06 : -w * 0.06, Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97); tb.rotation.x = a; tb.castShadow = true; wg.add(tb);
      for (const side of [-1, 1]) {
        const lug = new THREE.Mesh(this._gBox(w * 0.17, r * 0.14, r * 0.18), B.tireTread);
        lug.position.set(side * w * 0.42, Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); lug.rotation.x = a; lug.castShadow = true; wg.add(lug);
      }
    }
    // Merge the wheel by material so the extra detail stays cheap while the group still spins.
    this._compact(wg, null);
    wheels.push(wg); return wg;
  }

  // ---------------------------------------------------------------- detail kits
  _detailHumvee(g, body, turret) {
    const B = this.baseMats;
    // Hood vents, bulge, latches and brush-guard mesh.
    for (const sx of [-0.62, 0.62]) {
      for (let i = 0; i < 3; i++) this._b(g, B.dark, 0.42, 0.035, 0.085, sx, 1.57 - i * 0.006, -1.42 + i * 0.12);
      this._b(g, B.steel, 0.09, 0.05, 0.16, sx * 1.48, 1.56, -2.18);
    }
    this._b(g, body, 0.78, 0.045, 0.9, 0, 1.589, -1.68);
    for (const sx of [-0.12, 0.12]) for (let i = 0; i < 3; i++) this._b(g, B.dark, 0.1, 0.02, 0.16, sx, 1.614, -1.92 + i * 0.24);
    for (const sx of [-0.42, -0.21, 0.21, 0.42]) this._b(g, B.dark, 0.055, 0.66, 0.055, sx, 1.28, -2.5);
    this._b(g, B.dark, 1.06, 0.055, 0.055, 0, 1.58, -2.5);
    for (let i = -3; i <= 3; i++) this._b(g, B.steel, 0.62, 0.025, 0.025, 0, 0.96 + i * 0.08, -2.44);
    for (const sx of [-0.44, 0.44]) {
      this._c(g, B.dark, 0.09, 0.09, 0.1, 10, sx, 0.92, -2.48, Math.PI / 2);
      this._c(g, B.amber, 0.065, 0.065, 0.04, 10, sx, 0.92, -2.54, Math.PI / 2);
    }
    // Snorkel and air intake on the right A-pillar.
    this._c(g, B.dark, 0.065, 0.075, 1.05, 10, 1.03, 2.02, -1.14);
    this._c(g, B.dark, 0.085, 0.085, 0.16, 10, 1.03, 2.55, -1.18, Math.PI / 2);
    this._b(g, B.steel, 0.12, 0.05, 0.18, 1.03, 2.58, -1.26);
    // Ballistic side plates, window frames, doors, hinges, handles, mirrors, steps and mud flaps.
    for (const sx of [-1, 1]) {
      const x = sx * 1.14;
      for (const z of [-0.45, 0.45]) {
        this._b(g, body, 0.06, 0.5, 0.72, x, 1.55, z, 0, 0, sx * -0.06);
        this._b(g, B.dark, 0.07, 0.05, 0.74, x + sx * 0.025, 1.81, z);
        this._bolts(g, B.steel, x + sx * 0.04, 1.75, z - 0.3, 4, 0, 0, 0.2, 0.04);
        this._bolts(g, B.steel, x + sx * 0.04, 1.35, z - 0.3, 4, 0, 0, 0.2, 0.04);
      }
      this._b(g, B.dark, 0.07, 0.08, 1.62, sx * 1.08, 2.34, 0.2);
      this._b(g, B.dark, 0.07, 0.08, 1.62, sx * 1.08, 1.8, 0.2);
      this._b(g, B.dark, 0.07, 0.62, 0.06, sx * 1.08, 2.07, -0.72);
      this._b(g, B.dark, 0.07, 0.62, 0.06, sx * 1.08, 2.07, 0.24);
      this._b(g, B.glassDark, 0.035, 0.16, 0.58, sx * 1.055, 2.07, -0.24);
      for (const z of [-0.72, 0.24, 1.16]) this._b(g, B.dark, 0.035, 1.0, 0.03, sx * 1.045, 1.98, z);
      for (const y of [1.58, 2.34]) this._b(g, B.steel, 0.06, 0.1, 0.16, sx * 1.07, y, -0.66);
      this._b(g, B.steel, 0.055, 0.055, 0.2, sx * 1.075, 1.88, -0.02);
      this._b(g, B.dark, 0.06, 0.04, 0.16, sx * 1.08, 1.88, -0.02);
      this._b(g, B.dark, 0.16, 0.04, 0.04, sx * 1.17, 2.12, -1.04);
      this._b(g, B.dark, 0.05, 0.26, 0.2, sx * 1.26, 2.05, -1.04);
      this._b(g, B.glassDark, 0.035, 0.2, 0.15, sx * 1.29, 2.05, -1.04);
      this._b(g, B.steel, 0.32, 0.05, 2.15, sx * 1.14, 0.63, 0.0);
      for (let i = 0; i < 6; i++) this._b(g, B.rubber, 0.24, 0.025, 0.16, sx * 1.14, 0.665, -0.78 + i * 0.31);
      for (const z of [-0.72, 0.72]) this._b(g, B.dark, 0.08, 0.16, 0.08, sx * 1.02, 0.62, z);
      for (const wz of [-1.5, 1.45]) {
        this._b(g, B.dark, 0.1, 0.66, 1.16, sx * 0.88, 0.95, wz);
        this._b(g, B.rubber, 0.32, 0.36, 0.06, sx * 1.06, 0.78, wz + (wz < 0 ? 0.74 : -0.74));
        this._b(g, B.steel, 0.04, 0.1, 0.04, sx * 1.02, 0.72, wz + (wz < 0 ? 0.74 : -0.74));
        this._bolts(g, B.steel, sx * 1.21, 1.22, wz - 0.5, 5, 0, 0, 0.25, 0.04);
      }
      this._c(g, B.dark, 0.075, 0.075, 0.04, 10, sx * 1.075, 1.42, 1.16, 0, 0, Math.PI / 2);
      this._b(g, B.steel, 0.07, 0.24, 0.56, sx * 0.98, 2.88, 0.98);
    }
    // Rear door frame, hinges, handle, ladder, step and mud flaps.
    for (const y of [2.32, 1.84]) this._b(g, B.dark, 1.92, 0.06, 0.07, 0, y, 1.75);
    for (const sx of [-0.32, 0.32]) this._b(g, B.steel, 0.12, 0.08, 0.08, sx, 1.86, 1.78);
    for (const y of [1.55, 2.18]) this._b(g, B.steel, 0.06, 0.16, 0.06, 0.94, y, 1.76);
    this._c(g, B.steel, 0.06, 0.08, 0.06, 10, -0.7, 1.36, 1.82, Math.PI / 2);
    this._c(g, B.dark, 0.035, 0.035, 0.46, 8, 0.86, 1.5, 1.92);
    for (const y of [1.42, 1.58]) this._b(g, B.steel, 0.34, 0.035, 0.035, 0.72, y, 1.92);
    this._b(g, B.steel, 0.16, 0.05, 0.28, 0, 0.55, 2.28);
    for (const sx of [-0.9, 0.9]) this._b(g, B.rubber, 0.34, 0.32, 0.06, sx, 0.72, 2.3);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this._b(g, B.tireTread, 0.07, 0.11, 0.12, Math.cos(a) * 0.4, 1.72 + Math.sin(a) * 0.4, 1.86);
    }
    // Roof rails, cargo straps, spotlight, exhaust and antenna mount.
    for (const sx of [-0.95, 0.95]) {
      this._b(g, B.steel, 0.07, 0.09, 2.72, sx, 2.54, 0.36);
      this._bolts(g, B.steel, sx, 2.6, -0.72, 6, 0, 0, 0.42, 0.035);
    }
    for (const z of [0.72, 1.02]) this._b(g, B.dark, 1.86, 0.045, 0.06, 0, 2.98, z);
    for (const sx of [-0.42, 0.42]) this._b(g, B.dark, 0.06, 0.045, 1.8, sx, 2.98, 1.06);
    this._c(g, B.dark, 0.11, 0.13, 0.2, 12, -0.78, 2.5, -0.94, Math.PI / 2);
    this._c(g, B.light, 0.085, 0.085, 0.045, 12, -0.78, 2.5, -1.05, Math.PI / 2);
    this._sprite(g, this.glowWarm, -0.78, 2.5, -1.16, 1.0, 0.7);
    this._c(g, B.exhaust, 0.055, 0.065, 0.9, 8, -0.94, 0.7, 1.35, Math.PI / 2);
    this._c(g, B.exhaust, 0.075, 0.075, 0.12, 10, -0.94, 0.7, 1.82, Math.PI / 2);
    this._b(g, B.dark, 0.16, 0.12, 0.16, -0.86, 2.7, 1.35);
    // Turret shield bolts, ammo can and gunner sight hood.
    this._bolts(turret, B.steel, -0.56, 0.92, -0.25, 5, 0.028, 0, 0, 0.045);
    this._b(turret, B.oliveDark, 0.34, 0.26, 0.22, 0.48, 0.38, 0.1);
    this._b(turret, B.accentYellow, 0.35, 0.05, 0.23, 0.48, 0.52, 0.1);
    this._b(turret, B.dark, 0.26, 0.05, 0.16, 0.26, 0.94, -0.26);
    this._b(turret, B.steel, 0.2, 0.1, 0.05, 0, 0.84, -0.32);
  }

  _detailTechnical(g, body, turret) {
    const B = this.baseMats;
    // Hood scoop, vents, latches, brush guard, winch, skid plate and fog lights.
    this._b(g, body, 0.92, 0.05, 0.62, 0, 1.565, -1.55);
    for (const sx of [-0.25, 0.25]) for (let i = 0; i < 3; i++) this._b(g, B.dark, 0.14, 0.025, 0.08, sx, 1.6, -1.72 + i * 0.16);
    for (const sx of [-0.82, 0.82]) {
      this._b(g, B.steel, 0.08, 0.05, 0.14, sx, 1.5, -1.82);
      this._b(g, B.steel, 0.08, 0.05, 0.14, sx, 1.48, -1.3);
    }
    for (const sx of [-0.34, -0.11, 0.11, 0.34]) this._b(g, B.dark, 0.045, 0.58, 0.045, sx, 1.12, -2.5);
    this._b(g, B.dark, 0.86, 0.045, 0.045, 0, 1.4, -2.5);
    for (let i = -2; i <= 2; i++) this._b(g, B.steel, 0.5, 0.025, 0.025, 0, 0.95 + i * 0.09, -2.38);
    this._b(g, B.steel, 1.1, 0.04, 0.9, 0, 0.5, -2.65, 0.25);
    for (const sx of [-0.48, 0.48]) {
      this._c(g, B.dark, 0.085, 0.085, 0.1, 10, sx, 0.9, -2.44, Math.PI / 2);
      this._c(g, B.amber, 0.06, 0.06, 0.04, 10, sx, 0.9, -2.5, Math.PI / 2);
    }
    // Steps, flares, door detail, mirrors, decals and mud flaps.
    for (const sx of [-1, 1]) {
      const x = sx * 1.0;
      this._b(g, B.steel, 0.3, 0.05, 1.75, x + sx * 0.06, 0.58, -0.42);
      for (let i = 0; i < 5; i++) this._b(g, B.rubber, 0.22, 0.025, 0.15, x + sx * 0.06, 0.615, -1.06 + i * 0.32);
      for (const z of [-1.0, 0.1]) this._b(g, B.dark, 0.08, 0.14, 0.08, x - sx * 0.05, 0.58, z);
      for (const wz of [-1.42, 1.36]) {
        this._b(g, B.dark, 0.1, 0.62, 1.06, sx * 0.82, 0.85, wz);
        this._b(g, body, 0.1, 0.1, 1.24, sx * 1.04, 1.18, wz, 0, 0, sx * -0.1);
        this._bolts(g, B.steel, sx * 1.09, 1.22, wz - 0.46, 5, 0, 0, 0.23, 0.04);
        this._b(g, B.rubber, 0.3, 0.32, 0.06, sx * 0.98, 0.68, wz + (wz < 0 ? 0.66 : -0.66));
      }
      for (const z of [-1.38, -0.46]) this._b(g, B.dark, 0.035, 0.72, 0.03, sx * 0.945, 1.68, z);
      this._b(g, B.steel, 0.05, 0.05, 0.18, sx * 0.96, 1.56, -0.62);
      for (const y of [1.44, 1.9]) this._b(g, B.steel, 0.06, 0.09, 0.13, sx * 0.96, y, -1.3);
      this._b(g, body, 0.16, 0.035, 1.1, sx * 0.95, 2.0, -0.92);
      this._b(g, B.dark, 0.14, 0.03, 0.04, sx * 1.12, 1.92, -1.62);
      this._b(g, B.dark, 0.05, 0.22, 0.17, sx * 1.19, 1.84, -1.62);
      this._b(g, B.glassDark, 0.035, 0.16, 0.12, sx * 1.215, 1.84, -1.62);
      this._decal(g, this.decalSRT, 0.56, 0.2, sx * 0.955, 1.62, -0.92, 0, sx * Math.PI / 2, 0);
    }
    // Bed rails, tie-downs, cargo straps, tailgate chains and rear step.
    for (const sx of [-0.86, 0.86]) {
      this._b(g, B.steel, 0.07, 0.08, 2.2, sx, 1.7, 1.04);
      this._bolts(g, B.steel, sx, 1.74, 0.1, 6, 0, 0, 0.36, 0.035);
      this._c(g, B.dark, 0.035, 0.035, 0.42, 8, sx, 1.55, 2.08);
    }
    for (const z of [0.55, 1.05, 1.55]) this._b(g, B.dark, 1.7, 0.04, 0.055, 0, 1.72, z);
    for (const sx of [-0.42, 0.42]) this._b(g, B.dark, 0.055, 0.04, 1.1, sx, 1.72, 1.05);
    this._b(g, B.steel, 1.2, 0.05, 0.26, 0, 0.5, 2.32);
    for (const sx of [-0.55, 0.55]) this._b(g, B.rubber, 0.3, 0.28, 0.06, sx * 1.25, 0.66, 2.12);
    // Roll-bar braces, roof rack rails, spotlight, antennas and exhaust.
    for (const sx of [-0.82, 0.82]) this._b(g, B.dark, 0.06, 0.06, 1.2, sx, 2.48, -0.5, 0.38);
    this._b(g, B.dark, 1.64, 0.06, 0.06, 0, 2.62, 0.02);
    this._c(g, B.dark, 0.1, 0.12, 0.2, 10, 0, 2.24, -1.7, Math.PI / 2);
    this._c(g, B.light, 0.08, 0.08, 0.04, 10, 0, 2.24, -1.81, Math.PI / 2);
    this._b(g, B.dark, 0.16, 0.12, 0.16, 0.84, 2.5, 1.2);
    this._c(g, B.exhaust, 0.055, 0.065, 1.8, 8, -0.86, 0.5, 0.7, Math.PI / 2);
    // Turret shield braces, ammo box and sight hood.
    this._b(turret, B.dark, 0.06, 0.5, 0.06, -0.42, 0.72, -0.12, 0, 0, -0.25);
    this._b(turret, B.dark, 0.06, 0.5, 0.06, 0.42, 0.72, -0.12, 0, 0, 0.25);
    this._b(turret, B.oliveDark, 0.34, 0.22, 0.24, -0.4, 0.42, 0.08);
    this._b(turret, B.accentYellow, 0.35, 0.05, 0.25, -0.4, 0.54, 0.08);
    this._b(turret, B.dark, 0.24, 0.05, 0.14, 0.26, 1.02, -0.2);
  }

  _detailApc(g, body, turret) {
    const B = this.baseMats;
    // Sloped glacis applique, bow rail, tow shackles, headlight cages and nose bolts.
    this._b(g, body, 2.1, 0.08, 1.05, 0, 1.62, -3.06, 0.42);
    this._b(g, B.accentYellow, 1.6, 0.06, 0.07, 0, 1.7, -3.4, 0.42);
    this._b(g, B.steel, 2.3, 0.07, 0.2, 0, 1.12, -3.8, 0.42);
    for (const sx of [-0.55, 0.55]) {
      this._c(g, B.steel, 0.07, 0.07, 0.18, 10, sx, 0.86, -3.72, Math.PI / 2);
      this._b(g, B.steel, 0.3, 0.06, 0.06, sx, 0.86, -3.82);
    }
    for (const sx of [-0.86, 0.86]) {
      for (const dx of [-0.18, 0.18]) this._b(g, B.steel, 0.035, 0.34, 0.035, sx + dx, 1.36, -3.92);
      this._b(g, B.steel, 0.38, 0.035, 0.035, sx, 1.53, -3.92);
      for (const dz of [-0.12, 0.12]) this._b(g, B.steel, 0.38, 0.035, 0.035, sx, 1.36, -3.92 + dz);
    }
    this._bolts(g, B.steel, -1.0, 1.52, -3.6, 10, 0.22, 0, 0, 0.045);
    // Spaced side armor, firing ports, stowage, mud flaps, grab rails and wheels.
    for (const sx of [-1, 1]) {
      const x = sx * 1.47;
      for (const z of [-2.7, -1.95, -0.35, 0.4, 1.1, 1.9, 2.7]) {
        this._b(g, body, 0.08, 0.42, 0.62, x, 1.42, z, 0, 0, sx * -0.05);
        this._bolts(g, B.steel, x + sx * 0.05, 1.59, z - 0.24, 3, 0, 0, 0.24, 0.04);
        this._bolts(g, B.steel, x + sx * 0.05, 1.25, z - 0.24, 3, 0, 0, 0.24, 0.04);
      }
      for (const wz of [-1.9, -0.3, 1.3]) {
        this._b(g, B.dark, 0.1, 0.28, 0.5, sx * 1.34, 1.86, wz);
        this._b(g, B.glassDark, 0.045, 0.16, 0.36, sx * 1.39, 1.86, wz);
        this._b(g, body, 0.14, 0.08, 0.56, sx * 1.37, 2.04, wz, 0, 0, sx * -0.18);
      }
      for (const wz of [-2.65, 2.55]) {
        this._b(g, B.oliveDark, 0.16, 0.42, 0.82, sx * 1.5, 1.56, wz);
        this._b(g, B.steel, 0.18, 0.05, 0.84, sx * 1.5, 1.78, wz);
        this._b(g, B.accentOrange, 0.03, 0.08, 0.7, sx * 1.59, 1.56, wz);
        this._b(g, B.steel, 0.06, 0.14, 0.1, sx * 1.59, 1.56, wz);
      }
      for (const wz of [-2.25, -1.1, 1.1, 2.25]) {
        this._b(g, B.rubber, 0.34, 0.34, 0.06, sx * 1.42, 0.78, wz + (wz < 0 ? -0.5 : 0.5));
        this._b(g, B.steel, 0.05, 0.12, 0.05, sx * 1.44, 0.74, wz + (wz < 0 ? -0.5 : 0.5));
      }
      this._c(g, B.steel, 0.035, 0.035, 2.1, 8, sx * 1.16, 2.06, 0.4, Math.PI / 2);
      for (const wz of [-0.6, 0.4, 1.4]) this._b(g, B.steel, 0.06, 0.12, 0.06, sx * 1.16, 2.0, wz);
    }
    // Rear ramp frame, hinges, vision block and ladder.
    for (const y of [1.96, 1.1]) this._b(g, B.dark, 1.9, 0.08, 0.08, 0, y, 3.66);
    for (const sx of [-0.85, 0.85]) this._b(g, B.steel, 0.12, 0.2, 0.08, sx, 1.56, 3.7);
    this._b(g, B.glassDark, 0.5, 0.16, 0.05, 0, 2.04, 3.62);
    this._b(g, body, 0.7, 0.06, 0.2, 0, 2.16, 3.6, 0.2);
    for (const y of [1.35, 1.6, 1.85]) this._b(g, B.steel, 0.56, 0.04, 0.04, -1.0, y, 3.76);
    for (const z of [3.64, 3.76]) this._b(g, B.steel, 0.04, 0.62, 0.04, -1.26, 1.56, z);
    // Roof hatches, stowage rails and antennas.
    for (const sx of [-1.25, 1.25]) {
      this._b(g, B.steel, 0.14, 0.06, 0.3, sx, 2.06, 2.72);
      for (const dz of [-0.2, 0.2]) this._b(g, B.steel, 0.08, 0.12, 0.08, sx + 0.3, 2.0, 2.35 + dz);
    }
    for (const sx of [-1.0, 1.0]) {
      this._b(g, B.dark, 0.05, 0.05, 1.3, sx, 2.19, 2.5);
      this._c(g, B.steel, 0.018, 0.018, 2.1, 6, sx, 3.0, 2.0);
      this._b(g, B.accentOrange, 0.06, 0.07, 0.06, sx, 4.02, 2.0);
    }
    // Turret roof ribs, lifting hooks and extra smoke canisters.
    this._b(turret, B.oliveDark, 1.5, 0.08, 0.2, 0, 0.94, 0.66);
    this._bolts(turret, B.steel, -0.7, 0.97, 0.74, 8, 0.2, 0, 0, 0.045);
    for (const sx of [-0.4, 0, 0.4]) this._b(turret, body, 0.08, 0.06, 1.35, sx, 0.95, 0.02);
    for (const sx of [-1, 1]) {
      for (const dz of [-0.2, 0.15]) {
        this._c(turret, B.dark, 0.065, 0.065, 0.3, 8, sx * 0.98, 0.78, 0.1 + dz, 0.55, 0, sx > 0 ? -0.4 : 0.4);
        this._c(turret, B.accentYellow, 0.07, 0.07, 0.05, 8, sx * 0.94, 0.88, 0.04 + dz, 0.55, 0, sx > 0 ? -0.4 : 0.4);
      }
    }
    this._b(turret, B.steel, 0.3, 0.22, 0.36, 0.55, 0.8, 0.66);
    this._b(turret, B.accentYellow, 0.31, 0.05, 0.37, 0.55, 0.93, 0.66);
  }

  _detailTank(g, body, turret) {
    const B = this.baseMats;
    // Track guide horns, ERA side blocks, stowage boxes, tow hooks and mud guards.
    for (const sx of [-1, 1]) {
      const tx = sx * 1.58;
      for (let i = 0; i < 11; i++) {
        const wz = -3.1 + i * 0.62;
        for (const sy of [1.34, 0.02]) this._b(g, B.steel, 0.16, 0.08, 0.16, tx + sx * 0.02, sy, wz);
      }
      for (let i = 0; i < 7; i++) {
        const wz = -2.85 + i * 0.95;
        this._b(g, body, 0.2, 0.34, 0.62, sx * 1.94, 1.44, wz, 0, 0, sx * -0.04);
        this._bolts(g, B.steel, sx * 2.045, 1.54, wz - 0.22, 3, 0, 0, 0.22, 0.045);
        this._b(g, B.dark, 0.22, 0.05, 0.64, sx * 1.94, 1.3, wz);
      }
      this._b(g, B.oliveDark, 0.18, 0.3, 0.9, sx * 1.88, 1.72, 2.2);
      this._b(g, B.steel, 0.2, 0.05, 0.92, sx * 1.88, 1.89, 2.2);
      for (const wz of [-1.8, -0.6, 0.6, 1.8]) this._b(g, B.steel, 0.08, 0.1, 0.16, sx * 1.96, 1.66, wz);
      this._b(g, B.rubber, 0.72, 0.3, 0.06, sx * 1.58, 1.08, -3.58);
      this._b(g, B.rubber, 0.72, 0.3, 0.06, sx * 1.58, 1.08, 3.58);
    }
    // Glacis applique, driver periscopes, bow MG, tow shackles.
    this._b(g, body, 2.7, 0.08, 1.15, 0, 1.54, -3.02, 0.42);
    this._bolts(g, B.steel, -1.15, 1.56, -3.55, 10, 0.25, 0.1, 0, 0.045);
    for (const sx of [-0.3, 0, 0.3]) this._b(g, B.glassDark, 0.2, 0.08, 0.1, sx, 1.78, -2.86);
    this._b(g, B.dark, 0.22, 0.22, 0.24, 0.72, 1.74, -2.8);
    this._c(g, B.gunDark, 0.035, 0.04, 0.8, 8, 0.72, 1.74, -3.3, Math.PI / 2);
    for (const sx of [-0.62, 0.62]) {
      this._c(g, B.steel, 0.08, 0.08, 0.2, 10, sx, 0.96, -3.68, Math.PI / 2);
      this._b(g, B.steel, 0.34, 0.07, 0.07, sx, 0.96, -3.8);
    }
    // Engine deck grilles, exhaust guards, fuel drum straps and roof handles.
    for (let i = 0; i < 8; i++) this._b(g, B.dark, 2.0, 0.03, 0.08, 0, 1.84, 1.95 + i * 0.16);
    for (const sx of [-0.75, 0.75]) {
      for (const dz of [-0.2, 0.2]) this._b(g, B.dark, 0.06, 0.56, 0.04, sx + dz, 2.2, 3.3);
      this._b(g, B.steel, 0.4, 0.05, 0.05, sx, 2.48, 3.3);
    }
    for (const sx of [-1.05, 1.05]) this._b(g, B.steel, 0.6, 0.1, 0.16, sx, 1.62, 3.55);
    for (const sx of [-0.9, 0.9]) {
      this._c(g, B.steel, 0.03, 0.03, 1.2, 8, sx, 1.96, 1.2, Math.PI / 2);
      this._b(g, B.steel, 0.07, 0.12, 0.07, sx, 1.9, 0.7);
      this._b(g, B.steel, 0.07, 0.12, 0.07, sx, 1.9, 1.7);
    }
    // Turret mantlet cover, coax MG, cupola vision blocks, roof ribs, side blocks and bustle rack.
    this._b(turret, B.oliveDark, 0.62, 0.4, 0.5, 0, 0.5, -1.08);
    this._c(turret, B.gunDark, 0.035, 0.04, 0.7, 8, 0.32, 0.6, -1.6, Math.PI / 2);
    for (const dx of [-0.2, 0.2]) this._c(turret, B.glassDark, 0.06, 0.06, 0.09, 10, 0.42 + dx, 0.95, 0.33, 0, 0, Math.PI / 2);
    for (const sx of [-0.7, 0, 0.7]) this._b(turret, body, 0.1, 0.06, 1.3, sx, 0.78, 0.22);
    this._bolts(turret, B.steel, -0.86, 0.78, -0.72, 6, 0.34, 0, 0, 0.045);
    for (const sx of [-1, 1]) {
      for (const dz of [-0.15, 0.65]) {
        this._b(turret, body, 0.1, 0.34, 0.62, sx * 1.26, 0.56, dz);
        this._bolts(turret, B.steel, sx * 1.32, 0.66, dz - 0.2, 3, 0, 0, 0.2, 0.04);
      }
      for (const dz of [-0.5, 0.9]) this._c(turret, B.steel, 0.05, 0.05, 0.1, 8, sx * 1.2, 0.4, dz, 0, 0, Math.PI / 2);
    }
    for (const sz of [-1, 1]) this._c(turret, B.steel, 0.025, 0.025, 1.7, 8, 0, 0.62, 1.55 + sz * 0.3, 0, 0, Math.PI / 2);
    for (const sx of [-0.82, -0.4, 0, 0.4, 0.82]) this._b(turret, B.steel, 0.04, 0.24, 0.04, sx, 0.52, 1.84);
    this._b(turret, B.canvas, 0.5, 0.24, 0.38, 0.48, 0.58, 1.55);
    this._b(turret, B.steel, 0.32, 0.04, 0.04, -0.5, 1.2, -0.32);
    for (const dx of [-0.14, 0.14]) this._b(turret, B.steel, 0.04, 0.2, 0.04, -0.5 + dx, 1.1, -0.32);
    this._b(turret, B.steel, 0.12, 0.08, 0.22, 0.42, 1.06, 0.78);
    this._b(turret, B.dark, 0.24, 0.05, 0.24, -0.5, 1.06, 0.6);
  }

  // ---------------------------------------------------------------- model builders
  _buildHumvee(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    // chassis + belly armor
    this._b(g, B.dark, 2.18, 0.22, 4.62, 0, 0.62, 0);
    this._b(g, B.steel, 1.9, 0.12, 3.9, 0, 0.5, 0);
    // lower body + hood
    this._b(g, body, 2.26, 0.6, 4.62, 0, 0.98, 0);
    this._b(g, B.dark, 2.3, 0.14, 4.7, 0, 0.72, 0);
    this._b(g, body, 2.12, 0.42, 1.42, 0, 1.34, -1.72, -0.05);
    this._b(g, body, 1.35, 0.1, 1.1, 0, 1.57, -1.68);
    this._b(g, B.oliveDark, 0.9, 0.06, 0.7, 0, 1.63, -1.68);
    for (const sx of [-0.28, 0, 0.28]) this._b(g, B.dark, 0.12, 0.04, 0.55, sx, 1.67, -1.68);
    // front grille, bumper, winch, tow hooks
    this._b(g, B.dark, 1.62, 0.46, 0.1, 0, 1.22, -2.36);
    for (let i = -3; i <= 3; i++) this._b(g, B.steel, 0.07, 0.36, 0.06, i * 0.2, 1.22, -2.42);
    this._cap(g, B.steel, 0.14, 1.9, 0, 0.8, -2.44, 0, 0, Math.PI / 2);
    this._b(g, B.dark, 2.1, 0.14, 0.36, 0, 0.64, -2.42);
    for (const sx of [-0.72, 0.72]) {
      this._c(g, B.accentOrange, 0.07, 0.07, 0.16, 8, sx, 0.72, -2.62, Math.PI / 2);
      this._c(g, B.steel, 0.1, 0.1, 0.12, 10, sx, 0.86, -2.6, Math.PI / 2);
    }
    this._c(g, B.steel, 0.13, 0.13, 0.5, 10, 0, 0.98, -2.5, 0, 0, Math.PI / 2);
    // bumper hazard stripes, plate, tow cable
    for (let i = -4; i <= 4; i++) this._b(g, i % 2 === 0 ? B.accentYellow : B.dark, 0.2, 0.1, 0.04, i * 0.22, 0.64, -2.61);
    this._b(g, B.white, 0.44, 0.16, 0.04, 0, 0.9, -2.63);
    this._b(g, B.dark, 0.3, 0.05, 0.05, 0, 0.9, -2.65);
    this._c(g, B.steel, 0.025, 0.025, 1.5, 6, 0, 0.56, -2.58, 0, 0, Math.PI / 2);
    // headlights + guards + signals
    for (const sx of [-0.78, 0.78]) {
      this._c(g, B.dark, 0.2, 0.2, 0.1, 12, sx, 1.32, -2.38, Math.PI / 2);
      this._c(g, B.light, 0.155, 0.155, 0.06, 12, sx, 1.32, -2.44, Math.PI / 2);
      this._b(g, B.steel, 0.04, 0.36, 0.04, sx - 0.16, 1.32, -2.47);
      this._b(g, B.steel, 0.04, 0.36, 0.04, sx + 0.16, 1.32, -2.47);
      this._b(g, B.steel, 0.36, 0.04, 0.04, sx, 1.48, -2.47);
      this._b(g, B.amber, 0.12, 0.08, 0.05, sx * 1.18, 1.18, -2.4);
      this._sprite(g, this.glowWarm, sx, 1.32, -2.58, 1.45, 1.0);
    }
    // fenders, running boards, side armor
    for (const sx of [-1.08, 1.08]) {
      for (const wz of [-1.5, 1.45]) {
        this._arch(g, body, sx, 0.56, wz, 0.72, 0.4, 0.13, 11);
        this._b(g, B.dark, 0.38, 0.1, 1.56, sx, 1.29, wz);
        this._b(g, B.rubber, 0.3, 0.34, 0.08, sx, 0.86, wz + 0.74);
      }
      this._b(g, B.steel, 0.1, 0.14, 2.5, sx * 1.06, 0.74, 0.02);
      this._b(g, B.accentOrange, 0.04, 0.08, 2.2, sx * 1.12, 0.74, 0.02);
      this._b(g, B.dark, 0.06, 0.34, 1.1, sx * 1.14, 1.24, 0.0);
      this._b(g, B.accentYellow, 0.04, 0.08, 0.8, sx * 1.18, 1.24, 0.0);
      // side unit number + rear door jerry can
      this._decal(g, this.decal13, 0.8, 0.4, sx * 1.075, 1.52, 0.95, 0, sx * Math.PI / 2, 0);
      this._b(g, B.oliveDark, 0.18, 0.36, 0.14, sx * 0.82, 1.55, 1.82);
      this._b(g, B.accentOrange, 0.19, 0.06, 0.15, sx * 0.82, 1.7, 1.82);
      this._b(g, B.dark, 0.06, 0.12, 0.1, sx * 0.82, 1.74, 1.82);
    }
    // hood marking + windshield wipers
    this._decal(g, this.decalSRT, 0.5, 0.22, 0, 1.695, -2.1, -Math.PI / 2, 0, 0);
    for (const sx of [-0.36, 0.36]) this._b(g, B.dark, 0.035, 0.4, 0.03, sx, 1.98, -1.05, -0.3, 0, sx < 0 ? 0.32 : -0.32);
    // cabin + roof
    this._b(g, body, 2.12, 0.62, 2.66, 0, 1.5, 0.28);
    this._b(g, body, 2.06, 0.82, 2.52, 0, 2.02, 0.36);
    this._b(g, body, 2.14, 0.16, 2.74, 0, 2.46, 0.36);
    this._b(g, B.dark, 2.18, 0.08, 2.8, 0, 2.36, 0.36);
    // windshield + frame
    this._b(g, B.glass, 1.84, 0.62, 0.06, 0, 2.02, -1.0, -0.3);
    this._b(g, B.dark, 1.96, 0.08, 0.1, 0, 2.34, -1.12, -0.3);
    this._b(g, B.dark, 1.96, 0.08, 0.1, 0, 1.7, -0.88, -0.3);
    for (const sx of [-0.94, 0.94]) this._b(g, B.dark, 0.08, 0.72, 0.1, sx, 2.02, -1.0, -0.3);
    this._b(g, B.dark, 0.07, 0.68, 0.08, 0, 2.02, -1.0, -0.3);
    // side windows, doors, mirrors
    for (const sx of [-1.035, 1.035]) {
      this._b(g, B.glass, 0.05, 0.5, 0.78, sx, 2.06, -0.26);
      this._b(g, B.glass, 0.05, 0.5, 0.74, sx, 2.06, 0.68);
      this._b(g, B.dark, 0.07, 0.06, 1.7, sx, 2.32, 0.2);
      this._b(g, B.dark, 0.07, 0.06, 1.7, sx, 1.8, 0.2);
      this._b(g, B.dark, 0.07, 0.56, 0.07, sx, 2.06, 0.2);
      this._b(g, B.dark, 0.07, 0.56, 0.07, sx, 2.06, -0.7);
      this._b(g, B.dark, 0.07, 0.56, 0.07, sx, 2.06, 1.1);
      this._b(g, B.steel, 0.06, 0.12, 0.22, sx * 1.04, 1.86, 0.16);
      this._b(g, B.accentOrange, 0.05, 0.1, 0.22, sx * 1.04, 1.86, 0.16);
      this._b(g, B.dark, 0.1, 0.14, 0.18, sx * 1.1, 2.0, -1.04);
      this._b(g, B.glassDark, 0.08, 0.24, 0.16, sx * 1.18, 2.02, -1.06);
      this._b(g, B.steel, 0.04, 0.42, 0.08, sx * 1.07, 1.62, -0.26);
    }
    // rear cabin + door + spare tire
    this._b(g, body, 2.06, 1.08, 0.12, 0, 1.74, 1.68);
    this._b(g, B.glass, 1.5, 0.46, 0.06, 0, 2.06, 1.72);
    this._b(g, B.dark, 1.62, 0.06, 0.08, 0, 2.3, 1.74);
    this._b(g, B.steel, 0.08, 0.3, 0.08, 0.72, 1.86, 1.76);
    this._c(g, B.tire, 0.42, 0.42, 0.22, 14, 0, 1.72, 1.86, Math.PI / 2);
    this._c(g, B.rim, 0.24, 0.24, 0.24, 12, 0, 1.72, 1.86, Math.PI / 2);
    this._c(g, B.rimDark, 0.1, 0.1, 0.26, 10, 0, 1.72, 1.86, Math.PI / 2);
    // rear bumper + lights
    this._cap(g, B.dark, 0.13, 1.9, 0, 0.76, 2.42, 0, 0, Math.PI / 2);
    this._b(g, B.steel, 2.0, 0.1, 0.12, 0, 0.62, 2.46);
    for (const sx of [-0.84, 0.84]) {
      this._b(g, B.tail, 0.24, 0.18, 0.06, sx, 1.24, 2.34);
      this._b(g, B.amber, 0.12, 0.1, 0.06, sx * 1.22, 1.24, 2.34);
      this._sprite(g, this.glowRed, sx, 1.24, 2.48, 0.75, 0.55);
    }
    // roof rack + cargo + light bar
    this._b(g, B.dark, 1.86, 0.08, 2.5, 0, 2.58, 0.36);
    for (const sx of [-0.9, 0.9]) {
      this._b(g, B.steel, 0.06, 0.16, 2.5, sx, 2.66, 0.36);
      for (const wz of [-0.8, 0, 0.8, 1.55]) this._b(g, B.steel, 0.08, 0.18, 0.08, sx, 2.62, wz);
    }
    this._b(g, B.crate, 0.72, 0.3, 0.62, -0.42, 2.82, 1.05);
    this._b(g, B.accentOrange, 0.74, 0.06, 0.64, -0.42, 2.95, 1.05);
    this._b(g, B.canvas, 0.62, 0.26, 0.72, 0.42, 2.8, 0.95);
    this._b(g, B.accentYellow, 0.64, 0.05, 0.74, 0.42, 2.92, 0.95);
    this._b(g, B.oliveDark, 0.46, 0.3, 0.42, 0.42, 2.8, 0.1);
    this._b(g, B.dark, 1.3, 0.12, 0.16, 0, 2.62, -0.92);
    for (const sx of [-0.45, 0, 0.45]) {
      this._b(g, B.light, 0.22, 0.1, 0.06, sx, 2.62, -1.01);
      this._sprite(g, this.glowWarm, sx, 2.62, -1.12, 0.8, 0.55);
    }
    this._c(g, B.dark, 0.09, 0.11, 0.18, 10, 0.62, 2.7, -0.55, Math.PI / 2);
    this._c(g, B.light, 0.075, 0.075, 0.04, 10, 0.62, 2.7, -0.65, Math.PI / 2);
    this._c(g, B.dark, 0.015, 0.015, 2.0, 5, -0.86, 3.2, 1.35);
    this._b(g, B.accentOrange, 0.06, 0.08, 0.06, -0.86, 4.2, 1.35);
    // roof marker lights + flag
    for (const sx of [-0.6, 0, 0.6]) this._b(g, B.amber, 0.12, 0.05, 0.08, sx, 2.56, -1.02);
    this._b(g, B.accentBlue, 0.02, 0.28, 0.42, -0.86, 3.95, 1.56);
    this._b(g, B.accentOrange, 0.022, 0.1, 0.42, -0.86, 3.88, 1.56);
    // wheels
    for (const sx of [-1.1, 1.1]) for (const wz of [-1.5, 1.45]) this._wheel(g, wheels, B.tire, B.hub, sx, 0.56, wz, 0.56, 0.42);
    // turret
    const turret = new THREE.Group(); turret.position.set(0, 2.5, 0.15); g.add(turret);
    this._c(turret, B.steel, 0.5, 0.56, 0.16, 14, 0, 0.08, 0);
    this._c(turret, B.dark, 0.42, 0.46, 0.12, 12, 0, 0.2, 0);
    this._b(turret, B.oliveDark, 0.4, 0.34, 0.46, 0, 0.36, 0.08);
    this._b(turret, body, 1.24, 0.52, 0.08, 0, 0.64, -0.24, 0.1);
    this._b(turret, B.steel, 1.3, 0.08, 0.12, 0, 0.92, -0.26, 0.1);
    this._b(turret, B.accentYellow, 0.7, 0.08, 0.04, 0, 0.66, -0.29, 0.1);
    this._b(turret, B.gun, 0.24, 0.26, 1.18, 0, 0.7, -0.5);
    this._b(turret, B.gunDark, 0.18, 0.18, 0.5, 0, 0.7, -1.05);
    this._c(turret, B.gun, 0.06, 0.07, 1.95, 10, 0, 0.7, -1.7, Math.PI / 2);
    this._c(turret, B.gunDark, 0.1, 0.1, 0.3, 10, 0, 0.7, -2.55, Math.PI / 2);
    for (const sx of [-0.12, 0.12]) this._c(turret, B.gunDark, 0.04, 0.04, 0.22, 8, sx, 0.7, -2.68, Math.PI / 2);
    this._b(turret, B.oliveDark, 0.36, 0.32, 0.38, -0.36, 0.58, -0.08);
    this._b(turret, B.accentYellow, 0.38, 0.06, 0.4, -0.36, 0.76, -0.08);
    this._b(turret, B.dark, 0.36, 0.08, 0.08, 0, 0.7, 0.28);
    for (const sx of [-0.13, 0.13]) this._b(turret, B.dark, 0.06, 0.22, 0.06, sx, 0.6, 0.28);
    this._b(turret, B.dark, 0.16, 0.12, 0.2, 0.26, 0.88, -0.1);
    this._b(turret, B.cyanLight, 0.1, 0.07, 0.04, 0.26, 0.9, -0.21);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.7, -2.7); turret.add(muzzle);
    this._detailHumvee(g, body, turret);
    return { group: g, turret, muzzle, wheels };
  }

  _buildTechnical(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    // chassis + lower body + hood
    this._b(g, B.dark, 1.84, 0.22, 4.5, 0, 0.56, 0);
    this._b(g, B.steel, 1.6, 0.12, 3.8, 0, 0.46, 0);
    this._b(g, body, 1.94, 0.52, 4.5, 0, 0.9, 0);
    this._b(g, B.dark, 1.98, 0.14, 4.56, 0, 0.66, 0);
    this._b(g, body, 1.84, 0.4, 1.36, 0, 1.28, -1.55, -0.04);
    this._b(g, body, 1.1, 0.1, 1.05, 0, 1.5, -1.52);
    this._b(g, B.dark, 0.7, 0.05, 0.6, 0, 1.56, -1.52);
    for (const sx of [-0.2, 0, 0.2]) this._b(g, B.steel, 0.08, 0.04, 0.5, sx, 1.59, -1.52);
    // grille, bumper, bull bar
    this._b(g, B.dark, 1.42, 0.34, 0.1, 0, 1.18, -2.24);
    for (let i = -2; i <= 2; i++) this._b(g, B.chrome, 0.08, 0.26, 0.06, i * 0.24, 1.18, -2.3);
    this._cap(g, B.steel, 0.12, 1.7, 0, 0.7, -2.32, 0, 0, Math.PI / 2);
    this._b(g, B.dark, 1.8, 0.12, 0.3, 0, 0.56, -2.3);
    for (const sx of [-0.62, 0.62]) {
      this._b(g, B.dark, 0.08, 0.56, 0.08, sx, 1.12, -2.46);
      this._b(g, B.accentOrange, 0.06, 0.1, 0.1, sx, 0.7, -2.48);
    }
    this._b(g, B.dark, 1.36, 0.08, 0.08, 0, 1.38, -2.46);
    this._b(g, B.dark, 1.36, 0.08, 0.08, 0, 0.96, -2.46);
    // bumper hazard stripes, plate, winch
    for (let i = -3; i <= 3; i++) this._b(g, i % 2 === 0 ? B.accentYellow : B.dark, 0.22, 0.09, 0.04, i * 0.24, 0.56, -2.46);
    this._b(g, B.white, 0.42, 0.15, 0.04, 0, 0.82, -2.48);
    this._b(g, B.dark, 0.28, 0.05, 0.05, 0, 0.82, -2.5);
    this._c(g, B.steel, 0.09, 0.09, 0.34, 10, 0, 0.86, -2.42, 0, 0, Math.PI / 2);
    // headlights + signals
    for (const sx of [-0.66, 0.66]) {
      this._b(g, B.dark, 0.34, 0.24, 0.08, sx, 1.16, -2.26);
      this._b(g, B.light, 0.26, 0.16, 0.06, sx, 1.16, -2.31);
      this._b(g, B.amber, 0.1, 0.08, 0.06, sx * 1.25, 1.16, -2.3);
      this._sprite(g, this.glowWarm, sx, 1.16, -2.44, 1.3, 0.9);
    }
    // fenders, steps, side stripes
    for (const sx of [-0.97, 0.97]) {
      for (const wz of [-1.42, 1.36]) {
        this._arch(g, body, sx, 0.44, wz, 0.585, 0.38, 0.12, 11);
        this._b(g, B.dark, 0.34, 0.09, 1.3, sx, 1.02, wz);
        this._b(g, B.rubber, 0.26, 0.3, 0.08, sx, 0.76, wz + 0.64);
      }
      this._b(g, B.steel, 0.1, 0.1, 1.9, sx * 0.98, 0.64, 0.0);
      this._b(g, B.accentOrange, 0.04, 0.06, 1.7, sx * 1.03, 0.64, 0.0);
    }
    // cab + roof
    this._b(g, body, 1.84, 0.86, 1.56, 0, 1.56, -0.92);
    this._b(g, body, 1.86, 0.12, 1.66, 0, 2.04, -0.9);
    this._b(g, B.dark, 1.9, 0.07, 1.7, 0, 1.96, -0.9);
    // windshield + frame
    this._b(g, B.glass, 1.58, 0.56, 0.06, 0, 1.68, -1.7, -0.25);
    this._b(g, B.dark, 1.7, 0.07, 0.1, 0, 1.98, -1.8, -0.25);
    this._b(g, B.dark, 1.7, 0.07, 0.1, 0, 1.38, -1.6, -0.25);
    for (const sx of [-0.82, 0.82]) this._b(g, B.dark, 0.07, 0.64, 0.1, sx, 1.68, -1.7, -0.25);
    // side windows, doors, mirrors
    for (const sx of [-0.925, 0.925]) {
      this._b(g, B.glass, 0.05, 0.46, 0.82, sx, 1.68, -0.92);
      this._b(g, B.dark, 0.07, 0.06, 0.9, sx, 1.94, -0.92);
      this._b(g, B.dark, 0.07, 0.06, 0.9, sx, 1.42, -0.92);
      this._b(g, B.dark, 0.07, 0.52, 0.07, sx, 1.68, -1.38);
      this._b(g, B.dark, 0.07, 0.52, 0.07, sx, 1.68, -0.46);
      this._b(g, B.steel, 0.06, 0.1, 0.2, sx * 1.01, 1.5, -0.62);
      this._b(g, B.accentOrange, 0.05, 0.08, 0.2, sx * 1.01, 1.5, -0.62);
      this._b(g, B.dark, 0.1, 0.12, 0.16, sx * 1.02, 1.72, -1.62);
      this._b(g, B.glassDark, 0.08, 0.2, 0.14, sx * 1.1, 1.74, -1.64);
      // door unit number
      this._decal(g, this.decal13, 0.5, 0.24, sx * 0.945, 1.3, -0.92, 0, sx * Math.PI / 2, 0);
    }
    // wipers + roof marker lights
    for (const sx of [-0.32, 0.32]) this._b(g, B.dark, 0.03, 0.36, 0.03, sx, 1.68, -1.73, -0.25, 0, sx < 0 ? 0.3 : -0.3);
    for (const sx of [-0.55, 0, 0.55]) this._b(g, B.amber, 0.12, 0.05, 0.08, sx, 2.12, -1.62);
    this._b(g, B.glass, 1.42, 0.42, 0.05, 0, 1.7, -0.14);
    this._b(g, B.dark, 1.54, 0.06, 0.08, 0, 1.94, -0.12);
    // bed + tailgate
    this._b(g, B.dark, 1.8, 0.2, 2.15, 0, 1.08, 1.04);
    this._b(g, B.steel, 1.7, 0.04, 2.0, 0, 1.19, 1.04);
    for (const sx of [-0.9, 0.9]) {
      this._b(g, body, 0.1, 0.46, 2.2, sx, 1.42, 1.04);
      this._b(g, B.dark, 0.12, 0.08, 2.24, sx, 1.66, 1.04);
      this._b(g, B.accentOrange, 0.04, 0.08, 1.8, sx * 1.06, 1.42, 1.04);
    }
    this._b(g, body, 1.88, 0.46, 0.1, 0, 1.42, 2.1);
    this._b(g, B.steel, 0.3, 0.1, 0.06, 0, 1.5, 2.16);
    this._decal(g, this.decalSRT, 0.72, 0.24, 0, 1.32, 2.16, 0, 0, 0);
    // bed cargo
    this._b(g, B.crate, 0.62, 0.36, 0.62, -0.42, 1.4, 1.62);
    this._b(g, B.accentYellow, 0.64, 0.06, 0.64, -0.42, 1.6, 1.62);
    this._b(g, B.oliveDark, 0.5, 0.3, 0.5, 0.42, 1.36, 1.72);
    this._b(g, B.accentOrange, 0.52, 0.05, 0.52, 0.42, 1.53, 1.72);
    // jerry cans + ammo box in the bed
    for (const z of [0.95, 1.22]) {
      this._b(g, B.oliveDark, 0.2, 0.38, 0.16, -0.62, 1.4, z);
      this._b(g, B.accentOrange, 0.21, 0.06, 0.17, -0.62, 1.56, z);
      this._b(g, B.dark, 0.06, 0.12, 0.1, -0.62, 1.6, z);
    }
    this._b(g, B.oliveDark, 0.34, 0.22, 0.24, 0.55, 1.3, 1.25);
    this._b(g, B.accentYellow, 0.35, 0.05, 0.25, 0.55, 1.42, 1.25);
    this._c(g, B.tire, 0.34, 0.34, 0.2, 14, 0.38, 1.53, 0.72, Math.PI / 2);
    this._c(g, B.rim, 0.18, 0.18, 0.22, 12, 0.38, 1.53, 0.72, Math.PI / 2);
    // roll bar + spotlights
    this._b(g, B.dark, 1.72, 0.09, 0.09, 0, 2.36, -0.26);
    for (const sx of [-0.82, 0.82]) {
      this._b(g, B.dark, 0.09, 0.74, 0.09, sx, 2.14, -0.3);
      this._b(g, B.dark, 0.09, 0.09, 0.72, sx, 2.3, -0.02, 0.35);
      this._b(g, B.accentOrange, 0.11, 0.08, 0.11, sx, 2.36, -0.3);
    }
    for (const sx of [-0.45, 0.45]) {
      this._c(g, B.dark, 0.1, 0.11, 0.16, 10, sx, 2.5, -0.3, Math.PI / 2);
      this._c(g, B.light, 0.08, 0.08, 0.04, 10, sx, 2.5, -0.39, Math.PI / 2);
      this._sprite(g, this.glowWarm, sx, 2.5, -0.5, 0.9, 0.65);
    }
    // rear bumper + lights
    this._cap(g, B.dark, 0.11, 1.7, 0, 0.68, 2.3, 0, 0, Math.PI / 2);
    this._b(g, B.steel, 1.7, 0.1, 0.12, 0, 0.56, 2.34);
    for (const sx of [-0.7, 0.7]) {
      this._b(g, B.tail, 0.24, 0.16, 0.06, sx, 1.16, 2.24);
      this._b(g, B.amber, 0.1, 0.1, 0.06, sx * 1.3, 1.16, 2.24);
      this._sprite(g, this.glowRed, sx, 1.16, 2.38, 0.7, 0.5);
    }
    this._c(g, B.dark, 0.015, 0.015, 1.7, 5, -0.86, 2.9, 1.9);
    this._b(g, B.accentOrange, 0.06, 0.08, 0.06, -0.86, 3.76, 1.9);
    // flag
    this._b(g, B.accentBlue, 0.02, 0.26, 0.4, -0.86, 3.5, 2.1);
    this._b(g, B.accentOrange, 0.022, 0.09, 0.4, -0.86, 3.43, 2.1);
    // wheels
    for (const sx of [-1.0, 1.0]) for (const wz of [-1.42, 1.36]) this._wheel(g, wheels, B.tire, B.hub, sx, 0.44, wz, 0.44, 0.34);
    // turret
    const turret = new THREE.Group(); turret.position.set(0, 1.55, 0.92); g.add(turret);
    this._c(turret, B.dark, 0.3, 0.36, 0.7, 10, 0, -0.05, 0);
    this._c(turret, B.steel, 0.18, 0.26, 0.62, 10, 0, 0.25, 0);
    this._c(turret, B.dark, 0.3, 0.34, 0.14, 10, 0, 0.52, 0);
    this._b(turret, B.dark, 0.42, 0.22, 0.42, 0, 0.58, 0);
    this._b(turret, B.tanDark, 0.96, 0.6, 0.07, 0, 0.8, -0.2, 0.08);
    this._b(turret, body, 0.3, 0.5, 0.06, -0.58, 0.78, -0.12, 0.08, 0, -0.35);
    this._b(turret, body, 0.3, 0.5, 0.06, 0.58, 0.78, -0.12, 0.08, 0, 0.35);
    this._b(turret, B.accentYellow, 0.7, 0.08, 0.04, 0, 0.82, -0.25, 0.08);
    this._b(turret, B.gun, 0.2, 0.2, 1.12, 0, 0.82, -0.44);
    this._b(turret, B.gunDark, 0.16, 0.16, 0.42, 0, 0.82, -0.98);
    this._c(turret, B.gun, 0.05, 0.06, 1.7, 10, 0, 0.82, -1.35, Math.PI / 2);
    this._c(turret, B.gunDark, 0.09, 0.09, 0.26, 10, 0, 0.82, -2.12, Math.PI / 2);
    for (const sx of [-0.1, 0.1]) this._c(turret, B.gunDark, 0.035, 0.035, 0.2, 8, sx, 0.82, -2.22, Math.PI / 2);
    this._b(turret, B.oliveDark, 0.32, 0.3, 0.34, 0.32, 0.68, -0.05);
    this._b(turret, B.accentYellow, 0.34, 0.06, 0.36, 0.32, 0.85, -0.05);
    this._b(turret, B.dark, 0.3, 0.07, 0.07, 0, 0.82, 0.24);
    for (const sx of [-0.11, 0.11]) this._b(turret, B.dark, 0.05, 0.2, 0.05, sx, 0.72, 0.24);
    this._b(turret, B.dark, 0.14, 0.1, 0.18, -0.26, 0.98, -0.1);
    this._b(turret, B.cyanLight, 0.09, 0.06, 0.04, -0.26, 1.0, -0.2);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.82, -2.28); turret.add(muzzle);
    this._detailTechnical(g, body, turret);
    return { group: g, turret, muzzle, wheels };
  }

  _buildApc(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    // chassis + lower hull
    this._b(g, B.dark, 2.58, 0.34, 7.0, 0, 0.62, 0);
    this._b(g, B.steel, 2.3, 0.16, 6.2, 0, 0.48, 0);
    this._b(g, body, 2.82, 0.74, 7.05, 0, 1.02, 0);
    this._b(g, B.dark, 2.86, 0.16, 7.12, 0, 0.72, 0);
    // upper hull + sloped nose/rear
    this._b(g, body, 2.58, 0.64, 6.3, 0, 1.62, 0.15);
    this._b(g, body, 2.5, 0.64, 1.3, 0, 1.28, -3.12, 0.42);
    this._b(g, body, 2.52, 0.52, 1.15, 0, 1.28, 3.14, -0.35);
    this._cap(g, B.dark, 0.15, 1.9, 0, 0.74, -3.56, 0, 0, Math.PI / 2);
    this._cap(g, B.dark, 0.15, 1.9, 0, 0.74, 3.56, 0, 0, Math.PI / 2);
    this._b(g, B.steel, 2.0, 0.1, 0.14, 0, 0.6, -3.62);
    this._b(g, B.steel, 2.0, 0.1, 0.14, 0, 0.6, 3.62);
    // nose armor + hazard stripe + bumper markings
    this._b(g, B.dark, 2.2, 0.12, 0.9, 0, 0.94, -3.5, 0.42);
    this._b(g, B.accentYellow, 1.5, 0.08, 0.08, 0, 1.06, -3.96, 0.42);
    for (let i = -4; i <= 4; i++) this._b(g, i % 2 === 0 ? B.accentYellow : B.dark, 0.24, 0.1, 0.05, i * 0.26, 0.74, -3.74);
    this._b(g, B.white, 0.5, 0.18, 0.05, 0, 0.98, -3.98);
    this._b(g, B.dark, 0.34, 0.06, 0.06, 0, 0.98, -4.0);
    for (const sx of [-0.72, 0.72]) this._c(g, B.accentOrange, 0.08, 0.08, 0.18, 8, sx, 0.62, -3.76, Math.PI / 2);
    this._decal(g, this.decal13, 0.7, 0.36, 0, 1.18, -3.99, 0, Math.PI, 0);
    // headlights, guards, tail lights
    for (const sx of [-0.86, 0.86]) {
      this._c(g, B.dark, 0.2, 0.2, 0.12, 12, sx, 1.36, -3.8, Math.PI / 2);
      this._c(g, B.light, 0.15, 0.15, 0.06, 12, sx, 1.36, -3.87, Math.PI / 2);
      this._b(g, B.steel, 0.04, 0.34, 0.04, sx - 0.16, 1.36, -3.9);
      this._b(g, B.steel, 0.04, 0.34, 0.04, sx + 0.16, 1.36, -3.9);
      this._b(g, B.steel, 0.36, 0.04, 0.04, sx, 1.52, -3.9);
      this._sprite(g, this.glowWarm, sx, 1.36, -4.02, 1.45, 1.0);
      this._b(g, B.tail, 0.28, 0.16, 0.06, sx, 1.3, 3.74);
      this._sprite(g, this.glowRed, sx, 1.3, 3.88, 0.75, 0.55);
    }
    // side armor, fenders, steps
    for (const sx of [-1.41, 1.41]) {
      // Skirt split into three panels between the wheel arches so it no longer cuts through the tyres.
      this._b(g, B.dark, 0.14, 0.46, 0.3, sx, 0.92, 3.08);
      this._b(g, B.dark, 0.14, 0.46, 0.92, sx, 0.92, 0);
      this._b(g, B.dark, 0.14, 0.46, 0.3, sx, 0.92, -3.08);
      this._b(g, body, 0.18, 0.3, 5.9, sx * 1.02, 1.38, 0.1);
      this._b(g, B.accentOrange, 0.05, 0.1, 4.8, sx * 1.07, 1.38, 0.1);
      for (const wz of [-2.25, -1.1, 1.1, 2.25]) {
        this._arch(g, body, sx * 1.04, 0.58, wz, 0.73, 0.42, 0.13, 11);
        this._b(g, B.dark, 0.34, 0.09, 1.12, sx * 0.98, 1.32, wz);
        this._b(g, B.rubber, 0.26, 0.3, 0.08, sx * 0.98, 0.88, wz + 0.58);
      }
      this._b(g, B.steel, 0.12, 0.12, 2.4, sx * 1.06, 0.66, 0.0);
      // side unit marking + mirror
      this._decal(g, this.decalUnit, 1.7, 0.36, sx * 1.3, 1.72, 0.2, 0, sx * Math.PI / 2, 0);
      this._b(g, B.dark, 0.08, 0.14, 0.2, sx * 1.36, 1.92, -2.95);
      this._b(g, B.glassDark, 0.06, 0.1, 0.16, sx * 1.41, 1.92, -2.95);
    }
    // vision blocks + side hatches
    for (const sx of [-1.3, 1.3]) {
      for (const wz of [-2.35, -1.55, 1.55, 2.35]) {
        this._b(g, B.dark, 0.08, 0.26, 0.46, sx, 1.78, wz);
        this._b(g, B.glass, 0.05, 0.16, 0.34, sx * 1.03, 1.78, wz);
      }
      this._b(g, B.steel, 0.08, 0.5, 0.9, sx * 1.01, 1.62, 0.0);
      this._b(g, B.dark, 0.1, 0.08, 0.3, sx * 1.04, 1.62, 0.0);
    }
    // roof hatches + stowage
    for (const sx of [-1.25, 1.25]) {
      this._c(g, B.steel, 0.42, 0.42, 0.1, 12, sx, 1.98, 2.35);
      this._c(g, B.dark, 0.34, 0.34, 0.06, 12, sx, 2.04, 2.35);
      this._b(g, B.steel, 0.14, 0.06, 0.2, sx, 2.08, 2.35);
    }
    this._b(g, B.oliveDark, 1.5, 0.28, 1.0, 0, 2.02, 2.75);
    this._b(g, B.accentOrange, 1.52, 0.06, 1.02, 0, 2.18, 2.75);
    this._b(g, B.crate, 0.7, 0.3, 0.6, -0.5, 2.09, 1.3);
    this._b(g, B.canvas, 0.62, 0.26, 0.72, 0.5, 2.07, 1.25);
    this._b(g, B.accentYellow, 0.64, 0.05, 0.74, 0.5, 2.22, 1.25);
    // driver hatch + periscopes + roof marking
    this._c(g, B.steel, 0.3, 0.3, 0.08, 12, 0, 1.98, -2.2);
    this._c(g, B.dark, 0.24, 0.24, 0.05, 12, 0, 2.03, -2.2);
    for (const sx of [-0.3, 0, 0.3]) this._b(g, B.glassDark, 0.18, 0.08, 0.08, sx, 2.0, -2.48);
    this._decal(g, this.decalSRT, 0.9, 0.38, 0, 1.945, -1.6, -Math.PI / 2, 0, 0);
    // rear spare wheel + jerry cans
    this._c(g, B.tire, 0.42, 0.42, 0.22, 14, 0, 1.55, 3.82, Math.PI / 2);
    this._c(g, B.rim, 0.24, 0.24, 0.24, 12, 0, 1.55, 3.82, Math.PI / 2);
    this._c(g, B.rimDark, 0.1, 0.1, 0.26, 10, 0, 1.55, 3.82, Math.PI / 2);
    for (const sx of [-0.55, 0.55]) {
      this._b(g, B.oliveDark, 0.2, 0.38, 0.16, sx, 2.3, 3.25);
      this._b(g, B.accentOrange, 0.21, 0.06, 0.17, sx, 2.46, 3.25);
    }
    // exhaust + antennas
    this._c(g, B.exhaust, 0.07, 0.07, 1.2, 8, 1.46, 1.5, 2.6, Math.PI / 2);
    this._c(g, B.dark, 0.015, 0.015, 1.9, 5, -0.9, 2.9, 2.0);
    this._b(g, B.accentOrange, 0.06, 0.08, 0.06, -0.9, 3.86, 2.0);
    this._c(g, B.dark, 0.015, 0.015, 1.5, 5, 0.9, 2.7, 2.2);
    // flag
    this._b(g, B.accentBlue, 0.02, 0.28, 0.44, -0.9, 3.55, 2.24);
    this._b(g, B.accentOrange, 0.022, 0.1, 0.44, -0.9, 3.47, 2.24);
    // wheels
    for (const sx of [-1.46, 1.46]) for (const wz of [-2.25, -1.1, 1.1, 2.25]) this._wheel(g, wheels, B.tire, B.hub, sx, 0.58, wz, 0.58, 0.42);
    // turret
    const turret = new THREE.Group(); turret.position.set(0, 1.93, -0.55); g.add(turret);
    this._c(turret, body, 0.42, 0.8, 0.38, 12, 0, 0.2, 0);
    this._c(turret, B.dark, 0.5, 0.54, 0.12, 12, 0, 0.42, 0);
    this._b(turret, B.oliveDark, 1.44, 0.46, 1.66, 0, 0.6, 0.0);
    this._b(turret, body, 1.2, 0.16, 1.5, 0, 0.86, 0.0);
    this._b(turret, body, 0.5, 0.38, 1.02, 0.74, 0.58, -0.1, 0, 0, -0.25);
    this._b(turret, body, 0.5, 0.38, 1.02, -0.74, 0.58, -0.1, 0, 0, 0.25);
    this._b(turret, B.accentOrange, 0.08, 0.1, 0.9, 0.98, 0.58, -0.1, 0, 0, -0.25);
    this._b(turret, B.accentOrange, 0.08, 0.1, 0.9, -0.98, 0.58, -0.1, 0, 0, 0.25);
    this._b(turret, B.gun, 0.32, 0.28, 0.72, 0, 0.62, -0.96);
    this._b(turret, B.gunDark, 0.24, 0.22, 0.5, 0, 0.62, -1.45);
    this._c(turret, B.gun, 0.075, 0.085, 2.9, 10, 0, 0.64, -2.15, Math.PI / 2);
    this._c(turret, B.gunDark, 0.12, 0.12, 0.36, 10, 0, 0.64, -3.52, Math.PI / 2);
    for (const sx of [-0.14, 0.14]) this._c(turret, B.gunDark, 0.045, 0.045, 0.26, 8, sx, 0.64, -3.66, Math.PI / 2);
    this._c(turret, B.gunDark, 0.035, 0.035, 0.9, 8, 0.3, 0.64, -1.6, Math.PI / 2);
    // sight + smoke launchers
    this._b(turret, B.oliveDark, 0.5, 0.22, 0.7, 0.55, 0.9, 0.2);
    this._b(turret, B.light, 0.16, 0.14, 0.08, 0.55, 0.92, -0.18);
    this._b(turret, B.cyanLight, 0.1, 0.08, 0.04, 0.55, 0.92, -0.23);
    this._sprite(turret, this.glowWarm, 0.55, 0.92, -0.3, 1.1, 0.8);
    for (const sx of [-0.86, 0.86]) {
      for (let i = 0; i < 3; i++) {
        this._c(turret, B.dark, 0.07, 0.07, 0.34, 8, sx, 0.86, -0.55 + i * 0.18, 0.5, 0, sx > 0 ? -0.35 : 0.35);
        this._c(turret, B.accentYellow, 0.075, 0.075, 0.06, 8, sx, 0.94, -0.64 + i * 0.18, 0.5, 0, sx > 0 ? -0.35 : 0.35);
      }
    }
    this._c(turret, B.dark, 0.015, 0.015, 1.4, 5, -0.55, 1.45, 0.55);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.64, -3.75); turret.add(muzzle);
    this._detailApc(g, body, turret);
    return { group: g, turret, muzzle, wheels };
  }

  _buildTank(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    // tracks + side skirts
    for (const sx of [-1.58, 1.58]) {
      // Tracks touch the ground (bottom tread reaches y=0); the main run sits slightly lower so road wheels stay visible.
      this._b(g, B.tire, 0.56, 1.12, 7.1, sx, 0.62, 0);
      this._b(g, B.tireTread, 0.66, 0.16, 7.2, sx, 1.2, 0);
      this._b(g, B.tireTread, 0.66, 0.16, 7.2, sx, 0.08, 0);
      for (let i = 0; i < 7; i++) {
        const wz = -3.0 + i * 1.0;
        this._b(g, B.tireTread, 0.68, 0.12, 0.28, sx, 1.26, wz);
        this._b(g, B.tireTread, 0.68, 0.12, 0.28, sx, 0.06, wz);
      }
      this._b(g, body, 0.2, 0.34, 6.6, sx * 1.16, 1.42, 0);
      this._b(g, B.accentOrange, 0.06, 0.1, 5.2, sx * 1.18, 1.42, 0);
      this._b(g, B.dark, 0.26, 0.14, 6.4, sx * 1.16, 1.22, 0);
      // Side skirt unit marking + bolts sit on the outer hull side plate (x = +/-1.94), not far outside the tank.
      const sideX = sx > 0 ? 1.94 : -1.94;
      this._decal(g, this.decalTank, 1.5, 0.3, sideX, 1.42, 0.0, 0, sx * Math.PI / 2, 0);
      for (let i = 0; i < 6; i++) this._b(g, B.steel, 0.05, 0.05, 0.05, sideX, 1.42, -2.6 + i * 1.04);
    }
    // hull
    this._b(g, B.steel, 2.8, 0.75, 6.55, 0, 0.86, 0);
    this._b(g, body, 3.38, 0.52, 6.0, 0, 1.42, 0);
    this._b(g, body, 3.3, 0.5, 1.35, 0, 1.16, -3.15, 0.42);
    this._b(g, body, 3.25, 0.44, 1.25, 0, 1.2, 3.05, -0.3);
    this._b(g, body, 0.14, 0.58, 6.2, 1.84, 1.22, 0);
    this._b(g, body, 0.14, 0.58, 6.2, -1.84, 1.22, 0);
    this._cap(g, B.dark, 0.16, 2.5, 0, 0.86, -3.62, 0, 0, Math.PI / 2);
    this._cap(g, B.dark, 0.16, 2.5, 0, 0.86, 3.52, 0, 0, Math.PI / 2);
    // front glacis armor + hazard stripe + bumper markings
    this._b(g, B.dark, 2.6, 0.1, 0.9, 0, 1.02, -3.5, 0.42);
    this._b(g, B.accentYellow, 1.8, 0.08, 0.08, 0, 1.12, -3.97, 0.42);
    for (let i = -5; i <= 5; i++) this._b(g, i % 2 === 0 ? B.accentYellow : B.dark, 0.24, 0.1, 0.05, i * 0.24, 0.86, -3.8);
    this._b(g, B.white, 0.5, 0.18, 0.05, 0, 1.08, -3.99);
    this._b(g, B.dark, 0.34, 0.06, 0.06, 0, 1.08, -4.01);
    for (const sx of [-0.9, 0.9]) this._c(g, B.accentOrange, 0.08, 0.08, 0.18, 8, sx, 0.72, -3.82, Math.PI / 2);
    // headlights, guards, tail lights
    for (const sx of [-1.02, 1.02]) {
      this._c(g, B.dark, 0.2, 0.2, 0.12, 12, sx, 1.36, -3.8, Math.PI / 2);
      this._c(g, B.light, 0.15, 0.15, 0.06, 12, sx, 1.36, -3.87, Math.PI / 2);
      this._b(g, B.steel, 0.04, 0.34, 0.04, sx - 0.16, 1.36, -3.9);
      this._b(g, B.steel, 0.04, 0.34, 0.04, sx + 0.16, 1.36, -3.9);
      this._b(g, B.steel, 0.36, 0.04, 0.04, sx, 1.52, -3.9);
      this._sprite(g, this.glowWarm, sx, 1.36, -4.02, 1.55, 1.08);
      this._b(g, B.tail, 0.3, 0.16, 0.06, sx, 1.3, 3.67);
      this._sprite(g, this.glowRed, sx, 1.3, 3.8, 0.8, 0.55);
    }
    // engine deck + stowage
    this._b(g, B.steel, 2.3, 0.14, 1.2, 0, 1.75, 2.5);
    for (const sx of [-0.8, -0.27, 0.27, 0.8]) this._b(g, B.dark, 0.32, 0.05, 0.9, sx, 1.83, 2.5);
    this._b(g, B.oliveDark, 2.6, 0.22, 0.75, 0, 1.82, 3.1);
    this._b(g, B.accentOrange, 2.62, 0.06, 0.77, 0, 1.96, 3.1);
    this._b(g, B.crate, 0.8, 0.3, 0.6, -0.7, 1.97, 2.0);
    this._b(g, B.canvas, 0.7, 0.26, 0.66, 0.6, 1.95, 2.0);
    this._b(g, B.accentYellow, 0.72, 0.05, 0.68, 0.6, 2.1, 2.0);
    // fuel drums + exhausts on the rear deck
    for (const sx of [-0.75, 0.75]) {
      this._c(g, B.oliveDark, 0.26, 0.26, 0.7, 12, sx, 2.2, 3.3);
      this._c(g, B.accentOrange, 0.27, 0.27, 0.08, 12, sx, 2.34, 3.3);
      this._c(g, B.dark, 0.08, 0.08, 0.08, 8, sx, 2.58, 3.3);
    }
    for (const sx of [-1.05, 1.05]) this._c(g, B.exhaust, 0.08, 0.08, 0.5, 8, sx, 1.55, 3.55, 0, 0, Math.PI / 2);
    // tow cables + antennas
    this._c(g, B.dark, 0.03, 0.03, 2.4, 6, 1.72, 1.72, 1.2, Math.PI / 2);
    this._c(g, B.dark, 0.03, 0.03, 2.4, 6, -1.72, 1.72, 1.2, Math.PI / 2);
    this._c(g, B.dark, 0.015, 0.015, 2.0, 5, -1.2, 2.8, 2.2);
    this._b(g, B.accentOrange, 0.06, 0.08, 0.06, -1.2, 3.86, 2.2);
    this._c(g, B.dark, 0.015, 0.015, 1.6, 5, 1.2, 2.6, 2.4);
    // flag
    this._b(g, B.accentBlue, 0.02, 0.3, 0.46, -1.2, 3.55, 2.44);
    this._b(g, B.accentOrange, 0.022, 0.1, 0.46, -1.2, 3.47, 2.44);
    // road wheels
    for (const sx of [-1.58, 1.58]) for (let i = 0; i < 5; i++) {
      const wz = -2.45 + i * 1.22;
      this._wheel(g, wheels, B.tire, B.hub, sx * 1.24, 0.6, wz, 0.4, 0.26);
    }
    // turret
    const turret = new THREE.Group(); turret.position.set(0, 1.68, 0.12); g.add(turret);
    this._c(turret, body, 1.1, 1.35, 0.2, 14, 0, 0.1, 0.1);
    this._c(turret, B.dark, 1.0, 1.05, 0.12, 14, 0, 0.24, 0.1);
    this._b(turret, body, 2.15, 0.22, 2.85, 0, 0.22, 0.05);
    this._b(turret, body, 1.82, 0.5, 2.1, 0, 0.5, 0.15);
    this._b(turret, body, 0.42, 0.44, 2.25, 1.02, 0.46, 0.2, 0, 0, -0.14);
    this._b(turret, body, 0.42, 0.44, 2.25, -1.02, 0.46, 0.2, 0, 0, 0.14);
    this._b(turret, B.accentOrange, 0.08, 0.1, 1.9, 1.26, 0.46, 0.2, 0, 0, -0.14);
    this._b(turret, B.accentOrange, 0.08, 0.1, 1.9, -1.26, 0.46, 0.2, 0, 0, 0.14);
    // turret unit markings + spare track links
    for (const sx of [-1, 1]) {
      this._decal(turret, this.decal13, 0.9, 0.42, sx * 1.24, 0.55, 0.2, 0, sx * Math.PI / 2, 0);
      for (const z of [-0.7, -0.4, 0.95]) this._b(turret, B.tireTread, 0.08, 0.5, 0.28, sx * 1.27, 0.55, z);
    }
    this._decal(turret, this.decal13, 0.7, 0.35, 0, 0.755, -0.1, -Math.PI / 2, 0, 0);
    // wedge armor around mantlet
    this._b(turret, B.steel, 0.9, 0.34, 0.5, 0.62, 0.5, -1.0, 0, 0.35, 0);
    this._b(turret, B.steel, 0.9, 0.34, 0.5, -0.62, 0.5, -1.0, 0, -0.35, 0);
    this._b(turret, B.accentYellow, 1.1, 0.08, 0.08, 0, 0.74, -1.12);
    this._b(turret, B.gun, 0.54, 0.36, 0.6, 0, 0.5, -1.15);
    this._b(turret, B.gunDark, 0.4, 0.3, 0.5, 0, 0.5, -1.5);
    this._c(turret, B.gun, 0.135, 0.155, 4.7, 12, 0, 0.53, -3.3, Math.PI / 2);
    this._c(turret, B.gunDark, 0.19, 0.19, 0.55, 12, 0, 0.53, -5.42, Math.PI / 2);
    this._c(turret, B.gunDark, 0.2, 0.2, 0.6, 12, 0, 0.53, -2.4, Math.PI / 2);
    for (const sx of [-0.1, 0.1]) this._c(turret, B.gunDark, 0.05, 0.05, 0.3, 8, sx, 0.53, -5.72, Math.PI / 2);
    // commander cupola + MG + optics
    this._c(turret, body, 0.36, 0.38, 0.24, 12, 0.42, 0.84, 0.55);
    this._c(turret, B.dark, 0.28, 0.28, 0.08, 12, 0.42, 0.98, 0.55);
    this._b(turret, B.dark, 0.12, 0.12, 0.8, 0.42, 1.04, 0.2);
    this._c(turret, B.gunDark, 0.035, 0.04, 0.9, 8, 0.42, 1.04, -0.55, Math.PI / 2);
    this._b(turret, B.oliveDark, 0.24, 0.2, 0.3, 0.42, 1.0, 0.42);
    this._c(turret, body, 0.3, 0.32, 0.18, 12, -0.5, 0.82, 0.6);
    this._c(turret, B.dark, 0.22, 0.22, 0.06, 12, -0.5, 0.92, 0.6);
    this._b(turret, B.oliveDark, 0.3, 0.2, 0.34, -0.5, 0.98, 0.1);
    this._b(turret, B.cyanLight, 0.12, 0.1, 0.05, -0.5, 1.0, -0.08);
    this._sprite(turret, this.glowCyan, -0.5, 1.0, -0.16, 0.7, 0.5);
    // rear stowage basket
    this._b(turret, B.steel, 1.7, 0.3, 0.62, 0, 0.44, 1.55);
    this._b(turret, B.oliveDark, 1.5, 0.22, 0.5, 0, 0.6, 1.55);
    this._b(turret, B.accentOrange, 1.52, 0.06, 0.52, 0, 0.73, 1.55);
    // smoke launchers
    for (const sx of [-0.95, 0.95]) {
      for (let i = 0; i < 3; i++) {
        this._c(turret, B.dark, 0.07, 0.07, 0.32, 8, sx, 0.82, -0.35 + i * 0.18, 0.45, 0, sx > 0 ? -0.4 : 0.4);
        this._c(turret, B.accentYellow, 0.075, 0.075, 0.06, 8, sx, 0.9, -0.44 + i * 0.18, 0.45, 0, sx > 0 ? -0.4 : 0.4);
      }
    }
    this._c(turret, B.dark, 0.02, 0.02, 1.9, 5, -0.82, 1.45, 0.9);
    this._sprite(turret, this.glowAmber, 0.42, 1.08, 0.35, 0.8, 0.6);
    // commander ammo box + searchlight
    this._b(turret, B.oliveDark, 0.22, 0.2, 0.3, 0.42, 1.0, 0.25);
    this._b(turret, B.accentYellow, 0.23, 0.05, 0.31, 0.42, 1.12, 0.25);
    this._c(turret, B.dark, 0.16, 0.16, 0.14, 12, -0.5, 1.05, -0.2, Math.PI / 2);
    this._c(turret, B.light, 0.12, 0.12, 0.05, 12, -0.5, 1.05, -0.28, Math.PI / 2);
    this._sprite(turret, this.glowWarm, -0.5, 1.05, -0.36, 0.9, 0.65);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.53, -5.75); turret.add(muzzle);
    this._detailTank(g, body, turret);
    return { group: g, turret, muzzle, wheels };
  }

  _makeModel(type, body) {
    let model;
    if (type === 'humvee') model = this._buildHumvee(VEHICLE_SPECS.humvee, body);
    else if (type === 'technical') model = this._buildTechnical(VEHICLE_SPECS.technical, body);
    else if (type === 'apc') model = this._buildApc(VEHICLE_SPECS.apc, body);
    else model = this._buildTank(VEHICLE_SPECS.tank, body);
    // Fold static parts into one mesh per material. Wheels stay separate so they can spin.
    this._compact(model.group, new Set(model.wheels));
    this._compact(model.turret, null);
    return model;
  }
  _compact(group, skip) {
    const byMat = new Map();
    for (const ch of [...group.children]) {
      if (!ch.isMesh || (skip && skip.has(ch))) continue;
      let list = byMat.get(ch.material);
      if (!list) { list = []; byMat.set(ch.material, list); }
      list.push(ch);
    }
    for (const [mat, meshes] of byMat) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((m) => { m.updateMatrix(); const cg = m.geometry.clone(); cg.applyMatrix4(m.matrix); return cg; });
      let merged = null;
      try { merged = mergeGeometries(geos, false); } catch (err) { merged = null; }
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = 'merged';
      const isDecal = !!mat.transparent;
      mesh.castShadow = !isDecal; mesh.receiveShadow = !isDecal;
      if (isDecal) mesh.renderOrder = 2;
      group.add(mesh);
      for (const m of meshes) group.remove(m);
    }
  }
  _baseBodyMat(type) {
    const B = this.baseMats;
    if (type === 'humvee') return B.olive; if (type === 'technical') return B.tan; if (type === 'apc') return B.apcGreen; return B.tankTan;
  }

  // ---------------------------------------------------------------- spawn / reset
  _spawnKey(spawns) {
    return spawns.map((s) => `${s.type}:${s.team || ''}:${s.x.toFixed(2)},${s.z.toFixed(2)},${(s.yaw || 0).toFixed(3)}`).join('|');
  }
  spawnAll(spawns) {
    const list = spawns || this.game.map.vehicleSpawns || [];
    this._spawnKeyVal = this._spawnKey(list);
    for (const sp of list) {
      const spec = VEHICLE_SPECS[sp.type]; if (!spec) continue;
      const body = this._baseBodyMat(sp.type).clone();
      // The cloned paint material needs its own PBR callback so rust/wear maps arrive after spawn.
      applyPBR(body, { nor: 'rust', rough: 'rust' }, 2.2, 2.2, { normalScale: 0.5, roughness: 0.95 });
      if (sp.team === 'alpha') body.color.lerp(new THREE.Color(0x2f6fe0), 0.3);
      else if (sp.team === 'bravo') body.color.lerp(new THREE.Color(0xd63c2a), 0.34);
      const bodyHome = body.color.clone();
      const model = this._makeModel(sp.type, body);
      model.group.position.set(sp.x, 0, sp.z); model.group.rotation.y = sp.yaw || 0;
      this.root.add(model.group);
      this.vehicles.push({
        id: this.vehicles.length, type: sp.type, spec, model, bodyMat: body, bodyHome, team: sp.team || null,         group: model.group, turret: model.turret, turretY: model.turret.position.y, muzzle: model.muzzle, wheels: model.wheels,
        home: { x: sp.x, z: sp.z, yaw: sp.yaw || 0 }, x: sp.x, z: sp.z, yaw: sp.yaw || 0, speed: 0, spin: 0,
        hp: spec.hp, maxHp: spec.hp, alive: true, respawnT: 0, fireCd: 0, mag: spec.mag, reloading: false, reloadT: 0,
        impactCd: 0, lastDamageT: -99, smokeT: 0, hitFlash: 0, destroyed: false, entering: 0,
      });
    }
    this.inited = true;
  }
  // Full Assault gets Alpha + Bravo motor pools and contested mid-map vehicles; other modes keep the base layout.
  configureForMode(modeId) {
    const spawns = modeId === 'assault' ? ASSAULT_VEHICLE_SPAWNS : (this.game.map.vehicleSpawns || []);
    const key = this._spawnKey(spawns);
    if (key !== this._spawnKeyVal) {
      this.forceExitSilent();
      for (const veh of this.vehicles) { if (veh.group && veh.group.parent) veh.group.parent.remove(veh.group); }
      this.vehicles = [];
      this.spawnAll(spawns);
    }
    this.reset();
  }
  reset() {
    this.forceExitSilent();
    if (this.game.player) this.game.player.setLight(false);
    for (const veh of this.vehicles) {
      veh.x = veh.home.x; veh.z = veh.home.z; veh.yaw = veh.home.yaw; veh.speed = 0; veh.hp = veh.maxHp; veh.alive = true; veh.destroyed = false;
      veh.respawnT = 0; veh.fireCd = 0; veh.mag = veh.spec.mag; veh.reloading = false; veh.reloadT = 0; veh.impactCd = 0; veh.lastDamageT = -99; veh.hitFlash = 0; veh.entering = 0; veh.lastAttacker = null; veh.lastTeam = null;
      veh.bodyMat.color.copy(veh.bodyHome); veh.bodyMat.emissive.setHex(0x000000); veh.bodyMat.emissiveIntensity = 1;
      veh.group.position.set(veh.x, 0, veh.z); veh.group.rotation.set(0, veh.yaw, 0);
      veh.turret.rotation.set(0, 0, 0); veh.turret.position.y = veh.turretY; veh.group.visible = true;
      for (const w of veh.wheels) w.rotation.x = 0;
    }
    this.nearVeh = null; this.aimBlend = 0;
    this.game.audio?.setEngine?.(false, 0, 0);
    if (typeof document !== 'undefined') document.body.classList.remove('driving');
  }

  // ---------------------------------------------------------------- capsules / collision helpers
  _circlePos(veh, px, pz, yaw, off) {
    return { x: px - Math.sin(yaw) * off, z: pz - Math.cos(yaw) * off };
  }
  _resolveVehicleCircle(px, pz, r, yaw, map) {
    let x = px, z = pz, pushMag = 0, total = 0, pieceHit = false;
    for (let iter = 0; iter < 2; iter++) {
      map.eachColliderNear(x - r, x + r, z - r, z + r, (c) => {
        if (!c.active) return;
        const isBuild = !!c.piece;
        if (isBuild) {
          // Player builds stop vehicles at ground level: walls, floors and stairs all ram.
          if (c.minY > 1.55) return;
        } else {
          if (!c.solid || c.minY > 1.55) return;
          if (c.tag === 'ramp' || c.pieceType === 'floor') return;
        }
        const hit = map.circleVsAABB(x, z, r, c);
        if (hit) {
          x += hit.pushX; z += hit.pushZ;
          pushMag += Math.hypot(hit.pushX, hit.pushZ);
          if (isBuild) pieceHit = true;
        }
      });
      for (const d of map.doors) {
        if (!d.collider.active) continue;
        const hit = map.circleVsAABB(x, z, r, d.collider);
        if (hit) { x += hit.pushX; z += hit.pushZ; pushMag += Math.hypot(hit.pushX, hit.pushZ); }
      }
    }
    x = clamp(x, map.play.minX + r, map.play.maxX - r);
    z = clamp(z, map.play.minZ + r, map.play.maxZ - r);
    total = Math.hypot(x - px, z - pz);
    return { x, z, pushMag, total, pieceHit };
  }
  _collide(veh, nx, nz, dt, speedBefore) {
    const map = this.game.map, spec = veh.spec;
    let x = nx, z = nz, hitMag = 0, rammedPiece = false;
    for (let iter = 0; iter < 3; iter++) {
      let any = false;
      for (const off of [-spec.capOff, spec.capOff]) {
        const cp = this._circlePos(veh, x, z, veh.yaw, off);
        const res = this._resolveVehicleCircle(cp.x, cp.z, spec.capR, veh.yaw, map);
        if (res.total > 0.0005) { x += res.x - cp.x; z += res.z - cp.z; hitMag += res.total; any = true; if (res.pieceHit) rammedPiece = true; }
      }
      // other vehicles
      for (const ov of this.vehicles) {
        if (ov === veh || !ov.alive) continue;
        for (const offA of [-spec.capOff, spec.capOff]) {
          const a = this._circlePos(veh, x, z, veh.yaw, offA);
          for (const offB of [-ov.spec.capOff, ov.spec.capOff]) {
            const b = this._circlePos(ov, ov.x, ov.z, ov.yaw, offB);
            const dx = a.x - b.x, dz = a.z - b.z, rr = spec.capR + ov.spec.capR;
            const d = Math.hypot(dx, dz);
            if (d < rr && d > 1e-5) {
              const k = rr - d; x += (dx / d) * k; z += (dz / d) * k; hitMag += k; any = true;
            }
          }
        }
      }
      if (!any) break;
    }
    const R = spec.capR;
    x = clamp(x, map.play.minX + R, map.play.maxX - R);
    z = clamp(z, map.play.minZ + R, map.play.maxZ - R);
    const approach = clamp01(hitMag / Math.max(0.004, Math.abs(speedBefore) * dt));
    if (hitMag > 0.001) {
      const wasSpeed = Math.abs(veh.speed);
      if (approach > 0.45) {
        if (wasSpeed > 4.5 && veh.impactCd <= 0) {
          veh.impactCd = 0.4;
          const dmg = Math.min(45, wasSpeed * 1.6);
          // A crash is self-inflicted; do not credit an earlier attacker if it explodes.
          veh.lastAttacker = null; veh.lastTeam = null;
          this.damageVehicle(veh, dmg, { crash: true });
          this.game.player.shake = Math.min(2.2, this.game.player.shake + 0.45 + wasSpeed * 0.025);
          this.game.audio?.playVehicleGun?.('impact', { volume: 0.7 });
          this.game.input.rumble?.(0.5, 0.4, 120);
          const fx = -Math.sin(veh.yaw) * Math.sign(veh.speed), fz = -Math.cos(veh.yaw) * Math.sign(veh.speed);
          this.game.effects?.sparks({ x: veh.x + fx * (veh.spec.capOff + veh.spec.capR), y: 1.2, z: veh.z + fz * (veh.spec.capOff + veh.spec.capR) }, -fx, 0.2, -fz, 0xffc27a, 12, 4.5, 0.4);
          if (rammedPiece && this.game.building) {
            this.game.building.damageInRadius(veh.x + fx * (veh.spec.capOff + veh.spec.capR + 1.0), 1.1, veh.z + fz * (veh.spec.capOff + veh.spec.capR + 1.0), 2.3, Math.min(110, wasSpeed * 10), { attacker: 'vehicle', from: this.game.player, team: this.game.player.team, weapon: 'VEHICLE RAM' });
          }
        }
        veh.speed *= Math.max(0, 1 - approach * 1.15);
      } else {
        veh.speed *= Math.max(0.55, 1 - approach * 0.45);
      }
    }
    return { x, z };
  }

  resolveOnFoot(pos, radius = 0.34, feetY = 0) {
    if (!this.vehicles.length) return;
    // Two passes: pushing clear of one vehicle must not leave the player inside a neighbour.
    for (let iter = 0; iter < 2; iter++) {
      for (const veh of this.vehicles) {
        if (!veh.alive) continue;
        // Someone standing on a built floor above the vehicle must not be shoved sideways.
        const hullH = (VEHICLE_HULL[veh.type] || { h: 2.4 }).h;
        if (feetY >= hullH - 0.25) continue;
        const spec = veh.spec, r = spec.capR + radius;
        for (const off of [-spec.capOff, spec.capOff]) {
          const cp = this._circlePos(veh, veh.x, veh.z, veh.yaw, off);
          const dx = pos.x - cp.x, dz = pos.z - cp.z, d = Math.hypot(dx, dz);
          if (d < r) {
            if (d > 1e-4) { const k = (r - d); pos.x += (dx / d) * k; pos.z += (dz / d) * k; }
            else pos.x += r * 0.5;
          }
        }
      }
    }
  }

  // Ray vs every living vehicle hull. Used by the on-foot camera boom, lean check and bullets.
  raycast(from, dir, maxDist, opts = {}) {
    let bestT = maxDist, hitVeh = null, bnx = 0, bny = 0, bnz = 0;
    for (const veh of this.vehicles) {
      if (!veh.alive || veh === opts.ignore) continue;
      const ext = VEHICLE_HULL[veh.type] || { hx: veh.spec.capR, hz: veh.spec.capOff + veh.spec.capR, h: 2.4 };
      const cs = Math.cos(veh.yaw), sn = Math.sin(veh.yaw);
      const wx = from.x - veh.x, wz = from.z - veh.z;
      const ox = wx * cs - wz * sn, oz = wx * sn + wz * cs;
      const dx = dir.x * cs - dir.z * sn, dz = dir.x * sn + dir.z * cs;
      let tmin = 0, tmax = bestT, axis = -1, sign = 0;
      const slabs = [[-ext.hx, ext.hx, ox, dx], [0, ext.h, from.y, dir.y], [-ext.hz, ext.hz, oz, dz]];
      let miss = false;
      for (let a = 0; a < 3; a++) {
        const [lo, hi, o, d] = slabs[a];
        if (Math.abs(d) < 1e-7) { if (o < lo || o > hi) { miss = true; break; } continue; }
        let t1 = (lo - o) / d, t2 = (hi - o) / d, s = -1;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
        if (t1 > tmin) { tmin = t1; axis = a; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) { miss = true; break; }
      }
      if (miss || axis < 0 || tmin < 0 || tmin >= bestT) continue;
      // Do not count a ray origin already inside the hull as an outside hit at t=0.
      if (tmin === 0) continue;
      bestT = tmin; hitVeh = veh;
      const lnx = axis === 0 ? sign : 0, lny = axis === 1 ? sign : 0, lnz = axis === 2 ? sign : 0;
      bnx = lnx * cs + lnz * sn; bny = lny; bnz = -lnx * sn + lnz * cs;
    }
    return { hit: !!hitVeh, dist: bestT, vehicle: hitVeh, nx: bnx, ny: bny, nz: bnz };
  }

  _clearFootMotion(p) {
    p.mantle = null; p.mantleBlend = 0; p.mantleCd = 0.3; p.stance = 'stand'; p.slideT = 0; p.slideCd = 0.25;
    p.vy = 0; p.grounded = true; p.crouching = false; p.crouchBlend = 0; p.sprinting = false; p.tacticalSprint = false; p.tacticalBlend = 0;
    p.hitDirT = 0; p.stepAccum = 0; p._camInit = false;
  }

  // ---------------------------------------------------------------- enter / exit
  enterVehicle(veh) {
    if (!veh || !veh.alive || this.current) return;
    const g = this.game, p = g.player, map = g.map;
    if (p.dead) return;
    if (veh.entering > 0) return;
    if (veh.team && veh.team !== 'neutral' && p.team && veh.team !== p.team) { g.notify?.(`${veh.spec.short} IS ENEMY ARMOR`, 'warn'); return; }
    if (g.isGuest) { g.notify?.('VEHICLES ARE HOST-ONLY IN ONLINE PLAY', 'warn'); return; }
    if (map.rayBlocked(p.x, p.y + 1.0, p.z, veh.x, 1.1, veh.z)) { g.notify?.('NO CLEAR PATH TO THE VEHICLE', 'warn'); return; }
    this._clearFootMotion(p);
    this.current = veh; veh.entering = 0.25;
    p.yaw = veh.yaw; p.pitch = -0.05; p.camKickPitch = 0; p.camKickYaw = 0;
    p.vx = 0; p.vz = 0; p.sprinting = false; p.crouching = false; p.crouchBlend = 0;
    p.cancelReload?.(); p.reloading = false; p.adsBlend = 0; p.setLight(false); p.nvOn = false; p.nvBlend = 0;
    if (g.vm) { g.vm.setVisible(false); g.vm.setFlashlight?.(false); }
    if (p.model?.group) p.model.group.visible = false;
    g.building?.cancelBuildState?.();
    this.aimBlend = 0; this.enterT = 0.2;
    this.nearVeh = null;
    if (typeof document !== 'undefined') document.body.classList.add('driving');
    g.audio?.setEngine?.(true, 0.05, 0.05);
    g.audio?.playUi?.('confirm');
    g.notify?.(`BOARDED — ${veh.spec.name}`, 'ok');
    g.banner?.(veh.spec.name, `${veh.spec.gunName} · ARMOR ${Math.round(veh.hp)} — USE TO EXIT`, 2.2);
    if (g.touch) g.touch.update({ interactNear: true, driving: true });
  }
  _nearOtherVehicle(x, z, radius, ignore) {
    for (const v of this.vehicles) {
      if (v === ignore || !v.alive) continue;
      const r = v.spec.capR + radius;
      for (const off of [-v.spec.capOff, v.spec.capOff]) {
        const cp = this._circlePos(v, v.x, v.z, v.yaw, off);
        if (Math.hypot(x - cp.x, z - cp.z) < r) return true;
      }
    }
    return false;
  }
  _safeExitPos(veh) {
    const map = this.game.map, cs = Math.cos(veh.yaw), sn = Math.sin(veh.yaw);
    const side = veh.spec.capR + 1.25, back = veh.spec.capOff + veh.spec.capR + 1.0;
    const cands = [
      { x: veh.x + cs * side, z: veh.z - sn * side },  // local +x is right: (cos yaw, -sin yaw)
      { x: veh.x + cs * -side, z: veh.z + sn * side },
      { x: veh.x - Math.sin(veh.yaw) * back, z: veh.z - Math.cos(veh.yaw) * back },
      { x: veh.x + Math.sin(veh.yaw) * back, z: veh.z + Math.cos(veh.yaw) * back },
      { x: map.play.minX + 1, z: map.play.minZ + 1 },
    ];
    const freeAt = (x, z, r) => !map.isBlocked(x, z, r) && !this._nearOtherVehicle(x, z, r + 0.15, veh);
    // Prefer right side, then left, then rear/front via nearest free spot.
    for (const c of cands) {
      if (freeAt(c.x, c.z, 0.38)) return c;
      const s = map.findSpawnNear(c.x, c.z, 0.38, 2.6);
      if (s && freeAt(s.x, s.z, 0.36)) return s;
    }
    return { x: map.play.minX + 1, z: map.play.minZ + 1 };
  }
  exitVehicle(opts = {}) {
    const veh = this.current; if (!veh) return;
    const g = this.game, p = g.player;
    const pos = this._safeExitPos(veh);
    const unsafe = Math.abs(veh.speed) > 7.5;
    const floorY = g.map.floorHeightAt ? g.map.floorHeightAt(pos.x, pos.z, 0, 0.5) : 0;
    p.x = pos.x; p.z = pos.z; p.y = floorY; p.vx = 0; p.vz = 0; p.pitch = 0; p.camKickPitch = 0; p.camKickYaw = 0;
    p.adsBlend = 0; this._clearFootMotion(p);
    // Stop the empty vehicle on exit; idle coasting had no wall collision and could roll through walls.
    this.current = null; veh.speed = 0; veh.fireCd = 0; veh.entering = 0;
    g.audio?.setEngine?.(false, 0, 0);
    if (typeof document !== 'undefined') document.body.classList.remove('driving');
    if (p.model?.group) p.model.group.visible = !p.dead;
    if (!opts.silent) {
      // Third-person only: keep the first-person viewmodel hidden after dismounting.
      if (g.vm) { g.vm.setVisible(false); g.vm.setWeapon?.(p.primaryId); }
      g.audio?.playUi?.('click');
      if (unsafe && !p.dead) p.takeDamage(9, { ignoreVehicle: true, weapon: 'DISMOUNT' });
      if (!p.dead) { p._camInit = false; p.syncCamera(0.016); g.ui?.hud?.clearTransient?.(); g.notify?.('ON FOOT', ''); }
      if (g.touch) g.touch.update({ interactNear: false, driving: false });
    }
    this.aimBlend = 0;
    this.nearVeh = null;
  }
  forceExitSilent() {
    if (!this.current) { this.game.audio?.setEngine?.(false, 0, 0); if (typeof document !== 'undefined') document.body.classList.remove('driving'); return; }
    const veh = this.current; veh.speed = 0;
    this.current = null;
    if (this.game.vm) this.game.vm.setVisible(false);
    if (this.game.player?.model?.group) this.game.player.model.group.visible = !this.game.player.dead;
    this.game.audio?.setEngine?.(false, 0, 0);
    if (typeof document !== 'undefined') document.body.classList.remove('driving');
    this.nearVeh = null; this.aimBlend = 0;
  }
  handlePlayerDeath() {
    if (!this.current) return;
    const veh = this.current; const p = this.game.player;
    const pos = this._safeExitPos(veh);
    const floorY = this.game.map.floorHeightAt ? this.game.map.floorHeightAt(pos.x, pos.z, 0, 0.5) : 0;
    p.x = pos.x; p.z = pos.z; p.y = floorY; p.vx = 0; p.vz = 0; p.pitch = 0;
    this._clearFootMotion(p);
    veh.speed = 0; this.current = null;
    if (p.model?.group) p.model.group.visible = true;
    p._camInit = false;
    this.game.audio?.setEngine?.(false, 0, 0);
    if (typeof document !== 'undefined') document.body.classList.remove('driving');
    this.nearVeh = null; this.aimBlend = 0;
  }
  getPrompt() {
    const p = this.game.player;
    if (p.dead) return null;
    if (this.current) return { near: true, press: true, label: `EXIT ${this.current.spec.short}`, vehicle: true };
    if (this.game.building?.blocksWeapon) return null;
    const v = this.nearVeh;
    if (v && v.alive) return { near: true, press: true, label: `ENTER ${v.spec.short}`, vehicle: true };
    return null;
  }

  // ---------------------------------------------------------------- driving
  updateDriving(dt) {
    const g = this.game, p = g.player, input = g.input, veh = this.current;
    if (!veh || !veh.alive) { if (this.current) this.handlePlayerDeath(); return; }
    const spec = veh.spec;
    // player timers that normally run in Player.update
    p.invulnT = Math.max(0, p.invulnT - dt); p.dmgPulse = Math.max(0, p.dmgPulse - dt * 1.15);
    p.hitDirT = Math.max(0, p.hitDirT - dt); p.shake = Math.max(0, p.shake - dt * 2.6);
    p.flashBlind = Math.max(0, p.flashBlind - dt); p.bloom = 0; p.cooldown = Math.max(0, p.cooldown - dt);
    if (p.health < 40 && g.time - p.lastHurtTime > 6) p.health = Math.min(40, p.health + 4.5 * dt);
    veh.entering = Math.max(0, veh.entering - dt); veh.impactCd = Math.max(0, veh.impactCd - dt); veh.hitFlash = Math.max(0, veh.hitFlash - dt * 4);
    veh.fireCd = Math.max(0, veh.fireCd - dt);

    // look / turret aim
    this._applyLook(dt);
    // vehicle movement: +y on stick = forward
    const axes = input.moveAxes();
    const throttle = clamp(axes.y, -1, 1), steer = clamp(axes.x, -1, 1);
    const speedBefore = veh.speed;
    if (Math.abs(throttle) > 0.05) {
      if (throttle > 0) veh.speed += (veh.speed < -0.5 ? spec.accel * 1.85 : spec.accel) * throttle * dt;
      else veh.speed += (veh.speed > 0.5 ? spec.accel * 1.85 : spec.accel * 0.78) * throttle * dt;
    } else {
      veh.speed = damp(veh.speed, 0, 1.5, dt);
    }
    veh.speed = clamp(veh.speed, -spec.reverseSpeed, spec.maxSpeed);
    const spd = Math.abs(veh.speed);
    let turnFactor = spd > 0.25 ? clamp(spd / 3.0, 0.12, 1) : 0;
    if (spd < 0.8 && spec.pivot && Math.abs(steer) > 0.08) turnFactor = 0.55 * clamp01(1 - spd / 0.8 + 0.35);
    if (Math.abs(steer) > 0.03 && turnFactor > 0) {
      const dirSign = veh.speed < -0.2 ? -1 : 1;
      const steerScale = 1 - clamp01(spd / spec.maxSpeed) * 0.28;
      veh.yaw -= spec.turn * steer * turnFactor * dirSign * steerScale * dt;
    }
    const fx = -Math.sin(veh.yaw), fz = -Math.cos(veh.yaw);
    const nx = veh.x + fx * veh.speed * dt, nz = veh.z + fz * veh.speed * dt;
    const collided = this._collide(veh, nx, nz, dt, speedBefore);
    veh.x = collided.x; veh.z = collided.z;
    // A fatal crash explosion has already ejected the driver; do not drag them back into the wreck.
    if (!veh.alive) return;

    // run over hostiles in the vehicle's path
    if (spd > 2.6) {
      const dir = Math.sign(veh.speed);
      for (const b of g.bots) {
        // Only run over targets on the vehicle's own floor; upper-storey bots and ghost avatars are safe.
        if (!b || b.dead || b.team === p.team || b.ghost || (b.y || 0) > 1.5) continue;
        if (b._lastRamT && g.time - b._lastRamT < 0.55) continue;
        const dx = b.x - veh.x, dz = b.z - veh.z;
        const fDist = dx * fx * dir + dz * fz * dir, lat = Math.abs(-dx * fz * dir + dz * fx * dir);
        if (fDist > -spec.capOff - 0.4 && fDist < spec.capOff + spec.capR + 0.9 && lat < spec.capR + 0.65) {
          b._lastRamT = g.time;
          const dmg = 55 + spd * 12;
          const aliveBefore = !b.dead;
          b.spawnProtect = 0;
          b.takeDamage(dmg, { from: p, attacker: 'player', team: p.team, weapon: 'VEHICLE RAM', dir: { x: fx * dir, y: 0, z: fz * dir }, point: { x: b.x, y: 1.1, z: b.z }, headshot: false });
          g.effects?.bloodBurst({ x: b.x, y: 1.1, z: b.z }, { x: fx * dir, y: 0.2, z: fz * dir }, true);
          g.notifyHit?.({ headshot: false, kill: aliveBefore && b.dead, damage: dmg });
          g.audio?.playHit?.(false, aliveBefore && b.dead);
          p.shake = Math.min(2, p.shake + 0.16);
          g.input.rumble?.(0.55, 0.3, 80);
          veh.speed *= 0.9;
        }
      }
    }

    // model sync (before firing so the muzzle uses this frame's vehicle transform)
    veh.spin -= (veh.speed / 0.5) * dt;
    for (const w of veh.wheels) w.rotation.x = veh.spin;
    veh.group.position.set(veh.x, 0, veh.z);
    veh.group.rotation.set(0, veh.yaw, 0);
    const turretTarget = angDiff(p.yaw, veh.yaw);
    // Yaw first, then pitch: default XYZ order rolled the gun sideways when the turret was turned.
    veh.turret.rotation.order = 'YXZ';
    veh.turret.rotation.y = damp(veh.turret.rotation.y, turretTarget, 12, dt);
    // Gun follows aim pitch so turrets no longer sit flat while aiming up or down.
    veh.turret.rotation.x = damp(veh.turret.rotation.x, clamp(p.pitch, -0.42, 0.32) * 0.5, 8, dt);
    veh.group.updateMatrixWorld(true);

    // reload & firing
    if (veh.reloading) {
      veh.reloadT -= dt;
      if (veh.reloadT <= 0) { veh.reloading = false; veh.reloadT = 0; veh.mag = spec.mag; g.audio?.playReload?.('slide'); }
    }
    if (input.wasPressed('reload') && !veh.reloading && veh.mag < spec.mag) this._startReload(veh);
    const wantFire = input.isDown('fire');
    if (wantFire && veh.fireCd <= 0 && !veh.reloading) {
      if (veh.mag <= 0) this._startReload(veh);
      else {
        this._fireRound(veh);
        veh.fireCd = 60 / spec.rpm; veh.mag--;
        if (veh.mag <= 0) this._startReload(veh);
      }
    }

    // damage smoke
    if (veh.hp / veh.maxHp < 0.4) {
      veh.smokeT -= dt;
      if (veh.smokeT <= 0) {
        veh.smokeT = 0.12;
        const col = veh.hp / veh.maxHp < 0.2 ? 0x2a2a2c : 0x5a6066;
        g.effects?._spawnSprite?.(veh.x + (Math.random() - 0.5) * 1.2, 1.6 + veh.spec.camPivot * 0.25, veh.z + (Math.random() - 0.5) * 1.2, {
          map: g.effects.tex.U.smoke, additive: false, color: col, opacity: 0.38, life: 0.8 + Math.random() * 0.4,
          vx: (Math.random() - 0.5) * 0.7, vy: 1.2 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.7, grav: -0.2, drag: 1.2,
          s0: 0.35, s1: 1.4, peak: 0.5,
        });
      }
    }

    // camera & player sync
    p.x = veh.x; p.z = veh.z; p.y = 0; p.vx = fx * veh.speed; p.vz = fz * veh.speed; p.vy = 0;
    p.sprinting = spd > spec.maxSpeed * 0.72; p.sprintBlend = 0; p.crouching = false; p.crouchBlend = damp(p.crouchBlend, 0, 10, dt);
    p.lean = 0; p.bobAmt = 0;
    this.aimBlend = damp(this.aimBlend, input.isDown('ads') ? 1 : 0, 9, dt);
    p.adsBlend = this.aimBlend;
    const baseFov = g.settings.video.fov;
    const speedNorm = clamp01(spd / spec.maxSpeed);
    const yaw = p.yaw, pitch = clamp(p.pitch, -1.05, 0.62);
    this._chaseCamPos(veh, yaw, pitch, this.aimBlend, _camPos);
    const cam = g.camera;
    const t = g.time, sh = p.shake * 0.018;
    cam.position.copy(_camPos);
    // Keep the player's camera-ray helpers in sync while driving (flashbangs, debug, etc.).
    p.camPos.copy(_camPos); p._camInit = true;
    cam.rotation.set(
      pitch + p.camKickPitch + Math.sin(t * 41 + 1.3) * sh,
      yaw + p.camKickYaw + Math.sin(t * 37) * sh * 0.8,
      -steer * 0.025 * speedNorm + Math.sin(t * 17) * sh * 0.5,
      'YXZ'
    );
    p.camKickPitch = damp(p.camKickPitch, 0, 6, dt); p.camKickYaw = damp(p.camKickYaw, 0, 6, dt);
    const targetFov = baseFov + 3.5 * speedNorm - (baseFov * 0.14) * this.aimBlend;
    if (Math.abs(cam.fov - targetFov) > 0.04) { cam.fov = targetFov; cam.updateProjectionMatrix(); }
    g.audio?.setEngine?.(true, clamp01(0.08 + speedNorm * 0.75 + Math.abs(throttle) * 0.32), Math.abs(throttle));
    g.audio?.setListener?.(p.x, p.z, p.yaw);
  }

  _applyLook(dt) {
    const g = this.game, p = g.player, input = g.input, ctl = g.settings.controls;
    const look = input.consumeLook();
    const moved = !!(look.dx || look.dy), source = look.source, device = input.device;
    const assistDevice = device === 'touch' || device === 'controller' || source === 'touch' || source === 'controller' || input.padActive || input.moveStick.active;
    let sens;
    if (source === 'touch') sens = ctl.touchSensitivity * 0.0011;
    else if (source === 'controller') sens = ctl.controllerSensitivity * 0.0018;
    else sens = ctl.mouseSensitivity;
    let scale = this.aimBlend > 0.02 ? (1 - this.aimBlend * (1 - ctl.adsSensitivity)) : 1;
    let target = null;
    const assist = ctl.aimAssist > 0.01 && assistDevice;
    if (assist) {
      // aim target in a cone from the current camera view
      const cam = g.camera.position;
      const yaw = p.yaw, pitch = p.pitch;
      const fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch);
      let best = null, bestAng = 0.2;
      for (const b of g.bots) {
        if (!b || b.dead || b.team === p.team) continue;
        const dx = b.x - cam.x, dy = (b.y + 1.15) - cam.y, dz = b.z - cam.z, dl = Math.hypot(dx, dy, dz);
        if (dl > 78 || dl < 4) continue;
        const dot = (dx * fx + dy * fy + dz * fz) / dl;
        const ang = Math.acos(clamp(dot, -1, 1));
        if (ang < bestAng && !g.map.rayBlocked(cam.x, cam.y + 0.1, cam.z, b.x, b.y + 1.2, b.z)) { bestAng = ang; best = b; }
      }
      if (best) {
        target = { bot: best, ang: bestAng };
        const t = 1 - clamp01(bestAng / 0.2);
        scale *= 1 - ctl.aimSlowdown * ctl.aimAssist * (0.35 + 0.45 * t);
      }
    }
    if (moved) {
      const inv = ctl.invertY ? -1 : 1;
      p.yaw -= look.dx * sens * scale;
      p.pitch -= look.dy * sens * scale * inv;
    }
    if (target && assist) {
      const cam = g.camera.position, b = target.bot;
      const dx = b.x - cam.x, dz = b.z - cam.z, dy = (b.y + 1.15) - cam.y;
      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.atan2(dy, Math.hypot(dx, dz));
      const prox = 1 - clamp01(target.ang / 0.2);
      const strength = moved ? (1.5 + 4.2 * prox) : (0.4 + 1.7 * prox);
      const k = clamp01(dt * strength * ctl.aimAssist);
      p.yaw += angDiff(wantYaw, p.yaw) * k;
      p.pitch += (wantPitch - p.pitch) * k * 0.8;
    }
    p.pitch = clamp(p.pitch, -1.05, 0.62);
  }

  _startReload(veh) {
    if (veh.reloading || veh.mag >= veh.spec.mag) return;
    veh.reloading = true; veh.reloadT = veh.spec.reload;
    this.game.audio?.playReload?.('magout');
  }

  // Chase camera position for the current vehicle pose and look angles. Shared by the
  // camera update and firing so the reticle ray uses this frame's camera, not last frame's.
  _chaseCamPos(veh, yaw, pitch, aimBlend, out) {
    const g = this.game, spec = veh.spec;
    const cp = Math.cos(pitch);
    const fx = -Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = -Math.cos(yaw) * cp;
    const pivotY = spec.camPivot + Math.sin(pitch) * 0.5;
    _v1.set(veh.x, pivotY, veh.z);
    let dist = spec.camDist * (1 - 0.3 * aimBlend);
    const backDir = _v3.set(-fx, -fy, -fz).normalize();
    const camHit = g.map.raycast(_v1, backDir, dist, { noGround: true });
    // Pull the chase camera in front of walls. Do not clamp to a large minimum: that would put the camera behind a close wall.
    if (camHit.hit && camHit.dist < dist) dist = Math.min(dist, Math.max(0.35, camHit.dist - 0.35));
    // Other vehicles also push the chase camera in, so it does not clip through parked cars or armor.
    const vhCam = g.vehicles?.raycast?.(_v1, backDir, dist, { ignore: veh });
    if (vhCam && vhCam.hit && vhCam.dist < dist) dist = Math.min(dist, Math.max(0.35, vhCam.dist - 0.3));
    out.set(_v1.x + backDir.x * dist, _v1.y + backDir.y * dist, _v1.z + backDir.z * dist);
    if (out.y < 0.75) out.y = 0.75;
    return out;
  }

  _fireRound(veh) {
    const g = this.game, p = g.player, spec = veh.spec;
    // Match the drawn camera, which includes recoil kick, so rounds land on the reticle during recoil.
    const yaw = p.yaw + (p.camKickYaw || 0), pitch = clamp(p.pitch + (p.camKickPitch || 0), -1.05, 0.62);
    this._chaseCamPos(veh, yaw, pitch, this.aimBlend, _camPos);
    const cp = Math.cos(pitch);
    _dir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    // spread in camera basis
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const ux = Math.sin(yaw) * Math.sin(pitch), uy = Math.cos(pitch), uz = Math.cos(yaw) * Math.sin(pitch);
    const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * spec.spread * Math.PI / 180;
    _dir.x += (rx * Math.cos(ang) + ux * Math.sin(ang)) * rad;
    _dir.y += (uy * Math.sin(ang)) * rad;
    _dir.z += (rz * Math.cos(ang) + uz * Math.sin(ang)) * rad;
    _dir.normalize();
    veh.muzzle.getWorldPosition(_muzzle);
    // camera ray decides where the reticle is pointing (handles close cover)
    const camWorld = g.map.raycast(_camPos, _dir, spec.range, { noGround: false });
    const camT = camWorld.hit ? camWorld.dist : spec.range;
    _aim.set(_camPos.x + _dir.x * camT, _camPos.y + _dir.y * camT, _camPos.z + _dir.z * camT);
    // ensure the aim point is not behind the muzzle line start
    let mdx = _aim.x - _muzzle.x, mdy = _aim.y - _muzzle.y, mdz = _aim.z - _muzzle.z;
    let mLen = Math.hypot(mdx, mdy, mdz);
    if (mLen < 0.5) { mdx = _dir.x; mdy = _dir.y; mdz = _dir.z; mLen = 1; }
    const dx = mdx / mLen, dy = mdy / mLen, dz = mdz / mLen;
    // don't let the muzzle be behind a wall (e.g. camera clipped inside something)
    const muzzleInside = g.map.raycast({ x: _muzzle.x, y: _muzzle.y, z: _muzzle.z }, { x: -dx, y: Math.abs(dy) + 0.01, z: -dz }, 0.75, { noGround: true });
    const origin = muzzleInside.hit ? { x: _camPos.x, y: _camPos.y, z: _camPos.z } : { x: _muzzle.x, y: _muzzle.y, z: _muzzle.z };
    const worldHit = g.map.raycast(origin, { x: dx, y: dy, z: dz }, spec.range, { noGround: false });
    let hitT = worldHit.hit ? worldHit.dist : spec.range;
    let hitBot = null, hitPart = null, hitVeh = null;
    if (!g.isGuest) {
      for (const b of g.bots) {
        if (!b || b.dead || b.team === p.team) continue;
        const h = raycastEntity(origin, { x: dx, y: dy, z: dz }, hitT, b);
        if (h && h.t < hitT) { hitT = h.t; hitBot = b; hitPart = h.part; }
      }
      // Vehicle rounds also stop on other vehicle hulls (enemy armor and neutral cars).
      const vh = g.vehicles?.raycast(origin, { x: dx, y: dy, z: dz }, hitT, { ignore: veh });
      if (vh?.hit && vh.vehicle && vh.dist < hitT) { hitT = vh.dist; hitBot = null; hitPart = null; hitVeh = vh.vehicle; }
    }
    const endT = hitT;
    _v2.set(origin.x + dx * endT, origin.y + dy * endT, origin.z + dz * endT);
    const end = { x: _v2.x, y: _v2.y, z: _v2.z };
    // tracer / muzzle flash
    g.effects?.tracer(_muzzle, end, spec.weapon === 'mg' ? 0xffd489 : 0xffc16a, spec.weapon === 'mg' ? 1.25 : 2.0);
    g.effects?.muzzleFlash(_muzzle, 0xffc27a, spec.weapon === 'mg' ? 1.1 : (spec.weapon === 'cannon' ? 2.4 : 1.8));
    g.audio?.playVehicleGun?.(spec.weapon === 'cannon' ? 'cannon' : spec.weapon === 'autocannon' ? 'autocannon' : 'mg', { volume: 1 });
    g.input.rumble?.(spec.weapon === 'mg' ? 0.22 : 0.55, spec.weapon === 'mg' ? 0.14 : 0.4, 65);
    p.shake = Math.min(2.2, p.shake + spec.shake);
    p.camKickPitch += spec.recoil * (0.65 + Math.random() * 0.5);
    p.camKickYaw += (Math.random() * 2 - 1) * spec.recoil * 0.35;
    g.emitNoise?.(veh.x, veh.z, spec.noiseR, 'alpha');
    g.lastCombatT = g.time;
    p.shotsFired++;
    let anyHit = false, anyKill = false, anyHead = false;
    const baseInfo = { from: p, attacker: 'player', team: p.team, weapon: spec.gunName, weaponId: 'veh_' + spec.id };
    if (hitBot) {
      const wasAlive = !hitBot.dead;
      const head = hitPart === 'head';
      const dmg = spec.dmg * (head ? spec.directHeadMult : 1);
      hitBot.takeDamage(dmg, { ...baseInfo, part: hitPart, headshot: head, dir: { x: dx, y: dy, z: dz }, point: end });
      g.effects?.bloodBurst(end, { x: dx, y: dy, z: dz }, head || spec.weapon !== 'mg');
      anyHit = true; if (head) anyHead = true; if (wasAlive && hitBot.dead) anyKill = true;
    }
    if (hitVeh) {
      g.vehicles.damageVehicle(hitVeh, spec.dmg * 0.85, { ...baseInfo, point: end });
      g.effects?.sparks(end, -dx, -dy, -dz, 0xffc27a, 8, 4.5);
      anyHit = true; if (spec.weapon === 'mg') anyKill = anyKill || !hitVeh.alive;
    }
    const explosive = spec.splash > 0;
    if (explosive) {
      const blastPoint = hitBot ? { x: hitBot.x, y: Math.max(0.4, end.y), z: hitBot.z }
        : (worldHit.hit || hitVeh) ? end : { x: _aim.x, y: Math.max(0.3, _aim.y), z: _aim.z };
      // if no world, bot or vehicle hit within range, explode at the camera aim point even if beyond range
      if (!hitBot && !worldHit.hit && !hitVeh) { blastPoint.x = _aim.x; blastPoint.y = Math.max(0.3, _aim.y); blastPoint.z = _aim.z; }
      g.effects?.cannonBlast?.(blastPoint, spec.weapon === 'cannon' ? 1.35 : 0.82);
      g.building?.damageInRadius(blastPoint.x, blastPoint.y, blastPoint.z, spec.splash, spec.splashDmg * 1.7, { from: p, attacker: 'player', team: p.team, weapon: spec.gunName });
      g.audio?.playVehicleGun?.(spec.weapon === 'cannon' ? 'cannonBlast' : 'explosion', { volume: 1, x: blastPoint.x, z: blastPoint.z });
      p.shake = Math.min(2.4, p.shake + (spec.weapon === 'cannon' ? 0.6 : 0.25));
      for (const b of g.bots) {
        if (!b || b.dead || b.team === p.team || b === hitBot) continue;
        const bd = Math.hypot(b.x - blastPoint.x, b.y + 1.0 - blastPoint.y, b.z - blastPoint.z);
        if (bd > spec.splash + 0.6) continue;
        const fall = clamp01(1 - Math.max(0, bd - 0.7) / spec.splash);
        if (fall <= 0.05) continue;
        const wasAlive = !b.dead;
        b.spawnProtect = 0;
        b.takeDamage(spec.splashDmg * fall, { ...baseInfo, part: 'body', headshot: false, dir: { x: dx, y: 0.25, z: dz }, point: { x: b.x, y: 1.1, z: b.z } });
        g.effects?.bloodBurst({ x: b.x, y: 1.1, z: b.z }, { x: dx, y: 0.4, z: dz }, true);
        anyHit = true; if (wasAlive && b.dead) anyKill = true;
      }
    }
    if (!hitBot && worldHit.hit) {
      const n = { x: worldHit.nx, y: worldHit.ny, z: worldHit.nz };
      if (worldHit.collider?.piece) g.building?.damagePiece(worldHit.collider.piece, spec.dmg, { from: p, attacker: 'player', team: p.team, weapon: spec.gunName, point: end });
      if (worldHit.tag === 'metal' || worldHit.tag === 'door' || worldHit.tag === 'container' || worldHit.tag === 'vehicle' || worldHit.tag === 'train') g.effects?.sparks(end, n.x, n.y, n.z, 0xffc27a, explosive ? 12 : 5, 4);
      else g.effects?.dust(end, n.x, n.y, n.z, 0x9aa2ad, explosive ? 8 : 3);
      if (spec.weapon === 'mg') g.effects?.bulletHole(end, n.x, n.y, n.z);
    }
    if (anyHit) {
      p.shotsHit++;
      g.audio?.playHit?.(anyHead, anyKill);
      if (anyKill) g.audio?.playKill?.();
      g.notifyHit?.({ headshot: anyHead, kill: anyKill, point: end, target: hitBot, damage: spec.dmg });
    }
  }

  // ---------------------------------------------------------------- damage / respawn
  damageVehicle(veh, amount, opts = {}) {
    if (!veh.alive) return;
    if (opts.from) veh.lastAttacker = opts.from;
    if (opts.team) veh.lastTeam = opts.team;
    else if (opts.from?.team) veh.lastTeam = opts.from.team;
    veh.hp = Math.max(0, veh.hp - amount);
    veh.lastDamageT = this.game.time;
    if (veh.hp <= 0) { this._explode(veh, opts); return; }
    if (!opts.crash) {
      veh.hitFlash = 1;
      const p = this.game.player;
      if (veh === this.current) { p.dmgPulse = Math.min(1.2, p.dmgPulse + 0.14 + amount / 220); }
      if ((veh.impactCd || 0) <= 0) {
        veh.impactCd = 0.18;
        this.game.audio?.playArmorHit?.();
        this.game.effects?.sparks({ x: veh.x + (Math.random() - 0.5) * 1.4, y: 1.5 + Math.random() * 0.6, z: veh.z + (Math.random() - 0.5) * 1.4 }, 0, 1, 0, 0xffc27a, 4, 3.2, 0.28);
      }
    }
  }
  _explode(veh, opts = {}) {
    const g = this.game, p = g.player;
    const wasCurrent = this.current === veh;
    // Credit the real attacker (player or bot); a self-inflicted crash must not count as the player's kill.
    const crash = !!opts.crash;
    const attacker = crash ? null : (opts.from || veh.lastAttacker || p);
    // Crashes use the driver's team so the blast spares allies while the ejected driver still takes damage.
    const blastTeam = opts.team || (crash ? (p.team || 'neutral') : veh.lastTeam) || attacker?.team || 'neutral';
    const byPlayer = !crash && (attacker === p || opts.attacker === 'player');
    veh.alive = false; veh.destroyed = true; veh.hp = 0; veh.respawnT = 42; veh.speed = 0; veh.reloading = false;
    const bx = veh.x, bz = veh.z;
    // charred husk
    veh.bodyMat.color.setHex(0x1c1b1a); veh.bodyMat.emissive.setHex(0x2a0d05); veh.bodyMat.emissiveIntensity = 0.4;
    veh.turret.rotation.z = 0.12; veh.turret.position.y -= 0.12;
    g.effects?.cannonBlast?.({ x: bx, y: 1.4, z: bz }, 1.9);
    g.audio?.playVehicleGun?.('cannonBlast', { volume: 1, x: bx, z: bz });
    g.building?.damageInRadius(bx, 1.2, bz, 8.0, 170, { from: attacker, attacker: byPlayer ? 'player' : (attacker?.name || 'vehicle'), team: blastTeam, weapon: 'VEHICLE EXPLOSION' });
    if (wasCurrent) {
      this.exitVehicle({ silent: true, showWeapon: false });
      g.banner?.('VEHICLE DESTROYED', 'Ejected. Another vehicle will be returned to the motor pool.', 2.6);
      g.notify?.('VEHICLE DESTROYED', 'warn');
      if (g.vm) { g.vm.setVisible(false); g.vm.setWeapon?.(p.primaryId); }
    }
    // Blast hurts everyone outside the attacker's team. Only player kills produce hit markers.
    for (const b of g.bots) {
      if (!b || b.dead || b.team === blastTeam) continue;
      const d = Math.hypot(b.x - bx, b.z - bz);
      if (d < 7.5) {
        const wasAlive = !b.dead;
        b.spawnProtect = 0;
        const dmg = 130 * (1 - d / 8.5);
        b.takeDamage(dmg, { from: attacker, attacker: byPlayer ? 'player' : (attacker?.name || 'vehicle'), team: blastTeam, weapon: 'VEHICLE EXPLOSION', headshot: false, point: { x: b.x, y: 1.1, z: b.z } });
        if (byPlayer && wasAlive && b.dead) g.notifyHit?.({ headshot: false, kill: true, damage: dmg });
      }
    }
    if (attacker !== p && blastTeam !== p.team && !p.dead) {
      const pd = Math.hypot(p.x - bx, p.y + 1 - 1.4, p.z - bz);
      if (pd < 7.5) p.takeDamage(36 * (1 - pd / 8.5), { ignoreVehicle: true, from: attacker, team: blastTeam, weapon: 'VEHICLE EXPLOSION' });
    } else if (wasCurrent && !p.dead) p.takeDamage(36, { ignoreVehicle: true, weapon: 'VEHICLE EXPLOSION' });
    g.input.rumble?.(0.8, 0.5, 220);
  }

  // ---------------------------------------------------------------- per-frame manager update
  update(dt) {
    const g = this.game, p = g.player, input = g.input, map = g.map;
    // idle / respawn updates
    for (const veh of this.vehicles) {
      if (veh === this.current) continue;
      veh.hitFlash = Math.max(0, veh.hitFlash - dt * 4);
      veh.entering = Math.max(0, veh.entering - dt);
      if (!veh.alive) {
        veh.respawnT -= dt;
        if (veh.respawnT <= 0) {
          // Delay the return while somebody or a built wall occupies the motor-pool spot.
          const h = veh.home, pr = veh.spec.radius + 0.6;
          let blocked = Math.hypot(p.x - h.x, p.z - h.z) < pr;
          if (!blocked) for (const b of g.bots) if (b && !b.dead && Math.hypot(b.x - h.x, b.z - h.z) < pr) { blocked = true; break; }
          if (!blocked) {
            const hr = veh.spec.capR + 0.5, hb = veh.spec.capOff + hr;
            // Long axis runs along -sin(yaw), -cos(yaw); test both hull ends plus the centre.
            const ax = -Math.sin(h.yaw) * hb, az = -Math.cos(h.yaw) * hb;
            blocked = map.isBlocked(h.x, h.z, 0.4, 0) || map.isBlocked(h.x + ax, h.z + az, 0.4, 0) || map.isBlocked(h.x - ax, h.z - az, 0.4, 0);
          }
          if (!blocked) {
            const hr = veh.spec.capR + 0.3;
            for (const off of [-veh.spec.capOff, veh.spec.capOff]) {
              const cp = this._circlePos(veh, h.x, h.z, h.yaw, off);
              map.eachColliderNear(cp.x - hr, cp.x + hr, cp.z - hr, cp.z + hr, (c) => {
                if (blocked || !c.active || !c.piece || c.maxY <= 0.3 || c.minY > 2.2) return;
                const cx = clamp(cp.x, c.minX, c.maxX), cz = clamp(cp.z, c.minZ, c.maxZ);
                if (Math.hypot(cp.x - cx, cp.z - cz) < hr) blocked = true;
              });
            }
          }
          if (!blocked) this._respawn(veh); else veh.respawnT = 1.5;
        }
        continue;
      }
      veh.speed = damp(veh.speed, 0, 3.2, dt);
      if (veh.speed !== 0) { veh.x += -Math.sin(veh.yaw) * veh.speed * dt; veh.z += -Math.cos(veh.yaw) * veh.speed * dt; }
      veh.turret.rotation.y = damp(veh.turret.rotation.y, 0, 5, dt);
      veh.turret.rotation.x = damp(veh.turret.rotation.x, 0, 5, dt);
      veh.fireCd = Math.max(0, veh.fireCd - dt); veh.impactCd = Math.max(0, veh.impactCd - dt);
      if (veh.reloading) { veh.reloadT -= dt; if (veh.reloadT <= 0) { veh.reloading = false; veh.mag = veh.spec.mag; } }
      if (veh.hp < veh.maxHp && g.time - veh.lastDamageT > 9 && veh !== this.current) veh.hp = Math.min(veh.maxHp, veh.hp + 5 * dt);
      veh.group.position.set(veh.x, 0, veh.z); veh.group.rotation.y = veh.yaw;
    }
    // interact to enter / exit
    if (!p.dead) {
      if (input.wasPressed('interact')) {
        if (this.current) { this.exitVehicle(); }
        else if (!g.building?.blocksWeapon && this.nearVeh && this.nearVeh.entering <= 0) { this.enterVehicle(this.nearVeh); }
      }
    }
    // nearest vehicle prompt (on foot)
    if (!this.current && !p.dead) {
      let best = null, bd = Infinity;
      for (const veh of this.vehicles) {
        if (!veh.alive) continue;
        if (veh.team && veh.team !== 'neutral' && p.team && veh.team !== p.team) continue;
        if (g.isGuest) continue;
        const d = Math.hypot(p.x - veh.x, p.z - veh.z);
        const reach = veh.spec.radius + 3.0;
        if (d < reach && d < bd && !map.rayBlocked(p.x, p.y + 1.0, p.z, veh.x, 1.1, veh.z)) { bd = d; best = veh; }
      }
      this.nearVeh = best;
    } else if (this.current) this.nearVeh = null;
    if (!this.current) g.audio?.setEngine?.(false, 0, 0);
  }
  _respawn(veh) {
    veh.alive = true; veh.destroyed = false; veh.hp = veh.maxHp; veh.x = veh.home.x; veh.z = veh.home.z; veh.yaw = veh.home.yaw; veh.speed = 0;
    // A respawned vehicle must not carry an old attacker into a later crash explosion.
    veh.lastAttacker = null; veh.lastTeam = null; veh.entering = 0;
    veh.mag = veh.spec.mag; veh.reloading = false; veh.reloadT = 0; veh.fireCd = 0; veh.impactCd = 0;
    veh.bodyMat.color.copy(veh.bodyHome); veh.bodyMat.emissive.setHex(0x000000); veh.bodyMat.emissiveIntensity = 1;
    veh.turret.rotation.set(0, 0, 0); veh.turret.position.y = veh.turretY; veh.group.visible = true;
    veh.group.position.set(veh.x, 0, veh.z); veh.group.rotation.set(0, veh.yaw, 0);
    this.game.audio?.playStinger?.('waveStart');
    this.game.notify?.(`${veh.spec.short} RETURNED TO SERVICE`, 'ok');
  }

  getHudState() {
    const veh = this.current; if (!veh) return null;
    const s = veh.spec;
    return {
      name: s.name, className: s.className, speed: Math.round(Math.abs(veh.speed) * 3.6),
      hp: Math.ceil(veh.hp), maxHp: veh.maxHp, hpPct: clamp01(veh.hp / veh.maxHp),
      gunName: s.gunName, mag: veh.mag, magSize: s.mag,
      reloading: veh.reloading, reloadPct: veh.reloading ? clamp01(1 - veh.reloadT / s.reload) : 0,
      aiming: this.aimBlend > 0.5, reversing: veh.speed < -0.3, lowArmor: veh.hp / veh.maxHp < 0.3,
    };
  }
}
