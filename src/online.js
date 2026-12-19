// Online play: room relay client + host-authoritative match sessions (PvP TDM + Co-op Night Siege).
import * as THREE from 'three';
import { WEAPONS } from './config.js';
import { TdmMode, SiegeMode } from './modes.js';
import { raycastEntity, falloffDamage } from './combat.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hashStr = (s) => { let h = 0; for (let i = 0; i < String(s).length; i++) h = (h * 31 + String(s).charCodeAt(i)) >>> 0; return h; };
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
function angDamp(a, b, k, dt) {
  let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
}

// ===========================================================================
// Relay client (rooms/lobby)
// ===========================================================================
export class OnlineClient {
  constructor(game) {
    this.game = game;
    this.state = { status: 'offline', rooms: [], room: null, you: null, error: '', busy: false, connected: false };
    this._ws = null; this._pingT = null; this._errT = null;
  }
  _emit() { this.game.ui?.refreshOnline?.(); }
  _setError(msg, autoClear = true) {
    this.state.error = msg || '';
    clearTimeout(this._errT);
    if (msg && autoClear) this._errT = setTimeout(() => { if (this.state.error === msg) { this.state.error = ''; this._emit(); } }, 6500);
  }
  _url() {
    // Optional custom relay (used by the Android app, where no relay is bundled on-device).
    let custom = '';
    try { custom = (localStorage.getItem('nw13_relay_url') || '').trim(); } catch { custom = ''; }
    if (custom) {
      if (/^https?:\/\//i.test(custom)) custom = custom.replace(/^http/i, 'ws');
      if (/^wss?:\/\//i.test(custom)) return custom;
      return `wss://${custom.replace(/^\/+/, '')}`;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws`;
  }
  relayUrl() {
    try { return (localStorage.getItem('nw13_relay_url') || '').trim(); } catch { return ''; }
  }
  ensureConnected() {
    if (this.state.status === 'offline') this.connect();
    else if (this.state.status === 'connected') this.refresh();
  }
  connect(force = false) {
    if (this._ws && !force && (this._ws.readyState === 0 || this._ws.readyState === 1)) return;
    if (force && this._ws) { try { this._ws.onclose = null; this._ws.close(); } catch { /* ignore */ } }
    clearInterval(this._pingT); clearTimeout(this._errT);
    this.state.status = 'connecting'; this.state.error = ''; this._emit();
    let ws;
    try { ws = new WebSocket(this._url()); } catch { this.state.status = 'offline'; this._setError('CANNOT REACH RELAY', false); this._emit(); return; }
    this._ws = ws;
    ws.onopen = () => {
      if (this._ws !== ws) return;
      this.state.status = 'connected'; this.state.connected = true; this._setError('', false); this._emit();
      this._send({ t: 'list' });
      this._lastMsgT = Date.now();
      clearInterval(this._pingT);
      this._pingT = setInterval(() => {
        if (!this._ws || this._ws.readyState !== 1) return;
        // Half-open sockets never fire onclose; drop them after 40 s without any server message so reconnect works.
        if (Date.now() - (this._lastMsgT || Date.now()) > 40000) { try { this._ws.close(); } catch { /* ignore */ } return; }
        this._send({ t: 'ping', ts: Date.now() });
      }, 15000);
    };
    ws.onmessage = (e) => {
      if (this._ws !== ws) return;
      this._lastMsgT = Date.now();
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg && typeof msg.t === 'string') this._onMessage(msg);
    };
    ws.onerror = () => {
      if (this._ws !== ws) return;
      if (this.state.status !== 'connected') { this.state.error = 'CANNOT REACH RELAY — CHECK THE CONNECTION'; this._emit(); }
    };
    ws.onclose = () => {
      if (this._ws !== ws) return;
      this._onClose();
    };
  }
  _send(obj) {
    const ws = this._ws;
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch { return false; }
  }
  _onClose() {
    clearInterval(this._pingT);
    this._ws = null;
    const g = this.game, session = g.onlineSession;
    const wasInMatch = !!session && (g.state === 'playing' || g.state === 'paused');
    const wasInRoom = !!this.state.room;
    if (session) { session.dispose(); g.onlineSession = null; }
    // Clear stale connection state before aborting so the next ensureConnected() reconnects cleanly.
    this.state.status = 'offline'; this.state.connected = false; this.state.room = null; this.state.you = null; this.state.rooms = []; this.state.busy = false;
    if (wasInMatch) { this.state.error = 'CONNECTION TO RELAY LOST'; g.abortToMenu('online'); }
    else if (wasInRoom || session) this._setError('CONNECTION TO RELAY LOST', true);
    this._emit();
  }
  _onMessage(msg) {
    const st = this.state, g = this.game;
    switch (msg.t) {
      case 'rooms': st.rooms = Array.isArray(msg.rooms) ? msg.rooms : []; this._emit(); break;
      case 'joined': st.you = msg.you; st.room = msg.room; st.busy = false; this._setError('', false); this._emit(); break;
      case 'room': st.room = msg.room; this._emit(); break;
      case 'error':
        st.busy = false; this._setError(msg.message || 'RELAY ERROR');
        this._emit(); break;
      case 'kicked':
        st.room = null; st.you = null; this._setError('YOU WERE REMOVED FROM THE ROOM', true);
        if (g.onlineSession) { g.onlineSession.dispose(); g.onlineSession = null; if (g.state === 'playing' || g.state === 'paused') g.abortToMenu('online'); }
        this._emit(); break;
      case 'peerLeft': g.onlineSession?.onPeerLeft?.(msg.id); break;
      case 'hostChanged':
        if (g.onlineSession && !g.onlineSession.isHost) {
          if (msg.hostId === this.state.you) {
            // Promoted to host: close the old guest session and return to the room lobby without leaving it.
            g.onlineSession.dispose(); g.onlineSession = null;
            this._skipLeave = true;
            try {
              if (g.state === 'playing' || g.state === 'paused') g.abortToMenu('online');
              else g.ui.showScreen('online');
            } finally { this._skipLeave = false; }
            this.refresh?.();
          } else this._endGuestMatch('THE HOST LEFT — MATCH ENDED');
        }
        this._emit(); break;
      case 'start': this._onStart(msg); break;
      case 'relay': {
        const data = msg.data;
        if (data && data.k === 'hostLeft') { this._endGuestMatch('THE HOST ENDED THE MATCH'); break; }
        g.onlineSession?.onRelay?.(msg.from, data);
        break;
      }
      case 'pong': break;
      default: break;
    }
  }
  _endGuestMatch(message) {
    const g = this.game;
    if (g.onlineSession) {
      if (g.onlineSession.isHost) return;
      g.onlineSession.dispose(); g.onlineSession = null;
    }
    this._setError(message, true);
    if (g.state === 'playing' || g.state === 'paused') g.abortToMenu('online');
    this._emit();
  }
  _onStart(msg) {
    const g = this.game, st = this.state;
    if (g.onlineSession) { g.onlineSession.dispose(); g.onlineSession = null; }
    st.error = '';
    if (msg.hostId === st.you) OnlineSession.hostStart(this, msg);
    else OnlineSession.guestStart(this, msg);
  }
  refresh() { if (this.state.status === 'connected') this._send({ t: 'list' }); }
  create(mode, maxPlayers) {
    if (this.state.status !== 'connected') { this._setError('NOT CONNECTED TO RELAY', false); this._emit(); return; }
    const name = this.game.profile.callsign || 'NIGHTWATCH 1-1';
    this.state.busy = true;
    if (!this._send({ t: 'create', mode: mode === 'coop' ? 'coop' : 'pvp', maxPlayers: Number(maxPlayers) || 4, name })) { this.state.busy = false; this._setError('NOT CONNECTED TO RELAY'); this._emit(); }
  }
  join(code) {
    if (this.state.status !== 'connected') { this._setError('NOT CONNECTED TO RELAY', false); this._emit(); return; }
    const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (c.length < 4) { this._setError('ROOM CODES ARE 4 CHARACTERS', false); this._emit(); return; }
    this.state.busy = true;
    if (!this._send({ t: 'join', code: c, name: this.game.profile.callsign || 'NIGHTWATCH 1-1' })) { this.state.busy = false; this._setError('NOT CONNECTED TO RELAY'); this._emit(); }
  }
  updatePlayer(patch) { this._send({ t: 'updatePlayer', patch: patch || {} }); }
  setReady(v) { this.updatePlayer({ ready: !!v }); }
  kick(id) { this._send({ t: 'kick', id }); }
  leave() {
    const g = this.game, st = this.state;
    const session = g.onlineSession;
    const inMatch = g.state === 'playing' || g.state === 'paused';
    if (session) {
      session.onLocalLeaveRoom?.();
      session.dispose(); g.onlineSession = null;
    }
    this._send({ t: 'leave' });
    st.room = null; st.you = null; st.busy = false; this._setError('', false);
    if (inMatch && g.state !== 'menu') g.abortToMenu('online');
    this.refresh(); this._emit();
  }
  startMatch() {
    const st = this.state, room = st.room;
    if (!room || room.hostId !== st.you) { this._setError('ONLY THE HOST CAN START'); this._emit(); return; }
    const settings = {
      mode: room.mode === 'coop' ? 'coop' : 'pvp',
      duration: 600, scoreTarget: room.mode === 'coop' ? 0 : 45,
      maxWaves: room.mode === 'coop' ? 10 : 0,
      v: 1,
    };
    this._setError('', false);
    this._send({ t: 'start', settings });
  }
}

// ===========================================================================
// Guest mode stub (so HUD/Game treat the guest as a normal playing state)
// ===========================================================================
class GuestMode {
  constructor(session, kind) {
    this.session = session;
    this.kind = kind; // 'pvp' | 'coop'
    this.id = kind === 'coop' ? 'siege' : 'tdm';
    this.name = kind === 'coop' ? 'ONLINE CO-OP — NIGHT SIEGE' : 'ONLINE PVP — TEAM DEATHMATCH';
    this.online = true; this.over = false;
  }
  setup(game) { this.session.setupGuestLocal(game); }
  update() {}
  getHud() { return this.session.guestHud; }
  getMarkers() { return []; }
  finish() {}
}

// ===========================================================================
// Session: host runs the authoritative match; guests mirror snapshots.
// ===========================================================================
export class OnlineSession {
  static hostStart(client, msg) {
    const session = new OnlineSession(client, msg, true);
    session.startHost();
    return session;
  }
  static guestStart(client, msg) {
    const session = new OnlineSession(client, msg, false);
    session.startGuest();
    return session;
  }
  constructor(client, msg, isHost) {
    this.client = client;
    this.game = client.game;
    this.settings = msg.settings || {};
    this.modeKind = this.settings.mode === 'coop' ? 'coop' : 'pvp';
    this.isHost = isHost;
    this.active = true; this.disposed = false; this.ended = false;
    this.avatars = new Map();       // host: clientId -> avatar Bot
    this.ghosts = new Map();        // guest: key -> { bot, tx, tz, tyaw, tpitch, kind, seen }
    this._evq = []; this._sndQ = [];
    this.sendT = 0; this.inpT = 0;
    this._lastWave = 0; this._lastPhase = ''; this._finalPayload = null;
    this.guestHud = { mode: this.modeKind === 'coop' ? 'siege' : 'tdm', objective: 'DEPLOYING…', sub: '', scoreAlpha: 0, scoreBravo: 0, scoreTarget: this.settings.scoreTarget || 45, timeLeft: this.settings.duration || 600, wave: 0, enemiesLeft: 0, bossAlive: false };
  }

  _send(data) { return this.client._send({ t: 'relay', data }); }
  _ev(obj) { if (this._evq.length < 48) this._evq.push(obj); }

  dispose() {
    if (this.disposed) return;
    this.disposed = true; this.active = false;
    const g = this.game;
    if (g.onLocalShot === this._hook) g.onLocalShot = null;
    for (const [, gh] of this.ghosts) { if (gh.bot) { g.scene.remove(gh.bot.model.group); gh.bot.removeMe = true; } }
    this.ghosts.clear(); this.avatars.clear();
  }
  onLocalLeaveRoom() {
    if (!this.isHost) return;
    this._send({ k: 'hostLeft' });
    if (!this.ended) this.client._send({ t: 'end' });
  }

  // ============================================================ HOST
  startHost() {
    const g = this.game, c = this.client, room = c.state.room;
    const hostId = c.state.you;
    const players = (room?.players || []).slice();
    const order = [hostId, ...players.filter((p) => p.id !== hostId).map((p) => p.id)];
    const nameOf = (id) => players.find((p) => p.id === id)?.name || (id === hostId ? (g.profile.callsign || 'HOST') : 'OFFICER');
    this.humanMap = new Map();
    if (this.modeKind === 'pvp') {
      let gi = 0;
      order.forEach((id, idx) => {
        let team = 'alpha';
        if (idx > 0) { gi++; team = gi % 2 === 1 ? 'bravo' : 'alpha'; }
        this.humanMap.set(id, { team, name: nameOf(id) });
      });
      const humansAlpha = [...this.humanMap.values()].filter((v) => v.team === 'alpha').length;
      const humansBravo = order.length - humansAlpha;
      this.mode = new TdmMode({ online: true, allies: Math.max(0, 4 - humansAlpha), enemies: Math.max(0, 4 - humansBravo), duration: this.settings.duration || 600, scoreTarget: this.settings.scoreTarget || 45 });
    } else {
      order.forEach((id) => this.humanMap.set(id, { team: 'alpha', name: nameOf(id) }));
      const humans = order.length;
      this.mode = new SiegeMode({ online: true, humans, allies: Math.max(0, 2 - (humans - 1)), maxWaves: this.settings.maxWaves || 10 });
    }
    this._seed = { hostName: g.profile.callsign || 'NIGHTWATCH 1-1', order: order.slice() };
    g._startMode(this.mode);
    g.onlineSession = this;
    g.isGuest = false;
    for (const [id, info] of this.humanMap) { if (id !== hostId) this._spawnAvatar(id, info); }
    if (this.modeKind === 'pvp') this._ev({ k: 'banner', title: 'TEAM DEATHMATCH', sub: `FIRST TO ${this.mode.scoreTarget} — ALPHA VS BRAVO` });
    else this._ev({ k: 'banner', title: 'ONLINE CO-OP — NIGHT SIEGE', sub: 'Hold the precinct. Extraction when the Warden falls on wave ' + (this.mode.maxWaves || 10) + '.' });
    this._sendSnapshot(false);
  }
  _spawnCoop() {
    const s = this.game.map.findSpawnNear(0.2 + (Math.random() * 4 - 2), 6.2 + Math.random() * 2.5, 0.4, 8);
    return { x: s.x, z: s.z, yaw: 0.25 };
  }
  _spawnAvatar(id, info) {
    const g = this.game;
    let spawn;
    if (this.modeKind === 'pvp' && this.mode?.pickSpawn) spawn = this.mode.pickSpawn(g, info.team);
    else spawn = this._spawnCoop();
    const a = g.spawnBot({
      team: info.team, kind: info.team === 'alpha' ? 'ally' : 'suspect', name: info.name, variant: hashStr(id) % 4,
      // Human avatars use the same 100 HP pool as the local player on every difficulty and team.
      spawn, isAvatar: true, isOnline: true, ownerId: id, modeTag: 'online', autoRespawn: false, hp: 100,
    });
    a.humanName = info.name; a.ghost = false; a._net = null; a._respawnT = 0; a.shots = 0; a.hits = 0;
    this.avatars.set(id, a);
    return a;
  }
  _respawnAvatar(a) {
    const g = this.game;
    let spawn;
    if (this.modeKind === 'pvp' && this.mode?.pickSpawn) spawn = this.mode.pickSpawn(g, a.team);
    else spawn = this._spawnCoop();
    a.respawn(spawn || { x: a.spawnPos.x, z: a.spawnPos.z, yaw: a.spawnPos.yaw });
    a._net = null; a._respawnT = 0; a.spawnProtect = 1.0;
  }
  _removeGuest(id, reason = 'LEFT') {
    const g = this.game, a = this.avatars.get(id);
    if (!a) return;
    g.scene.remove(a.model.group);
    g.bots = g.bots.filter((b) => b !== a);
    this.avatars.delete(id);
    const html = `<b class="kf-ally">${esc(a.name)}</b><span class="kf-weapon">${esc(reason)}</span>`;
    if (g.settings.gameplay.killFeed) g.ui.hud.killfeedAdd(html);
    this._ev({ k: 'kf', html });
  }
  onPeerLeft(id) {
    if (!this.active) return;
    if (this.isHost) this._removeGuest(id, 'DISCONNECTED');
  }
  onRelay(fromId, data) {
    if (!this.active || !data) return;
    if (this.isHost) {
      if (data.k === 'in') this._onInput(fromId, data);
      else if (data.k === 'sh') this._onShot(fromId, data);
      else if (data.k === 'die') this._onGuestDeath(fromId);
      else if (data.k === 'bye') this._removeGuest(fromId, 'LEFT');
    }
  }
  // Guest client reports its own lethal hit so the host applies the same death, scoring and respawn timer.
  onGuestDeath(opts = {}) {
    if (this.isHost || !this.active) return;
    this._send({ k: 'die' });
  }
  onHostPlayerDeath(opts) { this._hostOnPlayerDeath(opts); }
  _onGuestDeath(fromId) {
    const a = this.avatars.get(fromId);
    if (!a || a.dead || this.ended) return;
    // The guest client reported a lethal local hit; apply the same death on the host so scoring and respawn match.
    // Spawn protection must not swallow a death the guest already took locally.
    a.spawnProtect = 0; a.hp = Math.min(a.hp || 1, 1);
    this.damageAvatar(a, 9999, { from: null, attacker: 'bleed', team: a.team === 'alpha' ? 'bravo' : 'alpha', weapon: 'WOUNDS', headshot: false });
  }
  _onInput(fromId, d) {
    const a = this.avatars.get(fromId);
    if (!a || a.dead) return;
    const g = this.game, x = Number(d.x), z = Number(d.z);
    const pl = g.map.play;
    // Valid PvP spawns sit at z = +-67, so validate against the real map bounds instead of a fixed +-40 box.
    if (!isFinite(x) || !isFinite(z) || x < pl.minX - 1 || x > pl.maxX + 1 || z < pl.minZ - 1 || z > pl.maxZ + 1) return;
    let y = a.y || 0;
    if (isFinite(Number(d.e))) {
      const wantY = clamp(Number(d.e), 0, 60);
      // Allow stairs/ramps but reject teleporting through floors.
      if (Math.abs(wantY - y) <= 3.0) y = wantY;
    }
    // Host-side speed limit: a modified client cannot teleport across the map in one packet.
    const dtIn = clamp(g.time - (a._lastInT ?? g.time), 0.02, 0.25); a._lastInT = g.time;
    if (!g.map.isBlocked(x, z, 0.2, y)) {
      const dx0 = x - a.x, dz0 = z - a.z, dd = Math.hypot(dx0, dz0);
      const maxStep = 12.5 * dtIn + 0.75;
      if (dd <= maxStep) { a.x = x; a.z = z; a.y = y; }
      else {
        const nx = a.x + dx0 / dd * maxStep, nz = a.z + dz0 / dd * maxStep;
        if (!g.map.isBlocked(nx, nz, 0.2, y)) { a.x = nx; a.z = nz; a.y = y; }
      }
    }
    if (isFinite(Number(d.y))) a.yaw = Number(d.y);
    const p = isFinite(Number(d.p)) ? Number(d.p) : 0;
    a.aimPitch = clamp(p, -1.3, 1.3);
    const f = d.f | 0;
    const reloading = !!(f & 8);
    // Guest HP is host-authoritative: accept client values as rate-limited healing (pickups/injector), never as damage undo.
    if (isFinite(Number(d.hp))) {
      a._healCred = Math.min(120, (a._healCred ?? 0) + 15 * dtIn);
      const want = clamp(Number(d.hp), 1, a.maxHp);
      if (want > a.hp) { const heal = Math.min(want - a.hp, a._healCred); a.hp += heal; a._healCred -= heal; }
    }
    // Track when a reload starts so the host can reset the guest's authoritative magazine.
    if (reloading && !a._wasReloading) {
      const wdef = WEAPONS[a._netW || 'carbine'] || WEAPONS.carbine;
      a._netReloadUntil = g.time + (wdef.reload || 2.2);
      a._netMag = wdef.mag;
    }
    a._wasReloading = reloading;
    a._net = { sp: clamp(Number(d.sp) || 0, 0, 8), crouch: !!(f & 2), ads: !!(f & 4), reload: reloading, p };
  }
  _onShot(fromId, d) {
    const g = this.game, avatar = this.avatars.get(fromId);
    if (!avatar || avatar.dead || this.ended) return;
    const def = WEAPONS[d.w];
    if (!def) return;
    const now = g.time;
    // Server-side fire-rate, magazine, reload and weapon-id validation for guest shots.
    if (avatar._netW !== def.id) {
      avatar._netW = def.id; avatar._netMag = def.mag; avatar._netReloadUntil = 0; avatar._netShotAt = -99; avatar._netReloadPrev = false;
    }
    if (avatar._wasReloading || (avatar._netReloadUntil && now < avatar._netReloadUntil)) return;
    if (avatar._netReloadUntil && now >= avatar._netReloadUntil) avatar._netReloadUntil = 0;
    // Match the real weapon fire interval; the old 0.09 s cap let slow weapons fire too fast.
    const minGap = (60 / Math.max(30, def.rpm || 300)) * 0.82;
    if (now - (avatar._netShotAt ?? -99) < minGap) return;
    if ((avatar._netMag ?? def.mag) <= 0) {
      avatar._netReloadUntil = now + (def.reload || 2.2); avatar._netMag = def.mag;
      return;
    }
    avatar._netShotAt = now; avatar._netMag--;
    const yaw = Number(d.yaw) || 0, pitch = clamp(Number(d.pitch) || 0, -1.4, 1.4);
    const ads = !!d.ads, sp = clamp(Number(d.sp) || 0, 0, 8);
    const sc = avatar.model.scale || 1;
    const fallbackOrigin = { x: avatar.x, y: avatar.y + 1.48 * sc - (avatar.crouchBlend || 0) * 0.3, z: avatar.z };
    // Third-person guests trace from their over-the-shoulder camera ray. Accept that
    // origin when it is close to the avatar, otherwise fall back to the head so a bad
    // packet cannot shoot from across the map.
    const ox = Number(d.ox), oy = Number(d.oy), oz = Number(d.oz);
    const hasCam = isFinite(ox) && isFinite(oy) && isFinite(oz) &&
      Math.hypot(ox - avatar.x, oz - avatar.z) <= 7.5 && oy > avatar.y + 0.15 && oy < avatar.y + 4.5;
    // Only accept the camera-ray origin when the avatar actually has line of sight to it.
    const camClear = hasCam && !g.map.rayBlocked(fallbackOrigin.x, fallbackOrigin.y, fallbackOrigin.z, ox, oy, oz);
    const origin = camClear ? { x: ox, y: oy, z: oz } : fallbackOrigin;
    const cp = Math.cos(pitch);
    const fwd = { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
    const rx = Math.cos(yaw), rz = -Math.sin(yaw), ux = Math.sin(yaw) * Math.sin(pitch), uy = Math.cos(pitch), uz = Math.cos(yaw) * Math.sin(pitch);
    // Tracers and muzzle flash still start at the avatar's weapon, not the camera.
    const muzzle = {
      x: avatar.x + rx * 0.22 + fwd.x * 0.55,
      y: avatar.y + 1.32 * sc - (avatar.crouchBlend || 0) * 0.32,
      z: avatar.z + rz * 0.22 + fwd.z * 0.55,
    };
    let spread = (ads ? def.spreadAds : def.spreadHip) * 1.05 + def.spreadMove * Math.min(1, sp / 5.5) * (ads ? 0.45 : 1);
    spread = Math.max(0.05, spread);
    let anyHead = false, anyKill = false, totalDmg = 0, anyHit = false;
    let firstFrom = null, lastTo = null;
    for (let i = 0; i < (def.pellets || 1); i++) {
      const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * spread * Math.PI / 180;
      const dir = { x: fwd.x + (rx * Math.cos(ang) + ux * Math.sin(ang)) * rad, y: fwd.y + uy * Math.sin(ang) * rad, z: fwd.z + (rz * Math.cos(ang) + uz * Math.sin(ang)) * rad };
      const l = Math.hypot(dir.x, dir.y, dir.z) || 1; dir.x /= l; dir.y /= l; dir.z /= l;
      const world = g.map.raycast(origin, dir, def.range);
      let maxT = world.hit ? world.dist : def.range;
      const vh = g.vehicles?.raycast?.(origin, dir, maxT);
      const blockVeh = (vh && vh.hit && vh.dist < maxT) ? vh : null;
      if (blockVeh) maxT = blockVeh.dist;
      let hitEnt = null, hitPart = null, hitT = maxT;
      if (!g.player.dead && g.player.team !== avatar.team) {
        const h = raycastEntity(origin, dir, hitT, g.player);
        if (h && h.t < hitT) { hitT = h.t; hitEnt = g.player; hitPart = h.part; }
      }
      for (const b of g.bots) {
        if (!b || b === avatar || b.dead || b.ghost || b.team === avatar.team) continue;
        const h = raycastEntity(origin, dir, hitT, b);
        if (h && h.t < hitT) { hitT = h.t; hitEnt = b; hitPart = h.part; }
      }
      const end = { x: origin.x + dir.x * (hitEnt ? hitT : maxT), y: origin.y + dir.y * (hitEnt ? hitT : maxT), z: origin.z + dir.z * (hitEnt ? hitT : maxT) };
      if (i === 0 || def.pellets > 1) g.effects.tracer(muzzle, end, def.tracer || 0xffd48a, 0.9);
      if (pellets_first(i, def)) { firstFrom = { x: muzzle.x, y: muzzle.y, z: muzzle.z }; }
      lastTo = end;
      if (hitEnt) {
        const fall = falloffDamage(def, hitT);
        const dmg = def.damage * fall * (hitPart === 'head' ? def.headMult : hitPart === 'legs' ? 0.78 : 1);
        const info = { from: avatar, attacker: 'guest', team: avatar.team, part: hitPart, headshot: hitPart === 'head', dir: { x: dir.x, y: dir.y, z: dir.z }, point: { x: end.x, y: end.y, z: end.z }, weapon: def.name, weaponId: def.id };
        const wasAlive = !hitEnt.dead;
        if (hitEnt === g.player) g.player.takeDamage(dmg, info); else hitEnt.takeDamage(dmg, info);
        anyHit = true; totalDmg += dmg;
        if (hitPart === 'head') anyHead = true;
        if (wasAlive && hitEnt.dead) anyKill = true;
        g.effects.bloodBurst(end, dir, hitPart === 'head');
      } else if (blockVeh) {
        // Guest rounds stop on vehicle hulls and deal reduced chip damage instead of passing through.
        const vInfo = { from: avatar, attacker: 'guest', team: avatar.team, weapon: def.name, weaponId: def.id, headshot: false, part: 'body', point: { x: end.x, y: end.y, z: end.z } };
        g.vehicles.damageVehicle?.(blockVeh.vehicle, def.damage * falloffDamage(def, maxT) * 0.45, vInfo);
        g.effects.sparks(end, blockVeh.nx, blockVeh.ny, blockVeh.nz, 0xffd28a, 3, 2.2);
      } else if (world.hit) {
        const n = { x: world.nx, y: world.ny, z: world.nz };
        g.effects.dust(end, n.x, n.y, n.z, 0x9aa2ad, 2);
        if (Math.random() < 0.7) g.effects.bulletHole(end, n.x, n.y, n.z);
      }
    }
    g.audio?.playGunshot(def.sound, { volume: 0.8 });
    g.emitNoise(avatar.x, avatar.z, def.sound === 'shotgun' || def.sound === 'dmr' ? 34 : 26, avatar.team);
    avatar.shots = (avatar.shots || 0) + 1;
    if (anyHit) { avatar.hits = (avatar.hits || 0) + 1; this._ev({ to: fromId, k: 'hit', head: anyHead, kill: anyKill, dmg: Math.round(totalDmg) }); }
    if (firstFrom && lastTo) this._ev({ k: 'sh', by: fromId, snd: def.sound, x: avatar.x, z: avatar.z, f: [firstFrom.x, firstFrom.y, firstFrom.z], t: [lastTo.x, lastTo.y, lastTo.z] });
  }
  damageAvatar(avatar, dmg, info) {
    const dealt = avatar.takeDamage(dmg, info);
    if (dealt > 0.5 && !avatar.dead) {
      const src = info.from;
      this._ev({ to: avatar.ownerId, k: 'hurt', fx: src?.x, fz: src?.z, dmg: Math.round(dmg) });
    }
    return dealt;
  }
  handleAvatarDeath(avatar, info) {
    const g = this.game;
    avatar.deaths = (avatar.deaths || 0) + 1;
    avatar._respawnT = 3.0; avatar._net = null;
    if (info.from && info.from !== avatar && info.from.team && info.from.team !== avatar.team) info.from.kills = (info.from.kills || 0) + 1;
    const byHost = info.from === g.player;
    const killer = byHost ? (g.profile.callsign || 'HOST') : (info.from?.name || info.attacker || 'UNKNOWN');
    const kcls = byHost ? 'kf-you' : (info.from?.team === 'alpha' ? 'kf-ally' : 'kf-enemy');
    const vcls = avatar.team === 'alpha' ? 'kf-ally' : 'kf-enemy';
    const html = `<b class="${kcls}">${esc(killer)}</b><span class="kf-weapon">[${esc(info.weapon || 'WEAPON')}]</span>${info.headshot ? '<span class="kf-head">⌖</span>' : ''}<b class="${vcls}">${esc(avatar.name)}</b>`;
    if (g.settings.gameplay.killFeed) g.ui.hud.killfeedAdd(html);
    this._ev({ k: 'kf', html });
    g.effects.bloodPool(avatar.x, avatar.z, 1.5);
    if (byHost) {
      g.playerKills++; g.matchStats.kills++;
      if (info.headshot) g.matchStats.headshots++;
      g.addFootageEvent(info.headshot ? `HEADSHOT — ${avatar.name}` : `KILL — ${avatar.name}`, 'kill', true);
    }
    if (g.mode?.onBotKilled) g.mode.onBotKilled(avatar, info, g);
  }
  _hostOnPlayerDeath(opts) {
    const g = this.game, by = opts.from;
    // Credit a guest avatar that killed the host so the scoreboard K column is correct.
    if (by && by.team && by.team !== g.player.team) by.kills = (by.kills || 0) + 1;
    const kcls = by?.team === 'alpha' ? 'kf-ally' : 'kf-enemy';
    const html = `<b class="${kcls}">${esc(by?.name || opts.attacker || 'UNKNOWN')}</b><span class="kf-weapon">[${esc(opts.weapon || 'WEAPON')}]</span><b class="kf-you">${esc(g.profile.callsign || 'HOST')}</b>`;
    if (g.settings.gameplay.killFeed) g.ui.hud.killfeedAdd(html);
    this._ev({ k: 'kf', html });
  }
  onBotKilled(bot, info) {
    // host: bots & host-player kills (avatars handled in handleAvatarDeath)
    if (!this.isHost || bot.isAvatar) return;
    const g = this.game, by = info.from;
    const byPlayer = by === g.player || info.attacker === 'player';
    let html;
    const vcls = bot.team === 'alpha' ? 'kf-ally' : 'kf-enemy';
    if (byPlayer) html = `<b class="kf-you">${esc(g.profile.callsign || 'HOST')}</b><span class="kf-weapon">[${esc(info.weapon || 'WEAPON')}]</span>${info.headshot ? '<span class="kf-head">⌖</span>' : ''}<b class="${vcls}">${esc(bot.name)}</b>`;
    else if (by?.name) html = `<b class="${by.team === 'alpha' ? 'kf-ally' : 'kf-enemy'}">${esc(by.name)}</b><span class="kf-weapon">[${esc(info.weapon || 'WEAPON')}]</span><b class="${vcls}">${esc(bot.name)}</b>`;
    else html = `<b class="${vcls}">${esc(bot.name)}</b><span class="kf-weapon">ELIMINATED</span>`;
    this._ev({ k: 'kf', html });
  }
  onBotShot(bot, target, info) {
    if (!this.isHost || !bot || bot.isAvatar) return;
    if (this._sndQ.length >= 8) return;
    this._sndQ.push({ snd: bot.weapon?.sound || 'rifle', x: Math.round(bot.x * 10) / 10, z: Math.round(bot.z * 10) / 10 });
  }
  onNotify(text, kind) { this._ev({ k: 'toast', text, kind: kind || '' }); }
  onBanner(title, sub) { this._ev({ k: 'banner', title, sub: sub || '' }); }
  onRadio(who, text) { this._ev({ k: 'radio', who, text }); }
  onWaveCleared(wave) { this._ev({ k: 'cleared', wave }); }

  updateHost(dt) {
    const g = this.game;
    if (g.state !== 'playing') return;
    for (const [, a] of this.avatars) {
      if (a.dead) {
        if (a._respawnT > 0) { a._respawnT -= dt; if (a._respawnT <= 0 && !this.ended) this._respawnAvatar(a); }
        continue;
      }
      const n = a._net;
      const sp = n ? clamp(n.sp, 0, 8) : 0;
      a.crouchBlend = damp(a.crouchBlend, n && n.crouch ? 1 : 0, 10, dt);
      a.aimBlend = damp(a.aimBlend, n && n.ads ? 1 : 0, 10, dt);
      a.speedNow = damp(a.speedNow, sp, 10, dt); a.moving = sp > 0.3;
      a.model.group.position.set(a.x, a.y, a.z);
      a.model.group.rotation.y = a.yaw;
      a.model.update(dt, {
        speed: a.speedNow, moving: a.moving, aiming: a.aimBlend > 0.4, crouch: a.crouchBlend,
        aimingPitch: a.aimPitch || 0, dead: false, stunned: a.stunned > 0 ? clamp(a.stunned * 1.5, 0, 1) : 0,
        reloading: !!(n && n.reload), sprinting: sp > 4.8, time: g.time,
      });
    }
    this.sendT += dt;
    if (this.sendT >= 1 / 15) { this.sendT = 0; this._sendSnapshot(false); }
  }
  _sendSnapshot(final = false) {
    const g = this.game, p = g.player, src = this._finalPayload;
    if (!g.mode) return;
    const pl = [];
    const hostName = this._seed?.hostName || g.profile.callsign || 'NIGHTWATCH 1-1';
    const pf = (p.sprinting ? 1 : 0) | (p.crouching ? 2 : 0) | (p.adsBlend > 0.5 ? 4 : 0) | (p.reloading ? 8 : 0);
    pl.push({ i: 'host', n: hostName, t: 'alpha', x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100, e: Math.round((p.y || 0) * 100) / 100, y: Math.round(p.yaw * 1000) / 1000, p: Math.round(p.pitch * 1000) / 1000, h: Math.round(p.health), m: p.maxHealth, d: p.dead ? 1 : 0, f: pf, w: p.primaryId || 'carbine' });
    for (const [id, a] of this.avatars) {
      const n = a._net;
      const f = (n?.sprint ? 1 : 0) | (n?.crouch ? 2 : 0) | (n?.ads ? 4 : 0) | (n?.reload ? 8 : 0);
      pl.push({ i: id, n: a.humanName || a.name, t: a.team, x: Math.round(a.x * 100) / 100, z: Math.round(a.z * 100) / 100, e: Math.round((a.y || 0) * 100) / 100, y: Math.round(a.yaw * 1000) / 1000, p: Math.round((a.aimPitch || 0) * 1000) / 1000, h: Math.round(a.hp), m: a.maxHp, d: a.dead ? 1 : 0, f, rt: Math.round(Math.max(0, a._respawnT || 0) * 100) / 100, w: a._netW || 'carbine' });
    }
    const bots = [];
    for (const b of g.bots) {
      if (!b || b.ghost || b.isAvatar || b.removeMe) continue;
      bots.push({ i: b.id, n: b.name, t: b.team, k: b.kind === 'boss' ? 'boss' : (b.kind === 'ally' ? 'ally' : 'suspect'), v: b.variant | 0, x: Math.round(b.x * 100) / 100, z: Math.round(b.z * 100) / 100, e: Math.round((b.y || 0) * 100) / 100, y: Math.round(b.yaw * 1000) / 1000, d: b.dead ? 1 : 0, a: b.alerted ? 1 : 0 });
    }
    const hud = g.mode.getHud ? g.mode.getHud(g) : {};
    const shots = this._sndQ.slice();
    const ev = this._evq.slice();
    const nEv = ev.length, nSnd = shots.length;
    const snap = { k: 'snap', ts: Math.round(g.time * 100) / 100, h: hud, pl, b: bots, s: shots, ev };
    if (final || this.ended) snap.end = src;
    // Relay frames are capped at 16 KB: trim oldest events/sounds to fit, and only dequeue what was sent.
    let raw = JSON.stringify(snap);
    while (raw.length > 15500 && snap.ev.length) { snap.ev.shift(); raw = JSON.stringify(snap); }
    while (raw.length > 15500 && snap.s.length) { snap.s.pop(); raw = JSON.stringify(snap); }
    if (raw.length <= 16384 && this._send(snap)) {
      // Drop everything taken from the queues (counts saved before trimming) so stale events are not retried.
      this._evq.splice(0, nEv); this._sndQ.splice(0, nSnd);
    }
  }
  onMatchEnd(payload) {
    if (!this.isHost) return;
    payload.mode = this.modeKind === 'coop' ? 'online_coop' : 'online_tdm';
    payload.modeName = this.modeKind === 'coop' ? 'ONLINE CO-OP — NIGHT SIEGE' : 'ONLINE PVP — TEAM DEATHMATCH';
    this._finalPayload = { ...payload, mode: payload.mode, modeName: payload.modeName };
    this.ended = true;
    this._sendSnapshot(true);
    this.client._send({ t: 'end' });
  }

  // ============================================================ GUEST
  startGuest() {
    const g = this.game;
    this._hook = (def, info) => this.onLocalShot(def, info);
    g.onLocalShot = this._hook;
    const stub = new GuestMode(this, this.modeKind);
    g._startMode(stub);
    g.isGuest = true;
    g.onlineSession = this;
  }
  setupGuestLocal(game) {
    const p = game.player;
    const sp = game.map.findSpawnNear(0.2, 6.2, 0.42, 7);
    p.team = 'alpha';
    p.resetForMode({ x: sp.x, z: sp.z, yaw: 0.25 });
    game._guestDeadInfo = null; game._onlineDeadInfo = null;
  }
  onLocalShot(def, info) {
    if (!this.active || this.isHost) return;
    const p = this.game.player;
    const f = (p.sprinting ? 1 : 0) | (p.crouching ? 2 : 0) | (p.adsBlend > 0.5 ? 4 : 0) | (p.reloading ? 8 : 0);
    let cam = null;
    try { cam = p.eyePos ? p.eyePos() : null; } catch { cam = null; }
    const packet = { k: 'sh', w: def.id, yaw: Math.round((info?.yaw ?? p.yaw) * 1000) / 1000, pitch: Math.round((info?.pitch ?? p.pitch) * 1000) / 1000, ads: p.adsBlend > 0.5, sp: p.speed, f };
    if (cam && isFinite(cam.x) && isFinite(cam.y) && isFinite(cam.z)) {
      packet.ox = Math.round(cam.x * 100) / 100; packet.oy = Math.round(cam.y * 100) / 100; packet.oz = Math.round(cam.z * 100) / 100;
    }
    this._send(packet);
  }
  _upsertGhost(key, spec) {
    const g = this.game;
    let gh = this.ghosts.get(key);
    if (!gh) {
      const bot = g.spawnBot({
        team: spec.team, kind: spec.kind, name: spec.name, variant: spec.variant ?? (hashStr(key) % 4),
        spawn: { x: spec.x, z: spec.z, yaw: spec.yaw || 0 }, isAvatar: true, modeTag: 'online',
      });
      bot.ghost = true; bot.ownerId = spec.ownerId || null; bot.alerted = !!spec.alerted;
      bot.x = spec.x; bot.z = spec.z; bot.y = spec.elev || 0; bot.yaw = spec.yaw || 0; bot.hp = bot.maxHp;
      if (spec.weapon) bot.model.setWeapon?.(spec.weapon);
      bot.model.group.position.set(bot.x, bot.y, bot.z); bot.model.group.rotation.y = bot.yaw;
      gh = { bot, weapon: spec.weapon || null, tx: spec.x, tz: spec.z, te: spec.elev || 0, tyaw: spec.yaw || 0, tpitch: spec.pitch || 0, seen: g.time, deadSeenAt: 0, human: !!spec.ownerId, deadSent: false, ads: false, crouch: false, reload: false, sprint: false };
      this.ghosts.set(key, gh);
    }
    gh.tx = spec.x; gh.tz = spec.z; gh.te = spec.elev || 0; gh.tyaw = spec.yaw || 0; gh.tpitch = spec.pitch || 0;
    // Dead snapshots must not refresh the alive timer; the corpse is cleaned up separately.
    if (spec.dead) { if (!gh.deadSeenAt) gh.deadSeenAt = g.time; } else { gh.seen = g.time; gh.deadSeenAt = 0; }
    if (spec.weapon && gh.weapon !== spec.weapon) { gh.weapon = spec.weapon; gh.bot.model.setWeapon?.(spec.weapon); }
    const fl = spec.flags | 0;
    gh.ads = !!(fl & 4); gh.crouch = !!(fl & 2); gh.reload = !!(fl & 8); gh.sprint = !!(fl & 1);
    gh.bot.alerted = !!spec.alerted;
    if (spec.dead) {
      if (!gh.bot.dead) {
        const b = gh.bot; b.dead = true; b.deadT = 0; b.target = null; b.moving = false; b.speedNow = 0; b.vx = 0; b.vz = 0; b.spawnProtect = 0;
        b.model.setChemLight(false);
      }
    } else if (gh.bot.dead) {
      const b = gh.bot; b.dead = false; b.deadT = 0; b.spawnProtect = 0.5; b.model.reset();
      b.x = spec.x; b.z = spec.z; b.y = spec.elev || 0; b.yaw = spec.yaw || 0;
      b.model.group.position.set(b.x, b.y, b.z); b.model.group.rotation.y = b.yaw;
      gh.bot = b;
    }
    return gh;
  }
  onRelay(fromId, data) {
    if (!this.active || !data) return;
    if (!this.isHost && data.k === 'snap') {
      // Only accept host snapshots, so another guest cannot inject malformed state.
      const hostId = this.state?.room?.hostId;
      if (hostId && fromId && fromId !== hostId) return;
      this.onSnapshot(data);
    }
  }
  onSnapshot(snap) {
    const g = this.game, p = g.player, you = this.client.state.you;
    if (!snap || this.disposed || !Array.isArray(snap.pl) || !Array.isArray(snap.b)) return;
    this.guestHud = snap.h || this.guestHud;
    const me = (snap.pl || []).find((x) => x.i === you);
    // Ghost model kinds must follow the guest's own team, not the host's (a Bravo guest sees Alpha as suspects).
    const myTeam = me && me.t ? me.t : (p.team === 'alpha' ? 'alpha' : 'bravo');
    const foeTeam = myTeam === 'alpha' ? 'bravo' : 'alpha';
    for (const sp of snap.pl || []) {
      if (sp.i === you) continue;
      const kind = sp.t === foeTeam ? 'suspect' : 'ally';
      this._upsertGhost('P' + sp.i, { team: sp.t, kind, name: sp.n || 'OFFICER', variant: hashStr(sp.i) % 4, x: sp.x, z: sp.z, elev: sp.e || 0, yaw: sp.y, pitch: sp.p, dead: !!sp.d, alerted: true, ownerId: sp.i, flags: sp.f | 0, weapon: sp.w });
    }
    for (const b of snap.b || []) {
      const bKind = b.k === 'boss' ? 'boss' : (b.t === foeTeam ? 'suspect' : 'ally');
      this._upsertGhost('B' + b.i, { team: b.t, kind: bKind, name: b.n, variant: b.v, x: b.x, z: b.z, elev: b.e || 0, yaw: b.y, pitch: 0, dead: !!b.d, alerted: !!b.a, ownerId: null });
    }
    // own authoritative state
    if (me) this.applyMe(me);
    // Bravo guests see Alpha as the enemy team, so rebuild the hostile count from their point of view.
    if (this.guestHud && this.modeKind === 'pvp' && p.team === 'bravo') {
      const humans = (snap.pl || []).filter((x) => x.t === 'alpha' && !x.d).length;
      const bots = (snap.b || []).filter((x) => x.t === 'alpha' && !x.d).length;
      this.guestHud = { ...this.guestHud, enemiesLeft: humans + bots };
    }
    // sound-only bot shots
    if (snap.s && snap.s.length) {
      for (const s of snap.s) {
        const dx = (s.x || 0) - p.x, dz = (s.z || 0) - p.z, dist = Math.hypot(dx, dz);
        const vol = clamp(1.0 - dist / 55, 0.08, 0.9) * 0.7;
        const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
        const pan = clamp(((dx * rx + dz * rz) / Math.max(1, dist)) * 0.85, -0.85, 0.85);
        g.audio?.playGunshot(s.snd || 'rifle', { volume: vol, pan, muffled: dist > 26 });
      }
    }
    // events
    if (Array.isArray(snap.ev) && snap.ev.length) this._applyEvents(snap.ev, you);
    if (snap.end) {
      let result = snap.end.result;
      if (this.modeKind === 'pvp' && g.player.team === 'bravo') result = result === 'victory' ? 'defeat' : result === 'defeat' ? 'victory' : result;
      const payload = { ...snap.end, result, mode: this.modeKind === 'coop' ? 'online_coop' : 'online_tdm', kills: g.playerKills };
      this.ended = true;
      // A paused guest must still see the results when the host ends the match.
      if (g.state === 'playing' || g.state === 'paused') g.endMatch(payload);
    }
  }
  applyMe(me) {
    const g = this.game, p = g.player;
    const hostMax = num(me.m);
    if (hostMax > 0) p.maxHealth = hostMax;
    if (me.d) {
      if (!p.dead) { p.health = 0; p.die({ weapon: 'HOSTILE', attacker: '', team: me.t === 'alpha' ? 'bravo' : 'alpha' }); }
      const rt = Math.max(0, num(me.rt));
      g._guestDeadInfo = { title: 'OFFICER DOWN', sub: `EMERGENCY REDEPLOY IN ${rt.toFixed(1)}s`, progress: clamp(1 - rt / 3.0, 0, 1) };
      return;
    }
    g._guestDeadInfo = null;
    g._onlineDeadInfo = null;
    if (p.dead) {
      p.respawn({ x: me.x, z: me.z, y: me.e ?? 0, yaw: me.y });
      p.team = me.t === 'alpha' ? 'alpha' : 'bravo';
      p.health = Math.max(1, Math.min(p.maxHealth, num(me.h) || p.maxHealth));
      g.audio?.setMode('game'); g.ui.hud.toast('REDEPLOYED', 'ok');
      return;
    }
    if (me.t && (me.t === 'alpha' || me.t === 'bravo')) p.team = me.t;
    const h = num(me.h);
    if (h > 0 && h < p.health - 0.6) {
      const d = p.health - h; p.health = h;
      if (g.matchStats) g.matchStats.damageTaken += d;
      p.dmgPulse = Math.min(1, (p.dmgPulse || 0) + 0.22 + d / 80);
      p.lastHurtTime = g.time; p.shake = Math.min(1.6, (p.shake || 0) + 0.1 + d / 120);
      p.model?.flash?.();
    } else if (h > p.health + 0.6) p.health = Math.min(p.maxHealth, h);
    if (h <= 0) p.health = Math.max(1, p.health);
    const dx = me.x - p.x, dz = me.z - p.z, dy = (me.e ?? 0) - (p.y || 0);
    if (dx * dx + dz * dz > 3.5 * 3.5 || Math.abs(dy) > 2.5) {
      const s = g.map.findSpawnNear(me.x, me.z, 0.36, 4);
      p.x = s.x; p.z = s.z; p.vx = 0; p.vz = 0;
      // Only snap height on a real desync (not every stair step). Clear vertical velocity so rubber-banding stops.
      if (Math.abs(dy) > 2.5) { p.y = Math.max(0, me.e ?? 0); p.vy = 0; p.grounded = true; p.mantle = null; p.slideT = 0; }
      p.snapCamera?.();
    }
  }
  _applyEvents(evs, you) {
    const g = this.game, p = g.player, hud = g.ui.hud;
    for (const ev of evs) {
      if (!ev) continue;
      if (ev.to && ev.to !== you) continue;
      switch (ev.k) {
        case 'kf': if (g.settings.gameplay.killFeed) hud.killfeedAdd(ev.html); break;
        case 'toast': hud.toast(ev.text, ev.kind || ''); break;
        case 'banner': hud.banner(ev.title, ev.sub || ''); break;
        case 'radio': g.addRadio(ev.who, ev.text); break;
        case 'cleared': g.addFootageEvent(`WAVE ${ev.wave} CLEARED`, 'wave', true); break;
        case 'hit':
          if (g.settings.gameplay.showHitMarkers) hud.hitMarker(!!ev.head, !!ev.kill); if (g.settings.gameplay.damageNumbers) hud.damageNumber(ev.dmg || 0, !!ev.head, !!ev.kill);
          g.audio?.playHit(!!ev.head, !!ev.kill);
          // Guest fire skips local entity hits, so this confirmed hit is what feeds after-action accuracy.
          g.player.shotsHit++;
          if (ev.kill) {
            g.playerKills++; g.matchStats.kills++; if (ev.head) g.matchStats.headshots++;
            g.addFootageEvent(ev.head ? 'HEADSHOT CONFIRMED' : 'KILL CONFIRMED', 'kill', true);
          }
          g.input.rumble(ev.kill ? 0.4 : 0.2, 0.25, ev.kill ? 110 : 45);
          break;
        case 'hurt': {
          const dmg = num(ev.dmg);
          if (isFinite(Number(ev.fx)) && isFinite(Number(ev.fz))) {
            const dx = Number(ev.fx) - p.x, dz = Number(ev.fz) - p.z;
            p.hitDir = Math.atan2(-dx, -dz); p.hitDirT = 1.2;
          }
          p.dmgPulse = Math.min(1, (p.dmgPulse || 0) + 0.25 + dmg / 80);
          if (dmg > 3) g.audio?.playHurt(Math.min(18, dmg * 0.7));
          g.input.rumble(0.45, 0.3, 130);
          break;
        }
        case 'sh':
          if (ev.by === you) break;
          if (ev.f && ev.t) g.effects.tracer({ x: ev.f[0], y: ev.f[1], z: ev.f[2] }, { x: ev.t[0], y: ev.t[1], z: ev.t[2] }, 0xffd48a, 0.9);
          g.audio?.playGunshot(ev.snd || 'rifle', { volume: clamp(1.0 - Math.hypot((ev.x || 0) - p.x, (ev.z || 0) - p.z) / 55, 0.1, 0.85) * 0.8 });
          break;
        default: break;
      }
    }
  }
  updateGuest(dt) {
    const g = this.game, p = g.player;
    if (g.state !== 'playing') return;
    // send our state to the host
    this.inpT += dt;
    if (this.inpT >= 1 / 15) {
      this.inpT = 0;
      const f = (p.sprinting ? 1 : 0) | (p.crouching ? 2 : 0) | (p.adsBlend > 0.5 ? 4 : 0) | (p.reloading ? 8 : 0);
      this._send({ k: 'in', x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100, e: Math.round((p.y || 0) * 100) / 100, hp: Math.round(p.health), y: Math.round(p.yaw * 1000) / 1000, p: Math.round(p.pitch * 1000) / 1000, sp: Math.round(p.speed * 10) / 10, f });
    }
    // animate ghosts
    const now = g.time;
    for (const [key, gh] of this.ghosts) {
      const b = gh.bot;
      if (b.dead) {
        // Remove the ghost corpse shortly after the host stops updating it.
        // Hosts keep sending dead human avatars for the full 3.0 s respawn; clear after that so corpses do not pop back.
        if (gh.deadSeenAt && now - gh.deadSeenAt > 3.1) { g.scene.remove(b.model.group); b.removeMe = true; this.ghosts.delete(key); }
        continue;
      }
      if (now - gh.seen > 1.6) { g.scene.remove(b.model.group); b.removeMe = true; this.ghosts.delete(key); continue; }
      const ox = b.x, oz = b.z;
      b.x = damp(b.x, gh.tx, 14, dt); b.z = damp(b.z, gh.tz, 14, dt);
      b.y = damp(b.y || 0, gh.te || 0, 14, dt);
      b.yaw = angDamp(b.yaw, gh.tyaw, 14, dt);
      b.aimPitch = damp(b.aimPitch || 0, gh.tpitch || 0, 12, dt);
      const sp = dt > 0 ? Math.hypot(b.x - ox, b.z - oz) / dt : 0;
      gh.speed = damp(gh.speed || 0, Math.min(sp, 8), 10, dt);
      b.speedNow = gh.speed; b.moving = gh.speed > 0.35;
      b.model.group.position.set(b.x, b.y || 0, b.z);
      b.model.group.rotation.y = b.yaw;
      b.model.update(dt, { speed: gh.speed, moving: b.moving, aiming: !!gh.ads, crouch: gh.crouch ? 1 : 0, aimingPitch: b.aimPitch || 0, dead: false, stunned: 0, reloading: !!gh.reload, sprinting: gh.sprint || gh.speed > 4.8, time: now });
    }
  }
  update(dt) {
    if (!this.active) return;
    if (this.isHost) this.updateHost(dt); else this.updateGuest(dt);
  }
}

function pellets_first(i, def) { return i === 0; }
