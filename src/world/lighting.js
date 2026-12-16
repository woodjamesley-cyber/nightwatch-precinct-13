// Dynamic light rig: key lights, extra lights (quality-scaled), moon, hemisphere, emergency beacon.
import * as THREE from 'three';

export function setupLighting(m) {
  // Global lights
  const hemi = new THREE.HemisphereLight(0x2c4470, 0x0a0e14, 0.55);
  m.lightRoot.add(hemi);
  const ambient = new THREE.AmbientLight(0x1c2740, 0.32);
  m.lightRoot.add(ambient);
  const moon = new THREE.DirectionalLight(0x8fa8ff, 1.05);
  moon.position.set(-24, 32, 16);
  moon.target.position.set(0, 0, 0);
  m.lightRoot.add(moon);
  m.lightRoot.add(moon.target);
  m.globalLights = { hemi, ambient, moon };

  // Extra cool fill from the east for silhouette readability
  const fill = new THREE.DirectionalLight(0x4a6d9e, 0.28);
  fill.position.set(20, 14, -18);
  m.lightRoot.add(fill);
  m.globalLights.fill = fill;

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

  // ---- Key lights (always on) ----
  addPoint('lobby', 0.9, 3.3, 6.1, 0xffd0a0, 60, 19, 1.8, 0, 'lobby_main', 'soft', 1.9);
  addPoint('corridor', -0.5, 3.25, -0.45, 0xbfd6ff, 38, 23, 1.9, 0, 'corr_2', 'soft', 2.6);
  addPoint('holding', -14.1, 3.15, -5.6, 0xff2f22, 24, 17, 1.9, 0, 'holding_alarm', 'alarm', 1.2);
  addPoint('morgue', -3.85, 3.15, -6.8, 0xa8dcff, 34, 16, 1.8, 0, 'morgue_main', 'bad', 3.6);
  // Cool broken light in the briefing room adds shape near the TV
  addPoint('briefing', 14.5, 3.25, 3.3, 0x7a9bd6, 16, 12, 2.0, 2, 'briefing_main', 'pulse', 4.8);

  // ---- Extra lights (quality-scaled) ----
  addPoint('bullpen', -13.2, 3.2, 4.8, 0xcfe2ff, 40, 17, 1.8, 1, 'bullpen_main', 'bad', 4.1);
  addPoint('armory', 5.25, 3.15, -6.7, 0xffb060, 36, 15, 1.8, 1, 'armory_main', 'soft', 5.2);
  addPoint('archive', 14.8, 3.2, -6.9, 0x6fb2e8, 26, 15, 1.8, 1, 'archive_main', 'soft', 6.4);
  addPoint('rearAlley', 15.6, 4.5, -17.6, 0xffb46a, 46, 21, 1.9, 2, null, 'bad', 7.6);
  addPoint('eastAlley', 26.2, 4.7, 6.5, 0xffb46a, 30, 17, 1.9, 2, null, 'soft', 8.9);

  // Entrance emergency beacon (red/blue cycling)
  const beacon = new THREE.PointLight(0xff2a1a, 30, 30, 1.7);
  beacon.position.set(0, 4.9, 13.0);
  m.lightRoot.add(beacon);
  m.beaconLight = beacon;

  // Stage lights for hero glows (low-cost fake bounce)
  m.lightRoot.updateMatrixWorld(true);
  m.setQuality(m.quality);
  // nudge extraLights: briefing extraTier 2
  for (const e of m.extraLights) if (e.name === 'briefing') e.tier = 2;
}
