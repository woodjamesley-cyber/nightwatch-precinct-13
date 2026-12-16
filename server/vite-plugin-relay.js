// Vite plugin: attach the WebSocket room relay to Vite's dev and preview servers.
import { attachRelay } from './relay.js';

const attached = new WeakSet();
let logged = false;

function attachTo(server, options) {
  const httpServer = server?.httpServer;
  if (!httpServer || attached.has(httpServer)) return;
  attached.add(httpServer);
  attachRelay(httpServer, options);
  if (!logged) {
    logged = true;
    const msg = '[nightwatch-relay] WebSocket room relay listening on /ws';
    if (server.config?.logger?.info) server.config.logger.info(msg, { timestamp: true });
    else console.log(msg);
  }
}

export function nightwatchRelay(options = {}) {
  return {
    name: 'nightwatch-relay',
    configureServer(server) {
      const logger = server?.config?.logger || console;
      attachTo(server, { logger, ...options });
    },
    configurePreviewServer(server) {
      const logger = server?.config?.logger || console;
      attachTo(server, { logger, ...options });
    },
  };
}

export default nightwatchRelay;
