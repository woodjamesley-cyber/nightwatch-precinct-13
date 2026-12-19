// Siege boss wave + victory smoke test.
import { chromium } from 'playwright';
const t0 = Date.now();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.evaluate(() => {
  const g = window.__game;
  g.settings.video.resolutionScale = 0.25; g.settings.video.preset = 'minimal';
  g.settings.video.shadows = 'off'; g.settings.video.lighting = 'low'; g.settings.video.detail = 'low';
  g.settings.video.fpsLimit = 0; g.settings.bodycam.enabled = false;
  Object.assign(g.settings.bodycam, { motionBlur: 0, bloom: 0, lensDirt: 0, filmGrain: 0, scanlines: 0, chromatic: 0, lensDistortion: 0 });
  g.applyVisualSettings();
  g.startSiege({ allies: 1, maxWaves: 2 });
});
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const until = async (fn, timeout = 30000, arg) => { const end = Date.now() + timeout; while (Date.now() < end) { if (await page.evaluate(fn, arg)) return true; await wait(250); } return false; };
await until(() => window.__game.state === 'playing'); await wait(800);
const out = { start: await ev(() => { const g = window.__game; return { wave: g.mode.wave, hud: g.mode.getHud(g) }; }) };
// Wave 1: force, wait for spawns, check HUD count, kill.
await ev(() => window.__game.debug.forceWave());
await until(() => { const g = window.__game, m = g.mode; return m.wave === 1 && m.waveSpawned >= 1 && g.bots.some((b) => b.team === 'bravo' && !b.dead); }, 25000);
out.wave1 = await ev(() => { const g = window.__game, h = g.mode.getHud(g); return { wave: g.mode.wave, enemiesLeft: h.enemiesLeft, spawnQueue: g.mode.queue.length, bossAlive: g.mode.bossAlive }; });
for (let i = 0; i < 12; i++) { await ev(() => window.__game.debug.killBots()); await wait(1200); if (await ev(() => window.__game.mode.state !== 'active')) break; }
await until(() => window.__game.mode.state === 'intermission' && window.__game.mode.wave === 1, 20000);
out.cleared1 = await ev(() => { const g = window.__game, m = g.mode; return { state: m.state, wave: m.wave, maxWaves: m.maxWaves, hp: Math.round(g.player.health) }; });
// Wave 2 is the last: jump to wave 1 (boss wave 5 style would need maxWaves 5; verify final victory on wave 2).
await ev(() => { const m = window.__game.mode; m.interT = 0.05; });
await until(() => window.__game.mode.wave === 2 && window.__game.state === 'playing', 25000);
for (let i = 0; i < 20; i++) {
  if (await ev(() => window.__game.state === 'after')) break;
  await ev(() => window.__game.debug.killBots());
  await wait(1300);
  // keep intermission moving
  await ev(() => { const g = window.__game, m = g.mode; if (m && m.state === 'intermission' && g.state === 'playing') m.interT = Math.min(m.interT, 0.4); });
}
await until(() => window.__game.state === 'after', 25000);
await wait(500);
out.end = await ev(() => { const g = window.__game, i = g.ui.lastMatchInfo; return { state: g.state, screen: g.ui.screen, result: i?.result, mode: i?.modeName, waves: i?.wavesCleared, waveReached: i?.waveReached, xp: i?.xp?.gained }; });
out.errors = errors.slice(0, 20);
console.log('SIEGE ' + JSON.stringify(out));
await browser.close();
