// What the machines change before the scene is built (../setup.ts calls this with ?dev=level3):
// the line's stand-in heads and claws are not drawn, the machines here stand in their place.
// Only values for this page; the defaults, and so the other levels, stay as they are.
import type { Tune } from '../../config/tune';

export function setUpLevel3Machines(tune: Tune): void {
  tune.set('level3.blocksMachines', false);
}
