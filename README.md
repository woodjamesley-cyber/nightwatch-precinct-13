# NIGHTWATCH: PRECINCT 13

A third-person over-the-shoulder tactical shooter set in Calder City and its 13th Precinct. It uses a semi-realistic, Fortnite-style look with bright daylight, stylized models and a clean default image. The Blackout Protocol story is a daytime communications and security outage that matches the clear-sky look. The bodycam filter is optional and off by default. Built with Three.js and packaged for Android with Capacitor. Every push to `main` builds a signed APK in GitHub Actions.

**Download the APK:** [Releases](https://github.com/woodjamesley-cyber/nightwatch-precinct-13/releases/latest) → `NIGHTWATCH-PRECINCT13.apk`

## Redesign highlights
- **Close third-person over-the-shoulder camera** — the camera sits 2.1 m behind and 0.55 m to the right of your officer (Fortnite / COD style), pulls in while aiming, and collides with walls and floors so it does not clip through the world. If a wall forces the camera right up to the officer, the avatar hides so the view never clips inside the model. Shots and building rays follow the camera crosshair, while tracers and muzzle flash come from your officer's weapon.
- **Semi-realistic Fortnite-style look with CC0 PBR textures** — bright blue sky with stylized clouds, warm sun and soft shadows, colorful characters and enemies, weapons, harvesting tool and vehicles. Real CC0 Poly Haven diffuse, normal and roughness maps (denim/fabric, leather, diamond-plate metal, rubber, asphalt, concrete, brick, plaster, wood, corrugated iron) upgrade the characters, vehicles and city surfaces. Bold blue/orange/yellow UI and HUD.
- **Optional bodycam** — off by default for a clean look. Turn it on in **Settings → BODYCAM (OPTIONAL)** to add lens distortion, grain, scanlines, vignette, bloom, colour grades and the bodycam stamp. Quality presets do not change the on/off setting.
- **Camera tuning** — adjust third-person distance (1.4–4.5), shoulder offset (0.2–1.0) and camera height (0.0–0.6) in **Settings → VIDEO**. Old saved settings are migrated once to the new close defaults.

## What is in the game
- **Full Assault** — large-scale capture-and-hold combat across the 1 km × 1 km Calder City. Ten flags: **A** Crash Site, **B** Container Yard, **C** Construction, **D** Old Town, **E** Train Depot, **F** North Square in the core precinct, plus **G** Harbor Point, **H** Grand Central, **I** Ironworks and **J** Tech Park in the outer city. Alpha starts with A, Bravo starts with F. Bots and vehicles use the full map in 4v4, 6v6 or 8v8. Captures pay +15, eliminations +2 and every held flag pays +1 per second; first team to 300 / 450 / 650 wins, or the leader when the 15-minute clock runs out.
- **Drivable armed vehicles** — Humvee (.50 cal), Technical (DShK), APC (autocannon with splash) and an M1 Warden tank (120 mm cannon, pivots in place). In Full Assault, Alpha and Bravo each get a motor pool of four by their HQ and ten vehicles sit contested (three inner-ring, seven outer-district); other modes use the 16-vehicle city layout (seven in the core, nine outer patrols). Board with `F` / **USE**, drive with WASD or the touch stick, aim and fire the mounted gun, reload, soak damage on the hull, and get ejected when the vehicle explodes. Wrecked vehicles return to the motor pool after about 42 seconds. Vehicles also run over hostiles.
- **Bravo RPG teams** — in Full Assault, Bravo fields 1 (4v4) or 2 (6v6, 8v8) anti-armor gunners with rocket launchers. Rockets hit vehicles hard, but they travel slowly, trail smoke and can be dodged or blocked by walls. On foot they do light splash damage. Dismount to take the gunners out.
- **Calder City (1 km × 1 km)** — the original precinct interior, plaza and core streets are kept as the centre of a 16 × 16 grid of 64 m chunks. The outer city is generated deterministically with roads, sidewalks, lots, districts (downtown, commercial, residential, industrial, campus, hospital, arena, park), landmarks, enterable buildings, rooftops and four outer flag plazas. **Chunk streaming:** the 5 × 5 chunks around the player are loaded (the player's own chunk loads immediately, the rest at up to two chunks every 0.055 s); chunks farther than 3 chunks away are disposed and rebuilt when the player returns. The core root and its local point lights hide when the core leaves the loaded region, while the sun and ambient light stay on. Collision, sight, gunfire and bot navigation use the whole city even while outer chunk meshes are unloaded.
- **Fortnite-scale building & harvesting** — 5.12 m grid cells and 3.84 m storeys: walls are 5.12 × 3.84 × 0.24 m, floors and roofs are 5.12 m squares (roofs 1.92 m tall), and stairs fit a 5.12 m cell and rise 3.84 m. Wood, brick and metal pieces cost 10 materials each, take damage from bullets, rockets, vehicles and pickaxes, and walls use a full 3×3 tile editor: remove any tiles to make windows, doors or custom holes. Look up while building to place on the next storey. Floors and stairs are walkable up to four storeys; stairs have a solid back face. Placement keeps clear of the officer, pushes the officer out of any new wall or roof, and lifts them safely onto low ramps, so building does not trap you. Harvest trees, supply crates, brick pallets and scrap cars (in the core and every outer chunk) with the pickaxe; destroyed nodes and edited or broken builds update collision. Bots respect builds: they path around walls and shoot or break a piece that blocks their line of fire or route. Vehicles ram ground-level walls, floors and stairs. Builds reset at the start of each match.
- Campaign **Blackout Protocol** (4 missions), **Team Deathmatch**, **Night Siege** survival and online rooms for PvP and 10-wave co-op.
- Optional bodycam rendering with adjustable grain, blur, bloom, colour and stamp.
- **Fortnite × COD movement** — walk, sprint, **tactical sprint** (double-tap sprint or hold sprint while running forward: faster, wider FOV, lowered weapon, drains stamina), **slide** (crouch while sprinting; tactical sprint gives a faster, longer slide), **slide-jump** (jump during a slide to keep momentum), **mantle / hurdle** (jump or run into a low wall, edited half-wall, car, crate or ledge up to about 2.1 m and climb over it), crouch, lean, ADS and stamina.
- Squad orders, doors, breach tools, flashbangs, flashlight, night vision, heartbeat and injury.
- Ranks, unlocks, loadout, after-action review with footage frames, and an on-request benchmark that tunes quality toward 30 FPS.
- Touch controls, controller support with aim assist, and an input method setting. The in-game **Field Manual** covers Full Assault, vehicles and all controls.

### Camera & bodycam settings
- **Third-person camera** — **Settings → VIDEO** has sliders for camera distance (1.4–4.5, default 2.1), shoulder offset (0.2–1.0, default 0.55) and camera height (0.0–0.6, default 0.14). Aiming pulls the camera closer.
- **Bodycam filter** — **Settings → BODYCAM (OPTIONAL)** has the master **BODYCAM FILTER** toggle. When it is off, the game uses a clean vibrant grade with no grain, vignette, chromatic aberration, lens distortion, scanlines or lens dirt, and the bodycam stamp is hidden. When it is on, the bodycam controls and stamp work as before.
- **Quality presets** — each settings tab has its own presets. They change values for that tab only and keep your bodycam on/off choice.

### Mouse look & pointer capture
- On keyboard + mouse, the game captures the mouse when a match starts. If the pointer is not captured, click the game view. The first capture click only captures the mouse; it does not fire or aim.
- If the browser blocks pointer lock, mouse look still works without holding aim. Use pause (`Esc`) to release the mouse.
- In the Android app, a connected mouse uses Android native pointer capture, so the cursor locks in place and mouse look works without holding aim.
- With Input Method set to Automatic, using the mouse switches to keyboard + mouse controls.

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

### Building & harvesting controls (keyboard / mouse)
| Action | Input |
| --- | --- |
| Toggle build mode | `Q` (or press `F1`–`F4` to enter with that piece) |
| Select wall / floor / stairs / roof | `F1` / `F2` / `F3` / `F4` (press the selected piece key again to place) |
| Place piece (hold for turbo build) | Left mouse button |
| Change material (wood → brick → metal) | Right mouse button |
| Rotate piece | `R` |
| Edit aimed wall (3×3 tile editor) | `G` — left mouse selects/drags tiles, `G` confirms, right mouse or `R` resets, `Q` exits |
| Toggle pickaxe | `B` (left mouse swings; `1` / `2` select firearms) |

### Building & editing controls (controller, Builder Pro style)
| Action | Input |
| --- | --- |
| Toggle build mode | `B` / Circle |
| Edit aimed wall | Hold `B` / Circle while aiming at your wall |
| Select / place wall, floor, stairs, roof | `RT` wall · `RB` floor · `LT` stairs · `LB` roof (tap to select, tap again or hold to place and turbo-build) |
| Rotate piece / reset edit tiles | `R3` |
| Change material | D-pad Left |
| Select / drag edit tiles | `RT` |
| Confirm edit | `B` / Circle |
| Switch to pickaxe in build mode | `Y` / Triangle |
| Crouch / slide · melee | `R3` · `RB` |

On touch: **BUILD** toggles build mode and **PICK** toggles the pickaxe. While building, the piece bar shows **WALL**, **FLOOR**, **STAIRS**, **ROOF**, **ROT** and **EDIT**; **FIRE** becomes **PLACE** and **AIM** becomes **MAT**. In wall edit mode **FIRE** becomes **SELECT**, **ROT** becomes **RESET** and **EDIT** becomes **OK**. With the pickaxe, **FIRE** becomes **SWING**. The build panel shows material counts, the selected piece, placement validity and what the pickaxe is aimed at.

## Android notes
- Android 7.0+ with WebGL 3.0. Portrait and landscape both work.
- The Android app uses the same third-person camera, clean default look and optional bodycam filter as the web build.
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
