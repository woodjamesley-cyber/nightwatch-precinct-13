import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--mute-audio'] });
const errors = [];
const mk = async (label) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 650 } });
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`); });
  await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.settings.video.resolutionScale = 0.4; g.settings.video.preset = 'minimal';
    g.settings.bodycam.motionBlur = 0; g.settings.bodycam.bloom = 0; g.settings.bodycam.lensDirt = 0;
    g.applyVisualSettings();
    g.ui.showScreen('online');
  });
  await page.waitForFunction(() => window.__game.online.state.status === 'connected', null, { timeout: 30000 });
  return page;
};
const host = await mk('host');
const guest = await mk('guest');
const out = {};
await host.evaluate(() => window.__game.online.create('coop', 4));
await host.waitForFunction(() => !!window.__game.online.state.room, null, { timeout: 15000 });
const code = await host.evaluate(() => window.__game.online.state.room.code);
out.code = code;
await guest.evaluate((c) => window.__game.online.join(c), code);
await guest.waitForFunction(() => !!window.__game.online.state.room, null, { timeout: 15000 });
await host.evaluate(() => window.__game.online.startMatch());
await host.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await guest.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await host.waitForTimeout(5000);
out.host = await host.evaluate(() => {
  const g = window.__game;
  return { mode: g.mode?.id, online: g.mode?.online, maxWaves: g.mode?.maxWaves, bots: g.bots.length, avatars: g.onlineSession?.avatars?.size, wave: g.mode?.wave, state: g.mode?.state, hud: g.mode?.getHud(g) };
});
out.guest = await guest.evaluate(() => {
  const g = window.__game;
  return { isGuest: g.isGuest, mode: g.mode?.id, bots: g.bots.length, team: g.player.team, hud: g.onlineSession?.guestHud, pos: [g.player.x, g.player.z] };
});
// guest death + respawn
await host.evaluate(() => {
  const g = window.__game;
  const a = [...(g.onlineSession?.avatars?.values() || [])][0];
  if (a) { a.spawnProtect = 0; g.damageEntity(a, 999, { from: g.player, attacker: 'player', team: 'alpha', weapon: 'TEST' }); }
});
await guest.waitForTimeout(2500);
out.guestDead = await guest.evaluate(() => ({ dead: window.__game.player.dead, overlay: window.__game._guestDeadInfo }));
await host.evaluate(() => { for (const a of window.__game.onlineSession?.avatars?.values() || []) a._respawnT = 0.01; });
await guest.waitForTimeout(3000);
out.guestRespawn = await guest.evaluate(() => ({ dead: window.__game.player.dead, hp: window.__game.player.health }));
// host death should not fail the online operation
await host.evaluate(() => { const g = window.__game; g.player.autoInjectorUsed = true; g.player.invulnT = 0; g.player.takeDamage(999, { from: { x: 0, z: 0 }, attacker: 'TEST', team: 'bravo', weapon: 'TEST' }); });
await host.waitForTimeout(2000);
out.hostDead = await host.evaluate(() => ({ dead: window.__game.player.dead, failed: window.__game.mode?.failed, respawnT: window.__game.mode?.playerRespawnT, state: window.__game.state }));
await host.evaluate(() => { if (window.__game.mode) window.__game.mode.playerRespawnT = 0.01; });
await host.waitForTimeout(3000);
out.hostRespawn = await host.evaluate(() => ({ dead: window.__game.player.dead, hp: window.__game.player.health, failed: window.__game.mode?.failed, state: window.__game.state }));
// force final wave clear
await host.evaluate(() => {
  const g = window.__game;
  g.debug.killBots();
  const m = g.mode;
  if (m) { m.wave = 10; m.wavesCleared = 9; m.state = 'active'; m.queue = []; m.waveTotal = 0; m.waveSpawned = 0; m.bossAlive = false; }
});
await host.waitForTimeout(3500);
out.hostEnd = await host.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen, info: window.__game.ui.lastMatchInfo ? { result: window.__game.ui.lastMatchInfo.result, mode: window.__game.ui.lastMatchInfo.modeName, waves: window.__game.ui.lastMatchInfo.stats?.[0]?.value } : null }));
await guest.waitForTimeout(3500);
out.guestEnd = await guest.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen, info: window.__game.ui.lastMatchInfo ? { result: window.__game.ui.lastMatchInfo.result, mode: window.__game.ui.lastMatchInfo.modeName, waves: window.__game.ui.lastMatchInfo.stats?.[0]?.value } : null }));
await guest.screenshot({ path: 'shots/coop_guest_aar.png' });
out.errors = errors.slice(0, 20);
console.log(JSON.stringify(out, null, 2));
await browser.close();
