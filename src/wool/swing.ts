// How fast a held sheep's body went in the swing that just ended, for the wool a shake throws off.
// The shake is told apart on the pointer turning back (src/sheep/shake.ts); by then the body,
// a little behind the hand, is already slowing down, so the speed of that one moment would throw
// the wool far too gently. This keeps the fastest moment of the last stretch instead.
// Plain numbers, no three.js (tests/wool-swing.test.ts).

/** The body's speed on the map, world m/s. */
export interface SwingSpeed {
  vx: number;
  vz: number;
}

export interface SwingMemory {
  /** Where the sheep is drawn on the map this tick (x, z metres) and the game time. */
  note(id: number, x: number, z: number, now: number): void;
  /**
   * The swing that just ended, as one speed: as fast as the body went at its fastest, on the way it
   * went over the swing as a whole (what it travelled). The swing is everything since the last take,
   * within the last `window` s, after the leap under the hand as it is picked up and after the body
   * last stood still for `STILL_FOR` s. Then forgets it. Nothing to go on: 0, 0.
   */
  take(id: number): SwingSpeed;
}

interface Track {
  x: number;
  z: number;
  t: number;
  /** When it was picked up (the first note after a gap). */
  from: number;
  /** Speeds lately, oldest first. */
  seen: { t: number; vx: number; vz: number }[];
}

/** A gap this long between two notes: picked up afresh, not a speed. */
const STALE = 0.12;
/** Slower than this (m/s) for STILL_FOR s, it stood still: the swing started after. */
const STILL = 0.5;
const STILL_FOR = 0.1;
/** For this long after it is picked up the body leaps under the hand: that is no swing. */
const SETTLE = 0.15;

export function createSwingMemory(window = 0.4): SwingMemory {
  const tracks = new Map<number, Track>();
  return {
    note(id, x, z, now) {
      const k = tracks.get(id);
      if (!k || now - k.t > STALE || now < k.t) {
        tracks.set(id, { x, z, t: now, from: now, seen: [] });
        return;
      }
      const dt = now - k.t;
      if (dt <= 0) return;
      k.seen.push({ t: now, vx: (x - k.x) / dt, vz: (z - k.z) / dt });
      while (k.seen.length > 0 && now - k.seen[0].t > window) k.seen.shift();
      k.x = x;
      k.z = z;
      k.t = now;
    },
    take(id) {
      const k = tracks.get(id);
      let best = { vx: 0, vz: 0 };
      let top = 0;
      if (k) {
        let dx = 0;
        let dz = 0;
        let stillSince = Infinity;
        for (let i = k.seen.length - 1; i >= 0; i--) {
          const s = k.seen[i];
          if (s.t <= k.from + SETTLE) break;
          const v = Math.hypot(s.vx, s.vz);
          if (v < STILL) {
            if (stillSince === Infinity) stillSince = s.t;
            if (stillSince - s.t >= STILL_FOR) break;
          } else stillSince = Infinity;
          const dt = i > 0 ? s.t - k.seen[i - 1].t : 0;
          dx += s.vx * dt;
          dz += s.vz * dt;
          top = Math.max(top, v);
        }
        const far = Math.hypot(dx, dz);
        if (far > 1e-6) best = { vx: (dx / far) * top, vz: (dz / far) * top };
        k.seen.length = 0;
      }
      return best;
    },
  };
}
