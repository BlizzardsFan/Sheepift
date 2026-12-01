import type { Tune } from '../config/tune';
import { makeTerrain } from './layout';
import type { MapShape, Terrain } from './layout';

// Small readers that turn tune values into the plain parameter objects of layout.ts.
// Camera, ground and light all need the map size, so it is read in one place.

export function readMapShape(tune: Tune): MapShape {
  return {
    width: tune.get('world.width'),
    depth: tune.get('world.depth'),
    corner: tune.get('world.corner'),
  };
}

/** The map outline as distance functions, for the current settings. */
export function readTerrain(tune: Tune): Terrain {
  return makeTerrain(readMapShape(tune));
}

/** The furthest the ragged front can push the edge outwards, metres: half of each noise layer's swing. */
export function frontReach(tune: Tune): number {
  return 0.5 * (tune.get('deckle.front1Amp') + tune.get('deckle.front2Amp') + tune.get('deckle.front3Amp'));
}

/**
 * How much bigger than the map the ground plane is on each side, metres. The last speck of
 * the ragged edge is gone at `deckle.outer` past the furthest front, so the plane's own
 * straight border never shows.
 */
export function groundPad(tune: Tune): number {
  return tune.get('deckle.outer') + frontReach(tune) + 0.25;
}
