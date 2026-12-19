// NIGHTWATCH: PRECINCT 13 — bootstrap.
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/900.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './styles.css';
import { Game } from './game.js';

const canvas = document.getElementById('game-canvas');
const uiRoot = document.getElementById('ui-root');
const boot = document.getElementById('boot');

function fail(err) {
  console.error('[NIGHTWATCH] boot failure', err);
  if (!boot) return;
  boot.classList.remove('done');
  const msg = boot.querySelector('.boot-msg');
  if (msg) msg.textContent = `BOOT FAILURE\n${err && (err.stack || err.message) ? (err.stack || err.message) : String(err)}`;
}

try {
  const game = new Game(canvas, uiRoot);
  window.__game = game;
  requestAnimationFrame(() => {
    if (!boot) return;
    boot.classList.add('done');
    setTimeout(() => boot.remove(), 700);
  });
} catch (err) {
  fail(err);
}

// Android hardware back button: pause/resume in play, step back through menus, exit from home.
window.__nwBack = () => {
  const g = window.__game;
  if (!g) return false;
  const screen = g.ui?.screen || '';
  if (g.state === 'paused' && screen === 'pause') { g.resume(); return true; }
  if (g.state === 'playing') { g.togglePause(); return true; }
  if (g.state === 'after') { g.abortToMenu(); return true; }
  if (screen && screen !== 'home') {
    const back = document.querySelector('#screen-root .back-btn');
    if (back) { back.click(); return true; }
  }
  return false;
};

window.addEventListener('unhandledrejection', (e) => {
  console.error('[NIGHTWATCH] unhandled rejection', e.reason);
  // While the boot screen is still up, show the failure instead of spinning forever.
  if (boot && boot.isConnected && !boot.classList.contains('done')) fail(e.reason);
});
