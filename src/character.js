// Procedural humanoid models for NIGHTWATCH: PRECINCT 13.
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
// Shared geometry helpers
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
function planeGeo(w, h) {
  const k = `p|${w.toFixed(3)}|${h.toFixed(3)}`;
  return G[k] || (G[k] = new THREE.PlaneGeometry(w, h));
}
function add(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  m.receiveShadow = false;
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

function patchTexture(kind, big = false) {
  const key = `${kind}|${big ? 1 : 0}`;
  if (TEX[key] !== undefined) return TEX[key];
  const w = 256, h = big ? 128 : 96;
  const c = makeCanvas(w, h);
  if (!c) return (TEX[key] = null);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0a1019';
  ctx.fillRect(0, 0, w, h);
  // thin panel border
  ctx.strokeStyle = 'rgba(150,175,205,0.5)';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  if (kind === 'police') {
    ctx.fillStyle = '#f2b705';
    ctx.fillRect(14, 14, 10, h - 28);
    ctx.fillStyle = '#edf3fa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${big ? 62 : 50}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText('POLICE', w / 2 + 6, big ? h * 0.44 : h * 0.42);
    ctx.fillStyle = '#f2b705';
    ctx.font = '700 17px "Courier New", monospace';
    ctx.fillText('PRECINCT 13', w / 2 + 6, h - 20);
  } else if (kind === 'srt') {
    ctx.fillStyle = '#f2b705';
    ctx.fillRect(14, 14, 10, h - 28);
    ctx.fillStyle = '#e7eef7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${big ? 66 : 48}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText('S.R.T.', w / 2 + 6, h * 0.44);
    ctx.fillStyle = '#9fb4cc';
    ctx.font = '700 17px "Courier New", monospace';
    ctx.fillText('TEAM 7', w / 2 + 6, h - 20);
  } else if (kind === 'warden') {
    ctx.fillStyle = '#ff2a1e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 58px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('WARDEN', w / 2, h / 2);
  }
  return (TEX[key] = toTexture(c));
}

// Mask face textures (drawn on planes sitting just in front of the head)
function maskTexture(style) {
  const key = `mask|${style}`;
  if (TEX[key] !== undefined) return TEX[key];
  const S = 256;
  const c = makeCanvas(S, S);
  if (!c) return (TEX[key] = null);
  const ctx = c.getContext('2d');
  if (style === 'skull') {
    ctx.fillStyle = '#d8d2c2';
    ctx.fillRect(0, 0, S, S);
    // shading
    const gr = ctx.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, 'rgba(255,255,255,0.10)');
    gr.addColorStop(0.62, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(15,12,10,0.55)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
    // eye sockets
    ctx.fillStyle = '#07080a';
    ctx.beginPath(); ctx.ellipse(82, 100, 36, 30, -0.18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(174, 100, 36, 30, 0.18, 0, Math.PI * 2); ctx.fill();
    // nose
    ctx.beginPath(); ctx.moveTo(128, 122); ctx.lineTo(112, 160); ctx.lineTo(144, 160); ctx.closePath(); ctx.fill();
    // teeth / mouth lines
    ctx.strokeStyle = '#141210'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(70, 186); ctx.lineTo(186, 186); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const x = 78 + i * 16.5;
      ctx.beginPath(); ctx.moveTo(x, 174); ctx.lineTo(x + (i % 2 ? 1.5 : -1), 214); ctx.stroke();
    }
    // cracks
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(20,18,15,0.7)';
    ctx.beginPath(); ctx.moveTo(48, 38); ctx.lineTo(70, 62); ctx.lineTo(64, 78); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(205, 190); ctx.lineTo(214, 214); ctx.lineTo(200, 232); ctx.stroke();
  } else if (style === 'ghost') {
    ctx.fillStyle = '#c6cbcd';
    ctx.fillRect(0, 0, S, S);
    const gr = ctx.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, 'rgba(255,255,255,0.16)');
    gr.addColorStop(1, 'rgba(30,36,40,0.5)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
    // hollow eyes
    ctx.fillStyle = '#050607';
    ctx.beginPath(); ctx.ellipse(84, 104, 28, 40, 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(172, 104, 28, 40, -0.12, 0, Math.PI * 2); ctx.fill();
    // faded rings around eyes
    ctx.strokeStyle = 'rgba(30,34,38,0.5)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(84, 104, 38, 50, 0.12, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(172, 104, 38, 50, -0.12, 0, Math.PI * 2); ctx.stroke();
    // long screaming mouth
    ctx.fillStyle = '#050607';
    ctx.beginPath(); ctx.ellipse(128, 192, 24, 42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(10,10,12,0.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(128, 154); ctx.lineTo(120, 172); ctx.moveTo(128, 154); ctx.lineTo(137, 174); ctx.stroke();
    // cracks
    ctx.beginPath(); ctx.moveTo(196, 30); ctx.lineTo(176, 58); ctx.lineTo(188, 76); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(44, 206); ctx.lineTo(62, 190); ctx.lineTo(58, 172); ctx.stroke();
  } else {
    // bandana face: skin with dark eye shadow and wrap at lower half
    ctx.fillStyle = '#a98263';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(25,18,14,0.55)';
    ctx.fillRect(50, 78, 60, 42); ctx.fillRect(146, 78, 60, 42);
    ctx.fillStyle = '#e6dfd0';
    ctx.beginPath(); ctx.ellipse(82, 100, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(174, 100, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#07080a';
    ctx.beginPath(); ctx.arc(82, 100, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(174, 100, 6, 0, Math.PI * 2); ctx.fill();
    // red bandana over mouth
    ctx.fillStyle = '#7d1a16';
    ctx.beginPath(); ctx.moveTo(36, 150); ctx.lineTo(220, 148); ctx.lineTo(208, 256); ctx.lineTo(48, 256); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.moveTo(60, 184); ctx.lineTo(196, 166); ctx.lineTo(200, 186); ctx.lineTo(58, 202); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(40, 150); ctx.lineTo(216, 150); ctx.stroke();
  }
  return (TEX[key] = toTexture(c));
}

// ---------------------------------------------------------------------------
// CharacterModel
// ---------------------------------------------------------------------------
export class CharacterModel {
  constructor(opts = {}) {
    this.kind = opts.kind === 'boss' ? 'boss' : opts.kind === 'ally' ? 'ally' : 'suspect';
    this.variant = Math.abs(opts.variant | 0) || 0;
    this.name = opts.name || '';
    this.weaponKind = opts.weapon || '';
    this.isBoss = this.kind === 'boss';
    this.isAlly = this.kind === 'ally';
    this.scale = this.isBoss ? BOSS_HEIGHT / CHARACTER_HEIGHT : 1;
    this.height = this.isBoss ? BOSS_HEIGHT : CHARACTER_HEIGHT;
    this.bodyRadius = this.isBoss ? 0.42 : BODY_RADIUS;
    this.headRadius = HEAD_RADIUS * this.scale;
    this.headY = HEAD_Y * this.scale;
    this.crouchDrop = CROUCH_HEAD_DROP * this.scale;

    // Animation state
    this.time = opts.phase || 0;
    this.phase = (this.variant * 1.71) % (Math.PI * 2);
    this.moveBlend = 0;
    this.aimBlend = 0;
    this.reloadBlend = 0;
    this.crouchBlend = 0;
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

    this.flashMats = [];
    this._buildMaterials();
    this._build();
  }

  // ---- materials ----
  _mat(key, color, extra = {}) {
    const m = new THREE.MeshLambertMaterial({ color, ...extra });
    this.mats[key] = m;
    this.flashMats.push({ m, baseE: m.emissive.clone(), baseI: m.emissiveIntensity });
    return m;
  }

  _buildMaterials() {
    const boss = this.isBoss;
    const v = this.variant % 4;
    this.mats = {};
    const skinTones = [0xb58a6b, 0x8f674d, 0xc9a17f, 0x6f4d3a];

    if (this.isAlly) {
      this._mat('uniform', 0x172a45);
      this._mat('pants', 0x0f1828);
      this._mat('vest', 0x0b1119);
      this._mat('armor', 0x1c2532);
      this._mat('skin', skinTones[this.variant % skinTones.length]);
      this._mat('boots', 0x07090c);
      this._mat('gloves', 0x0d1116);
      this._mat('gun', 0x20252d);
      this._mat('gunAccent', 0x0e1115);
      this.accentHex = 0x2fe6ff;
      this._mat('glow', 0x9ff6ff, { emissive: 0x2fe6ff, emissiveIntensity: 2.6 });
    } else if (boss) {
      this._mat('uniform', 0x101317);
      this._mat('pants', 0x0d1014);
      this._mat('vest', 0x1b2027);
      this._mat('armor', 0x262c35);
      this._mat('skin', 0x15171a);
      this._mat('boots', 0x060709);
      this._mat('gloves', 0x0c0e12);
      this._mat('gun', 0x191d23);
      this._mat('gunAccent', 0x3a1512);
      this.accentHex = 0xff2318;
      this._mat('glow', 0xffd0c0, { emissive: 0xff2016, emissiveIntensity: 3.4 });
    } else {
      const outfits = [
        { uniform: 0x33363f, pants: 0x242932 }, // charcoal hoodie
        { uniform: 0x3d4035, pants: 0x2c3440 }, // olive field jacket
        { uniform: 0x4a2e2d, pants: 0x2a2d35 }, // dark maroon hoodie
        { uniform: 0x2d383c, pants: 0x2c3036 }, // teal-black jacket
      ];
      const o = outfits[v];
      this._mat('uniform', o.uniform);
      this._mat('pants', o.pants);
      this._mat('vest', 0x111317);
      this._mat('armor', 0x262a30);
      this._mat('skin', skinTones[(this.variant + 1) % skinTones.length]);
      this._mat('boots', 0x08090b);
      this._mat('gloves', v === 2 ? 0x8a6a50 : 0x0d0f12);
      this._mat('gun', 0x1b1e24);
      this._mat('gunAccent', 0x4a3a22);
      this._mat('mask', 0x111316);
      this._mat('hood', o.uniform);
      this.accentHex = 0xff2a1e;
      this._mat('glow', 0xffc2b5, { emissive: 0xff2a1c, emissiveIntensity: 3.8 });
    }
  }

  // ---- build ----
  _build() {
    const boss = this.isBoss;
    const ally = this.isAlly;
    const v = this.variant % 4;
    const m = this.mats;

    this.group = new THREE.Group();
    this.group.name = `char-${this.kind}-${this.variant}`;
    this.rig = new THREE.Group();
    this.rig.scale.setScalar(this.scale);
    this.group.add(this.rig);

    // dimensions (base units; boss is wider and heavier)
    const bulkArm = boss ? 1.42 : 1.0;
    const bulkLeg = boss ? 1.38 : 1.0;
    const torsoW = boss ? 0.60 : 0.44;
    const torsoD = boss ? 0.34 : 0.24;

    // ---- Hips & legs ----
    this.hips = new THREE.Group();
    this.hips.position.y = 0.92;
    this.rig.add(this.hips);

    this.legs = [-1, 1].map((side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.115 * bulkLeg, 0, 0);
      this.hips.add(hip);
      // rounded thigh (capsule) with a cargo pocket
      const thigh = add(hip, capsuleGeo(0.088 * bulkLeg, 0.28, 10), m.pants, 0, -0.22, 0);
      thigh.scale.set(1.0, 1.0, 0.94);
      add(hip, boxGeo(0.055, 0.135, 0.115), m.vest, side * 0.068 * bulkLeg, -0.25, 0.01);
      if (boss) add(hip, boxGeo(0.2 * bulkLeg, 0.3, 0.08), m.armor, 0, -0.22, -0.11);
      // drop-leg holster / pouch
      if (!boss && side === 1) add(hip, boxGeo(0.075, 0.17, 0.11), m.vest, 0.11, -0.25, 0.0);
      // knee joint
      add(hip, sphereGeo(0.084 * bulkLeg, 10, 7), m.pants, 0, -0.44, 0);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);
      const shin = add(knee, capsuleGeo(0.073 * bulkLeg, 0.24, 10), m.pants, 0, -0.2, 0);
      shin.scale.set(1.0, 1.0, 0.96);
      // rounded kneepad
      if (ally || boss) {
        const kp = add(knee, sphereGeo(0.084 * bulkLeg, 10, 7), m.armor, 0, -0.045, -0.072);
        kp.scale.set(1.04, 1.12, 0.56);
      }
      // boot: padded ankle cuff, box body, rounded toe cap and sole (toe points forward = -Z)
      add(knee, cylGeo(0.08 * bulkLeg, 0.09 * bulkLeg, 0.11, 10), m.boots, 0, -0.345, 0.0).scale.set(1, 1, 1.06);
      add(knee, boxGeo(0.155 * bulkLeg, 0.1, 0.27), m.boots, 0, -0.42, -0.045);
      const toe = add(knee, sphereGeo(0.077 * bulkLeg, 10, 7), m.boots, 0, -0.42, -0.17);
      toe.scale.set(1.02, 0.72, 1.15);
      add(knee, boxGeo(0.168 * bulkLeg, 0.045, 0.3), m.armor, 0, -0.482, -0.05);
      return { hip, knee, side, thigh, shin };
    });

    // ---- Spine / torso ----
    this.spine = new THREE.Group();
    this.spine.position.set(0, 0.02, 0);
    this.hips.add(this.spine);

    // pelvis + belt
    add(this.spine, boxGeo(torsoW * 0.82, 0.2, torsoD * 0.92), m.pants, 0, 0.05, 0);
    add(this.spine, boxGeo(torsoW * 0.86, 0.075, torsoD + 0.025), m.vest, 0, 0.145, 0);
    add(this.spine, boxGeo(0.07, 0.06, 0.03), m.armor, 0.04, 0.145, -torsoD / 2 - 0.02); // buckle
    // belt keepers and rounded collar
    add(this.spine, boxGeo(0.085, 0.105, 0.095), m.vest, -torsoW * 0.36, 0.125, 0.045);
    add(this.spine, boxGeo(0.085, 0.105, 0.095), m.vest, torsoW * 0.36, 0.125, 0.045);
    add(this.spine, cylGeo(0.048, 0.052, 0.05, 10), m.vest, 0, 0.655, 0).scale.set(1.25, 1, 0.95);

    // abdomen
    add(this.spine, boxGeo(torsoW * 0.88, 0.24, torsoD * 0.92), m.uniform, 0, 0.27, 0);
    // rounded chest mass so the torso is not a hard box in profile
    add(this.spine, sphereGeo(torsoW * 0.52, 12, 8), m.uniform, 0, 0.45, 0).scale.set(1.0, 0.5, 0.62);

    // chest block
    const chestY = 0.45;
    add(this.spine, boxGeo(torsoW, 0.36, torsoD), m.uniform, 0, chestY, 0);
    // vest / armor carrier, front & back plates
    if (boss) {
      add(this.spine, boxGeo(torsoW + 0.05, 0.42, torsoD + 0.07), m.vest, 0, chestY, 0);
      add(this.spine, boxGeo(0.44, 0.2, 0.07), m.armor, 0, 0.54, -torsoD / 2 - 0.06);   // upper plate
      add(this.spine, boxGeo(0.36, 0.11, 0.06), m.armor, 0, 0.42, -torsoD / 2 - 0.06);  // mid plate
      add(this.spine, boxGeo(0.4, 0.16, 0.06), m.armor, 0, 0.36, torsoD / 2 + 0.055);   // back plate
      add(this.spine, boxGeo(0.36, 0.34, 0.15), m.vest, 0, 0.5, torsoD / 2 + 0.12);      // power pack
      add(this.spine, boxGeo(0.26, 0.05, 0.04), m.glow, 0, 0.6, torsoD / 2 + 0.2);       // pack status strip
      add(this.spine, boxGeo(0.05, 0.34, 0.04), m.armor, -0.14, 0.5, torsoD / 2 + 0.2);
      add(this.spine, boxGeo(0.05, 0.34, 0.04), m.armor, 0.14, 0.5, torsoD / 2 + 0.2);
      // shoulder collar / gorget
      add(this.spine, boxGeo(torsoW + 0.12, 0.1, torsoD + 0.12), m.armor, 0, 0.66, 0);
      // tassets / armored skirt plates
      add(this.spine, boxGeo(0.23, 0.2, 0.06), m.armor, -0.2, 0.0, -torsoD / 2 - 0.025);
      add(this.spine, boxGeo(0.23, 0.2, 0.06), m.armor, 0.2, 0.0, -torsoD / 2 - 0.025);
      add(this.spine, boxGeo(0.2, 0.2, 0.06), m.armor, -0.2, 0.0, torsoD / 2 + 0.025);
      add(this.spine, boxGeo(0.2, 0.2, 0.06), m.armor, 0.2, 0.0, torsoD / 2 + 0.025);
    } else {
      const carrierD = 0.05;
      add(this.spine, boxGeo(torsoW * 0.94, 0.38, carrierD), m.vest, 0, chestY, -torsoD / 2 - carrierD / 2 + 0.005);
      add(this.spine, boxGeo(torsoW * 0.86, 0.34, carrierD), m.vest, 0, chestY + 0.01, torsoD / 2 + carrierD / 2 - 0.005);
      // shoulder straps
      add(this.spine, boxGeo(0.07, 0.05, torsoD + 0.06), m.vest, -torsoW * 0.3, 0.64, 0);
      add(this.spine, boxGeo(0.07, 0.05, torsoD + 0.06), m.vest, torsoW * 0.3, 0.64, 0);
      // pouches
      add(this.spine, boxGeo(0.09, 0.11, 0.055), m.vest, -0.12, 0.32, -torsoD / 2 - 0.06);
      add(this.spine, boxGeo(0.09, 0.11, 0.055), m.vest, 0, 0.32, -torsoD / 2 - 0.06);
      add(this.spine, boxGeo(0.09, 0.11, 0.055), m.vest, 0.12, 0.32, -torsoD / 2 - 0.06);
      // radio on left chest strap (ally) / walkie-talkie (suspect)
      add(this.spine, boxGeo(0.055, 0.1, 0.04), m.armor, -torsoW * 0.3, 0.58, -torsoD / 2 - 0.065);
      add(this.spine, boxGeo(0.014, 0.09, 0.014), m.armor, -torsoW * 0.3 - 0.02, 0.665, -torsoD / 2 - 0.065);
      if (ally) {
        // compact hydration pack with a whip antenna
        add(this.spine, boxGeo(torsoW * 0.64, 0.25, 0.13), m.vest, 0, 0.46, torsoD / 2 + 0.085);
        add(this.spine, boxGeo(torsoW * 0.48, 0.065, 0.136), m.armor, 0, 0.56, torsoD / 2 + 0.085);
        add(this.spine, cylGeo(0.011, 0.013, 0.22, 6), m.armor, torsoW * 0.26, 0.7, torsoD / 2 + 0.105);
      } else if (v === 1) {
        add(this.spine, boxGeo(0.25, 0.12, 0.09), m.vest, 0, 0.19, torsoD / 2 + 0.055); // waist pack
      }
    }

    // POLICE / S.R.T. / WARDEN patches
    if (ally) {
      const pT = patchTexture('police', false);
      if (pT) {
        this._mat('patchF', 0xffffff, { map: pT, emissive: 0xffffff, emissiveMap: pT, emissiveIntensity: 0.3 });
        const p = add(this.spine, planeGeo(0.21, 0.08), m.patchF, 0, chestY + 0.09, -torsoD / 2 - 0.062);
        p.rotation.y = Math.PI;
      }
      const pB = patchTexture('police', true);
      if (pB) {
        this._mat('patchB', 0xffffff, { map: pB, emissive: 0xffffff, emissiveMap: pB, emissiveIntensity: 0.32 });
        add(this.spine, planeGeo(0.3, 0.15), m.patchB, 0, chestY + 0.06, torsoD / 2 + 0.058);
      }
    }

    // ---- Head ----
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, chestY + 0.21, 0); // world y ~ 1.62 at standing
    this.spine.add(this.headGroup);
    // neck
    add(this.headGroup, cylGeo(0.06, 0.07, 0.09, 8), ally ? m.vest : m.skin, 0, -0.08, 0);
    // skull
    this.headMesh = add(this.headGroup, sphereGeo(0.14, 10, 8), this.isAlly ? m.gloves : m.skin, 0, 0.03, 0);
    this.headMesh.scale.set(0.96, 1.08, 1.0);
    if (ally) {
      // balaclava + helmet + goggles
      const hm = m.armor;
      const dome = add(this.headGroup, new THREE.SphereGeometry(0.168, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), hm, 0, 0.05, 0);
      dome.scale.set(1.0, 1.0, 1.04);
      // helmet rim / rails
      add(this.headGroup, boxGeo(0.1, 0.045, 0.06), m.vest, -0.145, 0.065, 0);
      add(this.headGroup, boxGeo(0.1, 0.045, 0.06), m.vest, 0.145, 0.065, 0);
      // low-profile goggles with a faint cyan reflection
      this._mat('goggle', 0x0a1016, { emissive: 0x0f5a70, emissiveIntensity: 0.55 });
      const lens = add(this.headGroup, sphereGeo(0.092, 10, 6), m.goggle, 0, 0.035, -0.105);
      lens.scale.set(1.18, 0.42, 0.5);
      add(this.headGroup, boxGeo(0.205, 0.016, 0.03), m.vest, 0, 0.074, -0.132);
      // helmet mount, elastic band and side rails
      add(this.headGroup, boxGeo(0.062, 0.036, 0.04), m.vest, 0, 0.138, -0.132);
      add(this.headGroup, cylGeo(0.174, 0.174, 0.026, 10), m.vest, 0, 0.082, 0).scale.set(1.0, 1.0, 1.05);
      // lower face wrap (balaclava)
      add(this.headGroup, sphereGeo(0.118, 10, 6), m.vest, 0, -0.055, -0.03).scale.set(1.0, 0.62, 1.02);
      // headset ear cups + boom mic
      for (const sx of [-1, 1]) {
        add(this.headGroup, cylGeo(0.052, 0.052, 0.045, 10), m.vest, sx * 0.158, 0.02, 0.012).rotation.z = Math.PI / 2;
      }
      add(this.headGroup, cylGeo(0.008, 0.008, 0.12, 6), m.vest, -0.13, -0.01, -0.105).rotation.set(0.85, 0, 0.25);
      add(this.headGroup, sphereGeo(0.015, 6, 5), m.vest, -0.105, -0.058, -0.15);
    } else if (boss) {
      // heavy sealed helmet, red visor bar
      add(this.headGroup, sphereGeo(0.178, 12, 9), m.armor, 0, 0.055, 0.0).scale.set(0.95, 1.0, 0.98);
      add(this.headGroup, boxGeo(0.25, 0.055, 0.31), m.vest, 0, 0.19, 0.01);
      add(this.headGroup, boxGeo(0.3, 0.11, 0.08), m.armor, 0, -0.035, -0.135);
      add(this.headGroup, boxGeo(0.26, 0.1, 0.06), m.vest, 0, -0.05, -0.155);       // rebreather
      add(this.headGroup, cylGeo(0.032, 0.04, 0.07, 7), m.gun, -0.085, -0.07, -0.185);
      add(this.headGroup, cylGeo(0.032, 0.04, 0.07, 7), m.gun, 0.085, -0.07, -0.185);
      this.visor = add(this.headGroup, boxGeo(0.25, 0.052, 0.035), m.glow, 0, 0.065, -0.162);
      // visor side guards
      add(this.headGroup, boxGeo(0.04, 0.11, 0.06), m.vest, -0.135, 0.06, -0.14);
      add(this.headGroup, boxGeo(0.04, 0.11, 0.06), m.vest, 0.135, 0.06, -0.14);
      // helmet cables at the back
      add(this.headGroup, cylGeo(0.018, 0.018, 0.24, 5), m.gun, -0.09, 0.0, 0.17).rotation.x = 0.5;
      add(this.headGroup, cylGeo(0.018, 0.018, 0.24, 5), m.gun, 0.09, 0.0, 0.17).rotation.x = 0.5;
    } else {
      // suspect head variations
      if (v === 0) {
        // hood up + skull mask
        const hood = add(this.headGroup, sphereGeo(0.18, 10, 7), m.hood, 0, 0.045, 0.03);
        hood.scale.set(1.04, 1.06, 1.08);
        // hood drape at the back of the neck
        add(this.headGroup, sphereGeo(0.128, 10, 7), m.hood, 0, -0.04, 0.085).scale.set(1.02, 1.05, 0.86);
        const mt = maskTexture('skull');
        if (mt) {
          this._mat('maskFace', 0xffffff, { map: mt, emissive: 0x8a867c, emissiveMap: mt, emissiveIntensity: 0.22 });
          const face = add(this.headGroup, planeGeo(0.205, 0.235), m.maskFace, 0, 0.025, -0.134);
          face.rotation.y = Math.PI;
        }
      } else if (v === 1) {
        // beanie + balaclava + narrow eyes
        add(this.headGroup, sphereGeo(0.15, 10, 7), m.mask, 0, 0.035, 0);
        const cap = add(this.headGroup, sphereGeo(0.162, 10, 6, ), m.vest, 0, 0.085, 0.005);
        cap.scale.set(1.0, 0.72, 1.0);
        add(this.headGroup, boxGeo(0.2, 0.032, 0.035), m.mask, 0, 0.035, -0.125);
        this._mat('eyeGlint', 0x2a0b08, { emissive: 0x9a2016, emissiveIntensity: 0.5 });
        add(this.headGroup, boxGeo(0.042, 0.014, 0.02), m.eyeGlint, -0.045, 0.035, -0.145);
        add(this.headGroup, boxGeo(0.042, 0.014, 0.02), m.eyeGlint, 0.045, 0.035, -0.145);
      } else if (v === 2) {
        // pale ghost mask + hood
        const hood = add(this.headGroup, sphereGeo(0.182, 10, 7), m.hood, 0, 0.045, 0.035);
        hood.scale.set(1.03, 1.08, 1.08);
        add(this.headGroup, sphereGeo(0.128, 10, 7), m.hood, 0, -0.03, 0.085).scale.set(1.02, 1.12, 0.86);
        const mt = maskTexture('ghost');
        if (mt) {
          this._mat('maskFace', 0xffffff, { map: mt, emissive: 0x9aa0a2, emissiveMap: mt, emissiveIntensity: 0.28 });
          const face = add(this.headGroup, planeGeo(0.195, 0.25), m.maskFace, 0, 0.01, -0.137);
          face.rotation.y = Math.PI;
        }
        // long hair strands over the mask
        add(this.headGroup, boxGeo(0.035, 0.24, 0.03), m.hood, -0.085, 0.0, -0.14);
        add(this.headGroup, boxGeo(0.035, 0.2, 0.03), m.hood, 0.09, 0.02, -0.14);
      } else {
        // cap / bare head + bandana
        const hood = add(this.headGroup, sphereGeo(0.155, 10, 7), m.hood, 0, 0.06, 0.03);
        hood.scale.set(1.04, 0.86, 1.1);
        const mt = maskTexture('bandana');
        if (mt) {
          this._mat('maskFace', 0xffffff, { map: mt, emissive: 0x5f4a3a, emissiveMap: mt, emissiveIntensity: 0.16 });
          const face = add(this.headGroup, planeGeo(0.19, 0.23), m.maskFace, 0, 0.02, -0.131);
          face.rotation.y = Math.PI;
        }
        // bandana tail
        add(this.headGroup, boxGeo(0.06, 0.15, 0.03), m.mask, 0.08, -0.05, 0.11).rotation.z = -0.25;
      }
    }

    // ---- Arms ----
    const shoulderHalf = (torsoW / 2 + 0.045 * bulkArm);
    this.arms = [-1, 1].map((side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * shoulderHalf, chestY + 0.14, 0);
      this.spine.add(shoulder);
      // rounded deltoid cap
      add(shoulder, sphereGeo(0.082 * bulkArm, 10, 7), m.uniform, 0, 0.0, 0).scale.set(1.0, 0.95, 1.05);
      // shoulder pad (ally light / boss heavy)
      if (ally) {
        add(shoulder, sphereGeo(0.088, 9, 6), m.vest, side * 0.015, 0.05, 0).scale.set(1.06, 0.62, 1.16);
      }
      if (boss) {
        add(shoulder, sphereGeo(0.148, 10, 7), m.armor, side * 0.04, 0.06, 0).scale.set(1.0, 0.78, 1.16);
        add(shoulder, boxGeo(0.2, 0.05, 0.24), m.vest, side * 0.04, 0.155, 0);
      }
      // rounded upper arm (capsule)
      const upper = add(shoulder, capsuleGeo(0.066 * bulkArm, 0.2, 10), m.uniform, 0, -0.15, 0);
      upper.scale.set(1.0, 1.0, 1.04);
      // ally armband
      if (ally) add(shoulder, cylGeo(0.071 * bulkArm, 0.07 * bulkArm, 0.045, 10), m.vest, 0, -0.2, 0);
      // elbow joint
      add(shoulder, sphereGeo(0.072 * bulkArm, 9, 7), m.uniform, 0, -0.3, 0);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.3, 0);
      shoulder.add(elbow);
      const fore = add(elbow, capsuleGeo(0.058 * bulkArm, 0.16, 10), m.uniform, 0, -0.14, 0);
      fore.scale.set(1.0, 1.0, 1.05);
      if (boss) add(elbow, boxGeo(0.14, 0.22, 0.06), m.armor, 0, -0.13, -0.075);
      if (ally) add(elbow, sphereGeo(0.062, 9, 6), m.armor, 0, -0.05, 0.018).scale.set(1.0, 0.9, 1.0);
      // glove cuff + rounded hand
      add(elbow, cylGeo(0.052 * bulkArm, 0.057 * bulkArm, 0.055, 10), m.gloves, 0, -0.25, 0);
      add(elbow, sphereGeo(0.062 * bulkArm, 10, 7), m.gloves, 0, -0.305, 0).scale.set(0.92, 1.05, 0.98);
      return { shoulder, elbow, side };
    });
    this.armL = this.arms[0];
    this.armR = this.arms[1];

    // ---- Weapon ----
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.14, 0.26, -0.2);
    this.spine.add(this.weaponPivot);
    this._buildWeapon();

    // ---- Chem light / glow ----
    this.chemGroup = new THREE.Group();
    if (ally) this.chemGroup.position.set(-shoulderHalf + 0.03, chestY + 0.2, -0.12);
    else if (boss) this.chemGroup.position.set(0, chestY + 0.17, -torsoD / 2 - 0.075);
    else this.chemGroup.position.set(-0.155, chestY + 0.1, -torsoD / 2 - 0.085);
    this.spine.add(this.chemGroup);
    add(this.chemGroup, cylGeo(0.022, 0.022, 0.075, 8), m.glow, 0, 0, 0).rotation.z = 0.25;
    const gTex = glowTexture();
    if (gTex) {
      const sm = new THREE.SpriteMaterial({
        map: gTex, color: ally ? 0x39ddff : 0xff3a22, blending: THREE.AdditiveBlending,
        depthWrite: false, transparent: true, opacity: ally ? 0.55 : 0.95,
      });
      const sp = new THREE.Sprite(sm);
      sp.scale.setScalar(ally ? 0.26 : (boss ? 0.58 : 0.56));
      this.chemGroup.add(sp);
      this.glowSprite = sp;
    }
    if (boss) {
      // extra red visor bloom halo
      if (gTex) {
        const vm = new THREE.SpriteMaterial({ map: gTex, color: 0xff2a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 });
        const vs = new THREE.Sprite(vm);
        vs.scale.setScalar(0.34);
        vs.position.set(0, 0.065, -0.19);
        this.headGroup.add(vs);
        this.visorGlow = vs;
      }
    }

    // Fold each rigid segment into a few meshes (big draw-call saving with 12+ actors).
    for (const l of this.legs) { compactRigid(l.hip); compactRigid(l.knee); }
    compactRigid(this.spine);
    compactRigid(this.headGroup);
    for (const a of this.arms) { compactRigid(a.shoulder); compactRigid(a.elbow); }
    compactRigid(this.weaponGroup);

    // Store rest transforms
    this._resetPose();
  }

  _buildWeapon() {
    const m = this.mats;
    const boss = this.isBoss;
    const v = this.variant % 4;
    const g = new THREE.Group();
    let length = 0.72, muzzleY = 0.045;
    const rb = (parent, w, h, d, mat, x, y, z) => add(parent, boxGeo(w, h, d), mat, x, y, z);
    const rc = (parent, rt, rby, h, mat, x, y, z, seg = 7) => {
      const c = add(parent, cylGeo(rt, rby, h, seg), mat, x, y, z);
      c.rotation.x = Math.PI / 2;
      return c;
    };

    if (this.weaponKind === 'at' && !boss && !this.isAlly) {
      // shoulder-fired rocket launcher: tube, rear bell, cone warhead
      rc(g, 0.056, 0.056, 1.08, m.gunAccent, 0, 0.1, -0.18, 9);
      rc(g, 0.072, 0.072, 0.16, m.gun, 0, 0.1, 0.4, 9);
      rc(g, 0.07, 0.07, 0.18, m.gun, 0, 0.1, -0.62, 9);
      const warhead = add(g, cylGeo(0.088, 0.022, 0.34, 9), m.gunAccent, 0, 0.1, -0.9); warhead.rotation.x = Math.PI / 2;
      rb(g, 0.045, 0.11, 0.055, m.gun, 0, -0.06, -0.06); // pistol grip
      rb(g, 0.03, 0.07, 0.16, m.gun, 0, 0.19, -0.22); // optic rail
      length = 1.09; muzzleY = 0.1;
    } else if (boss) {
      // heavy rotary cannon / armor-breaker
      rb(g, 0.14, 0.17, 0.56, m.gun, 0, 0.02, -0.13);
      rb(g, 0.11, 0.07, 0.5, m.gunAccent, 0, 0.135, -0.16);
      rb(g, 0.17, 0.1, 0.14, m.gun, 0, 0.05, -0.46);
      for (const x of [-0.048, 0, 0.048]) rc(g, 0.024, 0.024, 0.5, m.gunAccent, x, 0.04, -0.69, 6);
      add(g, sphereGeo(0.105, 9, 7), m.gun, 0, -0.09, -0.02).scale.set(1.0, 1.0, 1.25); // drum
      add(g, sphereGeo(0.065, 8, 6), m.glow, 0.07, 0.04, 0.0).scale.set(0.5, 0.5, 0.6); // ammo indicator
      rb(g, 0.06, 0.13, 0.24, m.gun, 0, -0.03, 0.24);  // stock
      rb(g, 0.05, 0.13, 0.06, m.gun, 0, -0.11, 0.05);   // grip
      length = 0.96; muzzleY = 0.045;
    } else if (this.isAlly) {
      // MK-9 style carbine
      rb(g, 0.06, 0.1, 0.38, m.gun, 0, 0.02, -0.09);
      rb(g, 0.055, 0.07, 0.25, m.gunAccent, 0, 0.025, -0.41);
      rc(g, 0.016, 0.016, 0.24, m.gun, 0, 0.03, -0.62, 6);
      rb(g, 0.052, 0.09, 0.22, m.gunAccent, 0, 0.0, 0.21);
      const mag = rb(g, 0.045, 0.17, 0.08, m.gun, 0, -0.125, -0.12); mag.rotation.x = 0.22;
      rb(g, 0.05, 0.11, 0.055, m.gunAccent, 0, -0.095, 0.01);
      rb(g, 0.045, 0.04, 0.11, m.gun, 0, 0.09, -0.1); // optic
      add(g, boxGeo(0.028, 0.028, 0.012), m.glow, 0, 0.094, -0.158); // cyan sight dot
      length = 0.76; muzzleY = 0.035;
    } else if (v === 0) {
      // scavenged assault rifle
      rb(g, 0.06, 0.1, 0.36, m.gun, 0, 0.02, -0.09);
      rb(g, 0.05, 0.065, 0.22, m.gunAccent, 0, 0.02, -0.38);
      rc(g, 0.015, 0.015, 0.24, m.gun, 0, 0.03, -0.58, 6);
      rb(g, 0.05, 0.085, 0.2, m.gunAccent, 0, 0.0, 0.2);
      const mag = rb(g, 0.045, 0.17, 0.075, m.gunAccent, 0, -0.12, -0.12); mag.rotation.x = 0.28;
      rb(g, 0.05, 0.11, 0.055, m.gun, 0, -0.095, 0.01);
      rb(g, 0.035, 0.03, 0.2, m.gunAccent, 0.09, 0.01, -0.25).rotation.z = 0.0; // tape/rail scrap
      length = 0.72; muzzleY = 0.03;
    } else if (v === 1) {
      // compact SMG
      rb(g, 0.058, 0.095, 0.3, m.gun, 0, 0.02, -0.06);
      rb(g, 0.05, 0.06, 0.14, m.gunAccent, 0, 0.02, -0.27);
      rc(g, 0.015, 0.015, 0.13, m.gun, 0, 0.03, -0.4, 6);
      rb(g, 0.045, 0.2, 0.065, m.gun, 0, -0.13, -0.09);
      rb(g, 0.05, 0.12, 0.055, m.gunAccent, 0, -0.1, 0.04);
      rb(g, 0.035, 0.06, 0.14, m.gun, 0, 0.01, 0.16); // stub stock
      length = 0.49; muzzleY = 0.03;
    } else if (v === 2) {
      // sawed-off shotgun
      rb(g, 0.058, 0.09, 0.3, m.gun, 0, 0.02, -0.06);
      rc(g, 0.022, 0.022, 0.44, m.gun, 0, 0.045, -0.4, 7);
      rc(g, 0.018, 0.018, 0.34, m.gunAccent, 0, 0.0, -0.36, 6);
      rb(g, 0.06, 0.085, 0.2, m.gunAccent, 0, 0.0, 0.19);
      rb(g, 0.05, 0.11, 0.055, m.gun, 0, -0.09, 0.02);
      length = 0.62; muzzleY = 0.045;
    } else {
      // lead pipe
      const pipe = rc(g, 0.03, 0.034, 0.95, m.gun, 0, 0.02, -0.28, 7);
      add(g, cylGeo(0.04, 0.04, 0.1, 8), m.gunAccent, 0, 0.02, 0.05).rotation.x = Math.PI / 2;
      add(g, cylGeo(0.044, 0.044, 0.06, 8), m.gunAccent, 0, 0.02, -0.68).rotation.x = Math.PI / 2;
      length = 0.76; muzzleY = 0.02;
    }

    this.weaponGroup = g;
    this.weaponPivot.add(g);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, muzzleY, -length);
    g.add(this.muzzle);
    this.weaponLength = length;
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
    this.weaponPivot.rotation.set(0.58, 0.28, 0.06);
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
    this.flinch = 0;
    this.flashV = 0;
    this.stunnedBlend = 0;
    this.aimPitch = 0;
    this._applyFlash(0);
    this._resetPose();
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
   *          stunned (0..1), reloading, throwT (0..1), flash (0..1), time }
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

    // smooth blends
    const k = Math.min(1, dt * 9);
    this.aimBlend += ((aiming ? 1 : 0) - this.aimBlend) * k;
    this.reloadBlend += ((state.reloading ? 1 : 0) - this.reloadBlend) * Math.min(1, dt * 11);
    this.crouchBlend += (crouch - this.crouchBlend) * Math.min(1, dt * 11);
    this.stunnedBlend += (stunned - this.stunnedBlend) * Math.min(1, dt * 8);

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
      this.deathT = 0;
      this.rig.rotation.set(0, 0, 0);
      this.rig.position.set(0, 0, 0);
      if (this.visorGlow) this.visorGlow.material.opacity = 0.6;
    }

    // ---- Locomotion ----
    const strideRate = 2.4 + Math.min(speed, 6.5) * 1.85;
    if (this.moveBlend > 0.02) this.phase += dt * strideRate;
    const sw = Math.sin(this.phase);
    const sw2 = Math.sin(this.phase * 2);
    const amp = 0.56 * Math.min(1.15, this.moveBlend) * (1 - 0.35 * this.crouchBlend) * (1 - this.aimBlend * 0.25);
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
    this.spine.rotation.x = 0.03 + 0.05 * this.aimBlend + 0.09 * this.crouchBlend - 0.24 * flinchK - 0.34 * this.stunnedBlend + 0.015 * sw2 * this.moveBlend;
    this.spine.rotation.z = -lean * 0.22 + 0.03 * sw * this.moveBlend - 0.2 * this.stunnedBlend * Math.sin(this.time * 4.3 + this.variant);
    this.spine.rotation.y = sw * 0.055 * this.moveBlend * (1 - 0.5 * this.aimBlend) + (1 - this.aimBlend) * Math.sin(this.time * 0.5 + this.variant * 2.1) * 0.045 * (1 - this.moveBlend);

    // ---- Head ----
    const idleLook = (1 - this.aimBlend) * (1 - this.moveBlend) * Math.sin(this.time * 0.55 + this.variant * 2.1) * 0.16;
    this.headGroup.rotation.y = idleLook - this.spine.rotation.y * 0.6;
    this.headGroup.rotation.x = clamp(pitch * 0.45, -0.32, 0.32) - flinchK * 0.2 - 0.12 * this.stunnedBlend + 0.06 * this.crouchBlend;
    this.headGroup.rotation.z = 0.28 * this.stunnedBlend * Math.sin(this.time * 3.2 + this.variant * 1.7) - lean * 0.08 + 0.12 * flinchK * (this.variant % 2 ? 1 : -1);

    // ---- Arms & weapon ----
    const ab = this.aimBlend, rb = this.reloadBlend;
    const swingAmp = 0.5 * Math.min(1.15, this.moveBlend) * (1 - ab * 0.85);
    const throwT = clamp(state.throwT || 0, 0, 1);
    const th = Math.sin(throwT * Math.PI);

    // Right arm (trigger hand)
    const rShX = lerp(0.42 + sw * swingAmp * 0.25, 1.24, ab) + rb * 0.18;
    const rShZ = lerp(0.12, -0.16, ab) + rb * 0.1;
    const rElX = lerp(0.72, 0.34, ab) - rb * 0.1;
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

    // Weapon pivot pose: low-ready vs shouldered aim
    const bobW = Math.sin(this.phase * 2) * 0.008 * this.moveBlend;
    const swayW = breath * 0.004;
    const idleX = 0.17, idleY = 0.24 + bobW + swayW, idleZ = -0.18;
    const aimX = 0.105, aimY = 0.445 + bobW * 0.4, aimZ = -0.34;
    this.weaponPivot.position.set(
      lerp(idleX, aimX, ab) + rb * 0.02,
      lerp(idleY, aimY, ab) + rb * 0.02,
      lerp(idleZ, aimZ, ab) + rb * 0.05
    );
    this.weaponPivot.rotation.set(
      lerp(0.58, pitch, ab) + rb * 0.28 - 0.18 * this.stunnedBlend,
      lerp(0.28, 0, ab) + rb * 0.12,
      lerp(0.06, 0, ab) + rb * 0.55
    );
    this.aimPitch = pitch;
  }
}

const _flashCol = new THREE.Color(1.0, 0.3, 0.22);
