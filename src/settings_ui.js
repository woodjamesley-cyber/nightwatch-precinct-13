// Settings screen schema, formatting and HTML rendering. Every option is granular and editable.
import { BINDING_LABELS, DEFAULT_BINDINGS, DEFAULT_PAD_BINDINGS, PAD_BINDING_LABELS, QUALITY_PROFILES, padButtonName } from './config.js';
import { formatKeyName } from './utils.js';

export const SETTINGS_TABS = [
  { id: 'controls', label: 'CONTROLS', num: '01' },
  { id: 'video', label: 'VIDEO', num: '02' },
  { id: 'bodycam', label: 'BODYCAM (OPTIONAL)', num: '03' },
  { id: 'audio', label: 'AUDIO', num: '04' },
  { id: 'gameplay', label: 'GAMEPLAY', num: '05' },
  { id: 'performance', label: 'PERFORMANCE', num: '06' },
];

export const FORMATTERS = {
  pct: (v) => `${Math.round(v * 100)}%`,
  pctDec: (v) => `${(v * 100).toFixed(1)}%`,
  deg: (v) => `${Math.round(v)}°`,
  int: (v) => `${Math.round(v)}`,
  dec1: (v) => Number(v).toFixed(1),
  dec2: (v) => Number(v).toFixed(2),
  sens: (v) => Number(v).toFixed(4),
  mult: (v) => `${Number(v).toFixed(2)}×`,
  sec: (v) => `${Number(v).toFixed(1)}s`,
};

export function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }

const R = (path, label, min, max, step, fmt, desc = '') => ({ type: 'range', path, label, min, max, step, fmt, desc });
const T = (path, label, desc = '') => ({ type: 'toggle', path, label, desc });
const S = (path, label, options, desc = '') => ({ type: 'select', path, label, options, desc });

export const SETTINGS_ITEMS = {
  controls: [
    S('controls.inputMode', 'INPUT METHOD', [['auto', 'AUTOMATIC (DETECT)'], ['kbm', 'KEYBOARD + MOUSE'], ['touch', 'TOUCH CONTROLS'], ['controller', 'CONTROLLER']], 'Choose how you want to play. Automatic switches to keyboard + mouse when you use the mouse, and to touch or controller when you use them. Mouse look captures the pointer; the first click only captures.'),
    R('controls.mouseSensitivity', 'MOUSE LOOK SENSITIVITY', 0.0005, 0.006, 0.0001, 'sens', 'Only affects keyboard + mouse play.'),
    R('controls.adsSensitivity', 'AIM-DOWN-SIGHTS SENSITIVITY', 0.2, 1.2, 0.05, 'mult', 'Look speed multiplier while aiming.'),
    R('controls.controllerSensitivity', 'CONTROLLER LOOK SENSITIVITY', 0.6, 6, 0.1, 'mult', 'Right-stick look speed.'),
    R('controls.touchSensitivity', 'TOUCH LOOK SENSITIVITY', 0.8, 8, 0.1, 'x', 'Drag-look speed on the touch layer.', 'times'),
    R('controls.deadzone', 'STICK DEADZONE', 0, 0.4, 0.01, 'pct', 'Ignore small stick movements near center.'),
    R('controls.aimAssist', 'AIM ASSIST STRENGTH', 0, 1, 0.05, 'pct', 'Sticky aim, slowdown and bullet magnetism. Touch and controller only.'),
    R('controls.aimSlowdown', 'AIM ASSIST SLOWDOWN', 0, 1, 0.05, 'pct', 'How much the look speed drops when your reticle is near a suspect.'),
    S('controls.aimButtonMode', 'AIM BUTTON BEHAVIOUR', [['hold', 'HOLD TO AIM'], ['toggle', 'TOGGLE AIM (TOUCH)']]),
    S('controls.crouchMode', 'CROUCH BEHAVIOUR', [['toggle', 'TOGGLE'], ['hold', 'HOLD']], 'Touch controls always toggle crouch.'),
    T('controls.autoSprint', 'AUTO SPRINT', 'Sprint when moving forward at full speed and not aiming.'),
    T('controls.vibration', 'CONTROLLER VIBRATION'),
    T('controls.leftHanded', 'LEFT-HANDED TOUCH LAYOUT', 'Mirror the on-screen stick and buttons.'),
    R('controls.touchSize', 'TOUCH CONTROL SIZE', 0.75, 1.35, 0.05, 'mult'),
  ],
  video: [
    R('video.resolutionScale', 'RENDER RESOLUTION SCALE', 0.4, 1.0, 0.05, 'pct', 'Lower renders fewer pixels and is the biggest performance lever.'),
    R('video.brightness', 'BRIGHTNESS', 0.6, 1.6, 0.02, 'pct', 'Applied after tone mapping.'),
    R('video.fov', 'FIELD OF VIEW', 60, 105, 1, 'deg'),
    R('video.cameraDistance', 'THIRD-PERSON CAMERA DISTANCE', 1.4, 4.5, 0.05, 'dec2', 'How far the over-the-shoulder camera sits behind your officer. Closer is the Fortnite / COD default.'),
    R('video.cameraShoulder', 'SHOULDER OFFSET', 0.2, 1.0, 0.05, 'dec2', 'How far the camera shifts to the right of your officer.'),
    R('video.cameraHeight', 'CAMERA HEIGHT', 0.0, 0.6, 0.02, 'dec2', 'Vertical offset of the over-the-shoulder camera.'),
    S('video.shadows', 'SHADOW QUALITY', [['off', 'OFF'], ['low', 'LOW'], ['high', 'HIGH']]),
    S('video.lighting', 'DYNAMIC LIGHTING', [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']], 'Controls extra room and alley lights.'),
    S('video.detail', 'SCENE DETAIL', [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']], 'Controls small props, decals and extra geometry.'),
    R('video.particles', 'PARTICLE DENSITY', 0, 1.5, 0.05, 'pct', 'Rain, sparks, blood, dust and smoke.'),
    S('video.anisotropy', 'TEXTURE FILTERING', [[1, 'OFF (1×)'], [2, 'LOW (2×)'], [4, 'MEDIUM (4×)'], [8, 'HIGH (8×)']]),
    S('video.fpsLimit', 'FRAME RATE LIMIT', [[0, 'UNLIMITED'], [30, '30 FPS'], [45, '45 FPS'], [60, '60 FPS'], [90, '90 FPS'], [120, '120 FPS'], [144, '144 FPS']]),
    T('video.showFps', 'SHOW FPS COUNTER'),
  ],
  bodycam: [
    T('bodycam.enabled', 'BODYCAM FILTER (OPTIONAL)', 'OFF gives the clean Fortnite-style look. ON enables the bodycam lens, grain, stamp and overlay.'),
    S('bodycam.colorGrade', 'COLOR GRADE', [['fortnite', 'FORTNITE DAY (VIBRANT)'], ['day', 'CLEAR DAY'], ['night', 'NIGHT PATROL (COOL)'], ['neutral', 'NEUTRAL'], ['warm', 'WARM SODIUM'], ['cold', 'COLD RAIN'], ['raw', 'RAW SENSOR']], 'Color grade used when the bodycam filter is ON. The clean look always uses the vibrant Fortnite day grade.'),
    R('bodycam.overlayOpacity', 'OVERLAY & STAMP OPACITY', 0.25, 1, 0.01, 'pct'),
    R('bodycam.filmGrain', 'FILM GRAIN', 0, 1, 0.01, 'pct'),
    R('bodycam.lensDistortion', 'LENS DISTORTION', 0, 1, 0.01, 'pct'),
    R('bodycam.chromatic', 'CHROMATIC ABERRATION', 0, 1, 0.01, 'pct'),
    R('bodycam.motionBlur', 'MOTION BLUR', 0, 1, 0.01, 'pct'),
    R('bodycam.vignette', 'VIGNETTE', 0, 1, 0.01, 'pct'),
    R('bodycam.scanlines', 'SCANLINES', 0, 1, 0.01, 'pct'),
    R('bodycam.bloom', 'BLOOM / HALATION', 0, 1, 0.01, 'pct'),
    R('bodycam.lensDirt', 'LENS DIRT & SMEAR', 0, 1, 0.01, 'pct'),
    R('bodycam.sway', 'WEAPON SWAY', 0, 1.5, 0.05, 'pct', 'Also scales idle breathing sway on the weapon.'),
    R('bodycam.cameraBob', 'CAMERA BOB', 0, 1.5, 0.05, 'pct'),
    R('bodycam.breathing', 'BREATHING SWAY', 0, 1.5, 0.05, 'pct'),
    T('bodycam.timestamp', 'DATE STAMP'),
    T('bodycam.showTimecode', 'TIMECODE'),
    T('bodycam.recBlink', 'BLINKING REC INDICATOR'),
    T('bodycam.battery', 'BATTERY INDICATOR'),
  ],
  audio: [
    R('audio.master', 'MASTER VOLUME', 0, 1, 0.01, 'pct'),
    R('audio.sfx', 'WEAPONS & EFFECTS', 0, 1, 0.01, 'pct'),
    R('audio.ambience', 'AMBIENCE & RAIN', 0, 1, 0.01, 'pct'),
    R('audio.radio', 'RADIO CHATTER', 0, 1, 0.01, 'pct'),
    R('audio.heartbeat', 'HEARTBEAT & BREATH', 0, 1, 0.01, 'pct'),
    R('audio.voice', 'STINGERS & HORROR', 0, 1, 0.01, 'pct'),
    T('audio.muteOnBlur', 'MUTE WHEN TAB LOSES FOCUS', 'Also pauses the game.'),
  ],
  gameplay: [
    S('gameplay.difficulty', 'DIFFICULTY', [['recruit', 'RECRUIT'], ['veteran', 'VETERAN'], ['nightmare', 'NIGHTMARE']], 'Applies to new and current matches.'),
    S('gameplay.horrorIntensity', 'HORROR INTENSITY', [['full', 'FULL — DISTURBING'], ['reduced', 'REDUCED'], ['off', 'OFF']], 'Controls jump scares, whispers, flickers and terror events.'),
    T('gameplay.subtitles', 'RADIO SUBTITLES'),
    T('gameplay.hints', 'CONTROL HINTS'),
    T('gameplay.killFeed', 'KILL FEED'),
    T('gameplay.damageNumbers', 'DAMAGE NUMBERS'),
    T('gameplay.showHitMarkers', 'HIT MARKERS'),
    T('gameplay.teammateMarkers', 'TEAMMATE MARKERS & NAMES'),
    S('gameplay.crosshair', 'CROSSHAIR STYLE', [['dynamic', 'DYNAMIC (SPREAD)'], ['static', 'STATIC'], ['dot', 'DOT ONLY'], ['off', 'OFF']]),
    T('gameplay.gore', 'GORE & BLOOD EFFECTS'),
  ],
  performance: [
    R('video.autoTuneTarget', 'AUTO-TUNE TARGET FPS', 30, 60, 1, 'int', 'Background auto-tune gently adjusts render resolution to hold this frame rate.'),
    R('video.benchmarkTarget', 'BENCHMARK TARGET FPS', 30, 120, 1, 'int', 'Target used only when you run the benchmark.'),
    T('video.autoTune', 'BACKGROUND AUTO-TUNE', 'Optional. Adjusts render resolution during play if the frame rate drops below the target. Off by default.'),
    T('video.showFps', 'SHOW FPS COUNTER'),
  ],
};

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function presetRow(settings, group) {
  const cur = (group === 'bodycam' ? settings.bodycam.preset : settings.video.preset) || 'custom';
  const labels = { minimal: 'MINIMAL', low: 'LOW', balanced: 'BALANCED', high: 'HIGH' };
  const btns = Object.keys(labels).map((id) => {
    const prof = QUALITY_PROFILES[id];
    // Bodycam presets do not change resolution or lighting, so show their own summary instead.
    const sub = group === 'bodycam'
      ? `GRAIN ${Math.round(prof.bodycam.filmGrain * 100)}% · BLOOM ${Math.round(prof.bodycam.bloom * 100)}%`
      : `${Math.round(prof.video.resolutionScale * 100)}% · LGT ${prof.video.lighting.toUpperCase()}`;
    return `<button class="preset-btn ${cur === id ? 'on' : ''}" data-act="apply-preset" data-group="${group}" data-preset="${id}" type="button">${labels[id]}<small>${sub}</small></button>`;
  }).join('');
  const display = labels[cur] || 'CUSTOM';
  return `<div class="set-presets">
    <div class="set-presets-head"><span>RECOMMENDED STARTING POINTS</span><b>ACTIVE: ${display}</b></div>
    <div class="preset-row">${btns}</div>
    <div class="set-note">Presets are shortcuts, not locks. They copy values into the controls below, and every value stays editable. Changing a value switches the profile to CUSTOM.</div>
  </div>`;
}

export function renderSettingsTab(game, tab, captureAction, returnTo, padCaptureAction = null) {
  const s = game.settings;
  let html = '';
  if (tab === 'controls') {
    html += `<div class="set-group"><h3>INPUT & AIM</h3><div class="set-grid">`;
    for (const it of SETTINGS_ITEMS.controls) html += renderItem(s, it);
    html += `</div></div>`;
    html += `<div class="set-group"><h3>KEY BINDINGS <button class="mini-btn" data-act="reset-bindings" type="button">RESET DEFAULTS</button></h3><div class="bind-grid">`;
    for (const [action, label] of Object.entries(BINDING_LABELS)) {
      const code = (s.controls.bindings && s.controls.bindings[action]) || DEFAULT_BINDINGS[action];
      const capturing = captureAction === action;
      html += `<div class="bind-row"><span class="bind-label">${esc(label)}</span><kbd class="bind-key">${capturing ? 'PRESS A KEY…' : esc(formatKeyName(code))}</kbd><button class="mini-btn ${capturing ? 'on' : ''}" data-act="rebind" data-action="${action}" type="button">${capturing ? 'CANCEL' : 'REBIND'}</button></div>`;
    }
    html += `</div><div class="set-note">Left click fires and right click aims. Those two are fixed to the mouse. In build mode, F1–F4 select pieces, left click places, right click changes material, R rotates and G edits walls. In menus use D-pad or the left stick to move, A to select and B to go back.</div></div>`;
    html += `<div class="set-group"><h3>CONTROLLER BINDINGS <button class="mini-btn" data-act="reset-pad-bindings" type="button">RESET DEFAULTS</button></h3><div class="bind-grid">`;
    for (const [action, label] of Object.entries(PAD_BINDING_LABELS)) {
      const idx = s.controls.padBindings && s.controls.padBindings[action] !== undefined ? s.controls.padBindings[action] : DEFAULT_PAD_BINDINGS[action];
      const capturing = padCaptureAction === action;
      html += `<div class="bind-row"><span class="bind-label">${esc(label)}</span><kbd class="bind-key">${capturing ? 'PRESS A BUTTON…' : esc(padButtonName(idx))}</kbd><button class="mini-btn ${capturing ? 'on' : ''}" data-act="rebind-pad" data-action="${action}" type="button">${capturing ? 'CANCEL' : 'REBIND'}</button></div>`;
    }
    html += `</div><div class="set-note">Press REBIND, then press the controller button you want. Press START or ESC to cancel. Menu controls always stay: D-pad or left stick to move, A to select, B to go back. Left and right sticks stay fixed to move and look. In build mode, RT/RB/LT/LB select and place wall/floor/stairs/roof, R3 rotates, D-pad Left changes material, Y switches to the pickaxe and holding B/Circle edits an aimed wall.</div></div>`;
  } else if (tab === 'manual') {
    html += '';
  } else {
    const items = SETTINGS_ITEMS[tab] || [];
    if (tab === 'video' || tab === 'bodycam') html += presetRow(s, tab === 'video' ? 'video' : 'bodycam');
    if (tab === 'performance') {
      html += `<div class="bench-card"><div><h3>DEVICE BENCHMARK</h3><p>Runs a fixed fly-through of the precinct with live combat effects. It measures real frame times, then adjusts granular video and bodycam values to reach your target FPS and marks the profile CUSTOM. It never runs on its own — only when you press the button.</p><div class="bench-facts"><span>TARGET: <b>${s.video.benchmarkTarget} FPS</b></span><span>CURRENT RESOLUTION: <b>${Math.round(s.video.resolutionScale * 100)}%</b></span><span>CURRENT LIGHTING: <b>${String(s.video.lighting).toUpperCase()}</b></span></div></div><button class="btn amber big" data-act="run-benchmark" type="button">▶ RUN BENCHMARK</button></div>`;
    }
    html += `<div class="set-group"><h3>${SETTINGS_TABS.find((t) => t.id === tab)?.label} SETTINGS</h3><div class="set-grid">`;
    for (const it of items) html += renderItem(s, it);
    html += `</div></div>`;
    if (tab === 'performance') html += `<div class="set-note">Background auto-tune is optional and off by default. Benchmarks always run only on request.</div>`;
  }
  const tabsHtml = SETTINGS_TABS.map((t) => `<button class="set-tab ${t.id === tab ? 'on' : ''}" data-act="settings-tab" data-tab="${t.id}" type="button"><span>${t.num}</span>${t.label}</button>`).join('');
  return `<div class="screen settings-screen">
    <div class="screen-inner settings-inner">
      <header class="screen-head">
        <button class="back-btn" data-act="settings-back" type="button">◀ BACK</button>
        <div class="head-title"><span class="eyebrow">SYSTEM CONFIGURATION // BWC-07</span><h2>SETTINGS</h2></div>
        <div class="head-meta">ALL OPTIONS GRANULAR<br><span>PROFILE: ${(s.video.preset || 'custom').toUpperCase()}</span></div>
      </header>
      <div class="settings-body">
        <nav class="set-tabs">${tabsHtml}</nav>
        <div class="set-panel" id="set-panel">${html}</div>
      </div>
    </div>
  </div>`;
}

function renderItem(s, it) {
  const v = getPath(s, it.path);
  const id = `set-${it.path.replace(/\./g, '-')}`;
  const desc = it.desc ? `<div class="set-desc">${esc(it.desc)}</div>` : '';
  if (it.type === 'range') {
    const fmt = FORMATTERS[it.fmt] || FORMATTERS.dec2;
    let shown = fmt(v);
    if (it.fmt === 'x') shown = `${Number(v).toFixed(1)}×`;
    return `<div class="set-row">
      <div class="set-head"><label for="${id}">${esc(it.label)}</label><output data-out="${it.path}">${shown}</output></div>
      <input class="set-range" id="${id}" type="range" data-path="${it.path}" data-fmt="${it.fmt}" min="${it.min}" max="${it.max}" step="${it.step}" value="${v}">
      ${desc}
    </div>`;
  }
  if (it.type === 'select') {
    const opts = it.options.map(([ov, ol]) => `<option value="${ov}" ${String(v) === String(ov) ? 'selected' : ''}>${esc(ol)}</option>`).join('');
    return `<div class="set-row"><div class="set-head"><label for="${id}">${esc(it.label)}</label></div><select class="set-select" id="${id}" data-path="${it.path}">${opts}</select>${desc}</div>`;
  }
  return `<div class="set-row set-row-toggle"><div class="set-head"><label>${esc(it.label)}</label><button class="set-toggle ${v ? 'on' : ''}" data-act="toggle-setting" data-path="${it.path}" type="button" role="switch" aria-checked="${v ? 'true' : 'false'}"><i></i><span>${v ? 'ON' : 'OFF'}</span></button></div>${desc}</div>`;
}
