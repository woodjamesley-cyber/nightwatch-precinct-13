// Two-client online smoke test: room create/join/start, snapshots, guest fire, avatar death, match end.
import { chromium } from 'playwright';

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const errors = [];
const mk = async (label) => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message} @ ${(e.stack || '').split('\n')[1] || ''}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`); });
  await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !!window.__game, null, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.settings.video.resolutionScale = 0.4;
    g.settings.video.preset = 'minimal';
    g.settings.bodycam.motionBlur = 0;
    g.settings.bodycam.bloom = 0;
    g.settings.bodycam.lensDirt = 0;
    g.applyVisualSettings();
    g.ui.showScreen('online');
  });
  await page.waitForFunction(() => window.__game.online.state.status === 'connected', null, { timeout: 60000 });
  return page;
};

const host = await mk('host');
const guest = await mk('guest');
const out = {};

await host.evaluate(() => window.__game.online.create('pvp', 4));
await host.waitForFunction(() => !!window.__game.online.state.room, null, { timeout: 15000 });
const code = await host.evaluate(() => window.__game.online.state.room.code);
out.code = code;
await guest.evaluate((c) => window.__game.online.join(c), code);
await guest.waitForFunction(() => !!window.__game.online.state.room, null, { timeout: 15000 });
out.room = await host.evaluate(() => ({ players: window.__game.online.state.room.players.length, host: window.__game.online.state.room.hostId === window.__game.online.state.you }));

await host.evaluate(() => window.__game.online.startMatch());
await host.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await guest.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await host.waitForTimeout(5000);

out.host = await host.evaluate(() => {
  const g = window.__game;
  return { state: g.state, mode: g.mode?.id, bots: g.bots.length, avatars: g.onlineSession?.avatars?.size, score: g.mode?.score, hud: g.mode?.getHud(g) };
});
out.guest = await guest.evaluate(() => {
  const g = window.__game;
  return { state: g.state, isGuest: g.isGuest, mode: g.mode?.id, bots: g.bots.length, team: g.player.team, hud: g.onlineSession?.guestHud, pos: [g.player.x, g.player.z] };
});

// guest movement + fire
await guest.keyboard.down('KeyW');
await guest.waitForTimeout(1400);
await guest.keyboard.up('KeyW');
await guest.mouse.move(550, 360);
await guest.mouse.down();
await guest.waitForTimeout(500);
await guest.mouse.up();
await guest.waitForTimeout(2500);
out.guestAfter = await guest.evaluate(() => {
  const g = window.__game;
  return { pos: [Math.round(g.player.x * 10) / 10, Math.round(g.player.z * 10) / 10], shots: g.player.shotsFired, mag: g.player.slot.mag, team: g.player.team };
});
out.hostAfter = await host.evaluate(() => {
  const g = window.__game;
  const id = g.online.state.you;
  const guestId = [...(g.onlineSession?.avatars?.keys() || [])][0];
  const a = guestId ? g.onlineSession.avatars.get(guestId) : null;
  return { avatars: g.onlineSession?.avatars?.size, guestId, avatar: a ? { x: Math.round(a.x * 10) / 10, z: Math.round(a.z * 10) / 10, shots: a.shots, hp: a.hp, dead: a.dead, team: a.team } : null };
});

// host kills the guest avatar
await host.evaluate(() => {
  const g = window.__game;
  const guestId = [...(g.onlineSession?.avatars?.keys() || [])][0];
  const a = guestId ? g.onlineSession.avatars.get(guestId) : null;
  if (a) { a.spawnProtect = 0; g.damageEntity(a, 999, { from: g.player, attacker: 'player', team: 'alpha', weapon: 'TEST', headshot: true }); }
});
// Software WebGL can run in slow motion, so poll for the death snapshot instead of a fixed wait.
await guest.waitForFunction(() => window.__game.player.dead && !!window.__game._guestDeadInfo, null, { timeout: 25000 }).catch(() => {});
out.guestDead = await guest.evaluate(() => {
  const g = window.__game;
  return { dead: g.player.dead, hp: g.player.health, overlay: g._guestDeadInfo, score: g.onlineSession?.guestHud?.scoreAlpha };
});
out.hostKill = await host.evaluate(() => {
  const g = window.__game;
  return { kills: g.playerKills, score: g.mode?.score, avatars: [...(g.onlineSession?.avatars?.values() || [])].map((a) => ({ dead: a.dead, rt: a._respawnT, hp: a.hp })) };
});
await guest.screenshot({ path: 'shots/online_guest_dead.png' });

// force avatar respawn
await host.evaluate(() => { const g = window.__game; for (const a of g.onlineSession?.avatars?.values() || []) a._respawnT = 0.01; });
await guest.waitForFunction(() => !window.__game.player.dead && window.__game.player.health > 90, null, { timeout: 25000 }).catch(() => {});
out.guestRespawn = await guest.evaluate(() => ({ dead: window.__game.player.dead, hp: window.__game.player.health, team: window.__game.player.team }));

// end the match
await host.evaluate(() => { const g = window.__game; if (g.mode?.score) g.mode.score.alpha = g.mode.scoreTarget - 1; g.debug.killBots(); });
await host.waitForTimeout(3000);
out.hostEnd = await host.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen, mode: window.__game.lastMatchInfo?.modeName, xp: window.__game.lastMatchInfo?.xp?.gained }));
await guest.waitForTimeout(3000);
out.guestEnd = await guest.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen, mode: window.__game.lastMatchInfo?.modeName, xp: window.__game.lastMatchInfo?.xp?.gained, kills: window.__game.playerKills }));
await host.screenshot({ path: 'shots/online_host_aar.png' });
await guest.screenshot({ path: 'shots/online_guest_aar.png' });

out.errors = errors.slice(0, 25);
console.log(JSON.stringify(out, null, 2));
await browser.close();
