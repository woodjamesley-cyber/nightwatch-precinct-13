// Real-input controls + tutorial + building + vehicle smoke test (headless Chromium, software GL).
import { chromium } from 'playwright';
const t0 = Date.now();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('requestfailed', (r) => errors.push(`reqfail: ${r.url()} ${r.failure()?.errorText || ''}`));
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.evaluate(() => {
  const g = window.__game;
  g.settings.video.resolutionScale = 0.3; g.settings.video.preset = 'minimal';
  g.settings.video.shadows = 'off'; g.settings.video.lighting = 'low'; g.settings.video.detail = 'low';
  g.settings.video.fpsLimit = 0;
  g.settings.bodycam.enabled = false;
  Object.assign(g.settings.bodycam, { motionBlur: 0, bloom: 0, lensDirt: 0, filmGrain: 0, scanlines: 0, chromatic: 0, lensDistortion: 0 });
  g.applyVisualSettings();
});
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const out = { steps: [], errors };
const log = (name, data) => { out.steps.push({ name, t: Math.round((Date.now() - t0) / 100) / 10, ...data }); console.log('STEP', name, JSON.stringify(data)); };
const until = async (fn, timeout = 30000, arg) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg)) return true;
    await wait(250);
  }
  return false;
};
const stepId = () => ev(() => { const g = window.__game; return { step: g.mode?.step?.id, idx: g.mode?.stepIndex, over: g.mode?.over, state: g.state, completing: g.mode?.completing }; });
await log('loaded', { ok: true });

// ---------------- TUTORIAL ----------------
await ev(() => window.__game.startTutorial());
await until(() => window.__game.state === 'playing');
await wait(700);
log('tut_start', await stepId());
await page.mouse.click(480, 270);
await wait(500);

// 1 move: hold W
await page.keyboard.down('KeyW');
let ok = await until(() => window.__game.mode?.step?.id !== 'move' || window.__game.state !== 'playing', 26000);
await page.keyboard.up('KeyW');
log('tut_move', { ok, ...(await stepId()), dist: await ev(() => { const g = window.__game, m = g.mode; return m?.moveTarget ? +Math.hypot(g.player.x - m.moveTarget.x, g.player.z - m.moveTarget.z).toFixed(2) : null; }) });
await until(() => window.__game.mode?.completing === false && window.__game.mode?.step?.id === 'look', 14000);

// 2 look: real mouse sweep
await page.mouse.move(380, 260); await page.mouse.move(620, 270, { steps: 14 }); await page.mouse.move(420, 280, { steps: 14 });
ok = await until(() => window.__game.mode?.step?.id !== 'look', 9000);
let lookMode = 'mouse';
if (!ok) { lookMode = 'fallback-simulateLook'; await ev(() => { window.__game.input.simulateLook(160, 0, 'mouse'); window.__game.input.simulateLook(-70, 0, 'mouse'); }); ok = await until(() => window.__game.mode?.step?.id !== 'look', 9000); }
log('tut_look', { ok, lookMode, ...(await stepId()) });
await until(() => window.__game.mode?.completing === false && window.__game.mode?.step?.id === 'aim', 14000);

// 3 aim: hold right mouse
await wait(400);
await page.mouse.down({ button: 'right' });
ok = await until(() => window.__game.mode?.step?.id !== 'aim', 9000);
const adsSeen = await ev(() => window.__game.player.adsBlend);
await page.mouse.up({ button: 'right' });
log('tut_aim', { ok, adsBlend: +adsSeen.toFixed(2), ...(await stepId()) });
await until(() => window.__game.mode?.completing === false && window.__game.mode?.step?.id === 'fire', 14000);

// 4 fire: hold left mouse
await page.mouse.down();
await until(() => window.__game.player.shotsFired >= 3 || window.__game.mode?.step?.id !== 'fire', 9000);
await page.mouse.up();
log('tut_fire', { shots: await ev(() => window.__game.player.shotsFired), ...(await stepId()) });
await until(() => window.__game.mode?.completing === false && window.__game.mode?.step?.id === 'reload', 14000);

// 5 reload
await page.keyboard.press('KeyR');
ok = await until(() => window.__game.mode?.step?.id !== 'reload', 9000);
log('tut_reload', { ok, ...(await stepId()) });
await until(() => window.__game.mode?.completing === false && window.__game.mode?.step?.id === 'sprint', 14000);

// 6 sprint: hold W + Shift
await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft');
ok = await until(() => window.__game.mode?.step?.id !== 'sprint', 10000);
await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
log('tut_sprint', { ok, ...(await stepId()) });
await until(() => window.__game.mode?.completing === false && window.__game.mode?.step?.id === 'crouch', 14000);

// 7 crouch
await wait(250); await page.keyboard.press('KeyC');
ok = await until(() => window.__game.mode?.step?.id !== 'crouch', 9000);
await page.keyboard.press('KeyC');
log('tut_crouch', { ok, ...(await stepId()) });
await until(() => window.__game.mode?.completing === false && window.__game.mode?.step?.id === 'interact', 14000);

// 8 interact at beacon
await ev(() => { const g = window.__game, b = g.mode.beacon; g.debug.teleport(b.x + 1.0, b.z, 0, 0); });
await wait(500);
await page.keyboard.down('KeyF');
ok = await until(() => window.__game.mode?.step?.id !== 'interact', 10000);
await page.keyboard.up('KeyF');
log('tut_interact', { ok, ...(await stepId()) });
// finish step then after-action
ok = await until(() => window.__game.state === 'after', 24000);
await wait(600);
out.tutorial = await ev(() => { const g = window.__game; const info = g.ui.lastMatchInfo; return { state: g.state, screen: g.ui.screen, result: info?.result, mode: info?.modeName, xp: g.profile?.xp }; });
log('tut_end', { ok, tutorial: out.tutorial });
await ev(() => window.__game.abortToMenu()); await wait(400);

// ---------------- TDM controls ----------------
await ev(() => window.__game.startTdm({ allies: 1, enemies: 1, scoreTarget: 10, duration: 120 }));
await until(() => window.__game.state === 'playing'); await wait(700);
await page.mouse.click(480, 270); await wait(500);
out.tdm = {};
out.tdm.start = await ev(() => { const g = window.__game; return { bots: g.bots.length, fov: +g.camera.fov.toFixed(1), camDist: +g.camera.position.distanceTo(new g.camera.position.constructor(g.player.x, g.player.y + 1.5, g.player.z)).toFixed(2), yaw: +g.player.yaw.toFixed(2), lock: g.input.pointerLocked, lockFailed: !!g.input.lockFailed }; });
// camera: real mouse look sweep
const yaw0 = await ev(() => window.__game.player.yaw);
await page.mouse.move(400, 260); await page.mouse.move(700, 265, { steps: 16 }); await page.mouse.move(520, 250, { steps: 10 });
await wait(500);
out.tdm.look = { yaw0: +yaw0.toFixed(2), yaw1: +(await ev(() => window.__game.player.yaw)).toFixed(2) };
// ADS
await page.mouse.down({ button: 'right' });
await until(() => window.__game.player.adsBlend > 0.6, 6000);
out.tdm.ads = await ev(() => ({ adsBlend: +window.__game.player.adsBlend.toFixed(2), fov: +window.__game.camera.fov.toFixed(1) }));
await page.mouse.up({ button: 'right' }); await wait(900);
out.tdm.adsOff = await ev(() => ({ adsBlend: +window.__game.player.adsBlend.toFixed(2), fov: +window.__game.camera.fov.toFixed(1) }));

// real movement + slide
const pos0 = await ev(() => ({ x: window.__game.player.x, z: window.__game.player.z }));
await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
await wait(2600);
const moving = await ev(() => ({ speed: +window.__game.player.speed.toFixed(2), sprinting: window.__game.player.sprinting, x: window.__game.player.x, z: window.__game.player.z }));
await page.keyboard.press('KeyC');
await wait(300);
const slide = await ev(() => ({ stance: window.__game.player.stance, slideT: +(window.__game.player.slideT || 0).toFixed(2), speed: +window.__game.player.speed.toFixed(2) }));
await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
await wait(500);
const pos1 = await ev(() => ({ x: window.__game.player.x, z: window.__game.player.z }));
out.tdm.move = { moved: +Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z).toFixed(2), moving, slide };

// jump + real firing at an enemy placed in front
await page.keyboard.press('Space'); await wait(250);
out.tdm.jump = await ev(() => ({ grounded: window.__game.player.grounded, y: +window.__game.player.y.toFixed(2), vy: +window.__game.player.vy.toFixed(2) }));
await wait(1200);

// building: enter build mode, pick floor, place with LMB
await page.keyboard.press('KeyQ'); await wait(500);
await page.keyboard.press('F2'); await wait(400);
await page.mouse.move(480, 270); await wait(250);
await page.mouse.down(); await wait(1400); await page.mouse.up(); await wait(900);
out.tdm.build = await ev(() => { const b = window.__game.building; const h = b.getHudState ? b.getHudState() : {}; return { active: b.active, piece: b.piece, pieces: b.pieces.size, valid: b.ghostValid, reason: b.ghostReason, counts: { ...b.counts } }; });
if (!out.tdm.build.pieces) { // try again once with a fresh aim
  await page.mouse.click(480, 270); await wait(1400);
  out.tdm.build2 = await ev(() => { const b = window.__game.building; return { active: b.active, piece: b.piece, pieces: b.pieces.size, valid: b.ghostValid, reason: b.ghostReason }; });
}
await page.keyboard.press('KeyQ'); await wait(400);

// vehicle: walk-in radius teleport, enter with F, drive W, fire, exit F
out.tdm.vehicle = await ev(() => { const g = window.__game, v = g.vehicles.vehicles.find((x) => x.alive); if (!v) return { none: true }; g.debug.teleport(v.x + 2.1, v.z, 0, 0); return { type: v.type, x: +v.x.toFixed(1), z: +v.z.toFixed(1) }; });
await wait(900);
out.tdm.vehicle.near = await ev(() => !!window.__game.vehicles.nearVeh);
await page.keyboard.press('KeyF'); await wait(900);
out.tdm.vehicle.in = await ev(() => { const g = window.__game; return { driving: g.vehicles.current?.type || null, hudDriving: !!(g.mode?.getHud?.(g)?.driving) }; });
if (out.tdm.vehicle.in.driving) {
  const v0 = await ev(() => ({ x: window.__game.vehicles.current.x, z: window.__game.vehicles.current.z }));
  await page.keyboard.down('KeyW'); await wait(2400); await page.keyboard.up('KeyW'); await wait(300);
  const v1 = await ev(() => ({ x: window.__game.vehicles.current.x, z: window.__game.vehicles.current.z, speed: +window.__game.vehicles.current.speed.toFixed(2), mag: window.__game.vehicles.current.mag }));
  await page.mouse.click(480, 270); await wait(200);
  await page.mouse.down(); await wait(1200); await page.mouse.up(); await wait(300);
  const v2 = await ev(() => ({ mag: window.__game.vehicles.current?.mag, shots: window.__game.vehicles.current?.shots, speed: +window.__game.vehicles.current?.speed.toFixed(2) }));
  out.tdm.vehicle.drive = { moved: +Math.hypot(v1.x - v0.x, v1.z - v0.z).toFixed(2), speed: v1.speed, magBefore: v1.mag, magAfter: v2.mag, shots: v2.shots };
  await page.keyboard.press('KeyF'); await wait(700);
  out.tdm.vehicle.out = await ev(() => ({ driving: window.__game.vehicles.current?.type || null }));
}
await ev(() => window.__game.abortToMenu()); await wait(300);

out.errors = errors.slice(0, 25);
console.log('RESULT ' + JSON.stringify(out));
await browser.close();
