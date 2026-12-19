import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.evaluate(() => {
  const g = window.__game;
  g.settings.video.resolutionScale = 0.5; g.settings.video.preset = 'minimal';
  g.settings.bodycam.motionBlur = 0; g.settings.bodycam.bloom = 0; g.settings.bodycam.lensDirt = 0;
  g.applyVisualSettings();
  g.startCampaign(0);
});
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await page.waitForTimeout(2500);
const out = {};
out.start = await page.evaluate(() => { const g = window.__game; return { state: g.state, mode: g.mode?.id, mission: g.mode?.mission?.name, steps: g.mode?.mission?.steps?.length, stepIndex: g.mode?.stepIndex, step: g.mode?.step?.type, hud: g.mode?.getHud(g) }; });
// pause / resume
await page.keyboard.press('Escape');
await page.waitForTimeout(900);
out.paused = await page.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen }));
await page.screenshot({ path: 'shots/pause_current.png' });
await page.evaluate(() => window.__game.resume());
await page.waitForTimeout(900);
out.resumed = await page.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen }));
// walk mission to the end by completing each step
for (let i = 0; i < 14; i++) {
  const st = await page.evaluate(() => window.__game.state);
  if (st !== 'playing') break;
  await page.evaluate(() => {
    const g = window.__game, m = g.mode;
    if (!m || m.over) return;
    g.debug.killBots();
    if (m.playerRespawnT > 0) return;
    if (!m.completing) { m.completeStep(g); m.transitionT = 0.02; }
    else m.transitionT = 0.02;
  });
  await page.waitForTimeout(1500);
}
await page.waitForTimeout(1500);
out.end = await page.evaluate(() => {
  const g = window.__game;
  const info = g.ui.lastMatchInfo;
  return { state: g.state, screen: g.ui.screen, result: info?.result, mode: info?.modeName, cleared: Object.keys(g.profile?.missions || {}), xp: g.profile?.xp };
});
await page.screenshot({ path: 'shots/campaign_aar.png' });
// mission 2 should now be unlocked; start it
await page.evaluate(() => window.__game.startCampaign(1));
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await page.waitForTimeout(2000);
  out.m2 = await page.evaluate(() => { const g = window.__game; return { mission: g.mode?.mission?.name, steps: g.mode?.mission?.steps?.length, step: g.mode?.step?.type, mode: g.mode?.id, cleared: Object.keys(g.profile?.missions || {}) }; });
out.errors = errors.slice(0, 20);
console.log(JSON.stringify(out, null, 2));
await browser.close();
