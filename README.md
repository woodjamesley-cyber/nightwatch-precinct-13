# NIGHTWATCH: PRECINCT 13

A bodycam tactical FPS set in Calder City and its 13th Precinct. Built with Three.js and packaged for Android with Capacitor. Every push to `main` builds a signed APK in GitHub Actions.

**Download the APK:** [Releases](https://github.com/woodjamesley-cyber/nightwatch-precinct-13/releases/latest) → `NIGHTWATCH-PRECINCT13.apk`

## What is in the game
- **Full Assault** — large-scale capture-and-hold combat across Calder City. Six flags (Crash Site, Container Yard, Construction, Old Town, Train Depot, North Square) split between Alpha and Bravo bots in 4v4, 6v6 or 8v8. Captures pay +15, eliminations +2 and every held flag pays +1 per second; first team to 300 / 450 / 650 wins, or the leader when the 15-minute clock runs out.
- **Drivable armed vehicles** — Humvee (.50 cal), Technical (DShK), APC (autocannon with splash) and an M1 Warden tank (120 mm cannon, pivots in place). In Full Assault, Alpha and Bravo each get a motor pool of four by their HQ and three vehicles sit contested in the middle; other modes use the seven-vehicle base layout. Board with `F` / **USE**, drive with WASD or the touch stick, aim and fire the mounted gun, reload, soak damage on the hull, and get ejected when the vehicle explodes. Wrecked vehicles return to the motor pool after about 42 seconds. Vehicles also run over hostiles.
- **Bravo RPG teams** — in Full Assault, Bravo fields 1 (4v4) or 2 (6v6, 8v8) anti-armor gunners with rocket launchers. Rockets hit vehicles hard, but they travel slowly, trail smoke and can be dodged or blocked by walls. On foot they do light splash damage. Dismount to take the gunners out.
- **Calder City** — the precinct interior and plaza are kept, and the streets around them are now a full battlefield: Crash Site, Container Yard, Construction, Old Town, Train Depot, North Square, Fuel Depot and two faction HQs, with enterable buildings, rooftops and interiors.
- Campaign **Blackout Protocol** (4 missions), **Team Deathmatch**, **Night Siege** survival and online rooms for PvP and 10-wave co-op.
- Bodycam rendering with adjustable grain, blur, bloom, colour and exposure.
- Squad orders, doors, breach tools, flashbangs, flashlight, night vision, lean, crouch, slide, sprint, stamina, heartbeat and injury.
- Ranks, unlocks, loadout, after-action review with footage frames, and an on-request benchmark that tunes quality toward 30 FPS.
- Touch controls, controller support with aim assist, and an input method setting. The in-game **Field Manual** covers Full Assault, vehicles and all controls.

### Full Assault & vehicle controls (keyboard / mouse)
| Action | Input |
| --- | --- |
| Enter / exit vehicle | `F` (hold-style prompt is not shown while driving; the hint bar lists it) |
| Throttle / brake / steer | `W` `S` / `A` `D` (tanks pivot on the spot with `A` / `D`) |
| Aim turret | Mouse (chase camera follows the turret) |
| Fire mounted gun | Left mouse button |
| Zoom | Right mouse button |
| Reload | `R` (empty magazines reload automatically) |

On touch: the left stick drives, dragging the right side of the screen aims, **FIRE** / **AIM** work as normal, and **USE** switches to **EXIT** while you are in a vehicle. Weapon-only buttons hide while driving.

## Android notes
- Android 7.0+ with WebGL 3.0. Portrait and landscape both work.
- Single-player modes work offline. Online rooms need a relay: run `node server.js` on a PC and enter `ws://<PC-IP>:3001/ws` under **Online → Relay Server** in the app.
- The hardware Back button pauses/resumes during play and steps back through menus.
- APKs from this build onward use one stable signing key and a rising version code, so new builds install over the old app as updates without uninstalling. An older APK signed with the previous per-build key needs one uninstall.

## Web development
```bash
npm install
npm run dev        # http://localhost:3001
npm run build      # dist/
node server.js     # production web server + WebSocket relay on /ws
```

## APK build
The workflow in `.github/workflows/android.yml` runs on `ubuntu-latest`: it builds the web app, creates the Capacitor Android project, applies `android-overrides/`, generates icons and splash screens with `tools/gen_icons.py`, sets a rising Android version code from the workflow run number, builds a release APK, signs it with the stable release key, uploads an artifact and updates the `v1.0.0` GitHub Release.

The signing key is stored in the GitHub Actions repository secrets `ANDROID_KEYSTORE_BASE64` (Base64 PKCS#12 keystore, alias `nightwatch`) and `ANDROID_KEYSTORE_PASSWORD`. Keep those secrets unchanged so installed copies can update in place. The workflow checks the signing certificate fingerprint against the expected release certificate and fails if the key changes.
