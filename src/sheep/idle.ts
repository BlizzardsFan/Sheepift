// What a standing sheep does by itself now and then (the second sheep only; tune sheepMotion):
// it looks away and back, stretches, rears up on its hind legs for a moment, shakes its wool out
// once, dashes off and stops to look about, does the same in bounds, or lies down and sleeps. Plain numbers, no three.js and no DOM.
//
// Each of these is a clip: for a time t into it, the pose it asks for (idleAim) and the moments at
// which something happens once (idlePlan: the sim is asked to move the sheep, a landing presses
// it). The pose is not drawn as asked: src/sheep/anim.ts follows every number of it on a spring,
// so a clip that begins, changes its mind or is cut short never steps, and one that is let go is
// simply followed back to nothing.

export const IDLE_KINDS = ['look', 'stretch', 'rear', 'dash', 'bound', 'shake', 'nap'] as const;
export type IdleKind = (typeof IDLE_KINDS)[number];

/** The numbers of tune `sheepMotion` the clips are made of (what each one does is written there). */
export const IDLE_KEYS = [
  'idleQuit', 'idleRest', 'awayEvery', 'stretchEvery', 'rearEvery', 'dashEvery', 'boundEvery', 'shakeEvery', 'napEvery',
  'awayTurn', 'awayHold', 'awayToUs', 'headClear',
  'stretchBow', 'stretchRump', 'stretchReach', 'stretchPush', 'stretchIn', 'stretchHold', 'stretchPull', 'stretchUp', 'stretchPop',
  'dashFar', 'dashTime', 'dashEase', 'dashWind', 'dashCrouch', 'dashLean', 'dashLong', 'dashStride', 'dashLegs', 'dashSkid', 'dashTip',
  'puzzleWait', 'puzzleTurn', 'puzzleHold', 'puzzleUp', 'puzzleEnd',
  'boundHops', 'boundFar', 'boundTime', 'boundAir', 'boundHeight', 'boundSquash', 'boundLean',
  'shakeTime', 'shakeSway', 'shakeHead',
  'rearUp', 'rearLift', 'rearPush', 'rearStand', 'rearSquash',
  'rearKicksMin', 'rearKicksMax', 'rearKickTime', 'rearKickPop', 'rearPaw', 'rearKick', 'rearKickLong',
  'napDrop', 'napSquash', 'napBreath', 'napChin', 'napTurn',
] as const;
export type IdleLook = Record<(typeof IDLE_KEYS)[number], number>;

// The parts of the pose a clip moves, each followed on its own spring.
/** 0 .. 1: the head is the clip's (it does not look about, or at the pointer). */
export const HEAD = 0;
/** The head turned (rad) and pitched down (rad) more, and further out along its neck (m). */
export const YAW = 1;
export const DOWN = 2;
export const REACH = 3;
/** 0 .. 1: the neck as low in the body as when it grazes. */
export const NECK = 4;
/** The body pitched (rad, nose down) and its middle raised (m). */
export const PITCH = 5;
export const LIFT = 6;
/** The body longer, or taller, by this share (its volume kept). */
export const LONG = 7;
export const TALL = 8;
/** 0 .. 1: legs pulled up (in the air). */
export const TUCK = 9;
/** 0 .. 1: legs galloping. */
export const RUN = 10;
/** The front feet, the hind feet: this far ahead of their places (m). */
export const FRONT = 11;
export const HIND = 12;
/** 0 .. 1: lying down. */
export const LIE = 13;
/** Each ear up by this many radians. */
export const EAR_L = 14;
export const EAR_R = 15;
/** The eyes bigger by this share. */
export const WIDE = 16;
/** 0 .. 1: the front feet off the ground, hanging from the shoulders. */
export const PAW = 17;
/** 0 .. 1: those front feet kicked out. */
export const KICK = 18;
/** 0 .. 1: the head held out of the wool (further the thicker the coat). */
export const OUT = 19;
export const IDLE_PARTS = 20;

export interface IdleAim {
  /** What each part should be (the springs' targets). */
  to: Float64Array;
  /** How fast the parts go there (rad/s) and how damped (below 1 they go past and come back). */
  w: number;
  z: number;
  // Drawn as they are (no spring): a hop's height, m; the whole sheep rocked about its feet, the
  // body rolled, the head turned more (rad); the whole sheep bigger and the body taller by these
  // shares; eyes shut.
  hop: number;
  sway: number;
  roll: number;
  yaw: number;
  size: number;
  tall: number;
  shut: boolean;
}

export function makeAim(): IdleAim {
  return { to: new Float64Array(IDLE_PARTS), w: 20, z: 1, hop: 0, sway: 0, roll: 0, yaw: 0, size: 0, tall: 0, shut: false };
}

/** Something that happens once, `t` seconds into a clip. */
export interface IdleEvent {
  t: number;
  /**
   * dash: the sim is asked to dash `far` m (at size 1) in `time` s, slowing by `power`. hop: the
   * same at a steady speed, one bound. land: pressed by `depth`. kick: stretched up by `depth`.
   * sleep: the sim is asked to put it to sleep.
   */
  what: 'dash' | 'hop' | 'land' | 'kick' | 'sleep';
  far: number;
  time: number;
  power: number;
  depth: number;
}

export interface IdlePlan {
  /** How long the clip is, seconds (Infinity: until it is ended from outside). */
  total: number;
  /** How long the sheep has to go on standing for the clip to begin (the sim keeps a dashing sheep standing by itself). */
  need: number;
  /** How far it will go in all, metres at size 1 (0: it stays where it is). */
  far: number;
  /** When it stops and looks about (a bound that cannot go on skips to here), or -1. */
  puzzleAt: number;
  events: IdleEvent[];
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/** How long the crouch before a bound is, and the rock of a sheep that has stopped, seconds. */
const BOUND_WIND = 0.2;
const BOUND_SETTLE = 0.14;
const DASH_ROCK = 0.26;
/** How long the crouch before a shake is, and the turn back of a look, seconds. */
const SHAKE_WIND = 0.12;
const LOOK_LEAD = 0.08;
const LOOK_BACK = 0.5;
/** Seconds after it lies down that it is asleep (eyes shut, breathing slowly). */
const NAP_DOZE = 1.3;
/** Rearing up: the press down before it, the way up, and the way down again, seconds. */
const REAR_WIND = 0.17;
const REAR_RISE = 0.2;
const REAR_FALL = 0.18;
const REAR_SETTLE = 0.3;
/** Of one kick of its front feet, the share that is the way out. */
const KICK_OUT = 0.45;

/** How often it kicks while it is up, for a number 0 .. 1: rearKicksMin .. rearKicksMax, each as likely. */
export function rearKicks(m: IdleLook, r: number): number {
  const least = Math.max(1, Math.round(m.rearKicksMin));
  const most = Math.max(least, Math.round(m.rearKicksMax));
  return Math.min(most, least + Math.floor(clamp01(r) * (most - least + 1)));
}

const hops = (m: IdleLook): number => Math.max(1, Math.round(m.boundHops));
const puzzleTime = (m: IdleLook): number => m.puzzleWait + 2 * m.puzzleHold + m.puzzleEnd;

const event = (t: number, what: IdleEvent['what'], more: Partial<IdleEvent> = {}): IdleEvent => ({ t, what, far: 0, time: 0, power: 1, depth: 0, ...more });

/** What a clip is made of. `count`: how often a rearing sheep kicks (rearKicks; the fewest when left out). */
export function idlePlan(kind: IdleKind, m: IdleLook, count = rearKicks(m, 0)): IdlePlan {
  switch (kind) {
    case 'look': {
      const total = LOOK_LEAD + m.awayHold + LOOK_BACK;
      return { total, need: total, far: 0, puzzleAt: -1, events: [] };
    }
    case 'stretch': {
      const up = m.stretchIn + m.stretchHold + m.stretchPull;
      const total = up + m.stretchUp;
      return { total, need: total, far: 0, puzzleAt: -1, events: [event(up, 'kick', { depth: m.stretchPop })] };
    }
    case 'rear': {
      const up = REAR_WIND + REAR_RISE + m.rearStand;
      const down = up + count * m.rearKickTime + REAR_FALL;
      const total = down + REAR_SETTLE;
      const events: IdleEvent[] = [];
      for (let k = 0; k < count; k++) events.push(event(up + k * m.rearKickTime, 'kick', { depth: m.rearKickPop }));
      events.push(event(down, 'land', { depth: m.rearSquash }));
      return { total, need: total, far: 0, puzzleAt: -1, events };
    }
    case 'dash': {
      const stop = m.dashWind + m.dashTime + DASH_ROCK;
      return {
        total: stop + puzzleTime(m),
        need: m.dashWind + 0.1,
        far: m.dashFar,
        puzzleAt: stop,
        events: [event(m.dashWind, 'dash', { far: m.dashFar, time: m.dashTime, power: m.dashEase })],
      };
    }
    case 'bound': {
      const n = hops(m);
      const air = m.boundTime * clamp01(m.boundAir);
      const events: IdleEvent[] = [];
      for (let k = 0; k < n; k++) {
        const at = BOUND_WIND + k * m.boundTime;
        events.push(event(at, 'hop', { far: m.boundFar, time: air }));
        // (the last one down is the hardest)
        events.push(event(at + air, 'land', { depth: m.boundSquash * (k === n - 1 ? 1.3 : 1) }));
      }
      const stop = BOUND_WIND + n * m.boundTime + BOUND_SETTLE;
      return { total: stop + puzzleTime(m), need: BOUND_WIND + 0.1, far: m.boundFar * n, puzzleAt: stop, events };
    }
    case 'shake': {
      const total = SHAKE_WIND + m.shakeTime + 0.15;
      return { total, need: total, far: 0, puzzleAt: -1, events: [] };
    }
    case 'nap':
      return { total: Infinity, need: 1, far: 0, puzzleAt: -1, events: [event(0, 'sleep')] };
  }
}

/** It has stopped: head up and still, a look one way, a look the other, and on as if nothing had been. */
function puzzled(t: number, m: IdleLook, dir: number, out: IdleAim): void {
  const to = out.to;
  const a = m.puzzleWait;
  const b = a + m.puzzleHold;
  const c = b + m.puzzleHold;
  to[HEAD] = t < c + m.puzzleEnd - 0.2 ? 1 : 0;
  if (t < a) {
    to[DOWN] = -m.puzzleUp;
    to[EAR_L] = to[EAR_R] = 0.7;
    to[WIDE] = 0.3;
    to[TALL] = 0.05;
    out.w = 22;
    out.z = 0.55;
  } else if (t < c) {
    const first = t < b;
    const side = first ? dir : -dir;
    to[YAW] = m.puzzleTurn * side;
    to[DOWN] = -0.6 * m.puzzleUp;
    // (one ear up, one down: the ear on the side it looks to)
    to[EAR_L] = side > 0 ? 0.7 : -0.25;
    to[EAR_R] = side > 0 ? -0.25 : 0.7;
    out.shut = t - (first ? a : b) < 0.09;
    out.w = 17;
    out.z = 0.6;
  } else {
    out.w = 11;
    out.z = 0.85;
  }
}

/**
 * The pose a clip asks for `t` seconds in (into `out`, which is cleared first). `dir` is 1 or -1:
 * the side it looks to first. `count`: as idlePlan.
 */
export function idleAim(kind: IdleKind, t: number, m: IdleLook, dir: number, out: IdleAim = makeAim(), count = rearKicks(m, 0)): IdleAim {
  const to = out.to;
  to.fill(0);
  out.w = 20;
  out.z = 1;
  out.hop = out.sway = out.roll = out.yaw = out.size = out.tall = 0;
  out.shut = false;
  if (!(t >= 0)) return out;
  switch (kind) {
    case 'look': {
      // A little the other way first, round fast and a bit too far (the spring), held, back slower.
      // It dips as it turns and blinks in the turn.
      const held = LOOK_LEAD + m.awayHold;
      if (t < LOOK_LEAD) {
        to[HEAD] = 1;
        to[YAW] = -0.12 * m.awayTurn * dir;
        to[DOWN] = 0.1;
        out.w = 26;
        out.z = 0.8;
      } else if (t < held) {
        to[HEAD] = 1;
        to[OUT] = 1;
        to[YAW] = m.awayTurn * dir;
        to[DOWN] = t < LOOK_LEAD + 0.22 ? 0.14 : -0.07;
        out.shut = t > LOOK_LEAD + 0.02 && t < LOOK_LEAD + 0.16;
        out.w = 16;
        out.z = 0.5;
      } else {
        to[HEAD] = t < held + LOOK_BACK - 0.18 ? 1 : 0;
        to[DOWN] = t < held + 0.25 ? 0.08 : 0;
        out.shut = t < held + 0.15;
        out.w = 11;
        out.z = 0.8;
      }
      return out;
    }
    case 'stretch': {
      // A bow, one way only: the front feet slide forward, the chest goes down to the ground and
      // the rump up; it stays so a moment, pulls once (rump higher, feet and chin further out),
      // and stands, a little past straight. The body only tips and rises: the wool keeps its shape.
      const a = m.stretchIn;
      const b = a + m.stretchHold;
      const c = b + m.stretchPull;
      if (t < c) {
        const pull = t >= b;
        const k = pull ? 1 + m.stretchPush : 1;
        to[HEAD] = 1;
        to[PITCH] = k * m.stretchBow;
        to[LIFT] = k * m.stretchRump;
        to[FRONT] = k * m.stretchReach;
        to[NECK] = 0.8;
        to[DOWN] = pull ? -0.1 : 0.05;
        to[REACH] = (pull ? 0.6 : 0.25) * m.stretchReach;
        to[EAR_L] = to[EAR_R] = pull ? -0.5 : -0.3;
        out.shut = t > 0.2;
        out.w = t < a ? 9 : pull ? 15 : 5;
        out.z = t < a ? 0.9 : pull ? 0.5 : 1;
      } else {
        to[HEAD] = t < c + m.stretchUp - 0.15 ? 1 : 0;
        // (only just past straight: it does not rock back the other way)
        out.w = 14;
        out.z = 0.65;
      }
      return out;
    }
    case 'rear': {
      // Its front feet press down into the ground; they push off and its front goes up, its hind
      // feet where they were; it stands so, front feet held up before it; then it kicks them out,
      // `count` times; and comes down on them again, pressed.
      const stood = REAR_WIND + REAR_RISE + m.rearStand;
      const up = stood + count * m.rearKickTime;
      to[HEAD] = t < up + REAR_FALL + REAR_SETTLE - 0.15 ? 1 : 0;
      if (t < REAR_WIND) {
        to[PITCH] = m.rearPush;
        to[TALL] = -0.1;
        to[DOWN] = 0.15;
        to[EAR_L] = to[EAR_R] = -0.3;
        out.w = 24;
        out.z = 0.8;
      } else if (t < up) {
        to[PITCH] = -m.rearUp;
        to[LIFT] = m.rearLift;
        to[PAW] = 1;
        to[DOWN] = -0.2;
        to[EAR_L] = to[EAR_R] = 0.7;
        to[WIDE] = 0.2;
        out.w = 21;
        out.z = 0.62;
        if (t >= stood) {
          // (out fast, back a little slower; the ears fly with each)
          const u = ((t - stood) / Math.max(m.rearKickTime, 1e-3)) % 1;
          to[KICK] = u < KICK_OUT ? 1 : 0;
          to[EAR_L] = to[EAR_R] = u < KICK_OUT ? 0.2 : 0.7;
          out.w = 40;
          out.z = 0.7;
        }
      } else if (t < up + REAR_FALL) {
        to[DOWN] = 0.1;
        out.w = 19;
        out.z = 0.9;
      } else {
        out.w = 16;
        out.z = 0.6;
      }
      return out;
    }
    case 'dash': {
      // It sinks and pricks its ears; runs, stretched out and low; brakes on its feet, sitting
      // back, and slides; tips forward over them as it stops; and looks about.
      const run = m.dashWind + m.dashTime * (1 - clamp01(m.dashSkid));
      const stop = m.dashWind + m.dashTime;
      if (t < m.dashWind) {
        to[HEAD] = 1;
        to[TALL] = -m.dashCrouch;
        to[PITCH] = -0.1;
        to[DOWN] = 0.12;
        to[EAR_L] = to[EAR_R] = 0.8;
        out.w = 30;
        out.z = 0.8;
      } else if (t < run) {
        to[HEAD] = 1;
        to[RUN] = 1;
        to[PITCH] = m.dashLean;
        to[LONG] = m.dashLong;
        to[DOWN] = 0.22;
        to[REACH] = 0.12;
        to[EAR_L] = to[EAR_R] = -0.6;
        out.w = 34;
        out.z = 0.75;
      } else if (t < stop) {
        to[HEAD] = 1;
        to[FRONT] = 0.34;
        to[HIND] = 0.2;
        to[PITCH] = -0.2;
        to[TALL] = -0.1;
        to[DOWN] = -0.1;
        to[EAR_L] = to[EAR_R] = 0.3;
        out.w = 26;
        out.z = 0.8;
      } else if (t < stop + DASH_ROCK) {
        to[HEAD] = 1;
        to[FRONT] = 0.2;
        to[HIND] = 0.05;
        to[PITCH] = m.dashTip;
        to[DOWN] = 0.3;
        to[EAR_L] = to[EAR_R] = -0.3;
        out.w = 24;
        out.z = 0.5;
      } else puzzled(t - stop - DASH_ROCK, m, dir, out);
      return out;
    }
    case 'bound': {
      // A crouch, then bounds: up with its nose high and its legs pulled in, down nose first on
      // its feet, pressed; after the last it stands and looks about.
      const n = hops(m);
      const air = m.boundTime * clamp01(m.boundAir);
      const end = BOUND_WIND + n * m.boundTime;
      if (t < BOUND_WIND) {
        to[HEAD] = 1;
        to[TALL] = -0.16;
        to[PITCH] = -0.08;
        to[DOWN] = 0.1;
        to[EAR_L] = to[EAR_R] = 0.8;
        out.w = 26;
        out.z = 0.8;
      } else if (t < end) {
        const k = Math.min(n - 1, Math.floor((t - BOUND_WIND) / Math.max(m.boundTime, 1e-3)));
        const u = (t - BOUND_WIND - k * m.boundTime) / Math.max(air, 1e-3);
        to[HEAD] = 1;
        out.w = 30;
        out.z = 0.8;
        if (u < 1) {
          // (thrown up and falling, but a moment longer at the top than a thrown thing: the top is what reads)
          out.hop = m.boundHeight * (1 - Math.abs(2 * u - 1) ** 2.6);
          // (its feet are down again before it lands)
          to[TUCK] = u < 0.62 ? 1 : 0;
          to[PITCH] = u < 0.5 ? -m.boundLean : 0.7 * m.boundLean;
          // (stretched up as it leaves the ground, long at the top)
          to[TALL] = u < 0.35 ? 0.1 : 0;
          to[LONG] = u < 0.35 ? 0 : 0.1;
          to[DOWN] = u < 0.5 ? -0.15 : 0.2;
          to[EAR_L] = to[EAR_R] = u < 0.5 ? 0.6 : -0.4;
        } else to[DOWN] = 0.15;
      } else if (t < end + BOUND_SETTLE) to[HEAD] = 1;
      else puzzled(t - end - BOUND_SETTLE, m, dir, out);
      return out;
    }
    case 'shake': {
      // It shrinks a moment, then our bounce once (a quick rock that dies away, a little scale),
      // the head a little behind the body, the ears flying. Once: nothing goes on after it.
      const u = t - SHAKE_WIND;
      to[HEAD] = u < m.shakeTime ? 1 : 0;
      out.w = 26;
      out.z = 0.8;
      if (u < 0) {
        to[TALL] = -0.07;
        to[DOWN] = 0.1;
      } else if (u < m.shakeTime) {
        const d = (m.shakeTime - u) / Math.max(m.shakeTime, 1e-3);
        const rock = Math.sin(40.8 * u) * d * d;
        out.sway = m.shakeSway * rock;
        out.roll = 0.6 * m.shakeSway * rock;
        out.size = 0.06 * Math.sin(50.8 * u) * d * d * d;
        // (the head comes in behind the body, over a few frames)
        out.yaw = -m.shakeHead * smooth01((u - 0.04) / 0.08) * Math.sin(40.8 * (u - 0.04)) * d * d;
        to[EAR_L] = to[EAR_R] = 0.9 * d;
        out.shut = u < 0.4;
      }
      return out;
    }
    case 'nap': {
      // Down on its front first, then all of it, flat on the ground with its feet under it; its
      // head sinks, its eyes shut, and it breathes slowly and deeply. It does not get up.
      to[HEAD] = 1;
      to[LIE] = 1;
      to[OUT] = 1;
      to[PITCH] = t < 0.5 ? 0.17 : 0;
      to[DOWN] = t < NAP_DOZE ? 0.2 : m.napChin;
      to[NECK] = t < NAP_DOZE ? 0.2 : 0.6;
      to[YAW] = t < NAP_DOZE ? 0 : m.napTurn * dir;
      to[EAR_L] = to[EAR_R] = t < NAP_DOZE ? 0 : -0.3;
      out.shut = t > NAP_DOZE - 0.2;
      out.tall = m.napBreath * smooth01((t - NAP_DOZE) / 1.2) * Math.sin(2 * Math.PI * 0.4 * (t - NAP_DOZE));
      out.w = t < NAP_DOZE ? 6.5 : 4;
      out.z = 1;
      return out;
    }
  }
}

/** How often a standing sheep begins one of these, per second of standing (the sum of the kinds that are on; `wool` false leaves the shake out). */
export function idleRate(m: IdleLook, wool: boolean): number {
  let sum = 0;
  for (const kind of IDLE_KINDS) sum += rateOf(kind, m, wool);
  return sum;
}

/** How often it begins this one, per second of standing (0: it does not). */
export function rateOf(kind: IdleKind, m: IdleLook, wool: boolean): number {
  const every = kind === 'look' ? m.awayEvery : kind === 'stretch' ? m.stretchEvery : kind === 'rear' ? m.rearEvery : kind === 'dash' ? m.dashEvery : kind === 'bound' ? m.boundEvery : kind === 'shake' ? (wool ? m.shakeEvery : 0) : m.napEvery;
  return every > 0 ? 1 / every : 0;
}

/** Which one, for a number 0 .. 1: each as likely as it is frequent. Null when none is on. */
export function idlePick(m: IdleLook, wool: boolean, r: number): IdleKind | null {
  const sum = idleRate(m, wool);
  if (!(sum > 0)) return null;
  let left = clamp01(r) * sum;
  let last: IdleKind | null = null;
  for (const kind of IDLE_KINDS) {
    const rate = rateOf(kind, m, wool);
    if (!(rate > 0)) continue;
    last = kind;
    left -= rate;
    if (left < 0) break;
  }
  return last;
}
