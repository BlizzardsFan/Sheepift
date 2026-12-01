// What the second level changes before the scene is built (src/dev/early.ts calls this with
// ?dev=level2): the bigger map, the flock it starts with, straw and boards over all the ground
// instead of grass, none of the first level's farm and trees in the back (they stood where the
// first level's map ends, now in the middle of this one) and none of its rocks, bushes and bit of
// fence on the meadow (they stood in the sheep's way), the cloud a light grey with fainter
// shadows and standing still, the paper this level's own (both follow level2.cloud* and level2.paper as they are
// changed), the sun where the first level has it (level2.sunAzimuth, followed too; ?variant=l2sun=old: where it was before), and sheep
// that go round what is in their way when they are sent somewhere (the troughs
// are long walls on this map: walking straight across the field, one stopped at them),
// and sheep that walk a quarter faster (level2.walkSpeed), keep more air between them
// (level2.nudgeGap) and are pushed aside as much faster (level2.pushMost).
// And they keep apart as the first level's do (CROWD: the first level's values for these, which
// src/market/pace.ts puts in place there), unless ?variant=l2crowd=off.
// Only values for this page; the defaults, and so the first level, stay as they are.
import { Color } from 'three';
import { moreVariant, setMoreLevels } from './more';
import { setVacuumCatch, vacuumCatchVariant } from './vacuum';
import type { Tune } from '../config/tune';
import { parseVariants } from '../world/variant';

/** The way shadows fell on this level before it took the first level's sun (?variant=l2sun=old). */
export const OLD_SUN = -20;

/** The first level's keeping-apart (src/market/pace.ts PACE): each sheep value and the one it takes. */
export const CROWD = [
  ['sheep.tripMind', 'market.paceTripMind'],
  ['sheep.solidMind', 'market.paceSolidMind'],
  ['sheep.stillMind', 'market.paceStillMind'],
  ['sheep.solidRoom', 'market.paceSolidRoom'],
  ['sheep.strollHeld', 'market.paceStrollHeld'],
  ['sheep.tripHeld', 'market.paceTripHeld'],
  ['sheep.settle', 'market.paceSettle'],
  ['sheep.settleSlop', 'market.paceSettleSlop'],
  ['sheep.settleMost', 'market.paceSettleMost'],
  ['sheep.wallSlide', 'market.paceWallSlide'],
  ['sheep.outlineCoat', 'market.paceOutlineCoat'],
  ['sheep.drawn', 'market.paceDrawn'],
] as const;

export function setUpLevel2(tune: Tune, search: string = typeof window !== 'undefined' ? window.location.search : ''): void {
  // (?variant=l2more=on|off: a level more of the cloning machine and the milk bar, ./more.ts; on
  // unless off; in Node it is left as set)
  if (typeof window !== 'undefined') setMoreLevels(moreVariant(search));
  // (?variant=l2vac=fan|spot, l2fanshape=wide|narrow: how far a wool cart reaches, ./vacuum.ts; fan and wide unless asked)
  if (typeof window !== 'undefined') {
    const v = vacuumCatchVariant(search);
    setVacuumCatch(v.by, v.shape);
  }
  tune.set('world.width', tune.get('level2.width'));
  tune.set('world.depth', tune.get('level2.depth'));
  tune.set('rocks.on', false);
  tune.set('straw.laid', 100);
  // (the boards' frame round the map only: no walks crossing it, the map is one fenced field)
  tune.set('straw.walkWidth', 0);
  // (the cloud: the first level's own colours, level2.cloudGrey of the way to this page's greys: the
  // first level's cloud comes over with the flock and turns into this one, a little less white)
  const first = (key: 'light' | 'mid' | 'dark'): string => String(tune.all().find((i) => i.path === `cloud.${key}`)?.default ?? tune.get(`cloud.${key}`));
  const firsts = { light: first('light'), mid: first('mid'), dark: first('dark') };
  const toward = (from: string, to: string): string => `#${new Color(from).lerp(new Color(to), tune.get('level2.cloudGrey')).getHexString()}`;
  const colours = (): void => {
    tune.set('cloud.light', toward(firsts.light, tune.get('level2.cloudLight')));
    tune.set('cloud.mid', toward(firsts.mid, tune.get('level2.cloudMid')));
    tune.set('cloud.dark', toward(firsts.dark, tune.get('level2.cloudDark')));
    tune.set('paper.color', tune.get('level2.paper'));
  };
  colours();
  // (?variant=l2sun=old: the sun this level had before, in front of the map on the left, to look at the two side by side)
  if (parseVariants(search).l2sun === 'old') {
    tune.set('level2.sunAzimuth', OLD_SUN);
    tune.set('level2Backdrop.frontLift', 0);
  }
  // (?variant=l2shade=old: the shadows behind the back fence as they were: the ground past the map
  // reading the edge of the shadow layer in long streaks, and no trunk streaks)
  // and outside the fence only bare soil past the boards, no straw blown over it (level2.blown, on every side)
  if (parseVariants(search).l2shade === 'old') {
    tune.set('shadow.coverFeet', false);
    tune.set('level2Backdrop.trunkShadows', false);
  } else for (const side of ['Left', 'Right', 'Back', 'Front'] as const) tune.set(`straw.blown${side}`, tune.get('level2.blown'));
  const sun = (): void => tune.set('sun.azimuth', tune.get('level2.sunAzimuth'));
  sun();
  tune.onChange((path) => {
    if (path.startsWith('level2.cloud') || path === 'level2.paper') colours();
    if (path === 'level2.sunAzimuth') sun();
  });
  tune.set('sun.cloudStrength', tune.get('level2.cloudShadow'));
  tune.set('cloud.speed', 0);
  tune.set('scene.layout', 'none');
  tune.set('tree.count', 0);
  tune.set('sheep.count', tune.get('level2.start'));
  tune.set('sheep.startFull', Math.min(tune.get('level2.start'), tune.get('level2.startFull')));
  tune.set('sheep.ways', 1);
  // (a grown sheep as big as on the first level: the sheep are the one size every level keeps)
  tune.set('sheep.scaleMin', tune.get('level1.adultSize') * (1 - tune.get('level1.sizeVary')));
  tune.set('sheep.scaleMax', tune.get('level1.adultSize') * (1 + tune.get('level1.sizeVary')));
  // (and the room the start keeps between them as much bigger as they are on average: 2.6 m was
  // for sheep of 0.88 on average; at 2.6 two full coats could start half a metre in each other)
  tune.set('sheep.spawnGap', 3);
  tune.set('sheep.walkSpeed', tune.get('level2.walkSpeed'));
  tune.set('sheep.nudgeGap', tune.get('level2.nudgeGap'));
  tune.set('sheep.pushMost', tune.get('level2.pushMost'));
  if (parseVariants(search).l2crowd !== 'off') for (const [key, by] of CROWD) tune.set(key, tune.get(by));
}
