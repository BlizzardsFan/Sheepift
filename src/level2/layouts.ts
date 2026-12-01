// Where the second level's things stand: every machine, trough, cart and the milk bar in a place of
// its own (HOME), written for the map as it is (50.5 x 36: 45.5 x 31 m inside the fence). The
// places can be moved by hand on the page (./place.ts); what is written here is what was put
// down so and tidied: alike at the left and the right of the field. The page's older rows
// (./plans.ts fieldPlan) are kept to put beside it: ?variant=layout=rows.
//
// What the things ask of their places (the rules', not this file's; ./place-rules.ts checks them):
//   - a cloning machine's lambs come out the way it faces; the floor behind it that the camera
//     does not see is nobody's (./layout.ts behindThings);
//   - a trough is eaten from both its long sides, and each side's line stands 8.3 m from its
//     middle, three more rows of the hungry behind that where the floor is open: a line needs
//     open floor inside the fence;
//   - a cart catches whoever comes within its funnel's reach (4 m) before its lip, so no line
//     stands there, and the lambs do not wait there for the milk bar;
//   - the lambs wait in a patch before the milk bar, clear of the lines and of the things;
//   - the belt comes in from the right fence along the front (./belt.ts).
// What was measured (a game played to the belt, three seeds): 254, 258 and 292 s with the things
// where HOME has them, 234, 240 and 240 s in the older rows.
import { moreLevels } from './more';
import type { Rect } from './layout';
import { apronOf, DRAWN_IN, fieldPlan, fullPlan, milkRow } from './plans';
import type { Plan, PlanNumbers } from './plans';
import type { TroughRow } from './trough';

/** A spot on the floor. */
interface At {
  x: number;
  z: number;
}

/** The ways a thing may face: along the field, across it, or half way between two of those. */
const R = Math.SQRT1_2;
export const WAYS = {
  front: { nx: 0, nz: 1 },
  back: { nx: 0, nz: -1 },
  left: { nx: -1, nz: 0 },
  right: { nx: 1, nz: 0 },
  'front-left': { nx: -R, nz: R },
  'front-right': { nx: R, nz: R },
  'back-left': { nx: -R, nz: -R },
  'back-right': { nx: R, nz: -R },
};
export type Way = keyof typeof WAYS;

/**
 * A trough: its middle, and how it is turned: across the field, eaten from the back and the front
 * (left out); front to back, eaten from the left and from the right (true); or askew, half way
 * between the two: 45, its far end to the left and its near end to the right, or 135, the other
 * way. `mirror`: its two lines start at the other ends, as in a mirror: for one that stands as
 * another's mirror image across the field.
 */
export interface Trough extends At {
  turn?: boolean | 45 | 135;
  mirror?: boolean;
}

/** A wool cart: its middle, and the way its funnel points. `stroll`: the floor those in full wool stroll over for it (default: round it, strollRound). */
export interface Cart extends At {
  to: Way;
  stroll?: Rect;
}

/** A cloning machine: its middle, and the way it faces (its lambs come out there; default the front; never the back, where its door would not be seen). */
export interface Machine extends At {
  to?: 'front' | 'left' | 'right' | 'front-left' | 'front-right';
}

/** The milk bar: its middle (grown, it is as much longer at each end), and how it is turned (rad: 0 along the left fence, drunk at from the right; a quarter turn, from the front). */
export interface Bar extends At {
  turn: number;
}

/** Every thing in a place of its own, on the map as it is. */
export interface Laid {
  /** The troughs: the first bought, the second, the third. */
  troughs: readonly Trough[];
  /** The wool carts, the first bought first. */
  carts: readonly Cart[];
  /** The cloning machines, the first bought first. */
  clones: readonly Machine[];
  /** The milk bar. */
  bar: Bar;
  /** Where the hungry with no room anywhere else wait. */
  spare: Rect;
}

/** The fence, from the middle of the map as it is (m). */
const FENCE = { x: 32.5 * DRAWN_IN - 2.5, z: 23 * DRAWN_IN - 2.5 };
/** A cart's ends are this far before and behind its middle (m). */
const CART_HALF = 2.3;
/** With less floor than this between a cart's back end and the fence behind it (m), nobody strolls there: one in full wool had its head in the fence. */
const BEHIND_MOST = 4.5;

/**
 * The floor round a cart that those in full wool stroll over: 6 m to each side of it across the
 * way its funnel points, from 6.5 m behind its middle to 6 m before it (askew: 6 m all round it),
 * and no nearer the fence than 1.5 m. Not behind a cart that stands with its back near the fence.
 */
export function strollRound(c: Cart): Rect {
  const { nx, nz } = WAYS[c.to];
  const clip = (r: Rect): Rect => ({ x0: Math.max(r.x0, 1.5 - FENCE.x), x1: Math.min(r.x1, FENCE.x - 1.5), z0: Math.max(r.z0, 1.5 - FENCE.z), z1: Math.min(r.z1, FENCE.z - 1.5) });
  if (nx !== 0 && nz !== 0) return clip({ x0: c.x - 6, x1: c.x + 6, z0: c.z - 6, z1: c.z + 6 });
  // (how far it is from the cart's back end to the fence behind it)
  const end = { x: c.x - nx * CART_HALF, z: c.z - nz * CART_HALF };
  const room = nx !== 0 ? FENCE.x + nx * end.x : FENCE.z + nz * end.z;
  const back = room < BEHIND_MOST ? CART_HALF : 6.5;
  const xs = [c.x - nx * back - nz * 6, c.x + nx * 6 + nz * 6];
  const zs = [c.z - nz * back - nx * 6, c.z + nz * 6 + nx * 6];
  return clip({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
}

export function laidPlan(n: PlanNumbers, o: Laid): Plan {
  const base = fullPlan(n);
  // (the page's troughs, two rows each: each trough moved to its own place and turned as it is
  // told: a quarter, its back row then the left one, or half that either way)
  const R = Math.SQRT1_2;
  /** A step (u, v) from a trough's middle as the page has it, for trough `k` as it is laid. */
  const laid = (k: number, u: number, v: number): [number, number] => {
    const t = o.troughs[k];
    if (t.mirror) u = -u;
    if (t.turn === true) return [v, u];
    if (t.turn === 45) return [(u - v) * R, (u + v) * R];
    if (t.turn === 135) return [-(u + v) * R, (u - v) * R];
    return [u, v];
  };
  const troughs: TroughRow[] = base.troughs.map((r, i) => {
    const k = i >> 1;
    const from = base.troughs[i - (i % 2)];
    const to = o.troughs[k];
    const at = (p: { x: number; z: number }): { x: number; z: number } => {
      const [u, v] = laid(k, p.x - from.x, p.z - from.z);
      return { x: to.x + u, z: to.z + v };
    };
    const [ax, az] = laid(k, r.ax, r.az);
    const [ox, oz] = laid(k, r.ox, r.oz);
    return { ...r, ...at(r), ax, az, ox, oz, heading: Math.atan2(-ox, -oz), places: r.places.map(at) };
  });
  const aprons = troughs.map((r) => apronOf(r, n));
  return {
    ...base,
    clone: { ...base.clone, x: o.clones[0].x, z: o.clones[0].z, places: o.clones.map((c) => ({ x: c.x, z: c.z, dx: WAYS[c.to ?? 'front'].nx, dz: WAYS[c.to ?? 'front'].nz })) },
    milk: milkRow(o.bar.turn, o.bar),
    troughs,
    aprons,
    spare: o.spare,
    vacuums: o.carts.map((c) => ({ x: c.x, z: c.z, ...WAYS[c.to] })),
    strolls: o.carts.map((c) => c.stroll ?? strollRound(c)),
  };
}

/**
 * Where the things stand. Two machines in the back corners, each facing half way in towards the
 * middle; the milk bar in the middle of the field, drunk at from the front; the first trough
 * behind it, front to back (across the field its back line would stand outside the fence and
 * its front line on the bar); the other two at the left and the right, askew, the one the other's
 * mirror image; a cart at each side behind those, its funnel half way in (the first bought at the right,
 * the second at the left), and the third at the front, facing back.
 */
export const HOME: Laid = {
  troughs: [{ x: 0, z: -9.3, turn: true }, { x: -13.6, z: 1.2, turn: 135, mirror: true }, { x: 13.6, z: 1.2, turn: 45 }],
  carts: [{ x: 11.6, z: -6.2, to: 'front-left' }, { x: -11.6, z: -6.2, to: 'front-right' }, { x: 0, z: 12.2, to: 'back' }],
  clones: [{ x: -19.65, z: -12.4, to: 'front-right' }, { x: 19.65, z: -12.4, to: 'front-left' }],
  bar: { x: 0, z: 0.2, turn: Math.PI / 2 },
  spare: { x0: 4, x1: 8, z0: 0, z1: 3 },
};

/** With ?variant=l2more=on (./more.ts) the third cloning machine: at the left side, facing in. */
export const THIRD_CLONE: Machine = { x: -19.65, z: -2.6, to: 'right' };

/** The page's plan: the things where HOME has them (and the third machine with l2more). */
export function homePlan(n: PlanNumbers): Plan {
  return laidPlan(n, moreLevels() ? { ...HOME, clones: [...HOME.clones, THIRD_CLONE] } : HOME);
}

/** Other plans to put beside it, by name: the rows the page had before. */
export const LAYOUTS: Record<string, (n: PlanNumbers) => Plan> = { rows: fieldPlan };

/** The layout ?variant=layout= names, or null (also for a name there is none of). */
export function layoutVariant(search: string): string | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'layout' && Object.hasOwn(LAYOUTS, setting)) return setting;
    }
  }
  return null;
}

/** The plan of that name; the page's own without one. */
export function layoutNamed(name: string | null | undefined): (n: PlanNumbers) => Plan {
  return (name && Object.hasOwn(LAYOUTS, name) && LAYOUTS[name]) || homePlan;
}
