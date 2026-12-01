// What the third level changes before the scene is built (src/dev/early.ts calls this with
// ?dev=level3): the factory's map (as big as the second level's), no flock on the meadow (the
// sheep here are on the line, src/level3/**), straw over the ground instead of grass, and none of
// the first level's farm, trees, rocks and bushes. Only values for this page; the defaults, and
// so the other levels, stay as they are.
import type { Tune } from '../config/tune';
import { setUpLevel3Machines } from './machines/setup';
import { setUpLevel3Scene } from './scene/setup';
import { setUpLevel3Sheep } from './sheep/setup';
import { bigTintVariant } from './big-look';
import { tintVariant } from './tint';
import { applyBalance3 } from '../market/balance';
import { balanceVariant } from '../world/variant-balance';

export function setUpLevel3(tune: Tune): void {
  tune.set('world.width', tune.get('level3.width'));
  tune.set('world.depth', tune.get('level3.depth'));
  tune.set('rocks.on', false);
  tune.set('straw.laid', 100);
  tune.set('scene.layout', 'none');
  tune.set('tree.count', 0);
  tune.set('sheep.count', 0);
  tune.set('sheep.startFull', 0);
  // (and the factory floor itself: its paving, its light, the camera)
  setUpLevel3Scene(tune);
  setUpLevel3Machines(tune);
  setUpLevel3Sheep(tune);
  // (?variant=bigtint=on|off: a big block of wool or can tinted, or only bigger)
  const tint = typeof window === 'undefined' ? null : bigTintVariant(window.location.search);
  if (tint !== null) tune.set('level3.bigTint', tint);
  // (?variant=l3tint=old|new: an upgraded spray's and needle's things in their own colours, ./tint.ts, or as they were)
  const set = typeof window === 'undefined' ? null : tintVariant(window.location.search);
  if (set !== null) tune.set('level3tint.old', set === 'old');
  // (?variant=balance=new, the default: the cards and numbers for fewer, bigger purchases; old as it was)
  if (typeof window !== 'undefined') applyBalance3(tune, balanceVariant(window.location.search));
}
