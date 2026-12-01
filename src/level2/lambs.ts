// The lambs of the second level (no three.js, no tune: ./lambs-look.ts shows them). There is no
// pairing here: every lamb comes out of a cloning machine. Three stages, as in the first level
// (lamb -> teen -> adult), but simpler:
//   - A sheep the level starts with, or one nobody said was born, is an adult.
//   - A new sheep is a lamb (born). A lamb or a teen grows no wool, is never sheared and does not
//     eat at the troughs; it drinks at the milk bars (./milk.ts), and every sip (drank) counts
//     towards its next stage: `lambSips` to be a teen, `teenSips` to be grown. Sips past that
//     are lost. A stage that takes no sips is passed over: with `teenSips` 0 a lamb that has
//     drunk enough pops straight up into a grown sheep.
//   - Every sip short of its last makes it a little bigger at once (swelled: so far on its way
//     from its stage's size to the next one's), and it keeps that size wherever it goes.
//   - Its last sip taken, it is ready. The milk bar presses it down and pops it a stage bigger
//     there (growUp). Taken away before that, it grows by itself: on its feet and free (not held,
//     not busy, not in the air) it is pressed down for `ripeTime` seconds and then is the next
//     stage.
//   - A grown sheep is like any other: it eats at the troughs, grows wool and goes to be sheared.
import type { Stage } from '../level1/api';
import { STAGES } from '../level1/api';
import type { SheepSim } from '../sheep/sim';

export interface LambNumbers {
  /** Sips a lamb takes to be a teen, and a teen to be grown. */
  lambSips: number;
  teenSips: number;
  /** Seconds it is pressed down before it grows (0: at once). */
  ripeTime: number;
}

export interface LambRecord {
  stage: Exclude<Stage, 'adult'>;
  /** Sips taken towards the next stage. */
  sips: number;
  /** Seconds into being pressed down (below 0: not yet). */
  ripe: number;
}

export interface LambDeps {
  num: () => LambNumbers;
  sim: () => SheepSim;
  /** Is something else busy with this sheep (the hand, a milk bar, a machine)? Then it does not grow by itself. Default: no. */
  busy?: (id: number) => boolean;
  /**
   * A sheep is at a stage now: its size, look and what it carries follow. `born`: a new lamb;
   * `grew`: one stage up (the pop); `start`: put there by a tool or a test.
   */
  staged: (id: number, stage: Stage, how: 'born' | 'grew' | 'start') => void;
  /** It is this far into being pressed down, 0 .. 1 (0: not at all). Default: nothing shown. */
  ripe?: (id: number, u: number) => void;
  /**
   * A sip short of its last: it is `share` of its way (above 0, below 1) from the size of the
   * stage it is at to the size of `next`, the stage it grows into. Default: nothing shown.
   */
  swelled?: (id: number, stage: Exclude<Stage, 'adult'>, next: Stage, share: number) => void;
}

export interface Lambs {
  /** Lambs and teens (a sheep not in here is grown). */
  readonly records: ReadonlyMap<number, LambRecord>;
  /** A new sheep is a lamb. False for an unknown sheep. */
  born(id: number): boolean;
  /** It took so many sips: they count towards its next stage (nothing for a grown sheep, or an unknown one). */
  drank(id: number, sips: number): void;
  /** 'adult' for a sheep not born here (or unknown). */
  stageOf(id: number): Stage;
  isAdult(id: number): boolean;
  /** How far it is to its next stage, 0 .. 1 (0 on a grown sheep). */
  grown(id: number): number;
  /** It has drunk enough for its next stage (it wants no more; it grows at the bottle, or by itself when free). */
  ready(id: number): boolean;
  /** One stage up now, with the pop: the stage it has now, or null when it is grown already. */
  growUp(id: number): Stage | null;
  /** Put a sheep at a stage (tools, tests). False for an unknown sheep. */
  setStage(id: number, stage: Stage): boolean;
  /** How many of each there are now. */
  count(): Record<Stage, number>;
  /** A new flock: every sheep is grown. */
  reset(): void;
  step(dt: number): void;
}

export function createLambs(deps: LambDeps): Lambs {
  const records = new Map<number, LambRecord>();
  const need = (r: LambRecord): number => Math.max(0, r.stage === 'lamb' ? deps.num().lambSips : deps.num().teenSips);
  /** The stage after this one (a teen that would take no sips to grow: grown at once). */
  const after = (stage: Exclude<Stage, 'adult'>): Stage => {
    const next = STAGES[STAGES.indexOf(stage) + 1];
    return next === 'teen' && deps.num().teenSips <= 0 ? 'adult' : next;
  };
  const calm = (r: LambRecord, id: number): void => {
    if (r.ripe >= 0) deps.ripe?.(id, 0);
    r.ripe = -1;
  };
  const enter = (id: number, stage: Stage, how: 'born' | 'grew' | 'start'): void => {
    const r = records.get(id);
    if (r) calm(r, id);
    if (stage === 'adult') records.delete(id);
    else records.set(id, { stage, sips: 0, ripe: -1 });
    deps.staged(id, stage, how);
  };

  const lambs: Lambs = {
    records,
    born(id) {
      if (!deps.sim().get(id)) return false;
      enter(id, 'lamb', 'born');
      return true;
    },
    drank(id, sips) {
      const r = records.get(id);
      if (!r || !(sips > 0) || !Number.isFinite(sips)) return;
      const n = need(r);
      const had = r.sips;
      r.sips = Math.min(n, r.sips + sips);
      if (r.sips > had && r.sips < n) deps.swelled?.(id, r.stage, after(r.stage), r.sips / n);
    },
    stageOf: (id) => records.get(id)?.stage ?? 'adult',
    isAdult: (id) => !records.has(id),
    grown(id) {
      const r = records.get(id);
      if (!r) return 0;
      const n = need(r);
      return n > 0 ? Math.min(1, r.sips / n) : 1;
    },
    ready(id) {
      const r = records.get(id);
      return !!r && r.sips >= need(r);
    },
    growUp(id) {
      const r = records.get(id);
      if (!r) return null;
      const next = after(r.stage);
      enter(id, next, 'grew');
      return next;
    },
    setStage(id, stage) {
      if (!deps.sim().get(id)) return false;
      enter(id, stage, 'start');
      return true;
    },
    count() {
      const out: Record<Stage, number> = { lamb: 0, teen: 0, adult: 0 };
      for (const r of records.values()) out[r.stage]++;
      out.adult = Math.max(0, deps.sim().sheep.length - out.lamb - out.teen);
      return out;
    },
    reset() {
      records.clear();
    },
    step(dt) {
      const sim = deps.sim();
      const ripeTime = deps.num().ripeTime;
      for (const [id, r] of [...records]) {
        const s = sim.get(id);
        if (!s) {
          records.delete(id);
          continue;
        }
        if (!lambs.ready(id)) continue;
        // Ready: on its feet and free, it is pressed down for a moment and then is the next stage.
        if (s.held || deps.busy?.(id) || s.state === 'Jump' || s.dashT > 0) {
          calm(r, id);
          continue;
        }
        r.ripe = Math.max(0, r.ripe) + dt;
        const u = ripeTime > 0 ? Math.min(1, r.ripe / ripeTime) : 1;
        if (u >= 1) lambs.growUp(id);
        else deps.ripe?.(id, u);
      }
    },
  };
  return lambs;
}
