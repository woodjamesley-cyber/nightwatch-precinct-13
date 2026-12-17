// Renders the NIGHTWATCH app icon and adaptive foreground from SVG to PNG (run once; outputs go in assets/).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fontUrl = 'file://' + path.join(root, 'node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-900-normal.woff2');
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });

const motif = (dark) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="bg" cx="50%" cy="44%" r="72%">
      <stop offset="0%" stop-color="${dark ? '#16242f' : '#0b1218'}"/>
      <stop offset="58%" stop-color="${dark ? '#0a1218' : '#060b10'}"/>
      <stop offset="100%" stop-color="#030609"/>
    </radialGradient>
    <linearGradient id="amber" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffd34a"/><stop offset="55%" stop-color="#f2b705"/><stop offset="100%" stop-color="#c48f00"/>
    </linearGradient>
    <radialGradient id="red" cx="42%" cy="38%" r="65%">
      <stop offset="0%" stop-color="#ff8a7f"/><stop offset="45%" stop-color="#ff3b30"/><stop offset="100%" stop-color="#a8130b"/>
    </radialGradient>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="26"/></filter>
    <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>
    <pattern id="scan" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="4" fill="#ffffff" opacity=".035"/></pattern>
  </defs>
  ${dark ? `<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#scan)"/>
  <g opacity=".16" stroke="#f2b705" stroke-width="2" fill="none">
    <path d="M0 190 H1024 M0 834 H1024 M190 0 V1024 M834 0 V1024"/>
  </g>` : ''}
  <!-- viewfinder corner brackets -->
  <g stroke="url(#amber)" stroke-width="30" stroke-linecap="square" fill="none" opacity=".95">
    <path d="M214 322 V236 H300"/><path d="M724 236 H810 V322"/>
    <path d="M214 702 V788 H300"/><path d="M724 788 H810 V702"/>
  </g>
  <!-- bodycam lens ring -->
  <circle cx="512" cy="500" r="312" fill="none" stroke="#f2b705" stroke-width="16" opacity=".28" filter="url(#soft)"/>
  <circle cx="512" cy="500" r="312" fill="none" stroke="url(#amber)" stroke-width="38"/>
  <circle cx="512" cy="500" r="262" fill="none" stroke="#f2b705" stroke-width="6" opacity=".45" stroke-dasharray="4 22"/>
  <!-- N W -->
  <text x="512" y="616" text-anchor="middle" font-family="Barlow Condensed, Arial Black, sans-serif" font-weight="900" font-size="356" letter-spacing="10" fill="#f3f7fa" stroke="#050a0e" stroke-width="8" paint-order="stroke">NW</text>
  <!-- recording light -->
  <circle cx="742" cy="274" r="92" fill="#ff3b30" opacity=".55" filter="url(#glow)"/>
  <circle cx="742" cy="274" r="72" fill="url(#red)" stroke="#2a0705" stroke-width="12"/>
  <circle cx="724" cy="255" r="20" fill="#fff" opacity=".55"/>
  <!-- base label -->
  <rect x="252" y="842" width="520" height="8" fill="url(#amber)"/>
  <text x="512" y="922" text-anchor="middle" font-family="Barlow Condensed, Arial, sans-serif" font-weight="900" font-size="102" letter-spacing="12" fill="#f2b705">PRECINCT 13</text>
</svg>`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
async function render(html, out, transparent) {
  await page.setContent(`<!doctype html><html><head><style>
    @font-face { font-family: 'Barlow Condensed'; font-weight: 900; src: url('${fontUrl}') format('woff2'); }
    html, body { margin: 0; padding: 0; background: transparent; width: 1024px; height: 1024px; overflow: hidden; }
    svg { display: block; }
  </style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: out, omitBackground: transparent, type: 'png' });
}
await render(motif(true), path.join(root, 'assets/icon.png'), false);
await render(motif(false), path.join(root, 'assets/icon-foreground.png'), true);
await browser.close();
console.log('icons written');
