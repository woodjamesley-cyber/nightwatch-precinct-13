// NIGHTWATCH: PRECINCT 13 — core game orchestrator.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import {
  GAME, DEFAULT_SETTINGS, defaultSettingsForDevice, defaultProfile, mergeSettings, clampSettingValue,
  QUALITY_PROFILES, WEAPONS, GEAR, PRIMARY_IDS, RANKS, CAMPAIGN, DIFFICULTY, DEFAULT_BINDINGS, DEFAULT_PAD_BINDINGS, padButtonName, padButtonShortName, TICKER_LINES,
} from './config.js';
import { formatKeyName } from './utils.js';
import { createWorldTextures } from './world/textures.js';
import { GameMap } from './world/map.js';
import { createSky, updateSky } from './world/sky.js';
import { PostPipeline } from './render/PostPipeline.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Effects } from './effects.js';
import { ViewModel } from './viewmodel.js';
import { Player } from './player.js';
import { Bot } from './ai.js';
import { TdmMode, CampaignMode, SiegeMode, TutorialMode, FullAssaultMode } from './modes.js';
import { VehicleManager } from './vehicles.js';
import { BuildSystem } from './building.js';
import { UI } from './ui.js';
import { Benchmark } from './benchmark.js';
import { OnlineClient } from './online.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const fmtT = (sec) => { sec = Math.max(0, Math.round(sec || 0)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.state = 'menu'; // menu | playing | paused | after | benchmark
    this.time = 0; this.menuT = 0; this.modeStartTime = 0; this._pauseGuard = 0;
    this.bots = []; this._botSeq = 0; this.mode = null; this.lastModeConfig = null;
    this.playerKills = 0; this._lastObjective = ''; this._hintCache = '';
    this._lastDevice = null; this._hintTouch = false;
    this._fpsAvg = 60; this._frameCount = 0; this._autoTuneT = 0; this._autoTuneCooldown = 0; this._atDts = [];

    this.loadSettings();
    this.loadProfile();

    // ---- renderer / scenes ----
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: true });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8fd3ff);
    this.scene.fog = new THREE.FogExp2(0xbfe3ff, 0.0016);
    createSky(this.scene);
    this._loadEnvironment();
    this.camera = new THREE.PerspectiveCamera(this.settings.video.fov, 16 / 9, 0.06, 650);
    this.camera.rotation.order = 'YXZ';
    this.textures = createWorldTextures(this.renderer);
    this.map = new GameMap(this.scene, this.textures);
    this.pipeline = new PostPipeline(this.renderer, this.textures);
    this.vm = new ViewModel(this.renderer);
    this.effects = new Effects(this.scene, this.textures, this.settings.video);
    this.audio = new AudioEngine(this.settings.audio);
    this.input = new Input(canvas, this.settings);
    this.player = new Player(this);
    this.building = new BuildSystem(this);
    this.vehicles = new VehicleManager(this);
    this.rank = this._rankObj || this.rank;
    this.pickups = this._buildPickups();

    this.mode = null;
    this.footage = { frames: [], events: [], duration: 0 };
    this._capture = document.createElement('canvas'); this._capture.width = 384; this._capture.height = 216;
    this._pendingCapture = null; this.captureT = 2.2;

    // ---- UI ----
    this.ui = new UI(this, uiRoot);
    this.bench = new Benchmark(this);
    this.online = new OnlineClient(this);
    this.ui.hud.applyBodycam(this.settings);
    this.applyVisualSettings();

    // ---- input / lifecycle hooks ----
    this.input.onDeviceChange = (dev) => {
      this.ui.updateDevice(dev, this.state === 'playing');
      if (this.state === 'playing') this.ui.hud.toast(`INPUT: ${dev === 'kbm' ? 'KEYBOARD + MOUSE' : dev.toUpperCase()}`, '');
    };
    this.input.onLockChange = (locked) => {
      document.body.classList.toggle('mouse-captured', !!locked);
      if (!locked && this.state === 'playing' && this.input.device === 'kbm' && !this.input.lockFailed && performance.now() > this._pauseGuard) {
        this._pauseGuard = performance.now() + 320;
        this.togglePause();
      }
    };
    this._onResize = () => { if (this.state !== 'benchmark') this.resize(); };
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    this._onBlur = () => {
      if (this.state === 'playing' && this.settings.audio.muteOnBlur && !this.mode?.online) {
        this._pauseGuard = performance.now() + 320; this.togglePause();
      }
      if (this.audio?.suspend) this.audio.suspend?.(this.settings.audio.muteOnBlur && this.state !== 'playing');
    };
    window.addEventListener('blur', this._onBlur);
    // Blur-suspend on menus stays silent after returning to the tab; resume audio on focus unless play is active.
    this._onFocus = () => { if (this.state !== 'playing') this.audio?.suspend?.(false); };
    window.addEventListener('focus', this._onFocus);
    // Flush the debounced settings write before the tab closes or is hidden.
    this._onPageHide = () => { this.flushPendingSave(); };
    window.addEventListener('pagehide', this._onPageHide);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flushPendingSave(); });
    this._unlockOnce = () => { this.audio.unlock(); };
    window.addEventListener('pointerdown', this._unlockOnce, { once: true });
    window.addEventListener('keydown', this._unlockOnce, { once: true });

    this.input.setBindings(this.settings.controls.bindings);
    this.input.setEnabled(false);
    this.audio.setMode('menu');
    this.audio.applySettings(this.settings.audio);
    this.ui.showScreen('home');
    this.ui.updateDevice(this.input.device, false);

    this._lastNow = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
    this.debug = {
      startTutorial: () => this.startTutorial(),
      startCampaign: (i) => this.startCampaign(i), startTdm: (o) => this.startTdm(o), startSiege: (o) => this.startSiege(o), startAssault: (o) => this.startAssault(o),
      killEnemyTeam: () => { for (const b of this.bots) if (b.team === 'bravo' && !b.dead) { b.spawnProtect = 0; b.takeDamage(9999, { attacker: 'player', team: 'alpha', from: this.player, weapon: 'DEBUG' }); } },
      giveXp: (n) => { this.profile.xp += n; this.rank = getRankSafe(this.profile.xp); this.saveProfile(); this.ui.showScreen(this.ui.screen); },
      unlockAll: () => { this.profile.xp = 20000; this.rank = getRankSafe(this.profile.xp); this.saveProfile(); },
      winWave: () => { if (this.mode?.id === 'siege') { for (const b of this.bots) if (b.team === 'bravo' && !b.dead) b.takeDamage(9999, { attacker: 'debug', team: 'alpha' }); } },
      killBots: () => { for (const b of this.bots) if (b.team === 'bravo' && !b.dead) { b.spawnProtect = 0; b.takeDamage(9999, { attacker: 'player', team: 'alpha', from: this.player, weapon: 'DEBUG' }); } },
      forceWave: () => { if (this.mode?.id === 'siege') { this.mode.interT = 0.05; this.mode.state = 'intermission'; } },
      teleport: (x, z, y = 0, yaw = 0) => { const p = this.player; p.x = x; p.z = z; p.y = y; p.yaw = yaw; p.vx = 0; p.vz = 0; p.vy = 0; p.grounded = true; this.map.setFocus(x, z); this.map.chunkManager?.stream(x, z, 0.016, true); p._camInit = false; p._syncModel?.(0); p.syncCamera?.(0.016); },
      streamNow: () => { const p = this.player; this.map.setFocus(p.x, p.z); return this.map.chunkManager?.stream(p.x, p.z, 0.016, true); },
      giveMats: (n = 500) => { if (this.building) for (const k of ['wood', 'brick', 'metal']) this.building.counts[k] = Math.min(999, this.building.counts[k] + n); },
      captureFlag: (id) => { const f = this.mode?.flags?.find((x) => x.id === id); if (f) f.owner = this.player.team || 'alpha'; },
    };
  }

  // CC0 Poly Haven sky HDRI gives metal, glass and vehicles realistic reflections without changing the bright sky.
  _loadEnvironment() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const base = (import.meta.env && import.meta.env.BASE_URL) || '/';
      new RGBELoader().load(`${base}textures/sky_1k.hdr`, (hdr) => {
        try {
          const env = pmrem.fromEquirectangular(hdr).texture;
          this.scene.environment = env;
          this.scene.environmentIntensity = 0.32;
          this._envMap = env;
        } catch { /* keep procedural lighting */ }
        hdr.dispose(); pmrem.dispose();
      }, undefined, () => { pmrem.dispose(); });
    } catch { /* keep procedural lighting */ }
  }

  // ------------------------------------------------------------------ persistence
  loadSettings() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(GAME.storageSettings) || 'null'); } catch { raw = null; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = null;
    let migrated = false;
    // Move old default bindings to the new Fortnite PC / Builder Pro defaults without touching custom binds.
    const rawKeys = raw?.controls?.bindings;
    if (raw && raw.settingsVersion !== 2 && rawKeys && typeof rawKeys === 'object' && !Array.isArray(rawKeys)) {
      const moves = [['buildWall', 'KeyZ', 'F1'], ['buildFloor', 'KeyX', 'F2'], ['buildStairs', 'KeyC', 'F3'], ['buildRoof', 'KeyV', 'F4']];
      for (const [a, oldK, newK] of moves) if (rawKeys[a] === oldK) { rawKeys[a] = newK; migrated = true; }
      // Q is now build mode only; move the old default lean-left bind to Z so it does not conflict.
      if (rawKeys.leanLeft === 'KeyQ') { rawKeys.leanLeft = 'KeyZ'; migrated = true; }
    }
    // Version 2: pull the old far-away default camera in to the closer over-the-shoulder view once.
    if (raw && raw.settingsVersion !== 2) {
      if (raw.video && typeof raw.video === 'object' && !Array.isArray(raw.video)) {
        raw.video.cameraDistance = DEFAULT_SETTINGS.video.cameraDistance;
        raw.video.cameraShoulder = DEFAULT_SETTINGS.video.cameraShoulder;
        raw.video.cameraHeight = DEFAULT_SETTINGS.video.cameraHeight;
      }
      raw.settingsVersion = 2;
      migrated = true;
    }
    const rawPad = raw?.controls?.padBindings;
    if (rawPad && typeof rawPad === 'object' && !Array.isArray(rawPad)) {
      if (rawPad.crouch === 1) { rawPad.crouch = 11; migrated = true; }
      if (rawPad.melee === 11 && rawPad.crouch !== 5) { rawPad.melee = 5; migrated = true; }
      if (rawPad.command === 5) { rawPad.command = -1; migrated = true; }
    }
    const base = defaultSettingsForDevice();
    this.settings = mergeSettings(base, raw || {});
    // Corrupted or partial saved settings must never crash boot: restore any non-object group from defaults.
    for (const k of ['video', 'bodycam', 'controls', 'audio', 'gameplay']) {
      if (!this.settings[k] || typeof this.settings[k] !== 'object' || Array.isArray(this.settings[k])) this.settings[k] = base[k];
    }
    const rb = this.settings.controls.bindings;
    this.settings.controls.bindings = { ...DEFAULT_BINDINGS, ...(rb && typeof rb === 'object' && !Array.isArray(rb) ? rb : {}) };
    const rp = this.settings.controls.padBindings;
    this.settings.controls.padBindings = { ...DEFAULT_PAD_BINDINGS, ...(rp && typeof rp === 'object' && !Array.isArray(rp) ? rp : {}) };
    if (!['minimal', 'low', 'balanced', 'high', 'custom'].includes(this.settings.video.preset)) this.settings.video.preset = 'custom';
    // Clamp / repair every saved scalar so a hand-edited or corrupted value cannot break gameplay.
    for (const grp of ['video', 'bodycam', 'controls', 'audio', 'gameplay']) {
      for (const [k, v] of Object.entries(this.settings[grp])) {
        if (v === null || typeof v === 'object') continue;
        this.settings[grp][k] = clampSettingValue(`${grp}.${k}`, v);
      }
    }
    if (migrated) this.saveSettings();
  }
  saveSettings() {
    clearTimeout(this._saveT); this._saveT = 0;
    try { localStorage.setItem(GAME.storageSettings, JSON.stringify(this.settings)); } catch { /* storage full */ }
  }
  saveSettingsSoon() { clearTimeout(this._saveT); this._saveT = setTimeout(() => { this._saveT = 0; this.saveSettings(); }, 220); }
  flushPendingSave() { if (this._saveT) { clearTimeout(this._saveT); this._saveT = 0; this.saveSettings(); } }
  loadProfile() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(GAME.storageProfile) || 'null'); } catch { raw = null; }
    const base = defaultProfile();
    this.profile = mergeSettings(base, raw || {});
    const rawStats = raw && raw.stats && typeof raw.stats === 'object' && !Array.isArray(raw.stats) ? raw.stats : {};
    this.profile.stats = { ...base.stats };
    for (const k of Object.keys(base.stats)) { const n = Number(rawStats[k]); if (Number.isFinite(n) && n >= 0) this.profile.stats[k] = Math.floor(n); }
    // Only plain mission records survive; a corrupt array/string/primitive cannot strand campaign state.
    const missions = {};
    if (raw && raw.missions && typeof raw.missions === 'object' && !Array.isArray(raw.missions)) {
      for (const [k, v] of Object.entries(raw.missions)) if (v && typeof v === 'object' && !Array.isArray(v)) missions[k] = { ...v };
    }
    this.profile.missions = missions;
    const rawLoad = raw && raw.loadout && typeof raw.loadout === 'object' && !Array.isArray(raw.loadout) ? raw.loadout : {};
    this.profile.loadout = { ...base.loadout, ...rawLoad };
    // Coerce saved booleans and validate the vest so a corrupt string cannot fake a perk or zero armor.
    const ld = this.profile.loadout;
    ld.medkit = rawLoad.medkit === true || rawLoad.medkit === 'true';
    ld.extraFlash = rawLoad.extraFlash === true || rawLoad.extraFlash === 'true';
    if (!GEAR.vest.options.some((o) => o.id === ld.vest)) ld.vest = base.loadout.vest;
    this.profile.xp = Number.isFinite(Number(raw?.xp)) ? Math.max(0, Number(raw.xp)) : 0;
    this.profile.tutorialDone = raw?.tutorialDone === true;
    this.profile.callsign = String(raw?.callsign || base.callsign).slice(0, 20);
    if (!PRIMARY_IDS.includes(this.profile.loadout.primary)) this.profile.loadout.primary = 'carbine';
    this.rank = getRankSafe(this.profile.xp || 0);
    this._rankObj = this.rank;
  }
  saveProfile() { try { localStorage.setItem(GAME.storageProfile, JSON.stringify(this.profile)); } catch { /* ignore */ } }

  // ------------------------------------------------------------------ settings
  changeSetting(path, value, opts = {}) {
    const v = clampSettingValue(path, value);
    const parts = path.split('.');
    let o = this.settings;
    for (let i = 0; i < parts.length - 1; i++) { if (!o[parts[i]]) o[parts[i]] = {}; o = o[parts[i]]; }
    o[parts[parts.length - 1]] = v;
    if (path.startsWith('video.') && !opts.fromPreset) this.settings.video.preset = 'custom';
    if (path.startsWith('bodycam.')) { if (!opts.fromPreset && Object.prototype.hasOwnProperty.call(QUALITY_PROFILES.balanced.bodycam, parts[1])) this.settings.bodycam.preset = 'custom'; this.applyBodycamOnly(); }
    if (path.startsWith('video.')) this.applyVisualSettings();
    if (path.startsWith('controls.')) {
      this.input.setSettings(this.settings);
      if (['controls.inputMode', 'controls.leftHanded', 'controls.touchSize'].includes(path)) {
        this.ui?.updateDevice(this.input.device, this.state === 'playing');
      }
      if (path === 'controls.vibration') { /* live */ }
      if (path === 'gameplay.horrorIntensity' || path === 'gameplay.difficulty') { /* read live */ }
    }
    if (path.startsWith('audio.')) this.audio.applySettings(this.settings.audio);
    if (path.startsWith('gameplay.')) this.applyGameplaySettings(path);
    if (['video.autoTune', 'video.autoTuneTarget'].includes(path)) { this._autoTuneT = 0; this._atDts = []; }
    this.saveSettingsSoon();
    return v;
  }
  _lowPost() {
    const v = this.settings.video;
    return v.preset === 'minimal' || v.preset === 'low' || v.resolutionScale <= 0.6 || v.lighting === 'low' || v.shadows === 'low' || v.resolutionScale < 0.8;
  }
  applyBodycamOnly() {
    this.pipeline.applyBodycam(this.settings);
    this.pipeline.setPostLow(this._lowPost());
    // Keep post uniforms in sync immediately even while paused or frozen.
    this.pipeline.uniforms.uExposure.value = this._exposure();
    if (this.settings.bodycam?.enabled !== true) this.pipeline.uniforms.uMotionBlur.value = 0;
    this.ui?.hud.applyBodycam(this.settings);
  }
  applyGameplaySettings(path) {
    if (path === 'gameplay.difficulty') {
      const d = DIFFICULTY[this.settings.gameplay.difficulty] || DIFFICULTY.veteran;
      for (const b of this.bots) {
        if (!b || b.isAvatar) continue;
        const enemy = b.team !== 'alpha';
        b.dmgMult = enemy ? d.botDamage * (b.boss ? 0.9 : 1) : 1;
        b.accuracy = enemy ? d.botAccuracy : 0.56;
        b.reactionBase = enemy ? d.botReaction : 0.26;
      }
    }
    if (path === 'gameplay.subtitles' && !this.settings.gameplay.subtitles) { /* HUD radio still shows text as optional captions; keep */ }
  }
  applyPreset(group, name) {
    const prof = QUALITY_PROFILES[name]; if (!prof) return;
    const applyVideo = group !== 'bodycam' && prof.video;
    const applyCam = group !== 'video' && prof.bodycam;
    // The settings UI passes 'video' or 'bodycam': only touch that group so one preset never overwrites the other.
    if (applyVideo) {
      for (const [k, v] of Object.entries(prof.video)) this.settings.video[k] = clampSettingValue(`video.${k}`, v);
      this.settings.video.preset = name;
      this.applyVisualSettings();
    }
    if (applyCam) {
      for (const [k, v] of Object.entries(prof.bodycam)) this.settings.bodycam[k] = clampSettingValue(`bodycam.${k}`, v);
      this.settings.bodycam.preset = name;
      this.applyBodycamOnly();
    }
    this.saveSettings();
  }
  resetBindings() {
    this.settings.controls.bindings = { ...DEFAULT_BINDINGS };
    this.input.setBindings(this.settings.controls.bindings);
    this.saveSettings(); this.ui?._toast?.('KEY BINDINGS RESET'); if (this.ui?.screen === 'settings') this.ui._rerenderSettings();
  }
  rebindKey(action, code) {
    const b = this.settings.controls.bindings;
    const old = b[action];
    for (const [a, c] of Object.entries(b)) { if (a !== action && c === code) b[a] = old; }
    b[action] = code;
    this.input.setBindings(b);
    this.saveSettings();
    this.ui?.toast?.(`${formatKeyName(code)} BOUND TO ${action.toUpperCase()}`);
  }
  resetPadBindings() {
    this.settings.controls.padBindings = { ...DEFAULT_PAD_BINDINGS };
    this.input.setPadBindings(this.settings.controls.padBindings);
    this.saveSettings(); this.ui?._toast?.('CONTROLLER BINDINGS RESET'); if (this.ui?.screen === 'settings') this.ui._rerenderSettings();
  }
  rebindPadButton(action, buttonIndex) {
    const b = this.settings.controls.padBindings = { ...DEFAULT_PAD_BINDINGS, ...(this.settings.controls.padBindings || {}) };
    const old = b[action];
    for (const [a, c] of Object.entries(b)) { if (a !== action && Number(c) === Number(buttonIndex)) b[a] = old; }
    b[action] = Number(buttonIndex);
    this.input.setPadBindings(b);
    this.saveSettings();
    this.ui?.toast?.(`${padButtonName(Number(buttonIndex))} BOUND TO ${action.toUpperCase()}`);
  }
  _exposure() { return this.settings.bodycam?.enabled === true ? 1.35 : 1.0; }
  applyVisualSettings() {
    const v = this.settings.video;
    this.pipeline.applyBodycam(this.settings);
    this.pipeline.setPostLow(this._lowPost());
    const shOn = v.shadows !== 'off';
    const shType = v.shadows === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    const shChanged = this.renderer.shadowMap.enabled !== shOn || this.renderer.shadowMap.type !== shType;
    this.renderer.shadowMap.enabled = shOn;
    this.renderer.shadowMap.type = shType;
    this.renderer.shadowMap.needsUpdate = true;
    // Three.js needs materials recompiled when shadow on/off or shadow map type changes at runtime.
    if (shChanged) {
      const flagMats = (root) => {
        root?.traverse?.((n) => {
          const m = n.material; if (!m) return;
          for (const mat of (Array.isArray(m) ? m : [m])) if (mat) mat.needsUpdate = true;
        });
      };
      flagMats(this.scene); flagMats(this.vm?.scene);
    }
    this.map.setQuality({ shadows: v.shadows, lighting: v.lighting, detail: v.detail, particles: v.particles });
    this.effects.setQuality({ particles: v.particles });
    this.textures.setAnisotropy(Number(v.anisotropy) || 4);
    this.vm.setFov(55);
    this.vm.setVisible(false);
    if (this.state !== 'benchmark') this.resize();
    if (this.ui) this.ui.hud.applyBodycam(this.settings);
  }
  resize() {
    const w = Math.max(2, window.innerWidth), h = Math.max(2, window.innerHeight);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.vm.setAspect(w / h);
    this.pipeline.setSize(w, h, window.devicePixelRatio || 1, this.settings.video.resolutionScale);
  }

  // ------------------------------------------------------------------ profile actions
  setCallsign(name) {
    let n = String(name || '').toUpperCase().replace(/[^A-Z0-9 _.\-]/g, '').trim().slice(0, 20);
    if (!n) n = 'NIGHTWATCH 1-1';
    this.profile.callsign = n;
    try { localStorage.setItem(GAME.storageProfile, JSON.stringify(this.profile)); } catch { /* ignore */ }
    if (this.online?.state?.room) this.online.updatePlayer({ name: n });
  }
  setLoadout(patch) {
    const rank = this.rank.rank; const lo = this.profile.loadout;
    if (patch.primary !== undefined) { const w = WEAPONS[patch.primary]; if (!w || rank < w.unlockRank) return false; lo.primary = patch.primary; }
    if (patch.vest !== undefined) { const v = GEAR.vest.options.find((o) => o.id === patch.vest); if (!v || rank < v.unlockRank) return false; lo.vest = patch.vest; }
    if (patch.medkit !== undefined) { if (patch.medkit && rank < GEAR.medkit.unlockRank) return false; lo.medkit = !!patch.medkit; }
    if (patch.extraFlash !== undefined) { if (patch.extraFlash && rank < GEAR.extraFlash.unlockRank) return false; lo.extraFlash = !!patch.extraFlash; }
    if (this.player && this.state !== 'playing') this.player.applyLoadout();
    this.saveProfile();
    return true;
  }
  getUnlocksBetween(oldRank, newRank) {
    const out = [];
    for (const id of PRIMARY_IDS) { const w = WEAPONS[id]; if (w.unlockRank > oldRank && w.unlockRank <= newRank) out.push(w.name); }
    for (const o of GEAR.vest.options) if (o.unlockRank > oldRank && o.unlockRank <= newRank) out.push(o.name);
    for (const k of ['medkit', 'extraFlash']) if (GEAR[k].unlockRank > oldRank && GEAR[k].unlockRank <= newRank) out.push(GEAR[k].name);
    return out;
  }

  // ------------------------------------------------------------------ pickups
  _buildPickups() {
    const out = [];
    const matAmmo = new THREE.MeshStandardMaterial({ color: 0x8a6a12, roughness: 0.55, metalness: 0.35, emissive: 0xffa000, emissiveIntensity: 0.28 });
    const matMed = new THREE.MeshStandardMaterial({ color: 0x13506e, roughness: 0.5, metalness: 0.25, emissive: 0x1e9fff, emissiveIntensity: 0.35 });
    const matStrap = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.8, metalness: 0.2 });
    const geo = new THREE.BoxGeometry(0.36, 0.2, 0.26);
    const strapGeo = new THREE.BoxGeometry(0.38, 0.06, 0.06);
    for (const sp of this.map.pickupSpawns) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(geo, sp.type === 'ammo' ? matAmmo : matMed);
      box.position.y = 0.1; g.add(box);
      const s1 = new THREE.Mesh(strapGeo, matStrap); s1.position.set(0, 0.13, 0); g.add(s1);
      const s2 = new THREE.Mesh(strapGeo, matStrap); s2.rotation.y = Math.PI / 2; s2.position.set(0, 0.13, 0); g.add(s2);
      const smat = new THREE.SpriteMaterial({ map: this.textures.U.glow, color: sp.type === 'ammo' ? 0xffb62a : 0x3fc6ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
      const glow = new THREE.Sprite(smat); glow.scale.set(1.1, 1.1, 1); glow.position.y = 0.14; g.add(glow);
      const py = sp.y || 0;
      g.position.set(sp.x, py + 0.04, sp.z);
      this.scene.add(g);
      out.push({ x: sp.x, z: sp.z, y: py, type: sp.type, mesh: g, glow, active: true, respawnT: 0, baseY: py + 0.04, phase: Math.random() * 6.28 });
    }
    return out;
  }
  resetPickups() {
    for (const p of this.pickups) { p.active = true; p.respawnT = 0; p.mesh.visible = true; }
  }
  updatePickups(dt) {
    const p = this.player;
    for (const it of this.pickups) {
      if (!it.active) {
        it.respawnT -= dt;
        if (it.respawnT <= 0) { it.active = true; it.mesh.visible = true; }
        continue;
      }
      it.mesh.position.y = it.baseY + Math.sin(this.time * 2.2 + it.phase) * 0.025;
      it.glow.material.opacity = 0.32 + 0.16 * Math.sin(this.time * 3 + it.phase);
      if (p.dead) continue;
      const d = Math.hypot(p.x - it.x, p.z - it.z);
      const sameFloor = Math.abs((p.y || 0) - it.y) < 1.7;
      if (d < 1.8 && sameFloor && p.needsPickup(it.type)) this._pickupNear = true;
      if (d < 1.15 && sameFloor && p.needsPickup(it.type)) {
        const got = p.givePickup(it.type);
        if (got) {
          it.active = false; it.mesh.visible = false; it.respawnT = 20;
          this.audio.playPickup(it.type === 'ammo' ? 'ammo' : 'med');
          this.notify(it.type === 'ammo' ? 'AMMO & FLASHBANG RESUPPLIED' : 'MEDICAL SUPPLIES  +45 HP', 'ok');
        }
      }
    }
  }

  // ------------------------------------------------------------------ bot + combat plumbing
  spawnBot(opts = {}) {
    const b = new Bot(this, opts);
    b.id = opts.id || ('b' + (++this._botSeq));
    b.kills = 0; b.deaths = 0; b.assists = 0;
    this.bots.push(b);
    return b;
  }
  clearBots() {
    for (const b of this.bots) { if (b.model?.group) this.scene.remove(b.model.group); }
    this.bots = [];
  }
  respawnPlayer(spawn) {
    if (this.isGuest) return;
    this.player.respawn(spawn);
    this.audio.setMode('game');
    this.audio.playRadio(true);
    this.input.setEnabled(true);
    if (this.input.device === 'kbm' && this.state === 'playing') this.input.requestLock();
    this.notify('REDEPLOYED', 'ok');
  }
  emitNoise(x, z, radius, sourceTeam) {
    for (const b of this.bots) { if (!b || b.dead || b.team === sourceTeam) continue; b.hearNoise(x, z, radius, sourceTeam); }
  }
  damageEntity(entity, dmg, info = {}) {
    if (!entity) return 0;
    if (entity === this.player) return entity.takeDamage(dmg, info);
    if (entity.isAvatar) return this._damageAvatar(entity, dmg, info);
    return entity.takeDamage(dmg, info);
  }
  handleBotDeath(bot, info = {}) {
    if (bot.isAvatar) { this._handleAvatarDeath(bot, info); return; }
    const byPlayer = info.from === this.player || info.attacker === 'player';
    this.lastCombatT = this.time;
    if (bot.deaths !== undefined) bot.deaths++;
    if (info.from && info.from !== this.player && info.from.team && info.from.team !== bot.team) info.from.kills = (info.from.kills || 0) + 1;
    this.effects.bloodPool(bot.x, bot.z, bot.boss ? 2.5 : 1.5);
    // Friendly fire must not count as an elimination in player stats or the after-action report.
    const friendly = !!(info.team && bot.team && info.team === bot.team);
    if (byPlayer && !friendly) {
      this.playerKills++; this.matchStats.kills++;
      if (info.headshot) this.matchStats.headshots++;
      const w = info.weapon || 'WEAPON';
      const kf = `<b class="kf-you">YOU</b><span class="kf-weapon">[${escapeShort(w)}]</span>${info.headshot ? '<span class="kf-head">⌖</span>' : ''}<b class="kf-enemy">${escapeShort(bot.name)}</b>`;
      if (this.settings.gameplay.killFeed) this.ui.hud.killfeedAdd(kf);
      this.addFootageEvent(info.headshot ? `HEADSHOT — ${bot.name}` : `KILL — ${bot.name}`, 'kill', true);
    } else if (info.from && info.from.name) {
      const teamClass = bot.team === 'bravo' ? 'kf-ally' : 'kf-enemy';
      if (this.settings.gameplay.killFeed) this.ui.hud.killfeedAdd(`<b class="${teamClass}">${escapeShort(info.from.name)}</b><span class="kf-weapon">[${escapeShort(info.weapon || 'WEAPON')}]</span><b class="${bot.team === 'bravo' ? 'kf-enemy' : 'kf-ally'}">${escapeShort(bot.name)}</b>`);
    } else if (this.settings.gameplay.killFeed && bot.team === 'bravo') {
      this.ui.hud.killfeedAdd(`<b class="kf-enemy">${escapeShort(bot.name)}</b><span class="kf-weapon">ELIMINATED</span>`);
    }
    if (bot.boss) {
      this.audio.playStinger('powerdown');
      // Campaign announces extraction only after the Warden AND his guard are down.
      if (this.mode?.id !== 'campaign') this.ui.hud.banner('THE WARDEN IS DOWN', 'The precinct is quiet. Not for long.', 3.0);
      this.addFootageEvent('THE WARDEN DOWN', 'boss', true);
    }
    if (this.mode?.onBotKilled) this.mode.onBotKilled(bot, info, this);
    if (this.onlineSession?.active) this.onlineSession.onBotKilled(bot, info);
  }
  onPlayerDamaged(dmg, opts = {}) {
    if (!this.matchStats) return;
    this.matchStats.damageTaken += dmg;
    this.lastCombatT = this.time;
    if (this.player.health < 35 && this.time - (this._lastLowEvent || 0) > 6) { this._lastLowEvent = this.time; this.addFootageEvent('CRITICAL INJURY', 'damage', true); }
  }
  onPlayerDeath(opts = {}, player) {
    this.matchStats.deaths = (this.matchStats.deaths || 0) + 1;
    this.player.deaths = (this.player.deaths || 0) + 1;
    this.addFootageEvent('OFFICER DOWN', 'down', true);
    this.audio.setMode('dead');
    this.ui.touch.releaseAll();
    if (this.mode?.online && this.isGuest) { this._guestOnDeath(opts); return; }
    if (this.mode?.onPlayerKilled) this.mode.onPlayerKilled(opts, this);
    if (this.mode?.online) this._hostOnPlayerDeath(opts);
    else if (this.settings.gameplay.killFeed && opts.from?.name) {
      this.ui.hud.killfeedAdd(`<b class="kf-enemy">${escapeShort(opts.from.name)}</b><span class="kf-weapon">[${escapeShort(opts.weapon || 'WEAPON')}]</span><b class="kf-you">YOU</b>`);
    }
  }
  flashbangExplode(pos, owner, ownerTeam) {
    this.lastCombatT = this.time;
    this.addFootageEvent('FLASHBANG DETONATION', 'flash', true);
    for (const b of this.bots) {
      if (!b || b.dead || b.team === ownerTeam) continue;
      const dx = b.x - pos.x, dz = b.z - pos.z, dy = (b.y + 1.2) - pos.y;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 19) continue;
      const blocked = this.map.rayBlocked(pos.x, pos.y + 0.2, pos.z, b.x, b.y + 1.3, b.z);
      let dur = clamp(6.4 - d * 0.33, 1.0, 6.2);
      const bfx = -Math.sin(b.yaw), bfz = -Math.cos(b.yaw);
      const facing = d > 0.01 ? (dx * bfx + dz * bfz) / d : 1; // vector from bang to bot vs bot's forward (bot facing bang means negative)
      // bot is looking at the flash if its forward points toward the bang: -(dx,dz) dot forward > 0
      const looking = d > 0.01 ? (-dx * bfx - dz * bfz) / d : 1;
      if (looking < 0.1) dur *= 0.4; else if (looking < 0.55) dur *= 0.75;
      if (blocked) dur *= 0.35;
      if (dur > 0.35) b.stun(dur);
    }
    // owner & nearby allies are mostly unaffected; enemy players get blinded
    if (owner !== this.player && ownerTeam !== this.player.team) {
      const cam = this.player.eyePos();
      const dx = pos.x - cam.x, dz = pos.z - cam.z, dy = pos.y - cam.y;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 22) {
        const blocked = this.map.rayBlocked(cam.x, cam.y, cam.z, pos.x, pos.y + 0.15, pos.z);
        if (!blocked) {
          const fx = -Math.sin(this.player.yaw), fy = Math.sin(this.player.pitch), fz = -Math.cos(this.player.yaw);
          const facing = (dx * fx + dy * fy + dz * fz) / Math.max(0.01, d);
          const amt = clamp(1.2 - d / 23, 0.15, 1) * (facing > 0.35 ? 1 : facing > -0.25 ? 0.45 : 0.12);
          if (amt > 0.08) { this.player.applyFlash(amt, 1.2 + amt * 2.0); this.audio.playTinnitus(1.0 + amt * 2.0); }
        }
      }
    }
  }
  onBotShot(bot, target, info) {
    this.lastCombatT = this.time;
    // gunfire alerts nearby enemies and allies
    for (const b of this.bots) {
      if (!b || b === bot || b.dead || b.team === bot.team) continue;
      if (Math.hypot(b.x - bot.x, b.z - bot.z) < 15) b.hearNoise(bot.x, bot.z, 15, bot.team);
    }
    if (this.onlineSession?.active) this.onlineSession.onBotShot(bot, target, info);
  }
  notifyHit(hit) {
    const show = this.settings.gameplay;
    if (show.showHitMarkers) this.ui.hud.hitMarker(hit.headshot, hit.kill);
    if (show.damageNumbers) this.ui.hud.damageNumber(hit.damage || 0, hit.headshot, hit.kill);
    if (hit.kill) { this.lastKillT = this.time; }
  }
  notify(text, kind = '') { this.ui?.hud?.toast(text, kind); }
  banner(title, sub = '', dur = 3.2) { this.ui?.hud?.banner(title, sub, dur); this.onlineSession?.onBanner?.(title, sub); }
  addRadio(who, text) {
    if (this.settings.gameplay.subtitles !== false) this.ui?.hud?.radio(who, text);
    else this.audio?.playRadioOpen?.();
    this.onlineSession?.onRadio?.(who, text);
  }
  // Cycle squad orders for AI allies: FOLLOW -> HOLD -> BREACH -> REGROUP.
  cycleSquadOrder() {
    const seq = ['follow', 'hold', 'breach', 'regroup'];
    this._squadOrderIdx = ((this._squadOrderIdx ?? -1) + 1) % seq.length;
    const order = seq[this._squadOrderIdx];
    for (const b of this.bots) {
      if (b && b.team === 'alpha' && !b.isAvatar && typeof b.setOrder === 'function') b.setOrder(order);
    }
    const label = { follow: 'FOLLOW', hold: 'HOLD POSITION', breach: 'BREACH', regroup: 'REGROUP' }[order];
    this.notify(`SQUAD ORDER: ${label}`, 'ok');
    this.audio?.playUi?.('toggle');
    return order;
  }

  // ------------------------------------------------------------------ mode lifecycle
  startTutorial() {
    this.lastModeConfig = { type: 'tutorial' };
    this._startMode(new TutorialMode());
  }
  startCampaign(index = 0) {
    this.lastModeConfig = { type: 'campaign', index };
    this._startMode(new CampaignMode(index));
  }
  startTdm(opts = {}) {
    this.lastModeConfig = { type: 'tdm', opts };
    this._startMode(new TdmMode(opts));
  }
  startSiege(opts = {}) {
    this.lastModeConfig = { type: 'siege', opts };
    this._startMode(new SiegeMode(opts));
  }
  startAssault(opts = {}) {
    this.lastModeConfig = { type: 'assault', opts };
    this._startMode(new FullAssaultMode(opts));
  }
  _startMode(mode) {
    if (this.mode) this.cleanupMode();
    if (this.audio.ctx && this.audio.ctx.state === 'suspended') this.audio.unlock();
    this.mode = mode;
    this.isGuest = false; this._ending = false; this._onlineDeadInfo = null; this._guestDeadInfo = null; this._onlineInteract = null;
    this.state = 'playing';
    this.matchStats = { kills: 0, headshots: 0, damageTaken: 0, deaths: 0, shots: 0, hits: 0 };
    this.playerKills = 0; this.modeStartTime = this.time; this._playStartMs = performance.now(); this._lastPauseT = 0;
    this.footage = { frames: [], events: [], duration: 0 };
    this._pendingCapture = null; this.captureT = 2.0; this._lastFootLabel = ''; this._lastObjective = ''; this._lastHudKey = ''; this._lastModeHud = null;
    this.lastCombatT = -99; this._lastLowEvent = -99;
    this.effects.clear(); this.effects.setRainVisible(false);
    this.player.deaths = 0; this.resetPickups();
    this.ui.hud.reset();
    this.ui.hud.applyBodycam(this.settings);
    this.ui.showScreen('game');
    this.ui.updateDevice(this.input.device, true);
    this.audio.setMode('game');
    this.input.setEnabled(true);
    this.input.releaseAllTouch();
    this.input.endFrame();
    this.footage.events.push({ t: 0, label: 'DEPLOYED', kind: 'start' });
    // opening banner (mode.setup may replace it with a step alert banner)
    if (mode.id === 'campaign') {
      const m = mode.mission;
      this.ui.hud.banner(`M-${m.code} // ${m.name}`, m.tagline, 4.0);
    } else if (mode.id === 'tutorial') {
      this.ui.hud.banner('FIELD TRAINING', 'Learn the basics — follow the pointers', 3.0);
    } else if (mode.id === 'tdm') {
      this.ui.hud.banner('TEAM DEATHMATCH', `FIRST TO ${mode.scoreTarget} — ALPHA VS BRAVO`, 3.2);
    } else if (mode.id === 'siege') {
      this.ui.hud.banner('NIGHT SIEGE', 'Hold the precinct. They are coming from every alley.', 3.4);
    } else if (mode.id === 'assault') {
      this.ui.hud.banner('FULL ASSAULT', `CAPTURE THE CITY — FIRST TO ${mode.scoreTarget} // ${mode.allyCount + 1} V ${mode.enemyCount}`, 3.6);
    }
    this.vehicles?.configureForMode(mode.id);
    mode.setup(this);
    this.building?.reset();
    this.map.setFocus(this.player.x, this.player.z);
    this.map.chunkManager?.stream(this.player.x, this.player.z, 0.016, false);
    this.footage.duration = 0;
    const dev = this.input.device;
    if (dev === 'kbm') this.input.requestLock();
    else this.input.exitLock();
    this._pauseGuard = performance.now() + 350;
  }
  cleanupMode() {
    this.vehicles?.reset();
    this.building?.reset();
    this.clearBots();
    this.effects.clear();
    this.player._clearNades?.();
    this.player.setLight(false);
    this.resetPickups();
    this.input.releaseAllTouch();
    this.ui.touch.releaseAll();
    if (this.onlineSession) { try { this.onlineSession.dispose(); } catch { /* ignore */ } this.onlineSession = null; }
    this.mode = null; this.isGuest = false;
  }
  togglePause() {
    if (this.state === 'playing') {
      if (this.mode?.online || this.isGuest) { this.notify('CANNOT PAUSE AN ONLINE MATCH', 'warn'); return; }
      this.state = 'paused';
      this.input.setEnabled(false);
      this.input.releaseAllTouch();
      this.input.exitLock();
      this.ui.touch.setVisible(false);
      this.audio.setMode('pause');
      this.ui.showScreen('pause');
      this._pauseGuard = performance.now() + 300;
    } else if (this.state === 'paused') {
      this.resume();
    }
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this._pauseGuard = performance.now() + 300;
    this.input.setEnabled(true);
    this.ui.hud.applyBodycam(this.settings);
    this.ui.showScreen('game');
    this.ui.updateDevice(this.input.device, true);
    if (this.input.device === 'kbm') this.input.requestLock();
    // Blur-suspend leaves the AudioContext suspended; resume it when play continues.
    this.audio?.suspend?.(false);
    this.audio.setMode('game');
    this._pauseGuard = performance.now() + 300;
    this.input.endFrame();
  }
  retryLast() {
    if (this.mode?.online || this.isGuest) { this.online?.leave?.(); this.abortToMenu('online'); return; }
    const c = this.lastModeConfig;
    if (!c) { this.abortToMenu(); return; }
    if (c.type === 'tutorial') this.startTutorial();
    else if (c.type === 'campaign') this.startCampaign(c.index);
    else if (c.type === 'tdm') this.startTdm(c.opts);
    else if (c.type === 'siege') this.startSiege(c.opts);
    else if (c.type === 'assault') this.startAssault(c.opts);
  }
  abortToMenu(screen = 'home') {
    if (this._inAbort) return;
    if (this.state === 'menu' && this.ui.screen === screen) return;
    // Leaving a match from the after-action screen must also leave the relay room.
    // Keep any end-of-match error note, because leave() clears the error text.
    if (this.online?.state?.room && !this.online._skipLeave) {
      const keepErr = this.online.state.error;
      this._inAbort = true;
      try { this.online.leave(); } catch { /* ignore */ }
      this._inAbort = false;
      // Re-arm the error timer that leave() cleared, so the end-of-match note still fades out.
      if (keepErr) { this.online._setError?.(keepErr, true); this.online._emit?.(); }
    }
    this.cleanupMode();
    this.state = 'menu'; this.menuT = 0;
    this.input.setEnabled(false); this.input.releaseAllTouch(); this.input.exitLock();
    this.audio.setMode('menu');
    this.player.setLight(false);
    this.ui.showBenchmark(null);
    this.ui.showScreen(screen);
    if (screen === 'online') this.online?.ensureConnected?.();
    this.input.endFrame();
  }

  // ------------------------------------------------------------------ end of match + XP
  endMatch(payload) {
    if (this.state === 'after' || this.state === 'menu') return;
    if (this._ending) return; this._ending = true;
    this.state = 'after';
    this.input.setEnabled(false); this.input.releaseAllTouch(); this.input.exitLock();
    this.ui.touch.setVisible(false);
    this.audio.setMode(payload.result === 'victory' ? 'victory' : 'dead');
    this.ui.hud.setActive(false);
    this.onlineSession?.onMatchEnd?.(payload);
    this.footage.duration = Math.max(0.1, this.time - this.modeStartTime);
    this.footage.events.push({ t: this.footage.duration, label: payload.result === 'victory' ? 'MISSION COMPLETE' : 'ENGAGEMENT ENDED', kind: payload.result });
    const info = this._buildAfterInfo(payload);
    this._ending = false;
    this.ui.showAfter(info);
  }
  _buildAfterInfo(payload) {
    const p = this.profile;
    const diff = DIFFICULTY[this.settings.gameplay.difficulty] || DIFFICULTY.veteran;
    const ms = this.matchStats || { kills: 0, headshots: 0, damageTaken: 0, deaths: 0 };
    const kills = this.playerKills || ms.kills || 0;
    const headshots = ms.headshots || 0;
    const shots = this.player.shotsFired || 0, hits = this.player.shotsHit || 0;
    const acc = shots > 0 ? Math.round(hits / shots * 100) : 0;
    const timePlayed = Math.max(0, payload.duration !== undefined ? payload.duration : this.time - this.modeStartTime);
    const oldXp = p.xp || 0; const oldRank = this.rank;
    const items = [];
    let modeKind = payload.mode;
    if (modeKind === 'tutorial') {
      if (!p.tutorialDone) items.push({ label: 'Field training complete — basics certified', amount: 200 });
      p.tutorialDone = true;
    } else if (modeKind === 'campaign') {
      const m = CAMPAIGN[payload.missionIndex] || CAMPAIGN[0];
      const prevM = p.missions[m.id];
      const firstClear = payload.result === 'victory' && !prevM?.completed;
      const mult = diff.xpMult;
      if (payload.result === 'victory') items.push({ label: firstClear ? `Mission complete — ${m.name}` : `Mission replay — ${m.name} (35%)`, amount: Math.round(m.rewardXp * mult * (firstClear ? 1 : 0.35)) });
      if (kills > 0) items.push({ label: `Suspects neutralized ×${kills}`, amount: Math.round(kills * 8 * mult) });
      if (headshots > 0) items.push({ label: `Headshots ×${headshots}`, amount: Math.round(headshots * 4 * mult) });
      if (payload.result === 'victory') {
        p.missions[m.id] = { completed: true, bestTime: Math.min(prevM?.bestTime ?? Infinity, timePlayed), lastTime: timePlayed, date: new Date().toISOString() };
        if (payload.missionIndex === CAMPAIGN.length - 1 && firstClear) items.push({ label: 'BLACKOUT PROTOCOL completed', amount: Math.round(500 * mult) });
      }
    } else if (modeKind === 'tdm') {
      const mult = diff.xpMult;
      if (kills > 0) items.push({ label: `Eliminations ×${kills}`, amount: Math.round(kills * 12 * mult) });
      if (headshots > 0) items.push({ label: `Headshots ×${headshots}`, amount: Math.round(headshots * 4 * mult) });
      items.push({ label: payload.result === 'victory' ? 'Victory bonus' : payload.result === 'draw' ? 'Draw bonus' : 'Match completed', amount: Math.round((payload.result === 'victory' ? 200 : payload.result === 'draw' ? 100 : 60) * mult) });
      p.stats.bestTdmKills = Math.max(p.stats.bestTdmKills || 0, kills);
    } else if (modeKind === 'siege') {
      const mult = diff.xpMult; const cleared = payload.wavesCleared || 0;
      if (cleared > 0) items.push({ label: `Waves cleared ×${cleared}`, amount: Math.round(cleared * 45 * mult) });
      if (kills > 0) items.push({ label: `Hostiles put down ×${kills}`, amount: Math.round(kills * 10 * mult) });
      p.stats.siegeBestWave = Math.max(p.stats.siegeBestWave || 0, cleared);
    } else if (modeKind === 'assault') {
      const mult = diff.xpMult;
      if (kills > 0) items.push({ label: `Eliminations ×${kills}`, amount: Math.round(kills * 12 * mult) });
      if (headshots > 0) items.push({ label: `Headshots ×${headshots}`, amount: Math.round(headshots * 4 * mult) });
      if ((payload.captures || 0) > 0) items.push({ label: `Flags captured ×${payload.captures}`, amount: Math.round(payload.captures * 25 * mult) });
      items.push({ label: payload.result === 'victory' ? 'Full Assault victory bonus' : payload.result === 'draw' ? 'Full Assault draw bonus' : 'Full Assault deployment', amount: Math.round((payload.result === 'victory' ? 300 : payload.result === 'draw' ? 150 : 90) * mult) });
    } else {
      // online variants
      const mult = diff.xpMult;
      if (kills > 0) items.push({ label: `Eliminations ×${kills}`, amount: Math.round(kills * 12 * mult) });
      if (payload.wavesCleared > 0) items.push({ label: `Waves cleared ×${payload.wavesCleared}`, amount: Math.round(payload.wavesCleared * 40 * mult) });
      items.push({ label: modeKind === 'online_coop' ? 'Online co-op tour' : payload.result === 'victory' ? 'Victory bonus' : 'Online match', amount: Math.round((payload.result === 'victory' ? 200 : 80) * mult) });
    }
    let gained = 0; for (const it of items) gained += Math.max(0, it.amount | 0);
    p.xp = oldXp + gained;
    p.stats.kills = (p.stats.kills || 0) + kills;
    p.stats.headshots = (p.stats.headshots || 0) + headshots;
    p.stats.matches = (p.stats.matches || 0) + 1;
    p.stats.wins = (p.stats.wins || 0) + ((payload.result === 'victory' && (modeKind === 'tdm' || modeKind === 'assault' || modeKind === 'online_tdm')) ? 1 : 0);
    p.stats.deaths = (p.stats.deaths || 0) + (ms.deaths || 0);
    p.stats.shots = (p.stats.shots || 0) + shots;
    p.stats.hits = (p.stats.hits || 0) + hits;
    p.stats.playSeconds = (p.stats.playSeconds || 0) + timePlayed;
    this.rank = getRankSafe(p.xp);
    const newRank = this.rank;
    const unlocks = newRank.rank > oldRank.rank ? this.getUnlocksBetween(oldRank.rank, newRank.rank) : [];
    this.saveProfile();
    // stats grid
    const stats = [
      { label: 'ELIMINATIONS', value: String(kills), sub: `HEADSHOTS ${headshots}` },
      { label: 'ACCURACY', value: `${acc}%`, sub: `${hits} HITS / ${shots} SHOTS` },
      { label: 'DAMAGE TAKEN', value: String(Math.round(ms.damageTaken || 0)), sub: `DEATHS ${ms.deaths || 0}` },
      { label: 'TIME IN ACTION', value: fmtT(timePlayed), sub: `DIFFICULTY ${diff.name}` },
    ];
    if (modeKind === 'tdm' || modeKind === 'online_tdm') stats.unshift({ label: 'FINAL SCORE', value: `${payload.score?.alpha ?? 0} — ${payload.score?.bravo ?? 0}`, sub: `TARGET ${payload.target || 45}` });
    if (modeKind === 'assault') stats.unshift({ label: 'FINAL SCORE', value: `${payload.score?.alpha ?? 0} — ${payload.score?.bravo ?? 0}`, sub: `TARGET ${payload.target || 450} · FLAGS CAPTURED ${payload.captures || 0}` });
    if (modeKind === 'siege' || modeKind === 'online_coop') stats.unshift({ label: 'WAVES CLEARED', value: String(payload.wavesCleared || 0), sub: `ELIMINATIONS ${kills}` });
    if (modeKind === 'campaign') stats.unshift({ label: payload.missionIndex !== undefined ? `MISSION ${CAMPAIGN[payload.missionIndex]?.code}` : 'MISSION', value: (payload.result === 'victory' ? 'COMPLETE' : 'FAILED'), sub: CAMPAIGN[payload.missionIndex]?.name || '' });
    if (modeKind === 'tutorial') stats.unshift({ label: 'FIELD TRAINING', value: 'COMPLETE', sub: 'BASICS CERTIFIED' });
    const modeNames = { tutorial: 'FIELD TRAINING', campaign: payload.modeName, tdm: 'TEAM DEATHMATCH', siege: 'NIGHT SIEGE', assault: 'FULL ASSAULT', online_tdm: 'ONLINE PVP — TEAM DEATHMATCH', online_coop: 'ONLINE CO-OP — NIGHT SIEGE' };
    const changeScreen = modeKind === 'campaign' ? 'campaign' : modeKind === 'tutorial' ? 'campaign' : (modeKind === 'tdm' || modeKind === 'siege' || modeKind === 'assault') ? 'freeplay' : 'online';
    return {
      result: payload.result, modeName: modeNames[modeKind] || payload.modeName || 'SIMULATION', missionCode: payload.missionIndex !== undefined ? CAMPAIGN[payload.missionIndex]?.code : null,
      duration: timePlayed, stats,
      xp: { gained, items, beforeXp: oldXp, afterXp: p.xp, rankBefore: oldRank, rankAfter: newRank, leveledUp: newRank.rank > oldRank.rank },
      unlocks,
      footage: { frames: this.footage.frames.slice(), events: this.footage.events.slice(), duration: timePlayed },
      canRetry: modeKind === 'tutorial' || modeKind === 'campaign' || modeKind === 'tdm' || modeKind === 'siege' || modeKind === 'assault',
      retryLabel: modeKind === 'tutorial' ? 'REPLAY TRAINING' : modeKind === 'campaign' ? 'RETRY MISSION' : (modeKind === 'tdm' || modeKind === 'assault') ? 'REMATCH' : 'REDEPLOY',
      changeLabel: modeKind === 'tutorial' ? 'START CAMPAIGN' : modeKind === 'campaign' ? 'MISSION SELECT' : (modeKind === 'tdm' || modeKind === 'siege' || modeKind === 'assault') ? 'CHANGE MODE' : 'ONLINE LOBBY',
      changeScreen,
    };
  }
  startBenchmark() {
    if (this.bench?.running) return;
    this.bench.start();
  }
  finishBenchmark(keep) { this.bench?.finish(!!keep); }

  // ------------------------------------------------------------------ main loop
  _loop(now) {
    requestAnimationFrame(this._loop);
    let rawDt = (now - this._lastNow) / 1000; this._lastNow = now;
    if (!(rawDt > 0)) rawDt = 0.001;
    if (rawDt > 0.25) rawDt = 0.25;
    this._fpsAvg = this._fpsAvg * 0.9 + (1 / rawDt) * 0.1;
    const state = this.state;
    if (state === 'benchmark') {
      this.time += rawDt;
      this.bench.update(rawDt, now);
      // The benchmark result overlay is a modal; let controller players press KEEP / REVERT there.
      if (this.ui.screen === 'benchmark') this.ui.padTick(Math.min(rawDt, 0.05));
      if (this.bench.running) {
        this.map.setFocus(0, 6);
        this.map.update(Math.min(rawDt, 0.05), this.time);
        this.effects.update(Math.min(rawDt, 0.05), this.camera);
        updateSky(Math.min(rawDt, 0.05), this.camera, this.time);
        this._applyBenchUniforms();
        this.pipeline.render(this.scene, this.camera, null, null, this.time);
      }
      this.input.endFrame();
      return;
    }
    if (state === 'playing') {
      const lim = this.settings.video.fpsLimit | 0;
      if (lim > 0) {
        this._limAcc = (this._limAcc || 0) + rawDt;
        // Keep input buffers for skipped frames; endFrame() would discard taps before update() reads them.
        if (this._limAcc < (1 / lim) * 0.72) return;
        this._limAcc = 0;
      }
      const dt = Math.min(rawDt, 0.05);
      this.time += dt;
      this.input.update(dt);
      this._handlePauseKeys(now);
      if (this.state !== 'playing') { this._renderFrozen(); this.input.endFrame(); return; }
      const p = this.player;
      this.map.setFocus(p.x, p.z);
      this.map.update(dt, this.time);
      this.vehicles.update(dt);
      p.update(dt);
      this.building.update(dt);
      if (this.mode) this.mode.update(dt, this);
      // A mode update can finish the match; do not step bots after the match has ended.
      if (this.state !== 'playing') { this._renderFrozen(); this.input.endFrame(); return; }
      this._updateBots(dt);
      if (this.state !== 'playing') { this._renderFrozen(); this.input.endFrame(); return; }
      this.updatePickups(dt);
      this.onlineSession?.update?.(dt, 'playing');
      this.effects.update(dt, this.camera);
      this.audio.setListener(p.x, p.z, p.yaw);
      this.audio.update(dt, {
        health: p.health, maxHealth: p.maxHealth,
        inCombat: (this.time - (this.lastCombatT ?? -99)) < 4 || p.health < 60,
        hasNightVision: p.nvOn, crouch: p.crouching, indoor: this.map.isIndoors(p.x, p.z),
      });
      this._updateHud(dt);
      const fx = p.screenFx();
      const u = this.pipeline.uniforms, bc = this.settings.bodycam;
      u.uNV.value = fx.nv; u.uDamage.value = fx.damage; u.uFlash.value = fx.flash; u.uDesat.value = fx.desat; u.uFade.value = fx.fade;
      const speedNorm = clamp01(p.speed / 5.5);
      u.uMotionBlur.value = bc.enabled === true ? bc.motionBlur * (0.12 + speedNorm * 0.55 + p.sprintBlend * 0.35 + p.shake * 0.3) * (p.adsBlend > 0.5 ? 0.35 : 1) : 0;
      u.uExposure.value = this._exposure();
      updateSky(dt, this.camera, this.time);
      this.pipeline.render(this.scene, this.camera, null, null, this.time);
      if (this.state === 'playing') {
        this.captureT -= dt;
        if (this._pendingCapture !== null || this.captureT <= 0) {
          const lbl = this._pendingCapture || this._lastFootLabel || '';
          this._captureFrame(lbl);
          this._pendingCapture = null; this.captureT = 2.4;
        }
      }
      this._autoTune(rawDt);
      this.input.endFrame();
      return;
    }
    if (state === 'paused') {
      const pdt = Math.min(rawDt, 0.05);
      this.input.update(pdt);
      // Only the pause screen itself may be resumed by the pause key (not Settings opened from pause).
      if (this.ui.screen === 'pause' && !this.ui.isCapturingInput() && (this._pausePressed() || this.input.wasPressed('pause')) && performance.now() > this._pauseGuard) {
        this.togglePause(); this.input.endFrame(); return;
      }
      this.ui.padTick(pdt);
      updateSky(pdt, this.camera, this.time);
      this._renderFrozen(true);
      this.input.endFrame();
      return;
    }
    if (state === 'after') {
      const adt = Math.min(rawDt, 0.05);
      this.input.update(adt);
      this.ui.padTick(adt);
      updateSky(adt, this.camera, this.time);
      this._renderFrozen(false);
      this.input.endFrame();
      return;
    }
    // ---- menu / backdrop ----
    const dt = Math.min(rawDt, 0.05);
    this.time += dt; this.menuT += dt;
    this.input.update(dt);
    this._renderMenu(dt);
    this.ui.tick(dt, this);
    this.ui.padTick(dt);
    this.input.endFrame();
  }

  _pausePressed() {
    const b = this.settings.controls.bindings || {};
    const code = b.pause || 'Escape';
    if (this.input.wasRawPressed(code)) return true;
    // Escape is a fallback only while no other action is bound to it (a swapped binding must win).
    if (code !== 'Escape' && this.input.wasRawPressed('Escape')) return !Object.entries(b).some(([a, c]) => a !== 'pause' && c === 'Escape');
    return false;
  }
  _handlePauseKeys(now) {
    if (!this.ui.isCapturingInput() && (this._pausePressed() || this.input.wasPressed('pause')) && now > this._pauseGuard) {
      this._pauseGuard = now + 260;
      this.togglePause();
    }
  }

  _updateBots(dt) {
    const list = this.bots.slice();
    for (const b of list) { if (b) b.update(dt, this); }
    if (this.bots.some((b) => b && b.removeMe)) {
      for (const b of this.bots) if (b && b.removeMe) this.scene.remove(b.model.group);
      this.bots = this.bots.filter((b) => b && !b.removeMe);
    }
  }

  _renderMenu(dt) {
    const cam = this.camera, t = this.menuT;
    const a = t * 0.05;
    cam.position.set(-7.4 + Math.sin(a * 0.7) * 2.8, 1.95 + Math.sin(a * 0.9) * 0.22, 20.6 - Math.sin(a * 0.5) * 1.2);
    cam.lookAt(Math.sin(a * 0.6) * 0.9, 2.35, 9.6);
    cam.rotation.z += Math.sin(a * 1.3) * 0.006;
    if (Math.abs(cam.fov - 58) > 0.01) { cam.fov = 58; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
    this.map.setFocus(0, 6);
    this.map.update(dt, this.time);
    this.effects.setRainVisible(false);
    this.effects.update(dt, cam);
    updateSky(dt, cam, this.time);
    this.audio.update(dt, { health: 100, maxHealth: 100, inCombat: false, hasNightVision: false, crouch: false, indoor: false });
    const u = this.pipeline.uniforms;
    u.uNV.value = 0; u.uDamage.value = 0; u.uFlash.value = 0; u.uDesat.value = 0; u.uFade.value = 1; u.uExposure.value = this._exposure();
    u.uMotionBlur.value = 0;
    this.pipeline.render(this.scene, cam, null, null, this.time);
  }

  _renderFrozen(withWeapon = false) {
    const u = this.pipeline.uniforms;
    const p = this.player;
    const fx = p.screenFx ? p.screenFx() : { nv: 0, flash: 0, desat: 0, fade: 1 };
    u.uNV.value = withWeapon ? fx.nv : 0; u.uDamage.value = 0; u.uFlash.value = 0; u.uDesat.value = withWeapon ? 0.35 : 0.15; u.uFade.value = 1; u.uExposure.value = this._exposure(); u.uMotionBlur.value = 0;
    this.pipeline.render(this.scene, this.camera, null, null, this.time);
  }
  _applyBenchUniforms() {
    const u = this.pipeline.uniforms;
    u.uNV.value = 0; u.uDamage.value = 0; u.uFlash.value = 0; u.uDesat.value = 0; u.uFade.value = 1; u.uExposure.value = this._exposure();
    u.uMotionBlur.value = this.settings.bodycam.enabled === true ? this.settings.bodycam.motionBlur * 0.35 : 0;
  }

  // ------------------------------------------------------------------ footage
  addFootageEvent(label, kind = 'event', capture = true) {
    if (this.state !== 'playing') return;
    const t = Math.max(0, this.time - this.modeStartTime);
    this.footage.events.push({ t, label, kind });
    if (this.footage.events.length > 42) this.footage.events.shift();
    if (capture) { this._pendingCapture = label; this._lastFootLabel = label; }
  }
  _captureFrame(label) {
    const src = this.renderer.domElement, c = this._capture;
    if (!src.width || !c) return;
    const sw = src.width, sh = src.height, ctx = c.getContext('2d');
    const ar = c.width / c.height; let cw = sw, ch = sw / ar;
    if (ch > sh) { ch = sh; cw = sh * ar; }
    try { ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, c.width, c.height); } catch { return; }
    let url; try { url = c.toDataURL('image/jpeg', 0.55); } catch { return; }
    const t = Math.max(0, this.time - this.modeStartTime);
    this.footage.frames.push({ url, t, label: label || '' });
    if (this.footage.frames.length > 36) this.footage.frames.shift();
    this.footage.duration = t;
  }

  // ------------------------------------------------------------------ HUD state
  _updateHud(dt) {
    const p = this.player, input = this.input, s = this.settings;
    const hud = (this.mode?.getHud ? this.mode.getHud(this) : {}) || {};
    this._lastModeHud = hud;
    const hudKey = `${hud.mode}|${hud.objective}|${hud.sub}|${hud.next || ''}|${hud.stepIndex ?? ''}|${hud.wave ?? ''}|${hud.surviveTotal ?? ''}`;
    this._hudWidgetT = (this._hudWidgetT || 0) - dt;
    if (hudKey !== this._lastHudKey) {
      this._lastHudKey = hudKey;
      this._hudWidgetT = 0;
      const obj = hud.objective || '';
      if (obj && obj !== this._lastObjective) {
        if (this._lastObjective !== '' && this.state === 'playing') this.addFootageEvent(`${hud.mode === 'campaign' ? 'OBJECTIVE: ' : ''}${obj}`, hud.mode === 'siege' ? 'wave' : 'objective', true);
        this._lastObjective = obj;
      }
    }
    if (this._hudWidgetT <= 0) { this._hudWidgetT = 0.15; this.ui.hud.updateModeWidgets(hud, dt); }

    // objective markers projected to screen
    const rawMarkers = this.mode?.getMarkers ? this.mode.getMarkers(this) : [];
    const w = window.innerWidth, h = window.innerHeight;
    const pv = this._pv || (this._pv = new THREE.Vector3());
    const markers = [];
    const portrait = w < 520, short = h < 560;
    // On narrow screens show the nearest markers first and drop far ones that would stack on top of each other.
    if (portrait) rawMarkers.sort((a, b) => Math.hypot((a?.x || 0) - this.camera.position.x, (a?.z || 0) - this.camera.position.z) - Math.hypot((b?.x || 0) - this.camera.position.x, (b?.z || 0) - this.camera.position.z));
    const mTop = portrait ? 132 : (short ? 62 : 104);
    const mBottom = portrait ? 236 : (short ? 122 : 128);
    const mSide = portrait ? 80 : 52;
    // Edge arrows use the middle of the usable band, not the raw screen centre (bottom touches cover that area).
    const cx = w / 2, cy = mTop + (h - mTop - mBottom) / 2;
    for (const m of rawMarkers) {
      if (!m) continue;
      const dx = m.x - this.camera.position.x, dz = m.z - this.camera.position.z;
      const dCam = Math.max(0.001, Math.hypot(dx, dz));
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      const frontDot = (dx * fx + dz * fz) / dCam;
      const rightDot = (dx * rx + dz * rz) / dCam;
      const dist = m.distance !== undefined ? m.distance : dCam;
      if (dist <= 1.2) continue;
      pv.set(m.x, m.y ?? 1.5, m.z).project(this.camera);
      const onScreen = frontDot > 0.12 && pv.z < 1 && Math.abs(pv.x) < 0.88 && Math.abs(pv.y) < 0.78;
      if (onScreen) {
        const sx = clamp((pv.x * 0.5 + 0.5) * w, mSide + 26, w - mSide - 26);
        const sy = clamp((-pv.y * 0.5 + 0.5) * h, mTop, h - mBottom);
        markers.push({ visible: true, edge: false, sx, sy, kind: m.kind, label: m.label, distance: dist, alpha: 1 });
      } else {
        // Off-screen: pin an arrow to the edge of the play area, pointing toward the target.
        let dirX, dirY;
        if (frontDot > 0.05) { dirX = pv.x; dirY = -pv.y; }
        else {
          dirX = rightDot; dirY = clamp((((m.y ?? 1.5) - this.camera.position.y) / dCam) * 0.6, -0.35, 0.35);
          if (Math.abs(dirX) < 0.35) dirX = (rightDot >= 0 ? 1 : -1) * 0.35;
        }
        const len = Math.hypot(dirX, dirY) || 1; dirX /= len; dirY /= len;
        const halfW = (w - mSide * 2) / 2, halfH = (h - mTop - mBottom) / 2;
        if (halfH < 40 || halfW < 40) continue;
        const tx = Math.abs(dirX) > 0.001 ? halfW / Math.abs(dirX) : Infinity;
        const ty = Math.abs(dirY) > 0.001 ? halfH / Math.abs(dirY) : Infinity;
        const t = Math.min(tx, ty);
        const sx = cx + dirX * t, sy = cy + dirY * t;
        const angle = Math.atan2(dirX, -dirY);
        if (portrait) {
          const estW = Math.min(142, 18 + String(m.label || '').length * 4.8);
          let clash = false;
          for (const ex of markers) {
            if (Math.abs(sy - ex.sy) >= 40) continue;
            const ew = ex.edge ? Math.min(142, 18 + String(ex.label || '').length * 4.8) : 36;
            if (Math.abs(sx - ex.sx) < (estW + ew) * 0.5) { clash = true; break; }
          }
          if (clash) continue;
        }
        markers.push({ visible: true, edge: true, sx, sy, angle, kind: m.kind, label: m.label, distance: dist, alpha: 1 });
      }
    }

    // portrait: drop edge markers whose labels would overlap an on-screen marker
    if (portrait) {
      for (let i = markers.length - 1; i >= 0; i--) {
        const e = markers[i]; if (!e.edge) continue;
        const ew = Math.min(142, 18 + String(e.label || '').length * 4.8);
        for (const o of markers) {
          if (!o || o === e || o.edge) continue;
          if (Math.abs(e.sy - o.sy) >= 40) continue;
          const ow = Math.min(142, 18 + String(o.label || '').length * 4.8);
          if (Math.abs(e.sx - o.sx) < (ew + ow) * 0.5) { markers.splice(i, 1); break; }
        }
      }
    }

    // radar contacts
    const drivingVeh = this.vehicles.current;
    const radar = { allies: [], enemies: [], pickups: [], objective: null, flags: [], vehicles: [], range: drivingVeh ? 46 : 32 };
    const readerTeam = p.team || 'alpha';
    const scanRange = radar.range;
    for (const b of this.bots) {
      if (!b || b.dead) continue;
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (b.team === readerTeam) { if (d < Math.max(30, scanRange)) radar.allies.push({ x: b.x, z: b.z }); }
      else if (d < 28 && (b.alerted || b.target === p)) radar.enemies.push({ x: b.x, z: b.z, boss: b.boss });
    }
    if (!this.isGuest) for (const it of this.pickups) if (it.active && Math.hypot(it.x - p.x, it.z - p.z) < 26) radar.pickups.push({ x: it.x, z: it.z });
    if (hud.flags) for (const f of hud.flags) radar.flags.push({ x: f.x, z: f.z, owner: f.owner, contested: f.contested, progress: f.progress, playerInside: f.playerInside, id: f.id, capturingTeam: f.capturingTeam });
    if (this.vehicles?.vehicles) for (const v of this.vehicles.vehicles) { if (v.alive && Math.hypot(v.x - p.x, v.z - p.z) < scanRange + 8) radar.vehicles.push({ x: v.x, z: v.z, current: v === drivingVeh, type: v.type }); }
    for (const m of rawMarkers) if (m && ['objective', 'defend'].includes(m.kind)) { radar.objective = { x: m.x, z: m.z }; break; }

    // crosshair
    const style = s.gameplay.crosshair || 'dynamic';
    let gap = 7, scope = 0, crosshairHide = false;
    if (drivingVeh) {
      gap = this.vehicles.aimBlend > 0.5 ? 5 : 11;
      crosshairHide = false;
    } else {
      if (style === 'dynamic') {
        const def = p.def;
        const baseSpread = p.adsBlend > 0.55 ? def.spreadAds : def.spreadHip;
        gap = 4 + baseSpread * 3.0 + p.bloom * 2.6 + clamp01(p.speed / 5.5) * 4.5 + (!p.grounded ? 4 : 0) + (p.crouching ? -1.2 : 0);
        gap = clamp(gap, 3, 26);
      }
      scope = p.def.sight === 'scope' ? p.adsBlend : 0;
      crosshairHide = p.dead || style === 'off' || p.sprinting || (scope > 0.55) || (p.reloading && p.adsBlend > 0.5);
      if (this.building.active || this.building.harvesting) { crosshairHide = true; scope = 0; }
    }

    // interact prompt: vehicle boarding beats objective prompts; objectives beat online hints
    let interact = null;
    const vPrompt = this.vehicles.getPrompt();
    if (vPrompt) interact = vPrompt;
    else if (hud.interact) interact = { near: hud.interact.near, progress: hud.interact.progress, label: hud.interact.label };
    else if (this._onlineInteract) interact = this._onlineInteract;

    // dead overlay
    let dead = null;
    if (p.dead) {
      if (this.isGuest && this._guestDeadInfo) dead = this._guestDeadInfo;
      else if (hud.mode === 'tdm') { const rt = Math.max(0, this.mode.playerRespawnT || 0); dead = { title: 'OFFICER DOWN', sub: `EMERGENCY REDEPLOY IN ${rt.toFixed(1)}s`, progress: 1 - rt / 3.0 }; }
      else if (hud.mode === 'siege') { const rt = Math.max(0, this.mode.playerRespawnT || 0); dead = { title: 'OFFICER DOWN', sub: 'SIGNAL LOST — AWAITING RECOVERY', progress: 1 - rt / (this.mode?.online ? 3.0 : 1.4) }; }
      else if (hud.mode === 'campaign') { const rt = Math.max(0, this.mode.playerRespawnT || 0); dead = { title: 'OFFICER DOWN', sub: 'RECOVERY TEAM EN ROUTE', progress: 1 - rt / 1.6 }; }
      else if (hud.mode === 'assault') { const rt = Math.max(0, this.mode.playerRespawnT || 0); dead = { title: 'OFFICER DOWN', sub: `REDEPLOYING AT SAFEST FLAG IN ${rt.toFixed(1)}s`, progress: 1 - rt / 4.0 }; }
      else dead = { title: 'OFFICER DOWN', sub: 'SIGNAL LOST', progress: clamp01(p.deadT / 2.2) };
    }
    if (this._onlineDeadInfo) dead = this._onlineDeadInfo;

    // hints
    const isPad = input.device === 'controller';
    const padK = (a) => {
      if (a === 'forward' || a === 'back' || a === 'left' || a === 'right') return 'L-STICK';
      return padButtonShortName(s.controls.padBindings?.[a]);
    };
    let hints = '';
    const driving = !!drivingVeh;
    if (s.gameplay.hints !== false && input.device !== 'touch' && this.state === 'playing' && hud.mode !== 'tutorial' && ((this.time - this.modeStartTime) < 16 || driving)) {
      const b = s.controls.bindings; const k = isPad ? padK : (a) => formatKeyName(b[a] || '');
      const buildHint = isPad
        ? `<span><kbd>${k('buildMode')}</kbd> BUILD / HOLD EDIT · <kbd>${k('buildWall')}</kbd> WALL · <kbd>${k('buildFloor')}</kbd> FLOOR · <kbd>${k('buildStairs')}</kbd> STAIRS · <kbd>${k('buildRoof')}</kbd> ROOF</span>`
        : `<span><kbd>${k('buildMode')}</kbd> BUILD (${k('buildWall')}/${k('buildFloor')}/${k('buildStairs')}/${k('buildRoof')}) · <kbd>${k('harvest')}</kbd> PICKAXE</span><span><kbd>${k('sprint')}</kbd>×2 TAC SPRINT · <kbd>${k('jump')}</kbd> MANTLE · AIM UP FOR UPPER STOREY</span>`;
      if (driving) hints = isPad
        ? `<span><kbd>L-STICK</kbd> DRIVE · <kbd>${k('fire')}</kbd> FIRE · <kbd>${k('ads')}</kbd> ZOOM</span><span><kbd>${k('reload')}</kbd> RELOAD</span><span><kbd>${k('interact')}</kbd> EXIT VEHICLE</span>`
        : `<span><kbd>${k('forward')}</kbd><kbd>${k('back')}</kbd> DRIVE · <kbd>${k('left')}</kbd><kbd>${k('right')}</kbd> STEER</span><span><kbd>LMB</kbd> FIRE · <kbd>RMB</kbd> ZOOM</span><span><kbd>${k('reload')}</kbd> RELOAD</span><span><kbd>${k('interact')}</kbd> EXIT VEHICLE</span>`;
      else if (hud.mode === 'campaign') hints = isPad
        ? `<span><kbd>L-STICK</kbd> MOVE</span><span><kbd>${k('sprint')}</kbd> SPRINT</span><span><kbd>${k('crouch')}</kbd> CROUCH / SLIDE</span><span><kbd>${k('fire')}</kbd> FIRE · <kbd>${k('ads')}</kbd> AIM</span><span><kbd>${k('reload')}</kbd> RELOAD</span><span><kbd>${k('interact')}</kbd> INTERACT</span><span><kbd>${k('flashbang')}</kbd> FLASHBANG</span>${buildHint}`
        : `<span><kbd>${k('forward')}${k('left')}${k('back')}${k('right')}</kbd> MOVE</span><span><kbd>${k('sprint')}</kbd> SPRINT</span><span><kbd>${k('crouch')}</kbd> CROUCH / SLIDE</span><span><kbd>LMB</kbd> FIRE · <kbd>RMB</kbd> AIM</span><span><kbd>${k('reload')}</kbd> RELOAD</span><span><kbd>${k('interact')}</kbd> INTERACT</span><span><kbd>${k('flashbang')}</kbd> FLASHBANG</span>${buildHint}`;
      else if (hud.mode === 'assault') hints = isPad
        ? `<span><kbd>${k('fire')}</kbd> FIRE · <kbd>${k('ads')}</kbd> AIM</span><span><kbd>${k('interact')}</kbd> ENTER / EXIT VEHICLE</span><span><kbd>${k('reload')}</kbd> RELOAD</span>${buildHint}<span><kbd>${k('scoreboard')}</kbd> SCOREBOARD</span>`
        : `<span><kbd>LMB</kbd> FIRE · <kbd>RMB</kbd> AIM</span><span><kbd>${k('interact')}</kbd> ENTER / EXIT VEHICLE</span><span><kbd>${k('reload')}</kbd> RELOAD</span>${buildHint}<span><kbd>${k('scoreboard')}</kbd> SCOREBOARD</span>`;
      else hints = isPad
        ? `<span><kbd>${k('fire')}</kbd> FIRE · <kbd>${k('ads')}</kbd> AIM</span><span><kbd>${k('reload')}</kbd> RELOAD</span><span><kbd>${k('flashbang')}</kbd> FLASHBANG</span>${buildHint}<span><kbd>${k('scoreboard')}</kbd> SCOREBOARD</span>`
        : `<span><kbd>LMB</kbd> FIRE · <kbd>RMB</kbd> AIM</span><span><kbd>${k('reload')}</kbd> RELOAD</span><span><kbd>${k('flashbang')}</kbd> FLASHBANG</span>${buildHint}<span><kbd>${k('scoreboard')}</kbd> SCOREBOARD</span>`;
    }

    // scoreboard
    const showScoreboard = !this.isGuest && (input.device === 'kbm' || input.device === 'controller') && input.isDown('scoreboard') && (hud.mode === 'tdm' || hud.mode === 'campaign' || hud.mode === 'siege' || hud.mode === 'assault');
    if (showScoreboard) {
      this._sbT = (this._sbT || 0) - dt;
      if (this._sbT <= 0 || !this._sbHtml) { this._sbT = 0.3; this._sbHtml = this._buildScoreboardHtml(hud); }
    }

    const dev = input.device;
    if (dev !== this._lastDevice) { this._lastDevice = dev; this.ui.updateDevice(dev, true); }

    const b = this.building.getHudState();
    const bk = s.controls.bindings, fk = (a, d) => formatKeyName(bk[a] || d);
    const pbk = s.controls.padBindings || {}, pk = (a) => padButtonShortName(pbk[a]);
    const isTouch = input.device === 'touch';
    b.keys = isPad ? {
      mode: pk('buildMode'), wall: pk('buildWall'), floor: pk('buildFloor'), stairs: pk('buildStairs'), roof: pk('buildRoof'),
      rotate: pk('buildRotate'), edit: pk('buildMode'), harvest: pk('interact'), material: pk('buildMaterial'),
      reset: pk('buildRotate'), fire: pk('fire'), confirm: pk('buildMode'),
    } : isTouch ? {
      mode: 'BUILD', wall: 'WALL', floor: 'FLOOR', stairs: 'STAIRS', roof: 'ROOF',
      rotate: 'ROT', edit: 'EDIT', harvest: 'PICK', material: 'MAT', reset: 'RESET', fire: 'FIRE', confirm: 'OK',
    } : {
      mode: fk('buildMode', 'KeyQ'), wall: fk('buildWall', 'F1'), floor: fk('buildFloor', 'F2'), stairs: fk('buildStairs', 'F3'), roof: fk('buildRoof', 'F4'),
      rotate: fk('buildRotate', 'KeyR'), edit: fk('buildEdit', 'KeyG'), harvest: fk('harvest', 'KeyB'),
      material: 'RMB', reset: 'RMB', fire: 'LMB', confirm: fk('buildEdit', 'KeyG'),
    };
    b.device = input.device;
    document.body.classList.toggle('mouse-captured', !!(input.pointerLocked || input.nativeCapture));
    const playMs = performance.now() - (this._playStartMs || 0);
    const state = {
      radar, markers, interact, build: b,
      interactKey: isPad ? padButtonShortName(s.controls.padBindings?.interact) : formatKeyName(s.controls.bindings.interact || 'KeyF'), touchMode: dev === 'touch',
      crosshairGap: gap, crosshairHide, crosshairStyle: style, scope,
      hints, fpsText: s.video.showFps ? `FPS ${Math.round(this._fpsAvg)}` : '',
      // If locking is unavailable, explain fallback look for a few seconds only.
      lockHint: dev === 'kbm' && !input.pointerLocked && !input.nativeCapture && playMs > 900 && (!input.lockFailed || playMs < 6000),
      lockHintText: input.lockFailed ? 'MOUSE LOOK ACTIVE — CLICK TO RETRY LOCK' : 'CLICK TO CAPTURE MOUSE',
      showScoreboard, scoreboardHtml: this._sbHtml, dead,
    };
    this.ui.hud.update(dt, state);
    const touchState = { interactNear: !!(interact && interact.near) || !!(this._pickupNear), adsOn: p.adsBlend > 0.5, driving: !!drivingVeh, build: b };
    this._pickupNear = false;
    this.ui.touch.update(touchState);
  }

  _buildScoreboardHtml(hud) {
    const p = this.player;
    const alpha = [{ name: (this.profile.callsign || 'YOU') + ' (YOU)', kills: this.playerKills || 0, deaths: p.deaths || 0, me: true, alive: !p.dead }];
    const bravo = [];
    for (const b of this.bots) {
      if (!b || b.ghost) continue;
      const row = { name: b.name + (b.boss ? ' ☠' : ''), kills: b.kills || 0, deaths: b.deaths || 0, alive: !b.dead, me: false };
      (b.team === 'alpha' ? alpha : bravo).push(row);
    }
    alpha.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths); bravo.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const rowHtml = (r, cls) => `<tr class="${r.me ? 'me' : ''} ${r.alive ? '' : 'down'}"><td>${escapeShort(r.name)}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.alive ? 'ACTIVE' : 'DOWN'}</td></tr>`;
    const title = hud.mode === 'tdm' ? `TEAM DEATHMATCH — FIRST TO ${hud.scoreTarget || 45}` : hud.mode === 'assault' ? `FULL ASSAULT — FIRST TO ${hud.scoreTarget || 450}` : hud.mode === 'campaign' ? `SQUAD ROSTER — ${hud.modeName || ''}` : `NIGHT SIEGE — WAVE ${hud.wave || 0}`;
    const sbScored = hud.mode === 'tdm' || hud.mode === 'assault';
    return `<div class="sb-box"><div class="sb-title">SERVICE STATUS // ${escapeShort(title)}</div><div class="sb-cols"><div class="sb-team alpha"><div class="sb-head">ALPHA SQUAD${sbScored ? ` — ${hud.scoreAlpha ?? 0}` : ''}</div><table><tr><th>OPERATOR</th><th>K</th><th>D</th><th>STATUS</th></tr>${alpha.map((r) => rowHtml(r)).join('')}</table></div>${hud.mode !== 'campaign' || bravo.length ? `<div class="sb-team bravo"><div class="sb-head">HOSTILES${sbScored ? ` — ${hud.scoreBravo ?? 0}` : ''}</div><table><tr><th>OPERATOR</th><th>K</th><th>D</th><th>STATUS</th></tr>${bravo.map((r) => rowHtml(r)).join('') || '<tr><td colspan="4">—</td></tr>'}</table></div>` : ''}</div></div>`;
  }

  _autoTune(rawDt) {
    const cfg = this.settings.video;
    this._autoTuneCooldown = Math.max(0, (this._autoTuneCooldown || 0) - rawDt);
    if (!cfg.autoTune || this.mode?.online || this.isGuest || this._autoTuneCooldown > 0) { this._atDts.length = 0; this._autoTuneT = 0; return; }
    this._autoTuneT += rawDt; this._atDts.push(rawDt);
    if (this._atDts.length > 180) this._atDts.shift();
    if (this._autoTuneT >= 2.5 && this._atDts.length > 6) {
      const total = this._atDts.reduce((a, b) => a + b, 0);
      const avgFps = this._atDts.length / total;
      const target = cfg.autoTuneTarget || 30;
      if (avgFps < target * 0.86 && cfg.resolutionScale > 0.46) {
        const next = Math.max(0.45, Math.round((cfg.resolutionScale - 0.05) * 20) / 20);
        this.changeSetting('video.resolutionScale', next);
        this._autoTuneCooldown = 6; this.notify(`AUTO-TUNE: RESOLUTION ${Math.round(next * 100)}%`, '');
      }
      this._autoTuneT = 0; this._atDts.length = 0;
    }
  }

  // ------------------------------------------------------------------ online hooks (implemented by OnlineSession)
  _updateOnline(dt) {}
  onWaveCleared(wave) { this.addFootageEvent(`WAVE ${wave} CLEARED`, 'wave', true); this.onlineSession?.onWaveCleared?.(wave); }
  _guestOnDeath(opts) { this.onlineSession?.onGuestDeath?.(opts); }
  _hostOnPlayerDeath(opts) { this.onlineSession?.onHostPlayerDeath?.(opts); }
  _damageAvatar(avatar, dmg, info) { return this.onlineSession?.damageAvatar ? this.onlineSession.damageAvatar(avatar, dmg, info) : 0; }
  _handleAvatarDeath(avatar, info) { this.onlineSession?.handleAvatarDeath?.(avatar, info); }
}

function getRankSafe(xp) {
  let current = RANKS[0], next = null;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].xp) { current = RANKS[i]; next = RANKS[i + 1] || null; }
  const span = next ? next.xp - current.xp : 1, into = next ? xp - current.xp : 1;
  return { ...current, next, progress: next ? Math.min(1, into / span) : 1, intoNext: next ? into : 0, needed: next ? next.xp - current.xp : 0 };
}
function escapeShort(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
