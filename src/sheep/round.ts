// Coming down round what stands on the map: a sheep let go from up over a thing goes out past it
// before it comes down beside it, never through it. The hand (./grab.ts GrabHandle.floor) and the
// things' hops (../host/index.ts StationDeps.floor) both do it, with what a level says stands where.
// No three in here.

/**
 * What stands on the map that a sheep in the air is held over and comes down round: how high
 * (metres) its feet have to be at (x, z). With where it will come down (toX, toZ): only what it is
 * over on its way there, not what it will stand beside.
 */
export type HandFloor = (id: number, x: number, z: number, toX?: number, toZ?: number) => number;

/** Out past it so much faster than down: its way over the map at u of the time is 1 - (1 - u)^OUT_FIRST of it. */
export const OUT_FIRST = 3;

/** How much of its way over the map a sheep coming down round something has gone at u of the time. */
export function outFirst(u: number): number {
  return 1 - (1 - u) ** OUT_FIRST;
}
