// Procedural textures, signs and decals. Everything is generated at runtime.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';
import { applyPBR } from '../pbr.js';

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
  // Clean blue-grey city asphalt with a stylised, readable aggregate.
  ctx.fillStyle = '#3c434d'; ctx.fillRect(0, 0, s, s);
  blotch(ctx, s, s, rng, 'rgba(24,30,40,ALPHA)', 22, 30, 130, 0.1, 0.24);
  blotch(ctx, s, s, rng, 'rgba(150,164,180,ALPHA)', 20, 24, 100, 0.06, 0.18);
  blotch(ctx, s, s, rng, 'rgba(92,104,118,ALPHA)', 14, 40, 140, 0.05, 0.14);
  // aggregate stones
  for (let i = 0; i < 5200; i++) {
    const g = 120 + rng() * 95;
    ctx.fillStyle = `rgba(${g},${g + 5},${g + 12},${0.12 + rng() * 0.3})`;
    const r = 0.5 + rng() * 1.7;
    ctx.beginPath(); ctx.arc(rng() * s, rng() * s, r, 0, 7); ctx.fill();
  }
  // repaired tar patches, lighter than the base so they read as paint/sealant
  ctx.fillStyle = 'rgba(30,36,44,0.28)';
  ctx.fillRect(40 + rng() * 60, 290 + rng() * 40, 170, 46);
  ctx.strokeStyle = 'rgba(160,174,190,0.14)'; ctx.lineWidth = 2;
  ctx.strokeRect(40 + rng() * 60, 290 + rng() * 40, 170, 46);
  cracks(ctx, s, s, rng, 10, 'rgba(18,22,28,0.5)', 120);
  cracks(ctx, s, s, rng, 8, 'rgba(170,184,198,0.16)', 80);
  noise(ctx, s, s, rng, 10);
  return c;
}
function texConcrete(base = [150, 154, 156], seed = 2) {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, s, s);
  // Soft sun-bleached mottling and warm bounce light.
  blotch(ctx, s, s, rng, 'rgba(92,100,108,ALPHA)', 20, 30, 150, 0.08, 0.22);
  blotch(ctx, s, s, rng, 'rgba(232,226,208,ALPHA)', 16, 24, 110, 0.06, 0.18);
  blotch(ctx, s, s, rng, 'rgba(160,176,190,ALPHA)', 10, 40, 130, 0.04, 0.12);
  drips(ctx, s, s, rng, 10, 'rgba(90,96,100,0.16)');
  cracks(ctx, s, s, rng, 5, 'rgba(86,92,98,0.42)', 110);
  // form seams with a light bevel so panels read cleanly in daylight
  ctx.strokeStyle = 'rgba(72,78,84,0.32)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 256); ctx.lineTo(s, 256); ctx.moveTo(256, 0); ctx.lineTo(256, s); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,250,236,0.22)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, 258); ctx.lineTo(s, 258); ctx.moveTo(258, 0); ctx.lineTo(258, s); ctx.stroke();
  scratches(ctx, s, s, rng, 22, 'rgba(255,252,240,0.16)');
  noise(ctx, s, s, rng, 8);
  return c;
}
function texPlaster(seed = 4) {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  // Warm cream stucco with soft stylised patches.
  ctx.fillStyle = '#d6cdb8'; ctx.fillRect(0, 0, s, s);
  blotch(ctx, s, s, rng, 'rgba(255,244,214,ALPHA)', 18, 40, 150, 0.08, 0.24);
  blotch(ctx, s, s, rng, 'rgba(168,146,112,ALPHA)', 16, 24, 120, 0.06, 0.2);
  blotch(ctx, s, s, rng, 'rgba(190,204,214,ALPHA)', 8, 30, 110, 0.04, 0.12);
  // peeling patches, kept light and painterly
  for (let i = 0; i < 9; i++) {
    const x = rng() * s, y = rng() * s, rx = 8 + rng() * 28, ry = 6 + rng() * 22;
    ctx.fillStyle = 'rgba(176,158,132,0.55)';
    ctx.beginPath();
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2, rr = 0.6 + rng() * 0.5;
      const px = x + Math.cos(ang) * rx * rr, py = y + Math.sin(ang) * ry * rr;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,224,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  drips(ctx, s, s, rng, 12, 'rgba(120,104,78,0.16)');
  cracks(ctx, s, s, rng, 4, 'rgba(112,98,78,0.4)', 80);
  noise(ctx, s, s, rng, 7);
  return c;
}
function texBrick() {
  const s = 512, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(7);
  // Warm terracotta brick with pale mortar for a bright, semi-realistic facade.
  ctx.fillStyle = '#d8c8b2'; ctx.fillRect(0, 0, s, s);
  const rows = 16, bh = s / rows, bw = s / 8;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw * 0.5;
    for (let i = -1; i < 9; i++) {
      const x = i * bw + off + 2, y = r * bh + 2, w = bw - 4, h = bh - 4;
      const hue = 8 + rng() * 16, sat = 44 + rng() * 22, lum = 40 + rng() * 15;
      ctx.fillStyle = `hsl(${hue},${sat}%,${lum}%)`;
      ctx.fillRect(x, y, w, h);
      // top-left sunlit bevel and bottom-right shade
      ctx.fillStyle = `rgba(255,224,190,${0.16 + rng() * 0.12})`;
      ctx.fillRect(x, y, w, 2.5);
      ctx.fillRect(x, y, 2, h);
      ctx.fillStyle = 'rgba(92,42,28,0.28)';
      ctx.fillRect(x, y + h - 2.5, w, 2.5);
      ctx.fillRect(x + w - 2, y, 2, h);
      if (rng() < 0.4) {
        ctx.fillStyle = `rgba(255,196,140,${0.08 + rng() * 0.12})`;
        ctx.fillRect(x + rng() * w * 0.3, y + rng() * h * 0.3, w * (0.25 + rng() * 0.45), h * (0.2 + rng() * 0.35));
      }
      if (rng() < 0.22) {
        ctx.fillStyle = `rgba(110,48,32,${0.12 + rng() * 0.14})`;
        ctx.fillRect(x + rng() * w * 0.4, y + rng() * h * 0.4, w * (0.2 + rng() * 0.4), h * (0.2 + rng() * 0.3));
      }
    }
  }
  blotch(ctx, s, s, rng, 'rgba(255,226,190,ALPHA)', 12, 40, 150, 0.05, 0.14);
  blotch(ctx, s, s, rng, 'rgba(110,120,86,ALPHA)', 6, 20, 70, 0.04, 0.1);
  noise(ctx, s, s, rng, 8);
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
  // Lobby: warm cream stone with blue accent tiles. Morgue: clean aqua clinical tile.
  ctx.fillStyle = lobby ? '#b9ad98' : '#9fc4c2'; ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = rng();
    const accent = lobby && ((x + y) % 4 === 0);
    const base = lobby
      ? (accent ? [74 + v * 18, 122 + v * 20, 178 + v * 22] : [226 + v * 16, 216 + v * 14, 194 + v * 14])
      : [188 + v * 24, 224 + v * 20, 220 + v * 20];
    ctx.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`;
    ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, cell - 6);
    // glossy bevel highlight and soft shade
    ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, 3);
    ctx.fillRect(x * cell + 3, y * cell + 3, 3, cell - 6);
    ctx.fillStyle = 'rgba(60,72,84,0.2)'; ctx.fillRect(x * cell + 3, y * cell + cell - 6, cell - 6, 3);
    ctx.fillRect(x * cell + cell - 6, y * cell + 3, 3, cell - 6);
    if (rng() < 0.12) {
      ctx.strokeStyle = 'rgba(90,100,108,0.3)'; ctx.lineWidth = 1;
      let px = x * cell + rng() * cell, py = y * cell + 3;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let k = 0; k < 4; k++) { px += (rng() - 0.5) * 30; py += cell / 5; ctx.lineTo(px, py); }
      ctx.stroke();
    }
  }
  blotch(ctx, s, s, rng, 'rgba(255,250,232,ALPHA)', 16, 30, 140, 0.05, 0.14);
  blotch(ctx, s, s, rng, 'rgba(120,130,140,ALPHA)', 12, 20, 100, 0.04, 0.12);
  // light scuff marks
  for (let i = 0; i < 16; i++) {
    ctx.strokeStyle = `rgba(70,78,86,${0.06 + rng() * 0.1})`; ctx.lineWidth = 1 + rng() * 2;
    const x = rng() * s, y = rng() * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 80, y + (rng() - 0.5) * 30); ctx.stroke();
  }
  noise(ctx, s, s, rng, 6);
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
  ctx.fillStyle = '#b8b2a2'; ctx.fillRect(0, 0, s, s);
  const n = 4, cell = s / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = rng() * 14;
    ctx.fillStyle = `rgb(${226 + v | 0},${220 + v | 0},${204 + v | 0})`;
    ctx.fillRect(x * cell + 4, y * cell + 4, cell - 8, cell - 8);
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(x * cell + 4, y * cell + 4, cell - 8, 3);
    ctx.fillStyle = 'rgba(90,86,74,0.16)'; ctx.fillRect(x * cell + 4, y * cell + cell - 7, cell - 8, 3);
    // pin holes
    ctx.fillStyle = 'rgba(110,104,90,0.3)';
    for (let k = 0; k < 34; k++) ctx.fillRect(x * cell + 8 + rng() * (cell - 16), y * cell + 8 + rng() * (cell - 16), 1.5, 1.5);
    if (rng() < 0.22) {
      // faint warm water stain
      const g = ctx.createRadialGradient(x * cell + cell * 0.5, y * cell + cell * 0.55, 2, x * cell + cell * 0.5, y * cell + cell * 0.55, cell * 0.5);
      g.addColorStop(0, 'rgba(176,140,86,0.32)'); g.addColorStop(0.65, 'rgba(190,158,108,0.16)'); g.addColorStop(1, 'rgba(190,158,108,0)');
      ctx.fillStyle = g; ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  noise(ctx, s, s, rng, 5);
  return c;
}
function texCarpet() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(19);
  // Royal-blue office carpet with a visible woven texture.
  ctx.fillStyle = '#35558f'; ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 3) {
    ctx.fillStyle = `rgba(255,255,255,${0.035 + rng() * 0.05})`; ctx.fillRect(0, y, s, 1);
  }
  for (let x = 0; x < s; x += 3) {
    ctx.fillStyle = `rgba(12,24,48,${0.08 + rng() * 0.08})`; ctx.fillRect(x, 0, 1, s);
  }
  blotch(ctx, s, s, rng, 'rgba(120,160,220,ALPHA)', 12, 20, 90, 0.05, 0.14);
  blotch(ctx, s, s, rng, 'rgba(18,30,58,ALPHA)', 12, 20, 90, 0.06, 0.18);
  noise(ctx, s, s, rng, 10);
  return c;
}
function texMetal(seed = 21, base = [128, 138, 148]) {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, s, s);
  // Brushed-metal streaks with a cool sky reflection.
  for (let i = 0; i < 350; i++) {
    ctx.strokeStyle = `rgba(${rng() > 0.45 ? '240,248,255' : '40,48,58'},${0.04 + rng() * 0.08})`;
    ctx.lineWidth = 0.6 + rng();
    const y = rng() * s, x = rng() * s, l = 20 + rng() * 90;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + (rng() - 0.5) * 2); ctx.stroke();
  }
  blotch(ctx, s, s, rng, 'rgba(255,255,255,ALPHA)', 8, 20, 70, 0.05, 0.14);
  blotch(ctx, s, s, rng, 'rgba(150,92,48,ALPHA)', 5, 5, 24, 0.08, 0.2);
  scratches(ctx, s, s, rng, 26, 'rgba(255,255,255,0.2)');
  noise(ctx, s, s, rng, 6);
  return c;
}
function texCorrugated() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(23);
  for (let x = 0; x < s; x++) {
    const t = (x % 16) / 16;
    const v = Math.sin(t * Math.PI);
    const g = 92 + v * 78;
    ctx.fillStyle = `rgb(${g | 0},${g + 8 | 0},${g + 18 | 0})`;
    ctx.fillRect(x, 0, 1, s);
  }
  blotch(ctx, s, s, rng, 'rgba(255,255,255,ALPHA)', 8, 10, 50, 0.05, 0.14);
  blotch(ctx, s, s, rng, 'rgba(150,92,48,ALPHA)', 8, 6, 30, 0.08, 0.22);
  blotch(ctx, s, s, rng, 'rgba(40,52,68,ALPHA)', 6, 10, 50, 0.06, 0.16);
  noise(ctx, s, s, rng, 6);
  return c;
}
function texWood() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(29);
  // Warm honey oak with clean, readable grain.
  ctx.fillStyle = '#b07a48'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 90; i++) {
    const y = rng() * s;
    ctx.strokeStyle = rng() > 0.5 ? `rgba(92,52,24,${0.12 + rng() * 0.22})` : `rgba(255,214,158,${0.08 + rng() * 0.18})`;
    ctx.lineWidth = 0.6 + rng() * 1.8;
    ctx.beginPath(); ctx.moveTo(0, y);
    for (let x = 0; x <= s; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.035 + i) * 4 + (rng() - 0.5) * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const x = rng() * s, y = rng() * s;
    ctx.strokeStyle = 'rgba(86,46,22,0.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 9, 5, 0, 0, 7); ctx.stroke();
  }
  blotch(ctx, s, s, rng, 'rgba(255,220,170,ALPHA)', 8, 10, 50, 0.05, 0.14);
  blotch(ctx, s, s, rng, 'rgba(80,44,20,ALPHA)', 5, 8, 36, 0.06, 0.16);
  noise(ctx, s, s, rng, 7);
  return c;
}
function texChainlink() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(214,224,234,0.95)'; ctx.lineWidth = 2.2;
  for (let i = -s; i < s * 2; i += 20) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + s, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + s, 0); ctx.lineTo(i, s); ctx.stroke();
  }
  return c;
}
function texFabric() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(33);
  ctx.fillStyle = '#5b6f92'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,30,50,0.12)';
    ctx.fillRect(rng() * s, rng() * s, 2, 1);
  }
  noise(ctx, s, s, rng, 9);
  return c;
}

// ---------------------------------------------------------------------------
// Grayscale height / bump maps (small, tileable, shared across materials)
// ---------------------------------------------------------------------------
function grayGrain(ctx, w, h, rng, amount = 18) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 2 * amount;
    const v = d[i] + n < 0 ? 0 : d[i] + n > 255 ? 255 : d[i] + n;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
}
function grayBlob(ctx, w, h, rng, value, count, rMin, rMax, alpha = 0.35) {
  for (let i = 0; i < count; i++) {
    const x = rng() * w, y = rng() * h, r = rMin + rng() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${value},${value},${value},${alpha})`);
    g.addColorStop(1, `rgba(${value},${value},${value},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function texAsphaltBump() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(301);
  ctx.fillStyle = '#7c7c7c'; ctx.fillRect(0, 0, s, s);
  grayBlob(ctx, s, s, rng, 170, 16, 20, 70, 0.28);
  grayBlob(ctx, s, s, rng, 70, 16, 18, 60, 0.3);
  // raised aggregate chips
  for (let i = 0; i < 2800; i++) {
    const v = 115 + rng() * 105 | 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.22 + rng() * 0.42})`;
    ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 0.4 + rng() * 1.3, 0, 7); ctx.fill();
  }
  cracks(ctx, s, s, rng, 10, 'rgba(18,18,18,0.72)', 86);
  ctx.strokeStyle = 'rgba(205,205,205,0.22)'; ctx.lineWidth = 1.2;
  ctx.strokeRect(38, 168, 116, 46);
  grayGrain(ctx, s, s, rng, 20);
  return c;
}
function texConcreteBump(seed = 311) {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.fillStyle = '#828282'; ctx.fillRect(0, 0, s, s);
  grayBlob(ctx, s, s, rng, 168, 18, 20, 86, 0.22);
  grayBlob(ctx, s, s, rng, 78, 16, 16, 70, 0.22);
  // trowel arcs and pores
  for (let i = 0; i < 26; i++) {
    const x = rng() * s, y = rng() * s, r = 14 + rng() * 46;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(205,205,205,0.16)' : 'rgba(48,48,48,0.18)';
    ctx.lineWidth = 0.8 + rng() * 2;
    ctx.beginPath(); ctx.arc(x, y, r, rng() * 1.4, rng() * 1.4 + 1.2); ctx.stroke();
  }
  for (let i = 0; i < 380; i++) {
    const v = rng() > 0.55 ? 40 : 190;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.2 + rng() * 0.35})`;
    ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 0.5 + rng() * 1.5, 0, 7); ctx.fill();
  }
  // form seams with recessed groove
  ctx.strokeStyle = 'rgba(28,28,28,0.6)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(s, 128); ctx.moveTo(128, 0); ctx.lineTo(128, s); ctx.stroke();
  ctx.strokeStyle = 'rgba(215,215,215,0.2)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, 131); ctx.lineTo(s, 131); ctx.moveTo(131, 0); ctx.lineTo(131, s); ctx.stroke();
  cracks(ctx, s, s, rng, 4, 'rgba(32,32,32,0.62)', 64);
  grayGrain(ctx, s, s, rng, 13);
  return c;
}
function texPlasterBump(seed = 317) {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(seed);
  ctx.fillStyle = '#888888'; ctx.fillRect(0, 0, s, s);
  // stucco pebble relief
  for (let i = 0; i < 2600; i++) {
    const v = 80 + rng() * 125 | 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.16 + rng() * 0.26})`;
    ctx.beginPath(); ctx.ellipse(rng() * s, rng() * s, 1 + rng() * 3, 0.8 + rng() * 2.2, rng() * 3, 0, 7); ctx.fill();
  }
  grayBlob(ctx, s, s, rng, 165, 12, 24, 76, 0.2);
  grayBlob(ctx, s, s, rng, 84, 12, 20, 68, 0.22);
  // trowel sweeps
  for (let i = 0; i < 18; i++) {
    const y = rng() * s;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(205,205,205,0.14)' : 'rgba(52,52,52,0.16)';
    ctx.lineWidth = 1 + rng() * 3;
    ctx.beginPath(); ctx.moveTo(-10, y); ctx.bezierCurveTo(s * 0.3, y + (rng() - 0.5) * 30, s * 0.7, y + (rng() - 0.5) * 30, s + 10, y + (rng() - 0.5) * 16); ctx.stroke();
  }
  cracks(ctx, s, s, rng, 4, 'rgba(38,38,38,0.55)', 58);
  grayGrain(ctx, s, s, rng, 16);
  return c;
}
function texWoodBump() {
  const s = 256, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(323);
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
  // plank seams
  for (const y of [0, 64, 128, 192]) {
    ctx.fillStyle = 'rgba(20,20,20,0.62)'; ctx.fillRect(0, y, s, 3);
    ctx.fillStyle = 'rgba(205,205,205,0.18)'; ctx.fillRect(0, y + 3, s, 1.2);
  }
  // grain ridges running along X, matching the colour wood texture
  for (let i = 0; i < 140; i++) {
    const y = rng() * s, depth = rng() > 0.5 ? 198 : 54;
    ctx.strokeStyle = `rgba(${depth},${depth},${depth},${0.1 + rng() * 0.22})`;
    ctx.lineWidth = 0.6 + rng() * 2.2;
    ctx.beginPath(); ctx.moveTo(0, y);
    for (let x = 0; x <= s; x += 24) ctx.lineTo(x, y + Math.sin(x * 0.04 + i * 1.7) * 3.2 + (rng() - 0.5) * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const x = rng() * s, y = rng() * s;
    ctx.strokeStyle = 'rgba(26,26,26,0.5)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(x, y, 11, 5, 0, 0, 7); ctx.stroke();
  }
  grayGrain(ctx, s, s, rng, 9);
  return c;
}
function texMetalBump() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(331);
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 380; i++) {
    const y = rng() * s, x = rng() * s, l = 14 + rng() * 70;
    const v = rng() > 0.5 ? 210 : 48;
    ctx.strokeStyle = `rgba(${v},${v},${v},${0.08 + rng() * 0.16})`;
    ctx.lineWidth = 0.5 + rng() * 1.2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + (rng() - 0.5) * 1.5); ctx.stroke();
  }
  // rivet dimples
  for (let gy = 16; gy < s; gy += 32) for (let gx = 16; gx < s; gx += 32) {
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, 5);
    g.addColorStop(0, 'rgba(225,225,225,0.5)'); g.addColorStop(0.55, 'rgba(120,120,120,0.2)'); g.addColorStop(1, 'rgba(40,40,40,0)');
    ctx.fillStyle = g; ctx.fillRect(gx - 5, gy - 5, 10, 10);
  }
  grayBlob(ctx, s, s, rng, 55, 6, 8, 26, 0.2);
  grayGrain(ctx, s, s, rng, 9);
  return c;
}
function texCorrugatedBump() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(337);
  for (let x = 0; x < s; x++) {
    const v = 128 + Math.sin(((x % 16) / 16) * Math.PI * 2) * 84;
    ctx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`;
    ctx.fillRect(x, 0, 1, s);
  }
  grayBlob(ctx, s, s, rng, 70, 6, 8, 26, 0.22);
  grayGrain(ctx, s, s, rng, 8);
  return c;
}
function texFabricBump() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d');
  ctx.fillStyle = '#7e7e7e'; ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 4) {
    ctx.fillStyle = 'rgba(205,205,205,0.34)'; ctx.fillRect(0, y, s, 2);
    ctx.fillStyle = 'rgba(42,42,42,0.28)'; ctx.fillRect(0, y + 2, s, 1);
  }
  for (let x = 0; x < s; x += 4) {
    ctx.fillStyle = 'rgba(35,35,35,0.3)'; ctx.fillRect(x, 0, 1, s);
    ctx.fillStyle = 'rgba(190,190,190,0.18)'; ctx.fillRect(x + 2, 0, 1, s);
  }
  return c;
}
function texPaintBump() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(347);
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
  grayBlob(ctx, s, s, rng, 162, 14, 6, 24, 0.22);
  grayBlob(ctx, s, s, rng, 76, 12, 4, 20, 0.2);
  scratches(ctx, s, s, rng, 26, 'rgba(205,205,205,0.2)');
  grayGrain(ctx, s, s, rng, 14);
  return c;
}
function texRubberBump() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(353);
  ctx.fillStyle = '#7e7e7e'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 1500; i++) {
    const v = 80 + rng() * 110 | 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.18 + rng() * 0.28})`;
    ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 0.6 + rng() * 1.7, 0, 7); ctx.fill();
  }
  // shallow tread lines
  for (let y = 0; y < s; y += 24) {
    ctx.strokeStyle = 'rgba(30,30,30,0.28)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
  }
  grayGrain(ctx, s, s, rng, 12);
  return c;
}
function texCardboardBump() {
  const s = 128, c = C(s, s), ctx = c.getContext('2d'), rng = mulberry32(359);
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 6) {
    ctx.fillStyle = 'rgba(190,190,190,0.18)'; ctx.fillRect(x, 0, 2, s);
    ctx.fillStyle = 'rgba(58,58,58,0.18)'; ctx.fillRect(x + 3, 0, 1, s);
  }
  grayBlob(ctx, s, s, rng, 60, 6, 8, 28, 0.22);
  grayGrain(ctx, s, s, rng, 10);
  return c;
}

// ---------------------------------------------------------------------------
// Signs, posters, screens, decals
// ---------------------------------------------------------------------------
function texSign({ w = 512, h = 192, bg = '#1c4a8a', fg = '#fff8e8', accent = '#ffc928', lines = [], border = true, transparent = false, wear = 0.25, seed = 1, stripe = 'left' }) {
  const c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(seed);
  if (!transparent) {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.45, 'rgba(255,255,255,0.02)'); g.addColorStop(1, 'rgba(0,18,48,0.22)');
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
    for (let i = 0; i < 18 * wear * 4; i++) {
      ctx.fillStyle = `rgba(8,18,34,${0.04 + rng() * 0.08})`;
      ctx.beginPath(); ctx.arc(rng() * w, rng() * h, 1 + rng() * 7, 0, 7); ctx.fill();
    }
    scratches(ctx, w, h, rng, 10 * wear * 3, 'rgba(255,250,232,0.18)');
    blotch(ctx, w, h, rng, 'rgba(255,240,200,ALPHA)', 5, 20, 70, 0.04, 0.12);
  }
  return c;
}

function texPosterMissing() {
  const w = 300, h = 440, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(41);
  ctx.fillStyle = '#f6efdc'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffc928'; ctx.fillRect(0, 0, w, 12);
  blotch(ctx, w, h, rng, 'rgba(190,150,86,ALPHA)', 10, 20, 110, 0.06, 0.2);
  ctx.fillStyle = '#1b2c4c'; ctx.textAlign = 'center';
  ctx.font = `900 64px ${SANS}`; ctx.fillText('MISSING', w / 2, 70);
  ctx.font = `600 15px ${MONO}`; ctx.fillText('PRECINCT 13 — CASE 0413', w / 2, 95);
  // portrait box
  ctx.fillStyle = '#3d6aa8'; ctx.fillRect(60, 112, 180, 190);
  const g = ctx.createRadialGradient(w / 2, 200, 10, w / 2, 220, 130);
  g.addColorStop(0, 'rgba(190,220,250,0.55)'); g.addColorStop(1, 'rgba(20,44,84,0.12)');
  ctx.fillStyle = g; ctx.fillRect(60, 112, 180, 190);
  ctx.fillStyle = '#1b2a44';
  ctx.beginPath(); ctx.ellipse(w / 2, 195, 38, 46, 0, 0, 7); ctx.fill(); // head
  ctx.beginPath(); ctx.moveTo(88, 302); ctx.quadraticCurveTo(150, 225, 212, 302); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,244,214,0.9)'; ctx.fillRect(95, 183, 22, 5); ctx.fillRect(135, 183, 22, 5);
  ctx.fillStyle = '#1b2c4c'; ctx.font = `800 25px ${SANS}`; ctx.fillText('DET. MARCUS HALE', w / 2, 334);
  ctx.font = `600 14px ${MONO}`; ctx.fillText('LAST SEEN: 12TH & VINE — 01:40', w / 2, 355);
  ctx.font = `600 13px ${MONO}`; ctx.fillText('IF SEEN DO NOT APPROACH', w / 2, 374);
  ctx.font = `700 12px ${MONO}`; ctx.fillStyle = '#b3261e'; ctx.fillText('HE MAY NOT BE ALONE', w / 2, 392);
  // tear tabs
  ctx.strokeStyle = '#8f8a7a'; ctx.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    ctx.strokeRect(10 + i * 31.5, 405, 31.5, 30);
    ctx.save(); ctx.translate(25 + i * 31.5, 428); ctx.fillStyle = '#3a4a62'; ctx.font = `600 8px ${MONO}`; ctx.fillText('x4413', 0, 0); ctx.restore();
  }
  noise(ctx, w, h, rng, 5);
  return c;
}
function texPosterCurfew() {
  const w = 360, h = 480, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(43);
  ctx.fillStyle = '#f4edd9'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1d4f91'; ctx.fillRect(0, 0, w, 92);
  ctx.fillStyle = '#ffc928'; ctx.fillRect(0, 92, w, 9);
  ctx.fillStyle = '#fff8e8'; ctx.textAlign = 'center';
  ctx.font = `900 44px ${SANS}`; ctx.fillText('CITY OF CALDER', w / 2, 46);
  ctx.font = `600 15px ${MONO}`; ctx.fillText('OFFICE OF EMERGENCY MANAGEMENT', w / 2, 74);
  ctx.fillStyle = '#1b2c4c'; ctx.font = `900 52px ${SANS}`; ctx.fillText('CURFEW', w / 2, 166);
  ctx.font = `800 24px ${SANS}`; ctx.fillText('SECTOR 13 — 22:00 TO 06:00', w / 2, 203);
  ctx.font = `600 16px ${MONO}`;
  const lines = ['All residents must remain indoors.', 'Do not open your door after dark.', 'If you hear knocking, do not answer.', 'If a voice you know asks to enter,', 'verify the number of shadows first.', '', 'REPORT SUSPICIOUS LIGHT SOURCES', 'TO THE 13TH PRECINCT BY RADIO.'];
  lines.forEach((l, i) => { ctx.fillStyle = l === 'verify the number of shadows first.' ? '#c92a2a' : '#26364e'; ctx.fillText(l, w / 2, 248 + i * 24); });
  ctx.strokeStyle = '#2a4a7a'; ctx.lineWidth = 3; ctx.strokeRect(22, 22, w - 44, h - 44);
  blotch(ctx, w, h, rng, 'rgba(190,150,86,ALPHA)', 8, 20, 100, 0.05, 0.16);
  noise(ctx, w, h, rng, 5);
  return c;
}
function texPosterBiohazard() {
  const w = 320, h = 320, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(47);
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1a1a14'; ctx.textAlign = 'center';
  ctx.font = `900 82px ${SANS}`; ctx.fillText('BIOHAZARD', w / 2, 92);
  ctx.fillRect(28, 112, w - 56, 5);
  // biohazard-ish trefoil
  ctx.save(); ctx.translate(w / 2, 200);
  for (let i = 0; i < 3; i++) {
    ctx.rotate((Math.PI * 2) / 3);
    ctx.beginPath(); ctx.arc(0, -29, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0, -34, 17, 0, 7); ctx.fill();
    ctx.fillStyle = '#1a1a14';
  }
  ctx.beginPath(); ctx.arc(0, 0, 16, 0, 7); ctx.fill();
  ctx.restore();
  ctx.font = `800 23px ${SANS}`; ctx.fillText('AUTHORIZED PERSONNEL ONLY', w / 2, 272);
  ctx.font = `600 13px ${MONO}`; ctx.fillText('CONTAMINATION LEVEL: UNKNOWN', w / 2, 296);
  blotch(ctx, w, h, rng, 'rgba(50,30,10,ALPHA)', 10, 15, 70, 0.1, 0.3);
  noise(ctx, w, h, rng, 7);
  return c;
}
function texGraffiti(text, { w = 1024, h = 320, color = '#e63946', size = 160, seed = 51, sub = '' } = {}) {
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
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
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
    ctx.fillStyle = `rgba(${170 + rng() * 40 | 0},${24 + rng() * 12 | 0},${20 | 0},0.82)`;
    ctx.beginPath(); ctx.ellipse(0, 0, 28, 34, 0, 0, 7); ctx.fill();
    for (let f = 0; f < 4; f++) {
      ctx.beginPath(); ctx.ellipse(-21 + f * 14, -44 - (f === 1 || f === 2 ? 6 : 0), 7, 22, (f - 1.5) * 0.1, 0, 7); ctx.fill();
    }
    ctx.beginPath(); ctx.ellipse(-34, 4, 8, 17, -0.8, 0, 7); ctx.fill();
    // drag streak
    const g = ctx.createLinearGradient(0, 30, 0, 170);
    g.addColorStop(0, 'rgba(180,28,22,0.55)'); g.addColorStop(1, 'rgba(180,28,22,0)');
    ctx.fillStyle = g; ctx.fillRect(-30, 28, 12 + rng() * 20, 100 + rng() * 40);
    ctx.restore();
  }
  return c;
}
function texTally() {
  const w = 512, h = 256, c = C(w, h), ctx = c.getContext('2d'), rng = mulberry32(61);
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(180,28,22,0.85)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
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
    g.addColorStop(0, `rgba(${132 + rng() * 34 | 0},${14 + rng() * 8 | 0},10,0.92)`);
    g.addColorStop(0.7, 'rgba(92,10,8,0.75)'); g.addColorStop(1, 'rgba(80,8,6,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * (0.8 + rng() * 0.7), r * (0.7 + rng() * 0.6), rng() * 3, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 38; i++) {
    const a = rng() * 7, d = 32 + rng() * 82, r = 1.5 + rng() * 7.5;
    ctx.fillStyle = `rgba(${120 + rng() * 35 | 0},14,10,${0.5 + rng() * 0.4})`;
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
    ctx.fillStyle = '#0c2a58'; ctx.fillRect(0, 0, w, h);
    const bars = ['#f2f2f2', '#ffe14a', '#3fe0e0', '#4be06a', '#e86ae8', '#ff5a4a', '#4a7bff'];
    bars.forEach((b, i) => { ctx.fillStyle = b; ctx.fillRect(i * (w / 7), 0, w / 7 + 1, 48); });
    ctx.fillStyle = '#1a4f9c'; ctx.fillRect(0, 48, w, 210);
    ctx.fillStyle = '#fff8e8'; ctx.textAlign = 'center';
    ctx.font = `900 46px ${SANS}`; ctx.fillText('EMERGENCY BROADCAST', w / 2, 112);
    ctx.font = `800 32px ${SANS}`; ctx.fillStyle = '#ffc928'; ctx.fillText('REMAIN INDOORS', w / 2, 158);
    ctx.font = `600 17px ${MONO}`; ctx.fillStyle = '#fff8e8'; ctx.fillText('SECTOR 13 IS UNDER QUARANTINE', w / 2, 200);
    ctx.fillStyle = '#c92a2a'; ctx.fillRect(0, 258, w, 62);
    ctx.fillStyle = '#fff3e0'; ctx.font = `800 24px ${MONO}`; ctx.fillText('DO NOT OPEN THE CELLS', w / 2, 297);
    for (let y = 0; y < h; y += 4) { ctx.fillStyle = 'rgba(0,10,30,0.16)'; ctx.fillRect(0, y, w, 1); }
    // glitch bands
    for (let i = 0; i < 7; i++) { const y = rng() * h; ctx.fillStyle = `rgba(255,255,255,${0.06 + rng() * 0.12})`; ctx.fillRect(rng() * 180 - 100, y, 200 + rng() * 300, 2 + rng() * 6); }
  } else if (type === 'cctv') {
    ctx.fillStyle = '#0d1c18'; ctx.fillRect(0, 0, w, h);
    const names = ['CAM 04 — LOBBY', 'CAM 07 — HOLDING', 'CAM 11 — MORGUE', 'CAM 13 — CORRIDOR'];
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 256, y = Math.floor(i / 2) * 160;
      ctx.fillStyle = '#16302a'; ctx.fillRect(x + 4, y + 4, 248, 152);
      // garbled shapes
      for (let k = 0; k < 22; k++) {
        ctx.fillStyle = `rgba(${130 + rng() * 80 | 0},${160 + rng() * 70 | 0},${130 + rng() * 60 | 0},${0.08 + rng() * 0.2})`;
        ctx.fillRect(x + 8 + rng() * 214, y + 18 + rng() * 118, 8 + rng() * 55, 2 + rng() * 18);
      }
      // figure
      ctx.fillStyle = 'rgba(8,16,14,0.88)';
      ctx.beginPath(); ctx.ellipse(x + 80 + i * 32, y + 92, 13, 16, 0, 0, 7); ctx.fill();
      ctx.fillRect(x + 64 + i * 32, y + 106, 32, 40);
      ctx.fillStyle = '#c8ffe6'; ctx.font = `600 13px ${MONO}`; ctx.textAlign = 'left'; ctx.fillText(names[i], x + 12, y + 24);
      if (i !== 0) { ctx.fillStyle = '#ffc928'; ctx.textAlign = 'right'; ctx.fillText('SIGNAL LOST', x + 244, y + 146); }
      for (let sy = 0; sy < 152; sy += 3) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(x + 4, y + 4 + sy, 248, 1); }
    }
  } else {
    // server terminal
    ctx.fillStyle = '#062018'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7dffc0'; ctx.font = `600 17px ${MONO}`; ctx.textAlign = 'left';
    const rows = ['NW13 RELAY // NODE 07', '> LINK: DEGRADED', '> CARRIER: 02:13:07', '> VOICE PATTERN: UNKNOWN', '> PLAYBACK: [11m 06s]', '  "...it is still recording..."', '> UPLINK ......... STANDBY', '> DO NOT DISCONNECT', '> _'];
    rows.forEach((r, i) => { ctx.fillStyle = i === 5 ? '#ffc928' : '#7dffc0'; ctx.fillText(r, 26, 42 + i * 31); });
    for (let y = 0; y < h; y += 4) { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, y, w, 1); }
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
    asphalt: texAsphalt(), concrete: texConcrete([156, 160, 162], 2), concreteDark: texConcrete([112, 118, 124], 3),
    plaster: texPlaster(4), plasterDark: texPlaster(6), brick: texBrick(), brickBump: texBrickBump(),
    lobbyTile: texTiles('lobby'), morgueTile: texTiles('morgue'), tileBump4: texTileBump(4), tileBump8: texTileBump(8),
    ceiling: texCeiling(), carpet: texCarpet(), metal: texMetal(21), metalPainted: texMetal(25, [78, 128, 134]),
    corrugated: texCorrugated(), wood: texWood(), chainlink: texChainlink(), fabric: texFabric(),
    asphaltBump: texAsphaltBump(), concreteBump: texConcreteBump(311), concreteBumpDark: texConcreteBump(313),
    plasterBump: texPlasterBump(317), woodBump: texWoodBump(), metalBump: texMetalBump(),
    corrugatedBump: texCorrugatedBump(), fabricBump: texFabricBump(), paintBump: texPaintBump(),
    rubberBump: texRubberBump(), cardboardBump: texCardboardBump(),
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
    asphaltBump: make(canvases.asphaltBump, { srgb: false }), concreteBump: make(canvases.concreteBump, { srgb: false }),
    concreteBumpDark: make(canvases.concreteBumpDark, { srgb: false }), plasterBump: make(canvases.plasterBump, { srgb: false }),
    woodBump: make(canvases.woodBump, { srgb: false }), metalBump: make(canvases.metalBump, { srgb: false }),
    corrugatedBump: make(canvases.corrugatedBump, { srgb: false }), fabricBump: make(canvases.fabricBump, { srgb: false }),
    paintBump: make(canvases.paintBump, { srgb: false }), rubberBump: make(canvases.rubberBump, { srgb: false }),
    cardboardBump: make(canvases.cardboardBump, { srgb: false }),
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

  makeSignTex('precinct', { w: 1024, h: 300, bg: '#1a4a8c', fg: '#fff8e8', accent: '#ffc928', lines: [
    { text: 'CALDER POLICE DEPARTMENT', y: 0.23, size: 32, color: '#cfe4ff', spacing: 4, mono: true, weight: 600 },
    { text: 'PRECINCT 13', y: 0.62, size: 150, spacing: 4 },
    { text: 'NIGHT WATCH — SECTOR 13', y: 0.86, size: 26, color: '#ffc928', spacing: 5, mono: true, weight: 600 },
  ], border: true, wear: 0.25, seed: 200 });
  makeSignTex('lobby', { w: 512, h: 144, bg: '#1d4f91', accent: '#ffc928', lines: [{ text: 'LOBBY', y: 0.52, size: 82, spacing: 8 }] }, true);
  makeSignTex('bullpen', { w: 512, h: 144, bg: '#1d4f91', accent: '#ffc928', lines: [{ text: 'BULLPEN', y: 0.52, size: 78, spacing: 6 }] }, true);
  makeSignTex('evidence', { w: 512, h: 144, bg: '#1d4f91', accent: '#ffc928', lines: [{ text: 'EVIDENCE LOCKUP', y: 0.52, size: 60, spacing: 3 }] });
  makeSignTex('briefing', { w: 512, h: 144, bg: '#1d4f91', accent: '#ffc928', lines: [{ text: 'BRIEFING ROOM', y: 0.52, size: 60, spacing: 3 }] });
  makeSignTex('holding', { w: 512, h: 144, bg: '#8a3a2a', accent: '#ffb347', lines: [{ text: 'HOLDING BLOCK', y: 0.52, size: 64, spacing: 3 }] });
  makeSignTex('morgue', { w: 512, h: 144, bg: '#1f6a78', accent: '#9ff3ee', lines: [{ text: 'MORGUE', y: 0.52, size: 74, spacing: 7 }] });
  makeSignTex('armory', { w: 512, h: 144, bg: '#3a4a2a', accent: '#ffc928', lines: [{ text: 'ARMORY', y: 0.52, size: 80, spacing: 7 }] });
  makeSignTex('archive', { w: 512, h: 144, bg: '#1f5a6a', accent: '#8ff5d0', lines: [{ text: 'ARCHIVE / SERVERS', y: 0.52, size: 55, spacing: 3 }] });
  makeSignTex('exit', { w: 384, h: 128, bg: '#147a4a', fg: '#f0fff6', accent: '#9dffc8', lines: [{ text: 'EXIT  →', y: 0.52, size: 76, spacing: 4 }], wear: 0.08 });
  makeSignTex('authorized', { w: 512, h: 112, bg: '#f4eedc', fg: '#1b2c4c', accent: '#c92a2a', lines: [{ text: 'AUTHORIZED PERSONNEL ONLY', y: 0.52, size: 46, spacing: 1 }], wear: 0.25, border: true, seed: 206 });
  makeSignTex('curfewSmall', { w: 512, h: 120, bg: '#ffc928', fg: '#1b2c4c', accent: '#1b2c4c', lines: [{ text: 'CURFEW IN EFFECT — 22:00', y: 0.5, size: 46, spacing: 1 }], wear: 0.2, border: false });
  makeSignTex('noEntry', { w: 512, h: 144, bg: '#c92a2a', fg: '#fff3e0', accent: '#7a1512', lines: [{ text: 'DO NOT ENTER', y: 0.52, size: 74, spacing: 3 }], wear: 0.3 });
  makeSignTex('containment', { w: 600, h: 220, bg: '#1a3f78', fg: '#fff8e8', accent: '#ffc928', lines: [
    { text: 'CITY OF CALDER — OFFICE OF EMERGENCY MANAGEMENT', y: 0.24, size: 24, mono: true, weight: 600, color: '#cfe4ff', spacing: 2 },
    { text: 'SECTOR 13 QUARANTINE', y: 0.56, size: 74, spacing: 3 },
    { text: 'NO ENTRY WITHOUT SRT ESCORT', y: 0.82, size: 24, mono: true, weight: 600, color: '#ffc928', spacing: 3 },
  ], wear: 0.22, seed: 208 });
  makeSignTex('calder', { w: 768, h: 150, bg: '#1f5aa8', fg: '#fff8e8', accent: '#ffc928', lines: [{ text: 'CALDER POLICE DEPARTMENT', y: 0.52, size: 66, spacing: 4 }], wear: 0.3, border: false, seed: 210 });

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
    noOneLeaves: u(texGraffiti('NO ONE LEAVES\nAFTER MIDNIGHT', { seed: 111, color: '#e63946', size: 140 }), { srgb: true }),
    theyHear: u(texGraffiti('THEY HEAR\nthe light'.toUpperCase(), { seed: 113, color: '#ff5a36', size: 150 }), { srgb: true }),
    thirteen: u(texGraffiti('13', { w: 512, h: 320, seed: 115, color: '#ffb703', size: 260 }), { srgb: true }),
    stillRecording: u(texGraffiti('IT IS STILL\nRECORDING', { seed: 117, color: '#ff4d6d', size: 140 }), { srgb: true }),
    wakeUp: u(texGraffiti('WAKE UP', { w: 768, h: 256, seed: 119, color: '#f72585', size: 200 }), { srgb: true }),
    handprints: u(texHandprints(), { srgb: true }),
    tally: u(texTally(), { srgb: true }),
  };

  // -------------------------------------------------------------------------
  // Materials
  // -------------------------------------------------------------------------
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const mats = {
    asphalt: std({ map: tex.asphalt, bumpMap: tex.asphaltBump, bumpScale: 0.9, roughness: 0.86, metalness: 0.08, color: 0xc8d0dc }),
    concrete: std({ map: tex.concrete, bumpMap: tex.concreteBump, bumpScale: 0.7, roughness: 0.9, metalness: 0.02, color: 0xdfe2e4 }),
    concreteDark: std({ map: tex.concreteDark, bumpMap: tex.concreteBumpDark, bumpScale: 0.7, roughness: 0.92, metalness: 0.02, color: 0xc2c8ce }),
    concreteWall: std({ map: tex.concrete, bumpMap: tex.concreteBump, bumpScale: 0.85, roughness: 0.94, metalness: 0.02, color: 0xb8c0c6 }),
    plaster: std({ map: tex.plaster, bumpMap: tex.plasterBump, bumpScale: 0.85, roughness: 0.92, metalness: 0.0, color: 0xf0ead8 }),
    plasterDark: std({ map: tex.plasterDark, bumpMap: tex.plasterBump, bumpScale: 0.85, roughness: 0.94, metalness: 0.0, color: 0xc8cfc8 }),
    brick: std({ map: tex.brick, bumpMap: tex.brickBump, bumpScale: 1.4, roughness: 0.93, metalness: 0.0, color: 0xf2d8c4 }),
    lobbyFloor: std({ map: tex.lobbyTile, bumpMap: tex.tileBump4, bumpScale: 0.8, roughness: 0.55, metalness: 0.08, color: 0xf0ede4 }),
    morgueFloor: std({ map: tex.morgueTile, bumpMap: tex.tileBump8, bumpScale: 0.7, roughness: 0.46, metalness: 0.1, color: 0xd8ecea }),
    ceiling: std({ map: tex.ceiling, bumpMap: tex.plasterBump, bumpScale: 0.55, roughness: 0.95, metalness: 0.0, color: 0xe8e2d4 }),
    carpet: std({ map: tex.carpet, bumpMap: tex.fabricBump, bumpScale: 0.75, roughness: 1.0, metalness: 0.0, color: 0x8fa8d8 }),
    metal: std({ map: tex.metal, bumpMap: tex.metalBump, bumpScale: 0.55, roughness: 0.45, metalness: 0.75, color: 0xc8d2dc }),
    metalBlack: std({ color: 0x2a3038, roughness: 0.46, metalness: 0.7, bumpMap: tex.metalBump, bumpScale: 0.35 }),
    metalWhite: std({ color: 0xe2e6e8, roughness: 0.52, metalness: 0.35, bumpMap: tex.paintBump, bumpScale: 0.3 }),
    metalPainted: std({ map: tex.metalPainted, bumpMap: tex.metalBump, bumpScale: 0.5, roughness: 0.62, metalness: 0.35, color: 0x9ad0cc }),
    corrugated: std({ map: tex.corrugated, bumpMap: tex.corrugatedBump, bumpScale: 1.3, roughness: 0.58, metalness: 0.55, color: 0xc8d6e2 }),
    wood: std({ map: tex.wood, bumpMap: tex.woodBump, bumpScale: 0.8, roughness: 0.72, metalness: 0.02, color: 0xe0b888 }),
    woodDark: std({ map: tex.wood, bumpMap: tex.woodBump, bumpScale: 0.85, roughness: 0.78, metalness: 0.02, color: 0xa88868 }),
    fabric: std({ map: tex.fabric, bumpMap: tex.fabricBump, bumpScale: 0.7, roughness: 0.95, metalness: 0, color: 0xb8c4d8 }),
    fabricDark: std({ color: 0x2a3340, roughness: 0.96, metalness: 0, bumpMap: tex.fabricBump, bumpScale: 0.65 }),
    fabricTan: std({ color: 0xb89a70, roughness: 0.92, metalness: 0, bumpMap: tex.fabricBump, bumpScale: 0.65 }),
    fabricTanDark: std({ color: 0x7a6650, roughness: 0.92, metalness: 0, bumpMap: tex.fabricBump, bumpScale: 0.65 }),
    plasticDark: std({ color: 0x2c3440, roughness: 0.7, metalness: 0.05, bumpMap: tex.paintBump, bumpScale: 0.35 }),
    plasticTan: std({ color: 0xc4aa80, roughness: 0.75, metalness: 0.03, bumpMap: tex.paintBump, bumpScale: 0.35 }),
    plasticWhite: std({ color: 0xf0f0ea, roughness: 0.6, metalness: 0.02, bumpMap: tex.paintBump, bumpScale: 0.3 }),
    plasticBlue: std({ color: 0x3f7fc4, roughness: 0.55, metalness: 0.05, bumpMap: tex.paintBump, bumpScale: 0.3 }),
    plasticRed: std({ color: 0xd63a32, roughness: 0.55, metalness: 0.05, bumpMap: tex.paintBump, bumpScale: 0.3 }),
    rubber: std({ color: 0x22262c, roughness: 0.95, metalness: 0, bumpMap: tex.rubberBump, bumpScale: 0.8 }),
    glassDark: std({ color: 0x1c3a52, roughness: 0.12, metalness: 0.65, transparent: true, opacity: 0.72, emissive: 0x2a5a7a, emissiveIntensity: 0.35 }),
    glassLitWarm: std({ color: 0xffd28a, roughness: 0.2, metalness: 0.2, emissive: 0xffb45e, emissiveIntensity: 0.55 }),
    glassLitRed: std({ color: 0xff6a4a, roughness: 0.2, metalness: 0.2, emissive: 0xff3a22, emissiveIntensity: 0.5 }),
    paper: std({ color: 0xf2eedf, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, bumpMap: tex.paintBump, bumpScale: 0.25 }),
    paperYellow: std({ color: 0xffd23f, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, bumpMap: tex.paintBump, bumpScale: 0.25 }),
    cardboard: std({ color: 0xc49a6c, roughness: 0.95, metalness: 0, bumpMap: tex.cardboardBump, bumpScale: 0.7 }),
    chainlink: new THREE.MeshBasicMaterial({ map: tex.chainlink, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, color: 0xd0d8e0, fog: true }),
    glassBottle: std({ color: 0x3a8a6a, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6 }),
    orange: std({ color: 0xff7a1a, roughness: 0.7, metalness: 0.0, bumpMap: tex.paintBump, bumpScale: 0.35 }),
    blueTarp: std({ color: 0x2f6fb5, roughness: 0.85, metalness: 0, bumpMap: tex.fabricBump, bumpScale: 0.65 }),
    hazardYellow: std({ color: 0xffc928, roughness: 0.7, metalness: 0.1, bumpMap: tex.paintBump, bumpScale: 0.35 }),
    white: std({ color: 0xf5f3ea, roughness: 0.65, metalness: 0.02, bumpMap: tex.paintBump, bumpScale: 0.3 }),
    blood: std({ color: 0x8a1414, roughness: 0.35, metalness: 0.1 }),
    skin: std({ color: 0xc08a6a, roughness: 0.82, metalness: 0 }),
    // emissive materials (no real lights, but read as light sources)
    emitWarm: new THREE.MeshBasicMaterial({ color: 0xffe2ad, toneMapped: false }),
    emitCool: new THREE.MeshBasicMaterial({ color: 0xbfe9ff, toneMapped: false }),
    emitRed: new THREE.MeshBasicMaterial({ color: 0xff2a1c, toneMapped: false }),
    emitGreen: new THREE.MeshBasicMaterial({ color: 0x62ffa6, toneMapped: false }),
    emitAmber: new THREE.MeshBasicMaterial({ color: 0xffae2b, toneMapped: false }),
    emitBlue: new THREE.MeshBasicMaterial({ color: 0x3e8bff, toneMapped: false }),
    emitDimWarm: new THREE.MeshBasicMaterial({ color: 0x9a7a52, toneMapped: false }),
    emitDimCool: new THREE.MeshBasicMaterial({ color: 0x5a7484, toneMapped: false }),
    emitWhite: new THREE.MeshBasicMaterial({ color: 0xfffaf0, toneMapped: false }),
    emitOff: new THREE.MeshBasicMaterial({ color: 0x2a3038, toneMapped: false }),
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
  // CC0 Poly Haven PBR sets upgrade the main city surfaces (real asphalt, concrete, brick, plaster, wood, metal, fabric).
  applyPBR(mats.asphalt, 'asphalt', 1, 1, { color: 0xdfe6ee, normalScale: 0.9, roughness: 1.0 });
  applyPBR(mats.concrete, 'concrete', 1, 1, { color: 0xf2f4f6, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.concreteDark, 'concrete', 1, 1, { color: 0xcfd5da, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.concreteWall, 'concrete', 1, 1, { color: 0xd6dce2, normalScale: 0.9, roughness: 1.0 });
  applyPBR(mats.plaster, 'plaster', 1, 1, { color: 0xffffff, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.plasterDark, 'plaster', 1, 1, { color: 0xd6dcd4, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.brick, 'brick', 1, 1, { color: 0xffffff, normalScale: 1.0, roughness: 1.0 });
  applyPBR(mats.metal, 'metal', 1, 1, { color: 0xd2dbe4, normalScale: 0.7, roughness: 1.0, metalness: 0.75 });
  applyPBR(mats.metalBlack, { nor: 'metal', rough: 'metal' }, 1, 1, { normalScale: 0.5, roughness: 1.0 });
  applyPBR(mats.metalWhite, { nor: 'metal', rough: 'metal' }, 1, 1, { normalScale: 0.4, roughness: 1.0 });
  applyPBR(mats.metalPainted, { nor: 'metal', rough: 'metal' }, 1, 1, { normalScale: 0.5, roughness: 1.0 });
  applyPBR(mats.corrugated, 'corrugated', 1, 1, { color: 0xffffff, normalScale: 0.9, roughness: 1.0, metalness: 0.55 });
  applyPBR(mats.wood, 'wood', 1, 1, { color: 0xffffff, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.woodDark, 'wood', 1, 1, { color: 0xc09a72, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.fabric, 'fabric', 1, 1, { color: 0xffffff, normalScale: 0.7, roughness: 1.0 });
  applyPBR(mats.fabricDark, { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, 1, 1, { color: 0x46566e, normalScale: 0.7, roughness: 1.0 });
  applyPBR(mats.fabricTan, { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, 1, 1, { color: 0xd8b88a, normalScale: 0.7, roughness: 1.0 });
  applyPBR(mats.fabricTanDark, { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, 1, 1, { color: 0x9a8468, normalScale: 0.7, roughness: 1.0 });
  applyPBR(mats.carpet, { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, 1, 1, { color: 0x9fb8e8, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.blueTarp, { diff: 'fabric_gray', nor: 'fabric', rough: 'fabric' }, 1, 1, { color: 0x3f86d0, normalScale: 0.8, roughness: 1.0 });
  applyPBR(mats.rubber, 'rubber', 1, 1, { color: 0xffffff, normalScale: 0.8, roughness: 1.0 });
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
