// The stage slider of the cannery (?dev=factory) as plain numbers: which age of each thing stands
// at a stage, how far the mood and the paving have got, and the bounce of a thing coming in or
// being swapped. No three.js, no DOM (tests/factory-stage.test.ts).
import type { FactoryAge } from '../props/factory-models';

/** Where on the slider a thing comes in (early), and is swapped for mid and for late. */
export interface StageMarks {
  at: number;
  mid: number;
  late: number;
}

/** The age of a thing at `stage` (0..100), or null before it comes in. */
export function ageAt(stage: number, marks: StageMarks): FactoryAge | null {
  if (!(stage >= marks.at)) return null;
  if (stage >= marks.late) return 'late';
  if (stage >= marks.mid) return 'mid';
  return 'early';
}

/** How the stage drives the mood: 0 up to `from`, 100 from `end` on, evenly between. */
export function moodAt(stage: number, from: number, end: number): number {
  if (!(end > from)) return stage >= end ? 100 : 0;
  return Math.min(100, Math.max(0, ((stage - from) / (end - from)) * 100));
}

/** A block of paving: its strip of the map (x from left to right, m) and the stage it goes down at. */
export interface PaveBlock {
  left: number;
  right: number;
  at: number;
}

/**
 * The blocks of paving: `steps` strips of the map from right to left (half width `edge`), cut at
 * `cuts` (the first steps - 1 of them, each further left than the last; the last strip is
 * everything left of its cut), laid at `ats`.
 */
export function paveBlocks(steps: number, ats: readonly number[], cuts: readonly number[], edge: number): PaveBlock[] {
  const n = Math.max(1, Math.min(Math.round(steps), ats.length, cuts.length + 1));
  const out: PaveBlock[] = [];
  let right = edge;
  for (let k = 0; k < n; k++) {
    const left = k === n - 1 ? -edge : Math.max(-edge, Math.min(right, cuts[k]));
    out.push({ left, right, at: ats[k] });
    right = left;
  }
  return out;
}

/** The numbers of the bounce (tune stage.pop*, swapOut). */
export interface PopTiming {
  swapOut: number;
  from: number;
  over: number;
  rise: number;
  time: number;
  wobble: number;
}

/**
 * A thing being swapped: `t` seconds after the swap (or the coming in). For the old one (still
 * there for `swapOut` seconds, none when it comes in) and the new one: size (x/z across, y up)
 * and a turn about the vertical, radians. The old one is pressed flat and goes; the new one comes
 * up from `from` of its size past `over` in `rise` seconds (ease out), then springs back to 1 over
 * `time` with our wobble: a turn of `wobble` x sin(40.8 t) x decay^2 and a size of 1 + over-part
 * x sin(50.8 t) x decay^3.
 */
export function popAt(t: number, p: PopTiming): { old: { xz: number; y: number } | null; next: { xz: number; y: number; turn: number } | null } {
  if (!(t >= 0)) return { old: { xz: 1, y: 1 }, next: null };
  if (t < p.swapOut) {
    const u = t / Math.max(p.swapOut, 1e-6);
    // pressed down and spread a little, then gone
    return { old: { xz: 1 + 0.18 * u, y: 1 - 0.7 * u * u }, next: null };
  }
  const s = t - p.swapOut;
  if (s < p.rise) {
    const u = s / Math.max(p.rise, 1e-6);
    const e = 1 - (1 - u) * (1 - u);
    const size = p.from + (p.over - p.from) * e;
    // up a little faster than across: it springs out of the ground
    return { old: null, next: { xz: size * (1 - 0.08 * (1 - u)), y: size * (1 + 0.12 * (1 - u)), turn: 0 } };
  }
  const a = s - p.rise;
  if (a >= p.time) return { old: null, next: { xz: 1, y: 1, turn: 0 } };
  const decay = 1 - a / Math.max(p.time, 1e-6);
  const back = (p.over - 1) * Math.cos((a / p.time) * Math.PI * 2.5) * decay * decay;
  const wobble = Math.sin(50.8 * a) * decay ** 3 * 0.05;
  return {
    old: null,
    next: { xz: 1 + back + wobble, y: 1 + back - wobble, turn: p.wobble * Math.sin(40.8 * a) * decay * decay },
  };
}

/**
 * How far one step of the factory age's run has got, 0 .. 1: it starts `after` seconds into the
 * run and takes `time`, eased in and out (smootherstep: no jolt at either end).
 */
/**
 * When the factory age's run of events is over, seconds from its start, with a second to spare:
 * its clock stops there, so going back down the slider runs it back at once however long the
 * stage stood in the factory age. (The old buildings and the new row keep their own clock from
 * houseAfter on: only their start is in here.)
 */
export function runEnd(t: {
  pullAfter: number;
  pullTime: number;
  growAfter: number;
  growTime: number;
  railAfter: number;
  railTime: number;
  paveAfter: number;
  paveTime: number;
  clearFall: number;
  clearLead: number;
  houseAfter: number;
}): number {
  return Math.max(t.pullAfter + t.pullTime, t.growAfter + t.growTime, t.railAfter + t.railTime, t.paveAfter + t.paveTime + t.clearFall + t.clearLead, t.houseAfter) + 1;
}

export function stepShare(t: number, after: number, time: number): number {
  const u = Math.min(1, Math.max(0, (t - after) / Math.max(time, 1e-6)));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/** The middles of things `widths` wide standing end to end, `gap` apart, the whole centred on `mid`. */
export function lineXs(widths: readonly number[], gap: number, mid: number): number[] {
  const total = widths.reduce((a, w) => a + w, 0) + gap * Math.max(0, widths.length - 1);
  let x = mid - total / 2;
  return widths.map((w) => {
    const c = x + w / 2;
    x += w + gap;
    return c;
  });
}

/** How long a swap takes in all. */
export function popLength(p: PopTiming): number {
  return p.swapOut + p.rise + p.time;
}
