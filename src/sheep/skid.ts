// A sheep let go fast along its own length (nose first or tail first) does not turn head over
// heels: it dives, comes down on its face and brakes with it. Chin on the ground, rear and hind
// legs up in the air, it slides on, slowing; stopped, its rear stays up a moment, then drops (it
// is left in a bow, rear down, chin still low), and it pushes itself up with its front legs.
// Tail first it is the same picture going the other way: the rear leads, the face drags behind as
// the anchor. Plain numbers, no DOM and no three (tests/sheep-skid.test.ts); src/sheep/grab.ts
// steps it every frame and says where it may go.

import { fallPull, flightTime } from './throw';

export interface SkidParams {
  /** Gravity, m/s^2 (grab.gravity). */
  gravity: number;
  /** Slowing while it slides on its face, m/s^2. */
  friction: number;
  /** Nose down by this as it comes down (radians), and by this while it brakes. */
  dive: number;
  brake: number;
  /** Its rear down again, the chin still low: nose down by this (radians), for `bowTime` s. */
  bow: number;
  bowTime: number;
  /** Stopped, the rear stays up this long before it drops, seconds. */
  hold: number;
  /** How the tip follows (rad/s, damping ratio below 1: it tips past and back). */
  spring: number;
  damping: number;
  /**
   * `follow` on: the tip goes with its speed. Full while it is fast, coming down as it slows (from
   * `followFrom` of the speed it landed with), so the end that was in the air is about down as it
   * stops; nothing is held up after the stop. `tail` (0 .. 1): it does not brake to a dead stop:
   * the slowing falls off with its speed to this share of `friction`, so it slides out the last
   * of the way. Both off: the first version (the rear stays up `hold` s after the stop).
   */
  follow?: number;
  followFrom?: number;
  tail?: number;
  /**
   * Run into something that is not a sheep (the `wall` asked of stepSkid says so): knocked back the
   * way it came with `rebound` of its speed, at least `reboundMin` m/s and at most half as much
   * again; knocked back in the air it does not lose that to the ground as it comes down. Once a
   * slide: in the way again after that, it stops there. Left out: it stops there, as it did.
   */
  rebound?: number;
  reboundMin?: number;
  /**
   * The third version: the weight of it. `drag` (per second): the air slows it a little as it
   * flies. `hitGrip`: as it comes down the ground takes speed off it at once, this share of how
   * fast it came down (times 1 + bounce): a jolt, not a landing at the speed it flew. `bounce`:
   * the share of that speed it comes up again with, once (it is off the ground and not slowed for
   * that moment). `bumpEvery` (m): sliding, it does not glide: every so far it catches on the
   * ground, which takes `bumpLoss` of its speed and kicks its rear up (`bumpKick` rad/s at the
   * speed it landed with). All 0 or left out: the second version.
   */
  drag?: number;
  hitGrip?: number;
  bounce?: number;
  bumpEvery?: number;
  bumpLoss?: number;
  bumpKick?: number;
  /** Let go, it hangs a moment and then drops ever faster: seconds, and the share of gravity at first (fallPull in throw.ts). */
  hang?: number;
  hangShare?: number;
  /**
   * The fifth version: it stays as it landed for as long as it slides, and gets up only once it
   * is still. `followKeep` (0 .. 1): sliding, the end in the air comes down only this little with
   * its speed (1: not at all), and all the way to the bow only as it stops (below `followFrom` of
   * the speed it landed with). Still, it lies or sits there `hold` s, then gets up slowly: the
   * tip on `riseSpring` rad/s, `riseDamping`, the face and the legs at `riseRate` a second.
   * Left out: as before.
   */
  followKeep?: number;
  riseSpring?: number;
  riseDamping?: number;
  riseRate?: number;
  /**
   * The seventh version, sitting (the rump brake): its front does not wait for the stop. Sliding,
   * once it is about as near to stopping (its speed over `friction`) as its front takes to fall
   * from where it is (plus `dropLead` s), the front is let go: nothing holds it up, it falls by
   * its own weight, `drop` rad/s^2 times the cosine of the tip (a body pivoting about its rump),
   * ever faster, and comes down on its front feet about as it stops (`front` that step), with
   * its hind legs coming in under it. Left out or 0: the front comes down after the stop.
   */
  drop?: number;
  dropLead?: number;
}

export type SkidPhase = 'fly' | 'brake' | 'hold' | 'bow' | 'rise';

export interface SkidState {
  x: number;
  z: number;
  /** Speed over the map, m/s. */
  vx: number;
  vz: number;
  /** Height of its feet, metres, and how fast that changes. */
  lift: number;
  vy: number;
  /** The way it was flung (unit vector). */
  dx: number;
  dz: number;
  /** Nose down, radians, and how fast that changes. */
  pitch: number;
  spin: number;
  phase: SkidPhase;
  /** Seconds in this phase, and seconds it will be in the air in all. */
  t: number;
  flight: number;
  /** 0 .. 1: how far its face is down on the ground (head level, eyes shut), and its front legs out in front. */
  face: number;
  reach: number;
  /** 0 .. 1: lying flat, belly down (still after the slide, before it gets up). */
  low: number;
  /** In this step: its face came down on the ground; its rear came down; it caught on the ground as it slid. */
  hit: boolean;
  sat: boolean;
  bump: boolean;
  /** How far it has slid since it last caught on the ground, metres; and whether it has come up off the ground once already. */
  slid: number;
  bounced: boolean;
  /** How fast it was going when its face came down, m/s. */
  landed: number;
  /** The end that was in the air has come down. */
  down: boolean;
  /** On its feet: done. */
  done: boolean;
  /** Sitting (`drop`): its front has been let go and is falling; in this step its front feet came down; they are down. */
  dropping: boolean;
  front: boolean;
  frontDown: boolean;
  /** In this step: it ran into something that is not a sheep and was knocked back off it (rebound); and it has been, since it was let go. */
  wall: boolean;
  knocked: boolean;
}

/** Start from where the hand let go: speed (vx, vz) m/s, `up` m/s upwards, `lift` metres up. */
export function startSkid(x: number, z: number, vx: number, vz: number, lift: number, up: number, p: SkidParams): SkidState {
  const speed = Math.hypot(vx, vz);
  const g = Math.max(p.gravity, 1e-3);
  const h = Math.max(0, lift);
  return {
    x, z, vx, vz,
    lift: h, vy: up,
    dx: speed > 1e-6 ? vx / speed : 1, dz: speed > 1e-6 ? vz / speed : 0,
    pitch: 0, spin: 0,
    phase: 'fly', t: 0, flight: flightTime(h, up, g, p.hang, p.hangShare),
    face: 0, reach: 0, low: 0, hit: false, sat: false, bump: false, slid: 0, bounced: false, landed: 0, down: false, done: false,
    dropping: false, front: false, frontDown: false, wall: false, knocked: false,
  };
}

const smooth01 = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

/** How fast the face and the front legs go to where the phase wants them, per second. */
const POSE_RATE = 16;
/** Slower than this on its face, it has stopped (m/s). */
const STOPPED = 0.25;
/** Pushing itself up takes no longer than this, seconds. */
const RISE_MOST = 0.7;
/** ... and getting up slowly (riseSpring) no longer than this. */
const RISE_SLOW_MOST = 1.6;

/**
 * One step of `dt` s. `free(x, z, low)` says whether it may be at (x, z) (`low`: near the ground,
 * so other sheep count too); a step that may not be is not taken: it stops there (with `rebound`,
 * where `wall(x, z)` says it is a thing or a fence there, it is knocked back off it).
 */
export function stepSkid(s: SkidState, dt: number, p: SkidParams, free: (x: number, z: number, low: boolean) => boolean, wall?: (x: number, z: number) => boolean): void {
  s.hit = s.sat = s.bump = s.front = s.wall = false;
  if (s.done || !(dt > 0)) return;
  s.t += dt;
  let speed = Math.hypot(s.vx, s.vz);
  const slowTo = (to: number): void => {
    const next = Math.max(0, to);
    if (speed > 0) {
      s.vx *= next / speed;
      s.vz *= next / speed;
    }
    speed = next;
  };
  if (s.phase === 'fly') {
    s.vy -= fallPull(s.t, p.gravity, p.hang, p.hangShare) * dt;
    s.lift += s.vy * dt;
    // (the air: a little slower the longer it flies)
    if ((p.drag ?? 0) > 0) slowTo(speed * Math.exp(-p.drag! * dt));
    if (s.lift <= 0) {
      const down = -s.vy;
      s.lift = 0;
      s.vy = 0;
      s.hit = true;
      // The ground takes speed off it at once, by how hard it came down ...
      if ((p.hitGrip ?? 0) > 0 && !s.knocked) slowTo(speed - p.hitGrip! * (1 + (p.bounce ?? 0)) * Math.max(0, down));
      // ... and it comes up off it once, a little.
      if ((p.bounce ?? 0) > 0 && down > 0) {
        s.vy = p.bounce! * down;
        s.bounced = true;
      }
      s.landed = speed;
      s.phase = 'brake';
      s.t = 0;
      // The rear is thrown up by the stop.
      s.spin += Math.min(6, speed * 0.4);
    }
  } else if (s.phase === 'brake') {
    // Up off the ground after the first hit: nothing slows it until it is down again.
    if (s.vy !== 0 || s.lift > 0) {
      s.vy -= p.gravity * dt;
      s.lift += s.vy * dt;
      if (s.lift <= 0) {
        s.lift = 0;
        s.vy = 0;
        s.bump = true;
      }
    }
    if (s.lift <= 0) {
      const tail = Math.max(0, Math.min(1, p.tail ?? 0));
      const share = s.landed > 1e-6 ? Math.min(1, speed / s.landed) : 0;
      slowTo(speed - p.friction * (tail > 0 ? tail + (1 - tail) * share : 1) * dt);
      // It catches on the ground every so far: a jolt, a little speed gone, its rear kicked up.
      s.slid += speed * dt;
      if ((p.bumpEvery ?? 0) > 0 && s.slid >= p.bumpEvery! && speed > STOPPED * 4) {
        s.slid = 0;
        s.bump = true;
        slowTo(speed * (1 - (p.bumpLoss ?? 0)));
        if (!s.dropping) s.spin += (p.bumpKick ?? 0) * (s.landed > 1e-6 ? speed / s.landed : 0);
      }
    }
    if (speed < STOPPED && s.lift <= 0) {
      s.vx = s.vz = 0;
      speed = 0;
      s.phase = 'hold';
      s.t = 0;
    }
  } else if (s.phase === 'hold') {
    if (s.t >= p.hold) {
      s.phase = 'bow';
      s.t = 0;
    }
  } else if (s.phase === 'bow') {
    if (s.t >= p.bowTime) {
      s.phase = 'rise';
      s.t = 0;
    }
  }
  // Moving on, unless something is in the way: then it stops short.
  if (speed > 0) {
    const nx = s.x + s.vx * dt;
    const nz = s.z + s.vz * dt;
    if (free(nx, nz, s.lift < 0.5)) {
      s.x = nx;
      s.z = nz;
    } else if (p.rebound !== undefined && !s.knocked && wall?.(nx, nz)) {
      const least = p.reboundMin ?? 0;
      const back = least > 0 ? Math.min(Math.max(p.rebound * speed, least), 1.5 * least) : p.rebound * speed;
      s.vx = (-s.vx / speed) * back;
      s.vz = (-s.vz / speed) * back;
      s.wall = s.knocked = true;
    } else s.vx = s.vz = 0;
  }
  // The tip: nose down more and more as it comes down, held while it brakes, then let down in two goes.
  // (follow: while it brakes the tip is as much as it is still fast)
  const fast = !((p.follow ?? 0) > 0) ? 1 : s.phase === 'brake' && s.landed > 1e-6 ? smooth01(speed / (Math.max(p.followFrom ?? 0.5, 1e-3) * s.landed)) : 0;
  // (followKeep: while it slides it only dips a little with its speed; it is let down as it stops)
  const keep = p.followKeep;
  const dip = keep === undefined || s.landed <= 1e-6 || s.phase !== 'brake' ? 1 : 1 - (1 - Math.max(0, Math.min(1, keep))) * (1 - Math.min(1, speed / s.landed));
  const want = s.phase === 'fly' ? p.dive * smooth01(s.t / Math.max(s.flight, 1e-3)) : s.phase === 'brake' || s.phase === 'hold' ? p.bow + (p.brake * dip - p.bow) * fast : s.phase === 'bow' ? p.bow : 0;
  const rising = s.phase === 'rise' && (p.riseSpring ?? 0) > 0;
  const w = rising ? p.riseSpring! : p.spring;
  const z = rising ? p.riseDamping ?? 1 : p.damping;
  const before = s.pitch;
  // (drop: sitting, its front is let go as it is about to stop, or at once if it stopped short)
  const pull = p.drop ?? 0;
  if (pull > 0 && !s.dropping && s.phase !== 'fly' && s.lift <= 0 && s.pitch > 0) {
    // (how long the front takes to fall from here, as it is turning now: pitch + spin t - a t^2 / 2 = 0, the pull a little less for the cosine)
    const a = pull * Math.cos(s.pitch / 2);
    const fall = (s.spin + Math.sqrt(s.spin * s.spin + 2 * a * s.pitch)) / a + (p.dropLead ?? 0);
    if (s.phase !== 'brake' || speed / Math.max(p.friction, 1e-3) <= fall) s.dropping = true;
  }
  if (s.dropping) {
    // Nothing holds it up: it falls by its own weight until its front feet are down, and stays so.
    if (!s.frontDown) {
      for (let i = 0; i < 2; i++) {
        const h = dt / 2;
        s.spin -= pull * Math.cos(s.pitch) * h;
        s.pitch += s.spin * h;
      }
      if (s.pitch <= 0) {
        s.pitch = s.spin = 0;
        s.front = s.frontDown = true;
        s.sat = s.down = true;
      }
    }
  } else {
    // (two half steps: steady at any frame rate the game runs at)
    for (let i = 0; i < 2; i++) {
      const h = dt / 2;
      s.spin += (w * w * (want - s.pitch) - 2 * z * w * s.spin) * h;
      s.pitch += s.spin * h;
    }
  }
  // Its rear is down once the tip has come most of the way to the bow.
  const sits = p.bow + 0.25 * (p.brake - p.bow);
  if (!s.dropping && s.phase !== 'fly' && s.phase !== 'rise' && !s.down && before > sits && s.pitch <= sits && s.t > 0.05) {
    s.sat = true;
    s.down = true;
  }
  const k = 1 - Math.exp(-POSE_RATE * dt);
  const face = s.phase === 'fly' ? 0.35 * smooth01(s.t / Math.max(s.flight, 1e-3)) : s.phase === 'rise' ? 0 : s.phase === 'bow' && keep === undefined ? 0.75 : 1;
  const reach = s.phase === 'fly' ? 0.6 : s.phase === 'rise' ? 0 : 1;
  // (followKeep: let down as it stops, it lies flat until it gets up)
  const low = keep !== undefined && (s.phase === 'hold' || s.phase === 'bow' || (s.phase === 'brake' && fast < 1)) ? 1 - fast : 0;
  const kr = (rising || s.dropping) && (p.riseRate ?? 0) > 0 ? 1 - Math.exp(-p.riseRate! * dt) : k;
  // (its front let go, it is getting up already: the wide eyes go and the hind legs come in under it)
  s.face += ((s.dropping ? 0 : face) - s.face) * kr;
  s.reach += ((s.dropping ? 0 : reach) - s.reach) * kr;
  s.low += (low - s.low) * kr;
  if (s.phase === 'rise' && ((Math.abs(s.pitch) < 0.03 && Math.abs(s.spin) < 0.4 && s.face < 0.05) || s.t > (rising ? RISE_SLOW_MOST : RISE_MOST))) {
    s.pitch = s.spin = 0;
    s.face = s.reach = s.low = 0;
    s.done = true;
  }
}
