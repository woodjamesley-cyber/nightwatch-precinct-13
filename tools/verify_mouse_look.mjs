// Standalone browser checks for mouse-look and pointer-capture behaviour.
// Usage: node tools/verify_mouse_look.mjs   (or URL=http://localhost:3001/ node tools/verify_mouse_look.mjs)
import { chromium } from 'playwright';

const TARGET = process.env.URL || 'http://localhost:3001/';
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function debugUrl(raw) {
  const url = new URL(raw);
  url.searchParams.set('debug', '1');
  return url.toString();
}

async function waitForGame(page) {
  await page.waitForFunction(() => !!(window.__game && window.__game.input && window.__game.player), null, { timeout: 30000 });
}

async function startTdm(page, inputMode = 'kbm') {
  await page.evaluate((mode) => {
    const g = window.__game;
    g.settings.controls.inputMode = mode;
    g.input.setSettings(g.settings);
    g.debug.startTdm();
  }, inputMode);
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 20000 });
  await page.waitForTimeout(1200);
}

async function clickCanvas(page, button = 0) {
  await page.evaluate((btn) => {
    const canvas = document.querySelector('#game-canvas');
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: btn, bubbles: true, cancelable: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: btn, bubbles: true, cancelable: true }));
  }, button);
}

async function rightDown(page) {
  await page.evaluate(() => {
    const canvas = document.querySelector('#game-canvas');
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, cancelable: true }));
  });
}

async function rightUp(page) {
  await page.evaluate(() => {
    window.dispatchEvent(new MouseEvent('mouseup', { button: 2, bubbles: true, cancelable: true }));
  });
}

async function waitYawChange(page, baseline, timeout = 6000) {
  try {
    await page.waitForFunction((y0) => Math.abs(window.__game.player.yaw - y0) > 0.005, baseline, { timeout });
    return true;
  } catch {
    return false;
  }
}

async function testFailureFallback(browser, url) {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(15000);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForGame(page);
    await page.evaluate(() => {
      // Simulate a browser/WebView that refuses pointer lock (blocked iframe or Android WebView).
      HTMLCanvasElement.prototype.requestPointerLock = function () {
        return Promise.reject(new Error('blocked'));
      };
      const g = window.__game;
      g.settings.controls.inputMode = 'kbm';
      g.input.setSettings(g.settings);
      g.input.lockFailed = false;
      g.input.pointerLocked = false;
      g.debug.startTdm();
    });
    await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 20000 });
    await page.waitForTimeout(1000);

    let failed = false;
    try {
      await page.waitForFunction(() => window.__game.input.lockFailed === true, null, { timeout: 8000 });
    } catch { failed = true; }
    check('A1 pointer-lock failure is detected', !failed);

    // Move the mouse without holding any button: camera must turn.
    await page.mouse.move(400, 250);
    await page.waitForTimeout(500);
    const yaw0 = await page.evaluate(() => window.__game.player.yaw);
    const adsStart = await page.evaluate(() => window.__game.input.isDown('ads'));
    await page.mouse.move(480, 250, { steps: 6 });
    const turned = await waitYawChange(page, yaw0);
    const adsDuringMove = await page.evaluate(() => window.__game.input.isDown('ads'));
    check('A2 mouse look works without holding aim', turned && !adsStart && !adsDuringMove, `turned=${turned}`);

    // Fallback mouse look is active, so normal clicks must still fire.
    const beforeClick = await page.evaluate(() => ({
      shots: window.__game.player.shotsFired,
    }));
    await clickCanvas(page, 0);
    await page.waitForTimeout(900);
    const afterClick = await page.evaluate(() => ({
      shots: window.__game.player.shotsFired,
    }));
    check(
      'A3 left click still fires when fallback look is active',
      afterClick.shots > beforeClick.shots,
      `shots ${beforeClick.shots} -> ${afterClick.shots}`,
    );

    // Right mouse must aim, and moving while aiming must still turn.
    await rightDown(page);
    await page.waitForTimeout(900);
    const adsDown = await page.evaluate(() => ({
      down: window.__game.input.isDown('ads'),
      blend: window.__game.player.adsBlend,
    }));
    check('A4 right mouse activates aim', adsDown.down && adsDown.blend > 0.2, `blend=${adsDown.blend.toFixed(2)}`);

    const yaw1 = await page.evaluate(() => window.__game.player.yaw);
    await page.mouse.move(560, 250, { steps: 6 });
    const turnedAim = await waitYawChange(page, yaw1);
    check('A5 mouse look works while aiming', turnedAim);

    await rightUp(page);
    await page.waitForTimeout(1000);
    const adsUp = await page.evaluate(() => ({
      down: window.__game.input.isDown('ads'),
      blend: window.__game.player.adsBlend,
    }));
    check('A6 releasing aim decays ADS', !adsUp.down && adsUp.blend < 0.5, `blend=${adsUp.blend.toFixed(2)}`);

    const yaw2 = await page.evaluate(() => window.__game.player.yaw);
    await page.mouse.move(640, 250, { steps: 6 });
    const turnedAfter = await waitYawChange(page, yaw2);
    check('A7 mouse look continues after releasing aim', turnedAfter);
  } catch (err) {
    check('A unexpected error', false, err && err.message ? err.message : String(err));
  } finally {
    await page.close().catch(() => {});
  }
}

async function testNativeBridge(browser, url) {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(15000);
  try {
    await page.addInitScript(() => {
      window.__nwCaptureRequested = false;
      window.NwMouse = {
        isSupported: () => true,
        requestCapture: () => { window.__nwCaptureRequested = true; },
        releaseCapture: () => { window.__nwCaptureRequested = false; },
      };
    });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForGame(page);
    await startTdm(page, 'kbm');

    const beforeClick = await page.evaluate(() => ({
      shots: window.__game.player.shotsFired,
      ads: window.__game.player.adsBlend,
      req: window.__nwCaptureRequested,
    }));
    await clickCanvas(page, 0);
    await page.waitForTimeout(800);
    const afterClick = await page.evaluate(() => ({
      shots: window.__game.player.shotsFired,
      ads: window.__game.player.adsBlend,
      req: window.__nwCaptureRequested,
    }));
    check('B1 native capture is requested', afterClick.req === true || beforeClick.req === true, `before=${beforeClick.req} after=${afterClick.req}`);
    check('B2 native capture click does not fire', afterClick.shots === beforeClick.shots, `shots ${beforeClick.shots} -> ${afterClick.shots}`);
    check('B3 native capture click does not aim', afterClick.ads < 0.2, `ads=${afterClick.ads.toFixed(2)}`);

    await page.evaluate(() => window.__nwMouseCapture(true));
    await page.waitForTimeout(300);
    const captured = await page.evaluate(() => ({
      native: window.__game.input.nativeCapture,
      locked: window.__game.input.pointerLocked,
    }));
    check('B4 native capture sets captured state', captured.native === true && captured.locked === true, JSON.stringify(captured));

    const yaw0 = await page.evaluate(() => window.__game.player.yaw);
    await page.evaluate(() => window.__nwMouseMove(80, 0));
    const turned = await waitYawChange(page, yaw0);
    check('B5 native mouse move turns camera', turned);

    await page.evaluate(() => window.__nwMouseButton(2, true));
    await page.waitForTimeout(900);
    const ads = await page.evaluate(() => ({
      down: window.__game.input.isDown('ads'),
      blend: window.__game.player.adsBlend,
    }));
    check('B6 native right button aims', ads.down && ads.blend > 0.2, `blend=${ads.blend.toFixed(2)}`);

    await page.evaluate(() => {
      window.__nwMouseButton(2, false);
      window.__nwMouseCapture(false);
    });
    await page.waitForTimeout(500);
    const released = await page.evaluate(() => ({
      native: window.__game.input.nativeCapture,
      locked: window.__game.input.pointerLocked,
    }));
    check('B7 native capture release clears state', released.native === false && released.locked === false, JSON.stringify(released));
  } catch (err) {
    check('B unexpected error', false, err && err.message ? err.message : String(err));
  } finally {
    await page.close().catch(() => {});
  }
}

async function testCaptureClickSwallow(browser, url) {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(15000);
  try {
    await page.addInitScript(() => {
      window.__lockRequests = 0;
      // Pending lock request: lock has not failed yet, so the first click is the capture click.
      HTMLCanvasElement.prototype.requestPointerLock = function () {
        window.__lockRequests += 1;
        return new Promise(() => {});
      };
    });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForGame(page);
    await startTdm(page, 'kbm');
    const before = await page.evaluate(() => ({
      shots: window.__game.player.shotsFired,
      ads: window.__game.player.adsBlend,
      locked: window.__game.input.pointerLocked,
      failed: window.__game.input.lockFailed,
      requests: window.__lockRequests,
    }));
    await clickCanvas(page, 0);
    await page.waitForTimeout(900);
    const afterLeft = await page.evaluate(() => ({
      shots: window.__game.player.shotsFired,
      ads: window.__game.player.adsBlend,
      requests: window.__lockRequests,
    }));
    check(
      'D1 capture click is swallowed before lock fails (no fire)',
      afterLeft.shots === before.shots && afterLeft.requests > before.requests,
      `shots ${before.shots} -> ${afterLeft.shots}, requests ${before.requests} -> ${afterLeft.requests}`,
    );
    await clickCanvas(page, 2);
    await page.waitForTimeout(500);
    const afterRight = await page.evaluate(() => ({
      ads: window.__game.player.adsBlend,
      adsDown: window.__game.input.isDown('ads'),
    }));
    check(
      'D2 capture right click is swallowed (no aim)',
      !afterRight.adsDown && afterRight.ads < 0.2,
      `ads=${afterRight.ads.toFixed(2)}`,
    );
  } catch (err) {
    check('D unexpected error', false, err && err.message ? err.message : String(err));
  } finally {
    await page.close().catch(() => {});
  }
}

async function testAutoDeviceSwitch(browser, url) {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.setDefaultTimeout(15000);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForGame(page);
    await startTdm(page, 'touch');
    const initial = await page.evaluate(() => {
      const g = window.__game;
      g.settings.controls.inputMode = 'auto';
      g.input.setSettings(g.settings);
      g.input.touchCapable = true;
      g.input.activeDevice = 'touch';
      g.input._sawKbm = false;
      return g.input.device;
    });
    check('C1 forced touch device is active', initial === 'touch', `device=${initial}`);

    await page.mouse.move(400, 250);
    await page.waitForTimeout(100);
    await page.mouse.move(440, 250, { steps: 4 });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => window.__game.input.device);
    check('C2 real mouse movement switches auto input to keyboard + mouse', after === 'kbm', `device=${after}`);
  } catch (err) {
    check('C unexpected error', false, err && err.message ? err.message : String(err));
  } finally {
    await page.close().catch(() => {});
  }
}

const browser = await chromium.launch({
  headless: true,
  args: ['--mute-audio', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failed = false;
try {
  const url = debugUrl(TARGET);
  console.log(`Testing ${url}`);
  await testFailureFallback(browser, url);
  await testNativeBridge(browser, url);
  await testCaptureClickSwallow(browser, url);
  await testAutoDeviceSwitch(browser, url);
} finally {
  await browser.close().catch(() => {});
}

const failedCount = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failedCount}/${results.length} checks passed.`);
failed = failedCount > 0;
process.exitCode = failed ? 1 : 0;
