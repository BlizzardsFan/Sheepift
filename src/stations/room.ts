// How far into the open a spot of the meadow is, metres: from its edge and from what always stands
// on it (the bushes, the stones). The things of the first level are not counted: each of them knows
// the others' places itself. No three.js.
import type { Tune } from '../config/tune';
import { meadowObstacles } from '../props/meadow-things';
import { withObstacles } from '../sheep/sim';
import type { Terrain } from '../world/layout';
import { readTerrain } from '../world/params';

export function meadowRoom(tune: Tune): (x: number, z: number) => number {
  let terrain: Terrain | null = null;
  tune.onChange(() => {
    terrain = null;
  });
  return (x, z) => -(terrain ??= withObstacles(readTerrain(tune), meadowObstacles(tune))).fieldSdf(x, z);
}
