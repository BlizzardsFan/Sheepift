// The sky over the factory floor: the meadow's cloud again (src/props/clouds.ts: the same lumps,
// the same drift, the same shading), only few, grey and grimy from the works under it. Still a
// cloud: soft and lumpy, lighter than the smoke out of the can machines' chimneys and far bigger
// than a puff of it. It drifts low beyond the floor's far edge, behind the back row: on screen it
// is in the sky over the roofs, and the chimneys and the billboard stand before it, so it never
// covers anything. It throws no shadow (the quiet floor has none of a cloud's: ./setup.ts).
import type { Group } from 'three';
import type { Tune } from '../../config/tune';
import type { Ctx } from '../../main';
import { buildClouds } from '../../props/clouds';
import type { CloudSpot } from '../../props/clouds';

/**
 * Where each cloud starts, in the order they come in with level3scene.clouds: across the floor's
 * width (`x`, share of its half width) and how much further back (`back`, metres) and higher
 * (`up`, metres) than the first; `size` times its size. Apart enough that two are never one heap.
 * The first starts in the clear sky right of the billboard.
 */
const SPOTS: readonly { x: number; back: number; up: number; size: number; seed: number }[] = [
  { x: 0.5, back: 0, up: 0, size: 1, seed: 21 },
  { x: -0.62, back: 5, up: 1, size: 0.8, seed: 34 },
  { x: -0.1, back: 9, up: 1.5, size: 0.7, seed: 55 },
];

/** The paths skySpots reads. */
const LAID = ['level3scene.clouds', 'level3scene.cloudHigh', 'level3scene.cloudBack', 'level3scene.cloudAt', 'world.width', 'world.depth'];

/** Where the factory's clouds start, as plain numbers: level3scene.clouds of them. */
export function skySpots(tune: Tune): CloudSpot[] {
  const n = Math.max(0, Math.min(SPOTS.length, Math.round(tune.get('level3scene.clouds'))));
  const halfW = tune.get('world.width') / 2;
  const far = -tune.get('world.depth') / 2;
  return SPOTS.slice(0, n).map((s) => ({
    x: (s.x + tune.get('level3scene.cloudAt')) * halfW,
    y: tune.get('level3scene.cloudHigh') + s.up,
    z: far - tune.get('level3scene.cloudBack') - s.back,
    // (the meadow's cloud is 2.15 m: level3scene.cloudSize, as cloud.scale, makes it this level's)
    size: 2.15 * s.size,
    seed: s.seed,
  }));
}

export function buildLevel3Sky(ctx: Ctx): Group {
  return buildClouds(ctx, {
    name: 'level3-clouds',
    spots: () => skySpots(ctx.tune),
    own: {
      light: 'level3scene.cloudLight',
      mid: 'level3scene.cloudMid',
      dark: 'level3scene.cloudDark',
      speed: 'level3scene.cloudSpeed',
      scale: 'level3scene.cloudSize',
      wide: 'level3scene.cloudWide',
      tall: 'level3scene.cloudTall',
    },
    follow: LAID,
  });
}
