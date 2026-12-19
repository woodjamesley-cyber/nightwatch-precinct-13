// Procedural humanoid models for NIGHTWATCH: PRECINCT 13.
// Stylized semi-realistic "Fortnite-like" characters: chunky clean proportions,
// layered tactical gear, bright readable colors and emissive accents.
// Orientation: model local forward is -Z. Set group.rotation.y = yaw where world
// forward = (-sin(yaw), 0, -cos(yaw)). Root `group` origin sits at the feet on the ground.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { applyPBR } from './pbr.js';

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
function rboxGeo(w, h, d, r = 0.02, seg = 1) {
  const rr = Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const k = `rb|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${rr.toFixed(3)}|${seg}`;
  if (!G[k]) {
    try {
      // RoundedBoxGeometry is non-indexed; re-index it so it can merge with other primitives.
      G[k] = mergeVertices(new RoundedBoxGeometry(w, h, d, seg, rr), 1e-4);
    } catch (err) { G[k] = new THREE.BoxGeometry(w, h, d); }
  }
  return G[k];
}
function torusGeo(r, tube, radial = 6, tubular = 14, arc = Math.PI * 2) {
  const k = `t|${r.toFixed(3)}|${tube.toFixed(3)}|${radial}|${tubular}|${arc.toFixed(2)}`;
  return G[k] || (G[k] = new THREE.TorusGeometry(r, tube, radial, tubular, arc));
}
// Rounded box shortcut for layered armor, pouches and carriers.
function soft(parent, w, h, d, mat, x, y, z, r = 0.022) {
  return add(parent, rboxGeo(w, h, d, Math.min(r, w * 0.32, h * 0.32, d * 0.32), 1), mat, x, y, z);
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
function toLinearTexture(canvas) {
  if (!canvas) return null;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 2;
  return t;
}
function seededRand(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
// Bright grayscale detail maps multiply the material colour, adding cloth weave,
// ripstop, camo and brushed-metal variation without changing the palette.
function patternTexture(style) {
  const key = `pat|${style}`;
  if (TEX[key] !== undefined) return TEX[key];
  const S = 128;
  const c = makeCanvas(S, S);
  if (!c) return (TEX[key] = null);
  const ctx = c.getContext('2d');
  const rnd = seededRand(style.length * 7919 + style.charCodeAt(0) * 131 + (style.charCodeAt(style.length - 1) || 0));
  ctx.fillStyle = '#f6f6f6';
  ctx.fillRect(0, 0, S, S);
  const blob = (x, y, rx, ry, rot, color) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      ctx.save(); ctx.translate(x + ox, y + oy); ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  };
  if (style === 'uniform') {
    // Soft woodland-style camo blotches that pick up the uniform colour.
    const cols = ['#dedede', '#cfcfcf', '#e8e8e8', '#c4c4c4', '#d6d6d6'];
    for (let i = 0; i < 18; i++) blob(rnd() * S, rnd() * S, 11 + rnd() * 18, 6 + rnd() * 10, rnd() * Math.PI, cols[i % cols.length]);
    ctx.globalAlpha = 0.1; ctx.strokeStyle = '#8f8f8f'; ctx.lineWidth = 1;
    for (let y = 1; y < S; y += 4) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
    for (let x = 1; x < S; x += 4) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); }
    ctx.globalAlpha = 1;
  } else if (style === 'vest') {
    // MOLLE webbing rows and stitching.
    ctx.fillStyle = '#d2d2d2';
    for (let y = 6; y < S; y += 16) ctx.fillRect(0, y, S, 4);
    ctx.strokeStyle = 'rgba(120,120,120,0.35)'; ctx.lineWidth = 1;
    for (let y = 6; y < S; y += 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.moveTo(0, y + 4); ctx.lineTo(S, y + 4); ctx.stroke(); }
    for (let x = 8; x < S; x += 16) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); }
    for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(90,90,90,${0.04 + rnd() * 0.06})`; ctx.fillRect(rnd() * S, rnd() * S, 1, 1); }
  } else if (style === 'pants') {
    // Ripstop grid.
    ctx.strokeStyle = 'rgba(145,145,145,0.32)'; ctx.lineWidth = 1;
    for (let p = 0; p < S; p += 8) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
    }
    for (let i = 0; i < 600; i++) { ctx.fillStyle = `rgba(110,110,110,${0.05 + rnd() * 0.07})`; ctx.fillRect(rnd() * S, rnd() * S, 2, 1); }
  } else if (style === 'hood') {
    // Knit fabric ribs.
    ctx.strokeStyle = 'rgba(135,135,135,0.33)'; ctx.lineWidth = 1.5;
    for (let i = -S; i < S * 2; i += 7) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + S * 0.6, S); ctx.stroke(); }
    for (let i = 0; i < 700; i++) { ctx.fillStyle = `rgba(95,95,95,${0.04 + rnd() * 0.07})`; ctx.fillRect(rnd() * S, rnd() * S, 1, 1); }
  } else if (style === 'mask') {
    ctx.strokeStyle = 'rgba(140,140,140,0.3)'; ctx.lineWidth = 2;
    for (let x = 2; x < S; x += 9) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); }
  } else if (style === 'armor') {
    // Brushed metal streaks and light wear.
    for (let i = 0; i < 160; i++) {
      const y = rnd() * S, x = rnd() * S, len = 10 + rnd() * 34;
      ctx.strokeStyle = rnd() > 0.5 ? 'rgba(120,120,120,0.18)' : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + (rnd() - 0.5) * 2); ctx.stroke();
    }
    for (let i = 0; i < 40; i++) blob(rnd() * S, rnd() * S, 2 + rnd() * 5, 1 + rnd() * 3, rnd() * Math.PI, 'rgba(115,115,115,0.12)');
  } else if (style === 'gun') {
    for (let i = 0; i < 140; i++) {
      const y = rnd() * S, x = rnd() * S, len = 12 + rnd() * 40;
      ctx.strokeStyle = rnd() > 0.45 ? 'rgba(110,110,110,0.16)' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
    }
  } else if (style === 'boots' || style === 'gloves') {
    // Pebbled leather / grip texture.
    for (let i = 0; i < 1500; i++) {
      const g = 140 + Math.floor(rnd() * 90);
      ctx.fillStyle = `rgba(${g},${g},${g},0.22)`;
      ctx.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    ctx.strokeStyle = 'rgba(130,130,130,0.28)'; ctx.lineWidth = 1;
    for (let y = 12; y < S; y += 24) { ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
    ctx.setLineDash([]);
  } else if (style === 'skin') {
    for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(140,120,105,${0.03 + rnd() * 0.06})`; ctx.fillRect(rnd() * S, rnd() * S, 1, 1); }
  }
  const t = toTexture(c);
  if (t) {
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    const rep = style === 'uniform' ? 2 : style === 'vest' || style === 'pants' || style === 'hood' ? 1.6 : 1.2;
    t.repeat.set(rep, rep);
  }
  return (TEX[key] = t);
}
function roughTexture(style) {
  const key = `rough|${style}`;
  if (TEX[key] !== undefined) return TEX[key];
  const S = 64;
  const c = makeCanvas(S, S);
  if (!c) return (TEX[key] = null);
  const ctx = c.getContext('2d');
  const rnd = seededRand(style === 'metal' ? 90210 : 4177);
  ctx.fillStyle = style === 'metal' ? '#c8c8c8' : '#dadada';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) {
    const v = style === 'metal' ? 150 + Math.floor(rnd() * 85) : 190 + Math.floor(rnd() * 55);
    ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
    ctx.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  if (style === 'fabric') {
    ctx.strokeStyle = 'rgba(120,120,120,0.25)'; ctx.lineWidth = 1;
    for (let y = 0; y < S; y += 4) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
  } else {
    ctx.strokeStyle = 'rgba(110,110,110,0.22)'; ctx.lineWidth = 0.8;
    for (let i = 0; i < 40; i++) { const y = rnd() * S; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
  }
  const t = toLinearTexture(c);
  if (t) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); }
  return (TEX[key] = t);
}
const MATERIAL_SURFACE = {
  uniform: ['uniform', 'fabric'], pants: ['pants', 'fabric'], vest: ['vest', 'fabric'],
  armor: ['armor', 'metal'], hood: ['hood', 'fabric'], mask: ['mask', 'fabric'],
  skin: ['skin', null], boots: ['boots', 'fabric'], gloves: ['gloves', 'fabric'],
  gun: ['gun', 'metal'], gunAccent: ['gun', 'metal'], accent: ['vest', 'fabric'],
  toolGrip: ['boots', 'fabric'], toolSteel: ['armor', 'metal'],
};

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

// Mask / face textures drawn on planes just in front of the head. `skin` lets open-face masks match the head tint.
function maskTexture(style, skin = '#c99a78') {
  const key = `mask|${style}|${skin}`;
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
    ctx.fillStyle = skin;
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
    ctx.fillStyle = skin;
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

// CC0 Poly Haven PBR sets for character gear (grayscale diffuse is tinted by the outfit colour).
const CHARACTER_PBR = {
  uniform: { spec: { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, rx: 2.4, ry: 2.4, opts: { normalScale: 0.42, roughness: 1.0 } },
  pants: { spec: { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, rx: 2.6, ry: 2.6, opts: { normalScale: 0.46, roughness: 1.0 } },
  vest: { spec: { diff: 'leather_gray', nor: 'leather', rough: 'leather' }, rx: 2.2, ry: 2.2, opts: { normalScale: 0.62, roughness: 1.0 } },
  armor: { spec: { diff: 'metal_gray', nor: 'metal', rough: 'metal' }, rx: 2.0, ry: 2.0, opts: { normalScale: 0.55, roughness: 0.9, metalness: 0.55 } },
  boots: { spec: { diff: 'leather_gray', nor: 'leather', rough: 'leather' }, rx: 3.0, ry: 3.0, opts: { normalScale: 0.9, roughness: 1.0 } },
  gloves: { spec: { diff: 'leather_gray', nor: 'leather', rough: 'leather' }, rx: 3.0, ry: 3.0, opts: { normalScale: 0.8, roughness: 1.0 } },
  gun: { spec: { diff: 'metal_gray', nor: 'metal', rough: 'metal' }, rx: 2.4, ry: 2.4, opts: { normalScale: 0.45, roughness: 0.85, metalness: 0.72 } },
  gunAccent: { spec: { diff: 'metal_gray', nor: 'metal', rough: 'metal' }, rx: 2.4, ry: 2.4, opts: { normalScale: 0.4, roughness: 0.8, metalness: 0.45 } },
  accent: { spec: { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, rx: 3.0, ry: 3.0, opts: { normalScale: 0.5, roughness: 1.0 } },
  hood: { spec: { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, rx: 2.4, ry: 2.4, opts: { normalScale: 0.7, roughness: 1.0 } },
  mask: { spec: { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, rx: 3.0, ry: 3.0, opts: { normalScale: 0.6, roughness: 1.0 } },
};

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
    this.tacticalBlend = 0;
    this.mantleBlend = 0;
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
    const params = { roughness: 0.62, metalness: 0.08, ...extra };
    const surf = MATERIAL_SURFACE[key];
    if (surf) {
      if (!params.map) { const t = patternTexture(surf[0]); if (t) params.map = t; }
      if (!params.roughnessMap && surf[1]) { const r = roughTexture(surf[1]); if (r) params.roughnessMap = r; }
    }
    const m = new THREE.MeshStandardMaterial({ color, ...params });
    this.mats[key] = m;
    this.flashMats.push({ m, baseE: m.emissive.clone(), baseI: m.emissiveIntensity });
    // CC0 Poly Haven cloth, leather and metal maps replace the flat procedural look when loaded.
    const pbr = CHARACTER_PBR[key];
    if (pbr) {
      // Mild tint lift keeps the outfit colour readable without washing out PBR contrast.
      const tint = new THREE.Color(color).multiplyScalar(1.06).getHex();
      applyPBR(m, pbr.spec, pbr.rx, pbr.ry, { ...pbr.opts, color: tint });
    }
    return m;
  }

  _buildMaterials() {
    const boss = this.isBoss, player = this.isPlayer, ally = this.isAlly;
    const v = this.variant % 4;
    this.mats = {};
    const skinTones = [0xdba57d, 0xb97e58, 0xefc3a0, 0x8a5a3c];

    if (player) {
      // Three-value royal blue / navy / charcoal blocking with sparse orange accents.
      this._mat('uniform', 0x2b62d9, { roughness: 0.62, metalness: 0.06 });
      this._mat('pants', 0x172b52, { roughness: 0.7, metalness: 0.04 });
      this._mat('vest', 0x14223c, { roughness: 0.58, metalness: 0.1 });
      this._mat('armor', 0x3b5a8c, { roughness: 0.42, metalness: 0.32 });
      this._mat('skin', skinTones[0], { roughness: 0.72, metalness: 0.0 });
      this._mat('boots', 0x181c26, { roughness: 0.8, metalness: 0.05 });
      this._mat('gloves', 0x1c2432, { roughness: 0.7, metalness: 0.04 });
      this._mat('gun', 0x2b3445, { roughness: 0.38, metalness: 0.55 });
      this._mat('gunAccent', 0xff9f1c, { roughness: 0.45, metalness: 0.25 });
      this._mat('accent', 0xff9f1c, { roughness: 0.5, metalness: 0.15 });
      this._mat('glow', 0xffd27a, { emissive: 0xff9a1f, emissiveIntensity: 0.95, roughness: 0.35, metalness: 0.0 });
      this.accentHex = 0xff9f1c; this.glowHex = 0xff9a1f;
    } else if (ally) {
      this._mat('uniform', 0x2b63cf, { roughness: 0.62, metalness: 0.06 });
      this._mat('pants', 0x1a315f, { roughness: 0.7, metalness: 0.04 });
      this._mat('vest', 0x16273f, { roughness: 0.58, metalness: 0.1 });
      this._mat('armor', 0x36527f, { roughness: 0.42, metalness: 0.32 });
      this._mat('skin', skinTones[v % skinTones.length], { roughness: 0.72, metalness: 0.0 });
      this._mat('boots', 0x1a1e28, { roughness: 0.8, metalness: 0.05 });
      this._mat('gloves', 0x202838, { roughness: 0.7, metalness: 0.05 });
      this._mat('gun', 0x2a3344, { roughness: 0.38, metalness: 0.55 });
      this._mat('gunAccent', 0x2fe6ff, { roughness: 0.45, metalness: 0.25 });
      this._mat('accent', 0x2fe6ff, { roughness: 0.5, metalness: 0.15 });
      this._mat('glow', 0xaef7ff, { emissive: 0x2fe6ff, emissiveIntensity: 0.95, roughness: 0.35, metalness: 0.0 });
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
      this._mat('glow', 0xffc0b0, { emissive: 0xff2a1a, emissiveIntensity: 0.95, roughness: 0.35, metalness: 0.0 });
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
      this._mat('glow', 0xffc2b5, { emissive: 0xff2a1c, emissiveIntensity: 0.95, roughness: 0.35, metalness: 0.0 });
      this.accentHex = 0xff2a1e; this.glowHex = 0xff2a1c;
    }
  }

  // ---- build orchestrator ----
  _build() {
    const boss = this.isBoss, srt = this.isSrt, player = this.isPlayer, ally = this.isAlly;
    const m = this.mats;
    this.group = new THREE.Group();
    this.group.name = `char-${this.kind}-${this.variant}`;
    this.rig = new THREE.Group();
    this.rig.scale.setScalar(this.scale);
    this.group.add(this.rig);

    const v = this.variant % 4;
    // Athletic heroic build for SRT; each suspect variant gets a different body silhouette.
    const susBulk = [0.97, 1.08, 0.92, 1.03][v];
    const bulkArm = boss ? 1.42 : player ? 1.0 : ally ? [1.0, 0.96, 1.04, 0.98][v] : susBulk;
    const bulkLeg = boss ? 1.38 : player ? 1.0 : ally ? [1.0, 0.96, 1.04, 0.98][v] : 1 + (susBulk - 1) * 0.9;
    const torsoW = boss ? 0.60 : srt ? 0.42 : 0.42 + (susBulk - 1) * 0.14;
    const torsoD = boss ? 0.34 : srt ? 0.245 : 0.23 + (susBulk - 1) * 0.1;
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

    const shoulderHalf = torsoW / 2 + 0.028 * bulkArm;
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
    const { bulkLeg } = this._dims;
    const boss = this.isBoss, srt = this.isSrt, player = this.isPlayer;
    this.legs = [-1, 1].map((side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.115 * bulkLeg, 0, 0);
      this.hips.add(hip);
      // Hip joint, sculpted thigh and fabric cargo pocket.
      add(hip, sphereGeo(0.098 * bulkLeg, 12, 8), m.pants, 0, -0.005, 0).scale.set(1.0, 0.86, 0.96);
      const thigh = add(hip, capsuleGeo(0.098 * bulkLeg, 0.28, 12), m.pants, 0, -0.22, 0);
      thigh.scale.set(1.0, 1.0, 0.95);
      soft(hip, 0.075, 0.135, 0.115, m.vest, side * 0.07 * bulkLeg, -0.25, 0.015, 0.02);
      soft(hip, 0.08, 0.028, 0.12, m.vest, side * 0.07 * bulkLeg, -0.18, 0.015, 0.012);
      // Outer thigh armor plate + retention straps on uniforms and the boss.
      if (srt || boss) {
        soft(hip, 0.05, 0.2, 0.14, m.armor, side * 0.095 * bulkLeg, -0.23, 0.0, 0.018);
        soft(hip, 0.055, 0.03, 0.145, m.accent, side * 0.095 * bulkLeg, -0.15, 0.0, 0.012);
        add(hip, torusGeo(0.089 * bulkLeg, 0.012, 5, 14), m.vest, 0, -0.17, 0).rotation.x = Math.PI / 2;
        add(hip, torusGeo(0.084 * bulkLeg, 0.011, 5, 14), m.vest, 0, -0.31, 0).rotation.x = Math.PI / 2;
      }
      // Point officer gets a drop-leg holster and sidearm on the right thigh.
      if (srt && side === 1) {
        soft(hip, 0.072, 0.18, 0.12, m.vest, 0.112, -0.24, 0.022, 0.02);
        soft(hip, 0.076, 0.032, 0.125, m.armor, 0.112, -0.155, 0.022, 0.012);
        soft(hip, 0.036, 0.08, 0.05, m.gun, 0.132, -0.145, 0.022, 0.012).rotation.z = -0.24;
        soft(hip, 0.032, 0.042, 0.065, m.gunAccent, 0.134, -0.185, 0.022, 0.01);
        add(hip, torusGeo(0.09 * bulkLeg, 0.012, 5, 14), m.vest, 0, -0.16, 0).rotation.x = Math.PI / 2;
        add(hip, torusGeo(0.086 * bulkLeg, 0.012, 5, 14), m.vest, 0, -0.29, 0).rotation.x = Math.PI / 2;
      }
      if (player) soft(hip, 0.03, 0.1, 0.07, m.accent, -side * 0.09 * bulkLeg, -0.21, 0.03, 0.012);
      if (boss) soft(hip, 0.2 * bulkLeg, 0.3, 0.085, m.armor, 0, -0.22, -0.115, 0.026);
      if (srt) soft(hip, 0.19 * bulkLeg, 0.028, 0.19, m.accent, 0, -0.16, 0, 0.012);
      add(hip, sphereGeo(0.088 * bulkLeg, 12, 8), m.pants, 0, -0.44, 0);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);
      const shin = add(knee, capsuleGeo(0.082 * bulkLeg, 0.24, 12), m.pants, 0, -0.2, 0);
      shin.scale.set(1.0, 1.0, 0.96);
      // Articulated knee pad with upper and lower straps.
      const kp = add(knee, sphereGeo(0.088 * bulkLeg, 12, 8), boss || srt ? m.armor : m.accent, 0, -0.045, -0.076);
      kp.scale.set(1.05, 1.14, 0.58);
      add(knee, torusGeo(0.08 * bulkLeg, 0.011, 5, 14), m.vest, 0, -0.06, 0.005).rotation.x = Math.PI / 2;
      add(knee, torusGeo(0.074 * bulkLeg, 0.01, 5, 14), m.vest, 0, -0.3, 0).rotation.x = Math.PI / 2;
      if (boss) {
        soft(knee, 0.14, 0.22, 0.065, m.armor, 0, -0.2, -0.075, 0.02);
        add(knee, boxGeo(0.03, 0.16, 0.024), m.glow, side * 0.072 * bulkLeg, -0.2, -0.062);
      } else if (srt) {
        soft(knee, 0.112, 0.17, 0.042, m.armor, 0, -0.2, -0.076, 0.018);
        soft(knee, 0.086, 0.026, 0.048, m.accent, 0, -0.142, -0.08, 0.01);
      } else {
        soft(knee, 0.105, 0.14, 0.036, m.vest, 0, -0.2, -0.072, 0.016);
        soft(knee, 0.08, 0.022, 0.042, m.accent, 0, -0.16, -0.076, 0.009);
      }
      // Rounded combat boot: padded collar, tongue, laces, toe cap and lugged sole.
      add(knee, cylGeo(0.086 * bulkLeg, 0.096 * bulkLeg, 0.105, 12), m.boots, 0, -0.335, 0.0).scale.set(1, 1, 1.08);
      add(knee, torusGeo(0.085 * bulkLeg, 0.015, 5, 14), m.armor, 0, -0.288, 0.0).rotation.x = Math.PI / 2;
      soft(knee, 0.09 * bulkLeg, 0.1, 0.035, m.vest, 0, -0.345, -0.083, 0.014);
      soft(knee, 0.148 * bulkLeg, 0.09, 0.255, m.boots, 0, -0.425, -0.05, 0.03);
      const toe = add(knee, sphereGeo(0.08 * bulkLeg, 12, 8), m.boots, 0, -0.425, -0.175);
      toe.scale.set(1.02, 0.72, 1.2);
      soft(knee, 0.132 * bulkLeg, 0.032, 0.1, m.armor, 0, -0.405, -0.178, 0.013);
      soft(knee, 0.166 * bulkLeg, 0.045, 0.3, m.armor, 0, -0.482, -0.05, 0.018);
      for (const z of [-0.18, -0.1, -0.02, 0.06]) soft(knee, 0.152 * bulkLeg, 0.022, 0.036, m.boots, 0, -0.51, z, 0.007);
      for (let i = 0; i < 3; i++) add(knee, boxGeo(0.075 * bulkLeg, 0.011, 0.012), m.accent, 0, -0.37 - i * 0.027, -0.118 - i * 0.019);
      add(knee, boxGeo(0.014, 0.03, 0.17), m.accent, side * 0.084 * bulkLeg, -0.42, -0.04);
      return { hip, knee, side, thigh, shin };
    });
  }

  _buildTorso(m) {
    const { torsoW, torsoD, chestY } = this._dims;
    const boss = this.isBoss, srt = this.isSrt, player = this.isPlayer;
    const v = this.variant % 4;

    // pelvis + belt + sculpted abdomen + tapered chest mass
    soft(this.spine, torsoW * 0.8, 0.2, torsoD * 0.9, m.pants, 0, 0.05, 0, 0.035);
    soft(this.spine, torsoW * 0.87, 0.075, torsoD + 0.035, m.vest, 0, 0.148, 0, 0.026);
    soft(this.spine, 0.085, 0.07, 0.045, srt ? m.accent : m.armor, 0, 0.148, -torsoD / 2 - 0.025, 0.014);
    for (const sx of [-1, 1]) soft(this.spine, 0.028, 0.085, torsoD + 0.045, m.armor, sx * torsoW * 0.28, 0.148, 0, 0.01);
    // rounded hip pouches with flaps
    soft(this.spine, 0.09, 0.11, 0.1, m.vest, -torsoW * 0.36, 0.125, 0.05, 0.022);
    soft(this.spine, 0.09, 0.11, 0.1, m.vest, torsoW * 0.36, 0.125, 0.05, 0.022);
    soft(this.spine, 0.09, 0.028, 0.105, m.accent, -torsoW * 0.36, 0.172, 0.05, 0.011);
    soft(this.spine, 0.09, 0.028, 0.105, m.accent, torsoW * 0.36, 0.172, 0.05, 0.011);
    for (const sx of [-1, 1]) soft(this.spine, 0.018, 0.08, 0.012, m.armor, sx * torsoW * 0.36, 0.13, -0.004, 0.005);
    // torso under-suit: waist taper, ribcage and chest volume
    add(this.spine, cylGeo(torsoW * 0.45, torsoW * 0.365, 0.26, 12), m.uniform, 0, 0.27, 0).scale.set(1.0, 1.0, 0.58);
    add(this.spine, sphereGeo(torsoW * 0.53, 14, 9), m.uniform, 0, 0.45, 0).scale.set(1.0, 0.52, 0.64);
    soft(this.spine, torsoW * 0.96, 0.34, torsoD * 0.96, m.uniform, 0, chestY, 0, 0.045);
    // trapezius slopes, collar ring and sternum seam
    for (const sx of [-1, 1]) {
      add(this.spine, sphereGeo(0.1, 10, 7), m.uniform, sx * torsoW * 0.34, 0.635, 0.01).scale.set(1.1, 0.62, 1.0);
      soft(this.spine, 0.11, 0.035, torsoD * 0.8, m.armor, sx * torsoW * 0.34, 0.672, 0, 0.014);
    }
    add(this.spine, cylGeo(0.052, 0.057, 0.06, 12), m.vest, 0, 0.655, 0).scale.set(1.25, 1, 0.95);
    add(this.spine, cylGeo(0.06, 0.06, 0.02, 12), m.accent, 0, 0.68, 0).scale.set(1.25, 1, 0.95);
    add(this.spine, torusGeo(0.064, 0.018, 6, 14), m.vest, 0, 0.642, 0).rotation.x = Math.PI / 2;
    add(this.spine, boxGeo(0.014, 0.24, 0.012), m.vest, 0, chestY, -torsoD / 2 - 0.004);

    if (boss) {
      // Layered heavy plate: chest slab, collar plates, abdomen lames and glowing core.
      soft(this.spine, torsoW + 0.07, 0.44, torsoD + 0.09, m.vest, 0, chestY, 0, 0.04);
      soft(this.spine, 0.46, 0.19, 0.08, m.armor, 0, 0.55, -torsoD / 2 - 0.075, 0.028);
      soft(this.spine, 0.38, 0.11, 0.068, m.armor, 0, 0.425, -torsoD / 2 - 0.074, 0.022);
      soft(this.spine, 0.3, 0.035, 0.078, m.accent, 0, 0.49, -torsoD / 2 - 0.084, 0.014);
      soft(this.spine, 0.11, 0.055, 0.034, m.glow, 0, 0.49, -torsoD / 2 - 0.118, 0.012);
      for (const sx of [-1, 1]) {
        soft(this.spine, 0.16, 0.12, 0.085, m.armor, sx * 0.2, 0.625, -torsoD / 2 - 0.055, 0.024);
        soft(this.spine, 0.11, 0.03, 0.03, m.accent, sx * 0.2, 0.665, -torsoD / 2 - 0.095, 0.01);
        add(this.spine, cylGeo(0.02, 0.02, 0.2, 8), m.gun, sx * 0.16, 0.34, -torsoD / 2 - 0.11).rotation.z = sx * 0.35;
      }
      soft(this.spine, 0.42, 0.18, 0.07, m.armor, 0, 0.38, torsoD / 2 + 0.06, 0.026);
      // power pack with rounded housing, cooling fins and vent strips
      soft(this.spine, 0.38, 0.36, 0.17, m.vest, 0, 0.5, torsoD / 2 + 0.135, 0.04);
      soft(this.spine, 0.42, 0.05, 0.18, m.armor, 0, 0.69, torsoD / 2 + 0.135, 0.02);
      soft(this.spine, 0.42, 0.05, 0.18, m.armor, 0, 0.31, torsoD / 2 + 0.135, 0.02);
      soft(this.spine, 0.035, 0.26, 0.032, m.glow, -0.13, 0.5, torsoD / 2 + 0.222, 0.01);
      soft(this.spine, 0.035, 0.26, 0.032, m.glow, 0.13, 0.5, torsoD / 2 + 0.222, 0.01);
      soft(this.spine, 0.2, 0.16, 0.045, m.armor, 0, 0.42, torsoD / 2 + 0.225, 0.018);
      for (let i = 0; i < 4; i++) add(this.spine, boxGeo(0.2, 0.012, 0.02), m.armor, 0, 0.58 + i * 0.024, torsoD / 2 + 0.236);
      add(this.spine, cylGeo(0.03, 0.03, 0.18, 8), m.armor, -0.12, 0.78, torsoD / 2 + 0.165);
      add(this.spine, cylGeo(0.03, 0.03, 0.18, 8), m.armor, 0.12, 0.78, torsoD / 2 + 0.165);
      // rounded gorget + tassets
      soft(this.spine, torsoW + 0.14, 0.1, torsoD + 0.14, m.armor, 0, 0.66, 0, 0.03);
      soft(this.spine, 0.3, 0.032, 0.045, m.accent, 0, 0.66, -torsoD / 2 - 0.085, 0.012);
      soft(this.spine, 0.23, 0.2, 0.065, m.armor, -0.2, 0.0, -torsoD / 2 - 0.035, 0.024);
      soft(this.spine, 0.23, 0.2, 0.065, m.armor, 0.2, 0.0, -torsoD / 2 - 0.035, 0.024);
      soft(this.spine, 0.2, 0.2, 0.065, m.armor, -0.2, 0.0, torsoD / 2 + 0.03, 0.022);
      soft(this.spine, 0.2, 0.2, 0.065, m.armor, 0.2, 0.0, torsoD / 2 + 0.03, 0.022);
      soft(this.spine, 0.23, 0.025, 0.07, m.accent, -0.2, 0.082, -torsoD / 2 - 0.042, 0.01);
      soft(this.spine, 0.23, 0.025, 0.07, m.accent, 0.2, 0.082, -torsoD / 2 - 0.042, 0.01);
      const pB = patchTexture('warden', true);
      if (pB) {
        this._mat('patchB', 0xffffff, { map: pB, roughness: 0.6, metalness: 0.0, emissive: 0xffffff, emissiveMap: pB, emissiveIntensity: 0.3 });
        const p = add(this.spine, planeGeo(0.18, 0.09), m.patchB, 0, 0.42, torsoD / 2 + 0.24);
        p.castShadow = false; p.receiveShadow = false;
      }
    } else if (srt) {
      const carrierD = 0.055;
      // Padded plate carrier front and back with rounded edges.
      soft(this.spine, torsoW * 0.94, 0.38, carrierD, m.vest, 0, chestY, -torsoD / 2 - carrierD / 2 + 0.005, 0.026);
      soft(this.spine, torsoW * 0.86, 0.34, carrierD, m.vest, 0, chestY + 0.01, torsoD / 2 + carrierD / 2 - 0.005, 0.024);
      soft(this.spine, torsoW * 0.72, 0.26, 0.035, m.armor, 0, chestY + 0.02, -torsoD / 2 - carrierD - 0.012, 0.022);
      soft(this.spine, torsoW * 0.5, 0.035, 0.024, m.accent, 0, chestY + 0.13, -torsoD / 2 - carrierD - 0.034, 0.01);
      // Side plate wings and MOLLE webbing rows across the chest.
      for (const sx of [-1, 1]) {
        const wing = soft(this.spine, 0.095, 0.24, 0.034, m.armor, sx * torsoW * 0.31, chestY + 0.01, -torsoD / 2 - carrierD - 0.01, 0.02);
        wing.rotation.z = sx * -0.07;
        for (let r = 0; r < 3; r++) soft(this.spine, torsoW * 0.66, 0.014, 0.016, m.armor, 0, 0.535 + r * 0.034, -torsoD / 2 - carrierD - 0.032, 0.005);
      }
      // Padded shoulder straps with rounded pads and accent tabs.
      for (const sx of [-1, 1]) {
        soft(this.spine, 0.078, 0.07, torsoD + 0.075, m.vest, sx * torsoW * 0.3, 0.64, 0, 0.024);
        soft(this.spine, 0.084, 0.028, 0.034, m.accent, sx * torsoW * 0.3, 0.64, -torsoD / 2 - 0.05, 0.012);
        soft(this.spine, 0.055, 0.3, 0.028, m.armor, sx * torsoW * 0.24, chestY + 0.02, -torsoD / 2 - carrierD - 0.036, 0.012);
        soft(this.spine, 0.058, 0.04, 0.034, m.vest, sx * torsoW * 0.24, chestY - 0.055, -torsoD / 2 - carrierD - 0.04, 0.012);
      }
      // Three rounded magazine pouches with flaps and pull tabs.
      for (const px of [-0.125, 0, 0.125]) {
        soft(this.spine, 0.095, 0.125, 0.07, m.vest, px, 0.305, -torsoD / 2 - carrierD - 0.03, 0.022);
        soft(this.spine, 0.098, 0.032, 0.076, m.armor, px, 0.362, -torsoD / 2 - carrierD - 0.031, 0.012);
        soft(this.spine, 0.022, 0.04, 0.018, m.accent, px, 0.33, -torsoD / 2 - carrierD - 0.07, 0.006);
      }
      // Admin pouch, chest radio and flashlight on the opposite strap.
      soft(this.spine, 0.115, 0.085, 0.04, m.armor, 0.02, 0.585, -torsoD / 2 - carrierD - 0.04, 0.018);
      soft(this.spine, 0.105, 0.026, 0.044, m.accent, 0.02, 0.618, -torsoD / 2 - carrierD - 0.042, 0.01);
      soft(this.spine, 0.06, 0.105, 0.05, m.vest, -torsoW * 0.3, 0.58, -torsoD / 2 - carrierD - 0.042, 0.016);
      add(this.spine, cylGeo(0.012, 0.012, 0.12, 6), m.armor, -torsoW * 0.3 - 0.022, 0.685, -torsoD / 2 - carrierD - 0.04);
      soft(this.spine, 0.024, 0.024, 0.016, m.glow, -torsoW * 0.3, 0.6, -torsoD / 2 - carrierD - 0.07, 0.006);
      add(this.spine, cylGeo(0.018, 0.018, 0.085, 10), m.armor, torsoW * 0.24, 0.545, -torsoD / 2 - carrierD - 0.06).rotation.z = 0.12;
      add(this.spine, cylGeo(0.02, 0.02, 0.012, 10), m.glow, torsoW * 0.24, 0.59, -torsoD / 2 - carrierD - 0.06);
      add(this.spine, torusGeo(0.028, 0.008, 5, 12), m.vest, -torsoW * 0.24, 0.495, -torsoD / 2 - carrierD - 0.05).rotation.x = 0.2;
      // Hydration pack with rounded housing, top handle, tube and side pouches.
      soft(this.spine, torsoW * 0.66, 0.28, 0.145, m.vest, 0, 0.46, torsoD / 2 + 0.092, 0.04);
      soft(this.spine, torsoW * 0.5, 0.06, 0.15, m.armor, 0, 0.575, torsoD / 2 + 0.092, 0.022);
      soft(this.spine, torsoW * 0.66, 0.032, 0.15, m.accent, 0, 0.52, torsoD / 2 + 0.094, 0.014);
      add(this.spine, torusGeo(0.045, 0.014, 5, 12, Math.PI), m.vest, 0, 0.61, torsoD / 2 + 0.11);
      add(this.spine, cylGeo(0.012, 0.012, 0.26, 6), m.armor, torsoW * 0.26, 0.72, torsoD / 2 + 0.115);
      add(this.spine, cylGeo(0.012, 0.012, 0.14, 6), m.armor, torsoW * 0.17, 0.555, torsoD / 2 + 0.185).rotation.z = 1.05;
      soft(this.spine, 0.042, 0.042, 0.032, m.glow, -torsoW * 0.2, 0.585, torsoD / 2 + 0.172, 0.012);
      for (const sx of [-1, 1]) {
        soft(this.spine, 0.082, 0.14, 0.095, m.vest, sx * torsoW * 0.4, 0.44, torsoD / 2 + 0.088, 0.024);
        soft(this.spine, 0.086, 0.028, 0.1, m.accent, sx * torsoW * 0.4, 0.502, torsoD / 2 + 0.09, 0.012);
        soft(this.spine, 0.02, 0.1, 0.014, m.armor, sx * torsoW * 0.4, 0.435, torsoD / 2 + 0.14, 0.006);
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
      soft(this.spine, torsoW * 0.9, 0.34, carrierD, m.vest, 0, chestY, -torsoD / 2 - carrierD / 2 + 0.005, 0.028);
      soft(this.spine, torsoW * 0.82, 0.3, carrierD, m.vest, 0, chestY + 0.01, torsoD / 2 + carrierD / 2 - 0.005, 0.026);
      soft(this.spine, torsoW * 0.86, 0.038, 0.024, m.accent, 0, 0.59, -torsoD / 2 - carrierD - 0.014, 0.01);
      const zip = soft(this.spine, 0.05, 0.38, 0.02, m.accent, 0.075, 0.45, -torsoD / 2 - carrierD - 0.012, 0.008);
      zip.rotation.z = -0.42;
      // Raised collar, hoodie drawstrings and metal aglets.
      add(this.spine, torusGeo(0.07, 0.024, 6, 14), m.vest, 0, 0.655, 0.0).rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) {
        add(this.spine, cylGeo(0.006, 0.006, 0.17, 5), m.accent, sx * 0.038, 0.56, -torsoD / 2 - carrierD - 0.047).rotation.z = sx * 0.08;
        add(this.spine, sphereGeo(0.011, 6, 5), m.armor, sx * 0.045, 0.475, -torsoD / 2 - carrierD - 0.047);
      }
      for (const px of [-0.1, 0.1]) {
        soft(this.spine, 0.095, 0.11, 0.065, m.vest, px, 0.31, -torsoD / 2 - carrierD - 0.026, 0.022);
        soft(this.spine, 0.09, 0.028, 0.07, m.accent, px, 0.362, -torsoD / 2 - carrierD - 0.028, 0.012);
        soft(this.spine, 0.02, 0.04, 0.016, m.armor, px, 0.332, -torsoD / 2 - carrierD - 0.064, 0.006);
      }
      soft(this.spine, 0.055, 0.13, 0.022, m.armor, -0.13, 0.52, -torsoD / 2 - carrierD - 0.04, 0.008);
      soft(this.spine, 0.035, 0.035, 0.018, m.glow, 0.005, 0.612, -torsoD / 2 - carrierD - 0.042, 0.008);
      if (v === 0) {
        // Hoodie back panel with rounded folds and a team stripe for rear readability.
        soft(this.spine, 0.23, 0.19, 0.05, m.vest, 0, 0.48, torsoD / 2 + 0.04, 0.022);
        soft(this.spine, 0.22, 0.032, 0.056, m.accent, 0, 0.555, torsoD / 2 + 0.043, 0.012);
        soft(this.spine, 0.07, 0.13, 0.026, m.accent, 0, 0.47, torsoD / 2 + 0.072, 0.01);
        add(this.spine, torusGeo(0.05, 0.022, 5, 12), m.hood, 0, 0.6, torsoD / 2 + 0.045).rotation.x = 0.25;
      }
      if (v === 1) {
        // Compact waist pack with twin straps and buckle.
        soft(this.spine, 0.26, 0.13, 0.095, m.vest, 0, 0.19, torsoD / 2 + 0.058, 0.026);
        soft(this.spine, 0.26, 0.028, 0.102, m.accent, 0, 0.242, torsoD / 2 + 0.06, 0.012);
        soft(this.spine, 0.05, 0.04, 0.022, m.armor, 0, 0.2, torsoD / 2 + 0.108, 0.008);
        for (const sx of [-1, 1]) soft(this.spine, 0.025, 0.16, 0.02, m.vest, sx * 0.09, 0.27, torsoD / 2 + 0.105, 0.006);
      }
      if (v === 2 || v === 3) {
        // Rounded field pack, compression straps and rolled blanket.
        soft(this.spine, 0.27, 0.25, 0.125, m.vest, 0, 0.46, torsoD / 2 + 0.082, 0.034);
        soft(this.spine, 0.27, 0.034, 0.13, m.accent, 0, 0.55, torsoD / 2 + 0.084, 0.014);
        soft(this.spine, 0.2, 0.09, 0.045, m.vest, 0, 0.4, torsoD / 2 + 0.145, 0.018);
        soft(this.spine, 0.018, 0.22, 0.016, m.armor, -0.08, 0.46, torsoD / 2 + 0.145, 0.006);
        soft(this.spine, 0.018, 0.22, 0.016, m.armor, 0.08, 0.46, torsoD / 2 + 0.145, 0.006);
        const roll = add(this.spine, cylGeo(0.06, 0.06, 0.29, 10), m.hood, 0, 0.62, torsoD / 2 + 0.078);
        roll.rotation.z = Math.PI / 2;
        add(this.spine, cylGeo(0.064, 0.064, 0.032, 10), m.accent, -0.105, 0.62, torsoD / 2 + 0.078).rotation.z = Math.PI / 2;
        add(this.spine, cylGeo(0.064, 0.064, 0.032, 10), m.accent, 0.105, 0.62, torsoD / 2 + 0.078).rotation.z = Math.PI / 2;
      }
    }
  }

  _buildSrtHead(m, player) {
    const h = this.headGroup;
    const v = this.variant % 4;
    // Neck, short gaiter and sculpted head base. The face stays open like a hero character.
    add(h, cylGeo(0.06, 0.072, 0.1, 10), m.vest, 0, -0.08, 0);
    this.headMesh = add(h, sphereGeo(0.14, 16, 12), m.skin, 0, 0.03, 0);
    this.headMesh.scale.set(0.94, 1.08, 1.0);
    // Short neck gaiter sits under the jaw; slim chin straps and ears keep the face readable.
    add(h, cylGeo(0.075, 0.088, 0.085, 12), m.vest, 0, -0.097, 0);
    add(h, torusGeo(0.074, 0.02, 6, 14), m.vest, 0, -0.054, 0).rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) {
      soft(h, 0.016, 0.14, 0.024, m.vest, sx * 0.126, -0.02, -0.026, 0.007).rotation.z = sx * 0.12;
      const ear = add(h, sphereGeo(0.036, 8, 6), m.skin, sx * 0.134, 0.022, 0.012);
      ear.scale.set(0.48, 1.0, 0.72);
    }
    // Rounded helmet shell raised above the brow. The rim sits high so the whole open face reads clearly.
    const dome = add(h, domeGeo(0.176, 16, 8, Math.PI * 0.48), m.armor, 0, 0.128, 0.008);
    dome.scale.set(1.0, 0.86, 1.05);
    add(h, torusGeo(0.168, 0.018, 6, 20), m.vest, 0, 0.13, 0.008).rotation.x = Math.PI / 2;
    const rim = add(h, cylGeo(0.176, 0.18, 0.03, 16), m.vest, 0, 0.136, 0.008);
    rim.scale.set(1.0, 1.0, 1.04);
    soft(h, 0.235, 0.026, 0.085, m.armor, 0, 0.15, -0.142, 0.013);
    const ridge = soft(h, 0.075, 0.04, 0.26, m.armor, 0, 0.275, 0.012, 0.02);
    ridge.rotation.x = -0.05;
    soft(h, 0.03, 0.016, 0.23, m.accent, 0, 0.298, 0.012, 0.007);
    for (const sx of [-1, 1]) {
      soft(h, 0.028, 0.028, 0.17, m.vest, sx * 0.148, 0.195, 0.012, 0.013).rotation.z = sx * 0.3;
      soft(h, 0.038, 0.07, 0.18, m.armor, sx * 0.162, 0.115, 0.022, 0.018);
      soft(h, 0.026, 0.026, 0.2, m.armor, sx * 0.17, 0.132, 0.022, 0.011);
      soft(h, 0.024, 0.055, 0.065, m.vest, sx * 0.138, 0.152, 0.135, 0.011);
    }
    // Rear shell cover, counterweight pouch and marker light.
    soft(h, 0.215, 0.115, 0.06, m.armor, 0, 0.095, 0.15, 0.026);
    soft(h, 0.13, 0.085, 0.05, m.vest, 0, 0.105, 0.188, 0.02);
    soft(h, 0.075, 0.038, 0.036, m.glow, 0, 0.132, 0.19, 0.012);
    soft(h, 0.195, 0.06, 0.045, m.vest, 0, -0.06, 0.146, 0.02);
    soft(h, 0.105, 0.022, 0.048, m.accent, 0, -0.035, 0.151, 0.009);
    // Open heroic face: stubble jaw, nose, lips, eyelids, eye whites, irises, pupils and brows.
    this._mat('eyeWhite', 0xf3ede4, { roughness: 0.26, metalness: 0.0 });
    this._mat('iris', player ? 0x4f86bd : 0x5c8394, { roughness: 0.2, metalness: 0.05 });
    this._mat('pupil', 0x07090c, { roughness: 0.15, metalness: 0.0 });
    const browHex = player ? 0x4a3626 : (v === 0 ? 0x3a2a1e : v === 1 ? 0x241f1e : v === 2 ? 0x6e4a2c : 0x1d1a1c);
    this._mat('brow', browHex, { roughness: 0.85, metalness: 0.0 });
    this._mat('lip', new THREE.Color(m.skin.color).multiplyScalar(0.78).lerp(new THREE.Color(0xb06a5c), 0.32).getHex(), { roughness: 0.58, metalness: 0.0 });
    this._mat('stubble', new THREE.Color(m.skin.color).multiplyScalar(0.74).getHex(), { roughness: 0.9, metalness: 0.0 });
    const jaw = add(h, sphereGeo(0.07, 12, 8), m.stubble, 0, -0.078, -0.086);
    jaw.scale.set(1.18, 0.62, 0.58);
    soft(h, 0.025, 0.055, 0.028, m.skin, 0, 0.015, -0.135, 0.01);
    add(h, sphereGeo(0.017, 10, 7), m.skin, 0, -0.016, -0.144).scale.set(0.96, 0.8, 0.9);
    soft(h, 0.062, 0.013, 0.022, m.lip, 0, -0.065, -0.136, 0.005);
    soft(h, 0.052, 0.016, 0.024, m.lip, 0, -0.081, -0.134, 0.007);
    add(h, boxGeo(0.05, 0.004, 0.012), m.brow, 0, -0.073, -0.137);
    add(h, sphereGeo(0.036, 8, 6), m.skin, 0, -0.11, -0.108).scale.set(1.05, 0.7, 0.72);
    for (const sx of [-1, 1]) {
      add(h, sphereGeo(0.034, 8, 6), m.skin, sx * 0.07, -0.02, -0.104).scale.set(0.95, 0.8, 0.72);
      add(h, sphereGeo(0.021, 10, 7), m.eyeWhite, sx * 0.048, 0.042, -0.127).scale.set(1.08, 0.56, 0.44);
      add(h, sphereGeo(0.0102, 10, 7), m.iris, sx * 0.047, 0.041, -0.1365).scale.set(1, 1, 0.42);
      add(h, sphereGeo(0.0054, 8, 6), m.pupil, sx * 0.047, 0.041, -0.1395).scale.set(1, 1, 0.4);
      // Upper eyelid and a single natural brow line (no double brow slab).
      soft(h, 0.041, 0.008, 0.016, m.skin, sx * 0.048, 0.056, -0.131, 0.004);
      const brow = soft(h, 0.042, 0.0085, 0.012, m.brow, sx * 0.049, 0.073, -0.130, 0.003);
      brow.rotation.z = sx * -0.11; brow.rotation.y = sx * 0.16;
    }
    // Brim NVG mount, side headlamp, headset band, ear cups and a short jaw-side boom mic.
    soft(h, 0.075, 0.06, 0.048, m.vest, 0, 0.205, -0.155, 0.018);
    soft(h, 0.048, 0.036, 0.036, m.armor, 0, 0.192, -0.185, 0.013);
    // Side headlamp: dark housing with a small warm lens instead of a big glowing block.
    soft(h, 0.034, 0.03, 0.032, m.armor, 0.108, 0.188, -0.12, 0.01);
    soft(h, 0.022, 0.019, 0.024, m.glow, 0.11, 0.188, -0.131, 0.007);
    add(h, torusGeo(0.162, 0.014, 5, 20, Math.PI), m.vest, 0, 0.045, 0.018);
    for (const sx of [-1, 1]) {
      add(h, cylGeo(0.054, 0.054, 0.048, 12), m.vest, sx * 0.158, 0.02, 0.012).rotation.z = Math.PI / 2;
      add(h, cylGeo(0.06, 0.06, 0.014, 12), m.accent, sx * 0.184, 0.02, 0.012).rotation.z = Math.PI / 2;
      add(h, cylGeo(0.034, 0.034, 0.016, 10), m.armor, sx * 0.192, 0.02, 0.012).rotation.z = Math.PI / 2;
    }
    // Boom mic hugs the left jaw line instead of crossing the eyes.
    add(h, cylGeo(0.007, 0.007, 0.11, 6), m.vest, -0.158, -0.036, -0.075).rotation.set(0.55, 0, -0.45);
    add(h, sphereGeo(0.015, 7, 5), m.vest, -0.128, -0.082, -0.128);
    // Rear helmet retention bungee and side velcro patches.
    add(h, torusGeo(0.025, 0.008, 5, 10), m.accent, 0.105, 0.14, 0.142);
    soft(h, 0.05, 0.045, 0.02, m.vest, 0.1, 0.19, -0.1, 0.008);
  }

  _buildBossHead(m) {
    const h = this.headGroup;
    // Thick armored neck with collar ring.
    add(h, cylGeo(0.078, 0.09, 0.105, 12), m.vest, 0, -0.08, 0);
    add(h, torusGeo(0.08, 0.022, 6, 16), m.armor, 0, -0.055, 0).rotation.x = Math.PI / 2;
    this.headMesh = add(h, sphereGeo(0.15, 14, 9), m.skin, 0, 0.03, 0);
    // Layered skull helmet: under-shell, top crest, brow ridge and side plates.
    add(h, sphereGeo(0.188, 16, 10), m.armor, 0, 0.055, 0.0).scale.set(0.96, 1.0, 0.98);
    soft(h, 0.27, 0.06, 0.33, m.vest, 0, 0.195, 0.01, 0.026);
    soft(h, 0.085, 0.04, 0.29, m.accent, 0, 0.232, 0.01, 0.016);
    soft(h, 0.22, 0.06, 0.06, m.armor, 0, 0.135, -0.142, 0.02);
    soft(h, 0.32, 0.115, 0.09, m.armor, 0, -0.035, -0.142, 0.03);
    soft(h, 0.27, 0.105, 0.07, m.vest, 0, -0.052, -0.166, 0.028);
    soft(h, 0.11, 0.085, 0.04, m.armor, 0, -0.045, -0.205, 0.018);
    // Twin respirator canisters with glow cores.
    for (const sx of [-1, 1]) {
      add(h, cylGeo(0.034, 0.042, 0.075, 12), m.gun, sx * 0.088, -0.072, -0.195);
      add(h, cylGeo(0.036, 0.036, 0.018, 12), m.armor, sx * 0.088, -0.072, -0.238);
      add(h, cylGeo(0.02, 0.02, 0.014, 10), m.glow, sx * 0.088, -0.072, -0.25);
      soft(h, 0.012, 0.09, 0.02, m.glow, sx * 0.135, 0.04, -0.135, 0.006).rotation.z = sx * 0.12;
      soft(h, 0.045, 0.13, 0.07, m.vest, sx * 0.145, 0.055, -0.142, 0.02);
      soft(h, 0.025, 0.05, 0.045, m.armor, sx * 0.165, 0.145, -0.085, 0.012);
    }
    // Main glowing visor slit, upper brow light bar and cheek vents.
    this.visor = soft(h, 0.25, 0.055, 0.04, m.glow, 0, 0.065, -0.17, 0.014);
    soft(h, 0.275, 0.026, 0.045, m.accent, 0, 0.103, -0.165, 0.012);
    soft(h, 0.18, 0.02, 0.036, m.vest, 0, 0.03, -0.165, 0.009);
    // Rear skull plate, cooling stacks and armored hoses.
    soft(h, 0.25, 0.16, 0.08, m.armor, 0, 0.08, 0.13, 0.03);
    soft(h, 0.16, 0.09, 0.05, m.vest, 0, 0.03, 0.185, 0.022);
    for (const i of [-1, 0, 1]) soft(h, 0.024, 0.11, 0.03, m.glow, i * 0.055, 0.11, 0.176, 0.008);
    for (const sx of [-1, 1]) {
      add(h, cylGeo(0.02, 0.02, 0.26, 8), m.gun, sx * 0.092, 0.0, 0.17).rotation.x = 0.5;
      add(h, torusGeo(0.036, 0.012, 5, 12), m.accent, sx * 0.13, 0.12, -0.12).rotation.y = Math.PI / 2;
    }
    // Heavy helmet crest fins.
    for (const sx of [-1, 1]) {
      const fin = soft(h, 0.045, 0.14, 0.2, m.armor, sx * 0.13, 0.22, 0.02, 0.022);
      fin.rotation.z = sx * -0.32;
    }
  }

  _buildSuspectHead(m, v) {
    const h = this.headGroup;
    add(h, cylGeo(0.06, 0.072, 0.095, 10), m.skin, 0, -0.08, 0);
    add(h, torusGeo(0.064, 0.022, 6, 14), m.hood, 0, -0.062, 0).rotation.x = Math.PI / 2;
    this.headMesh = add(h, sphereGeo(0.14, 14, 10), m.skin, 0, 0.03, 0);
    this.headMesh.scale.set(0.96, 1.08, 1.0);
    for (const sx of [-1, 1]) add(h, sphereGeo(0.032, 8, 6), m.skin, sx * 0.132, 0.03, 0.0).scale.set(0.55, 1.0, 0.8);
    if (v === 0) {
      const hood = add(h, sphereGeo(0.185, 14, 9), m.hood, 0, 0.045, 0.03);
      hood.scale.set(1.04, 1.06, 1.08);
      add(h, sphereGeo(0.128, 12, 8), m.hood, 0, -0.04, 0.085).scale.set(1.02, 1.05, 0.86);
      soft(h, 0.225, 0.042, 0.05, m.hood, 0, 0.16, -0.16, 0.018);
      soft(h, 0.04, 0.25, 0.05, m.hood, -0.108, 0.02, -0.16, 0.018);
      soft(h, 0.04, 0.25, 0.05, m.hood, 0.108, 0.02, -0.16, 0.018);
      soft(h, 0.2, 0.034, 0.046, m.accent, 0, 0.142, -0.125, 0.012);
      // Hood drawstrings with metal tips.
      for (const sx of [-1, 1]) {
        // Keep the drawstrings below the skull mask plane so they do not cross the face.
        add(h, cylGeo(0.006, 0.006, 0.17, 5), m.accent, sx * 0.045, -0.158, -0.163).rotation.z = sx * 0.1;
        add(h, sphereGeo(0.011, 6, 5), m.armor, sx * 0.054, -0.243, -0.163);
      }
      const mt = maskTexture('skull');
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.8, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.07 });
        const face = add(h, planeGeo(0.165, 0.19), m.maskFace, 0, 0.025, -0.173);
        face.rotation.y = Math.PI; face.castShadow = false; face.receiveShadow = false;
      }
      add(h, boxGeo(0.02, 0.02, 0.012), m.glow, -0.045, 0.065, -0.178);
      add(h, boxGeo(0.02, 0.02, 0.012), m.glow, 0.045, 0.065, -0.178);
    } else if (v === 1) {
      add(h, sphereGeo(0.152, 14, 9), m.mask, 0, 0.035, 0);
      const cap = add(h, domeGeo(0.166, 14, 7, Math.PI * 0.44), m.accent, 0, 0.08, 0.005);
      cap.scale.set(1.0, 0.86, 1.02);
      add(h, torusGeo(0.158, 0.022, 6, 18), m.accent, 0, 0.115, 0.005).rotation.x = Math.PI / 2;
      soft(h, 0.23, 0.028, 0.11, m.accent, 0, 0.122, -0.14, 0.012);
      soft(h, 0.04, 0.03, 0.24, m.vest, 0, 0.168, 0.005, 0.012);
      for (const sx of [-1, 1]) {
        soft(h, 0.034, 0.1, 0.075, m.accent, sx * 0.136, 0.045, 0.0, 0.015);
        soft(h, 0.022, 0.05, 0.024, m.accent, sx * 0.15, -0.012, 0.0, 0.009);
      }
      const mt = maskTexture('balaclava', '#' + m.skin.color.getHexString());
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.85, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.06 });
        const face = add(h, planeGeo(0.15, 0.15), m.maskFace, 0, 0.0, -0.150);
        face.rotation.y = Math.PI; face.castShadow = false; face.receiveShadow = false;
      }
    } else if (v === 2) {
      const hood = add(h, sphereGeo(0.186, 14, 9), m.hood, 0, 0.045, 0.035);
      hood.scale.set(1.03, 1.08, 1.08);
      add(h, sphereGeo(0.128, 12, 8), m.hood, 0, -0.03, 0.085).scale.set(1.02, 1.12, 0.86);
      soft(h, 0.225, 0.042, 0.05, m.hood, 0, 0.16, -0.16, 0.018);
      soft(h, 0.04, 0.26, 0.05, m.hood, -0.108, 0.015, -0.16, 0.018);
      soft(h, 0.04, 0.26, 0.05, m.hood, 0.108, 0.015, -0.16, 0.018);
      soft(h, 0.2, 0.032, 0.046, m.accent, 0, 0.145, -0.125, 0.012);
      add(h, torusGeo(0.07, 0.022, 6, 14), m.hood, 0, 0.185, 0.07).rotation.x = 1.1;
      const mt = maskTexture('ghost');
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.8, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.09 });
        const face = add(h, planeGeo(0.165, 0.21), m.maskFace, 0, 0.01, -0.173);
        face.rotation.y = Math.PI; face.castShadow = false; face.receiveShadow = false;
      }
      add(h, boxGeo(0.035, 0.24, 0.03), m.hood, -0.085, 0.0, -0.162);
      add(h, boxGeo(0.035, 0.2, 0.03), m.hood, 0.09, 0.02, -0.162);
      add(h, boxGeo(0.018, 0.018, 0.012), m.glow, -0.04, 0.065, -0.178);
      add(h, boxGeo(0.018, 0.018, 0.012), m.glow, 0.04, 0.065, -0.178);
    } else {
      const cap = add(h, domeGeo(0.162, 14, 7, Math.PI * 0.44), m.accent, 0, 0.08, 0.02);
      cap.scale.set(1.05, 0.84, 1.12);
      soft(h, 0.225, 0.028, 0.115, m.accent, 0, 0.108, -0.137, 0.012);
      soft(h, 0.16, 0.04, 0.04, m.vest, 0, 0.125, -0.16, 0.012);
      soft(h, 0.05, 0.055, 0.07, m.hood, 0, 0.155, 0.0, 0.016);
      // Hair below the cap and bandana knot tails at the rear.
      add(h, sphereGeo(0.145, 12, 8), m.hood, 0, 0.005, 0.035).scale.set(1.0, 0.74, 0.98);
      for (const sx of [-1, 1]) {
        soft(h, 0.024, 0.055, 0.07, m.hood, sx * 0.125, 0.01, 0.02, 0.009);
        soft(h, 0.036, 0.025, 0.04, m.armor, sx * 0.128, 0.03, 0.0, 0.008);
      }
      const mt = maskTexture('bandana', '#' + m.skin.color.getHexString());
      if (mt) {
        this._mat('maskFace', 0xffffff, { map: mt, roughness: 0.8, metalness: 0.0, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.06 });
        const face = add(h, planeGeo(0.19, 0.2), m.maskFace, 0, -0.005, -0.146);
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
      // Deltoid volume.
      add(shoulder, sphereGeo(0.09 * bulkArm, 12, 8), m.uniform, 0, 0.0, 0).scale.set(1.04, 0.96, 1.06);
      if (srt) {
        // Layered rounded shoulder pad with trim and side strap.
        soft(shoulder, 0.112, 0.058, 0.156, m.armor, side * 0.016, 0.058, 0, 0.026);
        soft(shoulder, 0.12, 0.024, 0.166, m.accent, side * 0.018, 0.094, 0, 0.011);
        soft(shoulder, 0.03, 0.044, 0.136, m.vest, side * 0.062, 0.05, 0, 0.012);
        if (side === -1) {
          // Shoulder radio, speaker grille, status light and antenna.
          soft(shoulder, 0.08, 0.115, 0.06, m.vest, -0.02, 0.03, 0.088, 0.02);
          soft(shoulder, 0.05, 0.028, 0.024, m.glow, -0.02, 0.06, 0.122, 0.008);
          for (let i = 0; i < 3; i++) add(shoulder, boxGeo(0.045, 0.008, 0.012), m.armor, -0.02, 0.01 + i * 0.014, 0.12);
          add(shoulder, cylGeo(0.008, 0.008, 0.17, 6), m.armor, -0.05, 0.15, 0.098);
          add(shoulder, sphereGeo(0.011, 6, 5), m.accent, -0.05, 0.24, 0.098);
        }
        if (player && side === 1) soft(shoulder, 0.075, 0.055, 0.02, m.armor, 0.015, 0.04, -0.088, 0.012);
      } else if (boss) {
        // Massive layered pauldron with glowing vent.
        soft(shoulder, 0.2, 0.12, 0.25, m.armor, side * 0.045, 0.075, 0, 0.04);
        soft(shoulder, 0.22, 0.05, 0.27, m.vest, side * 0.045, 0.152, 0, 0.022);
        soft(shoulder, 0.16, 0.035, 0.22, m.accent, side * 0.045, 0.188, 0, 0.014);
        soft(shoulder, 0.035, 0.14, 0.05, m.glow, side * 0.125, 0.07, -0.06, 0.012);
        for (const z of [-0.08, 0, 0.08]) soft(shoulder, 0.13, 0.025, 0.035, m.vest, side * 0.06, 0.12, z, 0.01);
      } else if ((v === 1 && side === 1) || (v === 2 && side === -1)) {
        soft(shoulder, 0.13, 0.055, 0.17, m.armor, side * 0.02, 0.05, 0, 0.026);
        soft(shoulder, 0.13, 0.026, 0.175, m.accent, side * 0.022, 0.085, 0, 0.012);
      }
      // Upper arm sleeve, rolled cuff and elbow joint.
      const upper = add(shoulder, capsuleGeo(0.067 * bulkArm, 0.2, 12), m.uniform, 0, -0.15, 0);
      upper.scale.set(1.0, 1.0, 1.04);
      if (srt) {
        add(shoulder, torusGeo(0.072 * bulkArm, 0.014, 6, 14), m.accent, 0, -0.185, 0).rotation.x = Math.PI / 2;
        soft(shoulder, 0.05, 0.09, 0.13, m.vest, side * 0.06, -0.16, 0.0, 0.014);
      } else if (!boss && (v === 0 || v === 3)) {
        add(shoulder, torusGeo(0.07 * bulkArm, 0.015, 6, 14), m.accent, 0, -0.2, 0).rotation.x = Math.PI / 2;
      }
      add(shoulder, sphereGeo(0.075 * bulkArm, 10, 7), m.uniform, 0, -0.3, 0);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.3, 0);
      shoulder.add(elbow);
      const fore = add(elbow, capsuleGeo(0.058 * bulkArm, 0.16, 12), m.uniform, 0, -0.14, 0);
      fore.scale.set(1.0, 1.0, 1.05);
      if (boss) {
        soft(elbow, 0.145, 0.22, 0.07, m.armor, 0, -0.13, -0.075, 0.026);
        soft(elbow, 0.15, 0.032, 0.075, m.accent, 0, -0.1, -0.08, 0.012);
        soft(elbow, 0.03, 0.15, 0.04, m.glow, side * 0.062, -0.13, -0.055, 0.012);
      } else if (srt) {
        // Hard elbow cap with retention strap and forearm guard.
        const cap = add(elbow, sphereGeo(0.072, 10, 8), m.armor, 0, -0.03, 0.025);
        cap.scale.set(1.0, 0.86, 0.92);
        add(elbow, torusGeo(0.062 * bulkArm, 0.012, 5, 14), m.vest, 0, -0.075, 0).rotation.x = Math.PI / 2;
        soft(elbow, 0.105, 0.15, 0.045, m.armor, 0, -0.17, -0.058, 0.018);
        soft(elbow, 0.11, 0.025, 0.05, m.accent, 0, -0.115, -0.062, 0.01);
        add(elbow, torusGeo(0.06 * bulkArm, 0.011, 5, 14), m.vest, 0, -0.23, 0).rotation.x = Math.PI / 2;
      } else {
        add(elbow, torusGeo(0.06 * bulkArm, 0.011, 5, 14), m.vest, 0, -0.2, 0).rotation.x = Math.PI / 2;
        if (v === 2) soft(elbow, 0.1, 0.11, 0.035, m.vest, 0, -0.16, -0.055, 0.014);
      }
      // Glove cuff, larger stylized hand, armored knuckles, fingers and thumb.
      add(elbow, cylGeo(0.06 * bulkArm, 0.065 * bulkArm, 0.062, 12), m.gloves, 0, -0.248, 0);
      add(elbow, torusGeo(0.062 * bulkArm, 0.013, 5, 14), srt ? m.accent : m.vest, 0, -0.25, 0).rotation.x = Math.PI / 2;
      add(elbow, sphereGeo(0.074 * bulkArm, 12, 8), m.gloves, 0, -0.302, 0).scale.set(0.94, 1.06, 1.0);
      if (srt) {
        soft(elbow, 0.088, 0.04, 0.082, m.armor, 0, -0.31, -0.056, 0.015);
        soft(elbow, 0.04, 0.016, 0.03, m.accent, 0, -0.31, -0.102, 0.007);
      }
      for (let f = 0; f < 3; f++) soft(elbow, 0.032, 0.056, 0.03, m.gloves, (f - 1) * 0.032, -0.332, -0.062, 0.012);
      soft(elbow, 0.036, 0.064, 0.038, m.gloves, side * -0.052 * bulkArm, -0.298, -0.032, 0.013).rotation.z = side * 0.35;
      if (player && side === 1) {
        // Wrist computer on the support forearm.
        soft(elbow, 0.058, 0.045, 0.03, m.vest, 0, -0.215, -0.064, 0.012);
        soft(elbow, 0.038, 0.022, 0.018, m.glow, 0, -0.215, -0.084, 0.007);
      }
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
      const minD = Math.min(w, h, d);
      const geo = minD >= 0.035 ? rboxGeo(w, h, d, Math.min(0.012, minD * 0.22), 1) : boxGeo(w, h, d);
      const mesh = add(g, geo, mat, x, y, z);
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
      bx(0.035, 0.03, 0.2, m.gunAccent, 0.045, 0.01, -0.25);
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
    this.weaponPivot.visible = true;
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
    this.tacticalBlend = 0;
    this.mantleBlend = 0;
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
    const tactical = !!state.tactical;
    const mantle = clamp(state.mantle || 0, 0, 1);
    const harvesting = state.harvesting !== undefined ? !!state.harvesting : this.toolKind === 'pickaxe';

    // smooth blends
    const k = Math.min(1, dt * 9);
    this.aimBlend += ((aiming ? 1 : 0) - this.aimBlend) * k;
    this.reloadBlend += ((state.reloading ? 1 : 0) - this.reloadBlend) * Math.min(1, dt * 11);
    this.crouchBlend += (crouch - this.crouchBlend) * Math.min(1, dt * 11);
    this.stunnedBlend += (stunned - this.stunnedBlend) * Math.min(1, dt * 8);
    this.sprintBlend += (((sprinting && !dead && !aiming && crouch < 0.2) ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 8);
    this.tacticalBlend += (((tactical && !dead && !aiming && crouch < 0.2) ? 1 : 0) - this.tacticalBlend) * Math.min(1, dt * 8);
    this.mantleBlend += (mantle - this.mantleBlend) * Math.min(1, dt * 16);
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
      this.weaponPivot.visible = true;
      if (this.toolGroup) this.toolGroup.visible = false;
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
    this.spine.rotation.x = 0.03 + 0.05 * this.aimBlend + 0.09 * this.crouchBlend + 0.12 * this.sprintBlend + 0.1 * this.tacticalBlend - 0.24 * flinchK - 0.34 * this.stunnedBlend + 0.015 * sw2 * this.moveBlend;
    this.spine.rotation.z = -lean * 0.22 + 0.03 * sw * this.moveBlend - 0.2 * this.stunnedBlend * Math.sin(this.time * 4.3 + this.variant);
    this.spine.rotation.y = sw * 0.055 * this.moveBlend * (1 - 0.5 * this.aimBlend) + (1 - this.aimBlend) * Math.sin(this.time * 0.5 + this.variant * 2.1) * 0.045 * (1 - this.moveBlend);

    // ---- Head ----
    const idleLook = (1 - this.aimBlend) * (1 - this.moveBlend) * Math.sin(this.time * 0.55 + this.variant * 2.1) * 0.16;
    this.headGroup.rotation.y = idleLook - this.spine.rotation.y * 0.6;
    this.headGroup.rotation.x = clamp(pitch * 0.45, -0.32, 0.32) - flinchK * 0.2 - 0.12 * this.stunnedBlend + 0.06 * this.crouchBlend - 0.08 * this.sprintBlend - 0.05 * this.tacticalBlend;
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
    const idleX = 0.17 + 0.04 * this.sprintBlend + 0.05 * this.tacticalBlend;
    const idleY = 0.24 - 0.05 * this.sprintBlend - 0.05 * this.tacticalBlend + bobW + swayW;
    const idleZ = -0.18 + 0.04 * this.sprintBlend + 0.05 * this.tacticalBlend;
    const aimX = 0.105, aimY = 0.445 + bobW * 0.4, aimZ = -0.34;
    this.weaponPivot.position.set(
      lerp(idleX, aimX, ab) + rb * 0.02,
      lerp(idleY, aimY, ab) + rb * 0.02,
      lerp(idleZ, aimZ, ab) + rb * 0.05
    );
    this.weaponPivot.rotation.set(
      lerp(-0.32 - 0.12 * this.sprintBlend - 0.16 * this.tacticalBlend, pitch, ab) + rb * 0.28 - 0.18 * this.stunnedBlend + 0.45 * hb,
      lerp(0.32, 0, ab) + rb * 0.12,
      lerp(0.1, 0, ab) + rb * 0.55
    );
    this.weaponPivot.position.y -= 0.14 * hb;
    // Mantle pose: reach up, tuck the legs and pull the body over the ledge.
    const mb = this.mantleBlend;
    if (mb > 0.001) {
      legL.hip.rotation.x = lerp(legL.hip.rotation.x, 1.05, mb);
      legR.hip.rotation.x = lerp(legR.hip.rotation.x, 0.55, mb);
      legL.knee.rotation.x = lerp(legL.knee.rotation.x, -1.45, mb);
      legR.knee.rotation.x = lerp(legR.knee.rotation.x, -0.95, mb);
      this.spine.rotation.x += 0.36 * mb;
      this.armL.shoulder.rotation.x = lerp(this.armL.shoulder.rotation.x, 2.25, mb);
      this.armL.shoulder.rotation.z = lerp(this.armL.shoulder.rotation.z, -0.18, mb);
      this.armL.elbow.rotation.x = lerp(this.armL.elbow.rotation.x, 0.25, mb);
      this.armR.shoulder.rotation.x = lerp(this.armR.shoulder.rotation.x, 2.05, mb);
      this.armR.elbow.rotation.x = lerp(this.armR.elbow.rotation.x, 0.35, mb);
      this.weaponPivot.rotation.x += 0.5 * mb;
      this.weaponPivot.position.y -= 0.1 * mb;
    }
    // Hide the firearm while the pickaxe is out so the two never show together.
    this.weaponPivot.visible = hb < 0.35;
    if (this.toolGroup) this.toolGroup.visible = this.toolKind === 'pickaxe' && hb >= 0.05;
    this.aimPitch = pitch;
  }
}

const _flashCol = new THREE.Color(1.0, 0.3, 0.22);

