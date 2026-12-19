import { chromium } from 'playwright';
import fs from 'node:fs';
const [inp, out, x, y, w, h, zoom = '2'] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
const url = await page.evaluate(async ({ data, x, y, w, h, zoom }) => {
  const img = new Image(); img.src = data; await img.decode();
  const c = document.createElement('canvas'); c.width = Math.round(w * zoom); c.height = Math.round(h * zoom);
  const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}, { data: 'data:image/png;base64,' + fs.readFileSync(inp).toString('base64'), x: +x, y: +y, w: +w, h: +h, zoom: +zoom });
fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
await browser.close();
