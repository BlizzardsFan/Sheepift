// When the first-minute hints show, and where. Plain numbers, no three.js and no DOM
// (tests/guide-logic.test.ts).
//
// Two things to learn, in this order: draw a loop on the grass (let go to cut), then pick up a
// sheep with wool and shake it. Each hint goes for good the first time the player does the thing
// itself. A hint waits until the player has left the mouse alone for a moment, and gets out of the
// way as soon as the player presses again: it shows, it never blocks.

// (The first level has no cutting: there it is the shake, and once something has been bought,
// carrying a sheep to the stand.)

// (And, with the first steps: 'pair', carrying a sheep that has a heart to the house, before the
// stand's; 'feed', carrying a lamb to a cake, after it.)
export type Lesson = 'loop' | 'shake' | 'drag' | 'pair' | 'feed';
export const LESSONS: readonly Lesson[] = ['loop', 'shake'];
export const LEVEL1_LESSONS: readonly Lesson[] = ['shake', 'drag'];

export interface GuideTiming {
  /** Seconds after the start before the first hint may show. */
  first: number;
  /** Seconds the player must have left the mouse button alone before a hint shows (again). */
  idle: number;
  /** Seconds after one hint was learned before the next may show. */
  next: number;
  /** Seconds to fade in, and out. */
  fadeIn: number;
  fadeOut: number;
  /** Seconds to fade out when the player presses: quicker, out of the way of the first stroke. */
  yield?: number;
}

export interface GuideInput {
  /** Game seconds. */
  now: number;
  /** The player is pressing (a cut being drawn, a sheep in the hand). */
  busy: boolean;
  /** There is a sheep with wool on it that could be shown. */
  canShake: boolean;
  /** There is somewhere to carry one to, and a sheep to be carried there. */
  canDrag?: boolean;
  /** The house has a place, and there is a sheep with a heart to be carried to it. */
  canPair?: boolean;
  /** A cake has a place, and there is a lamb to be carried to it. */
  canFeed?: boolean;
  /** False: no hints at all (guide.kind 'off'); whatever shows fades out. */
  on: boolean;
}

export interface Guide {
  /** The hint being drawn (also while it fades out), or null. */
  readonly lesson: Lesson | null;
  /** 0 .. 1, how much of it shows. */
  readonly alpha: number;
  /** Seconds since it last started to show (its demonstration loops from here). */
  readonly age: number;
  /** True while it is meant to show (alpha going up or at 1). */
  readonly showing: boolean;
  readonly learned: ReadonlySet<Lesson>;
  /** The player did it: this hint goes and never comes back. */
  learn(lesson: Lesson, now: number): void;
  /** Any press of the player: hints wait `idle` seconds from the last one. */
  touch(now: number): void;
  step(dt: number, input: GuideInput, timing: GuideTiming): void;
}

export function createGuide(lessons: readonly Lesson[] = LESSONS): Guide {
  const learned = new Set<Lesson>();
  let lesson: Lesson | null = null;
  let alpha = 0;
  let age = 0;
  let showing = false;
  let lastTouch = -Infinity;
  let lastLearned = -Infinity;

  /** The first lesson not yet learned that can be shown now. */
  const wanted = (input: GuideInput): Lesson | null => {
    for (const l of lessons) {
      if (learned.has(l)) continue;
      if (l === 'loop' || (l === 'shake' && input.canShake) || (l === 'drag' && input.canDrag) || (l === 'pair' && input.canPair) || (l === 'feed' && input.canFeed)) return l;
    }
    return null;
  };

  return {
    get lesson() {
      return lesson;
    },
    get alpha() {
      return alpha;
    },
    get age() {
      return age;
    },
    get showing() {
      return showing;
    },
    learned,
    learn(l, now) {
      if (learned.has(l)) return;
      learned.add(l);
      lastLearned = now;
    },
    touch(now) {
      lastTouch = Math.max(lastTouch, now);
    },
    step(dt, input, t) {
      const { now } = input;
      if (input.busy) lastTouch = now;
      const want = input.on ? wanted(input) : null;
      // Start (or keep) showing only the lesson that is wanted, once the player is idle; a
      // different lesson waits until the one on screen has faded out.
      const calm = now >= t.first && now - lastTouch >= t.idle && now - lastLearned >= t.next;
      if (want === null || input.busy || (lesson !== null && lesson !== want)) showing = false;
      else if (!showing && calm && (lesson === null || lesson === want)) {
        if (alpha <= 0) age = 0;
        lesson = want;
        showing = true;
      }
      const out = input.busy ? (t.yield ?? t.fadeOut) : t.fadeOut;
      const rate = showing ? 1 / Math.max(t.fadeIn, 1e-3) : -1 / Math.max(out, 1e-3);
      alpha = Math.min(1, Math.max(0, alpha + rate * dt));
      age += dt;
      if (alpha <= 0 && !showing) lesson = null;
    },
  };
}

// ------------------------------------------------------------------------------------------
// Where the loop is shown: a spot of full grass, away from the sheep, inside the picture and
// clear of the counter (top right) and of the strip along the bottom.

export interface SpotQuery {
  /** Grass grade and fullness on the ground (0 grade = soil). */
  gradeAt(x: number, z: number): number;
  fullnessAt(x: number, z: number): number;
  /** Where a point on the ground is in the picture, 0..1 from the top left; null when behind the camera. */
  toScreen(x: number, z: number): [number, number] | null;
  /** The sheep, as places on the map. */
  sheep: readonly { x: number; z: number }[];
  /** Rocks, bushes and fence on the paper the loop should not run over: middle and radius, metres. */
  things?: readonly { x: number; z: number; r: number }[];
  /** Map half width and half depth, metres. */
  halfW: number;
  halfD: number;
}

export interface SpotRules {
  /** Radius of the loop, metres. */
  radius: number;
  /** Keep this many metres between the loop and any sheep. */
  sheepClear: number;
  /** Keep out of the bottom share of the picture. */
  bottom: number;
  /** Keep out of the top right corner (the counter): this share across from the right and down from the top. */
  cornerW: number;
  cornerH: number;
  /** At least this full everywhere in the loop. */
  minFull: number;
  /**
   * Keep this many metres between the loop and any of q.things. Only when no spot with grass all
   * round can keep it does the loop go nearer, at the spot farthest from them.
   */
  thingGap?: number;
}

/** The best middle for the loop, or null when no spot has grass all round. */
export function pickLoopSpot(q: SpotQuery, rules: SpotRules): [number, number] | null {
  const r = rules.radius;
  const step = Math.max(0.5, r / 2);
  let best: [number, number] | null = null;
  let bestScore = -Infinity;
  for (let z = -q.halfD + r + 0.5; z <= q.halfD - r - 0.5; z += step) {
    for (let x = -q.halfW + r + 0.5; x <= q.halfW - r - 0.5; x += step) {
      const s = scoreSpot(q, rules, x, z);
      if (s > bestScore) {
        bestScore = s;
        best = [x, z];
      }
    }
  }
  return bestScore > -Infinity ? best : null;
}

/** -Infinity where the loop may not go; otherwise higher is better (fuller, nearer the middle of the picture, farther from sheep). */
export function scoreSpot(q: SpotQuery, rules: SpotRules, x: number, z: number): number {
  const r = rules.radius;
  // grass all round, a little past the line too
  let full = 1;
  for (let ring = 0; ring <= 2; ring++) {
    const rr = (ring / 2) * r * 1.15;
    const n = ring === 0 ? 1 : 10 * ring;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const px = x + Math.cos(a) * rr;
      const pz = z + Math.sin(a) * rr;
      if (q.gradeAt(px, pz) <= 0) return -Infinity;
      full = Math.min(full, q.fullnessAt(px, pz));
    }
  }
  if (full < rules.minFull) return -Infinity;
  // on screen, out of the bottom strip and the counter's corner, the whole loop
  const sx: number[] = [];
  const sy: number[] = [];
  for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const p = q.toScreen(x + dx * 1.2, z + dz * 1.2);
    if (!p) return -Infinity;
    sx.push(p[0]);
    sy.push(p[1]);
  }
  const minX = Math.min(...sx);
  const maxX = Math.max(...sx);
  const minY = Math.min(...sy);
  const maxY = Math.max(...sy);
  if (minX < 0.04 || maxX > 0.96 || minY < 0.06 || maxY > 1 - rules.bottom) return -Infinity;
  if (maxX > 1 - rules.cornerW && minY < rules.cornerH) return -Infinity;
  // away from the sheep
  let near = Infinity;
  for (const s of q.sheep) near = Math.min(near, Math.hypot(s.x - x, s.z - z) - r);
  if (near < rules.sheepClear) return -Infinity;
  const [cx, cy] = q.toScreen(x, z)!;
  const centre = Math.hypot(cx - 0.5, (cy - 0.45) * 1.3);
  const score = full * 2 - centre * 3 + Math.min(near, 6) * 0.1;
  // clear of rocks, bushes and fence; too near one, it is only a last resort, the farther the better
  let thing = Infinity;
  for (const t of q.things ?? []) thing = Math.min(thing, Math.hypot(t.x - x, t.z - z) - t.r - r);
  if (thing < (rules.thingGap ?? 0)) return -1000 + thing * 10 + score * 0.01;
  return score;
}

// ------------------------------------------------------------------------------------------
// The loop as the hint draws it: a slightly uneven circle, a little more than once round so
// that its end crosses its start, as a real hand closes a loop.

/** Points (x, z) of the loop from its start up to `share` (0..1) of the way round. */
export function loopPoints(cx: number, cz: number, radius: number, wobble: number, share: number, count = 64, out: [number, number][] = []): [number, number][] {
  out.length = 0;
  const turns = 1.08;
  const n = Math.max(2, Math.ceil(count * Math.min(1, Math.max(0, share))));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.min(1, Math.max(0, share));
    out.push(loopAt(cx, cz, radius, wobble, t * turns));
  }
  return out;
}

/** The point `turn` of the way round (0 = the start, at the top left of the loop; 1 = once round). */
export function loopAt(cx: number, cz: number, radius: number, wobble: number, turn: number): [number, number] {
  // start at the upper left (as seen from the camera, -z is up) and go anticlockwise on screen,
  // as most people draw a circle
  const a = Math.PI * 0.75 + turn * Math.PI * 2;
  const r = radius * (1 + wobble * Math.sin(3 * a + 0.7) + wobble * 0.5 * Math.sin(5 * a + 2.1));
  // the hand that closes the loop drifts a little inwards at the end, so the end crosses the start
  const inward = 1 - 0.05 * Math.max(0, turn - 0.92) / 0.16;
  return [cx + Math.cos(a) * r * inward, cz - Math.sin(a) * r * inward];
}

/** Shapes of time: 0..1 over [a, b], clamped. */
export function span(t: number, a: number, b: number): number {
  if (b <= a) return t >= b ? 1 : 0;
  return Math.min(1, Math.max(0, (t - a) / (b - a)));
}

/** Slow in, slow out. */
export function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// ------------------------------------------------------------------------------------------
// The paper sheep in the carrying hand: one picture for each thing it is carried to, the same
// every time. To the stand and to the house it is the sheep in full wool, whatever wool the sheep
// the hint is shown on has left; to a cake it is the lamb.
export type CarriedPicture = 'full' | 'lamb';

export function carriedPicture(to: 'stand' | 'house' | 'cake'): CarriedPicture {
  return to === 'cake' ? 'lamb' : 'full';
}

// ------------------------------------------------------------------------------------------
// The house's hint is of carrying two sheep in: it shows only while there are two to carry. Sheep
// on the meadow the house would take (grown, with a heart) count, and so do those in the house
// already (one in and one with a heart outside: that one is the second to carry). With fewer the
// hint is put away, and it comes again once there are two.
export function pairEnough(onMeadow: number, inHouse: number): boolean {
  return onMeadow + inHouse >= 2;
}

// ------------------------------------------------------------------------------------------
// Which sheep the shake is shown on: the one that gives the most wool, so that a player who
// copies the hint gets a fistful of puffs and not two. Among sheep with (near enough) as much
// wool, the one nearest the middle of the picture.

export interface SheepChoice {
  id: number;
  /** Share of a full fleece, 0..1. */
  wool: number;
  /** -Infinity where it may not be shown (off screen, under the counter or the strip); otherwise higher = nearer the middle. */
  view: number;
}

/**
 * The sheep to shake, or null when none has at least `minWool` of a fleece in a place it can be
 * shown. Wool counts first: shares within `tie` of the most are treated as the same, and then the
 * view decides.
 */
export function pickSheep(choices: readonly SheepChoice[], minWool: number, tie = 0.02): number | null {
  let most = -Infinity;
  for (const c of choices) if (c.view > -Infinity && c.wool >= minWool) most = Math.max(most, c.wool);
  if (most === -Infinity) return null;
  let best: number | null = null;
  let bestView = -Infinity;
  for (const c of choices) {
    if (c.view === -Infinity || c.wool < minWool || c.wool < most - tie) continue;
    if (best === null || c.view > bestView) {
      best = c.id;
      bestView = c.view;
    }
  }
  return best;
}

// ------------------------------------------------------------------------------------------
// The loop is shown in rounds. Each round starts on a new spot (picked then, as the sheep are
// then); a round with no spot to be had shows nothing and the next one tries again. A sheep that
// walks into the loop while it is being shown fades that round out, and a new one starts at once
// on a new spot.

export interface LoopRounds {
  /** Seconds into the round being shown. */
  readonly t: number;
  /** 1 while the round shows; down to 0 as a round fades out because a sheep walked in. */
  readonly fade: number;
  /** Start again from a first round (a new appearance of the hint). */
  restart(): void;
  /**
   * Move on by `dt`. `inside`: a sheep is in the loop now. Returns true when a new round starts
   * and its spot should be picked now.
   */
  step(dt: number, period: number, fadeTime: number, inside: boolean): boolean;
}

export function createLoopRounds(): LoopRounds {
  let t = 0;
  let fading: number | null = null;
  let fresh = true;
  return {
    get t() {
      return t;
    },
    get fade() {
      return fading === null ? 1 : 1 - fading;
    },
    restart() {
      t = 0;
      fading = null;
      fresh = true;
    },
    step(dt, period, fadeTime, inside) {
      if (fresh) {
        fresh = false;
        return true;
      }
      t += dt;
      if (fading !== null) {
        fading += dt / Math.max(1e-3, fadeTime);
        if (fading < 1) return false;
        fading = null;
        t = 0;
        return true;
      }
      if (t >= period) {
        t -= period * Math.floor(t / period);
        return true;
      }
      if (inside) fading = 0;
      return false;
    },
  };
}

/** True when any of the sheep (place and body radius) reaches into a loop of `radius` round (cx, cz), give or take `slack` metres. */
export function sheepInLoop(cx: number, cz: number, radius: number, slack: number, sheep: readonly { x: number; z: number; r: number }[]): boolean {
  for (const s of sheep) if (Math.hypot(s.x - cx, s.z - cz) - s.r < radius + slack) return true;
  return false;
}
