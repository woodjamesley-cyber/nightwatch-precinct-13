// Drivable armed vehicles: Humvee, technical, APC and tank with third-person camera, mounted guns and armor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { raycastEntity } from './combat.js';
import { ASSAULT_VEHICLE_SPAWNS } from './world/citydata.js';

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
    this.baseMats = {
      tire: std({ color: 0x0b0c0e, roughness: 0.96, metalness: 0.0 }),
      hub: std({ color: 0x343b42, roughness: 0.5, metalness: 0.65 }),
      glass: std({ color: 0x0b1620, roughness: 0.12, metalness: 0.62, emissive: 0x0b1822, emissiveIntensity: 0.55 }),
      dark: std({ color: 0x15191d, roughness: 0.62, metalness: 0.5 }),
      steel: std({ color: 0x444b53, roughness: 0.5, metalness: 0.62 }),
      gun: std({ color: 0x14181c, roughness: 0.42, metalness: 0.78 }),
      olive: std({ map: T.metalPainted, color: 0x667052, roughness: 0.7, metalness: 0.25 }),
      oliveDark: std({ color: 0x343b2d, roughness: 0.78, metalness: 0.2 }),
      tan: std({ map: T.metalPainted, color: 0xa39272, roughness: 0.72, metalness: 0.22 }),
      tanDark: std({ color: 0x5f5746, roughness: 0.82, metalness: 0.18 }),
      apcGreen: std({ map: T.metalPainted, color: 0x67705e, roughness: 0.68, metalness: 0.3 }),
      tankTan: std({ map: T.metalPainted, color: 0x8a8068, roughness: 0.7, metalness: 0.3 }),
      light: basic(0xfff0c9), tail: basic(0xff2a1e), amber: basic(0xffb02e),
    };
    const glow = (color, opacity) => new THREE.SpriteMaterial({ map: U.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
    this.glowWarm = glow(0xffe0ac, 0.4); this.glowRed = glow(0xff3a22, 0.26); this.glowAmber = glow(0xffb02e, 0.34);
  }
  _gBox(w, h, d) {
    const key = `b|${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
    let g = this._geo.get(key); if (!g) { g = new THREE.BoxGeometry(w, h, d); this._geo.set(key, g); } return g;
  }
  _gCyl(rt, rb, h, seg) {
    const key = `c|${rt.toFixed(2)}|${rb.toFixed(2)}|${h.toFixed(2)}|${seg}`;
    let g = this._geo.get(key); if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg); this._geo.set(key, g); } return g;
  }
  _b(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(this._gBox(w, h, d), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  }
  _c(parent, mat, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(this._gCyl(rt, rb, h, seg), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  }
  _sprite(parent, mat, x, y, z, sx, sy) {
    const s = new THREE.Sprite(mat); s.position.set(x, y, z); s.scale.set(sx, sy, 1); parent.add(s); return s;
  }
  _wheel(g, wheels, matTire, matHub, x, y, z, r, w) {
    const wm = this._c(g, matTire, r, r, w, 14, x, y, z, 0, 0, Math.PI / 2);
    this._c(g, matHub, r * 0.48, r * 0.48, w + 0.03, 10, x + Math.sign(x) * 0.015, y, z, 0, 0, Math.PI / 2);
    wheels.push(wm); return wm;
  }

  // ---------------------------------------------------------------- model builders
  _buildHumvee(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    this._b(g, B.dark, 2.26, 0.24, 4.72, 0, 0.62, 0);
    this._b(g, body, 2.25, 0.6, 4.66, 0, 0.98, 0);
    this._b(g, body, 2.12, 0.46, 1.35, 0, 1.34, -1.7);
    this._b(g, B.dark, 1.72, 0.36, 0.07, 0, 1.24, -2.4);
    for (const sx of [-0.55, 0, 0.55]) this._b(g, B.steel, 0.1, 0.3, 0.05, sx, 1.24, -2.44);
    this._b(g, B.dark, 2.24, 0.24, 0.22, 0, 0.74, -2.4);
    this._b(g, B.dark, 2.24, 0.24, 0.22, 0, 0.74, 2.4);
    this._b(g, body, 2.12, 0.52, 2.72, 0, 1.44, 0.28);
    this._b(g, body, 2.06, 0.8, 2.52, 0, 2.02, 0.36);
    this._b(g, body, 2.1, 0.1, 2.68, 0, 2.44, 0.36);
    this._b(g, B.glass, 1.86, 0.64, 0.06, 0, 2.02, -1.0, -0.3);
    for (const sx of [-1.035, 1.035]) {
      this._b(g, B.glass, 0.05, 0.5, 0.78, sx, 2.06, -0.26);
      this._b(g, B.glass, 0.05, 0.5, 0.74, sx, 2.06, 0.68);
      this._b(g, B.dark, 0.09, 0.12, 0.16, sx * 1.06, 1.96, -1.02); // mirrors
      this._b(g, B.steel, 0.04, 0.42, 0.08, sx * 1.07, 1.62, -0.26); // door handle strips
    }
    this._b(g, body, 2.06, 1.2, 0.1, 0, 1.7, 1.68);
    this._b(g, B.glass, 1.5, 0.46, 0.06, 0, 2.06, 1.72);
    this._b(g, B.dark, 1.72, 0.08, 1.25, 0, 2.52, 1.08);
    this._b(g, B.oliveDark, 1.25, 0.3, 0.72, 0, 2.68, 1.2);
    this._b(g, B.steel, 0.08, 0.2, 4.3, 1.15, 0.82, 0);
    this._b(g, B.steel, 0.08, 0.2, 4.3, -1.15, 0.82, 0);
    for (const sx of [-1.08, 1.08]) for (const wz of [-1.5, 1.45]) this._b(g, B.dark, 0.3, 0.12, 1.3, sx, 1.16, wz);
    for (const sx of [-1.04, 1.04]) for (const wz of [-1.5, 1.45]) this._wheel(g, wheels, B.tire, B.hub, sx, 0.56, wz, 0.56, 0.4);
    for (const sx of [-0.78, 0.78]) {
      this._b(g, B.light, 0.32, 0.16, 0.06, sx, 1.3, -2.37);
      this._b(g, B.tail, 0.28, 0.14, 0.06, sx, 1.26, 2.36);
      this._sprite(g, this.glowWarm, sx, 1.3, -2.56, 1.35, 0.95);
      this._sprite(g, this.glowRed, sx, 1.26, 2.5, 0.7, 0.5);
    }
    this._c(g, B.dark, 0.015, 0.015, 2.0, 5, -0.86, 3.2, 1.35);
    this._b(g, B.dark, 0.5, 0.1, 0.22, 0, 2.55, -0.35); // lens bar mount
    const turret = new THREE.Group(); turret.position.set(0, 2.5, 0.15); g.add(turret);
    this._c(turret, B.steel, 0.5, 0.55, 0.14, 12, 0, 0.08, 0);
    this._b(turret, B.oliveDark, 0.36, 0.34, 0.42, 0, 0.32, 0.08);
    this._b(turret, body, 1.22, 0.5, 0.07, 0, 0.62, -0.24, 0.1);
    this._b(turret, B.gun, 0.22, 0.24, 1.15, 0, 0.68, -0.48);
    this._c(turret, B.gun, 0.06, 0.07, 1.95, 9, 0, 0.7, -1.7, Math.PI / 2);
    this._c(turret, B.gun, 0.095, 0.095, 0.28, 9, 0, 0.7, -2.55, Math.PI / 2);
    this._b(turret, B.oliveDark, 0.34, 0.3, 0.36, -0.33, 0.56, -0.08);
    this._b(turret, B.dark, 0.34, 0.08, 0.08, 0, 0.68, 0.26);
    for (const sx of [-0.12, 0.12]) this._b(turret, B.dark, 0.06, 0.2, 0.06, sx, 0.58, 0.26);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.7, -2.7); turret.add(muzzle);
    return { group: g, turret, muzzle, wheels };
  }

  _buildTechnical(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    this._b(g, B.dark, 1.86, 0.22, 4.55, 0, 0.56, 0);
    this._b(g, body, 1.92, 0.52, 4.5, 0, 0.9, 0);
    this._b(g, body, 1.82, 0.42, 1.35, 0, 1.28, -1.55);
    this._b(g, B.dark, 1.45, 0.28, 0.07, 0, 1.2, -2.26);
    this._b(g, B.dark, 1.95, 0.2, 0.2, 0, 0.66, -2.28); this._b(g, B.dark, 1.95, 0.2, 0.2, 0, 0.68, 2.28);
    // cab
    this._b(g, body, 1.82, 0.86, 1.55, 0, 1.57, -0.92);
    this._b(g, body, 1.84, 0.1, 1.64, 0, 2.03, -0.9);
    this._b(g, B.glass, 1.58, 0.56, 0.06, 0, 1.68, -1.7, -0.25);
    this._b(g, B.glass, 0.05, 0.46, 0.82, 0.915, 1.68, -0.92); this._b(g, B.glass, 0.05, 0.46, 0.82, -0.915, 1.68, -0.92);
    this._b(g, B.glass, 1.45, 0.42, 0.05, 0, 1.7, -0.14);
    // bed
    this._b(g, B.tanDark, 1.82, 0.38, 2.15, 0, 1.12, 1.04);
    this._b(g, body, 0.08, 0.42, 2.2, 0.9, 1.42, 1.04); this._b(g, body, 0.08, 0.42, 2.2, -0.9, 1.42, 1.04);
    this._b(g, body, 1.86, 0.42, 0.08, 0, 1.42, 2.1);
    this._b(g, B.dark, 1.7, 0.09, 0.09, 0, 2.36, -0.26); // roll bar top
    for (const sx of [-0.82, 0.82]) { this._b(g, B.dark, 0.08, 0.74, 0.08, sx, 2.14, -0.3); this._b(g, B.dark, 0.08, 0.08, 0.7, sx, 2.3, -0.02, 0.35); }
    for (const sx of [-0.97, 0.97]) for (const wz of [-1.42, 1.36]) this._b(g, B.dark, 0.26, 0.1, 1.08, sx, 1.0, wz);
    for (const sx of [-0.92, 0.92]) for (const wz of [-1.42, 1.36]) this._wheel(g, wheels, B.tire, B.hub, sx, 0.44, wz, 0.44, 0.32);
    for (const sx of [-0.66, 0.66]) {
      this._b(g, B.light, 0.28, 0.15, 0.06, sx, 1.16, -2.23);
      this._b(g, B.tail, 0.24, 0.14, 0.06, sx, 1.14, 2.24);
      this._sprite(g, this.glowWarm, sx, 1.16, -2.4, 1.2, 0.85);
      this._sprite(g, this.glowRed, sx, 1.14, 2.36, 0.6, 0.45);
    }
    const turret = new THREE.Group(); turret.position.set(0, 1.55, 0.92); g.add(turret);
    this._c(turret, B.steel, 0.18, 0.24, 0.62, 8, 0, 0.25, 0);
    this._b(turret, B.dark, 0.4, 0.2, 0.4, 0, 0.55, 0);
    this._b(turret, B.tanDark, 0.92, 0.58, 0.06, 0, 0.78, -0.2, 0.08); // gun shield
    this._b(turret, B.gun, 0.18, 0.18, 1.1, 0, 0.8, -0.42);
    this._c(turret, B.gun, 0.05, 0.06, 1.7, 8, 0, 0.82, -1.35, Math.PI / 2);
    this._c(turret, B.gun, 0.085, 0.085, 0.24, 8, 0, 0.82, -2.12, Math.PI / 2);
    this._b(turret, B.oliveDark, 0.3, 0.28, 0.32, 0.3, 0.66, -0.05);
    this._b(turret, B.dark, 0.28, 0.07, 0.07, 0, 0.78, 0.22);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.82, -2.28); turret.add(muzzle);
    return { group: g, turret, muzzle, wheels };
  }

  _buildApc(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    this._b(g, B.dark, 2.6, 0.34, 7.0, 0, 0.62, 0);
    this._b(g, body, 2.8, 0.72, 7.05, 0, 1.02, 0);
    this._b(g, body, 2.56, 0.62, 6.3, 0, 1.62, 0.15);
    this._b(g, body, 2.48, 0.62, 1.25, 0, 1.26, -3.15, 0.42); // sloped nose
    this._b(g, body, 2.5, 0.5, 1.1, 0, 1.26, 3.16, -0.35);
    this._b(g, B.dark, 2.3, 0.2, 0.25, 0, 0.74, -3.55); this._b(g, B.dark, 2.3, 0.2, 0.25, 0, 0.74, 3.55);
    for (const sx of [-1.41, 1.41]) {
      this._b(g, B.dark, 0.14, 0.46, 6.5, sx, 0.92, 0);
      for (const wz of [-2.25, -1.1, 1.1, 2.25]) this._b(g, body, 0.26, 0.12, 1.0, sx * 0.98, 1.38, wz);
    }
    for (const sx of [-1.36, 1.36]) for (const wz of [-2.25, -1.1, 1.1, 2.25]) this._wheel(g, wheels, B.tire, B.hub, sx, 0.58, wz, 0.58, 0.4);
    // hatches, vision blocks, stowage
    this._b(g, B.steel, 0.8, 0.08, 0.8, 1.25, 1.96, 2.35); this._b(g, B.steel, 0.8, 0.08, 0.8, -1.25, 1.96, 2.35);
    for (const sx of [-0.82, 0.82]) for (const wz of [-2.7, 2.2, 2.75]) this._b(g, B.glass, 0.42, 0.18, 0.06, sx, 1.72, wz * 0.999 - 0.02, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
    this._b(g, B.oliveDark, 1.5, 0.28, 1.0, 0, 2.02, 2.75);
    for (const sx of [-0.86, 0.86]) {
      this._b(g, B.light, 0.34, 0.16, 0.06, sx, 1.18, -3.68);
      this._b(g, B.tail, 0.28, 0.14, 0.06, sx, 1.2, 3.58);
      this._sprite(g, this.glowWarm, sx, 1.18, -3.86, 1.4, 1.0);
      this._sprite(g, this.glowRed, sx, 1.2, 3.72, 0.7, 0.5);
    }
    this._c(g, B.dark, 0.015, 0.015, 1.9, 5, -0.9, 2.9, 2.0);
    const turret = new THREE.Group(); turret.position.set(0, 1.93, -0.55); g.add(turret);
    this._c(turret, body, 0.42, 0.78, 0.36, 10, 0, 0.2, 0);
    this._b(turret, B.oliveDark, 1.42, 0.44, 1.65, 0, 0.58, 0.0);
    this._b(turret, body, 0.5, 0.36, 1.0, 0.72, 0.56, -0.1, 0, 0, -0.25);
    this._b(turret, body, 0.5, 0.36, 1.0, -0.72, 0.56, -0.1, 0, 0, 0.25);
    this._b(turret, B.gun, 0.3, 0.26, 0.7, 0, 0.6, -0.95);
    this._c(turret, B.gun, 0.075, 0.085, 2.9, 9, 0, 0.64, -2.15, Math.PI / 2);
    this._c(turret, B.gun, 0.115, 0.115, 0.34, 9, 0, 0.64, -3.52, Math.PI / 2);
    this._b(turret, B.oliveDark, 0.5, 0.2, 0.7, 0.55, 0.88, 0.2);
    this._b(turret, B.light, 0.16, 0.14, 0.08, 0.55, 0.9, -0.18);
    this._sprite(turret, this.glowWarm, 0.55, 0.9, -0.28, 1.1, 0.8);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.64, -3.75); turret.add(muzzle);
    return { group: g, turret, muzzle, wheels };
  }

  _buildTank(spec, body) {
    const B = this.baseMats, g = new THREE.Group(), wheels = [];
    this._b(g, B.tire, 0.68, 1.12, 7.1, 1.58, 0.68, 0); this._b(g, B.tire, 0.68, 1.12, 7.1, -1.58, 0.68, 0);
    this._b(g, B.steel, 2.8, 0.75, 6.55, 0, 0.86, 0);
    this._b(g, body, 3.38, 0.52, 6.0, 0, 1.42, 0);
    this._b(g, body, 3.3, 0.5, 1.35, 0, 1.16, -3.15, 0.42);
    this._b(g, body, 3.25, 0.44, 1.25, 0, 1.2, 3.05, -0.3);
    this._b(g, body, 0.14, 0.58, 6.2, 1.84, 1.22, 0); this._b(g, body, 0.14, 0.58, 6.2, -1.84, 1.22, 0);
    this._b(g, B.dark, 2.9, 0.16, 0.24, 0, 0.86, -3.62); this._b(g, B.dark, 2.9, 0.16, 0.24, 0, 0.86, 3.52);
    for (const sx of [-1.58, 1.58]) for (let i = 0; i < 5; i++) {
      const wz = -2.45 + i * 1.22;
      this._wheel(g, wheels, B.tire, B.hub, sx * 1.22, 0.6, wz, 0.4, 0.24);
    }
    // engine deck & stowage
    this._b(g, B.steel, 2.3, 0.14, 1.2, 0, 1.75, 2.5);
    for (const sx of [-0.8, -0.27, 0.27, 0.8]) this._b(g, B.dark, 0.32, 0.05, 0.9, sx, 1.83, 2.5);
    this._b(g, B.oliveDark, 2.6, 0.22, 0.75, 0, 1.82, 3.1);
    for (const sx of [-1.02, 1.02]) {
      this._b(g, B.light, 0.34, 0.16, 0.06, sx, 1.36, -3.74);
      this._sprite(g, this.glowWarm, sx, 1.36, -3.94, 1.5, 1.05);
    }
    const turret = new THREE.Group(); turret.position.set(0, 1.72, 0.12); g.add(turret);
    this._c(turret, body, 1.1, 1.35, 0.2, 12, 0, 0.1, 0.1);
    this._b(turret, body, 2.15, 0.22, 2.85, 0, 0.22, 0.05);
    this._b(turret, body, 1.82, 0.5, 2.1, 0, 0.5, 0.15);
    this._b(turret, body, 0.42, 0.44, 2.25, 1.02, 0.46, 0.2, 0, 0, -0.14);
    this._b(turret, body, 0.42, 0.44, 2.25, -1.02, 0.46, 0.2, 0, 0, 0.14);
    this._b(turret, B.gun, 0.54, 0.36, 0.6, 0, 0.5, -1.15);
    this._c(turret, B.gun, 0.135, 0.155, 4.7, 10, 0, 0.53, -3.3, Math.PI / 2);
    this._c(turret, B.gun, 0.19, 0.19, 0.55, 10, 0, 0.53, -5.42, Math.PI / 2);
    this._c(turret, body, 0.34, 0.36, 0.22, 10, 0.42, 0.82, 0.55);
    this._b(turret, B.dark, 0.12, 0.12, 0.75, 0.42, 1.0, 0.2);
    this._b(turret, B.steel, 1.7, 0.3, 0.62, 0, 0.44, 1.55);
    this._c(turret, B.dark, 0.02, 0.02, 1.9, 5, -0.82, 1.45, 0.9);
    this._sprite(turret, this.glowAmber, 0.42, 1.05, 0.35, 0.8, 0.6);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.53, -5.75); turret.add(muzzle);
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
    return spawns.map((s) => `${s.type}:${s.x.toFixed(2)},${s.z.toFixed(2)},${(s.yaw || 0).toFixed(3)}`).join('|');
  }
  spawnAll(spawns) {
    const list = spawns || this.game.map.vehicleSpawns || [];
    this._spawnKeyVal = this._spawnKey(list);
    for (const sp of list) {
      const spec = VEHICLE_SPECS[sp.type]; if (!spec) continue;
      const body = this._baseBodyMat(sp.type).clone();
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
      veh.respawnT = 0; veh.fireCd = 0; veh.mag = veh.spec.mag; veh.reloading = false; veh.reloadT = 0; veh.impactCd = 0; veh.lastDamageT = -99; veh.hitFlash = 0;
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

  resolveOnFoot(pos, radius = 0.34) {
    if (!this.vehicles.length) return;
    for (const veh of this.vehicles) {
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

  // ---------------------------------------------------------------- enter / exit
  enterVehicle(veh) {
    if (!veh || !veh.alive || this.current) return;
    const g = this.game, p = g.player;
    if (p.dead) return;
    if (veh.entering > 0) return;
    this.current = veh; veh.entering = 0.25;
    p.yaw = veh.yaw; p.pitch = -0.05; p.camKickPitch = 0; p.camKickYaw = 0;
    p.vx = 0; p.vz = 0; p.sprinting = false; p.crouching = false; p.crouchBlend = 0;
    p.cancelReload?.(); p.reloading = false; p.adsBlend = 0; p.setLight(false); p.nvOn = false; p.nvBlend = 0;
    if (g.vm) { g.vm.setVisible(false); g.vm.setFlashlight?.(false); }
    if (g.building) { g.building.active = false; g.building.harvesting = false; g.building._hideGhost?.(); if (g.building.pickGroup) g.building.pickGroup.visible = false; }
    this.aimBlend = 0; this.enterT = 0.2;
    this.nearVeh = null;
    if (typeof document !== 'undefined') document.body.classList.add('driving');
    g.audio?.setEngine?.(true, 0.05, 0.05);
    g.audio?.playUi?.('confirm');
    g.notify?.(`BOARDED — ${veh.spec.name}`, 'ok');
    g.banner?.(veh.spec.name, `${veh.spec.gunName} · ARMOR ${Math.round(veh.hp)} — USE TO EXIT`, 2.2);
    if (g.touch) g.touch.update({ interactNear: true, driving: true });
  }
  _safeExitPos(veh) {
    const map = this.game.map, cs = Math.cos(veh.yaw), sn = Math.sin(veh.yaw);
    const side = veh.spec.capR + 1.25, back = veh.spec.capOff + veh.spec.capR + 1.0;
    const cands = [
      { x: veh.x + cs * -side, z: veh.z + sn * side },  // world left? local +x is right: (cos yaw, -sin yaw)
      { x: veh.x + cs * side, z: veh.z - sn * side },
      { x: veh.x - Math.sin(veh.yaw) * back, z: veh.z - Math.cos(veh.yaw) * back },
      { x: veh.x + Math.sin(veh.yaw) * back, z: veh.z + Math.cos(veh.yaw) * back },
      { x: veh.x, z: veh.z },
    ];
    // Prefer right side, then left, then rear/front via nearest free spot.
    for (const c of cands) {
      if (!map.isBlocked(c.x, c.z, 0.38)) return c;
      const s = map.findSpawnNear(c.x, c.z, 0.38, 2.6);
      if (s && !map.isBlocked(s.x, s.z, 0.36)) return s;
    }
    return { x: map.play.minX + 1, z: map.play.minZ + 1 };
  }
  exitVehicle(opts = {}) {
    const veh = this.current; if (!veh) return;
    const g = this.game, p = g.player;
    const pos = this._safeExitPos(veh);
    const unsafe = Math.abs(veh.speed) > 7.5;
    p.x = pos.x; p.z = pos.z; p.y = 0; p.vx = 0; p.vz = 0; p.yaw = p.yaw; p.pitch = 0; p.camKickPitch = 0; p.camKickYaw = 0;
    p.adsBlend = 0; p.sprinting = false; p.sprintBlend = 0; p.crouching = false;
    this.current = null; veh.speed *= 0.35; veh.fireCd = 0;
    g.audio?.setEngine?.(false, 0, 0);
    if (typeof document !== 'undefined') document.body.classList.remove('driving');
    if (!opts.silent) {
      if (g.vm && opts.showWeapon !== false && !p.dead) { g.vm.setVisible(true); g.vm.setWeapon?.(p.primaryId); }
      g.audio?.playUi?.('click');
      if (unsafe && !p.dead) p.takeDamage(9, { ignoreVehicle: true, weapon: 'DISMOUNT' });
      if (!p.dead) { p.syncCamera(0.016); g.notify?.('ON FOOT', ''); }
      if (g.touch) g.touch.update({ interactNear: false, driving: false });
    }
    this.nearVeh = null;
  }
  forceExitSilent() {
    if (!this.current) { this.game.audio?.setEngine?.(false, 0, 0); if (typeof document !== 'undefined') document.body.classList.remove('driving'); return; }
    const veh = this.current; veh.speed = 0;
    this.current = null;
    if (this.game.vm && !this.game.player.dead) this.game.vm.setVisible(true);
    this.game.audio?.setEngine?.(false, 0, 0);
    if (typeof document !== 'undefined') document.body.classList.remove('driving');
    this.nearVeh = null; this.aimBlend = 0;
  }
  handlePlayerDeath() {
    if (!this.current) return;
    const veh = this.current; const p = this.game.player;
    const pos = this._safeExitPos(veh);
    p.x = pos.x; p.z = pos.z; p.y = 0; p.vx = 0; p.vz = 0; p.pitch = 0;
    veh.speed = 0; this.current = null;
    this.game.audio?.setEngine?.(false, 0, 0);
    if (typeof document !== 'undefined') document.body.classList.remove('driving');
    this.nearVeh = null; this.aimBlend = 0;
  }
  getPrompt() {
    const p = this.game.player;
    if (p.dead) return null;
    if (this.current) return { near: true, press: true, label: `EXIT ${this.current.spec.short}`, vehicle: true };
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

    // run over hostiles in the vehicle's path
    if (spd > 2.6) {
      const dir = Math.sign(veh.speed);
      for (const b of g.bots) {
        if (!b || b.dead || b.team === p.team) continue;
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

    // model sync
    veh.spin += (veh.speed / 0.5) * dt;
    for (const w of veh.wheels) w.rotation.x = veh.spin;
    veh.group.position.set(veh.x, 0, veh.z);
    veh.group.rotation.set(0, veh.yaw, 0);
    const turretTarget = angDiff(p.yaw, veh.yaw);
    veh.turret.rotation.y = damp(veh.turret.rotation.y, turretTarget, 12, dt);
    veh.group.updateMatrixWorld(true);

    // camera & player sync
    p.x = veh.x; p.z = veh.z; p.y = 0; p.vx = fx * veh.speed; p.vz = fz * veh.speed; p.vy = 0;
    p.sprinting = spd > spec.maxSpeed * 0.72; p.sprintBlend = 0; p.crouching = false; p.crouchBlend = damp(p.crouchBlend, 0, 10, dt);
    p.lean = 0; p.bobAmt = 0;
    this.aimBlend = damp(this.aimBlend, input.isDown('ads') ? 1 : 0, 9, dt);
    p.adsBlend = this.aimBlend;
    const baseFov = g.settings.video.fov;
    const speedNorm = clamp01(spd / spec.maxSpeed);
    const yaw = p.yaw, pitch = clamp(p.pitch, -1.05, 0.62);
    const fx2 = -Math.sin(yaw) * Math.cos(pitch), fy2 = Math.sin(pitch), fz2 = -Math.cos(yaw) * Math.cos(pitch);
    const backX = -fx2, backY = -fy2, backZ = -fz2;
    const pivotY = spec.camPivot + Math.sin(pitch) * 0.5;
    _v1.set(veh.x, pivotY, veh.z);
    let dist = spec.camDist * (1 - 0.3 * this.aimBlend);
    const backDir = _v3.set(backX, backY, backZ).normalize();
    const camHit = g.map.raycast(_v1, backDir, dist, { noGround: true });
    if (camHit.hit && camHit.dist < dist) dist = Math.max(2.3, camHit.dist - 0.35);
    _camPos.set(_v1.x + backDir.x * dist, _v1.y + backDir.y * dist, _v1.z + backDir.z * dist);
    // keep camera above the street
    if (_camPos.y < 0.75) _camPos.y = 0.75;
    const cam = g.camera;
    const t = g.time, sh = p.shake * 0.018;
    cam.position.copy(_camPos);
    cam.rotation.set(
      pitch + p.camKickPitch + Math.sin(t * 41 + 1.3) * sh,
      yaw + p.camKickYaw + Math.sin(t * 37) * sh * 0.8,
      -steer * 0.025 * speedNorm + Math.sin(t * 17) * sh * 0.5,
      'YXZ'
    );
    p.camKickPitch = damp(p.camKickPitch, 0, 6, dt); p.camKickYaw = damp(p.camKickYaw, 0, 6, dt);
    const targetFov = baseFov + 3.5 * speedNorm - (baseFov * 0.14) * this.aimBlend;
    if (!this._fov || Math.abs(this._fov - targetFov) > 0.04) { cam.fov = targetFov; cam.updateProjectionMatrix(); this._fov = targetFov; }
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

  _fireRound(veh) {
    const g = this.game, p = g.player, spec = veh.spec, cam = g.camera;
    _camPos.copy(cam.position);
    const yaw = p.yaw, pitch = p.pitch;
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
    let hitBot = null, hitPart = null;
    if (!g.isGuest) {
      for (const b of g.bots) {
        if (!b || b.dead || b.team === p.team) continue;
        const h = raycastEntity(origin, { x: dx, y: dy, z: dz }, hitT, b);
        if (h && h.t < hitT) { hitT = h.t; hitBot = b; hitPart = h.part; }
      }
    }
    const endT = hitBot ? hitT : hitT;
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
    const explosive = spec.splash > 0;
    if (explosive) {
      const blastPoint = hitBot ? { x: hitBot.x, y: Math.max(0.4, end.y), z: hitBot.z }
        : worldHit.hit ? end : { x: _aim.x, y: Math.max(0.3, _aim.y), z: _aim.z };
      // if no world/bot hit within range, explode at the camera aim point even if beyond range
      if (!hitBot && !worldHit.hit) { blastPoint.x = _aim.x; blastPoint.y = Math.max(0.3, _aim.y); blastPoint.z = _aim.z; }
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
    veh.hp = Math.max(0, veh.hp - amount);
    veh.lastDamageT = this.game.time;
    if (veh.hp <= 0) { this._explode(veh); return; }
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
  _explode(veh) {
    const g = this.game, p = g.player;
    const wasCurrent = this.current === veh;
    veh.alive = false; veh.destroyed = true; veh.hp = 0; veh.respawnT = 42; veh.speed = 0; veh.reloading = false;
    const bx = veh.x, bz = veh.z;
    // charred husk
    veh.bodyMat.color.setHex(0x1c1b1a); veh.bodyMat.emissive.setHex(0x2a0d05); veh.bodyMat.emissiveIntensity = 0.4;
    veh.turret.rotation.z = 0.12; veh.turret.position.y -= 0.12;
    g.effects?.cannonBlast?.({ x: bx, y: 1.4, z: bz }, 1.9);
    g.audio?.playVehicleGun?.('cannonBlast', { volume: 1, x: bx, z: bz });
    g.building?.damageInRadius(bx, 1.2, bz, 8.0, 170, { from: p, attacker: 'player', team: p.team, weapon: 'VEHICLE EXPLOSION' });
    if (wasCurrent) {
      this.exitVehicle({ silent: true, showWeapon: false });
      g.banner?.('VEHICLE DESTROYED', 'Ejected. Another vehicle will be returned to the motor pool.', 2.6);
      g.notify?.('VEHICLE DESTROYED', 'warn');
      if (g.vm && !p.dead) { g.vm.setVisible(true); g.vm.setWeapon?.(p.primaryId); }
    }
    // blast hurts nearby hostiles (player credited)
    for (const b of g.bots) {
      if (!b || b.dead || b.team === p.team) continue;
      const d = Math.hypot(b.x - bx, b.z - bz);
      if (d < 7.5) {
        const wasAlive = !b.dead;
        b.spawnProtect = 0;
        b.takeDamage(130 * (1 - d / 8.5), { from: p, attacker: 'player', team: p.team, weapon: 'VEHICLE EXPLOSION', headshot: false, point: { x: b.x, y: 1.1, z: b.z } });
        if (wasAlive && b.dead) g.notifyHit?.({ headshot: false, kill: true, damage: 130 });
      }
    }
    if (wasCurrent && !p.dead) p.takeDamage(36, { ignoreVehicle: true, weapon: 'VEHICLE EXPLOSION' });
    g.input.rumble?.(0.8, 0.5, 220);
  }

  // ---------------------------------------------------------------- per-frame manager update
  update(dt) {
    const g = this.game, p = g.player, input = g.input, map = g.map;
    // idle / respawn updates
    for (const veh of this.vehicles) {
      if (veh === this.current) continue;
      veh.hitFlash = Math.max(0, veh.hitFlash - dt * 4);
      if (!veh.alive) {
        veh.respawnT -= dt;
        if (veh.respawnT <= 0) this._respawn(veh);
        continue;
      }
      veh.speed = damp(veh.speed, 0, 3.2, dt);
      if (veh.speed !== 0) { veh.x += -Math.sin(veh.yaw) * veh.speed * dt; veh.z += -Math.cos(veh.yaw) * veh.speed * dt; }
      veh.turret.rotation.y = damp(veh.turret.rotation.y, 0, 5, dt);
      veh.fireCd = Math.max(0, veh.fireCd - dt); veh.impactCd = Math.max(0, veh.impactCd - dt);
      if (veh.reloading) { veh.reloadT -= dt; if (veh.reloadT <= 0) { veh.reloading = false; veh.mag = veh.spec.mag; } }
      if (veh.hp < veh.maxHp && g.time - veh.lastDamageT > 9 && veh !== this.current) veh.hp = Math.min(veh.maxHp, veh.hp + 5 * dt);
      veh.group.position.set(veh.x, 0, veh.z); veh.group.rotation.y = veh.yaw;
    }
    // interact to enter / exit
    if (!p.dead) {
      if (input.wasPressed('interact')) {
        if (this.current) { this.exitVehicle(); }
        else if (this.nearVeh && this.nearVeh.entering <= 0) { this.enterVehicle(this.nearVeh); }
      }
    }
    // nearest vehicle prompt (on foot)
    if (!this.current && !p.dead) {
      let best = null, bd = Infinity;
      for (const veh of this.vehicles) {
        if (!veh.alive) continue;
        const d = Math.hypot(p.x - veh.x, p.z - veh.z);
        const reach = veh.spec.radius + 3.0;
        if (d < reach && d < bd) { bd = d; best = veh; }
      }
      this.nearVeh = best;
    } else if (this.current) this.nearVeh = null;
    if (!this.current) g.audio?.setEngine?.(false, 0, 0);
  }
  _respawn(veh) {
    veh.alive = true; veh.destroyed = false; veh.hp = veh.maxHp; veh.x = veh.home.x; veh.z = veh.home.z; veh.yaw = veh.home.yaw; veh.speed = 0;
    veh.mag = veh.spec.mag; veh.reloading = false; veh.reloadT = 0; veh.fireCd = 0; veh.impactCd = 0;
    veh.bodyMat.color.copy(veh.bodyHome); veh.bodyMat.emissive.setHex(0x000000); veh.bodyMat.emissiveIntensity = 1;
    veh.turret.rotation.set(0, 0, 0); veh.turret.position.y = veh.turretY;
    veh.group.position.set(veh.x, 0, veh.z); veh.group.rotation.set(0, veh.yaw, 0);
    this.game.map.findSpawnNear && null;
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
