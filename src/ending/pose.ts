// Where a sheep of the ending is at second t, and how it holds itself, read off its script
// (./plan.ts). Plain numbers (tests/ending-plan.test.ts).
import { canAt } from './plan';
import type { CanTrack, Leg, Pt3, SheepScript, StillStyle } from './plan';

/** How a sheep is drawn at a moment (what src/host's StationPose takes, and where). */
export interface EndingPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Drawn at all, and how big against its own size. */
  show: boolean;
  size: number;
  squash: number;
  pitch: number;
  headDown: number;
  headTurn: number;
  ears: number;
  tuck: number;
  wide: number;
  roll: number;
  sway: number;
  shut: boolean;
  /** 0 .. 1: how far it has come up in froth, from its own coat to a great ball of wool. */
  wool: number;
}

const clamp01 = (u: number): number => Math.max(0, Math.min(1, u));
const smooth = (u: number): number => {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
};

/** Where along a polyline at share u of its length. */
export function alongPath(pts: readonly Pt3[], u: number): { x: number; z: number; dx: number; dz: number } {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  let left = clamp01(u) * total;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= d || i === pts.length - 1) {
      const k = d > 1e-9 ? Math.min(1, left / d) : 1;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: b.x - a.x, dz: b.z - a.z };
    }
    left -= d;
  }
  const p = pts[pts.length - 1] ?? { x: 0, z: 0 };
  return { x: p.x, z: p.z, dx: 0, dz: 1 };
}

/** The leg a script is on at t (the last one once it is past them all; null before the first). */
export function legAt(s: SheepScript, t: number): Leg | null {
  if (s.legs.length === 0 || t < s.legs[0].t0) return null;
  for (const leg of s.legs) if (t < leg.t1) return leg;
  return s.legs[s.legs.length - 1];
}

export interface PoseNumbers {
  hopHigh: number;
  startleHop: number;
  popSwell: number;
  popGrow: number;
}

/** How far a sheep lying down sinks, against its length (its legs folded under it). */
export const LIE_DOWN = 0.17;
/** How long it takes to turn from the way one piece left it to the way the next has it, seconds. */
const TURN_TIME = 0.2;

const hash = (a: number, b: number): number => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** What a sheep doing `style` for `tt` seconds looks like, on top of standing where it is. */
function styled(p: EndingPose, style: StillStyle | undefined, tt: number, s: SheepScript, t: number, face: number): void {
  const wob = (k: number): number => Math.sin(t * k + s.id * 1.7);
  switch (style) {
    case 'shake': {
      const w = (tt * 0.9 + s.id * 0.31) % 1.6;
      p.roll = w < 0.4 ? 0.3 * Math.sin((w / 0.4) * Math.PI * 6) * (1 - w / 0.4) : 0;
      p.headTurn = 0.3 * wob(2.1);
      break;
    }
    case 'spin': {
      const w = clamp01((tt - 0.15) / 0.6);
      p.heading = face + smooth(w) * Math.PI * 2;
      p.ears = 0.4 * Math.sin(Math.PI * w);
      break;
    }
    case 'tumble': {
      // rolled over once along its length as it lands, legs up, and back on its feet
      const w = clamp01(tt / 0.5);
      p.roll = smooth(w) * Math.PI * 2;
      p.tuck = Math.sin(Math.PI * w);
      p.wide = 0.4;
      break;
    }
    case 'bounce': {
      // up on the spot, again and again (glad)
      const w = (tt / 0.4) % 1;
      p.y += 0.55 * 4 * w * (1 - w);
      p.tuck = 0.5 * Math.sin(Math.PI * w);
      p.squash = w < 0.15 ? -0.15 * (1 - w / 0.15) : 0.08 * Math.sin(Math.PI * w);
      p.ears = 0.3;
      break;
    }
    case 'nap': {
      // down onto its folded legs, its head sinks, its eyes shut; it breathes
      const w = smooth(tt / 0.7);
      p.y -= LIE_DOWN * s.long * w;
      p.tuck = w;
      p.headDown = 0.55 * w;
      p.shut = tt > 0.55;
      p.squash = 0.035 * w * Math.sin(t * 1.9 + s.id);
      p.ears = -0.25 * w;
      break;
    }
    case 'rest': {
      // sat down on its folded legs, awake: its head goes round slowly after what is going on
      const w = smooth(tt / 0.45);
      p.y -= LIE_DOWN * s.long * w;
      p.tuck = w;
      p.headTurn = 0.6 * Math.sin(t * 0.9 + s.id * 2.3);
      p.ears = 0.2 + 0.2 * wob(3.3);
      break;
    }
    case 'ready':
      // low on its legs, its rump wriggling
      p.squash = -0.1;
      p.pitch = 0.1;
      p.roll = 0.07 * Math.sin(t * 15 + s.id);
      p.ears = 0.45;
      p.wide = 0.2;
      break;
    case 'sniff':
      p.headDown = 0.75 + 0.15 * wob(7);
      p.pitch = 0.14;
      p.headTurn = 0.35 * Math.sin(t * 2.6 + s.id);
      break;
    case 'call': {
      // its head thrown up, two hops
      const w = tt < 0.8 ? (tt / 0.4) % 1 : 0;
      p.y += 0.6 * 4 * w * (1 - w);
      p.headDown = -0.45;
      p.pitch = -0.12;
      p.ears = 0.7;
      p.tuck = 0.3 * Math.sin(Math.PI * w);
      break;
    }
    case 'dive': {
      // its nose down and forward into the thing, its rump up
      const w = smooth(tt / 0.2);
      p.headDown = 0.9 * w;
      p.pitch = 0.35 * w;
      p.squash = 0.06 * w;
      break;
    }
    case 'dizzy':
      // it cannot see: swaying where it stands, its head going from side to side
      p.roll = 0.16 * Math.sin(t * 5.5 + s.id);
      p.heading = face + 0.5 * Math.sin(t * 2.3 + s.id);
      p.headTurn = 0.5 * Math.sin(t * 4.1);
      p.ears = -0.2;
      break;
    case 'idle':
    case 'perched': {
      // by turns a little of everything, each in its own order (up on a roof, with no room to turn round: no turn)
      const PERIOD = 1.6;
      const at = t + s.id * 0.37;
      const k = Math.floor(at / PERIOD);
      const pickOf = hash(s.id, k);
      const sub: StillStyle = pickOf < 0.42 ? 'look' : pickOf < 0.58 ? 'shake' : pickOf < 0.72 ? 'bounce' : pickOf < 0.88 ? 'sniff' : style === 'perched' ? 'look' : 'spin';
      styled(p, sub, at - k * PERIOD, s, t, face);
      break;
    }
    default:
      p.headTurn = 0.5 * wob(2.6);
      p.ears = 0.15 * wob(5);
  }
}

/** A sheep's pose on one piece of its way, as that piece alone has it. */
function onLeg(s: SheepScript, leg: Leg, t: number, n: PoseNumbers, ground: (x: number, z: number) => number, cans: readonly CanTrack[]): EndingPose {
  const p: EndingPose = { x: leg.from.x, y: leg.from.y, z: leg.from.z, heading: leg.face ?? 0, show: true, size: 1, squash: 0, pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, wide: 0, roll: 0, sway: 0, shut: false, wool: 0 };
  const u = clamp01((t - leg.t0) / Math.max(1e-6, leg.t1 - leg.t0));
  const wob = (k: number): number => Math.sin(t * k + s.id * 1.7);
  switch (leg.kind) {
    case 'still': {
      // its strap's moment: it swells (popSwell s), then a hop with a bounce, then a shake
      const since = t - (s.popAt ?? s.freeAt);
      if (s.popAt !== null && t < s.popAt) {
        p.size = 1 + n.popGrow * smooth((t - s.freeAt) / Math.max(1e-6, n.popSwell));
        p.wide = 0.3;
        break;
      }
      if (s.popAt !== null && since >= 0 && since < 0.25) {
        const v = since / 0.25;
        p.y += n.startleHop * 4 * v * (1 - v);
        p.size = 1 + n.popGrow * (1 - v) + 0.08 * Math.sin(Math.PI * v);
        p.tuck = 0.6 * Math.sin(Math.PI * v);
        p.wide = 0.5;
        p.ears = 0.6;
        break;
      }
      if (s.popAt !== null && since >= 0.25 && since < 0.65) {
        // (a shake, as a wet dog: rolled quickly side to side, dying away)
        const v = (since - 0.25) / 0.4;
        p.roll = 0.35 * Math.sin(v * Math.PI * 6) * (1 - v);
        p.ears = 0.4;
        break;
      }
      // (its eyes on a can: turned to it)
      if (leg.watch !== undefined && cans[leg.watch]) {
        const c = canAt(cans[leg.watch], t);
        if (Math.hypot(c.x - p.x, c.z - p.z) > 0.3) p.heading = Math.atan2(c.x - p.x, c.z - p.z);
      }
      styled(p, leg.style, t - leg.t0, s, t, p.heading);
      for (const at of leg.starts ?? []) {
        const v = (t - at) / 0.32;
        if (v < 0 || v > 1) continue;
        p.y += 0.35 * 4 * v * (1 - v);
        p.ears = 0.7;
        p.wide = 0.5;
      }
      break;
    }
    case 'jump': {
      const top = Math.max(leg.from.y, leg.to.y) + (leg.high ?? 1);
      p.x = leg.from.x + (leg.to.x - leg.from.x) * u;
      p.z = leg.from.z + (leg.to.z - leg.from.z) * u;
      p.y = arcY(leg.from.y, leg.to.y, top, u);
      const dx = leg.to.x - leg.from.x;
      const dz = leg.to.z - leg.from.z;
      p.heading = leg.face ?? (Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : 0);
      p.tuck = Math.sin(Math.PI * u);
      p.pitch = -0.35 * (1 - 2 * u);
      p.squash = u < 0.1 ? -0.2 * (1 - u / 0.1) : u > 0.92 ? -0.18 * ((u - 0.92) / 0.08) : 0.12 * Math.sin(Math.PI * u);
      p.ears = 0.4 * Math.sin(Math.PI * u);
      break;
    }
    case 'hops': {
      const pts = leg.via ?? [leg.from, leg.to];
      // hop by hop, where the plan has them land (./floor.ts hopMarks), each over the highest the floor is under it
      const marks = leg.marks ?? [0, 1];
      const total = marks[marks.length - 1];
      const d = u * total;
      let k = 0;
      while (k < marks.length - 2 && d >= marks[k + 1]) k++;
      const v = Math.max(0, Math.min(1, (d - marks[k]) / Math.max(1e-6, marks[k + 1] - marks[k])));
      const g0 = groundOn(pts, total > 0 ? marks[k] / total : 0, ground);
      const g1 = groundOn(pts, total > 0 ? marks[k + 1] / total : 1, ground);
      const high = leg.high ?? n.hopHigh;
      const top = Math.max(g0, g1, leg.tops?.[k] ?? 0) + high;
      p.y = arcY(g0, g1, top, v);
      // (up onto a belt it rises first and goes on after; down off one, the other way round)
      const w = g1 > g0 + 0.05 ? Math.pow(v, 1.35) : g0 > g1 + 0.05 ? 1 - Math.pow(1 - v, 1.35) : v;
      const a = alongPath(pts, total > 0 ? (marks[k] + w * (marks[k + 1] - marks[k])) / total : u);
      p.x = a.x;
      p.z = a.z;
      p.heading = Math.atan2(a.dx, a.dz);
      // (the higher the hop, the more it folds and stretches; a low one is a trot: its head nods)
      const big = Math.min(1, high / 0.8);
      p.tuck = (0.25 + 0.45 * big) * Math.sin(Math.PI * v);
      p.squash = v < 0.12 ? -0.18 * big * (1 - v / 0.12) : 0.1 * big * Math.sin(Math.PI * v);
      p.pitch = -0.14 * big * Math.cos(Math.PI * v);
      p.headDown = (1 - big) * 0.18 * Math.sin(Math.PI * 2 * v);
      p.ears = 0.3 * big * Math.sin(Math.PI * v);
      if (leg.dizzy) {
        // (weaving, its head swinging: it cannot see)
        p.roll = 0.18 * Math.sin(t * 6 + s.id);
        p.heading += 0.45 * Math.sin(t * 3.1 + s.id);
        p.headTurn = 0.4 * Math.sin(t * 4.3);
      }
      break;
    }
    case 'strike': {
      // at each hit: back `back` m, a charge of `charge` m with its head down, squashed as it hits, back again
      const off = strikeOffset(leg, t);
      p.x += Math.sin(leg.face ?? 0) * off.along;
      p.z += Math.cos(leg.face ?? 0) * off.along;
      p.headDown = off.head;
      p.squash = off.squash;
      p.pitch = off.head * 0.25;
      break;
    }
    case 'chew': {
      // its head at the belt, nibbling; at its bite, head down hard and a pull back 0.3 m
      p.headDown = 0.55 + 0.2 * Math.sin((t - leg.t0) * 9 + s.id);
      p.pitch = 0.12;
      for (const h of leg.hits ?? []) {
        const w = (t - h) / 0.3;
        if (w < 0 || w > 1) continue;
        const pull = 0.3 * Math.sin(Math.PI * w);
        p.x -= Math.sin(leg.face ?? 0) * pull;
        p.z -= Math.cos(leg.face ?? 0) * pull;
        p.headDown = 0.9;
      }
      break;
    }
    case 'popout': {
      // up out of the mouth, and down to sit in it, half in
      const sitY = leg.from.y - SIT_DOWN;
      p.y = arcY(leg.from.y - 1, sitY, leg.from.y + (leg.high ?? 2), u);
      p.tuck = Math.sin(Math.PI * u);
      p.wide = 0.5;
      p.ears = 0.6;
      p.size = Math.min(1, 0.6 + u * 2);
      p.squash = u > 0.9 ? -0.15 * (1 - (u - 0.9) / 0.1) : 0;
      break;
    }
    case 'sit': {
      p.y = leg.from.y - SIT_DOWN;
      p.headTurn = 0.5 * wob(1.6);
      p.ears = 0.2 * wob(3);
      p.tuck = 1;
      break;
    }
    case 'bounce': {
      // up off what it stands on and down onto it again, at each of its landings; a roll over in the air at every third
      const hits = leg.hits ?? [];
      let k = -1;
      for (let i = 0; i < hits.length; i++) if (t >= hits[i]) k = i;
      const next = hits[k + 1];
      if (k < 0 || next === undefined) {
        // (done: sat down up there, looking about)
        const since = k < 0 ? 0 : t - hits[k];
        const w = smooth(since / 0.4);
        p.y -= LIE_DOWN * s.long * w;
        p.tuck = w;
        p.squash = since < 0.12 ? -0.25 * (1 - since / 0.12) : 0;
        p.headTurn = 0.5 * wob(1.4);
        p.heading = (leg.face ?? 0) + Math.max(0, k) * 0.8;
        break;
      }
      const v = (t - hits[k]) / Math.max(1e-6, next - hits[k]);
      const since = t - hits[k];
      p.y += (leg.high ?? 2) * 4 * v * (1 - v);
      p.squash = since < 0.1 ? -0.3 * (1 - since / 0.1) : v > 0.93 ? 0.1 : 0.14 * Math.sin(Math.PI * v);
      p.tuck = Math.sin(Math.PI * v);
      p.heading = (leg.face ?? 0) + (k + smooth(v)) * 0.8;
      p.ears = 0.6 * Math.sin(Math.PI * v);
      p.wide = 0.3;
      if (k % 3 === 2) p.roll = smooth(clamp01((v - 0.12) / 0.76)) * Math.PI * 2;
      break;
    }
  }
  return p;
}

/**
 * The way it faces on piece k at t: it turns from the way the piece before left it (as that one was
 * itself still turning, `deep` pieces back), not all at once.
 */
function turned(s: SheepScript, k: number, t: number, own: number, n: PoseNumbers, ground: (x: number, z: number) => number, cans: readonly CanTrack[], deep: number): number {
  const leg = s.legs[k];
  const since = t - leg.t0;
  if (k <= 0 || deep <= 0 || since >= TURN_TIME || leg.kind === 'popout' || leg.kind === 'sit') return own;
  const before = s.legs[k - 1];
  const end = before.t1 - 1e-4;
  const was = turned(s, k - 1, end, onLeg(s, before, end, n, ground, cans).heading, n, ground, cans, deep - 1);
  const d = Math.atan2(Math.sin(own - was), Math.cos(own - was));
  return was + d * smooth(since / TURN_TIME);
}

/**
 * Its pose at t, or null while it is not yet the ending's (before it is free: the line still
 * draws it). `ground(x, z)`: how high the floor is there (the belts); `cans`: the plan's (for
 * those that keep their eyes on one).
 */
export function poseAt(s: SheepScript, t: number, n: PoseNumbers, ground: (x: number, z: number) => number, cans: readonly CanTrack[] = []): EndingPose | null {
  if (t < s.freeAt) return null;
  const leg = legAt(s, t);
  if (!leg) return null;
  const p = onLeg(s, leg, t, n, ground, cans);
  p.heading = turned(s, s.legs.indexOf(leg), t, p.heading, n, ground, cans, 4);
  if (s.foam) {
    // (in three swells, each with a start: eyes wide, ears up)
    const v = clamp01((t - s.foam.from) / Math.max(1e-6, s.foam.time)) * 3;
    const step = Math.floor(Math.min(2.999, v));
    const w = v - step;
    p.wool = (step + smooth(w / 0.45)) / 3;
    if (t >= s.foam.from && v < 3 && w < 0.45) {
      p.wide = 0.6;
      p.ears = 0.7;
      p.squash = 0.12 * Math.sin(Math.PI * (w / 0.45));
    }
  }
  for (const [a, b] of s.hidden) if (t >= a && t < b) p.show = false;
  return p;
}

/** How far down into a chimney's mouth a sheep sat in it is (half of it in). */
export const SIT_DOWN = 0.55;

/** At t in a strike: how far along the way it faces (back is below 0), its head down, its squash. */
export function strikeOffset(leg: Leg, t: number): { along: number; head: number; squash: number } {
  const back = leg.back ?? 1;
  const charge = leg.charge ?? 1;
  const BACK = 0.22;
  const RUN = 0.13;
  for (const h of leg.hits ?? []) {
    if (t < h - BACK - RUN || t > h + 0.45) continue;
    if (t < h - RUN) return { along: -back * smooth((t - (h - BACK - RUN)) / BACK), head: 0.2, squash: 0.08 };
    if (t < h) {
      const v = (t - (h - RUN)) / RUN;
      return { along: -back + (back + charge) * v * v, head: 0.7, squash: 0 };
    }
    if (t < h + 0.08) return { along: charge, head: 0.6, squash: -0.2 };
    return { along: charge * (1 - smooth((t - h - 0.08) / 0.37)), head: 0.3, squash: 0.06 * Math.sin(((t - h - 0.08) / 0.37) * Math.PI) };
  }
  return { along: 0, head: 0.1, squash: 0 };
}

/** Through (a, top, b) at u = 0, the top, 1: a parabola whose highest point is `top`. */
export function arcY(a: number, b: number, top: number, u: number): number {
  // y = a + (b - a) u + h * 4u(1-u), with h chosen so that its top is `top`
  const lift = Math.max(0, top - Math.max(a, b));
  const h = lift + Math.abs(b - a) / 2;
  return a + (b - a) * u + h * 4 * u * (1 - u);
}

function groundOn(pts: readonly Pt3[], u: number, ground: (x: number, z: number) => number): number {
  const a = alongPath(pts, u);
  return ground(a.x, a.z);
}
