// Is the hand shaking the sheep? Fed the pointer's screen position over time; a shake is one swing
// of the hand that went far enough, fast enough, and turned back. Any direction counts: left and
// right, up and down, diagonally, or changing from one to another mid shake. No DOM and no three in
// here (tests/sheep-shake.test.ts); src/sheep/grab.ts feeds it pointer events.
//
// Lenient on purpose: a casual wiggle should already count. A swing is counted at the moment it
// turns back, so out-back-out is two shakes and every turn gets its puff of wool.
// Times are the pointer events' own (seconds): this measures how fast the hand moves, not game time.
//
// A swing's direction is fixed once the hand is TURN_SLOP px from where the swing began; from then on
// only the distance and speed along that direction count. A turn is the hand coming TURN_SLOP px back
// along it (the next swing runs straight back), or going a swing's travel off to the side without
// getting any farther (the next swing runs the way the hand went, so left-right can become up-down).

export interface ShakeParams {
  /** Peak speed a swing needs, CSS px per second. */
  speed: number;
  /** Distance a swing needs from where it started to where it turned, CSS px. */
  travel: number;
  /** Shortest time between two shakes, seconds. */
  gap: number;
}

/** A turn is only a turn once the hand is this many px back from the far end (pointer jitter). */
export const TURN_SLOP = 3;
/** Speeds are measured over at least this long, seconds, so two events a millisecond apart do not make a spike. */
const MIN_DT = 0.006;

export interface ShakeDetector {
  /** One pointer sample: time in seconds, x and y in CSS px (y defaults to 0). True if it completes a shake. */
  feed(t: number, x: number, y?: number): boolean;
  /** Forget the current swing (a new press). */
  reset(): void;
  /** Shakes counted since the last reset. */
  readonly count: number;
}

export function createShakeDetector(params: () => ShakeParams): ShakeDetector {
  let started = false;
  /** The swing in progress: its direction (a unit vector; 0, 0 = not picked yet), where it began, how far along it got, its peak speed. */
  let dx = 0;
  let dy = 0;
  let fromX = 0;
  let fromY = 0;
  /** Farthest distance along the direction so far, and where the hand was then. */
  let far = 0;
  let farX = 0;
  let farY = 0;
  let peak = 0;
  /** The sample speeds are measured against. */
  let refT = 0;
  let refX = 0;
  let refY = 0;
  let lastShake = -Infinity;
  let count = 0;

  return {
    get count() {
      return count;
    },
    reset() {
      started = false;
      dx = dy = 0;
      peak = 0;
      lastShake = -Infinity;
      count = 0;
    },
    feed(t, x, y = 0) {
      if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      if (!started) {
        started = true;
        fromX = farX = refX = x;
        fromY = farY = refY = y;
        refT = t;
        dx = dy = 0;
        far = 0;
        peak = 0;
        return false;
      }
      const dt = t - refT;
      let vx = 0;
      let vy = 0;
      if (dt >= MIN_DT) {
        vx = (x - refX) / dt;
        vy = (y - refY) / dt;
        refT = t;
        refX = x;
        refY = y;
      }
      if (dx === 0 && dy === 0) {
        const len = Math.hypot(x - fromX, y - fromY);
        if (len >= TURN_SLOP) {
          dx = (x - fromX) / len;
          dy = (y - fromY) / len;
          far = len;
          farX = x;
          farY = y;
        }
        peak = Math.max(peak, Math.hypot(vx, vy));
        return false;
      }
      const along = (x - fromX) * dx + (y - fromY) * dy;
      const v = vx * dx + vy * dy;
      if (along > far) {
        // Still going the same way.
        far = along;
        farX = x;
        farY = y;
        if (v > 0) peak = Math.max(peak, v);
        return false;
      }
      // No headway. A turn once the hand is TURN_SLOP back from the far end, or once it has gone a
      // whole swing's travel off sideways (left-right turning into up-down). On a line only the first
      // can happen, which is the old left-right rule.
      const back = far - along;
      const off = Math.hypot(x - farX, y - farY);
      if (back < TURN_SLOP && off < params().travel) return false;
      // Turned: was the swing that just ended a shake?
      const p = params();
      const shook = far >= p.travel && peak >= p.speed && t - lastShake >= p.gap;
      if (shook) {
        lastShake = t;
        count++;
      }
      // The next swing starts at the far end: straight back along the same line if the hand came
      // back (so a circle turns twice a lap, as it did side to side), else along where it went.
      fromX = farX;
      fromY = farY;
      if (back >= TURN_SLOP) {
        dx = -dx;
        dy = -dy;
        far = back;
      } else {
        dx = (x - fromX) / off;
        dy = (y - fromY) / off;
        far = off;
      }
      farX = x;
      farY = y;
      peak = Math.max(0, vx * dx + vy * dy);
      return shook;
    },
  };
}
