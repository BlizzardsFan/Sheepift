// A move's beats are written as the machine does them at the line's first speed. Faster, the work
// is shorter, but not every part of it should shrink as much: what is waited through and what goes
// on for a while (the quiet before the jab, the gaps between pushes, the jar filling) shrinks with
// the work, while a thing that happens at once (a jab, a hit, a sheep growing) keeps nearly its own
// length. So a move names a few of its points (knots) and where each falls at the third speed;
// between the first and the third speed each knot is that far along between the two, and between
// knots the work is stretched evenly. A machine reads its beats at `toBeats(...)` of how far it
// really is, and asks `fromBeats(...)` when a beat really comes.
//
// Plain numbers, no three.js.
import type { Tune } from '../../config/tune';
import type { Acts, ActName } from './timeline';

/** A point of a move: where it is in the beats (as at the first speed), and where it comes at the third. */
export interface Knot {
  u1: number;
  u3: number;
}

/** A knot named in a move's tracks: the start or end of one of its beats, and the key in its tune group of where that comes at the third speed. */
export interface KnotSpec {
  beat: string;
  edge: 'from' | 'to';
  fast: string;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** How far the line's pace is from the first speed's to the third's, 0 .. 1 (the second speed between). */
export function slowness(tune: Tune, pace: number): number {
  const s1 = tune.get('level3.speed1');
  const s3 = tune.get('level3.speed3');
  if (Math.abs(s1 - s3) < 1e-6) return 0;
  return clamp01((s1 - pace) / (s1 - s3));
}

/** A move's knots as tune has them now (the beats', and the third speed's own numbers), in order. */
export function knotsOf(acts: Acts, act: ActName, spec: readonly KnotSpec[]): Knot[] {
  const beats = acts.get(act).beats;
  const out: Knot[] = [];
  for (const k of spec) {
    const b = beats[k.beat];
    if (!b) continue;
    out.push({ u1: b[k.edge], u3: acts.num(act, k.fast) });
  }
  return out.sort((a, b) => a.u1 - b.u1);
}

/** Where the knots really are at `k` (0 .. 1 of the way to the third speed), from 0 to 1, never going back. */
function placed(knots: readonly Knot[], k: number): Placed {
  const out = [{ u1: 0, at: 0 }];
  for (const n of knots) {
    const last = out[out.length - 1];
    out.push({ u1: Math.max(last.u1, clamp01(n.u1)), at: Math.max(last.at, clamp01(n.u1 + (n.u3 - n.u1) * k)) });
  }
  out.push({ u1: 1, at: 1 });
  return out;
}

type Placed = { u1: number; at: number }[];

/** Of a move that is `u` of the way through its work, how far its beats are (as they are written, at the first speed). */
export function toBeats(knots: readonly Knot[], u: number, k: number): number {
  return beatsAt(placed(knots, k), u);
}

/** The other way: how far through its work a move really is when its beats are at `u1`. */
export function fromBeats(knots: readonly Knot[], u1: number, k: number): number {
  return workAt(placed(knots, k), u1);
}

function beatsAt(p: Placed, u: number): number {
  if (!(u > 0) || u >= 1) return u;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    if (u <= b.at) return b.at > a.at ? a.u1 + ((u - a.at) / (b.at - a.at)) * (b.u1 - a.u1) : b.u1;
  }
  return 1;
}

function workAt(p: Placed, u1: number): number {
  if (!(u1 > 0) || u1 >= 1) return u1;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    if (u1 <= b.u1) return b.u1 > a.u1 ? a.at + ((u1 - a.u1) / (b.u1 - a.u1)) * (b.at - a.at) : a.at;
  }
  return 1;
}

/** A move's clock at one pace: its beats at a point of the work, when a beat really comes, and the seconds since then. */
export interface Paced {
  /** The beats' u for the work's `u`. */
  beats(u: number): number;
  /** The work's u when the beats are at `u1`. */
  when(u1: number): number;
  /** Seconds from the work's `at` to its `u` (below 0 before it). */
  since(at: number, u: number): number;
}

/** The clock of `act` for a line at `pace`, its work `seconds` long. */
export function pacedOf(tune: Tune, acts: Acts, act: ActName, spec: readonly KnotSpec[], pace: number, seconds: number): Paced {
  const p = placed(knotsOf(acts, act, spec), slowness(tune, pace));
  return {
    beats: (u) => beatsAt(p, u),
    when: (u1) => workAt(p, u1),
    since: (at, u) => (u - at) * seconds,
  };
}
