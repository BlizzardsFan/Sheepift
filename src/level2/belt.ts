// The belt at the end of the second level (no three.js; ./belt-view.ts draws it). Bought (the last
// card of the shop, `level2:done`), it runs in from the right edge of the paper along the field's
// empty front-right corner; its head lands with a click, the lambs stop and turn to look; then
// they come over by themselves and, one every `every` seconds, run up in a few small hops to
// a step before its head and hop on from there, sit down side on (facing the camera) and are
// carried off to the right at `speed` m/s. Past the edge of the
// picture a sheep is no longer drawn, but it is still there, the belt's, for the next level.
//   - Only the lambs go (deps.goes: the next level has only lambs), the nearest to the head first.
//     The grown sheep stay in the field and go on as before: they eat, grow wool and are shorn.
//   - While it runs nothing else takes a lamb (the hand, the milk bars, the machines: ./index.ts
//     makes every lamb busy for them, beltLock), so none grows up on its way; one at a bottle is
//     let go and comes too.
//   - It is empty once every lamb there is has been carried out of the picture (at once when there
//     is none).
//   - The camera draws back over `camTime` s once the first sheep may hop on; when it is back the
//     level is out (deps.out): the next level can go on from there while the belt still runs.
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import type { SheepSim } from '../sheep/sim';
import type { Pen } from './layout';
import type { Turner } from './turn';

export interface BeltNumbers {
  /** Where its head stands once laid (x), and the line it runs along (z); it runs on to `endX`, off the paper. */
  headX: number;
  z: number;
  endX: number;
  /** A sheep carried past this x is out of the picture: no longer drawn. */
  goneX: number;
  /** Its top (where the sheep sit), m; how wide it is across (z), m. */
  top: number;
  wide: number;
  /** How far its head roller reaches out before its head, m (its radius: ./belt-view.ts). */
  roller: number;
  /** Seconds it takes to run in; the stop after its head lands. */
  lay: number;
  settle: number;
  /**
   * A sheep goes every `every` s, but lands no sooner than the one before has gone `room` m on (a
   * sheep in full wool is wider than it is long). It hops on from `step` m before the head, so
   * high over so long; one no further than `reach` m from there runs up to it in small hops,
   * none longer than runLong m, each runHeight m high over runTime s. Carried at `speed` m/s.
   */
  every: number;
  room: number;
  step: number;
  reach: number;
  runLong: number;
  runHeight: number;
  runTime: number;
  hopHeight: number;
  hopTime: number;
  /** A hop takes longer the further it goes: at least distance / hopFast s (the host's sheep.hopFast). */
  hopFast: number;
  speed: number;
  /** The sheep walk over at `pace` times their stroll. */
  pace: number;
  /** The camera is drawn back so much further (a share of its distance) over `camTime` s. */
  camBack: number;
  camTime: number;
}

/** Where its head and its far end are: `fromFence` m in from the field's right fence, `fromFront` m back from its front fence, reaching `out` m past the right fence; sheep are gone `gone` m past it. */
export function beltLine(p: Pen, n: { fromFence: number; fromFront: number; out: number; gone: number }): { headX: number; z: number; endX: number; goneX: number } {
  const right = p.x + p.hx;
  return { headX: right - n.fromFence, z: p.z + p.hz - n.fromFront, endX: right + n.out, goneX: right + n.gone };
}

export type BeltPhase = 'off' | 'lay' | 'settle' | 'run' | 'empty';

export interface Rider {
  id: number;
  /** Where it is along the belt (x); landed on it yet; carried out of the picture. */
  x: number;
  on: boolean;
  gone: boolean;
}

export interface BeltDeps {
  num: () => BeltNumbers;
  sim: () => SheepSim;
  stations: StationHost;
  /** Is it on its way somewhere for something else (a new lamb walking out of its machine)? It is left until it is free. */
  busy: (id: number) => boolean;
  /** Does this sheep go on it (a lamb)? The others are left alone. Default: every sheep. */
  goes?: (id: number) => boolean;
  /** Its head has landed (the click); a sheep hops on; one is carried out of the picture; the camera is back (the level is out); all are carried off. */
  beat?: (what: 'land' | 'hop' | 'gone' | 'out' | 'empty', id?: number) => void;
  /** Turns a sheep round where it stands (./turn.ts). Without it, it is put round at once. */
  turn?: Turner;
  /** Half a sheep's width as it is drawn (m): side on along the belt, two that ride one after the other are at least as far apart as their halves and RIDE_GAP. Without it, `room`. */
  half?: (id: number) => number;
}

export interface Belt {
  station: Station;
  readonly phase: BeltPhase;
  /** Running: from when it is bought until the last sheep is carried off (and after). */
  readonly active: boolean;
  /** Seconds since it was bought (or 0). */
  readonly clock: number;
  /** 0 .. 1: how far it has run in (1: laid). */
  readonly laid: number;
  /** Where its head is now (x). */
  readonly headNow: number;
  /** How far its top has moved since it began to run (m): the slats go with it. */
  readonly moved: number;
  /** 0 .. 1: how far the camera is drawn back. */
  readonly cam: number;
  /** The sheep on it, the first first; how many are out of the picture. */
  readonly riders: readonly Rider[];
  readonly carried: number;
  /** The level is out (the camera is back). */
  readonly out: boolean;
  /** The sheep being taken over just now (so the hand's lock lets it through). */
  readonly taking: number | null;
  /** Bought: it runs in. A second time does nothing. */
  start(): void;
  /** Where it runs: its head once laid, its line, its far end. */
  line(): { headX: number; z: number; endX: number };
  /** Is this sheep the belt's? */
  has(id: number): boolean;
  /** Is this sheep one that goes on it (or the belt's already)? */
  goes(id: number): boolean;
  /** The floor it stands on once out (for the sheep's map): from its head to the right. */
  boxes(): { x: number; z: number; hx: number; hz: number; turn: number }[];
  step(dt: number): void;
}

/** The hand's lock while the belt runs: every sheep that goes on it is busy (for the hand, and so for the milk bars), but the one it is taking over just then; the others are not. */
export function beltLock(belt: Pick<Belt, 'active' | 'taking' | 'goes'>): (id: number) => boolean {
  return (id) => belt.active && belt.taking !== id && belt.goes(id);
}

/** Smooth in and out, 0 .. 1. */
const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
/** Running in: fast at first, slowing to its place. */
const easeOut = (u: number): number => 1 - (1 - Math.max(0, Math.min(1, u))) ** 3;
/** Air between two sheep that ride one after the other (m): sitting, a sheep is drawn a little wider than it stands. */
const RIDE_GAP = 0.4;
/** A walking sheep is sent again when its trip points elsewhere by more than this (m). */
const AIM = 0.05;
/** This near the step (m) a sheep hops on from where it stands. */
const ON_STEP = 0.4;
/** On the belt it lands this far past its head (m) at least; and clear of its head roller, its coat as wide as it is (it sits side on along the belt) and LAND_CLEAR more (sitting, it is drawn a little wider: RIDE_GAP). */
const LAND = 0.6;
const LAND_CLEAR = RIDE_GAP / 2;

export function createBelt(deps: BeltDeps): Belt {
  let phase: BeltPhase = 'off';
  let clock = 0;
  let since = 0;
  let wait = 0;
  let moved = 0;
  let runFor = 0;
  let out = false;
  let taking: number | null = null;
  /** When the last one to hop on lands (clock), and half its width. */
  let lastLand = -Infinity;
  let lastHalf = 0;
  const riders: Rider[] = [];
  const mine = new Set<number>();
  let lastSim: SheepSim | null = null;

  const station: Station = {
    name: 'belt',
    takes: () => false,
    free: () => 0,
    door: () => null,
    over: () => null,
    cue() {},
    enter() {},
    lost(id) {
      mine.delete(id);
      const k = riders.findIndex((r) => r.id === id);
      if (k >= 0) riders.splice(k, 1);
    },
  };

  const laid = (): number => (phase === 'off' ? 0 : phase === 'lay' ? easeOut(since / Math.max(1e-3, deps.num().lay)) : 1);
  const headNow = (): number => {
    const n = deps.num();
    return n.endX + (n.headX - n.endX) * laid();
  };
  /** Where a sheep hops on from: a step before the head. */
  const from = (n: BeltNumbers): { x: number; z: number } => ({ x: n.headX - n.step, z: n.z });
  const goes = (id: number): boolean => mine.has(id) || (deps.goes?.(id) ?? true);
  /** One that goes, nobody's just now. */
  const free = (sim: SheepSim, id: number): boolean => {
    const s = sim.get(id);
    return !!s && !s.held && !mine.has(id) && goes(id) && !deps.stations.has(id) && !deps.busy(id);
  };

  const hopOn = (sim: SheepSim, n: BeltNumbers): void => {
    const at = from(n);
    let best: number | null = null;
    let bestD = n.reach;
    for (const s of sim.sheep) {
      if (!free(sim, s.id)) continue;
      const d = Math.hypot(s.x - at.x, s.z - at.z);
      if (d < bestD) {
        bestD = d;
        best = s.id;
      }
    }
    if (best === null) return;
    const id = best;
    const s = sim.get(id)!;
    // its run up: small hops of one length, the last onto the step
    const runs = bestD > ON_STEP ? Math.max(1, Math.ceil(bestD / Math.max(0.1, n.runLong) - 1e-9)) : 0;
    const start = runs > 0 ? at : s;
    const half = deps.half?.(id) ?? 0;
    const landX = n.headX + Math.max(LAND, n.roller + half + LAND_CLEAR);
    const flight = Math.max(n.hopTime, Math.hypot(landX - start.x, n.z - start.z) / Math.max(1e-3, n.hopFast));
    // (it lands no sooner than the last one has gone `room` on, or far enough on that their coats do not meet)
    const land = clock + runs * n.runTime + flight;
    const room = deps.half ? Math.max(n.room, lastHalf + half + RIDE_GAP) : n.room;
    if (land < lastLand + room / Math.max(1e-3, n.speed)) return;
    sim.trip(id, null);
    taking = id;
    const ok = deps.stations.seize(id, station);
    taking = null;
    if (!ok) return;
    mine.add(id);
    const rider: Rider = { id, x: landX, on: false, gone: false };
    riders.push(rider);
    const x0 = s.x;
    const z0 = s.z;
    const next = (k: number): void => {
      if (k < runs) {
        const u = (k + 1) / runs;
        deps.stations.hop(id, { x: x0 + (at.x - x0) * u, z: z0 + (at.z - z0) * u, height: n.runHeight, time: n.runTime, then: () => next(k + 1) });
        return;
      }
      deps.stations.hop(id, {
        x: rider.x,
        z: n.z,
        y: n.top,
        height: n.hopHeight,
        time: n.hopTime,
        heading: 0,
        then: () => {
          rider.on = true;
        },
      });
    };
    next(0);
    lastLand = land;
    lastHalf = half;
    wait = n.every;
    deps.beat?.('hop', id);
  };

  return {
    station,
    get phase() {
      return phase;
    },
    get active() {
      return phase !== 'off';
    },
    get clock() {
      return clock;
    },
    get laid() {
      return laid();
    },
    get headNow() {
      return headNow();
    },
    get moved() {
      return moved;
    },
    get cam() {
      return phase === 'run' || phase === 'empty' ? ease(runFor / Math.max(1e-3, deps.num().camTime)) : 0;
    },
    riders,
    get carried() {
      return riders.filter((r) => r.gone).length;
    },
    get out() {
      return out;
    },
    get taking() {
      return taking;
    },
    start() {
      if (phase !== 'off') return;
      phase = 'lay';
      since = 0;
    },
    has: (id) => mine.has(id),
    goes,
    line() {
      const n = deps.num();
      return { headX: n.headX, z: n.z, endX: n.endX };
    },
    boxes() {
      if (phase === 'off') return [];
      const n = deps.num();
      // (from the front of its head roller: the sheep keep their coats out of that too)
      const x0 = n.headX - n.roller;
      return [{ x: (x0 + n.endX) / 2, z: n.z, hx: (n.endX - x0) / 2, hz: n.wide / 2 + 0.2, turn: 0 }];
    },
    step(dt) {
      const sim = deps.sim();
      if (lastSim && sim !== lastSim) {
        riders.length = 0;
        mine.clear();
      }
      lastSim = sim;
      if (phase === 'off') return;
      const n = deps.num();
      clock += dt;
      since += dt;
      if (phase === 'lay' && since >= n.lay) {
        phase = 'settle';
        since = 0;
        deps.beat?.('land');
        // the lambs stop and turn to look at it (the others go on with what they do)
        const head = from(n);
        for (const s of sim.sheep) {
          if (!free(sim, s.id)) continue;
          sim.trip(s.id, null);
          const look = Math.atan2(head.x - s.x, head.z - s.z);
          // (little by little, deps.turn: it sets off once it faces it)
          if (deps.turn) deps.turn.to(s.id, look);
          else sim.face(s.id, look);
          sim.stand(s.id, n.settle + 0.2);
        }
      }
      if (phase === 'settle' && since >= n.settle) {
        phase = 'run';
        since = 0;
        wait = 0;
      }
      if (phase !== 'run' && phase !== 'empty') return;
      runFor += dt;
      moved += n.speed * dt;
      if (!out && runFor >= n.camTime) {
        out = true;
        deps.beat?.('out');
      }

      // On the belt: carried along; past the picture's edge, not drawn.
      for (const r of riders) {
        if (!deps.stations.has(r.id)) continue;
        if (r.on && !r.gone) {
          r.x += n.speed * dt;
          if (r.x >= n.goneX) {
            r.gone = true;
            deps.beat?.('gone', r.id);
          }
        }
        if (r.on) deps.stations.pose(r.id, { x: Math.min(r.x, n.goneX), y: n.top, z: n.z, heading: 0, tuck: 0.6, squash: -0.06, grab: false, show: !r.gone });
        else deps.stations.pose(r.id, { grab: false });
      }

      // The other lambs walk over to its head; the nearest is taken on, one at a time.
      const at = from(n);
      for (const s of sim.sheep) {
        // (one still turning round to look at it sets off once it faces it)
        if (!free(sim, s.id) || deps.turn?.turning(s.id)) continue;
        const trip = sim.tripOf(s.id);
        // (one whose walk here ended short of the step, held up in the crowd, wanders off from where it stopped:
        // out of reach, it is sent again)
        const stray = !!trip && trip.there && Math.hypot(s.x - at.x, s.z - at.z) > n.reach;
        if (!trip || stray || Math.abs(trip.x - at.x) > AIM || Math.abs(trip.z - at.z) > AIM) sim.trip(s.id, { x: at.x, z: at.z, r: 0.8, pace: n.pace });
      }
      wait -= dt;
      if (wait <= 0) hopOn(sim, n);

      // (every lamb carried off: the grown sheep stay)
      if (phase === 'run' && sim.sheep.every((s) => !goes(s.id) || riders.some((r) => r.id === s.id && r.gone))) {
        phase = 'empty';
        deps.beat?.('empty');
      }
    },
  };
}
