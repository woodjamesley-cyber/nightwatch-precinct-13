import { defineConfig } from 'vite';
import { nightwatchRelay } from './server/vite-plugin-relay.js';

// Dev/preview server with the online room relay attached on /ws.
export default defineConfig({
  plugins: [nightwatchRelay()],
  server: {
    host: '0.0.0.0',
    port: 3001,
    strictPort: true,
    allowedHosts: ['3bst2g69nd-3001.agent37.app', 'localhost', '127.0.0.1'],
  },
  preview: {
    host: '0.0.0.0',
    port: 3001,
    strictPort: true,
    allowedHosts: ['3bst2g69nd-3001.agent37.app', 'localhost', '127.0.0.1'],
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 3000,
  },
});
