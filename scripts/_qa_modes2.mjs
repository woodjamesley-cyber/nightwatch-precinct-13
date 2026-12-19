// Mode completion smoke test: TDM, Siege boss wave, Full Assault capture, Campaign 1-4.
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
  g.settings.video.resolutionScale = 0.3; g.settings.video.preset = 'minimal';
  g.settings.video.shadows = 'off'; g.settings.video.lighting = 'low'; g.settings.video.detail = 'low';
  g.settings.video.fpsLimit = 0; g.settings.bodycam.enabled = false;
  Object.assign(g.settings.bodycam, { motionBlur: 0, bloom: 0, lensDirt: 0, filmGrain: 0, scanlines: 0, chromatic: 0, lensDistortion: 0 });
  g.applyVisualSettings();
});
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const out = { modes: {}, errors };
const log = (name, data) => console.log('STEP', name, JSON.stringify(data));
const until = async (fn, timeout = 30000, arg) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await page.evaluate(fn, arg)) return true; await wait(250); }
  return false;
};
const info = () => ev(() => { const g = window.__game, i = g.ui.lastMatchInfo; return { state: g.state, screen: g.ui.screen, result: i?.result, mode: i?.modeName, mission: i?.missionName || i?.mission || null, score: i?.score || null, xp: i?.xp?.gained ?? null }; });
const abort = async () => { await ev(() => window.__game.abortToMenu()); await wait(400); };

// ---------------- TDM ----------------
await ev(() => window.__game.startTdm({ allies: 2, enemies: 2, scoreTarget: 5, duration: 120 }));
await until(() => window.__game.state === 'playing'); await wait(900);
out.modes.tdm = { start: await ev(() => { const g = window.__game; return { bots: g.bots.length, hud: g.mode.getHud(g) }; }) };
await ev(() => { const g = window.__game; g.mode.score.alpha = g.mode.scoreTarget - 1; g.debug.killBots(); });
await until(() => window.__game.state === 'after', 20000);
out.modes.tdm.end = await info(); log('tdm', out.modes.tdm.end); await abort();

// ---------------- SIEGE (boss wave 5 + victory) ----------------
await ev(() => window.__game.startSiege({ allies: 1, maxWaves: 5 }));
await until(() => window.__game.state === 'playing'); await wait(900);
await ev(() => { const m = window.__game.mode; m.wave = 4; m.state = 'intermission'; m.interT = 0.05; });
const bossUp = await until(() => { const g = window.__game, m = g.mode; return m.wave >= 5 && m.bossAlive && g.bots.some((b) => b.boss && !b.dead); }, 30000);
out.modes.siege = { bossUp, wave: await ev(() => window.__game.mode.wave), hud: await ev(() => window.__game.mode.getHud(window.__game)) };
log('siege_boss', { bossUp, wave: out.modes.siege.wave, bossAlive: out.modes.siege.hud.bossAlive, enemiesLeft: out.modes.siege.hud.enemiesLeft });
await ev(() => window.__game.debug.killBots());
await until(() => window.__game.state === 'after', 30000);
out.modes.siege.end = await info(); log('siege_end', out.modes.siege.end); await abort();

// ---------------- FULL ASSAULT (real flag capture + win) ----------------
await ev(() => window.__game.startAssault({ allies: 2, enemies: 2, scoreTarget: 20, duration: 120 }));
await until(() => window.__game.state === 'playing'); await wait(900);
const flag = await ev(() => { const g = window.__game, f = g.mode.flags.find((x) => x.owner !== 'alpha'); if (!f) return null; g.debug.teleport(f.x, f.z, 0, 0); return { id: f.id, x: f.x, z: f.z, owner: f.owner }; });
const captured = await until(() => { const g = window.__game, f = g.mode.flags.find((x) => x.id === (window.__qaFlag || 'B')); return false; }, 100);
const capOk = await until((id) => { const g = window.__game, f = g.mode.flags.find((x) => x.id === id); return f && f.owner === 'alpha'; }, 35000, flag?.id);
out.modes.assault = { flag, capOk, after: await ev(() => { const g = window.__game, f = g.mode.flags.find((x) => x.id === (g.mode.flags.find((y) => y.owner === 'alpha' && y.id !== 'A')?.id || 'A')); return { score: { ...g.mode.score }, owner: f?.owner, progress: f?.progress }; }) };
log('assault_capture', out.modes.assault);
await ev(() => { const g = window.__game; g.mode.score.alpha = g.mode.scoreTarget - 1; g.mode.score.bravo = 0; });
await until(() => window.__game.state === 'after', 20000);
out.modes.assault.end = await info(); log('assault_end', out.modes.assault.end); await abort();

// ---------------- CAMPAIGN 1-4 ----------------
for (let mi = 0; mi < 4; mi++) {
  await ev((i) => window.__game.startCampaign(i), mi);
  await until(() => window.__game.state === 'playing'); await wait(900);
  const m = { start: await ev(() => { const g = window.__game, md = g.mode; return { mission: md.mission?.name, code: md.mission?.code, steps: md.mission?.steps?.length, step: md.step?.type, hud: md.getHud(g) }; }), steps: [] };
  for (let k = 0; k < 16; k++) {
    const st = await ev(() => {
      const g = window.__game, md = g.mode;
      if (!md || md.over || g.state !== 'playing') return { done: true, state: g.state };
      const step = md.step;
      if (!step) return { done: true, noStep: true };
      if (step.type === 'reach' && step.zone) {
        const x = (step.zone.x1 + step.zone.x2) / 2, z = (step.zone.z1 + step.zone.z2) / 2;
        g.debug.teleport(x, z, 0, 0);
      } else if (step.type === 'interact' && step.pos) {
        g.debug.teleport(step.pos.x, step.pos.z, 0, 0);
      }
      if (step.type === 'clear' || step.type === 'survive' || step.type === 'defend') g.debug.killBots();
      if (step.type === 'survive') { md.surviveT = 0.05; md.waveT = 99; }
      if (!md.completing) { md.completeStep(g); md.transitionT = 0.05; }
      return { done: false, idx: md.stepIndex, type: step.type, label: step.label };
    });
    if (st.done) break;
    m.steps.push(st);
    await until((idx) => { const g = window.__game, md = g.mode; return !md || md.over || g.state !== 'playing' || md.stepIndex !== idx || md.completing; }, 14000, st.idx);
    await wait(250);
  }
  const ended = await until(() => window.__game.state === 'after', 25000);
  await wait(500);
  m.end = await info(); m.ended = ended;
  out.modes[`campaign${mi + 1}`] = m;
  log(`campaign${mi + 1}`, { mission: m.start.mission, steps: m.steps.length, ended, result: m.end.result, mode: m.end.mode });
  await abort();
}

out.errors = errors.slice(0, 25);
console.log('RESULT ' + JSON.stringify(out));
await browser.close();
