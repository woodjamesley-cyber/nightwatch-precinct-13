// NIGHTWATCH: PRECINCT 13 - master game data and defaults

export const GAME = {
  title: 'NIGHTWATCH',
  subtitle: 'PRECINCT 13',
  version: '1.0.0',
  storageSettings: 'nw13_settings_v1',
  storageProfile: 'nw13_profile_v1',
  storageFootage: 'nw13_footage_v1',
};

export const DIFFICULTY = {
  recruit: {
    id: 'recruit', name: 'RECRUIT', desc: 'Very forgiving. Slow, inaccurate suspects. Recommended for new officers.',
    botDamage: 0.48, botAccuracy: 0.26, botReaction: 0.95, botHealth: 0.88, xpMult: 0.8, enemyHpMult: 0.72,
  },
  veteran: {
    id: 'veteran', name: 'VETERAN', desc: 'A fair fight. Suspects miss often and give you time to react.',
    botDamage: 0.66, botAccuracy: 0.40, botReaction: 0.72, botHealth: 1.0, xpMult: 1.0, enemyHpMult: 0.84,
  },
  nightmare: {
    id: 'nightmare', name: 'NIGHTMARE', desc: 'Hard mode. Faster, more accurate suspects and scarce mercy.',
    botDamage: 0.92, botAccuracy: 0.56, botReaction: 0.46, botHealth: 1.1, xpMult: 1.35, enemyHpMult: 1.0,
  },
};

// ---------------------------------------------------------------------------
// WEAPONS
// ---------------------------------------------------------------------------
export const WEAPONS = {
  carbine: {
    id: 'carbine', name: 'MK-9 CARBINE', short: 'MK-9', cls: 'ASSAULT RIFLE', unlockRank: 1,
    desc: 'Trusted patrol carbine. Balanced recoil, steady at every range.',
    damage: 27, headMult: 2.0, rpm: 720, auto: true, pellets: 1, mag: 30, reserve: 180, reload: 2.1,
    spreadHip: 1.65, spreadAds: 0.24, spreadMove: 0.55, recoilV: 0.64, recoilH: 0.2, recoilRecover: 5.2,
    adsFov: 55, adsTime: 0.19, adsMove: 0.62, range: 90, falloffStart: 26, falloffEnd: 62, minDmg: 0.62,
    moveMult: 0.98, flash: 1.0, shake: 0.7, sound: 'rifle', tracer: 0xffd48a, sight: 'holo',
    stats: { damage: 64, fireRate: 76, accuracy: 78, range: 76, mobility: 72 },
  },
  smg: {
    id: 'smg', name: 'V-7 VIPER SMG', short: 'V-7', cls: 'SUBMACHINE GUN', unlockRank: 2,
    desc: 'Fast and agile. Shreds rooms, loses bite past the courtyard.',
    damage: 20, headMult: 1.75, rpm: 900, auto: true, pellets: 1, mag: 32, reserve: 192, reload: 1.85,
    spreadHip: 1.35, spreadAds: 0.32, spreadMove: 0.4, recoilV: 0.43, recoilH: 0.26, recoilRecover: 5.8,
    adsFov: 62, adsTime: 0.15, adsMove: 0.72, range: 55, falloffStart: 15, falloffEnd: 38, minDmg: 0.45,
    moveMult: 1.04, flash: 0.8, shake: 0.5, sound: 'smg', tracer: 0xffe0a8, sight: 'holo',
    stats: { damage: 44, fireRate: 94, accuracy: 62, range: 42, mobility: 94 },
  },
  shotgun: {
    id: 'shotgun', name: 'BREACHER-12', short: 'BR-12', cls: 'TACTICAL SHOTGUN', unlockRank: 3,
    desc: 'Pump-action door opener. Devastating in hallways, useless at distance.',
    damage: 14, headMult: 1.35, rpm: 78, auto: false, pellets: 9, mag: 6, reserve: 42, reload: 2.9,
    spreadHip: 4.2, spreadAds: 3.1, spreadMove: 0.5, recoilV: 2.7, recoilH: 0.7, recoilRecover: 3.6,
    adsFov: 64, adsTime: 0.22, adsMove: 0.58, range: 34, falloffStart: 6, falloffEnd: 19, minDmg: 0.22,
    moveMult: 0.93, flash: 1.5, shake: 1.5, sound: 'shotgun', tracer: 0xffc77a, sight: 'ghost',
    stats: { damage: 93, fireRate: 22, accuracy: 38, range: 28, mobility: 60 },
  },
  dmr: {
    id: 'dmr', name: 'RANGER .308', short: 'RANGER', cls: 'MARKSMAN RIFLE', unlockRank: 4,
    desc: 'Semi-auto precision rifle. One shot, one answer.',
    damage: 64, headMult: 2.35, rpm: 230, auto: false, pellets: 1, mag: 10, reserve: 60, reload: 2.45,
    spreadHip: 1.9, spreadAds: 0.04, spreadMove: 0.8, recoilV: 1.7, recoilH: 0.32, recoilRecover: 4.2,
    adsFov: 38, adsTime: 0.27, adsMove: 0.5, range: 140, falloffStart: 55, falloffEnd: 110, minDmg: 0.75,
    moveMult: 0.92, flash: 1.2, shake: 1.1, sound: 'dmr', tracer: 0xffe7bd, sight: 'scope',
    stats: { damage: 88, fireRate: 30, accuracy: 94, range: 98, mobility: 56 },
  },
  pistol: {
    id: 'pistol', name: 'P-9 SIDEARM', short: 'P-9', cls: 'SERVICE PISTOL', unlockRank: 1,
    desc: 'Backup sidearm. Always there when the magazine runs dry.',
    damage: 25, headMult: 2.2, rpm: 360, auto: false, pellets: 1, mag: 15, reserve: 90, reload: 1.55,
    spreadHip: 1.5, spreadAds: 0.28, spreadMove: 0.45, recoilV: 0.85, recoilH: 0.22, recoilRecover: 6.2,
    adsFov: 68, adsTime: 0.13, adsMove: 0.82, range: 60, falloffStart: 14, falloffEnd: 34, minDmg: 0.5,
    moveMult: 1.05, flash: 0.7, shake: 0.4, sound: 'pistol', tracer: 0xffd48a, sight: 'iron',
    stats: { damage: 50, fireRate: 42, accuracy: 66, range: 46, mobility: 98 },
  },
};
export const PRIMARY_IDS = ['carbine', 'smg', 'shotgun', 'dmr'];

// ---------------------------------------------------------------------------
// RANKS & LOADOUT
// ---------------------------------------------------------------------------
export const RANKS = [
  { rank: 1, name: 'PROBATIONARY', xp: 0 },
  { rank: 2, name: 'OFFICER', xp: 500 },
  { rank: 3, name: 'DEPUTY', xp: 1300 },
  { rank: 4, name: 'SERGEANT', xp: 2600 },
  { rank: 5, name: 'LIEUTENANT', xp: 4500 },
  { rank: 6, name: 'CAPTAIN', xp: 7000 },
  { rank: 7, name: 'INSPECTOR', xp: 10000 },
  { rank: 8, name: 'WATCH COMMANDER', xp: 14000 },
];

export const GEAR = {
  vest: {
    id: 'vest', name: 'BALLISTIC VEST', options: [
      { id: 'light', name: 'PATROL VEST', unlockRank: 1, armor: 0, desc: 'Standard issue. No penalty.' },
      { id: 'heavy', name: 'HEAVY PLATE CARRIER', unlockRank: 3, armor: 50, desc: '+50 armor. Slightly slower movement.' },
    ],
  },
  medkit: { id: 'medkit', name: 'AUTO-INJECTOR', unlockRank: 2, desc: 'Once per life, restores 55 health when critical.' },
  extraFlash: { id: 'extraFlash', name: 'EXTRA FLASHBANG', unlockRank: 4, desc: 'Carry one extra flashbang (3 total).' },
};

export function getRank(xp) {
  let current = RANKS[0];
  let next = null;
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].xp) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  const span = next ? next.xp - current.xp : 1;
  const into = next ? xp - current.xp : 1;
  return {
    ...current,
    next,
    progress: next ? Math.min(1, into / span) : 1,
    intoNext: next ? into : 0,
    needed: next ? next.xp - current.xp : 0,
  };
}

// ---------------------------------------------------------------------------
// CAMPAIGN - "BLACKOUT PROTOCOL"
// Spawn coordinates are soft hints; the game snaps them to free space.
// ---------------------------------------------------------------------------
const ZONE = {
  lobby: { x1: -6.8, x2: 6.8, z1: 1.2, z2: 9.8, label: 'LOBBY' },
  bullpen: { x1: -18.8, x2: -7.2, z1: 1.2, z2: 9.8, label: 'BULLPEN' },
  corridorMid: { x1: -3.0, x2: 3.0, z1: -1.9, z2: 0.9, label: 'CENTRAL CORRIDOR' },
  corridor: { x1: -18.8, x2: 18.8, z1: -1.9, z2: 0.9, label: 'CENTRAL CORRIDOR' },
  holding: { x1: -18.8, x2: -9.2, z1: -11.8, z2: -2.2, label: 'HOLDING BLOCK' },
  morgue: { x1: -8.8, x2: 0.8, z1: -11.8, z2: -2.2, label: 'MORGUE' },
  armory: { x1: 1.2, x2: 9.8, z1: -11.8, z2: -2.2, label: 'ARMORY' },
  archive: { x1: 10.2, x2: 18.8, z1: -11.8, z2: -2.2, label: 'ARCHIVE' },
  plaza: { x1: -27, x2: 27, z1: 10.5, z2: 22.5, label: 'FRONT PLAZA' },
  plazaExtract: { x1: -19.5, x2: -7.0, z1: 13.0, z2: 21.5, label: 'EXTRACTION' },
  rear: { x1: -27, x2: 27, z1: -22.5, z2: -12.5, label: 'REAR ALLEY' },
  westAlley: { x1: -27.5, x2: -19.5, z1: -12.5, z2: 10.5, label: 'WEST ALLEY' },
  eastAlley: { x1: 19.5, x2: 27.5, z1: -12.5, z2: 10.5, label: 'EAST ALLEY' },
};

export const CAMPAIGN = [
  {
    id: 'm1', code: '01', name: 'SILENT ARRIVAL', time: '14:13', location: 'FRONT PLAZA → LOBBY → BULLPEN',
    tagline: 'Nobody answered the radio. The precinct has gone silent.',
    brief: 'At 14:13 the 13th Precinct went off the air mid-transmission. The last words from dispatch were not a call for help. They were a warning: "They are already inside." SRT Team 7 is wheels-down at the plaza. Restore the security network and open the building.',
    intel: ['Hostiles wear red chem-lights.', 'The security panel is in the west bullpen.', 'Keep your squad close. Use X to give orders.'],
    rewardXp: 900, allies: 2, start: { x: -17.0, z: 19.2, yaw: 0.52 },
    steps: [
      {
        type: 'clear', label: 'Neutralize the plaza lookouts',
        alert: 'Three armed suspects are holding the plaza.',
        spawns: [
          { x: -5.0, z: 12.4, yaw: 1.6 }, { x: 5.5, z: 15.2, yaw: -1.2 }, { x: 11.2, z: 12.6, yaw: -1.9 },
        ],
      },
      {
        type: 'reach', label: 'Enter the precinct lobby', zone: ZONE.lobby,
        alert: 'Move inside. Watch the doorways.',
      },
      {
        type: 'clear', label: 'Clear the lobby and bullpen',
        alert: 'Multiple suspects. Lobby and bullpen.',
        spawns: [
          { x: 2.2, z: 7.6, yaw: 2.0 }, { x: -3.2, z: 4.4, yaw: 2.2 }, { x: -9.8, z: 4.6, yaw: 1.4 },
          { x: -15.2, z: 5.0, yaw: 1.2 }, { x: -12.2, z: 8.6, yaw: 0.8 },
        ],
      },
      {
        type: 'interact', label: 'Restore the security network', pos: { x: -18.05, z: 2.7 }, hold: 2.8,
        marker: { x: -18.1, y: 1.5, z: 2.7 }, alert: 'Security panel. West wall of the bullpen.',
        spawns: [
          { x: -12.5, z: 1.8, yaw: 1.5 }, { x: -10.0, z: 7.2, yaw: 1.3 }, { x: -4.2, z: 0.2, yaw: 1.7 },
        ],
        radio: { who: 'DISPATCH', text: 'Security grid is still red. I need that panel.' },
      },
      {
        type: 'clear', label: 'Eliminate the remaining hostiles', alert: 'They know you are here.',
        radio: { who: 'SGT. VOSS', text: 'They are pushing the bullpen. Hold your angles.' },
      },
    ],
  },
  {
    id: 'm2', code: '02', name: 'THE CELL BLOCK', time: '14:41', location: 'LOBBY → CENTRAL CORRIDOR → HOLDING → MORGUE',
    tagline: 'The cells were opened from the inside.',
    brief: 'The security network is back, but the holding block has gone silent. The evidence recorder from today\'s raid is still in the morgue. Command needs it, and they need to know what the inmates became when the precinct went off the air.',
    intel: ['The holding block has no power. Night vision with N is optional.', 'Flashbangs work well through cell doors.', 'Recover the recorder from the morgue.'],
    rewardXp: 1200, allies: 2, start: { x: 0.0, z: 7.0, yaw: 0.0 }, startZone: 'lobby',
    steps: [
      { type: 'reach', label: 'Move to the central corridor', zone: ZONE.corridorMid, alert: 'Head north through the lobby arch.' },
      {
        type: 'clear', label: 'Clear the holding block',
        alert: 'Suspects in the corridor and holding cells.',
        spawns: [
          { x: -5.5, z: -0.4, yaw: 1.7 }, { x: -11.0, z: -0.5, yaw: 1.6 },
          { x: -14.2, z: -4.4, yaw: 1.6 }, { x: -12.2, z: -6.8, yaw: 1.2 },
          { x: -16.8, z: -6.3, yaw: 1.0 }, { x: -13.8, z: -10.4, yaw: 0.4 },
        ],
      },
      {
        type: 'interact', label: 'Recover the evidence recorder', pos: { x: -1.3, z: -7.45 }, hold: 3.2,
        marker: { x: -1.3, y: 1.15, z: -7.4 }, alert: 'The recorder is on the morgue table.',
        spawns: [
          { x: -4.0, z: -3.4, yaw: 0.2 }, { x: -8.0, z: -6.2, yaw: 1.3 }, { x: -3.8, z: -10.2, yaw: 0.0 },
        ],
        radio: { who: 'OFR. KANE', text: 'Morgue is cold. Something moved behind the drawers.' },
      },
      { type: 'reach', label: 'Fall back to the lobby', zone: ZONE.lobby, alert: 'Recorder secured. Pull back to the lobby.',
        spawns: [{ x: 2.0, z: -0.4, yaw: 1.6 }, { x: -12.5, z: -0.5, yaw: 1.6 }] },
    ],
  },
  {
    id: 'm3', code: '03', name: 'DEAD AIR', time: '15:07', location: 'CORRIDOR → ARCHIVE → SERVER RELAY',
    tagline: 'The recorder is playing something that should not exist.',
    brief: 'The recorder holds eleven minutes of audio from inside the holding block. Most of it is static. One voice repeats the same coordinates, over and over: the archive server room. The precinct radio relay is dead. Bring it back online and hold the room while it boots.',
    intel: ['Defend the relay while it boots for 40 seconds.', 'Enemies come from the corridor and rear alley.', 'Reload before the next wave. Use your squad.'],
    rewardXp: 1500, allies: 2, start: { x: -2.0, z: 0.0, yaw: -1.57 }, startZone: 'corridor',
    steps: [
      { type: 'reach', label: 'Push into the archive', zone: ZONE.archive, alert: 'Archive is east along the corridor.',
        spawns: [{ x: 8.2, z: -0.4, yaw: 1.6 }, { x: 12.8, z: 0.0, yaw: 1.7 }] },
      {
        type: 'interact', label: 'Connect the portable relay', pos: { x: 16.0, z: -9.9 }, hold: 2.6,
        marker: { x: 16.2, y: 1.1, z: -10.0 }, alert: 'Relay console. East side of the archive.',
        spawns: [{ x: 13.8, z: -5.2, yaw: 1.4 }, { x: 17.0, z: -5.6, yaw: 1.4 }, { x: 12.2, z: -9.8, yaw: 1.4 }],
      },
      {
        type: 'survive', label: 'Defend the relay while it boots', duration: 40, interval: 12.5,
        waveSize: 2, alert: 'Hold the archive. They are coming through both doors.',
        zones: [{ x1: 10.2, x2: 18.8, z1: -11.8, z2: -2.2 }],
        spawnPool: [
          { x: 14.8, z: -0.6, yaw: 0.0 }, { x: 14.8, z: -13.2, yaw: 3.14 }, { x: 10.8, z: -0.6, yaw: 0.0 },
          { x: 16.0, z: -13.4, yaw: 3.14 }, { x: 8.0, z: -7.2, yaw: -1.57 }, { x: 7.0, z: -8.8, yaw: -1.57 },
        ],
        radio: { who: 'DISPATCH', text: 'Relay is syncing. Forty seconds. Do not lose that room.' },
      },
      { type: 'reach', label: 'Regroup in the lobby', zone: ZONE.lobby, alert: 'Relay is live. Fall back to the lobby.' },
    ],
  },
  {
    id: 'm4', code: '04', name: 'THE WARDEN', time: '15:26', location: 'LOBBY → CORRIDOR → ARMORY → EXTRACTION',
    tagline: 'The voice on the tape has a face now.',
    brief: 'The relay came online for six seconds before a new voice cut the channel. It called itself the Warden. It is waiting in the armory with what is left of its guard. End this before it calls in reinforcements.',
    intel: ['The Warden wears heavy armor. Aim for the head.', 'Flashbangs stun him and his guard.', 'Reach the SWAT van in the front plaza to extract.'],
    rewardXp: 2200, allies: 2, start: { x: 0.0, z: 5.8, yaw: 0.0 }, startZone: 'lobby',
    steps: [
      { type: 'reach', label: 'Enter the armory', zone: ZONE.armory, alert: 'Armory. North wing, east of the morgue.',
        spawns: [{ x: 7.8, z: -0.6, yaw: 1.6 }, { x: 8.6, z: -5.4, yaw: 1.6 }] },
      {
        type: 'clear', label: 'Eliminate The Warden and his guard', alert: 'THE WARDEN: "You should have stayed outside."',
        spawns: [
          { x: 5.6, z: -7.6, yaw: 0.0, boss: true, name: 'THE WARDEN' },
          { x: 3.4, z: -6.0, yaw: -0.6 }, { x: 7.8, z: -6.2, yaw: 0.6 }, { x: 5.6, z: -10.3, yaw: 0.0 },
        ],
        radio: { who: 'THE WARDEN', text: 'The doors are locked from the inside now.' },
      },
      { type: 'reach', label: 'Extract at the SWAT van', zone: ZONE.plazaExtract, alert: 'The Warden is down. Get out. NOW.',
        spawns: [{ x: -5.2, z: -0.4, yaw: 1.6 }, { x: -10.2, z: -5.4, yaw: 1.7 }],
        radio: { who: 'SGT. VOSS', text: 'Van is hot! Move, move, move!' } },
    ],
  },
];
export const MISSION_ZONES = ZONE;

// ---------------------------------------------------------------------------
// RECOMMENDED QUALITY PROFILES (applied as editable values, not locked presets)
// ---------------------------------------------------------------------------
export const QUALITY_PROFILES = {
  minimal: {
    label: 'MINIMAL',
    video: { resolutionScale: 0.55, shadows: 'off', lighting: 'low', detail: 'low', particles: 0.25, anisotropy: 1, bloom: 0.2, showFps: false },
    bodycam: { filmGrain: 0.28, lensDistortion: 0.25, chromatic: 0.15, motionBlur: 0.15, bloom: 0.2, lensDirt: 0.18, scanlines: 0.15 },
  },
  low: {
    label: 'LOW',
    video: { resolutionScale: 0.7, shadows: 'low', lighting: 'low', detail: 'medium', particles: 0.45, anisotropy: 2, bloom: 0.28, showFps: false },
    bodycam: { filmGrain: 0.36, lensDistortion: 0.3, chromatic: 0.25, motionBlur: 0.22, bloom: 0.28, lensDirt: 0.26, scanlines: 0.2 },
  },
  balanced: {
    label: 'BALANCED',
    video: { resolutionScale: 0.85, shadows: 'low', lighting: 'medium', detail: 'medium', particles: 0.7, anisotropy: 4, bloom: 0.38, showFps: false },
    bodycam: { filmGrain: 0.44, lensDistortion: 0.35, chromatic: 0.34, motionBlur: 0.32, bloom: 0.38, lensDirt: 0.34, scanlines: 0.25 },
  },
  high: {
    label: 'HIGH',
    video: { resolutionScale: 1.0, shadows: 'high', lighting: 'high', detail: 'high', particles: 1.0, anisotropy: 8, bloom: 0.46, showFps: false },
    bodycam: { filmGrain: 0.5, lensDistortion: 0.4, chromatic: 0.4, motionBlur: 0.4, bloom: 0.46, lensDirt: 0.4, scanlines: 0.28 },
  },
};

// ---------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------
export const DEFAULT_BINDINGS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
  jump: 'Space', sprint: 'ShiftLeft', crouch: 'KeyC', reload: 'KeyR',
  interact: 'KeyF', flashbang: 'KeyG', flashlight: 'KeyT', nightVision: 'KeyN',
  command: 'KeyX', leanLeft: 'KeyZ', leanRight: 'KeyE', melee: 'KeyV',
  medkit: 'KeyH', weapon1: 'Digit1', weapon2: 'Digit2', swapWeapon: 'Backquote', scoreboard: 'Tab', pause: 'Escape',
  // Fortnite-style PC building controls (F1-F4 pieces, LMB place, RMB material, R rotate, G edit, Q mode).
  buildMode: 'KeyQ', buildWall: 'F1', buildFloor: 'F2', buildStairs: 'F3', buildRoof: 'F4',
  buildRotate: 'KeyR', buildEdit: 'KeyG', harvest: 'KeyB',
};

export const BINDING_LABELS = {
  forward: 'Move forward', back: 'Move back', left: 'Strafe left', right: 'Strafe right',
  jump: 'Jump / stand', sprint: 'Sprint', crouch: 'Crouch / slide', reload: 'Reload',
  interact: 'Interact / breach', flashbang: 'Throw flashbang', flashlight: 'Weapon light',
  nightVision: 'Night vision', command: 'Squad order', leanLeft: 'Lean left', leanRight: 'Lean right',
  melee: 'Melee strike', medkit: 'Use medkit', weapon1: 'Primary weapon', weapon2: 'Sidearm', swapWeapon: 'Swap weapon',
  scoreboard: 'Scoreboard', pause: 'Pause',
  buildMode: 'Toggle build mode', buildWall: 'Build wall', buildFloor: 'Build floor',
  buildStairs: 'Build stairs', buildRoof: 'Build roof', buildRotate: 'Rotate piece / reset edit',
  buildEdit: 'Edit wall / confirm edit', harvest: 'Toggle harvesting tool',
};

// Controller bindings use standard Gamepad API button indexes.
// Fortnite Builder Pro-style building: B/Circle build mode, RT wall, RB floor, LT stairs, LB roof,
// R3 rotate/reset, D-pad Left material, hold B/Circle to edit.
export const DEFAULT_PAD_BINDINGS = {
  jump: 0, buildMode: 1, reload: 2, interact: 3, flashbang: 4, melee: 5,
  ads: 6, fire: 7, scoreboard: 8, pause: 9, sprint: 10, crouch: 11,
  flashlight: 12, nightVision: 13, swapWeapon: 14, medkit: 15,
  buildWall: 7, buildFloor: 5, buildStairs: 6, buildRoof: 4, buildRotate: 11, buildMaterial: 14,
  command: -1,
};

export const PAD_BINDING_LABELS = {
  fire: 'Fire / place piece', ads: 'Aim down sights', jump: 'Jump / stand', crouch: 'Crouch / slide',
  reload: 'Reload', interact: 'Interact / pickaxe in build', sprint: 'Sprint', melee: 'Melee strike',
  flashbang: 'Throw flashbang', command: 'Squad order', flashlight: 'Weapon light',
  nightVision: 'Night vision', swapWeapon: 'Swap weapon', medkit: 'Use medkit',
  scoreboard: 'Scoreboard', pause: 'Pause / back',
  buildMode: 'Build mode / hold to edit', buildWall: 'Build wall (build mode)', buildFloor: 'Build floor (build mode)',
  buildStairs: 'Build stairs (build mode)', buildRoof: 'Build roof (build mode)',
  buildRotate: 'Rotate piece / reset edit', buildMaterial: 'Change material (build mode)',
};

export const PAD_BUTTON_NAMES = {
  0: 'A / CROSS', 1: 'B / CIRCLE', 2: 'X / SQUARE', 3: 'Y / TRIANGLE',
  4: 'LB / L1', 5: 'RB / R1', 6: 'LT / L2', 7: 'RT / R2',
  8: 'BACK / SHARE', 9: 'START / OPTIONS', 10: 'L3 STICK', 11: 'R3 STICK',
  12: 'D-PAD UP', 13: 'D-PAD DOWN', 14: 'D-PAD LEFT', 15: 'D-PAD RIGHT',
  16: 'GUIDE / HOME',
};

export function padButtonName(index) {
  if (index === null || index === undefined || index < 0) return 'UNBOUND';
  return PAD_BUTTON_NAMES[index] || `BUTTON ${Number(index) + 1}`;
}

export function padButtonShortName(index) {
  if (index === null || index === undefined || index < 0) return '—';
  const names = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'BACK', 9: 'START', 10: 'L3', 11: 'R3', 12: 'D-UP', 13: 'D-DOWN', 14: 'D-LEFT', 15: 'D-RIGHT', 16: 'GUIDE' };
  return names[index] || `BTN ${Number(index) + 1}`;
}

export const DEFAULT_SETTINGS = {
  settingsVersion: 2,
  video: {
    preset: 'high', resolutionScale: 1.0, shadows: 'high', lighting: 'high', detail: 'high', particles: 1.0,
    anisotropy: 8, brightness: 1.0, fov: 82, fpsLimit: 0, showFps: false,
    cameraDistance: 2.1, cameraShoulder: 0.55, cameraHeight: 0.14,
    benchmarkTarget: 30, autoTune: false, autoTuneTarget: 30,
  },
  bodycam: {
    preset: 'balanced',
    enabled: false,
    overlayOpacity: 0.92, filmGrain: 0.34, lensDistortion: 0.36, chromatic: 0.36, motionBlur: 0.36,
    vignette: 0.4, scanlines: 0.22, bloom: 0.42, lensDirt: 0.28, sway: 0.8, cameraBob: 0.85,
    breathing: 0.8, colorGrade: 'night', timestamp: true, recBlink: true, showTimecode: true, battery: true,
  },
  controls: {
    inputMode: 'auto', mouseSensitivity: 0.0022, adsSensitivity: 0.65, invertY: false,
    controllerSensitivity: 2.2, touchSensitivity: 3.2, deadzone: 0.16, aimAssist: 0.85, aimSlowdown: 0.65,
    autoSprint: true, crouchMode: 'toggle', vibration: true, touchSize: 1.0, leftHanded: false,
    aimButtonMode: 'hold', bindings: { ...DEFAULT_BINDINGS }, padBindings: { ...DEFAULT_PAD_BINDINGS },
  },
  audio: { master: 0.85, sfx: 0.9, ambience: 0.72, radio: 0.85, heartbeat: 0.8, voice: 0.75, muteOnBlur: true },
  gameplay: {
    difficulty: 'veteran', subtitles: true, hints: true, horrorIntensity: 'full', gore: true,
    killFeed: true, damageNumbers: true, teammateMarkers: true, crosshair: 'dynamic',
    showHitMarkers: true, goreToggle: true,
  },
};

function mergeDeep(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  if (!extra || typeof extra !== 'object') return out;
  for (const k of Object.keys(extra)) {
    const bv = base ? base[k] : undefined;
    const ev = extra[k];
    if (ev && typeof ev === 'object' && !Array.isArray(ev) && bv && typeof bv === 'object' && !Array.isArray(bv)) {
      out[k] = mergeDeep(bv, ev);
    } else if (ev !== undefined) {
      out[k] = ev;
    }
  }
  return out;
}
export function mergeSettings(base, extra) { return mergeDeep(base, extra); }

export function clampSettingValue(path, value) {
  const RANGES = {
    'video.resolutionScale': [0.4, 1.0], 'video.particles': [0, 1.5], 'video.brightness': [0.6, 1.6],
    'video.fov': [60, 105], 'video.benchmarkTarget': [30, 120], 'video.autoTuneTarget': [30, 60],
    'video.cameraDistance': [1.4, 4.5], 'video.cameraShoulder': [0.2, 1.0], 'video.cameraHeight': [0.0, 0.6],
    'bodycam.overlayOpacity': [0.25, 1], 'bodycam.filmGrain': [0, 1], 'bodycam.lensDistortion': [0, 1],
    'bodycam.chromatic': [0, 1], 'bodycam.motionBlur': [0, 1], 'bodycam.vignette': [0, 1],
    'bodycam.scanlines': [0, 1], 'bodycam.bloom': [0, 1], 'bodycam.lensDirt': [0, 1],
    'bodycam.sway': [0, 1.5], 'bodycam.cameraBob': [0, 1.5], 'bodycam.breathing': [0, 1.5],
    'controls.mouseSensitivity': [0.0005, 0.006], 'controls.adsSensitivity': [0.2, 1.2],
    'controls.controllerSensitivity': [0.6, 6], 'controls.touchSensitivity': [0.8, 8],
    'controls.deadzone': [0, 0.4], 'controls.aimAssist': [0, 1], 'controls.aimSlowdown': [0, 1],
    'controls.touchSize': [0.75, 1.35],
    'audio.master': [0, 1], 'audio.sfx': [0, 1], 'audio.ambience': [0, 1], 'audio.radio': [0, 1],
    'audio.heartbeat': [0, 1], 'audio.voice': [0, 1],
  };
  if (RANGES[path]) {
    value = Number(value);
    if (!Number.isFinite(value)) return RANGES[path][0];
    return Math.max(RANGES[path][0], Math.min(RANGES[path][1], value));
  }
  return value;
}

export function applyQualityProfile(settings, profileName) {
  const profile = QUALITY_PROFILES[profileName] || QUALITY_PROFILES.balanced;
  const enabled = settings?.bodycam?.enabled === true;
  const next = mergeDeep(settings, { video: profile.video, bodycam: profile.bodycam });
  next.video.preset = profileName;
  next.bodycam.enabled = enabled;
  return next;
}

// Choose a safe first-run profile for touch-first devices. Nothing is locked.
export function isTouchFirstDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const touch = (navigator.maxTouchPoints || 0) > 0;
  if (coarse && touch) return true;
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
}

export function defaultSettingsForDevice() {
  const s = mergeSettings(DEFAULT_SETTINGS, {});
  if (isTouchFirstDevice()) {
    return mergeSettings(s, {
      video: { resolutionScale: 0.75, shadows: 'low', lighting: 'medium', detail: 'medium', particles: 0.45, anisotropy: 2, preset: 'custom' },
      controls: { inputMode: 'auto', aimAssist: 0.88, aimSlowdown: 0.72, touchSize: 1.0 },
    });
  }
  return s;
}

export function defaultProfile() {
  return {
    xp: 0,
    stats: { kills: 0, headshots: 0, matches: 0, wins: 0, deaths: 0, shots: 0, hits: 0, playSeconds: 0, bestTdmKills: 0, siegeBestWave: 0 },
    missions: {},
    loadout: { primary: 'carbine', vest: 'light', medkit: false, extraFlash: false },
    callsign: 'NIGHTWATCH 1-1',
    tutorialDone: false,
  };
}

export const TICKER_LINES = [
  'DISPATCH: All units, precinct 13 is off the air. Repeat, precinct 13 is off the air.',
  '14:13 — Last transmission from SGT. MORROW: "They are already inside."',
  'WEATHER: Clear skies. Good visibility. Security grid unstable in sector 13.',
  'ADVISORY: Do not approach subjects displaying red chem-lights.',
  'CHANNEL 7: Eleven seconds of recovered audio. No transcript available.',
  'CITY DESK: Third comms outage this week within four blocks of the 13th.',
];

export const ONLINE_MAX_PLAYERS = 8;
export const ONLINE_COOP_MAX = 4;
