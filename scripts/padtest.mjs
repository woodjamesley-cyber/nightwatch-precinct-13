import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.addInitScript(() => {
  const mkBtn = () => ({ pressed: false, value: 0, touched: false });
  window.__pad = { connected: true, id: 'Fake DualSense Controller', index: 0, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, mkBtn) };
  navigator.getGamepads = () => [window.__pad];
});
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.evaluate(() => {
  const g = window.__game;
  g.settings.controls.inputMode = 'controller';
  g.settings.video.resolutionScale = 0.4; g.settings.video.preset = 'minimal';
  g.settings.bodycam.motionBlur = 0; g.settings.bodycam.bloom = 0; g.applyVisualSettings();
  g.debug.startTdm();
});
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await page.waitForTimeout(2000);
const out = {};
out.start = await page.evaluate(() => ({ device: window.__game.input.device, padConnected: window.__game.input.padConnected, padName: window.__game.input.padName, touchVisible: window.__game.ui.touch.visible, pos: [window.__game.player.x, window.__game.player.z], yaw: window.__game.player.yaw }));
// forward via left stick, look right via right stick
await page.evaluate(() => { const p = window.__pad; p.axes[1] = -1; p.axes[2] = 0.8; });
await page.waitForTimeout(2500);
await page.evaluate(() => { const p = window.__pad; p.axes[1] = 0; p.axes[2] = 0; });
await page.waitForTimeout(400);
out.moved = await page.evaluate(() => ({ pos: [window.__game.player.x, window.__game.player.z], yaw: window.__game.player.yaw, lookSource: window.__game.input.lookSource }));
// fire via button 7
await page.evaluate(() => { const p = window.__pad; p.buttons[7].pressed = true; p.buttons[7].value = 1; });
await page.waitForTimeout(1000);
await page.evaluate(() => { const p = window.__pad; p.buttons[7].pressed = false; p.buttons[7].value = 0; });
await page.waitForTimeout(1000);
out.fired = await page.evaluate(() => ({ shots: window.__game.player.shotsFired, mag: window.__game.player.slot.mag, aimAssist: window.__game.settings.gameplay.aimAssist, bulletMagnet: window.__game.settings.gameplay.bulletMagnet }));
out.errors = errors.slice(0, 15);
console.log(JSON.stringify(out, null, 2));
await browser.close();
