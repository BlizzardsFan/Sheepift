// The moment a sheep ducks before it hops into a thing on the second level (no three.js).
// Whatever sends it in takes it (stations.seize) where it stands and asks for it here; it is
// pressed down little by little for `time` s, its feet on the ground, then it goes. Taken by the
// hand meanwhile, it is let be. With `time` 0 (level2.hopCrouch, as it is) it does not duck.
//
//   ?variant=hopin=crouch   it stands still and ducks CROUCH_TIME s before it hops in
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import type { SheepSim } from '../sheep/sim';
import { parseVariants } from '../world/variant';

/** Seconds a sheep ducks with ?variant=hopin=crouch. */
export const CROUCH_TIME = 0.12;

/** The duck ?variant=hopin=crouch asks for, seconds; null: as level2.hopCrouch has it. */
export function crouchVariant(search: string): number | null {
  return parseVariants(search).hopin === 'crouch' ? CROUCH_TIME : null;
}

export interface CrouchNumbers {
  /** Seconds it ducks before a hop in (0: it does not). */
  time: number;
  /** Pressed down by this share of its height at the end. */
  deep: number;
}

export interface Crouch {
  /** Does it stand still enough to duck now? One still walking is stopped. (Always, with no duck.) */
  still(id: number): boolean;
  /** `owner` has taken the sheep where it stands: it ducks, then `go`. With no duck, `go` at once. */
  start(id: number, owner: Station, go: () => void): void;
  /** Once a frame, before the stations. */
  step(dt: number): void;
  reset(): void;
}

/** Slower than this (m/s) it stands. */
const STILL = 0.3;

export function createCrouch(deps: { sim: () => SheepSim; stations: StationHost; num: () => CrouchNumbers }): Crouch {
  const ducking = new Map<number, { owner: Station; t: number; go: () => void }>();
  return {
    still(id) {
      if (!(deps.num().time > 0)) return true;
      const sim = deps.sim();
      const s = sim.get(id);
      if (!s || Math.abs(s.speed) < STILL) return true;
      sim.trip(id, null);
      sim.stand(id, 0.5);
      return false;
    },
    start(id, owner, go) {
      if (!(deps.num().time > 0)) return go();
      ducking.set(id, { owner, t: 0, go });
    },
    step(dt) {
      if (ducking.size === 0) return;
      const n = deps.num();
      for (const [id, d] of [...ducking]) {
        // (the hand has it, or something else: no hop)
        if (deps.stations.ownerOf(id) !== d.owner) {
          ducking.delete(id);
          continue;
        }
        d.t += dt;
        const u = n.time > 0 ? Math.min(1, d.t / n.time) : 1;
        // (quickly at first, slower into the stop)
        deps.stations.pose(id, { squash: -n.deep * (1 - (1 - u) * (1 - u)) });
        if (u < 1) continue;
        ducking.delete(id);
        d.go();
      }
    },
    reset() {
      ducking.clear();
    },
  };
}
