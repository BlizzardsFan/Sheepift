// How fast the first level goes: the few numbers that have to be different there for its prices to
// come out (tests/level1-economy.ts). Put in place of the game's own when the first level starts;
// the game's own stay as they are without it.
import type { Tune } from '../config/tune';

/** The number that is replaced, and the one that replaces it. */
export const PACE = [
  // Deep bites, each a small one somewhere round the mouth: a sheep that comes by leaves short grass
  // behind, never soil, and goes on. Short grass brings little; only with nothing better in sight,
  // and hungry, does it nibble at that, and grass nibbled at again and again is soil in the end.
  ['sheep.grazeEat', 'market.paceEat'],
  ['sheep.grazeRadius', 'market.paceMouth'],
  ['growth.biteRadius', 'market.paceMouth'],
  ['sheep.grazeScatter', 'market.paceScatter'],
  ['growth.biteRagged', 'market.paceRagged'],
  ['growth.shortAt', 'market.paceShortAt'],
  ['sheep.grazeLeave', 'market.paceLeave'],
  ['sheep.grazeStep', 'market.paceStep'],
  ['sheep.grazeStepTime', 'market.paceStepTime'],
  ['sheep.grazeStepBitesMin', 'market.paceBitesMin'],
  ['sheep.grazeStepBitesMax', 'market.paceBitesMax'],
  ['sheep.grazeLookFull', 'market.paceLook'],
  ['growth.bareBelow', 'market.paceBare'],
  // With no tall grass left where they are they go where there is some.
  ['sheep.forage', 'market.paceForage'],
  ['sheep.forageFull', 'market.paceForageFull'],
  ['sheep.foragePace', 'market.paceForagePace'],
  ['sheep.makeDoMax', 'market.paceMakeDo'],
  // Things stand on the meadow there: the sheep go by them nearer, and round them.
  ['sheep.edgeHard', 'market.paceHard'],
  ['sheep.thingSoft', 'market.paceThingSoft'],
  ['sheep.ways', 'market.paceWays'],
  // ... and keep off each other by what they are drawn as.
  ['sheep.outlineCoat', 'market.paceOutlineCoat'],
  ['sheep.drawn', 'market.paceDrawn'],
  // ... and on their way somewhere they mind the others more.
  ['sheep.tripMind', 'market.paceTripMind'],
  ['sheep.solidMind', 'market.paceSolidMind'],
  ['sheep.stillMind', 'market.paceStillMind'],
  ['sheep.solidRoom', 'market.paceSolidRoom'],
  ['sheep.strollHeld', 'market.paceStrollHeld'],
  ['sheep.tripHeld', 'market.paceTripHeld'],
  ['sheep.forageWide', 'market.paceForageWide'],
  // ... and are taken out of each other after they move, along the edge and the things where they are against them.
  ['sheep.settle', 'market.paceSettle'],
  ['sheep.settleSlop', 'market.paceSettleSlop'],
  ['sheep.settleMost', 'market.paceSettleMost'],
  ['sheep.wallSlide', 'market.paceWallSlide'],
  // Wool for what it eats, less so for better grass than in the game's own (it is eaten as short).
  ['fleece.perFood', 'market.pacePerFood'],
  ['growth.food2', 'market.paceFood2'],
  ['growth.food3', 'market.paceFood3'],
  // It opens with all of it full (the game's own opening meadow has short spots, which would be bare here).
  ['meadow.shortFull', 'market.paceShort'],
  // (and all of it one grade: better grass is bought there)
  ['meadow.seedRadius', 'market.paceSeed'],
  // Short grass comes back, and soil after it, while one looks on; but the meadow's edge stays where it is.
  ['growth.regrow', 'market.paceRegrow'],
  ['growth.regrowBare', 'market.paceRegrowBare'],
  ['growth.spread', 'market.paceSpread'],
  // Its edge breaks up over a wider band, in bigger bits, and the tufts on the soil beside it keep their shape.
  ['grassCards.edgeBlur', 'market.paceEdgeBlur'],
  ['grassCards.edgeCoarse', 'market.paceEdgeCoarse'],
  ['grassCards.edgeFineFreq', 'market.paceEdgeFreq'],
  ['grassBlades.patchSoft', 'market.paceEdgePatch'],
  // A third of the flowers there.
  ['flowers.density1', 'market.paceFlowers1'],
  ['flowers.density2', 'market.paceFlowers2'],
  ['flowers.density3', 'market.paceFlowers3'],
  // Growing up takes as long as it did (they eat more).
  ['level1.lambFood', 'market.paceLambFood'],
  ['level1.teenFood', 'market.paceTeenFood'],
] as const;

export function applyPace(tune: Tune): void {
  if (!tune.get('market.pace')) return;
  for (const [key, by] of PACE) tune.set(key, tune.get(by));
  // The meadow is so much of the map, and more of it with every grade.
  tune.set('meadow.sized', tune.get('market.paceSized'));
  // (how the flowers stand: in loose drifts, small ones)
  tune.set('flowers.mix', tune.get('market.paceFlowersMix'));
}
