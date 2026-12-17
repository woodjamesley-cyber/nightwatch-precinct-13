// Dynamic light rig: bright Fortnite-style daylight, quality-scaled interior lights, emergency beacon.
import * as THREE from 'three';

// Apply shadow settings from the current quality profile. Called after the map's own
// setQuality so shadow toggles follow video.shadows without editing map.js.
function applyShadowQuality(m, sun) {
  if (!sun) return;
  const shadows = (m.quality && m.quality.shadows) || 'high';
  const on = shadows !== 'off';
  sun.castShadow = on;
  const coarse = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || /Android|Mobile/i.test(navigator.userAgent || ''));
  const size = shadows === 'high' && !coarse ? 2048 : 1024;
  if (sun.shadow.mapSize.x !== size || sun.shadow.mapSize.y !== size) {
    sun.shadow.mapSize.set(size, size);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  // Keep the shadow frustum centered on the sun target after a quality change.
  if (sun.shadow.camera) sun.shadow.camera.updateProjectionMatrix();
}

const SUN_OFFSET = new THREE.Vector3(-28, 42, 22);

export function setupLighting(m) {
  // ---- Global daylight rig ----
  const hemi = new THREE.HemisphereLight(0x9fd8ff, 0x6b7a5a, 1.25);
  m.lightRoot.add(hemi);

  const ambient = new THREE.AmbientLight(0xbfd4ff, 0.45);
  m.lightRoot.add(ambient);

  // Warm key sun. `moon` is kept as an alias for older code that reads globalLights.moon.
  const sun = new THREE.DirectionalLight(0xfff1d0, 2.6);
  sun.position.copy(SUN_OFFSET);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 140;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.5;
  m.lightRoot.add(sun);
  m.lightRoot.add(sun.target);

  // Cool sky fill from the opposite side for readable silhouettes.
  const fill = new THREE.DirectionalLight(0x8fc4ff, 0.55);
  fill.position.set(24, 18, -20);
  fill.target.position.set(0, 0, 0);
  m.lightRoot.add(fill);
  m.lightRoot.add(fill.target);

  m.globalLights = { hemi, ambient, moon: sun, sun, fill };

  const addPoint = (name, x, y, z, color, intensity, distance, decay = 1.9, extraTier = 0, fixtureKey = null, flickerType = 'soft', seed = 1) => {
    const l = new THREE.PointLight(color, intensity, distance, decay);
    l.position.set(x, y, z);
    l.userData.name = name;
    m.lightRoot.add(l);
    const fixture = fixtureKey ? m.fixtures[fixtureKey] : null;
    if (fixtureKey || flickerType) {
      m.flickers.push({
        light: l, base: intensity, type: flickerType, seed,
        mat: fixture ? fixture.tubeMat : null, color: fixture ? fixture.baseColor.clone() : null,
        glows: fixture ? fixture.glows : null,
      });
    }
    if (extraTier > 0) m.extraLights.push({ light: l, tier: extraTier, onLow: false, name });
    return l;
  };

  // ---- Key interior lights (always on). Intensities are ~40-46% of the old night rig
  // so the sun and sky dominate while rooms still read clearly. ----
  addPoint('lobby', 0.9, 3.3, 6.1, 0xffd0a0, 42, 21, 1.8, 0, 'lobby_main', 'soft', 1.9);
  addPoint('corridor', -0.5, 3.25, -0.45, 0xbfd6ff, 28, 25, 1.9, 0, 'corr_2', 'soft', 2.6);
  addPoint('holding', -14.1, 3.15, -5.6, 0xff2f22, 16, 19, 1.9, 1, 'holding_alarm', 'alarm', 1.2);
  addPoint('morgue', -3.85, 3.15, -6.8, 0xa8dcff, 24, 18, 1.8, 1, 'morgue_main', 'bad', 3.6);
  // Cool broken light in the briefing room adds shape near the TV
  addPoint('briefing', 14.5, 3.25, 3.3, 0x7a9bd6, 12, 14, 2.0, 2, 'briefing_main', 'pulse', 4.8);

  // ---- Extra lights (quality-scaled) ----
  addPoint('bullpen', -13.2, 3.2, 4.8, 0xcfe2ff, 30, 19, 1.8, 1, 'bullpen_main', 'bad', 4.1);
  addPoint('armory', 5.25, 3.15, -6.7, 0xffb060, 26, 17, 1.8, 1, 'armory_main', 'soft', 5.2);
  addPoint('archive', 14.8, 3.2, -6.9, 0x6fb2e8, 20, 17, 1.8, 1, 'archive_main', 'soft', 6.4);
  addPoint('rearAlley', 15.6, 4.5, -17.6, 0xffb46a, 28, 23, 1.9, 2, null, 'bad', 7.6);
  addPoint('eastAlley', 26.2, 4.7, 6.5, 0xffb46a, 20, 19, 1.9, 2, null, 'soft', 8.9);

  // Entrance emergency beacon (red/blue cycling). Reduced for daylight.
  const beacon = new THREE.PointLight(0xff2a1a, 20, 32, 1.7);
  beacon.position.set(0, 4.9, 13.0);
  m.lightRoot.add(beacon);
  m.beaconLight = beacon;

  // Keep the beacon in the same reduced range after map.update() sets its cycling
  // intensity. Also slide the sun rig with the map focus so shadows stay crisp when the
  // player moves out to the plaza, alleys or outer streets.
  if (!m._nwLightUpdateWrapped && typeof m.update === 'function') {
    const baseUpdate = m.update.bind(m);
    m.update = (dt, time) => {
      baseUpdate(dt, time);
      // map.update() writes the full beacon intensity each frame; scale it once here.
      if (m.beaconLight) m.beaconLight.intensity *= 0.45;
      const fx = Number.isFinite(m.focusX) ? m.focusX : 0;
      const fz = Number.isFinite(m.focusZ) ? m.focusZ : 0;
      sun.target.position.set(fx, 0, fz);
      sun.position.set(fx + SUN_OFFSET.x, SUN_OFFSET.y, fz + SUN_OFFSET.z);
      sun.target.updateMatrixWorld();
      sun.updateMatrixWorld();
    };
    m._nwLightUpdateWrapped = true;
  }

  // Wrap setQuality so sun shadows follow the video.shadows quality setting.
  if (!m._nwShadowQualityWrapped && typeof m.setQuality === 'function') {
    const baseSetQuality = m.setQuality.bind(m);
    m.setQuality = (q = {}) => {
      baseSetQuality(q);
      applyShadowQuality(m, sun);
      if (m.shadowsEnabled !== undefined) m.shadowsEnabled = sun.castShadow;
    };
    m._nwShadowQualityWrapped = true;
  }

  // Stage lights for hero glows (low-cost fake bounce)
  m.lightRoot.updateMatrixWorld(true);
  m.setQuality(m.quality);
  // nudge extraLights: briefing extraTier 2
  for (const e of m.extraLights) if (e.name === 'briefing') e.tier = 2;
}
