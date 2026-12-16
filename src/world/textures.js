// Procedural textures, signs and decals. Everything is generated at runtime.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';

const C = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
};
const SANS = "'Barlow Condensed', 'Arial Narrow', Impact, sans-serif";
const MONO = "'IBM Plex Mono', 'Courier New', monospace";

function noise(ctx, w, h, rng, amount = 14, mono = true) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 2 * amount;
    if (mono) { d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    else { d[i] += (rng() - 0.5) * amount * 2; d[i + 1] += (rng() - 0.5) * amount * 2; d[i + 2] += (rng() - 0.5) * amount * 2; }
  }
  ctx.putImageData(img, 0, 0);
}
function blotch(ctx, w, h, rng, col, count, rMin, rMax, aMin = 0.08, aMax = 0.25) {
  for (let i = 0; i < count; i++) {
    const x = rng() * w, y = rng() * h, r = rMin + rng() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = aMin + rng() * (aMax - aMin);
    g.addColorStop(0, col.replace('ALPHA', a.toFixed(3)));
    g.addColorStop(1, col.replace('ALPHA', '0'));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function cracks(ctx, w, h, rng, count, color = 'rgba(0,0,0,0.55)', maxLen = 70) {
  ctx.strokeStyle = color;
  for (let i = 0; i < count; i++) {
    let x = rng() * w, y = rng() * h;
    ctx.lineWidth = 0.6 + rng() * 1.3;
    ctx.beginPath(); ctx.moveTo(x, y);
    let a = rng() * Math.PI * 2;
    const segs = 4 + Math.floor(rng() * 8);
    for (let s = 0; s < segs; s++) {
      a += (rng() - 0.5) * 1.3;
      const len = (maxLen / segs) * (0.5 + rng());
      x += Math.cos(a) * len; y += Math.sin(a) * len;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
function scratches(ctx, w, h, rng, count, color = 'rgba(220,225,230,0.12)') {
  ctx.strokeStyle = color;
  for (let i = 0; i < count; i++) {
    ctx.lineWidth = 0.5 + rng() * 1.0;
    const x = rng() * w, y = rng() * h, a = rng() * Math.PI * 2, l = 8 + rng() * 42;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
}
function drips(ctx, w, h, rng, count, color = 'rgba(10,12,10,0.22)') {
  for (let i = 0; i < count; i++) {
    const x = rng() * w, y0 = rng() * h * 0.5, len = 30 + rng() * h * 0.6, ww = 2 + rng() * 9;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y0, ww, len);
  }
}

// ---------------------------------------------------------------------------
// Surface texture factories
// ---------------------------------------------------------------------------
function texAsphalt() {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(101);
  ctx.fillStyle = '#1d2024'; ctx.fillRect(0, 0, s, s);
  blotch(ctx, s, s, rng, 'rgba(8,10,13,ALPHA)', 26, 30, 130, 0.15, 0.4);
  blotch(ctx, s, s, rng, 'rgba(75,82,90,ALPHA)', 18, 20, 90, 0.05, 0.16);
  // aggregate stones
  for (let i = 0; i < 5200; i++) {
    const g = 70 + rng() * 80;
    ctx.fillStyle = `rgba(${g},${g + 4},${g + 8},${0.1 + rng() * 0.28})`;
    const r = 0.5 + rng() * 1.7;
    ctx.beginPath(); ctx.arc(rng() * s, rng() * s, r, 0, 7); ctx.fill();
  }
  // tar patches
  ctx.fillStyle = 'rgba(8,9,11,0.35)';
  ctx.fillRect(40 + rng() * 60, 290 + rng() * 40, 170, 46);
  cracks(ctx, s, s, rng, 14, 'rgba(3,4,5,0.7)', 130);
  cracks(ctx, s, s, rng, 8, 'rgba(75,85,95,0.14)', 80);
  noise(ctx, s, s, rng, 13);
  return c;
}
function texConcrete(base = [82, 86, 88], seed = 2) {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, s, s);
  blotch(ctx, s, s, rng, 'rgba(18,20,18,ALPHA)', 22, 30, 150, 0.1, 0.34);
  blotch(ctx, s, s, rng, 'rgba(150,148,136,ALPHA)', 12, 20, 100, 0.04, 0.12);
  drips(ctx, s, s, rng, 14);
  cracks(ctx, s, s, rng, 7, 'rgba(12,12,12,0.55)', 120);
  // form seams
  ctx.strokeStyle = 'rgba(15,16,16,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 256); ctx.lineTo(s, 256); ctx.moveTo(256, 0); ctx.lineTo(256, s); ctx.stroke();
  scratches(ctx, s, s, rng, 26);
  noise(ctx, s, s, rng, 11);
  return c;
}
function texPlaster(seed = 4) {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.fillStyle = '#696c62'; ctx.fillRect(0, 0, s, s);
  blotch(ctx, s, s, rng, 'rgba(120,110,82,ALPHA)', 16, 40, 150, 0.08, 0.3);
  blotch(ctx, s, s, rng, 'rgba(30,34,28,ALPHA)', 20, 20, 120, 0.1, 0.32);
  // peeling patches
  for (let i = 0; i < 10; i++) {
    const x = rng() * s, y = rng() * s, rx = 8 + rng() * 28, ry = 6 + rng() * 22;
    ctx.fillStyle = 'rgba(64,62,56,0.7)';
    ctx.beginPath();
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2, rr = 0.6 + rng() * 0.5;
      const px = x + Math.cos(ang) * rx * rr, py = y + Math.sin(ang) * ry * rr;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(180,178,165,0.3)'; ctx.lineWidth = 1; ctx.stroke();
  }
  drips(ctx, s, s, rng, 16, 'rgba(30,28,20,0.26)');
  cracks(ctx, s, s, rng, 5, 'rgba(30,28,24,0.5)', 90);
  noise(ctx, s, s, rng, 10);
  return c;
}
function texBrick() {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(7);
  ctx.fillStyle = '#252422'; ctx.fillRect(0, 0, s, s);
  const rows = 16, bh = s / rows, bw = s / 8;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw * 0.5;
    for (let i = -1; i < 9; i++) {
      const x = i * bw + off + 2, y = r * bh + 2, w = bw - 4, h = bh - 4;
      const hue = 8 + rng() * 14, sat = 26 + rng() * 22, lum = 21 + rng() * 13;
      ctx.fillStyle = `hsl(${hue},${sat}%,${lum}%)`;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = `rgba(255,200,160,${0.04 + rng() * 0.06})`;
      ctx.fillRect(x, y, w, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect(x, y + h - 2, w, 2);
      if (rng() < 0.35) {
        ctx.fillStyle = `rgba(12,10,8,${0.15 + rng() * 0.2})`;
        ctx.fillRect(x + rng() * w * 0.4, y + rng() * h * 0.4, w * (0.2 + rng() * 0.5), h * (0.2 + rng() * 0.5));
      }
    }
  }
  blotch(ctx, s, s, rng, 'rgba(6,7,6,ALPHA)', 16, 40, 150, 0.14, 0.38);
  blotch(ctx, s, s, rng, 'rgba(95,110,80,ALPHA)', 8, 20, 70, 0.06, 0.16);
  noise(ctx, s, s, rng, 12);
  return c;
}
function texBrickBump() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d');
  ctx.fillStyle = '#202020'; ctx.fillRect(0, 0, s, s);
  const rows = 16, bh = s / rows, bw = s / 8;
  ctx.fillStyle = '#d8d8d8';
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw * 0.5;
    for (let i = -1; i < 9; i++) ctx.fillRect(i * bw + off + 1, r * bh + 1, bw - 2, bh - 2);
  }
  return c;
}
function texTiles(name) {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(name === 'lobby' ? 11 : 13);
  const lobby = name === 'lobby';
  const n = lobby ? 4 : 8;
  const cell = s / n;
  ctx.fillStyle = lobby ? '#2a2b28' : '#1f2a29'; ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = rng();
    const base = lobby ? [128 + v * 20, 126 + v * 18, 116 + v * 15] : [108 + v * 22, 128 + v * 22, 124 + v * 20];
    ctx.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`;
    ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, cell - 6);
    // bevel highlight
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(x * cell + 3, y * cell + cell - 5, cell - 6, 2);
    if (rng() < 0.16) {
      ctx.strokeStyle = 'rgba(20,20,18,0.5)'; ctx.lineWidth = 1;
      let px = x * cell + rng() * cell, py = y * cell + 3;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let k = 0; k < 4; k++) { px += (rng() - 0.5) * 30; py += cell / 5; ctx.lineTo(px, py); }
      ctx.stroke();
    }
  }
  blotch(ctx, s, s, rng, 'rgba(25,22,15,ALPHA)', 20, 30, 140, 0.1, 0.32);
  blotch(ctx, s, s, rng, 'rgba(60,20,12,ALPHA)', lobby ? 3 : 6, 10, 50, 0.12, 0.3);
  // scuff marks
  for (let i = 0; i < 22; i++) {
    ctx.strokeStyle = `rgba(15,15,15,${0.08 + rng() * 0.15})`; ctx.lineWidth = 1 + rng() * 3;
    const x = rng() * s, y = rng() * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 80, y + (rng() - 0.5) * 30); ctx.stroke();
  }
  noise(ctx, s, s, rng, 8);
  return c;
}
function texTileBump(n = 4) {
  const s = 256, c = C(s, s), ctx = c.getContext('2d');
  ctx.fillStyle = '#181818'; ctx.fillRect(0, 0, s, s);
  const cell = s / n;
  ctx.fillStyle = '#d4d4d4';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
  return c;
}
function texCeiling() {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(17);
  ctx.fillStyle = '#25241f'; ctx.fillRect(0, 0, s, s);
  const n = 4, cell = s / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = rng() * 14;
    ctx.fillStyle = `rgb(${128 + v | 0},${126 + v | 0},${113 + v | 0})`;
    ctx.fillRect(x * cell + 4, y * cell + 4, cell - 8, cell - 8);
    // pin holes
    ctx.fillStyle = 'rgba(40,36,28,0.35)';
    for (let k = 0; k < 40; k++) ctx.fillRect(x * cell + 8 + rng() * (cell - 16), y * cell + 8 + rng() * (cell - 16), 1.5, 1.5);
    if (rng() < 0.35) {
      // water stain
      const g = ctx.createRadialGradient(x * cell + cell * 0.5, y * cell + cell * 0.55, 2, x * cell + cell * 0.5, y * cell + cell * 0.55, cell * 0.5);
      g.addColorStop(0, 'rgba(78,56,25,0.5)'); g.addColorStop(0.65, 'rgba(92,72,38,0.28)'); g.addColorStop(1, 'rgba(90,70,35,0)');
      ctx.fillStyle = g; ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  noise(ctx, s, s, rng, 7);
  return c;
}
function texCarpet() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(19);
  ctx.fillStyle = '#1c2531'; ctx.fillRect(0, 0, s, s);
  // weave
  for (let y = 0; y < s; y += 3) {
    ctx.fillStyle = `rgba(255,255,255,${0.018 + rng() * 0.035})`; ctx.fillRect(0, y, s, 1);
  }
  for (let x = 0; x < s; x += 3) {
    ctx.fillStyle = `rgba(0,0,0,${0.05 + rng() * 0.06})`; ctx.fillRect(x, 0, 1, s);
  }
  blotch(ctx, s, s, rng, 'rgba(5,8,12,ALPHA)', 16, 20, 90, 0.12, 0.35);
  noise(ctx, s, s, rng, 15);
  return c;
}
function texMetal(seed = 21, base = [34, 38, 42]) {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 350; i++) {
    ctx.strokeStyle = `rgba(${rng() > 0.5 ? '200,210,220' : '0,0,0'},${0.03 + rng() * 0.07})`;
    ctx.lineWidth = 0.6 + rng();
    const y = rng() * s, x = rng() * s, l = 20 + rng() * 90;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + (rng() - 0.5) * 2); ctx.stroke();
  }
  blotch(ctx, s, s, rng, 'rgba(92,54,22,ALPHA)', 8, 5, 30, 0.12, 0.32);
  scratches(ctx, s, s, rng, 30, 'rgba(220,225,230,0.14)');
  noise(ctx, s, s, rng, 7);
  return c;
}
function texCorrugated() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(23);
  for (let x = 0; x < s; x++) {
    const t = (x % 16) / 16;
    const v = Math.sin(t * Math.PI);
    const g = 44 + v * 44;
    ctx.fillStyle = `rgb(${g | 0},${g + 3 | 0},${g + 6 | 0})`;
    ctx.fillRect(x, 0, 1, s);
  }
  blotch(ctx, s, s, rng, 'rgba(95,52,22,ALPHA)', 12, 6, 36, 0.15, 0.36);
  blotch(ctx, s, s, rng, 'rgba(0,0,0,ALPHA)', 8, 10, 50, 0.1, 0.25);
  noise(ctx, s, s, rng, 8);
  return c;
}
function texWood() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(29);
  ctx.fillStyle = '#5a3f2b'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 90; i++) {
    const y = rng() * s;
    ctx.strokeStyle = rng() > 0.5 ? `rgba(28,17,9,${0.1 + rng() * 0.25})` : `rgba(150,112,75,${0.06 + rng() * 0.16})`;
    ctx.lineWidth = 0.6 + rng() * 1.8;
    ctx.beginPath(); ctx.moveTo(0, y);
    for (let x = 0; x <= s; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.035 + i) * 4 + (rng() - 0.5) * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const x = rng() * s, y = rng() * s;
    ctx.strokeStyle = 'rgba(25,14,8,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 9, 5, 0, 0, 7); ctx.stroke();
  }
  blotch(ctx, s, s, rng, 'rgba(10,8,6,ALPHA)', 6, 8, 40, 0.1, 0.25);
  noise(ctx, s, s, rng, 9);
  return c;
}
function texChainlink() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(150,160,168,0.9)'; ctx.lineWidth = 2.2;
  for (let i = -s; i < s * 2; i += 20) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + s, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + s, 0); ctx.lineTo(i, s); ctx.stroke();
  }
  return c;
}
function texFabric() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(33);
  ctx.fillStyle = '#262b31'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.1)';
    ctx.fillRect(rng() * s, rng() * s, 2, 1);
  }
  noise(ctx, s, s, rng, 12);
  return c;
}

// ---------------------------------------------------------------------------
// Signs, posters, screens, decals
// ---------------------------------------------------------------------------
function texSign({ w = 512, h = 192, bg = '#0d1013', fg = '#e7e5dc', accent = '#f2b705', lines = [], border = true, transparent = false, wear = 0.25, seed = 1, stripe = 'left' }) {
  const c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(seed);
  if (!transparent) {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.045)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  if (border) {
    ctx.strokeStyle = accent; ctx.lineWidth = Math.max(2, w * 0.008);
    ctx.strokeRect(w * 0.035, h * 0.06, w * 0.93, h * 0.88);
  }
  if (stripe === 'left') {
    ctx.fillStyle = accent; ctx.fillRect(w * 0.06, h * 0.26, w * 0.018, h * 0.48);
  } else if (stripe === 'top') {
    ctx.fillStyle = accent; ctx.fillRect(w * 0.06, h * 0.14, w * 0.88, h * 0.035);
  }
  for (const ln of lines) {
    ctx.font = `${ln.weight || 800} ${ln.size || 48}px ${ln.mono ? MONO : SANS}`;
    ctx.fillStyle = ln.color || fg;
    ctx.textAlign = ln.align || 'center';
    ctx.textBaseline = 'middle';
    const x = ln.x !== undefined ? ln.x * w : (ctx.textAlign === 'center' ? w * 0.5 : ctx.textAlign === 'left' ? w * 0.08 : w * 0.92);
    const y = ln.y * h;
    if (ln.spacing) {
      try { ctx.letterSpacing = `${ln.spacing}px`; } catch (e) { /* older browsers */ }
    }
    ctx.fillText(ln.text, x, y);
    try { ctx.letterSpacing = '0px'; } catch (e) { /* ignore */ }
  }
  if (wear > 0) {
    for (let i = 0; i < 26 * wear * 4; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.06 + rng() * 0.12})`;
      ctx.beginPath(); ctx.arc(rng() * w, rng() * h, 1 + rng() * 9, 0, 7); ctx.fill();
    }
    scratches(ctx, w, h, rng, 12 * wear * 3, 'rgba(220,215,200,0.12)');
    blotch(ctx, w, h, rng, 'rgba(20,16,10,ALPHA)', 6, 20, 70, 0.06, 0.2);
  }
  return c;
}

function texPosterMissing() {
  const w = 300, h = 440, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(41);
  ctx.fillStyle = '#d9d4c2'; ctx.fillRect(0, 0, w, h);
  blotch(ctx, w, h, rng, 'rgba(95,72,34,ALPHA)', 12, 20, 110, 0.08, 0.3);
  ctx.fillStyle = '#171614'; ctx.textAlign = 'center';
  ctx.font = `900 64px ${SANS}`; ctx.fillText('MISSING', w / 2, 70);
  ctx.font = `600 15px ${MONO}`; ctx.fillText('PRECINCT 13 — CASE 0413', w / 2, 95);
  // portrait box
  ctx.fillStyle = '#2a2b2a'; ctx.fillRect(60, 112, 180, 190);
  const g = ctx.createRadialGradient(w / 2, 200, 10, w / 2, 220, 130);
  g.addColorStop(0, 'rgba(150,160,166,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.fillStyle = g; ctx.fillRect(60, 112, 180, 190);
  ctx.fillStyle = '#0d0e0f';
  ctx.beginPath(); ctx.ellipse(w / 2, 195, 38, 46, 0, 0, 7); ctx.fill(); // head
  ctx.beginPath(); ctx.moveTo(88, 302); ctx.quadraticCurveTo(150, 225, 212, 302); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(220,220,215,0.85)'; ctx.fillRect(95, 183, 22, 5); ctx.fillRect(135, 183, 22, 5);
  ctx.fillStyle = '#171614'; ctx.font = `800 25px ${SANS}`; ctx.fillText('DET. MARCUS HALE', w / 2, 334);
  ctx.font = `500 14px ${MONO}`; ctx.fillText('LAST SEEN: 12TH & VINE — 01:40', w / 2, 355);
  ctx.font = `500 13px ${MONO}`; ctx.fillText('IF SEEN DO NOT APPROACH', w / 2, 374);
  ctx.font = `600 12px ${MONO}`; ctx.fillText('HE MAY NOT BE ALONE', w / 2, 392);
  // tear tabs
  ctx.strokeStyle = '#5b584f'; ctx.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    ctx.strokeRect(10 + i * 31.5, 405, 31.5, 30);
    ctx.save(); ctx.translate(25 + i * 31.5, 428); ctx.fillStyle = '#3a3832'; ctx.font = `600 8px ${MONO}`; ctx.fillText('x4413', 0, 0); ctx.restore();
  }
  noise(ctx, w, h, rng, 7);
  return c;
}
function texPosterCurfew() {
  const w = 360, h = 480, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(43);
  ctx.fillStyle = '#c8c3af'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1a222c'; ctx.fillRect(0, 0, w, 92);
  ctx.fillStyle = '#f2b705'; ctx.fillRect(0, 92, w, 9);
  ctx.fillStyle = '#ece9df'; ctx.textAlign = 'center';
  ctx.font = `900 44px ${SANS}`; ctx.fillText('CITY OF CALDER', w / 2, 46);
  ctx.font = `600 15px ${MONO}`; ctx.fillText('OFFICE OF EMERGENCY MANAGEMENT', w / 2, 74);
  ctx.fillStyle = '#151718'; ctx.font = `900 52px ${SANS}`; ctx.fillText('CURFEW', w / 2, 166);
  ctx.font = `800 24px ${SANS}`; ctx.fillText('SECTOR 13 — 22:00 TO 06:00', w / 2, 203);
  ctx.font = `500 16px ${MONO}`;
  const lines = ['All residents must remain indoors.', 'Do not open your door after dark.', 'If you hear knocking, do not answer.', 'If a voice you know asks to enter,', 'verify the number of shadows first.', '', 'REPORT SUSPICIOUS LIGHT SOURCES', 'TO THE 13TH PRECINCT BY RADIO.'];
  lines.forEach((l, i) => { ctx.fillStyle = l === 'verify the number of shadows first.' ? '#7b1717' : '#232527'; ctx.fillText(l, w / 2, 248 + i * 24); });
  ctx.strokeStyle = '#232527'; ctx.lineWidth = 2; ctx.strokeRect(22, 22, w - 44, h - 44);
  blotch(ctx, w, h, rng, 'rgba(70,50,25,ALPHA)', 10, 20, 100, 0.08, 0.25);
  noise(ctx, w, h, rng, 6);
  return c;
}
function texPosterBiohazard() {
  const w = 320, h = 320, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(47);
  ctx.fillStyle = '#d5aa0f'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#16140c'; ctx.textAlign = 'center';
  ctx.font = `900 82px ${SANS}`; ctx.fillText('BIOHAZARD', w / 2, 92);
  ctx.fillRect(28, 112, w - 56, 5);
  // biohazard-ish trefoil
  ctx.save(); ctx.translate(w / 2, 200);
  for (let i = 0; i < 3; i++) {
    ctx.rotate((Math.PI * 2) / 3);
    ctx.beginPath(); ctx.arc(0, -29, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d5aa0f'; ctx.beginPath(); ctx.arc(0, -34, 17, 0, 7); ctx.fill();
    ctx.fillStyle = '#16140c';
  }
  ctx.beginPath(); ctx.arc(0, 0, 16, 0, 7); ctx.fill();
  ctx.restore();
  ctx.font = `800 23px ${SANS}`; ctx.fillText('AUTHORIZED PERSONNEL ONLY', w / 2, 272);
  ctx.font = `600 13px ${MONO}`; ctx.fillText('CONTAMINATION LEVEL: UNKNOWN', w / 2, 296);
  blotch(ctx, w, h, rng, 'rgba(50,30,10,ALPHA)', 10, 15, 70, 0.1, 0.3);
  noise(ctx, w, h, rng, 7);
  return c;
}
function texGraffiti(text, { w = 1024, h = 320, color = '#6e0c0c', size = 160, seed = 51, sub = '' } = {}) {
  const c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${size}px ${SANS}`;
  ctx.fillStyle = color;
  const words = text.split('\n');
  words.forEach((word, wi) => {
    const y = (h / (words.length + 1)) * (wi + 1);
    for (let pass = 0; pass < 3; pass++) {
      ctx.save();
      ctx.translate(w / 2 + (rng() - 0.5) * 26, y + (rng() - 0.5) * 16);
      ctx.rotate((rng() - 0.5) * 0.06);
      ctx.globalAlpha = pass === 0 ? 0.35 : 0.75 + rng() * 0.25;
      ctx.fillStyle = color;
      ctx.shadowColor = color; ctx.shadowBlur = 10;
      ctx.fillText(word, 0, 0);
      ctx.restore();
    }
  });
  // drips
  for (let i = 0; i < 16; i++) {
    const x = w * 0.1 + rng() * w * 0.8, y = h * (0.45 + rng() * 0.4);
    const g = ctx.createLinearGradient(0, y, 0, y + 30 + rng() * 70);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(60,5,5,0)');
    ctx.fillStyle = g; ctx.globalAlpha = 0.6; ctx.fillRect(x, y, 3 + rng() * 7, 30 + rng() * 80);
  }
  return c;
}
function texHandprints() {
  const w = 512, h = 256, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(59);
  ctx.clearRect(0, 0, w, h);
  for (let k = 0; k < 4; k++) {
    const x = 70 + k * 115 + rng() * 20, y = 120 + rng() * 50, rot = (rng() - 0.5) * 0.7;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = `rgba(${90 + rng() * 30 | 0},${10 + rng() * 8 | 0},${8 | 0},0.82)`;
    ctx.beginPath(); ctx.ellipse(0, 0, 28, 34, 0, 0, 7); ctx.fill();
    for (let f = 0; f < 4; f++) {
      ctx.beginPath(); ctx.ellipse(-21 + f * 14, -44 - (f === 1 || f === 2 ? 6 : 0), 7, 22, (f - 1.5) * 0.1, 0, 7); ctx.fill();
    }
    ctx.beginPath(); ctx.ellipse(-34, 4, 8, 17, -0.8, 0, 7); ctx.fill();
    // drag streak
    const g = ctx.createLinearGradient(0, 30, 0, 170);
    g.addColorStop(0, 'rgba(95,12,10,0.55)'); g.addColorStop(1, 'rgba(95,12,10,0)');
    ctx.fillStyle = g; ctx.fillRect(-30, 28, 12 + rng() * 20, 100 + rng() * 40);
    ctx.restore();
  }
  return c;
}
function texTally() {
  const w = 512, h = 256, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(61);
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(105,16,12,0.8)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (let g = 0; g < 5; g++) {
    for (let i = 0; i < 4; i++) {
      const x = 40 + g * 92 + i * 15 + (rng() - 0.5) * 4, y = 60 + rng() * 16;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 12, y + 120 + rng() * 20); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(26 + g * 92, 150); ctx.lineTo(104 + g * 92, 76); ctx.stroke();
  }
  return c;
}
function texBloodSplat(seed = 71) {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.clearRect(0, 0, s, s);
  const cx = s / 2 + (rng() - 0.5) * 30, cy = s / 2 + (rng() - 0.5) * 30;
  // core
  for (let i = 0; i < 16; i++) {
    const x = cx + (rng() - 0.5) * 70, y = cy + (rng() - 0.5) * 70, r = 10 + rng() * 36;
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, `rgba(${72 + rng() * 26 | 0},${7 + rng() * 6 | 0},6,0.92)`);
    g.addColorStop(0.7, 'rgba(48,5,5,0.75)'); g.addColorStop(1, 'rgba(40,4,4,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * (0.8 + rng() * 0.7), r * (0.7 + rng() * 0.6), rng() * 3, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 38; i++) {
    const a = rng() * 7, d = 32 + rng() * 82, r = 1.5 + rng() * 7.5;
    ctx.fillStyle = `rgba(${60 + rng() * 25 | 0},7,6,${0.5 + rng() * 0.4})`;
    ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 1.5, r * 0.8, a, 0, 7); ctx.fill();
  }
  return c;
}
function texBulletHole() {
  const s = 64, c = C(s, s), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 26);
  g.addColorStop(0, 'rgba(0,0,0,0.98)'); g.addColorStop(0.3, 'rgba(8,8,8,0.85)'); g.addColorStop(0.55, 'rgba(85,82,76,0.6)'); g.addColorStop(0.75, 'rgba(30,28,25,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  return c;
}
function texScreen(type) {
  const w = 512, h = 320, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(type === 'emergency' ? 81 : type === 'cctv' ? 83 : 87);
  if (type === 'emergency') {
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, w, h);
    const bars = ['#c8c8c8', '#c8c80e', '#0ec8c8', '#0ec80e', '#c80ec8', '#c80e0e', '#0e0ec8'];
    bars.forEach((b, i) => { ctx.fillStyle = b; ctx.fillRect(i * (w / 7), 0, w / 7 + 1, 48); });
    ctx.fillStyle = '#0c1c3d'; ctx.fillRect(0, 48, w, 210);
    ctx.fillStyle = '#e9e9e2'; ctx.textAlign = 'center';
    ctx.font = `900 46px ${SANS}`; ctx.fillText('EMERGENCY BROADCAST', w / 2, 112);
    ctx.font = `800 32px ${SANS}`; ctx.fillStyle = '#f2b705'; ctx.fillText('REMAIN INDOORS', w / 2, 158);
    ctx.font = `600 17px ${MONO}`; ctx.fillStyle = '#e9e9e2'; ctx.fillText('SECTOR 13 IS UNDER QUARANTINE', w / 2, 200);
    ctx.fillStyle = '#7b1717'; ctx.fillRect(0, 258, w, 62);
    ctx.fillStyle = '#f1e8dd'; ctx.font = `800 24px ${MONO}`; ctx.fillText('DO NOT OPEN THE CELLS', w / 2, 297);
    for (let y = 0; y < h; y += 4) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, y, w, 1); }
    // glitch bands
    for (let i = 0; i < 7; i++) { const y = rng() * h; ctx.fillStyle = `rgba(255,255,255,${0.05 + rng() * 0.1})`; ctx.fillRect(rng() * 180 - 100, y, 200 + rng() * 300, 2 + rng() * 6); }
  } else if (type === 'cctv') {
    ctx.fillStyle = '#070b09'; ctx.fillRect(0, 0, w, h);
    const names = ['CAM 04 — LOBBY', 'CAM 07 — HOLDING', 'CAM 11 — MORGUE', 'CAM 13 — CORRIDOR'];
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 256, y = Math.floor(i / 2) * 160;
      ctx.fillStyle = '#0d1512'; ctx.fillRect(x + 4, y + 4, 248, 152);
      // garbled shapes
      for (let k = 0; k < 22; k++) {
        ctx.fillStyle = `rgba(${90 + rng() * 70 | 0},${110 + rng() * 80 | 0},${90 + rng() * 50 | 0},${0.05 + rng() * 0.18})`;
        ctx.fillRect(x + 8 + rng() * 214, y + 18 + rng() * 118, 8 + rng() * 55, 2 + rng() * 18);
      }
      // figure
      ctx.fillStyle = 'rgba(4,6,5,0.9)';
      ctx.beginPath(); ctx.ellipse(x + 80 + i * 32, y + 92, 13, 16, 0, 0, 7); ctx.fill();
      ctx.fillRect(x + 64 + i * 32, y + 106, 32, 40);
      ctx.fillStyle = '#a9e2c8'; ctx.font = `600 13px ${MONO}`; ctx.textAlign = 'left'; ctx.fillText(names[i], x + 12, y + 24);
      if (i !== 0) { ctx.fillStyle = '#f2b705'; ctx.textAlign = 'right'; ctx.fillText('SIGNAL LOST', x + 244, y + 146); }
      for (let sy = 0; sy < 152; sy += 3) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(x + 4, y + 4 + sy, 248, 1); }
    }
  } else {
    // server terminal
    ctx.fillStyle = '#03100b'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#69f0ae'; ctx.font = `600 17px ${MONO}`; ctx.textAlign = 'left';
    const rows = ['NW13 RELAY // NODE 07', '> LINK: DEGRADED', '> CARRIER: 02:13:07', '> VOICE PATTERN: UNKNOWN', '> PLAYBACK: [11m 06s]', '  "...it is still recording..."', '> UPLINK ......... STANDBY', '> DO NOT DISCONNECT', '> _'];
    rows.forEach((r, i) => { ctx.fillStyle = i === 5 ? '#f2b705' : '#69f0ae'; ctx.fillText(r, 26, 42 + i * 31); });
    for (let y = 0; y < h; y += 4) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(0, y, w, 1); }
  }
  return c;
}
function texGlow() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  return c;
}
function texFlash() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  const cx = s / 2;
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx * 0.55);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,240,190,0.95)'); g.addColorStop(0.5, 'rgba(255,180,70,0.45)'); g.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 7; i++) {
    ctx.save(); ctx.translate(cx, cx); ctx.rotate((i / 7) * Math.PI * 2 + 0.3);
    const gr = ctx.createLinearGradient(0, 0, cx * 0.95, 0);
    gr.addColorStop(0, 'rgba(255,245,210,0.95)'); gr.addColorStop(0.5, 'rgba(255,190,80,0.55)'); gr.addColorStop(1, 'rgba(255,140,30,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(cx * (0.55 + (i % 3) * 0.14), 0); ctx.lineTo(0, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  return c;
}
function texSmoke() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(91);
  ctx.clearRect(0, 0, s, s);
  for (let i = 0; i < 12; i++) {
    const x = 34 + rng() * 60, y = 34 + rng() * 60, r = 14 + rng() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(200,205,210,0.24)'); g.addColorStop(1, 'rgba(200,205,210,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  }
  return c;
}
function texLensDirt() {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(93);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
  // large smudges
  for (let i = 0; i < 12; i++) {
    const x = rng() * s, y = rng() * s, r = 40 + rng() * 130, a = 0.05 + rng() * 0.14;
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.7, `rgba(255,255,255,${a * 0.4})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * (0.7 + rng() * 0.8), r * (0.5 + rng() * 0.7), rng() * 3, 0, 7); ctx.fill();
  }
  // droplets / dust
  for (let i = 0; i < 180; i++) {
    const x = rng() * s, y = rng() * s, r = 1 + rng() * 6, a = 0.15 + rng() * 0.6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.6, `rgba(255,255,255,${a * 0.5})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // hairline scratches
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    const x = rng() * s, y = rng() * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + rng() * 80 - 40, y + rng() * 80, x + rng() * 120 - 60, y + rng() * 110); ctx.stroke();
  }
  return c;
}

// ---------------------------------------------------------------------------
// Texture pack + materials
// ---------------------------------------------------------------------------
export function createWorldTextures(renderer) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let anisoLevel = 4;

  const make = (canvas, { srgb = true, repeat = true, aniso = true } = {}) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = aniso ? Math.min(anisoLevel, maxAniso) : 1;
    t.needsUpdate = true;
    return t;
  };

  const canvases = {
    asphalt: texAsphalt(), concrete: texConcrete([86, 90, 92], 2), concreteDark: texConcrete([48, 52, 56], 3),
    plaster: texPlaster(4), plasterDark: texPlaster(6), brick: texBrick(), brickBump: texBrickBump(),
    lobbyTile: texTiles('lobby'), morgueTile: texTiles('morgue'), tileBump4: texTileBump(4), tileBump8: texTileBump(8),
    ceiling: texCeiling(), carpet: texCarpet(), metal: texMetal(21), metalPainted: texMetal(25, [44, 58, 56]),
    corrugated: texCorrugated(), wood: texWood(), chainlink: texChainlink(), fabric: texFabric(),
  };
  // darken plaster texture for dark walls via variant
  const tex = {
    asphalt: make(canvases.asphalt), concrete: make(canvases.concrete), concreteDark: make(canvases.concreteDark),
    plaster: make(canvases.plaster), plasterDark: make(canvases.plasterDark), brick: make(canvases.brick),
    brickBump: make(canvases.brickBump, { srgb: false }), lobbyTile: make(canvases.lobbyTile), morgueTile: make(canvases.morgueTile),
    tileBump4: make(canvases.tileBump4, { srgb: false }), tileBump8: make(canvases.tileBump8, { srgb: false }),
    ceiling: make(canvases.ceiling), carpet: make(canvases.carpet), metal: make(canvases.metal),
    metalPainted: make(canvases.metalPainted), corrugated: make(canvases.corrugated), wood: make(canvases.wood),
    chainlink: make(canvases.chainlink, { aniso: true }), fabric: make(canvases.fabric),
  };
  // non-repeating utility textures
  const u = (canvas, opts = {}) => make(canvas, { repeat: false, ...opts });
  const U = {
    glow: u(texGlow(), { srgb: true }),
    flash: u(texFlash(), { srgb: true }),
    smoke: u(texSmoke(), { srgb: true }),
    lensDirt: u(texLensDirt(), { srgb: false }),
    bulletHole: u(texBulletHole(), { srgb: true }),
    bloodSplat: [u(texBloodSplat(71), { srgb: true }), u(texBloodSplat(72), { srgb: true }), u(texBloodSplat(73), { srgb: true })],
  };
  const signs = {};
  const makeSignTex = (key, opts, repeat = false) => { signs[key] = u(texSign(opts), { srgb: true, repeat }); return signs[key]; };

  makeSignTex('precinct', { w: 1024, h: 300, bg: '#10151a', fg: '#e8e3d2', accent: '#d7a51a', lines: [
    { text: 'CALDER POLICE DEPARTMENT', y: 0.23, size: 32, color: '#9ba1a6', spacing: 4, mono: true, weight: 600 },
    { text: 'PRECINCT 13', y: 0.62, size: 150, spacing: 4 },
    { text: 'NIGHT WATCH — SECTOR 13', y: 0.86, size: 26, color: '#d7a51a', spacing: 5, mono: true, weight: 600 },
  ], border: true, wear: 0.35, seed: 200 });
  makeSignTex('lobby', { w: 512, h: 144, bg: '#12171c', accent: '#f2b705', lines: [{ text: 'LOBBY', y: 0.52, size: 82, spacing: 8 }] }, true);
  makeSignTex('bullpen', { w: 512, h: 144, bg: '#12171c', accent: '#f2b705', lines: [{ text: 'BULLPEN', y: 0.52, size: 78, spacing: 6 }] }, true);
  makeSignTex('evidence', { w: 512, h: 144, bg: '#12171c', accent: '#f2b705', lines: [{ text: 'EVIDENCE LOCKUP', y: 0.52, size: 60, spacing: 3 }] });
  makeSignTex('briefing', { w: 512, h: 144, bg: '#12171c', accent: '#f2b705', lines: [{ text: 'BRIEFING ROOM', y: 0.52, size: 60, spacing: 3 }] });
  makeSignTex('holding', { w: 512, h: 144, bg: '#12171c', accent: '#b3432e', lines: [{ text: 'HOLDING BLOCK', y: 0.52, size: 64, spacing: 3 }] });
  makeSignTex('morgue', { w: 512, h: 144, bg: '#12171c', accent: '#9fc4c4', lines: [{ text: 'MORGUE', y: 0.52, size: 74, spacing: 7 }] });
  makeSignTex('armory', { w: 512, h: 144, bg: '#12171c', accent: '#f2b705', lines: [{ text: 'ARMORY', y: 0.52, size: 80, spacing: 7 }] });
  makeSignTex('archive', { w: 512, h: 144, bg: '#12171c', accent: '#7fd4b8', lines: [{ text: 'ARCHIVE / SERVERS', y: 0.52, size: 55, spacing: 3 }] });
  makeSignTex('exit', { w: 384, h: 128, bg: '#0b3a22', fg: '#d9ffe8', accent: '#7dffb2', lines: [{ text: 'EXIT  →', y: 0.52, size: 76, spacing: 4 }], wear: 0.1 });
  makeSignTex('authorized', { w: 512, h: 112, bg: '#e3dfd1', fg: '#1a1b1c', accent: '#8b1a14', lines: [{ text: 'AUTHORIZED PERSONNEL ONLY', y: 0.52, size: 46, spacing: 1 }], wear: 0.35, border: true, seed: 206 });
  makeSignTex('curfewSmall', { w: 512, h: 120, bg: '#f2b705', fg: '#131313', accent: '#131313', lines: [{ text: 'CURFEW IN EFFECT — 22:00', y: 0.5, size: 46, spacing: 1 }], wear: 0.25, border: false });
  makeSignTex('noEntry', { w: 512, h: 144, bg: '#7a1712', fg: '#f2e8dd', accent: '#160b0a', lines: [{ text: 'DO NOT ENTER', y: 0.52, size: 74, spacing: 3 }], wear: 0.4 });
  makeSignTex('containment', { w: 600, h: 220, bg: '#0d1013', fg: '#e7e5dc', accent: '#d7a51a', lines: [
    { text: 'CITY OF CALDER — OFFICE OF EMERGENCY MANAGEMENT', y: 0.24, size: 24, mono: true, weight: 600, color: '#a9b0b5', spacing: 2 },
    { text: 'SECTOR 13 QUARANTINE', y: 0.56, size: 74, spacing: 3 },
    { text: 'NO ENTRY WITHOUT SRT ESCORT', y: 0.82, size: 24, mono: true, weight: 600, color: '#d7a51a', spacing: 3 },
  ], wear: 0.3, seed: 208 });
  makeSignTex('calder', { w: 768, h: 150, bg: '#1a3a5c', fg: '#e9edf1', accent: '#f2b705', lines: [{ text: 'CALDER POLICE DEPARTMENT', y: 0.52, size: 66, spacing: 4 }], wear: 0.45, border: false, seed: 210 });

  const poster = {
    missing: u(texPosterMissing(), { srgb: true }),
    curfew: u(texPosterCurfew(), { srgb: true }),
    biohazard: u(texPosterBiohazard(), { srgb: true }),
  };
  const screen = {
    emergency: u(texScreen('emergency'), { srgb: true }),
    cctv: u(texScreen('cctv'), { srgb: true }),
    server: u(texScreen('server'), { srgb: true }),
  };
  const graff = {
    noOneLeaves: u(texGraffiti('NO ONE LEAVES\nAFTER MIDNIGHT', { seed: 111, color: '#761010', size: 140 }), { srgb: true }),
    theyHear: u(texGraffiti('THEY HEAR\nthe light'.toUpperCase(), { seed: 113, color: '#6a0d0d', size: 150 }), { srgb: true }),
    thirteen: u(texGraffiti('13', { w: 512, h: 320, seed: 115, color: '#7d1010', size: 260 }), { srgb: true }),
    stillRecording: u(texGraffiti('IT IS STILL\nRECORDING', { seed: 117, color: '#6f0f0f', size: 140 }), { srgb: true }),
    wakeUp: u(texGraffiti('WAKE UP', { w: 768, h: 256, seed: 119, color: '#7a1111', size: 200 }), { srgb: true }),
    handprints: u(texHandprints(), { srgb: true }),
    tally: u(texTally(), { srgb: true }),
  };

  // -------------------------------------------------------------------------
  // Materials
  // -------------------------------------------------------------------------
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const mats = {
    asphalt: std({ map: tex.asphalt, roughness: 0.86, metalness: 0.08, color: 0x9aa0a8 }),
    concrete: std({ map: tex.concrete, roughness: 0.9, metalness: 0.02, color: 0xa7aaab }),
    concreteDark: std({ map: tex.concreteDark, roughness: 0.92, metalness: 0.02, color: 0x9a9da0 }),
    concreteWall: std({ map: tex.concrete, roughness: 0.94, metalness: 0.02, color: 0x6f7477 }),
    plaster: std({ map: tex.plaster, roughness: 0.92, metalness: 0.0, color: 0x9a9b93 }),
    plasterDark: std({ map: tex.plasterDark, roughness: 0.94, metalness: 0.0, color: 0x6d7370 }),
    brick: std({ map: tex.brick, bumpMap: tex.brickBump, bumpScale: 1.4, roughness: 0.93, metalness: 0.0, color: 0xb9b4ae }),
    lobbyFloor: std({ map: tex.lobbyTile, bumpMap: tex.tileBump4, bumpScale: 0.8, roughness: 0.55, metalness: 0.08, color: 0xb8bab4 }),
    morgueFloor: std({ map: tex.morgueTile, bumpMap: tex.tileBump8, bumpScale: 0.7, roughness: 0.46, metalness: 0.1, color: 0xa8b4b2 }),
    ceiling: std({ map: tex.ceiling, roughness: 0.95, metalness: 0.0, color: 0x9b9a90 }),
    carpet: std({ map: tex.carpet, roughness: 1.0, metalness: 0.0, color: 0xa9b2be }),
    metal: std({ map: tex.metal, roughness: 0.45, metalness: 0.75, color: 0xa6adb5 }),
    metalBlack: std({ color: 0x171a1e, roughness: 0.46, metalness: 0.7 }),
    metalWhite: std({ color: 0x9ba0a2, roughness: 0.52, metalness: 0.35 }),
    metalPainted: std({ map: tex.metalPainted, roughness: 0.62, metalness: 0.35, color: 0xb0bdb9 }),
    corrugated: std({ map: tex.corrugated, roughness: 0.58, metalness: 0.55, color: 0xa3acb5 }),
    wood: std({ map: tex.wood, roughness: 0.72, metalness: 0.02, color: 0xb9a58f }),
    woodDark: std({ map: tex.wood, roughness: 0.78, metalness: 0.02, color: 0x6a5d51 }),
    fabric: std({ map: tex.fabric, roughness: 0.95, metalness: 0, color: 0x9aa0aa }),
    fabricDark: std({ color: 0x121519, roughness: 0.96, metalness: 0 }),
    fabricTan: std({ color: 0x6b5b43, roughness: 0.92, metalness: 0 }),
    fabricTanDark: std({ color: 0x453b2e, roughness: 0.92, metalness: 0 }),
    plasticDark: std({ color: 0x15181b, roughness: 0.7, metalness: 0.05 }),
    plasticTan: std({ color: 0x8c7a5a, roughness: 0.75, metalness: 0.03 }),
    plasticWhite: std({ color: 0xc7c8c1, roughness: 0.6, metalness: 0.02 }),
    plasticBlue: std({ color: 0x27425e, roughness: 0.55, metalness: 0.05 }),
    plasticRed: std({ color: 0x7c1d18, roughness: 0.55, metalness: 0.05 }),
    rubber: std({ color: 0x0d0e10, roughness: 0.95, metalness: 0 }),
    glassDark: std({ color: 0x0a1218, roughness: 0.12, metalness: 0.65, transparent: true, opacity: 0.72, emissive: 0x0b1a24, emissiveIntensity: 0.35 }),
    glassLitWarm: std({ color: 0x4b371c, roughness: 0.2, metalness: 0.2, emissive: 0xffb45e, emissiveIntensity: 0.55 }),
    glassLitRed: std({ color: 0x3b1210, roughness: 0.2, metalness: 0.2, emissive: 0xff3a22, emissiveIntensity: 0.5 }),
    paper: std({ color: 0xbcb8a8, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
    paperYellow: std({ color: 0xc9a21c, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }),
    cardboard: std({ color: 0x7a6247, roughness: 0.95, metalness: 0 }),
    chainlink: new THREE.MeshBasicMaterial({ map: tex.chainlink, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, color: 0x99a3ab, fog: true }),
    glassBottle: std({ color: 0x1d3a2f, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6 }),
    orange: std({ color: 0xc84b12, roughness: 0.7, metalness: 0.0 }),
    blueTarp: std({ color: 0x1c3f63, roughness: 0.85, metalness: 0 }),
    hazardYellow: std({ color: 0xc49b12, roughness: 0.7, metalness: 0.1 }),
    white: std({ color: 0xd6d5cd, roughness: 0.65, metalness: 0.02 }),
    blood: std({ color: 0x3a0808, roughness: 0.35, metalness: 0.1 }),
    skin: std({ color: 0x7b5b48, roughness: 0.82, metalness: 0 }),
    // emissive materials (no real lights, but read as light sources)
    emitWarm: new THREE.MeshBasicMaterial({ color: 0xffe2ad, toneMapped: false }),
    emitCool: new THREE.MeshBasicMaterial({ color: 0xbfe9ff, toneMapped: false }),
    emitRed: new THREE.MeshBasicMaterial({ color: 0xff2a1c, toneMapped: false }),
    emitGreen: new THREE.MeshBasicMaterial({ color: 0x62ffa6, toneMapped: false }),
    emitAmber: new THREE.MeshBasicMaterial({ color: 0xffae2b, toneMapped: false }),
    emitBlue: new THREE.MeshBasicMaterial({ color: 0x3e8bff, toneMapped: false }),
    emitDimWarm: new THREE.MeshBasicMaterial({ color: 0x6a5339, toneMapped: false }),
    emitDimCool: new THREE.MeshBasicMaterial({ color: 0x3a4c55, toneMapped: false }),
    emitWhite: new THREE.MeshBasicMaterial({ color: 0xf2f0e8, toneMapped: false }),
    emitOff: new THREE.MeshBasicMaterial({ color: 0x1c1f21, toneMapped: false }),
    emitSirenRed: new THREE.MeshBasicMaterial({ color: 0xff2418, toneMapped: false }),
    emitSirenBlue: new THREE.MeshBasicMaterial({ color: 0x1f6dff, toneMapped: false }),
    emitHeadlight: new THREE.MeshBasicMaterial({ color: 0xffe9c2, toneMapped: false }),
    emitTail: new THREE.MeshBasicMaterial({ color: 0xff1f1f, toneMapped: false }),
    // signs
    sign: (key, glow = 0.45) => std({ map: signs[key], emissiveMap: signs[key], emissive: 0xffffff, emissiveIntensity: glow, roughness: 0.75, metalness: 0.1, transparent: true, alphaTest: 0.02, polygonOffset: true, polygonOffsetFactor: -1 }),
    basicSign: (key, tint = 0xffffff) => new THREE.MeshBasicMaterial({ map: signs[key], color: tint, toneMapped: false }),
    poster: (key, glow = 0.12) => std({ map: poster[key], emissiveMap: poster[key], emissive: 0xffffff, emissiveIntensity: glow, roughness: 0.9, metalness: 0.0, transparent: true, alphaTest: 0.02, polygonOffset: true, polygonOffsetFactor: -1 }),
    screen: (key, glow = 1.0) => new THREE.MeshBasicMaterial({ map: screen[key], toneMapped: false, color: new THREE.Color(glow, glow, glow) }),
    decal: (map, opacity = 1, tint = 0xffffff) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, color: tint, toneMapped: true }),
  };
  // Special glow variants
  mats.signGlow = (key) => new THREE.MeshBasicMaterial({ map: signs[key], toneMapped: false });
  mats.graffiti = (key, opacity = 0.86) => new THREE.MeshBasicMaterial({ map: graff[key], transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: true, color: 0xdddddd });
  mats.signs = signs;
  mats.screens = screen;
  mats.posters = poster;
  mats.graffitiTex = graff;
  mats.tex = tex;
  mats.util = U;

  function setAnisotropy(n) {
    anisoLevel = Math.max(1, Math.min(maxAniso, n || 1));
    for (const k of Object.keys(tex)) { if (tex[k] && tex[k].isTexture) { tex[k].anisotropy = Math.min(anisoLevel, maxAniso); tex[k].needsUpdate = true; } }
  }
  return { mats, tex, U, signs, posters: poster, screens: screen, graffiti: graff, setAnisotropy, maxAniso };
}
