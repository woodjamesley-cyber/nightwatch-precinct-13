// NIGHTWATCH: PRECINCT 13 — procedural WebAudio sound engine.
// No external assets. Everything is synthesized at runtime and degrades to no-ops
// when WebAudio is unavailable or the page has not been unlocked by a gesture.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const MODE_LEVELS = {
  menu:    { rainHi: 0.038, rainLo: 0.060, room: 0.095, drone: 0.20, pad: 0.46, city: 0.10 },
  game:    { rainHi: 0.045, rainLo: 0.068, room: 0.085, drone: 0.09, pad: 0.00, city: 0.085 },
  pause:   { rainHi: 0.022, rainLo: 0.040, room: 0.120, drone: 0.08, pad: 0.14, city: 0.040 },
  dead:    { rainHi: 0.030, rainLo: 0.050, room: 0.120, drone: 0.36, pad: 0.10, city: 0.030 },
  victory: { rainHi: 0.028, rainLo: 0.042, room: 0.085, drone: 0.06, pad: 0.34, city: 0.080 },
};

export class AudioEngine {
  constructor(audioSettings = {}) {
    this.settings = { master: 0.85, sfx: 0.9, ambience: 0.72, radio: 0.85, heartbeat: 0.8, voice: 0.75 };
    this.applySettings(audioSettings);
    this.ctx = null;
    this.ready = false;
    this.mode = 'menu';
    this.health = 100;
    this.maxHealth = 100;
    this.inCombat = false;
    this.hasNightVision = false;
    this.crouch = false;
    this.indoor = false;
    this.listener = { x: 0, z: 0, yaw: 0 };
    this.nextBeat = 0;
    this.nextThunder = 0;
    this.nextBird = 0;
    this.daytime = true; // clean daytime city ambience; set false for storm/night events
    this._tinnitus = null;
    this.layers = null;
    this.buses = null;
  }

  // -------------------------------------------------------------------------
  // Setup
  // -------------------------------------------------------------------------
  applySettings(audioSettings) {
    if (audioSettings && typeof audioSettings === 'object') {
      for (const k of ['master', 'sfx', 'ambience', 'radio', 'heartbeat', 'voice']) {
        if (typeof audioSettings[k] === 'number') this.settings[k] = clamp(audioSettings[k], 0, 1);
      }
    }
    if (!this.ready || !this.buses) return;
    const s = this.settings, now = this.ctx.currentTime;
    const set = (param, value) => param.setTargetAtTime(value, now, 0.04);
    set(this.master.gain, Math.pow(s.master, 1.15) * 0.96);
    set(this.buses.sfx.gain, Math.pow(s.sfx, 1.05) * 0.9);
    set(this.buses.amb.gain, Math.pow(s.ambience, 1.05) * 0.85);
    set(this.buses.radio.gain, Math.pow(s.radio, 1.05) * 0.9);
    set(this.buses.heartbeat.gain, s.heartbeat * 1.0);
    set(this.buses.voice.gain, Math.pow(s.voice, 1.05) * 0.95);
  }

  unlock() {
    if (typeof window === 'undefined') return false;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC({ latencyHint: 'interactive' });
        this._buildGraph();
        this.ready = true;
        this.applySettings(this.settings);
        this._startAmbience();
        this._applyMode(0.05);
      }
      if (this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
      return true;
    } catch (err) {
      // A half-built graph must not leave a dead context behind: close it so the next unlock retries cleanly.
      this.ready = false;
      try { this.ctx?.close?.(); } catch { /* ignore */ }
      this.ctx = null; this.buses = null; this.layers = null; this.engine = null; this.master = null; this.comp = null; this.reverb = null;
      return false;
    }
  }

  // Pause/resume the audio clock (mute-on-blur, hidden tab). Missing earlier, so blur never suspended audio.
  suspend(on = true) {
    if (!this.ctx) return;
    try {
      const p = on ? this.ctx.suspend() : this.ctx.resume();
      if (p && p.catch) p.catch(() => {});
    } catch { /* ignore */ }
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 20;
    this.comp.ratio.value = 4.5;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.22;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    this.buses = {};
    for (const name of ['sfx', 'amb', 'radio', 'heartbeat', 'voice']) {
      const g = ctx.createGain();
      g.gain.value = 0.7;
      g.connect(this.master);
      this.buses[name] = g;
    }

    // Shared noise + reverb resources.
    this.noiseBuf = this._makeNoise(3.0, false);
    this.brownBuf = this._makeNoise(3.4, true);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._makeImpulse(1.9, 2.5);
    this.reverb.connect(this.buses.sfx);
    this._reverbIn = ctx.createGain(); // not strictly needed; wet sends connect to reverb directly
    this._reverbIn.gain.value = 1;
  }

  _makeNoise(seconds, brown = false) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    if (brown) {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
    } else {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _makeImpulse(seconds, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let sm = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay);
        const w = Math.random() * 2 - 1;
        sm = sm * 0.62 + w * 0.38; // soften the tail
        d[i] = sm * env * (0.62 + 0.1 * ch);
      }
      // A couple of early slap reflections for the concrete-building feel.
      const taps = [0.017, 0.043, 0.086, 0.132];
      for (let k = 0; k < taps.length; k++) {
        const idx = Math.floor((taps[k] + ch * 0.006) * ctx.sampleRate);
        if (idx < len) d[idx] += (k % 2 ? -1 : 1) * (0.55 - k * 0.1);
      }
    }
    return buf;
  }

  _startAmbience() {
    const ctx = this.ctx;
    const bus = this.buses.amb;
    const layers = {};
    const startLoopSource = (buffer, rate = 1) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start(ctx.currentTime, Math.random() * 2.0);
      return s;
    };
    const mkGain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };

    // Rain: bright hiss + low patter on pavement.
    const rainHiSrc = startLoopSource(this.noiseBuf);
    const rainHiHP = ctx.createBiquadFilter(); rainHiHP.type = 'highpass'; rainHiHP.frequency.value = 1500;
    const rainHiLP = ctx.createBiquadFilter(); rainHiLP.type = 'lowpass'; rainHiLP.frequency.value = 6800;
    const rainHiGain = mkGain(0.05);
    rainHiSrc.connect(rainHiHP); rainHiHP.connect(rainHiLP); rainHiLP.connect(rainHiGain); rainHiGain.connect(bus);
    layers.rainHi = rainHiGain;

    const rainLoSrc = startLoopSource(this.noiseBuf, 0.83);
    const rainLoBP = ctx.createBiquadFilter(); rainLoBP.type = 'bandpass'; rainLoBP.frequency.value = 380; rainLoBP.Q.value = 0.55;
    const rainLoGain = mkGain(0.075);
    rainLoSrc.connect(rainLoBP); rainLoBP.connect(rainLoGain); rainLoGain.connect(bus);
    layers.rainLo = rainLoGain;

    // Room tone: brown noise rumble.
    const roomSrc = startLoopSource(this.brownBuf, 0.9);
    const roomLP = ctx.createBiquadFilter(); roomLP.type = 'lowpass'; roomLP.frequency.value = 190;
    const roomGain = mkGain(0.11);
    roomSrc.connect(roomLP); roomLP.connect(roomGain); roomGain.connect(bus);
    layers.room = roomGain;

    // Daytime city bed: soft moving air plus a distant traffic rumble.
    const cityAirSrc = startLoopSource(this.noiseBuf, 0.55);
    const cityBP = ctx.createBiquadFilter(); cityBP.type = 'bandpass'; cityBP.frequency.value = 520; cityBP.Q.value = 0.45;
    const cityAirGain = mkGain(0.55);
    cityAirSrc.connect(cityBP); cityBP.connect(cityAirGain);
    const cityTrafSrc = startLoopSource(this.brownBuf, 0.72);
    const cityLP = ctx.createBiquadFilter(); cityLP.type = 'lowpass'; cityLP.frequency.value = 170; cityLP.Q.value = 0.4;
    const cityTrafGain = mkGain(0.75);
    cityTrafSrc.connect(cityLP); cityLP.connect(cityTrafGain);
    const cityGain = mkGain(0.085);
    cityAirGain.connect(cityGain); cityTrafGain.connect(cityGain); cityGain.connect(bus);
    layers.city = cityGain;

    // Drone: detuned saws + sub, slowly breathing filter.
    const droneMix = ctx.createGain(); droneMix.gain.value = 0.5;
    const droneLP = ctx.createBiquadFilter(); droneLP.type = 'lowpass'; droneLP.frequency.value = 175; droneLP.Q.value = 0.8;
    const droneVol = mkGain(0.26);
    const d1 = ctx.createOscillator(); d1.type = 'sawtooth'; d1.frequency.value = 43.65;
    const d2 = ctx.createOscillator(); d2.type = 'sawtooth'; d2.frequency.value = 65.41; d2.detune.value = 8;
    const d3 = ctx.createOscillator(); d3.type = 'triangle'; d3.frequency.value = 87.31; d3.detune.value = -6;
    const d2g = mkGain(0.45), d3g = mkGain(0.22);
    d1.connect(droneMix); d2.connect(d2g); d2g.connect(droneMix); d3.connect(d3g); d3g.connect(droneMix);
    droneMix.connect(droneLP); droneLP.connect(droneVol); droneVol.connect(bus);
    const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = 32.7;
    const subGain = mkGain(0.55);
    sub.connect(subGain); subGain.connect(droneVol);
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.06;
    const lfoGain = mkGain(65);
    lfo.connect(lfoGain); lfoGain.connect(droneLP.frequency);
    for (const o of [d1, d2, d3, sub, lfo]) o.start();
    layers.drone = droneVol;

    // Menu / victory pad: D minor add9, soft and distant.
    const padMix = ctx.createGain(); padMix.gain.value = 1;
    const padLP = ctx.createBiquadFilter(); padLP.type = 'lowpass'; padLP.frequency.value = 760; padLP.Q.value = 0.4;
    const padVol = mkGain(0.0);
    const padFreqs = [73.42, 110.0, 146.83, 174.61, 220.0, 329.63];
    const padAmps = [0.34, 0.28, 0.22, 0.16, 0.12, 0.06];
    for (let i = 0; i < padFreqs.length; i++) {
      for (const [det, gv] of [[-4, 0.55], [5, 0.45]]) {
        const o = ctx.createOscillator(); o.type = 'triangle';
        o.frequency.value = padFreqs[i]; o.detune.value = det;
        const g = mkGain(padAmps[i] * gv);
        o.connect(g); g.connect(padMix); o.start();
      }
    }
    const padLfo = ctx.createOscillator(); padLfo.frequency.value = 0.045;
    const padLfoG = mkGain(0.12);
    padLfo.connect(padLfoG); padLfoG.connect(padMix.gain); padLfo.start();
    padMix.connect(padLP); padLP.connect(padVol); padVol.connect(bus);
    layers.pad = padVol;

    // Tension layer: airy noise band + beating high sine cluster.
    const tenSrc = startLoopSource(this.noiseBuf, 0.7);
    const tenBP = ctx.createBiquadFilter(); tenBP.type = 'bandpass'; tenBP.frequency.value = 2350; tenBP.Q.value = 2.8;
    const tenNoiseG = mkGain(0.5);
    tenSrc.connect(tenBP); tenBP.connect(tenNoiseG);
    const tenMix = mkGain(0.0);
    tenNoiseG.connect(tenMix);
    for (const f of [622.25, 659.26, 932.33]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = mkGain(0.035);
      o.connect(g); g.connect(tenMix); o.start();
    }
    tenMix.connect(bus);
    layers.tension = tenMix;

    // Night vision whine (gentle).
    const nvOsc = ctx.createOscillator(); nvOsc.type = 'sine'; nvOsc.frequency.value = 7420;
    const nvVol = mkGain(0.0);
    nvOsc.connect(nvVol); nvVol.connect(bus); nvOsc.start();
    layers.nv = nvVol;

    this._sources = [rainHiSrc, rainLoSrc, roomSrc, cityAirSrc, cityTrafSrc, tenSrc];
    this.layers = layers;
  }

  _applyMode(tc = 0.25) {
    if (!this.ready || !this.layers) return;
    const now = this.ctx.currentTime;
    const m = MODE_LEVELS[this.mode] || MODE_LEVELS.game;
    const indoor = this.mode === 'game' && this.indoor;
    const set = (g, v) => g.gain.setTargetAtTime(v, now, tc);
    set(this.layers.rainHi, m.rainHi * (indoor ? 0.3 : 1));
    set(this.layers.rainLo, m.rainLo * (indoor ? 0.5 : 1));
    set(this.layers.room, m.room * (indoor ? 1.55 : 0.7));
    set(this.layers.drone, m.drone);
    set(this.layers.pad, m.pad);
    if (this.layers.city) set(this.layers.city, (m.city ?? 0.08) * (indoor ? 0.55 : 1));
  }

  setDaytime(on = true) {
    this.daytime = !!on;
    if (this.daytime) this.nextThunder = 0;
  }

  setMode(mode) {
    if (!MODE_LEVELS[mode]) return;
    this.mode = mode;
    if (mode === 'game') this.nextBeat = 0;
    this._applyMode(mode === 'game' ? 0.15 : 0.3);
  }

  setListener(x, z, yaw = 0) {
    this.listener.x = num(x, 0);
    this.listener.z = num(z, 0);
    this.listener.yaw = num(yaw, 0);
  }

  getContextState() {
    return this.ctx ? this.ctx.state : 'unavailable';
  }

  update(dt, state = {}) {
    if (state.health !== undefined) this.health = num(state.health, this.health);
    if (state.maxHealth !== undefined) this.maxHealth = Math.max(1, num(state.maxHealth, this.maxHealth));
    if (state.inCombat !== undefined) this.inCombat = !!state.inCombat;
    if (state.hasNightVision !== undefined) this.hasNightVision = !!state.hasNightVision;
    if (state.crouch !== undefined) this.crouch = !!state.crouch;
    if (state.indoor !== undefined) this.indoor = !!state.indoor;
    if (!this.ready || !this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const frac = clamp(this.health / this.maxHealth, 0, 1);
    const low = clamp((0.72 - frac) / 0.72, 0, 1);
    const m = MODE_LEVELS[this.mode] || MODE_LEVELS.game;
    const l = this.layers;
    const tc = 0.22;
    const indoor = this.mode === 'game' && this.indoor;
    l.rainHi.gain.setTargetAtTime(m.rainHi * (indoor ? 0.3 : 1), now, tc);
    l.rainLo.gain.setTargetAtTime(m.rainLo * (indoor ? 0.5 : 1), now, tc);
    l.room.gain.setTargetAtTime(m.room * (indoor ? 1.55 : 0.7), now, tc);
    l.drone.gain.setTargetAtTime(m.drone, now, tc);
    l.pad.gain.setTargetAtTime(m.pad, now, 0.4);
    if (l.city) l.city.gain.setTargetAtTime((m.city ?? 0.08) * (indoor ? 0.55 : 1), now, tc);

    // Light daytime birdsong: a few soft chirps from the city outside.
    if (this.nextBird === 0) this.nextBird = now + 3 + Math.random() * 7;
    if (this.daytime && now >= this.nextBird) {
      if (this.mode !== 'pause' && this.mode !== 'dead') this._birdChirp();
      this.nextBird = now + 5 + Math.random() * 10;
    }

    let tension = 0;
    if (this.mode === 'game') {
      tension = 0.035 + (this.inCombat ? 0.2 : 0) + low * 0.16 + (this.health <= 0 ? 0.08 : 0);
    } else if (this.mode === 'dead') {
      tension = 0.22;
    } else if (this.mode === 'pause') {
      tension = 0.02;
    }
    l.tension.gain.setTargetAtTime(clamp(tension, 0, 0.5), now, 0.35);
    l.nv.gain.setTargetAtTime(this.hasNightVision && (this.mode === 'game' || this.mode === 'pause') ? 0.012 : 0, now, 0.08);

    // ---- Adaptive heartbeat ----
    if (this.mode === 'game' && this.health > 0) {
      const bpm = clamp(58 + low * 74 + (this.inCombat ? 14 : 0) + (this.crouch ? -4 : 0), 52, 152);
      const strength = clamp(0.035 + low * 0.95 + (this.inCombat ? 0.1 : 0), 0, 1);
      if (this.nextBeat < now - 0.25) this.nextBeat = now;
      let guard = 0;
      while (this.nextBeat <= now + 0.08 && guard++ < 3) {
        this._heartBeatAt(Math.max(now, this.nextBeat), strength);
        this.nextBeat += 60 / bpm;
      }
    }

    // ---- Distant thunder (only for night/storm mode; daytime stays clear) ----
    if (this.nextThunder === 0) this.nextThunder = now + 9 + Math.random() * 14;
    if (now >= this.nextThunder) {
      if (!this.daytime && this.mode !== 'pause') {
        const v = 0.55 + Math.random() * 0.35;
        this._thunder(v, Math.random() * 1.2 - 0.6);
      }
      this.nextThunder = now + 20 + Math.random() * 26;
    }
  }

  _birdChirp() {
    if (!this._ok()) return;
    const count = 2 + Math.floor(Math.random() * 3);
    const pan = (Math.random() * 2 - 1) * 0.75;
    let when = 0;
    for (let i = 0; i < count; i++) {
      const base = 2100 + Math.random() * 1500;
      const dur = 0.055 + Math.random() * 0.055;
      this._osc({ type: 'sine', f0: base, f1: base * (1.08 + Math.random() * 0.25), dur, gain: 0.022 + Math.random() * 0.012, attack: 0.006, when, pan, bus: 'amb', wet: 0.22 });
      if (Math.random() < 0.5) this._osc({ type: 'sine', f0: base * 1.18, f1: base * 0.92, dur: dur * 0.8, gain: 0.016, attack: 0.005, when: when + dur + 0.025, pan: clamp(pan + (Math.random() * 0.2 - 0.1), -1, 1), bus: 'amb', wet: 0.2 });
      when += dur + 0.06 + Math.random() * 0.09;
    }
  }

  _heartBeatAt(t, strength) {
    const delay = Math.max(0, t - this.ctx.currentTime);
    const g = 0.62 * strength;
    this._osc({ type: 'sine', f0: 68, f1: 38, dur: 0.16, gain: g, attack: 0.012, bus: 'heartbeat', when: delay, filter: { type: 'lowpass', f0: 140 } });
    this._osc({ type: 'sine', f0: 56, f1: 31, dur: 0.13, gain: g * 0.62, attack: 0.01, bus: 'heartbeat', when: delay + 0.135, filter: { type: 'lowpass', f0: 120 } });
  }

  // -------------------------------------------------------------------------
  // Low-level synth helpers
  // -------------------------------------------------------------------------
  _ok() {
    return !!(this.ready && this.ctx && this.ctx.state === 'running');
  }

  _spatial(opts = {}) {
    let pan = clamp(num(opts.pan, 0), -1, 1);
    let vol = num(opts.volume, 1);
    if (typeof opts.x === 'number' && typeof opts.z === 'number') {
      const dx = opts.x - this.listener.x;
      const dz = opts.z - this.listener.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001) {
        const yaw = this.listener.yaw;
        const sideways = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / dist;
        if (!opts.pan && opts.pan !== 0) pan = clamp(sideways * 0.85, -1, 1);
        if (opts.volume === undefined) vol *= clamp(1 / (1 + Math.max(0, dist - 4) * 0.09), 0.1, 1);
      }
    }
    return { pan, vol: Math.max(0, vol) };
  }

  _route(gainNode, nodes, pan, busName, wet) {
    const ctx = this.ctx;
    const bus = this.buses[busName] || this.buses.sfx;
    let tail = gainNode;
    if (ctx.createStereoPanner && pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      tail.connect(p);
      tail = p;
      nodes.push(p);
    }
    tail.connect(bus);
    if (wet > 0.001) {
      const w = ctx.createGain();
      w.gain.value = wet;
      tail.connect(w);
      w.connect(this.reverb);
      nodes.push(w);
    }
  }

  _osc(opts = {}) {
    if (!this._ok()) return;
    const ctx = this.ctx;
    const {
      type = 'sine', f0 = 440, f1 = null, dur = 0.2, gain = 0.2, attack = 0.004,
      pan = 0, bus = 'sfx', wet = 0, when = 0, curve = 'exp', detune = 0, filter = null, vol = 1,
    } = opts;
    const t0 = ctx.currentTime + Math.max(0, when);
    const d = Math.max(0.02, dur);
    const t1 = t0 + d;
    const a = Math.min(Math.max(0.001, attack), d * 0.45);
    const peak = Math.max(0.0003, gain * vol);
    if (peak < 0.0004) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    const startF = clamp(f0, 10, 18000);
    osc.frequency.setValueAtTime(startF, t0);
    if (f1 !== null && f1 !== undefined) {
      const endF = clamp(f1, 10, 18000);
      if (curve === 'lin') osc.frequency.linearRampToValueAtTime(endF, t1);
      else osc.frequency.exponentialRampToValueAtTime(endF, t1);
    }
    if (detune) osc.detune.value = detune;
    const nodes = [osc];
    let tail = osc;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter.type || 'lowpass';
      f.frequency.setValueAtTime(clamp(num(filter.f0, 1000), 20, 18000), t0);
      if (filter.f1) f.frequency.exponentialRampToValueAtTime(clamp(filter.f1, 20, 18000), t1);
      f.Q.value = num(filter.Q, 0.8);
      tail.connect(f); tail = f; nodes.push(f);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    tail.connect(g);
    nodes.push(g);
    this._route(g, nodes, pan, bus, wet);
    osc.start(t0);
    osc.stop(t1 + 0.03);
    osc.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ignore */ } } };
  }

  _noise(opts = {}) {
    if (!this._ok()) return;
    const ctx = this.ctx;
    const {
      dur = 0.2, gain = 0.3, type = 'bandpass', f0 = 1800, f1 = null, Q = 0.9, attack = 0.002,
      pan = 0, bus = 'sfx', wet = 0, when = 0, rate = 1, brown = false, vol = 1, decay = null,
    } = opts;
    const t0 = ctx.currentTime + Math.max(0, when);
    const d = Math.max(0.02, dur);
    const t1 = t0 + d;
    const a = Math.min(Math.max(0.001, attack), d * 0.45);
    const peak = Math.max(0.0003, gain * vol);
    if (peak < 0.0004) return;
    const buf = brown ? this.brownBuf : this.noiseBuf;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(clamp(f0, 20, 18000), t0);
    if (f1 !== null && f1 !== undefined) f.frequency.exponentialRampToValueAtTime(clamp(f1, 25, 18000), t1);
    f.Q.value = Q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    if (decay === 'lin') g.gain.linearRampToValueAtTime(0.0001, t1);
    else g.gain.exponentialRampToValueAtTime(0.0001, t1);
    src.connect(f); f.connect(g);
    const nodes = [src, f, g];
    this._route(g, nodes, pan, bus, wet);
    src.start(t0, Math.random() * Math.max(0.01, buf.duration - 0.1));
    src.stop(t1 + 0.03);
    src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ignore */ } } };
  }

  _click(when, gain, pan, bus = 'sfx', freq = 2400, wet = 0.05) {
    this._noise({ when, dur: 0.024, gain, type: 'bandpass', f0: freq, Q: 1.6, pan, bus, wet });
    this._osc({ when, type: 'square', f0: freq * 0.8, dur: 0.014, gain: gain * 0.35, pan, bus, filter: { type: 'highpass', f0: 600 } });
  }

  // -------------------------------------------------------------------------
  // Weapons
  // -------------------------------------------------------------------------
  playGunshot(kind, opts = {}) {
    if (!this._ok()) return;
    const raw = String(kind || 'rifle').toLowerCase().replace(/^enemy[_\-]?/, '').replace(/[^a-z]/g, '');
    let k = 'rifle';
    if (/smg|viper|machinepistol/.test(raw)) k = 'smg';
    else if (/shotgun|breach|pump/.test(raw)) k = 'shotgun';
    else if (/dmr|ranger|sniper|marksman/.test(raw)) k = 'dmr';
    else if (/pistol|sidearm|handgun/.test(raw)) k = 'pistol';
    else if (/rifle|carbine|mk/.test(raw)) k = 'rifle';
    const sp = this._spatial(opts);
    const muffled = !!opts.muffled;
    const v = sp.vol * (muffled ? 0.62 : 1);
    const pan = sp.pan;
    const r = 0.94 + Math.random() * 0.12;
    const muf = muffled ? 0.55 : 1;
    const mEq = { f0: muffled ? 750 : 1800, Q: 0.7 };
    // Rapid automatic fire: skip secondary click/tail layers when shots overlap so the
    // audio graph stays small and gunfights do not stutter the frame rate.
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const sinceShot = now - (this._lastGunAt ?? -10);
    const wantClick = sinceShot > 0.085;
    const wantTail = (now - (this._lastGunTail ?? -10)) > 0.13;
    this._lastGunAt = now;
    if (wantTail) this._lastGunTail = now;
    if (k === 'smg') {
      this._noise({ dur: 0.08, gain: 0.42, type: 'bandpass', f0: 1900 * r, f1: 700 * r, Q: 0.8, vol: v, pan, wet: 0.28 });
      this._noise({ dur: 0.025, gain: 0.2 * muf, type: 'highpass', f0: 3600, vol: v, pan, wet: 0.1 });
      this._osc({ type: 'sine', f0: 175 * r, f1: 68, dur: 0.075, gain: 0.44, vol: v, pan, filter: { type: 'lowpass', f0: 500 }, wet: 0.12 });
      if (wantClick) this._click(0.045, 0.09 * v, pan, 'sfx', 3100, 0);
    } else if (k === 'shotgun') {
      this._noise({ dur: 0.34, gain: 0.82, type: 'lowpass', f0: muffled ? 1200 : 2400, f1: 190, Q: 1.1, vol: v, pan, wet: 0.58 });
      this._noise({ dur: 0.11, gain: 0.4 * muf, type: 'bandpass', f0: 2300 * r, Q: 0.7, vol: v, pan, wet: 0.3, when: 0.005 });
      this._osc({ type: 'sine', f0: 105 * r, f1: 31, dur: 0.3, gain: 0.86, vol: v, pan, filter: { type: 'lowpass', f0: 320 }, wet: 0.15 });
      if (wantClick) this._click(0.03, 0.14 * v, pan, 'sfx', 2600, 0.1);
    } else if (k === 'dmr') {
      this._noise({ dur: 0.17, gain: 0.64, type: 'bandpass', f0: 2700 * r, f1: 900 * r, Q: 0.6, vol: v, pan, wet: 0.68 });
      this._noise({ dur: 0.22, gain: 0.34 * muf, type: 'lowpass', f0: 1100, f1: 240, Q: 0.8, vol: v, pan, wet: 0.5, when: 0.01 });
      this._osc({ type: 'sine', f0: 135 * r, f1: 42, dur: 0.18, gain: 0.66, vol: v, pan, filter: { type: 'lowpass', f0: 420 }, wet: 0.2 });
      if (wantClick) this._click(0.075, 0.14 * v, pan, 'sfx', 3300, 0.05);
    } else if (k === 'pistol') {
      this._noise({ dur: 0.075, gain: 0.4, type: 'bandpass', f0: 1700 * r, f1: 800 * r, Q: 0.8, vol: v, pan, wet: 0.26 });
      this._noise({ dur: 0.022, gain: 0.18 * muf, type: 'highpass', f0: 3800, vol: v, pan, wet: 0.08 });
      this._osc({ type: 'sine', f0: 195 * r, f1: 74, dur: 0.075, gain: 0.42, vol: v, pan, filter: { type: 'lowpass', f0: 480 }, wet: 0.12 });
      if (wantClick) this._click(0.04, 0.08 * v, pan, 'sfx', 3000, 0);
    } else {
      // rifle / carbine
      this._noise({ dur: 0.135, gain: 0.56, type: 'bandpass', f0: 1450 * r * mEq.f0 / 1800 + 200, f1: 420 * r, Q: 0.72, vol: v, pan, wet: 0.44 });
      this._noise({ dur: 0.03, gain: 0.26 * muf, type: 'highpass', f0: 3400, vol: v, pan, wet: 0.12 });
      this._osc({ type: 'sine', f0: 152 * r, f1: 52, dur: 0.115, gain: 0.56, vol: v, pan, filter: { type: 'lowpass', f0: 520 }, wet: 0.14 });
      if (wantClick) this._click(0.055, 0.11 * v, pan, 'sfx', 3200, 0.05);
    }
    // Short low-end tail / room slap (kept light so automatic fire stays clean).
    if (sp.vol > 0.25 && wantTail) {
      this._noise({ when: 0.035, dur: k === 'dmr' || k === 'shotgun' ? 0.5 : 0.3, gain: 0.11 * muf, type: 'lowpass', f0: muffled ? 420 : 900, f1: 180, Q: 0.5, vol: v, pan, wet: 0.7 });
    }
  }

  // -------------------------------------------------------------------------
  // Vehicles
  // -------------------------------------------------------------------------
  setEngine(on, norm = 0, load = 0) {
    if (!this.ready || !this.ctx || !this.buses) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.engine) {
      const out = ctx.createGain(); out.gain.value = 0; out.connect(this.buses.sfx);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.7; lp.connect(out);
      const mk = (type, f, gv) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = gv; o.connect(g); g.connect(lp); o.start(); return o; };
      const o1 = mk('sawtooth', 48, 0.5), o2 = mk('square', 24, 0.34), o3 = mk('triangle', 120, 0.18);
      this.engine = { out, lp, o1, o2, o3 };
    }
    const e = this.engine;
    const targetGain = on ? clamp(0.045 + num(norm, 0) * 0.07 + num(load, 0) * 0.03, 0, 0.19) : 0;
    e.out.gain.setTargetAtTime(targetGain, t, 0.09);
    if (on) {
      const f = 40 + num(norm, 0) * 62 + num(load, 0) * 16;
      e.o1.frequency.setTargetAtTime(f, t, 0.08);
      e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
      e.o3.frequency.setTargetAtTime(f * 2.5 + num(load, 0) * 22, t, 0.08);
      e.lp.frequency.setTargetAtTime(300 + num(norm, 0) * 520 + num(load, 0) * 140, t, 0.09);
    }
  }

  playVehicleGun(kind = 'mg', opts = {}) {
    if (!this._ok()) return;
    const sp = this._spatial(opts);
    const v = sp.vol, pan = sp.pan, r = 0.94 + Math.random() * 0.12;
    if (kind === 'mg') {
      this._noise({ dur: 0.075, gain: 0.4, type: 'bandpass', f0: 1550 * r, f1: 520 * r, Q: 0.65, vol: v, pan, wet: 0.34 });
      this._noise({ dur: 0.028, gain: 0.2, type: 'highpass', f0: 3100, vol: v, pan, wet: 0.1 });
      this._osc({ type: 'sine', f0: 135 * r, f1: 46, dur: 0.09, gain: 0.52, vol: v, pan, filter: { type: 'lowpass', f0: 380 }, wet: 0.15 });
      return;
    }
    if (kind === 'autocannon') {
      this._noise({ dur: 0.2, gain: 0.74, type: 'bandpass', f0: 1000 * r, f1: 220, Q: 0.6, vol: v, pan, wet: 0.5 });
      this._noise({ dur: 0.05, gain: 0.34, type: 'highpass', f0: 2600, vol: v, pan, wet: 0.15 });
      this._osc({ type: 'sine', f0: 108 * r, f1: 32, dur: 0.24, gain: 0.9, vol: v, pan, filter: { type: 'lowpass', f0: 300 }, wet: 0.18 });
      this._noise({ when: 0.03, dur: 0.55, gain: 0.2, type: 'lowpass', f0: 900, f1: 160, Q: 0.5, vol: v, pan, wet: 0.65 });
      return;
    }
    if (kind === 'cannon') {
      this._noise({ dur: 0.85, gain: 0.98, type: 'lowpass', f0: 3200, f1: 140, Q: 0.7, vol: v, pan, wet: 0.7 });
      this._noise({ dur: 0.16, gain: 0.5, type: 'highpass', f0: 1800, vol: v, pan, wet: 0.3, when: 0.002 });
      this._osc({ type: 'sine', f0: 88 * r, f1: 24, dur: 0.65, gain: 0.95, vol: v, pan, filter: { type: 'lowpass', f0: 260 }, wet: 0.2 });
      this._noise({ when: 0.06, dur: 1.5, gain: 0.32, type: 'lowpass', f0: 620, f1: 90, Q: 0.5, vol: v, pan, wet: 0.8 });
      return;
    }
    if (kind === 'cannonBlast' || kind === 'explosion') {
      const big = kind === 'cannonBlast';
      const dur = big ? 1.5 : 0.9;
      this._noise({ dur, gain: big ? 0.85 : 0.65, type: 'lowpass', f0: big ? 950 : 1300, f1: 65, Q: 0.6, vol: v, pan, wet: 0.75, brown: true });
      this._noise({ dur: dur * 0.45, gain: 0.5, type: 'bandpass', f0: 620, f1: 130, Q: 0.7, vol: v, pan, wet: 0.5 });
      this._osc({ type: 'sine', f0: 74 * r, f1: 21, dur: dur * 0.8, gain: big ? 0.9 : 0.65, vol: v, pan, filter: { type: 'lowpass', f0: 200 }, wet: 0.3 });
      if (big) this._noise({ when: 0.1, dur: 1.8, gain: 0.2, type: 'lowpass', f0: 420, f1: 70, Q: 0.5, vol: v, pan, wet: 0.85 });
      return;
    }
    if (kind === 'impact') {
      this._noise({ dur: 0.13, gain: 0.48, type: 'bandpass', f0: 1700 * r, f1: 420, Q: 1.6, vol: v, pan, wet: 0.3 });
      this._osc({ type: 'triangle', f0: 430 * r, f1: 170, dur: 0.13, gain: 0.16, vol: v, pan, wet: 0.2 });
      this._osc({ type: 'sine', f0: 112, f1: 48, dur: 0.2, gain: 0.5, vol: v, pan, filter: { type: 'lowpass', f0: 260 }, wet: 0.1 });
      this._click(0.01, 0.12 * v, pan, 'sfx', 2400, 0.12);
    }
  }

  playRocketFire(opts = {}) {
    if (!this._ok()) return;
    const sp = this._spatial(opts);
    const v = sp.vol, pan = sp.pan;
    this._noise({ dur: 0.34, gain: 0.62, type: 'bandpass', f0: 720, f1: 150, Q: 0.7, vol: v, pan, wet: 0.45 });
    this._noise({ dur: 0.1, gain: 0.42, type: 'highpass', f0: 2300, vol: v, pan, wet: 0.15 });
    this._osc({ type: 'sawtooth', f0: 190, f1: 60, dur: 0.3, gain: 0.34, vol: v, pan, filter: { type: 'lowpass', f0: 700 } });
    this._noise({ when: 0.05, dur: 0.55, gain: 0.2, type: 'bandpass', f0: 1500, f1: 420, Q: 0.8, vol: v, pan, wet: 0.6 });
  }

  playFootstep(surface = 'concrete', opts = {}) {
    if (!this._ok()) return;
    const sp = this._spatial(opts);
    const v = sp.vol * (opts.heavy ? 1.35 : 1);
    const pan = sp.pan;
    const r = 0.9 + Math.random() * 0.2;
    const s = String(surface || 'concrete').toLowerCase();
    if (s === 'metal') {
      this._noise({ dur: 0.13, gain: 0.12, type: 'bandpass', f0: 1900 * r, Q: 2.0, vol: v, pan, wet: 0.12 });
      this._osc({ type: 'triangle', f0: 380 * r, f1: 310, dur: 0.11, gain: 0.04, vol: v, pan, wet: 0.2 });
      this._osc({ type: 'sine', f0: 95, f1: 60, dur: 0.06, gain: 0.08 * (opts.heavy ? 1.6 : 1), vol: v, pan });
    } else if (s === 'carpet') {
      this._noise({ dur: 0.11, gain: 0.12, type: 'lowpass', f0: 620 * r, Q: 0.6, vol: v, pan, wet: 0.02, attack: 0.012 });
      this._osc({ type: 'sine', f0: 72, f1: 48, dur: 0.07, gain: 0.09, vol: v, pan });
    } else if (s === 'water') {
      this._noise({ dur: 0.16, gain: 0.15, type: 'highpass', f0: 1700 * r, Q: 0.5, vol: v, pan, wet: 0.08 });
      this._noise({ dur: 0.12, gain: 0.09, type: 'bandpass', f0: 900 * r, Q: 1.2, vol: v, pan, wet: 0.05 });
      this._osc({ type: 'sine', f0: 85, f1: 50, dur: 0.06, gain: 0.07, vol: v, pan });
    } else {
      // concrete / asphalt / default
      this._noise({ dur: 0.085, gain: 0.15, type: 'bandpass', f0: 950 * r, Q: 1.15, vol: v, pan, wet: 0.05 });
      this._noise({ dur: 0.035, gain: 0.07, type: 'highpass', f0: 2800, vol: v, pan, wet: 0.02, when: 0.01 });
      this._osc({ type: 'sine', f0: 88, f1: 52, dur: 0.055, gain: 0.11 * (opts.heavy ? 1.5 : 1), vol: v, pan });
    }
  }

  playReload(stage) {
    if (!this._ok()) return;
    switch (stage) {
      case 'start':
        this._noise({ dur: 0.14, gain: 0.1, type: 'bandpass', f0: 760, f1: 480, Q: 0.8, wet: 0.04, attack: 0.02 });
        this._click(0.09, 0.07, 0, 'sfx', 2100);
        break;
      case 'magout':
        this._noise({ dur: 0.08, gain: 0.13, type: 'bandpass', f0: 1500, Q: 1.5, wet: 0.05 });
        this._osc({ type: 'square', f0: 240, f1: 150, dur: 0.07, gain: 0.07, filter: { type: 'lowpass', f0: 900 } });
        this._click(0.04, 0.08, 0, 'sfx', 1800, 0.04);
        break;
      case 'magin':
        this._osc({ type: 'sine', f0: 190, f1: 95, dur: 0.07, gain: 0.22 });
        this._noise({ dur: 0.06, gain: 0.15, type: 'bandpass', f0: 1300, Q: 1.3, wet: 0.04 });
        this._click(0.05, 0.1, 0, 'sfx', 2600, 0.03);
        break;
      case 'slide':
        this._click(0, 0.1, 0, 'sfx', 2500, 0.04);
        this._click(0.06, 0.12, 0, 'sfx', 3100, 0.05);
        this._osc({ type: 'triangle', f0: 2100, f1: 1700, dur: 0.05, gain: 0.03, when: 0.055 });
        break;
      case 'done':
      default:
        this._noise({ dur: 0.09, gain: 0.06, type: 'bandpass', f0: 650, Q: 0.8, attack: 0.015 });
        this._click(0.05, 0.06, 0, 'sfx', 1800, 0.02);
        break;
    }
  }

  playDryFire() {
    this._click(0, 0.1, 0, 'sfx', 2600, 0.03);
    this._osc({ type: 'square', f0: 900, f1: 420, dur: 0.025, gain: 0.04, when: 0.015, filter: { type: 'highpass', f0: 500 } });
  }

  playWeaponSwitch() {
    if (!this._ok()) return;
    this._noise({ dur: 0.16, gain: 0.09, type: 'bandpass', f0: 620, f1: 900, Q: 0.7, attack: 0.025, wet: 0.03 });
    this._click(0.11, 0.07, 0, 'sfx', 2000, 0.02);
  }

  // -------------------------------------------------------------------------
  // Combat feedback
  // -------------------------------------------------------------------------
  playHit(headshot = false, kill = false) {
    if (!this._ok()) return;
    if (kill) {
      this.playKill();
      return;
    }
    if (headshot) {
      this._osc({ type: 'triangle', f0: 1550, f1: 2050, dur: 0.045, gain: 0.2, attack: 0.001 });
      this._osc({ type: 'triangle', f0: 1900, f1: 2300, dur: 0.055, gain: 0.17, attack: 0.001, when: 0.035 });
      this._noise({ dur: 0.02, gain: 0.07, type: 'highpass', f0: 4500, wet: 0 });
    } else {
      this._osc({ type: 'triangle', f0: 1080, f1: 1320, dur: 0.04, gain: 0.17, attack: 0.001 });
      this._noise({ dur: 0.018, gain: 0.05, type: 'highpass', f0: 3800, wet: 0 });
    }
  }

  playKill() {
    if (!this._ok()) return;
    this._osc({ type: 'triangle', f0: 720, dur: 0.06, gain: 0.16, attack: 0.001 });
    this._osc({ type: 'triangle', f0: 1080, dur: 0.07, gain: 0.15, attack: 0.001, when: 0.055 });
    this._osc({ type: 'sine', f0: 1620, f1: 1480, dur: 0.11, gain: 0.11, attack: 0.001, when: 0.11 });
    this._osc({ type: 'sine', f0: 120, f1: 62, dur: 0.12, gain: 0.2, when: 0.01, filter: { type: 'lowpass', f0: 220 } });
  }

  playHurt(amount = 10) {
    if (!this._ok()) return;
    const a = clamp(num(amount, 10) / 25, 0.35, 1.5);
    this._osc({ type: 'sine', f0: 125, f1: 46, dur: 0.2, gain: 0.42 * a, attack: 0.002, wet: 0.15, filter: { type: 'lowpass', f0: 320 } });
    this._noise({ dur: 0.14, gain: 0.26 * a, type: 'lowpass', f0: 900, f1: 260, Q: 0.8, wet: 0.2 });
    this._noise({ dur: 0.05, gain: 0.1 * a, type: 'bandpass', f0: 2600, Q: 1.5, when: 0.01, wet: 0.1 });
    if (a > 0.7) this._osc({ type: 'sine', f0: 3900, f1: 3450, dur: 0.55, gain: 0.025 * a, attack: 0.02, when: 0.03 });
  }

  playArmorHit() {
    if (!this._ok()) return;
    this._noise({ dur: 0.06, gain: 0.18, type: 'bandpass', f0: 2700, Q: 2.4, wet: 0.12 });
    this._osc({ type: 'triangle', f0: 1750, f1: 1300, dur: 0.08, gain: 0.07, wet: 0.1 });
    this._osc({ type: 'sine', f0: 140, f1: 70, dur: 0.1, gain: 0.22, wet: 0.05 });
  }

  playMeleeSwing() {
    if (!this._ok()) return;
    this._noise({ dur: 0.2, gain: 0.18, type: 'bandpass', f0: 520, f1: 1900, Q: 1.1, attack: 0.05, decay: 'lin', wet: 0.08 });
  }

  playMeleeHit() {
    if (!this._ok()) return;
    this._osc({ type: 'sine', f0: 130, f1: 48, dur: 0.17, gain: 0.5, wet: 0.12, filter: { type: 'lowpass', f0: 300 } });
    this._noise({ dur: 0.12, gain: 0.36, type: 'lowpass', f0: 1300, f1: 300, Q: 0.9, wet: 0.15 });
    this._click(0.01, 0.1, 0, 'sfx', 2200, 0.08);
    this.playHit(false, false);
  }

  playGrenadePin() {
    if (!this._ok()) return;
    this._click(0, 0.09, 0, 'sfx', 4200, 0.05);
    this._osc({ type: 'triangle', f0: 2900, f1: 2500, dur: 0.08, gain: 0.035, when: 0.025 });
    this._click(0.12, 0.07, 0, 'sfx', 3600, 0.05);
  }

  playFlashbang(exploded = false) {
    if (!this._ok()) return;
    if (!exploded) {
      this._noise({ dur: 0.34, gain: 0.22, type: 'bandpass', f0: 420, f1: 1500, Q: 1.0, attack: 0.06, decay: 'lin', wet: 0.12 });
      this._click(0, 0.06, 0, 'sfx', 3000, 0.05);
      return;
    }
    this._noise({ dur: 0.5, gain: 0.92, type: 'lowpass', f0: 5200, f1: 280, Q: 0.8, wet: 0.75, attack: 0.001 });
    this._noise({ dur: 0.14, gain: 0.5, type: 'highpass', f0: 2400, wet: 0.4 });
    this._osc({ type: 'sine', f0: 96, f1: 28, dur: 0.5, gain: 0.95, wet: 0.2, filter: { type: 'lowpass', f0: 360 } });
    this._click(0.01, 0.18, 0, 'sfx', 2600, 0.1);
    this.playTinnitus(4.4);
  }

  playTinnitus(duration = 4.0) {
    if (!this._ok()) return;
    const ctx = this.ctx;
    try {
      if (this._tinnitus) {
        for (const n of this._tinnitus.nodes) { try { n.stop && n.stop(0); n.disconnect(); } catch (e) { /* ignore */ } }
        this._tinnitus = null;
      }
    } catch (e) { /* ignore */ }
    const now = ctx.currentTime;
    const d = Math.max(0.4, num(duration, 4.0));
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.085, now + 0.06);
    out.gain.setValueAtTime(0.085, now + d * 0.45);
    out.gain.exponentialRampToValueAtTime(0.0001, now + d);
    out.connect(this.buses.sfx);
    const nodes = [out];
    for (const [f, g] of [[4050, 0.65], [6280, 0.3], [2960, 0.18]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const gn = ctx.createGain(); gn.gain.value = g;
      o.connect(gn); gn.connect(out); o.start(now); o.stop(now + d + 0.05);
      nodes.push(o, gn);
    }
    const first = nodes[1];
    if (first && first.onended !== undefined) {
      first.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ignore */ } } if (this._tinnitus && this._tinnitus.out === out) this._tinnitus = null; };
    }
    this._tinnitus = { nodes, out };
  }

  // -------------------------------------------------------------------------
  // World / doors / pickups
  // -------------------------------------------------------------------------
  playDoor(kind = 'open', opts = {}) {
    if (!this._ok()) return;
    const sp = this._spatial(opts);
    const v = sp.vol, pan = sp.pan;
    if (kind === 'creak') {
      this._osc({ type: 'sawtooth', f0: 86, f1: 148, dur: 0.72, gain: 0.075, attack: 0.08, vol: v, pan, curve: 'lin', filter: { type: 'bandpass', f0: 760, f1: 1120, Q: 5.5 }, wet: 0.3 });
      this._osc({ type: 'sawtooth', f0: 160, f1: 122, dur: 0.55, gain: 0.035, attack: 0.06, vol: v, pan, when: 0.25, filter: { type: 'bandpass', f0: 1200, Q: 7 }, wet: 0.25 });
      this._noise({ dur: 0.5, gain: 0.04, type: 'bandpass', f0: 900, f1: 1400, Q: 4, vol: v, pan, attack: 0.1, wet: 0.25 });
    } else if (kind === 'close') {
      this._osc({ type: 'sine', f0: 86, f1: 48, dur: 0.18, gain: 0.5, vol: v, pan, wet: 0.2 });
      this._noise({ dur: 0.14, gain: 0.24, type: 'lowpass', f0: 900, f1: 240, Q: 0.8, vol: v, pan, wet: 0.25 });
      this._click(0.01, 0.1 * v, pan, 'sfx', 2300, 0.2);
    } else if (kind === 'breach') {
      this._osc({ type: 'sine', f0: 82, f1: 33, dur: 0.38, gain: 0.9, vol: v, pan, wet: 0.2, filter: { type: 'lowpass', f0: 280 } });
      this._noise({ dur: 0.36, gain: 0.62, type: 'lowpass', f0: 2200, f1: 260, Q: 0.8, vol: v, pan, wet: 0.5 });
      this._noise({ dur: 0.15, gain: 0.4, type: 'bandpass', f0: 1050, f1: 520, Q: 1.0, vol: v, pan, when: 0.01, wet: 0.4 });
      this._click(0.02, 0.16 * v, pan, 'sfx', 2000, 0.15);
      this._noise({ dur: 0.25, gain: 0.1, type: 'bandpass', f0: 1800, Q: 1.2, vol: v, pan, when: 0.18, wet: 0.2 });
    } else if (kind === 'locked') {
      this._click(0, 0.09, pan, 'sfx', 1500, 0.12);
      this._click(0.09, 0.075, pan, 'sfx', 1250, 0.12);
      this._osc({ type: 'sine', f0: 110, f1: 75, dur: 0.09, gain: 0.16, vol: v, pan, wet: 0.1 });
      this._osc({ type: 'triangle', f0: 620, f1: 480, dur: 0.05, gain: 0.03, vol: v, pan, when: 0.09 });
    } else if (kind === 'unlock') {
      this._click(0, 0.1, pan, 'sfx', 2500, 0.12);
      this._click(0.07, 0.09, pan, 'sfx', 1800, 0.15);
      this._osc({ type: 'triangle', f0: 380, f1: 240, dur: 0.09, gain: 0.04, vol: v, pan, when: 0.08 });
    } else if (kind === 'open') {
      this._click(0, 0.11, pan, 'sfx', 2100, 0.12);
      this._osc({ type: 'sine', f0: 120, f1: 70, dur: 0.1, gain: 0.16, vol: v, pan });
      this._osc({ type: 'sawtooth', f0: 78, f1: 126, dur: 0.55, gain: 0.05, attack: 0.09, vol: v, pan, when: 0.06, curve: 'lin', filter: { type: 'bandpass', f0: 720, f1: 980, Q: 5 }, wet: 0.3 });
    }
  }

  playGlass(opts = {}) {
    if (!this._ok()) return;
    const sp = this._spatial(opts);
    const v = sp.vol * 1, pan = sp.pan;
    this._noise({ dur: 0.26, gain: 0.28 * v, type: 'highpass', f0: 3400, Q: 0.6, wet: 0.35, pan, attack: 0.001 });
    this._noise({ dur: 0.12, gain: 0.24 * v, type: 'bandpass', f0: 2200, f1: 900, Q: 1.2, wet: 0.25, pan });
    for (let i = 0; i < 5; i++) {
      const f = 2400 + Math.random() * 3600;
      this._osc({ type: 'triangle', f0: f, f1: f * 0.82, dur: 0.045 + Math.random() * 0.1, gain: 0.05 * v, when: Math.random() * 0.22, pan, wet: 0.4 });
    }
    this.playCasings({ volume: 0.9 * v, pan });
  }

  playCasings(opts = {}) {
    if (!this._ok()) return;
    const sp = this._spatial(opts);
    const v = (sp.vol ?? 1) * 0.55;
    const pan = typeof opts.pan === 'number' ? opts.pan : sp.pan;
    const n = 2 + Math.floor(Math.random() * 3);
    let t = 0;
    for (let i = 0; i < n; i++) {
      const f = 3600 + Math.random() * 1800;
      this._noise({ when: t, dur: 0.022, gain: (0.08 - i * 0.012) * v, type: 'bandpass', f0: f, Q: 3, pan, wet: 0.12 });
      this._osc({ when: t, type: 'sine', f0: f * 0.9, dur: 0.035, gain: (0.025 - i * 0.004) * v, pan, wet: 0.15 });
      t += 0.06 + Math.random() * 0.09;
    }
  }

  playPickup(kind = 'ammo') {
    if (!this._ok()) return;
    if (kind === 'med') {
      this._noise({ dur: 0.12, gain: 0.11, type: 'bandpass', f0: 1400, f1: 2200, Q: 1.6, attack: 0.03, wet: 0.04 });
      this._osc({ type: 'sine', f0: 520, dur: 0.1, gain: 0.1, when: 0.03 });
      this._osc({ type: 'sine', f0: 680, dur: 0.16, gain: 0.1, when: 0.12 });
    } else if (kind === 'flash') {
      this._click(0, 0.09, 0, 'sfx', 3500, 0.06);
      this._osc({ type: 'triangle', f0: 2350, f1: 2050, dur: 0.11, gain: 0.045, when: 0.015, wet: 0.08 });
      this._osc({ type: 'sine', f0: 140, f1: 90, dur: 0.07, gain: 0.12, when: 0.02 });
    } else {
      this._noise({ dur: 0.09, gain: 0.12, type: 'bandpass', f0: 1500, Q: 1.4, wet: 0.06 });
      this._osc({ type: 'sine', f0: 165, f1: 95, dur: 0.08, gain: 0.16, when: 0.01 });
      this._click(0.07, 0.075, 0, 'sfx', 2800, 0.04);
      this._osc({ type: 'sine', f0: 620, dur: 0.07, gain: 0.04, when: 0.11 });
    }
  }

  // -------------------------------------------------------------------------
  // Radio
  // -------------------------------------------------------------------------
  _radioStatic(dur = 0.09, gain = 0.11, when = 0) {
    this._noise({ dur, gain, type: 'bandpass', f0: 1900, Q: 1.2, bus: 'radio', when, wet: 0, attack: 0.004 });
    this._noise({ dur: dur * 0.6, gain: gain * 0.5, type: 'highpass', f0: 3800, bus: 'radio', when, wet: 0 });
  }

  playRadio(squelch = true) {
    if (!this._ok()) return;
    if (squelch) this._radioStatic(0.07, 0.11, 0);
    this._osc({ type: 'sine', f0: 1240, f1: 1620, dur: 0.06, gain: 0.07, bus: 'radio', when: 0.1, curve: 'lin' });
    this._osc({ type: 'sine', f0: 1620, f1: 1400, dur: 0.05, gain: 0.055, bus: 'radio', when: 0.165, curve: 'lin' });
    this._radioStatic(0.05, 0.06, 0.23);
  }

  playRadioOpen() {
    if (!this._ok()) return;
    this._radioStatic(0.06, 0.1, 0);
    this._osc({ type: 'sine', f0: 980, dur: 0.055, gain: 0.07, bus: 'radio', when: 0.07 });
    this._osc({ type: 'sine', f0: 1480, dur: 0.075, gain: 0.07, bus: 'radio', when: 0.125 });
    this._radioStatic(0.04, 0.045, 0.21);
  }

  playRadioClose() {
    if (!this._ok()) return;
    this._radioStatic(0.04, 0.06, 0);
    this._osc({ type: 'sine', f0: 1480, dur: 0.055, gain: 0.065, bus: 'radio', when: 0.03 });
    this._osc({ type: 'sine', f0: 900, dur: 0.08, gain: 0.065, bus: 'radio', when: 0.085 });
    this._radioStatic(0.1, 0.1, 0.16);
  }

  // -------------------------------------------------------------------------
  // UI
  // -------------------------------------------------------------------------
  playUi(kind = 'click') {
    if (!this._ok()) return;
    const b = 'sfx';
    switch (kind) {
      case 'hover':
        this._osc({ type: 'triangle', f0: 1300, f1: 1380, dur: 0.022, gain: 0.028, attack: 0.001, bus: b });
        break;
      case 'back':
        this._osc({ type: 'triangle', f0: 760, f1: 480, dur: 0.09, gain: 0.07, bus: b });
        this._click(0, 0.035, 0, b, 1900, 0);
        break;
      case 'confirm':
        this._osc({ type: 'triangle', f0: 660, dur: 0.07, gain: 0.085, bus: b });
        this._osc({ type: 'triangle', f0: 990, dur: 0.13, gain: 0.085, when: 0.065, bus: b });
        this._click(0, 0.04, 0, b, 3000, 0);
        break;
      case 'error':
        this._osc({ type: 'square', f0: 180, dur: 0.1, gain: 0.06, bus: b, filter: { type: 'lowpass', f0: 800 } });
        this._osc({ type: 'square', f0: 150, dur: 0.14, gain: 0.06, when: 0.12, bus: b, filter: { type: 'lowpass', f0: 700 } });
        break;
      case 'toggle':
        this._osc({ type: 'triangle', f0: 900, f1: 1200, dur: 0.035, gain: 0.05, attack: 0.001, bus: b });
        this._click(0, 0.04, 0, b, 2600, 0);
        break;
      case 'start':
        this._osc({ type: 'sine', f0: 62, f1: 38, dur: 0.8, gain: 0.3, attack: 0.02, bus: b, wet: 0.25 });
        this._noise({ dur: 0.6, gain: 0.08, type: 'bandpass', f0: 700, f1: 2600, Q: 0.9, attack: 0.2, decay: 'lin', bus: b, wet: 0.2 });
        this._osc({ type: 'triangle', f0: 440, dur: 0.3, gain: 0.06, when: 0.12, bus: b });
        this._osc({ type: 'triangle', f0: 660, dur: 0.4, gain: 0.055, when: 0.2, bus: b });
        this._click(0.02, 0.07, 0, b, 2200, 0.05);
        break;
      case 'click':
      default:
        this._click(0, 0.075, 0, b, 2300, 0.02);
        this._osc({ type: 'triangle', f0: 860, f1: 720, dur: 0.04, gain: 0.05, attack: 0.001, bus: b });
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Stingers / horror / events
  // -------------------------------------------------------------------------
  _thunder(v = 0.7, pan = 0) {
    if (!this._ok()) return;
    this._noise({ dur: 3.8, gain: 0.52 * v, type: 'lowpass', f0: 150, f1: 65, Q: 0.5, attack: 0.3, brown: true, bus: 'amb', wet: 0.55, pan });
    this._noise({ when: 0.15, dur: 1.3, gain: 0.14 * v, type: 'bandpass', f0: 430, f1: 180, Q: 0.7, attack: 0.08, bus: 'amb', wet: 0.6, pan });
    this._osc({ type: 'sine', f0: 44, f1: 27, dur: 2.3, gain: 0.3 * v, attack: 0.25, bus: 'amb', wet: 0.3, pan });
  }

  playStinger(kind = 'horror') {
    if (!this._ok()) return;
    switch (kind) {
      case 'victory': {
        // Rising major arpeggio instead of the default horror drone.
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this._osc({ when: i * 0.13, type: 'triangle', f0: f, f1: f, dur: 0.36, gain: 0.14, attack: 0.01, wet: 0.3 });
        });
        break;
      }
      case 'whisper': {
        // Syllable-like filtered noise bursts sweeping stereo.
        const count = 6;
        let t = 0;
        for (let i = 0; i < count; i++) {
          const f = 800 + Math.random() * 1900;
          const p = (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.5);
          this._noise({ when: t, dur: 0.13 + Math.random() * 0.16, gain: 0.1 + Math.random() * 0.05, type: 'bandpass', f0: f, f1: f * (0.6 + Math.random() * 0.8), Q: 4.5, attack: 0.035, pan: p, bus: 'voice', wet: 0.55 });
          t += 0.16 + Math.random() * 0.15;
        }
        this._noise({ dur: 1.5, gain: 0.03, type: 'bandpass', f0: 2400, Q: 2.5, attack: 0.4, decay: 'lin', pan: 0.4, bus: 'voice', wet: 0.6 });
        break;
      }
      case 'powerdown': {
        this._osc({ type: 'sawtooth', f0: 230, f1: 32, dur: 1.65, gain: 0.22, attack: 0.02, curve: 'lin', filter: { type: 'lowpass', f0: 900, f1: 140, Q: 1.2 }, wet: 0.35 });
        this._osc({ type: 'sine', f0: 58, f1: 24, dur: 1.9, gain: 0.26, attack: 0.03, wet: 0.2 });
        for (let i = 0; i < 4; i++) this._noise({ when: 0.05 + i * 0.26 + Math.random() * 0.08, dur: 0.05, gain: 0.16, type: 'bandpass', f0: 2400, Q: 2, wet: 0.25 });
        break;
      }
      case 'boss': {
        this._osc({ type: 'sawtooth', f0: 46, f1: 31, dur: 1.8, gain: 0.42, attack: 0.16, filter: { type: 'lowpass', f0: 340, f1: 180, Q: 3.5 }, wet: 0.5, bus: 'voice' });
        this._osc({ type: 'sawtooth', f0: 72, f1: 49, dur: 1.7, gain: 0.2, attack: 0.18, detune: 9, filter: { type: 'lowpass', f0: 520, f1: 260, Q: 2.5 }, wet: 0.5, bus: 'voice' });
        this._osc({ type: 'sine', f0: 34, f1: 26, dur: 1.9, gain: 0.5, attack: 0.12, bus: 'voice', wet: 0.3 });
        this._noise({ dur: 1.1, gain: 0.32, type: 'bandpass', f0: 240, f1: 130, Q: 2.6, attack: 0.15, bus: 'voice', wet: 0.55 });
        this._noise({ dur: 0.5, gain: 0.12, type: 'bandpass', f0: 620, f1: 300, Q: 3, attack: 0.1, when: 0.3, bus: 'voice', wet: 0.4 });
        break;
      }
      case 'horror': {
        const base = [[55, 0.24, 'sawtooth'], [58.27, 0.2, 'sawtooth'], [82.41, 0.16, 'sawtooth'], [110.6, 0.11, 'triangle']];
        for (const [f, g, type] of base) {
          this._osc({ type, f0: f, f1: f * 1.04, dur: 2.3, gain: g, attack: 0.28, filter: { type: 'lowpass', f0: 260, f1: 620, Q: 1.2 }, wet: 0.65, bus: 'voice' });
        }
        this._osc({ type: 'sine', f0: 1850, f1: 1420, dur: 1.8, gain: 0.03, attack: 0.3, when: 0.1, wet: 0.7, bus: 'voice' });
        this._noise({ dur: 1.9, gain: 0.07, type: 'bandpass', f0: 1800, f1: 2600, Q: 4, attack: 0.5, bus: 'voice', wet: 0.6 });
        break;
      }
      case 'warning': {
        for (let i = 0; i < 2; i++) {
          this._osc({ type: 'square', f0: 880, dur: 0.16, gain: 0.06, when: i * 0.34, bus: 'radio', filter: { type: 'lowpass', f0: 2400 } });
          this._osc({ type: 'square', f0: 660, dur: 0.2, gain: 0.06, when: i * 0.34 + 0.17, bus: 'radio', filter: { type: 'lowpass', f0: 2000 } });
        }
        break;
      }
      case 'taunt': {
        for (let i = 0; i < 4; i++) {
          const f = 128 + Math.random() * 28;
          this._osc({ type: 'sawtooth', f0: f, f1: f * (0.82 + Math.random() * 0.3), dur: 0.11 + Math.random() * 0.07, gain: 0.13, when: i * 0.19, attack: 0.025, filter: { type: 'bandpass', f0: 520 + i * 180, Q: 3.5 }, bus: 'voice', wet: 0.3 });
        }
        this._noise({ dur: 0.7, gain: 0.05, type: 'bandpass', f0: 900, f1: 1400, Q: 2.8, attack: 0.05, bus: 'voice', wet: 0.35 });
        break;
      }
      case 'rainThunder':
        this._thunder(0.65 + Math.random() * 0.3, Math.random() * 1.1 - 0.55);
        break;
      case 'alarm': {
        for (let i = 0; i < 3; i++) {
          const t = i * 0.62;
          this._osc({ type: 'sawtooth', f0: 360, f1: 560, dur: 0.4, gain: 0.12, when: t, attack: 0.03, curve: 'lin', filter: { type: 'lowpass', f0: 1400, Q: 2 }, wet: 0.35 });
          this._osc({ type: 'sawtooth', f0: 180, f1: 280, dur: 0.4, gain: 0.08, when: t, attack: 0.03, curve: 'lin', filter: { type: 'lowpass', f0: 700 }, wet: 0.25 });
        }
        break;
      }
      case 'waveStart': {
        this._osc({ type: 'sine', f0: 50, f1: 104, dur: 1.3, gain: 0.3, attack: 0.2, wet: 0.3 });
        this._osc({ type: 'sawtooth', f0: 104, f1: 156, dur: 1.4, gain: 0.08, attack: 0.3, filter: { type: 'lowpass', f0: 520, f1: 1200 }, wet: 0.45 });
        this._noise({ dur: 1.2, gain: 0.1, type: 'bandpass', f0: 350, f1: 1900, Q: 1.1, attack: 0.5, decay: 'lin', wet: 0.3 });
        this._noise({ when: 0.95, dur: 0.26, gain: 0.17, type: 'bandpass', f0: 2700, Q: 3.5, wet: 0.5 });
        this._osc({ when: 0.95, type: 'triangle', f0: 780, f1: 620, dur: 0.45, gain: 0.06, wet: 0.4 });
        break;
      }
      case 'waveClear': {
        const notes = [392.0, 523.25, 659.25];
        notes.forEach((f, i) => this._osc({ type: 'triangle', f0: f, dur: 0.85, gain: 0.12, when: i * 0.13, attack: 0.02, wet: 0.35, bus: 'sfx' }));
        this._osc({ type: 'sine', f0: 196, dur: 1.4, gain: 0.09, attack: 0.1, wet: 0.3 });
        break;
      }
      case 'objective': {
        this._osc({ type: 'triangle', f0: 698, dur: 0.16, gain: 0.1, attack: 0.01, bus: 'sfx', wet: 0.2 });
        this._osc({ type: 'triangle', f0: 880, dur: 0.32, gain: 0.1, when: 0.13, attack: 0.01, bus: 'sfx', wet: 0.25 });
        this._osc({ type: 'sine', f0: 1760, dur: 0.3, gain: 0.03, when: 0.13, bus: 'sfx', wet: 0.2 });
        break;
      }
      case 'heartSkip': {
        this._osc({ type: 'sine', f0: 70, f1: 40, dur: 0.15, gain: 0.55, attack: 0.012, bus: 'heartbeat', filter: { type: 'lowpass', f0: 140 } });
        this._osc({ type: 'sine', f0: 62, f1: 36, dur: 0.13, gain: 0.38, when: 0.1, attack: 0.01, bus: 'heartbeat', filter: { type: 'lowpass', f0: 130 } });
        this._osc({ type: 'sine', f0: 60, f1: 34, dur: 0.15, gain: 0.5, when: 0.44, attack: 0.012, bus: 'heartbeat', filter: { type: 'lowpass', f0: 140 } });
        break;
      }
      case 'scare': {
        this._osc({ type: 'sine', f0: 96, f1: 26, dur: 0.55, gain: 0.78, attack: 0.004, wet: 0.3, bus: 'voice' });
        this._noise({ dur: 0.3, gain: 0.5, type: 'highpass', f0: 2400, f1: 900, Q: 0.6, wet: 0.55, bus: 'voice' });
        this._osc({ type: 'sawtooth', f0: 2700, f1: 780, dur: 0.38, gain: 0.16, attack: 0.002, filter: { type: 'bandpass', f0: 1900, f1: 700, Q: 2.2 }, wet: 0.55, bus: 'voice' });
        this._noise({ dur: 0.9, gain: 0.14, type: 'bandpass', f0: 1600, f1: 320, Q: 3.5, attack: 0.05, when: 0.1, wet: 0.5, bus: 'voice' });
        break;
      }
      default: {
        // unknown stinger kind: fall back to a short horror cue
        this._osc({ type: 'sawtooth', f0: 55, f1: 60, dur: 1.4, gain: 0.22, attack: 0.2, filter: { type: 'lowpass', f0: 320 }, wet: 0.55, bus: 'voice' });
        break;
      }
    }
  }
}

export default AudioEngine;
