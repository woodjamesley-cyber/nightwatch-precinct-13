// Shared layout data for the Calder City expansion (world, modes, vehicles and HUD).
export const CITY_BOUNDS = { minX: -104, maxX: 104, minZ: -86, maxZ: 86 };

// Six capture zones used by Full Assault. Each is a clear courtyard/plaza.
export const CAPTURE_POINTS = [
  { id: 'A', name: 'CRASH SITE', short: 'CRASH', x: 0, z: 50, r: 9 },
  { id: 'B', name: 'CONTAINER YARD', short: 'YARD', x: -59, z: 51, r: 9 },
  { id: 'C', name: 'CONSTRUCTION', short: 'SITE', x: 57, z: 51, r: 9 },
  { id: 'D', name: 'OLD TOWN', short: 'OLD TOWN', x: -59, z: -41, r: 8 },
  { id: 'E', name: 'TRAIN DEPOT', short: 'DEPOT', x: 58.5, z: -38.2, r: 8 },
  { id: 'F', name: 'NORTH SQUARE', short: 'SQUARE', x: 0, z: -51, r: 9 },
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
      { x: -5.4, z: -62.6, yaw: 0.15 }, { x: 6.4, z: -62.4, yaw: -0.15 },
    ],
  },
};

// Road grid (used by world builders and for sanity checks).
export const CITY_ROADS = {
  innerSouth: { x1: -90, x2: 90, z1: 23, z2: 32 },
  innerNorth: { x1: -90, x2: 90, z1: -32, z2: -23 },
  outerSouth: { x1: -90, x2: 90, z1: 70, z2: 79 },
  outerNorth: { x1: -90, x2: 90, z1: -79, z2: -70 },
  westAve: { x1: -37, x2: -28, z1: -79, z2: 79 },
  eastAve: { x1: 28, x2: 37, z1: -79, z2: 79 },
  outerWest: { x1: -90, x2: -81, z1: -79, z2: 79 },
  outerEast: { x1: 81, x2: 90, z1: -79, z2: 79 },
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
];

// Full Assault motor pools: Alpha in the south, Bravo on the outer north road behind its HQ,
// plus three contested vehicles on the inner ring roads.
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
];
