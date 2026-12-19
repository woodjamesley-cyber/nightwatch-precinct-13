// Menus, screens and modal UI for NIGHTWATCH: PRECINCT 13.
import {
  CAMPAIGN, TICKER_LINES, WEAPONS, PRIMARY_IDS, RANKS, GEAR, GAME, DIFFICULTY,
} from './config.js';
import { formatKeyName } from './utils.js';
import { HUD } from './hud.js';
import { TouchControls } from './touch.js';
import { SETTINGS_TABS, SETTINGS_ITEMS, FORMATTERS, renderSettingsTab, getPath } from './settings_ui.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    root.classList.add('fortnite-ui');
    root.dataset.theme = 'fortnite';
    root.innerHTML = `
      <div id="menu-shade" class="menu-shade"></div>
      <div id="screen-root"></div>
      <div id="hud-root"></div>
      <div id="touch-root"></div>
      <div id="modal-root"></div>`;
    this.screenRoot = root.querySelector('#screen-root');
    this.screenRoot.classList.add('fortnite-ui');
    this.modalRoot = root.querySelector('#modal-root');
    this.hud = new HUD(game, root.querySelector('#hud-root'));
    this.touch = new TouchControls(game, root.querySelector('#touch-root'));
    this.screen = '';
    this.settingsTab = 'controls';
    this.settingsReturn = 'home';
    this.benchmarkReturn = 'home';
    this.selectedMission = 0;
    this.bindingCapture = null;
    this.padCapture = null;
    this._padFocusEl = null;
    this._padPrev = [];
    this._padStickDir = null;
    this._padStickT = 0;
    this.lastOnlineState = null;
    this.returnScreen = 'home';
    this.aar = null; this._aarTimer = null;
    this.tickT = 0; this.tickerIdx = 0; this.clockT = 0;
    this.toastT = 0; this.toastMsg = '';
    this._bindEvents();
  }

  // ------------------------------------------------------------------ events
  _bindEvents() {
    this.root.addEventListener('pointerdown', () => {
      if (this._padFocusEl) { this._padFocusEl.classList.remove('pad-focus'); this._padFocusEl = null; }
      document.body.classList.remove('pad-nav');
    }, true);
    this.root.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav && !nav.disabled) {
        this.game.audio?.playUi('click');
        this.showScreen(nav.dataset.nav);
        return;
      }
      const act = e.target.closest('[data-act]');
      if (act && !act.disabled) { this._handleAction(act.dataset.act, act, e); return; }
    });
    this.root.addEventListener('input', (e) => {
      const el = e.target;
      if (el.matches('input[type=range][data-path]')) {
        const path = el.dataset.path, val = clampNum(Number(el.value), Number(el.min), Number(el.max));
        const out = el.closest('.set-row')?.querySelector('output');
        if (out) out.textContent = this._fmt(el.dataset.fmt, val);
        this.game.changeSetting(path, val, { live: true });
        this._syncSettingsMeta();
      } else if (el.id === 'online-name') {
        this.game.setCallsign(el.value);
      } else if (el.id === 'aar-scrub' && this.aar) {
        this._stopAar(); this.aar.idx = Number(el.value); this.aar.playing = false; this._aarRenderFrame();
      }
    });
    this.root.addEventListener('change', (e) => {
      const el = e.target;
      if (el.matches('select[data-path]')) {
        const path = el.dataset.path;
        let val = el.value;
        if (['video.anisotropy', 'video.fpsLimit'].includes(path)) val = Number(val);
        this.game.changeSetting(path, val);
        this._rerenderSettings();
      } else if (el.id === 'fp-tdm-score' || el.id === 'fp-tdm-size' || el.id === 'fp-siege-size') {
        // purely read at start
      }
    });
    window.addEventListener('keydown', (e) => this._onKeyDown(e), true);
  }

  _fmt(fmt, v) {
    if (fmt === 'x') return `${Number(v).toFixed(1)}×`;
    return (FORMATTERS[fmt] || FORMATTERS.dec2)(v);
  }

  _onKeyDown(e) {
    if (this.padCapture) {
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Escape') { this.padCapture = null; this._rerenderSettings(); }
      return;
    }
    if (this.bindingCapture) {
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Escape') { this.bindingCapture = null; this._rerenderSettings(); return; }
      const action = this.bindingCapture;
      this.game.rebindKey(action, e.code);
      this.bindingCapture = null;
      this._rerenderSettings();
      return;
    }
    if (e.key === 'Escape' && this.screen === 'settings') {
      // Escape always leaves Settings; blur a focused field first so the pause handler never resumes behind the menu.
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) e.target.blur();
      e.preventDefault(); e.stopPropagation();
      this._settingsBack();
    } else if (e.key === 'Escape' && this.screen === 'online') {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      e.preventDefault(); e.stopPropagation();
      if (this.game.online?.state?.room) this.game.online.leave();
      else this.showScreen('home');
    } else if (e.key === 'Escape' && ['campaign', 'freeplay', 'loadout', 'manual'].includes(this.screen)) {
      e.preventDefault(); e.stopPropagation();
      this.game.audio?.playUi?.('back'); this.showScreen('home');
    } else if (e.key === 'Escape' && this.screen === 'after') {
      e.preventDefault(); e.stopPropagation();
      this._handleAction('after-menu', { dataset: {} });
    }
  }

  _syncSettingsMeta() {
    const s = this.game.settings;
    const cur = String((this.settingsTab === 'bodycam' ? s.bodycam.preset : s.video.preset) || 'custom');
    const meta = this.root.querySelector('.settings-screen .head-meta span');
    if (meta) meta.textContent = `PROFILE: ${cur.toUpperCase()}`;
    const active = this.root.querySelector('.set-presets-head b');
    if (active) active.textContent = `ACTIVE: ${cur.toUpperCase()}`;
    for (const b of this.root.querySelectorAll('.preset-btn')) b.classList.toggle('on', b.dataset.group === (this.settingsTab === 'bodycam' ? 'bodycam' : 'video') && b.dataset.preset === cur);
  }

  _rerenderSettings() {
    if (this.screen !== 'settings') return;
    const panel = this.root.querySelector('#set-panel');
    const scroll = panel ? panel.scrollTop : 0;
    let restoreSel = null;
    const pf = this._padFocusEl;
    if (pf && pf.closest && pf.closest('#screen-root')) {
      const d = pf.dataset || {};
      if (d.act && d.action) restoreSel = `[data-act="${d.act}"][data-action="${d.action}"]`;
      else if (d.act && d.path) restoreSel = `[data-act="${d.act}"][data-path="${d.path}"]`;
      else if (d.act && d.tab) restoreSel = `[data-act="${d.act}"][data-tab="${d.tab}"]`;
      else if (d.act) restoreSel = `[data-act="${d.act}"]`;
      else if (d.path) restoreSel = `[data-path="${d.path}"]`;
    }
    this.screenRoot.innerHTML = renderSettingsTab(this.game, this.settingsTab, this.bindingCapture, this.settingsReturn, this.padCapture);
    const p2 = this.root.querySelector('#set-panel'); if (p2) p2.scrollTop = scroll;
    this._padFocusEl = null;
    if (restoreSel) {
      const nf = this.screenRoot.querySelector(restoreSel);
      if (nf) this._padSetFocus(nf);
    }
  }

  _settingsBack() {
    this.bindingCapture = null; this.padCapture = null;
    if (this.settingsReturn === 'pause') { this.showScreen('pause'); return; }
    const back = this.settingsReturn || 'home';
    this.showScreen(back);
  }

  // ------------------------------------------------------------------ screen switching
  showScreen(name, opts = {}) {
    const prev = this.screen;
    if (name === 'settings') {
      if (opts.tab) this.settingsTab = opts.tab;
      if (opts.returnTo) this.settingsReturn = opts.returnTo;
      else if (prev && prev !== 'settings' && prev !== 'game' && prev !== 'benchmark') this.settingsReturn = prev;
      else if (!this.settingsReturn) this.settingsReturn = 'home';
    }
    this.bindingCapture = null; this.padCapture = null;
    this._padFocusEl = null;
    document.body.classList.remove('pad-nav');
    this._stopAar();
    if (name !== 'after') this.lastMatchInfo = this.lastMatchInfo || null;
    this.screen = name;
    document.body.dataset.screen = name;
    const shade = this.root.querySelector('#menu-shade');
    if (name === 'game') {
      this.screenRoot.innerHTML = '';
      shade.style.display = 'none';
      this.hud.setActive(true);
      this.hud.applyBodycam(this.game.settings);
      return;
    }
    this.hud.setActive(false);
    this.touch.setVisible(false);
    shade.style.display = '';
    shade.classList.toggle('dim', ['settings', 'after', 'benchmark'].includes(name));
    switch (name) {
      case 'home': this.screenRoot.innerHTML = this._renderHome(); break;
      case 'campaign': this._ensureMissionIndex(); this.screenRoot.innerHTML = this._renderCampaign(); break;
      case 'freeplay': this.screenRoot.innerHTML = this._renderFreeplay(); break;
      case 'online': this.screenRoot.innerHTML = this._renderOnline(); this.game.online?.ensureConnected?.(); break;
      case 'loadout': this.screenRoot.innerHTML = this._renderLoadout(); break;
      case 'settings': this.screenRoot.innerHTML = renderSettingsTab(this.game, this.settingsTab, this.bindingCapture, this.settingsReturn, this.padCapture); break;
      case 'manual': this.screenRoot.innerHTML = this._renderManual(); break;
      case 'pause': this.screenRoot.innerHTML = this._renderPause(); break;
      case 'after': this.screenRoot.innerHTML = this._renderAfter(); this._startAar(); break;
      default: this.screenRoot.innerHTML = this._renderHome(); break;
    }
    this.tickT = 0;
  }

  // ------------------------------------------------------------------ action router
  _handleAction(act, el, e) {
    const g = this.game, d = el.dataset;
    const sound = (k = 'click') => g.audio?.playUi(k);
    switch (act) {
      case 'screen-back': sound('back'); this.returnScreen ? this.showScreen(this.returnScreen) : this.showScreen('home'); break;
      case 'select-mission': {
        const idx = Number(d.idx);
        if (!this._missionUnlocked(idx)) { sound('error'); this._toast('COMPLETE THE PREVIOUS MISSION FIRST'); break; }
        sound('click'); this.selectedMission = idx; this.screenRoot.innerHTML = this._renderCampaign(); break;
      }
      case 'set-difficulty': {
        g.changeSetting('gameplay.difficulty', d.diff); sound('toggle');
        if (this.screen === 'campaign') this.screenRoot.innerHTML = this._renderCampaign();
        else if (this.screen === 'freeplay') this.screenRoot.innerHTML = this._renderFreeplay();
        break;
      }
      case 'start-tutorial': sound('confirm'); g.startTutorial(); break;
      case 'start-campaign': sound('confirm'); g.startCampaign(this.selectedMission); break;
      case 'start-tdm': {
        const score = Number(this.root.querySelector('#fp-tdm-score')?.value || 45);
        const size = this.root.querySelector('#fp-tdm-size')?.value || '4v4';
        sound('confirm');
        g.startTdm({ scoreTarget: score, allies: size === '3v3' ? 2 : size === '5v5' ? 4 : 3, enemies: size === '3v3' ? 3 : size === '5v5' ? 5 : 4 });
        break;
      }
      case 'start-siege': {
        const a = Number(this.root.querySelector('#fp-siege-size')?.value || 2);
        sound('confirm'); g.startSiege({ allies: a });
        break;
      }
      case 'start-assault': {
        const score = Number(this.root.querySelector('#fp-assault-score')?.value || 450);
        const size = this.root.querySelector('#fp-assault-size')?.value || '6v6';
        sound('confirm');
        g.startAssault({ scoreTarget: score, allies: size === '4v4' ? 3 : size === '8v8' ? 7 : 5, enemies: size === '4v4' ? 4 : size === '8v8' ? 8 : 6 });
        break;
      }
      case 'settings-tab': this.settingsTab = d.tab; this.bindingCapture = null; this.padCapture = null; this._padFocusEl = null; this._rerenderSettings(); sound('click'); break;
      case 'set-tab-link': {
        const from = this.screen === 'settings' ? (this.settingsReturn || 'home') : this.screen;
        this.showScreen('settings', { tab: d.tab, returnTo: from || 'home' });
        sound('click');
        break;
      }
      case 'settings-back': sound('back'); this._settingsBack(); break;
      case 'toggle-setting': {
        const path = d.path, cur = !!getPath(g.settings, path);
        g.changeSetting(path, !cur); sound('toggle');
        this._rerenderSettings();
        break;
      }
      case 'apply-preset': sound('confirm'); g.applyPreset(d.group, d.preset); this._rerenderSettings(); break;
      case 'rebind': {
        this.padCapture = null;
        if (this.bindingCapture === d.action) { this.bindingCapture = null; }
        else { this.bindingCapture = d.action; sound('click'); }
        this._rerenderSettings(); break;
      }
      case 'reset-bindings': this.padCapture = null; this.bindingCapture = null; sound('confirm'); g.resetBindings(); this._rerenderSettings(); break;
      case 'rebind-pad': {
        this.bindingCapture = null;
        if (this.padCapture === d.action) { this.padCapture = null; }
        else { this.padCapture = d.action; sound('click'); }
        this._rerenderSettings(); break;
      }
      case 'reset-pad-bindings': this.bindingCapture = null; this.padCapture = null; sound('confirm'); g.resetPadBindings(); this._rerenderSettings(); break;
      case 'run-benchmark': sound('confirm'); this.benchmarkReturn = this.screen === 'settings' ? 'settings' : (this.screen || 'home'); g.startBenchmark(); break;
      case 'equip-primary': sound('confirm'); g.setLoadout({ primary: d.id, _intent: 'primary' }); this.screenRoot.innerHTML = this._renderLoadout(); break;
      case 'equip-vest': sound('confirm'); g.setLoadout({ vest: d.id }); this.screenRoot.innerHTML = this._renderLoadout(); break;
      case 'toggle-gear': {
        const key = d.key; const cur = !!g.profile.loadout[key];
        const ok = g.setLoadout({ [key]: !cur });
        sound(ok ? 'confirm' : 'error');
        if (d.noRefresh !== '1') { this.screenRoot.innerHTML = this._renderLoadout(); }
        break;
      }
      case 'online-connect': sound('click'); g.online?.connect(true); this.refreshOnline(); break;
      case 'online-relay-save': {
        const url = (this.root.querySelector('#online-relay')?.value || '').trim();
        try { if (url) localStorage.setItem('nw13_relay_url', url); else localStorage.removeItem('nw13_relay_url'); } catch { /* ignore */ }
        this._onlineSig = ''; this._onlineLocalError = '';
        g.online?.connect(true); this.refreshOnline(); sound('confirm'); break;
      }
      case 'online-refresh': sound('click'); g.online?.refresh(); break;
      case 'online-create': {
        const name = this.root.querySelector('#online-name')?.value || '';
        g.setCallsign(name);
        const mode = this.root.querySelector('#online-mode')?.value || 'pvp';
        const max = Number(this.root.querySelector('#online-max')?.value || 8);
        document.activeElement?.blur?.();
        sound('confirm'); g.online?.create(mode, max); break;
      }
      case 'online-join': {
        const name = this.root.querySelector('#online-name')?.value || '';
        g.setCallsign(name);
        const code = (this.root.querySelector('#online-code')?.value || '').trim().toUpperCase();
        if (code.length < 4) { sound('error'); this._onlineError('ENTER A 4-CHARACTER ROOM CODE'); break; }
        document.activeElement?.blur?.();
        sound('confirm'); g.online?.join(code); break;
      }
      case 'online-join-room': {
        const name = this.root.querySelector('#online-name')?.value || '';
        g.setCallsign(name);
        document.activeElement?.blur?.();
        sound('confirm'); g.online?.join(d.code); break;
      }
      case 'online-leave': sound('back'); g.online?.leave(); break;
      case 'online-ready': {
        const st = g.online?.state; const me = st?.room?.players?.find((p) => p.id === st.you);
        sound('toggle'); g.online?.setReady(!me?.ready); break;
      }
      case 'online-start': sound('confirm'); g.online?.startMatch(); break;
      case 'online-copy': {
        const code = g.online?.state?.room?.code || '';
        navigator.clipboard?.writeText(code).catch(() => {});
        this._toast('ROOM CODE COPIED'); sound('confirm'); break;
      }
      case 'pause-resume': sound('click'); g.resume(); break;
      case 'pause-settings': sound('click'); this.showScreen('settings', { tab: 'audio', returnTo: 'pause' }); break;
      case 'pause-restart': sound('confirm'); g.retryLast(); break;
      case 'pause-abort': sound('back'); g.abortToMenu(); break;
      case 'after-retry': sound('confirm'); g.retryLast(); break;
      case 'after-menu': sound('back'); g.abortToMenu(); break;
      case 'after-go': sound('click'); g.abortToMenu(d.screen || 'home'); break;
      case 'aar-play': this._toggleAar(); break;
      case 'aar-goto': {
        if (!this.aar) break;
        this._stopAar(); this.aar.idx = clampNum(Number(d.idx), 0, this.aar.frames.length - 1); this.aar.playing = false; this._aarRenderFrame(); break;
      }
      case 'aar-export': this._exportAarFrame(); break;
      case 'aar-save': this._saveAar(); break;
      case 'bench-apply': g.finishBenchmark(true); break;
      case 'bench-revert': g.finishBenchmark(false); break;
      case 'dismiss-toast': this.root.querySelector('#ui-toast')?.remove(); break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ home
  _renderHome() {
    const g = this.game, p = g.profile, rank = g.rank;
    const stats = p.stats;
    const nextLock = this._nextUnlock();
    const tick = TICKER_LINES[this.tickerIdx % TICKER_LINES.length];
    const missionsDone = stats.missionsDone || Object.values(p.missions || {}).filter((m) => m && m.completed).length;
    const trained = !!p.tutorialDone;
    const goal = missionsDone >= CAMPAIGN.length ? 'TOUR COMPLETE — REPLAY MISSIONS' : (trained ? 'NEXT: DEPLOY ON CAMPAIGN' : 'NEXT: COMPLETE FIELD TRAINING');
    return `<div class="screen home-screen">
      <header class="home-top">
        <div class="brand-chip"><i class="pulse-dot"></i> CALDER POLICE DEPT <span>//</span> SPECIAL RESPONSE TEAM 7</div>
        <div class="home-clock"><span class="clock-main" id="home-clock">14:13:00</span><span class="clock-sub">DEC 15 2026 // SECTOR 13 // CLEAR SKIES 11°C</span></div>
      </header>
      <div class="home-main">
        <section class="hero">
          <div class="hero-kicker"><i></i> THIRD-PERSON OVER-SHOULDER ACTION</div>
          <h1 class="hero-title"><span class="t1">NIGHT</span><span class="t2">WATCH</span></h1>
          <div class="hero-sub"><b>PRECINCT 13</b><span class="slash">//</span><span>BLACKOUT PROTOCOL</span></div>
          <div class="hero-badges">
            <span class="hero-badge badge-blue">THIRD-PERSON OVER-SHOULDER</span>
            <span class="hero-badge badge-gold">SEMI-REALISTIC • FORTNITE-STYLE LIGHTING</span>
            <span class="hero-badge badge-cyan">BODYCAM OPTIONAL</span>
          </div>
          <p class="hero-blurb">14:13. The 13th Precinct went off the air mid-transmission. SRT Team 7 is wheels-down at the plaza. Step into the fight in third-person, restore the security network, and find what got inside. The clean Fortnite-style look is on by default — switch on the optional bodycam filter whenever you want the raw feed.</p>
        </section>
        <section class="home-cards">
          <div class="hc-primary">
            <button class="tile tile-campaign" data-nav="campaign" type="button">
              <span class="tile-top"><span class="tile-idx">01 // DEPLOY</span><span class="tile-status">${missionsDone}/${CAMPAIGN.length} CLEAR</span></span>
              <span class="tile-body"><b>CAMPAIGN</b><i>BLACKOUT PROTOCOL</i><small>${CAMPAIGN.length} missions · third-person firefights, building and vehicles</small></span>
              <span class="tile-go">ENTER ▶</span>
            </button>
            <button class="tile tile-tutorial ${trained ? 'done' : ''}" data-act="start-tutorial" type="button">
              <span class="tile-top"><span class="tile-idx">02 // TRAINING</span><span class="tile-status">${trained ? '✓ DONE' : 'NEW'}</span></span>
              <span class="tile-body"><b>FIELD TRAINING</b><i>${trained ? 'REPLAY THE BASICS' : 'LEARN THE BASICS'}</i><small>Guided tutorial · move, aim, fire, reload, sprint, crouch and interact</small></span>
              <span class="tile-go">${trained ? 'REPLAY ▶' : 'START ▶'}</span>
            </button>
          </div>
          <div class="hc-row">
            <button class="tile tile-small" data-nav="freeplay" type="button">
              <span class="tile-top"><span class="tile-idx">03 // SOLO</span><span class="tile-status">VS BOTS</span></span>
              <span class="tile-body"><b>FREE PLAY</b><small>Full Assault · TDM · Night Siege</small></span>
            </button>
            <button class="tile tile-small" data-nav="online" type="button">
              <span class="tile-top"><span class="tile-idx">04 // NETWORK</span><span class="tile-status">ROOM CODE</span></span>
              <span class="tile-body"><b>ONLINE</b><small>Co-op Siege · PvP Deathmatch</small></span>
            </button>
          </div>
          <div class="hc-tools">
            <button class="tool-btn" data-nav="loadout" type="button"><b>LOADOUT</b><i>Weapons · Gear</i></button>
            <button class="tool-btn" data-nav="settings" type="button"><b>SETTINGS</b><i>Controls · Video · Optional Bodycam</i></button>
            <button class="tool-btn" data-nav="manual" type="button"><b>FIELD MANUAL</b><i>How to play</i></button>
          </div>
          <div class="hc-officer fortnite-panel">
            <div class="rank-badge"><span>${rank.rank}</span></div>
            <div class="ho-info">
              <div class="ho-line"><b>${esc(p.callsign || 'NIGHTWATCH 1-1')}</b><span>${esc(rank.name)}</span></div>
              <div class="xp-bar"><i style="width:${Math.round(rank.progress * 100)}%"></i></div>
              <div class="ho-stats"><span><b>${stats.kills}</b> KILLS</span><span><b>${stats.wins}</b> WINS</span><span><b>${missionsDone}/${CAMPAIGN.length}</b> MISSIONS</span><span class="ho-next">${esc(goal)}</span></div>
            </div>
            <button class="bench-mini" data-act="run-benchmark" type="button" title="Run device benchmark">BENCH ▶</button>
          </div>
        </section>
      </div>
      <footer class="home-foot">
        <div class="ticker"><span class="ticker-tag">CAD CHANNEL 7</span><span id="ticker-text">${esc(tick)}</span></div>
        <div class="foot-meta">BUILD ${GAME.version} · THIRD-PERSON · SEMI-REALISTIC · FORTNITE-STYLE LIGHTING · BODYCAM OPTIONAL</div>
      </footer>
    </div>`;
  }

  _nextUnlock() {
    const rank = this.game.rank.rank;
    for (const id of PRIMARY_IDS) {
      const w = WEAPONS[id];
      if (w.unlockRank > rank) return `${w.name} — RANK ${w.unlockRank} ${RANKS[w.unlockRank - 1].name}`;
    }
    for (const opt of GEAR.vest.options) if (opt.unlockRank > rank) return `${opt.name} — RANK ${opt.unlockRank}`;
    for (const key of ['medkit', 'extraFlash']) if (GEAR[key].unlockRank > rank) return `${GEAR[key].name} — RANK ${GEAR[key].unlockRank}`;
    return null;
  }

  _missionUnlocked(idx) {
    if (idx === 0) return true;
    const prev = this.game.profile.missions?.[CAMPAIGN[idx - 1].id];
    return !!(prev && prev.completed);
  }
  _ensureMissionIndex() {
    const missions = this.game.profile.missions || {};
    // default to first uncompleted unlocked mission when entering freshly
    let pick = 0;
    for (let i = 0; i < CAMPAIGN.length; i++) {
      if (!missions[CAMPAIGN[i].id]?.completed && this._missionUnlocked(i)) { pick = i; break; }
    }
    // After a win, return to the newly unlocked next mission instead of the just-completed one.
    if (this._missionUnlocked(this.selectedMission) === false || missions[CAMPAIGN[this.selectedMission]?.id]?.completed) this.selectedMission = pick;
    this._firstCampaignOpen = false;
  }

  // ------------------------------------------------------------------ campaign
  _renderCampaign() {
    const g = this.game, missions = g.profile.missions || {};
    const sel = this.selectedMission;
    const diffId = g.settings.gameplay.difficulty;
    const diff = DIFFICULTY[diffId] || DIFFICULTY.veteran;
    const cards = CAMPAIGN.map((m, i) => {
      const unlocked = this._missionUnlocked(i), done = missions[m.id]?.completed;
      return `<button class="ms-card ${i === sel ? 'selected' : ''} ${done ? 'done' : ''} ${!unlocked ? 'locked' : ''}" data-act="select-mission" data-idx="${i}" type="button">
        <span class="ms-code">${m.code}</span>
        <span class="ms-info"><b>${esc(m.name)}</b><i>${esc(m.location)}</i></span>
        <span class="ms-status">${!unlocked ? '🔒 LOCKED' : done ? '✓ COMPLETE' : i === sel ? '● SELECTED' : 'READY'}</span>
      </button>`;
    }).join('');
    const m = CAMPAIGN[sel];
    const unlocked = this._missionUnlocked(sel);
    const doneInfo = missions[m.id];
    const stepList = m.steps.map((s, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span>${esc(s.label)}</li>`).join('');
    const diffBtns = Object.values(DIFFICULTY).map((d) => `<button class="diff-chip ${d.id === diffId ? 'on' : ''}" data-act="set-difficulty" data-diff="${d.id}" type="button" title="${esc(d.desc)}">${d.name}</button>`).join('');
    return `<div class="screen campaign-screen">
      <div class="screen-inner">
        <header class="screen-head">
          <button class="back-btn" data-nav="home" type="button">◀ MAIN MENU</button>
          <div class="head-title"><span class="eyebrow">OPERATION BRIEFING // BLACKOUT PROTOCOL</span><h2>CAMPAIGN</h2></div>
          <div class="head-meta">${CAMPAIGN.length} MISSIONS<br><span>THIRD-PERSON SQUAD ACTION</span></div>
        </header>
        <div class="mode-badges"><span class="mode-badge">THIRD-PERSON OVER-SHOULDER</span><span class="mode-badge">SQUAD OF 3</span><span class="mode-badge">BUILD · HARVEST · VEHICLES</span><span class="mode-badge">BODYCAM OPTIONAL</span></div>
        <div class="campaign-body">
          <div class="mission-list">
            <div class="list-label">MISSION TIMELINE</div>
            ${cards}
            <div class="mission-side-note"><b>CAMPAIGN NOTES</b><p>Missions unlock in order. Complete a mission to unlock the next and earn full XP. Replays pay 35% XP. You keep your rank, loadout and unlocks between tours.</p></div>
          </div>
          <div class="mission-detail fortnite-panel">
            <div class="md-top">
              <div class="md-num">MISSION ${m.code}</div>
              <div class="md-time">${esc(m.time)} HRS</div>
            </div>
            <h3 class="md-title">${esc(m.name)}</h3>
            <div class="md-tagline">${esc(m.tagline)}</div>
            <p class="md-brief">${esc(m.brief)}</p>
            <div class="md-cols">
              <div><h4>SITUATION INTEL</h4><ul class="md-intel">${m.intel.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
              <div><h4>OBJECTIVES</h4><ol class="md-steps">${stepList}</ol></div>
            </div>
            <div class="md-diff"><span>DIFFICULTY</span><div class="diff-row">${diffBtns}</div></div>
            <div class="md-desc">${esc(diff.desc)}</div>
            <div class="md-foot">
              <div class="md-rewards"><span>REWARD <b>+${Math.round(m.rewardXp * diff.xpMult)} XP</b></span><span>FIRE TEAM <b>${m.allies + 1} OFFICERS</b></span>${doneInfo?.completed ? `<span class="done-tag">COMPLETED${doneInfo.bestTime ? ` · BEST ${fmtTime(doneInfo.bestTime)}` : ''}</span>` : ''}</div>
              <button class="btn amber big" data-act="start-campaign" type="button" ${unlocked ? '' : 'disabled'}>${unlocked ? '▶ DEPLOY TEAM 7' : 'COMPLETE PREVIOUS MISSION'}</button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ free play
  _renderFreeplay() {
    const g = this.game, prof = g.profile;
    const diffId = g.settings.gameplay.difficulty;
    const diff = DIFFICULTY[diffId] || DIFFICULTY.veteran;
    const diffBtns = Object.values(DIFFICULTY).map((d) => `<button class="diff-chip ${d.id === diffId ? 'on' : ''}" data-act="set-difficulty" data-diff="${d.id}" type="button">${d.name}</button>`).join('');
    return `<div class="screen freeplay-screen">
      <div class="screen-inner">
        <header class="screen-head">
          <button class="back-btn" data-nav="home" type="button">◀ MAIN MENU</button>
          <div class="head-title"><span class="eyebrow">OFF-DUTY SIMULATIONS // EARN XP & RANK</span><h2>FREE PLAY</h2></div>
          <div class="head-meta">3 MODES<br><span>ONE BIG CITY MAP</span></div>
        </header>
        <div class="mode-badges"><span class="mode-badge">THIRD-PERSON COMBAT</span><span class="mode-badge">VEHICLES</span><span class="mode-badge">BUILDING</span><span class="mode-badge">OPTIONAL BODYCAM</span></div>
        <div class="fp-diff"><div class="fp-diff-row"><span class="list-label">DIFFICULTY</span><div class="diff-row">${diffBtns}</div></div><div class="fp-desc">${esc(diff.desc)}</div></div>
        <div class="fp-grid fp-grid-3">
          <section class="fp-card fp-card-assault fortnite-panel">
            <div class="fp-tag">MODE 01 // COMBINED ARMS · 4v4–8v8</div>
            <h3>FULL ASSAULT</h3>
            <p>Large-scale third-person capture-and-hold across the 1 km × 1 km Calder City. Ten flags from the core precinct to Harbor Point, Grand Central, Ironworks and Tech Park, a full urban warren of streets, interiors and rooftops — with rival motor pools of armed vehicles and Bravo RPG teams hunting your armor.</p>
            <div class="fp-opts">
              <label>SQUAD SIZE<select id="fp-assault-size"><option value="4v4">4 v 4 — SKIRMISH</option><option value="6v6" selected>6 v 6 — STANDARD (YOU + 5 ALLIES)</option><option value="8v8">8 v 8 — FULL ASSAULT</option></select></label>
              <label>SCORE TARGET<select id="fp-assault-score"><option value="300">300 — QUICK</option><option value="450" selected>450 — STANDARD</option><option value="650">650 — LONG WAR</option></select></label>
            </div>
            <div class="fp-bullets"><span>◆ TEN CAPTURE FLAGS · RESPAWN AT SAFEST FLAG</span><span>◆ DRIVE HUMVEES, TECHNICALS, APCS &amp; TANKS</span><span>◆ CAPTURE +15 · KILL +2 · EACH FLAG +1/SEC · 15:00 LIMIT</span></div>
            <button class="btn amber big" data-act="start-assault" type="button">▶ DEPLOY — FULL ASSAULT</button>
          </section>
          <section class="fp-card fortnite-panel">
            <div class="fp-tag">MODE 02 // PVP VS BOTS</div>
            <h3>TEAM DEATHMATCH</h3>
            <p>Alpha squad against a hostile crew across Calder City: plaza and precinct, container yard, construction site, old town, train depot, fuel depot and North Square. Both squads respawn. First team to the target score wins.</p>
            <div class="fp-opts">
              <label>SCORE TARGET<select id="fp-tdm-score"><option value="30">30 KILLS — QUICK</option><option value="45" selected>45 KILLS — STANDARD</option><option value="60">60 KILLS — LONG</option><option value="75">75 KILLS — WAR</option></select></label>
              <label>SQUAD SIZE<select id="fp-tdm-size"><option value="3v3">3 v 3 — SKIRMISH</option><option value="4v4" selected>4 v 4 — STANDARD (YOU + 3 ALLIES)</option><option value="5v5">5 v 5 — FULL HOUSE</option></select></label>
            </div>
            <div class="fp-bullets"><span>◆ BOTS FIGHT EACH OTHER AND YOU</span><span>◆ RESPAWN 3s · PROTECTION 2s</span><span>◆ FULL XP, KILLS & HEADSHOTS COUNT</span></div>
            <button class="btn amber big" data-act="start-tdm" type="button">▶ DEPLOY — TEAM DEATHMATCH</button>
          </section>
          <section class="fp-card fortnite-panel">
            <div class="fp-tag">MODE 03 // CO-OP STYLE SURVIVAL</div>
            <h3>NIGHT SIEGE</h3>
            <p>Endless waves storm the precinct from the plaza and alley mouths. Hold the lobby, scavenge between waves and survive. Every fifth wave, The Warden arrives with heavy armor. Your best wave is saved to your service record.</p>
            <div class="fp-opts">
              <label>FIRE TEAM<select id="fp-siege-size"><option value="0">LONE WOLF — NO ALLIES</option><option value="1">PAIR — 1 ALLY</option><option value="2" selected>SQUAD — 2 ALLIES</option></select></label>
              <div class="fp-record"><span>PERSONAL BEST</span><b>${prof.stats.siegeBestWave || 0} WAVES</b></div>
            </div>
            <div class="fp-bullets"><span>◆ RESUPPLY + HEAL BETWEEN WAVES</span><span>◆ BOSS EVERY 5TH WAVE</span><span>◆ YOUR RUN ENDS IF YOU GO DOWN</span></div>
            <button class="btn amber big" data-act="start-siege" type="button">▶ DEPLOY — NIGHT SIEGE</button>
          </section>
        </div>
        <div class="fp-bench"><div><b>IS YOUR DEVICE STRUGGLING?</b><span>Run the built-in benchmark. It measures real frame times, then tunes granular video and optional bodycam settings towards ${g.settings.video.benchmarkTarget} FPS without locking any option. It only runs when you ask.</span></div><button class="btn ghost" data-act="run-benchmark" type="button">RUN BENCHMARK</button></div>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ loadout
  _renderLoadout() {
    const g = this.game, p = g.profile, rank = g.rank, lo = p.loadout;
    const rankNum = rank.rank;
    // Highlight the weapon that will really be equipped (a stale locked pick falls back to the carbine).
    const activeId = (WEAPONS[lo.primary] && rankNum >= WEAPONS[lo.primary].unlockRank) ? lo.primary : 'carbine';
    const weaponCards = PRIMARY_IDS.map((id) => {
      const w = WEAPONS[id];
      const locked = rankNum < w.unlockRank;
      const equipped = !locked && activeId === id;
      const stat = (label, val) => `<div class="wstat"><span>${label}</span><i><b style="width:${val}%"></b></i></div>`;
      return `<div class="weapon-card fortnite-panel ${equipped ? 'equipped' : ''} ${locked ? 'locked' : ''}">
        <div class="wc-head"><span class="wc-cls">${esc(w.cls)}</span><span class="wc-rank">${locked ? `🔒 RANK ${w.unlockRank} — ${RANKS[w.unlockRank - 1].name}` : equipped ? '✓ EQUIPPED' : 'UNLOCKED'}</span></div>
        <div class="wc-name">${esc(w.name)}</div>
        <p class="wc-desc">${esc(w.desc)}</p>
        <div class="wc-stats">${stat('DAMAGE', w.stats.damage)}${stat('FIRE RATE', w.stats.fireRate)}${stat('ACCURACY', w.stats.accuracy)}${stat('RANGE', w.stats.range)}${stat('MOBILITY', w.stats.mobility)}</div>
        <div class="wc-specs"><span>${w.damage} DMG${w.pellets > 1 ? ' ×' + w.pellets : ''}</span><span>${w.rpm} RPM</span><span>${w.mag} RND MAG</span><span>${w.auto ? 'AUTO' : 'SEMI'}</span></div>
        <button class="btn small ${equipped ? 'ghost' : 'amber'}" data-act="equip-primary" data-id="${id}" type="button" ${locked || equipped ? 'disabled' : ''}>${locked ? 'LOCKED' : equipped ? 'EQUIPPED' : 'EQUIP PRIMARY'}</button>
      </div>`;
    }).join('');
    const sidearm = WEAPONS.pistol;
    const vestCards = GEAR.vest.options.map((o) => {
      const locked = rankNum < o.unlockRank, eq = !locked && lo.vest === o.id;
      return `<button class="gear-card ${eq ? 'equipped' : ''} ${locked ? 'locked' : ''}" data-act="equip-vest" data-id="${o.id}" type="button" ${locked ? 'disabled' : ''}><span class="gc-title">${esc(o.name)}</span><span class="gc-desc">${esc(o.desc)}</span><span class="gc-state">${locked ? `LOCKED · RANK ${o.unlockRank}` : eq ? '✓ EQUIPPED' : 'EQUIP'}</span></button>`;
    }).join('');
    const gearToggle = (key) => {
      const it = GEAR[key], locked = rankNum < it.unlockRank, on = !locked && !!lo[key];
      return `<button class="gear-card ${on ? 'equipped' : ''} ${locked ? 'locked' : ''}" data-act="toggle-gear" data-key="${key}" type="button" ${locked ? 'disabled' : ''}><span class="gc-title">${esc(it.name)}</span><span class="gc-desc">${esc(it.desc)}</span><span class="gc-state">${locked ? `LOCKED · RANK ${it.unlockRank}` : on ? '✓ EQUIPPED' : 'EQUIP'}</span></button>`;
    };
    const nextRanks = RANKS.filter((r) => r.rank > rankNum).slice(0, 3).map((r) => {
      const items = [];
      for (const id of PRIMARY_IDS) if (WEAPONS[id].unlockRank === r.rank) items.push(WEAPONS[id].name);
      for (const o of GEAR.vest.options) if (o.unlockRank === r.rank) items.push(o.name);
      for (const k of ['medkit', 'extraFlash']) if (GEAR[k].unlockRank === r.rank) items.push(GEAR[k].name);
      return `<div class="rank-row"><span class="rr-num">${r.rank}</span><span class="rr-name">${r.name}<i>${r.xp.toLocaleString()} XP</i></span><span class="rr-unlocks">${items.length ? items.map(esc).join(' · ') : '—'}</span></div>`;
    }).join('');
    return `<div class="screen loadout-screen">
      <div class="screen-inner">
        <header class="screen-head">
          <button class="back-btn" data-nav="home" type="button">◀ MAIN MENU</button>
          <div class="head-title"><span class="eyebrow">ARMORY & SERVICE RECORD // PERSONAL ISSUE</span><h2>LOADOUT</h2></div>
          <div class="head-meta">RANK ${rank.rank}<br><span>${rank.name}</span></div>
        </header>
        <div class="mode-badges"><span class="mode-badge">THIRD-PERSON LOADOUT</span><span class="mode-badge">WEAPONS · ARMOR · GEAR</span><span class="mode-badge">NO PAYWALLS</span></div>
        <div class="rank-banner fortnite-panel"><div class="rb-left"><div class="rank-badge big"><span>${rank.rank}</span></div><div><span class="eyebrow">CURRENT RANK</span><b>${rank.name}</b><i>${p.xp.toLocaleString()} XP${rank.next ? ` · ${rank.intoNext}/${rank.needed} TO ${rank.next.name}` : ' · MAX RANK'}</i></div></div><div class="rb-bar"><i style="width:${Math.round(rank.progress * 100)}%"></i></div></div>
        <div class="loadout-grid">
          <section class="lo-weapons"><div class="list-label">PRIMARY WEAPON</div><div class="weapon-grid">${weaponCards}</div>
            <div class="sidearm-row"><div><span class="list-label">SIDEARM — ALWAYS ISSUED</span><b>${esc(sidearm.name)}</b><i>${esc(sidearm.desc)}</i></div><div class="sa-spec">${sidearm.damage} DMG · ${sidearm.rpm} RPM · ${sidearm.mag} RND</div></div>
          </section>
          <aside class="lo-gear">
            <div class="list-label">BODY ARMOR</div><div class="gear-col">${vestCards}</div>
            <div class="list-label">SUPPORT GEAR</div><div class="gear-col">${gearToggle('medkit')}${gearToggle('extraFlash')}</div>
            <div class="list-label">RANK ROADMAP</div><div class="rank-rows">${nextRanks || '<div class="rank-row"><span class="rr-name">MAXIMUM RANK REACHED</span></div>'}</div>
            <p class="lo-note">Ranks unlock by earning XP in any mode. Nothing is paywalled. Your loadout applies the next time you deploy (or immediately on respawn).</p>
          </aside>
        </div>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ manual
  _renderManual() {
    const g = this.game, b = g.settings.controls.bindings || {};
    const k = (a) => esc(formatKeyName(b[a] || ''));
    const keyRows = [
      ['Move', `${k('forward')} ${k('left')} ${k('back')} ${k('right')}`], ['Sprint / tactical sprint (double-tap or hold)', k('sprint')], ['Jump / stand / mantle low ledges', k('jump')],
      ['Crouch (slide while sprinting; jump to slide-jump)', k('crouch')], ['Lean left / right (rebindable; Z/E defaults)', `${k('leanLeft')} / ${k('leanRight')}`], ['Fire', 'LEFT MOUSE'], ['Aim down sights', 'RIGHT MOUSE'],
      ['Reload', k('reload')], ['Interact / hold objective', k('interact')], ['Throw flashbang', k('flashbang')], ['Melee strike', k('melee')],
      ['Use self-aid medkit', k('medkit')], ['Weapon light', k('flashlight')], ['Night vision', k('nightVision')],
      ['Squad order (cycle)', k('command')], ['Primary / sidearm', `${k('weapon1')} / ${k('weapon2')}`], ['Swap weapon', k('swapWeapon')], ['Scoreboard', k('scoreboard')], ['Pause / settings', k('pause')],
      ['Build mode on / off (F1–F4 also enter build mode)', k('buildMode')], ['Wall / floor / stairs / roof (press again to place)', `${k('buildWall')} / ${k('buildFloor')} / ${k('buildStairs')} / ${k('buildRoof')}`],
      ['Rotate piece / reset edit', k('buildRotate')], ['Edit aimed wall / confirm edit', k('buildEdit')], ['Pickaxe on / off', k('harvest')],
    ];
    return `<div class="screen manual-screen">
      <div class="screen-inner">
        <header class="screen-head">
          <button class="back-btn" data-nav="home" type="button">◀ MAIN MENU</button>
          <div class="head-title"><span class="eyebrow">SRT TEAM 7 // OPERATOR HANDBOOK</span><h2>FIELD MANUAL</h2></div>
          <div class="head-meta">READ BEFORE DEPLOYMENT<br><span>IT MIGHT KEEP YOU ALIVE</span></div>
        </header>
        <div class="manual-grid">
          <section class="man-card man-wide"><h3>THE JOB</h3><p>At 14:13 the 13th Precinct stopped answering. Armed suspects wearing <b>red chem-lights</b> hold the building. You lead SRT Team 7 in <b>third-person over-the-shoulder combat</b>: ${CAMPAIGN.length} short missions in <b>Blackout Protocol</b>, then free-play <b>Full Assault</b> across Calder City, <b>Team Deathmatch</b>, <b>Night Siege</b> survival and online rooms with your squad.</p><p>Every mission teaches one of the precinct's rooms, then the final mission puts you against <b>The Warden</b> in the armory. The city outside is now a full 1 km × 1 km battlefield: ten capture flags, streamed outer districts, enterable buildings, streets, armed vehicles, harvesting and player-built structures. You always keep XP, rank unlocks and loadout across modes.</p></section>
          <section class="man-card"><h3>FULL ASSAULT &amp; VEHICLES</h3><ul class="man-list"><li><b>Full Assault:</b> 6v6 (or 4v4 / 8v8) capture-and-hold across Calder City. Ten flags: <b>A</b> Crash Site, <b>B</b> Container Yard, <b>C</b> Construction, <b>D</b> Old Town, <b>E</b> Train Depot, <b>F</b> North Square in the core, plus <b>G</b> Harbor Point, <b>H</b> Grand Central, <b>I</b> Ironworks and <b>J</b> Tech Park in the outer city. Alpha starts with A, Bravo starts with F. The city is 1 km × 1 km and streams 64 m chunks around you: nearby chunks load, far chunks unload, and they rebuild when you return.</li><li><b>Scoring:</b> capturing a flag pays <b>+15</b>. Each held flag pays <b>+1 every second</b>. An elimination pays <b>+2</b>. First team to 450 wins (300 / 650 optional); otherwise the leader at 15:00 takes it.</li><li><b>Capturing:</b> stand inside a flag zone. One operator takes 5 seconds; more teammates speed it up. Both teams inside = contested, and the capture freezes. Downed operators redeploy at the safest owned flag or HQ after 4 seconds.</li><li><b>Vehicles:</b> Humvee (fast .50 cal), Technical (fastest, light gun), APC (autocannon with splash), Tank (120mm cannon, pivots in place, heavy armor). Walk close and press <kbd>${k('interact')}</kbd> / <b>USE</b> to board; press again to exit.</li><li><b>Driving:</b> WASD / left stick throttle and steer (tanks pivot when stopped). Mouse / right stick aims the turret, LMB / <b>FIRE</b> shoots, RMB / <b>AIM</b> zooms, <kbd>${k('reload')}</kbd> reloads (empty magazines reload automatically). On touch, <b>USE</b> becomes <b>EXIT</b> while driving.</li><li><b>Armor:</b> the hull absorbs most incoming fire. Low armor smokes; at zero the vehicle explodes, ejects you, hurts anyone close and returns to the motor pool after about 40 seconds. Vehicles also run over hostiles.</li><li><b>Bravo armor &amp; RPGs:</b> in Full Assault, Bravo fields its own motor pool on the outer north road behind its HQ (one humvee, technical, APC and tank), while Alpha keeps its south lot and ten vehicles sit contested (three inner-ring, seven outer-district). Bravo also has RPG gunners (1 in 4v4, 2 in 6v6 / 8v8) that hunt your vehicle: their rockets hit armor hard but travel slowly and can be dodged or blocked by walls. Watch for the launcher and smoke trail; keep moving, or dismount and take the gunners out first.</li></ul></section>
          <section class="man-card"><h3>BUILDING &amp; HARVESTING</h3><ul class="man-list"><li><b>Build mode (<kbd>${k('buildMode')}</kbd> / <b>BUILD</b>):</b> press <kbd>${k('buildWall')}</kbd>, <kbd>${k('buildFloor')}</kbd>, <kbd>${k('buildStairs')}</kbd> or <kbd>${k('buildRoof')}</kbd> to enter build mode with <b>WALL</b>, <b>FLOOR</b>, <b>STAIRS</b> or <b>ROOF</b> selected. Press the selected piece key again to place it. A ghost preview shows where it will go: cyan is valid, red is blocked. <b>LMB</b> / <b>PLACE</b> builds; hold to turbo-build. <kbd>${k('buildRotate')}</kbd> / <b>ROT</b> rotates. <b>RMB</b> / <b>MAT</b> cycles wood, brick and metal.</li><li><b>Materials:</b> wood is cheap and light (150 HP), brick is tougher (260 HP), metal is strongest (420 HP). Every piece costs 10 materials. You start each match with 150 wood, 100 brick and 60 metal (max 999 each).</li><li><b>Edit walls (<kbd>${k('buildEdit')}</kbd> / <b>EDIT</b>):</b> aim at one of your walls and press edit (or hold <b>B / Circle</b> on controller) to open the 3×3 tile editor. <b>LMB</b> / <b>RT</b> selects tiles to remove; click or drag to remove or restore tiles. Press edit again (or <b>B / Circle</b>) to confirm. <b>RMB</b>, <kbd>${k('buildRotate')}</kbd> / <b>ROT</b> or <b>R3</b> resets all 9 tiles. <kbd>${k('buildMode')}</kbd> / <b>BUILD</b> exits without applying. You cannot remove all 9 tiles. Remove the centre tile for a window, or the centre and bottom-centre tiles for a door; any other pattern makes a custom hole. Collision, bullets and bots update when you confirm.</li><li><b>Fortnite scale &amp; upper floors:</b> every piece is Fortnite size: walls are 5.12 m wide and 3.84 m tall, floors and roofs are 5.12 m squares, stairs fit a 5.12 m cell and rise 3.84 m, and walls are 0.24 m thick. Look <b>up</b> while building to place a floor, wall or roof on the next storey; look level or down to build on your own storey. Floors and stairs are walkable, and stairs have a solid back so you cannot clip through the tall end. You can build up to four storeys.</li><li><b>Mantle &amp; hurdle:</b> run or jump into a low wall, edited half-wall, car, crate or ledge up to about 2.1 m above your feet and your officer climbs over it automatically. You can stand on cars, crates and wall tops.</li><li><b>Harvesting (<kbd>${k('harvest')}</kbd> / <b>PICK</b>):</b> equip the pickaxe and swing with <b>LMB</b> / <b>SWING</b> at oak trees, supply crates, brick pallets and scrap cars to gather wood, brick and metal. On controller, press <b>Y / Triangle</b> in build mode to switch to the pickaxe. Every outer chunk has resources, and the core precinct has nodes near spawn and the flags. You can also break your own pieces with the pickaxe.</li><li><b>Damage:</b> bullets, rockets, vehicle cannons, explosions and vehicle rams damage build pieces. Destroyed pieces and harvested nodes disappear from the world, collision and radar.</li><li><b>Bots &amp; vehicles:</b> bots cannot see, shoot or move through solid builds; they path around walls and shoot or break a piece that blocks them. Vehicles cannot drive through ground-level walls, floors or stairs and ram them at speed. Outer-city buildings and props block movement, shots and sight in every chunk, loaded or not.</li></ul></section>
          <section class="man-card"><h3>KEYBOARD & MOUSE</h3><table class="key-table">${keyRows.map(([a, c]) => `<tr><td>${esc(a)}</td><td><kbd>${c}</kbd></td></tr>`).join('')}</table><p class="man-note">All keys except fire and aim can be rebound in Settings → Controls. The camera sits over your shoulder; the reticle in the centre of the screen is where your shots land. Click the game view to lock the mouse; the first click only captures the mouse and does not fire or aim. If the browser cannot lock the mouse, mouse look still works without holding aim. <kbd>${k('pause')}</kbd> releases the mouse.</p></section>
          <section class="man-card"><h3>TOUCH CONTROLS</h3><ul class="man-list"><li><b>Left stick</b> moves. Push full forward to auto-sprint; double-tap <b>RUN</b> for tactical sprint. Drag right to look, or anywhere on the empty screen. <b>JUMP</b> at a low ledge to mantle.</li><li><b>FIRE</b> (large button) shoots. <b>AIM</b> aims down sights. <b>RELOAD</b>, <b>JUMP</b>, <b>CROUCH</b> and <b>USE</b> sit beside it. <b>USE</b> also holds objectives.</li><li><b>L / R</b> lean around corners. <b>SWAP</b> changes weapon. <b>LIGHT</b>, <b>NVG</b>, <b>FLASH</b>, <b>ORDER</b>, <b>MED</b> and <b>RUN</b> are the left-side utility buttons.</li><li><b>BUILD</b> and <b>PICK</b> sit above the right-hand buttons. In build mode the piece bar shows <b>WALL</b>, <b>FLOOR</b>, <b>STAIRS</b>, <b>ROOF</b>, <b>ROT</b> and <b>EDIT</b>; <b>FIRE</b> becomes <b>PLACE</b> and <b>AIM</b> becomes <b>MAT</b>. In wall edit mode <b>FIRE</b> becomes <b>SELECT</b>, <b>ROT</b> becomes <b>RESET</b> and <b>EDIT</b> becomes <b>OK</b>. With the pickaxe, <b>FIRE</b> becomes <b>SWING</b>.</li><li>Aim assist is ON for touch and controller: sticky slowdown near suspects, gentle magnetism and bullet pull. Strength and slowdown are adjustable in Settings → Controls.</li><li>Mirror the layout with <b>Left-handed layout</b>, enlarge buttons with <b>Touch control size</b>. Force touch controls on any device via <b>Input Method → Touch Controls</b>.</li></ul></section>
          <section class="man-card"><h3>CONTROLLER</h3><ul class="man-list"><li><b>Menus:</b> <b>D-pad</b> or <b>left stick</b> moves the highlight · <b>A</b> selects · <b>B</b> goes back. On sliders and dropdowns, left and right change the value.</li><li><b>Left stick</b> move · <b>Right stick</b> look. <b>L3</b> sprint (double-tap for tactical sprint), <b>R3</b> crouch / slide, <b>RB</b> melee, <b>A</b> jump / mantle.</li>
<li>Default combat layout: <b>RT</b> fire · <b>LT</b> aim · <b>A</b> jump · <b>B / Circle</b> build mode · <b>X</b> reload · <b>Y</b> interact · <b>LB</b> flashbang · <b>RB</b> melee · <b>R3</b> crouch / slide · <b>D-pad</b> up light, down night vision, left weapon swap, right medkit · <b>Back</b> scoreboard · <b>Start</b> pause.</li>
<li><b>Building (Builder Pro style):</b> press <b>B / Circle</b> to toggle build mode. In build mode: <b>RT</b> wall, <b>RB</b> floor, <b>LT</b> stairs, <b>LB</b> roof — tap to select, tap again or hold to place and turbo-build. <b>R3</b> rotates, <b>D-pad Left</b> changes material, <b>Y / Triangle</b> switches to the pickaxe and <b>B / Circle</b> exits build mode. Hold <b>B / Circle</b> while aiming at your wall to enter edit mode: <b>RT</b> selects or drags tiles, <b>B / Circle</b> confirms and <b>R3</b> resets all tiles.</li><li>Change any combat button in <b>Settings → Controls → Controller Bindings</b>. Press REBIND, then press the button you want. <b>Start</b> or <b>ESC</b> cancels. The two sticks stay fixed to move and look.</li><li>Aim assist for controller and touch: slower look near suspects, a gentle pull toward them and bullet magnetism. Adjust Aim Assist Strength and Slowdown in Settings → Controls.</li></ul></section>
          <section class="man-card"><h3>FIELD GEAR & OPTIONAL BODYCAM</h3><ul class="man-list"><li><b>Weapon light (${k('flashlight')})</b> brightens interiors and reveals suspects, but makes you a target. <b>Night vision (${k('nightVision')})</b> boosts low-light interiors with green phosphor; toggle freely.</li><li><b>Flashbangs (${k('flashbang')})</b>: thrown, 1.35s fuse. Any hostile who sees the blast is stunned for 2–6 seconds. Don't stare at your own. If you are aiming at your own wall, that key edits the wall instead.</li><li><b>Self-aid medkit (${k('medkit')})</b>: once per life, +55 HP. Auto-injector gear triggers automatically the first time you would go down.</li><li><b>Movement:</b> crouch to shrink your profile and steady your aim. <b>Double-tap sprint</b> (or hold sprint while running forward) for a faster <b>tactical sprint</b> with a wider FOV and lowered weapon. Sprint + crouch slides; press jump during a slide to slide-jump with your momentum. Jump or run into low ledges to mantle. Lean with the lean keys shown above (Z/E by default; Q toggles build mode). Sprinting drains stamina; heavy armor slows you slightly.</li><li><b>Injury:</b> under 35 HP you slow down, your hands shake, sight desaturates and your heartbeat pounds in the audio. Health recovers slowly only up to 40 HP; find blue med packs and yellow ammo crates.</li></ul></section>
          <section class="man-card"><h3>SQUAD COMMANDS</h3><p>Your AI teammates (cyan chem-lights) follow you by default. Press <kbd>${k('command')}</kbd> / <b>ORDER</b> to cycle orders. A toast confirms each order:</p><ul class="man-list"><li><b>FOLLOW</b> — stay in formation around you.</li><li><b>HOLD</b> — hold this exact spot and cover their sector.</li><li><b>BREACH</b> — push forward and clear hostiles aggressively.</li><li><b>REGROUP</b> — break off and snap back to your side.</li></ul><p class="man-note">Allies open doors, revive nobody, but they do shoot, take cover angles and draw fire. In Night Siege they respawn beside you after 8 seconds. On controller, bind Squad order in Settings → Controls to use it.</p></section>
          <section class="man-card"><h3>HOSTILES & ATMOSPHERE</h3><ul class="man-list"><li><b>Riflemen</b> hold angles in bursts. <b>SMG rushers</b> close distance fast. <b>Shotgunners</b> shred you inside 10 metres. <b>Pipe wielders</b> sprint in to bludgeon you.</li><li><b>THE WARDEN</b> wears heavy armor and carries a cannon. Body shots tickle him: aim for the head, use flashbangs, keep moving.</li><li>Suspects hear gunshots and sprinting footsteps. They investigate, call nearby friends and return to their posts when they lose you.</li><li>Atmosphere events (flickers, whispers, power dips, stings) scale with <b>Horror Intensity</b> in Settings → Gameplay. Set it to Reduced or Off if you want pure tactics.</li></ul></section>
          <section class="man-card"><h3>CLEAN LOOK, OPTIONAL BODYCAM & SETTINGS</h3><p>The default look is clean and bright: semi-realistic models, saturated Fortnite-style lighting, soft shadows and no lens overlay. Want the raw feed? Turn on <b>Bodycam Filter</b> in Settings → Bodycam (Optional) to add lens distortion, chromatic aberration, film grain, scanlines, vignette, bloom, lens dirt, motion blur, colour grade, sway, bob, breathing and stamp elements. Every value is yours to tune.</p><p><b>Benchmark</b> only runs when you press it. In Settings → Performance, set a target and press <b>Run Benchmark</b>: the game flies the camera through the precinct with live effects, measures real frame times, tunes granular video and optional bodycam values to hold your target and marks the profile CUSTOM. Keep or revert the result.</p></section>
          <section class="man-card man-wide"><h3>FIELD TIPS</h3><div class="tips-row"><span>Aim for the head. Headshots deal 1.75×–2.35× damage and crack helmets.</span><span>Doors block bullets and sight. Open or breach a door before entering a closed room.</span><span>Yellow crates refill ammo and flashbangs. Blue boxes heal and refill your self-aid kit. All pickups respawn after 20 seconds.</span><span>In Night Siege, use the intermission to reload and collect pickups before the next wave; bosses arrive every fifth wave.</span><span>Radio subtitles show at the bottom. Listen for the click of a pump shotgun around a corner.</span><span>Hold Tab to see the scoreboard and confirm your squad is still standing.</span></div></section>
        </div>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ pause
  _renderPause() {
    const g = this.game;
    let hud = {}; try { hud = g.mode?.getHud ? g.mode.getHud(g) : {}; } catch { hud = {}; }
    const b = g.settings.controls.bindings || {};
    const k = (a) => esc(formatKeyName(b[a] || ''));
    return `<div class="screen pause-screen">
      <div class="pause-panel fortnite-panel">
        <div class="pause-top"><span class="rec-dot"></span> OPERATION PAUSED // SRT TEAM 7</div>
        <h2>PAUSED</h2>
        <div class="pause-mode"><span class="eyebrow">${esc(hud.mode === 'campaign' ? 'CAMPAIGN — MISSION ' + hud.missionCode : hud.modeName || 'SIMULATION')}</span><b>${esc(hud.objective || '')}</b><i>${esc(hud.sub || '')}</i></div>
        <div class="pause-btns">
          <button class="btn amber big" data-act="pause-resume" type="button">▶ RESUME OPERATION</button>
          <button class="btn" data-act="pause-settings" type="button">SETTINGS</button>
          <button class="btn" data-act="pause-restart" type="button">RESTART ${hud.mode === 'campaign' ? 'MISSION' : 'MATCH'}</button>
          <button class="btn danger" data-act="pause-abort" type="button">ABORT TO MAIN MENU</button>
        </div>
        ${g.input.device === 'touch' ? '<div class="pause-note">Tap RESUME to keep playing.</div>' : `<div class="pause-keys"><span><kbd>${k('pause')}</kbd> resume</span><span><kbd>${k('reload')}</kbd> reload</span><span><kbd>${k('interact')}</kbd> interact</span><span><kbd>${k('flashlight')}</kbd> light</span><span><kbd>${k('nightVision')}</kbd> NVG</span><span><kbd>${k('flashbang')}</kbd> flashbang</span></div>`}
        <div class="pause-note">Your match keeps running while paused in online rooms. In offline modes the simulation is frozen.</div>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ online
  _onlineState() {
    const on = this.game.online;
    return (on && on.state) ? on.state : { status: 'offline', rooms: [], room: null, you: null, error: '', busy: false, connected: false };
  }

  _onlineError(msg) { this._onlineLocalError = msg; this._onlineSig = ''; this.refreshOnline(); }

  _renderOnline() {
    const g = this.game, st = this._onlineState();
    const name = esc(g.profile.callsign || 'NIGHTWATCH 1-1');
    const head = `<header class="screen-head">
          <button class="back-btn" data-nav="home" type="button">◀ MAIN MENU</button>
          <div class="head-title"><span class="eyebrow">NETWORK OPERATIONS // ROOM RELAY</span><h2>ONLINE</h2></div>
          <div class="head-meta">${st.status === 'connected' ? '<span class="on-dot"></span> RELAY CONNECTED' : st.status === 'connecting' ? 'CONNECTING…' : 'RELAY OFFLINE'}<br><span>THIRD-PERSON PVP · CO-OP SIEGE</span></div>
        </header>`;
    let body = '';
    if (st.status !== 'connected') {
      body = `<div class="online-connect">
        <div class="oc-card fortnite-panel"><div class="oc-badge">NET</div><h3>${st.status === 'connecting' ? 'LINKING TO RELAY…' : 'SQUAD UP ONLINE'}</h3>
        <p>Host or join a private room and play with friends on the same relay in third-person. <b>PVP Deathmatch</b> puts humans on Alpha and Bravo with bot support. <b>Co-op Siege</b> puts up to four humans on one squad against waves, bosses and The Warden.</p>
        ${st.error ? `<div class="online-error">${esc(st.error)}</div>` : ''}
        <button class="btn amber big" data-act="online-connect" type="button">${st.status === 'connecting' ? 'CONNECTING…' : '▶ CONNECT TO RELAY'}</button>
        <div class="oc-note">Open this same page in another tab, browser or device to test with a second player. No account is needed.</div>
        <div class="ol-card" style="margin-top:14px;text-align:left"><div class="list-label">RELAY SERVER — OPTIONAL</div>
          <input class="ol-input" id="online-relay" maxlength="120" value="${esc(g.online?.relayUrl?.() || '')}" placeholder="wss://your-relay.example/ws" autocomplete="off" spellcheck="false">
          <div class="join-row" style="margin-top:8px"><button class="mini-btn" data-act="online-relay-save" type="button">SAVE &amp; CONNECT</button></div>
          <div class="oc-note">Leave empty on the web to use this page's relay. In the Android app, enter a relay you host with <b>node server.js</b> (for example ws://192.168.1.20:3001/ws).</div>
        </div></div>
      </div>`;
    } else if (!st.room) {
      const rooms = (st.rooms || []).map((r) => `<button class="room-row" data-act="online-join-room" data-code="${esc(r.code)}" type="button" ${r.inProgress ? 'disabled' : ''}>
          <span class="rr-code">${esc(r.code)}</span><span class="rr-mode">${r.mode === 'coop' ? 'CO-OP SIEGE' : 'PVP DEATHMATCH'}</span><span class="rr-players">${r.players}/${r.maxPlayers} OPERATORS</span><span class="rr-state">${r.inProgress ? 'IN PROGRESS' : 'OPEN — JOIN ▶'}</span></button>`).join('');
      body = `<div class="online-lobby">
        <div class="ol-left">
          <div class="ol-card fortnite-panel"><div class="list-label">YOUR CALLSIGN</div><input class="ol-input" id="online-name" maxlength="20" value="${name}" placeholder="NIGHTWATCH 1-1" autocomplete="off" spellcheck="false">
            <div class="list-label" style="margin-top:18px">CREATE A ROOM</div>
            <label class="ol-lab">MODE<select id="online-mode"><option value="pvp">PVP — TEAM DEATHMATCH (up to 8)</option><option value="coop">CO-OP — NIGHT SIEGE (up to 4)</option></select></label>
            <label class="ol-lab">MAX PLAYERS<select id="online-max"><option value="2">2</option><option value="3">3</option><option value="4" selected>4</option><option value="5">5</option><option value="6">6</option><option value="7">7</option><option value="8">8</option></select></label>
            <button class="btn amber" data-act="online-create" type="button">CREATE ROOM</button>
          </div>
          <div class="ol-card fortnite-panel"><div class="list-label">JOIN WITH A CODE</div>
            <div class="join-row"><input class="ol-input code" id="online-code" maxlength="4" placeholder="ABCD" autocomplete="off" spellcheck="false"><button class="btn amber" data-act="online-join" type="button">JOIN ▶</button></div>
            ${this._onlineLocalError ? `<div class="online-error">${esc(this._onlineLocalError)}</div>` : ''}
            ${st.error ? `<div class="online-error">${esc(st.error)}</div>` : ''}
          </div>
        </div>
        <div class="ol-right">
          <div class="ol-rooms-head"><div class="list-label">OPEN ROOMS</div><button class="mini-btn" data-act="online-refresh" type="button">↻ REFRESH</button></div>
          <div class="room-list">${rooms || '<div class="room-empty">No open rooms right now. Create one and share the 4-letter code with your squad.</div>'}</div>
          <div class="ol-help"><b>HOW IT WORKS</b><span>The room host runs the match. Everyone else connects to the host through this relay. Room code is 4 letters. PvP teams: Alpha = host, Bravo = challengers, with AI bots filling both sides to 4 v 4. Co-op Siege: everyone defends the precinct together with host-controlled waves.</span></div>
        </div>
      </div>`;
    } else {
      const room = st.room; const host = room.hostId === st.you;
      const players = room.players.map((p) => `<div class="room-player ${p.id === st.you ? 'me' : ''}"><span class="rp-dot ${p.id === room.hostId || p.ready ? 'ready' : ''}"></span><b>${esc(p.name)}</b>${p.id === room.hostId ? '<i class="rp-host">HOST</i>' : ''}${p.id === st.you ? '<i class="rp-you">YOU</i>' : ''}${p.id === room.hostId ? '' : `<span class="rp-ready">${p.ready ? 'READY' : 'NOT READY'}</span>`}</div>`).join('');
      const me = room.players.find((p) => p.id === st.you);
      const allReady = room.players.every((p) => p.id === room.hostId || p.ready);
      body = `<div class="room-view">
        <div class="rv-main">
          <div class="rv-mode">${room.mode === 'coop' ? 'CO-OP NIGHT SIEGE' : 'PVP TEAM DEATHMATCH'}</div>
          <div class="rv-code-row"><span class="eyebrow">ROOM CODE</span><div class="rv-code">${esc(room.code)}</div><button class="mini-btn" data-act="online-copy" type="button">COPY CODE</button></div>
          <div class="room-players"><div class="list-label">SQUAD — ${room.players.length}/${room.maxPlayers}</div>${players}</div>
          ${st.error ? `<div class="online-error">${esc(st.error)}</div>` : ''}
          <div class="rv-btns">
            ${host ? `<button class="btn amber big" data-act="online-start" type="button" ${allReady ? '' : ''}>▶ START MATCH</button>` : `<button class="btn amber big" data-act="online-ready" type="button">${me?.ready ? '✓ READY — WAITING FOR HOST' : 'MARK READY'}</button>`}
            <button class="btn danger" data-act="online-leave" type="button">LEAVE ROOM</button>
          </div>
          <div class="rv-note">${host ? (allReady ? 'Everyone is ready. Start the match when you are.' : 'You can start now — unready players will still spawn in. Wait for READY for a fair start.') : 'The host starts the match. Press MARK READY when you are set.'}</div>
        </div>
        <aside class="rv-side"><b>${room.mode === 'coop' ? 'CO-OP SIEGE BRIEF' : 'PVP BRIEF'}</b>${room.mode === 'coop' ? '<p>Up to four humans hold the precinct against escalating waves. Every 5th wave brings The Warden. AI allies help. Host controls waves and enemies; your hits are confirmed by the host.</p>' : '<p>Third-person Team Deathmatch across the whole precinct. Alpha squad includes the host; Bravo squad includes the joining players; bots fill both sides to 4 v 4. First squad to 45 eliminations wins. Host simulates the match.</p>'}<p class="rv-tip">Keep this tab in the foreground. Input: WASD + mouse, touch or controller — the same as offline play.</p></aside>
      </div>`;
    }
    return `<div class="screen online-screen"><div class="screen-inner">${head}<div class="mode-badges"><span class="mode-badge">THIRD-PERSON PVP</span><span class="mode-badge">CO-OP SIEGE</span><span class="mode-badge">PRIVATE ROOM CODES</span></div>${body}</div></div>`;
  }

  refreshOnline() {
    if (this.screen !== 'online') return;
    const st = this._onlineState();
    let sig = '';
    try { sig = JSON.stringify({ status: st.status, you: st.you, room: st.room, rooms: st.rooms, error: st.error, le: this._onlineLocalError || '' }); } catch { sig = String(Math.random()); }
    if (sig === this._onlineSig) return;
    const active = document.activeElement;
    // Keep typing focus inside callsign/code inputs; render as soon as focus leaves so room changes are never skipped.
    if (active && ['online-name', 'online-code', 'online-relay'].includes(active.id)) {
      if (this._onlineBlurEl !== active) {
        this._onlineBlurEl = active;
        active.addEventListener('blur', (e) => {
          if (this._onlineBlurEl === active) this._onlineBlurEl = null;
          // If focus moves to a button or field on this screen, let that click finish; it handles its own refresh.
          const rt = e.relatedTarget;
          if (rt && rt.closest && rt.closest('#screen-root') && rt.closest('button, a, input, select, textarea')) return;
          this.refreshOnline();
        }, { once: true });
      }
      return;
    }
    this._onlineSig = sig;
    this.screenRoot.innerHTML = this._renderOnline();
  }

  // ------------------------------------------------------------------ controller / gamepad UI
  isCapturingInput() { return !!(this.bindingCapture || this.padCapture); }

  _padCandidates() {
    const root = this.screen === 'benchmark' ? this.modalRoot : this.screenRoot;
    const nodes = root.querySelectorAll('button:not([disabled]), select:not([disabled]), input[type=range]:not([disabled])');
    const out = [];
    for (const el of nodes) {
      if (el.closest('[hidden]') || (!el.closest('.bench-overlay') && el.closest('.modal-back'))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      out.push(el);
    }
    return out;
  }

  _padDefaultFocus() {
    if (this.screen === 'benchmark') {
      // While the benchmark runs the overlay has no buttons; never focus controls behind the modal.
      const b = this.modalRoot.querySelector('.bench-overlay button:not([disabled])');
      if (b) { const r = b.getBoundingClientRect(); if (r.width > 2 && r.height > 2) return b; }
      return null;
    }
    const prefs = ['.tile-campaign', '.btn.amber.big:not([disabled])', '.set-tab.on', '.btn.amber:not([disabled])', 'button:not([disabled])', 'select:not([disabled])', 'input[type=range]:not([disabled])'];
    for (const sel of prefs) {
      const el = this.screenRoot.querySelector(sel);
      if (!el || el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) return el;
    }
    return this._padCandidates()[0] || null;
  }

  _padSetFocus(el, sound = false) {
    if (!el) return;
    if (this._padFocusEl && this._padFocusEl !== el) this._padFocusEl.classList.remove('pad-focus');
    this._padFocusEl = el;
    document.body.classList.add('pad-nav');
    el.classList.add('pad-focus');
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* ignore */ }
    if (sound) this.game.audio?.playUi?.('click');
  }

  _padEnsureFocus() {
    if (this.screen === 'benchmark') {
      if (!this._padFocusEl || !document.contains(this._padFocusEl) || !this._padFocusEl.closest('.bench-overlay')) {
        if (this._padFocusEl) this._padFocusEl.classList.remove('pad-focus');
        this._padFocusEl = null;
        this._padSetFocus(this._padDefaultFocus());
      }
      return this._padFocusEl;
    }
    if (!this._padFocusEl || !document.contains(this._padFocusEl) || !this._padFocusEl.closest('#screen-root')) {
      this._padSetFocus(this._padDefaultFocus());
    }
    return this._padFocusEl;
  }

  _padMove(dir) {
    const cur = this._padEnsureFocus();
    if (!cur) return;
    const cands = this._padCandidates().filter((el) => el !== cur);
    if (!cands.length) return;
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    let best = null, bestScore = Infinity;
    for (const el of cands) {
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
      const rx = ex - cx, ry = ey - cy;
      const forward = rx * dx + ry * dy;
      if (forward < 6) continue;
      const perp = Math.abs(rx * dy - ry * dx);
      const score = forward + perp * 2.4;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) this._padSetFocus(best, true);
  }

  _padAdjust(el, stepDir) {
    if (!el) return;
    if (el.tagName === 'SELECT') {
      const opts = el.options || [];
      const idx = Math.max(0, Math.min(opts.length - 1, el.selectedIndex + stepDir));
      if (idx === el.selectedIndex) return;
      el.selectedIndex = idx;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el.tagName === 'INPUT' && el.type === 'range') {
      const step = Number(el.step) || 1;
      const min = Number(el.min), max = Number(el.max);
      const next = Math.max(min, Math.min(max, Number(el.value) + step * stepDir));
      if (next === Number(el.value)) return;
      el.value = String(next);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  _padHandleDir(dir) {
    const el = this._padEnsureFocus();
    if (el && (dir === 'left' || dir === 'right')) {
      if (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type === 'range')) {
        this._padAdjust(el, dir === 'right' ? 1 : -1);
        return;
      }
    }
    this._padMove(dir);
  }

  _padBack() {
    if (this.padCapture || this.bindingCapture) {
      this.padCapture = null; this.bindingCapture = null; this._rerenderSettings(); return;
    }
    const scr = this.screen;
    if (scr === 'home' || scr === 'game' || scr === 'benchmark') return;
    if (scr === 'settings') { this.game.audio?.playUi?.('back'); this._settingsBack(); return; }
    if (scr === 'pause') { this.game.resume(); return; }
    if (scr === 'after') { this._handleAction('after-menu', { dataset: {} }); return; }
    if (scr === 'online') {
      if (this.game.online?.state?.room) this.game.online.leave();
      else { this.game.audio?.playUi?.('back'); this.showScreen('home'); }
      return;
    }
    this.game.audio?.playUi?.('back');
    this.showScreen('home');
  }

  padTick(dt = 0.016) {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch { pads = []; }
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { this._padPrev = []; this._padStickDir = null; return; }
    const buttons = gp.buttons || [];
    const isDown = (i) => { const b = buttons[i]; return !!(b && (b.pressed || (b.value !== undefined && b.value > 0.5))); };
    const prev = this._padPrev || [];
    const downNow = (i) => isDown(i) && !prev[i];
    const nextPrev = [];
    for (let i = 0; i < buttons.length; i++) nextPrev[i] = isDown(i);

    if (this.padCapture) {
      if (downNow(9)) { this.padCapture = null; this._rerenderSettings(); this._padPrev = nextPrev; return; }
      let pressed = -1;
      for (let i = 0; i < buttons.length; i++) { if (downNow(i)) { pressed = i; break; } }
      if (pressed >= 0) {
        const action = this.padCapture;
        this.padCapture = null;
        this.game.rebindPadButton(action, pressed);
        this._rerenderSettings();
        this.game.audio?.playUi?.('confirm');
      }
      this._padPrev = nextPrev;
      return;
    }
    this._padPrev = nextPrev;
    if (this.screen === 'game') return;

    if (downNow(12)) this._padHandleDir('up');
    if (downNow(13)) this._padHandleDir('down');
    if (downNow(14)) this._padHandleDir('left');
    if (downNow(15)) this._padHandleDir('right');

    const ax = gp.axes?.[0] || 0, ay = gp.axes?.[1] || 0;
    const dz = 0.55;
    let sx = Math.abs(ax) > dz ? Math.sign(ax) : 0;
    let sy = Math.abs(ay) > dz ? Math.sign(ay) : 0;
    if (Math.abs(ax) > Math.abs(ay) * 1.15) sy = 0;
    else if (Math.abs(ay) > Math.abs(ax) * 1.15) sx = 0;
    const sdir = sx > 0 ? 'right' : sx < 0 ? 'left' : sy > 0 ? 'down' : sy < 0 ? 'up' : null;
    this._padStickT -= dt;
    if (sdir) {
      if (sdir !== this._padStickDir) { this._padStickDir = sdir; this._padStickT = 0.38; this._padHandleDir(sdir); }
      else if (this._padStickT <= 0) { this._padStickT = 0.14; this._padHandleDir(sdir); }
    } else { this._padStickDir = null; this._padStickT = 0; }

    if (downNow(0)) {
      const el = this._padEnsureFocus();
      if (el) {
        if (el.tagName !== 'SELECT' && !(el.tagName === 'INPUT' && el.type === 'range')) el.click();
        else this._padSetFocus(el);
      }
    }
    if (downNow(1) && this.screen !== 'benchmark') this._padBack();
  }

  // ------------------------------------------------------------------ misc
  tick(dt, game) {
    if (this.screen === 'home') {
      this.clockT += dt; this.tickT += dt;
      if (this.clockT > 0.2) {
        this.clockT = 0;
        const el = this.root.querySelector('#home-clock');
        if (el) { const s = 14 * 3600 + 13 * 60 + Math.floor(game.time); el.textContent = `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
      }
      if (this.tickT > 6) {
        this.tickT = 0; this.tickerIdx = (this.tickerIdx + 1) % TICKER_LINES.length;
        const el = this.root.querySelector('#ticker-text');
        if (el) { el.classList.add('fade'); setTimeout(() => { const e2 = this.root.querySelector('#ticker-text'); if (e2) { e2.textContent = TICKER_LINES[this.tickerIdx % TICKER_LINES.length]; e2.classList.remove('fade'); } }, 220); }
      }
    }
  }

  updateDevice(device, inGame) {
    const show = !!inGame && device === 'touch' && this.game.state === 'playing';
    this.touch.setVisible(show);
    if (show) { this.touch.setLeftHanded(!!this.game.settings.controls.leftHanded); this.touch.setScale(this.game.settings.controls.touchSize || 1); }
  }

  toast(msg) { this._toast(msg); }

  _toast(msg) {
    let el = this.root.querySelector('#ui-toast');
    if (!el) { el = document.createElement('div'); el.id = 'ui-toast'; el.className = 'ui-toast'; this.root.appendChild(el); }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ------------------------------------------------------------------ after-action review
  showAfter(info) {
    this.lastMatchInfo = info;
    this._onlineSig = '';
    this.showScreen('after');
  }

  _renderAfter() {
    const info = this.lastMatchInfo;
    if (!info) return `<div class="screen after-screen"><div class="screen-inner"><button class="back-btn" data-nav="home" type="button">◀ MAIN MENU</button></div></div>`;
    const resultLabel = info.result === 'victory' ? 'VICTORY' : info.result === 'draw' ? 'DRAW' : info.result === 'defeat' ? 'DEFEAT' : 'REVIEW';
    const xp = info.xp || { gained: 0, items: [], rankBefore: info.rankBefore, rankAfter: info.rankAfter || info.rankBefore, beforeXp: 0, afterXp: 0 };
    const stats = (info.stats || []).map((s) => `<div class="aar-stat"><span>${esc(s.label)}</span><b>${esc(s.value)}</b>${s.sub ? `<i>${esc(s.sub)}</i>` : ''}</div>`).join('');
    const xpItems = (xp.items || []).map((x) => `<div class="xp-item"><span>${esc(x.label)}</span><b>+${x.amount}</b></div>`).join('');
    const unlocks = (info.unlocks || []).length ? `<div class="aar-unlocks"><b>NEW UNLOCKS</b>${info.unlocks.map((u) => `<span>★ ${esc(u)}</span>`).join('')}</div>` : '';
    const footage = info.footage || { frames: [], events: [] };
    const hasFrames = footage.frames && footage.frames.length > 0;
    // Keep the most recent events so late kills and MISSION COMPLETE are visible and clickable.
    const eventList = (footage.events || []).slice(-14).map((ev, i) => {
      const idx = hasFrames ? Math.min(footage.frames.length - 1, Math.max(0, Math.floor(ev.t / Math.max(0.1, info.duration || footage.duration || 1) * (footage.frames.length - 1)))) : 0;
      return `<button class="aar-ev ${esc(ev.kind || '')}" data-act="aar-goto" data-idx="${idx}" type="button"><span>${fmtTime(ev.t)}</span>${esc(ev.label)}</button>`;
    }).join('');
    const ra = xp.rankAfter, rb = xp.rankBefore;
    const rankHtml = ra ? `<div class="aar-rank"><div class="rank-badge"><span>${ra.rank}</span></div><div class="ar-info"><span class="eyebrow">${xp.leveledUp ? 'RANK PROMOTION' : 'SERVICE RECORD'}</span><b>${ra.name}${xp.leveledUp ? ` <i class="promo">↑ PROMOTED</i>` : ''}</b><div class="xp-bar"><i style="width:${Math.round((ra.progress || 0) * 100)}%"></i></div><span class="ar-xp">${(xp.afterXp ?? 0).toLocaleString()} XP${ra.next ? ` · ${ra.intoNext}/${ra.needed} TO ${ra.next.name}` : ' · MAX RANK'}</span></div></div>` : '';
    return `<div class="screen after-screen ${info.result}">
      <div class="screen-inner after-inner fortnite-panel">
        <header class="aar-head">
          <div class="aar-res"><span class="eyebrow">AFTER-ACTION REVIEW // MISSION REPORT</span><h2 class="res-${info.result}">${resultLabel}</h2><div class="aar-mode">${esc(info.modeName || '')}${info.missionCode ? ` · M${info.missionCode}` : ''}</div></div>
          <div class="aar-head-r"><span class="rec-dot"></span> SRT TEAM 7 · INCIDENT ${new Date().toISOString().slice(0, 10)}<br><span>REPLAY BUFFER: ${footage.frames?.length || 0} FRAMES · ${footage.events?.length || 0} EVENTS</span></div>
        </header>
        <div class="aar-grid">
          <div class="aar-left">
            <div class="aar-stats">${stats}</div>
            <div class="aar-xp fortnite-panel"><h3>XP & PROGRESSION</h3><div class="aar-xp-row"><div class="xp-gain"><span>EARNED THIS TOUR</span><b>+${xp.gained || 0} XP</b></div><div class="xp-items">${xpItems || '<div class="xp-item"><span>No XP awarded</span><b></b></div>'}</div></div>${unlocks}${rankHtml}</div>
            <div class="aar-btns">
              ${info.canRetry ? `<button class="btn amber big" data-act="after-retry" type="button">↻ ${esc(info.retryLabel || 'RETRY')}</button>` : ''}
              <button class="btn" data-act="after-go" data-screen="${esc(info.changeScreen || 'freeplay')}" type="button">${esc(info.changeLabel || 'CHANGE MODE')}</button>
              <button class="btn danger" data-act="after-menu" type="button">MAIN MENU</button>
            </div>
          </div>
          <div class="aar-right">
            <div class="aar-foot-head"><span class="list-label">ACTION REPLAY // AUTO-REVIEW</span><span class="aar-live" id="aar-status">REVIEW READY</span></div>
            <div class="aar-player">
              ${hasFrames ? `<img id="aar-frame" alt="Captured action frame">` : `<div class="aar-empty">NO FRAMES CAPTURED<br><span>Replay is recorded while you play.</span></div>`}
              <div class="aar-overlay"><span class="rec-dot"></span> REPLAY <span id="aar-tc">T+00:00</span><span id="aar-label"></span></div>
            </div>
            <div class="aar-ctrls">
              <button class="mini-btn" id="aar-play-btn" data-act="aar-play" type="button" ${footage.frames && footage.frames.length > 1 ? '' : 'disabled'}>${footage.frames && footage.frames.length > 1 ? '❚❚ PAUSE' : '▶ PLAY'}</button>
              <input id="aar-scrub" type="range" min="0" max="${Math.max(0, (footage.frames?.length || 1) - 1)}" value="0" step="1" ${footage.frames && footage.frames.length > 1 ? '' : 'disabled'}>
              <span id="aar-count">1/${Math.max(1, footage.frames?.length || 1)}</span>
            </div>
            <div class="aar-evlist"><div class="list-label">EVENT LOG — CLICK TO JUMP</div><div class="aar-events">${eventList || '<span class="aar-noev">No notable events recorded.</span>'}</div></div>
            <div class="aar-tools"><button class="mini-btn" data-act="aar-export" type="button" ${hasFrames ? '' : 'disabled'}>EXPORT KEYFRAME</button><button class="mini-btn" data-act="aar-save" type="button">SAVE REVIEW</button><span id="aar-saved"></span></div>
          </div>
        </div>
        <div class="aar-note">Replay is a low-resolution auto-review captured every few seconds and around key events. It stays on this device.</div>
      </div>
    </div>`;
  }

  _startAar() {
    this._stopAar();
    const info = this.lastMatchInfo;
    const f = info?.footage;
    if (!f || !f.frames || f.frames.length === 0) { this.aar = null; return; }
    this.aar = { frames: f.frames, events: f.events || [], idx: 0, playing: f.frames.length > 1 };
    this._aarRenderFrame();
    if (this.aar.playing) this._aarTimer = setInterval(() => {
      if (!this.aar) return;
      if (this.aar.idx < this.aar.frames.length - 1) this.aar.idx++;
      else { this.aar.playing = false; this._stopAar(); }
      this._aarRenderFrame();
    }, 700);
  }
  _stopAar() { if (this._aarTimer) { clearInterval(this._aarTimer); this._aarTimer = null; } if (this.aar) this.aar.playing = false; }
  _toggleAar() {
    if (!this.aar) return;
    if (this.aar.playing) { this._stopAar(); }
    else {
      if (this.aar.idx >= this.aar.frames.length - 1) this.aar.idx = 0;
      // A single frame cannot play; keep the button/status consistent instead of showing PAUSE forever.
      this.aar.playing = this.aar.frames.length > 1;
      if (this.aar.frames.length > 1) this._aarTimer = setInterval(() => {
        if (!this.aar) return;
        if (this.aar.idx < this.aar.frames.length - 1) this.aar.idx++;
        else { this.aar.playing = false; this._stopAar(); }
        this._aarRenderFrame();
      }, 700);
    }
    this._aarRenderFrame();
  }
  _aarRenderFrame() {
    if (!this.aar) return;
    const a = this.aar, fr = a.frames[a.idx];
    const img = this.root.querySelector('#aar-frame');
    if (img && fr) img.src = fr.url;
    const tc = this.root.querySelector('#aar-tc'); if (tc && fr) tc.textContent = `T+${fmtTime(fr.t)}`;
    const lab = this.root.querySelector('#aar-label'); if (lab && fr) lab.textContent = fr.label ? `// ${fr.label}` : '';
    const sc = this.root.querySelector('#aar-scrub'); if (sc) sc.value = String(a.idx);
    const cnt = this.root.querySelector('#aar-count'); if (cnt) cnt.textContent = `${a.idx + 1}/${a.frames.length}`;
    const btn = this.root.querySelector('#aar-play-btn'); if (btn) btn.textContent = a.playing ? '❚❚ PAUSE' : '▶ PLAY';
    const st = this.root.querySelector('#aar-status'); if (st) st.textContent = a.playing ? 'PLAYING' : 'PAUSED';
  }
  _exportAarFrame() {
    if (!this.aar) return;
    const fr = this.aar.frames[this.aar.idx];
    try {
      const a = document.createElement('a'); a.href = fr.url; a.download = `nightwatch-review-${Math.round(fr.t)}s.png`; document.body.appendChild(a); a.click(); a.remove();
      this._toast('KEYFRAME EXPORTED');
    } catch { this._toast('EXPORT NOT SUPPORTED'); }
  }
  _saveAar() {
    const info = this.lastMatchInfo; if (!info) return;
    try {
      const key = 'nw13_saved_reviews_v1';
      const arr = JSON.parse(localStorage.getItem(key) || '[]');
      arr.push({ savedAt: Date.now(), result: info.result, mode: info.modeName, stats: (info.stats || []).slice(0, 6), frames: (info.footage?.frames || []).slice(0, 3) });
      while (arr.length > 6) arr.shift();
      localStorage.setItem(key, JSON.stringify(arr));
      const el = this.root.querySelector('#aar-saved'); if (el) el.textContent = `SAVED TO DEVICE (${arr.length} REVIEW${arr.length === 1 ? '' : 'S'})`;
      this._toast('REVIEW SAVED');
    } catch { this._toast('STORAGE FULL — REVIEW NOT SAVED'); }
  }

  // ------------------------------------------------------------------ benchmark overlay
  showBenchmark(view) {
    // Keep the screen behind the overlay out of the tab order while the benchmark dialog is open.
    this.screenRoot.inert = !!view;
    if (!view) { this.modalRoot.innerHTML = ''; return; }
    this.screen = 'benchmark';
    document.body.dataset.screen = 'benchmark';
    this.hud.setActive(false);
    this.touch.setVisible(false);
    const shade = this.root.querySelector('#menu-shade'); if (shade) shade.style.display = 'none';
    if (view.phase === 'running') {
      const pct = Math.round((view.progress || 0) * 100);
      this.modalRoot.innerHTML = `<div class="bench-overlay">
        <div class="bench-panel running fortnite-panel">
          <div class="bp-kicker"><span class="rec-dot"></span> SRT-7 // DEVICE BENCHMARK IN PROGRESS</div>
          <h2>MEASURING PERFORMANCE</h2>
          <div class="bp-step">${esc(view.step || 'Preparing camera rig…')}</div>
          <div class="bp-big"><span id="bench-live-fps">${view.currentFps !== undefined ? Math.round(view.currentFps) : '--'}</span><i>FPS LIVE</i><b>${view.avgFps ? Math.round(view.avgFps) : '--'} AVG</b></div>
          <div class="bp-bar"><i style="width:${pct}%"></i></div>
          <div class="bp-bar-row"><span>PASS ${view.pass || 1}${view.passes ? ' / ' + view.passes : ''}</span><span>${pct}% · TARGET ${view.target || 30} FPS</span></div>
          <div class="bp-note">${esc(view.note || 'Flying through the precinct with live effects. Do not close this tab. The benchmark adjusts settings only after measuring real frame times.')}</div>
        </div>
      </div>`;
    } else if (view.phase === 'done') {
      const r = view.result;
      const rows = (r.rows || []).map((row) => `<tr><td>${esc(row.label)}</td><td>${esc(row.before)}</td><td class="${row.before !== row.after ? 'chg' : ''}">${esc(row.after)}</td></tr>`).join('');
      this.modalRoot.innerHTML = `<div class="bench-overlay">
        <div class="bench-panel done fortnite-panel">
          <div class="bp-kicker"><span class="rec-dot"></span> SRT-7 // BENCHMARK COMPLETE</div>
          <h2>DEVICE REPORT</h2>
          <div class="bp-result-top ${r.passed ? 'ok' : 'warn'}"><div><span>BEFORE</span><b>${Math.round(r.avgBefore)} FPS</b><i>1% LOW ${Math.round(r.lowBefore)}</i></div><div class="bp-arrow">▶</div><div><span>AFTER TUNING</span><b>${Math.round(r.avgAfter)} FPS</b><i>1% LOW ${Math.round(r.lowAfter)}</i></div><div class="bp-verdict"><span>TARGET ${r.target} FPS</span><b>${r.passed ? 'TARGET MET' : 'BEST EFFORT'}</b><i>${r.passed ? 'QUALITY ADJUSTED TO HOLD PLAYABLE SPEED' : 'DEVICE BELOW TARGET EVEN AT LOWEST SAFE SETTINGS'}</i></div></div>
          <table class="bp-table"><thead><tr><th>SETTING</th><th>BEFORE</th><th>AFTER ${r.changed > 0 ? '(CUSTOM)' : '(UNCHANGED)'}</th></tr></thead><tbody>${rows}</tbody></table>
          ${(r.notes && r.notes.length) ? `<div class="bp-notes">${r.notes.map((n) => `<span>◆ ${esc(n)}</span>`).join('')}</div>` : ''}
          <div class="bp-btns"><button class="btn amber big" data-act="bench-apply" type="button">✓ KEEP TUNED SETTINGS</button><button class="btn" data-act="bench-revert" type="button">REVERT TO BEFORE</button></div>
          <div class="bp-note">${r.changed > 0 ? 'Tuned values are granular and marked CUSTOM — open Settings to change any of them. Nothing is locked to a preset.' : 'Every value remains editable in Settings.'}</div>
        </div>
      </div>`;
    } else {
      this.modalRoot.innerHTML = `<div class="bench-overlay"><div class="bench-panel done"><div class="bp-kicker">BENCHMARK</div><h2>BENCHMARK FAILED</h2><div class="bp-step">${esc(view.error || 'Unknown error')}</div><div class="bp-btns"><button class="btn amber" data-act="bench-revert" type="button">CLOSE</button></div></div></div>`;
    }
  }
}

function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }
function fmtTime(sec) { sec = Math.max(0, Math.round(sec)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }
