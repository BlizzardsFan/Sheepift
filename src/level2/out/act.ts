// The second level's way out, the super wool cart: what one sheep does from the moment the cart
// stops till it is in the funnel (plain numbers, no three.js; tests/level2-out-act.test.ts). When
// is ./plan.ts; this is how. Every sheep goes through the same steps, each joined to the next
// (nothing jumps), and no two do them quite alike (`ways`: each sheep's own, from its id):
//
//   the wool   the wind gets to it: it braces, its coat standing out, leaning away; then it is
//              drawn towards the funnel, long and leaning, its feet dragged a step (`tug`), the coat
//              thinning; at `pluck` of its time the coat is off with a jerk (`plucked`: a cloud of
//              wool where it stood, its tufts on their way, the counter): let go, it springs back
//              in a hop to where it stood, lands pressed down, shivers once and blinks.
//   waiting    the cart turned up (the second gear), it wants to be off: one turns tail and runs
//              on the spot, one sits back on its rump and digs its feet in, one lies flat with its
//              eyes shut; all of them slip towards the funnel in fits and starts, the more the
//              higher the gear and the smaller they are.
//   caught     its turn: jerked off its feet, it swings round (rump to the funnel, or, some, nose to
//              it) and skids to it faster and faster, the end nearer the funnel coming up.
//   holding on that end in the air, drawn out long, shaking, only its other feet still on the
//              ground and those slipping.
//   flying     off the ground: slow at first, then faster and faster on a curve that comes round in
//              front of the funnel and goes straight in, winding a little with the wind; the small
//              ones tumble head over heels; drawn out and small as it goes into the lip.
import type { StationPose } from '../../host/api';
import { clamp01, swing, track } from '../../stations/curves';
import type { Toward } from '../vacuum-pose';
import type { Kind, OutTurn } from './plan';

const TAU = Math.PI * 2;
const smooth = (u: number): number => {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
};

/** A sheep as it stood when the last card was bought. */
export interface ActSheep {
  id: number;
  kind: Kind;
  x: number;
  z: number;
  heading: number;
  /** Its size against a grown sheep's, and the wool on it (layers). */
  scale: number;
  layers: number;
}

/** The funnel's lip: its middle and its radius (m). */
export interface Lip {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface ActNumbers {
  /** The cart stops with a thump (the sheep hop), is on, and its second and third gear come in (s). */
  hopAt: number;
  gear1: number;
  gear2: number;
  gear3: number;
  /** A sheep's wool: its turn takes woolEach s, the coat is off at `pluck` of that; meanwhile it is drawn `tug` m towards the funnel, and hops back `hopBack` m high (both for a grown sheep). */
  woolEach: number;
  pluck: number;
  tug: number;
  hopBack: number;
  /** Waiting, it slips towards the funnel so fast (m/s) in the second gear and in the third, `creepMost` m at most; never further right than fenceX. */
  creep2: number;
  creep3: number;
  creepMost: number;
  fenceX: number;
  /** As the second gear comes in, and the third, every sheep still on its feet is jerked so far towards the funnel (m; a lamb: bigger ones less), those nearest it first. */
  jolt2: number;
  jolt3: number;
  /** Its flight: arched arcPer of its length (at most arcMost m) on its way, winding `swirl` m about it; up to flyBig times its size half way (a grown sheep; a lamb flyBigSmall, so that it is seen at all); `stretch` times as long; within shrinkNear m of the lip down to shrinkTo of its size. */
  arcPer: number;
  arcMost: number;
  swirl: number;
  flyBig: number;
  flyBigSmall: number;
  stretch: number;
  shrinkNear: number;
  shrinkTo: number;
}

export type ActPhase = 'stand' | 'wool' | 'wait' | 'drag' | 'cling' | 'fly' | 'stuck' | 'in';

/** How each sheep does it, from its id: which way it waits, which end goes first, does it tumble, and a few shares 0 .. 1 of its own. */
export interface Ways {
  /** 0 runs on the spot, 1 sits back, 2 lies flat. */
  wait: 0 | 1 | 2;
  /** Nose first (else rump first). */
  nose: boolean;
  tumble: boolean;
  a: number;
  b: number;
  c: number;
}

const share = (id: number, k: number): number => {
  const v = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

export function waysOf(id: number, kind: Kind): Ways {
  const a = share(id, 1);
  const b = share(id, 2);
  const c = share(id, 3);
  return { wait: a < 0.42 ? 0 : a < 0.74 ? 1 : 2, nose: b < 0.3, tumble: kind === 'small' ? c < 0.75 : kind === 'mid' ? c < 0.4 : c < 0.2, a, b, c };
}

/** The shortest way round from angle `a` to `b`, `u` of it. */
function turnTo(a: number, b: number, u: number): number {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a + d * u;
}

/** A bare sheep's length against its size (m). */
const LENGTH = 1.25;
/** How light a kind is on its feet (a grown sheep: 1). */
const LIGHT: Readonly<Record<Kind, number>> = { small: 1.6, mid: 1.25, big: 1 };

/** A gear's jerk gets to a sheep this much later for each metre it is from the funnel (s). */
const JOLT_LAG = 0.006;
/** A jerk towards the funnel `since` s after it got to the sheep: how much of its way it has gone (past it, and back), and how high off its feet it is (0 .. 1). */
function joltAt(since: number): { go: number; hop: number } {
  if (!(since > 0)) return { go: 0, hop: 0 };
  const u = clamp01(since / 0.2);
  const x = u - 1;
  return { go: 1 + x * x * (2.7 * x + 1.7), hop: since < 0.24 ? Math.sin((Math.PI * since) / 0.24) : 0 };
}

/** How much more the wind has of a sheep `far` m from the funnel than of one half way across the field. */
const nearness = (far: number): number => Math.max(0.55, Math.min(1.3, 1.35 - far / 38));

/** When its coat comes off (s), or null. */
export const pluckAt = (turn: OutTurn, n: Pick<ActNumbers, 'woolEach' | 'pluck'>): number | null => (turn.woolFrom === null ? null : turn.woolFrom + n.woolEach * n.pluck);

/** How far along the floor towards the funnel it has been moved by `t` (m): slipping while it waits, skidding once caught; and, apart, the step its wool being drawn takes it and gives back. */
export function slidAt(t: number, s: ActSheep, turn: OutTurn, lip: Lip, n: ActNumbers): { along: number; tug: number; x: number; z: number; dx: number; dz: number } {
  const ox = lip.x - s.x;
  const oz = lip.z - s.z;
  const far = Math.hypot(ox, oz);
  const dx = far > 1e-3 ? ox / far : -1;
  const dz = far > 1e-3 ? oz / far : 0;
  // slipping while it waits: in fits and starts
  const till = Math.min(t, turn.caughtAt);
  const light = LIGHT[s.kind] / LIGHT.small;
  const slip = Math.min(n.creepMost, light * nearness(far) * (n.creep2 * Math.max(0, Math.min(till, n.gear3) - n.gear2) + n.creep3 * Math.max(0, till - Math.max(n.gear2, n.gear3))));
  const fits = slip + 0.07 * Math.sin((TAU * slip) / 0.45) * Math.min(1, slip / 0.3) + light * (n.jolt2 * joltAt(till - n.gear2 - far * JOLT_LAG).go + n.jolt3 * joltAt(till - n.gear3 - far * JOLT_LAG).go);
  // skidding, faster and faster
  const c = clamp01((t - turn.caughtAt) / Math.max(1e-3, turn.clingAt - turn.caughtAt));
  const skid = turn.slideFar * c * c;
  // (never past a step short of under the lip)
  const along = Math.max(0, Math.min(far - 1, fits + skid));
  // its wool drawn: a step towards the funnel, given back in the hop
  let tug = 0;
  const off = pluckAt(turn, n);
  if (off !== null && turn.woolFrom !== null && t >= turn.woolFrom) {
    const w = (t - turn.woolFrom) / Math.max(1e-3, off - turn.woolFrom);
    tug = n.tug * s.scale * (t < off ? track(w, [[0, 0], [0.25, -0.12, 'out'], [1, 1, 'both']]) : 1 - smooth((t - off) / 0.24));
  }
  const x = s.x + dx * (along + tug);
  return { along, tug, x: Math.min(Math.max(s.x, n.fenceX), x), z: s.z + dz * (along + tug), dx, dz };
}

/** The flight's way: where it is `u` (0 .. 1) of the way from `from` into the lip. */
export function flightAt(u: number, from: { x: number; y: number; z: number }, s: ActSheep, lip: Lip, n: ActNumbers, w: Ways): { x: number; y: number; z: number; e: number } {
  const mid = 0.55 * s.scale;
  const to = { x: lip.x + 0.25 * lip.r, y: lip.y - mid, z: lip.z };
  const span = Math.hypot(to.x - from.x, to.z - from.z);
  // (each its own arch: some high, some low)
  const arc = Math.min(n.arcMost, span * n.arcPer) * (0.5 + w.c);
  // (round by a spot in front of the funnel, above its lip: it comes in straight)
  const by = { x: lip.x - Math.max(1.1 * lip.r, 0.3 * span), y: to.y + arc, z: lip.z + 0.3 * (from.z - lip.z) + (w.a - 0.5) * Math.min(5, 0.4 * span) };
  // slow off the ground, faster and faster
  const e = clamp01(u) ** 1.8;
  const a = (1 - e) * (1 - e);
  const b = 2 * e * (1 - e);
  const c = e * e;
  let x = a * from.x + b * by.x + c * to.x;
  let y = a * from.y + b * by.y + c * to.y;
  let z = a * from.z + b * by.z + c * to.z;
  // winding with the wind, less and less as it comes to the lip
  const round = n.swirl * Math.min(1, span / 8) * Math.sin(Math.PI * clamp01(u)) * (1 - 0.6 * e);
  const turn = TAU * (w.a + (w.b < 0.5 ? 1 : -1) * 1.1 * u);
  const sx = -(to.z - from.z) / Math.max(span, 1e-3);
  const sz = (to.x - from.x) / Math.max(span, 1e-3);
  x += sx * round * Math.cos(turn);
  z += sz * round * Math.cos(turn);
  y += 0.6 * round * Math.sin(turn);
  return { x, y: Math.max(0, y), z, e };
}

export interface ActNow {
  phase: ActPhase;
  pose: Partial<StationPose>;
  /** Flying: where its middle is and the way it goes (unit), for the streak behind it; how far along (0 .. 1). */
  fly: { x: number; y: number; z: number; dx: number; dy: number; dz: number; u: number } | null;
}

const still = (s: ActSheep): Partial<StationPose> => ({ x: s.x, z: s.z, y: 0, heading: s.heading, show: true, grab: false, layers: s.layers, size: 1, squash: 0, long: 0, pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, sway: 0, roll: 0, shut: false, swell: 0, wide: 0 });

/**
 * A sheep at `t` (s after the card), up to the moment it is in the funnel (turn.inAt): how it is
 * drawn. `to` is the way to the lip in its own frame as it stood.
 */
export function actAt(t: number, s: ActSheep, turn: OutTurn, lip: Lip, n: ActNumbers, to: Toward): ActNow {
  const w = waysOf(s.id, s.kind);
  const pose = still(s);
  const g = slidAt(t, s, turn, lip, n);
  pose.x = g.x;
  pose.z = g.z;
  const toFunnel = Math.atan2(g.dx, g.dz);
  const look = Math.max(-1.1, Math.min(1.1, Math.atan2(to.left, Math.max(0.15, to.ahead))));
  const light = LIGHT[s.kind];
  let phase: ActPhase = t < n.hopAt ? 'stand' : 'wait';
  let y = 0;
  let squash = 0;
  let pitch = 0;
  let roll = 0;
  let sway = 0;
  let long = 0;
  let ears = 0;
  let wide = 0;
  let headTurn = 0;
  let headDown = 0;
  let swell = 0;
  let shut = false;
  let heading = s.heading;
  let layers = s.layers;

  // the cart stops with a thump: a hop, and it looks round at it
  if (t >= n.hopAt) {
    const since = t - n.hopAt;
    const hop = since < 0.26 ? Math.sin((Math.PI * since) / 0.26) : 0;
    y += 0.2 * hop;
    squash += 0.08 * hop;
    headTurn = look * smooth((since - 0.2) / 0.2);
    wide = 0.4;
  }
  // on: its wool flutters in the wind, its ears go up
  if (t >= n.gear1) {
    ears = 0.4 + 0.2 * Math.sin(t * 25 + s.id);
    swell = 0.04 + 0.02 * Math.sin(t * 31 + s.id * 2.3);
  }

  // its wool
  const off = pluckAt(turn, n);
  if (off !== null && turn.woolFrom !== null && t >= turn.woolFrom) {
    const v = (t - turn.woolFrom) / Math.max(1e-3, off - turn.woolFrom);
    const buzz = Math.sin(t * 46 + s.id * 1.7);
    if (t < off) {
      // braced, then drawn: long, leaning to the funnel, the coat thinning
      phase = 'wool';
      const lean = track(v, [[0, 0], [0.22, -0.45, 'out'], [0.55, 1, 'both'], [1, 1.15]]);
      squash += track(v, [[0, 0], [0.22, -0.24, 'out'], [0.6, 0.16, 'both'], [1, 0.24]]) + 0.03 * buzz;
      pitch += 0.5 * to.ahead * lean;
      roll += -0.5 * to.left * lean;
      // (the coat stays whole, standing further and further off it, till it comes off in one)
      layers = s.layers;
      swell = (track(v, [[0, 0], [0.22, 0.1, 'out'], [1, 0.3, 'in']]) + 0.04 * buzz) * (s.layers > 0 ? 1 : 0);
      ears = 0.9;
      wide = 0.7;
    } else {
      // the coat off with a jerk: it springs back in a hop, lands pressed down, shivers and blinks
      layers = 0;
      swell = 0;
      const a = t - off;
      if (a < 0.75) phase = 'wool';
      const lean = track(a, [[0, 1.15], [0.1, -0.5, 'out'], [0.3, 0, 'both']]);
      pitch += 0.5 * to.ahead * lean;
      roll += -0.5 * to.left * lean;
      y += n.hopBack * s.scale * light * (a < 0.24 ? Math.sin((Math.PI * a) / 0.24) : a < 0.4 ? 0.28 * Math.sin((Math.PI * (a - 0.24)) / 0.16) : 0);
      squash += track(a, [[0, 0.24], [0.08, 0.1, 'out'], [0.24, -0.3, 'in'], [0.34, 0.12, 'out'], [0.5, 0, 'both']]);
      sway += swing(a - 0.3, 0.12, 9, 5);
      shut = a > 0.32 && a < 0.44;
      headDown = 0.3 * smooth((a - 0.3) / 0.1) * (1 - smooth((a - 0.7) / 0.2));
      ears = 1 - 1.3 * smooth((a - 0.24) / 0.3);
      wide = 0.8 * (1 - smooth((a - 0.3) / 0.3));
    }
  }

  // each gear coming in jerks it a step towards the funnel, off its feet
  {
    const far = Math.hypot(lip.x - s.x, lip.z - s.z);
    // (one it was caught in the middle of goes on to its end; one that would begin after it was caught does not)
    const begun = (gear: number): number => (turn.caughtAt > gear + far * JOLT_LAG ? joltAt(t - gear - far * JOLT_LAG).hop : 0);
    const hop = Math.max(begun(n.gear2), begun(n.gear3));
    y += 0.3 * s.scale * light * hop;
    squash += 0.14 * hop;
    if (hop > 0) wide = 1;
  }

  // waiting: it wants to be off
  const from = n.gear2 + 0.25 * w.c;
  const want = smooth((t - from) / 0.3) * (0.65 + 0.35 * smooth((t - n.gear3) / 0.25));
  // (its own way of it fades as it is caught)
  const c = clamp01((t - turn.caughtAt) / Math.max(1e-3, turn.clingAt - turn.caughtAt));
  const k = clamp01((t - turn.clingAt) / Math.max(1e-3, turn.flyFrom - turn.clingAt));
  const own = want * (1 - smooth(c / 0.4));
  const tw = t - from;
  let waitHeading = s.heading;
  // (the wind has hold of all of them: each is drawn out towards the funnel, more in every gust
  // and the nearer it is, the end away from the funnel staying where it is)
  const farOff = Math.hypot(lip.x - s.x, lip.z - s.z);
  const gust = 0.5 + 0.5 * Math.sin(TAU * 2.3 * (t - farOff * 0.02) + s.id);
  const drawnOut = (0.1 + 0.16 * gust) * nearness(farOff) * own;
  long += drawnOut;
  pose.x = g.x + g.dx * 0.5 * LENGTH * s.scale * drawnOut;
  pose.z = g.z + g.dz * 0.5 * LENGTH * s.scale * drawnOut;
  if (want > 0) {
    headTurn *= 1 - want;
    if (w.wait === 0) {
      // turns tail and runs on the spot
      waitHeading = turnTo(s.heading, toFunnel + Math.PI, smooth((t - from) / 0.28));
      const beat = 6.5 + 2 * w.b;
      y += 0.16 * s.scale * light * Math.abs(Math.sin(Math.PI * beat * tw)) * own;
      pitch += 0.22 * own;
      squash += 0.05 * Math.sin(TAU * beat * tw) * own;
      sway += 0.07 * Math.sin(Math.PI * beat * tw) * own;
      ears = ears * (1 - own) - 0.6 * own;
      wide = Math.max(wide, 0.7 * own);
    } else if (w.wait === 1) {
      // sits back on its rump, its feet dug in, facing it
      waitHeading = turnTo(s.heading, toFunnel, smooth((t - from) / 0.28));
      pitch -= 0.44 * own;
      squash -= 0.14 * own;
      sway += 0.05 * Math.sin(TAU * 11 * tw) * own;
      // (each fit of slipping jolts it)
      y += 0.07 * s.scale * Math.max(0, Math.sin((TAU * g.along) / 0.45)) * own;
      ears = ears * (1 - own) + 0.9 * own;
      wide = Math.max(wide, own);
    } else {
      // lies flat, its tail to it, eyes shut tight
      waitHeading = turnTo(s.heading, toFunnel + Math.PI, smooth((t - from) / 0.28));
      squash -= 0.36 * own;
      pitch += 0.08 * own;
      headDown += 0.5 * own;
      sway += 0.035 * Math.sin(TAU * 15 * tw) * own;
      ears = ears * (1 - own) - 0.8 * own;
      shut = shut || own > 0.5;
    }
  }
  heading = waitHeading;

  // caught: jerked off its feet, it swings round and skids, its hind end slewing from side to
  // side; then it holds on: the end away from the funnel stays where it is and the rest of it is
  // drawn out towards the funnel, up off the ground, shaking
  const lead = w.nose ? -1 : 1;
  const ahead = w.nose ? toFunnel : toFunnel + Math.PI;
  let tuck = 0;
  /** Caught and holding on at `at`: what is put on top of the sheep as it waited. */
  const hold = (at: number): { c: number; k: number; slew: number; side: number; drawn: number; tip: number; up: number } => {
    const cc = clamp01((at - turn.caughtAt) / Math.max(1e-3, turn.clingAt - turn.caughtAt));
    const kk = clamp01((at - turn.clingAt) / Math.max(1e-3, turn.flyFrom - turn.clingAt));
    const tc = at - turn.caughtAt;
    const tk = at - turn.clingAt;
    // (slewing: more as it gets faster, stilled as it holds on)
    const wag = smooth(cc * 2.5) * (1 - 0.7 * smooth(kk));
    const beat = TAU * (4.5 + 1.5 * w.a) * tc + TAU * w.b;
    // drawn out: a little as it skids, then long, and longer still in pulls
    const drawn = 0.12 * smooth(cc) + (0.5 + 0.12 * Math.sin(TAU * 7 * tk)) * smooth(kk * 1.4) + 0.18 * kk * kk * kk;
    const tip = 0.35 * smooth(cc) + 0.25 * smooth(kk);
    return { c: cc, k: kk, slew: 0.5 * wag * Math.sin(beat), side: 0.28 * s.scale * wag * Math.sin(beat - 1.2), drawn, tip, up: 0.42 * s.scale * Math.sin(tip) * (0.4 * smooth(cc) + 0.6 * smooth(kk)) + 0.1 * s.scale * kk * kk };
  };
  /** Where its feet are drawn with `h` on top: its far end stays, so its middle is half of what it is drawn out nearer the funnel. */
  const put = (at: { x: number; z: number; dx: number; dz: number }, h: { side: number; drawn: number }): { x: number; z: number } => ({
    x: at.x + at.dx * 0.5 * LENGTH * s.scale * (h.drawn + drawnOut) - at.dz * h.side,
    z: at.z + at.dz * 0.5 * LENGTH * s.scale * (h.drawn + drawnOut) + at.dx * h.side,
  });
  if (t >= turn.caughtAt) {
    phase = t >= turn.clingAt ? 'cling' : 'drag';
    const tc = t - turn.caughtAt;
    const h = hold(t);
    const at = put(g, h);
    pose.x = at.x;
    pose.z = at.z;
    heading = turnTo(waitHeading, ahead, smooth(c / 0.5)) + h.slew;
    // (a hop as it is jerked off its feet, its feet scrabbling; lifted so that its low end stays on the ground)
    y += 0.24 * s.scale * light * Math.sin(Math.PI * clamp01(c / 0.4)) + 0.05 * s.scale * Math.abs(Math.sin(Math.PI * 12 * tc)) * smooth(c * 4) * (1 - k);
    y += h.up;
    squash += -0.2 * Math.sin(Math.PI * clamp01(tc / 0.14)) * (1 - own) - 0.1 * smooth(k);
    pitch += lead * h.tip;
    long += h.drawn;
    sway += 0.1 * Math.sin(TAU * 11 * tc) * (1 - k);
    roll += 0.14 * Math.sin(TAU * 8 * (t - turn.clingAt) + s.id) * smooth(k);
    ears = lead > 0 ? 0.9 : -0.5;
    wide = 1;
    shut = false;
    headDown *= 1 - c;
    tuck = 0.15 * Math.abs(Math.sin(Math.PI * 12 * tc)) + 0.3 * smooth(k) * (0.5 + 0.5 * Math.sin(TAU * 10 * tc));
  }

  // flying
  let fly: ActNow['fly'] = null;
  let size = 1;
  if (t >= turn.flyFrom) {
    phase = 'fly';
    const time = Math.max(0.05, turn.inAt - turn.flyFrom);
    const u = clamp01((t - turn.flyFrom) / time);
    const tf = t - turn.flyFrom;
    // (from where it held on, as high and as drawn out as it was then)
    const h0 = hold(turn.flyFrom);
    const from = { ...put(slidAt(turn.flyFrom, s, turn, lip, n), h0), y: h0.up };
    const p = flightAt(u, from, s, lip, n, w);
    const p1 = flightAt(Math.min(1, u + 0.02), from, s, lip, n, w);
    const p0 = flightAt(Math.max(0, u - 0.02), from, s, lip, n, w);
    const vx = p1.x - p0.x;
    const vy = p1.y - p0.y;
    const vz = p1.z - p0.z;
    const flat = Math.hypot(vx, vz);
    const len = Math.hypot(flat, vy) || 1;
    pose.x = p.x;
    pose.z = p.z;
    y = p.y;
    // (as it left the ground for the first moments, then along its way)
    const along = smooth(u / 0.3);
    const way = flat > 1e-4 ? Math.atan2(vx, vz) : toFunnel;
    heading = turnTo(ahead, w.nose ? way : way + Math.PI, along);
    const climb = Math.max(-1.2, Math.min(1.2, Math.atan2(vy, Math.max(flat, 1e-4))));
    pitch = lead * (h0.tip * (1 - along) + climb * along);
    // the small ones go head over heels on the way; the others turn about like a thrown plate
    if (w.tumble) pitch += lead * TAU * smooth((u - 0.1) / 0.7);
    else heading += (w.b < 0.5 ? 1 : -1) * TAU * smooth((u - 0.12) / 0.75);
    roll = (w.b < 0.5 ? 1 : -1) * 0.35 * Math.sin(TAU * 1.6 * u + s.id);
    const mid = 0.55 * s.scale;
    const near = clamp01(1 - (Math.hypot(lip.x + 0.25 * lip.r - p.x, lip.y - mid - p.y, lip.z - p.z) - 0.2) / Math.max(0.2, n.shrinkNear));
    const big = s.kind === 'small' ? n.flyBigSmall : s.kind === 'mid' ? (n.flyBig + n.flyBigSmall) / 2 : n.flyBig;
    size = (1 + (big - 1) * Math.sin(Math.PI * Math.min(1, p.e * 1.15))) * (1 - (1 - n.shrinkTo) * near);
    // (let go, it snaps back shorter than it was, a moment pressed together; then drawn out along its way, most of all into the lip)
    const snap = track(u, [[0, h0.drawn], [0.3, -0.08, 'both'], [0.5, (n.stretch - 1) * 0.6, 'both'], [1, n.stretch - 1]]);
    long = snap + 0.35 * near;
    squash = -0.1 * (1 - smooth(u / 0.15)) + 0.12 * Math.sin(Math.PI * clamp01(u / 0.25));
    sway = 0;
    tuck = 0.5 + 0.5 * Math.sin(tf * 30 + s.id);
    ears = lead > 0 ? 0.9 : -0.7;
    wide = 1;
    headTurn = 0.25 * Math.sin(tf * 17);
    headDown = 0;
    fly = { x: p.x, y: p.y + mid * size, z: p.z, dx: vx / len, dy: vy / len, dz: vz / len, u };
  }

  pose.y = y;
  pose.heading = heading;
  pose.size = size;
  pose.layers = layers;
  pose.squash = Math.max(-0.55, Math.min(0.55, squash));
  pose.long = long;
  pose.pitch = pitch;
  pose.roll = roll;
  pose.sway = sway;
  pose.ears = ears;
  pose.wide = wide;
  pose.headTurn = headTurn;
  pose.headDown = headDown;
  pose.swell = swell;
  pose.shut = shut;
  pose.tuck = tuck;
  return { phase, pose, fly };
}
