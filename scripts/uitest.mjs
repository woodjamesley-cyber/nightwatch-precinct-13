import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.waitForTimeout(2000);
const out = { screens: {}, tabs: {} };
for (const s of ['campaign', 'freeplay', 'loadout', 'manual', 'settings', 'online']) {
  await page.evaluate((name) => window.__game.ui.showScreen(name), s);
  await page.waitForTimeout(500);
  out.screens[s] = await page.evaluate(() => ({ screen: window.__game.ui.screen, nodes: document.querySelectorAll('#screen-root .screen').length, text: (document.querySelector('#screen-root .screen')?.innerText || '').slice(0, 80) }));
  if (['campaign', 'loadout', 'settings', 'online'].includes(s)) await page.screenshot({ path: `shots/ui_${s}.png` });
}
await page.evaluate(() => window.__game.ui.showScreen('settings'));
for (const tab of ['controls', 'video', 'bodycam', 'audio', 'gameplay', 'performance']) {
  await page.evaluate((t) => { const g = window.__game; g.ui.settingsTab = t; g.ui._rerenderSettings(); }, tab);
  await page.waitForTimeout(250);
  out.tabs[tab] = await page.evaluate(() => ({ rows: document.querySelectorAll('#set-panel .set-row').length, binds: document.querySelectorAll('#set-panel .bind-row').length, text: (document.querySelector('#set-panel')?.innerText || '').slice(0, 60) }));
}
await page.screenshot({ path: 'shots/ui_settings_perf.png' });
// benchmark flow (shortened passes for headless)
await page.evaluate(() => {
  const g = window.__game;
  g.settings.video.resolutionScale = 0.4; g.settings.video.preset = 'minimal';
  g.settings.bodycam.motionBlur = 0; g.settings.bodycam.bloom = 0; g.settings.bodycam.lensDirt = 0;
  g.applyVisualSettings();
  g.ui.showScreen('home');
  g.startBenchmark();
  g.bench.passDur = 1.6; g.bench.warm = 0.2;
});
await page.waitForTimeout(1200);
out.benchRunning = await page.evaluate(() => ({ state: window.__game.state, running: window.__game.bench.running, overlay: !!document.querySelector('.bench-overlay'), text: (document.querySelector('.bench-panel')?.innerText || '').slice(0, 80) }));
await page.screenshot({ path: 'shots/bench_running.png' });
await page.waitForFunction(() => window.__game.bench.phase === 'done', null, { timeout: 120000 });
out.benchDone = await page.evaluate(() => ({ phase: window.__game.bench.phase, result: window.__game.bench.result ? { target: window.__game.bench.result.target, passed: window.__game.bench.result.passed, before: window.__game.bench.result.avgBefore, after: window.__game.bench.result.avgAfter, rows: window.__game.bench.result.rows.length } : null, overlay: !!document.querySelector('.bench-overlay') }));
await page.screenshot({ path: 'shots/bench_done.png' });
await page.evaluate(() => window.__game.finishBenchmark(true));
await page.waitForTimeout(800);
out.benchKept = await page.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen, preset: window.__game.settings.video.preset, overlay: !!document.querySelector('.bench-overlay') }));
out.errors = errors.slice(0, 25);
console.log(JSON.stringify(out, null, 2));
await browser.close();
