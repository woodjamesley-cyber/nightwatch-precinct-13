// Local visual check: load the debug viewer and capture several named camera views.
import { chromium } from 'playwright';
import fs from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:3001/?debug=1';
const prefix = process.argv[3] || 'shots/v';
const views = JSON.parse(fs.readFileSync(process.argv[4] || 'scripts/views.json', 'utf8'));
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'log') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__debug, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(3500);
for (const v of views) {
  if (v.eval) await page.evaluate(v.eval);
  await page.evaluate(({ x, y, z, tx, tz, ty, fov, nv, pitchOffset }) => {
    const d = window.__debug;
    const yaw = Math.atan2(-(tx - x), -(tz - z));
    let pitch = ty !== undefined ? Math.atan2(ty - y, Math.hypot(tx - x, tz - z)) : 0;
    if (pitchOffset) pitch += pitchOffset;
    d.setCam(x, y, z, yaw, pitch);
    d.camera.fov = fov || 80; d.camera.updateProjectionMatrix();
    d.pipeline.uniforms.uNV.value = nv ? 1 : 0;
  }, v);
  await page.waitForTimeout(v.wait || 1300);
  await page.screenshot({ path: `${prefix}-${v.name}.png` });
}
console.log(logs.slice(0, 30).join('\n'));
await browser.close();
