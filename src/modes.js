// Game modes: Team Deathmatch vs bots, 4-mission campaign, Night Siege survival.
import { CAMPAIGN, DIFFICULTY, padButtonShortName } from './config.js';
import { formatKeyName } from './utils.js';
import { CAPTURE_POINTS, ASSAULT_BASES } from './world/citydata.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const keyOf = (game, action, fallback) => {
  if (game.input?.device === 'touch') return fallback;
  if (game.input?.device === 'controller') {
    const pad = game.settings?.controls?.padBindings?.[action];
    if (pad !== undefined && pad !== null) return padButtonShortName(pad);
  }
  const code = game.settings?.controls?.bindings?.[action];
  return code ? formatKeyName(code) : fallback;
};
const nearestHostile = (game) => {
  const p = game.player; let best = null, bestD = Infinity;
  for (const b of game.bots) {
    if (!b || b.dead || b.team === p.team) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best ? { bot: best, dist: bestD } : null;
};
const rand = (a, b) => a + Math.random() * (b - a);
const snap = (game, p, radius = 0.4, maxDist = 6) => {
  const s = game.map.findSpawnNear(p.x, p.z, radius, maxDist);
  return { x: s.x, z: s.z, yaw: p.yaw ?? 0 };
};
const inZone = (zone, x, z) => x >= zone.x1 && x <= zone.x2 && z >= zone.z1 && z <= zone.z2;

// ===========================================================================
// TEAM DEATHMATCH (free play + online PvP host)
// ===========================================================================
export class TdmMode {
  constructor(opts = {}) {
    this.id = 'tdm';
    this.name = 'TEAM DEATHMATCH';
    this.scoreTarget = opts.scoreTarget || 45;
    this.allyCount = opts.allies !== undefined ? opts.allies : 3;
    this.enemyCount = opts.enemies !== undefined ? opts.enemies : 4;
    this.duration = opts.duration || 600;
    this.opts = opts;
    this.over = false;
    this.score = { alpha: 0, bravo: 0 };
    this.timeLeft = this.duration;
    this.playerRespawnT = 0;
    this.botGoals = new Map();
    this.startTime = 0;
    this.killsByPlayer = 0;
    this.online = !!opts.online;
    this.humanTeamCount = opts.humanTeams || null;
  }

  setup(game) {
    const map = game.map;
    this.startTime = game.time;
    this.score = { alpha: 0, bravo: 0 };
    this.timeLeft = this.duration;
    this.over = false; this.playerRespawnT = 0; this.botGoals.clear(); this.killsByPlayer = 0;
    const spawn = this.pickSpawn(game, 'alpha');
    game.player.team = 'alpha';
    game.player.resetForMode(spawn);
    for (let i = 0; i < this.allyCount; i++) {
      const sp = snap(game, map.spawnAnchors.alpha[(i + 1) % map.spawnAnchors.alpha.length], 0.4, 5);
      game.spawnBot({
        team: 'alpha', kind: 'ally', slotIndex: i, variant: i, spawn: sp, order: 'auto',
        autoRespawn: true, respawnDelay: 5.0, modeTag: 'tdm',
      });
    }
    for (let i = 0; i < this.enemyCount; i++) {
      const sp = snap(game, map.spawnAnchors.bravo[i % map.spawnAnchors.bravo.length], 0.4, 5);
      game.spawnBot({
        team: 'bravo', kind: 'suspect', variant: i % 4, spawn: sp, order: 'auto',
        autoRespawn: true, respawnDelay: 5.0, modeTag: 'tdm',
      });
    }
    if (game.audio) game.audio.playStinger('waveStart');
  }

  pickSpawn(game, team) {
    const anchors = team === 'alpha' ? game.map.spawnAnchors.alpha : game.map.spawnAnchors.bravo;
    let best = anchors[0], bestScore = -1;
    for (let k = 0; k < 4; k++) {
      const a = anchors[Math.floor(Math.random() * anchors.length)];
      let minD = 60;
      for (const b of game.bots) {
        if (!b || b.dead || b.team === team) continue;
        minD = Math.min(minD, Math.hypot(b.x - a.x, b.z - a.z));
      }
      if (game.player && !game.player.dead && team !== game.player.team) minD = Math.min(minD, Math.hypot(game.player.x - a.x, game.player.z - a.z));
      if (minD > bestScore) { bestScore = minD; best = a; }
    }
    return snap(game, best, 0.42, 5);
  }

  respawnBot(bot, game) {
    const sp = this.pickSpawn(game, bot.team);
    bot.respawn(sp);
    if (bot.post) bot.post = null;
  }

  getBotGoal(bot, game) {
    const g = this.botGoals.get(bot);
    if (g && game.time - g.t < rand(7, 11)) return { x: g.x, z: g.z, speed: 3.55 };
    const pois = game.map.tdmPOIs;
    let best = null, bestScore = -1e9;
    for (const p of pois) {
      const d = Math.hypot(p.x - bot.x, p.z - bot.z);
      // Push gently toward the enemy half, keep fights near the city centre, and avoid stale far corners.
      const adv = clamp(bot.team === 'alpha' ? -p.z : p.z, -75, 75) * 0.06;
      let s = Math.random() * 5 + Math.min(d, 28) * 0.16 + adv - Math.max(0, Math.hypot(p.x, p.z) - 140) * 0.09;
      if (d < 3.5) s -= 9;
      if (s > bestScore) { bestScore = s; best = p; }
    }
    if (!best) return null;
    this.botGoals.set(bot, { x: best.x, z: best.z, t: game.time });
    return { x: best.x, z: best.z, speed: 3.55 };
  }

  update(dt, game) {
    if (this.over) return;
    this.timeLeft -= dt;
    if (this.playerRespawnT > 0) {
      this.playerRespawnT -= dt;
      if (this.playerRespawnT <= 0) game.respawnPlayer(this.pickSpawn(game, 'alpha'));
    }
    if (this.timeLeft <= 0) {
      const result = this.score.alpha === this.score.bravo ? 'draw' : (this.score.alpha > this.score.bravo ? 'victory' : 'defeat');
      this.finish(game, result);
    }
  }

  onBotKilled(bot, info, game) {
    if (this.over) return;
    // Friendly fire, neutral blasts and self-inflicted deaths must not award a point to either team.
    if (info.team === 'neutral' || (info.team && info.team === bot.team) || (info.from && info.from.team === bot.team)) return;
    const killerTeam = (info.team && info.team !== bot.team) ? info.team : (bot.team === 'alpha' ? 'bravo' : 'alpha');
    this.score[killerTeam] += bot.scoreValue || 1;
    if (killerTeam !== bot.team && (info.from === game.player || info.attacker === 'player')) this.killsByPlayer += 1;
    if (this.score.alpha >= this.scoreTarget || this.score.bravo >= this.scoreTarget) {
      this.finish(game, this.score.alpha >= this.scoreTarget ? 'victory' : 'defeat');
    }
  }

  onPlayerKilled(info, game) {
    if (this.over) return;
    // Player deaths award Bravo a point just like a squad bot's death.
    this.score.bravo += 1;
    if (this.score.bravo >= this.scoreTarget) { this.finish(game, 'defeat'); return; }
    this.playerRespawnT = 3.0;
  }

  finish(game, result) {
    if (this.over) return;
    this.over = true;
    game.endMatch({
      result, mode: 'tdm', modeName: 'TEAM DEATHMATCH', score: { ...this.score }, target: this.scoreTarget,
      duration: game.time - this.startTime, wavesCleared: 0, kills: this.killsByPlayer,
    });
  }

  getHud(game) {
    return {
      mode: 'tdm', modeName: 'TEAM DEATHMATCH',
      objective: `FIRST TO ${this.scoreTarget}`,
      sub: `ALPHA ${this.score.alpha}  //  BRAVO ${this.score.bravo}`,
      scoreAlpha: this.score.alpha, scoreBravo: this.score.bravo, scoreTarget: this.scoreTarget,
      timeLeft: this.timeLeft,
      respawnT: game.player.dead ? this.playerRespawnT : 0,
      enemiesLeft: game.bots.filter((b) => b.team === 'bravo' && !b.dead).length,
      next: 'Push with your squad — eliminate the marked hostiles',
    };
  }
  getMarkers(game) {
    const h = nearestHostile(game);
    if (!h) return [];
    return [{ x: h.bot.x, y: 1.55, z: h.bot.z, kind: 'hostiles', label: 'HOSTILE', distance: h.dist }];
  }
  cleanup() {}
}

// ===========================================================================
// CAMPAIGN - BLACKOUT PROTOCOL
// ===========================================================================
export class CampaignMode {
  constructor(missionIndex = 0, opts = {}) {
    this.id = 'campaign';
    this.missionIndex = clamp(missionIndex | 0, 0, CAMPAIGN.length - 1);
    this.mission = CAMPAIGN[this.missionIndex];
    this.name = this.mission.name;
    this.over = false;
    this.stepIndex = 0;
    this.step = null;
    this.stepStart = 0;
    this.transitionT = 0;
    this.completing = false;
    this.failed = false; this.failT = 0;
    this.holdT = 0; this.holdNear = false;
    this.surviveT = 0; this.waveT = 0; this.wavesSpawned = 0;
    this.clearT = 0;
    this.spawnedForStep = [];
    this.playerRespawnT = 0;
    this.rewardMult = 1;
    this.opts = opts;
  }

  setup(game) {
    this.over = false; this.failed = false; this.failT = 0; this.stepIndex = 0;
    this.transitionT = 0; this.completing = false; this.holdT = 0; this.clearT = 0;
    const m = this.mission;
    const sp = snap(game, m.start, 0.42, 6);
    game.player.team = 'alpha';
    game.player.resetForMode(sp);
    // allies near the player
    const count = m.allies || 0;
    const offsets = [{ x: -1.6, z: 1.2 }, { x: 1.6, z: 1.8 }, { x: 0, z: 2.6 }];
    for (let i = 0; i < count; i++) {
      const p = snap(game, { x: sp.x + offsets[i].x, z: sp.z + offsets[i].z, yaw: sp.yaw }, 0.4, 9);
      game.spawnBot({ team: 'alpha', kind: 'ally', slotIndex: i, variant: i + 1, spawn: p, order: 'follow', autoRespawn: false, modeTag: 'campaign' });
    }
    this.radioQueue = [{ who: 'DISPATCH', text: `Team 7, ${m.name.toLowerCase()}. Move in.`, delay: 1.2 }];
    this.beginStep(game);
  }

  beginStep(game) {
    const step = this.mission.steps[this.stepIndex];
    this.step = step; this.stepStart = game.time;
    this.holdT = 0; this.holdNear = false; this.clearT = 0; this.wavesSpawned = 0; this.waveT = 0; this.spawnedForStep = [];
    this.completing = false; this.transitionT = 0;
    if (step.type === 'survive') { this.surviveT = step.duration; this.waveT = 0.6; }
    if (step.spawns && step.spawns.length) {
      for (const s of step.spawns) this.spawnEnemy(game, s);
    }
    if (step.radio) this.radioQueue.push({ who: step.radio.who, text: step.radio.text, delay: 1.5 });
    if (step.alert) game.banner?.(step.label.toUpperCase(), step.alert);
    game.audio?.playStinger('objective');
    if (step.type === 'survive' && game.audio) game.audio.playStinger('alarm');
  }

  spawnEnemy(game, s) {
    const kind = s.boss ? 'boss' : 'suspect';
    let variant = Math.floor(Math.random() * 4);
    let weapon;
    if (s.boss) weapon = 'boss';
    else {
      // choose a weapon that matches the spawn point distance / role; keep mix
      variant = s.variant !== undefined ? s.variant : Math.floor(Math.random() * 4);
    }
    const bot = game.spawnBot({
      team: 'bravo', kind, name: s.name, boss: !!s.boss, variant, weapon,
      spawn: { x: s.x, z: s.z, yaw: s.yaw ?? 0 },
      post: s.boss ? null : { x: s.x, z: s.z }, postRadius: s.boss ? 0 : 2.5, postYaw: s.yaw ?? 0,
      autoRespawn: false, modeTag: 'campaign', order: 'post',
    });
    this.spawnedForStep.push(bot);
    return bot;
  }

  aliveEnemies(game) { return game.bots.filter((b) => b.team === 'bravo' && !b.dead); }
  // Enemies belonging to the current step when it spawned its own group; otherwise all hostiles.
  // This stops leftover enemies from earlier steps blocking a clear objective on the far side of the map.
  stepEnemies(game) {
    const own = this.spawnedForStep.filter((b) => b && b.team === 'bravo');
    return own.length ? own : game.bots.filter((b) => b.team === 'bravo');
  }
  aliveStepEnemies(game) { return this.stepEnemies(game).filter((b) => !b.dead); }
  inDefendZone(step, x, z) { return !step.zones?.length || step.zones.some((zn) => inZone(zn, x, z)); }

  completeStep(game) {
    if (this.completing || this.over) return;
    this.completing = true; this.transitionT = 0.85;
    game.audio?.playStinger('objective');
    game.notify?.('OBJECTIVE COMPLETE', 'ok');
  }

  update(dt, game) {
    if (this.over) return;
    // queued radio
    if (this.radioQueue) {
      for (let i = this.radioQueue.length - 1; i >= 0; i--) {
        const r = this.radioQueue[i]; r.delay -= dt;
        if (r.delay <= 0) { game.addRadio(r.who, r.text); this.radioQueue.splice(i, 1); }
      }
    }
    if (this.failed) {
      this.failT -= dt;
      if (this.failT <= 0) this.finish(game, 'defeat');
      return;
    }
    if (this.completing) {
      // Dying during the short completion transition must not award the mission.
      if (game.player.dead) { this.completing = false; return; }
      this.transitionT -= dt;
      if (this.transitionT <= 0) {
        if (this.stepIndex >= this.mission.steps.length - 1) { this.finish(game, 'victory'); return; }
        this.stepIndex++;
        this.beginStep(game);
      }
      return;
    }
    if (this.playerRespawnT > 0) {
      this.playerRespawnT -= dt;
      if (this.playerRespawnT <= 0) { this.failed = true; this.failT = 1.4; }
    }
    const step = this.step, p = game.player;
    if (!step || p.dead) return;
    const nearGround = Math.abs(p.y || 0) <= 1.8;
    if (step.type === 'clear') {
      // M4 completes when the Warden and his spawned guard are down, not when every enemy on the map is dead.
      if (this.aliveStepEnemies(game).length === 0) {
        this.clearT += dt;
        if (this.clearT > 0.7) this.completeStep(game);
      } else this.clearT = 0;
    } else if (step.type === 'reach') {
      if (nearGround && inZone(step.zone, p.x, p.z)) this.completeStep(game);
    } else if (step.type === 'interact') {
      const pos = step.pos;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      // A solid wall blocks the hold prompt; a player in the corridor cannot use the breaker through the wall.
      this.holdNear = nearGround && d <= 2.9 && !game.map.rayBlocked(p.x, (p.y || 0) + 1.2, p.z, pos.x, pos.y ?? 1.25, pos.z);
      const padBuild = game.input.device === 'controller' && game.building?.blocksWeapon;
      const holding = this.holdNear && game.input.isDown('interact') && !padBuild && this.holdT < step.hold;
      if (holding) {
        this.holdT = Math.min(step.hold, this.holdT + dt);
        if (this.holdT >= step.hold) this.completeStep(game);
      } else if (this.holdT > 0) {
        this.holdT = Math.max(0, this.holdT - dt * 1.8);
      }
    } else if (step.type === 'survive') {
      // The relay only boots while the player is inside the archive defend zone on the ground floor.
      const inDefend = nearGround && this.inDefendZone(step, p.x, p.z);
      this._zoneWarnT = Math.max(0, (this._zoneWarnT || 0) - dt);
      if (!inDefend) {
        // Pause the boot and wave clock outside the zone so leaving gives no free time.
        this.waveT = Math.max(this.waveT, 0.4);
        if (this._zoneWarnT <= 0) {
          this._zoneWarnT = 5;
          game.notify?.('RETURN TO THE ARCHIVE', 'warn');
          game.banner?.('OUTSIDE THE ARCHIVE', 'Relay boot paused. Get back inside.', 1.8);
        }
      } else {
        this.surviveT -= dt;
        this.waveT -= dt;
        const zoneCenter = step.zones?.[0] ? { x: (step.zones[0].x1 + step.zones[0].x2) / 2, z: (step.zones[0].z1 + step.zones[0].z2) / 2 } : { x: p.x, z: p.z };
        if (this.waveT <= 0 && this.surviveT > 0) {
          const interval = step.interval || 12;
          this.waveT = interval;
          this.wavesSpawned++;
          const pool = (step.spawnPool || []).filter((s) => Math.hypot(s.x - zoneCenter.x, s.z - zoneCenter.z) < 21);
          const usable = pool.length ? pool : (step.spawnPool || []);
          const maxAlive = 5;
          // Count only this step's wave enemies so leftovers from earlier steps never suppress a wave.
          const aliveWave = this.spawnedForStep.filter((b) => b && b.team === 'bravo' && !b.dead).length;
          const n = Math.min(step.waveSize || 2, Math.max(0, maxAlive - aliveWave));
          for (let i = 0; i < n; i++) {
            // choose spawn point: prefer ones not too close to player
            let chosen = usable[Math.floor(Math.random() * usable.length)];
            let bestD = -1;
            for (let k = 0; k < 5; k++) {
              const c = usable[Math.floor(Math.random() * usable.length)];
              const dd = Math.min(Math.hypot(c.x - p.x, c.z - p.z), 99) + Math.random() * 3;
              if (dd > bestD) { bestD = dd; chosen = c; }
            }
            if (chosen) {
              const bot = this.spawnEnemy(game, { x: chosen.x, z: chosen.z, yaw: chosen.yaw || 0 });
              // only count against waves if alive (keep bot in game; cap handled above)
              bot.post = null; bot.postRadius = 0;
            }
          }
          if (this.wavesSpawned === 1) game.audio?.playStinger('warning');
        }
        if (this.surviveT <= 0) { this.surviveT = 0; this.completeStep(game); }
      }
    }
  }

  onBotKilled(bot, info, game) {
    if (!bot.boss) return;
    game.audio?.playStinger('powerdown');
    // Do not announce extraction here: the clear step only completes once the Warden AND
    // his guard are down, and the next step's alert banner then calls for extraction.
  }

  onPlayerKilled(info, game) {
    if (this.failed || this.over) return;
    this.playerRespawnT = 1.6;
    game.audio?.playStinger('powerdown');
  }

  finish(game, result) {
    if (this.over) return;
    this.over = true;
    game.endMatch({
      result, mode: 'campaign', modeName: this.mission.name, missionId: this.mission.id, missionIndex: this.missionIndex,
      score: null, target: 0, duration: game.time - (game.modeStartTime || 0), wavesCleared: 0, kills: game.playerKills || 0,
    });
  }

  getMarker(game) {
    const step = this.step, p = game.player;
    if (!step) return null;
    if (step.type === 'interact') {
      const m = step.marker || { x: step.pos.x, y: 1.4, z: step.pos.z };
      return { x: m.x, y: m.y ?? 1.35, z: m.z, kind: 'objective', label: step.label, distance: Math.hypot(p.x - m.x, p.z - m.z) };
    }
    if (step.type === 'reach') {
      const z = step.zone;
      const x = (z.x1 + z.x2) / 2, zz = (z.z1 + z.z2) / 2;
      return { x, y: 1.6, z: zz, kind: 'objective', label: step.label, distance: Math.max(0, Math.hypot(p.x - x, p.z - zz)) };
    }
    if (step.type === 'survive' && step.zones?.[0]) {
      const z = step.zones[0];
      const x = (z.x1 + z.x2) / 2, zz = (z.z1 + z.z2) / 2;
      return { x, y: 1.8, z: zz, kind: 'defend', label: 'HOLD THE ARCHIVE', distance: Math.hypot(p.x - x, p.z - zz) };
    }
    if (step.type === 'clear') {
      const alive = this.aliveStepEnemies(game);
      if (alive.length > 0) {
        let cx = 0, cz = 0; for (const b of alive) { cx += b.x; cz += b.z; }
        cx /= alive.length; cz /= alive.length;
        return { x: cx, y: 1.7, z: cz, kind: 'hostiles', label: `HOSTILES ×${alive.length}`, distance: Math.hypot(p.x - cx, p.z - cz) };
      }
    }
    return null;
  }
  getMarkers(game) { const m = this.getMarker(game); return m ? [m] : []; }

  getHud(game) {
    const step = this.step, p = game.player;
    if (!step) return {};
    const alive = this.aliveStepEnemies(game);
    let sub = '', next = '', guide = '';
    const useKey = keyOf(game, 'interact', 'USE');
    if (step.type === 'clear') {
      sub = `HOSTILES REMAINING: ${alive.length}`;
      next = alive.length ? `Eliminate the hostiles — follow the red marker (${alive.length} left)` : 'Area clear — hold position';
    } else if (step.type === 'interact') {
      const dist = Math.round(Math.hypot(p.x - step.pos.x, p.z - step.pos.z));
      sub = this.holdT > 0 ? 'HOLDING…' : (this.holdNear ? `HOLD ${useKey.toUpperCase()} TO PROCEED` : `REACH THE MARKED OBJECTIVE — ${dist}m`);
      if (this.holdT > 0) next = `Keep holding ${useKey}…`;
      else if (this.holdNear) { next = `Hold ${useKey} to ${step.label.toLowerCase()}`; guide = 'interact'; }
      else next = `Follow the yellow arrow to the ${step.label.toLowerCase()} (${dist}m)`;
    } else if (step.type === 'reach') {
      const z = step.zone; const cx = (z.x1 + z.x2) / 2, cz = (z.z1 + z.z2) / 2;
      const dist = Math.round(Math.hypot(p.x - cx, p.z - cz));
      sub = `${z.label || 'OBJECTIVE'} — ${dist}m`;
      next = `Follow the yellow arrow to ${z.label || 'the objective'} (${dist}m)`;
    } else if (step.type === 'survive') {
      // Must match the update rule: a built floor above the archive does not count as inside.
      const inDefend = Math.abs(p.y || 0) <= 1.8 && this.inDefendZone(step, p.x, p.z);
      if (inDefend) {
        sub = `RELAY BOOT ${Math.round((1 - this.surviveT / step.duration) * 100)}%  //  HOSTILES ${alive.length}`;
        next = `Stay in the archive — relay online in ${Math.ceil(this.surviveT)}s`;
      } else {
        sub = `OUTSIDE THE ARCHIVE — RELAY BOOT PAUSED  //  HOSTILES ${alive.length}`;
        next = 'Get back inside the archive to resume the relay boot';
      }
    }
    const bossBot = game.bots.find((b) => b && b.boss && !b.dead);
    return {
      mode: 'campaign', modeName: this.mission.name, missionCode: this.mission.code,
      objective: step.label, sub, next, guide,
      stepIndex: this.stepIndex, stepTotal: this.mission.steps.length,
      boss: bossBot ? { hp: Math.max(0, bossBot.hp) + Math.max(0, bossBot.armor || 0), max: Math.max(1, (bossBot.maxHp || 1) + (bossBot.maxArmor || 0)) } : null,
      enemiesLeft: alive.length,
      interact: step.type === 'interact' ? { near: this.holdNear, progress: this.holdT / step.hold, label: step.label } : null,
      surviveT: step.type === 'survive' ? this.surviveT : null, surviveTotal: step.type === 'survive' ? step.duration : null,
    };
  }
  cleanup() {}
}

// ===========================================================================
// NIGHT SIEGE (endless survival waves; also used for online co-op host)
// ===========================================================================
const SIEGE_SPAWNS = [
  { x: 16.2, z: 19.5, yaw: Math.PI }, { x: -12.0, z: 21.0, yaw: Math.PI }, { x: 7.5, z: 20.2, yaw: Math.PI },
  { x: 22.0, z: 8.5, yaw: 1.57 }, { x: 22.2, z: -3.5, yaw: 1.57 }, { x: 20.5, z: -17.5, yaw: 0.2 },
  { x: 8.0, z: -19.0, yaw: 0.0 }, { x: -6.0, z: -18.2, yaw: 0.0 }, { x: -16.0, z: -17.2, yaw: -0.4 },
  { x: -22.5, z: -5.0, yaw: -1.57 }, { x: -22.8, z: 7.0, yaw: -1.57 },
];

export class SiegeMode {
  constructor(opts = {}) {
    this.id = 'siege';
    this.name = 'NIGHT SIEGE';
    this.opts = opts;
    this.over = false;
    this.wave = 0; this.wavesCleared = 0; this.kills = 0;
    this.state = 'intermission'; this.interT = 5.5;
    this.queue = []; this.spawnT = 0; this.waveTotal = 0; this.waveSpawned = 0;
    this.bossWave = false; this.bossAlive = false;
    this.playerRespawnT = 0; this.failT = 0; this.failed = false;
    this.online = !!opts.online;
    this.humanCount = opts.humans || 1;
    this.maxWaves = opts.maxWaves || 0;
  }

  setup(game) {
    this.over = false; this.failed = false; this.failT = 0;
    this.wave = 0; this.wavesCleared = 0; this.kills = 0;
    this.state = 'intermission'; this.interT = 5.5; this.queue = []; this.waveSpawned = 0; this.waveTotal = 0; this.bossAlive = false;
    const sp = snap(game, { x: 0.2, z: 6.2, yaw: 0.25 }, 0.42, 7);
    game.player.team = 'alpha';
    game.player.resetForMode(sp);
    const allyCount = this.opts.allies !== undefined ? this.opts.allies : 2;
    for (let i = 0; i < allyCount; i++) {
      const p = snap(game, { x: sp.x + (i === 0 ? -1.8 : 1.9), z: sp.z + 1.6 + i * 0.7, yaw: sp.yaw }, 0.4, 10);
      game.spawnBot({ team: 'alpha', kind: 'ally', slotIndex: i, variant: i, spawn: p, order: 'follow', autoRespawn: true, respawnDelay: 8.0, modeTag: 'siege' });
    }
    this.queueRadio = [{ who: 'DISPATCH', text: 'They are coming from every alley. Hold the precinct.', delay: 1.0 }];
  }

  startWave(game) {
    this.wave++;
    this.state = 'active';
    this.bossWave = this.wave % 5 === 0;
    const w = this.wave;
    const count = Math.min(15, 3 + Math.floor(w * 1.7));
    const queue = [];
    const scale = 1 + Math.min(0.65, (w - 1) * 0.045);
    const boss = this.bossWave;
    if (boss) queue.push({ kind: 'boss', weapon: 'boss', name: 'THE WARDEN', hpMult: 1 + Math.floor(w / 5) * 0.15, dmgMult: 1 + Math.min(0.4, (w - 5) * 0.03), scoreValue: 3 });
    const regular = boss ? Math.max(2, count - 3) : count;
    for (let i = 0; i < regular; i++) {
      let weapon;
      if (w >= 3 && i % 4 === 3) weapon = 'melee';
      else if (w >= 2 && i % 5 === 2) weapon = 'shotgun';
      else weapon = Math.random() < 0.5 ? 'rifle' : 'smg';
      const kind = weapon === 'melee' ? 'suspect' : 'suspect';
      queue.push({ kind, weapon, variant: weapon === 'melee' ? 3 : weapon === 'shotgun' ? 2 : weapon === 'smg' ? 1 : 0, hpMult: weapon === 'melee' ? scale * 0.8 : scale, dmgMult: 1 + Math.min(0.35, (w - 1) * 0.025), scoreValue: 1 });
    }
    this.queue = queue; this.waveTotal = queue.length; this.waveSpawned = 0; this.spawnT = 0.5;
    this.bossAlive = false; // becomes true once the Warden actually spawns from the queue
    game.audio?.playStinger(boss ? 'boss' : 'waveStart');
    game.banner?.(boss ? `WAVE ${w} — THE WARDEN` : `WAVE ${w}`, boss ? 'Heavy armor. Aim for the head.' : `${this.waveTotal} hostiles inbound.`);
  }

  pickWaveSpawn(game) {
    const p = game.player;
    let best = SIEGE_SPAWNS[0], bestScore = -1e9;
    for (let k = 0; k < 6; k++) {
      const s = SIEGE_SPAWNS[Math.floor(Math.random() * SIEGE_SPAWNS.length)];
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      let score = Math.min(d, 34) + Math.random() * 8;
      if (d < 10) score -= 30;
      for (const b of game.bots) if (b && !b.dead && Math.hypot(b.x - s.x, b.z - s.z) < 2.5) score -= 6;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    return snap(game, best, 0.4, 5);
  }

  spawnQueued(game) {
    while (this.queue.length > 0 && this.waveSpawned < this.waveTotal) {
      const spec = this.queue.shift();
      const alive = game.bots.filter((b) => b.team === 'bravo' && !b.dead).length;
      const cap = Math.min(11, 6 + Math.floor(this.wave / 3));
      if (alive >= cap) { this.queue.unshift(spec); this.spawnT = 0.6; return; }
      const boss = spec.kind === 'boss';
      const sp = boss ? snap(game, { x: 10.5, z: 17.6, yaw: Math.PI }, 0.5, 5) : this.pickWaveSpawn(game);
      // Explicit opts override spawnBot defaults, so fold the selected difficulty in here too.
      const diff = DIFFICULTY[game.settings?.gameplay?.difficulty] || DIFFICULTY.veteran;
      const isAlly = spec.kind === 'ally';
      const waveAcc = clamp(0.5 + this.wave * 0.014, 0.46, 0.78);
      const bot = game.spawnBot({
        team: 'bravo', kind: spec.kind, variant: spec.variant ?? 0, weapon: spec.weapon, name: spec.name,
        boss, spawn: sp, order: 'auto', autoRespawn: false, modeTag: 'siege',
        hpMult: (spec.hpMult ?? 1) * (isAlly ? 1 : diff.enemyHpMult),
        dmgMult: (spec.dmgMult ?? 1) * diff.botDamage,
        accuracy: isAlly ? 0.56 : clamp(waveAcc * (diff.botAccuracy / 0.40), 0.2, 0.92),
      });
      bot.scoreValue = spec.scoreValue || 1;
      this.waveSpawned++;
      this.spawnT = boss ? 1.4 : rand(0.5, 0.95);
      return;
    }
  }

  respawnBot(bot, game) {
    if (bot.team === 'alpha') {
      const p = game.player, s = snap(game, { x: p.x + rand(-2.2, 2.2), z: p.z + rand(1.5, 3.0), yaw: p.yaw }, 0.4, 6);
      bot.respawn(s);
      // Keep the respawned ally on the same storey as the player instead of dropping to y=0.
      bot.y = game.map.floorHeightAt ? game.map.floorHeightAt(bot.x, bot.z, p.y || 0, 0.6) : (p.y || 0);
      bot.model.group.position.y = bot.y;
    }
  }

  getBotGoal(bot, game) {
    if (bot.team !== 'alpha' && bot.target) return null;
    const p = game.player;
    const tgt = p && !p.dead ? p : (game.bots.find((b) => b.team === 'alpha' && !b.dead) || p);
    if (!tgt) return null;
    return { x: tgt.x, z: tgt.z, speed: clamp(3.35 + this.wave * 0.045, 3.4, 4.3) * (bot.weapon?.melee ? 1.15 : 1) };
  }

  update(dt, game) {
    if (this.over) return;
    if (this.queueRadio) {
      for (let i = this.queueRadio.length - 1; i >= 0; i--) {
        const r = this.queueRadio[i]; r.delay -= dt;
        if (r.delay <= 0) { game.addRadio(r.who, r.text); this.queueRadio.splice(i, 1); }
      }
    }
    if (this.failed) {
      this.failT -= dt;
      if (this.failT <= 0) this.finish(game);
      return;
    }
    if (this.playerRespawnT > 0) {
      this.playerRespawnT -= dt;
      if (this.playerRespawnT <= 0) {
        if (this.online) {
          const sp = snap(game, { x: 0.2, z: 6.2, yaw: 0.25 }, 0.42, 7);
          game.respawnPlayer(sp);
        } else { this.failed = true; this.failT = 1.3; }
      }
    }
    if (this.state === 'intermission') {
      this.interT -= dt;
      if (this.interT <= 0) {
        if (this.wave === 0 && this.interT < -0.01) { this.interT = 0; }
        this.startWave(game);
      }
    } else if (this.state === 'active') {
      this.spawnT -= dt;
      for (const b of game.bots) if (b && b.modeTag === 'siege' && b.team === 'bravo' && b.dead && b.deadT > 2.4) b.removeMe = true;
      const alive = game.bots.filter((b) => b.team === 'bravo' && !b.dead).length;
      if ((this.queue.length > 0 || this.waveSpawned < this.waveTotal) && this.spawnT <= 0) this.spawnQueued(game);
      // Derived every frame so the HUD never claims a boss is alive before it spawns or after it dies.
      this.bossAlive = this.queue.some((q) => q.kind === 'boss') || game.bots.some((b) => b.boss && !b.dead);
      if (this.waveSpawned >= this.waveTotal && this.queue.length === 0 && alive === 0) {
        this.wavesCleared = this.wave;
        this.state = 'intermission'; this.interT = 7.0; this.bossAlive = false;
        if (this.maxWaves && this.wave >= this.maxWaves) { game.audio?.playStinger('victory'); this.finish(game, 'victory'); return; }
        const p = game.player;
        if (p && !p.dead) {
          p.heal(30); p.slots.primary.reserve = Math.min(p.slots.primary.def.reserve + 90, p.slots.primary.reserve + 60);
          p.slots.sidearm.reserve = Math.min(p.slots.sidearm.def.reserve + 45, p.slots.sidearm.reserve + 30);
          if (p.flashbangs < (p.hasExtraFlash ? 3 : 2)) p.flashbangs++;
        }
        game.audio?.playStinger('waveClear');
        game.banner?.(`WAVE ${this.wave} CLEARED`, `Resupplied. Next wave in ${Math.ceil(this.interT)}s.`);
        if (game.onWaveCleared) game.onWaveCleared(this.wave);
      }
    }
  }

  onBotKilled(bot, info, game) {
    if (bot.team === 'bravo') {
      this.kills += bot.scoreValue || 1;
      if (bot.boss) { this.bossAlive = false; game.audio?.playStinger('powerdown'); }
    }
  }
  onPlayerKilled(info, game) {
    if (this.failed || this.over) return;
    this.playerRespawnT = this.online ? 3.0 : 1.4;
  }

  finish(game, force = false) {
    if (this.over) return;
    this.over = true;
    const cleared = this.state === 'active' ? Math.max(0, this.wave - 1) : Math.max(this.wave, this.wavesCleared);
    game.endMatch({
      result: force || 'defeat', mode: 'siege', modeName: 'NIGHT SIEGE', score: null, target: 0,
      duration: game.time - (game.modeStartTime || 0), wavesCleared: cleared, waveReached: this.wave, kills: this.kills,
    });
  }

  getHud(game) {
    const alive = game.bots.filter((b) => b.team === 'bravo' && !b.dead).length;
    // Queued bots are already counted by waveTotal - waveSpawned; adding queue.length counted them twice.
    const remaining = alive + Math.max(0, this.waveTotal - this.waveSpawned);
    if (this.state === 'intermission') {
      return {
        mode: 'siege', modeName: 'NIGHT SIEGE', objective: this.wave === 0 ? 'HOLD THE PRECINCT' : `WAVE ${this.wave} CLEARED`,
        sub: `NEXT WAVE IN ${Math.max(0, Math.ceil(this.interT))}s  //  KILLS ${this.kills}`,
        wave: this.wave, interT: this.interT, enemiesLeft: 0, kills: this.kills, bossAlive: false, boss: null,
        respawnT: game.player.dead ? this.playerRespawnT : 0,
        next: this.wave === 0 ? `Prepare — first wave in ${Math.max(0, Math.ceil(this.interT))}s` : `Reload and resupply — next wave in ${Math.max(0, Math.ceil(this.interT))}s`,
      };
    }
    const bossBot = game.bots.find((b) => b && b.boss && !b.dead);
    return {
      mode: 'siege', modeName: 'NIGHT SIEGE', objective: this.bossAlive ? `WAVE ${this.wave} — THE WARDEN` : `WAVE ${this.wave}`,
      sub: `HOSTILES REMAINING: ${remaining}  //  KILLS ${this.kills}`,
      wave: this.wave, enemiesLeft: remaining, kills: this.kills, bossAlive: this.bossAlive,
      boss: bossBot ? { hp: Math.max(0, bossBot.hp) + Math.max(0, bossBot.armor || 0), max: Math.max(1, (bossBot.maxHp || 1) + (bossBot.maxArmor || 0)) } : null, interT: 0,
      respawnT: game.player.dead ? this.playerRespawnT : 0,
      next: this.bossAlive ? 'Aim for The Warden\'s head — follow the red marker' : `Eliminate the hostiles — follow the red marker (${remaining} left)`,
    };
  }
  getMarkers(game) {
    if (this.state !== 'active') return [];
    const h = nearestHostile(game);
    if (!h) return [];
    return [{ x: h.bot.x, y: 1.55, z: h.bot.z, kind: 'hostiles', label: h.bot.boss ? 'THE WARDEN' : 'HOSTILE', distance: h.dist }];
  }
  cleanup() {}
}

// ===========================================================================
// FIELD TRAINING (guided tutorial, playable before the campaign)
// ===========================================================================
const pickClearAhead = (game, ox, oz, preferYaw, prefDist) => {
  const map = game.map;
  const offs = [0];
  for (let i = 1; i <= 24; i++) offs.push(i, -i);
  for (const dist of [prefDist, prefDist * 0.82, prefDist * 0.65]) {
    let best = null, bestScore = -1e9;
    for (const o of offs) {
      const a = preferYaw + o * (Math.PI / 24);
      const tx = ox - Math.sin(a) * dist, tz = oz - Math.cos(a) * dist;
      const steps = Math.ceil(dist / 0.3);
      let ok = true, clearance = 0;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps, px = ox + (tx - ox) * t, pz = oz + (tz - oz) * t;
        if (map.isBlocked(px, pz, 0.5)) { ok = false; break; }
        for (const side of [-0.6, 0.6]) {
          if (!map.isBlocked(px + Math.cos(a) * side, pz - Math.sin(a) * side, 0.3)) clearance++;
        }
      }
      if (!ok) continue;
      const score = dist * 12 + clearance * 0.4 - Math.abs(o) * 0.55;
      if (score > bestScore) { bestScore = score; best = { x: tx, z: tz, angle: a }; }
    }
    if (best) return best;
  }
  return null;
};

const TUT_STEPS = [
  { id: 'move', title: 'BASICS 1/8 — MOVE', label: 'Reach the training point', alert: 'Follow the yellow arrow.', guide: 'move' },
  { id: 'look', title: 'BASICS 2/8 — LOOK', label: 'Look left or right', alert: 'Move the camera to sweep the plaza.', guide: 'look' },
  { id: 'aim', title: 'BASICS 3/8 — AIM', label: 'Aim down the sights', alert: 'Raise your weapon over your shoulder and aim down the sight.', guide: 'aim' },
  { id: 'fire', title: 'BASICS 4/8 — FIRE', label: 'Fire three shots', alert: 'Three controlled shots into the plaza.', guide: 'fire' },
  { id: 'reload', title: 'BASICS 5/8 — RELOAD', label: 'Reload your weapon', alert: 'Keep your magazine topped up.', guide: 'reload' },
  { id: 'sprint', title: 'BASICS 6/8 — SPRINT', label: 'Sprint forward', alert: 'Sprinting drains stamina.', guide: 'sprint' },
  { id: 'crouch', title: 'BASICS 7/8 — CROUCH', label: 'Crouch down', alert: 'Crouching steadies your aim and shrinks your profile.', guide: 'crouch' },
  { id: 'interact', title: 'BASICS 8/8 — INTERACT', label: 'Hold USE at the training beacon', alert: 'Walk to the yellow beacon and hold the interact button.', guide: 'interact' },
  { id: 'finish', title: 'FIELD TRAINING COMPLETE', label: 'Training complete', alert: 'You are ready for Blackout Protocol.', guide: '' },
];

export class TutorialMode {
  constructor() {
    this.id = 'tutorial';
    this.name = 'FIELD TRAINING';
    this.steps = TUT_STEPS;
    this.stepIndex = 0; this.step = null;
    this.over = false; this.completing = false; this.transitionT = 0;
    this.holdT = 0; this.holdNear = false; this.progress = 0; this.progressT = 0;
    this.lookAcc = 0; this.prevYaw = 0; this.startShots = 0; this.wasReloading = false;
    this.moveTarget = { x: -18.6, z: 16.0 }; this.beacon = { x: 0, z: 0 };
    this.radioQueue = null;
  }

  setup(game) {
    this.over = false; this.completing = false; this.transitionT = 0; this.stepIndex = 0;
    const base = snap(game, { x: -17.0, z: 19.2, yaw: 0.52 }, 0.42, 6);
    // Pick a clear 3.8m lane in the plaza so the first pointer leads over open ground.
    const lane = pickClearAhead(game, base.x, base.z, 0.52, 3.8);
    const sp = { x: base.x, z: base.z, yaw: lane ? lane.angle : 0.52 };
    game.player.team = 'alpha';
    game.player.resetForMode(sp);
    this.moveTarget = lane ? { x: lane.x, z: lane.z } : { x: sp.x - Math.sin(sp.yaw) * 3.4, z: sp.z - Math.cos(sp.yaw) * 3.4 };
    this.laneAngle = sp.yaw;
    this.radioQueue = [
      { who: 'SGT. VOSS', text: 'Before we go inside, let us check your basics. Follow the yellow arrow.', delay: 1.2 },
      { who: 'SGT. VOSS', text: 'The camera sits over your right shoulder. Keep the crosshair on the target. Bodycam is optional in Settings.', delay: 5.2 },
    ];
    this.beginStep(game);
  }

  beginStep(game) {
    // Training steps need the weapon out; never leave build or pickaxe mode active between steps.
    if (game.building?.blocksWeapon) game.building.cancelBuildState?.();
    this.step = this.steps[this.stepIndex];
    this.stepStart = game.time;
    this.progress = 0; this.progressT = 0; this.holdT = 0; this.holdNear = false;
    this.lookAcc = 0; this.prevYaw = game.player.yaw;
    this.startShots = game.player.shotsFired; this.wasReloading = game.player.reloading;
    if (this.step.id === 'interact') {
      const p = game.player;
      const lane = pickClearAhead(game, p.x, p.z, p.yaw, 3.8);
      if (lane) this.beacon = { x: lane.x, z: lane.z };
      else {
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        const b = snap(game, { x: p.x + fx * 3.4, z: p.z + fz * 3.4 }, 0.45, 6);
        this.beacon = { x: b.x, z: b.z };
      }
    }
    game.audio?.playStinger('objective');
    if (this.step.alert) game.banner?.(this.step.title, this.step.alert, 2.8);
  }

  update(dt, game) {
    if (this.over) return;
    // Build/pickaxe mode blocks aim, fire and reload, which stalls the weapon steps. Drop back to the weapon.
    if (game.building?.blocksWeapon) game.building.cancelBuildState?.();
    if (this.radioQueue) {
      for (let i = this.radioQueue.length - 1; i >= 0; i--) {
        const r = this.radioQueue[i]; r.delay -= dt;
        if (r.delay <= 0) { game.addRadio(r.who, r.text); this.radioQueue.splice(i, 1); }
      }
    }
    if (this.completing) {
      this.transitionT -= dt;
      if (this.transitionT <= 0) {
        if (this.stepIndex >= this.steps.length - 1) { this.finish(game); return; }
        this.stepIndex++; this.completing = false; this.beginStep(game);
      }
      return;
    }
    const step = this.step, p = game.player, input = game.input;
    if (!step || p.dead) return;
    let done = false;
    switch (step.id) {
      case 'move': {
        const d = Math.hypot(p.x - this.moveTarget.x, p.z - this.moveTarget.z);
        this.progress = clamp(1 - d / 6, 0, 1);
        if (d <= 1.6) done = true;
        break;
      }
      case 'look': {
        this.lookAcc += Math.abs(angDiff(p.yaw, this.prevYaw));
        this.prevYaw = p.yaw;
        this.progress = clamp(this.lookAcc / 1.15, 0, 1);
        if (this.lookAcc >= 1.15) done = true;
        break;
      }
      case 'aim': {
        this.progressT = (p.adsBlend > 0.55 || input.isDown('ads')) ? this.progressT + dt : 0;
        this.progress = clamp(this.progressT / 0.18, 0, 1);
        if (this.progressT >= 0.18) done = true;
        break;
      }
      case 'fire': {
        const n = Math.max(0, p.shotsFired - this.startShots);
        this.progress = Math.min(1, n / 3);
        if (n >= 3) done = true;
        break;
      }
      case 'reload': {
        if (p.reloading || input.wasPressed('reload')) { this.progress = 1; done = true; }
        break;
      }
      case 'sprint': {
        if (p.sprinting && p.speed > 3.0) this.progressT += dt;
        else this.progressT = Math.max(0, this.progressT - dt * 0.6);
        this.progress = clamp(this.progressT / 0.45, 0, 1);
        if (this.progressT >= 0.45) done = true;
        break;
      }
      case 'crouch': {
        if (p.crouching || p.stance === 'slide') this.progressT += dt;
        else this.progressT = Math.max(0, this.progressT - dt * 0.8);
        this.progress = clamp(this.progressT / 0.25, 0, 1);
        if (this.progressT >= 0.25) done = true;
        break;
      }
      case 'interact': {
        const d = Math.hypot(p.x - this.beacon.x, p.z - this.beacon.z);
        this.holdNear = d <= 2.9;
        const padBuild = input.device === 'controller' && game.building?.blocksWeapon;
        if (this.holdNear && input.isDown('interact') && !padBuild) {
          this.holdT = Math.min(0.8, this.holdT + dt);
          if (this.holdT >= 0.8) done = true;
        } else this.holdT = Math.max(0, this.holdT - dt * 1.5);
        this.progress = this.holdT / 0.8;
        break;
      }
      case 'finish': {
        this.progressT += dt; this.progress = clamp(this.progressT / 0.8, 0, 1);
        if (this.progressT >= 0.8) done = true;
        break;
      }
      default: done = true;
    }
    if (done) this.completeStep(game);
  }

  completeStep(game) {
    if (this.completing || this.over) return;
    this.completing = true; this.transitionT = 0.7;
    game.audio?.playStinger('objective');
    game.notify?.(this.stepIndex >= this.steps.length - 1 ? 'TRAINING COMPLETE' : 'STEP COMPLETE', 'ok');
  }

  finish(game) {
    if (this.over) return;
    this.over = true;
    game.endMatch({
      result: 'victory', mode: 'tutorial', modeName: 'FIELD TRAINING', score: null, target: 0,
      duration: game.time - (game.modeStartTime || 0), wavesCleared: 0, kills: 0,
    });
  }

  getMarker(game) {
    const s = this.step, p = game.player;
    if (!s) return null;
    if (s.id === 'move') {
      return { x: this.moveTarget.x, y: 1.25, z: this.moveTarget.z, kind: 'objective', label: 'TRAINING POINT', distance: Math.hypot(p.x - this.moveTarget.x, p.z - this.moveTarget.z) };
    }
    if (s.id === 'interact') {
      return { x: this.beacon.x, y: 1.25, z: this.beacon.z, kind: 'objective', label: 'TRAINING BEACON', distance: Math.hypot(p.x - this.beacon.x, p.z - this.beacon.z) };
    }
    return null;
  }
  getMarkers(game) { const m = this.getMarker(game); return m ? [m] : []; }

  getHud(game) {
    const s = this.step, p = game.player;
    if (!s) return {};
    const dev = game.input?.device || 'kbm';
    const touch = dev === 'touch', pad = dev === 'controller';
    const K = (a, f) => keyOf(game, a, f);
    const P = (a, f) => padButtonShortName(game.settings?.controls?.padBindings?.[a] ?? f);
    const useKey = touch ? 'USE' : pad ? P('interact', 3) : K('interact', 'F');
    const autoSprint = game.settings?.controls?.autoSprint !== false;
    let sub = '', next = '';
    switch (s.id) {
      case 'move':
        sub = touch ? 'PUSH THE LEFT STICK TO WALK' : pad ? 'MOVE WITH THE LEFT STICK'
          : `USE ${K('forward', 'W')} ${K('left', 'A')} ${K('back', 'S')} ${K('right', 'D')} TO WALK`;
        next = 'Follow the yellow arrow to the training point';
        break;
      case 'look':
        sub = touch ? 'DRAG THE SCREEN TO ORBIT THE CAMERA' : pad ? 'MOVE THE RIGHT STICK TO ORBIT THE CAMERA' : 'MOVE THE MOUSE TO ORBIT THE CAMERA';
        next = 'Sweep left or right to scan the plaza';
        break;
      case 'aim':
        sub = touch ? 'HOLD THE AIM BUTTON' : pad ? `HOLD ${P('ads', 6)} TO AIM DOWN SIGHTS` : 'HOLD THE RIGHT MOUSE BUTTON';
        next = touch ? 'Hold AIM to raise your weapon over your shoulder' : pad ? `Hold ${P('ads', 6)} to aim over your shoulder` : 'Hold RMB to aim over your shoulder';
        break;
      case 'fire':
        sub = `${Math.max(0, p.shotsFired - this.startShots)} / 3 SHOTS FIRED`;
        next = touch ? 'Press FIRE three times' : pad ? `Pull ${P('fire', 7)} to fire three times` : 'Press LMB to fire three times';
        break;
      case 'reload':
        sub = touch ? 'RELOAD YOUR WEAPON' : `RELOAD — ${pad ? P('reload', 2) : K('reload', 'R')}`;
        next = touch ? 'Press RELOAD' : pad ? `Press ${P('reload', 2)} to reload` : `Press ${K('reload', 'R')} to reload`;
        break;
      case 'sprint':
        if (touch) {
          sub = autoSprint ? 'PUSH THE STICK FORWARD TO RUN' : 'HOLD RUN AND PUSH THE STICK FORWARD';
          next = autoSprint ? 'Push the left stick fully forward to sprint' : 'Hold the RUN button and push the left stick forward';
        } else if (pad) {
          sub = `HOLD ${P('sprint', 10)} AND MOVE FORWARD`;
          next = `Hold ${P('sprint', 10)} (stick click) while moving forward`;
        } else if (autoSprint) {
          sub = `PUSH FORWARD TO AUTO-SPRINT — OR HOLD ${K('sprint', 'SHIFT').toUpperCase()}`;
          next = `Push forward to sprint, or hold ${K('sprint', 'SHIFT')} while moving`;
        } else {
          sub = `HOLD ${K('sprint', 'SHIFT').toUpperCase()} AND MOVE FORWARD`;
          next = `Hold ${K('sprint', 'SHIFT')} while moving forward`;
        }
        break;
      case 'crouch': {
        const holdCrouch = !touch && !pad && game.settings?.controls?.crouchMode === 'hold';
        const ck = pad ? P('crouch', 11) : K('crouch', 'C');
        sub = touch ? 'PRESS CROUCH' : `${holdCrouch ? 'HOLD' : 'PRESS'} ${ck.toUpperCase()}`;
        next = touch ? 'Press CROUCH to lower your profile' : pad ? `Press ${ck} to crouch` : holdCrouch ? `Hold ${ck} to crouch` : `Press ${ck} to crouch`;
        break;
      }
      case 'interact': {
        const dist = Math.round(Math.hypot(p.x - this.beacon.x, p.z - this.beacon.z));
        if (this.holdT > 0) { sub = 'HOLDING…'; next = `Keep holding ${useKey}…`; }
        else if (this.holdNear) { sub = `HOLD ${useKey.toUpperCase()} TO CHECK IN`; next = `Hold ${useKey} to check in at the beacon`; }
        else { sub = `TRAINING BEACON — ${dist}m`; next = `Follow the yellow arrow to the beacon (${dist}m)`; }
        break;
      }
      case 'finish':
        sub = 'TRAINING COMPLETE'; next = 'You are ready — start Blackout Protocol';
        break;
      default: break;
    }
    // The finish card is not a ninth basics step: report the 8 training steps only.
    const basicsTotal = this.steps.filter((st) => st.id !== 'finish').length || this.steps.length;
    const isFinish = s.id === 'finish';
    return {
      mode: 'tutorial', modeName: 'FIELD TRAINING', missionCode: 'TUT',
      objective: s.label, sub, next, guide: s.guide || '',
      stepIndex: isFinish ? basicsTotal : Math.min(this.stepIndex, basicsTotal - 1), stepTotal: basicsTotal,
      tutorialComplete: isFinish, enemiesLeft: 0, tutorial: true,
      tutorialProgress: clamp(this.progress || 0, 0, 1),
      interact: s.id === 'interact' ? { near: this.holdNear, progress: this.holdT / 0.8, label: 'CHECK IN' } : null,
    };
  }
  cleanup() {}
}

// ===========================================================================
// FULL ASSAULT — domination across Calder City: six flags, two HQs, armed vehicles
// ===========================================================================
export class FullAssaultMode {
  constructor(opts = {}) {
    this.id = 'assault';
    this.name = 'FULL ASSAULT';
    this.scoreTarget = opts.scoreTarget || 450;
    this.allyCount = opts.allies !== undefined ? opts.allies : 5;
    this.enemyCount = opts.enemies !== undefined ? opts.enemies : 6;
    this.duration = opts.duration || 900;
    this.opts = opts;
    this.over = false;
    this.score = { alpha: 0, bravo: 0 };
    this.timeLeft = this.duration;
    this.playerRespawnT = 0;
    this.botGoals = new Map();
    this.flags = [];
    this.startTime = 0;
    this.playerCaptures = 0;
    this.killsByPlayer = 0;
    this._tickAcc = 0;
    this._lastSayT = -99;
    this._radioQueue = [];
    this._flagCounts = { alpha: 0, bravo: 0 };
  }

  _makeFlags(game) {
    const map = game.map;
    const offs = [[2.6, -2.2, 0.8], [-2.6, -2.0, -0.8], [2.4, 2.4, 2.4], [-2.4, 2.2, -2.4], [4.4, 0.2, 1.4], [-4.2, -0.4, -1.4], [0.2, 4.3, 3.0], [0.2, -4.2, 0.0], [3.2, -3.4, 0.6], [-3.2, 3.4, -0.6]];
    this.flags = CAPTURE_POINTS.map((cp) => {
      const posts = [];
      for (const [ox, oz, yaw] of offs) {
        const x = cp.x + ox, z = cp.z + oz;
        if (Math.hypot(ox, oz) <= cp.r - 1.4 && !map.isBlocked(x, z, 0.42)) posts.push({ x, z, yaw });
      }
      if (!posts.length) { const s = map.findSpawnNear(cp.x, cp.z, 0.4, 4); posts.push({ x: s.x, z: s.z, yaw: 0 }); }
      return {
        id: cp.id, name: cp.name, short: cp.short, x: cp.x, z: cp.z, y: cp.y || 0, r: cp.r, posts,
        owner: null, progress: 0, capturingTeam: null, contested: false, playerInside: false,
        presence: { alpha: 0, bravo: 0 },
      };
    });
    // Home flags start owned: A for Alpha (Crash Site), F for Bravo (North Square). G–J are outer-city plazas.
    const homeA = this.flags.find((f) => f.id === 'A') || this.flags[0];
    const homeB = this.flags.find((f) => f.id === 'F') || this.flags[this.flags.length - 1];
    if (homeA) homeA.owner = 'alpha';
    if (homeB) homeB.owner = 'bravo';
  }

  setup(game) {
    this.startTime = game.time;
    this.score = { alpha: 0, bravo: 0 };
    this.timeLeft = this.duration;
    this.over = false; this.playerRespawnT = 0; this.botGoals.clear();
    this.playerCaptures = 0; this.killsByPlayer = 0;
    this._tickAcc = 0; this._lastSayT = -99; this._radioQueue = [];
    game.vehicles?.reset();
    this._makeFlags(game);
    game.player.team = 'alpha';
    game.player.resetForMode(this.pickSpawn(game, 'alpha'));
    for (let i = 0; i < this.allyCount; i++) {
      const a = ASSAULT_BASES.alpha.anchors[(i + 1) % ASSAULT_BASES.alpha.anchors.length];
      const sp = snap(game, a, 0.4, 5);
      game.spawnBot({ team: 'alpha', kind: 'ally', slotIndex: i, variant: i, spawn: sp, order: 'auto', autoRespawn: true, respawnDelay: 6.0, modeTag: 'assault' });
    }
    // Bravo fields RPG teams that hunt Alpha armor (1 in 4v4, 2 in 6v6 and 8v8).
    const atSlots = new Set();
    const atCount = Math.max(1, Math.min(2, Math.round(this.enemyCount / 3)));
    for (let i = 0; i < atCount; i++) atSlots.add(i === 0 ? 0 : Math.floor(this.enemyCount / 2));
    this.antiArmorCount = atSlots.size;
    for (let i = 0; i < this.enemyCount; i++) {
      const a = ASSAULT_BASES.bravo.anchors[i % ASSAULT_BASES.bravo.anchors.length];
      const sp = snap(game, a, 0.4, 5);
      game.spawnBot({ team: 'bravo', kind: 'suspect', slotIndex: i, variant: i % 4, weapon: atSlots.has(i) ? 'at' : undefined, spawn: sp, order: 'auto', autoRespawn: true, respawnDelay: 6.0, modeTag: 'assault' });
    }
    this._radioQueue = [
      { who: 'DISPATCH', text: 'Full Assault. Ten flags across the one-kilometre city. Four outer plazas — Harbor Point, Grand Central, Ironworks and Tech Park — are wide open. Alpha armor is in the south lot, Bravo armor is up north.', delay: 1.2 },
      { who: 'SGT. VOSS', text: 'Capture A through J. Use vehicles for the outer ring. Hold more flags than Bravo and the score rolls our way.', delay: 7.5 },
      { who: 'DISPATCH', text: 'Flags pay one point a second. Every hostile is worth two. Keep moving.', delay: 15.0 },
      { who: 'SGT. VOSS', text: 'Bravo has RPG teams in the streets. Keep armor moving, or dismount and drop the launchers.', delay: 22.5 },
    ];
    if (game.audio) game.audio.playStinger('waveStart');
  }

  pickSpawn(game, team) {
    const map = game.map;
    const base = ASSAULT_BASES[team] || ASSAULT_BASES.alpha;
    const cands = [];
    for (const a of base.anchors) cands.push({ x: a.x, z: a.z, yaw: team === 'alpha' ? 0.4 : Math.PI });
    for (const f of this.flags) {
      if (f.owner !== team) continue;
      for (const post of f.posts) cands.push({ x: post.x, z: post.z, yaw: team === 'alpha' ? Math.PI * 0.85 : -Math.PI * 0.15 });
    }
    const foes = [];
    for (const b of game.bots) if (b && !b.dead && b.team !== team) foes.push(b);
    if (game.player && !game.player.dead && game.player.team !== team) foes.push(game.player);
    const mates = [];
    for (const b of game.bots) if (b && !b.dead && b.team === team) mates.push(b);
    let best = cands[0], bestScore = -Infinity;
    for (const c of cands) {
      let minFoe = 60;
      for (const f of foes) { const d = Math.hypot(f.x - c.x, f.z - c.z); if (d < minFoe) minFoe = d; }
      let closeMates = 0;
      for (const m of mates) if (Math.hypot(m.x - c.x, m.z - c.z) < 2.4) closeMates++;
      const score = Math.min(minFoe, 42) + Math.random() * 10 - closeMates * 3.0;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    // Spread the next spawn slightly if a candidate is crowded.
    if (this._spawnFlip === undefined) this._spawnFlip = 0;
    this._spawnFlip++;
    let tx = best.x, tz = best.z;
    if (this._spawnFlip % 2 === 0) { tx += Math.cos(this._spawnFlip * 1.7) * 0.9; tz += Math.sin(this._spawnFlip * 1.7) * 0.9; }
    const s = map.findSpawnNear(tx, tz, 0.4, 6);
    return { x: s.x, z: s.z, yaw: best.yaw ?? 0 };
  }

  respawnBot(bot, game) {
    const sp = this.pickSpawn(game, bot.team);
    bot.respawn(sp);
    if (bot.post) bot.post = null;
    bot.order = 'auto';
    this.botGoals.delete(bot);
  }

  getBotGoal(bot, game) {
    if (!this.flags.length) return null;
    const now = game.time, team = bot.team, enemyTeam = team === 'alpha' ? 'bravo' : 'alpha';
    const flags = this.flags;
    const counts = {};
    for (const b of game.bots) {
      if (!b || b === bot || b.dead || b.team !== team) continue;
      const g = this.botGoals.get(b);
      if (g && now - g.t < 9) counts[g.flagId] = (counts[g.flagId] || 0) + 1;
    }
    const own = flags.filter((f) => f.owner === team);
    const threatened = own.filter((f) => f.presence[enemyTeam] > 0 || (f.capturingTeam === enemyTeam && f.progress > 0.02));
    let role = own.length === 0 ? 'attack' : (bot.slotIndex % 3 === 2 ? 'defend' : 'attack');
    const sticky = this.botGoals.get(bot);
    if (sticky && now - sticky.t < sticky.ttl) {
      const f = flags.find((x) => x.id === sticky.flagId);
      if (sticky.role === 'attack' && f && f.owner !== team) {
        if (threatened.length === 0 || Math.hypot(bot.x - f.x, bot.z - f.z) < 14 || bot.slotIndex % 2 === 0) {
          return { x: sticky.x, z: sticky.z, speed: sticky.speed };
        }
      } else if (sticky.role === 'defend' && f && f.owner === team) {
        const needed = threatened.length === 0 || threatened.includes(f);
        if (needed) return { x: sticky.x, z: sticky.z, speed: sticky.speed };
      }
    }
    let pick = null, bestScore = -Infinity;
    if (role === 'defend' && own.length > 0) {
      for (const f of own) {
        let s = -Math.hypot(f.x - bot.x, f.z - bot.z) * 0.045 - (counts[f.id] || 0) * 9 + Math.random() * 2.5;
        if (f.presence[enemyTeam] > 0) s += 28;
        if (f.capturingTeam === enemyTeam) s += 14 + f.progress * 16;
        let nearestEnemyFlag = 99;
        for (const ef of flags) if (ef.owner === enemyTeam) nearestEnemyFlag = Math.min(nearestEnemyFlag, Math.hypot(ef.x - f.x, ef.z - f.z));
        s -= nearestEnemyFlag * 0.09;
        if (s > bestScore) { bestScore = s; pick = { flag: f, role: 'defend' }; }
      }
      if (threatened.length === 0) role = 'defend';
    } else {
      const targets = flags.filter((f) => f.owner !== team);
      for (const f of targets) {
        const d = Math.hypot(f.x - bot.x, f.z - bot.z);
        let s = -d * 0.17 + Math.random() * 4.5 - (counts[f.id] || 0) * 7.5;
        s += f.owner === enemyTeam ? 5 : 8;
        if (f.capturingTeam === team) s += 6 + f.progress * 9;
        if (s > bestScore) { bestScore = s; pick = { flag: f, role: 'attack' }; }
      }
      if (!pick && own.length > 0) {
        // Everything is ours: garrison a flag near the enemy HQ.
        role = 'defend';
        for (const f of own) {
          let s = -Math.hypot(f.x - bot.x, f.z - bot.z) * 0.08 - (counts[f.id] || 0) * 9 + Math.random() * 2;
          if (f.presence[enemyTeam] > 0) s += 30;
          if (s > bestScore) { bestScore = s; pick = { flag: f, role: 'defend' }; }
        }
      }
    }
    if (!pick) { const f = flags[Math.floor(Math.random() * flags.length)]; pick = { flag: f, role }; }
    const f = pick.flag;
    const posts = f.posts && f.posts.length ? f.posts : [{ x: f.x, z: f.z, yaw: 0 }];
    // Stagger posts across teammates assigned to the same flag.
    let post = posts[(bot.slotIndex + (team === 'bravo' ? 2 : 0)) % posts.length];
    for (let k = 0; k < posts.length; k++) {
      const pp = posts[(bot.slotIndex + k) % posts.length];
      if (!game.map.isBlocked(pp.x, pp.z, 0.38)) { post = pp; break; }
    }
    const speed = pick.role === 'defend' ? 3.45 : 3.65;
    const ttl = pick.role === 'defend' ? 6.0 : 8.0;
    this.botGoals.set(bot, { x: post.x, z: post.z, flagId: f.id, t: now, role: pick.role, ttl, speed });
    return { x: post.x, z: post.z, speed };
  }

  _captureFlag(f, team, game) {
    const prev = f.owner;
    f.owner = team; f.progress = 0; f.capturingTeam = null;
    this.score[team] += 15;
    const p = game.player, mine = team === p.team;
    if (mine && f.playerInside) this.playerCaptures++;
    if (mine) {
      game.notify?.(`FLAG ${f.id} CAPTURED  +15`, 'ok');
      game.audio?.playStinger?.('objective');
      game.banner?.('FLAG CAPTURED', prev === 'bravo' ? `${f.name} taken from Bravo.` : `${f.name} is ours. Hold it.`, 1.9);
      if (game.settings.gameplay.killFeed && game.ui?.hud) game.ui.hud.killfeedAdd(`<b class="kf-ally">ALPHA</b><span class="kf-weapon">[CAPTURED]</span><b class="kf-you">FLAG ${f.id} · ${f.name}</b>`);
      this._say(game, `${f.id} is ours. Dig in and hold it.`);
    } else {
      game.notify?.(`FLAG ${f.id} LOST TO BRAVO`, 'warn');
      game.audio?.playStinger?.('warning');
      if (game.settings.gameplay.killFeed && game.ui?.hud) game.ui.hud.killfeedAdd(`<b class="kf-enemy">BRAVO</b><span class="kf-weapon">[CAPTURED]</span><b class="kf-ally">FLAG ${f.id} · ${f.name}</b>`);
      this._say(game, `Bravo just took ${f.id}. Counter-attack and pull it back.`);
    }
    this._maybeFinish(game);
  }

  _say(game, text) {
    if (game.time - this._lastSayT < 11) return;
    this._lastSayT = game.time;
    game.addRadio?.('DISPATCH', text);
  }

  _countFlags() {
    let a = 0, b = 0;
    for (const f of this.flags) { if (f.owner === 'alpha') a++; else if (f.owner === 'bravo') b++; }
    this._flagCounts = { alpha: a, bravo: b };
    return this._flagCounts;
  }

  _maybeFinish(game) {
    if (this.over) return;
    const a = this.score.alpha, b = this.score.bravo;
    if (a >= this.scoreTarget || b >= this.scoreTarget) {
      this.finish(game, a === b ? 'draw' : (a > b ? 'victory' : 'defeat'));
    }
  }

  update(dt, game) {
    if (this.over) return;
    if (this._radioQueue && this._radioQueue.length) {
      for (let i = this._radioQueue.length - 1; i >= 0; i--) {
        const r = this._radioQueue[i]; r.delay -= dt;
        if (r.delay <= 0) { game.addRadio(r.who, r.text); this._radioQueue.splice(i, 1); }
      }
    }
    this.timeLeft -= dt;
    const p = game.player;
    if (this.playerRespawnT > 0) {
      this.playerRespawnT -= dt;
      if (this.playerRespawnT <= 0) game.respawnPlayer(this.pickSpawn(game, 'alpha'));
    }
    // presence counts
    for (const f of this.flags) { f.presence.alpha = 0; f.presence.bravo = 0; f.playerInside = false; }
    for (const b of game.bots) {
      if (!b || b.dead) continue;
      for (const f of this.flags) {
        if (Math.abs((b.y || 0) - f.y) > 2.0) continue;
        if (Math.abs(b.x - f.x) <= f.r && Math.abs(b.z - f.z) <= f.r && Math.hypot(b.x - f.x, b.z - f.z) <= f.r) f.presence[b.team === 'bravo' ? 'bravo' : 'alpha']++;
      }
    }
    if (!p.dead) {
      for (const f of this.flags) {
        // A player on a roof or upper floor does not capture the ground-level flag below.
        if (Math.abs((p.y || 0) - f.y) > 1.8) continue;
        if (Math.hypot(p.x - f.x, p.z - f.z) <= f.r) { f.playerInside = true; f.presence[p.team === 'bravo' ? 'bravo' : 'alpha']++; }
      }
    }
    // capture logic
    for (const f of this.flags) {
      const a = f.presence.alpha, b = f.presence.bravo;
      f.contested = a > 0 && b > 0;
      const present = a > 0 ? 'alpha' : (b > 0 ? 'bravo' : null);
      if (f.contested) continue;
      if (present && present !== f.owner) {
        if (f.capturingTeam !== present) { f.capturingTeam = present; f.progress = 0; }
        const cnt = present === 'alpha' ? a : b;
        const rate = 1 + 0.5 * Math.min(2, Math.max(0, cnt - 1));
        f.progress += dt / 5.0 * rate;
        if (f.progress >= 1) {
          this._captureFlag(f, present, game);
          if (this.over) return;
        }
      } else if (f.progress > 0) {
        // Only decay faster when the owner is actually standing there; on a neutral flag present is null.
        const rate = (present && present === f.owner) ? 0.9 : 0.4;
        f.progress = Math.max(0, f.progress - dt * rate);
        if (f.progress <= 0) { f.progress = 0; f.capturingTeam = null; }
      } else if (f.capturingTeam) f.capturingTeam = null;
    }
    // score ticks: each owned flag pays 1 point per second
    this._tickAcc += dt;
    while (this._tickAcc >= 1) {
      this._tickAcc -= 1;
      for (const f of this.flags) if (f.owner) this.score[f.owner] += 1;
      this._maybeFinish(game);
      if (this.over) return;
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      const a = this.score.alpha, b = this.score.bravo;
      this.finish(game, a === b ? 'draw' : (a > b ? 'victory' : 'defeat'));
    }
  }

  onBotKilled(bot, info, game) {
    if (this.over) return;
    // Friendly fire and self-inflicted deaths must not score for either team.
    if (info.team === 'neutral' || (info.team && info.team === bot.team) || (info.from && info.from.team === bot.team)) return;
    let killerTeam;
    if (info.team && info.team !== bot.team) killerTeam = info.team;
    else if (info.from && info.from.team && info.from.team !== bot.team) killerTeam = info.from.team;
    else killerTeam = bot.team === 'alpha' ? 'bravo' : 'alpha';
    this.score[killerTeam] += 2;
    this._maybeFinish(game);
  }

  onPlayerKilled(info, game) {
    // Dying to the enemy team gives that team the same +2 elimination score as any other kill.
    const enemyTeam = (game.player.team || 'alpha') === 'alpha' ? 'bravo' : 'alpha';
    this.score[enemyTeam] += 2;
    this._maybeFinish(game);
    this.playerRespawnT = 4.0;
  }

  finish(game, result) {
    if (this.over) return;
    this.over = true;
    game.endMatch({
      result, mode: 'assault', modeName: 'FULL ASSAULT', score: { ...this.score }, target: this.scoreTarget,
      duration: game.time - this.startTime, wavesCleared: 0, kills: this.killsByPlayer || game.playerKills || 0, captures: this.playerCaptures || 0,
    });
  }

  getHud(game) {
    const p = game.player, team = p.team || 'alpha', enemyTeam = team === 'alpha' ? 'bravo' : 'alpha';
    const counts = this._countFlags();
    const flags = this.flags.map((f) => ({
      id: f.id, name: f.name, short: f.short, x: f.x, z: f.z, r: f.r, owner: f.owner, progress: Math.round(f.progress * 100) / 100,
      capturingTeam: f.capturingTeam, contested: f.contested, playerInside: f.playerInside, presence: { ...f.presence },
    }));
    const mine = flags.filter((f) => f.owner === team);
    const threatened = mine.filter((f) => (f.presence[enemyTeam] || 0) > 0 || (f.capturingTeam === enemyTeam && f.progress > 0.01));
    const capturable = flags.filter((f) => f.owner !== team);
    const inside = flags.find((f) => f.playerInside);
    let next;
    if (inside) {
      if (inside.contested) next = `Contested at ${inside.id} — clear the hostiles`;
      else if (inside.owner === team) next = `Holding ${inside.id} · ${inside.name} — defend it`;
      else next = inside.capturingTeam === team ? `Capturing ${inside.id}… stay in the zone` : `Capture ${inside.id} · ${inside.name}`;
    } else if (threatened.length) next = `Defend ${threatened.map((f) => f.id).join(' / ')} — Bravo is taking it`;
    else if (capturable.length) next = `Capture ${capturable.map((f) => f.id).join(' ')} · +1 per flag/sec`;
    else next = 'All flags held — hunt the remaining hostiles and hold the line';
    const rateA = this.flags.filter((f) => f.owner === 'alpha').length, rateB = this.flags.filter((f) => f.owner === 'bravo').length;
    return {
      mode: 'assault', modeName: 'FULL ASSAULT',
      objective: 'CAPTURE & HOLD THE CITY',
      sub: `ALPHA ${this.score.alpha} // BRAVO ${this.score.bravo} // FLAGS ${counts.alpha}–${counts.bravo}`,
      scoreAlpha: this.score.alpha, scoreBravo: this.score.bravo, scoreTarget: this.scoreTarget,
      timeLeft: Math.max(0, this.timeLeft), respawnT: p.dead ? this.playerRespawnT : 0,
      flags, alphaFlags: counts.alpha, bravoFlags: counts.bravo, rateAlpha: rateA, rateBravo: rateB,
      enemiesLeft: game.bots.filter((b) => b.team === 'bravo' && !b.dead).length,
      next,
    };
  }

  getMarkers(game) {
    const p = game.player, team = p.team || 'alpha', enemyTeam = team === 'alpha' ? 'bravo' : 'alpha';
    // With ten flags, pin only the most urgent few to the screen edge instead of all of them.
    const scored = [];
    let nearest = null, nd = Infinity;
    for (const f of this.flags) {
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d < nd) { nd = d; nearest = f; }
      const own = f.owner === team;
      const threat = own && (f.presence[enemyTeam] > 0 || (f.capturingTeam === enemyTeam && f.progress > 0.01));
      if (!own || threat) {
        const label = threat ? `DEFEND ${f.id} · ${f.name}` : (f.owner === null ? `CAPTURE ${f.id} · ${f.name}` : `TAKE ${f.id} · ${f.name}`);
        scored.push({ x: f.x, y: 3.2, z: f.z, kind: threat ? 'defend' : 'objective', label, distance: d, prio: (threat ? -1000 : 0) + d });
      }
    }
    scored.sort((a, b) => a.prio - b.prio);
    const out = scored.slice(0, 5).map(({ prio, ...m }) => m);
    if (!out.length && nearest) out.push({ x: nearest.x, y: 3.2, z: nearest.z, kind: 'defend', label: `HOLD ${nearest.id} · ${nearest.name}`, distance: nd });
    return out;
  }

  cleanup() { this.botGoals?.clear?.(); }
}
