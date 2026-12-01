// What the factory floor changes before the scene is built (../setup.ts calls this with
// ?dev=level3): the ground is paved with brick all over instead of straw, the light and the cloud
// are the factory's (the end of the mood's red direction: src/render/mood-directions.ts), its dirt
// taken down to a little, and every shadow on the floor the sun's own (./floorShadows below).
// (The camera is ./camera.ts.)
// Only values for this page; the defaults, and so the other levels, stay as they are.
import type { Tune } from '../../config/tune';
import { createMood } from '../../render/mood';
import { mixHex } from '../../render/oklab';
import { parseVariants } from '../../world/variant';

/** How much of the back row's painted band there was while the row threw no shadow of its own (?variant=l3sun=old). */
export const OLD_ROW_SHADE = 1;

export function setUpLevel3Scene(tune: Tune, search: string = typeof window !== 'undefined' ? window.location.search : ''): void {
  tune.set('straw.laid', 0);
  // (nothing grows under the paving)
  tune.set('growth.speed', 0);
  createMood(tune).set(100, 'red');
  tune.set('mood.tiles', 100);
  // The mood's dirt was laid out for the old trial's two lines: its drains, cart ruts and warning
  // paint are left out, and of its soot and oil only a share stays.
  tune.set('mood.yardDrain', 0);
  tune.set('mood.yardRut', 0);
  tune.set('mood.yardHazard', 0);
  tune.set('mood.yardSoot', tune.get('mood.yardSoot') * tune.get('level3scene.soot'));
  tune.set('mood.yardSootNear', 0);
  tune.set('mood.yardOil', tune.get('mood.yardOil') * tune.get('level3scene.oil'));
  // no cloud over the floor (./yard.ts leaves it out), so none of its shadow either
  tune.set('cloud.cast', false);
  tune.set('sun.highStrength', 0);
  floorShadows(tune, search);
  // the line's stand-in blocks: only what the floor does not draw itself (the machines, the sheep,
  // the goods), and standing on the floor's own trays and small belt
  tune.set('level3.blocksAll', false);
  tune.set('level3.blocksGoods', false);
  // (a full store has its bubble over it; the slow machine shows itself)
  tune.set('level3.blocksMarker', false);
  tune.set('level3.trayTop', tune.get('level3scene.beltTop') + tune.get('level3scene.trayThick'));
  tune.set('level3.woolTop', tune.get('level3scene.goodsTop'));
  softGround(tune);
}

/**
 * The shadows on the floor, as on the first level: all of them from the sun, one way and one
 * length for a thing's height. The floor leaves out the shadow of whatever blocks the sun from
 * over shadow.highFrom (a cloud, on the first level, where the tallest tree is 3.3 m); here the
 * machines, the claws' posts and the houses are higher than that, so the height is put over all
 * of them (level3scene.cloudFrom, followed as it is changed) and the back row throws its own
 * shadow (its painted band, level3scene.rowShade, is 0).
 * ?variant=l3sun=old: as it was, to look at the two side by side: the first level's height, so
 * the tall things throw next to none on the floor, and the row's band painted.
 */
function floorShadows(tune: Tune, search: string): void {
  if (parseVariants(search).l3sun === 'old') {
    tune.set('level3scene.rowShade', OLD_ROW_SHADE);
    return;
  }
  const high = (): void => tune.set('shadow.highFrom', tune.get('level3scene.cloudFrom'));
  high();
  tune.onChange((path) => {
    if (path === 'level3scene.cloudFrom') high();
  });
}

/** What the quiet floor (tune level3scene.groundSoft) changes, and the number of the floor's own each is set to. */
const SOFT = {
  'mood.yardBurnt': 'level3scene.softBurnt',
  'mood.yardPale': 'level3scene.softPale',
  'mood.tileShadow': 'level3scene.softShadow',
  'mood.yardCloudShade': 'level3scene.softCloud',
  'mood.tileLength': 'level3scene.softLong',
  'mood.tileDepth': 'level3scene.softDeep',
  'shadow.color': 'level3scene.softShade',
} as const;

/** The bricks and their joints: each a colour between its red and its grey end, level3scene.groundGrey of the way. */
const BLENDS = {
  'mood.tileColor': ['level3scene.softTile', 'level3scene.softTileGrey'],
  'mood.tileJointColor': ['level3scene.softJoint', 'level3scene.softJointGrey'],
} as const;

/** The floor's own numbers a change of which is followed while the quiet floor is on. */
const SOURCES: readonly string[] = [...Object.values(SOFT), ...Object.values(BLENDS).flat(), 'level3scene.groundGrey'];

/** The bricks' colour (`tile`) or their joints' on the quiet floor: `grey` (0 .. 1) of the way from its red end to its grey end. */
export function floorColor(tune: Tune, which: 'tile' | 'joint', grey: number): string {
  const [red, pale] = BLENDS[which === 'tile' ? 'mood.tileColor' : 'mood.tileJointColor'];
  return mixHex(tune.get(red), tune.get(pale), Math.max(0, Math.min(1, grey)));
}

/**
 * The quiet floor (tune level3scene.groundSoft, on; off = the factory mood's own paving, to
 * compare): the paving is what everything stands on, so it is the quietest thing in the picture.
 * Bricks of a brick's size (the mood's are as long as a lamb); the joints in the bricks' own
 * tone (the joint's colour and the dark line each brick's edge casts on it: at this distance a
 * joint is under a pixel and that line is most of what shows); few odd bricks; no soot or oil;
 * no cloud's shadow on the paving (the dark patch in the middle of the floor); and the level's
 * shadows a step deeper, so that what stands on the floor stands on it. How red the bricks are
 * is level3scene.groundGrey: 0 = the mood's own red, 1 = a dusty clay that leaves the red to the
 * buildings and the machines. Set after the red mood above has written its values, which nothing
 * writes again while the mood stays where it is; turned off, the mood's own values come back.
 * The floor darker towards the back is ./lines.ts.
 */
function softGround(tune: Tune): void {
  const set = tune.set as (path: string, value: unknown) => void;
  const get = tune.get as (path: string) => unknown;
  const hard = new Map<string, unknown>();
  for (const path of [...Object.keys(SOFT), ...Object.keys(BLENDS), 'mood.yardSoot', 'mood.yardOil']) hard.set(path, get(path));
  const apply = (): void => {
    const on = tune.get('level3scene.groundSoft');
    const grey = tune.get('level3scene.groundGrey');
    for (const [path, from] of Object.entries(SOFT)) set(path, on ? get(from) : hard.get(path));
    set('mood.tileColor', on ? floorColor(tune, 'tile', grey) : hard.get('mood.tileColor'));
    set('mood.tileJointColor', on ? floorColor(tune, 'joint', grey) : hard.get('mood.tileJointColor'));
    set('mood.yardSoot', on ? 0 : hard.get('mood.yardSoot'));
    set('mood.yardOil', on ? 0 : hard.get('mood.yardOil'));
  };
  apply();
  tune.onChange((path) => {
    if (path === 'level3scene.groundSoft' || (tune.get('level3scene.groundSoft') && SOURCES.includes(path))) apply();
  });
}
