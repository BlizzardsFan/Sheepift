// What the third level's sheep change before the scene is built (../setup.ts calls this with
// ?dev=level3): the line's stand-in balls are not drawn (./index.ts draws the sheep), and the sheep
// are built with fewer triangles (they are small here). Only values for this page.
import type { Tune } from '../../config/tune';

export function setUpLevel3Sheep(tune: Tune): void {
  tune.set('level3.blocksSheep', false);
  tune.set('sheepLook2.clumpDetail', tune.get('level3sheep.clumpDetail'));
  tune.set('sheepLook2.nubs', tune.get('level3sheep.nubs'));
  tune.set('sheepLook2.coatBig', tune.get('level3sheep.coatBig'));
  tune.set('sheepLook2.coatMid', tune.get('level3sheep.coatMid'));
  tune.set('sheepLook2.coatFine', tune.get('level3sheep.coatFine'));
  // (a sheep grown here swings back from past its size no lower than 0.95 of it: the first level's
  // spring went down to 0.92, a second little swell)
  tune.set('grab.growDamping', tune.get('level3sheep.growDamping'));
  for (const k of ['coatMidDetail', 'coatFineDetail', 'tailDetail', 'coreDetail', 'nubDetail', 'capDetail', 'headSegments', 'ballSegments'] as const) tune.set(`sheepLook2.${k}`, tune.get(`level3sheep.${k}`));
}
