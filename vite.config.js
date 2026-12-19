import { defineConfig } from 'vite';
import { nightwatchRelay } from './server/vite-plugin-relay.js';
import { nightwatchCompatCss } from './tools/compat-css.js';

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
  css: {
    postcss: {
      plugins: [nightwatchCompatCss()],
    },
  },
  build: {
    target: 'es2020',
    cssTarget: 'chrome83',
    chunkSizeWarningLimit: 3000,
  },
});
