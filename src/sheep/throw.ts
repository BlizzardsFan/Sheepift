// A sheep let go while the hand is moving fast: it flies on with the hand's swing, lands, bounces,
// tumbles over and over along the ground slowing down, and comes to rest on its feet, all in one
// go (no stop, then a roll). Plain numbers, no DOM and no three (tests/sheep-throw.test.ts);
// src/sheep/grab.ts steps it every frame and says where it may go.

export interface ThrowParams {
  /** Gravity, m/s^2 (grab.gravity). */
  gravity: number;
  /** Share of the vertical speed kept when it hits the ground (it bounces while that is more than `bounceMin` m/s). */
  bounce: number;
  bounceMin: number;
  /** Slowing on the ground, m/s^2. */
  friction: number;
  /** Tumbling on the ground it turns as a ball of this radius would (metres): smaller = more turns. */
  radius: number;
  /** Turning in the air, share of the ground's turning for the same speed. */
  airSpin: number;
  /** Below this speed on the ground it stops tumbling and settles onto its feet. */
  settle: number;
  /** How quickly it settles onto its feet (rad/s, damped spring). */
  settleSpring: number;
  /** Share of the speed kept, the other way, when it runs into something. */
  knock: number;
  /**
   * `grip` on: it does not slip. It turns over as fast as a body its own size rolls at the speed it
   * goes: half as far across as `across` m where it lies on its side, `high` m (its middle off the
   * ground) where it is upright or on its back, so it turns quicker flat and slower over its side,
   * and its middle rides up over the side (ThrowState.bob). Off: a ball of `radius`, as it was.
   */
  grip?: number;
  across?: number;
  high?: number;
  /**
   * `getUp` above 0: slowed down, it does not twist straight onto its feet. It comes to rest as it
   * lies (on its side, on its back), lies there `lie` s, kicks once and rolls itself onto its
   * feet over `getUp` s with a hop of `hop` m. 0: it settles onto its feet on the spring, as it was.
   */
  getUp?: number;
  lie?: number;
  hop?: number;
  /**
   * `right` above 0 (rad/s; goes before getUp): slowed down, it rights itself the way a
   * round-bottomed toy does. From however it lies, its feet are pulled back under it (the pull
   * strongest on its side, none upright), from the turning it still has: it rolls on over or rocks
   * back, whichever way is downhill from there, past upright a little and back (`rightDamping`).
   * No waiting, no jump in how fast it turns.
   */
  right?: number;
  rightDamping?: number;
  /**
   * The weight of it (all 0 or left out: as before). `drag` (per second): the air slows it a
   * little as it flies. `hitGrip`: coming down, the ground takes speed off it at once, this share
   * of how fast it came down (times 1 + bounce). With grip: `heave` (0 .. 1): rolling, it is not
   * a wheel: going up over its side it slows (its middle is lifted: speed turns into height, this
   * share of what a body with nothing turning would give up), coming down flat it speeds up;
   * `hitLoss`: every time it comes down flat (on its feet, on its back) it thumps and loses this
   * share of its speed, so its speed goes down in steps, and one time it does not get over its
   * side and rocks back. And righting itself it rolls with the rocking, it does not slide.
   */
  drag?: number;
  hitGrip?: number;
  heave?: number;
  hitLoss?: number;
  /** Let go, it hangs a moment and then drops ever faster (fallPull): seconds, and the share of gravity at first. */
  hang?: number;
  hangShare?: number;
}

export interface ThrowState {
  x: number;
  z: number;
  /** Speed over the map, m/s. */
  vx: number;
  vz: number;
  /** Height of its feet, metres, and how fast that changes. */
  lift: number;
  vy: number;
  /** How far it has turned over (radians, forwards along the way it flies) and how fast. */
  turn: number;
  spin: number;
  /** The way it was flung (unit vector): it turns about the line across this. */
  dx: number;
  dz: number;
  /** On the ground (not in the air). */
  down: boolean;
  /** Settling onto its feet. */
  settling: boolean;
  /** At rest on its feet: done. */
  done: boolean;
  /** Its middle higher than standing, metres (rolling over its side with grip; the hop as it gets up). */
  bob: number;
  /** Getting up (getUp): 'lie' at rest as it lies, 'up' rolling itself onto its feet; and seconds in that, from which turn to which. */
  rest: '' | 'lie' | 'up';
  restT: number;
  upFrom: number;
  upTo: number;
  /** In this step: it kicked itself up. */
  kicked: boolean;
  /** In this step: it came down flat with a thump (hitLoss); it came down out of the air (how fast, m/s; 0: not). */
  thump: boolean;
  landed: number;
  /** Which flat side was down last (turn / pi, rounded down). */
  flat: number;
  /** Seconds since it was let go. */
  age: number;
  /** In this step: it ran into something that is not a sheep (the `wall` asked of stepThrow says so). */
  wall: boolean;
}

/** Start a throw from where the hand let go: speed (vx, vz) m/s, `up` m/s upwards, `lift` metres up. */
export function startThrow(x: number, z: number, vx: number, vz: number, lift: number, up: number, p: ThrowParams): ThrowState {
  const speed = Math.hypot(vx, vz);
  const dx = speed > 1e-6 ? vx / speed : 1;
  const dz = speed > 1e-6 ? vz / speed : 0;
  return {
    x, z, vx, vz,
    lift: Math.max(0, lift), vy: up,
    turn: 0, spin: (speed / Math.max(p.radius, 1e-3)) * p.airSpin,
    dx, dz, down: false, settling: false, done: false,
    bob: 0, rest: '', restT: 0, upFrom: 0, upTo: 0, kicked: false,
    thump: false, landed: 0, flat: 0, age: 0, wall: false,
  };
}

/**
 * One step of `dt` s. `free(x, z, low)` says whether it may be at (x, z) (`low`: near the ground,
 * so other sheep count too); a step that may not be is not taken: it knocks back off it instead
 * (`wall(x, z)`: was that a thing or a fence; ThrowState.wall).
 */
export function stepThrow(s: ThrowState, dt: number, p: ThrowParams, free: (x: number, z: number, low: boolean) => boolean, wall?: (x: number, z: number) => boolean): void {
  s.kicked = s.thump = s.wall = false;
  s.landed = 0;
  if (s.done || !(dt > 0)) return;
  const grip = (p.grip ?? 0) > 0 && (p.across ?? 0) > 0 && (p.high ?? 0) > 0;
  if (s.rest) {
    getUp(s, dt, p);
    return;
  }
  // Up and down: falling, bouncing.
  s.age += dt;
  if (!s.down || s.vy > 0) {
    s.vy -= fallPull(s.age, p.gravity, p.hang, p.hangShare) * dt;
    s.lift += s.vy * dt;
    if (s.lift <= 0) {
      s.lift = 0;
      const hit = -s.vy;
      if (hit > p.bounceMin) s.vy = hit * p.bounce;
      else s.vy = 0;
      s.down = s.vy === 0;
      s.landed = Math.max(hit, 1e-6);
      // The ground takes speed off it at once, by how hard it came down.
      if ((p.hitGrip ?? 0) > 0) {
        const was = Math.hypot(s.vx, s.vz);
        const now = Math.max(0, was - p.hitGrip! * (1 + (hit > p.bounceMin ? p.bounce : 0)) * hit);
        if (was > 0) {
          s.vx *= now / was;
          s.vz *= now / was;
        }
      }
    }
  }
  const onGround = s.lift <= 1e-4;
  // Along the ground: slowing.
  let speed = Math.hypot(s.vx, s.vz);
  // (the air: a little slower the longer it flies)
  if (!onGround && (p.drag ?? 0) > 0 && speed > 0) {
    const slower = speed * Math.exp(-p.drag! * dt);
    s.vx *= slower / speed;
    s.vz *= slower / speed;
    speed = slower;
  }
  if (onGround && speed > 0) {
    const slower = Math.max(0, speed - p.friction * dt);
    s.vx *= slower / speed;
    s.vz *= slower / speed;
    speed = slower;
  }
  if (onGround && grip && !s.settling) {
    // Not a wheel: up over its side it slows (speed into height), down onto its flat it speeds up ...
    if ((p.heave ?? 0) > 0) {
      const r = rollRadius(s.turn, p);
      const climb = ((p.across! * p.across! - p.high! * p.high!) * Math.sin(s.turn) * Math.cos(s.turn)) / Math.max(r, 1e-3);
      const push = (-p.heave! * p.gravity * climb) / Math.max(r, 1e-3) * dt;
      s.vx += s.dx * push;
      s.vz += s.dz * push;
      speed = Math.hypot(s.vx, s.vz);
    }
    // ... and each time a flat side comes down it thumps and loses some of its speed.
    const flat = Math.floor(s.turn / Math.PI);
    if (flat !== s.flat) {
      s.flat = flat;
      if ((p.hitLoss ?? 0) > 0 && speed > 0) {
        s.thump = true;
        s.vx *= 1 - p.hitLoss!;
        s.vz *= 1 - p.hitLoss!;
        speed *= 1 - p.hitLoss!;
      }
    }
  }
  // Moving on, unless something is in the way.
  const nx = s.x + s.vx * dt;
  const nz = s.z + s.vz * dt;
  if (speed > 0) {
    if (free(nx, nz, s.lift < 0.5)) {
      s.x = nx;
      s.z = nz;
    } else {
      s.vx *= -p.knock;
      s.vz *= -p.knock;
      speed *= p.knock;
      if (wall?.(nx, nz)) s.wall = true;
    }
  }
  // Turning over: in the air as it was flung; on the ground as a ball rolls, so it slows with it.
  const along = s.vx * s.dx + s.vz * s.dz;
  // (with grip: the ground takes hold of it, it turns as fast as it rolls, by how it lies just now)
  if (onGround && !s.settling) s.spin = along / Math.max(grip ? rollRadius(s.turn, p) : p.radius, 1e-3);
  // (with heave it is the going it has left that counts, not its speed just now: it is slow every
  // time it goes over its side. Not enough left to get over a side: it rights itself from there.)
  const heaving = grip && (p.heave ?? 0) > 0;
  const left = heaving ? 0.5 * speed * speed + p.heave! * p.gravity * (rollRadius(s.turn, p) - p.high!) : 0;
  if (onGround && s.down && (heaving ? left < OVER_SHARE * p.heave! * p.gravity * Math.max(p.across! - p.high!, 0) || speed < 0.3 : speed < p.settle)) s.settling = true;
  s.bob = grip ? rollRadius(s.turn, p) - p.high! : 0;
  if (s.settling && (p.right ?? 0) > 0) {
    // Righting itself: pulled feet down from however it lies, from the turning it has.
    const w = p.right!;
    const z = p.rightDamping ?? 0.6;
    // (on its back and all but still it would balance there: it goes on the way it was going)
    const stuck = Math.cos(s.turn) < -0.9 && Math.abs(s.spin) < 1.5 ? (s.spin >= 0 ? 1 : -1) * 0.35 : 0;
    for (let i = 0; i < 2; i++) {
      const h = dt / 2;
      s.spin += (w * w * (stuck - Math.sin(s.turn)) - 2 * z * w * s.spin) * h;
      s.turn += s.spin * h;
    }
    let slower = Math.max(0, speed - p.friction * 2 * dt);
    if (grip && (p.heave ?? 0) > 0) {
      // It shifts a little with the rocking (it is getting itself up, not rolling off again).
      const roll = ROCK_SHIFT * s.spin * rollRadius(s.turn, p);
      s.vx = s.dx * roll;
      s.vz = s.dz * roll;
      slower = 0;
    } else if (speed > 0) {
      s.vx *= slower / speed;
      s.vz *= slower / speed;
    }
    const whole = 2 * Math.PI;
    const target = Math.round(s.turn / whole) * whole;
    if (slower < 0.02 && Math.abs(target - s.turn) < 0.03 && Math.abs(s.spin) < 0.35) {
      s.turn = target;
      s.spin = 0;
      s.vx = s.vz = 0;
      s.done = true;
    }
  } else if (s.settling) {
    // Onto its feet: the nearest whole turn, on a damped spring from how it is turning now.
    // (getUp: only as far as the next way it can lie, a quarter turn on; from there it gets itself up.)
    const whole = 2 * Math.PI;
    const lying = (p.getUp ?? 0) > 0;
    // (never on its feet by itself: where that would be next, it goes on over onto its side)
    let lie = Math.round((s.turn + 0.12 * s.spin) / (whole / 4));
    if (((lie % 4) + 4) % 4 === 0) lie += (Math.abs(s.spin) > 0.5 ? s.spin : along) >= 0 ? 1 : -1;
    const target = lying ? lie * (whole / 4) : Math.round(s.turn / whole) * whole;
    const w = p.settleSpring;
    const acc = w * w * (target - s.turn) - 2 * 0.8 * w * s.spin;
    s.spin += acc * dt;
    s.turn += s.spin * dt;
    // ... and it stops sliding.
    const slower = Math.max(0, speed - p.friction * 2 * dt);
    if (speed > 0) {
      s.vx *= slower / speed;
      s.vz *= slower / speed;
    }
    if (slower < 0.02 && Math.abs(target - s.turn) < 0.02 && Math.abs(s.spin) < 0.3) {
      s.turn = target;
      s.spin = 0;
      s.vx = s.vz = 0;
      const upright = Math.abs(target / whole - Math.round(target / whole)) < 1e-6;
      if (!lying || upright) s.done = true;
      else {
        // Lying on its side or on its back: onto its feet the short way (from its back, on the way it was rolling).
        s.rest = 'lie';
        s.restT = 0;
        s.upFrom = target;
        const down = Math.floor(target / whole) * whole;
        const quarter = Math.round((target - down) / (whole / 4));
        s.upTo = quarter === 1 ? down : quarter === 3 ? down + whole : target + (target >= 0 ? Math.PI : -Math.PI);
      }
    }
  } else s.turn += s.spin * dt;
}

/** Less going left in it than this share of what getting over its side takes: it does not try, it rights itself. */
const OVER_SHARE = 0.6;
/** Righting itself it shifts over the ground this share of what rolling without slipping would be. */
const ROCK_SHIFT = 0.25;

/** How far its middle is off the ground as it lies turned over by `turn`: `high` upright or on its back, `across` on its side. */
function rollRadius(turn: number, p: ThrowParams): number {
  return Math.hypot(p.across! * Math.sin(turn), p.high! * Math.cos(turn));
}

/** Past 1 and back as it arrives (the overshoot of a body that has thrown itself over). */
function backOut(u: number): number {
  const t = Math.max(0, Math.min(1, u)) - 1;
  const k = 1.4;
  return 1 + t * t * ((k + 1) * t + k);
}

/** Lying where it came to rest: a moment still, one kick, and over onto its feet with a hop. */
function getUp(s: ThrowState, dt: number, p: ThrowParams): void {
  const grip = (p.grip ?? 0) > 0 && (p.across ?? 0) > 0 && (p.high ?? 0) > 0;
  s.restT += dt;
  if (s.rest === 'lie') {
    if (s.restT >= (p.lie ?? 0)) {
      s.rest = 'up';
      s.restT = 0;
      s.kicked = true;
    }
  } else {
    const u = Math.min(1, s.restT / Math.max(p.getUp ?? 0, 1e-3));
    s.turn = s.upFrom + (s.upTo - s.upFrom) * backOut(u);
    s.bob = (p.hop ?? 0) * Math.sin(Math.PI * u);
    if (u >= 1) {
      s.turn = s.upTo;
      s.bob = 0;
      s.done = true;
      return;
    }
  }
  if (s.rest === 'lie') s.bob = grip ? rollRadius(s.turn, p) - p.high! : 0;
  else if (grip) s.bob += Math.max(0, rollRadius(s.turn, p) - p.high!);
}

/**
 * How hard it is pulled down `age` s after it was let go: it hangs a moment and then drops ever
 * faster. `hangShare` of gravity at first, all of it from `hang` s on (smoothly). hang 0: all of
 * it from the start.
 */
export function fallPull(age: number, gravity: number, hang = 0, hangShare = 1): number {
  if (!(hang > 0) || age >= hang) return gravity;
  const u = Math.max(0, age / hang);
  return gravity * (hangShare + (1 - hangShare) * u * u * (3 - 2 * u));
}

/** Seconds a thing let go `lift` m up, going up at `up` m/s, is in the air (falling as fallPull has it). */
export function flightTime(lift: number, up: number, gravity: number, hang = 0, hangShare = 1): number {
  const g = Math.max(gravity, 1e-3);
  if (!(hang > 0)) return (up + Math.sqrt(up * up + 2 * g * Math.max(0, lift))) / g;
  const dt = 1 / 480;
  let h = Math.max(0, lift);
  let v = up;
  let t = 0;
  while (t < 10) {
    v -= fallPull(t, g, hang, hangShare) * dt;
    h += v * dt;
    t += dt;
    if (h <= 0) break;
  }
  return t;
}

/**
 * A thrown sheep comes down where there is room: the share of its way through the air (`far` m
 * to where it would land) that it goes. 1 when that spot is free (`free(d)`: may it come down `d`
 * metres along its way?); else the farthest spot short of it that is, looked for every `step` m;
 * 0 when there is none (it comes straight down).
 */
export function clearLanding(far: number, free: (d: number) => boolean, step = 0.25): number {
  if (!(far > 0) || free(far)) return 1;
  for (let d = far - step; d > 0; d -= step) if (free(d)) return d / far;
  return 0;
}
