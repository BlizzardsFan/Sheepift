// Where the wool and the cans part, as the picture needs it (read only, no three.js): which thing
// comes to the arm next, how far off it is, and the one that went past it last. The rules turn a
// thing square off at the parting point (the end of the first stretch of its belt to its store);
// the picture draws a gate there whose arm a thing meets a little before that point and slides off
// a little after it, so where "past the arm" is comes in as a number.
import type { Level3Good } from './api';
import { routeLength, type Level3Layout } from './layout';

/** Which way the arm turns (three.js rotation.y; the arm lies along -x from its hinge): wool +1 (its tip to the front, shutting the can store's way), cans -1. */
export type SortSide = 1 | -1;

export interface SortNext {
  id: number;
  kind: 'wool' | 'cans';
  side: SortSide;
  /** Metres along its way from the parting point: less than 0 before it (on the gather belt or the stretch the two belts to the stores share), more after. */
  at: number;
  /** Seconds till it is at the parting point at the belts' speeds if nothing holds it (0 or less: there or past it). */
  secs: number;
  /** Held where it is now. */
  waiting: boolean;
}

export interface SortLast {
  id: number;
  kind: 'wool' | 'cans';
  side: SortSide;
  /** Metres past the mark it is now (0 or more). */
  past: number;
}

export interface SortLook {
  /** The nearest thing that is not past the mark yet; null with nothing on the gather belt or the belts to the stores before it. */
  next: SortNext | null;
  /**
   * The thing that went past the mark most recently, of those still on their belts to the stores
   * (the least past: both belts run at one speed); null when none is. Once it is in its store the
   * one before it, if still on its belt, shows here again.
   */
  last: SortLast | null;
}

/** Wool +1, cans -1. */
export function sortSide(kind: 'wool' | 'cans'): SortSide {
  return kind === 'wool' ? 1 : -1;
}

/** How far along a belt to a store the parting point is (both belts share that first stretch), metres. */
export function partAlong(layout: Level3Layout): number {
  const w = layout.toStore.wool;
  return Math.hypot(w[1].x - w[0].x, w[1].z - w[0].z);
}

/**
 * Where everything on the gather belt and the belts to the stores is, as metres from the parting
 * point along its way (less than 0 before it), and of those the next not yet `mark` metres past
 * it and the last that is. `speeds` are the gather belt's and the belts to the stores' (m/s, the
 * rules' `gatherSpeed` and `storeSpeed`).
 */
export function sortLook(goods: readonly Level3Good[], layout: Level3Layout, speeds: { gather: number; store: number }, mark: number): SortLook {
  const part = partAlong(layout);
  const gatherEnd = layout.gather.map(routeLength);
  let next: SortNext | null = null;
  let last: SortLast | null = null;
  for (const g of goods) {
    let at: number;
    let secs: number;
    if (g.on === 'toStore') {
      at = g.s - part;
      secs = -at / Math.max(1e-6, speeds.store);
    } else if (g.on === 'gather') {
      const left = (gatherEnd[g.seg] ?? 0) - g.s;
      at = -left - part;
      secs = left / Math.max(1e-6, speeds.gather) + part / Math.max(1e-6, speeds.store);
    } else continue;
    if (at < mark) {
      if (!next || at > next.at) next = { id: g.id, kind: g.kind, side: sortSide(g.kind), at, secs, waiting: g.waiting };
    } else if (!last || at - mark < last.past) last = { id: g.id, kind: g.kind, side: sortSide(g.kind), past: at - mark };
  }
  return { next, last };
}
