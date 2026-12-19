// On-screen touch controls (joystick, drag look, action buttons) wired into Input.
export class TouchControls {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    root.innerHTML = `
      <div class="touch-layer" id="touch-layer">
        <div class="touch-look" id="touch-look"></div>
        <div class="touch-stick" id="touch-stick">
          <div class="stick-ring"><div class="stick-knob" id="stick-knob"></div><div class="stick-cross"></div></div>
          <div class="stick-label">MOVE</div>
        </div>
        <div class="touch-util">
          <button class="tbtn util" data-touch="flashlight" type="button">LIGHT</button>
          <button class="tbtn util" data-touch="nightVision" type="button">NVG</button>
          <button class="tbtn util" data-touch="flashbang" type="button">FLASH</button>
          <button class="tbtn util" data-touch="command" type="button">ORDER</button>
          <button class="tbtn util" data-touch="medkit" type="button">MED</button>
          <button class="tbtn util" data-touch="sprint" type="button">RUN</button>
        </div>
        <div class="touch-tools" id="touch-tools">
          <button class="tbtn tool build" data-touch="buildMode" id="t-build" type="button">BUILD</button>
          <button class="tbtn tool pick" data-touch="harvest" id="t-harvest" type="button">PICK</button>
        </div>
        <div class="touch-buildbar" id="touch-buildbar">
          <button class="tbtn piece" data-touch="buildWall" data-piece="wall" type="button">WALL</button>
          <button class="tbtn piece" data-touch="buildFloor" data-piece="floor" type="button">FLOOR</button>
          <button class="tbtn piece" data-touch="buildStairs" data-piece="stairs" type="button">STAIRS</button>
          <button class="tbtn piece" data-touch="buildRoof" data-piece="roof" type="button">ROOF</button>
          <button class="tbtn piece small" data-touch="buildRotate" type="button">ROT</button>
          <button class="tbtn piece small" data-touch="buildEdit" type="button">EDIT</button>
        </div>
        <div class="touch-actions">
          <button class="tbtn lean" data-touch="leanLeft" type="button">L</button>
          <button class="tbtn lean" data-touch="leanRight" type="button">R</button>
          <button class="tbtn swap" data-touch="swapWeapon" type="button">SWAP</button>
          <button class="tbtn interact" data-touch="interact" id="t-interact" type="button">USE</button>
          <button class="tbtn reload" data-touch="reload" id="t-reload" type="button">RELOAD</button>
          <button class="tbtn jump" data-touch="jump" type="button">JUMP</button>
          <button class="tbtn crouch" data-touch="crouch" id="t-crouch" type="button">CROUCH</button>
          <button class="tbtn ads" data-touch="ads" id="t-ads" type="button">AIM</button>
          <button class="tbtn fire" data-touch="fire" id="t-fire" type="button">FIRE</button>
        </div>
        <button class="touch-pause" id="touch-pause" type="button" aria-label="Pause">II</button>
      </div>`;
    this.el = root.querySelector('#touch-layer');
    this.el.dataset.view = 'third-person';
    this.el.classList.add('third-person');
    // Clear labels for the third-person touch layout. The buttons keep their
    // short visible captions, while tooltips explain the over-shoulder controls.
    const hints = {
      flashlight: 'Toggle weapon light', nightVision: 'Toggle night vision', flashbang: 'Throw flashbang',
      command: 'Squad order', medkit: 'Use medkit', sprint: 'Sprint',
      buildMode: 'Toggle build mode', harvest: 'Toggle pickaxe',
      buildWall: 'Build wall', buildFloor: 'Build floor', buildStairs: 'Build stairs', buildRoof: 'Build roof',
      buildRotate: 'Rotate piece / reset edit', buildEdit: 'Edit wall / confirm',
      leanLeft: 'Lean left', leanRight: 'Lean right', swapWeapon: 'Swap weapon',
      interact: 'Interact / use', reload: 'Reload', jump: 'Jump', crouch: 'Crouch / slide',
      ads: 'Aim down sights / build material / reset edit', fire: 'Fire / place piece / swing pickaxe / select tile',
    };
    for (const btn of this.el.querySelectorAll('[data-touch]')) {
      const hint = hints[btn.dataset.touch];
      if (hint) { btn.title = hint; btn.setAttribute('aria-label', hint); }
    }
    this.lookEl = root.querySelector('#touch-look');
    this.stickEl = root.querySelector('#touch-stick');
    this.knobEl = root.querySelector('#stick-knob');
    this.lookId = null; this.lookX = 0; this.lookY = 0;
    this.stickId = null; this.stickCx = 0; this.stickCy = 0; this.stickR = 52;
    this.visible = false;
    this._bind();
  }

  _bind() {
    const input = this.game.input;
    // look drag
    this.lookEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      if (this.lookId !== null) return;
      e.preventDefault();
      this.lookId = e.pointerId; this.lookX = e.clientX; this.lookY = e.clientY;
      try { this.lookEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    this.lookEl.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') return;
      if (e.pointerId !== this.lookId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookX, dy = e.clientY - this.lookY;
      this.lookX = e.clientX; this.lookY = e.clientY;
      input.addTouchLook(dx * 1.15, dy * 1.15);
    });
    const endLook = (e) => { if (e.pointerId === this.lookId) this.lookId = null; };
    this.lookEl.addEventListener('pointerup', endLook);
    this.lookEl.addEventListener('pointercancel', endLook);
    this.lookEl.addEventListener('lostpointercapture', endLook);

    // joystick
    this.stickEl.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null) return;
      e.preventDefault(); e.stopPropagation();
      this.stickId = e.pointerId;
      const r = this.stickEl.getBoundingClientRect();
      this.stickCx = r.left + r.width / 2; this.stickCy = r.top + r.height / 2;
      this.stickR = Math.max(34, r.width * 0.32);
      try { this.stickEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this._moveStick(e.clientX, e.clientY);
    });
    this.stickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      e.preventDefault();
      this._moveStick(e.clientX, e.clientY);
    });
    const endStick = (e) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.knobEl.style.transform = 'translate(0px, 0px)';
      input.setTouchMove(0, 0, false);
    };
    this.stickEl.addEventListener('pointerup', endStick);
    this.stickEl.addEventListener('pointercancel', endStick);
    this.stickEl.addEventListener('lostpointercapture', endStick);
    // A window blur can swallow pointerup; release look, stick and buttons so controls never stick.
    this._onWinBlur = () => {
      this.lookId = null; this.stickId = null;
      this.knobEl.style.transform = 'translate(0px, 0px)';
      input.setTouchMove(0, 0, false);
      input.releaseAllTouch?.();
      this.el.querySelectorAll('[data-touch].down').forEach((b) => b.classList.remove('down'));
    };
    window.addEventListener('blur', this._onWinBlur);

    // action buttons
    const buttons = this.el.querySelectorAll('[data-touch]');
    for (const btn of buttons) {
      const action = btn.dataset.touch;
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        btn.classList.add('down');
        input.touchAction(e.pointerId, action, true);
        if (this.game.audio && (action === 'reload' || action === 'jump' || action === 'swapWeapon')) this.game.audio.playUi('toggle');
      });
      const up = (e) => {
        btn.classList.remove('down');
        input.touchAction(e.pointerId, action, false);
      };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const pause = this.el.querySelector('#touch-pause');
    pause.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.game.togglePause();
    });
  }

  _moveStick(cx, cy) {
    let dx = cx - this.stickCx, dy = cy - this.stickCy;
    const len = Math.hypot(dx, dy);
    const max = this.stickR;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    this.knobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    // Radial deadzone so a resting thumb does not make the player creep; rescale so full tilt still reaches 1.
    const nx = dx / max, ny = dy / max, mag = Math.hypot(nx, ny);
    const dz = Math.max(0, Math.min(0.6, this.game.settings.controls?.deadzone ?? 0.16));
    if (mag <= dz) this.game.input.setTouchMove(0, 0, true);
    else {
      const k = Math.min(1, (mag - dz) / (1 - dz)) / mag;
      this.game.input.setTouchMove(nx * k, ny * k, true);
    }
  }

  setVisible(v) {
    const next = !!v;
    if (next === this.visible) return;
    this.visible = next;
    this.el.classList.toggle('active', next);
    if (!next) this.releaseAll();
  }
  setLeftHanded(lh) { this.el.classList.toggle('lefty', !!lh); }
  setScale(scale) { this.el.style.setProperty('--ts', String(scale || 1)); }

  dispose() { if (this._onWinBlur) { window.removeEventListener('blur', this._onWinBlur); this._onWinBlur = null; } }
  releaseAll() {
    this.lookId = null; this.stickId = null;
    this.knobEl.style.transform = 'translate(0px, 0px)';
    this.game.input.releaseAllTouch();
    for (const b of this.el.querySelectorAll('.tbtn.down')) b.classList.remove('down');
  }

  // Per-frame contextual highlights
  update(state) {
    if (!this.visible || !state) return;
    // Keep the touch layer aware of the optional bodycam filter so the HUD and
    // touch controls can style themselves for the clean third-person view.
    const bodycamOn = this.game.settings?.bodycam?.enabled === true;
    this.el.classList.toggle('bodycam-on', bodycamOn);
    this.el.classList.toggle('bodycam-off', !bodycamOn);
    this.el.dataset.bodycam = bodycamOn ? 'on' : 'off';
    this.el.classList.toggle('driving', !!state.driving);
    const interact = this.el.querySelector('#t-interact');
    if (interact) {
      interact.classList.toggle('ready', !!state.interactNear);
      const label = state.driving ? 'EXIT' : 'USE';
      if (interact.textContent !== label) interact.textContent = label;
      const hint = state.driving ? 'Exit vehicle' : 'Interact / use';
      if (interact.title !== hint) { interact.title = hint; interact.setAttribute('aria-label', hint); }
    }
    const ads = this.el.querySelector('#t-ads');
    if (ads) ads.classList.toggle('on', !!state.adsOn);
    const b = state.build || null;
    const editing = !!(b && b.editing), building = !!(b && b.active), harvesting = !!(b && b.harvesting);
    this.el.classList.toggle('building', building);
    this.el.classList.toggle('editing', editing);
    this.el.classList.toggle('harvesting', harvesting);
    const fire = this.el.querySelector('#t-fire');
    if (fire) {
      const label = editing ? 'SELECT' : building ? 'PLACE' : harvesting ? 'SWING' : 'FIRE';
      if (fire.textContent !== label) fire.textContent = label;
      const hint = editing ? 'Select wall tile' : building ? 'Place build piece' : harvesting ? 'Swing pickaxe' : 'Fire weapon';
      if (fire.title !== hint) { fire.title = hint; fire.setAttribute('aria-label', hint); }
      fire.classList.toggle('ready', editing ? (b.editHover >= 0) : (building && !!b.valid));
      fire.classList.toggle('on', building || harvesting);
    }
    if (ads) {
      // In edit mode the ROT button becomes the single RESET button, so the aim button keeps its normal label.
      const label = building ? 'MAT' : 'AIM';
      if (ads.textContent !== label) ads.textContent = label;
      const hint = building ? 'Change build material' : 'Aim down sights';
      if (ads.title !== hint) { ads.title = hint; ads.setAttribute('aria-label', hint); }
    }
    const buildBtn = this.el.querySelector('#t-build');
    if (buildBtn) {
      buildBtn.classList.toggle('on', building);
      const label = building ? 'EXIT' : 'BUILD';
      if (buildBtn.textContent !== label) buildBtn.textContent = label;
    }
    const pickBtn = this.el.querySelector('#t-harvest');
    if (pickBtn) pickBtn.classList.toggle('on', harvesting);
    const editBtn = this.el.querySelector('.touch-buildbar [data-touch="buildEdit"]');
    if (editBtn) {
      const label = editing ? 'OK' : 'EDIT';
      if (editBtn.textContent !== label) editBtn.textContent = label;
    }
    const rotBtn = this.el.querySelector('.touch-buildbar [data-touch="buildRotate"]');
    if (rotBtn) {
      const label = editing ? 'RESET' : 'ROT';
      if (rotBtn.textContent !== label) rotBtn.textContent = label;
    }
    if (b) {
      for (const el of this.el.querySelectorAll('.touch-buildbar [data-piece]')) el.classList.toggle('sel', el.dataset.piece === b.pieceType);
    }
  }
}
