// What became of a sheep the hand let go of: where it went down, or which of the things on the
// meadow has it. Watched from outside (the hand and the stations know nothing of it).
// Plain numbers (tests/market-log.test.ts).

export interface Drag {
  id: number;
  /** The station that has it now ('stand', 'house', ...), or 'ground'. */
  to: string;
  /** Where it was picked up, and where it is now. */
  fromX: number;
  fromZ: number;
  x: number;
  z: number;
}

export interface DragDeps {
  /** The sheep in the hand, or null. */
  held(): number | null;
  /** Still in the hand's care (falling, flying back). */
  busy(id: number): boolean;
  /** The name of the station that has it, or null. */
  owner(id: number): string | null;
  spot(id: number): { x: number; z: number } | null;
}

/** Seconds a sheep let go of may take to get where it is going. */
const WATCH = 2;

export function createDragWatch(deps: DragDeps, done: (drag: Drag) => void): { step(dt: number): void } {
  let held: number | null = null;
  let from = { x: 0, z: 0 };
  const going: { id: number; t: number; fromX: number; fromZ: number }[] = [];
  return {
    step(dt) {
      const now = deps.held();
      if (now !== held) {
        if (held !== null) going.push({ id: held, t: 0, fromX: from.x, fromZ: from.z });
        if (now !== null) {
          const at = deps.spot(now);
          from = at ? { x: at.x, z: at.z } : { x: 0, z: 0 };
          // (caught again before it got anywhere)
          const i = going.findIndex((g) => g.id === now);
          if (i >= 0) going.splice(i, 1);
        }
        held = now;
      }
      for (let i = going.length - 1; i >= 0; i--) {
        const g = going[i];
        g.t += dt;
        const owner = deps.owner(g.id);
        if (owner === null && deps.busy(g.id) && g.t < WATCH) continue;
        going.splice(i, 1);
        const at = deps.spot(g.id);
        if (!at) continue;
        done({ id: g.id, to: owner ?? 'ground', fromX: g.fromX, fromZ: g.fromZ, x: at.x, z: at.z });
      }
    },
  };
}
