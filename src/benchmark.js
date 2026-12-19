// On-request benchmark: flies through the precinct, measures real frame times, tunes granular settings to target FPS.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clone = (o) => JSON.parse(JSON.stringify(o));

const PATH = [
  [0.0, -9.0, 1.8, 21.0, 0.0, 2.3, 10.0],
  [1.2, -1.5, 1.75, 16.5, 0.0, 2.0, 10.0],
  [2.2, 0.0, 1.7, 11.6, 0.0, 1.8, 2.0],
  [3.2, 0.0, 1.68, 8.6, -2.0, 1.6, 1.0],
  [4.0, -2.5, 1.68, 4.0, -14.0, 1.5, 2.0],
  [4.8, -9.5, 1.68, 2.2, -17.0, 1.6, 5.0],
  [5.4, -10.5, 1.68, 1.6, -2.0, 1.6, -0.5],
  [6.2, 0.0, 1.68, 0.0, 16.0, 1.6, -0.8],
  [7.0, 8.5, 1.68, -0.8, 15.0, 1.5, -8.0],
  [7.6, 14.4, 1.65, -3.4, 15.0, 1.5, -10.5],
  [8.2, 15.2, 1.65, -9.0, 18.0, 2.2, -17.0],
  [9.0, 12.0, 1.75, -17.2, 0.0, 2.2, -16.0],
];

function labelAt(t) {
  if (t < 2.2) return 'FRONT PLAZA — CLEAR SKY, SUNLIGHT, SHADOWS';
  if (t < 3.2) return 'LOBBY — WARM LIGHTS + DAYLIGHT';
  if (t < 5.4) return 'BULLPEN + CORRIDOR — LIGHTING + DECALS';
  if (t < 7.0) return 'ARCHIVE — SERVER RACKS';
  return 'REAR ALLEY — SUNLIT ASPHALT + CITY BACKDROP';
}

function fmtPct(v) { return `${Math.round(v * 100)}%`; }
function fmtNum(v) { return String(Math.round(v * 100) / 100); }

export class Benchmark {
  constructor(game) {
    this.g = game;
    this.running = false;
    this.phase = 'idle';
  }

  start() {
    if (this.running) return;
    const g = this.g;
    this.beforeSettings = clone(g.settings);
    this.tuned = clone(g.settings);
    this.prev = { state: g.state, returnScreen: g.ui.benchmarkReturn || 'home', screenBefore: g.ui.screen };
    this.target = clamp(Number(g.settings.video.benchmarkTarget) || 30, 30, 120);
    this.pass = 1; this.passesPlanned = 1; this.maxPasses = 3;
    this.passDur = 8.4; this.warm = 0.75;
    this.t = 0; this.dts = [];
    this.avgBefore = 0; this.lowBefore = 0;
    this.avgAfter = 0; this.lowAfter = 0;
    this.results = []; this.notes = [];
    this.running = true; this.phase = 'measure';
    this.uiT = 0; this._doneShown = false;
    g.state = 'benchmark';
    g.input.setEnabled(false);
    g.input.exitLock();
    g.input.releaseAllTouch();
    g.audio?.setMode('menu');
    g.effects?.clear();
    // The clean daytime look has no rain; keep the fly-through representative of normal play.
    g.effects?.setRainVisible(false);
    this._showRunning(0);
  }

  _showRunning(progress) {
    const g = this.g;
    const runningAvg = this.dts.length ? 1000 / (this.dts.reduce((a, b) => a + b, 0) / this.dts.length) : undefined;
    g.ui.showBenchmark({
      phase: 'running', title: 'MEASURING PERFORMANCE', step: `PASS ${this.pass} — ${labelAt(Math.min(this.t, 9))}`,
      progress, pass: this.pass, passes: this.passesPlanned, target: this.target,
      currentFps: runningAvg, avgFps: this.pass === 1 ? undefined : runningAvg,
      note: this.pass === 1 ? 'Measuring your current settings with live daylight, shadows and post-processing. No values are changed while measuring.' : 'Re-measuring with tuned granular settings. Watch the FPS number — it updates live.',
    });
  }

  update(dt, now) {
    if (!this.running) return;
    if (this.phase === 'done') return;
    const g = this.g;
    dt = clamp(dt, 0.001, 0.25);
    this.t += dt;
    // camera animation along the fixed bench path
    const t = Math.min(this.t, 9.0);
    this._setCam(t);
    if (this.t > this.warm) {
      this.dts.push(dt * 1000);
      if (this.dts.length > 2400) this.dts.shift();
    }
    this.uiT -= dt;
    if (this.uiT <= 0) {
      this.uiT = 0.24;
      const p = (this.pass - 1 + clamp(this.t / this.passDur, 0, 1)) / this.passesPlanned;
      this._showRunning(clamp(p, 0, 0.99));
    }
    if (this.t >= this.passDur) this._finishPass();
  }

  _setCam(t) {
    const cam = this.g.camera;
    let a = PATH[0], b = PATH[PATH.length - 1];
    for (let i = 0; i < PATH.length - 1; i++) {
      if (t >= PATH[i][0] && t <= PATH[i + 1][0]) { a = PATH[i]; b = PATH[i + 1]; break; }
    }
    const span = Math.max(0.001, b[0] - a[0]);
    const k = clamp((t - a[0]) / span, 0, 1);
    const s = k * k * (3 - 2 * k);
    const lerp = (i) => a[i] + (b[i] - a[i]) * s;
    const bob = Math.sin(t * 2.6) * 0.018;
    cam.position.set(lerp(1), lerp(2) + bob, lerp(3));
    cam.lookAt(lerp(4), lerp(5), lerp(6));
    cam.rotation.z += Math.sin(t * 2.1) * 0.008;
    if (cam.fov !== 78) { cam.fov = 78; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
  }

  _stats() {
    const arr = this.dts.slice().sort((x, y) => x - y);
    if (!arr.length) return { avg: 0, low: 0 };
    const mean = arr.reduce((x, y) => x + y, 0) / arr.length;
    const n = Math.max(1, Math.floor(arr.length * 0.05));
    let worst = 0; for (let i = 0; i < n; i++) worst += arr[arr.length - 1 - i];
    worst /= n;
    return { avg: 1000 / Math.max(0.001, mean), low: 1000 / Math.max(0.001, worst) };
  }

  _finishPass() {
    const st = this._stats();
    const g = this.g;
    if (this.pass === 1) {
      this.avgBefore = st.avg; this.lowBefore = st.low;
      if (st.avg >= this.target * 0.98) {
        this.avgAfter = st.avg; this.lowAfter = st.low;
        this.tuned = clone(this.beforeSettings);
        this.notes.push('Current settings already hold the target. No values were changed.');
        this._finalize(true);
        return;
      }
      this.tuned = this._tune(clone(this.beforeSettings), st.avg, false);
      g.settings = this.tuned;
      g.applyVisualSettings();
      this.pass = 2; this.passesPlanned = 2; this.passDur = 5.6; this.t = 0; this.warm = 0.6; this.dts = []; this.uiT = 0;
      return;
    }
    if (this.pass === 2) {
      this.avgAfter = st.avg; this.lowAfter = st.low; this.avgSecond = st.avg;
      if (st.avg >= this.target * 0.95) { this._finalize(true); return; }
      // still short: apply a more aggressive tune and verify once more
      this.tuned = this._tune(clone(this.tuned), st.avg, true);
      g.settings = this.tuned;
      g.applyVisualSettings();
      this.pass = 3; this.passesPlanned = 3; this.passDur = 4.4; this.t = 0; this.warm = 0.55; this.dts = []; this.uiT = 0;
      return;
    }
    // pass 3
    this.avgAfter = st.avg; this.lowAfter = st.low;
    this._finalize(st.avg >= this.target * 0.95);
  }

  _tune(s, avg, aggressive) {
    const v = s.video, b = s.bodycam;
    const ratio = this.target / Math.max(1, avg);
    let scale = v.resolutionScale * Math.sqrt(ratio) * (aggressive ? 0.9 : 0.97);
    scale = clamp(scale, 0.4, 1);
    scale = Math.floor(scale * 20) / 20; // granular steps of 0.05, rounded down (favor holding FPS)
    if (scale >= v.resolutionScale) scale = Math.max(0.4, v.resolutionScale - (aggressive ? 0.15 : 0.05));
    v.resolutionScale = clamp(scale, 0.4, 1);
    v.preset = 'custom';
    if (ratio > 1.25) {
      if (v.lighting === 'high') v.lighting = 'medium';
      if (v.detail === 'high') v.detail = 'medium';
      if (v.shadows === 'high') v.shadows = 'low';
    }
    if (ratio > 1.7 || aggressive) {
      if (v.lighting === 'medium') v.lighting = 'low';
      if (v.detail === 'medium') v.detail = 'low';
      if (v.shadows !== 'off') v.shadows = 'off';
    }
    // Bodycam lens values only affect frame cost when the optional bodycam filter is ON.
    // In the default clean look, leave them untouched so the benchmark does not report
    // meaningless bodycam changes.
    if (b.enabled === true) {
      if (ratio > 1.35 || aggressive) {
        b.motionBlur = Math.min(b.motionBlur, 0.14);
        b.bloom = Math.min(b.bloom, 0.24);
        b.lensDirt = Math.min(b.lensDirt, 0.2);
      }
      if (ratio > 2.0 || aggressive) {
        b.chromatic = Math.min(b.chromatic, 0.18);
        b.filmGrain = Math.min(b.filmGrain, 0.28);
      }
    }
    if (ratio > 2.0 || aggressive) {
      v.particles = Math.min(v.particles, 0.35);
      v.anisotropy = Math.min(v.anisotropy, 2);
      v.resolutionScale = Math.min(v.resolutionScale, 0.6);
    }
    return s;
  }

  _finalize(passed) {
    const g = this.g;
    const b = this.beforeSettings, a = this.tuned;
    const rows = [];
    rows.push({ label: 'Render resolution scale', before: fmtPct(b.video.resolutionScale), after: fmtPct(a.video.resolutionScale) });
    rows.push({ label: 'Dynamic lighting', before: b.video.lighting.toUpperCase(), after: a.video.lighting.toUpperCase() });
    rows.push({ label: 'Shadow quality', before: b.video.shadows.toUpperCase(), after: a.video.shadows.toUpperCase() });
    rows.push({ label: 'Scene detail', before: b.video.detail.toUpperCase(), after: a.video.detail.toUpperCase() });
    rows.push({ label: 'Particle density', before: fmtPct(b.video.particles), after: fmtPct(a.video.particles) });
    rows.push({ label: 'Texture filtering', before: `${b.video.anisotropy}×`, after: `${a.video.anisotropy}×` });
    if (b.bodycam.enabled === true) {
      rows.push({ label: 'Motion blur', before: fmtNum(b.bodycam.motionBlur), after: fmtNum(a.bodycam.motionBlur) });
      rows.push({ label: 'Bloom / halation', before: fmtNum(b.bodycam.bloom), after: fmtNum(a.bodycam.bloom) });
      rows.push({ label: 'Lens dirt', before: fmtNum(b.bodycam.lensDirt), after: fmtNum(a.bodycam.lensDirt) });
      rows.push({ label: 'Chromatic aberration', before: fmtNum(b.bodycam.chromatic), after: fmtNum(a.bodycam.chromatic) });
      rows.push({ label: 'Film grain', before: fmtNum(b.bodycam.filmGrain), after: fmtNum(a.bodycam.filmGrain) });
    } else {
      this.notes.push('Bodycam filter is OFF (clean look). Bodycam lens values were not tuned.');
    }
    const changes = rows.filter((r) => r.before !== r.after).length;
    if (passed) {
      if (changes > 0) this.notes.push('Profile marked CUSTOM. Every tuned value remains editable in Settings.');
    } else this.notes.push('This device is still below target at the lowest safe automatic tuning. You can lower render resolution manually or close other GPU-heavy tabs.');
    if (changes === 0) this.notes.push('Nothing needed changing.');
    // if failed, the most aggressive tuned settings stay applied for the user to keep or revert
    this.result = {
      target: this.target, passed, changed: changes,
      avgBefore: this.avgBefore, lowBefore: this.lowBefore, avgAfter: this.avgAfter, lowAfter: this.lowAfter, rows,
      notes: this.notes,
    };
    this.phase = 'done';
    g.ui.showBenchmark({ phase: 'done', result: this.result });
  }

  finish(keep) {
    if (!this.running) return;
    this.running = false; this.phase = 'idle';
    const g = this.g, prev = this.prev;
    if (keep) {
      g.settings = this.tuned;
      const b0 = this.beforeSettings || {};
      const differs = (a, b, skip) => !!a && !!b && Object.keys(a).some((k) => k !== skip && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      if (differs(g.settings.video, b0.video, 'preset')) g.settings.video.preset = 'custom';
      if (differs(g.settings.bodycam, b0.bodycam, 'preset')) g.settings.bodycam.preset = 'custom';
      g.saveSettings();
    } else {
      g.settings = this.beforeSettings;
      g.saveSettings();
    }
    g.input.setBindings(g.settings.controls.bindings);
    g.applyVisualSettings();
    g.ui.showBenchmark(null);
    if (prev.state === 'paused') {
      g.state = 'paused';
      // Return to the Settings screen when the benchmark was started there instead of dropping to Pause.
      g.ui.showScreen(prev.returnScreen === 'settings' ? 'settings' : 'pause');
      g.audio?.setMode('pause');
    } else {
      g.state = 'menu'; g.menuT = 0;
      g.ui.showScreen(prev.returnScreen || 'home');
      g.audio?.setMode('menu');
    }
    g.input.endFrame();
  }
}
