// Shared layout data for Calder City (world, modes, vehicles, chunks and HUD).
// The city is one square kilometre: the old precinct core sits in the middle, with
// eight square kilometres of streamed outer districts around it.
export const CITY_BOUNDS = { minX: -512, maxX: 512, minZ: -512, maxZ: 512 };
export const CHUNK_SIZE = 64;
export const CORE_HALF = 128;
export const CHUNK_VIEW_RADIUS = 2;
export const CHUNK_KEEP_RADIUS = 3;

// Ten capture zones used by Full Assault. A–F are the original core-city flags.
// G–J sit in open civic plazas in the outer city and have no surrounding buildings.
export const CAPTURE_POINTS = [
  { id: 'A', name: 'CRASH SITE', short: 'CRASH', x: 0, z: 50, r: 9 },
  { id: 'B', name: 'CONTAINER YARD', short: 'YARD', x: -59, z: 51, r: 9 },
  { id: 'C', name: 'CONSTRUCTION', short: 'SITE', x: 57, z: 51, r: 9 },
  { id: 'D', name: 'OLD TOWN', short: 'OLD TOWN', x: -59, z: -41, r: 8 },
  { id: 'E', name: 'TRAIN DEPOT', short: 'DEPOT', x: 58.5, z: -38.2, r: 8 },
  { id: 'F', name: 'NORTH SQUARE', short: 'SQUARE', x: 0, z: -51, r: 9 },
  { id: 'G', name: 'HARBOR POINT', short: 'HARBOR', x: -352, z: 288, r: 9, ix: 2, iz: 12 },
  { id: 'H', name: 'GRAND CENTRAL', short: 'CENTRAL', x: 352, z: 224, r: 9, ix: 13, iz: 11 },
  { id: 'I', name: 'IRONWORKS', short: 'IRONWORKS', x: -352, z: -288, r: 9, ix: 2, iz: 3 },
  { id: 'J', name: 'TECH PARK', short: 'TECH', x: 352, z: -224, r: 9, ix: 13, iz: 4 },
];

export const ASSAULT_BASES = {
  alpha: {
    name: 'ALPHA HQ', x: -25.0, z: 66.2, yaw: 0.25,
    anchors: [
      { x: -25.0, z: 66.2, yaw: 0.25 }, { x: -26.4, z: 63.4, yaw: 0.15 }, { x: -24.2, z: 68.3, yaw: 0.3 },
      { x: -11.4, z: 67.4, yaw: -0.15 }, { x: -7.6, z: 67.9, yaw: 0.1 }, { x: -3.2, z: 68.0, yaw: -0.1 },
      { x: 3.2, z: 67.8, yaw: 0.0 }, { x: 9.0, z: 68.2, yaw: 0.1 }, { x: 14.2, z: 67.8, yaw: -0.1 },
    ],
  },
  bravo: {
    name: 'BRAVO HQ', x: 0.0, z: -67.4, yaw: 0.0,
    anchors: [
      { x: 0.0, z: -67.4, yaw: 0.0 }, { x: -5.0, z: -66.8, yaw: 0.1 }, { x: 5.2, z: -67.0, yaw: -0.1 },
      { x: -8.4, z: -64.2, yaw: 0.2 }, { x: 8.6, z: -64.4, yaw: -0.2 }, { x: 1.6, z: -63.6, yaw: 0.0 },
      { x: -5.4, z: -62.6, yaw: 0.15 }, { x: 6.4, z: -62.4, yaw: -0.15 }, { x: 0.0, z: -61.8, yaw: 0.0 },
    ],
  },
};

// Road grid inside the core city. Outer districts continue the same grid on 64 m lines.
export const CITY_ROADS = {
  innerSouth: { x1: -128, x2: 128, z1: 23, z2: 32 },
  innerNorth: { x1: -128, x2: 128, z1: -32, z2: -23 },
  outerSouth: { x1: -128, x2: 128, z1: 70, z2: 79 },
  outerNorth: { x1: -128, x2: 128, z1: -79, z2: -70 },
  westAve: { x1: -37, x2: -28, z1: -128, z2: 128 },
  eastAve: { x1: 28, x2: 37, z1: -128, z2: 128 },
  outerWest: { x1: -90, x2: -81, z1: -128, z2: 128 },
  outerEast: { x1: 81, x2: 90, z1: -128, z2: 128 },
};

// Drivable vehicle starting positions. Keep spawns on roads/aprons with wide clearance.
export const VEHICLE_SPAWNS = [
  { type: 'humvee', x: -18.5, z: 67.2, yaw: 0 },
  { type: 'technical', x: 22.5, z: 66.5, yaw: 0 },
  { type: 'apc', x: -32.5, z: 60.0, yaw: 0 },
  { type: 'tank', x: 32.5, z: 58.0, yaw: 0 },
  { type: 'humvee', x: 0.0, z: 27.6, yaw: -Math.PI / 2 },
  { type: 'technical', x: -59.0, z: 27.6, yaw: -Math.PI / 2 },
  { type: 'apc', x: 59.0, z: -27.6, yaw: Math.PI / 2 },
  // Outer city patrols parked on the ring roads.
  { type: 'humvee', x: -192, z: -96, yaw: Math.PI },
  { type: 'technical', x: 192, z: 96, yaw: 0 },
  { type: 'apc', x: -96, z: 192, yaw: -Math.PI / 2 },
  { type: 'technical', x: 96, z: -192, yaw: Math.PI / 2 },
  { type: 'tank', x: -192, z: 160, yaw: 0 },
  // Far districts: one patrol near each outer plaza.
  { type: 'humvee', x: -320, z: 224, yaw: 0 },
  { type: 'technical', x: 320, z: -224, yaw: 0 },
  { type: 'apc', x: -224, z: 320, yaw: Math.PI / 2 },
  { type: 'technical', x: 224, z: -320, yaw: -Math.PI / 2 },
];

// Full Assault motor pools: Alpha in the south, Bravo on the outer north road behind its HQ,
// plus contested vehicles on the inner ring and outer districts.
export const ASSAULT_VEHICLE_SPAWNS = [
  { type: 'humvee', x: -18.5, z: 67.2, yaw: 0, team: 'alpha' },
  { type: 'technical', x: 22.5, z: 66.5, yaw: 0, team: 'alpha' },
  { type: 'apc', x: -32.5, z: 60.0, yaw: 0, team: 'alpha' },
  { type: 'tank', x: 32.5, z: 58.0, yaw: 0, team: 'alpha' },
  { type: 'humvee', x: 7.0, z: -74.4, yaw: Math.PI, team: 'bravo' },
  { type: 'technical', x: -7.0, z: -74.4, yaw: Math.PI, team: 'bravo' },
  { type: 'apc', x: -25.0, z: -74.4, yaw: Math.PI / 2, team: 'bravo' },
  { type: 'tank', x: 25.0, z: -74.4, yaw: -Math.PI / 2, team: 'bravo' },
  { type: 'humvee', x: 0.0, z: 27.6, yaw: -Math.PI / 2, team: 'neutral' },
  { type: 'technical', x: -59.0, z: 27.6, yaw: -Math.PI / 2, team: 'neutral' },
  { type: 'apc', x: 59.0, z: -27.6, yaw: Math.PI / 2, team: 'neutral' },
  // Outer ring patrols give both teams a way to flank through the new districts.
  { type: 'humvee', x: -192, z: -96, yaw: Math.PI, team: 'neutral' },
  { type: 'technical', x: 192, z: 96, yaw: 0, team: 'neutral' },
  { type: 'apc', x: -96, z: 192, yaw: -Math.PI / 2, team: 'neutral' },
  { type: 'humvee', x: -320, z: 224, yaw: 0, team: 'neutral' },
  { type: 'technical', x: 320, z: -224, yaw: 0, team: 'neutral' },
  { type: 'apc', x: -224, z: 320, yaw: Math.PI / 2, team: 'neutral' },
  { type: 'technical', x: 224, z: -320, yaw: -Math.PI / 2, team: 'neutral' },
];

// Extra pickup spots in the outer city. Each sits on a chunk-corner sidewalk, clear of buildings.
// [chunk column, chunk row, type] with the chunk grid starting at (-512, -512).
export const OUTER_PICKUP_CELLS = [
  [2, 12, 'med'], [13, 11, 'ammo'], [2, 3, 'ammo'], [13, 4, 'med'],
  [1, 1, 'ammo'], [14, 1, 'med'], [14, 14, 'ammo'], [1, 14, 'med'],
  [4, 1, 'ammo'], [11, 14, 'ammo'], [14, 5, 'med'], [1, 10, 'med'],
];
export const OUTER_PICKUPS = OUTER_PICKUP_CELLS.map(([ix, iz, type]) => ({
  x: -512 + ix * 64 + 5.8, z: -512 + iz * 64 + 5.8, type,
}));
