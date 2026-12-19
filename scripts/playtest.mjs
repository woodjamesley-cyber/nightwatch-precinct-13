// Local gameplay smoke test: drives the real game in headless Chromium and reports state.
import { chromium } from 'playwright';

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.waitForTimeout(2500);

const out = {};
const snap = async (label) => {
  out[label] = await page.evaluate(() => {
    const g = window.__game;
    return {
      state: g.state, screen: g.ui.screen, mode: g.mode?.id, bots: g.bots.length,
      hp: Math.round(g.player.health), dead: g.player.dead, pos: [Math.round(g.player.x * 10) / 10, Math.round(g.player.z * 10) / 10],
      shots: g.player.shotsFired, mag: g.player.slot.mag, kills: g.playerKills,
      score: g.mode?.score ? { ...g.mode.score } : null, wave: g.mode?.wave, objective: g._lastModeHud?.objective || '',
      frames: g.footage.frames.length, events: g.footage.events.length,
    };
  });
};

// --- TDM ---
await page.evaluate(() => window.__game.startTdm({ scoreTarget: 30, allies: 3, enemies: 4 }));
await page.waitForTimeout(2200);
await snap('tdm_start');
await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
await page.keyboard.up('KeyW');
await page.mouse.move(640, 400);
await page.mouse.down();
await page.waitForTimeout(450);
await page.mouse.up();
await page.waitForTimeout(700);
await snap('tdm_after_fire');
await page.evaluate(() => window.__game.debug.killBots());
await page.waitForTimeout(1200);
await snap('tdm_after_kills');
await page.evaluate(() => { const g = window.__game; g.player.autoInjectorUsed = true; g.player.invulnT = 0; g.player.takeDamage(999, { from: { x: 0, z: 0 }, attacker: 'TEST', team: 'bravo', weapon: 'TEST' }); });
await page.waitForTimeout(4200);
await snap('tdm_after_death');
await page.evaluate(() => { const g = window.__game; if (g.mode?.score) g.mode.score.alpha = g.mode.scoreTarget - 1; g.debug.killBots(); });
await page.waitForTimeout(1800);
await snap('tdm_end');
await page.screenshot({ path: 'shots/aar1.png' });
await page.evaluate(() => window.__game.abortToMenu());
await page.waitForTimeout(900);
await snap('back_home');

// --- Campaign ---
await page.evaluate(() => window.__game.startCampaign(0));
await page.waitForTimeout(2600);
await snap('campaign');
await page.screenshot({ path: 'shots/campaign1.png' });
await page.evaluate(() => window.__game.abortToMenu());
await page.waitForTimeout(700);

// --- Siege ---
await page.evaluate(() => window.__game.startSiege({ allies: 2 }));
await page.waitForTimeout(3200);
await snap('siege');
await page.evaluate(() => window.__game.debug.winWave());
await page.waitForTimeout(1600);
await snap('siege_cleared');
await page.screenshot({ path: 'shots/siege1.png' });

// --- Pause / settings ---
await page.keyboard.press('Escape');
await page.waitForTimeout(700);
await snap('paused');
await page.evaluate(() => window.__game.resume());
await page.waitForTimeout(500);
await page.evaluate(() => window.__game.togglePause());
await page.waitForTimeout(300);
await page.evaluate(() => window.__game.ui.showScreen('settings', { tab: 'bodycam', returnTo: 'pause' }));
await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/settings1.png' });
await page.evaluate(() => window.__game.changeSetting('bodycam.filmGrain', 0.55));
await page.waitForTimeout(300);
out.setting = await page.evaluate(() => window.__game.settings.bodycam.filmGrain);
await page.evaluate(() => window.__game.abortToMenu());
await page.waitForTimeout(500);

out.errors = errors.slice(0, 20);
console.log(JSON.stringify(out, null, 2));
await browser.close();
