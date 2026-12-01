// One sheep's life (Life in ./api.ts): its stage, growing up on what it eats, its heart, lambs.
// Plain numbers; no three.js and no tune (tests build one over a bare sim).
import type { Sheep, SheepSim } from '../sheep/sim';
import { layersOf } from '../sheep/sim';
import type { BirthPlan, Life, LifeRow, Stage } from './api';
import { STAGES } from './api';

export interface LifeRecord {
  stage: Stage;
  /** Food eaten towards the next stage, and Sheep.eaten when last looked at. */
  food: number;
  seen: number;
  /** Seconds into growing up by itself (below 0: not yet). */
  ripe: number;
  heart: boolean;
  /** Seconds until its next heart (below 0: it is not counting), and the numbers its hearts are drawn from. */
  heartIn: number;
  rng: number;
  /** The grown sheep a lamb keeps near to, or -1. */
  parent: number;
  /** Seconds asleep. */
  slept: number;
}

export interface LifeDeps {
  sim: () => SheepSim;
  /** Most sheep on the meadow. */
  most: () => number;
  /** Whole layers of a full fleece at a stage. */
  layers: (stage: Stage) => number;
  /** Food to the next stage (0: it does not grow by itself), and how long it takes to grow up once that is eaten. */
  food: (stage: Stage) => number;
  ripeTime: () => number;
  /** A lamb this far from its parent goes after it, metres. */
  strayed: () => number;
  /** How long a sheep that lay down by itself sleeps. */
  napTime: () => number;
  /** A sheep is at a stage now: its size, what it carries and all follow. */
  staged: (id: number, stage: Stage, how: 'start' | 'born' | 'grew') => void;
  /** It is this far into growing up by itself, 0 .. 1 (0: not at all). */
  ripe: (id: number, u: number) => void;
  heart: (id: number) => void;
  /** Is it on its way to a thing on the meadow, or about one? Then a lamb is not called back to its parent. Default: no. */
  going?: (id: number) => boolean;
  /** Seconds from one heart of a grown sheep to the next, least and most; null: none come. Default: none. */
  heartEvery?: () => readonly [number, number] | null;
  /** It cannot be seen with one now (in a thing on the meadow): it comes when it can. */
  hidden?: (id: number) => boolean;
  /** Throw a newborn. */
  toss: (id: number, plan: BirthPlan) => void;
  /** Is something else busy with this sheep (the hand, a thing on the meadow)? */
  busy: (id: number) => boolean;
}

export interface LifeHost extends Life {
  readonly records: ReadonlyMap<number, LifeRecord>;
  /** Put a sheep at a stage (tests, the panel). */
  setStage(id: number, stage: Stage): boolean;
  /** The grown sheep a lamb keeps near to. */
  setParent(id: number, parent: number): void;
  /** Where they come from is new, or better: a heart for every grown sheep (while there is room for lambs), and those counting begin anew. */
  freshHearts(): void;
  /** A new flock: nothing is known of any sheep. */
  reset(): void;
  step(dt: number): void;
}

export function createLife(deps: LifeDeps): LifeHost {
  const records = new Map<number, LifeRecord>();
  const make = (s: Readonly<Sheep>, stage: Stage): LifeRecord => {
    const r: LifeRecord = { stage, food: 0, seen: s.eaten, ripe: -1, heart: false, heartIn: -1, rng: (s.bodySeed ^ 0x51ab73c9) | 0, parent: -1, slept: 0 };
    records.set(s.id, r);
    return r;
  };
  const rand = (r: LifeRecord): number => {
    const a = (r.rng = (r.rng + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const of = (id: number): LifeRecord | null => {
    const r = records.get(id);
    if (r) return r;
    const s = deps.sim().get(id);
    if (!s) return null;
    const made = make(s, 'adult');
    deps.staged(id, 'adult', 'start');
    return made;
  };
  const enter = (id: number, r: LifeRecord, stage: Stage, how: 'start' | 'grew'): void => {
    r.stage = stage;
    r.food = 0;
    if (r.ripe >= 0) deps.ripe(id, 0);
    r.ripe = -1;
    r.heartIn = -1;
    if (stage !== 'adult') r.heart = false;
    deps.staged(id, stage, how);
  };

  /** The grown sheep nearest to it. */
  const nearestAdult = (s: Readonly<Sheep>): Readonly<Sheep> | null => {
    let best: Readonly<Sheep> | null = null;
    let bestD = Infinity;
    for (const o of deps.sim().sheep) {
      if (o.id === s.id || o.held || records.get(o.id)?.stage !== 'adult') continue;
      const d = Math.hypot(o.x - s.x, o.z - s.z);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  };

  const grow = (s: Readonly<Sheep>, r: LifeRecord, dt: number): void => {
    r.food += Math.max(0, s.eaten - r.seen);
    r.seen = s.eaten;
    const need = deps.food(r.stage);
    if (!(need > 0) || r.food < need) return;
    // Ready: on its feet and free, it is pressed down for a moment and then is the next stage.
    if (s.held || deps.busy(s.id) || s.state === 'Jump' || s.dashT > 0) {
      if (r.ripe >= 0) deps.ripe(s.id, 0);
      r.ripe = -1;
      return;
    }
    r.ripe = Math.max(0, r.ripe) + dt;
    const u = Math.min(1, r.ripe / Math.max(deps.ripeTime(), 1e-3));
    if (u >= 1) life.growUp(s.id);
    else deps.ripe(s.id, u);
  };

  /** A grown sheep's hearts come of themselves, some time after the last one was spent; not while the meadow is full. */
  const beat = (id: number, r: LifeRecord, dt: number): void => {
    if (r.stage !== 'adult' || r.heart) return;
    const every = deps.heartEvery?.() ?? null;
    if (!every) {
      r.heartIn = -1;
      return;
    }
    if (r.heartIn < 0) r.heartIn = every[0] + (Math.max(every[0], every[1]) - every[0]) * rand(r);
    if (life.room() <= 0) return;
    r.heartIn = Math.max(0, r.heartIn - dt);
    if (r.heartIn === 0 && !deps.hidden?.(id)) life.giveHeart(id);
  };

  const life: LifeHost = {
    records,
    row(id): LifeRow | null {
      const r = of(id);
      const s = deps.sim().get(id);
      if (!r || !s) return null;
      const layers = layersOf(s);
      const fullLayers = deps.layers(r.stage);
      const need = deps.food(r.stage);
      return {
        id,
        stage: r.stage,
        grown: need > 0 ? Math.min(1, r.food / need) : 0,
        layers,
        fullLayers,
        full: r.stage !== 'lamb' && fullLayers > 0 && layers >= fullLayers,
        heart: r.heart,
      };
    },
    stageOf: (id) => of(id)?.stage ?? 'adult',
    isFull: (id) => life.row(id)?.full ?? false,
    hasHeart: (id) => of(id)?.heart ?? false,
    room: () => Math.max(0, deps.most() - deps.sim().sheep.length),
    birth(plan) {
      if (life.room() <= 0) return null;
      const s = deps.sim().birth(plan.x, plan.z);
      make(s, 'lamb');
      deps.staged(s.id, 'lamb', 'born');
      deps.sim().setFleece(s.id, 0);
      deps.toss(s.id, plan);
      return s.id;
    },
    growUp(id) {
      const r = of(id);
      if (!r) return null;
      const next = STAGES[STAGES.indexOf(r.stage) + 1];
      if (!next) return null;
      enter(id, r, next, 'grew');
      return next;
    },
    setStage(id, stage) {
      const r = of(id);
      if (!r) return false;
      enter(id, r, stage, 'start');
      return true;
    },
    setParent(id, parent) {
      const r = of(id);
      if (r) r.parent = parent;
    },
    useHeart(id) {
      const r = of(id);
      if (!r || !r.heart) return false;
      r.heart = false;
      r.heartIn = -1;
      return true;
    },
    giveHeart(id) {
      const r = of(id);
      if (!r || r.heart || r.stage !== 'adult') return false;
      r.heart = true;
      r.heartIn = -1;
      deps.heart(id);
      return true;
    },
    takeWool(id, layers = Infinity) {
      let puffs = 0;
      for (let n = 0; n < layers; n++) {
        const got = deps.sim().shear(id);
        if (!(got > 0)) break;
        puffs += got;
      }
      return puffs;
    },
    freshHearts() {
      for (const s of deps.sim().sheep) {
        const r = of(s.id)!;
        // (not all in the same frame)
        if (r.stage === 'adult' && !r.heart) r.heartIn = life.room() > 0 ? 0.6 * rand(r) : -1;
      }
    },
    reset() {
      records.clear();
    },
    step(dt) {
      const sim = deps.sim();
      for (const id of [...records.keys()]) if (!sim.get(id)) records.delete(id);
      for (const s of [...sim.sheep]) {
        const r = of(s.id)!;
        grow(s, r, dt);
        beat(s.id, r, dt);
        if (s.held) continue;
        // A lamb's home is where its parent (or the nearest grown sheep) is.
        // (On its way to a thing, or about one, it is not drawn back there.)
        if (r.stage === 'lamb' && !deps.going?.(s.id)) {
          const p = r.parent >= 0 ? sim.get(r.parent) : undefined;
          const near = p && !p.held ? p : nearestAdult(s);
          if (near) {
            sim.setHome(s.id, near.x, near.z);
            // Left far behind, it hops after it.
            const d = Math.hypot(near.x - s.x, near.z - s.z);
            const t = sim.tripOf(s.id);
            if (d > deps.strayed() && !s.asleep && (!t || t.there || t.t > 2)) sim.trip(s.id, { x: near.x, z: near.z, r: 0.6 * deps.strayed(), pace: 1 });
          }
        }
        // Lain down by itself: it gets up again after a while.
        r.slept = s.asleep ? r.slept + dt : 0;
        if (r.slept > deps.napTime()) sim.command(s.id, 'Idle');
      }
    },
  };
  return life;
}
