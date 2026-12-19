import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--mute-audio'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.evaluate(() => {
  const g = window.__game;
  g.settings.controls.inputMode = 'touch';
  g.settings.video.resolutionScale = 0.4; g.settings.video.preset = 'minimal';
  g.settings.bodycam.motionBlur = 0; g.settings.bodycam.bloom = 0; g.settings.bodycam.lensDirt = 0;
  g.applyVisualSettings();
  g.saveSettings?.();
  g.debug.startTdm();
});
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await page.waitForTimeout(3500);
const out = {};
out.layer = await page.evaluate(() => {
  const g = window.__game;
  const el = document.querySelector('#touch-layer');
  return { active: el?.classList.contains('active'), device: g.input.device, touchCapable: g.input.touchCapable, pointerLocked: g.input.pointerLocked, visible: g.ui.touch.visible, fire: !!document.querySelector('#t-fire'), stick: !!document.querySelector('#touch-stick'), buttons: document.querySelectorAll('.tbtn').length };
});
await page.screenshot({ path: 'shots/mobile_tdm.png' });
// fire
const fire = await page.locator('#t-fire').boundingBox();
const before = await page.evaluate(() => ({ shots: window.__game.player.shotsFired, mag: window.__game.player.slot.mag, pos: [window.__game.player.x, window.__game.player.z] }));
await page.mouse.move(fire.x + fire.width / 2, fire.y + fire.height / 2);
await page.mouse.down();
await page.waitForTimeout(700);
await page.mouse.up();
await page.waitForTimeout(1200);
const afterFire = await page.evaluate(() => ({ shots: window.__game.player.shotsFired, mag: window.__game.player.slot.mag }));
// joystick drag up
const stick = await page.locator('#touch-stick').boundingBox();
const cx = stick.x + stick.width / 2, cy = stick.y + stick.height / 2;
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(cx, cy - 45, { steps: 4 });
await page.waitForTimeout(1600);
await page.mouse.up();
await page.waitForTimeout(600);
const afterMove = await page.evaluate(() => ({ pos: [window.__game.player.x, window.__game.player.z], stick: window.__game.input.moveStick }));
out.fire = { before, afterFire };
out.move = { before: before.pos, after: afterMove.pos, stick: afterMove.stick };
// pause via touch
await page.locator('#touch-pause').tap();
await page.waitForTimeout(700);
out.pause = await page.evaluate(() => ({ paused: window.__game.paused, screen: window.__game.ui.screen, overlay: !!document.querySelector('.pause-overlay') }));
await page.screenshot({ path: 'shots/mobile_pause.png' });
out.errors = errors.slice(0, 20);
console.log(JSON.stringify(out, null, 2));
await browser.close();
