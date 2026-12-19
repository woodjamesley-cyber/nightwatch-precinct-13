// Local test helper: load a URL in headless Chromium, print console output, save a screenshot.
import { chromium } from 'playwright';
import fs from 'node:fs';

const url = process.argv[2] || 'http://127.0.0.1:3001/';
const out = process.argv[3] || '/tmp/shot.png';
const width = Number(process.argv[4] || 1440);
const height = Number(process.argv[5] || 900);
const wait = Number(process.argv[6] || 5000);
const evalJs = process.argv[7] || '';

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 4).join('\n')}`));
page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText || ''}`));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(wait);
if (evalJs) {
  try { const res = await page.evaluate(evalJs); console.log('EVAL:', typeof res === 'string' ? res : JSON.stringify(res)); }
  catch (e) { console.log('EVAL ERROR:', String(e).slice(0, 500)); }
  await page.waitForTimeout(800);
}
await page.screenshot({ path: out, type: 'png' });
console.log(logs.slice(0, 60).join('\n'));
if (logs.length > 60) console.log(`... ${logs.length - 60} more logs`);
console.log('SCREENSHOT:', out, fs.existsSync(out) ? fs.statSync(out).size : 'missing');
await browser.close();
