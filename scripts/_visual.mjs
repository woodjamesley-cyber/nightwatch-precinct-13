// Local visual QA: renders close-up character and vehicle line-ups to PNG files.
import { chromium } from 'playwright';
import fs from 'node:fs';

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--mute-audio', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message + ' @ ' + (e.stack || '').split('\n')[1]));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
await page.evaluate(() => {
  const g = window.__game;
  g.settings.video.resolutionScale = 0.7; g.settings.video.preset = 'minimal';
  g.settings.video.shadows = 'off'; g.settings.video.lighting = 'low'; g.settings.video.detail = 'low';
  g.settings.bodycam.enabled = false;
  Object.assign(g.settings.bodycam, { motionBlur: 0, bloom: 0, lensDirt: 0, filmGrain: 0, scanlines: 0, chromatic: 0, lensDistortion: 0 });
  g.applyVisualSettings();
  g.startTdm({ allies: 2, enemies: 3, scoreTarget: 999, duration: 600 });
});
await page.waitForFunction(() => window.__game.state === 'playing' && window.__game.bots.length >= 5, null, { timeout: 60000 });
await page.waitForTimeout(5000); // let PBR maps arrive

const snap = async (name, code) => {
  const res = await page.evaluate(code);
  if (res && res.url) {
    fs.writeFileSync(`shots/${name}.png`, Buffer.from(res.url.split(',')[1], 'base64'));
    console.log(name, JSON.stringify(res.info || {}));
  } else console.log(name, 'no image', JSON.stringify(res));
};

await snap('_char_setup', () => {
  const g = window.__game, p = g.player;
  window.__freeze = { px: p.x, pz: p.z };
  p.update = () => {};
  for (const b of g.bots) { b.update = () => {}; b.dead = false; b.model.reset?.(); }
  return { x: p.x, z: p.z, bots: g.bots.map((b) => b.model.kind + ':' + b.model.variant) };
});

const shotPlayer = (name, camPos, lookAt, fov) => snap(name, () => {
  const g = window.__game, p = g.player, cam = g.camera, sz = window.__freeze;
  g.map.setFocus(sz.px, sz.pz);
  for (const b of g.bots) b.model.group.position.set(sz.px + 60, -60, sz.pz);
  p.x = sz.px; p.z = sz.pz; p.y = 0; p.dead = false; p.adsBlend = 0;
  const grp = p.model.group; grp.visible = true; grp.position.set(p.x, 0, p.z); grp.rotation.set(0, 0, 0);
  const m = p.model; m.reset?.();
  for (let i = 0; i < 8; i++) m.update(0.05, { aiming: false, aimingPitch: 0.04, moving: false, crouch: 0, lean: 0 });
  p.setLight?.(false);
  const [cx, cy, cz] = __CAM__;
  cam.position.set(p.x + cx, cy, p.z + cz); cam.lookAt(p.x + __LOOK_X__, __LOOK_Y__, p.z); cam.fov = __FOV__; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  g.scene.updateMatrixWorld(true);
  g.renderer.render(g.scene, cam);
  return { url: g.renderer.domElement.toDataURL('image/png'), info: { ok: true } };
});

// Use lightweight eval builders for cameras.
await snap('player-front', () => { window.__cam = { cx: -1.1, cy: 1.35, cz: -2.9, lx: -0.05, ly: 1.02, fov: 34 }; return null; });
const renderPlayer = async (name, c) => {
  const res = await page.evaluate(({ c }) => {
    const g = window.__game, p = g.player, cam = g.camera, sz = window.__freeze;
    g.map.setFocus(sz.px, sz.pz);
    for (const b of g.bots) b.model.group.position.set(sz.px + 60, -60, sz.pz);
    p.x = sz.px; p.z = sz.pz; p.y = 0; p.dead = false; p.adsBlend = 0;
    const grp = p.model.group; grp.visible = true; grp.position.set(p.x, 0, p.z); grp.rotation.set(0, p.yaw, 0);
    const m = p.model; m.reset?.();
    for (let i = 0; i < 8; i++) m.update(0.05, { aiming: false, aimingPitch: 0.04, moving: false, crouch: 0, lean: 0 });
    p.setLight?.(false);
    cam.position.set(p.x + c.cx, c.cy, p.z + c.cz); cam.lookAt(p.x + c.lx, c.ly, p.z); cam.fov = c.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    g.scene.updateMatrixWorld(true); g.renderer.render(g.scene, cam);
    return g.renderer.domElement.toDataURL('image/png');
  }, { c });
  fs.writeFileSync(`shots/${name}.png`, Buffer.from(res.split(',')[1], 'base64'));
  console.log(name, 'saved');
};
await renderPlayer('player-front', { cx: -1.1, cy: 1.35, cz: -2.9, lx: -0.05, ly: 1.02, fov: 34 });
await renderPlayer('player-head', { cx: -0.32, cy: 1.66, cz: -1.15, lx: 0, ly: 1.58, fov: 30 });
await renderPlayer('player-aim', { cx: 1.5, cy: 1.5, cz: -2.0, lx: 0, ly: 1.2, fov: 36 });

await snap('char-lineup', () => {
  const g = window.__game, p = g.player, cam = g.camera, sz = window.__freeze;
  p.model.group.visible = false;
  g.bots.forEach((b, i) => {
    const grp = b.model.group; grp.visible = true;
    grp.position.set(sz.px - 2.75 + i * 1.28, 0, sz.pz - 0.2 + (i % 2) * 0.22);
    grp.rotation.set(0, (i - 1.5) * -0.22 + (i % 2 ? 0.18 : -0.12), 0);
    const m = b.model; m.reset?.(); b.dead = false;
    for (let k = 0; k < 5; k++) m.update(0.05, { aiming: false, aimingPitch: 0, moving: false, crouch: 0, lean: 0 });
  });
  cam.position.set(sz.px + 0.0, 1.5, sz.pz - 5.6); cam.lookAt(sz.px + 0.0, 1.0, sz.pz); cam.fov = 38; cam.updateProjectionMatrix();
  g.scene.updateMatrixWorld(true); g.renderer.render(g.scene, cam);
  return { url: g.renderer.domElement.toDataURL('image/png'), info: g.bots.map((b) => b.model.kind + ':' + b.model.variant) };
});

await snap('vehicle-lineup', () => {
  const g = window.__game, cam = g.camera, sz = window.__freeze;
  for (const b of g.bots) b.model.group.visible = false;
  for (const v of g.vehicles.vehicles) v.group.visible = false;
  const rows = { humvee: -6.8, technical: -3.2, apc: 1.4, tank: 7.2 };
  const placed = {};
  for (const type of ['humvee', 'technical', 'apc', 'tank']) {
    const v = g.vehicles.vehicles.find((x) => x.type === type); if (!v) continue;
    v.alive = true; v.group.visible = true; v.x = sz.px + rows[type]; v.z = sz.pz + 8.5; v.yaw = 0.38;
    v.group.position.set(v.x, 0, v.z); v.group.rotation.set(0, v.yaw, 0); v.turret.rotation.set(-0.06, 0, 0);
    placed[type] = 1;
  }
  g.map.setFocus(sz.px, sz.pz + 6);
  cam.position.set(sz.px + 0.3, 2.6, sz.pz - 1.2); cam.lookAt(sz.px + 0.3, 1.35, sz.pz + 8.5); cam.fov = 48; cam.updateProjectionMatrix();
  g.scene.updateMatrixWorld(true); g.renderer.render(g.scene, cam);
  return { url: g.renderer.domElement.toDataURL('image/png'), info: placed };
});

await snap('vehicle-close', () => {
  const g = window.__game, cam = g.camera, sz = window.__freeze;
  for (const o of g.vehicles.vehicles) o.group.visible = false;
  const v = g.vehicles.vehicles.find((o) => o.type === 'humvee');
  v.x = sz.px + 1.6; v.z = sz.pz + 3.6; v.yaw = 0.55; v.alive = true; v.group.visible = true;
  v.group.position.set(v.x, 0, v.z); v.group.rotation.set(0, v.yaw, 0); v.turret.rotation.set(-0.05, 0.25, 0);
  const t = g.vehicles.vehicles.find((o) => o.type === 'technical');
  t.x = sz.px - 3.4; t.z = sz.pz + 4.6; t.yaw = 0.75; t.alive = true; t.group.visible = true;
  t.group.position.set(t.x, 0, t.z); t.group.rotation.set(0, t.yaw, 0); t.turret.rotation.set(-0.05, 0.3, 0);
  cam.position.set(sz.px - 0.8, 1.85, sz.pz - 2.4); cam.lookAt(sz.px - 0.4, 1.2, sz.pz + 4.2); cam.fov = 44; cam.updateProjectionMatrix();
  g.scene.updateMatrixWorld(true); g.renderer.render(g.scene, cam);
  return { url: g.renderer.domElement.toDataURL('image/png'), info: { ok: true } };
});

await snap('vehicle-heavy', () => {
  const g = window.__game, cam = g.camera, sz = window.__freeze;
  for (const o of g.vehicles.vehicles) o.group.visible = false;
  const a = g.vehicles.vehicles.find((o) => o.type === 'apc');
  a.x = sz.px - 0.5; a.z = sz.pz + 8.5; a.yaw = 0.5; a.alive = true; a.group.visible = true; a.group.position.set(a.x, 0, a.z); a.group.rotation.set(0, a.yaw, 0);
  const k = g.vehicles.vehicles.find((o) => o.type === 'tank');
  k.x = sz.px + 7.5; k.z = sz.pz + 9.5; k.yaw = 0.45; k.alive = true; k.group.visible = true; k.group.position.set(k.x, 0, k.z); k.group.rotation.set(0, k.yaw, 0);
  cam.position.set(sz.px + 2.6, 2.9, sz.pz - 1.6); cam.lookAt(sz.px + 3.2, 1.4, sz.pz + 9.0); cam.fov = 50; cam.updateProjectionMatrix();
  g.scene.updateMatrixWorld(true); g.renderer.render(g.scene, cam);
  return { url: g.renderer.domElement.toDataURL('image/png'), info: { ok: true } };
});

console.log('errors', JSON.stringify(errors.slice(0, 8)));
await browser.close();
