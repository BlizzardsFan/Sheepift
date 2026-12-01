// A sheep of the second level that walks up to the fence or a thing and is brought to a stop by
// it (the sheep's own steering brakes it there, ../sheep/sim.ts) does not just stand: it looks
// away from it, to the side with more room (the glance, ../sheep/anim.ts: its head turns and it
// ducks a little), as if it had found its way blocked. Once in a while, not every time it comes
// near. Plain numbers, no three.

export interface WallLookNumbers {
  /** Going at least this fast (m/s) ... */
  from: number;
  /** ... and within `within` s down to no more than this (m/s) ... */
  to: number;
  within: number;
  /** ... with what is right before it (`ahead` m along its heading, times its size) off where it may stand: it was stopped by that. */
  ahead: number;
  /** It looks away this far (rad); not again for so long (s). */
  yaw: number;
  rest: number;
}

export interface WallSheep {
  id: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  scale: number;
  /** In the hand, or a thing's (a trough, a cart, a hop): nothing to do here. */
  busy: boolean;
}

export interface WallLook {
  /** One step: the sheep as they are now; `room(x, z)` how far a spot is inside where they may stand (m; below 0: off it). Calls look(id, yaw) for each that looks away. */
  step(t: number, flock: readonly WallSheep[], room: (x: number, z: number) => number, look: (id: number, yaw: number) => void): void;
}

export function createWallLook(num: () => WallLookNumbers): WallLook {
  /** Each sheep's speed lately (time, m/s), and when it last looked away. */
  const seen = new Map<number, { t: number; speed: number }[]>();
  const looked = new Map<number, number>();
  return {
    step(t, flock, room, look) {
      const n = num();
      const here = new Set<number>();
      for (const s of flock) {
        here.add(s.id);
        if (s.busy) {
          seen.delete(s.id);
          continue;
        }
        const past = seen.get(s.id) ?? [];
        past.push({ t, speed: Math.abs(s.speed) });
        while (past.length > 0 && t - past[0].t > n.within) past.shift();
        seen.set(s.id, past);
        if (Math.abs(s.speed) > n.to || t - (looked.get(s.id) ?? -Infinity) < n.rest) continue;
        if (!past.some((p) => p.speed >= n.from)) continue;
        const reach = n.ahead * Math.max(s.scale, 0.3);
        const sx = Math.sin(s.heading);
        const sz = Math.cos(s.heading);
        if (room(s.x + sx * reach, s.z + sz * reach) >= 0) continue;
        // (away from it: to the side with more room)
        const left = room(s.x + sz * reach, s.z - sx * reach);
        const right = room(s.x - sz * reach, s.z + sx * reach);
        look(s.id, left >= right ? n.yaw : -n.yaw);
        looked.set(s.id, t);
        seen.delete(s.id);
      }
      for (const id of [...seen.keys()]) if (!here.has(id)) seen.delete(id);
    },
  };
}
