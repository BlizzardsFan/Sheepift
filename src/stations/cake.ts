// One birthday cake on its plate in the grass, and the sheep that eats it (no three.js;
// ./cake-view.ts draws it). A lamb or a half-grown sheep hops up to it, leans back, blows the candle
// out, takes it in three bites (all of it, half of it, less, the empty plate), swallows, and
// everything stops for a moment: then it is a size bigger, with a party hat and confetti, and
// hops off. Some seconds later a new cake pops up on the plate and its candle lights.
//
// Taken away before it has grown, the cake is whole again.
//
// It eats on the side of the plate it comes from, to the left or to the right of it as the camera
// sees it (stations.cakeFrom): never behind the cake, where it would not be seen.
import type { Entry, HandCue, Station, StationPose } from '../host/api';
import { spotsOf } from './common';
import type { Place, StationDeps } from './common';
import { knock, swing, track } from './curves';
import type { Key } from './curves';
import type { CakeSpots } from './spots';

export type CakePhase = 'ready' | 'come' | 'eat' | 'grown' | 'empty' | 'fresh';

export interface CakeTimes {
  lean: number;
  blow: number;
  bite: number;
  gulp: number;
  hold: number;
  out: number;
}

export interface Cake {
  station: Station;
  readonly on: boolean;
  readonly phase: CakePhase;
  /** Seconds into the phase. */
  readonly t: number;
  readonly id: number | null;
  /** Bites gone: 0 (whole) .. 3 (the empty plate). */
  readonly bites: number;
  /** When the last bite was taken, when the sheep grew, when the candle went out, when it was made new (clock). */
  readonly bitAt: number;
  readonly poppedAt: number;
  readonly outAt: number;
  readonly freshAt: number;
  readonly lit: boolean;
  readonly clock: number;
  readonly hand: HandCue;
  readonly cueAt: number;
  /** The way from the plate to the sheep that eats or ate last (a unit on the map). */
  readonly side: { x: number; z: number };
  set(on: boolean): void;
  place(): Place;
  step(dt: number): void;
}

/** How far back a grown sheep would lean from the cake with its breath (m), and half the time it takes to be thrown forward from there (s). */
const LEAN = 0.5;
const BLOW = 0.09;

/** How far outside the plate a sheep that comes by itself walks to (m). */
const DOOR = 1.3;
/** The sides it may eat on are tried so far apart (radians). */
const SIDE_STEP = (5 * Math.PI) / 180;
/**
 * A side has room when where the sheep eats is so far (m) into the open (the others can still walk
 * past behind it), and so far from another thing: that much times its size; and when where it walks
 * to is so far from both (it need only get near that). The side it always ate on needs none of it.
 */
const SPOT_ROOM = 3;
const BODY = 0.3;
const DOOR_ROOM = 0.25;
/**
 * ... and when where it walks to is this much nearer (m) to its own plate than to any other plate:
 * between two plates that stand close, where a sheep at the one would stand in the way to the other,
 * nobody eats.
 */
const PLATES_APART = 1;
/**
 * Those that wait for a cake keep out of the sides a sheep eats on by this much more (radians), and
 * stand this far into the open and this far off the other things (m).
 */
const WAIT_CLEAR = (10 * Math.PI) / 180;
const WAIT_ROOM = 1;
const WAIT_OFF = 1.6;

export type CakeFrom = 'near' | 'two' | 'fixed';

/** What every plate's name begins with ('cake 1', ...). */
const PLATE = 'cake';

/** What ?variant=cakeside=near|two|fixed asks for (pure); null without it. */
export function cakeFromVariant(search: string): CakeFrom | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'cakeside' && (setting === 'near' || setting === 'two' || setting === 'fixed')) return setting;
    }
  }
  return null;
}

/** When things happen, seconds from when the sheep stands at the cake. */
export function cakeTimes(c: CakeTimes): { blow: number; bites: [number, number, number]; gulp: number; hold: number; pop: number; out: number } {
  const blow = c.lean;
  const first = blow + c.blow;
  const bites: [number, number, number] = [first + c.bite * 0.45, first + c.bite * 1.45, first + c.bite * 2.45];
  const gulp = first + c.bite * 3;
  const hold = gulp + c.gulp;
  const pop = hold + c.hold;
  return { blow, bites, gulp, hold, pop, out: pop + c.out };
}

/**
 * `side`: the side of the plate a sheep eats on when nothing says otherwise. `ground`: how far (m)
 * into the open a spot of the map is, the other things here not counted (default: all of it is open).
 */
export function createCake(name: string, deps: StationDeps, place: () => Place, side: () => { x: number; z: number }, ground: (x: number, z: number) => number = () => Infinity): Cake {
  const { tune, life, stations } = deps;
  const asked = cakeFromVariant(typeof location === 'undefined' ? '' : location.search);
  const from = (): CakeFrom => asked ?? (tune.get('stations.cakeFrom') as CakeFrom);
  const get = (key: 'cakeLean' | 'cakeBlow' | 'cakeBite' | 'cakeGulp' | 'cakeHold' | 'cakeOut' | 'cakeShort' | 'cakeNew' | 'cakeReach' | 'cakeHop' | 'cakeNose' | 'cakeBack' | 'cakeLunge' | 'cakeBig' | 'cakeHang' | 'cakeEater' | 'cakeFront' | 'cakeBehind'): number => tune.get(`stations.${key}`);

  const spots = (): CakeSpots => spotsOf(tune).cake;

  let on = false;
  let clock = 0;
  let phase: CakePhase = 'ready';
  let t = 0;
  let id: number | null = null;
  let bites = 0;
  let bitAt = -Infinity;
  let poppedAt = -Infinity;
  let outAt = -Infinity;
  let freshAt = -Infinity;
  let lit = true;
  let eaten = 0;
  let hand: HandCue = { held: null, can: false, over: false };
  let cueAt = -Infinity;

  const times = (): ReturnType<typeof cakeTimes> => {
    const k = eaten === 0 ? 1 : get('cakeShort');
    return cakeTimes({ lean: get('cakeLean') * k, blow: get('cakeBlow'), bite: get('cakeBite') * k, gulp: get('cakeGulp') * k, hold: get('cakeHold'), out: get('cakeOut') });
  };
  /** A sheep stands beside it eating, or grown: the others are kept off where it stands (blocks()). */
  const eating = (): boolean => id !== null && (phase === 'eat' || phase === 'grown');
  const go = (next: CakePhase): void => {
    const was = eating();
    phase = next;
    t = 0;
    // (it grows up there: bigger)
    if (get('cakeEater') > 0 && (was !== eating() || next === 'grown')) stations.moved();
  };
  /** The side nothing else is said about. */
  const usual = (): { x: number; z: number } => {
    const s = side();
    const l = Math.hypot(s.x, s.z) || 1;
    return { x: s.x / l, z: s.z / l };
  };
  /** The side the sheep that eats (or ate last) is on; null: the usual one. */
  let at: { x: number; z: number } | null = null;
  const farOf = (of: number): number => spots().cake * place().scale + get('cakeNose') * deps.scaleOf(of) + get('cakeBack');
  /** Room to eat on that side: open ground there and where it walks to, clear of the other things and of whoever is in them. */
  const roomOn = (d: { x: number; z: number }, of: number): boolean => {
    const p = place();
    const far = farOf(of);
    const x = p.x + d.x * far;
    const z = p.z + d.z * far;
    const door = spots().plate * p.scale + DOOR;
    const doorX = p.x + d.x * door;
    const doorZ = p.z + d.z * door;
    if (ground(x, z) < SPOT_ROOM || ground(doorX, doorZ) < DOOR_ROOM) return false;
    const body = BODY * deps.scaleOf(of);
    for (const other of stations.all) {
      if (other === station) continue;
      const blocks = other.blocks?.() ?? [];
      // (another plate: the first of its blocks is the plate itself)
      if (other.name.startsWith(PLATE) && blocks.length > 0 && Math.hypot(doorX - blocks[0].x, doorZ - blocks[0].z) < door + PLATES_APART) return false;
      for (const b of blocks) if (Math.hypot(x - b.x, z - b.z) < b.r + body || Math.hypot(doorX - b.x, doorZ - b.z) < b.r + DOOR_ROOM) return false;
      for (const id of stations.inside(other)) {
        const q = stations.poseOf(id);
        if (q && Math.hypot(x - q.x, z - q.z) < body + BODY * deps.scaleOf(id)) return false;
      }
    }
    return true;
  };
  /** The side a sheep at (x, z) eats on: the nearest way round the plate that it may and that has room. */
  const sideFor = (x: number, z: number, of: number): { x: number; z: number } => {
    const how = from();
    const p = place();
    const dx = x - p.x;
    const dz = z - p.z;
    const fixed = usual();
    if (how === 'fixed' || Math.hypot(dx, dz) < 0.05) return fixed;
    // (round the plate from the camera's side of it: + to the right, - to the left)
    const here = Math.atan2(dx, dz);
    const ways: number[] = [];
    if (how === 'two') {
      const a = Math.atan2(Math.abs(fixed.x), fixed.z);
      ways.push(-a, a);
    } else {
      const lo = (Math.min(get('cakeFront'), get('cakeBehind')) * Math.PI) / 180;
      const hi = (get('cakeBehind') * Math.PI) / 180;
      const own = Math.min(hi, Math.max(lo, Math.abs(here)));
      ways.push(here < 0 ? -own : own, here < 0 ? own : -own);
      const n = Math.max(1, Math.ceil((hi - lo) / SIDE_STEP));
      for (let k = 0; k <= n; k++) ways.push(lo + ((hi - lo) * k) / n, -(lo + ((hi - lo) * k) / n));
    }
    // (the side it always ate on is one of them, whatever stands near it: there it has always had room)
    const off = (a: number): number => Math.abs(Math.atan2(Math.sin(a - here), Math.cos(a - here)));
    let best = fixed;
    let least = off(Math.atan2(fixed.x, fixed.z));
    for (const a of ways) {
      if (off(a) >= least) continue;
      const d = { x: Math.sin(a), z: Math.cos(a) };
      if (!roomOn(d, of)) continue;
      best = d;
      least = off(a);
    }
    return best;
  };
  /** Where the sheep stands: beside the plate, its nose over the cake. */
  const spot = (of: number): { x: number; z: number; heading: number } => {
    const p = place();
    const s = at ?? usual();
    const far = farOf(of);
    return { x: p.x + s.x * far, z: p.z + s.z * far, heading: Math.atan2(-s.x, -s.z) };
  };
  const top = (): { x: number; y: number; z: number } => {
    const p = place();
    return { x: p.x, y: spots().top * p.scale, z: p.z };
  };
  const whole = (): void => {
    bites = 0;
    freshAt = clock;
    lit = true;
    go('fresh');
    deps.beat('fresh', top());
  };

  const station: Station = {
    name,
    takes(who) {
      const row = life.row(who);
      return on && row !== null && row.stage !== 'adult';
    },
    free: () => (on && id === null && (phase === 'ready' || phase === 'fresh') ? 1 : 0),
    door(who) {
      if (!on) return null;
      // (outside the plate, on the side it will eat on)
      const p = place();
      const here = deps.spotOf(who);
      const s = here ? sideFor(here.x, here.z, who) : usual();
      const far = spots().plate * p.scale + DOOR;
      return { x: p.x + s.x * far, z: p.z + s.z * far, r: 0.8 };
    },
    // Before the cake or behind it, as far from its middle as they always waited: never on the two
    // sides one eats on, nor in the way there.
    waitAt(who, u, v) {
      const s = deps.spotOf(who);
      if (!on || from() !== 'near' || !s) return null;
      const p = place();
      const lo = tune.get('level1.waitNear');
      const hi = Math.max(lo, tune.get('level1.waitFar'));
      const before = (Math.min(get('cakeFront'), get('cakeBehind')) * Math.PI) / 180 - WAIT_CLEAR;
      const behind = (get('cakeBehind') * Math.PI) / 180 + WAIT_CLEAR;
      const free = (x: number, z: number): boolean => {
        if (ground(x, z) < WAIT_ROOM) return false;
        for (const other of stations.all) {
          if (other === station) continue;
          for (const b of other.blocks?.() ?? []) if (Math.hypot(x - b.x, z - b.z) < b.r + WAIT_OFF) return false;
        }
        return true;
      };
      const here = Math.atan2(s.x - p.x, s.z - p.z);
      const far = Math.hypot(s.x - p.x, s.z - p.z);
      if (far >= lo && far <= hi && (Math.abs(here) <= before || Math.abs(here) >= behind) && free(s.x, s.z)) return { x: s.x, z: s.z };
      // (the nearer place first, on its own side first)
      const ways: number[] = [];
      const side = here < 0 ? -1 : 1;
      if (behind < Math.PI) ways.push(side * (behind + u * (Math.PI - behind)), -side * (behind + u * (Math.PI - behind)));
      if (before > 0) ways.push(side * u * before, -side * u * before);
      const off = (a: number): number => Math.abs(Math.atan2(Math.sin(a - here), Math.cos(a - here)));
      const d = lo + v * (hi - lo);
      for (const a of ways.sort((a, b) => off(a) - off(b))) {
        const x = p.x + Math.sin(a) * d;
        const z = p.z + Math.cos(a) * d;
        if (free(x, z)) return { x, z };
      }
      return null;
    },
    over(_who, x, z, seeX, seeZ) {
      if (!on) return null;
      const p = place();
      const d = Math.min(Math.hypot(x - p.x, z - p.z), Math.hypot(seeX - p.x, seeZ - p.z));
      return d <= spots().plate * p.scale + get('cakeReach') ? d : null;
    },
    top: () => 1.2,
    cue(next) {
      if (next.can && !hand.can) cueAt = clock;
      hand = next;
    },
    enter(who, entry: Entry) {
      id = who;
      at = sideFor(entry.x, entry.z, who);
      go('come');
      const s = spot(who);
      stations.pose(who, { grab: true });
      stations.hop(who, {
        x: s.x,
        z: s.z,
        heading: s.heading,
        patient: true,
        height: entry.how === 'drop' ? 0.2 : 0.6,
        time: get('cakeHop') * (entry.how === 'drop' ? 0.8 : 1),
        then() {
          go('eat');
          lit = true;
          deps.beat('in', { x: s.x, y: 0, z: s.z, id: who });
        },
      });
    },
    lost(who) {
      if (who !== id) return;
      id = null;
      if (phase === 'grown') go('empty');
      else if (bites > 0 || !lit) whole();
      else go('ready');
    },
    blocks() {
      const p = place();
      if (!on) return [];
      const plate = { x: p.x, z: p.z, r: spots().plate * p.scale * 0.9 };
      if (!(get('cakeEater') > 0) || !eating()) return [plate];
      const s = spot(id!);
      return [plate, { x: s.x, z: s.z, r: get('cakeEater') * deps.scaleOf(id!) }];
    },
  };

  // How it is drawn while it eats: every number is a curve through the whole of it, so that it goes
  // from one thing to the next and is nowhere at once (tests/level1-moves.test.ts watches every frame).
  const eatPose = (T: ReturnType<typeof cakeTimes>): Partial<StationPose> => {
    const L = T.blow;
    const [b0, b1, b2] = T.bites;
    const bite = b1 - b0;
    const lunge = get('cakeLunge');
    const big = [0.85, 1.05, 1.25];
    // Along the way it faces: back with the breath, thrown forward with the blow (it is out at the
    // middle of that), and for each bite up a little and down hard on the cake, then chewing over it.
    const away = LEAN * Math.min(1, deps.scaleOf(id!) * 1.3);
    const along: Key[] = [[0, 0], [0.4 * L, -0.8 * away, 'both'], [L - BLOW, -away, 'both'], [L + BLOW, 0.5 * lunge, 'both']];
    const squash: Key[] = [[0, 0], [0.4 * L, 0.14], [L - BLOW, 0.22], [L + 0.05, -0.28], [L + 0.18, -0.1]];
    T.bites.forEach((b, k) => {
      along.push([b - 0.6 * bite, 0.4 * lunge], [b - 0.36 * bite, 0.3 * lunge], [b, lunge * big[k]], [b + 0.4 * bite, 0.4 * lunge]);
      squash.push([b - 0.6 * bite, 0], [b - 0.36 * bite, 0.16 * big[k]], [b + 0.02, -0.26 * big[k]], [b + 0.4 * bite, 0]);
    });
    along.push([T.gulp, 0.4 * lunge], [T.gulp + 0.22, 0]);
    const g = T.hold - T.gulp;
    squash.push([T.gulp + 0.25 * g, 0.24], [T.gulp + 0.65 * g, -0.1], [T.hold, -0.18], [T.hold + 0.07, -0.36]);
    const chews = [b0, b1, b2].map((b) => track(t, [[b + 0.3 * bite, 0], [b + 0.4 * bite, 1], [b + 0.6 * bite, 0]])).reduce((x, y) => x + y, 0);
    const still = track(t, [[T.hold, 0], [T.hold + 0.06, 1]]);
    const pose: Partial<StationPose> = {
      size: track(t, [[0, 1], [0.25 * L, 1.1], [L - BLOW, 1.32], [L + BLOW, 0.98], [b0, 1], [T.hold, 1], [T.hold + 0.07, 0.95]]),
      squash: track(t, squash) + knock(t, -0.2, 4.5, 12) * Math.min(1, t / 0.05) + 0.06 * chews * Math.sin(t * 46),
      sway: 0.03 * Math.sin(t * 70) * track(t, [[0.6 * L, 0], [0.8 * L, 1], [L - BLOW, 1], [L, 0]]) + 0.035 * still * Math.sin(t * 90),
    };
    const far = track(t, along);
    pose.x = far;
    // (what follows is followed on springs)
    if (t < L - 0.02) {
      const u = t / L;
      pose.pitch = track(u, [[0, -0.25], [0.35, -0.8, 'out'], [1, -0.95]]);
      pose.headDown = -0.5;
      pose.ears = track(u, [[0, 0], [1, 0.7]]);
    } else if (t < b0 - 0.6 * bite) {
      pose.pitch = 0.5;
      pose.headDown = 0.2;
      pose.ears = -0.6;
      pose.shut = true;
    } else if (t < T.gulp) {
      const k = t < b1 - 0.6 * bite ? 0 : t < b2 - 0.6 * bite ? 1 : 2;
      const a = t - T.bites[k];
      if (a < -0.1) {
        pose.pitch = -0.3 * big[k];
        pose.headDown = -0.3;
      } else if (a < 0.13) {
        pose.pitch = 0.5 * big[k];
        pose.headDown = 0.85;
        pose.shut = true;
      } else {
        pose.pitch = 0.1;
        pose.headDown = 0.35 + 0.12 * Math.sin(a * 46);
        pose.ears = 0.25 * Math.sin(a * 23);
        pose.shut = true;
      }
    } else if (t < T.hold) {
      // Swallows: the lump goes down it, it rounds out.
      pose.pitch = -0.2;
      pose.headDown = -0.55;
      pose.shut = true;
      pose.ears = -0.4;
    } else {
      // The moment before: pressed, all still but for a tremble.
      pose.shut = true;
      pose.ears = -0.7;
      pose.headDown = 0.3;
    }
    return pose;
  };

  /** Where it stood before it was bigger: from there back to where one of its new size stands. */
  let stood: { x: number; z: number } | null = null;
  const grownPose = (): Partial<StationPose> => {
    // Bigger: up with a stretch, back a step, then the new size settles.
    const a = t;
    const B = get('cakeBig');
    const hang = get('cakeHang');
    const land = hang + 0.24;
    const down = Math.min(1, Math.max(0, (a - hang) / (land - hang)));
    return {
      x: -0.4 * track(a, [[0, 0], [0.25, 1]]),
      // (up far past its size; it hangs there for a moment, fat and proud; down into the new size)
      y: a < hang ? track(a, [[0, 0], [hang, 1.2, 'out']]) : 1.2 * (1 - down * down),
      size: track(a, [[0, 0.95], [0.17, B], [0.22, B * 0.95], [0.28, B], [hang, B * 0.98], [land, 1, 'in']]),
      squash:
        a < land
          ? track(a, [[0, -0.36], [0.1, 0.4], [0.17, -0.06], [0.24, 0.1], [hang, 0], [land, 0.18, 'in']])
          : track(a, [[land, 0.18], [land + 0.05, 0]]) + knock(a - land, -0.42, 3.6, 6.5) * Math.min(1, (a - land) / 0.05),
      tuck: a > 0.03 && a < land ? 1 : 0,
      ears: a < land ? 1 : 0.2,
      shut: a < land,
      roll: a < hang ? 0.08 * Math.sin(a * 30) : track(a, [[hang, 0.08 * Math.sin(hang * 30)], [hang + 0.1, 0]]),
      headDown: a < 0.4 ? -0.4 : 0,
      // (looks itself over, this side and that)
      headTurn: a > land + 0.3 ? 0.9 * Math.sin((a - land - 0.3) * 7) : 0,
      sway: a > land ? swing(a - land, 0.1, 4, 5) : 0,
    };
  };

  const poseOf = (who: number): void => {
    const base = spot(who);
    const pose: Partial<StationPose> = { y: 0, heading: base.heading, size: 1, show: true, grab: true, tuck: 0, pitch: 0, headDown: 0, headTurn: 0, ears: 0, sway: 0, roll: 0, shut: false, ...(phase === 'eat' ? eatPose(times()) : grownPose()) };
    const far = pose.x ?? 0;
    const k = phase === 'grown' && stood ? track(t, [[0, 1], [0.25, 0]]) : 0;
    pose.x = base.x + (stood ? (stood.x - base.x) * k : 0) + Math.sin(base.heading) * far;
    pose.z = base.z + (stood ? (stood.z - base.z) * k : 0) + Math.cos(base.heading) * far;
    stations.pose(who, pose);
  };

  const step = (dt: number): void => {
    clock += dt;
    if (!on) return;
    const was = t;
    t += dt;
    const T = times();
    const passed = (at: number): boolean => was < at && t >= at;
    if (phase === 'eat' && id !== null) {
      const who = id;
      if (passed(T.blow)) {
        lit = false;
        outAt = clock;
        deps.beat('blow', { ...top(), id: who });
      }
      for (let k = 0; k < 3; k++) {
        if (!passed(T.bites[k])) continue;
        bites = k + 1;
        bitAt = clock;
        deps.beat('tick', { ...top(), id: who, n: k });
      }
      if (t >= T.pop) {
        bites = 3;
        eaten++;
        poppedAt = clock;
        stood = spot(who);
        go('grown');
        life.growUp(who);
        const s = spot(who);
        deps.beat('pop', { x: s.x, y: 1, z: s.z, id: who });
      }
    } else if (phase === 'grown' && id !== null && t >= get('cakeOut')) {
      const who = id;
      id = null;
      const s = spot(who);
      const p = place();
      const far = 1.9;
      // (off to the side it stands on, a little towards the camera)
      const a = Math.atan2(s.x - p.x, s.z - p.z) + (s.x > p.x ? -0.5 : 0.5);
      stations.letOut(who, { x: s.x + Math.sin(a) * far, z: s.z + Math.cos(a) * far, height: 0.7, time: 0.4 });
      go('empty');
    } else if (phase === 'empty' && t >= get('cakeNew')) whole();
    else if (phase === 'fresh' && t >= 0.6) go('ready');
    if (id !== null && (phase === 'eat' || phase === 'grown')) poseOf(id);
  };

  return {
    station,
    get on() {
      return on;
    },
    get phase() {
      return phase;
    },
    get t() {
      return t;
    },
    get id() {
      return id;
    },
    get bites() {
      return bites;
    },
    get bitAt() {
      return bitAt;
    },
    get poppedAt() {
      return poppedAt;
    },
    get outAt() {
      return outAt;
    },
    get freshAt() {
      return freshAt;
    },
    get lit() {
      return lit;
    },
    get clock() {
      return clock;
    },
    get hand() {
      return hand;
    },
    get cueAt() {
      return cueAt;
    },
    get side() {
      return at ?? usual();
    },
    set(next) {
      if (next === on) return;
      on = next;
      if (!on && id !== null) {
        const who = id;
        id = null;
        const s = spot(who);
        stations.letOut(who, { x: s.x, z: s.z + 0.6 });
      }
      bites = 0;
      lit = true;
      freshAt = on ? clock : -Infinity;
      go(on ? 'fresh' : 'ready');
      stations.moved();
    },
    place,
    step,
  };
}
