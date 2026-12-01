// What the player is shown and what letting go cuts are one and the same loop.
//
// While a line is drawn, the grass a loop would take is washed (src/cut/index.ts). That wash is
// a promise: letting go cuts exactly the loop washed last, whatever the hand does between that
// frame and the release (a loop flicked round and flung on past its end, a release point far
// from the last move). So:
//   - a loop is washed if there is grass in it (at least minGrass, as the cut itself counts it:
//     only crumbs of a cell or two are left out), and letting go cuts whatever grass that is,
//     however little; a loop over soil is drawn but not washed, and letting go of it takes
//     nothing (the line shakes its head, as before);
//   - once a loop is washed it stays washed for the rest of the stroke; it gives way only to a
//     loop that is clearly more: one that closed where the washed one would only have been
//     closed with a straight stretch, a stretch that is still being drawn round, or a loop that
//     closed much bigger;
//   - letting go cuts the washed loop if it was on screen within `grace` seconds; only a stroke
//     that never showed one is judged as it stands at the release.
// No three.js and no DOM in here (tests/cut-seen.test.ts).
import { LEVEL_UNIT } from '../world/levels';
import type { Levels } from '../world/levels';
import { rasterize } from '../world/raster';
import type { Point } from '../world/raster';
import { closeLoop } from './path';
import type { FoundLoop } from './path';

export interface SeenRules {
  /** Square metres of grass a loop has to hold to be washed. */
  minGrass: number;
  /** A washed loop gives way to one that closed bigger by at least this share. */
  grow: number;
  /** Seconds: letting go within this long of the wash being on screen cuts the washed loop. */
  grace: number;
}

/** A loop that is washed: the loop, the outline it is cut along, and the grass it holds (m^2). */
export interface Shown {
  loop: FoundLoop;
  outline: Point[];
  grass: number;
}

export interface Release {
  loop: FoundLoop;
  outline: Point[];
  /** 'seen': the loop that was washed; 'judged': none was, the line as it stood at the release. */
  took: 'seen' | 'judged';
}

export interface Seen {
  /** The loop washed now, or null. */
  readonly shown: Shown | null;
  /** The loop the line holds now but that holds too little grass to be washed (drawn, not washed), while none is. */
  readonly bare: FoundLoop | null;
  /** True once a loop has been washed in this stroke. */
  readonly ever: boolean;
  /** When the wash was last on screen (seconds on the stroke's clock), or -1. */
  readonly seenAt: number;
  /** The loop the line holds now (LoopFinder.release()). True if `shown` or `bare` changed. */
  offer(loop: FoundLoop | null, now: number): boolean;
  /** A frame was drawn at `now` (with the wash on it, if there is one). */
  frame(now: number): void;
  /** Letting go at `now`; `judged` is the loop the whole line holds, release point and all. */
  release(judged: FoundLoop | null, now: number): Release | null;
}

/** Square metres of grass the grass cut along `outline` would take (as Levels.cut counts it). */
export function grassUnder(levels: Pick<Levels, 'valueAt' | 'cell' | 'x0' | 'z0' | 'cols' | 'rows'>, outline: readonly Point[]): number {
  const cover = rasterize(levels, outline);
  if (!cover) return 0;
  const half = LEVEL_UNIT / 2;
  let count = 0;
  for (let i = 0; i < cover.data.length; i++) {
    if (cover.data[i] < half) continue;
    if (levels.valueAt(cover.col + (i % cover.cols), cover.row + Math.floor(i / cover.cols)) > 0) count += 1;
  }
  return count * levels.cell * levels.cell;
}

/** May `next` take over from `shown` as the loop washed? */
function givesWay(shown: FoundLoop, next: FoundLoop, grow: number): boolean {
  // the line has closed where it was only going to be closed with a straight stretch
  if (shown.how === 'gap' && next.how !== 'gap') return next.area >= (1 - grow) * shown.area;
  // still being drawn round: the stretch that would close it moves on with the hand
  if (shown.how === 'gap' && next.how === 'gap') return next.area >= shown.area;
  // closed, and now a clearly bigger loop has closed (or would close)
  return next.area >= (1 + grow) * shown.area;
}

/** `grassIn(outline)`: square metres of grass inside an outline (grassUnder on the live grass). */
export function createSeen(rules: SeenRules, grassIn: (outline: readonly Point[]) => number): Seen {
  let shown: Shown | null = null;
  let bare: FoundLoop | null = null;
  let offered: FoundLoop | null = null;
  let seenAt = -1;
  return {
    get shown() {
      return shown;
    },
    get bare() {
      return bare;
    },
    get ever() {
      return shown !== null;
    },
    get seenAt() {
      return seenAt;
    },
    offer(loop, now) {
      if (!loop || loop === offered) return false;
      offered = loop;
      if (shown && !givesWay(shown.loop, loop, rules.grow)) return false;
      const outline = closeLoop(loop.outline);
      const grass = grassIn(outline);
      if (grass < rules.minGrass) {
        // nothing worth taking in it: drawn, not washed (a loop already washed stays)
        if (shown) return false;
        bare = loop;
        return true;
      }
      shown = { loop, outline, grass };
      bare = null;
      seenAt = now;
      return true;
    },
    frame(now) {
      if (shown) seenAt = now;
    },
    release(judged, now) {
      if (shown && now - seenAt <= rules.grace) return { loop: shown.loop, outline: shown.outline, took: 'seen' };
      if (!judged) return null;
      return { loop: judged, outline: closeLoop(judged.outline), took: 'judged' };
    },
  };
}
