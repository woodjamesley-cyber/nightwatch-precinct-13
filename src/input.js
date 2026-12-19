// Unified input: keyboard + mouse (pointer lock), touch controls (driven by HUD), and Gamepad API.
import { DEFAULT_BINDINGS, DEFAULT_PAD_BINDINGS } from './config.js';

const ACTIONS = [
  'forward', 'back', 'left', 'right', 'jump', 'sprint', 'crouch', 'reload', 'interact',
  'flashbang', 'flashlight', 'nightVision', 'command', 'leanLeft', 'leanRight', 'melee',
  'medkit', 'weapon1', 'weapon2', 'scoreboard', 'pause', 'fire', 'ads', 'swapWeapon',
  'buildMode', 'buildWall', 'buildFloor', 'buildStairs', 'buildRoof', 'buildRotate', 'buildEdit', 'harvest', 'buildMaterial',
];

function isEditable(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export class Input {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.enabled = false;
    this.keys = new Set();
    this.keyBuffer = new Set();
    this.rawPressed = new Set();
    this.mouseDown = [false, false, false];
    this.mouseBuffer = new Set();
    this.touchMap = new Map(); // pointerId -> action
    this.touchBuffer = new Set();
    this.moveStick = { x: 0, y: 0, active: false };
    this.lookDX = 0; this.lookDY = 0; this.frameLookDX = 0; this.frameLookDY = 0;
    this.lookSource = 'kbm';
    this.frameLookSource = 'kbm';
    this.pointerLocked = false;
    this.lockFailed = false;
    this.mouseInside = false;
    this.nativeCapture = false;
    this._nativeBridge = null;
    this._nativeSupported = false;
    this._nativeRequested = false;
    this._captureClick = false;
    this.down = {}; this.prev = {}; this.pressed = {};
    this.padDown = {}; this.padBuffer = new Set(); this.padPrev = {};
    this.pad = null; this.padConnected = false; this.padName = ''; this.padActive = false;
    this.adsValue = 0; this.fireValue = 0;
    this.activeDevice = 'kbm';
    this.touchCapable = false;
    this.onLockChange = null;
    this.onDeviceChange = null;
    this.onAnyAction = null;
    this._lastLookTime = 0;

    this.setBindings(settings.controls?.bindings || DEFAULT_BINDINGS);
    this.setPadBindings(settings.controls?.padBindings || DEFAULT_PAD_BINDINGS);
    this._bind();
    this._detectTouch();
    this._setupNativeBridge();
  }

  setBindings(bindings = {}) {
    this.bindings = { ...DEFAULT_BINDINGS, ...bindings };
    this.codeToActions = {};
    for (const [action, code] of Object.entries(this.bindings)) {
      if (!code) continue;
      (this.codeToActions[code] ||= []).push(action);
    }
  }

  setPadBindings(padBindings = {}) {
    this.padBindings = { ...DEFAULT_PAD_BINDINGS, ...padBindings };
  }

  setSettings(settings) {
    this.settings = settings;
    this.setBindings(settings.controls?.bindings || this.bindings);
    this.setPadBindings(settings.controls?.padBindings || this.padBindings);
  }

  _detectTouch() {
    try {
      const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      const touch = (navigator.maxTouchPoints || 0) > 0;
      this.touchCapable = !!(coarse && touch) || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
    } catch { this.touchCapable = false; }
    if (this.touchCapable) this.activeDevice = 'touch';
  }

  get device() {
    const mode = this.settings.controls?.inputMode || 'auto';
    if (mode === 'kbm' || mode === 'touch' || mode === 'controller') return mode;
    if (this.touchCapable && this.activeDevice === 'kbm' && !this._sawKbm) return 'touch';
    return this.activeDevice;
  }

  _setDevice(dev) {
    if (this.activeDevice !== dev) {
      this.activeDevice = dev;
      if (this.onDeviceChange) this.onDeviceChange(this.device);
    }
  }

  _noteMouseUse() {
    if (this.settings.controls?.inputMode === 'auto' && this.device !== 'kbm') {
      this._sawKbm = true;
      this._setDevice('kbm');
    }
  }

  _setupNativeBridge() {
    try {
      const bridge = window.NwMouse;
      if (!bridge) return;
      const supported = typeof bridge.isSupported === 'function' ? !!bridge.isSupported() : true;
      if (!supported) return;
      this._nativeBridge = bridge;
      this._nativeSupported = true;
      window.__nwMouseMove = (dx, dy) => {
        if (!this.enabled) return;
        if (!dx && !dy) return;
        this.lookDX += dx; this.lookDY += dy;
        this.lookSource = 'mouse';
        this._noteMouseUse();
      };
      window.__nwMouseButton = (button, down) => {
        if (!this.enabled) return;
        if (button === 0 || button === 2) {
          this.mouseDown[button] = !!down;
          if (down) this.mouseBuffer.add(button);
        }
      };
      window.__nwMouseCapture = (active) => {
        const on = !!active;
        const prevLocked = this.pointerLocked;
        const prevFailed = this.lockFailed;
        if (on) {
          this.nativeCapture = true; this.pointerLocked = true;
          this.lockFailed = false; this._nativeRequested = false; this._captureClick = false;
        } else {
          const failed = this._nativeRequested;
          this.nativeCapture = false; this.pointerLocked = false; this._nativeRequested = false;
          if (failed) this.lockFailed = true;
        }
        if (this.onLockChange && (prevLocked !== this.pointerLocked || prevFailed !== this.lockFailed)) {
          this.onLockChange(this.pointerLocked);
        }
      };
    } catch {
      this._nativeBridge = null;
      this._nativeSupported = false;
    }
  }

  _bind() {
    this._onKeyDown = (e) => {
      if (isEditable(e.target)) return;
      // OS key-repeat must never re-trigger a one-shot action (especially pause/resume).
      if (e.repeat) return;
      this.rawPressed.add(e.code);
      if (!this.enabled) return;
      this.keys.add(e.code);
      this.keyBuffer.add(e.code);
      if (!e.metaKey && !e.ctrlKey && !e.altKey && this.codeToActions[e.code]) e.preventDefault();
      if (this.settings.controls?.inputMode === 'auto') { this._sawKbm = true; this._setDevice('kbm'); }
    };
    this._onKeyUp = (e) => { this.keys.delete(e.code); };
    this._onBlur = () => {
      this.keys.clear(); this.mouseDown = [false, false, false]; this.padPrev = {};
      this.moveStick = { x: 0, y: 0, active: false }; this.touchMap.clear();
      this.keyBuffer.clear(); this.mouseBuffer.clear(); this.touchBuffer.clear(); this.padBuffer.clear(); this.rawPressed.clear();
      this.lookDX = 0; this.lookDY = 0;
      this._captureClick = false;
      if (this.nativeCapture || this._nativeRequested) {
        // Drop native capture state immediately so a missed release callback cannot
        // leave the next session stuck in captured mode.
        this._nativeRequested = false;
        this.nativeCapture = false; this.pointerLocked = false;
        try { this._nativeBridge?.releaseCapture?.(); } catch { /* ignore */ }
        // Tell the game the capture ended so pause-on-lock-loss and the cursor class stay in sync.
        this.onLockChange?.(false);
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);

    this._onMouseMoveDoc = (e) => {
      if (!this.enabled) return;
      if (this.nativeCapture) return;
      if (e.sourceCapabilities?.firesTouchEvents) return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (dx === 0 && dy === 0) return;
      this._noteMouseUse();
      if (!this.pointerLocked && !this.lockFailed) return;
      this.lookDX += dx; this.lookDY += dy;
      this.lookSource = 'mouse';
    };
    document.addEventListener('mousemove', this._onMouseMoveDoc);

    this._onMouseDown = (e) => {
      if (!this.enabled) return;
      if (this.nativeCapture) return; // native bridge owns buttons while captured
      if (e.target !== this.canvas) return;
      if (!e.sourceCapabilities?.firesTouchEvents) this._noteMouseUse();
      if (e.button === 0 || e.button === 2) {
        if (!this.pointerLocked && this.device === 'kbm') {
          const wasFailed = this.lockFailed;
          const wasNative = this.nativeCapture;
          this.requestLock();
          if (!wasFailed && !wasNative) {
            this._captureClick = true;
            e.preventDefault();
            return;
          }
        }
        this.mouseDown[e.button] = true;
        this.mouseBuffer.add(e.button);
        e.preventDefault();
      }
    };
    this._onMouseUp = (e) => {
      if (this.nativeCapture) return; // native bridge owns buttons while captured
      if (e.button === 0 || e.button === 2) {
        this.mouseDown[e.button] = false;
        if (this._captureClick) this._captureClick = false;
      }
    };
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    this._onContext = (e) => { if (e.target === this.canvas) e.preventDefault(); };
    window.addEventListener('contextmenu', this._onContext);
    this._onEnterCanvas = () => { this.mouseInside = true; };
    this._onLeaveCanvas = () => { this.mouseInside = false; };
    this.canvas.addEventListener('mouseenter', this._onEnterCanvas);
    this.canvas.addEventListener('mouseleave', this._onLeaveCanvas);

    this._onLockChange = () => {
      if (this.nativeCapture) return;
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (this.pointerLocked) this.lockFailed = false;
      if (this.onLockChange) this.onLockChange(this.pointerLocked);
    };
    document.addEventListener('pointerlockchange', this._onLockChange);
    this._onLockError = () => {
      if (this.nativeCapture) return;
      this.lockFailed = true;
      if (this.onLockChange) this.onLockChange(false);
    };
    document.addEventListener('pointerlockerror', this._onLockError);

    this._onPadConnect = (e) => {
      this.padConnected = true; this.padName = e.gamepad?.id || '';
      if (this.settings.controls?.inputMode === 'auto') this._setDevice('controller');
    };
    this._onPadDisconnect = () => { this.padConnected = false; this.pad = null; };
    window.addEventListener('gamepadconnected', this._onPadConnect);
    window.addEventListener('gamepaddisconnected', this._onPadDisconnect);
  }

  requestLock() {
    if (this.nativeCapture) return;
    if (this._nativeBridge && this._nativeSupported) {
      if (this._nativeRequested) return;
      this._nativeRequested = true;
      try {
        this._nativeBridge.requestCapture();
      } catch {
        this._nativeRequested = false;
        this.lockFailed = true;
      }
      return;
    }
    if (document.pointerLockElement === this.canvas) return;
    // Without the API no error fires; mark lock as failed so clicks still fire instead of being swallowed.
    if (typeof this.canvas.requestPointerLock !== 'function') { this.lockFailed = true; return; }
    try {
      const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => { this.lockFailed = true; });
    } catch { this.lockFailed = true; }
  }
  exitLock() {
    if (this.nativeCapture || this._nativeRequested) {
      this._nativeRequested = false;
      try { this._nativeBridge?.releaseCapture?.(); } catch { /* ignore */ }
    }
    if (document.pointerLockElement === this.canvas) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
  }

  // ---- Touch API (called from HUD touch layer) ----
  touchAction(pointerId, action, isDown) {
    if (!this.enabled) return;
    if (this.settings.controls?.inputMode === 'auto' || this.settings.controls?.inputMode === 'touch') this._setDevice('touch');
    if (isDown) {
      const prevAction = this.touchMap.get(pointerId);
      if (prevAction && prevAction !== action) { /* pointer re-used */ }
      this.touchMap.set(pointerId, action);
      this.touchBuffer.add(action);
    } else {
      if (pointerId === undefined || pointerId === null) {
        for (const [id, act] of this.touchMap) if (act === action) this.touchMap.delete(id);
      } else if (this.touchMap.get(pointerId) === action) {
        this.touchMap.delete(pointerId);
      }
    }
    this._sawKbm = true;
  }
  releaseTouch(pointerId) { this.touchMap.delete(pointerId); }
  releaseAllTouch() { this.touchMap.clear(); this.moveStick = { x: 0, y: 0, active: false }; this.lookDX = 0; this.lookDY = 0; }
  setTouchMove(x, y, active = true) {
    this.moveStick.x = Math.max(-1, Math.min(1, x));
    this.moveStick.y = Math.max(-1, Math.min(1, y));
    this.moveStick.active = active;
    if (active) { this.touchCapable = true; if (this.settings.controls?.inputMode === 'auto' || this.settings.controls?.inputMode === 'touch') this._setDevice('touch'); }
  }
  addTouchLook(dx, dy) {
    if (!this.enabled) return;
    if (this.settings.controls?.inputMode === 'auto' || this.settings.controls?.inputMode === 'touch') this._setDevice('touch');
    this.lookDX += dx; this.lookDY += dy;
    this.lookSource = 'touch';
  }

  // Synthetic test helper (also usable by UI demo buttons)
  simulateLook(dx, dy, source = 'touch') { this.lookDX += dx; this.lookDY += dy; this.lookSource = source; }

  _pollPad(dt) {
    this.padConnected = false;
    this.padActive = false;
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch { pads = []; }
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    this.pad = gp;
    const padDown = {};
    const dz = this.settings.controls?.deadzone ?? 0.16;
    let moveX = 0, moveY = 0, lookX = 0, lookY = 0, active = false;
    if (gp) {
      this.padConnected = true;
      if (!this.padName) this.padName = gp.id || 'Controller';
      // One radial deadzone per stick so diagonal input is not 1.41x faster and stays inside the unit circle.
      const radialDz = (x, y) => {
        const len = Math.hypot(x, y);
        if (len < dz || len < 1e-6) return [0, 0];
        const n = Math.min(1, (len - dz) / (1 - dz));
        const k = n / len;
        return [x * k, y * k];
      };
      [moveX, moveY] = radialDz(gp.axes[0] || 0, gp.axes[1] || 0);
      [lookX, lookY] = radialDz(gp.axes[2] || 0, gp.axes[3] || 0);
      for (const [action, rawIdx] of Object.entries(this.padBindings || DEFAULT_PAD_BINDINGS)) {
        const idx = Number(rawIdx);
        if (!Number.isInteger(idx) || idx < 0) continue;
        const b = gp.buttons[idx];
        const val = b ? (typeof b === 'object' ? (b.value !== undefined ? b.value : (b.pressed ? 1 : 0)) : 0) : 0;
        const isDown = b ? (b.pressed || val > 0.35) : false;
        padDown[action] = isDown;
        if (action === 'ads') this.adsValue = Math.max(this.adsValue, val);
        if (action === 'fire') this.fireValue = Math.max(this.fireValue, val);
        if (isDown && !this.padPrev[action]) this.padBuffer.add(action);
        if (isDown) active = true;
      }
      // some controllers only report axes 0..3; arrows work via d-pad buttons 12..15 as actions
      if (Math.abs(moveX) > 0.05 || Math.abs(moveY) > 0.05 || Math.abs(lookX) > 0.05 || Math.abs(lookY) > 0.05) active = true;
      this.padActive = active;
      if (this.enabled && (Math.abs(lookX) > 0.02 || Math.abs(lookY) > 0.02)) {
        const sens = 980 * dt;
        this.lookDX += lookX * sens;
        this.lookDY += lookY * sens;
        this.lookSource = 'controller';
      }
      this.padMoveX = moveX; this.padMoveY = moveY;
      this.padLookX = lookX; this.padLookY = lookY;
    } else {
      this.padMoveX = 0; this.padMoveY = 0; this.padLookX = 0; this.padLookY = 0;
      this.adsValue = 0; this.fireValue = 0;
    }
    if (active && this.settings.controls?.inputMode === 'auto') this._setDevice('controller');
    this.padDown = padDown;
    this.padPrev = padDown;
  }

  update(dt) {
    const c = dt || 0.016;
    this.adsValue = 0; this.fireValue = 0;
    this._pollPad(c);

    const touchActions = new Set(this.touchMap.values());
    const cur = {};
    for (const action of ACTIONS) {
      let d = false;
      if (action === 'fire') d = this.mouseDown[0] || touchActions.has('fire') || !!this.padDown.fire;
      else if (action === 'ads') d = this.mouseDown[2] || touchActions.has('ads') || !!this.padDown.ads;
      else if (action === 'swapWeapon') d = touchActions.has('swapWeapon') || !!this.padDown.swapWeapon;
      else d = touchActions.has(action) || !!this.padDown[action];
      const code = this.bindings[action];
      if (code && this.keys.has(code)) d = true;
      cur[action] = d;
    }
    // Synthetic 'swapWeapon' on touch: three-finger? no, handled by button.
    this.down = cur;
    this.adsValue = Math.max(this.adsValue, cur.ads ? 1 : 0);
    this.fireValue = Math.max(this.fireValue, cur.fire ? 1 : 0);
    for (const action of ACTIONS) {
      let pr = cur[action] && !this.prev[action];
      const code = this.bindings[action];
      if (code && this.keyBuffer.has(code)) pr = true;
      if (this.touchBuffer.has(action)) pr = true;
      if (this.padBuffer.has(action)) pr = true;
      this.pressed[action] = pr;
    }
    // mouse button buffer for semi-auto (if click was shorter than a frame)
    if (this.mouseBuffer.has(0)) this.pressed.fire = true;
    if (this.mouseBuffer.has(2)) this.pressed.ads = true;
    this.prev = cur;
        this.frameLookDX = this.lookDX; this.frameLookDY = this.lookDY; this.frameLookSource = this.lookSource;
    const dev = this.device;
    this.lookDX = 0; this.lookDY = 0; this.lookSource = dev === 'controller' ? 'controller' : (dev === 'touch' ? 'touch' : 'mouse');
    if (this.frameLookDX === 0 && this.frameLookDY === 0) this.frameLookSource = this.lookSource;
    if (this.onAnyAction) for (const action of ACTIONS) if (this.pressed[action]) this.onAnyAction(action);
  }

  consumeLook() {
    const out = { dx: this.frameLookDX, dy: this.frameLookDY, source: this.frameLookSource };
    this.frameLookDX = 0; this.frameLookDY = 0;
    return out;
  }

  moveAxes() {
    let x = 0, y = 0;
    const c = this.down;
    if (c.left) x -= 1; if (c.right) x += 1;
    if (c.forward) y += 1; if (c.back) y -= 1;
    if (this.moveStick.active) { x += this.moveStick.x; y += -this.moveStick.y; }
    if (this.padConnected) { x += this.padMoveX || 0; y += -(this.padMoveY || 0); }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  isDown(action) { return !!this.down[action]; }
  wasPressed(action) { return !!this.pressed[action]; }
  wasRawPressed(code) { return this.rawPressed.has(code); }
  endFrame() { this.keyBuffer.clear(); this.mouseBuffer.clear(); this.touchBuffer.clear(); this.padBuffer.clear(); this.rawPressed.clear(); }

  vibrationEnabled() { return this.settings.controls?.vibration !== false; }
  rumble(strong = 0.3, weak = 0.2, ms = 120) {
    if (!this.vibrationEnabled()) return;
    try {
      const gp = this.pad;
      const act = gp && gp.vibrationActuator;
      if (act && act.playEffect) { const p = act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak }); if (p && p.catch) p.catch(() => {}); }
    } catch { /* ignore */ }
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!on) {
      this.keys.clear(); this.mouseDown = [false, false, false]; this.prev = {};
      this.moveStick = { x: 0, y: 0, active: false }; this.touchMap.clear();
      this.keyBuffer.clear(); this.mouseBuffer.clear(); this.touchBuffer.clear(); this.padBuffer.clear();
      this.rawPressed.clear(); this._captureClick = false;
      this.lookDX = 0; this.lookDY = 0;
    }
  }

  dispose() {
    this.exitLock();
    if (this._nativeSupported) {
      try {
        window.__nwMouseMove = null;
        window.__nwMouseButton = null;
        window.__nwMouseCapture = null;
      } catch { /* ignore */ }
    }
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('mousemove', this._onMouseMoveDoc);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('contextmenu', this._onContext);
    this.canvas.removeEventListener('mouseenter', this._onEnterCanvas);
    this.canvas.removeEventListener('mouseleave', this._onLeaveCanvas);
    document.removeEventListener('pointerlockchange', this._onLockChange);
    document.removeEventListener('pointerlockerror', this._onLockError);
    window.removeEventListener('gamepadconnected', this._onPadConnect);
    window.removeEventListener('gamepaddisconnected', this._onPadDisconnect);
  }
}
