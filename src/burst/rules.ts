// The end of the first level: something under a cloth at the paper's edge; the cloth goes, a wind
// sweeps the meadow, every sheep's wool fills up as it passes, and all of it bursts at once, fills
// the picture and goes to the counter. What happens when, and to which sheep. Plain numbers, no
// three.js (tests/burst-rules.test.ts); ./index.ts draws it.
//
// none -> up (it is there, and pushes now and then) -> paid (the cloth may be pulled) -> wind ->
// stop (everything holds still) -> burst -> covered (nothing but wool: the next level could be put
// under it here) -> open (the wool leaves) -> joy -> over
import type { StationPose } from '../host/api';

export type BurstPhase = 'none' | 'up' | 'paid' | 'wind' | 'stop' | 'burst' | 'covered' | 'open' | 'over';

export interface BurstTimes {
  /** Paid for and nobody pulls: it goes by itself after this long. */
  auto: number;
  /** The wind sets off so long after the cloth is off, goes so fast (m/s). */
  windWait: number;
  windSpeed: number;
  /** Its wool pops out in so many goes, each this long; the last one full waits so long (trembling) for the stop. */
  steps: number;
  layer: number;
  full: number;
  /** Everything stands still. */
  stop: number;
  /** From the burst until the picture is full, and how long it stays so. */
  cover: number;
  hold: number;
  /** The wool leaves over this long, a ball flies this long to the counter. */
  drain: number;
  fly: number;
  /** The shorn sheep hop: after the picture opens, how often, how long a hop. */
  joyWait: number;
  joyHops: number;
  joyTime: number;
}

export interface Blown {
  id: number;
  x: number;
  z: number;
  heading: number;
  /** The way it turns to (towards the cloth, and us), and when it began to (seconds after the cloth went). */
  face: number;
  at: number;
  /** When the wind is there, seconds after the cloth went; and when its wool is all full. */
  hitAt: number;
  fullAt: number;
  /** Layers on it as the wind came, and full; how often it pops. */
  from: number;
  most: number;
  steps: number;
  /** Seconds a layer takes on this one. */
  layer: number;
  /** How often it has popped so far. */
  pops: number;
  hit: boolean;
  /** Away from the cloth, unit. */
  dx: number;
  dz: number;
  own: number;
}

export type BurstBeat =
  /** The thing under the cloth came up; it pushed; the cloth went. */
  | 'show'
  | 'push'
  | 'fly'
  /** A layer popped out on a sheep (id), its wool is all full. */
  | 'layer'
  | 'full'
  /** All of them: everything stops; the burst; the picture is full; it opens; the last is in. */
  | 'stop'
  | 'pop'
  | 'covered'
  | 'open'
  | 'over';

export interface BurstDeps {
  times(): BurstTimes;
  /** Where the cloth is. */
  place(): { x: number; z: number };
  /** Every sheep there is. */
  flock(): readonly { id: number; x: number; z: number; heading: number }[];
  /** Take a sheep, wherever it is (false: not yet, it is in the air or in the hand); let it go again. */
  seize(id: number): boolean;
  letGo(id: number): void;
  /** Layers of wool on it, and the most it is shown with. */
  layers(id: number): { now: number; most: number };
  /** All the wool it could carry comes off: its worth. */
  take(id: number): number;
  beat(what: BurstBeat, id?: number): void;
  /** The burst: so much wool, off these sheep. */
  burst(worth: number, off: readonly Blown[]): void;
  rand(): number;
}

export interface Burst {
  readonly phase: BurstPhase;
  /** Seconds in this phase; and since the cloth went (stands still in the stop). */
  readonly t: number;
  readonly wind: number;
  /** The sheep it has. */
  readonly sheep: ReadonlyMap<number, Blown>;
  /** The wool of the burst (once it is). */
  readonly worth: number;
  /** When it pushes next time: seconds since it last pushed. */
  readonly sincePush: number;
  /** 0 .. 1: how soon it goes by itself. */
  readonly urge: number;
  show(): void;
  /** Paid for (it comes up first, if it has not yet). */
  pay(): void;
  push(): void;
  /** Off with the cloth. False when it is not paid for, or gone. */
  lift(): boolean;
  /** Is this going on (the hand is out of it)? */
  readonly busy: boolean;
  /** Every ball has reached the counter (told by the picture). */
  drained(): void;
  reset(): void;
  step(dt: number): void;
}

/** Never longer than this for a sheep that cannot be had, seconds. */
const MOST_WAIT = 5;

export function createBurst(deps: BurstDeps): Burst {
  let phase: BurstPhase = 'none';
  let t = 0;
  let wind = 0;
  let worth = 0;
  let fullFor = 0;
  let sincePush = Infinity;
  let nextPush = 0;
  let drained = false;
  let joy = false;
  const sheep = new Map<number, Blown>();

  const go = (next: BurstPhase): void => {
    phase = next;
    t = 0;
  };

  const sweep = (): boolean => {
    const T = deps.times();
    const at = deps.place();
    let all = true;
    const there = new Set<number>();
    for (const s of deps.flock()) {
      there.add(s.id);
      if (sheep.has(s.id)) continue;
      if (!deps.seize(s.id)) {
        all = false;
        continue;
      }
      const far = Math.max(0.01, Math.hypot(s.x - at.x, s.z - at.z));
      const { now, most } = deps.layers(s.id);
      const own = deps.rand();
      const layer = T.layer * (0.88 + 0.24 * own);
      const hitAt = Math.max(wind + 0.12, T.windWait + far / Math.max(T.windSpeed, 0.1));
      const n = Math.max(1, Math.round(T.steps));
      sheep.set(s.id, { id: s.id, x: s.x, z: s.z, heading: s.heading, face: Math.atan2((at.x - s.x) / far, (at.z - s.z) / far + 0.75), at: wind, hitAt, fullAt: hitAt + n * layer, from: Math.min(now, most), most, steps: n, layer, pops: 0, hit: false, dx: (s.x - at.x) / far, dz: (s.z - at.z) / far, own });
    }
    for (const id of [...sheep.keys()]) if (!there.has(id)) sheep.delete(id);
    return all;
  };

  const burst = (): void => {
    worth = 0;
    const off = [...sheep.values()];
    // (one that could not be had in time gives its wool all the same)
    for (const s of deps.flock()) worth += deps.take(s.id);
    go('burst');
    deps.burst(worth, off);
    deps.beat('pop');
  };

  const api: Burst = {
    get phase() {
      return phase;
    },
    get t() {
      return t;
    },
    get wind() {
      return wind;
    },
    sheep,
    get worth() {
      return worth;
    },
    get sincePush() {
      return sincePush;
    },
    get urge() {
      return phase === 'paid' ? Math.min(1, t / Math.max(deps.times().auto, 1e-3)) : phase === 'none' || phase === 'up' ? 0 : 1;
    },
    get busy() {
      return phase === 'wind' || phase === 'stop' || phase === 'burst' || phase === 'covered';
    },
    show() {
      if (phase !== 'none') return;
      go('up');
      nextPush = 1.6;
      deps.beat('show');
    },
    pay() {
      api.show();
      if (phase !== 'up') return;
      go('paid');
      api.push();
    },
    push() {
      if (phase !== 'up' && phase !== 'paid') return;
      sincePush = 0;
      nextPush = phase === 'paid' ? 0.35 + 0.5 * (1 - api.urge) : 2.6 + 3 * deps.rand();
      deps.beat('push');
    },
    lift() {
      if (phase !== 'paid') return false;
      go('wind');
      wind = 0;
      fullFor = 0;
      drained = false;
      joy = false;
      deps.beat('fly');
      return true;
    },
    drained() {
      drained = true;
    },
    reset() {
      sheep.clear();
      if (phase !== 'none' && phase !== 'up' && phase !== 'paid') go('over');
    },
    step(dt) {
      if (!(dt > 0) || phase === 'none') return;
      const T = deps.times();
      t += dt;
      sincePush += dt;
      switch (phase) {
        case 'up':
        case 'paid':
          if (sincePush > nextPush && t > nextPush * 0.5) api.push();
          if (phase === 'paid' && t >= T.auto) api.lift();
          break;
        case 'wind': {
          wind += dt;
          const all = sweep();
          for (const b of sheep.values()) {
            if (!b.hit && wind >= b.hitAt) b.hit = true;
            while (b.hit && b.pops * b.layer + b.hitAt <= wind && b.hitAt + b.pops * b.layer < b.fullAt - 1e-6) {
              b.pops++;
              deps.beat('layer', b.id);
              if (b.hitAt + b.pops * b.layer >= b.fullAt - 1e-6) deps.beat('full', b.id);
            }
          }
          const full = (all || t > MOST_WAIT) && [...sheep.values()].every((b) => wind >= b.fullAt);
          fullFor = full ? fullFor + dt : 0;
          if (full && fullFor >= T.full && wind >= T.windWait) {
            go('stop');
            deps.beat('stop');
          }
          break;
        }
        case 'stop':
          if (t >= T.stop) burst();
          break;
        case 'burst':
          if (t < T.cover) break;
          go('covered');
          deps.beat('covered');
          break;
        case 'covered':
          if (t < T.hold) break;
          go('open');
          deps.beat('open');
          break;
        case 'open':
          if (!joy && t >= T.joyWait + T.joyHops * T.joyTime) {
            joy = true;
            for (const id of sheep.keys()) deps.letGo(id);
            sheep.clear();
          }
          if (joy && drained) {
            go('over');
            deps.beat('over');
          }
          break;
        case 'over':
          break;
      }
    },
  };
  return api;
}

const clamp01 = (u: number): number => Math.min(1, Math.max(0, u));
const smooth = (u: number): number => {
  const c = clamp01(u);
  return c * c * (3 - 2 * c);
};
/** A knock that swings back: `amp` at once, `freq` swings a second, dying away at `decay`. */
const knock = (t: number, amp: number, freq: number, decay: number): number => (!(t >= 0) || t > 60 ? 0 : amp * Math.exp(-decay * t) * Math.cos(2 * Math.PI * freq * t));

/** Seconds a sheep takes to turn to where the wind comes from. */
const TURN = 0.4;

/** 0 .. 1, past it in the middle. */
const springy = (u: number): number => (u >= 1 ? 1 : 1 - (1 - u) * (1 - u) * (1 - 2.2 * u));

export interface PoseLook {
  /** The way the wind leans it, radians, and shoves it, metres; stretched as it pops; fatter at the end (the whole of it, and its wool, metres); how hard it trembles. */
  lean: number;
  slide: number;
  pop: number;
  swell: number;
  over: number;
  tremble: number;
  /** How high it hops as it is shorn, and for joy. */
  shorn: number;
  joy: number;
}

/** How a sheep is drawn at a moment of it. Only what changes is given; a hop on its way (stations.hop) overwrites the place. */
export function poseOf(b: Blown, burst: Pick<Burst, 'phase' | 't' | 'wind'>, T: BurstTimes, look: PoseLook): Partial<StationPose> {
  const pose: Partial<StationPose> = { squash: 0, size: 1, show: true, layers: null, pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, sway: 0, roll: 0, shut: false, swell: 0, wide: 0, grab: false };
  // The wind in its own axes: from behind (+: along its nose) and from its side (+: to its left).
  const turned = smooth((burst.wind - b.at) / TURN);
  let d = (b.face - b.heading) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  pose.heading = b.heading + d * turned;
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  const along = b.dx * sin + b.dz * cos;
  const side = b.dx * cos - b.dz * sin;
  if (burst.phase === 'wind' || burst.phase === 'stop') {
    const w = burst.wind - b.hitAt;
    const still = burst.phase === 'stop';
    // Something is coming: ears up, it looks that way.
    pose.ears = 0.5;
    pose.wide = 0.2;
    pose.headTurn = Math.max(-0.9, Math.min(0.9, Math.atan2(-side, -along))) * (0.4 + 0.6 * turned);
    pose.headDown = -0.12;
    if (w < 0) return pose;
    // Blown over by it, its ears back, and up against it again; the wool pops out in goes, each
    // time a size fatter: first the layers it lacks, then past what it ever carries.
    const gust = Math.min(1, w / 0.08) * Math.exp(-1.9 * w) * (1 + 0.35 * Math.sin(17 * w + 6 * b.own));
    const n = b.steps;
    const k = Math.min(n - 1, Math.floor(w / b.layer));
    const u = Math.min(1, (w - k * b.layer) / Math.min(0.09, b.layer * 0.6));
    const done = w >= n * b.layer;
    const q = done ? 1 : (k + springy(u)) / n;
    const since = w - k * b.layer;
    const over = smooth((w - n * b.layer) / 0.4);
    const tremble = look.tremble * (still ? 0 : 0.25 + 0.75 * over);
    pose.layers = Math.min(b.most, b.from + (b.most - b.from) * Math.min(1, q / 0.6));
    pose.swell = look.over * (0.8 * Math.max(0, (q - 0.25) / 0.75) + 0.2 * over);
    pose.size = 1 + look.swell * (0.75 * q + 0.25 * over) + 0.05 * Math.max(0, knock(since, 1, 5.2, 11));
    pose.squash = knock(since, look.pop, 5.2, 11) + 0.05 * over;
    pose.sway = -look.lean * side * gust + (done ? tremble * Math.sin(71 * w + 5 * b.own) : 0);
    pose.pitch = look.lean * along * gust;
    pose.roll = done ? 0.5 * tremble * Math.sin(53 * w + 2 * b.own) : 0;
    pose.x = b.x + b.dx * look.slide * gust;
    pose.z = b.z + b.dz * look.slide * gust;
    pose.headTurn *= 1 - 0.7 * over;
    pose.headDown = 0.25 * gust - 0.12 - 0.22 * over;
    pose.ears = -1.1 * Math.min(1, 1.6 * gust) * (1 - over) + 0.95 * over;
    pose.shut = gust > 0.55;
    pose.wide = 0.2 + 0.3 * over;
    if (still) {
      // Held: at its biggest, eyes and ears as far as they go.
      // (only just: it shakes, held back)
      pose.size = 1 + look.swell * 1.12;
      pose.swell = look.over * 1.15;
      pose.sway = 0.35 * look.tremble * Math.sin(95 * burst.t + 5 * b.own);
      pose.squash = 0.06;
      pose.shut = false;
      pose.ears = 1.15;
      pose.wide = 0.55;
      pose.headDown = -0.4;
      pose.headTurn = 0;
    }
    return pose;
  }
  // Shorn: it is thrown up a little and comes down.
  pose.layers = 0;
  if (burst.phase === 'burst') {
    const s = burst.t;
    const u = clamp01(s / 0.55);
    pose.y = look.shorn * 4 * u * (1 - u);
    pose.tuck = u > 0.05 && u < 0.8 ? 1 : 0;
    pose.squash = s < 0.55 ? knock(s, -0.34, 3.2, 7) : knock(s - 0.55, -0.22, 4.4, 9);
    pose.ears = 0.8 * (1 - u);
    pose.wide = 0.45 * (1 - u);
    return pose;
  }
  pose.y = 0;
  if (burst.phase === 'open') {
    // All together: hop, hop, hop.
    const j = burst.t - T.joyWait;
    const total = T.joyHops * T.joyTime;
    if (j >= 0 && j < total) {
      const h = (j % T.joyTime) / T.joyTime;
      const air = clamp01((h - 0.18) / 0.82);
      const hop = 4 * air * (1 - air);
      pose.y = look.joy * hop * (0.85 + 0.3 * b.own);
      pose.tuck = hop > 0.35 ? 1 : 0;
      pose.squash = h < 0.18 ? -0.2 * Math.sin((h / 0.18) * Math.PI) : 0.12 * Math.abs(1 - 2 * air);
      pose.ears = 0.9 * hop;
      pose.shut = hop > 0.2;
      pose.sway = 0.1 * (b.own < 0.5 ? -1 : 1) * (Math.floor(j / T.joyTime) % 2 === 0 ? 1 : -1) * hop;
      pose.headDown = -0.35 * hop;
    } else if (j < 0) {
      pose.ears = 0.4;
      pose.headDown = -0.1;
    }
  }
  return pose;
}
