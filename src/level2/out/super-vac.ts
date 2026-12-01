// The second level's way out, the super wool cart (?variant=out2=vacuum, the default; the belt is
// ?variant=out2=belt): started by `level2:done` (the last card, the "?", bought), it takes every
// sheep off the field, drives off with them, and the camera goes on to the right to the third
// level, whose page opens as the picture is bare paper (`level2:out`, src/flow/onward.ts). Seconds
// and sizes are tune trans2; who goes when is ./plan.ts; the cart as drawn is ./super-vac-view.ts.
//
//   0.00  the card bought: the hand lets go and takes nobody more; every sheep stops where it is
//         (taken over as a station's, wherever it was); the cloning machines make no more.
//   0.10  a big shadow comes in from the right, and the camera goes a little to the right with it.
//   0.15  the cart drives in from off the picture, past its place, stops with a thump (0.45),
//         rocks and is back on its place (0.58), outside the fence: even as it overshoots, its
//         funnel stays short of it. The sheep hop once and look round at it.
//   0.60  on: its gauge's needle into the green, it hums. The wind winds into its funnel and the
//         wool comes off every sheep, the nearest first: each braces, is drawn to it, and its coat
//         is off with a jerk, a cloud where it stood, its tufts into the funnel, the counter
//         jumping (all of it was counted at 0.00); it hops back and shivers. Wool is all the cart
//         takes: nothing else on the floor stirs.
//   1.68  yellow: the sheep themselves, one by one (./plan.ts: when; ./act.ts: how), the small
//         ones first: each is caught, skids, holds on with one end in the air and flies in; those
//         whose turn has not come try to get away and slip towards it.
//    ..   red, as the first that is not small leaves the ground: the middle-sized and the big
//         ones, the same way; the last sticks in the lip (4.78), kicking, and goes in with a pop
//         (5.00). Each one in is gone (only wool is heaped in the cart's box).
//   5.00  switched off: the needle falls back to nothing; at leaveAt (5.55) it backs off to the
//         right, quicker and quicker, until all of it is out of the picture; over goneWait s the
//         camera draws back, smooth in and out, to the third level's distance; then it goes on to
//         the right, quicker and quicker, until the field is off the picture, and the third
//         level's page goes on from there. Its chimneys let out no steam all along.
// The old end, ?variant=in3=cloud: each one in looks out of the wool in the box a moment later;
// still at 5.00, it swells, sneezes (5.45), is blown back, and a
// bank of cloud rolls over the picture (all cloud at 5.80) as the page changes; in3=cut: the
// sneeze without the cloud.
// A click or a key does not hurry it: it plays at its own pace (trans2.rush is no longer used by a press).
// `level2:outBeat` names each beat as it comes, for the sound to come.
import type { Ctx } from '../../main';
import { Vector3 } from 'three';
import type { Quaternion } from 'three';
import { pulledPose } from '../../factory/pull';
import { buildCloudCover, COVERED } from '../../flow/cloud-cover';
import { slideHud } from '../../flow/hud-slide';
import type { HudSlide } from '../../flow/hud-slide';
import type { CloudCover } from '../../flow/cloud-cover';
import type { Station, StationPose } from '../../host/api';
import type { StationHost } from '../../host/index';
import type { GrabHandle } from '../../sheep/grab';
import type { SheepHandle } from '../../sheep/index';
import type { Moments } from '../../sheep/moments';
import { layersOf } from '../../sheep/sim';
import type { WoolBank } from '../../wool/bank';
import { parseVariants } from '../../world/variant';
import type { Pen } from '../layout';
import { towardOf } from '../vacuum-pose';
import { CART } from '../vacuum-view';
import { actAt, pluckAt, slidAt } from './act';
import type { ActNumbers, ActSheep } from './act';
import { kindOf, planOut } from './plan';
import type { Kind, OutNumbers, OutTurn } from './plan';
import { buildSuperVacView } from './super-vac-view';
import { sneezePuffs } from './sneeze';
import type { Puff, Rut, SuperVacPose, Trail, Tuft } from './super-vac-view';

/** What the tests read (state().level2.belt.vac). */
export interface SuperVacState {
  on: boolean;
  /** Seconds into it (as run: faster when rushed), and how fast it runs now. */
  t: number;
  rate: number;
  beat: string;
  sheep: number;
  /** Taken over so far, in the funnel so far. */
  held: number;
  in: number;
  /** Wool all its sheep had (counted at the start) and how much of it the counter has had. */
  wool: number;
  shown: number;
  out: boolean;
  /** How far drawn back the camera is (its distance against level 2's own), and where it looks. */
  cam: number;
  /** Where the cart's middle is (m) and how long it is; when it was all out of the picture, driving off (-1: not yet, or it does not drive off). */
  cartX: number;
  cartZ: number;
  cartLong: number;
  goneAt: number;
  /** How many puffs its chimneys have let out so far. */
  chimneyPuffs: number;
  /** Going on to the third level: how big a metre on the floor is at the picture's middle (its half widths; 0: not measured yet). */
  panK: number;
  /** Each sheep: what it does now and where it is drawn (m). */
  who: { id: number; kind: Kind; phase: One['phase']; x: number; z: number; y: number }[];
}

export interface SuperVacPart {
  readonly active: boolean;
  /** How many sheep are in the funnel so far (no longer on the field). */
  readonly taken: number;
  tick(dt: number): void;
  state(): SuperVacState;
}

interface One {
  id: number;
  kind: Kind;
  turn: OutTurn;
  /** Where it stood, the way it faced, how big it is, the wool it had (layers) and was worth (puffs). */
  x: number;
  z: number;
  heading: number;
  scale: number;
  layers: number;
  puffs: number;
  /** Ours yet (taken over)? Its wool counted on the counter yet? Has it kicked up dust as it was caught, as it left the ground? */
  held: boolean;
  woolShown: boolean;
  dusted: boolean;
  lifted: boolean;
  /** Where in the box it looks out (its own spot), set as it goes in. */
  peekX: number;
  peekZ: number;
  /** What it is doing now (tests). */
  phase: 'stand' | 'wool' | 'wait' | 'drag' | 'cling' | 'fly' | 'stuck' | 'in' | 'peek';
}

const TAU = Math.PI * 2;
const clamp01 = (u: number): number => Math.max(0, Math.min(1, u));
const easeOut = (u: number, p = 3): number => 1 - (1 - clamp01(u)) ** p;
const smooth = (u: number): number => {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
};
/** Overshoots a little and settles (as GSAP's back.out). */
const backOut = (u: number): number => {
  const t = clamp01(u) - 1;
  const s = 1.7;
  return 1 + t * t * ((s + 1) * t + s);
};
const elasticOut = (u: number): number => {
  const t = clamp01(u);
  if (t === 0 || t === 1) return t;
  return 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * TAU) / 3) + 1;
};
/** A short swell 1 -> 1 + by -> 1 over `time` s, `since` s after it began (1 outside). */
const pulse = (since: number, time: number, by: number): number => (since < 0 || since > time ? 1 : 1 + by * Math.sin((Math.PI * since) / time));

/** The needle's way round, radians from straight up: the green, yellow and red thirds over the upper half. */
const NEEDLE = { zero: -Math.PI / 2, green: [-Math.PI / 2 + 0.12, -Math.PI / 6 - 0.05], yellow: [-Math.PI / 6 + 0.06, Math.PI / 6 - 0.06], red: [Math.PI / 6 + 0.06, Math.PI / 2 - 0.1], pin: Math.PI / 2 - 0.04 } as const;

/** The beats, in order, as `level2:outBeat` names them, and when each comes (tune trans2). */
const BEATS = ['shadow', 'drive', 'stop', 'on', 'wool', 'yellow', 'red', 'stuck', 'pop', 'quiet', 'swell', 'sneeze', 'cover'] as const;
/** Driving off instead (the default): the same up to `quiet`, then switched off, off it goes, out of the picture, and the level is out. */
const DRIVE_BEATS = ['shadow', 'drive', 'stop', 'on', 'wool', 'yellow', 'red', 'stuck', 'pop', 'quiet', 'off', 'leave', 'gone', 'out'] as const;
/** Switched off, its needle takes this long (s) to fall back from the stop to nothing. */
const OFF_FALL = 0.28;

export function installSuperVac(
  ctx: Ctx,
  deps: {
    field: () => Pen;
    sheep: SheepHandle;
    grab: GrabHandle;
    stations: StationHost;
    wool?: WoolBank;
    /** A lamb, a teen or a grown sheep? */
    stageOf: (id: number) => 'lamb' | 'teen' | 'adult';
    marks?: Pick<Moments, 'grow' | 'cloud'>;
  },
): SuperVacPart {
  const { tune, bus } = ctx;
  const num = (k: string): number => tune.get(`trans2.${k}` as 'trans2.size');
  const variants = parseVariants(window.location.search);
  const cut = variants.in3 === 'cut';
  /** How it ends: it sneezes and its cloud covers the change (?variant=in3=cloud), or it sneezes and the page just changes (in3=cut); by default it is switched off and drives off to the right, and the field is seen empty a moment. */
  const drive = variants.in3 !== 'cloud' && !cut;
  /** The camera stays as near as the level has it, the cart half in the picture (?variant=vaccam=far: drawn back to camMid, the whole cart in it). */
  const near = variants.vaccam !== 'far';
  /** Seen from near it stands outside the fence, its funnel nearClear m short of it even as it overshoots its place coming in. */
  const fenceOut = (): number => {
    const f = deps.field();
    return f.x + f.hx + tune.get('level2Models.fenceThick') / 2;
  };
  const stopX = (): number => (near ? fenceOut() + num('nearClear') + 0.5 * long() + num('over') : num('stopX'));
  const stopZ = (): number => num(near ? 'nearStopZ' : 'stopZ');
  const sizeKey = near ? (variants.vacsize === 'mid' ? 'nearSizeMid' : 'nearSize') : 'size';

  let on = false;
  let t = 0;
  let rate = 1;
  let rushed = false;
  let out = false;
  let beat = '';
  let beatsDone = 0;
  let woolAll = 0;
  let woolShown = 0;
  let woolWaiting = 0;
  let woolFlushAt = 0;
  let inCount = 0;
  let ones: One[] = [];
  let baseAim = 0;
  let cover: CloudCover | null = null;
  let turned = 0;
  /** The machine's look that is followed (shudder phases). */
  let hum = 0;
  /** When things went into the funnel, and how big each was (for the lip's and hoops' pop, and the cart's swallow). */
  const gulps: { at: number; big: number }[] = [];
  /** The gears as planned (the third comes with the first sheep that is not small). */
  let gear2 = 0;
  let gear3 = 0;
  const entered = new Set<number>();
  let tufts: { x: number; y: number; z: number; from: number; time: number; size: number; arc: number }[] = [];
  const view = buildSuperVacView(tune, ctx.scene);
  /** When its chimneys last puffed. */
  let puffedAt = -1;
  let sneezed = false;
  /** Driving off: when it was all out of the picture (-1: not yet), and whether it has kicked up dust pulling away. */
  let goneAt = -1;
  let lastPose: SuperVacPose | null = null;
  let chimneyPuffs = 0;
  let leftDust = false;
  const corner = new Vector3();

  const station: Station = {
    name: 'super cart',
    takes: () => false,
    free: () => 0,
    door: () => null,
    over: () => null,
    cue() {},
    enter() {},
    lost(id) {
      const one = ones.find((o) => o.id === id);
      if (one) one.held = false;
    },
  };
  deps.stations.add(station);
  // (the hand takes none of them from the card on: each is ours, drawn with `grab: false`)

  /** The cart's size and where its lip is to be once it stands on its place. */
  function long(): number {
    return num(sizeKey) * tune.get('level2.vacuumLong');
  }
  const restLip = (): { x: number; y: number; z: number } => ({ x: stopX() - 0.5 * long(), y: CART.lip.y * long(), z: stopZ() });

  const numbers = (): OutNumbers => ({
    mouth: restLip(),
    woolAt: num('woolAt'),
    woolSpread: num('woolSpread'),
    woolEach: num('woolEach'),
    sheepAt: num('gear2'),
    lastIn: num('lastIn'),
    stuckAt: num('stuckAt'),
    popAt: num('popAt'),
    shift: num('shift'),
    quicken: num('quicken'),
    room: { small: num('roomSmall'), mid: num('roomMid'), big: num('roomBig') },
    skid: {
      small: { far: num('slideSmall'), time: num('slideSmallTime') },
      mid: { far: num('slideMid'), time: num('slideMidTime') },
      big: { far: num('slideBig'), time: num('slideBigTime') },
    },
    cling: { small: num('clingSmall'), mid: num('clingMid'), big: num('clingBig') },
    flyBase: num('flyBase'),
    flyPer: num('flyPer'),
    flyMost: num('flyMost'),
  });

  const fence = (): number => {
    const f = deps.field();
    return f.x + f.hx - 1.5;
  };

  /** What a sheep's act goes by (./act.ts). */
  const act = (): ActNumbers => ({
    hopAt: num('driveEnd'),
    gear1: num('gear1'),
    gear2,
    gear3,
    woolEach: num('woolEach'),
    pluck: num('pluck'),
    tug: num('tug'),
    hopBack: num('hopBack'),
    creep2: num('creep2'),
    creep3: num('creep3'),
    creepMost: num('creepMost'),
    fenceX: fence(),
    jolt2: num('jolt2'),
    jolt3: num('jolt3'),
    arcPer: num('arcPer'),
    arcMost: num('arcMost'),
    swirl: num('swirl'),
    flyBig: num('flyBig'),
    flyBigSmall: num('flyBigSmall'),
    stretch: num('stretch'),
    shrinkNear: num('shrinkNear'),
    shrinkTo: num('shrinkTo'),
  });
  const asActed = (o: One): ActSheep => ({ id: o.id, kind: o.kind, x: o.x, z: o.z, heading: o.heading, scale: o.scale, layers: o.layers });

  const start = (): void => {
    if (on) return;
    on = true;
    const sim = deps.sheep.sim;
    // (a sheep in the hand is let go where it is)
    if (deps.grab.held !== null) deps.grab.release();
    const list = sim.sheep.map((s) => ({ id: s.id, x: s.x, z: s.z, kind: kindOf(deps.stageOf(s.id)), layers: layersOf(s) }));
    const plan = planOut(list, numbers());
    gear2 = plan.gear2;
    gear3 = plan.gear3;
    const turns = new Map(plan.turns.map((r) => [r.id, r]));
    ones = [];
    for (const s of sim.sheep) {
      const turn = turns.get(s.id);
      if (!turn) continue;
      // every whole layer of its wool comes off now, and is counted now (shown as it flies)
      const layers = layersOf(s);
      let puffs = 0;
      for (let k = 0; k < 64; k++) {
        const got = sim.shear(s.id);
        if (!(got > 0)) break;
        puffs += got;
      }
      woolAll += puffs;
      ones.push({ id: s.id, kind: turn.kind, turn, x: s.x, z: s.z, heading: s.heading, scale: s.scale, layers, puffs, held: false, woolShown: false, dusted: false, lifted: false, peekX: 0, peekZ: 0, phase: 'stand' });
    }
    seizeAll();
    // where the camera looks now: where its line of sight meets the floor
    const cam = ctx.camera;
    const d = cam.getWorldDirection(cam.position.clone());
    baseAim = d.y < -1e-6 ? cam.position.z + (d.z * cam.position.y) / -d.y : 0;
    cover = cut || drive ? null : buildCloudCover(document.body, { name: 'level2-out-cloud' });
    tell('card');
  };
  bus.on('level2:done', start);

  const seizeAll = (): void => {
    for (const o of ones) {
      if (o.held) continue;
      if (deps.stations.ownerOf(o.id) === station) {
        o.held = true;
        continue;
      }
      const s = deps.sheep.sim.get(o.id);
      if (!s) continue;
      // (from where it is now: it may have come down from a hop since)
      if (deps.stations.seize(o.id, station)) {
        o.held = true;
        o.x = s.x;
        o.z = s.z;
        o.heading = s.heading;
      }
    }
  };

  const tell = (name: string, extra: { sheep?: number } = {}): void => {
    beat = name;
    bus.emit('level2:outBeat', { beat: name, ...extra });
  };

  // (a click or a key does not hurry it: it plays at its own pace)
  /** Up to here it would run faster, were it rushed (it is not: nothing rushes it). */
  const rushEnd = (): number => num(drive ? 'leaveAt' : 'sneezeAt');
  /** When the camera starts back to where the third level stands: at the sneeze, or once the empty field has been seen goneWait s (not yet known: never). */
  const endFrom = (): number => (drive ? (goneAt < 0 ? Infinity : goneAt + num('goneWait')) : num('sneezeAt'));

  /** The needle at `t`. */
  const needleAt = (wobble: number): number => {
    const g1 = num('gear1');
    const g2 = gear2;
    const g3 = gear3;
    const stuck = num('stuckAt');
    const pop = num('popAt');
    const quiet = num('quietEnd');
    const sneeze = num('sneezeAt');
    if (t < g1) return NEEDLE.zero;
    if (t < g2) return NEEDLE.green[0] + (NEEDLE.green[1] - NEEDLE.green[0]) * clamp01((t - g1) / (g2 - g1)) - 0.12 * (1 - backOut((t - g1) / 0.15));
    if (t < g3) return NEEDLE.yellow[0] + (NEEDLE.yellow[1] - NEEDLE.yellow[0]) * clamp01((t - g2) / (g3 - g2)) + 0.035 * wobble;
    if (t < stuck) return NEEDLE.red[0] + (NEEDLE.red[1] - NEEDLE.red[0]) * clamp01((t - g3) / (stuck - g3)) + 0.06 * wobble;
    if (t < pop) return NEEDLE.pin - 0.18 * Math.abs(Math.sin(((t - stuck) / (pop - stuck)) * 3 * Math.PI));
    // (switched off: the needle falls back to nothing, quicker and quicker, and knocks against its stop)
    if (drive) {
      const u = (t - pop) / OFF_FALL;
      if (u < 1) return NEEDLE.pin + (NEEDLE.zero - NEEDLE.pin) * u * u;
      const since = t - pop - OFF_FALL;
      return NEEDLE.zero + 0.25 * Math.exp(-8 * since) * Math.abs(Math.sin(16 * since));
    }
    if (t < quiet) return NEEDLE.pin + (0 - NEEDLE.pin) * smooth((t - pop) / (quiet - pop));
    if (t < sneeze - 0.1) return TAU * smooth((t - quiet) / Math.max(0.05, sneeze - 0.1 - quiet)) + NEEDLE.pin * clamp01((t - quiet) / Math.max(0.05, sneeze - 0.1 - quiet));
    if (t < sneeze) return TAU + NEEDLE.pin;
    // (back to nothing with a wobble)
    return NEEDLE.zero + 0.3 * Math.exp(-6 * (t - sneeze)) * Math.cos(18 * (t - sneeze));
  };

  /**
   * Driving off, the last one in (the one that stuck) pops a burst of wool out of the lip, `since`
   * s after it went in: out towards the field and round, big at once and shrinking away within
   * popBurst s, drawn at the lip (so none of it is left hanging in the air as the cart goes).
   */
  const popBurst = (since: number, r: number): Puff[] => {
    const life = num('popBurst');
    if (since < 0 || since >= life) return [];
    const u = since / life;
    const grow = Math.min(1, 0.45 + since / 0.06);
    const shrink = u < 0.35 ? 1 : 1 - ((u - 0.35) / 0.65) ** 1.4;
    const out: Puff[] = [];
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + 0.4;
      const ring = k === 0 ? 0 : 0.75;
      // (out of the lip towards the field, -x, and round it)
      const dx = -1;
      const dy = ring * Math.sin(a) + 0.15;
      const dz = ring * Math.cos(a);
      const len = Math.hypot(dx, dy, dz);
      out.push({ dx: dx / len, dy: dy / len, dz: dz / len, far: r * (0.35 + 1.1 * easeOut(u)), size: r * (k === 0 ? 0.6 : 0.42) * grow * shrink });
    }
    return out;
  };

  /** How far to the right it has driven off by `at` (m; 0 before leaveAt). */
  const leftBy = (at: number): number => {
    const u = (at - num('leaveAt')) / num('leaveTime');
    return u <= 0 ? 0 : num('leaveFar') * (u < 1 ? u * u : 2 * u - 1);
  };

  /** The cart this frame. */
  const cartPose = (): SuperVacPose => {
    const L = long();
    const g1 = num('gear1');
    const g2 = gear2;
    const g3 = gear3;
    const stuck = num('stuckAt');
    const pop = num('popAt');
    const quiet = num('quietEnd');
    const sneeze = num('sneezeAt');
    const driveAt = num('driveAt');
    const driveEnd = num('driveEnd');
    const settle = num('settleEnd');
    const stop = stopX();
    const from = num('fromX');
    let x = from;
    if (t >= driveAt) x = from + (stop - num('over') - from) * easeOut((t - driveAt) / Math.max(0.01, driveEnd - driveAt), 2);
    if (t >= driveEnd) x = stop - num('over') + num('over') * backOut((t - driveEnd) / Math.max(0.01, settle - driveEnd));
    // (blown back by its own sneeze)
    if (!drive && t >= sneeze) x += num('recoil') * easeOut((t - sneeze) / 0.3);
    // (or off it goes the way it came, backing away to the right, quicker and quicker, and on at that speed)
    const leave = drive ? leftBy(t) : 0;
    x += leave;
    // its hum: how hard by gear
    const gear = t < g1 ? 0 : t < g2 ? 1 : t < g3 ? 2 : t < pop ? 3 : 0;
    const amp = [0, 0.03, 0.06, 0.1][gear];
    const freq = [0, 8, 12, 16][gear];
    let buzzY = amp * Math.sin(hum * freq * TAU);
    let buzzX = t >= stuck && t < pop ? 0.05 * Math.sin(hum * 21 * TAU) : 0;
    // (rocks once as it stops)
    let tip = t >= driveEnd && t < settle + 0.3 ? -0.05 * Math.sin(((t - driveEnd) / (settle + 0.3 - driveEnd)) * TAU) * (1 - clamp01((t - driveEnd) / (settle + 0.3 - driveEnd))) : 0;
    let swell = pulse(t - g2, 0.15, 0.06) * pulse(t - g3, 0.15, 0.08);
    // its gulps: each sheep in
    let lip = 1;
    const hoops = [1, 1, 1];
    let gulp = 1;
    for (const { at, big } of gulps) {
      const since = t - at;
      if (since < 0 || since > 0.5) continue;
      lip = Math.max(lip, pulse(since, 0.12, 0.06 + 0.08 * big));
      for (let k = 0; k < 3; k++) hoops[2 - k] = Math.max(hoops[2 - k], pulse(since - 0.06 * k, 0.08, 0.12 + 0.2 * big));
      // (it swallows: the whole cart swells a little as each goes down)
      gulp = Math.max(gulp, pulse(since - 0.1, 0.16, num('gulp') * big));
    }
    swell *= gulp;
    // the last one sticking: the lip stretched; it goes in with a pop
    if (t >= stuck && t < pop) lip = 1.15 + 0.04 * Math.sin((t - stuck) * 30);
    if (t >= pop && t < pop + 0.25) {
      const u = (t - pop) / 0.25;
      lip = 1 - 0.1 * Math.sin(Math.PI * u);
      for (let k = 0; k < 3; k++) hoops[2 - k] = Math.max(hoops[2 - k], pulse(t - pop - 0.06 * k, 0.12, 0.4));
    }
    // (pulling away it dips its nose a moment)
    if (drive && t >= num('leaveAt')) tip = -0.05 * Math.sin(Math.PI * clamp01((t - num('leaveAt')) / 0.45));
    // it swells and holds its breath, tipped up; then sneezes
    if (!drive && t >= quiet && t < sneeze) {
      const u = clamp01((t - quiet) / Math.max(0.05, sneeze - 0.05 - quiet));
      swell = 1 + (num('swell') - 1) * smooth(u);
      tip = 0.26 * smooth(u);
      if (t < sneeze - 0.05) {
        buzzY = 0.04 * u * Math.sin(hum * 26 * TAU);
        buzzX = 0.04 * u * Math.sin(hum * 19 * TAU);
      }
    }
    if (!drive && t >= sneeze) {
      const u = (t - sneeze) / 0.4;
      swell = 0.9 + 0.1 * elasticOut(u);
      tip = 0.26 * (1 - easeOut((t - sneeze) / 0.12)) - 0.08 * Math.sin(Math.PI * clamp01(u)) * (1 - clamp01(u));
    }
    // (and drawing its breath in, hard, while it swells)
    const breath = !drive && t >= quiet && t < sneeze - 0.05;
    const wind = breath ? 1 : t >= num('woolAt') - 0.05 && t < pop ? (gear >= 3 ? 1 : gear === 2 ? 0.7 : 0.4) : 0;
    // (a fan of arms out of the lip over the whole field: further with each gear, sweeping a little)
    const f = deps.field();
    const lipAt = restLip();
    const far = (gear >= 3 || breath ? 1 : gear === 2 ? 0.8 : 0.55) * smooth((t - num('woolAt') + 0.05) / 0.3);
    const fan = [-0.85, -0.42, 0, 0.42, 0.85].map((c, k) => {
      const tx = f.x - 0.45 * f.hx;
      const tz = f.z + f.hz * c + 1.5 * Math.sin(hum * 1.7 + 2.1 * k);
      return { yaw: Math.atan2(tz - lipAt.z, lipAt.x - tx), reach: far * Math.hypot(tx - lipAt.x, tz - lipAt.z) };
    });
    const caps = [0, 0.15, 0.3, 0.45][gear] * L * 0.02 * Math.abs(Math.sin(hum * (6 + 3 * gear) * TAU));
    const woolAt = num('woolAt');
    return {
      x,
      z: stopZ(),
      long: L,
      buzzY,
      buzzX,
      tip,
      swell,
      lip,
      hoops,
      needle: needleAt(Math.sin(hum * 23 * TAU)),
      heap: clamp01((t - woolAt) / Math.max(0.05, g2 - woolAt)),
      caps,
      wind,
      fan,
      turned,
      gear: breath ? 3 : gear,
      glow: breath ? 0.6 + 0.4 * Math.sin(hum * 30) : gear > 0 ? 0.55 + 0.25 * Math.sin(hum * (4 + 3 * gear)) * (t - g2 < 0.25 || t - g3 < 0.25 ? 1.6 : 1) : 0,
      shadow: clamp01((t - num('shadowAt')) / 0.3),
      shadowX: x - 4 * (1 - clamp01((t - num('shadowAt')) / Math.max(0.05, driveEnd - num('shadowAt')))),
    };
  };

  /** A sheep's pose this frame. */
  const sheepPose = (o: One, lip: { x: number; y: number; z: number; r: number }, peek: { x: number; y: number; z: number }, peekRank: number): Partial<StationPose> | null => {
    const r = o.turn;
    const base: Partial<StationPose> = { x: o.x, z: o.z, y: 0, heading: o.heading, show: true, grab: false, layers: o.layers, size: 1, squash: 0, long: 0, pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, sway: 0, roll: 0, shut: false, swell: 0, wide: 0 };
    // in the funnel: gone (driving off); or hidden, then looking out of the wool in the box
    if (t >= r.popAt && drive) {
      o.phase = 'in';
      return { ...base, show: false };
    }
    if (t >= r.popAt) {
      const since = t - r.popAt - num('peekAfter');
      o.phase = since < 0 || peekRank >= num('peekMost') ? 'in' : 'peek';
      if (since < 0 || peekRank >= num('peekMost') || goneAt >= 0) return { ...base, show: false };
      const L = long();
      const rise = backOut(since / 0.25);
      const breath = !drive && t >= num('quietEnd') && t < num('sneezeAt');
      const sink = breath ? 0.5 * smooth((t - num('quietEnd')) / 0.3) : 0;
      // (the sneeze jolts them; or, driving off, the cart pulling away does)
      const joltAt = drive ? num('leaveAt') : num('sneezeAt');
      const jolt = t >= joltAt ? (drive ? 0.5 : 1) * Math.sin(Math.PI * clamp01((t - joltAt) / 0.45)) : 0;
      const size = num('peekSize') / Math.max(0.3, o.scale) * Math.min(1, o.scale);
      const held = breath ? smooth((t - num('quietEnd')) / 0.3) : 0;
      return {
        ...base,
        x: peek.x + o.peekX * L,
        z: peek.z + o.peekZ * L,
        y: peek.y - 0.9 * size * o.scale + (rise - 1) * 1.2 - sink + jolt,
        heading: Math.atan2(-1, 0.6) + o.peekX * 2,
        size,
        layers: 0,
        tuck: 1,
        headTurn: since > 0.25 && since < 0.7 ? 0.5 * Math.sin((since - 0.25) * 28) * (1 - (since - 0.25) / 0.45) : 0,
        // (holding their breath with it: puffed up, eyes shut; the sneeze jolts them, eyes wide)
        swell: held * 0.18,
        squash: held * 0.15 + (jolt > 0 ? -0.15 * Math.sin(Math.PI * clamp01((t - joltAt) / 0.2)) : 0),
        shut: (since > 0.75 && since < 0.85) || held > 0.3,
        wide: jolt > 0 ? 1 : 0,
        ears: jolt > 0 ? 1 : 0.3,
      };
    }
    // the last one, stuck in the lip: half in, kicking; two gulps take it further in
    if (r.stuck && t >= r.inAt) {
      o.phase = 'stuck';
      const mid = 0.55 * o.scale;
      const since = t - r.inAt;
      const whole = Math.max(0.1, r.popAt - r.inAt);
      const pushes = smooth((since - 0.35 * whole) / 0.06) + smooth((since - 0.7 * whole) / 0.06);
      const kick = Math.sin(since * 45);
      const size = 0.9;
      // (its rump in the lip, its head and front legs out: it came to a stop with a jolt)
      const jolt = Math.exp(-9 * since) * Math.cos(since * 32);
      const away = Math.atan2(-1, 0);
      return {
        ...base,
        x: lip.x - 0.35 * lip.r + 0.3 * pushes - 0.5 * jolt,
        y: lip.y - mid * size + 0.06 * Math.sin(since * 31),
        z: lip.z,
        heading: away,
        size,
        layers: 0,
        tuck: 0.5 + 0.5 * kick,
        pitch: -0.2,
        ears: -0.4,
        wide: 1,
        squash: 0.1 * kick,
        long: 0.25 * Math.max(0, jolt),
        roll: 0.08 * kick,
      };
    }
    // everything before that: ./act.ts
    const now = actAt(t, asActed(o), r, lip, act(), towardOf(o.x, o.z, o.heading, lip.x, lip.z));
    o.phase = now.phase;
    if (now.fly) {
      const f = now.fly;
      trails.push({ x: f.x, y: f.y, z: f.z, bx: -f.dx, by: -f.dy, bz: -f.dz, long: Math.min(3, 9 * f.u) * (1 - 0.5 * f.u) });
    }
    return { ...base, ...now.pose };
  };

  const L0 = { done: false };
  let trails: Trail[] = [];
  const drawn = new Map<number, { x: number; y: number; z: number }>();
  let seeded = 0;
  let poppedAt = -1;
  const run = (): void => {
    trails = [];
    seizeAll();
    const lipNow = view.lip();
    const lip = view.ready && lipNow.r > 0.01 ? lipNow : { ...restLip(), r: CART.lip.r * long() };
    const n = act();
    const seed = (): number => ((ctx.time.now * 1000) | 0) + 17 * seeded++;
    // each coat as it comes off: a cloud of wool where the sheep stands, its tufts on their way
    // (the coat itself first, then the bits), and the counter (at most every 0.05 s)
    const crowd = ones.reduce((sum, o) => sum + Math.min(num('tufts'), Math.max(1, Math.round(o.layers))), 0) > num('tuftsCrowd');
    for (const o of ones) {
      const off = pluckAt(o.turn, n);
      if (o.woolShown || off === null || t < off) continue;
      o.woolShown = true;
      woolWaiting += o.puffs;
      const at = slidAt(off, asActed(o), o.turn, lip, n);
      const far = Math.hypot(lip.x - at.x, lip.z - at.z);
      deps.marks?.cloud(at.x + at.dx * 0.5 * o.scale, 1.1 * o.scale, at.z + at.dz * 0.5 * o.scale, num('pluckPuff') * o.scale, seed());
      const count = Math.min(crowd ? num('tuftsMany') : num('tufts'), Math.max(1, Math.round(o.layers)));
      for (let k = 0; k < count; k++) {
        const coat = k === 0;
        tufts.push({
          x: at.x + (coat ? 0 : (Math.random() - 0.5) * 0.9 * o.scale),
          y: (coat ? 0.8 : 0.6 + 0.7 * Math.random()) * o.scale,
          z: at.z + (coat ? 0 : (Math.random() - 0.5) * 0.9 * o.scale),
          from: off + (coat ? 0 : 0.03 + (0.14 * k) / count),
          time: num('tuftBase') + far * num('tuftPer') + (coat ? 0.06 : 0),
          size: (coat ? num('coatSize') : 0.34) * o.scale,
          arc: num('tuftArc') * (coat ? 1 : 0.6 + 0.8 * Math.random()),
        });
      }
    }
    if (woolWaiting > 0 && t >= woolFlushAt) {
      deps.wool?.add(woolWaiting);
      woolShown += woolWaiting;
      woolWaiting = 0;
      woolFlushAt = t + 0.05;
    }
    // caught, a sheep kicks up dust under its feet; and again as its last feet leave the ground
    for (const o of ones) {
      if (!o.dusted && t >= o.turn.caughtAt + 0.04) {
        o.dusted = true;
        const at = slidAt(t, asActed(o), o.turn, lip, n);
        deps.marks?.cloud(at.x - at.dx * 0.4 * o.scale, 0.15, at.z - at.dz * 0.4 * o.scale, num('dust') * o.scale, seed());
      }
      if (!o.lifted && t >= o.turn.flyFrom) {
        o.lifted = true;
        const at = slidAt(t, asActed(o), o.turn, lip, n);
        deps.marks?.cloud(at.x - at.dx * 0.5 * o.scale, 0.15, at.z - at.dz * 0.5 * o.scale, 1.4 * num('dust') * o.scale, seed());
      }
    }
    // the wind has hold of one: gusts run from it up into the funnel, while its coat is drawn
    // and from the moment it is caught till it is off the ground; and its feet leave tracks on
    // the floor as far as it has been dragged (they close up once it is gone)
    const ruts: Rut[] = [];
    for (const o of ones) {
      const a = asActed(o);
      const off = pluckAt(o.turn, n);
      const drawn = off !== null && o.turn.woolFrom !== null && t >= o.turn.woolFrom && t < off;
      const held = t >= o.turn.caughtAt && t < o.turn.flyFrom + 0.1;
      const at = slidAt(Math.min(t, o.turn.flyFrom), a, o.turn, lip, n);
      if (drawn || held) {
        const top = 0.8 * o.scale;
        const dx = lip.x - at.x;
        const dy = lip.y - top;
        const dz = lip.z - at.z;
        const far = Math.hypot(dx, dy, dz) || 1;
        const since = t - (drawn ? o.turn.woolFrom! : o.turn.caughtAt);
        for (let k = 0; k < 2; k++) {
          // (each sets off slowly and is quick and long by the time it is at the lip)
          const u = (since * 2.6 + k / 2 + o.id * 0.37) % 1;
          const e = u * u;
          trails.push({ x: at.x + dx * e, y: top + dy * e + 0.8 * Math.sin(Math.PI * u), z: at.z + dz * e, bx: -dx / far, by: -dy / far, bz: -dz / far, long: Math.min(far * 0.3, 1 + 5 * u), wide: (0.14 + 0.16 * o.scale) * Math.sin(Math.PI * u) ** 0.6 });
        }
      }
      const gone = t - o.turn.flyFrom;
      const wide = 0.26 * o.scale * (gone > 0 ? 1 - clamp01(gone / 0.9) : 1);
      const far = Math.hypot(at.x - o.x, at.z - o.z);
      if (far > 0.15 && wide > 0.01) {
        for (const side of [-1, 1]) {
          const ox = -at.dz * side * 0.2 * o.scale;
          const oz = at.dx * side * 0.2 * o.scale;
          ruts.push({ x0: o.x + ox, z0: o.z + oz, x1: at.x + ox, z1: at.z + oz, wide });
        }
      }
    }
    // into the funnel
    for (const o of ones) {
      if (o.turn.popAt <= t && !entered.has(o.id)) {
        entered.add(o.id);
        gulps.push({ at: o.turn.popAt, big: o.kind === 'small' ? 0.5 : o.kind === 'mid' ? 0.75 : 1 });
        // (a puff out of the lip as it goes down: not one on top of the other; a big one for the one that stuck)
        // (driving off, the one that stuck pops out a burst that goes with the cart: popBurst)
        if ((o.turn.stuck && !drive) || (!o.turn.stuck && t - poppedAt >= 0.16)) {
          poppedAt = t;
          deps.marks?.cloud(lip.x + 0.15 * lip.r, lip.y + 0.5 * lip.r, lip.z, num('popPuff') * (o.turn.stuck ? 2.2 : o.kind === 'small' ? 0.7 : 1), seed());
        }
        inCount++;
        // (where in the box it looks out: spread over the heap)
        o.peekX = (Math.random() - 0.5) * 0.18;
        o.peekZ = (Math.random() - 0.5) * 0.22;
        tell(o.turn.stuck ? 'pop' : 'in', { sheep: o.id });
      }
    }
    gulps.sort((a, b) => a.at - b.at);
    while (gulps.length > 0 && gulps[0].at < t - 1) gulps.shift();
    const g2 = gear2;
    const g3 = gear3;
    const pop = num('popAt');
    // the sneeze: a burst of puffs out of the funnel (./sneeze.ts: a fan under the cloud; a heap without it)
    const puffs: Puff[] = drive ? popBurst(t - num('popAt'), lip.r) : sneezePuffs(t - num('sneezeAt'), cut ? { count: num('cutPuffs'), far: num('cutPuffFar'), size: num('cutPuffSize'), life: num('cutPuffLife') } : null);
    // the cart
    const pose = cartPose();
    lastPose = pose;
    // (once it is out of the picture it is not drawn any more)
    if (goneAt < 0) view.draw(
      pose,
      tufts
        .filter((f) => t >= f.from && t < f.from + f.time)
        .map((f): Tuft => ({ x: f.x, y: f.y, z: f.z, u: (t - f.from) / f.time, size: f.size, arc: f.arc })),
      ctx.camera,
      trails,
      puffs,
      ruts,
    );
    // its chimneys puff: now and then in the yellow gear, all along in the red, both at once as it
    // sneezes (driving off instead: never, nothing steams over it)
    const every = drive ? Infinity : t >= g3 && t < pop ? 0.22 : t >= g2 && t < g3 ? 0.6 : Infinity;
    if (t - puffedAt >= every || (!drive && !sneezed && t >= num('sneezeAt'))) {
      const big = !sneezed && t >= num('sneezeAt');
      if (big) sneezed = true;
      puffedAt = t;
      chimneyPuffs++;
      for (const c of view.capTops()) deps.marks?.cloud(c.x, c.y + 0.3, c.z, big ? 4.5 : 1.6 + Math.random(), seed());
    }
    if (tufts.length > 0 && tufts.every((f) => t >= f.from + f.time)) tufts = [];
    // the sheep: those in the box, the latest in first
    const peek = view.heapTop();
    const inside = ones.filter((o) => t >= o.turn.popAt).sort((a, b) => b.turn.popAt - a.turn.popAt);
    const rank = new Map(inside.map((o, i) => [o.id, i]));
    for (const o of ones) {
      if (!o.held) continue;
      const p = sheepPose(o, lip, peek, rank.get(o.id) ?? 0);
      if (p) {
        deps.stations.pose(o.id, p);
        drawn.set(o.id, { x: p.x ?? 0, y: p.y ?? 0, z: p.z ?? 0 });
      }
    }
    // dust under its wheels as it stops
    const driveEnd = num('driveEnd');
    if (!L0.done && t >= driveEnd) {
      L0.done = true;
      for (const w of [-1, 1]) for (const side of [-1, 1]) deps.marks?.cloud(pose.x + w * CART.wheels * pose.long, 0.2, pose.z + side * 0.36 * pose.long, 2.2, seed());
    }
    // driving off: a little dust as its wheels bite; then, once all of it is out of the picture,
    // it is gone (the empty field from then on)
    if (drive && !leftDust && t >= num('leaveAt')) {
      leftDust = true;
      for (const w of [-1, 1]) for (const side of [-1, 1]) deps.marks?.cloud(pose.x + w * CART.wheels * pose.long, 0.2, pose.z + side * 0.36 * pose.long, num('leaveDust'), seed());
    }
    if (drive && goneAt < 0 && t > num('leaveAt') && outOfPicture(pose)) {
      goneAt = t;
      view.hide();
    }
  };

  /** Is all of the cart (and its shadow, and the sheep looking out of its box) off the right of the picture? */
  const outOfPicture = (pose: SuperVacPose): boolean => {
    const L = pose.long * pose.swell;
    for (const y of [0, 1.1 * L])
      for (const dz of [-0.45 * L, 0.45 * L]) {
        corner.set(pose.x - 0.65 * L, y, pose.z + dz).project(ctx.camera);
        if (corner.x <= 1) return false;
      }
    return true;
  };

  // The camera is moved on from where the map's fit has it as src/factory/pull.ts does it (drawn
  // back along its line of sight, its aim moved back), and, seen from near, to the side as well:
  // right after each frame is drawn, to where it is to be for the next one (the labels drawn in
  // front of it are placed for it before this ticks).
  const camWant = { back: 0, aim: 0, pan: 0 };
  const camShown = { back: 0, aim: 0, pan: 0 };
  const camBase = { position: new Vector3(), target: new Vector3(), quaternion: null as Quaternion | null, far: 0 };
  const camPose = { position: new Vector3(), target: new Vector3() };
  let camWritten: Vector3 | null = null;
  const camApply = (): void => {
    const cam = ctx.camera;
    // (a tune change puts it back where it fits the map: on from there again)
    if (camWritten && !cam.position.equals(camWritten)) camWritten = null;
    if (!camWritten) {
      camBase.position.copy(cam.position);
      camBase.quaternion = cam.quaternion.clone();
      camBase.far = cam.far;
      const d = cam.getWorldDirection(camPose.target);
      camBase.target.copy(cam.position).addScaledVector(d, d.y < -1e-6 ? cam.position.y / -d.y : 10);
    }
    const back = tune.get('stage.pullBack');
    pulledPose(camBase, camWant.back, back, tune.get('stage.pullAim'), camPose, camWant.aim);
    camPose.position.x += camWant.pan;
    camPose.target.x += camWant.pan;
    cam.position.copy(camPose.position);
    cam.lookAt(camPose.target);
    cam.far = camBase.far * (1 + back * camWant.back) + tune.get('stage.pullFar') * Math.max(camWant.back, Math.min(1, camWant.aim));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    camWritten = cam.position.clone();
    Object.assign(camShown, camWant);
  };
  const afterRender = ctx.scene.onAfterRender;
  ctx.scene.onAfterRender = function (renderer, s, cam, ...rest) {
    afterRender.call(this, renderer, s, cam, ...rest);
    if (on && cam === ctx.camera && (camWant.back !== camShown.back || camWant.aim !== camShown.aim || camWant.pan !== camShown.pan)) camApply();
  };
  tune.onChange(() => {
    if (on && camWritten && !ctx.camera.position.equals(camWritten)) camApply();
  });

  /**
   * Driving off, once the empty field has been seen: the camera goes to the right, slow at first
   * and quicker and quicker, over panOut s, as far as it takes for all of the second level's ground
   * (its trees and its straw edge too) to be off the left of the picture, so that the picture is
   * the bare paper as the page changes; the third level's page goes on from there at the same
   * speed (src/flow/onward.ts installArrival). How far that is, is measured as it begins (P, m),
   * and how quick it is on the screen at its middle (K: the picture's half widths a metre).
   */
  const pan = { far: -1, k: 0 };
  /** The level's tags go up off the screen (its cards, if any, down) as the camera goes on. */
  let hud: HudSlide | null = null;
  const hudAway = (): number => {
    const since = t - endFrom();
    const u = clamp01(since / num('hudOut'));
    return u * u * num('hudSlide') * (ctx.renderer.domElement.clientHeight || 1);
  };
  const panBy = (at: number): number => {
    const since = at - endFrom();
    if (!(since > 0)) return 0;
    if (pan.far < 0) measurePan();
    hud ??= slideHud(ctx.scene, ['wool-counter', 'sheep-counter', 'market'], (name) => (name === 'market' ? -hudAway() : hudAway()));
    const u = since / num('panOut');
    // (on at its last speed if the page takes a moment to change)
    return pan.far * (u < 1 ? u * u : 2 * u - 1);
  };
  /** Its speed on the screen as the page changes: the picture's half widths a second, at its middle. */
  const panSpeed = (): number => (pan.far > 0 ? (2 * pan.far * pan.k) / num('panOut') : 0);
  const measurePan = (): void => {
    const cam = ctx.camera;
    const ndc = (x: number, y: number, z: number): number => corner.set(x, y, z).project(cam).x;
    const edgeX = tune.get('level2.width') / 2 + num('panEdge');
    const edgeZ = tune.get('level2.depth') / 2 + num('panEdge');
    let far = 0;
    for (const y of [0, num('panHigh')])
      for (const z of [-edgeZ, 0, edgeZ]) {
        // (the camera a metre to the right is the point a metre to the left)
        const k = ndc(edgeX, y, z) - ndc(edgeX - 1, y, z);
        if (k > 1e-6) far = Math.max(far, (ndc(edgeX, y, z) + 1.02) / k);
      }
    const d = cam.getWorldDirection(new Vector3());
    const reach = d.y < -1e-6 ? cam.position.y / -d.y : 10;
    const mid = cam.position.clone().addScaledVector(d, reach);
    pan.k = Math.max(1e-6, ndc(mid.x, mid.y, mid.z) - ndc(mid.x - 1, mid.y, mid.z));
    pan.far = Math.max(1, far);
  };

  /** The camera: back to camMid as the cart comes, to camEnd (and the third level's aim) as it sneezes. */
  const camera = (): number => {
    const from = num('camFrom');
    const camMid = near ? from : num('camMid');
    const mid = from + (camMid - from) * easeOut((t - num('camAt')) / Math.max(0.05, num('camMidEnd') - num('camAt')));
    // (driving off: drawn back, smooth in and out, while the empty field is seen; then on to the right: panBy)
    const u = drive ? (goneAt < 0 ? 0 : smooth((t - goneAt) / Math.max(0.05, num('goneWait')))) : easeOut((t - endFrom()) / num('camEndTime'));
    const ratio = mid + (num('camEnd') - camMid) * u;
    const per = tune.get('stage.pullBack');
    const perAim = tune.get('stage.pullAim');
    camWant.back = Math.max(0, Math.min(1, per > 0 ? (ratio / from - 1) / per : 0));
    camWant.aim = Math.max(0, Math.min(1.5, perAim !== 0 ? ((num('aimZ') - baseAim) * u) / perAim : 0));
    // (seen from near, to the right with the cart as it comes; back as it is blown back)
    camWant.pan = (near ? num('nearPan') * easeOut((t - num('camAt')) / Math.max(0.05, num('camMidEnd') - num('camAt'))) * (drive ? 1 : 1 - u) : 0) + (drive ? panBy(t) : 0);
    return ratio;
  };

  let camNow = 0;
  return {
    get active() {
      return on;
    },
    get taken() {
      return inCount;
    },
    tick(dt) {
      if (!on) return;
      if (out) {
        // (under the cloud the camera goes on to where the third level stands)
        t += dt;
        camNow = camera();
        return;
      }
      const sneeze = num('sneezeAt');
      const fast = rushEnd();
      if (t >= fast) rate = 1;
      const step = dt * rate;
      t = Math.min(rushed && t < fast ? fast : Infinity, t + step);
      hum += dt;
      // (the menu's ticket goes as the cart comes: it would stand over the gauge)
      const ticket = document.querySelector<HTMLElement>('.menu-ticket');
      if (ticket && ticket.style.opacity !== '0') {
        ticket.style.opacity = (1 - smooth(t / Math.max(0.05, tune.get('handover.ticketFade')))).toFixed(3);
        ticket.style.pointerEvents = 'none';
      }
      turned += step * (t >= gear3 ? 13 : t >= gear2 ? 9 : 6);
      run();
      camNow = camera();
      // the beats, for the sound to come
      const times: Record<(typeof BEATS)[number] | (typeof DRIVE_BEATS)[number], number> = {
        shadow: num('shadowAt'),
        drive: num('driveAt'),
        stop: num('driveEnd'),
        on: num('gear1'),
        wool: num('woolAt'),
        yellow: gear2,
        red: gear3,
        stuck: num('stuckAt'),
        pop: num('popAt'),
        quiet: num('popAt'),
        swell: num('quietEnd'),
        sneeze,
        cover: cut ? sneeze + num('camEndTime') : num('coverAt'),
        off: num('popAt') + OFF_FALL,
        leave: num('leaveAt'),
        gone: goneAt < 0 ? Infinity : goneAt,
        // (for now, once the empty field has been seen: the camera back to where the third level stands, and the page changes)
        out: endFrom() + (drive ? num('panOut') : num('camEndTime')),
      };
      const beats: readonly (keyof typeof times)[] = drive ? DRIVE_BEATS : BEATS;
      while (beatsDone < beats.length && t >= times[beats[beatsDone]]) {
        if (beats[beatsDone] !== 'pop') tell(beats[beatsDone]);
        beatsDone++;
      }
      // the sneeze's cloud, from the right; all cloud at coverAt
      if (cover && t >= sneeze) {
        const u = clamp01((t - sneeze) / Math.max(0.05, num('coverAt') - sneeze));
        cover.draw(1 + (COVERED - 1) * u);
      }
      if (t >= (drive ? times.out : times.cover)) {
        out = true;
        if (woolWaiting > 0) deps.wool?.add(woolWaiting);
        woolShown += woolWaiting;
        woolWaiting = 0;
        // (whatever has not been shown on the counter yet: all of it is there now)
        bus.emit('level2:out', { sheep: ones.length, wool: deps.wool?.total ?? 0, carried: inCount, cloud: !cut && !drive, ...(drive ? { pan: panSpeed() } : {}) });
      }
    },
    state: () => ({
      on,
      t,
      rate,
      beat,
      sheep: ones.length,
      held: ones.filter((o) => o.held).length,
      in: inCount,
      wool: woolAll,
      shown: woolShown,
      out,
      cam: camNow,
      cartX: lastPose?.x ?? 0,
      cartZ: lastPose?.z ?? 0,
      cartLong: lastPose?.long ?? 0,
      goneAt,
      chimneyPuffs,
      panK: pan.k,
      who: ones.map((o) => ({ id: o.id, kind: o.kind, phase: o.phase, ...(drawn.get(o.id) ?? { x: o.x, y: 0, z: o.z }) })),
    }),
  };
}
