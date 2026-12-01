// What stands outside the second level's fence, as plain numbers (no three.js): a long red barn
// behind the back fence, and autumn trees in loose groups beside and behind it and on to the
// right. Set out after the first level's farm things (src/props/farm-layout.ts, layout b): the
// big thing left of the middle, the corner under the counter empty. All of it is only looked at: nothing here is on
// the sheep's map. ./backdrop.ts draws them.
import type { Pen } from './layout';

/** The kinds of things: one barn, several of each tree. */
export type BackdropKind = 'barn' | 'treeOrange' | 'treeGold' | 'treeRed';
/** The trees among them, the first level's tree three ways: a round orange one, a tall slim gold one, a low broad deep red one. */
export type TreeKind = 'treeOrange' | 'treeGold' | 'treeRed';

/**
 * A kind's size as it stands, metres: across its front (x), up (y), front to back (z). The barn's
 * model is brought to this height, and is about as wide and as deep as this then. The barn's front is
 * its long side with the row of windows; the highest of it are the two ventilators on its ridge.
 * A tree's size is for one a metre high (how wide that is: the first level's tree.lift and
 * tree.squash, and how tall its kind's crown is, ./backdrop.ts CROWN_TALL): each tree has its own
 * height (TREES). In a wide window (16:9 and wider; a narrower window has more room) the
 * picture's top is about 8.8 m up at the back fence and 0.64 m lower with every metre further
 * back: the barn could be a fifth bigger (10 m long) before its ventilators were out of it.
 */
export const BACKDROP_SIZES: Readonly<Record<BackdropKind, { size: readonly [number, number, number] }>> = {
  barn: { size: [8.3, 5.24, 5.18] },
  treeOrange: { size: [0.82, 1, 0.82] },
  treeGold: { size: [0.61, 1, 0.61] },
  treeRed: { size: [1.06, 1, 1.06] },
};
/** The things there is one of. */
type ThingKind = Exclude<BackdropKind, TreeKind>;

/**
 * Where each thing's middle is along the back fence, as a share of half the field's width from
 * its middle (-1 the left end, 1 the right end), and how many metres further back than
 * level2Backdrop.back its front is. The barn left of the middle.
 */
const ROW: Readonly<Record<ThingKind, { x: number; behind: number }>> = {
  barn: { x: -0.49, behind: 0.3 },
};
/** Each thing's turn, degrees about the vertical (0: its front to the camera; positive: its front towards the right). The barn's long front is square to the fence. */
const TURN: Readonly<Record<ThingKind, number>> = { barn: 0 };

/** A thing on the map: its foot's middle, turned `turn` degrees about the vertical (0: its front to the camera), `size` times its kind's size. */
export interface BackdropSpot {
  key: string;
  kind: BackdropKind;
  x: number;
  z: number;
  turn: number;
  size: number;
}

/**
 * The autumn trees, in loose groups, low and high by turns, no two alike side by side and each
 * turned its own way: left of the barn, one behind it that looks over its roof, right of
 * the barn, and a group further right; none under the counters in the right
 * corner. `x` as the things' (a share of half the field's width), its trunk `behind` m behind
 * level2Backdrop.back, `high` m high. The further back a tree stands the sooner its top is out
 * of the picture (see BACKDROP_SIZES): the back ones lose a little of their crowns there, as the
 * first level's trees do.
 */
const TREES: readonly { kind: TreeKind; x: number; behind: number; high: number; turn: number }[] = [
  { kind: 'treeOrange', x: -0.9, behind: 2.0, high: 4.2, turn: 0 },
  { kind: 'treeGold', x: -0.8, behind: 4.4, high: 5.3, turn: 70 },
  { kind: 'treeRed', x: -0.7, behind: 7.0, high: 3.9, turn: 150 },
  { kind: 'treeOrange', x: -0.4, behind: 7.4, high: 4.1, turn: 200 },
  { kind: 'treeGold', x: -0.17, behind: 4.9, high: 5.1, turn: -40 },
  { kind: 'treeRed', x: 0.025, behind: 2.2, high: 3.3, turn: 20 },
  { kind: 'treeOrange', x: 0.16, behind: 5.4, high: 4.6, turn: 110 },
  { kind: 'treeGold', x: 0.29, behind: 2.8, high: 4.4, turn: 160 },
  { kind: 'treeRed', x: 0.42, behind: 5.6, high: 4.1, turn: -100 },
  { kind: 'treeGold', x: 0.64, behind: 5.4, high: 4.9, turn: 35 },
  { kind: 'treeOrange', x: 0.755, behind: 2.6, high: 3.6, turn: -70 },
];

/** Half of what a thing covers across (x) and front to back (z), turned as it is. */
function reach(p: { kind: BackdropKind; turn: number; size: number }): { hx: number; hz: number } {
  const [w, , d] = BACKDROP_SIZES[p.kind].size;
  const c = Math.abs(Math.cos((p.turn * Math.PI) / 180));
  const s = Math.abs(Math.sin((p.turn * Math.PI) / 180));
  return { hx: ((w * c + d * s) * p.size) / 2, hz: ((w * s + d * c) * p.size) / 2 };
}

/**
 * Where each thing and each tree stands: `back` m of air between the back fence and the nearest
 * of them, all of them `scale` times their size; the barn with its long front to the camera, the
 * trees each its own way.
 */
export function backdropSpots(field: Pen, n: { back: number; scale: number }): BackdropSpot[] {
  const far = field.z - field.hz;
  const things = (Object.keys(ROW) as ThingKind[]).map((kind): BackdropSpot => {
    const p = { key: kind, kind, turn: TURN[kind], size: n.scale };
    return { ...p, x: field.x + field.hx * ROW[kind].x, z: far - n.back - ROW[kind].behind * n.scale - reach(p).hz };
  });
  const trees = TREES.map((t, i): BackdropSpot => ({ key: `tree-${i}`, kind: t.kind, x: field.x + field.hx * t.x, z: far - n.back - t.behind * n.scale, turn: t.turn, size: t.high * n.scale }));
  return [...things, ...trees];
}

/** The floor a thing covers, as the rectangle round its foot. */
export function backdropFoot(p: BackdropSpot): { x0: number; x1: number; z0: number; z1: number } {
  const { hx, hz } = reach(p);
  return { x0: p.x - hx, x1: p.x + hx, z0: p.z - hz, z1: p.z + hz };
}

/** A round of ground under a thing (src/world/feet.ts). */
export interface BackdropGround {
  x: number;
  z: number;
  radius: number;
}

/** How many rounds the band of ground is made of: all the ground has room for (src/world/glsl/ground.ts FEET). */
export const BAND_ROUNDS = 5;
/** A round's radius, as a share of the band's length. Bigger: the far edge straighter, the band's two ends rounder. */
const BAND_ROUND = 0.18;

/**
 * The ground under the things and the trees: bare soil goes on behind the back fence in one flat
 * band, as long as the fence and `margin` m more at either hand, to half of `margin` behind the
 * farthest thing's back. Its far edge is one straight ragged line that the trees' crowns stand
 * up over, so it is seen to be level ground going on behind the field; a round under each thing
 * and each group of trees made a row of humps there that read as a hill or a wall seen from the
 * side. The ground can only go on in rounds (src/world/feet.ts): the band is a row of them, as
 * big as they can be for the ends still to be round corners and near enough to run into one edge
 * (the hollows between two are shallower than the edge is ragged).
 */
export function backdropGround(spots: readonly BackdropSpot[], margin: number, field: Pen): BackdropGround[] {
  if (spots.length === 0) return [];
  const half = field.hx + margin;
  const far = Math.min(...spots.map((p) => backdropFoot(p).z0)) - margin / 2;
  const radius = 2 * half * BAND_ROUND;
  const step = (2 * half - 2 * radius) / (BAND_ROUNDS - 1);
  return Array.from({ length: BAND_ROUNDS }, (_, i) => ({ x: field.x - half + radius + i * step, z: far + radius, radius }));
}
