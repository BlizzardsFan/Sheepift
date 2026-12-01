// The loop the player draws on the ground, as plain points (world metres, x and z).
// No three.js and no DOM in here (tests/cut-path.test.ts).
import type { Point } from '../world/raster';

/** Add `p` to the line if it is at least `minStep` from its last point. Returns true if it was added. */
export function extend(line: Point[], p: Point, minStep: number): boolean {
  const last = line[line.length - 1];
  if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < minStep) return false;
  line.push(p);
  return true;
}

/** Length of the line as drawn, metres (the closing stretch back to the start is not counted). */
export function lineLength(line: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return sum;
}

/**
 * Round the corners off (Chaikin: each corner is cut at a quarter and three quarters of its two
 * sides). `closed`: the last point joins the first; an open line keeps its two ends.
 */
export function smooth(line: readonly Point[], closed: boolean, times = 1): Point[] {
  let pts = line.slice();
  for (let t = 0; t < times; t++) {
    const n = pts.length;
    if (n < 3) break;
    const out: Point[] = [];
    if (!closed) out.push(pts[0]);
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    if (!closed) out.push(pts[n - 1]);
    pts = out;
  }
  return pts;
}

/** The loop a line stands for once the hand lets go: the line, joined back to its start, corners rounded. */
export function closeLoop(line: readonly Point[]): Point[] {
  return smooth(line, true, 2);
}

/** Twice the signed area of a closed outline (positive counter-clockwise in x, z). */
function twiceArea(outline: readonly Point[]): number {
  let twice = 0;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    twice += ax * bz - bx * az;
  }
  return twice;
}

/** Where segment a-b crosses segment c-d (not at their very ends), or null. */
export function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b[0] - a[0];
  const rz = b[1] - a[1];
  const sx = d[0] - c[0];
  const sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c[0] - a[0];
  const qz = c[1] - a[1];
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  if (t <= 0 || t > 1 || u <= 0 || u > 1) return null;
  return [a[0] + rx * t, a[1] + rz * t];
}

/** The point of segment a-b nearest p, and how far it is. */
export function nearestOnSegment(p: Point, a: Point, b: Point): { at: Point; dist: number } {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2)) : 0;
  const at: Point = [a[0] + dx * t, a[1] + dz * t];
  return { at, dist: Math.hypot(p[0] - at[0], p[1] - at[1]) };
}

export interface LoopRules {
  /** The line closes when it comes back this close to where it started, metres... */
  snap: number;
  /** ...or this share of its length, if that is more (a big loop drawn fast misses by more)... */
  snapShare: number;
  /** ...but never more than this, metres... */
  snapMax: number;
  /** ...nor more than this share of the farthest the line has been from its start (a small loop snaps shut only near its start). */
  snapSize?: number;
  /** A loop has to be at least this round (4 pi area / perimeter^2: a circle is 1) to count: a sliver between a line scrubbed back and forth does not. */
  loopRound?: number;
  /** A loop has to hold at least this many square metres to count. */
  minArea: number;
  /**
   * Letting go of a line that went most of the way round without closing closes it with a
   * straight stretch, if the line turned at least `gapTurn` of a full turn on the way...
   */
  gapTurn?: number;
  /** ...and the stretch is at most `gapShare` of the length of the line it closes... */
  gapShare?: number;
  /** ...and at most this many metres, and the loop it closes is at least this round (4 pi area / perimeter^2: a circle is 1, a narrow 'U' or 'V' about 0.5). */
  gapMax?: number;
  gapRound?: number;
  /** ...and holds at least this many square metres (a sharp turn back is not a loop). */
  gapArea?: number;
  /** How far the line turned is read off points this many metres apart (a shaky hand does not count). */
  turnStep?: number;
  /**
   * The line also closes where its end comes within `touch` metres of an earlier stretch (the
   * line is drawn that wide: edges that touch look closed) after turning at least `touchTurn` of
   * a full turn since, closed with a straight stretch.
   */
  touch?: number;
  touchTurn?: number;
}

/** Leave out gapTurn / gapShare / gapMax and a line closes only when it really does. */
const NO_GAP = { gapTurn: Infinity, gapShare: 0, gapMax: 0, gapRound: 0, turnStep: 0.3, gapArea: 0, touch: 0, touchTurn: 0.5, snapSize: Infinity, loopRound: 0 };

/** A closed loop found in a line: its outline, its area, and which points of the line it is made of. */
export interface FoundLoop {
  outline: Point[];
  area: number;
  /** The loop runs along line[from] .. line[to] (plus the point where it closes). */
  from: number;
  to: number;
  /**
   * 'cross', 'snap' and 'touch': the line itself closed ('touch': its end touched an earlier
   * stretch, closed by a straight stretch to outline[0]). 'gap': it has not, but it went far
   * enough round that letting go closes it with a straight stretch from its end back to outline[0].
   */
  how: 'cross' | 'snap' | 'touch' | 'gap';
}

export interface LoopFinder {
  /** The line so far, as given to add(). */
  readonly line: readonly Point[];
  /** The loop the line holds now (the biggest one closed so far), or null. */
  readonly best: FoundLoop | null;
  /** The loop letting go now would close with a straight stretch (see LoopRules.gapTurn), or null. */
  readonly gap: FoundLoop | null;
  /** What letting go now cuts: the loop the line holds, or the one it would close, or null. */
  release(): FoundLoop | null;
  /** Metres from where the line started within which it closes (grows with the line). */
  readonly snapRadius: number;
  /** True once the line has been far enough from its start that coming back would close it. */
  readonly away: boolean;
  /** Add the next point. True if that changed `best` or `gap`. */
  add(p: Point): boolean;
}

/**
 * Finds the loop a line drawn by hand stands for, as it is drawn.
 *
 * A line holds a loop once it crosses itself, or once it comes back near its start (after
 * having been away from it). Whatever the line does before and after the loop - a lead-in before
 * it crossed, a tail drawn on past the point it closed - is not part of it. A line that closes
 * more than once (crosses itself twice, circles round again) holds its biggest loop: a slip of
 * the hand that makes a small knot never takes over the loop that was meant.
 */
export function createLoopFinder(rules: LoopRules): LoopFinder {
  const line: Point[] = [];
  let best: FoundLoop | null = null;
  let length = 0;
  let farthest = 0;
  const gapRules = { ...NO_GAP, ...rules };
  const radius = (): number => Math.min(rules.snapMax, gapRules.snapSize * farthest, Math.max(rules.snap, rules.snapShare * length));
  // Running sums along the line, one entry per point: length from the start, how far the line
  // has turned up to there (radians, signed), and twice the area swept (shoelace).
  const run: number[] = [];
  const turned: number[] = [];
  const swept: number[] = [];
  const thin: Point[] = [];
  let heading = 0;
  /** Length of the thinned copy up to its last point. */
  let thinRun = 0;
  /** Per point of the line: length along the thinned copy to there (a shaky hand does not add any). */
  const even: number[] = [];
  let gap: FoundLoop | null = null;
  /** gap's stretch over the length of the line it closes: lower is a better fit. */
  let gapFit = Infinity;

  const offer = (outline: Point[], from: number, to: number, how: FoundLoop['how']): boolean => {
    if (outline.length < 3) return false;
    const area = Math.abs(twiceArea(outline)) / 2;
    if (area < rules.minArea || (best && area <= best.area)) return false;
    if (gapRules.loopRound > 0) {
      let perimeter = 0;
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i];
        const b = outline[(i + 1) % outline.length];
        perimeter += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      if ((4 * Math.PI * area) / (perimeter * perimeter) < gapRules.loopRound) return false;
    }
    best = { outline, area, from, to, how };
    return true;
  };

  /**
   * The line has just grown to end at line[k]: is there an earlier stretch it could be joined to
   * with a short straight one, having turned most of the way round in between? Keeps the best fit
   * seen so far (a line drawn on past the point where it nearly met itself keeps that loop).
   */
  /**
   * The best earlier stretch to close the line's end (line[k]) to with a straight one: the line
   * turned at least `turns` of a full turn since, and the stretch is at most gapShare of the line
   * it closes and gapMax long - or, given `reach`, at most `reach` long whatever the share.
   */
  const fitGap = (k: number, turns: number, worse: number, how: 'gap' | 'touch', reach = 0): { loop: FoundLoop; fit: number } | null => {
    const p = line[k];
    const full = 2 * Math.PI * turns;
    let pick = -1;
    let pickFit = Infinity;
    let pickAt: Point = p;
    let pickAlong = 0;
    for (let i = 0; i + 1 < k; i++) {
      // the line has to have turned far enough between this stretch and the end
      if (Math.abs(turned[k] - turned[i]) < full) continue;
      const near = nearestOnSegment(p, line[i], line[i + 1]);
      if (near.dist > (reach > 0 ? reach : gapRules.gapMax)) continue;
      const along = Math.min(run[k] - run[i] - Math.hypot(near.at[0] - line[i][0], near.at[1] - line[i][1]), even[k] - even[i]);
      const fit = near.dist / Math.max(along, 1e-9);
      if ((reach <= 0 && fit > gapRules.gapShare) || fit >= pickFit) continue;
      pick = i;
      pickFit = fit;
      pickAt = near.at;
      pickAlong = along;
    }
    if (pick < 0 || pickFit >= worse) return null;
    // the straight stretch must not cut across the line it closes
    for (let j = pick + 1; j + 1 < k; j++) if (crossing(pickAt, p, line[j], line[j + 1])) return null;
    const twice =
      swept[k] - swept[pick + 1] + (p[0] * pickAt[1] - pickAt[0] * p[1]) + (pickAt[0] * line[pick + 1][1] - line[pick + 1][0] * pickAt[1]);
    const area = Math.abs(twice) / 2;
    if (area < rules.minArea || (reach <= 0 && area < gapRules.gapArea)) return null;
    // (a touch is a loop that closed: offer() holds it to loopRound instead)
    const perimeter = pickAlong * (1 + pickFit);
    if (reach <= 0 && (4 * Math.PI * area) / (perimeter * perimeter) < gapRules.gapRound) return null;
    const outline: Point[] = [pickAt];
    for (let j = pick + 1; j <= k; j++) outline.push(line[j]);
    return { loop: { outline, area, from: pick + 1, to: k, how }, fit: pickFit };
  };
  const offerGap = (k: number): void => {
    const found = fitGap(k, gapRules.gapTurn, gapFit, 'gap');
    if (!found) return;
    gap = found.loop;
    gapFit = found.fit;
  };

  return {
    line,
    get best() {
      return best;
    },
    get gap() {
      return gap;
    },
    release() {
      // A loop that really closed wins, unless the one letting go would close is much bigger
      // (the line was knotted on the way round a loop that was meant).
      if (best && (!gap || gap.area < 1.5 * best.area)) return best;
      return gap;
    },
    get snapRadius() {
      return radius();
    },
    get away() {
      return farthest > 1.2 * radius() && length > 3 * radius();
    },
    add(p) {
      const k = line.length;
      line.push(p);
      if (k === 0) {
        run.push(0);
        even.push(0);
        turned.push(0);
        swept.push(0);
        thin.push(p);
        return false;
      }
      const a = line[k - 1];
      length += Math.hypot(p[0] - a[0], p[1] - a[1]);
      run.push(length);
      swept.push(swept[k - 1] + (a[0] * p[1] - p[0] * a[1]));
      // how far the line has turned, read off a thinned copy of it (points turnStep apart)
      if (thin.length === 0 || Math.hypot(p[0] - thin[thin.length - 1][0], p[1] - thin[thin.length - 1][1]) >= gapRules.turnStep) {
        if (thin.length >= 2) {
          const b = thin[thin.length - 2];
          const c = thin[thin.length - 1];
          heading += Math.atan2((c[0] - b[0]) * (p[1] - c[1]) - (c[1] - b[1]) * (p[0] - c[0]), (c[0] - b[0]) * (p[0] - c[0]) + (c[1] - b[1]) * (p[1] - c[1]));
        }
        const c = thin[thin.length - 1];
        thinRun += Math.hypot(p[0] - c[0], p[1] - c[1]);
        thin.push(p);
      }
      // ...plus the turn from its last stretch to the way the line heads now
      let lately = 0;
      const t1 = thin[thin.length - 1];
      if (thin.length >= 2 && Math.hypot(p[0] - t1[0], p[1] - t1[1]) >= 0.5 * gapRules.turnStep) {
        const t0 = thin[thin.length - 2];
        lately = Math.atan2((t1[0] - t0[0]) * (p[1] - t1[1]) - (t1[1] - t0[1]) * (p[0] - t1[0]), (t1[0] - t0[0]) * (p[0] - t1[0]) + (t1[1] - t0[1]) * (p[1] - t1[1]));
      }
      turned.push(heading + lately);
      even.push(thinRun + Math.hypot(p[0] - t1[0], p[1] - t1[1]));
      const hadGap = gap;
      if (gapRules.gapShare > 0) offerGap(k);
      farthest = Math.max(farthest, Math.hypot(p[0] - line[0][0], p[1] - line[0][1]));
      let changed = false;
      // The new stretch crosses an earlier one (not its neighbour): the loop between the two.
      for (let i = 0; i + 2 < k; i++) {
        const x = crossing(line[i], line[i + 1], a, p);
        if (!x) continue;
        const outline: Point[] = [x];
        for (let j = i + 1; j <= k - 1; j++) outline.push(line[j]);
        if (offer(outline, i + 1, k - 1, 'cross')) changed = true;
      }
      // Back near the start, after having been away: the loop runs from the nearest point of the
      // line's first stretch (not always its very first point: a line that overshoots its start
      // joins where it passes, without a sliver back to the start) round to here.
      const r = radius();
      if (farthest > 1.2 * r && length > 3 * r) {
        let bestDist = Infinity;
        let bestAt: Point = line[0];
        let bestSeg = -1;
        let run = 0;
        for (let i = 0; i + 2 < k && run <= r; i++) {
          const near = nearestOnSegment(p, line[i], line[i + 1]);
          if (near.dist < bestDist) {
            bestDist = near.dist;
            bestAt = near.at;
            bestSeg = i;
          }
          run += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
        }
        // a fast stroke may jump past the start in one stretch (from outside the snap to past
        // it): then the start lies nearer the new stretch itself
        const jump = nearestOnSegment(line[0], a, p);
        const entering = Math.hypot(a[0] - line[0][0], a[1] - line[0][1]) > r;
        if (entering && jump.dist < bestDist && jump.dist <= r) {
          const outline = line.slice(0, k);
          if (jump.dist > 1e-9) outline.push(jump.at);
          if (offer(outline, 0, k - 1, 'snap')) changed = true;
        } else if (bestSeg >= 0 && bestDist <= r) {
          const outline: Point[] = [bestAt];
          for (let j = bestSeg + 1; j <= k; j++) outline.push(line[j]);
          if (offer(outline, bestSeg + 1, k, 'snap')) changed = true;
        }
      }
      // The end touches an earlier stretch (within the width the line is drawn), having gone
      // round since: closed, with a straight stretch across the touch.
      if (gapRules.touch > 0) {
        const touched = fitGap(k, gapRules.touchTurn, Infinity, 'touch', gapRules.touch);
        if (touched && offer(touched.loop.outline, touched.loop.from, touched.loop.to, 'touch')) changed = true;
      }
      return changed || gap !== hadGap;
    },
  };
}

/**
 * The loop in a whole line at once, as letting go of it would cut it (see createLoopFinder), or
 * null. Without the gap rules that is only a loop that really closed.
 */
export function findLoop(line: readonly Point[], rules: LoopRules): FoundLoop | null {
  const finder = createLoopFinder(rules);
  for (const p of line) finder.add(p);
  return finder.release();
}

/** A band `half` metres either side of segment a-b with round ends, as an outline (a stadium). */
export function capsule(a: Point, b: Point, half: number, steps = 8): Point[] {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  const angle = len > 1e-9 ? Math.atan2(dz, dx) : 0;
  const out: Point[] = [];
  // round the far end, then the near end
  for (let i = 0; i <= steps; i++) {
    const t = angle - Math.PI / 2 + (i / steps) * Math.PI;
    out.push([b[0] + half * Math.cos(t), b[1] + half * Math.sin(t)]);
  }
  for (let i = 0; i <= steps; i++) {
    const t = angle + Math.PI / 2 + (i / steps) * Math.PI;
    out.push([a[0] + half * Math.cos(t), a[1] + half * Math.sin(t)]);
  }
  return out;
}
