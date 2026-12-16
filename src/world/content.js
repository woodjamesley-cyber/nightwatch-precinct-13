// Assembles all map content in the right order and re-exports lighting setup.
import { buildFacade, buildPlaza } from './props_facade.js';
import { buildInteriorsSouth } from './props_inside.js';
import { buildInteriorsNorth } from './props_north.js';
import { buildRearAlley, buildWestAlley, buildEastAlley } from './props_streets.js';
import { buildCity } from './city.js';
import { setupLighting } from './lighting.js';

export { setupLighting };

export function populateMap(m) {
  buildFacade(m);
  buildInteriorsSouth(m);
  buildInteriorsNorth(m);
  buildPlaza(m);
  buildRearAlley(m);
  buildWestAlley(m);
  buildEastAlley(m);
  // The old perimeter fence and backdrop skyline are replaced by the full city build.
  buildCity(m);
  // Extra pickup spots inside the precinct
  m.pickupSpawns.push(
    { x: -5.8, z: 4.4, y: 0.9, type: 'med' },      // lobby, near bulletin board
    { x: -8.25, z: -7.0, y: 0.9, type: 'med' },    // morgue, between gurneys
    { x: 8.9, z: -7.3, y: 0.9, type: 'ammo' },     // armory, south of weapon racks
    { x: 17.7, z: -4.6, y: 0.9, type: 'med' },     // archive, south-east corner
  );
}
