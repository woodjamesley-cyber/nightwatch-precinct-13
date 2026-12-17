// First-person weapon viewmodels. Rendered in a separate scene/camera after the world.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);
const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function addBox(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m); return m;
}
function addCyl(parent, mat, rTop, rBot, len, x, y, z, rx = Math.PI / 2, ry = 0, rz = 0, seg = 12) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, seg), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m); return m;
}
function addSphere(parent, mat, r, x, y, z, ws = 12, hs = 8) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), mat);
  m.position.set(x, y, z); parent.add(m); return m;
}
function addTorus(parent, mat, R, tube, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 6, 20), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m); return m;
}
function addPlane(parent, mat, w, h, x, y, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); parent.add(m); return m;
}
// Tapered limb (arm) from point a to b.
function addLimb(parent, mat, rNear, rFar, a, b, seg = 10) {
  const dir = b.clone().sub(a); const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rFar, rNear, len, seg), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
  parent.add(m); return m;
}

function makeFlashTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,252,236,1)');
  grad.addColorStop(0.18, 'rgba(255,222,150,0.96)');
  grad.addColorStop(0.45, 'rgba(255,150,60,0.42)');
  grad.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.22;
    const len = i % 2 === 0 ? 62 : 40;
    const wid = 0.11;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,246,214,0.95)' : 'rgba(255,196,110,0.8)';
    g.beginPath();
    g.moveTo(64 + Math.cos(a - wid) * 10, 64 + Math.sin(a - wid) * 10);
    g.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len);
    g.lineTo(64 + Math.cos(a + wid) * 10, 64 + Math.sin(a + wid) * 10);
    g.closePath(); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Runtime tuning per weapon
const TUNING = {
  carbine: { back: 0.03, rotX: 0.034, roll: 0.014, strength: 0.55, adsFov: 0.93, hip: [0.172, -0.086, -0.485], hipRot: [0.026, 0.065, 0.022], ads: [0, -0.006, -0.38], adsRot: [0, 0, 0] },
  smg: { back: 0.024, rotX: 0.026, roll: 0.016, strength: 0.44, adsFov: 0.94, hip: [0.166, -0.082, -0.455], hipRot: [0.026, 0.07, 0.026], ads: [0, -0.006, -0.35], adsRot: [0, 0, 0] },
  shotgun: { back: 0.07, rotX: 0.085, roll: 0.02, strength: 1.05, adsFov: 0.94, hip: [0.176, -0.09, -0.5], hipRot: [0.026, 0.065, 0.026], ads: [0, 0, -0.42], adsRot: [0, 0, 0] },
  dmr: { back: 0.06, rotX: 0.072, roll: 0.015, strength: 1.0, adsFov: 0.92, hip: [0.17, -0.088, -0.485], hipRot: [0.026, 0.065, 0.018], ads: [0, 0, -0.5], adsRot: [0, 0, 0] },
  pistol: { back: 0.034, rotX: 0.06, roll: 0.018, strength: 0.72, adsFov: 0.94, hip: [0.156, -0.08, -0.425], hipRot: [0.024, 0.06, 0.018], ads: [0, 0.003, -0.35], adsRot: [0, 0, 0] },
};

export class ViewModel {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.01, 20);
    this.baseFov = 55;
    this.fov = 55;
    this.viewScale = 1;
    this.scene.add(this.camera);
    this.visible = true;
    this.currentId = null;
    this.weapon = null;
    this.weapons = {};

    // Internal animation state
    this.adsSm = 0; this.sprintSm = 0; this.bobPhase = 0; this.kick = 0; this.kickRot = 0; this.kickRoll = 0;
    this.flashT = 0; this.flashDur = 0.055;
    this.actionT = 0; this.actionDur = 0.12; this.actionActive = false;
    this.reloading = false; this.reloadT = 0; this.reloadDur = 1.8; this.reloadBlend = 0;
    this.meleeActive = false; this.meleeT = 0; this.meleeDur = 0.44;
    this.switchT = 0; this.switchDur = 0.34;
    this.flashlight = false;
    this._muzzle = new THREE.Vector3();

    // Soft studio reflections so the gun metal reads as metal instead of flat grey.
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.55;
      pmrem.dispose();
    } catch (e) { /* environment map is optional */ }

    this._createMaterials();
    this._createLights();
    this._createSharedEffects();

    const built = {
      carbine: this._buildCarbineF(), smg: this._buildSmgF(), shotgun: this._buildShotgunF(),
      dmr: this._buildDmrF(), pistol: this._buildPistolF(),
    };
    for (const id of Object.keys(built)) {
      const w = built[id];
      const tune = TUNING[id];
      w.id = id;
      w.hipPos = V3(...tune.hip); w.hipRot = { x: tune.hipRot[0], y: tune.hipRot[1], z: tune.hipRot[2] };
      w.adsPos = V3(...tune.ads); w.adsRot = { x: tune.adsRot[0], y: tune.adsRot[1], z: tune.adsRot[2] };
      w.tune = tune;
      w.pivot.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; } });
      w.pivot.visible = false;
      this.scene.add(w.pivot);
      this._finishWeapon(w);
      this.weapons[id] = w;
    }
    this.setWeapon('carbine');
  }

  _createMaterials() {
    const S = (o) => new THREE.MeshStandardMaterial({ envMapIntensity: 0.7, ...o });
    this.mats = {
      metal: S({ color: 0x64748b, metalness: 0.78, roughness: 0.32 }),
      metalDark: S({ color: 0x1e293b, metalness: 0.76, roughness: 0.38 }),
      metalMid: S({ color: 0x334155, metalness: 0.74, roughness: 0.34 }),
      metalLight: S({ color: 0xa8b6c8, metalness: 0.86, roughness: 0.22 }),
      polymer: S({ color: 0x1f2937, metalness: 0.08, roughness: 0.72 }),
      polymerLight: S({ color: 0x3b4a5e, metalness: 0.12, roughness: 0.66 }),
      rubber: S({ color: 0x111827, metalness: 0.0, roughness: 0.94 }),
      wood: S({ color: 0xc2702a, metalness: 0.04, roughness: 0.54, envMapIntensity: 0.45 }),
      woodDark: S({ color: 0x8a4518, metalness: 0.04, roughness: 0.64, envMapIntensity: 0.4 }),
      olive: S({ color: 0x5b8a2a, metalness: 0.1, roughness: 0.74 }),
      glove: S({ color: 0x1e3a5f, metalness: 0.04, roughness: 0.82, envMapIntensity: 0.45 }),
      glovePad: S({ color: 0x2563eb, metalness: 0.18, roughness: 0.62, envMapIntensity: 0.55 }),
      knuckle: S({ color: 0xf59e0b, metalness: 0.25, roughness: 0.54, envMapIntensity: 0.6 }),
      sleeve: S({ color: 0x1d4ed8, metalness: 0.03, roughness: 0.9, envMapIntensity: 0.3 }),
      sleeveDark: S({ color: 0x1e3a8a, metalness: 0.03, roughness: 0.93, envMapIntensity: 0.28 }),
      brass: S({ color: 0xfbbf24, metalness: 0.82, roughness: 0.28 }),
      shellRed: S({ color: 0xef4444, metalness: 0.08, roughness: 0.58 }),
      accent: S({ color: 0xff8a2a, metalness: 0.3, roughness: 0.46, emissive: 0xff6a10, emissiveIntensity: 0.55 }),
      accentBlue: S({ color: 0x2563eb, metalness: 0.42, roughness: 0.42, emissive: 0x1d4ed8, emissiveIntensity: 0.18 }),
      accentCyan: S({ color: 0x22d3ee, metalness: 0.36, roughness: 0.4, emissive: 0x06b6d4, emissiveIntensity: 0.45 }),
      cream: S({ color: 0xfef3c7, metalness: 0.12, roughness: 0.58 }),
      gold: S({ color: 0xfacc15, metalness: 0.72, roughness: 0.3, emissive: 0xf59e0b, emissiveIntensity: 0.12 }),
      tritiumGreen: new THREE.MeshBasicMaterial({ color: 0x8dff6a, toneMapped: false }),
      tritiumOrange: new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }),
      reticleRed: new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false, depthTest: false, depthWrite: false, transparent: true }),
      lightLens: S({ color: 0x8f98a2, metalness: 0.2, roughness: 0.25, emissive: 0xfff0c8, emissiveIntensity: 0.15 }),
    };
  }

  _createLights() {
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x1b2028, 0.18));
    this.scene.add(new THREE.AmbientLight(0x9fb0cc, 0.07));
    const key = new THREE.DirectionalLight(0xf4f7ff, 0.62); key.position.set(-1.1, 2.0, 1.4); this.scene.add(key);
    const warm = new THREE.DirectionalLight(0xffb377, 0.38); warm.position.set(1.5, 0.3, 1.0); this.scene.add(warm);
    const rim = new THREE.DirectionalLight(0xa8bdd8, 0.36); rim.position.set(0.5, 1.0, -1.7); this.scene.add(rim);
    const fill = new THREE.PointLight(0xffe2c0, 0.3, 2.5, 1.8); fill.position.set(0.25, 0.05, -0.15); this.scene.add(fill);
    // Single shared muzzle light: always in the scene, only its intensity changes, so
    // firing never changes the light count or triggers shader recompiles.
    this.flashLight = new THREE.PointLight(0xffc27a, 0, 2.4, 2);
    this.scene.add(this.flashLight);
  }

  _createSharedEffects() {
    const tex = makeFlashTexture();
    this.flashTex = tex;
    this.flashMat = new THREE.MeshBasicMaterial({
      map: tex, color: 0xffe2ae, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    this.flashGeo = new THREE.PlaneGeometry(1, 1);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xffedc8, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    this.beamGeo = new THREE.ConeGeometry(0.14, 0.66, 12, 1, true);
  }

  _finishWeapon(w) {
    // Muzzle flash cross planes
    const fg = new THREE.Group(); fg.position.copy(w.muzzle);
    const p1 = new THREE.Mesh(this.flashGeo, this.flashMat); fg.add(p1);
    const p2 = new THREE.Mesh(this.flashGeo, this.flashMat); p2.rotation.z = Math.PI / 4; fg.add(p2);
    const p3 = new THREE.Mesh(this.flashGeo, this.flashMat); p3.rotation.z = -Math.PI / 4; fg.add(p3);
    fg.visible = false; fg.renderOrder = 40;
    w.pivot.add(fg); w.flashGroup = fg;
    // Weapon light beam hint
    if (w.lightLens) {
      const beam = new THREE.Mesh(this.beamGeo, this.beamMat);
      beam.position.copy(w.lightLens).add(V3(0, 0, -0.34));
      beam.rotation.x = Math.PI / 2; beam.renderOrder = 6; beam.visible = false;
      w.pivot.add(beam); w.beam = beam;
    }
  }

  // ------------------------------------------------------------------ helpers
  _holoSight(g, mats, z, wc = 0.006, scale = 1) {
    const s = scale;
    addBox(g, mats.metalDark, 0.05 * s, 0.022 * s, 0.095 * s, 0, -0.022 * s, z);
    addBox(g, mats.metalDark, 0.007 * s, 0.052 * s, 0.032 * s, -0.0265 * s, 0.008 * s, z);
    addBox(g, mats.metalDark, 0.007 * s, 0.052 * s, 0.032 * s, 0.0265 * s, 0.008 * s, z);
    addBox(g, mats.metalDark, 0.06 * s, 0.008 * s, 0.034 * s, 0, 0.04 * s, z);
    addBox(g, mats.metalMid, 0.012 * s, 0.012 * s, 0.03 * s, 0.012 * s, 0.0, z + 0.036 * s);
    const glassMat = new THREE.MeshBasicMaterial({ color: 0x5fa5d6, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    addPlane(g, glassMat, 0.044 * s, 0.044 * s, 0, wc, z - 0.004);
    const ret = new THREE.Group(); ret.position.set(0, wc, z + 0.008); ret.renderOrder = 30;
    const ring = addTorus(ret, mats.reticleRed, 0.0088, 0.0011, 0, 0, 0); ring.renderOrder = 30;
    const dot = addSphere(ret, mats.reticleRed, 0.0018, 0, 0, 0, 8, 6); dot.renderOrder = 30;
    g.add(ret);
    return { glass: glassMat, lens: { mat: glassMat, hip: 0.22, ads: 0.02 }, reticle: ret };
  }

  _addLongHands(g, supportGroup, b, gripZ, supportZ, opts = {}) {
    const m = this.mats;
    const gripRx = opts.gripRx !== undefined ? opts.gripRx : -0.28;
    const supportY = opts.supportY !== undefined ? opts.supportY : b - 0.028;
    // --- right hand on pistol grip ---
    addSphere(g, m.glove, 0.039, 0.014, b - 0.083, gripZ + 0.012, 12, 9).scale.set(0.78, 1.12, 0.92);
    addBox(g, m.glove, 0.05, 0.076, 0.062, 0.014, b - 0.083, gripZ + 0.012, gripRx, 0, -0.06);
    addBox(g, m.glove, 0.056, 0.022, 0.032, 0.008, b - 0.064, gripZ - 0.036, 0.15, 0, 0);
    addBox(g, m.glove, 0.05, 0.022, 0.06, 0.004, b - 0.112, gripZ - 0.024, gripRx * 0.5, 0, 0);
    addBox(g, m.glovePad, 0.042, 0.034, 0.048, 0.042, b - 0.09, gripZ + 0.014, gripRx, 0, -0.12);
    addBox(g, m.glove, 0.024, 0.026, 0.058, -0.03, b - 0.066, gripZ - 0.004, 0.1, 0.15, 0.2);
    // curled fingers wrapping the front of the grip + armored knuckle pad
    for (let i = 0; i < 4; i++) addSphere(g, m.glove, 0.0135, 0.016 + i * 0.0008, b - 0.058 - i * 0.0155, gripZ - 0.041, 9, 7);
    for (let i = 0; i < 3; i++) addSphere(g, m.knuckle, 0.0095, 0.044, b - 0.07 - i * 0.014, gripZ + 0.002 + i * 0.004, 8, 6);
    addSphere(g, m.glove, 0.031, 0.024, b - 0.104, gripZ + 0.032, 10, 8).scale.set(0.95, 0.7, 0.95);
    addLimb(g, m.glovePad, 0.038, 0.034, V3(0.036, b - 0.118, gripZ + 0.052), V3(0.03, b - 0.09, gripZ + 0.018), 10);
    // glove cuff between hand and sleeve
    addLimb(g, m.glovePad, 0.041, 0.044, V3(0.034, b - 0.114, gripZ + 0.045), V3(0.05, b - 0.13, gripZ + 0.064), 12);
    addLimb(g, m.sleeve, 0.038, 0.06, V3(0.034, b - 0.112, gripZ + 0.042), V3(0.24, -0.58, 0.34), 12);
    addLimb(g, m.sleeveDark, 0.052, 0.06, V3(0.1, -0.26, 0.19), V3(0.24, -0.58, 0.34), 12);
    // --- left support hand ---
    const L = supportGroup || g;
    addSphere(L, m.glove, 0.044, -0.02, supportY + 0.004, supportZ, 12, 9).scale.set(0.82, 0.62, 1.15);
    addBox(L, m.glove, 0.06, 0.042, 0.085, -0.026, supportY + 0.004, supportZ, 0, 0.18, 0.32);
    addBox(L, m.glove, 0.024, 0.052, 0.07, 0.028, supportY + 0.018, supportZ, 0, 0, 0.22);
    addBox(L, m.glove, 0.05, 0.022, 0.072, 0.004, supportY - 0.026, supportZ, 0, 0, -0.25);
    addBox(L, m.glove, 0.022, 0.024, 0.064, -0.042, supportY + 0.03, supportZ - 0.028, 0.2, 0.15, 0.15);
    addBox(L, m.glovePad, 0.04, 0.03, 0.045, -0.052, supportY - 0.005, supportZ, 0.1, 0.2, 0.4);
    // fingers curling over the handguard + knuckle row
    for (let i = 0; i < 4; i++) addSphere(L, m.glove, 0.0125, 0.01 - i * 0.007, supportY + 0.022 + i * 0.0015, supportZ - 0.03 + i * 0.022, 9, 7);
    for (let i = 0; i < 3; i++) addSphere(L, m.knuckle, 0.009, -0.052, supportY + 0.012, supportZ - 0.018 + i * 0.019, 8, 6);
    addSphere(L, m.glove, 0.029, -0.03, supportY - 0.018, supportZ + 0.042, 10, 8).scale.set(0.95, 0.75, 0.95);
    addLimb(L, m.glovePad, 0.035, 0.032, V3(-0.03, supportY - 0.035, supportZ + 0.055), V3(-0.026, supportY - 0.02, supportZ + 0.02), 10);
    addLimb(L, m.glovePad, 0.039, 0.042, V3(-0.032, supportY - 0.034, supportZ + 0.052), V3(-0.046, supportY - 0.05, supportZ + 0.072), 12);
    addLimb(L, m.sleeve, 0.036, 0.058, V3(-0.036, supportY - 0.038, supportZ + 0.056), V3(-0.26, -0.59, supportZ + 0.32), 12);
  }

  // ------------------------------------------------------------------ weapons
  _buildCarbine() {
    const g = new THREE.Group(); g.name = 'carbine';
    const m = this.mats; const b = -0.078;
    // receiver
    addBox(g, m.metalDark, 0.06, 0.078, 0.3, 0, b - 0.008, 0);
    addBox(g, m.metalMid, 0.054, 0.04, 0.27, 0, b + 0.018, -0.015);
    addBox(g, m.polymer, 0.056, 0.03, 0.13, 0, b - 0.052, -0.065);
    addBox(g, m.metal, 0.026, 0.012, 0.2, 0, b + 0.05, -0.06);
    for (let i = 0; i < 7; i++) addBox(g, m.metalDark, 0.029, 0.006, 0.012, 0, b + 0.056, -0.12 + i * 0.028);
    // stock (hidden while aiming so it does not clip the camera)
    const stock = new THREE.Group(); g.add(stock);
    addCyl(stock, m.metal, 0.022, 0.022, 0.17, 0, b + 0.012, 0.2);
    addBox(stock, m.polymer, 0.05, 0.105, 0.19, 0, b - 0.005, 0.25);
    addBox(stock, m.polymer, 0.052, 0.026, 0.11, 0, b + 0.042, 0.225);
    addBox(stock, m.rubber, 0.06, 0.128, 0.024, 0, b - 0.012, 0.353);
    // grip + trigger
    addBox(g, m.polymer, 0.042, 0.115, 0.052, 0, b - 0.102, 0.098, -0.28);
    addBox(g, m.metalDark, 0.008, 0.032, 0.008, 0, b - 0.076, 0.04);
    addBox(g, m.metalDark, 0.008, 0.006, 0.085, 0, b - 0.1, 0.076);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.08, 0.062, 0.2);
    // magazine
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalMid, 0.03, 0.17, 0.07, 0, -0.085, -0.043, 0.1);
    addBox(mag, m.metalDark, 0.032, 0.045, 0.072, 0, -0.045, -0.047, 0.1);
    addBox(mag, m.polymer, 0.034, 0.016, 0.078, 0, -0.174, -0.034, 0.1);
    mag.position.set(0, b - 0.055, -0.02);
    // handguard + barrel
    addBox(g, m.metalMid, 0.06, 0.068, 0.33, 0, b + 0.006, -0.305);
    addBox(g, m.polymer, 0.064, 0.024, 0.26, 0, b - 0.024, -0.31);
    for (let i = 0; i < 4; i++) {
      addBox(g, m.metalDark, 0.004, 0.012, 0.05, 0.0315, b + 0.01, -0.21 - i * 0.063);
      addBox(g, m.metalDark, 0.004, 0.012, 0.05, -0.0315, b + 0.01, -0.21 - i * 0.063);
    }
    addBox(g, m.metal, 0.026, 0.01, 0.3, 0, b + 0.046, -0.305);
    for (let i = 0; i < 9; i++) addBox(g, m.metalDark, 0.029, 0.005, 0.012, 0, b + 0.052, -0.17 - i * 0.032);
    addCyl(g, m.metal, 0.026, 0.026, 0.03, 0, b + 0.008, -0.475);
    addCyl(g, m.metalDark, 0.013, 0.013, 0.23, 0, b + 0.008, -0.585);
    addCyl(g, m.metalDark, 0.023, 0.023, 0.07, 0, b + 0.008, -0.722);
    addCyl(g, m.metal, 0.0245, 0.0245, 0.008, 0, b + 0.008, -0.7);
    addCyl(g, m.metal, 0.0245, 0.0245, 0.008, 0, b + 0.008, -0.748);
    addBox(g, m.polymer, 0.036, 0.1, 0.042, 0, b - 0.074, -0.325, -0.2);
    // weapon light (left side)
    addCyl(g, m.metalDark, 0.019, 0.019, 0.08, -0.043, b + 0.012, -0.355);
    addCyl(g, m.metal, 0.022, 0.022, 0.014, -0.043, b + 0.012, -0.398);
    addCyl(g, m.lightLens, 0.0175, 0.0175, 0.006, -0.043, b + 0.012, -0.407);
    const lightLens = V3(-0.043, b + 0.012, -0.41);
    // charging handle / bolt
    const bolt = new THREE.Group(); g.add(bolt);
    addBox(bolt, m.metalLight, 0.012, 0.015, 0.032, 0.033, b + 0.022, -0.03);
    addCyl(bolt, m.metal, 0.008, 0.008, 0.034, 0.052, b + 0.022, -0.024, 0, 0, Math.PI / 2);
    // holo sight
    const sight = this._holoSight(g, m, -0.015, 0.006, 1);
    // hands
    this._addLongHands(g, null, b, 0.1, -0.315, { supportY: b - 0.032 });
    return {
      pivot: g, muzzle: V3(0, b + 0.008, -0.762), bolt, boltTravel: 0.028, boltDur: 0.11,
      action: 'bolt', mag, magDropDist: 0.16, flashScale: 0.22, stock,
      lenses: [sight.lens], reticle: sight.reticle, lightLens, beam: true,
    };
  }

  _buildSmg() {
    const g = new THREE.Group(); g.name = 'smg';
    const m = this.mats; const b = -0.078;
    // compact receiver
    addBox(g, m.metalDark, 0.062, 0.08, 0.25, 0, b - 0.006, 0.025);
    addBox(g, m.metalMid, 0.056, 0.036, 0.23, 0, b + 0.02, -0.005);
    addBox(g, m.polymer, 0.05, 0.026, 0.11, 0, b - 0.05, -0.02);
    addBox(g, m.metal, 0.026, 0.012, 0.16, 0, b + 0.05, 0.01);
    for (let i = 0; i < 6; i++) addBox(g, m.metalDark, 0.029, 0.006, 0.011, 0, b + 0.056, -0.05 + i * 0.026);
    // wire skeleton stock (hidden while aiming)
    const stock = new THREE.Group(); g.add(stock);
    addCyl(stock, m.metal, 0.009, 0.009, 0.2, 0.024, b + 0.018, 0.235);
    addCyl(stock, m.metal, 0.009, 0.009, 0.2, -0.024, b + 0.018, 0.235);
    addBox(stock, m.metal, 0.06, 0.022, 0.03, 0, b + 0.018, 0.325);
    addBox(stock, m.polymer, 0.056, 0.105, 0.02, 0, b - 0.012, 0.337);
    addBox(stock, m.rubber, 0.058, 0.108, 0.014, 0, b - 0.012, 0.35);
    // grip + trigger
    addBox(g, m.polymer, 0.042, 0.112, 0.052, 0, b - 0.1, 0.098, -0.28);
    addBox(g, m.metalDark, 0.008, 0.032, 0.008, 0, b - 0.076, 0.04);
    addBox(g, m.metalDark, 0.008, 0.006, 0.085, 0, b - 0.1, 0.076);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.08, 0.062, 0.2);
    addBox(g, m.accent, 0.03, 0.01, 0.014, 0.033, b + 0.004, 0.05);
    // angled magazine
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalMid, 0.032, 0.19, 0.06, 0, -0.095, -0.012, 0.26);
    addBox(mag, m.rubber, 0.037, 0.03, 0.067, 0, -0.098, -0.02, 0.26);
    addBox(mag, m.polymer, 0.036, 0.018, 0.07, 0, -0.192, -0.039, 0.26);
    mag.position.set(0, b - 0.05, -0.025);
    // stubby handguard, barrel and suppressor
    addBox(g, m.polymer, 0.058, 0.066, 0.14, 0, b + 0.004, -0.165);
    addBox(g, m.polymerLight, 0.062, 0.016, 0.1, 0, b - 0.022, -0.17);
    for (let i = 0; i < 3; i++) {
      addBox(g, m.metalDark, 0.004, 0.012, 0.035, 0.031, b + 0.012, -0.13 - i * 0.036);
      addBox(g, m.metalDark, 0.004, 0.012, 0.035, -0.031, b + 0.012, -0.13 - i * 0.036);
    }
    addBox(g, m.metal, 0.026, 0.01, 0.1, 0, b + 0.046, -0.17);
    addCyl(g, m.metalDark, 0.014, 0.014, 0.13, 0, b + 0.008, -0.25);
    addCyl(g, m.metalMid, 0.028, 0.028, 0.18, 0, b + 0.008, -0.36);
    addCyl(g, m.metalDark, 0.03, 0.03, 0.01, 0, b + 0.008, -0.28);
    addCyl(g, m.metalDark, 0.03, 0.03, 0.01, 0, b + 0.008, -0.38);
    addCyl(g, m.metalDark, 0.03, 0.03, 0.01, 0, b + 0.008, -0.44);
    addCyl(g, m.polymer, 0.026, 0.029, 0.018, 0, b + 0.008, -0.452);
    // angled foregrip
    addBox(g, m.polymer, 0.036, 0.062, 0.056, 0, b - 0.048, -0.185, 0.32);
    // mini weapon light
    addCyl(g, m.metalDark, 0.017, 0.017, 0.07, -0.04, b + 0.01, -0.29);
    addCyl(g, m.metal, 0.019, 0.019, 0.012, -0.04, b + 0.01, -0.328);
    addCyl(g, m.lightLens, 0.0155, 0.0155, 0.006, -0.04, b + 0.01, -0.336);
    const lightLens = V3(-0.04, b + 0.01, -0.339);
    // charging handle
    const bolt = new THREE.Group(); g.add(bolt);
    addBox(bolt, m.metalLight, 0.012, 0.014, 0.028, 0.032, b + 0.02, -0.015);
    addCyl(bolt, m.metal, 0.0075, 0.0075, 0.032, 0.05, b + 0.02, -0.01, 0, 0, Math.PI / 2);
    // compact holo sight
    const sight = this._holoSight(g, m, -0.02, 0.006, 0.94);
    this._addLongHands(g, null, b, 0.1, -0.175, { supportY: b - 0.03 });
    return {
      pivot: g, muzzle: V3(0, b + 0.008, -0.462), bolt, boltTravel: 0.026, boltDur: 0.08,
      action: 'bolt', mag, magDropDist: 0.15, flashScale: 0.17, stock,
      lenses: [sight.lens], reticle: sight.reticle, lightLens, beam: true,
    };
  }

  _buildShotgun() {
    const g = new THREE.Group(); g.name = 'shotgun';
    const m = this.mats; const b = -0.072;
    // receiver
    addBox(g, m.metalDark, 0.064, 0.085, 0.27, 0, b - 0.002, 0.01);
    addBox(g, m.metalMid, 0.066, 0.02, 0.16, 0, b + 0.026, -0.01);
    addBox(g, m.metal, 0.026, 0.01, 0.12, 0, b + 0.042, 0.02);
    addBox(g, m.metalDark, 0.004, 0.026, 0.065, 0.0335, b + 0.01, -0.015);
    addBox(g, m.metalLight, 0.006, 0.012, 0.04, 0.0345, b + 0.016, 0.015);
    addBox(g, m.accent, 0.004, 0.01, 0.012, 0.0345, b - 0.025, 0.06);
    // trigger group
    addBox(g, m.metalDark, 0.008, 0.03, 0.008, 0, b - 0.066, 0.025);
    addBox(g, m.metalDark, 0.008, 0.006, 0.08, 0, b - 0.092, 0.062);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.075, 0.045, 0.2);
    // walnut stock + pistol grip
    addBox(g, m.wood, 0.046, 0.108, 0.068, 0, b - 0.092, 0.102, -0.32);
    const stock = new THREE.Group(); g.add(stock);
    addBox(stock, m.wood, 0.056, 0.09, 0.24, 0, b - 0.032, 0.245, 0.07);
    addBox(stock, m.woodDark, 0.058, 0.028, 0.11, 0, b + 0.028, 0.222, 0.07);
    addBox(stock, m.rubber, 0.062, 0.12, 0.024, 0, b - 0.042, 0.37, 0.07);
    // barrel + mag tube
    addCyl(g, m.metalDark, 0.016, 0.016, 0.58, 0, b + 0.03, -0.425);
    addCyl(g, m.metal, 0.019, 0.019, 0.028, 0, b + 0.03, -0.705);
    addCyl(g, m.metalDark, 0.015, 0.015, 0.5, 0, b - 0.018, -0.385);
    addCyl(g, m.metal, 0.019, 0.019, 0.03, 0, b - 0.018, -0.65);
    addBox(g, m.metal, 0.032, 0.07, 0.026, 0, b + 0.006, -0.615);
    // front sight + tritium bead (aligned with ghost ring at origin)
    addBox(g, m.metalDark, 0.012, 0.03, 0.036, 0, b + 0.054, -0.668);
    addBox(g, m.metalDark, 0.006, 0.032, 0.014, 0, -0.011, -0.662);
    addBox(g, m.tritiumOrange, 0.0045, 0.0045, 0.004, 0, 0.002, -0.656);
    // ghost ring rear sight
    addBox(g, m.metalDark, 0.05, 0.012, 0.03, 0, b + 0.045, 0.11);
    addBox(g, m.metalDark, 0.007, 0.03, 0.016, -0.017, -0.012, 0.108);
    addBox(g, m.metalDark, 0.007, 0.03, 0.016, 0.017, -0.012, 0.108);
    addTorus(g, m.metalDark, 0.019, 0.0048, 0, 0, 0.108);
    // side saddle shell holder
    for (let i = 0; i < 4; i++) {
      const y = b + 0.024 - i * 0.018;
      addCyl(g, m.shellRed, 0.008, 0.008, 0.052, -0.042, y, 0.035);
      addCyl(g, m.brass, 0.0086, 0.0086, 0.013, -0.042, y, 0.062);
    }
    addBox(g, m.rubber, 0.01, 0.078, 0.058, -0.034, b - 0.003, 0.035);
    // pump fore-end (moves on fire)
    const pump = new THREE.Group(); g.add(pump);
    addBox(pump, m.wood, 0.064, 0.058, 0.21, 0, b - 0.026, -0.3);
    for (let i = 0; i < 6; i++) addBox(pump, m.woodDark, 0.066, 0.01, 0.012, 0, b - 0.026, -0.385 + i * 0.034);
    addBox(pump, m.metalDark, 0.008, 0.01, 0.2, -0.027, b + 0.004, -0.2);
    addBox(pump, m.metalDark, 0.008, 0.01, 0.2, 0.027, b + 0.004, -0.2);
    this._addLongHands(g, pump, b, 0.102, -0.3, { supportY: b - 0.058, gripRx: -0.32 });
    return {
      pivot: g, muzzle: V3(0, b + 0.03, -0.735), pump, bolt: null, action: 'pump', pumpTravel: 0.09, pumpDur: 0.52,
      mag: null, magDropDist: 0, flashScale: 0.27, lenses: [], reticle: null, stock,
    };
  }

  _buildDmr() {
    const g = new THREE.Group(); g.name = 'dmr';
    const m = this.mats; const b = -0.1;
    // receiver + handguard
    addBox(g, m.metalDark, 0.062, 0.09, 0.34, 0, b - 0.006, -0.01);
    addBox(g, m.metal, 0.052, 0.03, 0.3, 0, b + 0.038, -0.03);
    addBox(g, m.polymer, 0.064, 0.074, 0.36, 0, b + 0.004, -0.33);
    for (let i = 0; i < 5; i++) {
      addBox(g, m.metalDark, 0.004, 0.016, 0.05, 0.0335, b + 0.008, -0.2 - i * 0.062);
      addBox(g, m.metalDark, 0.004, 0.016, 0.05, -0.0335, b + 0.008, -0.2 - i * 0.062);
    }
    addBox(g, m.metal, 0.026, 0.012, 0.56, 0, b + 0.056, -0.285);
    for (let i = 0; i < 16; i++) addBox(g, m.metalDark, 0.029, 0.005, 0.012, 0, b + 0.062, 0.04 - i * 0.034);
    // barrel + muzzle brake
    addCyl(g, m.metal, 0.027, 0.027, 0.035, 0, b + 0.008, -0.515);
    addCyl(g, m.metalDark, 0.017, 0.017, 0.62, 0, b + 0.008, -0.47);
    addCyl(g, m.metalDark, 0.026, 0.026, 0.085, 0, b + 0.008, -0.795);
    addBox(g, m.polymer, 0.058, 0.02, 0.016, 0, b + 0.008, -0.77);
    addBox(g, m.polymer, 0.058, 0.02, 0.016, 0, b + 0.008, -0.81);
    addCyl(g, m.metal, 0.018, 0.018, 0.012, 0, b + 0.008, -0.842);
    // skeleton precision stock (hidden while aiming)
    const stock = new THREE.Group(); g.add(stock);
    addBox(stock, m.polymer, 0.05, 0.036, 0.26, 0, b + 0.038, 0.26);
    addBox(stock, m.polymer, 0.05, 0.042, 0.24, 0, b - 0.06, 0.27);
    addBox(stock, m.polymer, 0.054, 0.15, 0.038, 0, b - 0.012, 0.388);
    addBox(stock, m.rubber, 0.06, 0.165, 0.024, 0, b - 0.018, 0.412);
    addBox(stock, m.polymer, 0.054, 0.034, 0.15, 0, b + 0.062, 0.25);
    addCyl(stock, m.metal, 0.008, 0.008, 0.034, 0, b + 0.046, 0.2);
    addCyl(stock, m.metal, 0.008, 0.008, 0.034, 0, b + 0.046, 0.3);
    addBox(g, m.wood, 0.044, 0.11, 0.052, 0, b - 0.096, 0.105, -0.26);
    addBox(g, m.metalDark, 0.008, 0.03, 0.008, 0, b - 0.07, 0.04);
    addBox(g, m.metalDark, 0.008, 0.006, 0.085, 0, b - 0.095, 0.078);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.074, 0.06, 0.2);
    // magazine
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalMid, 0.046, 0.105, 0.085, 0, -0.052, 0);
    addBox(mag, m.metalDark, 0.048, 0.03, 0.087, 0, -0.012, 0);
    addBox(mag, m.polymer, 0.05, 0.016, 0.09, 0, -0.108, 0);
    mag.position.set(0, b - 0.05, -0.075);
    // folded bipod under handguard
    addBox(g, m.metalDark, 0.05, 0.022, 0.03, 0, b - 0.044, -0.5);
    addCyl(g, m.metalDark, 0.007, 0.007, 0.24, -0.04, b - 0.052, -0.37, Math.PI / 2, 0, -0.04);
    addCyl(g, m.metalDark, 0.007, 0.007, 0.24, 0.04, b - 0.052, -0.37, Math.PI / 2, 0, 0.04);
    addBox(g, m.rubber, 0.02, 0.012, 0.022, -0.046, b - 0.052, -0.49);
    addBox(g, m.rubber, 0.02, 0.012, 0.022, 0.046, b - 0.052, -0.49);
    // scope
    addCyl(g, m.metalDark, 0.039, 0.036, 0.1, 0, 0, -0.135);
    addCyl(g, m.metalMid, 0.042, 0.042, 0.012, 0, 0, -0.188);
    addCyl(g, m.metalDark, 0.026, 0.026, 0.3, 0, 0, 0.035);
    addCyl(g, m.metalMid, 0.031, 0.031, 0.026, 0, 0, -0.06);
    addCyl(g, m.metalMid, 0.031, 0.031, 0.026, 0, 0, 0.115);
    addBox(g, m.metalDark, 0.03, 0.026, 0.03, 0, -0.042, -0.06);
    addBox(g, m.metalDark, 0.03, 0.026, 0.03, 0, -0.042, 0.115);
    addCyl(g, m.metal, 0.019, 0.019, 0.03, 0, 0.04, 0.035, 0);
    addCyl(g, m.metal, 0.012, 0.012, 0.012, 0, 0.06, 0.035, 0);
    addCyl(g, m.metal, 0.017, 0.017, 0.03, 0.04, 0, 0.035, 0, 0, Math.PI / 2);
    addCyl(g, m.metalDark, 0.033, 0.027, 0.08, 0, 0, 0.226);
    addTorus(g, m.rubber, 0.03, 0.008, 0, 0, 0.27);
    const lensFront = new THREE.MeshBasicMaterial({ color: 0x356a96, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    addPlane(g, lensFront, 0.068, 0.068, 0, 0, -0.193);
    const lensRear = new THREE.MeshBasicMaterial({ color: 0x356a96, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    addPlane(g, lensRear, 0.048, 0.048, 0, 0, 0.256);
    // bolt handle (moves on fire)
    const bolt = new THREE.Group(); g.add(bolt);
    addCyl(bolt, m.metalLight, 0.005, 0.005, 0.065, 0.034, 0.026, 0.062);
    addCyl(bolt, m.metal, 0.006, 0.006, 0.038, 0.046, b + 0.016, 0.064, 0, 0, Math.PI / 2);
    addSphere(bolt, m.polymer, 0.013, 0.068, b + 0.016, 0.064);
    // hands
    this._addLongHands(g, null, b, 0.105, -0.32, { supportY: b - 0.034, gripRx: -0.26 });
    return {
      pivot: g, muzzle: V3(0, b + 0.008, -0.85), bolt, boltTravel: 0.06, boltDur: 0.34, action: 'bolt',
      mag, magDropDist: 0.14, flashScale: 0.23, stock,
      lenses: [{ mat: lensFront, hip: 0.55, ads: 0.0 }, { mat: lensRear, hip: 0.35, ads: 0.0 }], reticle: null,
    };
  }

  _buildPistol() {
    const g = new THREE.Group(); g.name = 'pistol';
    const m = this.mats; const b = -0.043;
    // moving slide
    const slide = new THREE.Group(); g.add(slide);
    addBox(slide, m.metalDark, 0.036, 0.04, 0.19, 0, -0.04, -0.035);
    addBox(slide, m.metal, 0.024, 0.008, 0.17, 0, -0.018, -0.035);
    for (let i = 0; i < 4; i++) addBox(slide, m.polymer, 0.038, 0.03, 0.006, 0, -0.042, 0.026 + i * 0.01);
    addBox(slide, m.rubber, 0.003, 0.02, 0.05, 0.0188, -0.032, -0.03);
    addBox(slide, m.metalDark, 0.006, 0.014, 0.018, 0, -0.009, -0.112);
    addBox(slide, m.tritiumOrange, 0.0042, 0.0042, 0.004, 0, -0.003, -0.122);
    addBox(slide, m.metalDark, 0.007, 0.014, 0.012, -0.009, -0.009, 0.048);
    addBox(slide, m.metalDark, 0.007, 0.014, 0.012, 0.009, -0.009, 0.048);
    addBox(slide, m.tritiumGreen, 0.0036, 0.0036, 0.004, -0.009, -0.003, 0.055);
    addBox(slide, m.tritiumGreen, 0.0036, 0.0036, 0.004, 0.009, -0.003, 0.055);
    // barrel
    addCyl(g, m.metal, 0.011, 0.011, 0.03, 0, b, -0.145);
    addCyl(g, m.metalDark, 0.0125, 0.0125, 0.014, 0, b, -0.158);
    // frame + dust cover + rail
    addBox(g, m.polymer, 0.034, 0.032, 0.17, 0, -0.073, -0.01);
    addBox(g, m.polymerLight, 0.034, 0.022, 0.11, 0, -0.076, -0.085);
    addBox(g, m.metalDark, 0.024, 0.012, 0.055, 0, -0.09, -0.075);
    for (let i = 0; i < 3; i++) addBox(g, m.polymer, 0.025, 0.004, 0.008, 0, -0.097, -0.058 - i * 0.016);
    // grip
    addBox(g, m.polymer, 0.036, 0.132, 0.064, 0, -0.147, 0.058, -0.24);
    addBox(g, m.rubber, 0.038, 0.085, 0.05, 0, -0.155, 0.061, -0.24);
    for (let i = 0; i < 4; i++) addBox(g, m.polymerLight, 0.039, 0.006, 0.052, 0, -0.128 - i * 0.02, 0.055 + i * 0.0048, -0.24);
    // trigger guard
    addBox(g, m.metalDark, 0.007, 0.032, 0.007, 0, -0.098, -0.016);
    addBox(g, m.metalDark, 0.007, 0.006, 0.056, 0, -0.115, 0.012);
    addBox(g, m.brass, 0.006, 0.026, 0.008, 0, -0.099, 0.004, 0.2);
    // magazine base (drops on reload)
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalDark, 0.031, 0.014, 0.066, 0, 0, 0, -0.24);
    addBox(mag, m.metal, 0.012, 0.008, 0.012, 0, -0.008, -0.026, -0.24);
    mag.position.set(0, -0.214, 0.074);
    // weapon light
    addCyl(g, m.metalDark, 0.013, 0.013, 0.06, 0, -0.099, -0.05);
    addCyl(g, m.lightLens, 0.011, 0.011, 0.006, 0, -0.099, -0.082);
    const lightLens = V3(0, -0.099, -0.085);
    // ---- hands ----
    const gr = -0.24;
    // right hand
    addBox(g, m.glove, 0.052, 0.078, 0.062, 0.018, -0.152, 0.1, gr, 0, -0.05);
    addBox(g, m.glove, 0.066, 0.02, 0.02, 0.004, -0.132, 0.028, 0.1, 0, 0.05);
    addBox(g, m.glove, 0.066, 0.02, 0.02, 0.004, -0.152, 0.033, 0.1, 0, 0.05);
    addBox(g, m.glove, 0.062, 0.02, 0.02, 0.002, -0.172, 0.04, gr, 0, 0.05);
    addBox(g, m.glovePad, 0.042, 0.03, 0.05, 0.045, -0.146, 0.096, gr, 0, -0.12);
    addBox(g, m.glove, 0.024, 0.026, 0.06, -0.026, -0.115, 0.06, 0.2, 0.2, 0.25);
    // left hand wrapping from left
    addBox(g, m.glove, 0.05, 0.07, 0.062, -0.026, -0.158, 0.088, gr, 0, 0.16);
    addBox(g, m.glove, 0.06, 0.02, 0.022, -0.002, -0.126, 0.024, 0.15, 0, 0.05);
    addBox(g, m.glove, 0.064, 0.02, 0.022, 0, -0.149, 0.026, 0.15, 0, 0.05);
    addBox(g, m.glove, 0.06, 0.02, 0.022, 0, -0.171, 0.038, gr, 0, 0.08);
    addBox(g, m.glove, 0.022, 0.026, 0.078, -0.033, -0.096, -0.018, 0.12, -0.1, -0.08);
    addBox(g, m.glovePad, 0.036, 0.028, 0.044, -0.05, -0.168, 0.082, gr, 0, 0.3);
    // forearms
    addLimb(g, m.glovePad, 0.037, 0.033, V3(0.03, -0.188, 0.142), V3(0.042, -0.16, 0.1), 10);
    addLimb(g, m.sleeve, 0.036, 0.058, V3(0.038, -0.185, 0.132), V3(0.235, -0.6, 0.34), 10);
    addLimb(g, m.glovePad, 0.036, 0.033, V3(-0.02, -0.19, 0.13), V3(-0.006, -0.162, 0.092), 10);
    addLimb(g, m.sleeve, 0.035, 0.056, V3(-0.016, -0.188, 0.122), V3(0.16, -0.62, 0.3), 10);
    return {
      pivot: g, muzzle: V3(0, b, -0.168), slide, bolt: null, action: 'slide', slideTravel: 0.04, boltDur: 0.13,
      mag, magDropDist: 0.13, flashScale: 0.14, lenses: [], reticle: null, lightLens, beam: true,
    };
  }

  // ------------------------------------------------------------------ Fortnite-style weapon models
  _buildCarbineF() {
    const g = new THREE.Group(); g.name = 'carbine'; const m = this.mats; const b = -0.078;
    // chunky royal-blue receiver with cream and orange accents
    addBox(g, m.metalDark, 0.066, 0.084, 0.3, 0, b - 0.006, 0);
    addBox(g, m.metalMid, 0.07, 0.046, 0.22, 0, b + 0.022, -0.02);
    addBox(g, m.accentBlue, 0.072, 0.014, 0.18, 0, b + 0.046, -0.03);
    addBox(g, m.accent, 0.074, 0.01, 0.05, 0, b + 0.004, -0.09);
    addBox(g, m.cream, 0.068, 0.012, 0.04, 0, b - 0.03, 0.07);
    addBox(g, m.polymer, 0.058, 0.03, 0.12, 0, b - 0.054, -0.07);
    addBox(g, m.metal, 0.028, 0.012, 0.24, 0, b + 0.058, -0.07);
    for (let i = 0; i < 8; i++) addBox(g, m.metalDark, 0.032, 0.006, 0.012, 0, b + 0.065, -0.17 + i * 0.028);
    // stock
    const stock = new THREE.Group(); g.add(stock);
    addCyl(stock, m.metal, 0.024, 0.024, 0.16, 0, b + 0.012, 0.21);
    addBox(stock, m.accentBlue, 0.056, 0.11, 0.18, 0, b - 0.006, 0.255);
    addBox(stock, m.cream, 0.058, 0.026, 0.1, 0, b + 0.044, 0.235);
    addBox(stock, m.rubber, 0.064, 0.132, 0.026, 0, b - 0.014, 0.36);
    addBox(stock, m.accent, 0.066, 0.014, 0.02, 0, b + 0.02, 0.36);
    // grip + trigger
    addBox(g, m.polymer, 0.046, 0.12, 0.056, 0, b - 0.104, 0.1, -0.28);
    addBox(g, m.accent, 0.048, 0.016, 0.058, 0, b - 0.15, 0.118, -0.28);
    addBox(g, m.metalDark, 0.008, 0.034, 0.008, 0, b - 0.076, 0.04);
    addBox(g, m.metalDark, 0.008, 0.006, 0.085, 0, b - 0.1, 0.076);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.08, 0.062, 0.2);
    // magazine
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalMid, 0.034, 0.17, 0.072, 0, -0.085, -0.043, 0.1);
    addBox(mag, m.accentBlue, 0.036, 0.05, 0.074, 0, -0.045, -0.047, 0.1);
    addBox(mag, m.polymer, 0.038, 0.018, 0.08, 0, -0.174, -0.034, 0.1);
    addBox(mag, m.accent, 0.039, 0.008, 0.082, 0, -0.164, -0.036, 0.1);
    mag.position.set(0, b - 0.055, -0.02);
    // handguard
    addBox(g, m.accentBlue, 0.066, 0.072, 0.32, 0, b + 0.006, -0.305);
    addBox(g, m.cream, 0.07, 0.022, 0.24, 0, b - 0.026, -0.31);
    addBox(g, m.accent, 0.072, 0.012, 0.06, 0, b + 0.012, -0.2);
    for (let i = 0; i < 4; i++) {
      addBox(g, m.metalDark, 0.004, 0.014, 0.05, 0.034, b + 0.01, -0.21 - i * 0.063);
      addBox(g, m.metalDark, 0.004, 0.014, 0.05, -0.034, b + 0.01, -0.21 - i * 0.063);
    }
    addBox(g, m.metal, 0.028, 0.01, 0.3, 0, b + 0.05, -0.305);
    for (let i = 0; i < 9; i++) addBox(g, m.metalDark, 0.031, 0.005, 0.012, 0, b + 0.056, -0.17 - i * 0.032);
    // barrel + chunky muzzle brake
    addCyl(g, m.metal, 0.028, 0.028, 0.03, 0, b + 0.008, -0.475);
    addCyl(g, m.metalDark, 0.014, 0.014, 0.23, 0, b + 0.008, -0.585);
    addCyl(g, m.metalMid, 0.028, 0.028, 0.085, 0, b + 0.008, -0.722);
    addCyl(g, m.accent, 0.029, 0.029, 0.012, 0, b + 0.008, -0.7);
    addCyl(g, m.accent, 0.029, 0.029, 0.012, 0, b + 0.008, -0.748);
    addCyl(g, m.metalDark, 0.018, 0.018, 0.01, 0, b + 0.008, -0.768);
    // angled foregrip
    addBox(g, m.polymer, 0.04, 0.105, 0.048, 0, b - 0.076, -0.325, -0.2);
    addBox(g, m.accent, 0.042, 0.016, 0.05, 0, b - 0.126, -0.335, -0.2);
    // weapon light
    addCyl(g, m.metalDark, 0.02, 0.02, 0.08, -0.046, b + 0.012, -0.355);
    addCyl(g, m.metal, 0.023, 0.023, 0.014, -0.046, b + 0.012, -0.398);
    addCyl(g, m.lightLens, 0.0185, 0.0185, 0.006, -0.046, b + 0.012, -0.407);
    const lightLens = V3(-0.046, b + 0.012, -0.41);
    // charging handle
    const bolt = new THREE.Group(); g.add(bolt);
    addBox(bolt, m.metalLight, 0.014, 0.016, 0.034, 0.036, b + 0.024, -0.03);
    addCyl(bolt, m.accent, 0.009, 0.009, 0.036, 0.056, b + 0.024, -0.024, 0, 0, Math.PI / 2);
    const sight = this._holoSight(g, m, -0.015, 0.006, 1.05);
    this._addLongHands(g, null, b, 0.1, -0.315, { supportY: b - 0.032 });
    return {
      pivot: g, muzzle: V3(0, b + 0.008, -0.775), bolt, boltTravel: 0.03, boltDur: 0.11,
      action: 'bolt', mag, magDropDist: 0.16, flashScale: 0.24, stock,
      lenses: [sight.lens], reticle: sight.reticle, lightLens, beam: true,
    };
  }

  _buildSmgF() {
    const g = new THREE.Group(); g.name = 'smg'; const m = this.mats; const b = -0.078;
    // compact cyan/royal-blue receiver
    addBox(g, m.metalDark, 0.064, 0.082, 0.25, 0, b - 0.006, 0.025);
    addBox(g, m.accentBlue, 0.068, 0.04, 0.21, 0, b + 0.02, -0.005);
    addBox(g, m.accentCyan, 0.07, 0.012, 0.15, 0, b + 0.044, -0.01);
    addBox(g, m.cream, 0.052, 0.026, 0.1, 0, b - 0.05, -0.02);
    addBox(g, m.accent, 0.032, 0.012, 0.06, 0.034, b + 0.004, 0.05);
    addBox(g, m.metal, 0.026, 0.012, 0.16, 0, b + 0.054, 0.01);
    for (let i = 0; i < 6; i++) addBox(g, m.metalDark, 0.029, 0.006, 0.011, 0, b + 0.06, -0.05 + i * 0.026);
    // wire stock
    const stock = new THREE.Group(); g.add(stock);
    addCyl(stock, m.metal, 0.01, 0.01, 0.2, 0.026, b + 0.018, 0.235);
    addCyl(stock, m.metal, 0.01, 0.01, 0.2, -0.026, b + 0.018, 0.235);
    addBox(stock, m.accentCyan, 0.064, 0.024, 0.032, 0, b + 0.018, 0.325);
    addBox(stock, m.accentBlue, 0.058, 0.108, 0.022, 0, b - 0.012, 0.337);
    addBox(stock, m.rubber, 0.062, 0.112, 0.016, 0, b - 0.012, 0.352);
    // grip + trigger
    addBox(g, m.polymer, 0.046, 0.118, 0.056, 0, b - 0.102, 0.098, -0.28);
    addBox(g, m.accentCyan, 0.048, 0.014, 0.058, 0, b - 0.148, 0.116, -0.28);
    addBox(g, m.metalDark, 0.008, 0.034, 0.008, 0, b - 0.076, 0.04);
    addBox(g, m.metalDark, 0.008, 0.006, 0.085, 0, b - 0.1, 0.076);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.08, 0.062, 0.2);
    // angled magazine
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalMid, 0.034, 0.19, 0.062, 0, -0.095, -0.012, 0.26);
    addBox(mag, m.accentCyan, 0.038, 0.04, 0.066, 0, -0.04, -0.018, 0.26);
    addBox(mag, m.rubber, 0.039, 0.03, 0.069, 0, -0.098, -0.02, 0.26);
    addBox(mag, m.polymer, 0.038, 0.018, 0.072, 0, -0.192, -0.039, 0.26);
    mag.position.set(0, b - 0.05, -0.025);
    // stubby handguard + suppressor
    addBox(g, m.accentBlue, 0.062, 0.07, 0.14, 0, b + 0.004, -0.165);
    addBox(g, m.cream, 0.066, 0.018, 0.1, 0, b - 0.024, -0.17);
    addBox(g, m.accent, 0.068, 0.01, 0.035, 0, b + 0.014, -0.13);
    for (let i = 0; i < 3; i++) {
      addBox(g, m.metalDark, 0.004, 0.014, 0.035, 0.033, b + 0.012, -0.13 - i * 0.036);
      addBox(g, m.metalDark, 0.004, 0.014, 0.035, -0.033, b + 0.012, -0.13 - i * 0.036);
    }
    addBox(g, m.metal, 0.028, 0.01, 0.1, 0, b + 0.05, -0.17);
    addCyl(g, m.metalDark, 0.015, 0.015, 0.13, 0, b + 0.008, -0.25);
    addCyl(g, m.metalMid, 0.031, 0.031, 0.18, 0, b + 0.008, -0.36);
    addCyl(g, m.accentCyan, 0.032, 0.032, 0.012, 0, b + 0.008, -0.28);
    addCyl(g, m.accentCyan, 0.032, 0.032, 0.012, 0, b + 0.008, -0.38);
    addCyl(g, m.accent, 0.032, 0.032, 0.012, 0, b + 0.008, -0.44);
    addCyl(g, m.polymer, 0.027, 0.03, 0.018, 0, b + 0.008, -0.452);
    // angled foregrip
    addBox(g, m.polymer, 0.038, 0.066, 0.058, 0, b - 0.05, -0.185, 0.32);
    addBox(g, m.accentCyan, 0.04, 0.014, 0.06, 0, b - 0.086, -0.196, 0.32);
    // mini weapon light
    addCyl(g, m.metalDark, 0.018, 0.018, 0.07, -0.042, b + 0.01, -0.29);
    addCyl(g, m.metal, 0.02, 0.02, 0.012, -0.042, b + 0.01, -0.328);
    addCyl(g, m.lightLens, 0.0165, 0.0165, 0.006, -0.042, b + 0.01, -0.336);
    const lightLens = V3(-0.042, b + 0.01, -0.339);
    // charging handle
    const bolt = new THREE.Group(); g.add(bolt);
    addBox(bolt, m.metalLight, 0.014, 0.015, 0.03, 0.034, b + 0.022, -0.015);
    addCyl(bolt, m.accentCyan, 0.0085, 0.0085, 0.034, 0.054, b + 0.022, -0.01, 0, 0, Math.PI / 2);
    const sight = this._holoSight(g, m, -0.02, 0.006, 0.98);
    this._addLongHands(g, null, b, 0.1, -0.175, { supportY: b - 0.03 });
    return {
      pivot: g, muzzle: V3(0, b + 0.008, -0.462), bolt, boltTravel: 0.028, boltDur: 0.08,
      action: 'bolt', mag, magDropDist: 0.15, flashScale: 0.18, stock,
      lenses: [sight.lens], reticle: sight.reticle, lightLens, beam: true,
    };
  }

  _buildShotgunF() {
    const g = new THREE.Group(); g.name = 'shotgun'; const m = this.mats; const b = -0.072;
    // chunky orange/cream receiver
    addBox(g, m.metalDark, 0.068, 0.088, 0.27, 0, b - 0.002, 0.01);
    addBox(g, m.accent, 0.07, 0.024, 0.17, 0, b + 0.028, -0.01);
    addBox(g, m.cream, 0.066, 0.018, 0.12, 0, b - 0.026, 0.02);
    addBox(g, m.metal, 0.028, 0.01, 0.12, 0, b + 0.046, 0.02);
    addBox(g, m.metalDark, 0.004, 0.028, 0.065, 0.036, b + 0.01, -0.015);
    addBox(g, m.metalLight, 0.006, 0.012, 0.04, 0.037, b + 0.016, 0.015);
    addBox(g, m.accentCyan, 0.006, 0.012, 0.014, 0.037, b - 0.025, 0.06);
    // trigger group
    addBox(g, m.metalDark, 0.008, 0.03, 0.008, 0, b - 0.066, 0.025);
    addBox(g, m.metalDark, 0.008, 0.006, 0.08, 0, b - 0.092, 0.062);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.075, 0.045, 0.2);
    // warm wood stock + grip
    addBox(g, m.wood, 0.05, 0.112, 0.07, 0, b - 0.094, 0.102, -0.32);
    addBox(g, m.accent, 0.052, 0.016, 0.072, 0, b - 0.142, 0.12, -0.32);
    const stock = new THREE.Group(); g.add(stock);
    addBox(stock, m.wood, 0.06, 0.094, 0.24, 0, b - 0.032, 0.245, 0.07);
    addBox(stock, m.woodDark, 0.062, 0.03, 0.11, 0, b + 0.03, 0.222, 0.07);
    addBox(stock, m.accent, 0.064, 0.014, 0.04, 0, b - 0.01, 0.29, 0.07);
    addBox(stock, m.rubber, 0.066, 0.124, 0.026, 0, b - 0.042, 0.37, 0.07);
    // barrel + magazine tube
    addCyl(g, m.metalDark, 0.018, 0.018, 0.58, 0, b + 0.03, -0.425);
    addCyl(g, m.accent, 0.021, 0.021, 0.032, 0, b + 0.03, -0.705);
    addCyl(g, m.metalDark, 0.017, 0.017, 0.5, 0, b - 0.018, -0.385);
    addCyl(g, m.accentCyan, 0.021, 0.021, 0.034, 0, b - 0.018, -0.65);
    addBox(g, m.metal, 0.034, 0.074, 0.028, 0, b + 0.006, -0.615);
    // front sight + tritium bead
    addBox(g, m.metalDark, 0.012, 0.03, 0.036, 0, b + 0.054, -0.668);
    addBox(g, m.metalDark, 0.006, 0.032, 0.014, 0, -0.011, -0.662);
    addBox(g, m.tritiumOrange, 0.005, 0.005, 0.004, 0, 0.002, -0.656);
    // ghost ring rear sight
    addBox(g, m.metalDark, 0.05, 0.012, 0.03, 0, b + 0.045, 0.11);
    addBox(g, m.metalDark, 0.007, 0.03, 0.016, -0.017, -0.012, 0.108);
    addBox(g, m.metalDark, 0.007, 0.03, 0.016, 0.017, -0.012, 0.108);
    addTorus(g, m.metalDark, 0.019, 0.0048, 0, 0, 0.108);
    // side saddle shell holder
    for (let i = 0; i < 4; i++) {
      const y = b + 0.024 - i * 0.018;
      addCyl(g, m.shellRed, 0.0085, 0.0085, 0.052, -0.044, y, 0.035);
      addCyl(g, m.brass, 0.009, 0.009, 0.013, -0.044, y, 0.062);
    }
    addBox(g, m.rubber, 0.01, 0.08, 0.06, -0.036, b - 0.003, 0.035);
    // chunky pump fore-end
    const pump = new THREE.Group(); g.add(pump);
    addBox(pump, m.wood, 0.07, 0.062, 0.21, 0, b - 0.026, -0.3);
    addBox(pump, m.accent, 0.072, 0.014, 0.06, 0, b - 0.026, -0.3);
    for (let i = 0; i < 6; i++) addBox(pump, m.woodDark, 0.072, 0.01, 0.012, 0, b - 0.026, -0.385 + i * 0.034);
    addBox(pump, m.metalDark, 0.008, 0.01, 0.2, -0.03, b + 0.004, -0.2);
    addBox(pump, m.metalDark, 0.008, 0.01, 0.2, 0.03, b + 0.004, -0.2);
    this._addLongHands(g, pump, b, 0.102, -0.3, { supportY: b - 0.058, gripRx: -0.32 });
    return {
      pivot: g, muzzle: V3(0, b + 0.03, -0.735), pump, bolt: null, action: 'pump', pumpTravel: 0.09, pumpDur: 0.52,
      mag: null, magDropDist: 0, flashScale: 0.28, lenses: [], reticle: null, stock,
    };
  }

  _buildDmrF() {
    const g = new THREE.Group(); g.name = 'dmr'; const m = this.mats; const b = -0.1;
    // precision receiver in royal blue + cream
    addBox(g, m.metalDark, 0.066, 0.092, 0.34, 0, b - 0.006, -0.01);
    addBox(g, m.accentBlue, 0.07, 0.036, 0.26, 0, b + 0.038, -0.03);
    addBox(g, m.cream, 0.064, 0.016, 0.18, 0, b - 0.036, 0.01);
    addBox(g, m.accent, 0.072, 0.01, 0.06, 0, b + 0.01, -0.11);
    // long handguard with vents
    addBox(g, m.accentBlue, 0.068, 0.078, 0.36, 0, b + 0.004, -0.33);
    addBox(g, m.cream, 0.072, 0.018, 0.24, 0, b - 0.03, -0.33);
    addBox(g, m.accentCyan, 0.074, 0.01, 0.04, 0, b + 0.022, -0.21);
    for (let i = 0; i < 5; i++) {
      addBox(g, m.metalDark, 0.004, 0.018, 0.05, 0.036, b + 0.008, -0.2 - i * 0.062);
      addBox(g, m.metalDark, 0.004, 0.018, 0.05, -0.036, b + 0.008, -0.2 - i * 0.062);
    }
    addBox(g, m.metal, 0.028, 0.012, 0.56, 0, b + 0.06, -0.285);
    for (let i = 0; i < 14; i++) addBox(g, m.metalDark, 0.031, 0.005, 0.012, 0, b + 0.066, 0.03 - i * 0.038);
    // barrel + chunky brake
    addCyl(g, m.metal, 0.03, 0.03, 0.035, 0, b + 0.008, -0.515);
    addCyl(g, m.metalDark, 0.018, 0.018, 0.62, 0, b + 0.008, -0.47);
    addCyl(g, m.metalMid, 0.03, 0.03, 0.09, 0, b + 0.008, -0.795);
    addBox(g, m.accent, 0.062, 0.022, 0.018, 0, b + 0.008, -0.77);
    addBox(g, m.accent, 0.062, 0.022, 0.018, 0, b + 0.008, -0.815);
    addCyl(g, m.accentCyan, 0.021, 0.021, 0.014, 0, b + 0.008, -0.846);
    // skeleton stock
    const stock = new THREE.Group(); g.add(stock);
    addBox(stock, m.accentBlue, 0.056, 0.04, 0.26, 0, b + 0.038, 0.26);
    addBox(stock, m.accentBlue, 0.056, 0.046, 0.24, 0, b - 0.06, 0.27);
    addBox(stock, m.cream, 0.06, 0.15, 0.04, 0, b - 0.012, 0.388);
    addBox(stock, m.accent, 0.062, 0.03, 0.044, 0, b - 0.012, 0.39);
    addBox(stock, m.rubber, 0.066, 0.168, 0.026, 0, b - 0.018, 0.416);
    addBox(stock, m.cream, 0.058, 0.036, 0.15, 0, b + 0.066, 0.25);
    addCyl(stock, m.metal, 0.009, 0.009, 0.034, 0, b + 0.05, 0.2);
    addCyl(stock, m.metal, 0.009, 0.009, 0.034, 0, b + 0.05, 0.3);
    // grip + trigger
    addBox(g, m.polymer, 0.048, 0.116, 0.056, 0, b - 0.1, 0.105, -0.26);
    addBox(g, m.accent, 0.05, 0.014, 0.058, 0, b - 0.148, 0.122, -0.26);
    addBox(g, m.metalDark, 0.008, 0.032, 0.008, 0, b - 0.07, 0.04);
    addBox(g, m.metalDark, 0.008, 0.006, 0.085, 0, b - 0.095, 0.078);
    addBox(g, m.brass, 0.006, 0.03, 0.008, 0, b - 0.074, 0.06, 0.2);
    // magazine
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalMid, 0.05, 0.11, 0.09, 0, -0.055, 0);
    addBox(mag, m.accentBlue, 0.052, 0.034, 0.092, 0, -0.012, 0);
    addBox(mag, m.polymer, 0.054, 0.018, 0.094, 0, -0.114, 0);
    addBox(mag, m.accentCyan, 0.055, 0.008, 0.096, 0, -0.102, 0);
    mag.position.set(0, b - 0.05, -0.075);
    // folded bipod
    addBox(g, m.metalDark, 0.052, 0.024, 0.032, 0, b - 0.048, -0.5);
    addCyl(g, m.metal, 0.008, 0.008, 0.24, -0.042, b - 0.056, -0.37, Math.PI / 2, 0, -0.04);
    addCyl(g, m.metal, 0.008, 0.008, 0.24, 0.042, b - 0.056, -0.37, Math.PI / 2, 0, 0.04);
    addBox(g, m.accent, 0.022, 0.014, 0.024, -0.048, b - 0.056, -0.49);
    addBox(g, m.accent, 0.022, 0.014, 0.024, 0.048, b - 0.056, -0.49);
    // big stylized scope
    addCyl(g, m.metalDark, 0.044, 0.04, 0.11, 0, 0, -0.135);
    addCyl(g, m.accent, 0.047, 0.047, 0.016, 0, 0, -0.192);
    addCyl(g, m.metalDark, 0.029, 0.029, 0.3, 0, 0, 0.035);
    addCyl(g, m.metalMid, 0.035, 0.035, 0.03, 0, 0, -0.06);
    addCyl(g, m.accentCyan, 0.035, 0.035, 0.03, 0, 0, 0.115);
    addBox(g, m.metalDark, 0.032, 0.03, 0.034, 0, -0.048, -0.06);
    addBox(g, m.metalDark, 0.032, 0.03, 0.034, 0, -0.048, 0.115);
    addCyl(g, m.metal, 0.021, 0.021, 0.03, 0, 0.044, 0.035, 0);
    addCyl(g, m.accent, 0.014, 0.014, 0.014, 0, 0.066, 0.035, 0);
    addCyl(g, m.metal, 0.019, 0.019, 0.03, 0.044, 0, 0.035, 0, 0, Math.PI / 2);
    addCyl(g, m.metalDark, 0.037, 0.03, 0.082, 0, 0, 0.232);
    addTorus(g, m.rubber, 0.033, 0.009, 0, 0, 0.278);
    const lensFront = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    addPlane(g, lensFront, 0.076, 0.076, 0, 0, -0.199);
    const lensRear = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    addPlane(g, lensRear, 0.054, 0.054, 0, 0, 0.276);
    // bolt handle
    const bolt = new THREE.Group(); g.add(bolt);
    addCyl(bolt, m.metalLight, 0.006, 0.006, 0.068, 0.036, 0.026, 0.062);
    addCyl(bolt, m.metal, 0.007, 0.007, 0.04, 0.048, b + 0.016, 0.064, 0, 0, Math.PI / 2);
    addSphere(bolt, m.accent, 0.015, 0.072, b + 0.016, 0.064);
    this._addLongHands(g, null, b, 0.105, -0.32, { supportY: b - 0.034, gripRx: -0.26 });
    return {
      pivot: g, muzzle: V3(0, b + 0.008, -0.855), bolt, boltTravel: 0.06, boltDur: 0.34, action: 'bolt',
      mag, magDropDist: 0.14, flashScale: 0.25, stock,
      lenses: [{ mat: lensFront, hip: 0.55, ads: 0.0 }, { mat: lensRear, hip: 0.35, ads: 0.0 }], reticle: null,
    };
  }

  _buildPistolF() {
    const g = new THREE.Group(); g.name = 'pistol'; const m = this.mats; const b = -0.043;
    // bright royal-blue/orange slide
    const slide = new THREE.Group(); g.add(slide);
    addBox(slide, m.accentBlue, 0.04, 0.044, 0.19, 0, -0.04, -0.035);
    addBox(slide, m.accent, 0.042, 0.012, 0.1, 0, -0.022, -0.07);
    addBox(slide, m.metalLight, 0.026, 0.008, 0.17, 0, -0.016, -0.035);
    addBox(slide, m.cream, 0.042, 0.018, 0.05, 0, -0.04, 0.005);
    for (let i = 0; i < 4; i++) addBox(slide, m.polymer, 0.042, 0.03, 0.007, 0, -0.042, 0.026 + i * 0.011);
    addBox(slide, m.rubber, 0.004, 0.02, 0.05, 0.021, -0.032, -0.03);
    addBox(slide, m.metalDark, 0.008, 0.016, 0.02, 0, -0.009, -0.112);
    addBox(slide, m.tritiumOrange, 0.005, 0.005, 0.005, 0, -0.002, -0.122);
    addBox(slide, m.metalDark, 0.008, 0.016, 0.014, -0.01, -0.009, 0.048);
    addBox(slide, m.metalDark, 0.008, 0.016, 0.014, 0.01, -0.009, 0.048);
    addBox(slide, m.tritiumGreen, 0.004, 0.004, 0.005, -0.01, -0.002, 0.056);
    addBox(slide, m.tritiumGreen, 0.004, 0.004, 0.005, 0.01, -0.002, 0.056);
    // barrel
    addCyl(g, m.metalLight, 0.012, 0.012, 0.032, 0, b, -0.145);
    addCyl(g, m.metalDark, 0.014, 0.014, 0.016, 0, b, -0.158);
    // frame + rail
    addBox(g, m.polymer, 0.036, 0.034, 0.17, 0, -0.073, -0.01);
    addBox(g, m.cream, 0.038, 0.02, 0.1, 0, -0.076, -0.085);
    addBox(g, m.metalDark, 0.026, 0.012, 0.06, 0, -0.09, -0.075);
    for (let i = 0; i < 3; i++) addBox(g, m.accentCyan, 0.027, 0.004, 0.009, 0, -0.097, -0.058 - i * 0.016);
    // grip
    addBox(g, m.polymer, 0.038, 0.136, 0.066, 0, -0.148, 0.058, -0.24);
    addBox(g, m.accentBlue, 0.04, 0.09, 0.052, 0, -0.156, 0.061, -0.24);
    for (let i = 0; i < 4; i++) addBox(g, m.rubber, 0.041, 0.006, 0.054, 0, -0.128 - i * 0.02, 0.055 + i * 0.0048, -0.24);
    // trigger guard
    addBox(g, m.metalDark, 0.008, 0.034, 0.008, 0, -0.098, -0.016);
    addBox(g, m.metalDark, 0.008, 0.006, 0.056, 0, -0.115, 0.012);
    addBox(g, m.brass, 0.006, 0.026, 0.008, 0, -0.099, 0.004, 0.2);
    // magazine base
    const mag = new THREE.Group(); g.add(mag);
    addBox(mag, m.metalDark, 0.033, 0.016, 0.068, 0, 0, 0, -0.24);
    addBox(mag, m.accent, 0.034, 0.008, 0.07, 0, -0.006, 0, -0.24);
    addBox(mag, m.metal, 0.012, 0.008, 0.012, 0, -0.008, -0.026, -0.24);
    mag.position.set(0, -0.216, 0.074);
    // weapon light
    addCyl(g, m.metalDark, 0.015, 0.015, 0.06, 0, -0.099, -0.05);
    addCyl(g, m.accentCyan, 0.017, 0.017, 0.01, 0, -0.099, -0.078);
    addCyl(g, m.lightLens, 0.012, 0.012, 0.006, 0, -0.099, -0.083);
    const lightLens = V3(0, -0.099, -0.086);
    // ---- hands ----
    const gr = -0.24;
    addBox(g, m.glove, 0.052, 0.078, 0.062, 0.018, -0.152, 0.1, gr, 0, -0.05);
    addBox(g, m.glove, 0.066, 0.02, 0.02, 0.004, -0.132, 0.028, 0.1, 0, 0.05);
    addBox(g, m.glove, 0.066, 0.02, 0.02, 0.004, -0.152, 0.033, 0.1, 0, 0.05);
    addBox(g, m.glove, 0.062, 0.02, 0.02, 0.002, -0.172, 0.04, gr, 0, 0.05);
    addBox(g, m.glovePad, 0.042, 0.03, 0.05, 0.045, -0.146, 0.096, gr, 0, -0.12);
    addBox(g, m.knuckle, 0.036, 0.014, 0.04, 0.05, -0.14, 0.07, gr, 0, -0.12);
    addBox(g, m.glove, 0.024, 0.026, 0.06, -0.026, -0.115, 0.06, 0.2, 0.2, 0.25);
    addBox(g, m.glove, 0.05, 0.07, 0.062, -0.026, -0.158, 0.088, gr, 0, 0.16);
    addBox(g, m.glove, 0.06, 0.02, 0.022, -0.002, -0.126, 0.024, 0.15, 0, 0.05);
    addBox(g, m.glove, 0.064, 0.02, 0.022, 0, -0.149, 0.026, 0.15, 0, 0.05);
    addBox(g, m.glove, 0.06, 0.02, 0.022, 0, -0.171, 0.038, gr, 0, 0.08);
    addBox(g, m.glove, 0.022, 0.026, 0.078, -0.033, -0.096, -0.018, 0.12, -0.1, -0.08);
    addBox(g, m.glovePad, 0.036, 0.028, 0.044, -0.05, -0.168, 0.082, gr, 0, 0.3);
    addLimb(g, m.glovePad, 0.037, 0.033, V3(0.03, -0.188, 0.142), V3(0.042, -0.16, 0.1), 10);
    addLimb(g, m.sleeve, 0.036, 0.058, V3(0.038, -0.185, 0.132), V3(0.235, -0.6, 0.34), 10);
    addLimb(g, m.glovePad, 0.036, 0.033, V3(-0.02, -0.19, 0.13), V3(-0.006, -0.162, 0.092), 10);
    addLimb(g, m.sleeve, 0.035, 0.056, V3(-0.016, -0.188, 0.122), V3(0.16, -0.62, 0.3), 10);
    return {
      pivot: g, muzzle: V3(0, b, -0.168), slide, bolt: null, action: 'slide', slideTravel: 0.04, boltDur: 0.13,
      mag, magDropDist: 0.13, flashScale: 0.15, lenses: [], reticle: null, lightLens, beam: true,
    };
  }

  // ------------------------------------------------------------------ public API
  setAspect(aspect) {
    const a = aspect || 16 / 9;
    this.camera.aspect = a;
    this.viewScale = clamp(a / 1.55, 0.62, 1);
    this.camera.updateProjectionMatrix();
  }

  setFov(fov) {
    this.baseFov = clamp(fov || 55, 35, 80);
  }

  setWeapon(id) {
    const next = this.weapons[id];
    if (!next) return;
    if (this.weapon && this.weapon !== next) this.weapon.pivot.visible = false;
    this.currentId = id;
    this.weapon = next;
    next.pivot.visible = this.visible;
    this.kick = 0; this.kickRot = 0; this.kickRoll = 0; this.flashT = 0;
    if (next.flashGroup) next.flashGroup.visible = false;
    if (this.flashLight) this.flashLight.intensity = 0;
    this.flashT = 0;
    this.actionActive = false; this.actionT = 0;
    this.reloading = false; this.reloadT = 0; this.reloadBlend = 0;
    this.meleeActive = false; this.meleeT = 0; this.switchT = 0;
    if (next.bolt) next.bolt.position.z = 0;
    if (next.pump) next.pump.position.z = 0;
    if (next.mag) {
      if (next.mag.userData.baseY === undefined) next.mag.userData.baseY = next.mag.position.y;
      next.mag.position.y = next.mag.userData.baseY;
      next.mag.visible = true;
    }
    this._applyFlashlight(next);
  }

  setVisible(v) {
    this.visible = !!v;
    if (this.weapon) this.weapon.pivot.visible = this.visible;
    if (!this.visible && this.weapon && this.weapon.flashGroup) this.weapon.flashGroup.visible = false;
  }

  setFlashlight(on) {
    this.flashlight = !!on;
    for (const id of Object.keys(this.weapons)) this._applyFlashlight(this.weapons[id]);
  }

  _applyFlashlight(w) {
    if (!w) return;
    if (w.beam) w.beam.visible = this.flashlight;
    if (this.mats && this.mats.lightLens) {
      this.mats.lightLens.emissiveIntensity = this.flashlight ? 3.4 : 0.15;
      this.mats.lightLens.color.setHex(this.flashlight ? 0xfff4d8 : 0x8f98a2);
    }
  }

  fire(opts = {}) {
    const w = this.weapon;
    if (!w) return;
    const t = w.tune;
    const strength = opts.strength !== undefined ? opts.strength : 1;
    this.kick = Math.min(2.2, this.kick + t.strength * 0.62 * strength);
    this.kickRot = Math.min(1.9, this.kickRot + t.strength * 0.7 * strength);
    this.kickRoll = opts.side !== undefined ? clamp(opts.side, -1, 1) : (Math.random() * 2 - 1);
    this.flashDur = 0.048 + Math.min(0.03, strength * 0.018);
    this.flashT = this.flashDur;
    const fg = w.flashGroup;
    if (fg) {
      fg.visible = true;
      const sc = w.flashScale * (0.85 + Math.random() * 0.35) * (0.85 + 0.22 * strength);
      fg.userData.baseScale = sc;
      fg.scale.setScalar(sc);
      fg.rotation.z = Math.random() * Math.PI * 2;
    }
    this.actionActive = true; this.actionT = 0;
    this.actionDur = w.action === 'pump' ? w.pumpDur : w.boltDur;
  }

  startReload(duration) {
    this.reloading = true;
    this.reloadT = 0;
    this.reloadDur = Math.max(0.3, duration || 1.8);
  }

  cancelReload() {
    this.reloading = false;
    this.reloadT = 0;
  }

  startMelee() {
    this.reloading = false; this.reloadT = 0;
    this.meleeActive = true; this.meleeT = 0; this.meleeDur = 0.44;
  }

  startSwitch() {
    this.reloading = false; this.reloadT = 0;
    this.meleeActive = false; this.meleeT = 0;
    this.switchT = this.switchDur;
  }

  getMuzzleWorldInView() {
    const w = this.weapon;
    if (!w) return this._muzzle.set(0, 0, 0);
    w.pivot.updateWorldMatrix(true, false);
    return this._muzzle.copy(w.muzzle).applyMatrix4(w.pivot.matrixWorld);
  }

  _meleePose(p) {
    const k0 = { x: 0.085, y: 0.015, z: 0.03, rx: 0.1, ry: -0.22, rz: -0.3 };
    const k1 = { x: -0.25, y: -0.05, z: -0.16, rx: -0.18, ry: 1.0, rz: 0.45 };
    if (p < 0.28) {
      const u = smoothstep(0, 0.28, p);
      return { x: k0.x * u, y: k0.y * u, z: k0.z * u, rx: k0.rx * u, ry: k0.ry * u, rz: k0.rz * u };
    }
    if (p < 0.6) {
      const v = smoothstep(0.28, 0.6, p);
      return {
        x: k0.x + (k1.x - k0.x) * v, y: k0.y + (k1.y - k0.y) * v, z: k0.z + (k1.z - k0.z) * v,
        rx: k0.rx + (k1.rx - k0.rx) * v, ry: k0.ry + (k1.ry - k0.ry) * v, rz: k0.rz + (k1.rz - k0.rz) * v,
      };
    }
    const u = smoothstep(0.6, 1, p);
    return {
      x: k1.x * (1 - u), y: k1.y * (1 - u), z: k1.z * (1 - u),
      rx: k1.rx * (1 - u), ry: k1.ry * (1 - u), rz: k1.rz * (1 - u),
    };
  }

  update(dt, state = {}) {
    dt = clamp(dt || 0, 0, 0.05);
    const w = this.weapon;
    if (!w) return;
    const time = state.time || 0;
    const adsT = clamp01(state.ads || 0);
    const sprintT = clamp01(state.sprint || 0) * (1 - adsT * 0.78);
    this.adsSm = damp(this.adsSm, adsT, 15, dt);
    this.sprintSm = damp(this.sprintSm, sprintT, 10, dt);
    const ads = this.adsSm, sprint = this.sprintSm;

    // Weapon camera FOV zoom while aiming
    const targetFov = clamp(this.baseFov * (1 + (w.tune.adsFov - 1) * ads) + (state.fovKick || 0) * 2, 25, 85);
    this.fov = damp(this.fov, targetFov, 14, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.02) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }

    const speed = clamp01(state.speed || 0);
    const grounded = state.grounded !== false;
    const swayScale = state.swayScale !== undefined ? clamp(state.swayScale, 0, 1.5) : 1;
    const bobScale = state.bobScale !== undefined ? clamp(state.bobScale, 0, 1.5) : 1;

    // Kick + action decay
    this.kick = damp(this.kick, 0, 15, dt);
    this.kickRot = damp(this.kickRot, 0, 11, dt);

    // Bob phase advances with movement
    if (grounded) this.bobPhase += dt * (4.4 + speed * 8.2) * (speed > 0.04 ? 1 : 0.3);

    // Muzzle flash
    if (this.flashT > 0) {
      this.flashT = Math.max(0, this.flashT - dt);
      const f = this.flashT / this.flashDur;
      const fg = w.flashGroup;
      if (fg) {
        fg.visible = this.flashT > 0;
        if (fg.userData.baseScale) fg.scale.setScalar(fg.userData.baseScale * (0.72 + 0.38 * f));
        fg.rotation.z += dt * 9;
      }
    } else if (w.flashGroup && w.flashGroup.visible) {
      w.flashGroup.visible = false;
    }

    // Bolt / slide / pump action
    let actionOff = 0;
    if (this.actionActive) {
      this.actionT += dt;
      const p = clamp01(this.actionT / Math.max(0.04, this.actionDur));
      let stroke;
      if (w.action === 'pump') {
        if (p < 0.18) stroke = smoothstep(0, 0.18, p);
        else if (p < 0.62) stroke = 1;
        else stroke = 1 - smoothstep(0.62, 1, p);
        actionOff = stroke * (w.pumpTravel || 0.09);
        if (w.pump) w.pump.position.z = actionOff;
      } else {
        stroke = Math.sin(Math.PI * p);
        const travel = w.action === 'slide' ? (w.slideTravel || 0.04) : (w.boltTravel || 0.03);
        actionOff = stroke * travel;
        if (w.bolt) w.bolt.position.z = actionOff;
        else if (w.slide) w.slide.position.z = actionOff;
      }
      if (p >= 1) {
        this.actionActive = false;
        if (w.bolt) w.bolt.position.z = 0;
        if (w.slide) w.slide.position.z = 0;
        if (w.pump) w.pump.position.z = 0;
      }
    }

    // Reload timeline
    let relEnv = 0, magDrop = 0;
    if (this.reloading) {
      this.reloadT += dt;
      const p = clamp01(this.reloadT / this.reloadDur);
      relEnv = smoothstep(0, 0.15, p) * (1 - smoothstep(0.85, 1, p));
      if (p < 0.2) magDrop = 0;
      else if (p < 0.32) magDrop = smoothstep(0.2, 0.32, p);
      else if (p < 0.58) magDrop = 1;
      else if (p < 0.82) magDrop = 1 - smoothstep(0.58, 0.82, p);
      else magDrop = 0;
      if (p >= 1) { this.reloading = false; relEnv = 0; magDrop = 0; }
    }
    this.reloadBlend = damp(this.reloadBlend, relEnv, 22, dt);
    if (w.mag) {
      if (w.mag.userData.baseY === undefined) w.mag.userData.baseY = w.mag.position.y;
      w.mag.position.y = w.mag.userData.baseY - magDrop * w.magDropDist;
      w.mag.visible = magDrop < 0.97;
    }

    // Melee swipe
    let melee = null;
    if (this.meleeActive) {
      this.meleeT += dt;
      const p = clamp01(this.meleeT / this.meleeDur);
      if (p >= 1) { this.meleeActive = false; melee = null; }
      else melee = this._meleePose(p);
    }

    // Switch dip
    let switchDip = 0;
    if (this.switchT > 0) {
      this.switchT = Math.max(0, this.switchT - dt);
      const e = 1 - this.switchT / this.switchDur;
      switchDip = Math.pow(Math.sin(Math.PI * clamp01(e)), 1.2);
    }

    // Base pose blend hip <-> ADS
    const h = w.hipPos, a = w.adsPos, hr = w.hipRot, ar = w.adsRot;
    let px = h.x + (a.x - h.x) * ads;
    let py = h.y + (a.y - h.y) * ads;
    let pz = h.z + (a.z - h.z) * ads;
    // Narrow screens have a small horizontal FOV; pull the hip pose inward so the weapon stays on screen.
    px *= clamp(this.camera.aspect / 1.6, 0.3, 1);
    let rx = hr.x + (ar.x - hr.x) * ads;
    let ry = hr.y + (ar.y - hr.y) * ads;
    let rz = hr.z + (ar.z - hr.z) * ads;

    // Crouch / lean
    const crouch = clamp01(state.crouch || 0);
    py -= 0.006 * crouch; rz += 0.015 * crouch;
    const lean = clamp(state.lean || 0, -1, 1);
    rz -= lean * 0.075; px -= lean * 0.025;

    // Sprint carry pose
    px -= 0.035 * sprint; py -= 0.055 * sprint; pz += 0.035 * sprint;
    rx -= 0.14 * sprint; ry += 0.42 * sprint; rz += 0.16 * sprint;

    // Movement bob
    const amp = Math.pow(speed, 0.7) * (1 - ads * 0.82) * bobScale * (grounded ? 1 : 0.35);
    px += Math.sin(this.bobPhase) * 0.0075 * amp;
    py += (-Math.abs(Math.cos(this.bobPhase)) * 0.0065 + 0.0032) * amp;
    rz += Math.sin(this.bobPhase) * 0.017 * amp;
    rx += Math.cos(this.bobPhase * 2) * 0.005 * amp;

    // Idle breathing
    const br = (1 - ads * 0.55) * (1 - speed * 0.45) * swayScale;
    py += Math.sin(time * 1.35) * 0.0022 * br;
    rx += Math.sin(time * 0.9 + 0.5) * 0.0035 * br;
    rz += Math.sin(time * 0.7 + 1.2) * 0.0025 * br;

    // Look sway
    const sx = clamp(state.swayX || 0, -1.5, 1.5), sy = clamp(state.swayY || 0, -1.5, 1.5);
    const sw = swayScale * (1 - ads * 0.65);
    px += -sx * 0.016 * sw; py += -sy * 0.011 * sw;
    ry += -sx * 0.04 * sw; rz += -sx * 0.028 * sw; rx += -sy * 0.032 * sw;

    // Landing dip
    const lk = clamp01(state.landKick || 0);
    py -= lk * 0.038; rx += lk * 0.05;

    // Reload dip
    const rb = this.reloadBlend;
    if (rb > 0.0005) {
      py -= 0.1 * rb; px -= 0.022 * rb; pz += 0.015 * rb;
      rx -= 0.32 * rb; rz += 0.4 * rb; ry += 0.12 * rb;
    }

    // Melee swipe pose
    if (melee) {
      px += melee.x; py += melee.y; pz += melee.z;
      rx += melee.rx; ry += melee.ry; rz += melee.rz;
    }

    // Switch / death pose
    if (switchDip > 0) { py -= 0.2 * switchDip; rx -= 0.55 * switchDip; rz += 0.25 * switchDip; }
    const dead = clamp01(state.dead || 0);
    if (dead > 0) { py -= 0.24 * dead; rx -= 0.7 * dead; rz += 0.3 * dead; }

    // Recoil kick
    pz += this.kick * w.tune.back;
    py += this.kickRot * 0.005;
    rx += this.kickRot * w.tune.rotX;
    rz += this.kickRot * this.kickRoll * w.tune.roll;

    const narrow = this.camera.aspect < 0.8;
    pz -= (narrow ? 0.12 : 0.05) * (1 - ads);
    w.pivot.position.set(px, py, pz);
    w.pivot.rotation.set(rx, ry, rz);
    const ultra = this.camera.aspect > 1.95;
    const hipScale = this.viewScale * (narrow ? 0.46 : (ultra ? 0.6 : 0.7));
    w.pivot.scale.setScalar(hipScale + (1 - hipScale) * ads);
    w.pivot.visible = this.visible;
    // Shared muzzle light follows the flash timer (never adds/removes a light from the scene).
    if (this.flashLight) {
      const fl = this.flashT > 0 ? (this.flashT / this.flashDur) : 0;
      this.flashLight.intensity = fl * 3.0;
      if (fl > 0) {
        w.pivot.updateMatrixWorld(true);
        this.flashLight.position.copy(w.muzzle).applyMatrix4(w.pivot.matrixWorld);
      }
    }
    if (w.stock) w.stock.visible = ads < 0.55;

    // Lens fade while aiming
    for (const l of w.lenses) {
      const op = l.hip + (l.ads - l.hip) * ads;
      if (Math.abs(l.mat.opacity - op) > 0.002) l.mat.opacity = op;
    }
    if (w.reticle) w.reticle.visible = true;
  }
}
