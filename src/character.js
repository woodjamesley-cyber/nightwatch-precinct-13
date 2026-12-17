// Procedural humanoid models for NIGHTWATCH: PRECINCT 13.
// Stylized semi-realistic "Fortnite-like" characters: chunky clean proportions,
// layered tactical gear, bright readable colors and emissive accents.
// Orientation: model local forward is -Z. Set group.rotation.y = yaw where world
// forward = (-sin(yaw), 0, -cos(yaw)). Root `group` origin sits at the feet on the ground.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CHARACTER_HEIGHT = 1.78;
export const BOSS_HEIGHT = 2.05;
export const HEAD_Y = 1.62;          // head centre height at scale 1 (standing)
export const HEAD_RADIUS = 0.17;
export const BODY_RADIUS = 0.3;
export const CROUCH_HEAD_DROP = 0.34; // world head drop at full crouch = this * scale
export const CHARACTER = Object.freeze({
  forward: '-Z', height: CHARACTER_HEIGHT, bossHeight: BOSS_HEIGHT,
  headY: HEAD_Y, headRadius: HEAD_RADIUS, bodyRadius: BODY_RADIUS, crouchHeadDrop: CROUCH_HEAD_DROP,
});

// ---------------------------------------------------------------------------
// Shared geometry helpers (cached across every character)
// ---------------------------------------------------------------------------
const G = {};
function boxGeo(w, h, d) {
  const k = `b|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  return G[k] || (G[k] = new THREE.BoxGeometry(w, h, d));
}
function capsuleGeo(r, len, radial = 10) {
  const k = `k|${r.toFixed(3)}|${len.toFixed(3)}|${radial}`;
  return G[k] || (G[k] = new THREE.CapsuleGeometry(r, len, 4, radial));
}
function cylGeo(rt, rb, h, seg = 8) {
  const k = `c|${rt.toFixed(3)}|${rb.toFixed(3)}|${h.toFixed(3)}|${seg}`;
  return G[k] || (G[k] = new THREE.CylinderGeometry(rt, rb, h, seg));
}
function sphereGeo(r, ws = 10, hs = 7) {
  const k = `s|${r.toFixed(3)}|${ws}|${hs}`;
  return G[k] || (G[k] = new THREE.SphereGeometry(r, ws, hs));
}
function domeGeo(r, ws = 12, hs = 6, phi = Math.PI * 0.46) {
  const k = `d|${r.toFixed(3)}|${ws}|${hs}|${phi.toFixed(3)}`;
  return G[k] || (G[k] = new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, phi));
}
function planeGeo(w, h) {
  const k = `p|${w.toFixed(3)}|${h.toFixed(3)}`;
  return G[k] || (G[k] = new THREE.PlaneGeometry(w, h));
}
function add(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
// Merge a rigid rig segment's direct child meshes into one mesh per material.
// Keeps animation groups and the per-character material references intact.
function compactRigid(group) {
  if (!group) return;
  const byMat = new Map();
  for (const ch of [...group.children]) {
    if (!ch.isMesh) continue;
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
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    for (const m of meshes) group.remove(m);
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

// ---------------------------------------------------------------------------
// Shared canvas textures (lazy, guarded for non-DOM environments)
// ---------------------------------------------------------------------------
const TEX = {};
function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function toTexture(canvas) {
  if (!canvas) return null;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function glowTexture() {
  if (TEX.glow !== undefined) return TEX.glow;
  const c = makeCanvas(64, 64);
  if (!c) return (TEX.glow = null);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.34)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return (TEX.glow = toTexture(c));
}

// Bright SRT / WARDEN uniform patches.
function patchTexture(kind, big = false) {
  const key = `${kind}|${big ? 1 : 0}`;
  if (TEX[key] !== undefined) return TEX[key];
  const w = 256, h = big ? 128 : 96;
  const c = makeCanvas(w, h);
  if (!c) return (TEX[key] = null);
  const ctx = c.getContext('2d');
  const isWarden = kind === 'warden';
  const accent = kind === 'srt' ? '#2fe6ff' : (isWarden ? '#ff3a2a' : '#ff9f1c');
  ctx.fillStyle = isWarden ? '#1a1d24' : '#1f4fa3';
  ctx.fillRect(0, 0, w, h);
  // subtle top highlight
  const gr = ctx.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(255,255,255,0.16)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0)');
  gr.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accent; ctx.lineWidth = 5; ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = accent; ctx.fillRect(14, 14, 10, h - 28);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = isWarden ? '#ff5a48' : '#ffffff';
  if (kind === 'police') {
    ctx.font = `900 ${big ? 62 : 46}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText('POLICE', w / 2 + 6, h * 0.43);
    ctx.fillStyle = accent; ctx.font = '700 17px "Courier New", monospace';
    ctx.fillText('PRECINCT 13', w / 2 + 6, h - 19);
  } else if (kind === 'srt') {
    ctx.font = `900 ${big ? 62 : 46}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText('S.R.T.', w / 2 + 6, h * 0.43);
    ctx.fillStyle = accent; ctx.font = '700 17px "Courier New", monospace';
    ctx.fillText('TEAM 7', w / 2 + 6, h - 19);
  } else if (kind === 'srt7') {
    ctx.font = `900 ${big ? 64 : 46}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText('SRT-7', w / 2 + 6, h * 0.43);
    ctx.fillStyle = accent; ctx.font = '700 16px "Courier New", monospace';
    ctx.fillText('POINT OFFICER', w / 2 + 6, h - 19);
  } else {
    ctx.font = `900 ${big ? 58 : 44}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText('WARDEN', w / 2, h * 0.43);
    ctx.fillStyle = accent; ctx.font = '700 16px "Courier New", monospace';
    ctx.fillText('PRECINCT 13', w / 2, h - 19);
  }
  return (TEX[key] = toTexture(c));
}

// Mask / face textures drawn on planes just in front of the head.
function maskTexture(style) {
  const key = `mask|${style}`;
  if (TEX[key] !== undefined) return TEX[key];
  const S = 256;
  const c = makeCanvas(S, S);
  if (!c) return (TEX[key] = null);
  const ctx = c.getContext('2d');
  if (style === 'skull') {
    ctx.fillStyle = '#e9e2d0';
    ctx.fillRect(0, 0, S, S);
    const gr = ctx.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, 'rgba(255,255,255,0.18)');
    gr.addColorStop(0.62, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(20,16,12,0.55)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#0a0b0e';
    ctx.beginPath(); ctx.ellipse(82, 100, 36, 30, -0.18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(174, 100, 36, 30, 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(128, 122); ctx.lineTo(112, 160); ctx.lineTo(144, 160); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#1a1714'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(70, 186); ctx.lineTo(186, 186); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const x = 78 + i * 16.5;
      ctx.beginPath(); ctx.moveTo(x, 174); ctx.lineTo(x + (i % 2 ? 1.5 : -1), 214); ctx.stroke();
    }
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(25,20,16,0.7)';
    ctx.beginPath(); ctx.moveTo(48, 38); ctx.lineTo(70, 62); ctx.lineTo(64, 78); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(205, 190); ctx.lineTo(214, 214); ctx.lineTo(200, 232); ctx.stroke();
  } else if (style === 'ghost') {
    ctx.fillStyle = '#dbe7e8';
    ctx.fillRect(0, 0, S, S);
    const gr = ctx.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(30,40,46,0.5)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#06080a';
    ctx.beginPath(); ctx.ellipse(84, 104, 28, 40, 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(172, 104, 28, 40, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,48,52,0.55)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(84, 104, 38, 50, 0.12, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(172, 104, 38, 50, -0.12, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#06080a';
    ctx.beginPath(); ctx.ellipse(128, 192, 24, 42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(12,14,16,0.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(128, 154); ctx.lineTo(120, 172); ctx.moveTo(128, 154); ctx.lineTo(137, 174); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(196, 30); ctx.lineTo(176, 58); ctx.lineTo(188, 76); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(44, 206); ctx.lineTo(62, 190); ctx.lineTo(58, 172); ctx.stroke();
  } else if (style === 'balaclava') {
    ctx.fillStyle = '#20242c';
    ctx.fillRect(0, 0, S, S);
    // knit ribbing
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 3;
    for (let x = 8; x < S; x += 14) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); }
    // eye opening
    ctx.fillStyle = '#c99a78';
    ctx.beginPath(); ctx.ellipse(128, 108, 82, 34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(20,16,14,0.45)';
    ctx.fillRect(50, 84, 62, 42); ctx.fillRect(144, 84, 62, 42);
    ctx.fillStyle = '#f2ede2';
    ctx.beginPath(); ctx.ellipse(82, 106, 16, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(174, 106, 16, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a0b0e';
    ctx.beginPath(); ctx.arc(82, 106, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(174, 106, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff3a22';
    ctx.beginPath(); ctx.arc(84, 106, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(176, 106, 2.2, 0, Math.PI * 2); ctx.fill();
    // mouth seam
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(88, 190); ctx.lineTo(168, 190); ctx.stroke();
  } else {
    // bandana face: skin, eye shadow, bright red bandana over lower half
    ctx.fillStyle = '#c99a78';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(25,18,14,0.5)';
    ctx.fillRect(50, 78, 60, 42); ctx.fillRect(146, 78, 60, 42);
    ctx.fillStyle = '#f2ede2';
    ctx.beginPath(); ctx.ellipse(82, 100, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(174, 100, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a0b0e';
    ctx.beginPath(); ctx.arc(82, 100, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(174, 100, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath(); ctx.moveTo(36, 150); ctx.lineTo(220, 148); ctx.lineTo(208, 256); ctx.lineTo(48, 256); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.moveTo(60, 184); ctx.lineTo(196, 166); ctx.lineTo(200, 186); ctx.lineTo(58, 202); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,160,0.55)';
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(72 + i * 24, 218, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(40, 150); ctx.lineTo(216, 150); ctx.stroke();
  }
  return (TEX[key] = toTexture(c));
}

// ---------------------------------------------------------------------------
// Weapon id normalization
// ---------------------------------------------------------------------------
const WEAPON_ALIASES = { ally: 'carbine', rocket: 'at', launcher: 'at', melee: 'pipe', sniper: 'dmr', heavy: 'mg' };
const WEAPON_IDS = new Set(['carbine', 'smg', 'shotgun', 'dmr', 'pistol', 'rifle', 'at', 'mg', 'pipe', 'boss']);
function normalizeWeapon(id, kind, variant) {
  let w = String(id || '').toLowerCase();
  if (WEAPON_ALIASES[w]) w = WEAPON_ALIASES[w];
  if (kind === 'boss') return 'boss';
  if (!w) {
    if (kind === 'player' || kind === 'ally') return 'carbine';
    return ['rifle', 'smg', 'shotgun', 'pipe'][Math.abs(variant | 0) % 4];
  }
  if (w === 'boss') return 'rifle';
  if (!WEAPON_IDS.has(w)) return 'rifle';
  return w;
}

// ---------------------------------------------------------------------------
// CharacterModel
// ---------------------------------------------------------------------------
export class CharacterModel {
  constructor(opts = {}) {
    this.kind = opts.kind === 'boss' ? 'boss' : opts.kind === 'ally' ? 'ally' : opts.kind === 'player' ? 'player' : 'suspect';
    this.variant = Math.abs(opts.variant | 0) || 0;
    this.name = opts.name || '';
    this.isBoss = this.kind === 'boss';
    this.isAlly = this.kind === 'ally';
    this.isPlayer = this.kind === 'player';
    this.isSrt = this.isPlayer || this.isAlly;
    this.scale = this.isBoss ? BOSS_HEIGHT / CHARACTER_HEIGHT : 1;
    this.height = this.isBoss ? BOSS_HEIGHT : CHARACTER_HEIGHT;
    this.bodyRadius = this.isBoss ? 0.42 : BODY_RADIUS;
    this.headRadius = HEAD_RADIUS * this.scale;
    this.headY = HEAD_Y * this.scale;
    this.crouchDrop = CROUCH_HEAD_DROP * this.scale;
    this.weaponKind = normalizeWeapon(opts.weapon, this.kind, this.variant);

    // Animation state
    this.time = opts.phase || 0;
    this.phase = (this.variant * 1.71) % (Math.PI * 2);
    this.moveBlend = 0;
    this.aimBlend = 0;
    this.reloadBlend = 0;
    this.crouchBlend = 0;
    this.sprintBlend = 0;
    this.speedNorm = 0;
    this.flinch = 0;
    this.flashV = 0;
    this._flashActive = false;
    this.deathT = 0;
    this.dead = false;
    this.deathDur = this.isBoss ? 1.0 : 0.62;
    this.deathDir = this.isBoss ? -1 : (this.variant % 2 === 0 ? 1 : -1);
    this.deathTwist = this.variant % 2 === 0 ? 0.08 : -0.07;
    this.stunnedBlend = 0;
    this.chemOn = true;
    this.aimPitch = 0;
    this.harvestBlend = 0;
    this.toolKind = null;
    this.toolGroup = null;

    this.flashMats = [];
    this._buildMaterials();
    this._build();
  }

  // ---- materials ----
  _mat(key, color, extra = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.08, ...extra });
    this.mats[key] = m;
    this.flashMats.push({ m, baseE: m.emissive.clone(), baseI: m.emissiveIntensity });
    return m;
  }

  _buildMaterials() {
    const boss = this.isBoss, player = this.isPlayer, ally = this.isAlly;
    const v = this.variant % 4;
    this.mats = {};
    const skinTones = [0xd9a47e, 0xb97f5c, 0xe8b894, 0x8d5f45];

    if (player) {
      this._mat('uniform', 0x2456b8, { roughness: 0.62, metalness: 0.06 });
      this._mat('pants', 0x162b55, { roughness: 0.7, metalness: 0.04 });
      this._mat('vest', 0x17233d, { roughness: 0.58, metalness: 0.12 });
      this._mat('armor', 0x314a78, { roughness: 0.42, metalness: 0.35 });
      this._mat('skin', skinTones[0], { roughness: 0.75, metalness: 0.0 });
      this._mat('boots', 0x1b1f2a, { roughness: 0.8, metalness: 0.05 });
      this._mat('gloves', 0x232b3a, { roughness: 0.7, metalness: 0.05 });
      this._mat('gun', 0x2b3445, { roughness: 0.38, metalness: 0.55 });
      this._mat('gunAccent', 0xff9f1c, { roughness: 0.45, metalness: 0.25 });
      this._mat('accent', 0xff9f1c, { roughness: 0.5, metalness: 0.15 });
      this._mat('glow', 0xffd27a, { emissive: 0xff9a1f, emissiveIntensity: 2.4, roughness: 0.35, metalness: 0.0 });
      this.accentHex = 0xff9f1c; this.glowHex = 0xff9a1f;
    } else if (ally) {
      this._mat('uniform', 0x2a63c4, { roughness: 0.62, metalness: 0.06 });
      this._mat('pants', 0x1b3566, { roughness: 0.7, metalness: 0.04 });
      this._mat('vest', 0x1a2a47, { roughness: 0.58, metalness: 0.12 });
      this._mat('armor', 0x35507e, { roughness: 0.42, metalness: 0.35 });
      this._mat('skin', skinTones[v % skinTones.length], { roughness: 0.75, metalness: 0.0 });
      this._mat('boots', 0x1a1e28, { roughness: 0.8, metalness: 0.05 });
      this._mat('gloves', 0x202838, { roughness: 0.7, metalness: 0.05 });
      this._mat('gun', 0x2a3344, { roughness: 0.38, metalness: 0.55 });
      this._mat('gunAccent', 0x2fe6ff, { roughness: 0.45, metalness: 0.25 });
      this._mat('accent', 0x2fe6ff, { roughness: 0.5, metalness: 0.15 });
      this._mat('glow', 0xaef7ff, { emissive: 0x2fe6ff, emissiveIntensity: 2.6, roughness: 0.35, metalness: 0.0 });
      this.accentHex = 0x2fe6ff; this.glowHex = 0x2fe6ff;
    } else if (boss) {
      this._mat('uniform', 0x1c2029, { roughness: 0.66, metalness: 0.1 });
      this._mat('pants', 0x141821, { roughness: 0.72, metalness: 0.08 });
      this._mat('vest', 0x202632, { roughness: 0.55, metalness: 0.2 });
      this._mat('armor', 0x343b4a, { roughness: 0.38, metalness: 0.45 });
      this._mat('skin', 0x2a2d34, { roughness: 0.8, metalness: 0.0 });
      this._mat('boots', 0x0e1117, { roughness: 0.82, metalness: 0.08 });
      this._mat('gloves', 0x181c24, { roughness: 0.7, metalness: 0.1 });
      this._mat('gun', 0x232833, { roughness: 0.36, metalness: 0.6 });
      this._mat('gunAccent', 0x8f241e, { roughness: 0.42, metalness: 0.35 });
      this._mat('accent', 0x9a221c, { roughness: 0.48, metalness: 0.25 });
      this._mat('glow', 0xffc0b0, { emissive: 0xff2a1a, emissiveIntensity: 3.2, roughness: 0.35, metalness: 0.0 });
      this.accentHex = 0xff2a1a; this.glowHex = 0xff2a1a;
    } else {
      const outfits = [
        { uniform: 0x5b3fa8, pants: 0x2a2f45, vest: 0x1c1f2e, armor: 0x3a3f55, accent: 0xf2b632, hood: 0x4a3390 },
        { uniform: 0x3f7a5a, pants: 0x2b3440, vest: 0x1d2a2a, armor: 0x3a4a48, accent: 0xff8a2a, hood: 0x2f5f46 },
        { uniform: 0xa8323f, pants: 0x2a2d3a, vest: 0x2a1c24, armor: 0x4a3038, accent: 0xf2e2c4, hood: 0x7e2430 },
        { uniform: 0x2f7f8f, pants: 0x2a3038, vest: 0x1c2a30, armor: 0x3a4a52, accent: 0xffd23f, hood: 0x256673 },
      ];
      const o = outfits[v];
      this._mat('uniform', o.uniform, { roughness: 0.68, metalness: 0.04 });
      this._mat('pants', o.pants, { roughness: 0.72, metalness: 0.04 });
      this._mat('vest', o.vest, { roughness: 0.62, metalness: 0.1 });
      this._mat('armor', o.armor, { roughness: 0.48, metalness: 0.25 });
      this._mat('skin', skinTones[(this.variant + 1) % skinTones.length], { roughness: 0.75, metalness: 0.0 });
      this._mat('boots', 0x1a1c22, { roughness: 0.82, metalness: 0.05 });
      this._mat('gloves', v === 2 ? 0xb98a68 : 0x22252c, { roughness: 0.72, metalness: 0.04 });
      this._mat('gun', 0x2a2c33, { roughness: 0.42, metalness: 0.5 });
      this._mat('gunAccent', 0x8a3a2a, { roughness: 0.5, metalness: 0.3 });
      this._mat('accent', o.accent, { roughness: 0.55, metalness: 0.12 });
      this._mat('hood', o.hood, { roughness: 0.72, metalness: 0.02 });
      this._mat('mask', 0x1a1d24, { roughness: 0.8, metalness: 0.02 });
      this._mat('glow', 0xffc2b5, { emissive: 0xff2a1c, emissiveIntensity: 3.0, roughness: 0.35, metalness: 0.0 });
      this.accentHex = 0xff2a1e; this.glowHex = 0xff2a1c;
    }
  }

  // ---- build orchestrator ----
  _build() {
    const boss = this.isBoss, srt = this.isSrt, player = this.isPlayer;
    const m = this.mats;
    this.group = new THREE.Group();
    this.group.name = `char-${this.kind}-${this.variant}`;
    this.rig = new THREE.Group();
    this.rig.scale.setScalar(this.scale);
    this.group.add(this.rig);

    const bulkArm = boss ? 1.42 : (player ? 1.04 : 1.0);
    const bulkLeg = boss ? 1.38 : (player ? 1.02 : 1.0);
    const torsoW = boss ? 0.60 : (srt ? 0.45 : 0.44);
    const torsoD = boss ? 0.34 : (srt ? 0.25 : 0.24);
    const chestY = 0.45;
    this._dims = { bulkArm, bulkLeg, torsoW, torsoD, chestY };

    this.hips = new THREE.Group();
    this.hips.position.y = 0.92;
    this.rig.add(this.hips);
    this._buildLegs(m);

    this.spine = new THREE.Group();
    this.spine.position.set(0, 0.02, 0);
    this.hips.add(this.spine);
    this._buildTorso(m);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, chestY + 0.21, 0);
    this.spine.add(this.headGroup);
    if (srt) this._buildSrtHead(m, player);
    else if (boss) this._buildBossHead(m);
    else this._buildSuspectHead(m, this.variant % 4);

    const shoulderHalf = torsoW / 2 + 0.045 * bulkArm;
    this._shoulderHalf = shoulderHalf;
    this._buildArms(m, shoulderHalf);

    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.14, 0.26, -0.2);
    this.spine.add(this.weaponPivot);
    this._buildWeapon();

    // Fold each rigid segment into a few meshes (big draw-call saving with 12+ actors).
    for (const l of this.legs) { compactRigid(l.hip); compactRigid(l.knee); }
    compactRigid(this.spine);
    compactRigid(this.headGroup);
    for (const a of this.arms) { compactRigid(a.shoulder); compactRigid(a.elbow); }

    this._buildGlow(m, shoulderHalf);
    this._buildTool(m);
    this._resetPose();
  }

  _buildLegs(m) {
    const { bulkLeg, torsoD } = this._dims;
    const boss = this.isBoss, srt = this.isSrt;
    this.legs = [-1, 1].map((side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.115 * bulkLeg, 0, 0);
      this.hips.add(hip);
      const thigh = add(hip, capsuleGeo(0.09 * bulkLeg, 0.28, 10), m.pants, 0, -0.22, 0);
      thigh.scale.set(1.0, 1.0, 0.95);
      add(hip, boxGeo(0.055, 0.14, 0.12), m.vest, side * 0.07 * bulkLeg, -0.25, 0.01);
      if (srt && side === 1) {
        add(hip, boxGeo(0.075, 0.17, 0.11), m.vest, 0.11, -0.25, 0.0);
        add(hip, boxGeo(0.08, 0.025, 0.12), m.accent, 0.11, -0.17, 0.0);
      }
      if (boss) add(hip, boxGeo(0.2 * bulkLeg, 0.3, 0.08), m.armor, 0, -0.22, -0.11);
      if (srt) add(hip, boxGeo(0.19 * bulkLeg, 0.028, 0.185), m.accent, 0, -0.16, 0);
      add(hip, sphereGeo(0.086 * bulkLeg, 10, 7), m.pants, 0, -0.44, 0);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);
      const shin = add(knee, capsuleGeo(0.075 * bulkLeg, 0.24, 10), m.pants, 0, -0.2, 0);
      shin.scale.set(1.0, 1.0, 0.96);
      const kp = add(knee, sphereGeo(0.086 * bulkLeg, 10, 7), boss || srt ? m.armor : m.accent, 0, -0.045, -0.072);
      kp.scale.set(1.04, 1.12, 0.56);
      if (boss) {
        add(knee, boxGeo(0.14, 0.22, 0.06), m.armor, 0, -0.2, -0.075);
        add(knee, boxGeo(0.03, 0.16, 0.024), m.glow, side * 0.072 * bulkLeg, -0.2, -0.06);
      }
      add(knee, cylGeo(0.082 * bulkLeg, 0.09 * bulkLeg, 0.11, 10), m.boots, 0, -0.345, 0.0).scale.set(1, 1, 1.06);
      add(knee, boxGeo(0.155 * bulkLeg, 0.1, 0.27), m.boots, 0, -0.42, -0.045);
      const toe = add(knee, sphereGeo(0.078 * bulkLeg, 10, 7), m.boots, 0, -0.42, -0.17);
      toe.scale.set(1.02, 0.72, 1.15);
      add(knee, boxGeo(0.168 * bulkLeg, 0.045, 0.3), m.armor, 0, -0.482, -0.05);
      add(knee, boxGeo(0.014, 0.03, 0.18), m.accent, side * 0.083 * bulkLeg, -0.42, -0.04);
      return { hip, knee, side, thigh, shin };
    });
  }

  _buildTorso(m) {
    const { torsoW, torsoD, chestY } = this._dims;
    const boss = this.isBoss, srt = this.isSrt, player = this.isPlayer;
    const v = this.variant % 4;

    // pelvis + belt + abdomen + chest mass
    add(this.spine, boxGeo(torsoW * 0.82, 0.2, torsoD * 0.92), m.pants, 0, 0.05, 0);
    add(this.spine, boxGeo(torsoW * 0.88, 0.075, torsoD + 0.03), m.vest, 0, 0.145, 0);
    add(this.spine, boxGeo(0.075, 0.06, 0.035), srt ? m.accent : m.armor, 0, 0.145, -torsoD / 2 - 0.02);
    add(this.spine, boxGeo(0.085, 0.105, 0.095), m.vest, -torsoW * 0.36, 0.125, 0.045);
    add(this.spine, boxGeo(0.085, 0.105, 0.095), m.vest, torsoW * 0.36, 0.125, 0.045);
    add(this.spine, boxGeo(0.085, 0.025, 0.1), m.accent, -torsoW * 0.36, 0.17, 0.045);
    add(this.spine, boxGeo(0.085, 0.025, 0.1), m.accent, torsoW * 0.36, 0.17, 0.045);
    add(this.spine, boxGeo(torsoW * 0.88, 0.24, torsoD * 0.92), m.uniform, 0, 0.27, 0);
    add(this.spine, sphereGeo(torsoW * 0.52, 12, 8), m.uniform, 0, 0.45, 0).scale.set(1.0, 0.5, 0.62);
    add(this.spine, boxGeo(torsoW, 0.36, torsoD), m.uniform, 0, chestY, 0);
    add(this.spine, cylGeo(0.05, 0.054, 0.055, 10), m.vest, 0, 0.655, 0).scale.set(1.25, 1, 0.95);
    add(this.spine, cylGeo(0.057, 0.057, 0.018, 10), m.accent, 0, 0.678, 0).scale.set(1.25, 1, 0.95);

    if (boss) {
      add(this.spine, boxGeo(torsoW + 0.06, 0.44, torsoD + 0.08), m.vest, 0, chestY, 0);
      add(this.spine, boxGeo(0.46, 0.2, 0.075), m.armor, 0, 0.54, -torsoD / 2 - 0.065);
      add(this.spine, boxGeo(0.38, 0.11, 0.065), m.armor, 0, 0.42, -torsoD / 2 - 0.065);
      add(this.spine, boxGeo(0.3, 0.035, 0.07), m.accent, 0, 0.49, -torsoD / 2 - 0.072);
      add(this.spine, boxGeo(0.1, 0.05, 0.03), m.glow, 0, 0.49, -torsoD / 2 - 0.105);
      add(this.spine, boxGeo(0.42, 0.18, 0.065), m.armor, 0, 0.38, torsoD / 2 + 0.06);
      // power pack
      add(this.spine, boxGeo(0.38, 0.36, 0.16), m.vest, 0, 0.5, torsoD / 2 + 0.13);
      add(this.spine, boxGeo(0.42, 0.05, 0.17), m.armor, 0, 0.69, torsoD / 2 + 0.13);
      add(this.spine, boxGeo(0.42, 0.05, 0.17), m.armor, 0, 0.31, torsoD / 2 + 0.13);
      add(this.spine, boxGeo(0.035, 0.26, 0.03), m.glow, -0.13, 0.5, torsoD / 2 + 0.22);
      add(this.spine, boxGeo(0.035, 0.26, 0.03), m.glow, 0.13, 0.5, torsoD / 2 + 0.22);
      add(this.spine, boxGeo(0.2, 0.16, 0.04), m.armor, 0, 0.42, torsoD / 2 + 0.215);
      add(this.spine, cylGeo(0.03, 0.03, 0.18, 8), m.armor, -0.12, 0.78, torsoD / 2 + 0.16);
      add(this.spine, cylGeo(0.03, 0.03, 0.18, 8), m.armor, 0.12, 0.78, torsoD / 2 + 0.16);
      // gorget + tassets
      add(this.spine, boxGeo(torsoW + 0.14, 0.1, torsoD + 0.14), m.armor, 0, 0.66, 0);
      add(this.spine, boxGeo(0.3, 0.03, 0.04), m.accent, 0, 0.66, -torsoD / 2 - 0.08);
      add(this.spine, boxGeo(0.23, 0.2, 0.06), m.armor, -0.2, 0.0, -torsoD / 2 - 0.025);
      add(this.spine, boxGeo(0.23, 0.2, 0.06), m.armor, 0.2, 0.0, -torsoD / 2 - 0.025);
      add(this.spine, boxGeo(0.2, 0.2, 0.06), m.armor, -0.2, 0.0, torsoD / 2 + 0.025);
      add(this.spine, boxGeo(0.2, 0.2, 0.06), m.armor, 0.2, 0.0, torsoD / 2 + 0.025);
      add(this.spine, boxGeo(0.23, 0.025, 0.065), m.accent, -0.2, 0.085, -torsoD / 2 - 0.028);
      add(this.spine, boxGeo(0.23, 0.025, 0.065), m.accent, 0.2, 0.085, -torsoD / 2 - 0.028);
      const pB = patchTexture('warden', true);
      if (pB) {
        this._mat('patchB', 0xffffff, { map: pB, roughness: 0.6, metalness: 0.0, emissive: 0xffffff, emissiveMap: pB, emissiveIntensity: 0.3 });
        const p = add(this.spine, planeGeo(0.18, 0.09), m.patchB, 0, 0.42, torsoD / 2 + 0.24);
        p.castShadow = false; p.receiveShadow = false;
      }
    } else if (srt) {
      const carrierD = 0.055;
      add(this.spine, boxGeo(torsoW * 0.94, 0.38, carrierD), m.vest, 0, chestY, -torsoD / 2 - carrierD / 2 + 0.005);
      add(this.spine, boxGeo(torsoW * 0.86, 0.34, carrierD), m.vest, 0, chestY + 0.01, torsoD / 2 + carrierD / 2 - 0.005);
      add(this.spine, boxGeo(torsoW * 0.72, 0.26, 0.035), m.armor, 0, chestY + 0.02, -torsoD / 2 - carrierD - 0.012);
      add(this.spine, boxGeo(torsoW * 0.5, 0.035, 0.02), m.accent, 0, chestY + 0.13, -torsoD / 2 - carrierD - 0.032);
      add(this.spine, boxGeo(0.075, 0.055, torsoD + 0.07), m.vest, -torsoW * 0.3, 0.64, 0);
      add(this.spine, boxGeo(0.075, 0.055, torsoD + 0.07), m.vest, torsoW * 0.3, 0.64, 0);
      add(this.spine, boxGeo(0.08, 0.025, 0.03), m.accent, -torsoW * 0.3, 0.64, -torsoD / 2 - 0.045);
      add(this.spine, boxGeo(0.08, 0.025, 0.03), m.accent, torsoW * 0.3, 0.64, -torsoD / 2 - 0.045);
      for (const px of [-0.12, 0, 0.12]) {
        add(this.spine, boxGeo(0.085, 0.11, 0.06), m.vest, px, 0.31, -torsoD / 2 - carrierD - 0.02);
        add(this.spine, boxGeo(0.08, 0.025, 0.065), m.accent, px, 0.36, -torsoD / 2 - carrierD - 0.023);
      }
      add(this.spine, boxGeo(0.055, 0.1, 0.045), m.armor, -torsoW * 0.3, 0.58, -torsoD / 2 - carrierD - 0.03);
      add(this.spine, cylGeo(0.012, 0.012, 0.11, 6), m.armor, -torsoW * 0.3 - 0.02, 0.675, -torsoD / 2 - carrierD - 0.03);
      add(this.spine, boxGeo(0.02, 0.02, 0.012), m.glow, -torsoW * 0.3, 0.6, -torsoD / 2 - carrierD - 0.055);
      // hydration pack + side pouches
      add(this.spine, boxGeo(torsoW * 0.66, 0.27, 0.14), m.vest, 0, 0.46, torsoD / 2 + 0.09);
      add(this.spine, boxGeo(torsoW * 0.5, 0.06, 0.146), m.armor, 0, 0.57, torsoD / 2 + 0.09);
      add(this.spine, boxGeo(torsoW * 0.66, 0.03, 0.145), m.accent, 0, 0.52, torsoD / 2 + 0.092);
      add(this.spine, cylGeo(0.012, 0.012, 0.24, 6), m.armor, torsoW * 0.26, 0.72, torsoD / 2 + 0.11);
      add(this.spine, boxGeo(0.04, 0.04, 0.03), m.glow, -torsoW * 0.2, 0.585, torsoD / 2 + 0.165);
      for (const sx of [-1, 1]) {
        add(this.spine, boxGeo(0.075, 0.13, 0.09), m.vest, sx * torsoW * 0.39, 0.44, torsoD / 2 + 0.085);
        add(this.spine, boxGeo(0.08, 0.025, 0.095), m.accent, sx * torsoW * 0.39, 0.5, torsoD / 2 + 0.087);
        // front shoulder straps
        add(this.spine, boxGeo(0.045, 0.3, 0.022), m.armor, sx * torsoW * 0.24, chestY + 0.02, -torsoD / 2 - carrierD - 0.03);
        add(this.spine, boxGeo(0.05, 0.035, 0.028), m.accent, sx * torsoW * 0.24, chestY + 0.13, -torsoD / 2 - carrierD - 0.035);
      }
      // front + back patches
      const pT = patchTexture(player ? 'police' : 'srt', false);
      if (pT) {
        this._mat('patchF', 0xffffff, { map: pT, roughness: 0.6, metalness: 0.0, emissive: 0xffffff, emissiveMap: pT, emissiveIntensity: 0.22 });
        const p = add(this.spine, planeGeo(0.2, 0.075), m.patchF, 0, chestY + 0.03, -torsoD / 2 - carrierD - 0.032);
        p.rotation.y = Math.PI; p.castShadow = false; p.receiveShadow = false;
      }
      const pB = patchTexture(player ? 'srt7' : 'srt', true);
      if (pB) {
        this._mat('patchB', 0xffffff, { map: pB, roughness: 0.6, metalness: 0.0, emissive: 0xffffff, emissiveMap: pB, emissiveIntensity: 0.24 });
        const p = add(this.spine, planeGeo(0.28, 0.14), m.patchB, 0, 0.43, torsoD / 2 + 0.165);
        p.castShadow = false; p.receiveShadow = false;
      }
    } else {
      const carrierD = 0.05;
      add(this.spine, boxGeo(torsoW * 0.9, 0.34, carrierD), m.vest, 0, chestY, -torsoD / 2 - carrierD / 2 + 0.005);
      add(this.spine, boxGeo(torsoW * 0.82, 0.3, carrierD), m.vest, 0, chestY + 0.01, torsoD / 2 + carrierD / 2 - 0.005);
      add(this.spine, boxGeo(torsoW * 0.86, 0.035, 0.02), m.accent, 0, 0.59, -torsoD / 2 - carrierD - 0.012);
      add(this.spine, boxGeo(0.06, 0.42, 0.02), m.accent, 0.08, 0.45, -torsoD / 2 - carrierD - 0.012).rotation.z = -0.5;
      for (const px of [-0.1, 0.1]) {
        add(this.spine, boxGeo(0.09, 0.1, 0.055), m.vest, px, 0.31, -torsoD / 2 - carrierD - 0.02);
        add(this.spine, boxGeo(0.085, 0.025, 0.06), m.accent, px, 0.355, -torsoD / 2 - carrierD - 0.023);
      }
      if (v === 0) {
        // hoodie back panel + team stripe for rear silhouette readability
        add(this.spine, boxGeo(0.22, 0.18, 0.045), m.vest, 0, 0.48, torsoD / 2 + 0.038);
        add(this.spine, boxGeo(0.21, 0.03, 0.05), m.accent, 0, 0.555, torsoD / 2 + 0.041);
        add(this.spine, boxGeo(0.07, 0.13, 0.024), m.accent, 0, 0.47, torsoD / 2 + 0.066);
      }
      if (v === 1) {
        add(this.spine, boxGeo(0.25, 0.12, 0.09), m.vest, 0, 0.19, torsoD / 2 + 0.055);
        add(this.spine, boxGeo(0.25, 0.025, 0.095), m.accent, 0, 0.24, torsoD / 2 + 0.055);
      }
      if (v === 2 || v === 3) {
        add(this.spine, boxGeo(0.26, 0.24, 0.11), m.vest, 0, 0.46, torsoD / 2 + 0.075);
        add(this.spine, boxGeo(0.26, 0.03, 0.115), m.accent, 0, 0.55, torsoD / 2 + 0.077);
        const roll = add(this.spine, cylGeo(0.055, 0.055, 0.28, 8), m.hood, 0, 0.61, torsoD / 2 + 0.075);
        roll.rotation.z = Math.PI / 2;
        add(this.spine, cylGeo(0.058, 0.058, 0.03, 8), m.accent, -0.1, 0.61, torsoD / 2 + 0.075).rotation.z = Math.PI / 2;
        add(this.spine, cylGeo(0.058, 0.058, 0.03, 8), m.accent, 0.1, 0.61, torsoD / 2 + 0.075).rotation.z = Math.PI / 2;
      }
    }
  }

  _buildSrtHead(m, player) {
    const h = this.headGroup;
    add(h, cylGeo(0.06, 0.07, 0.09, 8), m.vest, 0, -0.08, 0);
    this.headMesh = add(h, sphereGeo(0.14, 12, 9), m.skin, 0, 0.03, 0);
    this.headMesh.scale.set(0.96, 1.08, 1.0);
    add(h, sphereGeo(0.125, 12, 7), m.vest, 0, -0.045, -0.02).scale.set(1.0, 0.62, 1.02);
    // rounded helmet top cap + rim + brim + side/rear shell
    const dome = add(h, domeGeo(0.172, 14, 7, Math.PI * 0.46), m.armor, 0, 0.075, 0.005);
    dome.scale.set(1.0, 1.0, 1.05);
    add(h, cylGeo(0.176, 0.176, 0.03, 14), m.vest, 0, 0.095, 0.005).scale.set(1.0, 1.0, 1.05);
    add(h, boxGeo(0.24, 0.025, 0.08), m.armor, 0, 0.105, -0.135);
    add(h, boxGeo(0.055, 0.02, 0.26), m.accent, 0, 0.235, 0.01);
    add(h, boxGeo(0.045, 0.11, 0.16), m.armor, -0.155, 0.05, 0.02);
    add(h, boxGeo(0.045, 0.11, 0.16), m.armor, 0.155, 0.05, 0.02);
    add(h, boxGeo(0.2, 0.12, 0.06), m.armor, 0, 0.04, 0.145);
    add(h, boxGeo(0.06, 0.045, 0.12), m.vest, -0.16, 0.06, 0.0);
    add(h, boxGeo(0.06, 0.045, 0.12), m.vest, 0.16, 0.06, 0.0);
    // helmet side rails + rear neck guard
    add(h, boxGeo(0.032, 0.06, 0.2), m.armor, -0.17, 0.09, 0.02);
    add(h, boxGeo(0.032, 0.06, 0.2), m.armor, 0.17, 0.09, 0.02);
    add(h, boxGeo(0.18, 0.055, 0.04), m.vest, 0, -0.055, 0.15);
    add(h, boxGeo(0.1, 0.02, 0.045), m.accent, 0, -0.03, 0.155);
    // two-lens tactical goggles with dark frames and a bright accent glow
    const accentHex = player ? 0xff9f1c : 0x2fe6ff;
    this._mat('goggle', 0x0a1420, { roughness: 0.15, metalness: 0.55, emissive: accentHex, emissiveIntensity: 1.5 });
    for (const sx of [-1, 1]) {
      const frame = add(h, sphereGeo(0.095, 12, 7), m.armor, sx * 0.064, 0.04, -0.118);
      frame.scale.set(0.64, 0.44, 0.26);
      const lens = add(h, sphereGeo(0.09, 12, 7), m.goggle, sx * 0.064, 0.04, -0.136);
      lens.scale.set(0.48, 0.32, 0.3);
      add(h, boxGeo(0.07, 0.012, 0.026), m.glow, sx * 0.064, 0.062, -0.155);
    }
    add(h, boxGeo(0.03, 0.032, 0.04), m.armor, 0, 0.036, -0.156);
    add(h, boxGeo(0.235, 0.024, 0.03), m.vest, 0, 0.096, -0.142);
    add(h, boxGeo(0.18, 0.018, 0.026), m.vest, 0, -0.02, -0.146);
    // lower-face respirator guard + visible cheeks/nose + side straps so the face is not a plain glow bar
    add(h, boxGeo(0.036, 0.04, 0.02), m.skin, -0.078, -0.022, -0.148);
    add(h, boxGeo(0.036, 0.04, 0.02), m.skin, 0.078, -0.022, -0.148);
    add(h, boxGeo(0.03, 0.048, 0.03), m.skin, 0, -0.006, -0.148);
    add(h, boxGeo(0.15, 0.072, 0.06), m.armor, 0, -0.078, -0.124);
    for (const sx of [-1, 1]) {
      add(h, boxGeo(0.042, 0.026, 0.024), m.vest, sx * 0.036, -0.078, -0.16);
      add(h, boxGeo(0.018, 0.14, 0.024), m.vest, sx * 0.128, -0.055, -0.062).rotation.z = sx * 0.16;
    }
    add(h, boxGeo(0.024, 0.014, 0.018), m.glow, 0.06, -0.078, -0.16);
    // brim NVG mount + side headlamp
    add(h, boxGeo(0.075, 0.06, 0.045), m.vest, 0, 0.162, -0.158);
    add(h, boxGeo(0.045, 0.035, 0.035), m.armor, 0, 0.152, -0.186);
    add(h, boxGeo(0.042, 0.034, 0.04), m.glow, -0.098, 0.16, -0.122);
    // headset ear cups + boom mic
    for (const sx of [-1, 1]) {
      add(h, cylGeo(0.052, 0.052, 0.045, 10), m.vest, sx * 0.16, 0.02, 0.012).rotation.z = Math.PI / 2;
      add(h, cylGeo(0.058, 0.058, 0.012, 10), m.accent, sx * 0.185, 0.02, 0.012).rotation.z = Math.PI / 2;
    }
    add(h, cylGeo(0.008, 0.008, 0.12, 6), m.vest, -0.13, -0.01, -0.105).rotation.set(0.85, 0, 0.25);
    add(h, sphereGeo(0.015, 6, 5), m.vest, -0.105, -0.058, -0.15);
    // rear helmet marker light
    add(h, boxGeo(0.07, 0.035, 0.03), m.glow, 0, 0.09, 0.18);
  }

  _buildBossHead(m) {
    const h = this.headGroup;
    add(h, cylGeo(0.075, 0.085, 0.1, 8), m.vest, 0, -0.08, 0);
    this.headMesh = add(h, sphereGeo(0.15, 12, 9), m.skin, 0, 0.03, 0);
    add(h, sphereGeo(0.185, 14, 9), m.armor, 0, 0.055, 0.0).scale.set(0.96, 1.0, 0.98);
    add(h, boxGeo(0.26, 0.055, 0.32), m.vest, 0, 0.195, 0.01);
    add(h, boxGeo(0.08, 0.035, 0.28), m.accent, 0, 0.228, 0.01);
    add(h, boxGeo(0.31, 0.11, 0.08), m.armor, 0, -0.035, -0.14);
    add(h, boxGeo(0.26, 0.1, 0.06), m.vest, 0, -0.05, -0.16);
    add(h, cylGeo(0.032, 0.04, 0.07, 7), m.gun, -0.085, -0.07, -0.19);
    add(h, cylGeo(0.032, 0.04, 0.07, 7), m.gun, 0.085, -0.07, -0.19);
    this.visor = add(h, boxGeo(0.25, 0.052, 0.035), m.glow, 0, 0.065, -0.168);
    add(h, boxGeo(0.04, 0.11, 0.06), m.vest, -0.14, 0.06, -0.145);
    add(h, boxGeo(0.04, 0.11, 0.06), m.vest, 0.14, 0.06, -0.145);
    add(h, boxGeo(0.27, 0.025, 0.04), m.accent, 0, 0.1, -0.165);
    add(h, cylGeo(0.018, 0.018, 0.24, 5), m.gun, -0.09, 0.0, 0.17).rotation.x = 0.5;
    add(h, cylGeo(0.018, 0.018, 0.24, 5), m.gun, 0.09, 0.0, 0.17).rotation.x = 0.5;
  }

  _buildSuspectHead(m, v) {
    const h = this.headGroup;
    add(h, cylGeo(0.06, 0.07, 0.09, 8), m.skin, 0, -0.08, 0);
    this.headMesh = add(h, sphereGeo(0.14, 12, 9), m.skin, 0, 0.03, 0);
    this.headMesh.scale.set(0.96, 1.08, 1.0);
    if (v === 0) {
      const hood = add(h, sphereGeo(0.18, 12, 8), m.hood, 0, 0.045, 0.03);
      hood.scale.set(1.04, 1.06, 1.08);
      add(h, sphereGeo(0.128, 10, 7), m.hood, 0, -0.04, 0.085).scale.set(1.02, 1.05, 0.86);
      add(h, boxGeo(0.22, 0.035, 0.04), m.hood, 0, 0.155, -0.165);
      add(h, boxGeo(0.035, 0.24, 0.04), m.hood, -0.105, 0.02, -0.165);
      add(h, boxGeo(0.035, 0.24, 0.04), m.hood, 0.105, 0.02, -0.165);
      add(h, boxGeo(0.2, 0.03, 0.04), m.accent, 0, 0.14, -0.12);
      const mt = maskTexture('skull');
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.8, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.16 });
        const face = add(h, planeGeo(0.205, 0.235), m.maskFace, 0, 0.025, -0.172);
        face.rotation.y = Math.PI; face.castShadow = false; face.receiveShadow = false;
      }
      add(h, boxGeo(0.02, 0.02, 0.012), m.glow, -0.045, 0.065, -0.18);
      add(h, boxGeo(0.02, 0.02, 0.012), m.glow, 0.045, 0.065, -0.18);
    } else if (v === 1) {
      add(h, sphereGeo(0.15, 12, 8), m.mask, 0, 0.035, 0);
      const cap = add(h, domeGeo(0.162, 12, 6, Math.PI * 0.42), m.accent, 0, 0.08, 0.005);
      cap.scale.set(1.0, 0.85, 1.0);
      add(h, cylGeo(0.164, 0.164, 0.035, 12), m.accent, 0, 0.12, 0.005);
      const mt = maskTexture('balaclava');
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.85, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.14 });
        const face = add(h, planeGeo(0.19, 0.2), m.maskFace, 0, -0.005, -0.158);
        face.rotation.y = Math.PI; face.castShadow = false; face.receiveShadow = false;
      }
    } else if (v === 2) {
      const hood = add(h, sphereGeo(0.182, 12, 8), m.hood, 0, 0.045, 0.035);
      hood.scale.set(1.03, 1.08, 1.08);
      add(h, sphereGeo(0.128, 10, 7), m.hood, 0, -0.03, 0.085).scale.set(1.02, 1.12, 0.86);
      add(h, boxGeo(0.22, 0.035, 0.04), m.hood, 0, 0.155, -0.165);
      add(h, boxGeo(0.035, 0.25, 0.04), m.hood, -0.105, 0.015, -0.165);
      add(h, boxGeo(0.035, 0.25, 0.04), m.hood, 0.105, 0.015, -0.165);
      add(h, boxGeo(0.2, 0.03, 0.04), m.accent, 0, 0.145, -0.12);
      const mt = maskTexture('ghost');
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.8, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.18 });
        const face = add(h, planeGeo(0.195, 0.25), m.maskFace, 0, 0.01, -0.17);
        face.rotation.y = Math.PI; face.castShadow = false; face.receiveShadow = false;
      }
      add(h, boxGeo(0.035, 0.24, 0.03), m.hood, -0.085, 0.0, -0.176);
      add(h, boxGeo(0.035, 0.2, 0.03), m.hood, 0.09, 0.02, -0.176);
      add(h, boxGeo(0.018, 0.018, 0.012), m.glow, -0.04, 0.065, -0.182);
      add(h, boxGeo(0.018, 0.018, 0.012), m.glow, 0.04, 0.065, -0.182);
    } else {
      const cap = add(h, domeGeo(0.158, 12, 6, Math.PI * 0.42), m.accent, 0, 0.08, 0.02);
      cap.scale.set(1.04, 0.82, 1.1);
      add(h, boxGeo(0.22, 0.025, 0.1), m.accent, 0, 0.105, -0.13);
      add(h, boxGeo(0.16, 0.035, 0.035), m.vest, 0, 0.12, -0.155);
      const mt = maskTexture('bandana');
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.8, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.14 });
        const face = add(h, planeGeo(0.19, 0.2), m.maskFace, 0, -0.005, -0.145);
        face.rotation.y = Math.PI; face.castShadow = false; face.receiveShadow = false;
      }
      add(h, boxGeo(0.06, 0.15, 0.03), m.accent, 0.08, -0.05, 0.11).rotation.z = -0.25;
    }
  }

  _buildArms(m, shoulderHalf) {
    const { bulkArm, torsoW, chestY } = this._dims;
    const boss = this.isBoss, srt = this.isSrt, player = this.isPlayer;
    const v = this.variant % 4;
    this.arms = [-1, 1].map((side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * shoulderHalf, chestY + 0.14, 0);
      this.spine.add(shoulder);
      add(shoulder, sphereGeo(0.085 * bulkArm, 10, 7), m.uniform, 0, 0.0, 0).scale.set(1.0, 0.95, 1.05);
      if (srt) {
        add(shoulder, sphereGeo(0.095, 10, 7), m.armor, side * 0.015, 0.05, 0).scale.set(1.06, 0.62, 1.16);
        add(shoulder, boxGeo(0.11, 0.025, 0.13), m.accent, side * 0.02, 0.085, 0);
        if (side === -1) {
          // shoulder radio + antenna
          add(shoulder, boxGeo(0.075, 0.11, 0.055), m.vest, -0.02, 0.03, 0.085);
          add(shoulder, boxGeo(0.05, 0.025, 0.02), m.glow, -0.02, 0.06, 0.115);
          add(shoulder, cylGeo(0.008, 0.008, 0.16, 6), m.armor, -0.05, 0.14, 0.095);
        }
      } else if (boss) {
        add(shoulder, sphereGeo(0.15, 10, 7), m.armor, side * 0.04, 0.06, 0).scale.set(1.0, 0.78, 1.16);
        add(shoulder, boxGeo(0.2, 0.05, 0.24), m.vest, side * 0.04, 0.155, 0);
        add(shoulder, boxGeo(0.16, 0.03, 0.2), m.accent, side * 0.04, 0.185, 0);
      } else if ((v === 1 && side === 1) || (v === 2 && side === -1)) {
        add(shoulder, sphereGeo(0.092, 9, 6), m.armor, side * 0.015, 0.045, 0).scale.set(1.04, 0.55, 1.12);
        add(shoulder, boxGeo(0.1, 0.022, 0.12), m.accent, side * 0.02, 0.075, 0);
      }
      const upper = add(shoulder, capsuleGeo(0.068 * bulkArm, 0.2, 10), m.uniform, 0, -0.15, 0);
      upper.scale.set(1.0, 1.0, 1.04);
      if (srt) add(shoulder, cylGeo(0.073 * bulkArm, 0.073 * bulkArm, 0.05, 10), m.accent, 0, -0.2, 0);
      else if (!boss && (v === 0 || v === 3)) add(shoulder, cylGeo(0.072 * bulkArm, 0.072 * bulkArm, 0.04, 10), m.accent, 0, -0.2, 0);
      add(shoulder, sphereGeo(0.074 * bulkArm, 9, 7), m.uniform, 0, -0.3, 0);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.3, 0);
      shoulder.add(elbow);
      const fore = add(elbow, capsuleGeo(0.06 * bulkArm, 0.16, 10), m.uniform, 0, -0.14, 0);
      fore.scale.set(1.0, 1.0, 1.05);
      if (boss) {
        add(elbow, boxGeo(0.14, 0.22, 0.06), m.armor, 0, -0.13, -0.075);
        add(elbow, boxGeo(0.14, 0.03, 0.065), m.accent, 0, -0.1, -0.078);
      } else if (srt) {
        add(elbow, sphereGeo(0.065, 9, 6), m.armor, 0, -0.05, 0.018).scale.set(1.0, 0.9, 1.0);
      }
      if (srt) {
        // armored knuckle plate + accent tab on the back of each glove
        add(elbow, boxGeo(0.072, 0.032, 0.07), m.armor, 0, -0.31, -0.042);
        add(elbow, boxGeo(0.034, 0.012, 0.024), m.accent, 0, -0.31, -0.082);
      }
      if (boss) {
        // glowing forearm vent strips make the boss silhouette read in daylight
        add(elbow, boxGeo(0.024, 0.15, 0.036), m.glow, side * 0.062, -0.13, -0.055);
      }
      add(elbow, cylGeo(0.054 * bulkArm, 0.058 * bulkArm, 0.055, 10), m.gloves, 0, -0.25, 0);
      add(elbow, sphereGeo(0.064 * bulkArm, 10, 7), m.gloves, 0, -0.305, 0).scale.set(0.92, 1.05, 0.98);
      return { shoulder, elbow, side };
    });
    this.armL = this.arms[0];
    this.armR = this.arms[1];
  }

  _buildGlow(m, shoulderHalf) {
    const { torsoD, chestY } = this._dims;
    const boss = this.isBoss, srt = this.isSrt, player = this.isPlayer;
    this.chemGroup = new THREE.Group();
    if (srt) this.chemGroup.position.set(-shoulderHalf + 0.02, chestY + 0.21, -0.135);
    else if (boss) this.chemGroup.position.set(0, chestY + 0.17, -torsoD / 2 - 0.14);
    else this.chemGroup.position.set(-0.155, chestY + 0.1, -torsoD / 2 - 0.09);
    this.spine.add(this.chemGroup);
    add(this.chemGroup, cylGeo(0.022, 0.022, 0.075, 8), m.glow, 0, 0, 0).rotation.z = 0.25;
    add(this.chemGroup, boxGeo(0.04, 0.03, 0.035), m.armor, 0, 0.045, 0.0);
    const gTex = glowTexture();
    if (gTex) {
      const color = srt ? (player ? 0xffb02e : 0x39ddff) : 0xff3a22;
      const sm = new THREE.SpriteMaterial({ map: gTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: srt ? 0.55 : 0.95 });
      const sp = new THREE.Sprite(sm);
      sp.scale.setScalar(srt ? 0.24 : (boss ? 0.58 : 0.56));
      this.chemGroup.add(sp);
      this.glowSprite = sp;
    }
    if (boss && gTex) {
      const vm = new THREE.SpriteMaterial({ map: gTex, color: 0xff2a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 });
      const vs = new THREE.Sprite(vm);
      vs.scale.setScalar(0.34);
      vs.position.set(0, 0.065, -0.19);
      this.headGroup.add(vs);
      this.visorGlow = vs;
    }
  }

  _buildWeapon() {
    const m = this.mats;
    const g = new THREE.Group();
    g.name = `weapon-${this.weaponKind}`;
    const bx = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const mesh = add(g, boxGeo(w, h, d), mat, x, y, z);
      if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
      return mesh;
    };
    const cy = (rt, rb, h, mat, x, y, z, seg = 8) => {
      const mesh = add(g, cylGeo(rt, rb, h, seg), mat, x, y, z);
      mesh.rotation.x = Math.PI / 2;
      return mesh;
    };
    const sp = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
      const mesh = add(g, sphereGeo(r, 10, 7), mat, x, y, z);
      mesh.scale.set(sx, sy, sz);
      return mesh;
    };
    let length = 0.78, muzzleY = 0.03;
    const id = this.weaponKind;

    if (id === 'boss') {
      // heavy rotary cannon / armor-breaker
      bx(0.15, 0.18, 0.56, m.gun, 0, 0.02, -0.13);
      bx(0.12, 0.08, 0.5, m.gunAccent, 0, 0.14, -0.16);
      bx(0.18, 0.11, 0.14, m.gun, 0, 0.05, -0.46);
      bx(0.18, 0.03, 0.15, m.gunAccent, 0, 0.115, -0.46);
      for (const x of [-0.05, 0, 0.05]) cy(0.026, 0.026, 0.52, m.gunAccent, x, 0.04, -0.7, 8);
      bx(0.19, 0.05, 0.04, m.gun, 0, 0.04, -0.56);
      bx(0.19, 0.05, 0.04, m.gun, 0, 0.04, -0.86);
      sp(0.11, m.gun, 0, -0.1, -0.02, 1.0, 1.0, 1.25);
      sp(0.065, m.glow, 0.07, 0.04, 0.0, 0.5, 0.5, 0.6);
      bx(0.06, 0.14, 0.26, m.gun, 0, -0.03, 0.25);
      bx(0.05, 0.13, 0.06, m.gun, 0, -0.11, 0.05);
      bx(0.06, 0.03, 0.3, m.gunAccent, 0.078, 0.02, -0.15);
      bx(0.06, 0.03, 0.3, m.gunAccent, -0.078, 0.02, -0.15);
      bx(0.04, 0.05, 0.12, m.armor, 0, 0.19, -0.16);
      length = 0.98; muzzleY = 0.04;
    } else if (id === 'at') {
      // shoulder-fired rocket launcher
      cy(0.058, 0.058, 1.08, m.gunAccent, 0, 0.1, -0.18, 10);
      cy(0.074, 0.074, 0.16, m.gun, 0, 0.1, 0.4, 10);
      cy(0.072, 0.072, 0.18, m.gun, 0, 0.1, -0.62, 10);
      cy(0.088, 0.022, 0.34, m.gunAccent, 0, 0.1, -0.9, 10);
      bx(0.045, 0.11, 0.055, m.gun, 0, -0.06, -0.06, 0.2);
      bx(0.03, 0.07, 0.16, m.gun, 0, 0.19, -0.22);
      bx(0.05, 0.04, 0.06, m.armor, 0, 0.19, -0.12);
      bx(0.06, 0.03, 0.1, m.glow, 0, 0.19, -0.3);
      bx(0.05, 0.08, 0.05, m.gun, 0, -0.05, 0.12, 0.2);
      length = 1.09; muzzleY = 0.1;
    } else if (id === 'mg') {
      // belt-fed machine gun
      bx(0.09, 0.13, 0.5, m.gun, 0, 0.02, -0.1);
      bx(0.07, 0.06, 0.36, m.gunAccent, 0, 0.115, -0.12);
      cy(0.022, 0.022, 0.55, m.gun, 0, 0.04, -0.62, 8);
      cy(0.035, 0.035, 0.3, m.gunAccent, 0, 0.04, -0.42, 8);
      cy(0.03, 0.03, 0.1, m.gunAccent, 0, 0.04, -0.92, 8);
      bx(0.12, 0.2, 0.22, m.gunAccent, 0, -0.15, -0.05);
      bx(0.06, 0.12, 0.24, m.gun, 0, -0.02, 0.25);
      bx(0.05, 0.12, 0.06, m.gun, 0, -0.1, 0.04);
      bx(0.04, 0.04, 0.22, m.gun, 0, 0.16, -0.15);
      bx(0.03, 0.03, 0.08, m.armor, 0, 0.19, -0.05);
      bx(0.03, 0.03, 0.08, m.armor, 0, 0.19, -0.25);
      bx(0.025, 0.2, 0.025, m.armor, -0.07, -0.08, -0.55, 0, 0, 0.35);
      bx(0.025, 0.2, 0.025, m.armor, 0.07, -0.08, -0.55, 0, 0, -0.35);
      bx(0.02, 0.02, 0.02, m.glow, 0, 0.06, -0.96);
      length = 0.98; muzzleY = 0.04;
    } else if (id === 'pipe') {
      // lead pipe / melee tool
      cy(0.03, 0.03, 0.9, m.gun, 0, 0.02, -0.28, 8);
      cy(0.036, 0.036, 0.18, m.gunAccent, 0, 0.02, 0.02, 8);
      cy(0.042, 0.042, 0.06, m.gunAccent, 0, 0.02, 0.08, 8);
      cy(0.042, 0.042, 0.06, m.gunAccent, 0, 0.02, -0.7, 8);
      bx(0.05, 0.05, 0.05, m.armor, 0, 0.02, -0.42);
      length = 0.78; muzzleY = 0.02;
    } else if (id === 'pistol') {
      // service sidearm
      bx(0.045, 0.055, 0.24, m.gun, 0, 0.03, -0.06);
      bx(0.04, 0.045, 0.18, m.gunAccent, 0, -0.01, -0.03);
      cy(0.012, 0.012, 0.06, m.gunAccent, 0, 0.03, -0.2, 8);
      bx(0.042, 0.13, 0.06, m.gun, 0, -0.09, 0.04, 0.25);
      bx(0.045, 0.02, 0.065, m.armor, 0, -0.155, 0.06, 0.25);
      bx(0.02, 0.02, 0.02, m.glow, 0, 0.065, -0.17);
      bx(0.02, 0.02, 0.02, m.glow, 0, 0.065, 0.05);
      length = 0.24; muzzleY = 0.03;
    } else if (id === 'dmr') {
      // marksman rifle with scope and bipod
      bx(0.06, 0.1, 0.42, m.gun, 0, 0.02, -0.08);
      bx(0.055, 0.075, 0.3, m.gunAccent, 0, 0.03, -0.44);
      cy(0.018, 0.018, 0.36, m.gun, 0, 0.03, -0.74, 8);
      cy(0.024, 0.024, 0.1, m.gunAccent, 0, 0.03, -0.94, 8);
      cy(0.038, 0.038, 0.26, m.gun, 0, 0.13, -0.12, 10);
      cy(0.034, 0.034, 0.012, m.glow, 0, 0.13, -0.255, 10);
      cy(0.03, 0.03, 0.012, m.gunAccent, 0, 0.13, 0.015, 10);
      bx(0.03, 0.06, 0.04, m.armor, 0, 0.08, -0.04);
      bx(0.03, 0.06, 0.04, m.armor, 0, 0.08, -0.2);
      bx(0.06, 0.1, 0.24, m.gunAccent, 0, 0.0, 0.22);
      bx(0.045, 0.18, 0.08, m.gun, 0, -0.13, -0.12, 0.22);
      bx(0.05, 0.11, 0.055, m.gun, 0, -0.095, 0.01);
      bx(0.025, 0.2, 0.025, m.armor, -0.06, -0.08, -0.55, 0, 0, 0.3);
      bx(0.025, 0.2, 0.025, m.armor, 0.06, -0.08, -0.55, 0, 0, -0.3);
      bx(0.06, 0.03, 0.2, m.gunAccent, 0, 0.06, -0.44);
      length = 1.0; muzzleY = 0.03;
    } else if (id === 'shotgun') {
      // pump-action shotgun
      bx(0.06, 0.1, 0.32, m.gun, 0, 0.02, -0.06);
      cy(0.022, 0.022, 0.52, m.gun, 0, 0.045, -0.44, 8);
      cy(0.018, 0.018, 0.42, m.gunAccent, 0, 0.0, -0.4, 8);
      bx(0.07, 0.07, 0.18, m.gunAccent, 0, -0.01, -0.36);
      bx(0.06, 0.1, 0.24, m.gun, 0, 0.0, 0.2);
      bx(0.05, 0.11, 0.055, m.gun, 0, -0.095, 0.01);
      bx(0.05, 0.08, 0.1, m.gunAccent, 0.06, -0.02, -0.05);
      sp(0.015, m.glow, 0, 0.075, -0.68, 1, 1, 1);
      bx(0.06, 0.03, 0.2, m.gunAccent, 0, 0.06, -0.36);
      length = 0.72; muzzleY = 0.045;
    } else if (id === 'smg') {
      // compact suppressed SMG
      bx(0.06, 0.1, 0.3, m.gun, 0, 0.02, -0.05);
      bx(0.05, 0.06, 0.14, m.gunAccent, 0, 0.02, -0.27);
      cy(0.028, 0.028, 0.2, m.gun, 0, 0.03, -0.3, 8);
      cy(0.035, 0.035, 0.16, m.gunAccent, 0, 0.03, -0.44, 8);
      bx(0.045, 0.22, 0.065, m.gun, 0, -0.14, -0.08, 0.12);
      bx(0.05, 0.12, 0.055, m.gunAccent, 0, -0.1, 0.04);
      bx(0.035, 0.06, 0.14, m.gun, 0, 0.01, 0.16);
      bx(0.045, 0.04, 0.1, m.gun, 0, 0.09, -0.08);
      bx(0.028, 0.028, 0.012, m.glow, 0, 0.095, -0.135);
      bx(0.06, 0.025, 0.16, m.gunAccent, 0, 0.055, -0.05);
      length = 0.54; muzzleY = 0.03;
    } else if (id === 'carbine') {
      // MK-9 carbine with holo sight and foregrip
      bx(0.06, 0.1, 0.38, m.gun, 0, 0.02, -0.08);
      bx(0.055, 0.075, 0.26, m.gun, 0, 0.025, -0.38);
      cy(0.016, 0.016, 0.24, m.gun, 0, 0.035, -0.62, 8);
      cy(0.022, 0.022, 0.08, m.gunAccent, 0, 0.035, -0.76, 8);
      bx(0.052, 0.09, 0.22, m.gun, 0, 0.0, 0.22);
      bx(0.056, 0.028, 0.2, m.gunAccent, 0, 0.032, 0.22);
      bx(0.06, 0.11, 0.035, m.armor, 0, 0.0, 0.34);
      bx(0.045, 0.18, 0.08, m.gun, 0, -0.13, -0.12, 0.22);
      bx(0.05, 0.11, 0.055, m.gun, 0, -0.095, 0.01);
      bx(0.05, 0.04, 0.12, m.gun, 0, 0.09, -0.1);
      bx(0.06, 0.05, 0.07, m.gun, 0, 0.115, -0.12);
      bx(0.04, 0.03, 0.012, m.glow, 0, 0.115, -0.158);
      bx(0.06, 0.025, 0.18, m.gunAccent, 0, 0.055, -0.38);
      bx(0.04, 0.08, 0.05, m.gun, 0, -0.05, -0.36, 0.25);
      bx(0.02, 0.02, 0.02, m.glow, 0, 0.06, -0.8);
      length = 0.82; muzzleY = 0.035;
    } else {
      // scavenged assault rifle
      bx(0.06, 0.1, 0.36, m.gun, 0, 0.02, -0.08);
      bx(0.05, 0.07, 0.24, m.gun, 0, 0.02, -0.38);
      cy(0.016, 0.016, 0.28, m.gun, 0, 0.03, -0.62, 8);
      cy(0.012, 0.012, 0.2, m.gunAccent, 0, 0.06, -0.42, 6);
      bx(0.02, 0.05, 0.02, m.gun, 0, 0.085, -0.66);
      bx(0.05, 0.085, 0.22, m.gun, 0, 0.0, 0.2);
      bx(0.054, 0.026, 0.2, m.gunAccent, 0, 0.028, 0.2);
      bx(0.045, 0.17, 0.075, m.gunAccent, 0, -0.12, -0.12, 0.28);
      bx(0.05, 0.11, 0.055, m.gun, 0, -0.095, 0.01);
      bx(0.035, 0.03, 0.2, m.gunAccent, 0.09, 0.01, -0.25);
      bx(0.03, 0.03, 0.04, m.glow, 0, 0.075, -0.58);
      length = 0.78; muzzleY = 0.03;
    }

    this.weaponGroup = g;
    this.weaponPivot.add(g);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, muzzleY, -length);
    g.add(this.muzzle);
    this.weaponLength = length;
    compactRigid(g);
  }

  _buildTool(m) {
    const g = new THREE.Group();
    g.name = 'harvest-tool';
    g.position.set(0, -0.31, -0.02);
    g.rotation.set(-0.15, 0, 0);
    this.armR.elbow.add(g);
    this.toolGroup = g;
    const grip = this._mat('toolGrip', 0x252b36, { roughness: 0.72, metalness: 0.1 });
    const steel = this._mat('toolSteel', 0xc7d3df, { roughness: 0.3, metalness: 0.75 });
    const orange = this._mat('toolOrange', 0xff8a1f, { roughness: 0.45, metalness: 0.2 });
    const cyan = this._mat('toolCyan', 0x9ff6ff, { emissive: 0x2fe6ff, emissiveIntensity: 2.2, roughness: 0.35, metalness: 0.0 });
    // handle along local Y, head at the top
    add(g, cylGeo(0.022, 0.028, 0.62, 8), grip, 0, 0.02, 0);
    add(g, cylGeo(0.03, 0.03, 0.05, 8), orange, 0, -0.27, 0);
    add(g, cylGeo(0.026, 0.026, 0.04, 8), cyan, 0, 0.18, 0);
    add(g, cylGeo(0.026, 0.026, 0.04, 8), cyan, 0, -0.08, 0);
    add(g, sphereGeo(0.036, 8, 6), orange, 0, -0.31, 0);
    add(g, boxGeo(0.1, 0.09, 0.11), steel, 0, 0.34, 0);
    add(g, boxGeo(0.07, 0.05, 0.13), orange, 0, 0.34, 0);
    const blade = add(g, boxGeo(0.34, 0.07, 0.055), steel, 0.17, 0.34, 0);
    blade.rotation.z = -0.18;
    add(g, boxGeo(0.08, 0.075, 0.06), cyan, 0.34, 0.31, 0);
    const chisel = add(g, boxGeo(0.2, 0.065, 0.06), steel, -0.11, 0.34, 0);
    chisel.rotation.z = 0.22;
    add(g, boxGeo(0.06, 0.07, 0.065), cyan, -0.21, 0.36, 0);
    add(g, boxGeo(0.035, 0.035, 0.035), orange, 0, 0.34, -0.07);
    compactRigid(g);
    g.visible = false;
    this.toolKind = null;
  }

  setTool(tool) {
    const kind = tool === 'pickaxe' ? 'pickaxe' : null;
    if (kind && !this.toolGroup && this.armR) this._buildTool(this.mats);
    this.toolKind = kind;
    if (this.toolGroup) this.toolGroup.visible = !!kind;
  }

  setWeapon(weaponId) {
    const id = normalizeWeapon(weaponId, this.kind, this.variant);
    if (id === this.weaponKind && this.weaponGroup) return;
    if (this.weaponGroup) {
      this.weaponPivot.remove(this.weaponGroup);
      // Free merged weapon geometry created by compactRigid; shared cached geometry is kept.
      this.weaponGroup.traverse((o) => { if (o.isMesh && o.name === 'merged' && o.geometry) o.geometry.dispose(); });
      this.weaponGroup = null;
      this.muzzle = null;
    }
    this.weaponKind = id;
    this._buildWeapon();
  }

  // Save neutral pose values so reset() is reliable
  _resetPose() {
    this.hips.position.set(0, 0.92, 0);
    this.spine.position.set(0, 0.02, 0);
    this.spine.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    this.rig.position.set(0, 0, 0);
    for (const l of this.legs) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }
    this.armL.shoulder.rotation.set(0.5, 0, -0.1);
    this.armL.elbow.rotation.set(0.55, 0, 0);
    this.armR.shoulder.rotation.set(0.45, 0, 0.12);
    this.armR.elbow.rotation.set(0.7, 0, 0);
    this.weaponPivot.position.set(0.17, 0.24, -0.18);
    this.weaponPivot.rotation.set(-0.32, 0.32, 0.1);
  }

  setChemLight(on) {
    this.chemOn = !!on;
    if (this.chemGroup) this.chemGroup.visible = this.chemOn;
    if (this.visorGlow) this.visorGlow.visible = this.chemOn;
  }

  flash() {
    this.flashV = 1;
    this.flinch = Math.min(1, this.flinch + 0.55 + Math.random() * 0.25);
  }

  reset() {
    this.dead = false;
    this.deathT = 0;
    this.phase = 0;
    this.moveBlend = 0;
    this.aimBlend = 0;
    this.reloadBlend = 0;
    this.crouchBlend = 0;
    this.sprintBlend = 0;
    this.flinch = 0;
    this.flashV = 0;
    this.stunnedBlend = 0;
    this.aimPitch = 0;
    this.harvestBlend = 0;
    this.setTool(null);
    this._applyFlash(0);
    this._resetPose();
    if (this.visorGlow) this.visorGlow.material.opacity = 0.6;
    this.setChemLight(true);
  }

  _applyFlash(f) {
    if (f <= 0.001 && !this._flashActive) return;
    const col = _flashCol;
    for (const fm of this.flashMats) {
      fm.m.emissive.copy(fm.baseE).lerp(col, f * 0.92);
      fm.m.emissiveIntensity = fm.baseI + f * (fm.baseI > 0.2 ? 0.5 : 1.5);
    }
    this._flashActive = f > 0.001;
  }

  /**
   * update(dt, state)
   * state: { speed, moving, aiming, crouch (0..1), lean (-1..1), aimingPitch, dead,
   *          stunned (0..1), reloading, throwT (0..1), flash (0..1), sprinting, time }
   */
  update(dt, state = {}) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    this.time += dt;

    const speed = Math.max(0, state.speed || 0);
    const moving = state.moving !== undefined ? !!state.moving : speed > 0.25;
    const aiming = !!state.aiming;
    const crouch = clamp(state.crouch || 0, 0, 1);
    const lean = clamp(state.lean || 0, -1, 1);
    const pitch = clamp(state.aimingPitch || 0, -0.8, 0.8);
    const stunned = clamp(state.stunned || 0, 0, 1);
    const dead = !!state.dead;
    const sprinting = state.sprinting !== undefined ? (!!state.sprinting || speed > 4.8) : (speed > 4.4 && !aiming && crouch < 0.2);
    const harvesting = state.harvesting !== undefined ? !!state.harvesting : this.toolKind === 'pickaxe';

    // smooth blends
    const k = Math.min(1, dt * 9);
    this.aimBlend += ((aiming ? 1 : 0) - this.aimBlend) * k;
    this.reloadBlend += ((state.reloading ? 1 : 0) - this.reloadBlend) * Math.min(1, dt * 11);
    this.crouchBlend += (crouch - this.crouchBlend) * Math.min(1, dt * 11);
    this.stunnedBlend += (stunned - this.stunnedBlend) * Math.min(1, dt * 8);
    this.sprintBlend += (((sprinting && !dead && !aiming && crouch < 0.2) ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 8);
    this.harvestBlend += (((harvesting && !dead && !aiming) ? 1 : 0) - this.harvestBlend) * Math.min(1, dt * 10);

    // hit flash / flinch decay
    const stateFlash = clamp(state.flash || 0, 0, 1);
    const f = Math.max(this.flashV, stateFlash);
    this.flashV = Math.max(0, this.flashV - dt * 7.5);
    this.flinch = Math.max(0, this.flinch - dt * 4.2);
    this._applyFlash(f);

    // speed phase for stride / cover
    const moveTarget = moving && !dead ? clamp(speed / 4.2, 0, 1.6) : 0;
    this.moveBlend += (moveTarget - this.moveBlend) * Math.min(1, dt * 10);
    this.speedNorm = this.moveBlend;

    // death handling
    if (dead) {
      this.dead = true;
      this.deathT = Math.min(1, this.deathT + dt / this.deathDur);
      const e = 1 - Math.pow(1 - this.deathT, 2.4);
      // fall backward (+Z) or forward (-Z), keeping the body above the ground
      this.rig.rotation.x = this.deathDir * 1.46 * e;
      this.rig.rotation.z = this.deathTwist * e;
      this.rig.position.y = (0.19 + 0.02 * Math.sin(e * Math.PI)) * e;
      this.hips.position.y = 0.92 - 0.1 * e;
      // legs & arms settle
      const cb = 0.25 * e;
      for (const l of this.legs) {
        l.hip.rotation.x = l.side * 0.06 * e + cb * 0.3;
        l.hip.rotation.z = l.side * 0.08 * e;
        l.knee.rotation.x = -0.28 * e;
      }
      // splay arms
      const splay = smooth(e);
      this.armL.shoulder.rotation.set(lerp(0.5, 1.2, splay * 0.55), 0, lerp(-0.1, -1.05, splay));
      this.armL.elbow.rotation.set(lerp(0.55, 0.25, splay), 0, 0);
      this.armR.shoulder.rotation.set(lerp(0.45, 0.8, splay * 0.5), 0, lerp(0.12, 0.95, splay));
      this.armR.elbow.rotation.set(lerp(0.7, 0.35, splay), 0, 0);
      this.spine.rotation.set(-0.08 * e, 0, 0);
      this.headGroup.rotation.set(-0.22 * e, lean * 0.1, 0.2 * e * (this.variant % 2 ? 1 : -1));
      this.weaponPivot.rotation.set(0.9, 0.4, 0.8 * splay);
      this.weaponPivot.position.set(0.24, 0.22, -0.16);
      if (this.visorGlow) this.visorGlow.material.opacity = 0.6 * (1 - 0.75 * e);
      return;
    }
    if (this.deathT > 0) {
      // revived without reset(): snap upright
      this.dead = false;
      this.deathT = 0;
      this.rig.rotation.set(0, 0, 0);
      this.rig.position.set(0, 0, 0);
      if (this.visorGlow) this.visorGlow.material.opacity = 0.6;
    }

    // ---- Locomotion ----
    const strideRate = 2.4 + Math.min(speed, 6.5) * 1.85 + this.sprintBlend * 1.1;
    if (this.moveBlend > 0.02) this.phase += dt * strideRate;
    const sw = Math.sin(this.phase);
    const sw2 = Math.sin(this.phase * 2);
    const amp = 0.56 * Math.min(1.15, this.moveBlend) * (1 - 0.35 * this.crouchBlend) * (1 - this.aimBlend * 0.25) * (1 + 0.12 * this.sprintBlend);
    // crouch target angles
    const cThigh = 0.95 * this.crouchBlend;
    const cKnee = -1.78 * this.crouchBlend;

    // lower hips when crouching; step-relative body bob
    const bob = Math.abs(sw2) * 0.028 * this.moveBlend * (1 - 0.5 * this.crouchBlend);
    this.hips.position.y = 0.92 - 0.30 * this.crouchBlend + bob * 0.45;

    // Legs
    const legL = this.legs[0], legR = this.legs[1];
    legL.hip.rotation.x = cThigh + sw * amp;
    legR.hip.rotation.x = cThigh - sw * amp;
    legL.knee.rotation.x = cKnee - Math.max(0, -sw) * 0.7 * Math.min(1.2, this.moveBlend) * (1 - 0.3 * this.crouchBlend);
    legR.knee.rotation.x = cKnee - Math.max(0, sw) * 0.7 * Math.min(1.2, this.moveBlend) * (1 - 0.3 * this.crouchBlend);
    legL.hip.rotation.z = 0;
    legR.hip.rotation.z = 0;

    // ---- Torso ----
    const breath = Math.sin(this.time * 1.7 + this.variant * 1.3);
    const flinchK = Math.sin(clamp(this.flinch, 0, 1) * Math.PI);
    this.spine.position.y = 0.02 + breath * 0.005 * (1 - this.aimBlend * 0.5);
    this.spine.rotation.x = 0.03 + 0.05 * this.aimBlend + 0.09 * this.crouchBlend + 0.12 * this.sprintBlend - 0.24 * flinchK - 0.34 * this.stunnedBlend + 0.015 * sw2 * this.moveBlend;
    this.spine.rotation.z = -lean * 0.22 + 0.03 * sw * this.moveBlend - 0.2 * this.stunnedBlend * Math.sin(this.time * 4.3 + this.variant);
    this.spine.rotation.y = sw * 0.055 * this.moveBlend * (1 - 0.5 * this.aimBlend) + (1 - this.aimBlend) * Math.sin(this.time * 0.5 + this.variant * 2.1) * 0.045 * (1 - this.moveBlend);

    // ---- Head ----
    const idleLook = (1 - this.aimBlend) * (1 - this.moveBlend) * Math.sin(this.time * 0.55 + this.variant * 2.1) * 0.16;
    this.headGroup.rotation.y = idleLook - this.spine.rotation.y * 0.6;
    this.headGroup.rotation.x = clamp(pitch * 0.45, -0.32, 0.32) - flinchK * 0.2 - 0.12 * this.stunnedBlend + 0.06 * this.crouchBlend - 0.08 * this.sprintBlend;
    this.headGroup.rotation.z = 0.28 * this.stunnedBlend * Math.sin(this.time * 3.2 + this.variant * 1.7) - lean * 0.08 + 0.12 * flinchK * (this.variant % 2 ? 1 : -1);

    // ---- Arms & weapon ----
    const ab = this.aimBlend, rb = this.reloadBlend;
    const swingAmp = 0.5 * Math.min(1.15, this.moveBlend) * (1 - ab * 0.85) * (1 + 0.2 * this.sprintBlend);
    const throwT = clamp(state.throwT || 0, 0, 1);
    const th = Math.sin(throwT * Math.PI);

    // Right arm (trigger hand, or pickaxe swing while harvesting)
    const hb = this.harvestBlend;
    const swing = Math.sin(this.time * 11);
    const rShX = lerp(lerp(0.42 + sw * swingAmp * 0.25, 1.24, ab) + rb * 0.18, 1.05 + swing * 0.55, hb);
    const rShZ = lerp(lerp(0.12, -0.16, ab) + rb * 0.1, 0.06, hb);
    const rElX = lerp(lerp(0.72, 0.34, ab) - rb * 0.1, 0.5 - swing * 0.28, hb);
    this.armR.shoulder.rotation.set(rShX - 0.1 * this.stunnedBlend, 0.05 * ab, rShZ);
    this.armR.elbow.rotation.set(rElX, 0, 0);

    // Left arm (support hand, or swing while moving)
    const lShXIdle = 0.3 - sw * swingAmp * 0.9;
    const lShZIdle = -0.08;
    let lShX = lerp(lShXIdle, 1.3, ab);
    let lShZ = lerp(lShZIdle, 0.48, ab);
    let lElX = lerp(0.6 + Math.max(0, sw) * 0.2 * this.moveBlend, 0.56, ab);
    if (rb > 0.01) {
      // hand moves toward magazine
      lShX = lerp(lShX, 0.95, rb);
      lShZ = lerp(lShZ, 0.3, rb);
      lElX = lerp(lElX, 0.95, rb);
    }
    if (th > 0.01) {
      // overhand throw: wind up back then forward
      const tX = 0.6 + 2.3 * Math.sin(throwT * Math.PI * 0.9);
      lShX = lerp(lShX, tX, th);
      lShZ = lerp(lShZ, -0.35, th);
      lElX = lerp(lElX, 0.35, th);
    }
    this.armL.shoulder.rotation.set(lShX, 0.05 * ab + 0.25 * th, lShZ);
    this.armL.elbow.rotation.set(lElX, 0, 0);

    // Weapon pivot pose: low-ready vs shouldered aim (sprint lowers the weapon)
    const bobW = Math.sin(this.phase * 2) * 0.008 * this.moveBlend;
    const swayW = breath * 0.004;
    const idleX = 0.17 + 0.04 * this.sprintBlend;
    const idleY = 0.24 - 0.05 * this.sprintBlend + bobW + swayW;
    const idleZ = -0.18 + 0.04 * this.sprintBlend;
    const aimX = 0.105, aimY = 0.445 + bobW * 0.4, aimZ = -0.34;
    this.weaponPivot.position.set(
      lerp(idleX, aimX, ab) + rb * 0.02,
      lerp(idleY, aimY, ab) + rb * 0.02,
      lerp(idleZ, aimZ, ab) + rb * 0.05
    );
    this.weaponPivot.rotation.set(
      lerp(-0.32 - 0.12 * this.sprintBlend, pitch, ab) + rb * 0.28 - 0.18 * this.stunnedBlend + 0.45 * hb,
      lerp(0.32, 0, ab) + rb * 0.12,
      lerp(0.1, 0, ab) + rb * 0.55
    );
    this.weaponPivot.position.y -= 0.14 * hb;
    this.aimPitch = pitch;
  }
}

const _flashCol = new THREE.Color(1.0, 0.3, 0.22);

