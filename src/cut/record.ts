// A log of the last strokes on the ground, for finding out why one did not cut: every pointer
// position the browser reported (with the ones it bundled into a single move), where that is on
// the ground, and what came of it. Dev server and ?test=1 pages only. __game.strokes() gives the
// log, the L key copies it to the clipboard as JSON, and __game.replayStroke(stroke) draws a
// logged stroke again (src/cut/index.ts).
import type { Point } from '../world/raster';

/** One position the pointer reported. */
export interface StrokeSample {
  /** Milliseconds since the press went down. */
  t: number;
  /** Page pixels. */
  x: number;
  y: number;
  /** Where that is on the ground (world metres), or null off the ground. */
  g: Point | null;
  /** 'd' the press, 'm' a move, 'c' a position the browser bundled into the move after it, 'u' the release. */
  k: 'd' | 'm' | 'c' | 'u';
}

export type StrokeResult = 'cut' | 'none' | 'paste';

/** Why a stroke took nothing. */
export type StrokeReason =
  | 'short' // the press barely moved (shorter than cut.minStroke)
  | 'open' // the line never closed, and did not go far enough round to be closed on letting go
  | 'no-grass' // the loop holds no grass
  | 'little-grass' // the loop holds less grass than cut.minGrass (crumbs)
  | 'mow-little' // 'mow': the band took less than cut.mowMinArea
  | 'cancel' // Escape, the right button, the pointer lost
  | 'sheep' // the press went to a sheep
  | 'busy' // the press came while a cut or a paste was still running and was swallowed
  | 'missed'; // nobody took the press (off the ground)

export interface StrokeRecord {
  /** When the press went down (ISO time). */
  at: string;
  mode: string;
  /** The device: 'mouse', 'pen', 'touch'. */
  pointer: string;
  samples: StrokeSample[];
  result: StrokeResult;
  reason?: StrokeReason;
  /** How the loop that was cut closed ('cross', 'snap', 'touch', 'gap'), and the grass it took (m^2). */
  how?: string;
  area?: number;
  /** Metres of line drawn, and how many points the line kept. */
  length?: number;
  kept?: number;
  /** Milliseconds from press to release. */
  ms?: number;
  /** Frames drawn from press to release (frames / ms: how smoothly the page ran). */
  frames?: number;
  /** 'loop': the grass a loop would take was washed during the stroke, and how long before letting go it was last on screen (ms). */
  seen?: boolean;
  seenAgo?: number;
  /** 'loop': what was cut (or tried): 'seen' the loop that was washed, 'judged' the line as it stood at the release (nothing was washed). */
  took?: 'seen' | 'judged';
  /** 'cancel': what called the stroke off (Escape, the right button; for touch and pen also another finger, pointercancel, lost capture), and the event it came with (ms: since the press). */
  cancelBy?: 'escape' | 'down' | 'button' | 'pointercancel' | 'lostcapture' | 'away';
  cancelEvent?: { type: string; button: number; buttons: number; ms: number };
  /** Things that used to call a mouse stroke off and no longer do (it went on to its release): a middle or side button, a lost capture, a pointercancel, the button going down again. */
  ignored?: { by: string; type: string; button: number; buttons: number; ms: number }[];
  /**
   * 'held': the press came with a piece in hand and was dragged on into a new loop
   * (cut.heldDrag), the piece flew back. ('snip' in older logs: the press came while the
   * scissors still ran round the loop before; nothing waits for them any more.)
   */
  during?: string;
}

export interface StrokeLog {
  /** A press went down on the canvas. */
  begin(e: PointerEvent, g: Point | null): void;
  /** A move, with the positions bundled into it. */
  move(e: PointerEvent, bundled: readonly PointerEvent[], ground: (x: number, y: number) => Point | null): void;
  up(e: PointerEvent, g: Point | null): void;
  /** What came of the stroke being drawn (the last word wins). */
  settle(result: StrokeResult, extra?: Partial<StrokeRecord>): void;
  /** Something that no longer calls the stroke off happened (see StrokeRecord.ignored). */
  ignore(what: NonNullable<StrokeRecord['ignored']>[number]): void;
  /** The press is over: file it (`unclaimed`: why, if the ground never took it). */
  end(unclaimed?: StrokeReason): void;
  /** A frame was drawn. */
  tick(): void;
  /** True while a press is being logged. */
  readonly open: boolean;
  list(): StrokeRecord[];
}

export function createStrokeLog(max = 30): StrokeLog {
  const done: StrokeRecord[] = [];
  let cur: (StrokeRecord & { t0: number; settled: boolean }) | null = null;
  const at = (e: PointerEvent): number => (cur ? Math.round((e.timeStamp - cur.t0) * 10) / 10 : 0);
  const round = (p: Point | null): Point | null => (p ? [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000] : null);
  return {
    begin(e, g) {
      cur = {
        at: new Date().toISOString(),
        mode: '',
        pointer: e.pointerType,
        samples: [],
        result: 'none',
        frames: 0,
        t0: e.timeStamp,
        settled: false,
      };
      cur.samples.push({ t: 0, x: e.clientX, y: e.clientY, g: round(g), k: 'd' });
    },
    move(e, bundled, ground) {
      if (!cur) return;
      const all = bundled.length > 0 ? bundled : [e];
      all.forEach((s, i) => {
        cur!.samples.push({ t: at(s), x: s.clientX, y: s.clientY, g: round(ground(s.clientX, s.clientY)), k: i === all.length - 1 ? 'm' : 'c' });
      });
    },
    up(e, g) {
      if (!cur) return;
      cur.samples.push({ t: at(e), x: e.clientX, y: e.clientY, g: round(g), k: 'u' });
      cur.ms = at(e);
    },
    settle(result, extra = {}) {
      if (!cur) return;
      Object.assign(cur, extra, { result, settled: true });
      if (result !== 'none') delete cur.reason;
    },
    ignore(what) {
      if (cur) (cur.ignored ??= []).push({ ...what });
    },
    end(unclaimed) {
      if (!cur) return;
      const { t0: _t0, settled, ...rec } = cur;
      if (!settled && unclaimed) rec.reason = unclaimed;
      done.push(rec);
      while (done.length > max) done.shift();
      cur = null;
    },
    tick() {
      if (cur && cur.ms === undefined) cur.frames = (cur.frames ?? 0) + 1;
    },
    get open() {
      return cur !== null;
    },
    list: () => done.map((r) => ({ ...r, samples: r.samples.slice() })),
  };
}

/** The ground points of a logged stroke (or of a plain list of [x, z]), in order. */
export function strokePoints(stroke: StrokeRecord | readonly (readonly [number, number])[]): Point[] {
  if (Array.isArray(stroke)) return stroke.map(([x, z]) => [x, z] as const);
  return (stroke as StrokeRecord).samples.filter((s) => s.g).map((s) => s.g!);
}
