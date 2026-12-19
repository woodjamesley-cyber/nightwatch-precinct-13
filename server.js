// Standalone production server for NIGHTWATCH: PRECINCT 13.
// Serves the built client from dist/ and attaches the WebSocket room relay on /ws.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRelay } from './server/relay.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DIST = path.resolve(__dirname, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
};

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function safeDecodePath(pathname) {
  try {
    const decoded = decodeURIComponent(pathname);
    if (decoded.includes('\0')) return null;
    return decoded;
  } catch { return null; }
}

function statSafe(p) {
  try { return fs.statSync(p); } catch { return null; }
}

function sendJson(res, status, body, extraHeaders = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(data);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' });
  res.end(text);
}

function streamFile(req, res, filePath) {
  const stat = statSafe(filePath);
  if (!stat || !stat.isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': contentType(filePath),
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'none',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return true; }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => { try { res.destroy(); } catch { /* ignore */ } });
  stream.pipe(res);
  return true;
}

export function createAppServer(options = {}) {
  const distDir = path.resolve(options.distDir || DEFAULT_DIST);
  const distIndex = path.join(distDir, 'index.html');
  const startedAt = Date.now();

  const server = http.createServer((req, res) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); }
    catch { return sendText(res, 400, 'Bad request'); }

    if (url.pathname === '/healthz') {
      return sendJson(res, 200, { ok: true, service: 'nightwatch-precinct-13', rooms: relay.roomCount(), uptime: Math.round((Date.now() - startedAt) / 1000) });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 405, 'Method not allowed');
    }

    const decoded = safeDecodePath(url.pathname);
    if (decoded === null) return sendText(res, 400, 'Bad request');
    if (decoded.includes('\\')) return sendText(res, 400, 'Bad request');

    let target = path.resolve(distDir, '.' + decoded);
    if (target !== distDir && !target.startsWith(distDir + path.sep)) {
      return sendText(res, 403, 'Forbidden');
    }

    let stat = statSafe(target);
    if (stat && stat.isDirectory()) {
      const idx = path.join(target, 'index.html');
      if (streamFile(req, res, idx)) return;
    } else if (stat && stat.isFile()) {
      if (streamFile(req, res, target)) return;
    }

    // SPA fallback to index.html for any unknown GET/HEAD path.
    if (!statSafe(distIndex)) {
      return sendText(res, 404, 'Client build not found. Run "npm run build" first.');
    }
    if (streamFile(req, res, distIndex)) return;
    return sendText(res, 404, 'Not found');
  });

  const relay = attachRelay(server, { path: options.wsPath || '/ws', logger: options.logger || console });
  return { server, relay, distDir };
}

export function startServer(options = {}) {
  const rawPort = options.port !== undefined ? options.port : (process.env.PORT !== undefined ? process.env.PORT : 3001);
  const port = Number(rawPort);
  const host = options.host || process.env.HOST || '0.0.0.0';
  const { server, relay, distDir } = createAppServer(options);
  return new Promise((resolve, reject) => {
    const onListenError = (err) => { try { relay.close?.(); } catch { /* ignore */ } reject(err); };
    server.once('error', onListenError);
    server.listen(port, host, () => {
      server.removeListener('error', onListenError);
      // Keep a persistent handler so a later HTTP server error cannot crash the process.
      server.on('error', (err) => { console.error('[nightwatch] server error:', err?.message || err); });
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`[nightwatch] serving ${distDir}`);
      console.log(`[nightwatch] http://localhost:${actualPort}  (relay: ws://localhost:${actualPort}/ws)`);
      resolve({ server, relay, port: actualPort, distDir });
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  startServer().then(({ server, relay }) => {
    let stopping = false;
    const shutdown = (signal) => {
      if (stopping) return;
      stopping = true;
      console.log(`[nightwatch] ${signal} received, shutting down`);
      relay.close();
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 2500).unref();
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }).catch((err) => {
    console.error('[nightwatch] failed to start:', err?.message || err);
    process.exit(1);
  });
}
