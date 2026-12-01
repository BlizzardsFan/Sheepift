// What makes a belt more than a dark slab: a low fat cream kerb along its edges (left open where
// things come on to it or go off it), short fat round feet under those edges, and chevrons on its
// top that point the way it runs (they are what slides along it, in place of straight slats).
import { Matrix4, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { band, turned } from './shapes';

/** A stretch a kerb leaves open: its middle (metres along the edge) and half its width. */
export interface KerbGap {
  at: number;
  half: number;
}

/**
 * The runs of kerb along an edge from `from` to `to` (metres along it, either way round), left
 * open at the `gaps`: [start, end] pairs in order, none shorter than `least` (a stub of kerb
 * between two gaps, or at an end, is left out).
 */
export function kerbRuns(from: number, to: number, gaps: readonly KerbGap[], least = 0.6): [number, number][] {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const open = gaps
    .map((g) => [g.at - Math.abs(g.half), g.at + Math.abs(g.half)] as [number, number])
    .filter(([a, b]) => b > lo && a < hi)
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = lo;
  for (const [a, b] of open) {
    if (a - at >= least) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (hi - at >= least) out.push([at, hi]);
  return out;
}

/** Where feet stand along an edge from `from` to `to`: about `every` metres apart, evenly, `inset` in from both ends, none within a gap (or `clear` of one). */
export function footSpots(from: number, to: number, every: number, inset: number, gaps: readonly KerbGap[] = [], clear = 0): number[] {
  const lo = Math.min(from, to) + inset;
  const hi = Math.max(from, to) - inset;
  if (hi < lo) return [];
  const n = Math.max(1, Math.round((hi - lo) / Math.max(0.5, every)));
  const out: number[] = [];
  for (let k = 0; k <= n; k++) {
    const s = hi === lo ? lo : lo + ((hi - lo) * k) / n;
    if (gaps.every((g) => Math.abs(s - g.at) > Math.abs(g.half) + clear)) out.push(s);
    if (hi === lo) break;
  }
  return out;
}

export interface KerbShape {
  /** How wide the kerb is, how far its top stands over the belt's top, how far down the belt's side it reaches. */
  wide: number;
  high: number;
  drop: number;
}

/** One run of kerb from (x0, z0) to (x1, z1) along a belt's edge, the belt's top at `top`: a fat rounded strip, its ends rounded. */
export function kerb(x0: number, z0: number, x1: number, z1: number, top: number, k: KerbShape): BufferGeometry {
  return band({
    points: [
      [x0, z0],
      [x1, z1],
    ],
    half: k.wide / 2,
    y0: top - k.drop,
    y1: top + k.high,
    round: Math.min(k.wide / 2, (k.high + k.drop) / 2) * 0.9,
    ends: 'round',
  });
}

/** A short fat round foot, standing on the ground: a stub with a domed shoulder, its top flat (a belt sits on it). */
export function stubFoot(radius: number, height: number): BufferGeometry {
  const r = Math.min(radius * 0.45, height * 0.45);
  const foot = Math.min(radius * 0.2, height / 4);
  const steps = 4;
  const outline: [number, number][] = [[0, 0]];
  for (let k = 0; k <= 2; k++) {
    const a = -Math.PI / 2 + (k / 2) * (Math.PI / 2);
    outline.push([radius - foot + Math.cos(a) * foot, foot + Math.sin(a) * foot]);
  }
  for (let k = 0; k <= steps; k++) {
    const a = (k / steps) * (Math.PI / 2);
    outline.push([radius - r + Math.cos(a) * r, height - r + Math.sin(a) * r]);
  }
  outline.push([0, height]);
  return turned(outline, 14);
}

/**
 * A chevron lying flat with its foot on the ground at the origin, its point towards +x: `across`
 * metres from tip to tip across the belt, `long` from its point back to its tips, its two arms
 * `fat` thick and `high` high.
 */
export function chevron(across: number, long: number, fat: number, high: number): BufferGeometry {
  return band({
    points: [
      [-long / 2, -across / 2],
      [long / 2, 0],
      [-long / 2, across / 2],
    ],
    half: fat / 2,
    y0: 0,
    y1: high,
    round: Math.min(fat, high) * 0.4,
    ends: 'flat',
  });
}

/** Which way a chevron built by `chevron` points on the map once it is turned to run from (x0, z0) to (x1, z1): a unit [x, z] (as the bars on a belt are turned: by atan2(-dz, dx) about the up axis). */
export function chevronWay(x0: number, z0: number, x1: number, z1: number): [number, number] {
  const long = Math.hypot(x1 - x0, z1 - z0) || 1;
  const turn = Math.atan2(-(z1 - z0) / long, (x1 - x0) / long);
  // (a turn about the up axis takes +x to (cos, -sin))
  return [Math.cos(turn), -Math.sin(turn)];
}

// ----- the chevrons going round with a belt

/**
 * How a belt's end treats the chevrons there: 'drum' (it is rounded over a drum of radius `drum`:
 * a chevron goes over it and down under the belt, or comes up round it, turning with it) or
 * 'fade' (another belt or a block lies over it there: a chevron shrinks to nothing over `fade`
 * metres going in, or grows from nothing coming out).
 */
export type MarkEnd = 'drum' | 'fade';

/** One chevron on a belt: metres along from its start and up from its top, turned `pitch` rad forwards and down about the across axis, scaled `size`. */
export interface MarkPose {
  along: number;
  up: number;
  pitch: number;
  size: number;
}

/**
 * The chevrons on a belt `long` metres long that has run `run` metres, one every `every` m: on
 * its top between its ends, and at each end as `ends` say. None is ever dropped or added in one
 * place: one at an end goes round the drum out of sight (half way round, under the belt), or
 * shrinks away, and the next comes the same way in at the start.
 */
export function beltMarks(long: number, every: number, run: number, ends: { start: MarkEnd; end: MarkEnd }, drum: number, fade: number): MarkPose[] {
  const step = Math.max(0.2, every);
  // (half way round: under the belt, out of sight)
  const round = Math.PI * Math.max(1e-3, drum);
  const lo = ends.start === 'drum' ? -round : 0;
  const hi = ends.end === 'drum' ? long + round : long;
  const first = lo + ((((run - lo) % step) + step) % step);
  const out: MarkPose[] = [];
  const smooth = (k: number): number => {
    const u = Math.max(0, Math.min(1, k));
    return u * u * (3 - 2 * u);
  };
  for (let s = first - step; s <= hi + 1e-9; s += step) {
    if (s < lo - 1e-9) continue;
    let size = 1;
    if (ends.start === 'fade') size = Math.min(size, smooth(s / Math.max(1e-3, fade)));
    if (ends.end === 'fade') size = Math.min(size, smooth((long - s) / Math.max(1e-3, fade)));
    if (size <= 1e-3) continue;
    if (s < 0) {
      const a = s / drum;
      out.push({ along: Math.sin(a) * drum, up: -(1 - Math.cos(a)) * drum, pitch: a, size });
    } else if (s > long) {
      const a = (s - long) / drum;
      out.push({ along: long + Math.sin(a) * drum, up: -(1 - Math.cos(a)) * drum, pitch: a, size });
    } else out.push({ along: s, up: 0, pitch: 0, size });
  }
  return out;
}

const mA = new Vector3();
const mN = new Vector3();
const mC = new Vector3();
const mP = new Vector3();

/**
 * The matrix for a chevron (as `chevron` builds it, pointing along +x) at `pose` on a belt whose
 * top starts at `from`, running along the unit `along`, its top facing the unit `normal`.
 */
export function markMatrix(out: Matrix4, from: Vector3, along: Vector3, normal: Vector3, pose: MarkPose): Matrix4 {
  const c = Math.cos(pose.pitch);
  const s = Math.sin(pose.pitch);
  // (turned forwards and down by pitch: its way along tips towards -normal, its up towards along)
  mA.copy(along).multiplyScalar(c).addScaledVector(normal, -s);
  mN.copy(normal).multiplyScalar(c).addScaledVector(along, s);
  mC.crossVectors(mA, mN);
  mP.copy(from).addScaledVector(along, pose.along).addScaledVector(normal, pose.up);
  const k = pose.size;
  out.makeBasis(mA.multiplyScalar(k), mN.multiplyScalar(k), mC.multiplyScalar(k));
  return out.setPosition(mP);
}

// ----- where the kerbs and the feet go (plain numbers: ./lines.ts builds them)

/** What the trim is laid out from: the belts as ./lines.ts builds them, and the room the things that cross a belt's edge need. */
export interface TrimPlan {
  /** A line's belt: the x of its two ends. */
  from: number;
  to: number;
  /** A line's goods belt: the x of its two ends. */
  goodsFrom: number;
  goodsTo: number;
  /** The x of each machine's tray, and how wide the slab it stands on is (the kerb behind the belt stops for it). */
  machines: readonly { x: number; wide: number }[];
  /** Where the rollers' block of wool goes over the belt's front edge (x) and half the gap left for it; the same for the canning machine, which stands right over the belt. */
  rollersOut: KerbGap;
  cannerOver: KerbGap;
  /** The x from which feet stand under the belt's front edge. */
  feetFrom: number;
  /** How far short of a belt's ends a kerb stops, and about how far apart the feet stand. */
  short: number;
  footEvery: number;
}

export interface LineTrim {
  /** Runs of kerb ([x0, x1]) along the belt's front edge, along its back edge, and along the goods belt's front edge (its back is the belt's own side). */
  front: [number, number][];
  back: [number, number][];
  goods: [number, number][];
  /** The x of the feet under the belt's front edge (where no goods belt lies before it and no machine's slab comes to the edge) and under the goods belt's front edge. */
  frontFeet: number[];
  goodsFeet: number[];
}

/** A line's trim. */
export function lineTrim(t: TrimPlan): LineTrim {
  const behind = [...t.machines.map((m) => ({ at: m.x, half: m.wide / 2 + 0.2 })), t.cannerOver];
  return {
    front: kerbRuns(t.from + t.short, t.to - t.short, [t.rollersOut, t.cannerOver]),
    back: kerbRuns(t.from + t.short, t.to - t.short, behind),
    goods: kerbRuns(t.goodsFrom + t.short, t.goodsTo, []),
    // (between the machines' slabs, which come to the belt's front edge; and so between the next line's machines, which stand before them in the picture)
    frontFeet: kerbRuns(t.feetFrom, t.goodsFrom, behind, 1.6).flatMap(([lo, hi]) => footSpots(lo, hi, t.footEvery, 0.8)),
    goodsFeet: footSpots(t.goodsFrom, t.goodsTo, t.footEvery, 1.2),
  };
}

export interface AcrossTrim {
  /** Runs of kerb ([z0, z1]) along the side the goods belts come in at, and along the other side (open where the goods go off towards where they part). */
  near: [number, number][];
  far: [number, number][];
  /** The z of the feet under each side. */
  nearFeet: number[];
  farFeet: number[];
}

export interface AcrossPlan {
  /** The belt's two ends (z). */
  from: number;
  to: number;
  /** Where the goods belts come on to it (z), and how wide a mouth each needs. */
  mouths: readonly number[];
  mouth: number;
  /** Where the way to the stores leaves it on the far side (z), and how wide that is. */
  leaves: number;
  leave: number;
  /** What stands right beside it, where no foot can stand out: on the near side (the lines' own belts' ends), on the far side (the stores). */
  nearBlocked: readonly KerbGap[];
  farBlocked: readonly KerbGap[];
}

/**
 * The trim of the belt across the lines' ends: its kerbs open on the near side at each goods
 * belt's mouth, on the far side where the way to the stores leaves it; a foot between every two
 * things that stand in a foot's way (and one in each free stretch longer than `footEvery`).
 */
export function acrossTrim(a: AcrossPlan, t: Pick<TrimPlan, 'short' | 'footEvery'>): AcrossTrim {
  const nearGaps = a.mouths.map((z) => ({ at: z, half: a.mouth / 2 }));
  const farGaps = [{ at: a.leaves, half: a.leave / 2 }];
  const feet = (blocked: readonly KerbGap[]): number[] =>
    kerbRuns(a.from, a.to, blocked, 1.6).flatMap(([lo, hi]) => footSpots(lo, hi, t.footEvery, 0.8));
  return {
    near: kerbRuns(a.from + t.short, a.to - t.short, nearGaps),
    far: kerbRuns(a.from + t.short, a.to - t.short, farGaps),
    nearFeet: feet([...nearGaps, ...a.nearBlocked]),
    farFeet: feet([...farGaps, ...a.farBlocked]),
  };
}
