// Things that stand on the paper itself (tune `rocks`, ?variant=rocks=on): rocks with grass on
// top, a low bush, a short bit of fence. Plain data and numbers; the meshes are ./meadow-props.ts.
//
// Where they stand: along the meadow's edge and out on the soil, never in a row and never in the
// open middle where a loop is drawn most; clear of the counter (top right of the picture), of
// the shop strip (under the near edge), of the trees along the far edge and of the paper's
// ragged edge. tests/props-meadow-things.test.ts checks all of that.
import type { Tune } from '../config/tune';

export type ThingKind = 'rock' | 'bush' | 'fence';

export interface MeadowThing {
  kind: ThingKind;
  /** Where it stands (rock, bush: its middle; fence: its first post), metres on the map. */
  x: number;
  z: number;
  /** Rock, bush: radius (m, times rocks.scale). Fence: unused. */
  size: number;
  /** Fence: where its last post stands. */
  toX?: number;
  toZ?: number;
  /** Same seed, same shape. */
  seed: number;
}

/** The layout. Picked by screenshot (1188 x 716) with the meadow as it opens, small and big. */
export const MEADOW_THINGS: readonly MeadowThing[] = [
  { kind: 'rock', x: -13.75, z: 8.75, size: 1.9, seed: 41 },
  { kind: 'rock', x: -10.6, z: 10.0, size: 0.9, seed: 42 },
  { kind: 'rock', x: 13.7, z: 1.4, size: 1.4, seed: 43 },
  { kind: 'rock', x: -6.5, z: -9.9, size: 1.1, seed: 44 },
  { kind: 'rock', x: 12.6, z: 8.9, size: 0.8, seed: 47 },
  { kind: 'bush', x: 10.6, z: -9.2, size: 1.6, seed: 45 },
  { kind: 'bush', x: -13.4, z: -4.6, size: 1.15, seed: 48 },
  { kind: 'fence', x: 2.6, z: 11.1, toX: 9.0, toZ: 10.2, size: 0, seed: 46 },
];

/** The things shown: all of them with rocks.on, none without. */
export function shownThings(tune: Tune): readonly MeadowThing[] {
  return tune.get('rocks.on') ? MEADOW_THINGS : [];
}

/** Where the posts of a fence stand: about every `gap` metres from one end to the other, both ends included. */
export function fencePosts(thing: MeadowThing, gap = 1.25): [number, number][] {
  const tx = thing.toX ?? thing.x;
  const tz = thing.toZ ?? thing.z;
  const n = Math.max(1, Math.round(Math.hypot(tx - thing.x, tz - thing.z) / gap));
  return Array.from({ length: n + 1 }, (_, i) => [thing.x + ((tx - thing.x) * i) / n, thing.z + ((tz - thing.z) * i) / n]);
}

/** A circle the sheep may not walk into: middle and radius, metres. */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
}

/**
 * What the sheep keep out of: a circle round each rock and bush, a row of small ones along a
 * fence (posts and the rails between them), each `rocks.clear` metres bigger. Empty with rocks.on off.
 */
export function meadowObstacles(tune: Tune): Obstacle[] {
  return obstaclesOf(shownThings(tune), tune);
}

/** The same, for only some of the things (those still standing, say). */
export function obstaclesOf(things: readonly MeadowThing[], tune: Tune): Obstacle[] {
  const scale = tune.get('rocks.scale');
  const clear = tune.get('rocks.clear');
  const out: Obstacle[] = [];
  for (const t of things) {
    if (t.kind === 'fence') {
      const posts = fencePosts(t);
      for (let i = 0; i < posts.length; i++) {
        out.push({ x: posts[i][0], z: posts[i][1], r: 0.25 + clear });
        if (i + 1 < posts.length) {
          for (const k of [0.25, 0.5, 0.75]) {
            out.push({ x: posts[i][0] + k * (posts[i + 1][0] - posts[i][0]), z: posts[i][1] + k * (posts[i + 1][1] - posts[i][1]), r: 0.22 + clear });
          }
        }
      }
    } else {
      out.push({ x: t.x, z: t.z, r: t.size * scale + clear });
    }
  }
  return out;
}
