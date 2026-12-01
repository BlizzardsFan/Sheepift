// Whether a truck is DRAWN standing at each store's bay. The rules may have sent a full truck off
// while the one drawn still stands there for the last of its load to come up the loading belt
// (./scene/trucks.ts); the bubble over a full store (./hud/full.ts) says "waiting for the truck" only
// while no truck is drawn there either. The picture of the trucks notes it every frame.
//
// No three.js, no DOM.
import type { TruckName } from './api';

const atBay: Record<TruckName, boolean> = { wool: false, cans: false };

/** A truck of this kind is drawn standing at its bay now, or not (./scene/trucks.ts, every frame). */
export function noteTruckAtBay(kind: TruckName, yes: boolean): void {
  atBay[kind] = yes;
}

/** Is a truck of this kind drawn standing at its bay (false while nothing draws the trucks). */
export function truckDrawnAtBay(kind: TruckName): boolean {
  return atBay[kind];
}
