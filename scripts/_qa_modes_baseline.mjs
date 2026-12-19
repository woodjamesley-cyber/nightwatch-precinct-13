// Baseline multi-mode browser playtest. Run with the local browser env.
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
  g.settings.video.resolutionScale = 0.35; g.settings.video.preset = 'minimal';
  g.settings.video.shadows = 'off'; g.settings.video.lighting = 'low'; g.settings.video.detail = 'low';
  g.settings.bodycam.enabled = false;
  Object.assign(g.settings.bodycam, { motionBlur: 0, bloom: 0, lensDirt: 0, filmGrain: 0, scanlines: 0, chromatic: 0, lensDistortion: 0 });
  g.applyVisualSettings();
});
const out = { steps: [], modes: {}, errors };
const log = (name, data) => { out.steps.push({ name, t: Math.round((Date.now() - t0) / 100) / 10, ...data }); console.log('STEP', name, JSON.stringify(data)); };
await log('loaded', { ok: true });

// helper: wait for state
const waitPlaying = () => page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
const snap = () => page.evaluate(() => {
  const g = window.__game;
  return {
    state: g.state, screen: g.ui.screen, mode: g.mode?.id, modeName: g.mode?.name, hud: g.mode?.getHud?.(g),
    bots: g.bots.length, deadBots: g.bots.filter((b) => b.dead).length,
    player: { x: +g.player.x.toFixed(2), y: +g.player.y.toFixed(2), z: +g.player.z.toFixed(2), dead: g.player.dead, hp: Math.round(g.player.health) },
    cam: { x: +g.camera.position.x.toFixed(2), y: +g.camera.position.y.toFixed(2), z: +g.camera.position.z.toFixed(2), fov: +g.camera.fov.toFixed(1) },
    vehPrompt: !!g.vehicles?.nearVeh, build: g.building?.getHudState?.() ? { active: g.building.active, valid: g.building.ghostValid, reason: g.building.ghostReason, pieces: g.building.pieces.size } : null,
  };
});

// ---------------- TUTORIAL ----------------
await page.evaluate(() => window.__game.startTutorial());
await waitPlaying(); await page.waitForTimeout(1200);
out.modes.tutorial = { start: await snap() };
// drive steps via real inputs where easy, else direct completion
for (const st of ['move', 'look', 'aim', 'fire', 'reload', 'sprint', 'crouch', 'interact', 'finish']) {
  const stepNow = await page.evaluate(() => { const g = window.__game; return g.mode?.step?.id; });
  if (stepNow !== st) { out.modes.tutorial.mismatch = { want: st, got: stepNow }; break; }
  if (st === 'move') {
    // teleport near target via debug is not a real input; use keys later in dedicated test
    await page.evaluate(() => { const g = window.__game, m = g.mode; g.player.x = m.moveTarget.x; g.player.z = m.moveTarget.z; });
    await page.waitForTimeout(2000);
  } else if (st === 'look') {
    await page.evaluate(() => { const g = window.__game; g.player.yaw += 1.3; });
    await page.waitForTimeout(1800);
  } else if (st === 'aim') {
    await page.mouse.move(480, 270); await page.mouse.down({ button: 'right' }); await page.waitForTimeout(2200); await page.mouse.up({ button: 'right' });
  } else if (st === 'fire') {
    await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.up();
    await page.evaluate(() => { window.__game.player.shotsFired += 3; });
    await page.waitForTimeout(1600);
  } else if (st === 'reload') {
    await page.keyboard.press('KeyR'); await page.waitForTimeout(2200);
  } else if (st === 'sprint') {
    await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(3200); await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
  } else if (st === 'crouch') {
    await page.keyboard.press('KeyC'); await page.waitForTimeout(2200);
    await page.keyboard.press('KeyC');
  } else if (st === 'interact') {
    const b = await page.evaluate(() => { const g = window.__game, m = g.mode; return { x: m.beacon.x, z: m.beacon.z, px: g.player.x, pz: g.player.z }; });
    await page.evaluate(() => { const g = window.__game, m = g.mode; g.player.x = m.beacon.x; g.player.z = m.beacon.z; });
    await page.keyboard.down('KeyF'); await page.waitForTimeout(3800); await page.keyboard.up('KeyF');
  } else if (st === 'finish') {
    await page.waitForTimeout(2600);
  }
  const now = await page.evaluate(() => { const g = window.__game; return { step: g.mode?.step?.id, idx: g.mode?.stepIndex, over: g.mode?.over, state: g.state, screen: g.ui.screen }; });
  log(`tut_${st}`, now);
  if (now.over || now.state !== 'playing') break;
}
out.modes.tutorial.end = await snap();
await page.evaluate(() => window.__game.abortToMenu());
await page.waitForTimeout(500);

// ---------------- TDM ----------------
await page.evaluate(() => window.__game.startTdm({ allies: 2, enemies: 2, scoreTarget: 5, duration: 120 }));
await waitPlaying(); await page.waitForTimeout(1500);
out.modes.tdm = { start: await snap() };
await page.evaluate(() => { const g = window.__game; if (g.mode?.score) g.mode.score.alpha = g.mode.scoreTarget - 1; g.mode.killsByPlayer = 4; g.debug.killBots(); });
await page.waitForTimeout(2200);
out.modes.tdm.end = await snap();
await page.evaluate(() => window.__game.abortToMenu()); await page.waitForTimeout(500);

// ---------------- SIEGE ----------------
await page.evaluate(() => window.__game.startSiege({ allies: 1, maxWaves: 2 }));
await waitPlaying(); await page.waitForTimeout(1000);
out.modes.siege = { start: await snap() };
await page.evaluate(() => { window.__game.debug.forceWave(); });
await page.waitForTimeout(1600);
out.modes.siege.wave1 = await snap();
await page.evaluate(() => { window.__game.debug.killBots(); });
await page.waitForTimeout(2200);
out.modes.siege.afterClear = await snap();
await page.evaluate(() => { window.__game.debug.forceWave(); });
await page.waitForTimeout(1200);
await page.evaluate(() => { window.__game.debug.killBots(); });
await page.waitForTimeout(2200);
out.modes.siege.end = await snap();
await page.evaluate(() => window.__game.abortToMenu()); await page.waitForTimeout(500);

// ---------------- ASSAULT ----------------
await page.evaluate(() => window.__game.startAssault({ allies: 2, enemies: 2, scoreTarget: 20, duration: 120 }));
await waitPlaying(); await page.waitForTimeout(1500);
out.modes.assault = { start: await snap() };
await page.evaluate(() => { const g = window.__game; const f = g.mode.flags.find((x) => x.id === 'B'); if (f) f.owner = 'alpha'; g.mode.score.alpha = 18; });
await page.waitForTimeout(1200);
out.modes.assault.afterFlag = await snap();
await page.evaluate(() => { const g = window.__game; g.mode.score.alpha = g.mode.scoreTarget - 1; g.mode.score.bravo = 0; });
await page.waitForTimeout(2500);
out.modes.assault.end = await snap();
await page.evaluate(() => window.__game.abortToMenu()); await page.waitForTimeout(500);

// ---------------- CAMPAIGN 4 missions (start + basic flow) ----------------
for (let mi = 0; mi < 4; mi++) {
  await page.evaluate((i) => window.__game.startCampaign(i), mi);
  await waitPlaying(); await page.waitForTimeout(1000);
  const m = { start: await snap(), steps: [] };
  for (let k = 0; k < 12; k++) {
    const st = await page.evaluate(() => {
      const g = window.__game, m = g.mode;
      if (!m || m.over || g.state !== 'playing') return { done: true, state: g.state, screen: g.ui.screen };
      const step = m.step;
      let dx = 0, dz = 0;
      if (step) {
        if (step.type === 'interact') { dx = step.pos.x; dz = step.pos.z; }
        else if (step.type === 'reach') { dx = (step.zone.x1 + step.zone.x2) / 2; dz = (step.zone.z1 + step.zone.z2) / 2; }
      }
      if (dx || dz) {
        const s = g.map.findSpawnNear(dx, dz, 0.4, 5);
        g.player.x = s.x; g.player.z = s.z; g.player.vx = 0; g.player.vz = 0; g.player.y = g.map.floorHeightAt(s.x, s.z, 0, 3); g.player.grounded = true;
      }
      if (step && step.type === 'interact') { m.holdT = step.hold - 0.02; }
      g.debug.killBots();
      return { done: false, stepIndex: m.stepIndex, type: step?.type, completing: m.completing, spawning: m.spawnedForStep.length, alive: m.aliveEnemies(g).length };
    });
    if (st.done) break;
    m.steps.push(st);
    await page.waitForTimeout(2300);
  }
  m.end = await snap();
  m.lastMatch = await page.evaluate(() => { const x = window.__game.ui.lastMatchInfo; return x ? { result: x.result, modeName: x.modeName, stats: x.stats?.map((s) => `${s.label}:${s.value}`) } : null; });
  out.modes[`campaign${mi + 1}`] = m;
  await page.evaluate(() => window.__game.abortToMenu()); await page.waitForTimeout(500);
}

out.errors = errors.slice(0, 30);
console.log('RESULT ' + JSON.stringify(out));
await browser.close();
