import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'] });
console.log('launched', browser.version());
const page = await browser.newPage();
console.log('page');
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 30000 });
console.log('title', await page.title());
await page.screenshot({ path: '/tmp/test.png' });
await browser.close();
