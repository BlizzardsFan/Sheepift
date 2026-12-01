// The belt at the end of the second level on the page (./index.ts calls this): its rules
// (./belt.ts) and its look (./belt-view.ts), started by `level2:done` (the shop's last card).
// Only the lambs go on it (deps.goes); the grown sheep stay in the field and go on as before. While it runs:
//   - the hand cannot take a lamb, and every lamb is busy for the milk bars (they ask the hand's
//     `busy`): a drop sink that has every lamb, the one the belt is taking over just then let
//     through; a grown sheep may be picked up and put down as ever (let go over the belt, it
//     comes down beside it: the belt is on the sheep's map, and takes nobody from the hand);
//   - the cloning machines make no more (./index.ts gives them no room: `belt.active`);
//   - each lamb carried out of the picture makes the sheep counter jump, and with the last one
//     gone there is the one big moment of the end: after a beat's stop a big ring and star and
//     puffs of dust where the belt goes out over the fence, and the counter jumps twice;
//   - the camera draws back (the factory's pull, ../factory/pull.ts, moved by a share of its
//     own stage.pullBack so that it goes back level2Belt.camBack further); once it is back, the
//     last lamb is out of the picture and the end's big moment has been (beltOutReady), after
//     trans2.beltOutAfter s more, `level2:out` goes on the bus, kept in state().level2.belt for
//     the next level (at the latest trans2.beltOutMost s after the camera is back).
// That is ?variant=out2=belt. The default, ?variant=out2=vacuum, is the super wool cart instead
// (./out/super-vac.ts): the same card starts it, and it ends with the same `level2:out`.
import type { Ctx } from '../main';
import { buildPull } from '../factory/pull';
import type { Pull } from '../factory/pull';
import type { StationHost } from '../host/index';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import type { Moments } from '../sheep/moments';
import type { WoolBank } from '../wool/bank';
import { beltLine, beltLock, createBelt } from './belt';
import type { Belt, BeltNumbers } from './belt';
import { buildBeltView } from './belt-view';
import type { Pen } from './layout';
import type { Turner } from './turn';
import type { Walker } from './walk';
import { parseVariants } from '../world/variant';
import { installSuperVac } from './out/super-vac';
import type { SuperVacState } from './out/super-vac';

/** Which way out the second level has: the super wool cart (the default) or the belt. */
export function outVariant(search: string): 'vacuum' | 'belt' {
  return parseVariants(search).out2 === 'belt' ? 'belt' : 'vacuum';
}

/**
 * The belt's level is out once the camera is back, every lamb is carried out of the picture and
 * the end's big moment has been, `after` s after the last of those; or, whatever is left, `most` s
 * after the camera is back (pure).
 */
export function beltOutReady(s: { camBackFor: number | null; endedFor: number | null }, after: number, most: number): boolean {
  if (s.camBackFor === null) return false;
  if (s.camBackFor >= most) return true;
  return s.endedFor !== null && Math.min(s.endedFor, s.camBackFor) >= after;
}

/** What the next level is handed (state().level2.belt). */
export interface BeltState {
  phase: Belt['phase'];
  laid: number;
  cam: number;
  out: boolean;
  /** The whole flock (the grown sheep that stay too), those on the belt (in the order they went on), those carried out of the picture. */
  sheep: number;
  riders: number[];
  carried: number;
  /** Wool on the counter when the level went out (null before). */
  wool: number | null;
  /** Each sheep that went on, the first first: how big (its mass and size) and its wool. */
  flock: { id: number; mass: number; scale: number; fleece: number }[];
  /** Which way out this page has, and the super wool cart's own (null with the belt). */
  way: 'vacuum' | 'belt';
  vac: SuperVacState | null;
}

export interface BeltPart {
  readonly active: boolean;
  /** How many sheep the super wool cart has taken off the field so far (the counter no longer counts them). */
  readonly gone: number;
  boxes(): ReturnType<Belt['boxes']>;
  /** The rules, before the stations (sheep.beforeStep). */
  step(dt: number): void;
  /** The look and the camera, every frame. */
  tick(dt: number): void;
  state(): BeltState;
}

/** With the last sheep gone, the end's big moment comes after this stop (s); the counter's second jump so much after its first. */
const END_STOP = 0.08;
const END_AGAIN = 0.2;
/** Its ring and star are this big (as round a thing so many metres across), its puffs of dust this wide, so far apart along the belt (m). */
const END_SIZE = 8;
const END_DUST = 1.7;
const END_STEP = 2.2;

export function installBelt(
  ctx: Ctx,
  deps: {
    field: () => Pen;
    sheep: SheepHandle;
    grab: GrabHandle;
    stations: StationHost;
    walker: Walker;
    wool?: WoolBank;
    moved: () => void;
    turn?: Turner;
    half?: (id: number) => number;
    line: () => { fromFence: number; fromFront: number };
    /** Does this sheep go on the belt (a lamb)? Default: every sheep. */
    goes?: (id: number) => boolean;
    /** A lamb, a teen or a grown sheep (the super wool cart takes them in that order)? Default: by `goes`, a lamb or grown. */
    stageOf?: (id: number) => 'lamb' | 'teen' | 'adult';
    /** The sheep counter jumps (its number as it is). */
    counted?: () => void;
    /** For the end's ring, star and dust. */
    marks?: Pick<Moments, 'grow' | 'cloud'>;
  },
): BeltPart {
  const { tune, bus } = ctx;
  const num = (k: string): number => tune.get(`level2Belt.${k}` as 'level2Belt.top');
  const numbers = (): BeltNumbers => ({
    ...beltLine(deps.field(), { ...deps.line(), out: num('beltOut'), gone: num('beltGone') }),
    top: num('top'),
    wide: num('wide'),
    lay: num('lay'),
    settle: num('settle'),
    every: num('every'),
    room: num('room'),
    step: num('step'),
    reach: num('reach'),
    runLong: num('runLong'),
    runHeight: num('runHeight'),
    runTime: num('runTime'),
    hopHeight: num('hopHeight'),
    hopTime: num('hopTime'),
    hopFast: tune.get('sheep.hopFast'),
    speed: num('speed'),
    pace: num('pace'),
    camBack: num('camBack'),
    camTime: num('camTime'),
    roller: num('roller'),
  });
  let woolOut: number | null = null;
  /** Seconds since the last sheep was carried off (null: not yet), and how far its big moment has got. */
  let ending: number | null = null;
  let ended = 0;
  /** Seconds since the camera got back, and since the end's big moment was over (null: not yet); `level2:out` gone? */
  let camBackFor: number | null = null;
  let endedFor: number | null = null;
  let outSent = false;
  const way = outVariant(window.location.search);
  /** The end's one big moment: where the belt goes out over the fence. */
  const end = (dt: number): void => {
    if (ending === null || ended >= 2) return;
    ending += dt;
    if (ended === 0 && ending >= END_STOP) {
      ended = 1;
      deps.counted?.();
      const p = deps.field();
      const n = numbers();
      const x = p.x + p.hx;
      const seed = (ctx.time.now * 1000) | 0;
      deps.marks?.grow(x, n.top + 0.6, n.z, END_SIZE, seed, { x, y: n.top + 0.3 * END_SIZE, z: n.z });
      for (const k of [-1, 0, 1]) deps.marks?.cloud(x + k * END_STEP, n.top + 0.3, n.z + 0.3, END_DUST, seed + 31 * (k + 2));
    }
    if (ended === 1 && ending >= END_STOP + END_AGAIN) {
      ended = 2;
      endedFor = 0;
      deps.counted?.();
    }
  };
  /** Out once the lambs are all gone and the camera is back (beltOutReady). */
  const goOut = (dt: number): void => {
    if (outSent) return;
    if (camBackFor !== null) camBackFor += dt;
    if (endedFor !== null) endedFor += dt;
    if (!beltOutReady({ camBackFor, endedFor }, tune.get('trans2.beltOutAfter'), tune.get('trans2.beltOutMost'))) return;
    outSent = true;
    woolOut = deps.wool?.total ?? 0;
    bus.emit('level2:out', { sheep: deps.sheep.sim.sheep.length, wool: woolOut, carried: belt.carried });
  };
  const belt = createBelt({
    num: numbers,
    sim: () => deps.sheep.sim,
    stations: deps.stations,
    busy: (id) => deps.walker.has(id),
    goes: deps.goes,
    turn: deps.turn,
    half: deps.half,
    beat(what) {
      if (what === 'gone') deps.counted?.();
      if (what === 'empty') ending = 0;
      if (what === 'out') camBackFor = 0;
    },
  });
  deps.stations.add(belt.station);
  // The hand's lock: every lamb is busy while the belt runs.
  deps.grab.addSink({ over: () => null, cue() {}, take() {}, has: beltLock(belt) });
  bus.on('level2:done', () => {
    if (belt.active || way !== 'belt') return;
    // (a lamb in the hand is let go where it is first)
    const held = deps.grab.held;
    if (held !== null && belt.goes(held)) deps.grab.release();
    belt.start();
    deps.moved();
  });

  const view = buildBeltView(tune, ctx.scene, belt);
  const vac =
    way === 'vacuum'
      ? installSuperVac(ctx, { field: deps.field, sheep: deps.sheep, grab: deps.grab, stations: deps.stations, wool: deps.wool, stageOf: deps.stageOf ?? ((id) => (deps.goes?.(id) ? 'lamb' : 'adult')), marks: deps.marks })
      : null;
  let pull: Pull | null = null;
  return {
    get active() {
      return belt.active || (vac?.active ?? false);
    },
    get gone() {
      return vac?.taken ?? 0;
    },
    boxes: () => belt.boxes(),
    step: (dt) => belt.step(dt),
    tick(dt) {
      view.step(dt);
      vac?.tick(dt);
      if (!belt.active) return;
      end(dt);
      goOut(dt);
      pull ??= buildPull(ctx.scene, ctx.camera, tune);
      const per = tune.get('stage.pullBack');
      pull.set(per > 0 ? (belt.cam * num('camBack')) / per : 0, 0);
    },
    state() {
      const sim = deps.sheep.sim;
      return {
        phase: belt.phase,
        laid: belt.laid,
        cam: belt.cam,
        out: belt.out,
        sheep: sim.sheep.length,
        riders: belt.riders.map((r) => r.id),
        carried: belt.carried,
        wool: woolOut,
        flock: belt.riders.map((r) => {
          const s = sim.get(r.id);
          return { id: r.id, mass: s?.mass ?? 1, scale: s?.scale ?? 1, fleece: s?.fleece ?? 0 };
        }),
        way,
        vac: vac?.state() ?? null,
      };
    },
  };
}
