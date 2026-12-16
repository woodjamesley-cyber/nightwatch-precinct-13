// WebSocket room relay for NIGHTWATCH: PRECINCT 13 online play.
// Rooms live in memory. The relay never simulates the game; it only manages
// membership and forwards `relay` messages between clients in the same room.
import { WebSocketServer, WebSocket } from 'ws';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const MAX_NAME = 20;
const MAX_MESSAGE_BYTES = 32 * 1024;
const MAX_RELAY_BYTES = 16 * 1024;
const MAX_SETTINGS_BYTES = 12 * 1024;
const MAX_LOADOUT_BYTES = 4 * 1024;
const MAX_ROOMS = 200;
const RATE_WINDOW_MS = 5000;
const RATE_MAX_MESSAGES = 300;

const isOpen = (ws) => ws && ws.readyState === WebSocket.OPEN;

function sanitizeName(input) {
  if (typeof input !== 'string') return 'OFFICER';
  const clean = input.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
  return clean || 'OFFICER';
}

function sanitizeCode(input) {
  if (typeof input !== 'string') return '';
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function byteLength(value) {
  try { return Buffer.byteLength(JSON.stringify(value === undefined ? null : value), 'utf8'); }
  catch { return Infinity; }
}

function cloneJson(value) {
  try { return JSON.parse(JSON.stringify(value)); }
  catch { return null; }
}

export function attachRelay(httpServer, options = {}) {
  const { path = '/ws', maxPlayers: configuredMax = 8, logger = console } = options;
  const maxPlayersGlobal = Math.max(2, Math.min(8, Number(configuredMax) || 8));
  const coopMax = Math.max(2, Math.min(4, maxPlayersGlobal));
  const heartbeatMs = Math.max(5000, Number(options.heartbeatMs) || 20000);

  const rooms = new Map();
  const clients = new Map(); // id -> ws
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  let playerSeq = 0;

  function send(ws, msg) {
    if (!isOpen(ws)) return false;
    try { ws.send(JSON.stringify(msg)); return true; }
    catch { return false; }
  }

  function sendError(ws, code, message) {
    send(ws, { t: 'error', code, message });
  }

  function roomView(room) {
    return {
      code: room.code,
      mode: room.mode,
      maxPlayers: room.maxPlayers,
      hostId: room.hostId,
      inProgress: room.inProgress,
      players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, ready: p.ready })),
    };
  }

  function roomSummary(room) {
    const host = room.players.get(room.hostId);
    return {
      code: room.code,
      mode: room.mode,
      players: room.players.size,
      maxPlayers: room.maxPlayers,
      inProgress: room.inProgress,
      hostName: host ? host.name : 'OFFICER',
    };
  }

  function broadcast(room, msg, exceptId = null) {
    const payload = JSON.stringify(msg);
    for (const p of room.players.values()) {
      if (exceptId && p.id === exceptId) continue;
      const ws = clients.get(p.id);
      if (isOpen(ws)) {
        try { ws.send(payload); } catch { /* ignore per-socket send failure */ }
      }
    }
  }

  function broadcastRoom(room) {
    broadcast(room, { t: 'room', room: roomView(room) });
  }

  function generateCode() {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!rooms.has(code)) return code;
    }
    // Extremely unlikely fallback when many codes collide.
    for (let n = 0; n < 9000; n++) {
      const code = String(n).padStart(4, '0');
      if (!rooms.has(code)) return code;
    }
    return null;
  }

  function leaveRoom(ws) {
    const meta = ws?.meta;
    if (!meta || !meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    meta.roomCode = null;
    if (!room) return;
    if (!room.players.delete(meta.id)) return;

    if (room.players.size === 0) {
      rooms.delete(room.code);
      return;
    }

    broadcast(room, { t: 'peerLeft', id: meta.id });

    if (room.hostId === meta.id) {
      room.hostId = room.players.keys().next().value;
      // A room that lost its host returns to the lobby so a new host can restart.
      room.inProgress = false;
      room.settings = null;
      broadcast(room, { t: 'hostChanged', hostId: room.hostId });
    }
    broadcastRoom(room);
  }

  function listRooms() {
    const list = [...rooms.values()]
      .sort((a, b) => a.createdAt - b.createdAt)
      .map(roomSummary);
    return { t: 'rooms', rooms: list };
  }

  function handleCreate(ws, msg) {
    const meta = ws.meta;
    if (meta.roomCode) return sendError(ws, 'ALREADY_IN_ROOM', 'Leave your current room first.');
    if (rooms.size >= MAX_ROOMS) return sendError(ws, 'SERVER_FULL', 'The relay is at room capacity. Try again shortly.');
    const mode = msg.mode === 'coop' ? 'coop' : msg.mode === 'pvp' || msg.mode === undefined ? 'pvp' : null;
    if (!mode) return sendError(ws, 'BAD_MODE', 'Mode must be "pvp" or "coop".');
    const cap = mode === 'coop' ? coopMax : maxPlayersGlobal;
    const requested = Math.floor(Number(msg.maxPlayers));
    const maxPlayers = Number.isFinite(requested) ? Math.max(2, Math.min(cap, requested)) : cap;
    const name = sanitizeName(msg.name);
    const code = generateCode();
    if (!code) return sendError(ws, 'SERVER_FULL', 'No room codes available.');

    meta.name = name;
    const room = {
      code, mode, maxPlayers, hostId: meta.id, inProgress: false, settings: null,
      createdAt: Date.now(), players: new Map(),
    };
    room.players.set(meta.id, { id: meta.id, name, ready: false, loadout: null, joinedAt: Date.now() });
    rooms.set(code, room);
    meta.roomCode = code;
    send(ws, { t: 'joined', you: meta.id, room: roomView(room) });
    broadcastRoom(room);
  }

  function handleJoin(ws, msg) {
    const meta = ws.meta;
    if (meta.roomCode) return sendError(ws, 'ALREADY_IN_ROOM', 'Leave your current room first.');
    const code = sanitizeCode(msg.code);
    const room = rooms.get(code);
    if (!room) return sendError(ws, 'ROOM_NOT_FOUND', 'No room with that code.');
    if (room.inProgress) return sendError(ws, 'ROOM_IN_PROGRESS', 'That match has already started.');
    if (room.players.size >= room.maxPlayers) return sendError(ws, 'ROOM_FULL', 'That room is full.');
    const name = sanitizeName(msg.name);
    meta.name = name;
    room.players.set(meta.id, { id: meta.id, name, ready: false, loadout: null, joinedAt: Date.now() });
    meta.roomCode = room.code;
    send(ws, { t: 'joined', you: meta.id, room: roomView(room) });
    broadcastRoom(room);
  }

  function handleUpdatePlayer(ws, msg) {
    const meta = ws.meta;
    const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
    if (!room) return sendError(ws, 'NOT_IN_ROOM', 'Join or create a room first.');
    const player = room.players.get(meta.id);
    if (!player) return sendError(ws, 'NOT_IN_ROOM', 'You are not in that room.');
    const patch = msg.patch;
    if (!isPlainObject(patch)) return sendError(ws, 'BAD_PATCH', 'patch must be an object.');
    let changed = false;
    if (typeof patch.ready === 'boolean') { player.ready = patch.ready; changed = true; }
    if (typeof patch.name === 'string') {
      const name = sanitizeName(patch.name);
      player.name = name; meta.name = name; changed = true;
    }
    if (patch.loadout !== undefined) {
      if (!isPlainObject(patch.loadout)) return sendError(ws, 'BAD_LOADOUT', 'loadout must be an object.');
      const copy = cloneJson(patch.loadout);
      if (!copy || byteLength(copy) > MAX_LOADOUT_BYTES) return sendError(ws, 'BAD_LOADOUT', 'loadout is too large.');
      player.loadout = copy; changed = true;
    }
    if (changed) broadcastRoom(room);
  }

  function handleStart(ws, msg) {
    const meta = ws.meta;
    const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
    if (!room) return sendError(ws, 'NOT_IN_ROOM', 'Join or create a room first.');
    if (room.hostId !== meta.id) return sendError(ws, 'NOT_HOST', 'Only the host can start the match.');
    let settings = {};
    if (msg.settings !== undefined) {
      if (!isPlainObject(msg.settings)) return sendError(ws, 'BAD_SETTINGS', 'settings must be an object.');
      if (byteLength(msg.settings) > MAX_SETTINGS_BYTES) return sendError(ws, 'BAD_SETTINGS', 'settings is too large.');
      settings = cloneJson(msg.settings) || {};
    }
    room.inProgress = true;
    room.settings = settings;
    broadcast(room, { t: 'start', settings, hostId: room.hostId });
    broadcastRoom(room);
  }

  function handleRelay(ws, msg) {
    const meta = ws.meta;
    const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
    if (!room) return sendError(ws, 'NOT_IN_ROOM', 'Join or create a room first.');
    if (byteLength(msg.data) > MAX_RELAY_BYTES) return sendError(ws, 'PAYLOAD_TOO_LARGE', 'Relay payload exceeds 16 KB.');
    const data = msg.data === undefined ? null : msg.data;
    broadcast(room, { t: 'relay', from: meta.id, data }, meta.id);
  }

  function handleKick(ws, msg) {
    const meta = ws.meta;
    const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
    if (!room) return sendError(ws, 'NOT_IN_ROOM', 'Join or create a room first.');
    if (room.hostId !== meta.id) return sendError(ws, 'NOT_HOST', 'Only the host can kick players.');
    if (typeof msg.id !== 'string' || !msg.id) return sendError(ws, 'BAD_TARGET', 'Missing player id.');
    if (msg.id === meta.id) return sendError(ws, 'CANNOT_KICK_SELF', 'The host cannot kick themselves.');
    if (!room.players.has(msg.id)) return sendError(ws, 'NOT_FOUND', 'That player is not in your room.');
    const targetWs = clients.get(msg.id);
    room.players.delete(msg.id);
    if (targetWs?.meta) targetWs.meta.roomCode = null;
    send(targetWs, { t: 'kicked' });
    broadcast(room, { t: 'peerLeft', id: msg.id });
    broadcastRoom(room);
  }

  function handleEnd(ws) {
    const meta = ws.meta;
    const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
    if (!room) return sendError(ws, 'NOT_IN_ROOM', 'Join or create a room first.');
    if (room.hostId !== meta.id) return sendError(ws, 'NOT_HOST', 'Only the host can end the match.');
    room.inProgress = false;
    room.settings = null;
    for (const p of room.players.values()) p.ready = false;
    broadcastRoom(room);
  }

  function handleMessage(ws, raw, isBinary) {
    if (!ws.meta) return;
    // Per-socket rate limit (fixed window).
    const now = Date.now();
    const rl = ws._rateLimit || (ws._rateLimit = { start: now, count: 0, warned: false });
    if (now - rl.start > RATE_WINDOW_MS) { rl.start = now; rl.count = 0; rl.warned = false; }
    rl.count++;
    if (rl.count > RATE_MAX_MESSAGES) {
      if (!rl.warned) { rl.warned = true; sendError(ws, 'RATE_LIMIT', 'Too many messages. Slow down.'); }
      return;
    }

    if (isBinary) return sendError(ws, 'BAD_FORMAT', 'Binary messages are not supported.');
    const size = Buffer.isBuffer(raw) ? raw.length : Buffer.byteLength(String(raw));
    if (size > MAX_MESSAGE_BYTES) return sendError(ws, 'MESSAGE_TOO_LARGE', 'Message is too large.');

    let msg;
    try { msg = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)); }
    catch { return sendError(ws, 'BAD_JSON', 'Malformed JSON.'); }
    if (!isPlainObject(msg) || typeof msg.t !== 'string') {
      return sendError(ws, 'BAD_FORMAT', 'Message must be an object with a string "t" field.');
    }

    switch (msg.t) {
      case 'create': return handleCreate(ws, msg);
      case 'join': return handleJoin(ws, msg);
      case 'leave': leaveRoom(ws); return;
      case 'list': return send(ws, listRooms());
      case 'updatePlayer': return handleUpdatePlayer(ws, msg);
      case 'start': return handleStart(ws, msg);
      case 'relay': return handleRelay(ws, msg);
      case 'kick': return handleKick(ws, msg);
      case 'end': return handleEnd(ws);
      case 'ping': return send(ws, { t: 'pong', ts: msg.ts });
      default: return sendError(ws, 'UNKNOWN_TYPE', `Unknown message type: ${msg.t.slice(0, 24)}`);
    }
  }

  wss.on('connection', (ws) => {
    playerSeq++;
    const id = `p${playerSeq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    ws.meta = { id, name: 'OFFICER', roomCode: null };
    ws.isAlive = true;
    clients.set(id, ws);

    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (raw, isBinary) => {
      try { handleMessage(ws, raw, isBinary); }
      catch (err) {
        logger?.error?.('[relay] message handler error', err?.message || err);
        sendError(ws, 'INTERNAL', 'Relay could not process that message.');
      }
    });
    ws.on('close', () => {
      clients.delete(id);
      try { leaveRoom(ws); } catch (err) { logger?.error?.('[relay] leave error', err?.message || err); }
    });
    ws.on('error', (err) => {
      // Socket-level errors (reset, oversized frame) are not fatal to the relay.
      logger?.warn?.('[relay] socket error:', err?.message || err);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) { try { ws.terminate(); } catch { /* ignore */ } continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch { /* ignore */ }
    }
  }, heartbeatMs);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  const onUpgrade = (req, socket, head) => {
    let pathname = '';
    try { pathname = new URL(req.url, 'http://localhost').pathname; }
    catch { return; }
    if (pathname !== path) return; // leave other upgrade handlers (e.g. Vite HMR) alone
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };
  httpServer.on('upgrade', onUpgrade);

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    httpServer.removeListener('upgrade', onUpgrade);
    for (const ws of wss.clients) { try { ws.terminate(); } catch { /* ignore */ } }
    try { wss.close(); } catch { /* ignore */ }
    rooms.clear();
    clients.clear();
  }

  return { wss, close, roomCount: () => rooms.size, path };
}

export default attachRelay;
