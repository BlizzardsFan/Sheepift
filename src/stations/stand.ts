// The cotton-candy stand's rules and the sheep on it (no three.js; ./stand-view.ts draws it).
//
// A sheep with wool on it jumps on a free cushion and stands there, its back to the pole. Once all
// the cushions are taken (tune stations.standFull; or after standWait seconds with some free) they
// go together: everyone ducks, the pole spins up, the wool comes off in strands, layer by layer, and winds
// itself into one ball on the pole; everything stands still for a moment; then the ball shoots off
// to the counter and the bare sheep jump, shake themselves and hop down: each in its own time and
// its own way (which is the same again for the same sheep in the same run: nothing is thrown).
//
// Each layer is taken (life.takeWool) the moment it starts to come off, so a sheep the player takes
// away in the middle has the wool it still shows, and the ball has the rest. A bigger stand bought in
// the middle: the rest of the wool comes off at once, all of it goes to the counter, and they jump
// down bare from the new one.
import type { Entry, HandCue, Station, StationPose } from '../host/api';
import { onMap, spotsOf } from './common';
import type { Place, StationDeps } from './common';
import { knock, swing, track } from './curves';
import { PLACES } from './spots';
import type { StandSpots } from './spots';

export interface SeatState {
  /** The sheep (null: free). */
  id: number | null;
  /** It stands on the cushion (false: still in the air). */
  sat: boolean;
  /** When it landed (clock). */
  since: number;
  /** The layers it had when they went, and those shown on it now. */
  coat: number;
  shown: number;
  /** Puffs it has given to the ball in this run. */
  given: number;
  /** It is (or was) in this run; let out then (clock). */
  ran: boolean;
  outAt: number;
  /** How it shakes itself once its wool is gone (null: it was in no run). */
  shake: Shake | null;
}

/** One sheep shaking itself after the ball went: seconds from then, its own every run. */
export interface Shake {
  /** It jumps so much later than the ball goes, this many times as high. */
  late: number;
  high: number;
  /** The shake begins then and takes so long, at so many swings a second, this many times as strong, to this side first (1 / -1). */
  from: number;
  time: number;
  rate: number;
  much: number;
  way: number;
}

export type StandPhase = 'idle' | 'run' | 'after';

export interface StandRun {
  wind: number;
  spin: number;
  hold: number;
  out: number;
  gap: number;
}

export interface Stand {
  station: Station;
  readonly level: number;
  readonly phase: StandPhase;
  readonly seats: readonly SeatState[];
  readonly clock: number;
  /** Seconds into the run. */
  readonly t: number;
  readonly run: StandRun;
  /** Puffs wound onto the pole now. */
  readonly ball: number;
  /** When the ball went off (clock), -Infinity before. */
  readonly poppedAt: number;
  readonly hand: HandCue;
  /** When the hand's cue went on (clock). */
  readonly cueAt: number;
  /** Runs so far. */
  readonly runs: number;
  set(level: number): void;
  /** One sheep on it hops down as they always do (the first seat that has one), with the wool it still has; false when nobody is on it. */
  outOne(): boolean;
  spots(): StandSpots;
  place(): Place;
  seatAt(i: number): { x: number; y: number; z: number; heading: number };
  /** The middle of the ball (unscaled by how big it is). */
  ballAt(): { x: number; y: number; z: number };
  step(dt: number): void;
}

/** A number 0 .. 1 out of three whole numbers: the same every time (which run, which sheep, which of its numbers). */
export function pick(run: number, id: number, which: number): number {
  let h = Math.imul(run + 1, 0x9e3779b1) ^ Math.imul(id + 7, 0x85ebca6b) ^ Math.imul(which + 13, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** The jump of a bare sheep takes so long (s); it has landed and is itself again so long after. */
const JUMP = 0.34;
const LANDED = 0.08;

/**
 * A sheep shaking itself, `x` of the way through (0 .. 1), `t` seconds in: from the head back. The
 * head turns first and is done first, the body rolls after it, the rump rocks last; the ears flap
 * with the head. What it is asked to turn its head by is more than it does (that follows on a spring).
 */
export function shakeAt(x: number, t: number, k: Shake): { headTurn: number; roll: number; sway: number; ears: number; squash: number; shut: boolean } {
  if (!(x > 0) || x >= 1) return { headTurn: 0, roll: 0, sway: 0, ears: 0, squash: 0, shut: false };
  const part = (from: number, to: number): number => Math.sin(Math.PI * Math.min(1, Math.max(0, (x - from) / (to - from)))) ** 0.8;
  const at = 2 * Math.PI * k.rate * t;
  const head = part(0, 0.8);
  return {
    headTurn: k.way * k.much * 1.5 * head * Math.sin(at),
    roll: k.way * k.much * 0.24 * part(0.12, 1) * Math.sin(at - 1.1),
    sway: k.way * k.much * 0.07 * part(0.28, 1) * Math.sin(at - 2.2),
    ears: 0.3 * head + 1.1 * head * Math.abs(Math.sin(at)),
    squash: -0.07 * part(0, 1),
    shut: x > 0.05 && x < 0.92,
  };
}

/** The shivering of a sheep whose wool is being pulled: a fast rock, stronger as it goes. */
export function shiver(t: number, strong: number, seed: number): number {
  return strong * (Math.sin(t * 61 + seed * 2.4) * 0.6 + Math.sin(t * 97 + seed) * 0.4);
}

export function createStand(deps: StationDeps, place: (level: number) => Place): Stand {
  const { tune, life, stations } = deps;
  const get = (key: 'standWait' | 'standWind' | 'standSpin' | 'standHold' | 'standOut' | 'standGap' | 'standShort' | 'standBeat' | 'standHop' | 'standHopHeight' | 'standReach' | 'standTug' | 'standShiver' | 'standJump' | 'standFar' | 'standMinLayers'): number => tune.get(`stations.${key}`);

  let level = 0;
  let clock = 0;
  let phase: StandPhase = 'idle';
  let t = 0;
  let runs = 0;
  let ball = 0;
  let poppedAt = -Infinity;
  let lastLanded = -Infinity;
  let cueAt = -Infinity;
  let hand: HandCue = { held: null, can: false, over: false };
  let seats: SeatState[] = [];
  const rested = new Map<number, number>();

  const spots = (): StandSpots => spotsOf(tune).stand[Math.max(0, level - 1)];
  const at = (): Place => place(Math.max(1, level));
  const seatAt = (i: number): { x: number; y: number; z: number; heading: number } => {
    const p = at();
    const s = spots().seats[Math.min(i, spots().seats.length - 1)];
    const m = onMap(p, s.x, s.z);
    return { x: m.x, z: m.z, y: spots().cushion * p.scale, heading: s.heading + p.turn };
  };
  const run = (): StandRun => {
    const k = runs <= 1 ? 1 : get('standShort');
    return { wind: get('standWind') * k, spin: get('standSpin') * k, hold: get('standHold'), out: get('standOut'), gap: get('standGap') };
  };
  const taken = (): SeatState[] => seats.filter((s) => s.id !== null);
  const empty = (): SeatState => ({ id: null, sat: false, since: 0, coat: 0, shown: 0, given: 0, ran: false, outAt: Infinity, shake: null });
  const seatOf = (id: number): number => seats.findIndex((s) => s.id === id);

  /** Where the wool winds up: near the top of the pole. */
  const ballAt = (): { x: number; y: number; z: number } => {
    const p = at();
    const m = onMap(p, spots().pole.x, spots().pole.z);
    return { x: m.x, y: (spots().floor + tune.get('stations.poleSize') * spotsOf(tune).pole * 0.86) * p.scale, z: m.z };
  };

  const letGo = (i: number): void => {
    const s = seats[i];
    const id = s.id;
    if (id === null) return;
    seats[i] = empty();
    const p = at();
    const from = seatAt(i);
    // straight out from the pole, past the rim
    const m = onMap(p, spots().pole.x, spots().pole.z);
    let dx = from.x - m.x;
    let dz = from.z - m.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const far = spots().radius * p.scale + get('standFar');
    const c = { x: p.x + dx * far, z: p.z + dz * far };
    rested.set(id, clock);
    stations.letOut(id, { x: c.x, z: c.z, height: 0.9, time: 0.42 });
  };

  const pop = (): void => {
    const worth = ball;
    const b = ballAt();
    poppedAt = clock;
    ball = 0;
    phase = 'after';
    t = 0;
    // They hop down in no set order and not evenly, the first and the last when they always did;
    // each shakes itself before that, beginning when it likes if it has the time.
    const ran = taken().filter((s) => s.ran);
    const turn = ran.map((s) => pick(runs, s.id!, 0));
    const first = Math.min(...turn);
    const span = Math.max(...turn) - first;
    ran.forEach((s, k) => {
      const id = s.id!;
      const down = run().out + (span > 0 ? (turn[k] - first) / span : 0) * (ran.length - 1) * run().gap;
      s.outAt = clock + down;
      const late = 0.07 * pick(runs, id, 1);
      const landed = late + JUMP + LANDED;
      const from = landed + pick(runs, id, 2) * Math.min(0.16, Math.max(0, down - landed - 0.4));
      s.shake = {
        late,
        high: 0.82 + 0.3 * pick(runs, id, 3),
        from,
        time: Math.max(0.1, Math.min(0.34 + 0.3 * pick(runs, id, 4), down - from - 0.04)),
        rate: 5.2 + 2.3 * pick(runs, id, 5),
        much: 0.75 + 0.5 * pick(runs, id, 6),
        way: pick(runs, id, 7) < 0.5 ? -1 : 1,
      };
    });
    deps.beat('pop', { ...b, worth });
  };

  const start = (): void => {
    phase = 'run';
    t = 0;
    runs++;
    ball = 0;
    for (const s of taken()) {
      s.coat = life.row(s.id!)?.layers ?? 0;
      s.shown = s.coat;
      s.given = 0;
      s.ran = true;
    }
    deps.beat('go', ballAt());
  };

  const station: Station = {
    name: 'stand',
    takes(id) {
      const row = life.row(id);
      return level > 0 && row !== null && row.stage !== 'lamb' && row.layers >= get('standMinLayers');
    },
    free: () => (phase === 'run' ? 0 : seats.filter((s) => s.id === null).length),
    door(id) {
      // (by itself only with a full coat, and not again at once)
      if (level === 0 || !life.isFull(id) || clock - (rested.get(id) ?? -Infinity) < 6) return null;
      // at the rim, on the side it comes from
      const p = at();
      const s = deps.spotOf(id);
      const dx = s ? s.x - p.x : 0;
      const dz = s ? s.z - p.z : 1;
      const l = Math.hypot(dx, dz) || 1;
      const far = spots().radius * p.scale + 1.35;
      return { x: p.x + (dx / l) * far, z: p.z + (dz / l) * far, r: 0.8 };
    },
    over(_id, x, z, seeX, seeZ) {
      if (level === 0) return null;
      const p = at();
      const reach = spots().radius * p.scale + get('standReach');
      const d = Math.min(Math.hypot(x - p.x, z - p.z), Math.hypot(seeX - p.x, seeZ - p.z));
      return d <= reach ? d : null;
    },
    top: () => spots().cushion * at().scale + 0.6,
    cue(next) {
      if (next.can && !hand.can) cueAt = clock;
      hand = next;
    },
    enter(id, entry: Entry) {
      // the nearest free cushion
      let best = -1;
      let bestD = Infinity;
      seats.forEach((s, i) => {
        if (s.id !== null) return;
        const p = seatAt(i);
        const d = Math.hypot(entry.x - p.x, entry.z - p.z);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      if (best < 0) {
        stations.letOut(id, { x: entry.x, z: entry.z });
        return;
      }
      seats[best] = { ...empty(), id };
      const s = seats[best];
      const p = seatAt(best);
      stations.pose(id, { grab: true });
      stations.hop(id, {
        x: p.x,
        z: p.z,
        y: p.y,
        heading: p.heading,
        height: entry.how === 'drop' ? 0.25 : get('standHopHeight'),
        time: entry.how === 'drop' ? get('standHop') * 0.75 : get('standHop'),
        then() {
          s.sat = true;
          s.since = clock;
          lastLanded = clock;
          deps.beat('in', { x: p.x, y: p.y, z: p.z, id, n: taken().length });
        },
      });
    },
    lost(id) {
      const i = seatOf(id);
      if (i >= 0) seats[i] = empty();
    },
    blocks() {
      if (level === 0) return [];
      const p = at();
      return [{ x: p.x, z: p.z, r: spots().radius * p.scale + 0.2 }];
    },
  };

  /** How a sheep on a cushion is drawn. */
  const poseOf = (s: SeatState, i: number): void => {
    const id = s.id!;
    const base = seatAt(i);
    const sat = clock - s.since;
    const others = taken().filter((o) => o.sat).length;
    const pose: Partial<StationPose> = { x: base.x, z: base.z, y: base.y, heading: base.heading, size: 1, show: true, grab: true, tuck: 0, pitch: 0, headDown: 0, headTurn: 0, ears: 0, sway: 0, roll: 0, shut: false, layers: null };
    const land = knock(sat, -0.34, 4.2, 9);
    if (!s.ran) {
      // Waiting: it bobs, the more of them the livelier, and looks at the next one.
      const lively = Math.min(1, 0.35 + 0.22 * others);
      const beat = sat * (4.6 + 1.5 * others) + i * 1.9;
      pose.squash = land + 0.05 * lively * Math.sin(beat);
      pose.sway = 0.07 * lively * Math.sin(beat * 0.5);
      pose.headTurn = 0.55 * Math.sin(sat * 1.7 + i * 2.1) * Math.min(1, sat);
      pose.ears = 0.25 * Math.max(0, Math.sin(beat * 0.5 + 1));
    } else if (phase === 'run') {
      const r = run();
      const w = t - r.wind;
      const total = r.wind + r.spin;
      if (t < r.wind) {
        // Ducks at once, eyes shut.
        const u = t / r.wind;
        pose.squash = track(u, [[0, -0.2], [0.35, -0.36, 'out'], [1, -0.3]]);
        pose.sway = 0.03 * Math.sin(t * 40);
        pose.headDown = 0.35;
        pose.ears = -0.5;
        pose.shut = true;
      } else if (w < r.spin) {
        // The wool pulls at it: its back is drawn up towards the pole, it trembles, harder and harder.
        const u = w / r.spin;
        const e = u ** get('standTug');
        s.shown = s.coat * (1 - e);
        const strong = get('standShiver') * (0.35 + 0.65 * u);
        pose.squash = track(u, [[0, -0.3], [0.1, 0.16, 'out'], [0.85, 0.1, 'line'], [1, 0.02]]) + 0.05 * Math.sin(w * 34);
        pose.pitch = -0.22 + 0.1 * Math.sin(w * 13 + i);
        pose.sway = shiver(w, strong, i);
        pose.roll = shiver(w + 0.3, strong * 0.7, i + 3);
        pose.headDown = -0.25;
        pose.ears = 0.5 + 0.3 * Math.sin(w * 30 + i);
        pose.shut = true;
        pose.layers = s.shown;
      } else {
        // The moment before: all still, bare, pressed.
        pose.squash = track(t - total, [[0, 0.02], [0.05, -0.18, 'out']]);
        pose.shut = true;
        pose.headDown = 0.2;
        pose.ears = -0.3;
        pose.layers = 0;
      }
    } else {
      // The ball is gone: one jump, stretched, wide-eyed; then it shakes itself, from the head back,
      // and looks where it will hop to.
      const k = s.shake;
      const a = clock - poppedAt - (k?.late ?? 0);
      const up = get('standJump') * (k?.high ?? 1);
      pose.layers = s.given > 0 && (life.row(id)?.layers ?? 0) === 0 ? 0 : null;
      if (a < 0) {
        // (not yet: still pressed, as the moment before)
        pose.squash = -0.18;
        pose.shut = true;
        pose.headDown = 0.2;
        pose.ears = -0.3;
      } else {
        pose.y = base.y + up * Math.max(0, 4 * (a / JUMP) * (1 - a / JUMP));
        pose.squash = a < JUMP ? track(a, [[0, 0.42], [0.2, 0.12], [JUMP, 0]]) : knock(a - JUMP, -0.28, 5, 11);
        pose.tuck = a < 0.3 ? 1 : 0;
        pose.ears = a < 0.45 ? 0.9 : 0;
        pose.headDown = a < 0.3 ? -0.5 : 0.25;
        if (k) {
          const since = clock - poppedAt - k.from;
          const m = shakeAt(since / k.time, since, k);
          pose.headTurn = m.headTurn;
          pose.roll = m.roll;
          pose.sway = m.sway;
          pose.ears += m.ears;
          pose.squash += m.squash;
          pose.shut = m.shut;
          // (done: it looks to the side it shook to last, its ears up)
          const after = since - k.time;
          if (after > 0) {
            pose.headTurn = -k.way * 0.45 * track(after, [[0, 0], [0.18, 1, 'out']]);
            pose.ears = 0.35 * track(after, [[0, 0], [0.12, 1, 'out']]);
            pose.headDown = 0.25 * track(after, [[0, 1], [0.15, 0.3]]);
          }
        } else {
          pose.sway = a > 0.45 ? swing(a - 0.45, 0.12, 9, 5) : 0;
          pose.shut = a > 0.45 && a < 0.8;
        }
      }
    }
    stations.pose(id, pose);
  };

  const step = (dt: number): void => {
    clock += dt;
    if (level === 0) return;
    if (phase === 'run') t += dt;
    if (phase === 'idle') {
      const on = taken();
      const ready = on.length > 0 && on.every((s) => s.sat);
      if (ready && clock - lastLanded >= get('standBeat')) {
        const full = on.length >= seats.length;
        if (full || !tune.get('stations.standFull') || clock - lastLanded >= get('standWait')) start();
      }
    } else if (phase === 'run') {
      const r = run();
      const w = t - r.wind;
      if (w >= 0 && w < r.spin) {
        for (const s of taken()) {
          const e = (w / r.spin) ** get('standTug');
          const gone = Math.min(s.coat, Math.floor(s.coat * e + 1e-6) + 1);
          const had = life.row(s.id!)?.layers ?? 0;
          const take = had - (s.coat - gone);
          if (take > 0) {
            const puffs = life.takeWool(s.id!, take);
            s.given += puffs;
            ball += puffs;
            const b = ballAt();
            deps.beat('tick', { ...b, id: s.id!, n: puffs });
          }
        }
      }
      if (taken().length === 0 && ball === 0) {
        phase = 'idle';
      } else if (t >= r.wind + r.spin + r.hold || taken().length === 0) {
        // (whatever is left of a layer count that changed on the way: off with it)
        for (const s of taken()) ball += life.takeWool(s.id!);
        pop();
      }
    } else {
      seats.forEach((s, i) => {
        if (s.id !== null && clock >= s.outAt) letGo(i);
      });
      if (!seats.some((s) => s.ran) && clock - poppedAt > 0.35) phase = 'idle';
    }
    seats.forEach((s, i) => {
      if (s.id !== null && s.sat) poseOf(s, i);
    });
  };

  return {
    station,
    get level() {
      return level;
    },
    get phase() {
      return phase;
    },
    get seats() {
      return seats;
    },
    get clock() {
      return clock;
    },
    get t() {
      return t;
    },
    get run() {
      return run();
    },
    get ball() {
      return ball;
    },
    get poppedAt() {
      return poppedAt;
    },
    get hand() {
      return hand;
    },
    get cueAt() {
      return cueAt;
    },
    get runs() {
      return runs;
    },
    set(next) {
      if (next === level) return;
      const n = PLACES[next];
      // a run going on when the thing changes is over: the ball goes off with all the wool there was
      // (as it is, when there is no stand any more)
      if (phase === 'run') {
        if (n > 0) {
          for (const s of taken().filter((o) => o.ran)) {
            const puffs = life.takeWool(s.id!);
            s.given += puffs;
            ball += puffs;
          }
        }
        if (ball > 0) pop();
        else phase = 'idle';
      }
      for (let i = n; i < seats.length; i++) letGo(i);
      level = next;
      seats = Array.from({ length: n }, (_, i) => seats[i] ?? empty());
      lastLanded = clock;
      stations.moved();
    },
    outOne() {
      const i = seats.findIndex((s) => s.id !== null);
      if (i < 0) return false;
      letGo(i);
      return true;
    },
    spots,
    place: at,
    seatAt,
    ballAt,
    step,
  };
}
