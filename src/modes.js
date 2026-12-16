// Game modes: Team Deathmatch vs bots, 4-mission campaign, Night Siege survival.
import { CAMPAIGN } from './config.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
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
    this.over = false; this.playerRespawnT = 0; this.botGoals.clear();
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
      let s = Math.random() * 5 + Math.min(d, 26) * 0.16 + (bot.team === 'alpha' ? -p.z : p.z) * 0.22;
      if (d < 3.5) s -= 9;
      if (bot.team === 'alpha') s += p.x < 5 ? 1.5 : 0; else s += p.x > -5 ? 1.5 : 0;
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
    const killerTeam = (info.team && info.team !== bot.team) ? info.team : (bot.team === 'alpha' ? 'bravo' : 'alpha');
    this.score[killerTeam] += bot.scoreValue || 1;
    if (killerTeam !== bot.team && (info.from === game.player || info.attacker === 'player')) {
      // player kill credit handled in Game stats; nothing extra here
    }
    if (this.score.alpha >= this.scoreTarget || this.score.bravo >= this.scoreTarget) {
      this.finish(game, this.score.alpha >= this.scoreTarget ? 'victory' : 'defeat');
    }
  }

  onPlayerKilled(info, game) { this.playerRespawnT = 3.0; }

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
    };
  }
  getMarkers() { return []; }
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
    if (step.type === 'clear') {
      if (this.aliveEnemies(game).length === 0) {
        this.clearT += dt;
        if (this.clearT > 0.7) this.completeStep(game);
      } else this.clearT = 0;
    } else if (step.type === 'reach') {
      if (inZone(step.zone, p.x, p.z)) this.completeStep(game);
    } else if (step.type === 'interact') {
      const pos = step.pos;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      this.holdNear = d <= 2.9;
      const holding = this.holdNear && game.input.isDown('interact') && this.holdT < step.hold;
      if (holding) {
        this.holdT = Math.min(step.hold, this.holdT + dt);
        if (this.holdT >= step.hold) this.completeStep(game);
      } else if (this.holdT > 0) {
        this.holdT = Math.max(0, this.holdT - dt * 1.8);
      }
    } else if (step.type === 'survive') {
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
        const alive = this.aliveEnemies(game).length;
        const n = Math.min(step.waveSize || 2, Math.max(0, maxAlive - alive));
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

  onBotKilled(bot, info, game) {
    if (bot.boss) {
      game.audio?.playStinger('powerdown');
      game.banner?.('THE WARDEN IS DOWN', 'Move. Get out of here.');
    }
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
      const alive = this.aliveEnemies(game);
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
    const alive = this.aliveEnemies(game);
    let sub = '';
    if (step.type === 'clear') sub = `HOSTILES REMAINING: ${alive.length}`;
    else if (step.type === 'interact') sub = this.holdT > 0 ? 'HOLDING…' : (this.holdNear ? 'HOLD INTERACT TO PROCEED' : 'REACH THE MARKED OBJECTIVE');
    else if (step.type === 'reach') { const z = step.zone; const cx = (z.x1 + z.x2) / 2, cz = (z.z1 + z.z2) / 2; sub = `${z.label || 'OBJECTIVE'} — ${Math.round(Math.hypot(p.x - cx, p.z - cz))}m`; }
    else if (step.type === 'survive') sub = `RELAY BOOT ${Math.round((1 - this.surviveT / step.duration) * 100)}%  //  HOSTILES ${alive.length}`;
    return {
      mode: 'campaign', modeName: this.mission.name, missionCode: this.mission.code,
      objective: step.label, sub,
      stepIndex: this.stepIndex, stepTotal: this.mission.steps.length,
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
    this.bossAlive = boss;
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
      const bot = game.spawnBot({
        team: 'bravo', kind: spec.kind, variant: spec.variant ?? 0, weapon: spec.weapon, name: spec.name,
        boss, spawn: sp, order: 'auto', autoRespawn: false, modeTag: 'siege',
        hpMult: spec.hpMult, dmgMult: spec.dmgMult, accuracy: spec.kind === 'ally' ? 0.56 : clamp(0.5 + this.wave * 0.014, 0.46, 0.78),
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
      const alive = game.bots.filter((b) => b.team === 'bravo' && !b.dead).length;
      if ((this.queue.length > 0 || this.waveSpawned < this.waveTotal) && this.spawnT <= 0) this.spawnQueued(game);
      if (this.waveSpawned >= this.waveTotal && this.queue.length === 0 && alive === 0) {
        this.wavesCleared = this.wave;
        this.state = 'intermission'; this.interT = 7.0; this.bossAlive = false;
        if (this.maxWaves && this.wave >= this.maxWaves) { game.audio?.playStinger('victory'); this.finish(game, 'victory'); return; }
        const p = game.player;
        if (p && !p.dead) {
          p.heal(30); p.slots.primary.reserve = Math.min(p.slots.primary.def.reserve + 90, p.slots.primary.reserve + 60);
          p.slots.sidearm.reserve = Math.min(p.slots.sidearm.def.reserve + 45, p.slots.sidearm.reserve + 30);
          if (p.flashbangs < 3) p.flashbangs++;
        }
        game.audio?.playStinger('waveClear');
        game.banner?.(`WAVE ${this.wave} CLEARED`, `Resupplied. Next wave in ${Math.ceil(this.interT)}s.`);
        if (game.onWaveCleared) game.onWaveCleared(this.wave);
      } else {
        // track boss alive
        if (this.bossAlive) this.bossAlive = game.bots.some((b) => b.boss && !b.dead);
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
    const remaining = alive + this.queue.length + Math.max(0, this.waveTotal - this.waveSpawned);
    if (this.state === 'intermission') {
      return {
        mode: 'siege', modeName: 'NIGHT SIEGE', objective: this.wave === 0 ? 'HOLD THE PRECINCT' : `WAVE ${this.wave} CLEARED`,
        sub: `NEXT WAVE IN ${Math.max(0, Math.ceil(this.interT))}s  //  KILLS ${this.kills}`,
        wave: this.wave, interT: this.interT, enemiesLeft: 0, kills: this.kills, bossAlive: false,
        respawnT: game.player.dead ? this.playerRespawnT : 0,
      };
    }
    return {
      mode: 'siege', modeName: 'NIGHT SIEGE', objective: this.bossAlive ? `WAVE ${this.wave} — THE WARDEN` : `WAVE ${this.wave}`,
      sub: `HOSTILES REMAINING: ${remaining}  //  KILLS ${this.kills}`,
      wave: this.wave, enemiesLeft: remaining, kills: this.kills, bossAlive: this.bossAlive, interT: 0,
      respawnT: game.player.dead ? this.playerRespawnT : 0,
    };
  }
  getMarkers() { return []; }
  cleanup() {}
}
