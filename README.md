# NIGHTWATCH: PRECINCT 13

A bodycam tactical FPS set in Calders Police Precinct 13. Built with Three.js and packaged for Android with Capacitor. Every push to `main` builds a signed APK in GitHub Actions.

**Download the APK:** [Releases](https://github.com/woodjamesley-cyber/nightwatch-precinct-13/releases/latest) → `NIGHTWATCH-PRECINCT13.apk`

## What is in the game
- Campaign **Blackout Protocol** (4 missions), **Team Deathmatch**, **Night Siege** survival and online rooms for PvP and 10-wave co-op.
- Bodycam rendering with adjustable grain, blur, bloom, colour and exposure.
- Squad orders, doors, breach tools, flashbangs, flashlight, night vision, lean, crouch, slide, sprint, stamina, heartbeat and injury.
- Ranks, unlocks, loadout, after-action review with footage frames, and an on-request benchmark that tunes quality toward 30 FPS.
- Touch controls, controller support with aim assist, and an input method setting.

## Android notes
- Android 7.0+ with WebGL 3.0. Portrait and landscape both work.
- Single-player modes work offline. Online rooms need a relay: run `node server.js` on a PC and enter `ws://<PC-IP>:3001/ws` under **Online → Relay Server** in the app.
- The hardware Back button pauses/resumes during play and steps back through menus.

## Web development
```bash
npm install
npm run dev        # http://localhost:3001
npm run build      # dist/
node server.js     # production web server + WebSocket relay on /ws
```

## APK build
The workflow in `.github/workflows/android.yml` runs on `ubuntu-latest`: it builds the web app, creates the Capacitor Android project, applies `android-overrides/`, generates icons and splash screens with `tools/gen_icons.py`, builds a release APK, signs it, uploads an artifact and updates the `v1.0.0` GitHub Release.
