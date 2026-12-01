// Where everything stands on the second level's field. No three.js. The places below are written
// for a 65 x 46 map, its fence 2.5 m in: x from -30 to 30 (right), z from -20.5 (back) to 20.5
// (front, the camera's side); fieldPlan then draws them in by DRAWN_IN, as the map now is.
// The four things stand round the field in the order a sheep comes to them (the big loop: out of a
// cloning machine, to the milk bar, to the troughs, to the wool carts), each well in from
// the fence; and the carts stand behind the troughs, so between those two a sheep goes round in a
// small loop: bare from a cart to a trough, and in full wool from there to the floor by a cart again.
//   - The cloning machines in a row at the back, left; the new lambs come out towards the front.
//     The milk bar at the left, in front of them.
//   - The troughs in a row across the field, right of the middle, a walk between two of them: the
//     first the middle one, the second left of it, the third right. A trough is a block eaten
//     from both its long sides: two rows back to back along its middle line, the one's sheep at
//     its back side (the carts'), the other's at its front. Along each row there is, the strip
//     its sheep stand in to eat is a thing on the sheep's map (`aprons`): the shortest way along
//     the troughs runs right through those that eat, and a sheep on its way walked into them; it
//     goes by behind them instead. A row's line stands well behind its sheep (`behind`), as the
//     walk between them is the way along the troughs too: room for two to pass. Hungry sheep with
//     no room in a line wait behind where the lines stand (./trough.ts waitSpots), and past
//     those in a patch left of the troughs.
//   - The wool carts behind the troughs (./vacuum.ts), one behind each, its funnel towards its
//     trough. The sheep in full wool stroll over the floor round the carts (./stroll.ts); one a
//     cart has taken the wool of goes to eat, and the troughs send it: to a place, a line, or to
//     wait.
//   - The belt runs in from the right fence by the front-right corner.
import type { Box } from '../factory/rules';
import type { MilkRow } from './milk';
import type { Rect } from './layout';
import { rowBox } from './trough';
import type { TroughRow } from './trough';

export interface Plan {
  /** The cloning machines: the middle one, how far apart, and the way the new sheep come out (the machines stand across it). `places`: each machine's own place, the first bought first, not in a row, and (dx, dz) the way its own new sheep come out. */
  clone: { x: number; z: number; gap: number; dx: number; dz: number; places?: readonly { x: number; z: number; dx?: number; dz?: number }[] };
  /** The milk bar: its middle, the way it runs, the side the sheep drink from. */
  milk: MilkRow;
  /** Every trough row, two to a trough (the first two the first trough). */
  troughs: TroughRow[];
  /** For each trough row, the strip its sheep stand in to eat: on the sheep's map while the row is there, so one walking along the troughs goes by behind those that eat, not through them. */
  aprons: Box[];
  /** A row's line stands so far behind where its sheep eat (m). */
  behind: number;
  /** Where the hungry sheep with no room in a line wait. */
  spare: Rect;
  /** The belt: its head so far in from the right fence, its line so far back from the front fence. */
  belt: { fromFence: number; fromFront: number };
  /** The wool carts (./vacuum.ts): where each stands (its middle) and the way its funnel points, the first bought first. */
  vacuums: { x: number; z: number; nx: number; nz: number }[];
  /** For each cart, the floor round it that the sheep in full wool stroll over (./stroll.ts). */
  strolls: Rect[];
}

/** What the places need: where a sheep stands from a trough's middle line, a trough's width (m). */
export interface PlanNumbers {
  eat: number;
  /** The milk bar is turned by this (rad) about its middle: 0 along the left fence, drunk at from the right; more, its drinking side comes round to the front. Left out: 0. */
  milkTurn?: number;
  /** A trough's width (m). */
  wide: number;
}

/**
 * A side of a trough: one row along the middle line through (x, z), along x or z, eaten from `out`
 * (+1: +z or +x), `long` m, `count` places `space` m apart round its middle; its line starts at
 * its lower end (`aisle` 1) or its upper end (-1).
 */
function side(x: number, z: number, along: 'x' | 'z', out: 1 | -1, long: number, count: number, space: number, eat: number, aisle: 1 | -1 = 1): TroughRow {
  const ax = along === 'x' ? 1 : 0;
  const az = 1 - ax;
  const ox = az * out;
  const oz = ax * out;
  return {
    x,
    z,
    ax,
    az,
    ox,
    oz,
    half: long / 2,
    places: Array.from({ length: count }, (_, k) => ({ x: x + ox * eat + ax * (k - (count - 1) / 2) * space, z: z + oz * eat + az * (k - (count - 1) / 2) * space })),
    heading: Math.atan2(-ox, -oz),
    aisle,
    back: HOP_FROM,
  };
}

/**
 * The troughs: blocks `long` m long (`places` places a side, `space` m apart: a sheep's width, and
 * as far apart as the cells of the trough as it is drawn, ./trough-view.ts) in a row across the
 * field, their middle line at `z`, `gap` m of walk between two. The first one's middle is at `x`;
 * the others stand `at` blocks left (-) or right of it.
 */
const TROUGHS = { x: 7.5, z: 4, long: 6.6, gap: 5.6, places: 3, space: 2, at: [0, -1, 1] };

/** The strip a row's sheep eat in reaches this far behind where they stand (m): a sheep's half length. */
const APRON = 1;
/** A row's line stands this far behind where its sheep eat (m): two sheep's widths of walk between those that eat and those in line. */
const BEHIND = 5;
/**
 * A sheep hops into its place from this far behind it (m), and back out as far: just clear of the
 * strip, where one may stand (a sheep's middle keeps a metre off a thing on its map, sheep.edgeHard).
 */
const HOP_FROM = APRON + 1.3;

/** The wool carts stand with their middles on this line across the field, behind the troughs (m). */
const CART_Z = -9.5;

/** The milk bar: its middle, by the left fence. */
export const MILK = { x: -23.5, z: 4 };

/** The milk bar, turned by `turn` rad about its middle (`mid`, default MILK). */
export function milkRow(turn: number, mid: { x: number; z: number } = MILK): MilkRow {
  const ox = Math.cos(turn);
  const oz = Math.sin(turn);
  return { x: mid.x, z: mid.z, ax: -oz, az: ox, ox, oz };
}

/**
 * The places above are for the 65 x 46 map. The map is now drawn in to level2.width x depth
 * (src/config/tune.ts) by this share, and so is where each thing stands; the things keep their sizes.
 */
export const DRAWN_IN = 0.78;

/**
 * The plan with every thing's place drawn in towards the middle by k, each the size it was (k = 1:
 * the plan itself). The troughs move as one piece, by as much as their middle moves: their rows,
 * places and strips stand as they do round it, and so do the wool carts and the floor their sheep
 * stroll over (each cart stays behind its trough, as far from its line). The milk bar moves by
 * its middle, and the patch where the hungry wait by its own.
 */
export function drawIn(plan: Plan, k: number): Plan {
  if (k === 1) return plan;
  const m = k - 1;
  // the troughs, their strips and their carts as one: moved by as much as the troughs' middle moves
  const mid = troughsMiddle(plan);
  const rx = mid.x * m;
  const rz = mid.z * m;
  const rect = (r: Rect): Rect => {
    const dx = ((r.x0 + r.x1) / 2) * m;
    const dz = ((r.z0 + r.z1) / 2) * m;
    return { x0: r.x0 + dx, x1: r.x1 + dx, z0: r.z0 + dz, z1: r.z1 + dz };
  };
  return {
    ...plan,
    clone: { ...plan.clone, x: plan.clone.x * k, z: plan.clone.z * k },
    milk: { ...plan.milk, x: plan.milk.x * k, z: plan.milk.z * k },
    troughs: plan.troughs.map((t) => ({ ...t, x: t.x + rx, z: t.z + rz, places: t.places.map((p) => ({ x: p.x + rx, z: p.z + rz })) })),
    aprons: plan.aprons.map((b) => ({ ...b, x: b.x + rx, z: b.z + rz })),
    spare: rect(plan.spare),
    vacuums: plan.vacuums.map((v) => ({ ...v, x: v.x + rx, z: v.z + rz })),
    strolls: plan.strolls.map((r) => ({ x0: r.x0 + rx, x1: r.x1 + rx, z0: r.z0 + rz, z1: r.z1 + rz })),
  };
}

/** The middle of all the troughs (of their rows' middle lines). */
export function troughsMiddle(plan: Plan): { x: number; z: number } {
  const n = plan.troughs.length || 1;
  return { x: plan.troughs.reduce((a, t) => a + t.x, 0) / n, z: plan.troughs.reduce((a, t) => a + t.z, 0) / n };
}

/** The strip a row's sheep eat in: from the trough's outer side to APRON m behind where they stand, as long as the row. */
export function apronOf(r: TroughRow, n: Pick<PlanNumbers, 'wide' | 'eat'>): Box {
  const w = n.wide / 2;
  const reach = n.eat + APRON;
  return rowBox(r, r.x + (r.ox * (w + reach)) / 2, r.z + (r.oz * (w + reach)) / 2, (reach - w) / 2);
}

/** Where everything stands, on the 65 x 46 map (layouts.ts builds on this). */
export function fullPlan(n: PlanNumbers): Plan {
  const step = TROUGHS.long + TROUGHS.gap;
  // each trough its back row (its line starts at the right end), then its front row
  const troughs = TROUGHS.at.flatMap((k) => [
    side(TROUGHS.x + k * step, TROUGHS.z, 'x', -1, TROUGHS.long, TROUGHS.places, TROUGHS.space, n.eat, -1),
    side(TROUGHS.x + k * step, TROUGHS.z, 'x', 1, TROUGHS.long, TROUGHS.places, TROUGHS.space, n.eat),
  ]);
  return {
    clone: { x: -17, z: -12, gap: 7, dx: 0, dz: 1 },
    milk: milkRow(n.milkTurn ?? 0),
    troughs,
    aprons: troughs.map((r) => apronOf(r, n)),
    behind: BEHIND,
    // (left of the troughs, a walk round their left end between, and clear of the lambs that wait at the milk bars)
    spare: { x0: -16.5, x1: -11.5, z0: 0, z1: 10 },
    belt: { fromFence: 11, fromFront: 3.5 },
    // (one behind each trough, the first behind the first: 12 m apart, each with its funnel
    // towards its trough's back row, where the sheep come off it, and clear of that row's line.
    // A funnel that points along the troughs, or away, has hardly a sheep come by before it.)
    vacuums: TROUGHS.at.map((k) => ({ x: TROUGHS.x + k * step, z: CART_Z, nx: 0, nz: 1 })),
    // (the floor before each one's funnel and beside it, from behind the lines back)
    strolls: TROUGHS.at.map((k) => ({ x0: TROUGHS.x + k * step - 6, x1: TROUGHS.x + k * step + 6, z0: CART_Z - 6.5, z1: TROUGHS.z - 7.5 })),
  };
}

/** Where everything stands: the 65 x 46 places drawn in by DRAWN_IN (all of it inside the fence but the back of the stroll patches, which the sheep cannot reach anyway). */
export function fieldPlan(n: PlanNumbers): Plan {
  return drawIn(fullPlan(n), DRAWN_IN);
}

/** A wool cart is this long (m): its ends half that before and behind its middle. */
const CART_HALF = 2.3;

/**
 * A drawn-in plan with what keeps its size kept inside the fence: a patch where sheep wait or
 * stroll as far in from it as on the 65 x 46 map (1.5 m), a cart's end half a metre (its patch moved
 * with it). On the map drawn in, the fence is 32.5 * DRAWN_IN - 2.5 m from the middle across and
 * 23 * DRAWN_IN - 2.5 m front to back.
 */
export function keepIn(p: Plan): Plan {
  const fx = 32.5 * DRAWN_IN - 2.5;
  const fz = 23 * DRAWN_IN - 2.5;
  const clip = (r: Rect): Rect => ({ x0: Math.max(r.x0, 1.5 - fx), x1: Math.min(r.x1, fx - 1.5), z0: Math.max(r.z0, 1.5 - fz), z1: Math.min(r.z1, fz - 1.5) });
  const most = fz - CART_HALF - 0.5;
  const by = p.vacuums.map((v) => Math.max(-most, Math.min(most, v.z)) - v.z);
  return {
    ...p,
    spare: clip(p.spare),
    vacuums: p.vacuums.map((v, i) => ({ ...v, z: v.z + by[i] })),
    strolls: p.strolls.map((r, i) => clip({ ...r, z0: r.z0 + (by[i] ?? 0), z1: r.z1 + (by[i] ?? 0) })),
  };
}
