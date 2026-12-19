// In-game HUD: bodycam stamp, compass, crosshair, vitals, weapon, radar, killfeed, radio, markers.
import { CITY_ROADS } from './world/citydata.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Player-facing wording for build validation reason codes.
const REASON_LABEL = { STAIRWELL: 'NEEDS OPEN SPACE', STAIRWAY: 'BLOCKED BY STAIRS', INVALID: 'INVALID SPOT', BLOCKED: 'BLOCKED', 'OUT OF BOUNDS': 'OUT OF BOUNDS', 'NO MATERIALS': 'NO MATERIALS' };

export class HUD {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    root.innerHTML = `
      <div id="hud" class="hud hud-fortnite bodycam-off">
        <div class="hud-brand" id="hud-brand">
          <span class="brand-mark">NW</span>
          <span class="brand-copy"><b>NIGHTWATCH</b><i>PRECINCT 13 · THIRD-PERSON</i></span>
          <span class="brand-pill">CLEAN VIEW</span>
        </div>
        <div class="bw bw-tl">
          <span class="rec-dot" id="bw-dot"></span><span class="rec-label">REC</span>
          <span class="bw-sep">|</span><span>AXON BWC 07</span>
          <span class="bw-sep">|</span><span id="bw-time">14:13:00</span>
          <span class="bw-sub" id="bw-sub">SRT-7 // CAM UNIT 07 // 1080P 30FPS</span>
        </div>
        <div class="bw bw-tr">
          <span id="bw-date">15 DEC 2026</span><span class="bw-sep">|</span><span id="bw-batt">BATT 98%</span>
          <span class="bw-sub" id="bw-gps">N 38.6142  W 090.2013</span>
        </div>
        <div class="hud-compass" id="compass">
          <div class="compass-window"><div class="compass-strip" id="compass-strip"></div><div class="compass-mark"></div></div>
          <div class="compass-deg" id="compass-deg">000°</div>
        </div>
        <div class="hud-objective hud-card" id="objective">
          <div class="obj-code" id="obj-code">OBJECTIVE</div>
          <div class="obj-title" id="obj-title">—</div>
          <div class="obj-sub" id="obj-sub">—</div>
          <div class="obj-next" id="obj-next"><span class="obj-next-tag">NEXT</span><span class="obj-next-text" id="obj-next-text">—</span></div>
          <div class="obj-steps" id="obj-steps"></div>
          <div class="obj-bar" id="obj-bar"><i id="obj-bar-fill"></i></div>
        </div>
        <div class="hud-score hud-card" id="score">
          <div class="score-side alpha"><span class="score-tag">ALPHA</span><b id="score-a">0</b></div>
          <div class="score-mid"><span id="score-timer">10:00</span><i id="score-target">FIRST TO 45</i></div>
          <div class="score-side bravo"><b id="score-b">0</b><span class="score-tag">BRAVO</span></div>
          <div class="score-bars"><i id="score-bar-a"></i><i id="score-bar-b"></i></div>
        </div>
        <div class="hud-killfeed" id="killfeed"></div>
        <div class="hud-markers" id="markers"></div>
        <div class="hud-dmgdirs" id="dmgdirs"></div>
        <div class="hud-crosshair" id="crosshair" aria-hidden="true">
          <i class="ch-line ch-outline ch-t"></i><i class="ch-line ch-outline ch-b"></i><i class="ch-line ch-outline ch-l"></i><i class="ch-line ch-outline ch-r"></i><i class="ch-dot ch-outline"></i>
        </div>
        <div class="hud-hitmarker" id="hitmarker"><i></i><i></i><i></i><i></i></div>
        <div class="hud-dmgnums" id="dmgnums"></div>
        <div class="hud-scope" id="scope">
          <div class="scope-vignette"></div>
          <div class="scope-line h"></div><div class="scope-line v"></div>
          <div class="scope-circle"></div>
          <div class="scope-ticks">— 2 — 4 — 6 — 8 —</div>
          <div class="scope-tag">RANGER .308 // 4× OPTIC</div>
        </div>
        <div class="hud-interact hud-card" id="interact">
          <div class="int-label" id="int-label">HOLD TO INTERACT</div>
          <div class="int-row"><span class="keycap" id="int-key">F</span><span class="int-hint" id="int-hint">HOLD TO INTERACT</span></div>
          <div class="int-bar"><i id="int-fill"></i></div>
        </div>
        <div class="hud-vitals hud-card">
          <div class="vit-row"><span class="vit-label">VITALS</span><span class="vit-bpm" id="vit-bpm">BPM 72</span></div>
          <div class="vit-hp"><i id="vit-hp-fill"></i></div>
          <div class="vit-stam"><i id="vit-stam-fill"></i></div>
          <div class="vit-nums"><span class="vit-hpnum" id="vit-hp">100</span><span class="vit-small">HP</span><span class="vit-armor" id="vit-armor">ARMOR 0</span><span class="vit-meds" id="vit-meds">MED 1 // FLASH 2</span></div>
        </div>
        <div class="hud-weapon hud-card">
          <div class="wpn-name" id="wpn-name">MK-9 CARBINE</div>
          <div class="wpn-row">
            <div class="wpn-ammo"><span id="wpn-mag">30</span><span class="wpn-slash">/</span><span id="wpn-reserve">180</span></div>
            <div class="wpn-meta"><span id="wpn-mode">AUTO</span><span id="wpn-slot">PRIMARY</span><span id="wpn-alt" class="hidden">P-9 SIDEARM</span></div>
          </div>
          <div class="wpn-reload" id="wpn-reload"><i id="wpn-reload-fill"></i></div>
          <div class="wpn-flags"><span id="flag-light" class="wflag">LIGHT</span><span id="flag-nv" class="wflag">NVG</span><span id="flag-nade" class="wflag">FLASH ×2</span><span id="flag-med" class="wflag">MEDKIT</span></div>
        </div>
        <div class="hud-vehicle hud-card" id="vehicle">
          <div class="veh-tag" id="veh-class">LIGHT ARMOR</div>
          <div class="veh-name" id="veh-name">M1025 HUMVEE</div>
          <div class="veh-row">
            <div class="veh-hp"><span>ARMOR</span><div class="veh-hpbar"><i id="veh-hp-fill"></i></div><b id="veh-hp-txt">380 / 380</b></div>
            <div class="veh-speed"><span>SPEED</span><b id="veh-speed">0</b><i>KM/H</i></div>
          </div>
          <div class="veh-gun"><span id="veh-gun">M2 .50 CAL</span><b id="veh-mag">160</b><i id="veh-state">READY</i></div>
          <div class="veh-reload" id="veh-reload"><i id="veh-reload-fill"></i></div>
        </div>
        <div class="hud-flags" id="flags"></div>
        <div class="hud-radar">
          <canvas id="radar" width="184" height="184"></canvas>
          <div class="radar-tag">CALDER CITY // TACTICAL FEED</div>
        </div>
        <div class="hud-radio hud-card" id="radio"><div class="radio-who" id="radio-who">DISPATCH</div><div class="radio-text" id="radio-text"></div></div>
        <div class="hud-banner hud-card" id="banner"><div class="banner-title" id="banner-title"></div><div class="banner-sub" id="banner-sub"></div></div>
        <div class="hud-toasts" id="toasts"></div>
        <div class="hud-dead hud-card" id="dead">
          <div class="dead-title" id="dead-title">OFFICER DOWN</div>
          <div class="dead-sub" id="dead-sub">EMERGENCY BEACON LOST</div>
          <div class="dead-bar"><i id="dead-fill"></i></div>
        </div>
        <div class="hud-hints" id="hints"></div>
        <div class="hud-build hud-card" id="buildpanel">
          <div class="bp-head"><b id="bp-title">BUILDING</b><span id="bp-sub"></span></div>
          <div class="bp-row bp-mats" id="bp-mats"></div>
          <div class="bp-row bp-pieces" id="bp-pieces"></div>
          <div class="bp-aim" id="bp-aim"></div>
          <div class="bp-hint" id="bp-hint"></div>
        </div>
        <div class="hud-fps" id="fps">60 FPS</div>
        <div class="hud-lock" id="lock-hint">CLICK TO CAPTURE MOUSE</div>
        <div class="hud-scoreboard" id="scoreboard"></div>
        <div class="hud-touch-pause-space"></div>
      </div>`;
    this.el = root.querySelector('#hud');
    this.refs = {};
    for (const el of this.el.querySelectorAll('[id]')) this.refs[el.id] = el;
    this.killfeed = []; this.radioQ = []; this.radioCur = null; this.radioT = 0;
    this.bannerT = 0; this.toasts = []; this.dmgNums = [];
    this.hitT = 0; this.radarT = 0; this.compW = 360; this.fpsT = 0;
    this._markers = []; this._buildCompass(); this._buildRadarBase();
    this._autoHide = 0;
    this.bodycamOn = false;
    this.el.classList.remove('active');
    if (this.game?.settings) this.applyBodycam(this.game.settings);
  }

  setActive(v) {
    this.el.classList.toggle('active', !!v);
    if (!v) { this.radioCur = null; this.refs.radio?.classList.remove('show'); }
  }

  _txt(el, t) { if (el && el._t !== t) { el._t = t; el.textContent = t; } }

  _buildCompass() {
    const strip = this.refs['compass-strip'];
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    let html = '';
    const pxPerDeg = 3;
    for (let d = 0; d <= 720; d += 5) {
      const x = d * pxPerDeg;
      const dd = d % 360;
      const major = dd % 45 === 0;
      const mid = dd % 15 === 0;
      const lab = names[dd];
      html += `<i class="ctick ${major ? 'major' : mid ? 'mid' : ''}" style="left:${x}px"></i>`;
      if (lab) html += `<span class="clabel ${lab.length === 1 ? 'card' : ''}" style="left:${x}px">${lab}</span>`;
      else if (mid) html += `<span class="cdeg" style="left:${x}px">${dd}</span>`;
    }
    strip.innerHTML = html;
    this.compPxPerDeg = pxPerDeg;
  }

  _buildRadarBase() {
    // 1 px per metre across the whole 1 km city; outer chunks overlay their loaded colliders live.
    const map = this.game.map, b = map.bounds;
    const S = 1, w = Math.ceil((b.maxX - b.minX) * S), h = Math.ceil((b.maxZ - b.minZ) * S);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    const rx = (x) => (x - b.minX) * S, rz = (z) => (z - b.minZ) * S;
    c.fillStyle = '#0b2742'; c.fillRect(0, 0, w, h);
    // Outer 64 m road grid (5 m wide roads on chunk boundaries).
    c.fillStyle = '#1d4f78';
    for (let g = 0; g <= 16; g++) {
      // City bounds start at -512, so the road grid must go through rx()/rz() like every other radar layer.
      const x = rx(g * 64), z = rz(g * 64);
      c.fillRect(x - 2.5, 0, 5, h); c.fillRect(0, z - 2.5, w, 5);
    }
    // Core road grid + block hint.
    for (let iz = 0; iz < 16; iz++) for (let ix = 0; ix < 16; ix++) {
      if (ix >= 6 && ix <= 9 && iz >= 6 && iz <= 9) continue;
      c.fillStyle = ((ix + iz) & 1) ? '#123a5c' : '#164468';
      c.fillRect(rx(ix * 64 + 4), rz(iz * 64 + 4), 56, 56);
    }
    c.fillStyle = '#1f5885';
    for (const r of Object.values(CITY_ROADS)) c.fillRect(rx(r.x1), rz(r.z1), (r.x2 - r.x1) * S, (r.z2 - r.z1) * S);
    // Core props, then tall cover, then walls (the outer city is drawn live from loaded chunks).
    for (const pass of [0, 1, 2]) {
      for (const col of map.colliders) {
        if (!col.active || col.__owner) continue;
        const tall = (col.maxY - col.minY) > 1.9;
        const cls = col.tag === 'wall' ? 2 : (tall ? 1 : 0);
        if (cls !== pass) continue;
        c.fillStyle = cls === 2 ? '#5a9bc9' : cls === 1 ? '#2d6694' : '#3f7fb0';
        c.fillRect(rx(col.minX), rz(col.minZ), Math.max(2, (col.maxX - col.minX) * S), Math.max(2, (col.maxZ - col.minZ) * S));
      }
    }
    this.radarBase = cv; this.radarScale = S; this.radarBounds = { minX: b.minX, minZ: b.minZ };
  }

  _drawRadar(state) {
    const cv = this.refs.radar; if (!cv) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, cx = W / 2, cy = H / 2;
    const p = this.game.player, b = this.radarBounds;
    const range = state.radar?.range || 32, S = this.radarScale, k = (W / 2 - 6) / (range * S);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 3, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(8,28,48,0.9)'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(p.yaw); ctx.scale(k, k);
    ctx.translate(-(p.x - b.minX) * S, -(p.z - b.minZ) * S);
    ctx.drawImage(this.radarBase, 0, 0);
    const wx = (x) => (x - b.minX) * S, wz = (z) => (z - b.minZ) * S;
    // Loaded outer-chunk colliders (buildings, containers, trees, nodes) drawn from the streamer.
    const cm = this.game.map.chunkManager;
    if (cm) {
      ctx.fillStyle = 'rgba(70,130,180,0.92)';
      for (const ch of cm.loaded.values()) {
        for (const col of ch.colliders) {
          if (!col.active || col.maxY - col.minY < 0.8) continue;
          ctx.fillRect(wx(col.minX), wz(col.minZ), Math.max(1.5, (col.maxX - col.minX) * S), Math.max(1.5, (col.maxZ - col.minZ) * S));
        }
      }
    }
    const dot = (x, z, r, fill, stroke) => {
      ctx.beginPath(); ctx.arc(wx(x), wz(z), r, 0, Math.PI * 2);
      ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2 / k; ctx.stroke(); }
    };
    if (state.radar) {
      for (const q of state.radar.pickups || []) dot(q.x, q.z, 1.5 / k, '#58e08a');
      // vehicles: amber squares
      for (const v of state.radar.vehicles || []) {
        if (v.current) continue;
        const vx = wx(v.x), vz = wz(v.z), vs = 3.2 / k;
        ctx.fillStyle = 'rgba(242,183,5,0.9)'; ctx.strokeStyle = 'rgba(5,9,12,0.9)'; ctx.lineWidth = 1 / k;
        ctx.fillRect(vx - vs, vz - vs, vs * 2, vs * 2); ctx.strokeRect(vx - vs, vz - vs, vs * 2, vs * 2);
      }
      // capture flags: diamonds colored by owner, ring for capture progress
      for (const f of state.radar.flags || []) {
        const fx = wx(f.x), fz = wz(f.z), col = f.owner === 'alpha' ? '#43c8ff' : f.owner === 'bravo' ? '#ff5a4f' : '#f2b705';
        ctx.save(); ctx.translate(fx, fz);
        const sz = 4.0 / k;
        if (f.playerInside) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6 / k; ctx.strokeRect(-sz * 1.7, -sz * 1.7, sz * 3.4, sz * 3.4); }
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = col; ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
        ctx.strokeStyle = f.contested ? '#ffffff' : 'rgba(5,9,12,0.9)'; ctx.lineWidth = (f.contested ? 1.6 : 1) / k;
        ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
        ctx.rotate(-Math.PI / 4);
        if (f.progress > 0.02 && f.capturingTeam) {
          ctx.strokeStyle = f.capturingTeam === 'alpha' ? '#43c8ff' : '#ff5a4f'; ctx.lineWidth = 1.8 / k;
          ctx.beginPath(); ctx.arc(0, 0, sz * 2.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, f.progress)); ctx.stroke();
        }
        ctx.restore();
      }
      for (const a of state.radar.allies || []) dot(a.x, a.z, 2.2 / k, '#43c8ff', '#06141c');
      for (const e of state.radar.enemies || []) dot(e.x, e.z, 2.4 / k, e.boss ? '#ff7a2a' : '#ff3b30', '#1a0605');
      if (state.radar.objective && !(state.radar.flags && state.radar.flags.length)) {
        const o = state.radar.objective, ox = wx(o.x), oz = wz(o.z);
        ctx.save(); ctx.translate(ox, oz); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#ffcc33';
        const sz = 3.2 / k; ctx.fillRect(-sz, -sz, sz * 2, sz * 2); ctx.restore();
      }
    }
    ctx.restore();
    // sweep rings
    ctx.strokeStyle = 'rgba(140,210,255,0.22)'; ctx.lineWidth = 1;
    for (const rr of [0.33, 0.66]) { ctx.beginPath(); ctx.arc(cx, cy, (W / 2 - 4) * rr, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - 34, cy - 52); ctx.moveTo(cx, cy); ctx.lineTo(cx + 34, cy - 52);
    ctx.strokeStyle = 'rgba(120,190,230,0.12)'; ctx.stroke();
    // player arrow (always pointing up)
    ctx.save(); ctx.translate(cx, cy);
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#0b2742'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 7.5); ctx.lineTo(0, 4); ctx.lineTo(-7, 7.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();
    // border
    ctx.strokeStyle = 'rgba(120,220,255,0.75)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 3, 0, Math.PI * 2); ctx.stroke();
  }

  applyBodycam(settings) {
    const b = settings?.bodycam || {};
    const on = b.enabled === true;
    this.bodycamOn = on;
    this.el.classList.toggle('bodycam-off', !on);
    this.el.classList.toggle('bodycam-on', on);
    if (this.refs['hud-brand']) this.refs['hud-brand'].style.display = on ? 'none' : '';
    const op = clamp(b.overlayOpacity ?? 0.92, 0.25, 1);
    this.el.style.setProperty('--bw-op', op.toFixed(2));
    // The bodycam stamp is optional. When it is off, hide every .bw element
    // inline as well as by class so no stamp can appear without the CSS theme.
    for (const el of this.el.querySelectorAll('.bw')) el.style.display = on ? '' : 'none';
    if (!on) {
      if (this.refs['bw-dot']) { this.refs['bw-dot'].classList.remove('flick'); this.refs['bw-dot'].style.animation = ''; }
      this.el.classList.remove('hide-bw');
      return;
    }
    if (this.refs['bw-date']) this.refs['bw-date'].style.display = b.timestamp ? '' : 'none';
    if (this.refs['bw-time']) this.refs['bw-time'].style.display = b.showTimecode ? '' : 'none';
    if (this.refs['bw-batt']) this.refs['bw-batt'].style.display = b.battery ? '' : 'none';
    if (this.refs['bw-dot']) this.refs['bw-dot'].style.animation = b.recBlink ? '' : 'none';
    this.el.classList.toggle('hide-bw', op <= 0.3);
  }

  reset() {
    this.killfeed = []; this.radioQ = []; this.radioCur = null; this.radioT = 0;
    this.bannerT = 0; this.toasts = []; this.dmgNums = []; this.hitT = 0;
    this.refs.killfeed.innerHTML = ''; this.refs.toasts.innerHTML = ''; this.refs.dmgnums.innerHTML = '';
    this.refs.radio.classList.remove('show'); this.refs.banner.classList.remove('show');
    this.el.classList.remove('banner-up');
    this.refs['scoreboard'].classList.remove('show');
    this.refs['scoreboard']._h = '';
    this.refs['scoreboard'].innerHTML = '';
    this.refs.dead.classList.remove('show');
    this._hintCache = ''; this._bpMatsKey = ''; this._bpPiecesKey = ''; this._bpAimKey = ''; this._bpHintKey2 = '';
    if (this.refs.hints) { this.refs.hints.innerHTML = ''; this.refs.hints.classList.remove('show'); }
    this.refs.toasts.innerHTML = '';
    const fl = this.refs.flags; if (fl) { fl.classList.remove('show'); fl._h = ''; fl.innerHTML = ''; }
    this.el.classList.remove('assault');
    const vp = this.refs.vehicle; if (vp) vp.classList.remove('show');
    this.el.classList.remove('driving', 'build-up', 'building', 'harvesting', 'touch');
    const bp = this.refs.buildpanel; if (bp) bp.classList.remove('show');
  }

  // ---- transient messages ----
  killfeedAdd(html) {
    this.killfeed.push({ html, t: this.game.time });
    if (this.killfeed.length > 6) this.killfeed.shift();
    this._kfCount = this.killfeed.length;
    this.refs.killfeed.innerHTML = this.killfeed.map((k) => `<div class="kf-item">${k.html}</div>`).join('');
  }
  banner(title, sub = '', dur = 3.2) {
    this.refs['banner-title'].textContent = title;
    this.refs['banner-sub'].textContent = sub;
    this.refs.banner.classList.remove('show');
    void this.refs.banner.offsetWidth;
    this.refs.banner.classList.add('show');
    this.el.classList.add('banner-up');
    this.bannerT = dur;
  }
  radio(who, text) { this.radioQ.push({ who, text, dur: 4.6 }); }
  toast(text, kind = '') {
    this.toasts.push({ text, kind, t: 2.4 });
    if (this.toasts.length > 3) this.toasts.shift();
    this.refs.toasts.innerHTML = this.toasts.map((t) => `<div class="toast ${t.kind}">${t.text}</div>`).join('');
  }
  clearTransient() {
    this.bannerT = 0;
    this.toasts = [];
    this.refs.banner?.classList.remove('show');
    this.el.classList.remove('banner-up');
    if (this.refs.toasts) this.refs.toasts.innerHTML = '';
  }
  hitMarker(headshot, kill) {
    this.hitT = kill ? 0.24 : 0.14;
    const el = this.refs.hitmarker;
    el.classList.remove('show', 'head', 'kill');
    void el.offsetWidth;
    el.classList.add('show'); if (headshot) el.classList.add('head'); if (kill) el.classList.add('kill');
  }
  damageNumber(amount, headshot, kill) {
    const el = document.createElement('div');
    el.className = `dmgnum ${kill ? 'kill' : ''} ${headshot ? 'head' : ''}`;
    el.textContent = `${headshot ? 'HEAD ' : ''}${Math.round(amount)}${kill ? '  KILL' : ''}`;
    el.style.left = `${50 + (Math.random() * 12 - 6)}%`;
    el.style.top = `${46 + (Math.random() * 8 - 4)}%`;
    this.refs.dmgnums.appendChild(el);
    this.dmgNums.push({ el, t: 0.75 });
    if (this.dmgNums.length > 6) { const old = this.dmgNums.shift(); old.el.remove(); }
  }

  // ---- per-frame update ----
  update(dt, s) {
    if (!this.el.classList.contains('active')) return;
    const R = this.refs, g = this.game, p = g.player;
    const t = g.time;

    // bodycam stamp (only when the optional bodycam filter is enabled)
    if (this.bodycamOn) {
      const baseSec = 14 * 3600 + 13 * 60 + Math.floor(t);
      const hh = String(Math.floor(baseSec / 3600) % 24).padStart(2, '0'), mm = String(Math.floor(baseSec / 60) % 60).padStart(2, '0'), ss = String(baseSec % 60).padStart(2, '0');
      const ff = String(Math.floor((t * 30) % 30)).padStart(2, '0');
      this._txt(R['bw-time'], `${hh}:${mm}:${ss}:${ff}`);
      const batt = Math.max(4, 98 - Math.floor((g.time * 60) / 900));
      this._txt(R['bw-batt'], `BATT ${batt}%`);
      R['bw-dot'].classList.toggle('flick', (g.settings.bodycam.recBlink && Math.floor(t * 1.6) % 2 === 1));
    }

    // compass
    const heading = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const cw = R.compass?.clientWidth || 360;
    R['compass-strip'].style.transform = `translateX(${Math.round(cw / 2 - 360 * this.compPxPerDeg - heading * this.compPxPerDeg - 12)}px)`;
    this._txt(R['compass-deg'], `${String(Math.round(heading) % 360).padStart(3, '0')}°`);

    // crosshair
    const ch = R.crosshair;
    R.crosshair.style.setProperty('--gap', `${(s.crosshairGap || 6).toFixed(1)}px`);
    R.crosshair.classList.toggle('hide', !!s.crosshairHide);
    R.crosshair.classList.toggle('dot-only', s.crosshairStyle === 'dot');
    R.crosshair.classList.toggle('ads', p.adsBlend > 0.5);
    R.scope.classList.toggle('show', (s.scope || 0) > 0.55);
    R.crosshair.classList.toggle('reload', p.reloading);
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) R.hitmarker.classList.remove('show', 'head', 'kill'); }
    // damage numbers
    for (let i = this.dmgNums.length - 1; i >= 0; i--) {
      const d = this.dmgNums[i]; d.t -= dt;
      d.el.style.transform = `translate(-50%,-50%) translateY(${(-(0.75 - d.t) * 46).toFixed(1)}px)`;
      d.el.style.opacity = String(clamp(d.t / 0.35, 0, 1));
      if (d.t <= 0) { d.el.remove(); this.dmgNums.splice(i, 1); }
    }

    // markers
    const markers = s.markers || [];
    while (this._markers.length < markers.length) {
      const el = document.createElement('div'); el.className = 'marker';
      el.innerHTML = `<div class="marker-icon"></div><div class="marker-label"></div><div class="marker-dist"></div>`;
      R.markers.appendChild(el);
      this._markers.push(el);
    }
    for (let i = 0; i < this._markers.length; i++) {
      const el = this._markers[i], m = markers[i];
      if (!m || !m.visible) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.className = `marker ${m.kind || 'objective'}${m.edge ? ' edge' : ''}`;
      el.style.transform = `translate(${m.sx.toFixed(1)}px, ${m.sy.toFixed(1)}px) translate(-50%, -50%)`;
      el.style.setProperty('--rot', `${(m.angle || 0).toFixed(3)}rad`);
      el.style.setProperty('--mk-delay', `${(-(i * 0.35) % 1.2).toFixed(2)}s`);
      const lab = el.children[1], dist = el.children[2];
      if (lab._t !== m.label) { lab._t = m.label; lab.textContent = m.label; }
      const dtxt = m.distance !== undefined ? `${Math.round(m.distance)}m` : '';
      if (dist._t !== dtxt) { dist._t = dtxt; dist.textContent = dtxt; }
      el.style.opacity = String(m.alpha ?? 1);
    }

    // damage direction
    if (p.hitDirT > 0 && p.hitDir !== undefined && p.hitDir !== null) {
      let deg = -(p.hitDir - p.yaw) * 180 / Math.PI;
      R.dmgdirs.innerHTML = `<div class="dmgdir" style="transform: translate(-50%,-50%) rotate(${deg.toFixed(0)}deg)"><i></i></div>`;
      R.dmgdirs.style.opacity = String(clamp(p.hitDirT / 0.6, 0, 1));
    } else if (R.dmgdirs.innerHTML) R.dmgdirs.innerHTML = '';

    // interact prompt (hold-style objectives vs press-style vehicle boarding)
    const inter = s.interact;
    if (inter && inter.near && !g.vehicles?.current) {
      R.interact.classList.add('show');
      R.interact.classList.toggle('press', !!inter.press);
      const lbl = inter.label || 'INTERACT';
      this._txt(R['int-label'], lbl);
      this._txt(R['int-key'], s.touchMode ? 'USE' : (s.interactKey || 'F'));
      if (!!inter.press) this._txt(R['int-hint'], s.touchMode ? 'TAP USE' : 'PRESS');
      else this._txt(R['int-hint'], s.touchMode ? 'HOLD USE' : 'HOLD TO ' + lbl.toUpperCase());
      R['int-fill'].style.width = inter.press ? '0%' : `${Math.round((inter.progress || 0) * 100)}%`;
    } else R.interact.classList.remove('show');

    // vitals
    const hpPct = clamp(p.health / p.maxHealth, 0, 1);
    R['vit-hp-fill'].style.width = `${Math.round(hpPct * 100)}%`;
    R['vit-hp-fill'].style.background = hpPct > 0.55 ? 'linear-gradient(90deg,#44d8a4,#9af0c8)' : hpPct > 0.3 ? 'linear-gradient(90deg,#f2b705,#ffd75a)' : 'linear-gradient(90deg,#ff3b30,#ff7a6a)';
    R['vit-stam-fill'].style.width = `${Math.round(p.stamina)}%`;
    R['vit-stam-fill'].classList.toggle('exhausted', p.exhausted);
    this._txt(R['vit-hp'], String(Math.ceil(p.health)));
    this._txt(R['vit-armor'], `ARMOR ${Math.ceil(p.armor)}`);
    R['vit-armor'].classList.toggle('has', p.armor > 0.5);
    R['vit-hp'].classList.toggle('low', p.health < 35);
    this._txt(R['vit-meds'], `MED ${p.medkits} // FLASH ${p.flashbangs}`);
    const bpm = Math.round(clamp(62 + (1 - hpPct) * 68 + (p.sprinting ? 14 : 0) + (g.time - p.lastHurtTime < 3 ? 12 : 0), 58, 168));
    this._txt(R['vit-bpm'], `BPM ${bpm}`);

    // weapon
    const def = p.def, slot = p.slot;
    this._txt(R['wpn-name'], def.name);
    this._txt(R['wpn-mag'], String(slot.mag).padStart(2, '0'));
    this._txt(R['wpn-reserve'], String(slot.reserve));
    this._txt(R['wpn-mode'], def.auto ? 'AUTO' : 'SEMI');
    this._txt(R['wpn-slot'], p.current === 'primary' ? 'PRIMARY' : 'SIDEARM');
    this._txt(R['wpn-alt'], p.current === 'primary' ? 'P-9 SIDEARM [2]' : `${WEAPON_LABEL(p.primaryId)} [1]`);
    R['wpn-alt'].classList.remove('hidden');
    R['wpn-mag'].classList.toggle('low', slot.mag <= Math.max(2, Math.ceil(def.mag * 0.2)));
    R['wpn-reload'].style.opacity = p.reloading ? '1' : '0';
    if (p.reloading) R['wpn-reload-fill'].style.width = `${clamp(1 - p.reloadT / p.reloadDur, 0, 1) * 100}%`;
    R['flag-light'].classList.toggle('on', p.lightOn);
    R['flag-nv'].classList.toggle('on', p.nvOn);
    this._txt(R['flag-nade'], `FLASH ×${p.flashbangs}`);
    R['flag-med'].classList.toggle('on', p.medkits > 0);

    // vehicle panel (replaces the weapon block while driving)
    const veh = g.vehicles?.getHudState?.() || null;
    R.vehicle.classList.toggle('show', !!veh);
    this.el.classList.toggle('driving', !!veh);
    this.el.classList.toggle('touch', !!s.touchMode);
    if (veh) {
      this._txt(R['veh-class'], veh.className); this._txt(R['veh-name'], veh.name);
      R['veh-hp-fill'].style.width = `${Math.round(veh.hpPct * 100)}%`;
      R['veh-hp-fill'].classList.toggle('low', veh.lowArmor);
      this._txt(R['veh-hp-txt'], `${veh.hp} / ${veh.maxHp}`);
      this._txt(R['veh-speed'], String(veh.speed));
      this._txt(R['veh-gun'], veh.gunName);
      this._txt(R['veh-mag'], String(veh.mag).padStart(2, '0'));
      R['veh-mag'].classList.toggle('low', veh.mag <= Math.floor(veh.magSize * 0.2));
      this._txt(R['veh-state'], veh.reloading ? 'RELOADING' : (veh.reversing ? 'REVERSE' : vecState(veh)));
      R['veh-reload'].style.opacity = veh.reloading ? '1' : '0';
      R['veh-reload-fill'].style.width = veh.reloading ? `${Math.round(veh.reloadPct * 100)}%` : '0%';
    }

    // hints
    const hintText = s.hints === undefined ? this._hintCache : s.hints;
    if (hintText !== undefined && hintText !== this._hintCache) {
      this._hintCache = hintText; R.hints.innerHTML = hintText || '';
      R.hints.classList.toggle('show', !!hintText);
    } else if (s.hints === undefined) R.hints.classList.remove('show');

    // FPS / lock hint
    if (s.fpsText) { R.fps.style.display = 'block'; this._txt(R.fps, s.fpsText); } else R.fps.style.display = 'none';
    R['lock-hint'].classList.toggle('show', !!s.lockHint);
    if (s.lockHint) this._txt(R['lock-hint'], s.lockHintText || 'CLICK TO CAPTURE MOUSE');
    R['scoreboard'].classList.toggle('show', !!s.showScoreboard);
    if (s.showScoreboard && s.scoreboardHtml) { if (R['scoreboard']._h !== s.scoreboardHtml) { R['scoreboard']._h = s.scoreboardHtml; R['scoreboard'].innerHTML = s.scoreboardHtml; } }

    // dead overlay
    if (s.dead) {
      R.dead.classList.add('show');
      this._txt(R['dead-title'], s.dead.title || 'OFFICER DOWN');
      this._txt(R['dead-sub'], s.dead.sub || '');
      R['dead-fill'].style.width = `${Math.round(clamp(s.dead.progress ?? 0, 0, 1) * 100)}%`;
    } else R.dead.classList.remove('show');

    // timers
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) { R.banner.classList.remove('show'); this.el.classList.remove('banner-up'); } }
    for (let i = this.killfeed.length - 1; i >= 0; i--) if (t - this.killfeed[i].t > 5.5) this.killfeed.splice(i, 1);
    if (this.killfeed.length !== this._kfCount) { this._kfCount = this.killfeed.length; R.killfeed.innerHTML = this.killfeed.map((k) => `<div class="kf-item">${k.html}</div>`).join(''); }
    if (this.toasts.length) {
      let changed = false;
      for (let i = this.toasts.length - 1; i >= 0; i--) { this.toasts[i].t -= dt; if (this.toasts[i].t <= 0) { this.toasts.splice(i, 1); changed = true; } }
      if (changed) R.toasts.innerHTML = this.toasts.map((tt) => `<div class="toast ${tt.kind}">${tt.text}</div>`).join('');
    }
    // radio
    if (!this.radioCur && this.radioQ.length > 0) {
      this.radioCur = this.radioQ.shift(); this.radioT = this.radioCur.dur || 4.6;
      R['radio-who'].textContent = this.radioCur.who;
      R['radio-text'].textContent = this.radioCur.text;
      R.radio.classList.add('show');
      g.audio?.playRadioOpen?.();
    } else if (this.radioCur) {
      this.radioT -= dt;
      if (this.radioT <= 0) { R.radio.classList.remove('show'); this.radioCur = null; g.audio?.playRadioClose?.(); }
    }

    // Fortnite-style build / harvesting panel
    this._updateBuild(s.build);

    // radar throttled
    this.radarT -= dt;
    if (this.radarT <= 0) { this.radarT = 0.09; this._drawRadar(s); }
  }

  _updateBuild(b) {
    const el = this.refs.buildpanel; if (!el) return;
    const show = !!b;
    el.classList.toggle('show', show);
    if (!show) return;
    const R = this.refs, touch = this.game.input?.device === 'touch';
    const editing = !!(b && b.editing);
    const mode = editing ? 'edit' : b.active ? 'build' : b.harvesting ? 'harvest' : 'idle';
    el.classList.toggle('active', !!b.active); el.classList.toggle('harvest', !!b.harvesting); el.classList.toggle('idle', mode === 'idle'); el.classList.toggle('editing', editing);
    el.classList.toggle('invalid', mode === 'build' && !b.valid);
    this.el.classList.toggle('build-up', !!(b.active || b.harvesting));
    this.el.classList.toggle('building', !!(b.active || editing));
    this.el.classList.toggle('harvesting', !!b.harvesting);
    const keys = b.keys || {};
    const isPad = b.device === 'controller';
    const title = mode === 'edit' ? 'EDIT WALL' : mode === 'build' ? `BUILD MODE · ${b.pieceName}` : mode === 'harvest' ? 'HARVESTING TOOL' : 'BUILD & HARVEST';
    this._txt(R['bp-title'], title);
    const sub = mode === 'edit'
      ? `${b.editRemoved || 0} / ${b.editTotal || 9} TILES REMOVED · ${keys.confirm || keys.edit || 'G'} CONFIRM`
      : mode === 'build' ? `${b.materialName} · ROT ${(b.rotation || 0) * 90}°${b.active && !b.valid && b.reason ? ' · ' + (REASON_LABEL[b.reason] || b.reason) : ''}`
      : mode === 'harvest' ? `${b.counts.wood} WOOD · ${b.counts.brick} BRICK · ${b.counts.metal} METAL`
      : (touch ? 'BUILD / PICK BUTTONS' : isPad ? `${keys.mode || 'B'} BUILD · HOLD ${keys.mode || 'B'} EDIT` : `${keys.mode || 'Q'} BUILD · ${keys.harvest || 'B'} PICKAXE`);
    this._txt(R['bp-sub'], sub);
    const matsKey = b.materials.map((m, i) => `${m.id}${m.count}${mode === 'build' && i === b.material ? '*' : ''}`).join('|');
    if (this._bpMatsKey !== matsKey) {
      this._bpMatsKey = matsKey;
      R['bp-mats'].innerHTML = b.materials.map((m, i) => `<span class="bp-mat m-${m.id} ${mode === 'build' && i === b.material ? 'sel' : ''}"><i class="bp-swatch"></i>${m.name}<b>${m.count}</b></span>`).join('');
    }
    el.classList.toggle('show-pieces', mode === 'build');
    if (mode === 'build') {
      const pk = `${b.pieceType}|${keys.wall}${keys.floor}${keys.stairs}${keys.roof}`;
      if (this._bpPiecesKey !== pk) {
        this._bpPiecesKey = pk;
        const ps = [['wall', 'WALL', keys.wall], ['floor', 'FLOOR', keys.floor], ['stairs', 'STAIRS', keys.stairs], ['roof', 'ROOF', keys.roof]];
        R['bp-pieces'].innerHTML = ps.map(([id, name, key]) => `<span class="bp-piece ${b.pieceType === id ? 'sel' : ''}"><kbd>${key || ''}</kbd>${name}</span>`).join('');
      }
      const aimHtml = b.valid ? `<span class="bp-ok">READY · ${b.materialName} ${b.pieceName} · ${b.cost} MATS</span>` : `<span class="bp-warn">${REASON_LABEL[b.reason] || b.reason || 'CANNOT BUILD HERE'}</span>`;
      if (this._bpAimKey !== aimHtml) { this._bpAimKey = aimHtml; R['bp-aim'].innerHTML = aimHtml; }
      R['bp-aim'].classList.add('show');
      this._bpHintKey = '';
    } else if (mode === 'edit') {
      const html = b.editCanConfirm === false
        ? `<span class="bp-warn">CANNOT REMOVE ALL TILES · RESTORE AT LEAST ONE</span>`
        : `<span class="bp-ok">SELECT TILES TO REMOVE OR RESTORE · ${keys.confirm || keys.edit || 'G'} CONFIRM</span>`;
      if (this._bpAimKey !== html) { this._bpAimKey = html; R['bp-aim'].innerHTML = html; }
      R['bp-aim'].classList.add('show');
      this._bpHintKey = '';
    } else if (mode === 'harvest') {
      const a = b.aim;
      const html = a ? `<b>${a.title}</b><span>${a.sub}</span>` : `<span class="bp-ok">AIM AT A TREE, CRATE, PALLET, SCRAP OR A BUILD PIECE</span>`;
      if (this._bpAimKey !== html) { this._bpAimKey = html; R['bp-aim'].innerHTML = html; }
      R['bp-aim'].classList.add('show');
      this._bpHintKey = '';
    } else { R['bp-aim'].classList.remove('show'); this._bpHintKey = ''; }
    const hint = mode === 'edit'
      ? (touch ? 'FIRE SELECT · RESET · OK CONFIRM · BUILD EXIT' : isPad ? `${keys.fire || 'RT'} SELECT / DRAG · ${keys.confirm || keys.edit || 'B'} CONFIRM · ${keys.reset || keys.rotate || 'R3'} RESET` : `LMB SELECT / DRAG · ${keys.confirm || keys.edit || 'G'} CONFIRM · ${keys.reset || 'RMB'} / ${keys.rotate || 'R'} RESET · ${keys.mode || 'Q'} EXIT`)
      : mode === 'build'
        ? (touch ? 'FIRE PLACE · MAT · ROT / EDIT · BUILD EXIT' : isPad ? `${keys.wall || 'RT'}/${keys.floor || 'RB'}/${keys.stairs || 'LT'}/${keys.roof || 'LB'} SELECT / PLACE · ${keys.harvest || 'Y'} PICK · ${keys.material || 'D-LEFT'} MAT · ${keys.rotate || 'R3'} ROT · HOLD ${keys.edit || 'B'} EDIT · ${keys.mode || 'B'} EXIT` : `LMB PLACE · ${keys.material || 'RMB'} MAT · ${keys.rotate || 'R'} ROT · ${keys.edit || 'G'} EDIT · ${keys.mode || 'Q'} EXIT`)
        : mode === 'harvest'
          ? (touch ? 'FIRE SWING · PICK HOLSTER' : isPad ? `${keys.fire || 'RT'} SWING · ${keys.harvest || 'Y'} HOLSTER · ${keys.mode || 'B'} BUILD` : `LMB SWING · ${keys.harvest || 'B'} HOLSTER`)
          : (touch ? 'PICKAXE GATHERS WOOD, BRICK AND METAL' : isPad ? `${keys.mode || 'B'} BUILD · HOLD ${keys.mode || 'B'} EDIT WALL · ${keys.harvest || 'Y'} PICKAXE` : `${keys.wall || 'F1'} / ${keys.floor || 'F2'} / ${keys.stairs || 'F3'} / ${keys.roof || 'F4'} PIECES · ${keys.edit || 'G'} EDIT · ${keys.rotate || 'R'} ROTATE`);
    if (this._bpHintKey2 !== hint) { this._bpHintKey2 = hint; R['bp-hint'].textContent = hint; }
  }

  _applyGuide(guide) {
    if (guide === this._guide) return;
    this._guide = guide || '';
    const doc = this.root.ownerDocument;
    for (const el of doc.querySelectorAll('.guide')) el.classList.remove('guide');
    if (!guide) return;
    let sel = null;
    if (guide === 'move') sel = '.touch-stick';
    else if (guide === 'look') sel = '.touch-look';
    else if (guide === 'aim') sel = '[data-touch="ads"]';
    else if (['fire', 'reload', 'crouch', 'interact', 'sprint'].includes(guide)) sel = `[data-touch="${guide}"]`;
    const el = sel ? doc.querySelector(sel) : null;
    if (el) el.classList.add('guide');
  }

  updateModeWidgets(hud, dt) {
    // Called from UI/Game with mode.getHud(); handles objective and score blocks.
    const R = this.refs;
    const isTdm = hud.mode === 'tdm';
    const isAssault = hud.mode === 'assault';
    this.el.classList.toggle('mode-tdm', isTdm);
    this.el.classList.toggle('mode-assault', isAssault);
    this.el.classList.toggle('mode-campaign', hud.mode === 'campaign');
    this.el.classList.toggle('mode-siege', hud.mode === 'siege');
    this.el.classList.toggle('mode-tutorial', hud.mode === 'tutorial');
    R.score.classList.toggle('show', isTdm || isAssault);
    R.flags.classList.toggle('show', isAssault);
    this.el.classList.toggle('assault', isAssault);
    R.objective.classList.toggle('dim', false);
    const nextText = hud.next || '';
    this._txt(R['obj-next-text'], nextText || '—');
    // While the interact prompt is visible it already shows the hold instruction; do not repeat it in NEXT.
    R['obj-next'].classList.toggle('show', !!nextText && !(hud.interact && hud.interact.near));
    R['obj-next'].classList.toggle('pulse', !!nextText && !!hud.guide);
    // With auto-sprint on, step 6 is completed by pushing the move stick, so guide the stick instead of the RUN button.
    const autoSprint = this.game?.settings?.controls?.autoSprint !== false;
    const guide = (hud.guide === 'sprint' && autoSprint) ? 'move' : (hud.guide || '');
    this._applyGuide(guide);
    if (isTdm) {
      this._txt(R['score-a'], String(hud.scoreAlpha)); this._txt(R['score-b'], String(hud.scoreBravo));
      this._txt(R['score-target'], `FIRST TO ${hud.scoreTarget}`);
      const tt = Math.max(0, Math.ceil(hud.timeLeft || 0));
      this._txt(R['score-timer'], `${String(Math.floor(tt / 60)).padStart(2, '0')}:${String(tt % 60).padStart(2, '0')}`);
      R['score-bar-a'].style.width = `${clamp(hud.scoreAlpha / hud.scoreTarget, 0, 1) * 100}%`;
      R['score-bar-b'].style.width = `${clamp(hud.scoreBravo / hud.scoreTarget, 0, 1) * 100}%`;
      const code = 'TEAM DEATHMATCH';
      this._txt(R['obj-code'], code); this._txt(R['obj-title'], 'ELIMINATE HOSTILE SQUAD'); this._txt(R['obj-sub'], `ALPHA ${hud.scoreAlpha} // BRAVO ${hud.scoreBravo} // HOSTILES ${hud.enemiesLeft}`);
      if (R['obj-steps']._h !== 'tdm') { R['obj-steps']._h = 'tdm'; R['obj-steps'].innerHTML = ''; }
      R['obj-bar'].style.display = 'none';
    } else if (isAssault) {
      this._txt(R['score-a'], String(hud.scoreAlpha)); this._txt(R['score-b'], String(hud.scoreBravo));
      this._txt(R['score-target'], `FIRST TO ${hud.scoreTarget}`);
      const tt = Math.max(0, Math.ceil(hud.timeLeft || 0));
      this._txt(R['score-timer'], `${String(Math.floor(tt / 60)).padStart(2, '0')}:${String(tt % 60).padStart(2, '0')}`);
      R['score-bar-a'].style.width = `${clamp(hud.scoreAlpha / hud.scoreTarget, 0, 1) * 100}%`;
      R['score-bar-b'].style.width = `${clamp(hud.scoreBravo / hud.scoreTarget, 0, 1) * 100}%`;
      this._txt(R['obj-code'], 'FULL ASSAULT // CALDER CITY');
      this._txt(R['obj-title'], hud.objective || 'CAPTURE & HOLD THE CITY');
      this._txt(R['obj-sub'], `ALPHA ${hud.scoreAlpha} · ${hud.alphaFlags} FLAGS  //  BRAVO ${hud.scoreBravo} · ${hud.bravoFlags} FLAGS`);
      const flags = hud.flags || [];
      const chipsKey = flags.map((f) => `${f.id}${f.owner || 'n'}${Math.round(f.progress * 20)}${f.contested ? 'c' : ''}${f.playerInside ? 'p' : ''}`).join('|');
      if (R['obj-steps']._h !== chipsKey) {
        R['obj-steps']._h = chipsKey;
        R['obj-steps'].innerHTML = flags.map((f) => `<span class="flag-mini ${f.owner || 'neutral'} ${f.contested ? 'contested' : ''} ${f.playerInside ? 'inside' : ''}">${f.id}</span>`).join('');
      }
      R['obj-bar'].style.display = 'none';
      if (R.flags._h !== chipsKey) {
        R.flags._h = chipsKey;
        R.flags.innerHTML = flags.map((f) => {
          const own = f.owner === 'alpha' ? 'ALPHA' : f.owner === 'bravo' ? 'BRAVO' : 'NEUTRAL';
          const pct = Math.round((f.progress || 0) * 100);
          const capCls = f.capturingTeam === 'alpha' ? 'cap-alpha' : f.capturingTeam === 'bravo' ? 'cap-bravo' : '';
          return `<div class="flag-chip o-${f.owner || 'n'} ${f.contested ? 'contested' : ''} ${f.playerInside ? 'inside' : ''} ${capCls}" title="${f.name}"><b>${f.id}</b><span class="fc-own">${own}</span><i class="fc-bar"><em style="width:${pct}%"></em></i></div>`;
        }).join('');
      }
    } else if (hud.mode === 'campaign') {
      this._txt(R['obj-code'], `M-${hud.missionCode || '01'} // ${hud.modeName || 'CAMPAIGN'}`);
      this._txt(R['obj-title'], hud.objective || '—');
      this._txt(R['obj-sub'], hud.sub || '');
      const total = hud.stepTotal || 0, idx = hud.stepIndex || 0;
      const key = `${idx}/${total}`;
      if (R['obj-steps']._h !== key) {
        R['obj-steps']._h = key;
        R['obj-steps'].innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < idx ? 'done' : i === idx ? 'cur' : ''}"></i>`).join('');
      }
      if (hud.boss) {
        R['obj-bar'].style.display = 'block';
        R['obj-bar-fill'].style.width = `${clamp(hud.boss.hp / Math.max(1, hud.boss.max), 0, 1) * 100}%`;
      } else {
        R['obj-bar'].style.display = hud.surviveT !== null && hud.surviveT !== undefined ? 'block' : 'none';
        if (hud.surviveT !== null && hud.surviveT !== undefined) R['obj-bar-fill'].style.width = `${clamp(1 - hud.surviveT / (hud.surviveTotal || 1), 0, 1) * 100}%`;
      }
    } else if (hud.mode === 'tutorial') {
      this._txt(R['obj-code'], hud.tutorialComplete ? 'TRAINING // COMPLETE' : `TRAINING // ${hud.stepIndex + 1} OF ${hud.stepTotal}`);
      this._txt(R['obj-title'], hud.objective || '—');
      this._txt(R['obj-sub'], hud.sub || '');
      const total = hud.stepTotal || 0, idx = Math.min(hud.stepIndex || 0, total);
      const key = `${idx}/${total}|${hud.tutorialComplete ? 'c' : 'n'}`;
      if (R['obj-steps']._h !== key) {
        R['obj-steps']._h = key;
        R['obj-steps'].innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < idx ? 'done' : i === idx ? 'cur' : ''}"></i>`).join('');
      }
      R['obj-bar'].style.display = 'block';
      R['obj-bar-fill'].style.width = `${clamp(hud.tutorialProgress || 0, 0, 1) * 100}%`;
    } else if (hud.mode === 'siege') {
      this._txt(R['obj-code'], 'FREE PLAY // NIGHT SIEGE');
      this._txt(R['obj-title'], hud.objective || 'HOLD THE PRECINCT');
      this._txt(R['obj-sub'], hud.sub || '');
      const wave = hud.wave || 0;
      const bossKey = `w${wave}|${hud.bossAlive ? 'b' : 'n'}`;
      if (R['obj-steps']._h !== bossKey) {
        R['obj-steps']._h = bossKey;
        R['obj-steps'].innerHTML = `<span class="wave-chip">WAVE ${Math.max(1, wave)}${hud.bossAlive ? ' // BOSS' : ''}</span>`;
      }
      if (hud.boss) {
        R['obj-bar'].style.display = 'block';
        R['obj-bar-fill'].style.width = `${clamp(hud.boss.hp / Math.max(1, hud.boss.max), 0, 1) * 100}%`;
      } else R['obj-bar'].style.display = 'none';
    }
  }
}

function vecState(veh) {
  if (veh.aiming) return 'ZOOMED';
  if (veh.mag <= 0) return 'EMPTY';
  return 'READY';
}

function WEAPON_LABEL(id) {
  const m = { carbine: 'MK-9 CARBINE', smg: 'V-7 VIPER', shotgun: 'BREACHER-12', dmr: 'RANGER .308', pistol: 'P-9 SIDEARM' };
  return m[id] || id;
}
