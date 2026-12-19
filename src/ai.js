// Bot AI for suspects, allies and The Warden: squad perception, A* navigation, combat and commands.
import * as THREE from 'three';
import { CharacterModel } from './character.js';
import { DIFFICULTY } from './config.js';
import { raycastEntity, falloffDamage, raySphere } from './combat.js';

export const BOT_WEAPONS = {
  rifle: { key: 'rifle', name: 'AK-74', dmg: 9.5, rpm: 420, burst: [2, 4], spread: 2.5, range: 46, falloffStart: 14, falloffEnd: 36, minDmg: 0.5, sound: 'rifle', preferred: 12, headMult: 1.35, pellets: 1 },
  smg: { key: 'smg', name: 'MP-9', dmg: 7.0, rpm: 760, burst: [4, 6], spread: 3.1, range: 30, falloffStart: 8, falloffEnd: 24, minDmg: 0.4, sound: 'smg', preferred: 8, headMult: 1.25, pellets: 1 },
  shotgun: { key: 'shotgun', name: 'PUMP SHOTGUN', dmg: 6.5, rpm: 52, burst: [1, 1], spread: 4.2, range: 18, falloffStart: 5, falloffEnd: 14, minDmg: 0.2, sound: 'shotgun', preferred: 5.5, headMult: 1.1, pellets: 5 },
  pipe: { key: 'pipe', name: 'PIPE', melee: true, dmg: 24, range: 2.0, speed: 4.2, preferred: 1.4, sound: null },
  boss: { key: 'boss', name: 'WARDEN CANNON', dmg: 10, rpm: 330, burst: [5, 8], spread: 2.1, range: 55, falloffStart: 18, falloffEnd: 42, minDmg: 0.55, sound: 'rifle', preferred: 13, headMult: 1.2, pellets: 1 },
  // Anti-armor gunner: slow, dodgeable rocket that hits vehicles hard and infantry lightly.
  at: {
    key: 'at', name: 'RPG-7', rocket: true, dmg: 62, directR: 1.5, splashDmg: 34, splashRadius: 4.2,
    vehDirect: 190, vehSplash: 88, vehDirectR: 2.7, vehSplashR: 5.4, rocketSpeed: 44,
    rpm: 12, burst: [1, 1], reload: 5.3, spread: 1.2, range: 64, preferred: 18, headMult: 1, pellets: 1, sound: 'shotgun',
  },
  ally: { key: 'ally', name: 'MK-9 CARBINE', dmg: 12, rpm: 480, burst: [2, 4], spread: 2.2, range: 46, falloffStart: 15, falloffEnd: 38, minDmg: 0.5, sound: 'rifle', preferred: 12, headMult: 1.3, pellets: 1 },
};

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

const SUSPECT_NAMES = ['HOOD', 'RABBIT', 'GHOST', 'SPARROW', 'MACE', 'ASH', 'DEX', 'HOUND', 'WREN', 'CINDER', 'ROOK', 'SAINT'];
const ALLY_NAMES = ['OFR. KANE', 'OFR. REYES', 'SGT. VOSS', 'OFR. HALE', 'OFR. PARK', 'OFR. SHAW', 'OFR. DIAZ', 'OFR. COLE'];

export class Bot {
  constructor(game, opts = {}) {
    this.game = game;
    this.team = opts.team || 'bravo';
    this.kind = opts.kind || (this.team === 'alpha' ? 'ally' : 'suspect');
    let autoName = 'THE WARDEN';
    if (this.kind !== 'boss') {
      const pool = this.kind === 'ally' ? ALLY_NAMES : SUSPECT_NAMES;
      // Prefer a name not already used by a live bot on the same team so killfeed/scoreboard rows stay distinct.
      const used = new Set((game.bots || []).filter((b) => b && b !== this && b.team === this.team && !b.removeMe).map((b) => b.name));
      autoName = pool.find((n) => !used.has(n)) || pool[Math.floor(Math.random() * pool.length)];
    }
    this.name = opts.name || autoName;
    this.variant = opts.variant !== undefined ? opts.variant : Math.floor(Math.random() * 4);
    this.boss = this.kind === 'boss';
    this.slotIndex = opts.slotIndex || 0;
    let weaponKey = opts.weapon;
    if (!weaponKey) {
      if (this.kind === 'ally') weaponKey = 'ally';
      else if (this.kind === 'boss') weaponKey = 'boss';
      else weaponKey = ['rifle', 'smg', 'shotgun', 'pipe'][this.variant % 4];
    }
    this.weapon = BOT_WEAPONS[weaponKey] || BOT_WEAPONS.rifle;
    this.model = new CharacterModel({ kind: this.kind, variant: this.variant, name: this.name, weapon: this.weapon.key });

    const diff = DIFFICULTY[game.settings.gameplay.difficulty] || DIFFICULTY.veteran;
    const isEnemy = this.team !== 'alpha';
    this.hpMult = opts.hpMult ?? (this.boss ? 1 : (isEnemy ? diff.enemyHpMult : 1));
    this.maxHp = opts.hp ?? Math.round((this.boss ? 500 : (this.kind === 'ally' ? 115 : 92)) * this.hpMult);
    this.hp = this.maxHp;
    this.maxArmor = opts.armor ?? (this.boss ? 140 : 0);
    this.armor = this.maxArmor;
    this.dmgMult = opts.dmgMult ?? (isEnemy ? diff.botDamage : 1);
    this.accuracy = opts.accuracy ?? (isEnemy ? diff.botAccuracy : 0.56);
    this.reactionBase = opts.reaction ?? (isEnemy ? diff.botReaction : 0.26);
    this.speedMult = opts.speedMult ?? (this.boss ? 0.82 : 1);
    this.scoreValue = this.boss ? 3 : 1;
    this.autoRespawn = !!opts.autoRespawn;
    this.respawnDelay = opts.respawnDelay ?? 4.5;
    this.post = opts.post ? { x: opts.post.x, z: opts.post.z, radius: opts.postRadius ?? 2.4, yaw: opts.postYaw ?? opts.yaw ?? 0 } : null;
    this.order = opts.order || (this.team === 'alpha' ? 'follow' : 'auto');
    this.holdPos = opts.post ? { x: opts.post.x, z: opts.post.z } : null;
    this.isAvatar = !!opts.isAvatar;
    this.isOnline = !!opts.isOnline;
    this.ownerId = opts.ownerId || null;
    this.modeTag = opts.modeTag || null;

    const s = opts.spawn || { x: 0, z: 0, yaw: 0 };
    this.spawnPos = { x: s.x, z: s.z, yaw: s.yaw || 0 };
    const snapped = game.map.findSpawnNear(s.x, s.z, 0.36, 4);
    this.x = snapped.x; this.z = snapped.z; this.y = 0; this.yaw = s.yaw || 0; this.aimPitch = 0;
    this.vx = 0; this.vz = 0; this.speedNow = 0; this.yawRate = 0;

    this.dead = false; this.deadT = 0; this.respawnT = 0;
    this.target = null; this.lastSeen = null; this.lastSeenT = -99; this.noise = null;
    this.alerted = false; this.searchT = 0; this.thinkT = Math.random() * 0.12; this.alertCd = 0;
    this.repathT = 0; this.path = []; this.pathIdx = 0; this.pathGoal = null; this.goal = null;
    this.rocket = null;
    this.state = 'idle'; this.forceState = null;
    this.reactionT = 0; this.shootT = Math.random() * 0.4; this.burstLeft = 0; this.burstPause = 0.2;
    this.reloadT = 0; this.reloading = false; this.meleeCd = 0; this.stunned = 0; this.spawnProtect = 0.6;
    this.aimBlend = 0; this.crouchBlend = 0; this.hitFlash = 0; this.moveDirX = 0; this.moveDirZ = 0; this.moving = false;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1; this.strafeT = rand(0.8, 1.8);
    this.stuckT = 0; this.stuckX = this.x; this.stuckZ = this.z; this.attackT = 0; this.lookT = 0;

    this.model.group.position.set(this.x, this.y, this.z);
    this.model.group.rotation.y = this.yaw;
    game.scene.add(this.model.group);
    if (this.isAvatar) { this.model.group.visible = true; this.autoRespawn = false; }
  }

  get eyeY() { return 1.5 * (this.model.scale || 1); }

  hitParams() {
    const sc = this.model.scale || 1;
    const cy = this.crouchBlend * this.model.crouchDrop;
    const headY = this.y + this.model.headY - cy;
    const r = this.model.headRadius + 0.015;
    const br = this.model.bodyRadius * 0.86;
    return {
      alive: !this.dead && this.spawnProtect <= 0,
      head: { x: this.x, y: headY, z: this.z, r },
      body: { minX: this.x - br, maxX: this.x + br, minZ: this.z - br, maxZ: this.z + br, minY: this.y + 0.5 * sc, maxY: headY - r * 0.65 },
      legs: { minX: this.x - br * 0.8, maxX: this.x + br * 0.8, minZ: this.z - br * 0.8, maxZ: this.z + br * 0.8, minY: this.y + 0.05, maxY: this.y + 0.55 * sc },
    };
  }

  setOrder(order) {
    if (this.team !== 'alpha') return;
    this.order = order;
    if (order === 'hold') this.holdPos = { x: this.x, z: this.z };
    // BREACH advances to the mode objective; leaving noise set would freeze the squad at the player's old position.
    if (order === 'breach') { this.state = 'search'; this.searchT = 10; this.noise = null; this.alerted = true; this.repathT = 0; }
    if (order === 'follow' || order === 'regroup') { this.noise = null; this.target = null; this.repathT = 0; this.forceState = null; }
  }

  hearNoise(x, z, radius, sourceTeam) {
    if (this.dead || this.stunned > 0) return;
    if (sourceTeam === this.team) return;
    const d = Math.hypot(this.x - x, this.z - z);
    if (d > radius) return;
    this.alerted = true;
    if (!this.target && !this.isAvatar) {
      if (this.weapon.melee || this.order === 'auto' || this.order === 'breach' || (this.team === 'bravo' && !this.post) || d < radius * 0.55) {
        this.noise = { x, z };
        this.searchT = this.weapon.melee ? 9 : 6;
        if (!this.post || Math.hypot(this.post.x - x, this.post.z - z) < radius + 3) this.state = 'search';
      }
    }
  }

  stun(duration) {
    if (this.dead) return;
    this.stunned = Math.max(this.stunned, duration * (this.boss ? 0.55 : 1));
    this.burstLeft = 0; this.burstPause = 0.3; this.reactionT = Math.max(this.reactionT, 0.4);
    this.path = []; this.vx *= 0.3; this.vz *= 0.3;
  }

  alertTo(x, z, game, radius = 9) {
    if (this.alertCd > 0) return;
    this.alertCd = 1.2;
    for (const b of game.bots) {
      if (!b || b === this || b.dead || b.team !== this.team) continue;
      if (Math.hypot(b.x - x, b.z - z) < radius) b.hearNoise(x, z, radius, this.team === 'alpha' ? 'bravo' : 'alpha');
    }
  }

  takeDamage(amount, info = {}) {
    if (this.dead || this.spawnProtect > 0 || this.ghost) return 0;
    let dmg = amount;
    if (this.armor > 0) {
      const ab = Math.min(this.armor, dmg * 0.6); this.armor -= ab; dmg -= ab;
    }
    this.hp -= dmg;
    this.hitFlash = 1;
    this.model.flash();
    this.alerted = true;
    // Friendly fire must not make a bot turn and shoot at its own team.
    const foe = info.from && info.from.team !== this.team ? info.from : null;
    if (foe && !this.target) {
      this.target = foe;
      this.lastSeen = { x: foe.x, y: 1.2, z: foe.z };
      this.lastSeenT = this.game.time;
      this.reactionT = Math.min(this.reactionT, this.reactionBase * 0.6 + 0.05);
    }
    if (foe) {
      // remember where the shot came from even if we already have another target
      this.noise = { x: foe.x, z: foe.z };
      if (!this.target) this.state = 'search';
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.die(info);
    }
    return dmg;
  }

  die(info = {}) {
    if (this.dead) return;
    this.dead = true; this.deadT = 0;
    if (this.autoRespawn) this.respawnT = this.respawnDelay;
    this.target = null; this.moving = false; this.vx = 0; this.vz = 0; this.speedNow = 0;
    this.burstLeft = 0; this.reloading = false; this.reloadT = 0; this.stunned = 0;
    this.model.setChemLight(false);
    if (this.game.handleBotDeath) this.game.handleBotDeath(this, info);
  }

  respawn(spawn) {
    const s = spawn || this.spawnPos;
    const snapped = this.game.map.findSpawnNear(s.x, s.z, 0.36, 4);
    this.x = snapped.x; this.z = snapped.z; this.y = 0; this.yaw = s.yaw || 0; this.aimPitch = 0;
    this.vx = 0; this.vz = 0; this.speedNow = 0; this.hp = this.maxHp; this.armor = this.maxArmor;
    this.dead = false; this.deadT = 0; this.respawnT = 0; this.target = null; this.lastSeen = null; this.noise = null;
    this.state = 'idle'; this.searchT = 0; this.alerted = false; this.path = []; this.pathIdx = 0; this.pathGoal = null; this.rocket = null;
    this.reactionT = 0; this.shootT = rand(0.1, 0.4); this.burstLeft = 0; this.burstPause = 0.1; this.reloadT = 0; this.reloading = false;
    this.stunned = 0; this.spawnProtect = 1.2; this.strafeT = rand(0.6, 1.6); this.thinkT = Math.random() * 0.1;
    this.hitFlash = 0; this.forceState = null; this.order = this.team === 'alpha' ? this.order : 'auto';
    this.model.reset();
    this.model.group.position.set(this.x, this.y, this.z);
    this.model.group.rotation.y = this.yaw;
  }

  // ------------------------------------------------------------------ update
  update(dt, game) {
    dt = Math.min(dt, 0.05);
    if (this.rocket) this._updateRocket(dt, game);
    this.thinkT -= dt; this.alertCd -= dt; this.repathT -= dt; this.shootT -= dt; this.meleeCd -= dt; this.spawnProtect -= dt; this.alerted = this.alerted || false;
    this.burstPause -= dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 5);

    // model pose sync
    if (this.dead) {
      this.deadT += dt;
      this.speedNow = 0;
      this.model.update(dt, { speed: 0, moving: false, aiming: false, crouch: 0, dead: true, time: game.time });
      if (this.autoRespawn && !this.isAvatar) {
        this.respawnT -= dt;
        if (this.respawnT <= 0) { if (game.mode?.respawnBot) game.mode.respawnBot(this, game); else this.respawn(); }
      } else if (!this.isAvatar && !this.boss && this.deadT > 2.8) {
        // One-life enemies fade out after their death pose; bosses stay for mode scripts.
        this.removeMe = true;
      }
      return;
    }
    if (this.isAvatar) return; // remote human controlled by snapshots

    // stun handling
    if (this.stunned > 0) {
      this.stunned -= dt;
      this.vx = damp(this.vx, 0, 8, dt); this.vz = damp(this.vz, 0, 8, dt);
      this.speedNow = Math.hypot(this.vx, this.vz);
      this.aimBlend = damp(this.aimBlend, 0, 8, dt);
      this.model.group.position.set(this.x, this.y, this.z);
      this.model.group.rotation.y = this.yaw + Math.sin(game.time * 5 + this.variant) * 0.18 * clamp01(this.stunned);
      this.model.update(dt, { speed: this.speedNow, moving: false, aiming: false, crouch: this.crouchBlend, stunned: clamp01(this.stunned * 1.6), time: game.time });
      if (this.stunned <= 0) { this.reactionT = 0.45; this.alerted = true; }
      return;
    }

    // reload & reaction timers
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.reloading = false; this.burstPause = 0.12; }
    } else if (this.burstLeft <= 0 && this.burstPause <= -1.2 && this.target && !this.weapon.rocket) {
      // occasional reload pause even between bursts
      if (Math.random() < dt * 0.5) { this.reloading = true; this.reloadT = rand(1.1, 2.0); }
    }
    if (this.reactionT > 0) this.reactionT -= dt;

    if (this.thinkT <= 0) {
      this.thinkT = 0.11 + Math.random() * 0.06;
      this._perceive(game);
    }

    // Validate target
    if (this.target && (this.target.dead || (this.target.hp !== undefined && this.target.hp <= 0))) { this.target = null; }

    // decide behavior
    const goal = this._decide(dt, game);
    if (goal) this._moveToward(dt, game, goal.x, goal.z, goal.speed, goal.stopDist ?? 0.5, goal.allowChase);

    // facing
    let desiredYaw = this.yaw, desiredPitch = 0;
    if (this.target && !this.target.dead) {
      const tp = this._targetPoint(this.target);
      const dx = tp.x - this.x, dz = tp.z - this.z;
      const eyeY = this.y + this.eyeY - this.crouchBlend * 0.2;
      desiredYaw = Math.atan2(-dx, -dz);
      desiredPitch = Math.atan2(tp.y - eyeY, Math.hypot(dx, dz));
      const turnRate = this.boss ? 3.4 : 6.8;
      const diff = angDiff(desiredYaw, this.yaw);
      this.yaw += clamp(diff, -turnRate * dt, turnRate * dt);
      this.aimPitch = damp(this.aimPitch, desiredPitch, 8, dt);
      this.aimBlend = damp(this.aimBlend, 1, 8, dt);
      this._aimYaw = desiredYaw;
    } else {
      this.aimBlend = damp(this.aimBlend, 0, 5, dt);
      this.aimPitch = damp(this.aimPitch, 0, 5, dt);
      if (this.moving) {
        desiredYaw = Math.atan2(-this.vx, -this.vz);
        const diff = angDiff(desiredYaw, this.yaw);
        this.yaw += clamp(diff, -5.5 * dt, 5.5 * dt);
      } else if (this.lookT !== 0 || this.state === 'search') {
        this._idleYaw = this._idleYaw === undefined ? this.yaw : this._idleYaw;
        this._idleYaw += Math.sin(game.time * 0.75 + this.variant * 1.7) * dt * 0.7;
        this.yaw += angDiff(this._idleYaw, this.yaw) * Math.min(1, dt * 4);
      } else if (this.post) {
        this.yaw += angDiff(this.post.yaw || this.yaw, this.yaw) * Math.min(1, dt * 2);
      }
      this._aimYaw = desiredYaw;
    }

    // attack logic
    if (this.target && !this.target.dead) {
      const tp = this._targetPoint(this.target);
      const dx = tp.x - this.x, dz = tp.z - this.z, dist = Math.hypot(dx, dz);
      if (this.weapon.melee) {
        if (dist < this.weapon.range && this.meleeCd <= 0 && this.reactionT <= 0) this._meleeAttack(game, this.target, dist);
      } else {
        this._tryFire(game, this.target, dist);
      }
    } else {
      this.burstLeft = 0;
    }

    // model sync
    const sc = this.model.scale || 1;
    this.model.group.position.set(this.x, this.y, this.z);
    this.model.group.rotation.y = this.yaw;
    this.model.update(dt, {
      speed: this.speedNow, moving: this.moving, aiming: this.aimBlend > 0.35, crouch: this.crouchBlend,
      aimingPitch: this.aimPitch, dead: false, stunned: 0, reloading: this.reloading || this.reloadT > 0,
      sprinting: this.speedNow > 4.4 && this.aimBlend < 0.35 && this.crouchBlend < 0.2,
      time: game.time,
    });
  }

  _targetPoint(target) {
    if (target.isPlayer) {
      // Rocket gunners aim at the hull while the player drives, using the same height as the rocket's hull hit test.
      const veh = this.weapon.rocket ? this.game.vehicles?.current : null;
      if (veh && veh.alive) {
        const cy = veh.type === 'tank' ? 1.55 : (veh.type === 'apc' ? 1.35 : 1.15);
        return { x: veh.x, y: cy, z: veh.z };
      }
      return { x: target.x, y: target.y + 1.05 - target.crouchBlend * 0.35, z: target.z };
    }
    const sc = target.model?.scale || 1;
    return { x: target.x, y: target.y + 1.05 * sc - (target.crouchBlend || 0) * 0.3, z: target.z };
  }

  _perceive(game) {
    const player = game.player;
    let best = null, bestScore = Infinity;
    const candidates = [];
    const enemyTeam = this.team === 'alpha' ? 'bravo' : 'alpha';
    const playerVeh = this.weapon.rocket && player && !player.dead && game.vehicles?.current?.alive ? game.vehicles.current : null;
    if (player && !player.dead && player.team !== this.team) candidates.push(player);
    for (const b of game.bots) {
      if (!b || b === this || b.dead || b.team === this.team) continue;
      candidates.push(b);
    }
    const eyeX = this.x, eyeY = this.y + this.eyeY, eyeZ = this.z;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    let seenAny = false;
    for (const t of candidates) {
      const dx = t.x - this.x, dz = t.z - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist > (this.weapon.rocket ? 64 : 52)) continue;
      const tp = this._targetPoint(t);
      // awareness: close targets or alerted units notice from any angle; otherwise front cone
      const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
      const fovCos = this.alerted ? -0.35 : 0.25; // alerted units have ~200° awareness
      if (dist > 2.4 && dot < fovCos) continue;
      if (game.map.rayBlocked(eyeX, eyeY, eyeZ, tp.x, tp.y, tp.z) && game.map.rayBlocked(eyeX, eyeY, eyeZ, tp.x, tp.y + 0.45, tp.z)) continue;
      const ownVeh = (t.isPlayer && game.vehicles?.current?.alive) ? game.vehicles.current : null;
      if (this._vehBlocked(game, eyeX, eyeY, eyeZ, tp.x, tp.y, tp.z, ownVeh)) continue;
      seenAny = true;
      // priority score: nearer + player bias + current target stickiness
      let score = dist + (t === this.target ? -4 : 0) + (t.isPlayer ? -1.5 : 0) + (t.boss ? -1 : 0);
      if (playerVeh && t === player) score -= 16; // rocket gunners hunt armor first
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (best) {
      const newlySeen = !this.target || this.target !== best || !this.alerted;
      this.target = best;
      this.lastSeen = { x: best.x, y: 1.2, z: best.z };
      this.lastSeenT = game.time;
      this.noise = null;
      if (newlySeen) {
        const base = this.reactionBase;
        const distFactor = clamp(Math.hypot(best.x - this.x, best.z - this.z) / 30, 0, 0.35);
        this.reactionT = Math.max(this.reactionT, base + distFactor + Math.random() * 0.1);
        this.alerted = true;
        this.alertTo(best.x, best.z, game);
        if (game.audio && this.team === 'bravo' && Math.random() < 0.25 && game.time - (game.lastAlertCall || -9) > 3) {
          game.lastAlertCall = game.time; game.audio.playStinger('taunt');
        }
      }
      this.state = 'combat';
      return;
    }
    if (!seenAny && this.target) {
      // line of sight lost
      if (game.time - this.lastSeenT > 1.0) {
        if (game.time - this.lastSeenT > 5.2) {
          this.target = null; this.alerted = true;
          this.noise = this.lastSeen ? { x: this.lastSeen.x, z: this.lastSeen.z } : null;
          this.searchT = 5.5; this.state = this.noise ? 'search' : 'idle';
        } else if (this.state === 'combat') {
          this.state = 'hunt'; // move toward last seen position
        }
      }
    } else if (!this.target && this.state === 'combat') {
      this.state = 'search';
    }
  }

  _decide(dt, game) {
    // Returns movement goal or null; sets state.
    const player = game.player;
    const isAlly = this.team === 'alpha';
    const w = this.weapon;

    // --- engaged with a visible target ---
    if (this.target && !this.target.dead && this.state === 'combat') {
      const tp = this._targetPoint(this.target);
      const dx = tp.x - this.x, dz = tp.z - this.z, dist = Math.hypot(dx, dz);
      // leash campaign sentries close to their post
      if (!isAlly && this.post) {
        const fromPost = Math.hypot(this.x - this.post.x, this.z - this.post.z);
        if (fromPost > (this.post.radius + 7)) {
          return { x: this.post.x, z: this.post.z, speed: 3.2, stopDist: 1.0 };
        }
      }
      const stopBase = w.melee ? 1.05 : Math.max(3.2, w.preferred - 3.8);
      let speed = this.boss ? 2.05 : (this.order === 'hold' && isAlly ? 2.5 : (w.rocket ? 2.95 : 3.35)) * this.speedMult;
      if (w.melee) speed = w.speed * this.speedMult;
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = rand(0.9, 2.1); this.strafeDir *= -1; }
      this.moving = true;
      if (dist > w.preferred + 2.5 || w.melee && dist > 1.4) {
        // push to weapon's preferred range
        if (w.melee) return { x: tp.x, z: tp.z, speed, stopDist: 1.3 };
        return { x: tp.x, z: tp.z, speed, stopDist: stopBase, allowChase: true };
      }
      if (dist < (w.melee ? 0.9 : Math.max(2.0, w.preferred - 5.5))) {
        // back off a little
        const nx = this.x - (dx / Math.max(dist, 0.001)) * 2.2, nz = this.z - (dz / Math.max(dist, 0.001)) * 2.2;
        if (game.map.isWalkableWorld(nx, nz) && !game.map.isBlocked(nx, nz, 0.4)) return { x: nx, z: nz, speed: speed * 0.72, stopDist: 0.35 };
      }
      // strafe sideways slowly to be harder to hit (not melee, not boss)
      if (!w.melee && !this.boss && Math.random() < 0.85) {
        const px = -dz / Math.max(dist, 0.001), pz = dx / Math.max(dist, 0.001);
        const sx = this.x + px * this.strafeDir * 1.1, sz = this.z + pz * this.strafeDir * 1.1;
        if (game.map.isWalkableWorld(sx, sz) && !game.map.isBlocked(sx, sz, 0.42)) {
          return { x: sx, z: sz, speed: 1.85 * this.speedMult, stopDist: 0.25, allowChase: true };
        } else this.strafeDir *= -1;
      }
      this.moving = false; this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt);
      return null;
    }

    // --- hunting last seen position ---
    if (this.state === 'hunt' && this.lastSeen) {
      const d = Math.hypot(this.x - this.lastSeen.x, this.z - this.lastSeen.z);
      if (d < 1.2) { this.state = 'search'; this.searchT = 4.5; return null; }
      return { x: this.lastSeen.x, z: this.lastSeen.z, speed: 3.9 * this.speedMult, stopDist: 0.6, allowChase: true };
    }
    // --- investigate noise / breach order ---
    if (this.state === 'search') {
      const n = this.noise;
      if (this.order === 'breach' && isAlly && !n && player) {
        const goal = game.mode?.getBotGoal ? game.mode.getBotGoal(this, game) : null;
        if (goal) return { x: goal.x, z: goal.z, speed: 3.9, stopDist: 1.0, allowChase: true };
        // Modes without getBotGoal (Campaign) still let BREACH push toward the nearest hostile.
        let foe = null, fd = Infinity;
        for (const b of game.bots) {
          if (!b || b === this || b.dead || b.removeMe || b.team === this.team) continue;
          const dd = Math.hypot(b.x - this.x, b.z - this.z);
          if (dd < fd) { fd = dd; foe = b; }
        }
        if (foe) return { x: foe.x, z: foe.z, speed: 3.9, stopDist: 1.0, allowChase: true };
        this.order = 'follow'; return null;
      }
      if (n) {
        const d = Math.hypot(this.x - n.x, this.z - n.z);
        if (d > 1.4) return { x: n.x, z: n.z, speed: (w.melee ? 4.2 : 3.55) * this.speedMult, stopDist: 0.8, allowChase: true };
        this.searchT -= dt;
        if (this.searchT <= 0) {
          this.noise = null;
          if (this.order === 'breach') { this.state = 'search'; this.searchT = 10; } else {
            this.state = 'idle'; this.alerted = false; if (this.post) this.searchT = 0;
          }
        }
      } else {
        this.searchT -= dt;
        if (this.searchT <= 0) this.state = this.order === 'breach' ? 'search' : 'idle';
        if (this.order === 'breach' && this.searchT <= 0) this.searchT = 10;
      }
      this.moving = false; this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt);
      return null;
    }

    // --- allies ---
    if (isAlly) {
      if (this.order === 'hold' && this.holdPos) {
        const d = Math.hypot(this.x - this.holdPos.x, this.z - this.holdPos.z);
        if (d > 1.3) return { x: this.holdPos.x, z: this.holdPos.z, speed: 3.4, stopDist: 0.7 };
        this.moving = false; this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); return null;
      }
      if (this.order === 'auto' && game.mode?.getBotGoal) {
        const goal = game.mode.getBotGoal(this, game);
        if (goal) return { x: goal.x, z: goal.z, speed: goal.speed || 3.6, stopDist: 0.9, allowChase: false };
      }
      if (player && !player.dead) {
        const idx = this.slotIndex % 3;
        const lat = [-1.6, 1.7, 0.2][idx], back = [1.9, 2.2, 3.1][idx];
        const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
        let tx = player.x + rx * lat + Math.sin(player.yaw) * back;
        let tz = player.z + rz * lat + Math.cos(player.yaw) * back;
        const wpt = game.map.nearestWalkable(tx, tz, 4);
        if (wpt) { tx = wpt.x; tz = wpt.z; }
        const d = Math.hypot(this.x - tx, this.z - tz);
        if (d > 1.15) {
          if (d > 24 && !this.target) { // catch-up teleport when far behind and out of sight
            const sp = game.map.findSpawnNear(player.x, player.z, 0.36, 6);
            if (sp && !game.map.isBlocked(sp.x, sp.z, 0.36)) { this.x = sp.x; this.z = sp.z; this.path = []; }
          }
          return { x: tx, z: tz, speed: d > 6 ? 4.65 : 3.55, stopDist: 0.7 };
        }
      }
      this.moving = false; this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt);
      return null;
    }

    // --- enemies / suspects ---
    if (this.post) {
      const d = Math.hypot(this.x - this.post.x, this.z - this.post.z);
      if (d > this.post.radius) return { x: this.post.x, z: this.post.z, speed: 2.5 * this.speedMult, stopDist: 0.6 };
      // occasionally shuffle within post radius
      if (!this._wanderT || this._wanderT <= 0) {
        this._wanderT = rand(2.5, 5);
        const p = game.map.randomPointNear(this.post.x, this.post.z, this.post.radius);
        this._wander = p;
      }
      this._wanderT -= dt;
      if (this._wander && Math.hypot(this.x - this._wander.x, this.z - this._wander.z) > 0.8) return { x: this._wander.x, z: this._wander.z, speed: 1.35 * this.speedMult, stopDist: 0.5 };
      this.moving = false; this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt);
      return null;
    }
    if (game.mode?.getBotGoal) {
      const goal = game.mode.getBotGoal(this, game);
      if (goal) return { x: goal.x, z: goal.z, speed: goal.speed || 3.6, stopDist: 0.9, allowChase: false };
    }
    if (player && !player.dead) return { x: player.x, z: player.z, speed: 3.4 * this.speedMult, stopDist: 1.0, allowChase: true };
    this.moving = false; this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt);
    return null;
  }

  // True when a vehicle hull (not the target's own) sits between two points.
  _vehBlocked(game, ex, ey, ez, tx, ty, tz, ignore = null) {
    const m = game.vehicles; if (!m?.raycast) return false;
    const dx = tx - ex, dy = ty - ey, dz = tz - ez, len = Math.hypot(dx, dy, dz);
    if (len < 0.4) return false;
    const hit = m.raycast({ x: ex, y: ey, z: ez }, { x: dx / len, y: dy / len, z: dz / len }, len - 0.25, { ignore });
    return !!hit.hit;
  }

  _moveToward(dt, game, gx, gz, speed, stopDist = 0.5, allowChase = true) {
    const map = game.map;
    const totalD = Math.hypot(gx - this.x, gz - this.z);
    if (totalD <= stopDist) { this.moving = false; this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); return; }
    // path management
    // Repath on a timer or when the goal moves; an empty path must not trigger findPath every frame.
    if (!this.pathGoal || Math.hypot(this.pathGoal.x - gx, this.pathGoal.z - gz) > 1.6 || this.repathT <= 0) {
      this.pathGoal = { x: gx, z: gz };
      this.path = map.findPath(this.x, this.z, gx, gz) || [];
      this.pathIdx = 0;
      this.repathT = 0.7 + Math.random() * 0.5;
    }
    let wx = gx, wz = gz;
    if (this.path.length > 0) {
      while (this.pathIdx < this.path.length - 1 && Math.hypot(this.path[this.pathIdx].x - this.x, this.path[this.pathIdx].z - this.z) < 0.62) this.pathIdx++;
      const wp = this.path[this.pathIdx];
      wx = wp.x; wz = wp.z;
    }
    let dx = wx - this.x, dz = wz - this.z;
    let d = Math.hypot(dx, dz);
    if (d < 0.001) { this.moving = false; return; }
    dx /= d; dz /= d;
    // open doors in the way
    const nearDoor = map.findDoorNear(this.x + dx * 0.9, this.z + dz * 0.9, 2.1, this.y);
    if (nearDoor && nearDoor.target < 0.5 && !nearDoor.locked) {
      const dd = Math.hypot(nearDoor.cx - this.x, nearDoor.cz - this.z);
      if (dd < 2.3) {
        // make sure we are heading roughly toward the door
        const tx = nearDoor.cx - this.x, tz = nearDoor.cz - this.z;
        if ((tx * dx + tz * dz) > -0.2) {
          map.openDoor(nearDoor, { fast: this.alerted && !this.post, breach: false });
          if (game.audio && Math.hypot(nearDoor.cx - game.player.x, nearDoor.cz - game.player.z) < 20) game.audio.playDoor('open', { volume: 0.35 });
        }
      }
    }
    // separation from other bots
    let sepX = 0, sepZ = 0;
    for (const b of game.bots) {
      if (!b || b === this || b.dead) continue;
      const sx = this.x - b.x, sz = this.z - b.z, sd = Math.hypot(sx, sz);
      const rr = this.boss || b.boss ? 1.15 : 0.8;
      if (sd > 0.001 && sd < rr) { const k = (rr - sd) / rr; sepX += (sx / sd) * k * 2.2; sepZ += (sz / sd) * k * 2.2; }
    }
    let tvx = dx * speed + sepX, tvz = dz * speed + sepZ;
    const tvLen = Math.hypot(tvx, tvz);
    if (tvLen > speed * 1.15) { tvx *= speed * 1.15 / tvLen; tvz *= speed * 1.15 / tvLen; }
    this.vx = damp(this.vx, tvx, 7.5, dt); this.vz = damp(this.vz, tvz, 7.5, dt);
    const pos = tmpV.set(this.x + this.vx * dt, 0, this.z + this.vz * dt);
    map.resolveCircle(pos, this.boss ? 0.4 : 0.3, this.y);
    game.vehicles?.resolveOnFoot?.(pos, this.boss ? 0.4 : 0.3, this.y);
    const moved = Math.hypot(pos.x - this.x, pos.z - this.z);
    this.x = pos.x; this.z = pos.z;
    // Follow ground, built floors and stairs under the bot instead of staying glued to y=0.
    if (map.floorHeightAt) {
      const fy = map.floorHeightAt(this.x, this.z, this.y);
      if (fy > this.y) this.y = Math.min(fy, this.y + 6.5 * dt);
      else this.y = Math.max(fy, this.y - 9.5 * dt);
    }
    this.moving = true;
    this.moveDirX = dx; this.moveDirZ = dz;

    // stuck detection: break a player build in the way, open a nearby door, or repath
    this.stuckT += dt;
    if (this.stuckT > 0.7) {
      const prog = Math.hypot(this.x - this.stuckX, this.z - this.stuckZ);
      if (prog < 0.18) {
        if (!this.weapon.rocket) {
          const bp = this._findBlockingPiece(game, this.x + dx * 3.2, 1.2, this.z + dz * 3.2, 3.4);
          if (bp) {
            this._attackPiece(game, bp.piece, bp, bp.dist);
            this.repathT = 0;
            this.stuckT = 0; this.stuckX = this.x; this.stuckZ = this.z;
            return;
          }
        }
        const door = map.findDoorNear(this.x, this.z, 2.4, this.y);
        if (door && door.target < 0.5 && !door.locked) { map.openDoor(door, { fast: true, breach: Math.random() < 0.35 }); if (game.audio) game.audio.playDoor('breach', { volume: 0.35 }); }
        this.repathT = 0; this.pathIdx = 0;
        const alt = map.randomPointNear(this.x, this.z, 1.2);
        this._wander = alt;
      }
      this.stuckT = 0; this.stuckX = this.x; this.stuckZ = this.z;
    }
  }

  // First player-built piece between the bot's eye and a point, or null.
  _findBlockingPiece(game, tx, ty, tz, maxDist) {
    const eyeY = this.y + this.eyeY - this.crouchBlend * 0.2;
    const dx = tx - this.x, dy = ty - eyeY, dz = tz - this.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.4) return null;
    const dist = Math.min(len, maxDist);
    const ix = dx / len, iy = dy / len, iz = dz / len;
    const hit = game.map.raycast({ x: this.x, y: eyeY, z: this.z }, { x: ix, y: iy, z: iz }, dist, { skipDoors: true, noGround: true });
    if (!hit.hit || !hit.collider || !hit.collider.piece || hit.collider.piece.dead) return null;
    return { piece: hit.collider.piece, x: this.x + ix * hit.dist, y: eyeY + iy * hit.dist, z: this.z + iz * hit.dist, dist: hit.dist };
  }

  // Shoot or swing at a blocking player build. Returns true when an attack landed.
  _attackPiece(game, piece, point, dist) {
    if (!piece || piece.dead || !game.building) return false;
    const w = this.weapon;
    if (w.rocket) return false;
    if (this.stunned > 0 || this.reactionT > 0 || this.reloading || this.reloadT > 0 || this.burstPause > 0 || this.shootT > 0) return false;
    const eyeY = this.y + this.eyeY - this.crouchBlend * 0.2;
    if (w.melee) {
      if (dist > w.range + 0.7 || this.meleeCd > 0) return false;
      this.meleeCd = 0.85; this.attackT = 0.3;
      game.building.damagePiece(piece, w.dmg * this.dmgMult * 1.4, { from: this, attacker: this.name, team: this.team, weapon: w.name, point });
      game.effects?.dust(point, 0, 1, 0, 0xb08a5c, 4);
      game.audio?.playMeleeHit?.({ volume: 0.5 });
      game.lastCombatT = game.time;
      return true;
    }
    if (dist > w.range * 1.05) return false;
    const wantYaw = Math.atan2(-(point.x - this.x), -(point.z - this.z));
    const wantPitch = Math.atan2(point.y - eyeY, Math.max(0.01, dist));
    if (Math.abs(angDiff(wantYaw, this.yaw)) > 0.3 || Math.abs(wantPitch - this.aimPitch) > 0.34) return false;
    if (this.burstLeft <= 0) this.burstLeft = Math.round(rand(w.burst[0], w.burst[1]));
    this.burstLeft--;
    this.shootT = 60 / w.rpm * (w.key === 'shotgun' ? 1.15 : 1);
    if (this.burstLeft <= 0) this.burstPause = w.key === 'shotgun' ? rand(1.0, 1.5) : rand(0.55, 0.95);
    this.model.group.updateMatrixWorld(true);
    this.model.muzzle.getWorldPosition(tmpV2);
    const muzzle = { x: tmpV2.x, y: tmpV2.y, z: tmpV2.z };
    const origin = { x: this.x, y: eyeY, z: this.z };
    const dx = point.x - origin.x, dy = point.y - origin.y, dz = point.z - origin.z;
    const dl = Math.hypot(dx, dy, dz) || 1;
    const dir = { x: dx / dl, y: dy / dl, z: dz / dl };
    const end = { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist };
    game.effects?.tracer(muzzle, end, 0xffb060, 0.9);
    game.effects?.muzzleFlash(muzzle, 0xffb25a, 0.85);
    game.building.damagePiece(piece, w.dmg * (w.pellets || 1) * 0.85 * this.dmgMult, { from: this, attacker: this.name, team: this.team, weapon: w.name, point: end });
    game.effects?.dust(end, -dir.x, 0.3, -dir.z, 0x9aa2ad, 3);
    const pl = game.player;
    if (pl && game.audio) {
      const ddx = this.x - pl.x, ddz = this.z - pl.z, d = Math.hypot(ddx, ddz);
      const vol = clamp(1.05 - d / 55, 0.12, 1) * 0.75;
      const rx = Math.cos(pl.yaw), rz = -Math.sin(pl.yaw);
      const pan = clamp(((ddx * rx + ddz * rz) / Math.max(1, d)) * 0.85, -0.85, 0.85);
      game.audio.playGunshot(w.sound, { volume: vol, pan, muffled: d > 26 });
    }
    game.lastCombatT = game.time;
    return true;
  }

  _tryFire(game, target, dist) {
    const w = this.weapon;
    if (w.melee) return;
    if (this.stunned > 0 || this.reactionT > 0 || this.reloading || this.reloadT > 0 || this.burstPause > 0 || this.shootT > 0) return;
    if (w.rocket) { this._fireRocket(game, target, dist); return; }
    if (dist > w.range * 1.05) return;
    // aim alignment
    const tp = this._targetPoint(target);
    const eyeY = this.y + this.eyeY - this.crouchBlend * 0.2;
    const ey = tp.y - eyeY;
    const wantYaw = Math.atan2(-(tp.x - this.x), -(tp.z - this.z));
    const wantPitch = Math.atan2(ey, Math.max(0.01, dist));
    const yawErr = Math.abs(angDiff(wantYaw, this.yaw));
    const pitchErr = Math.abs(wantPitch - this.aimPitch);
    const tol = this.boss ? 0.22 : 0.19;
    if (yawErr > tol || pitchErr > tol + 0.08) return;
    // LOS double-check: if a player build is in the way, shoot through it
    if (game.map.rayBlocked(this.x, eyeY, this.z, tp.x, tp.y, tp.z)) {
      const bp = this._findBlockingPiece(game, tp.x, tp.y, tp.z, w.range);
      if (bp) this._attackPiece(game, bp.piece, bp, bp.dist);
      return;
    }
    if (this.burstLeft <= 0) {
      this.burstLeft = Math.round(rand(w.burst[0], w.burst[1]));
      if (this.weapon.key === 'shotgun') this.burstLeft = 1;
    }
    this.burstLeft--;
    this.shootT = 60 / w.rpm * (w.key === 'shotgun' ? 1.15 : 1);
    if (this.burstLeft <= 0) {
      this.burstPause = w.key === 'shotgun' ? rand(1.15, 1.7) : rand(0.65, 1.1);
      if (Math.random() < 0.28) { this.reloading = true; this.reloadT = rand(1.2, 2.1); }
    }

    // muzzle world position
    this.model.group.updateMatrixWorld(true);
    this.model.muzzle.getWorldPosition(tmpV2);
    const muzzle = { x: tmpV2.x, y: tmpV2.y, z: tmpV2.z };
    const origin = tmpV.set(this.x, eyeY, this.z);
    const movingPen = clamp(this.speedNow / 4, 0, 1) * 1.25;
    const targetMoving = target.isPlayer ? (target.speed || 0) > 1.8 : (target.speedNow || 0) > 1.2;
    const targetCrouch = (target.crouchBlend || 0) > 0.5;
    const acc = clamp(this.accuracy, 0.2, 0.95);
    let spreadDeg = w.spread * (1.9 - 0.95 * acc) + movingPen + (targetMoving ? 0.7 : 0) + (targetCrouch ? 0.35 : 0);
    if (this.stunned > 0) spreadDeg += 3;
    spreadDeg = Math.max(0.25, spreadDeg);
    let anyHit = false, killed = false, headHit = false;
    const baseDir = tmpV2.set(tp.x - origin.x, tp.y - origin.y, tp.z - origin.z).normalize().clone();
    for (let i = 0; i < (w.pellets || 1); i++) {
      const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * spreadDeg * Math.PI / 180;
      const dir = baseDir.clone();
      // perpendicular basis
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const ux = -Math.sin(this.yaw) * 0 + Math.sin(this.yaw) * Math.sin(this.aimPitch), uy = Math.cos(this.aimPitch), uz = Math.cos(this.yaw) * Math.sin(this.aimPitch);
      dir.x += (rx * Math.cos(ang) + ux * Math.sin(ang)) * rad;
      dir.y += (uy * Math.sin(ang)) * rad;
      dir.z += (rz * Math.cos(ang) + uz * Math.sin(ang)) * rad;
      dir.normalize();
      const world = game.map.raycast(origin, dir, w.range);
      let maxT = world.hit ? world.dist : w.range;
      const vh = game.vehicles?.raycast?.(origin, dir, w.range);
      const blockVeh = (vh && vh.hit && vh.dist < maxT) ? vh : null;
      if (blockVeh) maxT = blockVeh.dist;
      let hitEnt = null, hitPart = null, hitT = maxT;
      if (target && !target.dead) {
        const h = raycastEntity(origin, dir, hitT, target);
        if (h && h.t < hitT) { hitT = h.t; hitEnt = target; hitPart = h.part; }
      }
      // check other enemies too (stray bullets can hit anyone on the opposing team)
      for (const b of game.bots) {
        if (!b || b === this || b.dead || b.team === this.team || b === target) continue;
        const h = raycastEntity(origin, dir, hitT, b);
        if (h && h.t < hitT) { hitT = h.t; hitEnt = b; hitPart = h.part; }
      }
      const end = { x: origin.x + dir.x * (hitEnt ? hitT : maxT), y: origin.y + dir.y * (hitEnt ? hitT : maxT), z: origin.z + dir.z * (hitEnt ? hitT : maxT) };
      game.effects?.tracer(muzzle, end, 0xffb060, 0.9);
      if (hitEnt) {
        const fall = falloffDamage(w, hitT);
        let dmg = w.dmg * fall * (hitPart === 'head' ? (w.headMult || 1.3) : hitPart === 'legs' ? 0.8 : 1) * this.dmgMult;
        const info = { from: this, attacker: this.name, team: this.team, part: hitPart, headshot: hitPart === 'head', dir: { x: dir.x, y: dir.y, z: dir.z }, point: { x: end.x, y: end.y, z: end.z }, weapon: w.name };
        const wasAlive = !hitEnt.dead;
        if (game.damageEntity) game.damageEntity(hitEnt, dmg, info);
        else hitEnt.takeDamage?.(dmg, info);
        anyHit = true; if (hitPart === 'head') headHit = true; if (wasAlive && hitEnt.dead) killed = true;
        game.effects?.bloodBurst(end, dir, hitPart === 'head');
      } else if (blockVeh) {
        // Stray bot rounds dent vehicle armor instead of passing through the hull.
        const vdmg = w.dmg * falloffDamage(w, maxT) * 0.5 * this.dmgMult;
        game.vehicles.damageVehicle?.(blockVeh.vehicle, vdmg, { from: this, attacker: this.name, team: this.team, weapon: w.name, point: { x: end.x, y: end.y, z: end.z } });
        game.effects?.sparks(end, blockVeh.nx, blockVeh.ny, blockVeh.nz, 0xffd28a, 3, 2.2);
      } else if (world.hit) {
        if (world.collider?.piece) game.building?.damagePiece(world.collider.piece, w.dmg * falloffDamage(w, maxT) * 0.8, { from: this, attacker: this.name, team: this.team, weapon: w.name, point: { x: end.x, y: end.y, z: end.z } });
        if (world.tag === 'glass') game.effects?.sparks(end, world.nx, world.ny, world.nz, 0xbfe6ff, 3, 2.2);
        else game.effects?.dust(end, world.nx, world.ny, world.nz, 0x9aa2ad, 2);
        if (Math.random() < 0.6) game.effects?.bulletHole(end, world.nx, world.ny, world.nz);
      }
    }
    game.effects?.muzzleFlash(muzzle, 0xffb25a, 0.85);
    // audio for nearby player
    const pl = game.player;
    if (pl && game.audio) {
      const dx = this.x - pl.x, dz = this.z - pl.z, dist = Math.hypot(dx, dz);
      const vol = clamp(1.05 - dist / 55, 0.12, 1) * 0.82;
      const rx = Math.cos(pl.yaw), rz = -Math.sin(pl.yaw);
      const pan = clamp(((dx * rx + dz * rz) / Math.max(1, dist)) * 0.85, -0.85, 0.85);
      game.audio.playGunshot(w.sound, { volume: vol, pan, muffled: dist > 26 });
    }
    if (game.onBotShot) game.onBotShot(this, target, { hit: anyHit, headshot: headHit, kill: killed, dist });
  }

  // ------------------------------------------------------------------ anti-armor rockets
  _fireRocket(game, target, dist) {
    const w = this.weapon;
    if (this.rocket) return;
    if (dist > w.range * 1.05) return;
    const tp = this._targetPoint(target);
    const eyeY = this.y + this.eyeY - this.crouchBlend * 0.2;
    // Against armor, mirror _perceive's two-ray sight check: if the hull centre is behind low cover
    // but the upper ray is clear, fire high over it. Infantry still need a clear centre ray.
    let losY = tp.y;
    if (game.map.rayBlocked(this.x, eyeY, this.z, tp.x, tp.y, tp.z)) {
      const armored = target.isPlayer && this.game.vehicles?.current?.alive;
      if (!armored || game.map.rayBlocked(this.x, eyeY, this.z, tp.x, tp.y + 0.45, tp.z)) return;
      losY = tp.y + 0.45;
    }
    const wantYaw = Math.atan2(-(tp.x - this.x), -(tp.z - this.z));
    const aimY = Math.max(0.8, losY - 0.12);
    const wantPitch = Math.atan2(aimY - eyeY, Math.max(0.01, dist));
    if (Math.abs(angDiff(wantYaw, this.yaw)) > 0.24 || Math.abs(wantPitch - this.aimPitch) > 0.3) return;
    // reload starts as soon as the rocket leaves the tube
    this.reloading = true; this.reloadT = w.reload + Math.random() * 0.8; this.burstLeft = 0; this.shootT = 0.35; this.burstPause = 0.25;
    this.model.group.updateMatrixWorld(true);
    this.model.muzzle.getWorldPosition(tmpV2);
    const origin = { x: tmpV2.x, y: tmpV2.y, z: tmpV2.z };
    let dx = tp.x - origin.x, dy = aimY - origin.y, dz = tp.z - origin.z;
    let len = Math.hypot(dx, dy, dz) || 1; dx /= len; dy /= len; dz /= len;
    // slight random spread; no lead on moving targets, so a moving vehicle can dodge the rocket
    const rad = Math.sqrt(Math.random()) * w.spread * Math.PI / 180, a = Math.random() * Math.PI * 2;
    let ux = -dz, uz = dx; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    dx += ux * Math.cos(a) * rad; dz += uz * Math.cos(a) * rad; dy += Math.sin(a) * rad;
    len = Math.hypot(dx, dy, dz) || 1; dx /= len; dy /= len; dz /= len;
    const sp = w.rocketSpeed;
    this.rocket = {
      x: origin.x, y: origin.y, z: origin.z, vx: dx * sp, vy: dy * sp, vz: dz * sp, speed: sp,
      ttl: w.range / sp + 0.5, t: 0, smokeT: 0, trailT: 0, weapon: w, team: this.team, owner: this, from: this.name,
    };
    game.effects?.muzzleFlash?.(origin, 0xffc27a, 1.7);
    game.effects?.light?.(origin, 22, 0xffb060, 0.12);
    game.audio?.playRocketFire?.({ x: origin.x, z: origin.z });
    game.lastCombatT = game.time;
    game.onBotShot?.(this, target, { hit: false, headshot: false, kill: false, dist, rocket: true });
    game.emitNoise?.(this.x, this.z, 34, this.team);
    this.alerted = true;
  }

  _updateRocket(dt, game) {
    const r = this.rocket; if (!r) return;
    const w = r.weapon, sp = r.speed || 44;
    r.t += dt;
    const dir = { x: r.vx / sp, y: r.vy / sp, z: r.vz / sp };
    const stepLen = sp * dt;
    const from = { x: r.x, y: r.y, z: r.z };
    const worldHit = game.map.raycast(from, dir, stepLen + 0.2, { noGround: false });
    let hitT = worldHit.hit ? worldHit.dist : stepLen;
    let hit = !!worldHit.hit;
    // Any vehicle hull (including neutral cars and armor other than the player's) stops the rocket.
    const vhR = game.vehicles?.raycast?.(from, dir, hitT);
    let hitVeh = (vhR && vhR.hit && vhR.dist < hitT) ? vhR.vehicle : null;
    if (hitVeh) { hitT = vhR.dist; hit = true; }
    const p = game.player, veh = game.vehicles?.current;
    if (p && !p.dead && r.team !== p.team) {
      if (veh && veh.alive) {
        // swept hit test against two spheres along the hull
        const cy = veh.type === 'tank' ? 1.55 : (veh.type === 'apc' ? 1.35 : 1.15);
        for (const off of [-veh.spec.capOff, veh.spec.capOff]) {
          const cx = veh.x - Math.sin(veh.yaw) * off, cz = veh.z - Math.cos(veh.yaw) * off;
          const t = raySphere(from.x, from.y, from.z, dir.x, dir.y, dir.z, cx, cy, cz, veh.spec.capR + 0.38);
          if (t >= 0 && t < hitT) { hitT = t; hit = true; }
        }
      } else {
        const hp = raycastEntity(from, dir, hitT, p);
        if (hp && hp.t < hitT) { hitT = hp.t; hit = true; }
      }
    }
    // hostile bots can also stop a rocket
    for (const b of game.bots) {
      if (!b || b.dead || b === r.owner || b.team === r.team) continue;
      const hb = raycastEntity(from, dir, hitT, b);
      if (hb && hb.t < hitT) { hitT = hb.t; hit = true; }
    }
    if (hit) {
      const pos = { x: from.x + dir.x * Math.max(0, hitT), y: from.y + dir.y * Math.max(0, hitT), z: from.z + dir.z * Math.max(0, hitT) };
      this.rocket = null;
      this._rocketExplode(pos, r, game, hitVeh);
      return;
    }
    r.x = from.x + r.vx * dt; r.y = from.y + r.vy * dt; r.z = from.z + r.vz * dt;
    const to = { x: r.x, y: r.y, z: r.z };
    game.effects?.tracer?.(from, to, 0xffcf8a, 1.8);
    r.smokeT -= dt; r.trailT -= dt;
    if (r.smokeT <= 0) {
      r.smokeT = 0.035;
      game.effects?._spawnSprite?.(from.x, from.y, from.z, {
        map: game.effects.tex.U.smoke, additive: false, color: 0x8d9196, opacity: 0.3, life: 0.6,
        vx: (Math.random() - 0.5) * 0.5, vy: 0.35, vz: (Math.random() - 0.5) * 0.5, grav: -0.2, drag: 1.8, s0: 0.2, s1: 0.9, peak: 0.3,
      });
    }
    if (r.trailT <= 0) {
      r.trailT = 0.03;
      game.effects?._spawnSprite?.(to.x, to.y, to.z, {
        map: game.effects.tex.U.glow, color: 0xffc070, opacity: 0.8, life: 0.09, s0: 0.34, s1: 0.22, grav: 0, drag: 0,
      });
    }
    if (r.y <= 0.08 || r.t >= r.ttl) {
      const pos = { x: r.x, y: Math.max(0.2, r.y), z: r.z };
      this.rocket = null;
      this._rocketExplode(pos, r, game);
    }
  }

  _rocketExplode(pos, r, game, hitVeh = null) {
    const w = r.weapon, p = game.player;
    game.effects?.cannonBlast?.(pos, 1.0);
    game.audio?.playVehicleGun?.('explosion', { x: pos.x, z: pos.z });
    game.building?.damageInRadius(pos.x, pos.y, pos.z, w.splashRadius, w.splashDmg * 1.5, { from: r.owner, attacker: r.from, team: r.team, weapon: w.name });
    const veh = game.vehicles?.current;
    const hadVeh = !!(veh && veh.alive);
    if (hadVeh && p && p.team !== r.team) {
      // distance to the hull's long axis in the ground plane
      const fx = -Math.sin(veh.yaw), fz = -Math.cos(veh.yaw);
      const dx = pos.x - veh.x, dz = pos.z - veh.z;
      const along = clamp(dx * fx + dz * fz, -veh.spec.capOff, veh.spec.capOff);
      const d = Math.hypot(pos.x - (veh.x + fx * along), pos.z - (veh.z + fz * along));
      let dmg = 0;
      if (d <= w.vehDirectR) dmg = w.vehDirect;
      else if (d < w.vehSplashR) dmg = w.vehSplash * (1 - (d - w.vehDirectR) / (w.vehSplashR - w.vehDirectR));
      if (dmg > 6) {
        game.vehicles.damageVehicle(veh, dmg, { rocket: true, from: r.owner, weapon: w.name });
        if (p && !p.dead && game.vehicles.current === veh) {
          p.shake = Math.min(2.4, (p.shake || 0) + 0.5);
          game.input?.rumble?.(0.6, 0.4, 160);
        }
      }
    }
    // Parked cars, neutral vehicles or other armor that stopped the rocket take hull damage too.
    if (hitVeh && hitVeh.alive && hitVeh !== veh) {
      const hfx = -Math.sin(hitVeh.yaw), hfz = -Math.cos(hitVeh.yaw);
      const hdx = pos.x - hitVeh.x, hdz = pos.z - hitVeh.z;
      const hAlong = clamp(hdx * hfx + hdz * hfz, -hitVeh.spec.capOff, hitVeh.spec.capOff);
      const hd = Math.hypot(pos.x - (hitVeh.x + hfx * hAlong), pos.z - (hitVeh.z + hfz * hAlong));
      let hDmg = 0;
      if (hd <= w.vehDirectR) hDmg = w.vehDirect;
      else if (hd < w.vehSplashR) hDmg = w.vehSplash * (1 - (hd - w.vehDirectR) / (w.vehSplashR - w.vehDirectR));
      if (hDmg > 6) game.vehicles.damageVehicle(hitVeh, hDmg, { rocket: true, from: r.owner, weapon: w.name });
    }
    const baseInfo = { from: r.owner, attacker: r.from, team: r.team, weapon: w.name, weaponId: 'rpg7', part: 'body', headshot: false };
    // player on foot (skip if the blast was already resolved through the vehicle hull)
    if (p && !p.dead && p.team !== r.team && !hadVeh) {
      const dx = p.x - pos.x, dz = p.z - pos.z, dy = 1.0 - pos.y;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.35);
      let dmg = 0;
      if (d <= w.directR) dmg = w.dmg;
      else if (d < w.splashRadius) dmg = w.splashDmg * (1 - (d - w.directR) / (w.splashRadius - w.directR));
      if (dmg > 3) {
        const info = { ...baseInfo, dir: { x: dx / Math.max(0.01, d), y: 0.2, z: dz / Math.max(0.01, d) }, point: { x: pos.x, y: pos.y, z: pos.z } };
        if (game.damageEntity) game.damageEntity(p, dmg, info); else p.takeDamage?.(dmg, info);
      }
    }
    // hostile bots caught in the blast
    for (const b of game.bots) {
      if (!b || b.dead || b.team === r.team) continue;
      const d = Math.hypot(b.x - pos.x, (b.y + 1.0) - pos.y, b.z - pos.z);
      if (d > w.splashRadius + 0.8) continue;
      const fall = clamp01(1 - Math.max(0, d - 0.6) / w.splashRadius);
      if (fall <= 0.05) continue;
      b.spawnProtect = 0;
      b.takeDamage(w.splashDmg * 1.25 * fall, { ...baseInfo, dir: { x: 0, y: 0.3, z: 0 }, point: { x: b.x, y: 1.0, z: b.z } });
    }
  }

  _meleeAttack(game, target, dist) {
    const eyeY = this.y + this.eyeY - this.crouchBlend * 0.2;
    const tp0 = this._targetPoint(target);
    // A swing cannot reach through walls or a vehicle hull.
    if (game.map.rayBlocked(this.x, eyeY, this.z, tp0.x, tp0.y, tp0.z) || this._vehBlocked(game, this.x, eyeY, this.z, tp0.x, tp0.y, tp0.z)) { this.meleeCd = 0.45; return; }
    this.meleeCd = 0.95; this.attackT = 0.3;
    this.model.group.updateMatrixWorld(true);
    this.model.muzzle.getWorldPosition(tmpV2);
    if (game.audio && game.player) {
      const d = Math.hypot(this.x - game.player.x, this.z - game.player.z);
      if (d < 16) game.audio.playMeleeSwing({ volume: clamp(1 - d / 16, 0.1, 0.9) });
    }
    const tp = this._targetPoint(target);
    const info = { from: this, attacker: this.name, team: this.team, part: 'body', headshot: false, melee: true, dir: { x: (tp.x - this.x) / Math.max(0.01, dist), y: 0, z: (tp.z - this.z) / Math.max(0.01, dist) }, point: { x: tp.x, y: tp.y, z: tp.z }, weapon: 'PIPE' };
    const dmg = this.weapon.dmg * this.dmgMult;
    if (game.damageEntity) game.damageEntity(target, dmg, info); else target.takeDamage?.(dmg, info);
    game.effects?.bloodBurst(tp, info.dir, false);
    if (game.audio) game.audio.playMeleeHit({ volume: 0.6 });
  }
}
