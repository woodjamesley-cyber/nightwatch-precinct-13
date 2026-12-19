// Third-person over-the-shoulder player controller: movement, stance, aim assist, weapons, gear and camera.
import * as THREE from 'three';
import { WEAPONS, GEAR, clampSettingValue } from './config.js';
import { raycastEntity, falloffDamage } from './combat.js';
import { CharacterModel } from './character.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _end = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camBack = new THREE.Vector3();
const _camUp = new THREE.Vector3(0, 1, 0);

export class Player {
  constructor(game) {
    this.game = game;
    this.isPlayer = true;
    this.team = 'alpha';
    this.name = 'YOU';
    this.x = 0; this.z = 18; this.y = 0; this.vx = 0; this.vz = 0; this.vy = 0;
    this.yaw = 0; this.pitch = 0;
    this.grounded = true;
    this.eyeBase = 1.64;
    this.crouchBlend = 0;
    this.crouching = false;
    this.sprinting = false;
    this.sprintBlend = 0;
    this.stance = 'stand';
    this.slideT = 0; this.slideCd = 0; this.slideDirX = 0; this.slideDirZ = 0;
    this.tacticalSprint = false; this.tacticalBlend = 0; this._sprintTapT = -10; this._sprintHoldT = 0;
    this.mantle = null; this.mantleCd = 0; this.mantleBlend = 0;
    this.lean = 0; this.leanInput = 0;
    this.bobT = 0; this.bobAmt = 0; this.landKick = 0; this.stepAccum = 0;
    this.swayX = 0; this.swayY = 0;

    this.maxHealth = 100; this.health = 100; this.armor = 0; this.armorMax = 0;
    this.stamina = 100; this.staminaDelay = 0; this.exhausted = false;
    this.medkits = 1; this.medCd = 0; this.autoInjectorUsed = false;
    this.flashbangs = 2;

    this.primaryId = 'carbine'; this.sidearmId = 'pistol'; this.current = 'primary';
    this.slots = { primary: this._makeSlot('carbine'), sidearm: this._makeSlot('pistol') };
    this.cooldown = 0; this.bloom = 0; this.reloading = false; this.reloadT = 0; this.reloadDur = 0; this.reloadStage = 0;
    this.switchT = 0; this.pendingSlot = null; this.switchDur = 0.3;
    this.adsBlend = 0; this.camKickPitch = 0; this.camKickYaw = 0;
    this.meleeCd = 0; this.meleeHitT = -1; this.lastFireTime = -10; this.lastHurtTime = -10;
    this.throwCd = 0; this.throwT = 0; this.nades = [];
    this.nvOn = false; this.nvBlend = 0; this.lightOn = false;
    this.flashBlind = 0; this.flashBlindMax = 1; this.invulnT = 0; this.shake = 0;
    this.dead = false; this.deadT = 0; this.deathInfo = null;
    this.dmgPulse = 0; this.hitDir = null; this.hitDirT = 0;
    this.shotsFired = 0; this.shotsHit = 0; this.damageTaken = 0;

    // Third-person avatar and camera state.
    this.camPos = new THREE.Vector3();
    this._camInit = false;
    this._wasDriving = false;
    this.model = new CharacterModel({ kind: 'player', variant: 0, name: 'YOU', weapon: this.primaryId });
    this.model.group.position.set(this.x, this.y, this.z);
    this.model.group.rotation.y = this.yaw;
    this.game.scene.add(this.model.group);
    this._computeCameraPos(this.camPos, false, true);
    this._camInit = true;

    this._makeFlashlight();
  }

  _makeSlot(id) {
    const def = WEAPONS[id];
    return { id, def, mag: def.mag, reserve: def.reserve };
  }
  _makeFlashlight() {
    const spot = new THREE.SpotLight(0xfff0d2, 0, 34, 0.46, 0.6, 1.5);
    spot.position.set(0, 0, 0);
    spot.target.position.set(0, 0, -1);
    // Keep the spotlight visible at all times and switch it with intensity only so the
    // scene light count never changes (avoids mid-game shader recompiles).
    spot.visible = true;
    this.game.scene.add(spot);
    this.game.scene.add(spot.target);
    this.flashlight = spot;
  }

  get slot() { return this.slots[this.current]; }
  get def() { return this.slot.def; }
  get speed() { return Math.hypot(this.vx, this.vz); }

  applyLoadout() {
    const lo = this.game.profile.loadout || {};
    const rank = this.game.rank?.rank || 1;
    // Never equip a rank-locked primary from a stale or edited profile loadout.
    this.primaryId = (WEAPONS[lo.primary] && rank >= (WEAPONS[lo.primary].unlockRank || 1)) ? lo.primary : 'carbine';
    const vest = GEAR.vest.options.find((o) => o.id === lo.vest);
    const heavyOk = vest && rank >= vest.unlockRank;
    this.armorMax = heavyOk ? vest.armor : 0;
    this.hasAutoInjector = !!lo.medkit && rank >= GEAR.medkit.unlockRank;
    this.hasExtraFlash = !!lo.extraFlash && rank >= GEAR.extraFlash.unlockRank;
    this.slots.primary = this._makeSlot(this.primaryId);
    this.slots.sidearm = this._makeSlot('pistol');
  }

  resetForMode(spawn) {
    this.game.vehicles?.forceExitSilent?.();
    this.applyLoadout();
    const s = spawn || { x: 0, z: 18, yaw: 0 };
    this.x = s.x; this.z = s.z; this.y = this.game.map?.floorHeightAt ? this.game.map.floorHeightAt(s.x, s.z, 0, 0.5) : 0; this.vx = 0; this.vz = 0; this.vy = 0;
    this.yaw = s.yaw || 0; this.pitch = 0;
    this.grounded = true; this.crouching = false; this.crouchBlend = 0; this.stance = 'stand';
    this.slideT = 0; this.sprinting = false; this.sprintBlend = 0; this.lean = 0;
    this.tacticalSprint = false; this.tacticalBlend = 0; this._sprintTapT = -10; this._sprintHoldT = 0;
    this.mantle = null; this.mantleCd = 0; this.mantleBlend = 0;
    this.adsBlend = 0; this.adsToggle = false; this.bobT = 0; this.bobAmt = 0; this.swayX = 0; this.swayY = 0;
    this.throwT = 0; this._wasDriving = false; this.reloadStage = 0;
    this.medCd = 0; this.spotCd = 0; this.slideCd = 0; this.slideT = 0; this.slideDirX = 0; this.slideDirZ = 0; this.leanInput = 0;
    this.health = this.maxHealth; this.armor = this.armorMax; this.stamina = 100; this.exhausted = false;
    this.medkits = 1; this.medCd = 0; this.autoInjectorUsed = false; this.flashbangs = this.hasExtraFlash ? 3 : 2;
    this.current = 'primary'; this.slot.mag = this.slot.def.mag; this.slot.reserve = this.slot.def.reserve;
    this.slots.sidearm.mag = this.slots.sidearm.def.mag; this.slots.sidearm.reserve = this.slots.sidearm.def.reserve;
    this.reloading = false; this.reloadT = 0; this.switchT = 0; this.pendingSlot = null; this.cooldown = 0; this.bloom = 0;
    this.camKickPitch = 0; this.camKickYaw = 0; this.meleeCd = 0; this.meleeHitT = -1; this.throwCd = 0;
    this.lastFireTime = -10; this.lastHurtTime = -10;
    this.nvOn = false; this.nvBlend = 0; this.setLight(false);
    this.flashBlind = 0; this.invulnT = 2.0; this.shake = 0; this.landKick = 0; this.stepAccum = 0;
    this.dead = false; this.deadT = 0; this.deathInfo = null; this.dmgPulse = 0; this.hitDirT = 0;
    this.shotsFired = 0; this.shotsHit = 0; this.damageTaken = 0;
    this._clearNades();
    const vm = this.game.vm;
    if (vm) { vm.setVisible(false); vm.setWeapon(this.primaryId); vm.setFlashlight(false); }
    if (this.model) {
      this.model.reset();
      this.model.setWeapon?.(this.slot.id);
      this.model.setChemLight?.(false);
      this.model.group.visible = true;
      this.model.group.position.set(this.x, this.y, this.z);
      this.model.group.rotation.y = this.yaw;
      this._syncModel(0);
    }
    this.snapCamera();
  }

  _clearNades() {
    for (const n of this.nades) this.game.scene.remove(n.mesh);
    this.nades.length = 0;
  }

  setLight(on) {
    this.lightOn = !!on;
    if (this.flashlight) { this.flashlight.intensity = this.lightOn ? 95 : 0; }
    if (this.game.vm) this.game.vm.setFlashlight(this.lightOn);
  }

  // ------------------------------------------------------------------ aiming / third-person camera
  // forwardVec is the camera aim direction (yaw + pitch + recoil kick).
  forwardVec(out = _dir) {
    const p = this.pitch + this.camKickPitch, y = this.yaw + this.camKickYaw;
    const cp = Math.cos(p);
    return out.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp);
  }
  // eyePos is the third-person camera position, so building/edit/flash checks use the crosshair ray.
  eyePos(out = _pos) {
    if (this._camInit) return out.copy(this.camPos);
    return this._computeCameraPos(out, false, true);
  }
  cameraRay(outPos = _pos, outDir = _dir) {
    this.eyePos(outPos);
    this.forwardVec(outDir);
    return { pos: outPos, dir: outDir };
  }
  cameraEyeY() {
    return this.y + this.eyeBase - this.crouchBlend * 0.52 - (this.stance === 'slide' ? 0.1 : 0);
  }

  // Compute the over-the-shoulder camera position with wall and floor collision.
  _computeCameraPos(out, deadPose = false, snap = false, dt = 0.016) {
    const g = this.game, map = g.map, v = g.settings?.video || {}, bc = g.settings?.bodycam || {};
    const baseDist = Number.isFinite(v.cameraDistance) ? v.cameraDistance : 2.1;
    const baseShoulder = Number.isFinite(v.cameraShoulder) ? v.cameraShoulder : 0.55;
    const baseHeight = Number.isFinite(v.cameraHeight) ? v.cameraHeight : 0.14;
    const ads = clamp01(this.adsBlend || 0);
    let dist = baseDist * (1 - ads * 0.38);
    let shoulder = baseShoulder * (1 - ads * 0.25);
    let height = baseHeight * (1 - ads * 0.5);
    const deadE = deadPose ? clamp01(this.deadT / 0.8) : 0;
    if (deadE > 0) { dist *= 1 + deadE * 0.45; height += deadE * 0.55; }

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    _camRight.set(cy, 0, -sy);
    _camBack.set(sy, 0, cy);
    const bodycamOn = bc.enabled === true;
    const bob = bodycamOn ? (bc.cameraBob ?? 0.85) : 0;
    const adsCut = 1 - ads * 0.72;
    const bobY = Math.sin(this.bobT * 2) * 0.018 * this.bobAmt * bob * adsCut;
    const breathe = bodycamOn ? Math.sin(g.time * 1.35) * 0.004 * (this.crouching ? 1.5 : 1) * (bc.breathing ?? 0.8) * adsCut : 0;
    _camTarget.set(this.x, this.cameraEyeY(), this.z);
    _camTarget.addScaledVector(_camRight, this.lean * 0.22);
    _camTarget.y += bobY + breathe - this.landKick * 0.12 - deadE * 0.25;

    _camDesired.copy(_camTarget)
      .addScaledVector(_camRight, shoulder)
      .addScaledVector(_camUp, height)
      .addScaledVector(_camBack, dist);

    // Pull the camera in front of any wall, prop or vehicle between the head and the desired position.
    _camDir.copy(_camDesired).sub(_camTarget);
    let len = _camDir.length();
    if (len > 1e-4) {
      _camDir.multiplyScalar(1 / len);
      const hit = map.raycast ? map.raycast(_camTarget, _camDir, len, { noGround: true }) : { hit: false };
      const vhit = g.vehicles?.raycast?.(_camTarget, _camDir, len);
      let clearDist = len;
      if (hit.hit) clearDist = Math.min(clearDist, hit.dist);
      if (vhit?.hit) clearDist = Math.min(clearDist, vhit.dist);
      if (clearDist < len) {
        const allowed = Math.max(0.05, clearDist - 0.2);
        _camDesired.copy(_camTarget).addScaledVector(_camDir, allowed);
      }
    }
    // Keep the camera above the player's floor.
    const floor = map.floorHeightAt ? Math.max(this.y, map.floorHeightAt(_camDesired.x, _camDesired.z, this.y + 0.6, 0.6)) : this.y;
    if (_camDesired.y < floor + 0.25) _camDesired.y = floor + 0.25;
    // Maximum allowed distance after wall/floor collision. Smoothing may pull the camera
    // closer, but it must never lag farther out than this (e.g. after a teleport).
    const desiredLen = _camDesired.distanceTo(_camTarget);

    if (snap || !this._camInit) {
      out.copy(_camDesired);
    } else {
      const k = 1 - Math.exp(-18 * Math.max(0, dt));
      out.x += (_camDesired.x - out.x) * k;
      out.y += (_camDesired.y - out.y) * k;
      out.z += (_camDesired.z - out.z) * k;
      // Never let smoothing leave the camera behind a wall or farther than the desired boom.
      _camDir.copy(out).sub(_camTarget);
      len = _camDir.length();
      if (len > 1e-4) {
        _camDir.multiplyScalar(1 / len);
        const hit = map.raycast ? map.raycast(_camTarget, _camDir, len, { noGround: true }) : { hit: false };
        const vhit = g.vehicles?.raycast?.(_camTarget, _camDir, len);
        let clearDist = len;
        if (hit.hit) clearDist = Math.min(clearDist, hit.dist);
        if (vhit?.hit) clearDist = Math.min(clearDist, vhit.dist);
        if (clearDist < len) {
          const allowed = Math.min(desiredLen, Math.max(0.05, clearDist - 0.2));
          out.copy(_camTarget).addScaledVector(_camDir, allowed);
        } else if (len > desiredLen) {
          out.copy(_camTarget).addScaledVector(_camDir, desiredLen);
        }
      }
      const floor2 = map.floorHeightAt ? Math.max(this.y, map.floorHeightAt(out.x, out.z, this.y + 0.6, 0.6)) : this.y;
      if (out.y < floor2 + 0.25) out.y = floor2 + 0.25;
    }
    // If a wall forces the camera right up to the avatar, hide the avatar so the view never clips inside the model.
    this._camClose = out.distanceTo(_camTarget) < 0.82;
    return out;
  }

  // Snap the third-person camera to its ideal pose (used after spawn, respawn and teleports).
  snapCamera() {
    this._camInit = false;
    this.syncCamera(0.016);
  }

  nearestAimTarget(coneRad = 0.2, maxDist = 46) {
    if (!this.game.bots) return null;
    const cam = this.eyePos();
    const fwd = this.forwardVec();
    let best = null, bestAng = coneRad;
    for (const b of this.game.bots) {
      if (!b || b.dead || b.team === this.team) continue;
      const aimY = b.y + 1.15 * (b.model?.scale || 1) - (b.crouchBlend || 0) * 0.3;
      const dx = b.x - cam.x, dy = aimY - cam.y, dz = b.z - cam.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist || dist < 0.5) continue;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist;
      const ang = Math.acos(Math.max(-1, Math.min(1, dot)));
      if (ang < bestAng) {
        if (this.game.map.rayBlocked(cam.x, cam.y, cam.z, b.x, aimY, b.z)) continue;
        bestAng = ang; best = { bot: b, ang, dist };
      }
    }
    return best;
  }

  _applyLook(dt) {
    const input = this.game.input;
    const ctl = this.game.settings.controls;
    const look = input.consumeLook();
    const movedLook = !!(look.dx || look.dy);
    const source = look.source;
    const device = input.device;
    const assistDevice = device === 'touch' || device === 'controller' || source === 'touch' || source === 'controller' || input.padActive || input.moveStick.active;
    let sens;
    if (source === 'touch') sens = ctl.touchSensitivity * 0.0011;
    else if (source === 'controller') sens = ctl.controllerSensitivity * 0.0018;
    else sens = ctl.mouseSensitivity;
    let scale = this.adsBlend > 0.02 ? (1 - this.adsBlend * (1 - ctl.adsSensitivity)) : 1;

    // Aim assist (touch + controller only): slowdown and pull toward the nearest visible suspect.
    let target = null;
    if (assistDevice && ctl.aimAssist > 0.01) {
      target = this.nearestAimTarget(0.30, 46);
      if (target) {
        const t = 1 - clamp01(target.ang / 0.30);
        scale *= 1 - ctl.aimSlowdown * ctl.aimAssist * (0.35 + 0.45 * t);
      }
    }
    if (movedLook) {
      const inv = ctl.invertY ? -1 : 1;
      this.yaw -= look.dx * sens * scale;
      this.pitch -= look.dy * sens * scale * inv;
      this.swayX = clamp(this.swayX - look.dx * 0.02, -1.4, 1.4);
      this.swayY = clamp(this.swayY - look.dy * 0.02, -1.4, 1.4);
    }
    // Gentle magnetism when the reticle is near a suspect. Works while moving the stick and while firing steady.
    if (target && ctl.aimAssist > 0.01) {
      const cam = this.eyePos();
      const aimY = target.bot.y + 1.15 * (target.bot.model?.scale || 1) - (target.bot.crouchBlend || 0) * 0.3;
      const dx = target.bot.x - cam.x, dz = target.bot.z - cam.z, dy = aimY - cam.y;
      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.atan2(dy, Math.hypot(dx, dz));
      let dyaw = wantYaw - this.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const proximity = 1 - clamp01(target.ang / 0.30);
      const strength = movedLook ? (1.8 + 6.5 * proximity) : (0.5 + 2.2 * proximity);
      const k = clamp01(dt * strength * ctl.aimAssist);
      this.yaw += dyaw * k;
      this.pitch += (wantPitch - this.pitch) * k * 0.85;
    }
    this.pitch = clamp(this.pitch, -1.45, 1.45);
  }

  // Keep the third-person avatar in sync with the controller state.
  _syncModel(dt) {
    const m = this.model;
    if (!m || !m.group) return;
    const g = this.game;
    const driving = !!g.vehicles?.current;
    m.group.visible = !driving && !this._camClose;
    if (driving) return;
    m.group.position.set(this.x, this.y, this.z);
    m.group.rotation.y = this.yaw;
    m.update(dt, {
      speed: this.speed, moving: this.speed > 0.25,
      aiming: this.adsBlend > 0.25 || (g.time - this.lastFireTime) < 0.25,
      crouch: this.crouchBlend, aimingPitch: this.pitch, dead: this.dead,
      reloading: this.reloading, sprinting: this.sprinting, tactical: this.tacticalSprint || this.tacticalBlend > 0.25,
      mantle: this.mantleBlend, lean: this.lean,
      throwT: this.throwT, harvesting: !!g.building?.harvesting, time: g.time,
    });
  }

  // ------------------------------------------------------------------ main update
  update(dt) {
    const g = this.game, input = g.input, ctl = g.settings.controls, map = g.map;
    // Live grenades keep their fuse even while the player is dead or driving.
    this._updateGrenades(dt);
    if (this.dead) {
      this.deadT += dt;
      this.camKickPitch = damp(this.camKickPitch, 0, 6, dt);
      this.bobAmt = damp(this.bobAmt, 0, 8, dt);
      this._syncModel(dt);
      this.syncCamera(dt, true);
      return;
    }
    // driving a vehicle: the vehicle manager owns movement, aiming, weapons and the chase camera
    if (g.vehicles?.current) {
      this._wasDriving = true;
      if (this.model?.group) this.model.group.visible = false;
      if (this.flashlight) this.flashlight.intensity = 0;
      g.vehicles.updateDriving(dt);
      return;
    }
    // Returning from a vehicle: snap the third-person camera instead of flying in from the chase cam.
    if (this._wasDriving) { this._wasDriving = false; this._camInit = false; }
    // timers
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.meleeCd = Math.max(0, this.meleeCd - dt);
    this.throwCd = Math.max(0, this.throwCd - dt);
    this.spotCd = Math.max(0, (this.spotCd || 0) - dt);
    this.slideCd = Math.max(0, this.slideCd - dt);
    this.mantleCd = Math.max(0, this.mantleCd - dt);
    this.mantleBlend = damp(this.mantleBlend, 0, 12, dt);
    this.medCd = Math.max(0, this.medCd - dt);
    this.invulnT = Math.max(0, this.invulnT - dt);
    this.dmgPulse = Math.max(0, this.dmgPulse - dt * 1.15);
    this.hitDirT = Math.max(0, this.hitDirT - dt);
    this.landKick = damp(this.landKick, 0, 9, dt);
    this.throwT = Math.max(0, this.throwT - dt * 2.2);
    this.swayX = damp(this.swayX, 0, 8, dt); this.swayY = damp(this.swayY, 0, 8, dt);
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.flashBlind = Math.max(0, this.flashBlind - dt);
    this.bloom = damp(this.bloom, 0, 4.5, dt);
    const recover = this.def.recoilRecover || 5;
    this.camKickPitch = damp(this.camKickPitch, 0, recover * 0.82, dt);
    this.camKickYaw = damp(this.camKickYaw, 0, recover * 0.9, dt);

    // look
    this._applyLook(dt);

    // Mantle / hurdle in progress: glide up and over the ledge, then resume normal movement.
    if (this.mantle) {
      const m = this.mantle;
      m.t += dt;
      const k = clamp01(m.t / m.dur);
      const e = k * k * (3 - 2 * k);
      const rise = clamp01(k / 0.62);
      const er = rise * rise * (3 - 2 * rise);
      this.x = m.fromX + (m.toX - m.fromX) * e;
      this.z = m.fromZ + (m.toZ - m.fromZ) * e;
      this.y = m.fromY + (m.toY - m.fromY) * er;
      this.vx = 0; this.vz = 0; this.vy = 0; this.grounded = false;
      this.mantleBlend = Math.sin(k * Math.PI);
      this.sprinting = false; this.tacticalSprint = false;
      this.sprintBlend = damp(this.sprintBlend, 0, 10, dt);
      this.tacticalBlend = damp(this.tacticalBlend, 0, 10, dt);
      this.crouching = false; this.stance = 'stand';
      this.crouchBlend = damp(this.crouchBlend, 0, 12, dt);
      this.adsBlend = damp(this.adsBlend, 0, 12, dt);
      this._syncModel(dt); this.syncCamera(dt);
      if (k >= 1) {
        this.x = m.toX; this.z = m.toZ; this.y = m.toY; this.grounded = true; this.mantle = null; this.mantleCd = 0.35; this.mantleBlend = 0;
        this.vx = m.dirX * 2.4; this.vz = m.dirZ * 2.4;
        g.audio?.playFootstep(map.surfaceAt(this.x, this.z), { volume: 0.4 });
      }
      return;
    }

    // stance / crouch input (R3 is rotate/reset on controller while building; keyboard C is free to crouch)
    let crouchPressed = input.wasPressed('crouch');
    if (g.building?.active && input.device === 'controller') crouchPressed = false;
    const touchOrPad = input.device === 'touch' || input.device === 'controller';
    const toggleMode = ctl.crouchMode === 'toggle' || touchOrPad;
    const movingAxes = input.moveAxes();
    const wantForward = movingAxes.y;

    // slide start (tactical sprint gives a faster, longer slide)
    if (crouchPressed && this.grounded && this.sprinting && this.speed > 4.3 && this.stance !== 'slide' && this.slideCd <= 0) {
      const tacSlide = this.tacticalSprint;
      this.stance = 'slide'; this.slideT = tacSlide ? 0.82 : 0.62; this.slideCd = tacSlide ? 0.95 : 1.1;
      const sp = Math.max(tacSlide ? 6.4 : 4.8, this.speed * (tacSlide ? 1.28 : 1.22));
      const inv = 1 / Math.max(0.001, this.speed);
      this.slideDirX = this.vx * inv; this.slideDirZ = this.vz * inv;
      if (this.speed < 0.5) { this.slideDirX = -Math.sin(this.yaw); this.slideDirZ = -Math.cos(this.yaw); }
      this.vx = this.slideDirX * sp; this.vz = this.slideDirZ * sp;
      this.crouching = true; this.tacticalSprint = false;
      g.audio?.playFootstep('concrete', { volume: 0.7, heavy: true });
    } else if (crouchPressed && this.stance !== 'slide') {
      if (toggleMode) this.crouching = !this.crouching;
      else this.crouching = true;
    }
    if (!toggleMode && !input.isDown('crouch') && this.stance !== 'slide') this.crouching = false;
    if (this.stance === 'crouch') { /* legacy */ }

    // crouch blend target
    const crouchTarget = this.stance === 'slide' ? 1 : (this.crouching ? 1 : 0);
    this.crouchBlend = damp(this.crouchBlend, crouchTarget, 12, dt);

    // sprinting
    const adsToggleMode = ctl.aimButtonMode === 'toggle' && input.device === 'touch';
    if (adsToggleMode) { if (input.wasPressed('ads') && !g.building?.blocksWeapon) this.adsToggle = !this.adsToggle; }
    else this.adsToggle = false;
    const adsHeld = (adsToggleMode ? this.adsToggle : input.isDown('ads')) && !this.reloading && this.switchT <= 0 && !g.building?.blocksWeapon;
    const recentFire = (g.time - this.lastFireTime) < 0.35;
    const canSprint = !this.crouching && this.stance !== 'slide' && !adsHeld && !recentFire && wantForward > 0.55;
    const sprintHeld = input.isDown('sprint');
    const autoSprint = ctl.autoSprint && wantForward > 0.7 && Math.abs(movingAxes.x) < 0.55;
    const wantSprint = canSprint && (sprintHeld || autoSprint);
    // Tactical sprint: double-tap sprint, or hold sprint while running forward, for a faster COD-style sprint.
    if (input.wasPressed('sprint') && canSprint) {
      if (g.time - this._sprintTapT < 0.34) { this.tacticalSprint = true; this._sprintTapT = -10; }
      else this._sprintTapT = g.time;
    }
    if (sprintHeld && canSprint && wantSprint) {
      if (this.exhausted) this._sprintHoldT = 0;
      else {
        this._sprintHoldT += dt;
        if (this._sprintHoldT > 0.85 && this.stamina > 18) this.tacticalSprint = true;
      }
    } else if (!sprintHeld || !canSprint) {
      this._sprintHoldT = 0;
      if (!canSprint) this.tacticalSprint = false;
    }
    if (!wantSprint || this.exhausted || this.stamina <= 0.5) this.tacticalSprint = false;
    const wantTactical = this.tacticalSprint && wantSprint && !this.exhausted && this.stamina > 0.5;
    this.sprinting = (wantSprint || wantTactical) && this.stamina > 0.5 && !this.exhausted;
    if (this.sprinting) {
      // Keep sprint momentum and FOV through a jump, but only drain stamina while grounded.
      if (this.grounded) this.stamina = Math.max(0, this.stamina - (wantTactical ? 22 : 15) * dt); this.staminaDelay = 0.85;
      if (this.stamina <= 0) { this.exhausted = true; this.tacticalSprint = false; }
    } else {
      this.staminaDelay -= dt;
      if (this.staminaDelay <= 0) this.stamina = Math.min(100, this.stamina + (this.crouching ? 20 : 15) * dt);
      if (this.exhausted && this.stamina > 18) this.exhausted = false;
    }
    this.tacticalBlend = damp(this.tacticalBlend, wantTactical ? 1 : 0, 8, dt);
    this.sprintBlend = damp(this.sprintBlend, wantTactical ? 1.3 : (this.sprinting ? 1 : 0), 10, dt);

    // ADS blend
    const adsTarget = (adsHeld && !this.sprinting && this.stance !== 'slide' && this.switchT <= 0) ? 1 : 0;
    // Use per-weapon ADS time (2.9957/dt is the damp rate that reaches ~95% in adsTime seconds).
    this.adsBlend = damp(this.adsBlend, adsTarget, 2.9957 / Math.max(0.05, this.def?.adsTime || 0.2), dt);

    // movement velocity
    const def = this.def;
    const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
    if (this.stance === 'slide') {
      this.slideT -= dt;
      const dec = Math.exp(-2.3 * dt);
      this.vx *= dec; this.vz *= dec;
      // slight steering during slide
      const steer = movingAxes.x * 2.4 * dt;
      const nx = this.vx * Math.cos(steer) - this.vz * Math.sin(steer);
      const nz = this.vx * Math.sin(steer) + this.vz * Math.cos(steer);
      this.vx = nx; this.vz = nz;
      if (this.slideT <= 0) {
        this.stance = 'stand';
        // Hold crouch keeps the officer low after a slide; toggle mode stands up.
        this.crouching = !toggleMode && input.isDown('crouch');
      }
    } else {
      let maxSpeed = wantTactical ? 7.15 : (this.sprinting ? 5.55 : (this.crouching ? 2.15 : 3.65));
      maxSpeed *= def.moveMult || 1;
      if (this.armorMax > 0) maxSpeed *= 0.93;
      if (this.health < 35) maxSpeed *= 0.92;
      if (this.adsBlend > 0.05) maxSpeed *= 1 + (def.adsMove - 1) * this.adsBlend;
      if (this.lean !== 0) maxSpeed *= 0.86;
      if (this.reloading) maxSpeed *= 0.9;
      const wishX = (fwdX * movingAxes.y + rightX * movingAxes.x) * maxSpeed;
      const wishZ = (fwdZ * movingAxes.y + rightZ * movingAxes.x) * maxSpeed;
      // Keep launch momentum in the air whenever current speed beats what the move stick can ask for (slide-jump).
      const airborneCoast = !this.grounded && Math.hypot(this.vx, this.vz) > Math.hypot(wishX, wishZ) + 0.2;
      if (!airborneCoast) {
        const accel = this.grounded ? 15 : 2.6;
        this.vx = damp(this.vx, wishX, accel, dt);
        this.vz = damp(this.vz, wishZ, accel, dt);
      }
    }

    // jump / gravity (slide-jump keeps momentum; tactical sprint gives a longer jump)
    if (input.wasPressed('jump') && this.grounded) {
      if (this.stance === 'slide') {
        this.stance = 'stand'; this.crouching = false;
        this.vy = 4.75; this.grounded = false; this.stamina = Math.max(0, this.stamina - 5);
        g.audio?.playFootstep('concrete', { volume: 0.3 });
      } else if (this.crouching) {
        this.crouching = false; this.crouchBlend = 0.5;
      } else {
        this.vy = this.tacticalSprint ? 4.95 : 4.35; this.grounded = false; this.stamina = Math.max(0, this.stamina - 7);
        g.audio?.playFootstep('concrete', { volume: 0.25 });
      }
    }
    if (!this.grounded) {
      this.vy -= 12.5 * dt;
      this.y += this.vy * dt;
    }

    // lean (hold)
    let leanInputWanted = (input.isDown('leanRight') ? 1 : 0) - (input.isDown('leanLeft') ? 1 : 0);
    if (this.stance === 'slide' || g.building?.blocksWeapon || input.wasPressed('buildMode')) leanInputWanted = 0;
    let leanLimit = 1;
    if (leanInputWanted !== 0) {
      const side = leanInputWanted;
      _dir.set(rightX * side, 0, rightZ * side);
      const from = _pos.set(this.x, this.y + 1.3, this.z);
      const r = map.raycast(from, _dir, 0.62, { noGround: true });
      const vr = g.vehicles?.raycast?.(from, _dir, 0.62);
      const leanDist = Math.min(r.hit ? r.dist : Infinity, vr?.hit ? vr.dist : Infinity);
      if (leanDist < 0.55) leanLimit = 0.25;
    }
    this.lean = damp(this.lean, leanInputWanted * leanLimit, 11, dt);

    // integrate + collide (feetY lets the player walk on floors/stairs and under upper storeys)
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    _pos.set(nx, 0, nz);
    map.resolveCircle(_pos, 0.34, this.y);
    g.vehicles?.resolveOnFoot?.(_pos, 0.34, this.y);
    const moved = Math.hypot(_pos.x - nx, _pos.z - nz);
    if (moved > 0.02) { // bump slows velocity into walls
      this.vx = (_pos.x - this.x) / Math.max(dt, 0.001) * 0.6;
      this.vz = (_pos.z - this.z) / Math.max(dt, 0.001) * 0.6;
    }
    this.x = _pos.x; this.z = _pos.z;

    // Mantle / hurdle: jump or run into a low ledge, car, crate or edited half-wall and climb over it.
    if (!this.mantle && this.mantleCd <= 0 && (input.wasPressed('jump') || movingAxes.y > 0.35) && (this.grounded || this.vy <= 1.5)) {
      const from = _pos.set(this.x, this.y + 0.55, this.z);
      _dir.set(fwdX, 0, fwdZ);
      const mh = map.raycast(from, _dir, 1.05, { noGround: true });
      if (mh.hit && mh.collider && mh.collider.solid && mh.collider.tag !== 'ramp' && mh.collider.pieceType !== 'floor') {
        const top = mh.collider.maxY;
        const rise = top - this.y;
        if (rise > 0.55 && rise <= 2.15) {
          let dest = null;
          for (const extra of [0.58, 0.14]) {
            const toX = this.x + fwdX * (mh.dist + extra), toZ = this.z + fwdZ * (mh.dist + extra);
            const support = map.floorHeightAt(toX, toZ, top + 0.05, 0.35);
            if (!map.isBlocked(toX, toZ, 0.3, top + 0.05) && support >= top - 0.08) { dest = { toX, toZ, toY: top }; break; }
          }
          if (dest) {
            this.mantle = { t: 0, dur: 0.42, fromX: this.x, fromY: this.y, fromZ: this.z, toX: dest.toX, toY: dest.toY, toZ: dest.toZ, dirX: fwdX, dirZ: fwdZ };
            this.vx = 0; this.vz = 0; this.vy = 0; this.grounded = false;
            this.tacticalSprint = false; this.sprinting = false;
            g.audio?.playFootstep(map.surfaceAt(dest.toX, dest.toZ), { volume: 0.35 });
            this._syncModel(dt); this.syncCamera(dt);
            return;
          }
        }
      }
    }

    // vertical support: ground, build floors and stair ramps
    if (this.grounded) {
      const sup = map.floorHeightAt(this.x, this.z, this.y, 0.56);
      if (sup < this.y - 0.62) { this.grounded = false; this.vy = 0; }
      else this.y = sup;
    }
    if (!this.grounded && this.vy <= 0) {
      const sup = map.floorHeightAt(this.x, this.z, this.y + 0.2, 0.45);
      if (this.y <= sup + 0.001) {
        this.landKick = Math.min(1, 0.35 + Math.abs(this.vy) * 0.12);
        this.shake = Math.max(this.shake, 0.12);
        this.y = sup; this.vy = 0; this.grounded = true;
        g.audio?.playFootstep(map.surfaceAt(this.x, this.z), { volume: 0.65, heavy: true });
      }
    }

    // footsteps + noise
    const sp = this.speed;
    if (this.grounded && sp > 0.7) {
      this.stepAccum += sp * dt;
      const stride = this.tacticalSprint ? 2.35 : (this.sprinting ? 2.15 : (this.crouching ? 1.65 : 1.55));
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        const surf = map.surfaceAt(this.x, this.z);
        g.audio?.playFootstep(surf, { volume: this.crouching ? 0.16 : (this.tacticalSprint ? 0.68 : (this.sprinting ? 0.55 : 0.34)) });
        if (g.emitNoise) g.emitNoise(this.x, this.z, this.tacticalSprint ? 11 : (this.sprinting ? 8 : (this.crouching ? 1.8 : 4.5)), 'player');
      }
      if (this.sprinting && Math.random() < dt * 3) g.audio?.playFootstep(map.surfaceAt(this.x, this.z), { volume: 0.14 });
    } else this.stepAccum = Math.min(this.stepAccum, 1.2);

    // health regen up to 40
    if (this.health < 40 && g.time - this.lastHurtTime > 6) {
      this.health = Math.min(40, this.health + 4.5 * dt);
    }

    // open a nearby door with interact (controller Y is pickaxe toggle while building/harvesting)
    if (input.wasPressed('interact') && !(input.device === 'controller' && g.building?.blocksWeapon)) {
      const door = map.findDoorNear(this.x, this.z, 2.35, this.y);
      if (door && !door.locked && door.target < 0.5) {
        map.openDoor(door, { fast: true });
        g.audio?.playDoor('open', { volume: 0.55 });
        g.notify?.('DOOR OPEN', '');
      }
    }

    // weapon actions
    this._updateWeaponInput(dt);
    this._updateReload(dt);
    this._updateSwitch(dt);
    this._updateADSandFire(dt);
    this._updateNV(dt);

    // light toggle (controller D-pad utilities are suppressed while building/harvesting)
    const padBuild = input.device === 'controller' && g.building?.blocksWeapon;
    if (input.wasPressed('flashlight') && !padBuild) { this.setLight(!this.lightOn); g.audio?.playUi('toggle'); }
    if (input.wasPressed('nightVision') && !padBuild) { this.nvOn = !this.nvOn; g.audio?.playUi('toggle'); }
    // medkit (H / touch MED)
    if (input.wasPressed('medkit') && !padBuild) this.useMedkit();
    // squad order cycle (X / touch ORDER)
    if (input.wasPressed('command') && !padBuild) g.cycleSquadOrder?.();

    // camera bob
    const speedNorm = clamp01(sp / 7.2);
    this.bobT += dt * (this.tacticalSprint ? 14.5 : (this.sprinting ? 12.5 : (this.crouching ? 6.4 : 8.8))) * (this.grounded ? 1 : 0.2);
    this.bobAmt = damp(this.bobAmt, this.grounded ? speedNorm * (1 - this.adsBlend * 0.6) : 0, 8, dt);

    // Third-person avatar + camera. The first-person viewmodel stays hidden.
    this._syncModel(dt);
    this.syncCamera(dt);
    this._updateFlashlight(dt);
    if (this.spotCd > 0 && (this.spotCd < 0.6 || Math.random() < dt * 2)) g.audio?.playCasings?.();
  }

  _updateWeaponInput(dt) {
    const g = this.game, input = g.input;
    // A queued melee hit resolves (or is dropped) even if build mode opens; it must not fire late.
    if (this.meleeHitT >= 0) {
      this.meleeHitT -= dt;
      if (this.meleeHitT < 0) { if (!g.building?.blocksWeapon) this._meleeStrike(); }
    }
    if (g.building?.blocksWeapon) return;
    if (input.wasPressed('weapon1')) this.switchTo('primary');
    if (input.wasPressed('weapon2')) this.switchTo('sidearm');
    if (input.wasPressed('swapWeapon')) this.switchTo(this.current === 'primary' ? 'sidearm' : 'primary');
    if (input.wasPressed('reload')) this.startReload();
    // G is both flashbang and edit wall: aiming at your own wall opens edit mode instead of throwing.
    const editIntent = input.wasPressed('buildEdit') && g.building?.canEditAimed?.();
    if (input.wasPressed('flashbang') && !editIntent) this.throwFlashbang();
    if (input.wasPressed('melee') && this.meleeCd <= 0 && this.switchT <= 0 && !this.reloading) {
      this.meleeCd = 0.8; this.meleeHitT = 0.15;
      g.vm?.startMelee(); g.audio?.playMeleeSwing();
    }
  }

  _meleeStrike() {
    const g = this.game;
    const fwd = this.forwardVec();
    const fl = Math.hypot(fwd.x, fwd.z) || 1;
    const fx = fwd.x / fl, fz = fwd.z / fl;
    if (g.isGuest) return;
    let best = null, bestD = 2.6, bestDy = 0;
    for (const b of g.bots) {
      if (!b || b.dead || b.team === this.team || b.ghost || b.spawnProtect > 0) continue;
      const dx = b.x - this.x, dz = b.z - this.z, dy = (b.y + 1.1 * (b.model?.scale || 1)) - (this.y + 1.1);
      const d = Math.hypot(dx, dy, dz);
      if (d > bestD) continue;
      const dot = (dx * fx + dz * fz) / Math.max(0.001, Math.hypot(dx, dz));
      if (dot < 0.3) continue;
      const ex = this.x, ey = this.y + 1.2 - this.crouchBlend * 0.4, ez = this.z;
      const bx = b.x, by = b.y + 1.1 * (b.model?.scale || 1), bz = b.z;
      if (g.map.rayBlocked(ex, ey, ez, bx, by, bz)) continue;
      // A vehicle hull blocks a melee swing just like a wall does.
      const ldx = bx - ex, ldy = by - ey, ldz = bz - ez, ll = Math.hypot(ldx, ldy, ldz) || 1;
      if (g.vehicles?.raycast) {
        const vh = g.vehicles.raycast({ x: ex, y: ey, z: ez }, { x: ldx / ll, y: ldy / ll, z: ldz / ll }, Math.max(0.1, ll - 0.3));
        if (vh.hit) continue;
      }
      best = b; bestD = d; bestDy = dy;
    }
    if (best) {
      const dmg = best.kind === 'boss' ? 48 : 70;
      const point = new THREE.Vector3(best.x, best.y + 1.15, best.z);
      const dealt = best.takeDamage(dmg, { from: this, attacker: 'player', team: this.team, part: 'body', headshot: false, melee: true, dir: { x: fx, y: bestDy, z: fz }, point, weapon: 'MELEE' });
      if (dealt <= 0) return;
      g.effects?.bloodBurst(point, { x: fx, y: 0.2, z: fz }, false);
      g.audio?.playMeleeHit(); g.input.rumble(0.3, 0.3, 90);
      g.notifyHit?.({ headshot: false, kill: best.dead, melee: true, point, damage: dealt, target: best });
    }
  }

  _updateReload(dt) {
    if (!this.reloading) return;
    const prev = this.reloadT;
    this.reloadT -= dt;
    const def = this.def;
    const dur = Math.max(0.05, this.reloadDur || def.reload);
    const prog = 1 - this.reloadT / dur, prevProg = 1 - prev / dur;
    const stages = [[0.14, 'magout'], [0.46, 'magin'], [0.78, 'slide']];
    for (let i = 0; i < stages.length; i++) {
      if (prevProg < stages[i][0] && prog >= stages[i][0]) {
        this.game.audio?.playReload(stages[i][1]);
        this.reloadStage = i + 1;
      }
    }
    if (this.reloadT <= 0) {
      this.reloading = false; this.reloadT = 0;
      const s = this.slot;
      const need = def.mag - s.mag;
      const take = Math.min(need, s.reserve);
      s.mag += take; s.reserve -= take;
      this.game.audio?.playReload('done');
    }
  }
  startReload() {
    const s = this.slot, def = this.def;
    if (this.reloading || this.switchT > 0) return false;
    if (s.mag >= def.mag || s.reserve <= 0) return false;
    this.reloading = true; this.reloadDur = def.reload; this.reloadT = def.reload; this.reloadStage = 0;
    this.game.vm?.startReload(def.reload);
    this.game.audio?.playReload('start');
    this.cancelMelee();
    return true;
  }
  cancelMelee() { this.meleeHitT = -1; }
  cancelReload() { this.reloading = false; this.reloadT = 0; this.game.vm?.cancelReload(); }

  switchTo(slotName) {
    if (slotName === this.current || !this.slots[slotName]) return;
    if (this.switchT > 0) return;
    this.cancelReload(); this.cancelMelee();
    this.pendingSlot = slotName; this.switchT = this.switchDur;
    this.game.vm?.startSwitch(); this.game.audio?.playWeaponSwitch();
  }
  _updateSwitch(dt) {
    if (this.switchT > 0) {
      this.switchT -= dt;
      if (this.pendingSlot && (this.switchT <= this.switchDur * 0.5 || this.switchT <= 0)) {
        this.current = this.pendingSlot; this.pendingSlot = null;
        this.game.vm?.setWeapon(this.slot.id);
        this.model?.setWeapon?.(this.slot.id);
        this.cooldown = Math.max(this.cooldown, 0.08);
      }
      if (this.switchT < 0) this.switchT = 0;
    }
  }

  _updateADSandFire(dt) {
    const g = this.game, input = g.input, def = this.def;
    if (g.building?.blocksWeapon) return;
    const wantHeld = input.isDown('fire');
    const pressed = input.wasPressed('fire');
    const auto = def.auto;
    const want = auto ? wantHeld : pressed;
    if (!want || this.switchT > 0) return;
    if (this.reloading) return;
    if (this.cooldown > 0) return;
    const s = this.slot;
    if (s.mag <= 0) {
      if (this.spotCd <= 0) {
        this.spotCd = 0.3;
        g.audio?.playDryFire();
        if (s.reserve > 0) this.startReload();
        else g.notify?.('NO AMMO', 'warn');
      }
      return;
    }
    this.fireShot();
  }

  fireShot(forcedDir = null, opts = {}) {
    const g = this.game, def = this.def, s = this.slot;
    // Align the camera with the current look angles before tracing so the shot matches the crosshair.
    this.syncCamera(0);
    // Hit detection follows the actual rendered camera ray, including landing kick and shake.
    const cam = this.eyePos();
    const basePitch = this.pitch + this.camKickPitch, baseYaw = this.yaw + this.camKickYaw;
    const camFwd = g.camera.getWorldDirection(new THREE.Vector3());
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(g.camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(g.camera.quaternion);
    const ctl = g.settings.controls;
    const device = g.input.device;
    const assistDevice = device === 'touch' || device === 'controller' || g.input.padActive || g.input.moveStick.active;
    // spread
    let spread = this.adsBlend > 0.55 ? def.spreadAds : def.spreadHip;
    const moveNorm = clamp01(this.speed / 7.2);
    spread += def.spreadMove * moveNorm * (this.adsBlend > 0.5 ? 0.45 : 1);
    if (!this.grounded) spread += 1.6;
    if (this.crouching || this.stance === 'slide') spread *= 0.72;
    spread += this.bloom;
    if (this.adsBlend > 0.5 && def.sight === 'scope' && this.adsBlend > 0.8) spread *= 0.25;
    spread = Math.max(0.02, spread);

    // aim assist target for magnetism
    let magnet = null;
    if (assistDevice && ctl.aimAssist > 0.01) {
      const t = this.nearestAimTarget(0.12, 42);
      if (t) magnet = t.bot;
    }

    let anyHit = false, anyKill = false, anyHead = false, hitPoint = null, firstTarget = null, totalDamage = 0;
    const fwdBase = camFwd.clone();
    const rx = camRight.x, rz = camRight.z;
    const ux = camUp.x, uy = camUp.y, uz = camUp.z;
    // Tracers and muzzle flash come from the avatar's weapon, not the camera.
    const prx = Math.cos(this.yaw), prz = -Math.sin(this.yaw);
    const muzzlePos = new THREE.Vector3(
      this.x + prx * 0.25 + fwdBase.x * 0.55,
      this.y + 1.35 - this.crouchBlend * 0.35 + fwdBase.y * 0.55,
      this.z + prz * 0.25 + fwdBase.z * 0.55
    );
    for (let p = 0; p < def.pellets; p++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * spread * Math.PI / 180;
      _right.set(rx, 0, rz);
      _dir.copy(fwdBase);
      // build spread offset in camera basis
      _dir.x += (rx * Math.cos(ang) + ux * Math.sin(ang)) * rad;
      _dir.y += (uy * Math.sin(ang)) * rad;
      _dir.z += (rz * Math.cos(ang) + uz * Math.sin(ang)) * rad;
      _dir.normalize();
      // bullet magnetism on touch/controller
      if (magnet && !magnet.dead) {
        const ty = magnet.y + 1.12 * (magnet.model?.scale || 1) - (magnet.crouchBlend || 0) * 0.3;
        _end.set(magnet.x - cam.x, ty - cam.y, magnet.z - cam.z);
        const tl = _end.length(); _end.multiplyScalar(1 / tl);
        const dot = _dir.dot(_end);
        if (dot > 0.955) _dir.lerp(_end, Math.min(0.9, 0.82 * ctl.aimAssist)).normalize();
      }
      const world = g.map.raycast(cam, _dir, def.range);
      const worldT = world.hit ? world.dist : def.range;
      let hitVeh = null, hullT = worldT;
      if (!g.isGuest) {
        const vh = g.vehicles?.raycast?.(cam, _dir, worldT);
        if (vh?.hit) { hullT = vh.dist; hitVeh = vh.vehicle; }
      }
      let maxT = hullT;
      let hitEntity = null, hitPart = null, hitT = maxT;
      if (!g.isGuest) for (const b of g.bots) {
        if (!b || b.dead || b.team === this.team) continue;
        const h = raycastEntity(cam, _dir, hitT, b);
        if (h && h.t < hitT) { hitT = h.t; hitEntity = b; hitPart = h.part; }
      }
      _end.set(cam.x + _dir.x * hitT, cam.y + _dir.y * hitT, cam.z + _dir.z * hitT);
      // tracer from the avatar muzzle
      _muzzle.copy(muzzlePos);
      g.effects?.tracer(_muzzle, _end, def.tracer, def.sound === 'shotgun' ? 0.8 : 1);
      if (hitEntity) {
        const fall = falloffDamage(def, hitT);
        let dmg = def.damage * fall * (hitPart === 'head' ? def.headMult : hitPart === 'legs' ? 0.78 : 1);
        const wasAlive = !hitEntity.dead;
        const info = { from: this, attacker: 'player', team: this.team, part: hitPart, headshot: hitPart === 'head', dir: { x: _dir.x, y: _dir.y, z: _dir.z }, point: _end.clone(), weapon: def.name, weaponId: def.id };
        totalDamage += hitEntity.takeDamage(dmg, info) || 0;
        anyHit = true; if (hitPart === 'head') anyHead = true; if (wasAlive && hitEntity.dead) anyKill = true;
        if (!hitPoint) { hitPoint = _end.clone(); firstTarget = hitEntity; }
        g.effects?.bloodBurst(_end, _dir, hitPart === 'head');
      } else if (hitVeh) {
        const fall = falloffDamage(def, hitT);
        g.vehicles.damageVehicle(hitVeh, def.damage * fall, { from: this, attacker: 'player', team: this.team, weapon: def.name, point: _end.clone() });
        g.effects?.sparks(_end, -_dir.x, 0.2, -_dir.z, 0xffc27a, 5, 3.4, 0.24);
        g.effects?.bulletHole(_end, -_dir.x, 0.2, -_dir.z);
        g.audio?.playArmorHit?.({ volume: 0.4 });
      } else if (world.hit) {
        const n = { x: world.nx, y: world.ny, z: world.nz };
        const wp = world.collider?.piece;
        if (wp) g.building?.damagePiece(wp, def.damage * falloffDamage(def, maxT) * 0.9, { from: this, attacker: 'player', team: this.team, weapon: def.name, point: _end.clone() });
        if (world.tag === 'glass') { g.audio?.playGlass({ volume: 0.5 }); g.effects?.sparks(_end, n.x, n.y, n.z, 0xbfe6ff, 4, 2.4); }
        else if (world.tag === 'metal' || world.tag === 'door') { g.effects?.sparks(_end, n.x, n.y, n.z, 0xffc27a, 5, 3.2); }
        else { g.effects?.dust(_end, n.x, n.y, n.z, 0x9aa2ad, 3); }
        g.effects?.bulletHole(_end, n.x, n.y, n.z);
        if (Math.random() < 0.3) g.audio?.playCasings?.({ volume: 0.25 });
      }
    }

    // consume ammo and apply kick
    s.mag--;
    this.shotsFired++;
    if (anyHit) this.shotsHit++;
    this.cooldown = 60 / def.rpm;
    this.lastFireTime = g.time;
    this.bloom = Math.min(4.5, this.bloom + (def.auto ? 0.2 : 0.5) + (def.pellets > 1 ? 1.1 : 0));
    const adsK = this.adsBlend > 0.5 ? 0.78 : 1;
    this.camKickPitch += def.recoilV * 0.0105 * adsK * (this.crouching ? 0.85 : 1);
    this.camKickYaw += (Math.random() * 2 - 1) * def.recoilH * 0.0095 * (0.6 + adsK * 0.4);
    this.shake = Math.min(1.4, this.shake + def.shake * 0.07);
    g.vm?.fire({ strength: def.flash, side: (Math.random() * 2 - 1) });
    g.audio?.playGunshot(def.sound, { volume: 0.95 });
    g.effects?.muzzleFlash(muzzlePos, 0xffc27a, def.flash);
    g.input.rumble(0.18 + 0.1 * def.flash, 0.1, 55);
    if (g.emitNoise) g.emitNoise(this.x, this.z, def.sound === 'shotgun' || def.sound === 'dmr' ? 34 : 26, 'alpha');
    g.mode?.onPlayerShot?.(this, def);
    if (g.onLocalShot) g.onLocalShot(def, { yaw: baseYaw, pitch: basePitch, hit: anyHit, kill: anyKill });
    if (anyHit) {
      g.audio?.playHit(anyHead, anyKill);
      if (anyKill) g.audio?.playKill();
      g.notifyHit?.({ headshot: anyHead, kill: anyKill, point: hitPoint, target: firstTarget, damage: totalDamage > 0 ? totalDamage : def.damage });
      g.input.rumble(anyKill ? 0.4 : 0.2, 0.25, anyKill ? 110 : 45);
    }
    if (s.mag <= 0 && s.reserve > 0) { /* auto reload shortly when trying to fire again */ }
  }

  _updateGrenades(dt) {
    const g = this.game, map = g.map;
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      n.fuse -= dt;
      n.vy -= 11 * dt;
      let nx = n.x + n.vx * dt, ny = n.y + n.vy * dt, nz = n.z + n.vz * dt;
      // x-z bounce respects the current storey so flashbangs stay on built floors.
      const feetY = Math.max(0, n.y - 0.1);
      if (map.isBlocked(nx, n.z, 0.07, feetY)) { n.vx *= -0.45; nx = n.x; n.vx *= 0.8; }
      if (map.isBlocked(nx, nz, 0.07, feetY)) { n.vz *= -0.45; nz = n.z; n.vz *= 0.8; }
      const floor = map.floorHeightAt(nx, nz, feetY, 0.45) + 0.06;
      if (ny <= floor) { n.y = floor; ny = floor; n.vy = Math.abs(n.vy) > 1.2 ? -n.vy * 0.38 : 0; n.vx *= 0.72; n.vz *= 0.72; }
      n.x = nx; n.y = Math.min(Math.max(0.06, ny), 40); n.z = nz;
      n.mesh.position.set(n.x, n.y, n.z);
      n.mesh.rotation.x += dt * 14; n.mesh.rotation.z += dt * 9;
      if (n.fuse <= 0) {
        const pos = { x: n.x, y: n.y + 0.1, z: n.z };
        g.scene.remove(n.mesh);
        this.nades.splice(i, 1);
        g.audio?.playFlashbang(true);
        g.effects?.flashbang(pos, 1);
        if (g.flashbangExplode) g.flashbangExplode(pos, this, this.team);
        else this.applyFlash(1, 1.6);
      }
    }
  }

  throwFlashbang() {
    if (this.throwCd > 0 || this.dead) return;
    if (this.flashbangs <= 0) { this.game.notify?.('NO FLASHBANGS', 'warn'); return; }
    this.flashbangs--;
    this.throwCd = 0.95;
    this.throwT = 1;
    const fwd = this.forwardVec();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshStandardMaterial({ color: 0x3d4248, metalness: 0.6, roughness: 0.4 }));
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    // Throw from the avatar's chest, not from the camera behind it.
    const x = this.x + rx * 0.22 + fwd.x * 0.45, y = this.y + 1.35 - this.crouchBlend * 0.35, z = this.z + rz * 0.22 + fwd.z * 0.45;
    mesh.position.set(x, y, z);
    this.game.scene.add(mesh);
    this.nades.push({ mesh, x, y, z, vx: fwd.x * 12 + rx * 1.2, vy: fwd.y * 9 + 2.6, vz: fwd.z * 12 + rz * 1.2, fuse: 1.35 });
    this.game.audio?.playFlashbang(false);
    this.game.vm?.startMelee();
  }

  applyFlash(amount, duration) {
    const amt = clamp01(amount);
    if (amt <= 0.02) return;
    if (amt * duration > this.flashBlind * (this.flashBlindMax > 0 ? 0.8 : 1)) { this.flashBlind = amt * duration; this.flashBlindMax = Math.max(0.3, duration); }
  }

  _updateNV(dt) {
    this.nvBlend = damp(this.nvBlend, this.nvOn ? 1 : 0, 9, dt);
  }

  useMedkit() {
    if (this.medCd > 0 || this.medkits <= 0 || this.health >= this.maxHealth || this.dead) return;
    this.medkits--; this.medCd = 1.5;
    this.health = Math.min(this.maxHealth, this.health + 55);
    this.game.audio?.playPickup('med');
    this.game.notify?.('SELF-AID APPLIED  +55 HP', 'ok');
  }

  addAmmo() {
    let added = false;
    for (const key of ['primary', 'sidearm']) {
      const s = this.slots[key], maxR = s.def.reserve + (key === 'primary' ? 60 : 30);
      if (s.reserve < maxR) { s.reserve = Math.min(maxR, s.reserve + (key === 'primary' ? 60 : 30)); added = true; }
    }
    const fbCap = this.hasExtraFlash ? 3 : 2;
    if (this.flashbangs < fbCap) { this.flashbangs++; added = true; }
    return added;
  }
  heal(n) {
    if (this.health >= this.maxHealth) return false;
    this.health = Math.min(this.maxHealth, this.health + n); return true;
  }
  needsPickup(kind) {
    // Match the real caps used by addAmmo(), otherwise a partly refilled reserve can never take another box.
    if (kind === 'ammo') return this.slots.primary.reserve < this.slots.primary.def.reserve + 60 || this.slots.sidearm.reserve < this.slots.sidearm.def.reserve + 30 || this.flashbangs < (this.hasExtraFlash ? 3 : 2);
    if (kind === 'med') return this.health < this.maxHealth * 0.9 || this.medkits < 1;
    return true;
  }
  givePickup(kind) {
    if (kind === 'ammo') return this.addAmmo();
    if (kind === 'med') { const ok = this.heal(45); if (this.medkits < 1) this.medkits++; return ok || true; }
    return false;
  }

  hitParams() {
    const cy = this.crouchBlend * 0.52;
    const headY = this.y + 1.64 - cy;
    const head = { x: this.x + Math.cos(this.yaw) * this.lean * 0.26, y: headY, z: this.z - Math.sin(this.yaw) * this.lean * 0.26, r: 0.19 };
    const body = {
      minX: this.x - 0.3, maxX: this.x + 0.3, minZ: this.z - 0.3, maxZ: this.z + 0.3,
      minY: this.y + 0.52, maxY: headY - 0.16,
    };
    const legs = {
      minX: this.x - 0.24, maxX: this.x + 0.24, minZ: this.z - 0.24, maxZ: this.z + 0.24,
      minY: this.y + 0.05, maxY: this.y + 0.56,
    };
    return { alive: !this.dead && this.invulnT <= 0, head, body, legs };
  }

  takeDamage(amount, opts = {}) {
    if (this.dead || this.invulnT > 0) return 0;
    if (this.game.godMode) return 0;
    const veh = this.game.vehicles?.current;
    if (veh && veh.alive && !opts.ignoreVehicle) {
      this.game.vehicles.damageVehicle(veh, amount, opts);
      if (this.dead || this.game.vehicles.current !== veh) return 0; // destroyed: blast damage was handled on ejection
      amount *= veh.spec.playerDamage ?? 0.25; // armor absorbs most incoming damage
      if (amount < 0.6) {
        this.dmgPulse = Math.min(1.2, this.dmgPulse + 0.06);
        return 0;
      }
    }
    let dmg = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, dmg * 0.55);
      this.armor -= absorbed; dmg -= absorbed;
      if (absorbed > 0.5) this.game.audio?.playArmorHit();
    }
    this.health -= dmg;
    this.damageTaken += dmg;
    this.lastHurtTime = this.game.time;
    this.model?.flash?.();
    this.dmgPulse = Math.min(1.5, this.dmgPulse + 0.35 + dmg / 55);
    this.shake = Math.min(2.2, this.shake + 0.3 + dmg / 60);
    this.game.audio?.playHurt(dmg);
    this.game.input.rumble(0.5, 0.35, 150);
    if (opts.from && opts.from.x !== undefined) {
      const dx = opts.from.x - this.x, dz = opts.from.z - this.z;
      this.hitDir = Math.atan2(-dx, -dz); // world yaw direction of attacker
      this.hitDirT = 1.2;
    }
    if (this.game.onPlayerDamaged) this.game.onPlayerDamaged(dmg, opts);
    if (this.health <= 0) {
      if (this.hasAutoInjector && !this.autoInjectorUsed) {
        this.autoInjectorUsed = true;
        this.health = 55; this.invulnT = 1.4;
        this.game.audio?.playPickup('med');
        this.game.notify?.('AUTO-INJECTOR TRIGGERED', 'ok');
        return dmg;
      }
      this.health = 0;
      this.die(opts);
    }
    return dmg;
  }

  die(opts = {}) {
    if (this.dead) return;
    this.game.vehicles?.handlePlayerDeath?.();
    this.dead = true; this.deadT = 0; this.deathInfo = opts;
    this.sprinting = false; this.tacticalSprint = false; this.tacticalBlend = 0; this.mantle = null; this.mantleBlend = 0; this.adsBlend = 0; this.throwT = 0; this.cancelReload(); this.reloading = false;
    this.setLight(false);
    // Night vision, flash blindness and the damage arrow must not stay frozen on the death screen.
    this.nvOn = false; this.nvBlend = 0; this.flashBlind = 0; this.hitDirT = 0;
    this.lean = 0;
    this.model?.setTool?.(null);
    this.game.vm?.setVisible(false);
    if (this.model?.group) this.model.group.visible = true;
    this._syncModel(0);
    this.game.audio?.playStinger?.('heartSkip');
    this.game.onPlayerDeath?.(opts, this);
  }

  respawn(spawn) {
    this.game.vehicles?.forceExitSilent?.();
    const s = spawn || { x: 0, z: 18, yaw: 0 };
    // Honour a spawn elevation (online floors) while still snapping to the walkable surface at that height.
    const spawnY = Number.isFinite(Number(s.y)) ? Math.max(0, Number(s.y)) : 0;
    this.x = s.x; this.z = s.z; this.y = this.game.map?.floorHeightAt ? this.game.map.floorHeightAt(s.x, s.z, spawnY, 0.6) : spawnY; this.yaw = s.yaw || 0; this.pitch = 0;
    this.vx = 0; this.vz = 0; this.vy = 0; this.grounded = true;
    this.health = this.maxHealth; this.armor = this.armorMax; this.stamina = 100; this.exhausted = false;
    this.dead = false; this.deadT = 0; this.deathInfo = null; this.crouching = false; this.crouchBlend = 0; this.stance = 'stand';
    this.sprintBlend = 0; this.lean = 0; this.adsBlend = 0; this.adsToggle = false; this.bobT = 0; this.bobAmt = 0; this.swayX = 0; this.swayY = 0;
    this.tacticalSprint = false; this.tacticalBlend = 0; this._sprintTapT = -10; this._sprintHoldT = 0; this.mantle = null; this.mantleCd = 0; this.mantleBlend = 0; this.hitDirT = 0; this.stepAccum = 0; this.sprinting = false;
    this.landKick = 0; this.shake = 0; this.throwT = 0; this._wasDriving = false; this.reloadStage = 0;
    this.medCd = 0; this.spotCd = 0; this.slideCd = 0; this.slideT = 0; this.slideDirX = 0; this.slideDirZ = 0; this.leanInput = 0;
    this.camKickPitch = 0; this.camKickYaw = 0; this.meleeCd = 0; this.meleeHitT = -1; this.throwCd = 0; this.cooldown = 0; this.bloom = 0;
    this.lastFireTime = -10; this.lastHurtTime = -10;
    this.medkits = 1; this.flashbangs = this.hasExtraFlash ? 3 : 2; this.autoInjectorUsed = false;
    this.slots.primary = this._makeSlot(this.primaryId); this.slots.sidearm = this._makeSlot('pistol');
    this.current = 'primary'; this.game.vm?.setVisible(false); this.game.vm?.setWeapon(this.primaryId); this.game.vm?.setFlashlight(false);
    this.cancelReload(); this.switchT = 0; this.pendingSlot = null; this.invulnT = 2.0; this.dmgPulse = 0; this.flashBlind = 0;
    this.nvOn = false; this.nvBlend = 0; this.setLight(false); this._clearNades();
    if (this.model) {
      this.model.reset();
      this.model.setWeapon?.(this.slot.id);
      this.model.setChemLight?.(false);
      this.model.group.visible = true;
      this.model.group.position.set(this.x, this.y, this.z);
      this.model.group.rotation.y = this.yaw;
      this._syncModel(0);
    }
    this.snapCamera();
  }

  _updateFlashlight(dt) {
    if (!this.flashlight) return;
    const fwd = this.forwardVec();
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    // Light comes from the avatar's shoulder and points along the camera aim direction.
    const hx = this.x + rx * 0.18, hy = this.cameraEyeY() - 0.12, hz = this.z + rz * 0.18;
    // Flicker slightly on low power/health for horror feel
    const flick = this.health < 30 ? (0.82 + 0.18 * Math.sin(this.game.time * 31) * Math.sin(this.game.time * 7)) : 1;
    this.flashlight.intensity = this.lightOn ? 95 * flick : 0;
    this.flashlight.position.set(hx, hy, hz);
    this.flashlight.target.position.set(hx + fwd.x * 20, hy + fwd.y * 20 - 0.6, hz + fwd.z * 20);
  }

  syncCamera(dt, deadPose = false) {
    const g = this.game, cam = g.camera, bc = g.settings.bodycam || {};
    this._computeCameraPos(this.camPos, deadPose, false, dt);
    this._camInit = true;
    cam.position.copy(this.camPos);
    const t = g.time;
    const bob = bc.cameraBob ?? 0.85;
    const lowHealth = this.health < 40 ? (1 - this.health / 40) : 0;
    const sh = this.shake * 0.018;
    const shP = Math.sin(t * 41 + 1.3) * sh, shY = Math.sin(t * 37) * sh * 0.8;
    let roll = -this.lean * 0.15 + Math.sin(this.bobT) * 0.006 * this.bobAmt * bob;
    if (deadPose) roll = clamp01(this.deadT / 0.8) * 0.9;
    cam.rotation.set(
      this.pitch + this.camKickPitch + shP + (deadPose ? clamp01(this.deadT / 0.8) * 0.35 : 0) - this.landKick * 0.03,
      this.yaw + this.camKickYaw + shY,
      roll + (lowHealth > 0 ? Math.sin(t * 1.7) * 0.01 * lowHealth : 0),
      'YXZ'
    );
    // FOV
    const baseFov = g.settings.video.fov;
    // A low base FOV must never make aiming down sights zoom out (pistol/SMG/shotgun adsFov is 62-68).
    const adsFov = Math.min(baseFov, this.def.adsFov);
    const targetFov = baseFov + (adsFov - baseFov) * this.adsBlend + this.sprintBlend * 3.2 + (deadPose ? -8 * clamp01(this.deadT) : 0);
    // Compare with the live camera FOV: menus, the benchmark and vehicles write cam.fov directly.
    if (Math.abs(cam.fov - targetFov) > 0.03) {
      cam.fov = targetFov; cam.updateProjectionMatrix();
    }
  }

  screenFx() {
    let flash = 0;
    if (this.flashBlind > 0) {
      const k = clamp01(this.flashBlind / Math.max(0.2, this.flashBlindMax));
      flash = Math.pow(k, 1.5) * 0.96;
    }
    const deadFade = this.dead ? clamp01(1 - this.deadT / 1.2) : 1;
    return {
      nv: this.nvBlend,
      damage: clamp(this.dmgPulse * 0.72 + (this.health < 35 ? 0.25 * (1 - this.health / 35) : 0) + (this.dead ? 0.4 : 0), 0, 1.2),
      flash,
      desat: clamp01(this.dmgPulse * 0.5 + (this.health < 35 ? 0.5 * (1 - this.health / 35) : 0) + (this.dead ? 0.8 : 0)),
      fade: deadFade,
      exposureKick: this.nvOn ? 0.1 : 0,
    };
  }
}
