// The wool puffs as plain numbers: they pop out of a point, fall and bounce on the grass, wait,
// and then leave for the counter one after another, the gaps getting shorter. No three.js and
// no DOM in here (tests/wool-sim.test.ts); src/wool/puffs.ts draws what this file works out.
import { mulberry32 } from '../world/layout';

export interface WoolParams {
  /** Radius of a puff, metres, and how much single puffs differ either way (share). */
  radius: number;
  sizeVary: number;
  /** Popping out: speed along the ground and upwards (m/s), start offset from the middle (m), time to swell to full size, size it starts at (share). */
  popSpeed: number;
  popUp: number;
  popSpread: number;
  popGrow: number;
  popFrom: number;
  /**
   * Shaken off in the hand (a `fling` given to burst / shed): on (left out = off, popping out as
   * above); share of the body's speed it takes and at most that (m/s); degrees either side of the
   * swing; the pop above times this on top; speed upwards (m/s); start this share of the way out
   * to the edge of the wool; size it starts at (share); drawn longer along its way in the air, per
   * m/s and at most (times).
   */
  shakeFling?: boolean;
  shakeInherit?: number;
  shakeMax?: number;
  shakeSpread?: number;
  shakeScatter?: number;
  shakeUp?: number;
  shakeEdge?: number;
  shakeFrom?: number;
  shakeStretch?: number;
  shakeStretchMax?: number;
  /** Seconds a thrown puff stays out before it may leave (in place of `rest`). */
  shakeRest?: number;
  /** After a thrown puff has left, the next may leave this many seconds later (in place of the gap* run). */
  shakeGap?: number;
  gravity: number;
  /** Share of the speed kept on a bounce: upwards, and along the ground. */
  bounce: number;
  grip: number;
  /** How flat a landing presses a puff: per m/s of impact, and at most (share of its height). */
  squash: number;
  squashMax: number;
  /** The press swings back like a spring: swings a second, and how fast it dies away (1/s). */
  squashFreq: number;
  squashDecay: number;
  /** Seconds a puff stays on the grass before it may leave. */
  rest: number;
  /** Leaving: first gap, factor from one gap to the next, shortest gap (s). */
  gapFirst: number;
  gapRatio: number;
  gapMin: number;
  /** Every puff has left within this many seconds of being free to go. */
  collectMax: number;
  /** A run of leaving puffs ends after this long without one. */
  streakReset: number;
  /** Before the hop: a crouch of this many seconds, pressed this flat at its end. */
  crouch: number;
  crouchDepth: number;
  /** The hop to the counter: seconds, height of the arc (share of the distance), ease (1 = even speed, more = slow start). */
  flyTime: number;
  flyArc: number;
  flyEase: number;
  /** Full turns on the way. */
  flySpin: number;
  /** Most puffs alive at once. */
  max: number;
  /** A lump worth n puffs is radius x n^lumpSize big on the grass and arrives n^lumpArrive times the size of one. */
  lumpSize: number;
  lumpArrive: number;
}

/** Where the puffs go, this frame. */
export interface FlyTarget {
  x: number;
  y: number;
  z: number;
  /** "Up" for the arc of the hop (unit vector): the picture's up, so the arc reads the same anywhere on screen. */
  upX: number;
  upY: number;
  upZ: number;
  /** Radius of a puff as it arrives, metres. */
  size: number;
}

/**
 * A shake threw it off: the body's fastest speed in that swing (world m/s), and how far its wool
 * goes out from the middle (m). `land`: where something let go at (x, z) may come to rest (the
 * sheep's own rule: on the paper, clear of things); a thrown puff is aimed to stop there instead.
 */
export interface Fling {
  vx: number;
  vz: number;
  reach: number;
  land?: (x: number, z: number) => [number, number];
}

export type PuffPhase = 'pop' | 'crouch' | 'fly';

export interface Puff {
  id: number;
  /** 0..1, fixed: picks its shape and how it lies. */
  look: number;
  phase: PuffPhase;
  /** Seconds since it came out; negative while it has not come out yet (not drawn). */
  age: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Its own radius, metres. */
  size: number;
  /** Wool puffs it is worth when it reaches the counter (1, or a merged sheep's mass for its one big lump). */
  worth: number;
  /** The radius it is drawn at right now (swelling as it pops out, changing on the way to the counter). */
  drawn: number;
  /** Pressed flat by this share (+) or stretched tall (-), around its foot. */
  press: number;
  /** How it is turned: a unit quaternion x, y, z, w. */
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  /** True until it leaves for the counter: popping, bouncing and lying on the grass it throws a shadow. */
  grounded: boolean;
  /** A shake threw it (drawn longer along its way while it flies: wool.shakeStretch). */
  thrown: boolean;
  /** How far its hop to the counter has got, 0..1 (after the ease; 0 before it leaves). */
  travelled: number;
}

/** What the sim keeps per puff besides what is drawn. */
interface Live extends Puff {
  /** Time it may leave from. */
  freeAt: number;
  /** The landing press: its size and the seconds since. */
  pressAmp: number;
  pressT: number;
  /** Seconds into the crouch or the hop. */
  phaseT: number;
  /** Where the hop started. */
  sx: number;
  sy: number;
  sz: number;
  startSize: number;
  /** Share of its size it swells from as it pops out. */
  from: number;
}

export interface WoolSim {
  /** Every puff that is out or about to come out, oldest first. */
  readonly puffs: readonly Puff[];
  /** Seconds this sim has run. */
  readonly time: number;
  /**
   * `count` lumps, each worth `each` puffs (1 if left out), pop out at this point. Returns the
   * puffs' worth of the lumps that could not be made because `params.max` are alive already: the
   * caller counts those straight away.
   */
  burst(x: number, y: number, z: number, count: number, params: WoolParams, each?: number, fling?: Fling): number;
  /**
   * Wool worth `puffs` comes off at this point: one lump per `each` puffs (1 if left out), and any
   * odd puffs left over as small ones. Returns, as burst does, the worth that has to be counted
   * straight away.
   */
  shed(x: number, y: number, z: number, puffs: number, params: WoolParams, each?: number, fling?: Fling): number;
  /** One ball worth `worth`, its radius `size`, leaves for the target at once from here. */
  launch(x: number, y: number, z: number, size: number, worth: number, params: WoolParams): void;
  /** Move everything on by `dt` seconds. `arrive` is called once for each puff that reaches the target, in the order they left. */
  step(dt: number, params: WoolParams, target: FlyTarget, arrive: (puff: Puff) => void): void;
}

/** Slower landings than this (m/s) do not bounce: the puff stays down. */
const REST_SPEED = 1.2;
/** A burst comes out over at most this long, each puff this much after the one before. */
const BURST_STEP = 0.014;
const BURST_SPAN = 0.16;
/** On the ground a puff loses its speed at this rate (1/s). */
const ROLL_DRAG = 7;

/** Below this body speed (m/s) a shake has no way to throw the wool: it pops out as it always did. */
const FLING_STILL = 0.05;

/**
 * How far a puff goes along the ground per m/s it starts with: by the time it may first leave for
 * the counter (`least`; it may stay on longer) and if it rolls all the way out (`most`). Its way
 * along the ground does not change what it does up and down, so the two are worked out apart (the
 * same rules as step, in small steps).
 */
function reachPerSpeed(y: number, vy: number, size: number, params: WoolParams): { least: number; most: number } {
  const h = 1 / 240;
  let keep = 1;
  let far = 0;
  let least = -1;
  let rolling = false;
  for (let t = 0; t < 10; t += h) {
    if (least < 0 && t >= params.rest) least = far;
    if (rolling) {
      if (least >= 0) return { least, most: far + keep / ROLL_DRAG };
      far += keep * h;
      keep *= Math.exp(-ROLL_DRAG * h);
      continue;
    }
    vy -= params.gravity * h;
    far += keep * h;
    y += vy * h;
    if (y <= size) {
      y = size;
      if (vy < 0) {
        if (-vy > REST_SPEED) {
          vy = -vy * params.bounce;
          keep *= params.grip;
        } else rolling = true;
      }
    }
  }
  return { least: least < 0 ? far : least, most: far };
}

/** Turn the puff by `angle` radians around the unit axis (ax, ay, az), in world space. */
function turn(p: Puff, ax: number, ay: number, az: number, angle: number): void {
  const s = Math.sin(angle / 2);
  const dx = ax * s;
  const dy = ay * s;
  const dz = az * s;
  const dw = Math.cos(angle / 2);
  const { qx, qy, qz, qw } = p;
  // d * q
  const x = dw * qx + dx * qw + dy * qz - dz * qy;
  const y = dw * qy - dx * qz + dy * qw + dz * qx;
  const z = dw * qz + dx * qy - dy * qx + dz * qw;
  const w = dw * qw - dx * qx - dy * qy - dz * qz;
  const l = Math.hypot(x, y, z, w) || 1;
  p.qx = x / l;
  p.qy = y / l;
  p.qz = z / l;
  p.qw = w / l;
}

export function createWoolSim(seed = 1): WoolSim {
  const rand = mulberry32(seed);
  const puffs: Live[] = [];
  let time = 0;
  let nextId = 1;
  /** Earliest time the next puff may leave, how many have left in this run, when the last one left. */
  let nextLeave = 0;
  let streak = 0;
  let lastLeave = -Infinity;

  /**
   * The gap after a puff has left at `now`: the planned one (a thrown one's own, if it has one),
   * shortened so everyone still waiting makes their deadline.
   */
  const gapAfter = (now: number, params: WoolParams, thrown: boolean): number => {
    let gap = thrown && params.shakeGap !== undefined ? params.shakeGap : Math.max(params.gapMin, params.gapFirst * params.gapRatio ** streak);
    let ahead = 0;
    for (const p of puffs) {
      if (p.phase !== 'pop') continue;
      ahead += 1;
      gap = Math.min(gap, (p.freeAt + params.collectMax - now) / ahead);
    }
    return Math.max(0, gap);
  };

  /** Seconds into its crouch or hop -> where it is. Returns true when it has arrived. */
  const advance = (p: Live, add: number, params: WoolParams, target: FlyTarget): boolean => {
    p.phaseT += add;
    if (p.phase === 'crouch') {
      if (p.phaseT < params.crouch) {
        const u = p.phaseT / params.crouch;
        p.press = params.crouchDepth * u * (2 - u);
        return false;
      }
      p.phaseT -= params.crouch;
      p.phase = 'fly';
      p.grounded = false;
      p.sx = p.x;
      p.sy = p.y;
      p.sz = p.z;
      p.startSize = p.drawn;
      p.travelled = 0;
      // Let go: it springs up taller than it is, then swings back.
      p.pressAmp = -params.crouchDepth * 0.7;
      p.pressT = 0;
    }
    const t = params.flyTime > 0 ? Math.min(1, p.phaseT / params.flyTime) : 1;
    const e = t ** Math.max(0.01, params.flyEase);
    const dx = target.x - p.sx;
    const dy = target.y - p.sy;
    const dz = target.z - p.sz;
    const far = Math.hypot(dx, dy, dz);
    // The arc runs a little ahead of the way along the line: up first, then across.
    const a = t ** (0.5 + 0.5 * Math.max(0.01, params.flyEase));
    const lift = params.flyArc * far * 4 * a * (1 - a);
    p.x = p.sx + dx * e + target.upX * lift;
    p.y = p.sy + dy * e + target.upY * lift;
    p.z = p.sz + dz * e + target.upZ * lift;
    const end = target.size * p.worth ** Math.max(0, params.lumpArrive);
    p.drawn = p.startSize + (end - p.startSize) * e;
    p.pressT += add;
    p.press = p.pressAmp * Math.exp(-params.squashDecay * p.pressT) * Math.cos(2 * Math.PI * params.squashFreq * p.pressT);
    if (far > 1e-6) {
      // Roll through the air: around the axis square to the way it goes and to the picture's up.
      let ax = target.upY * dz - target.upZ * dy;
      let ay = target.upZ * dx - target.upX * dz;
      let az = target.upX * dy - target.upY * dx;
      const al = Math.hypot(ax, ay, az);
      if (al > 1e-6) {
        ax /= al;
        ay /= al;
        az /= al;
        turn(p, ax, ay, az, params.flySpin * 2 * Math.PI * (e - p.travelled));
      }
    }
    p.travelled = e;
    return t >= 1;
  };

  const api: WoolSim = {
    puffs,
    get time() {
      return time;
    },
    burst(x, y, z, count, params, each = 1, fling) {
      const worth = Math.max(1, Math.floor(each));
      const big = worth ** Math.max(0, params.lumpSize);
      const wanted = Math.max(0, Math.floor(count));
      const room = Math.max(0, Math.floor(params.max) - puffs.length);
      const n = Math.min(wanted, room);
      const first = rand() * Math.PI * 2;
      const step = n > 1 ? Math.min(BURST_STEP, BURST_SPAN / (n - 1)) : 0;
      // Shaken off: thrown on the way the body was swinging, from the edge of the wool on that side.
      const swung = fling ? Math.hypot(fling.vx, fling.vz) : 0;
      const thrown =
        fling && params.shakeFling && swung > FLING_STILL
          ? {
              way: Math.atan2(fling.vz, fling.vx),
              speed: Math.min(swung * (params.shakeInherit ?? 0), params.shakeMax ?? Infinity),
              reach: fling.reach * (params.shakeEdge ?? 1),
              land: fling.land,
            }
          : null;
      for (let i = 0; i < n; i++) {
        // Evenly round the circle with some slack, so a burst opens like a flower and no two start alike.
        const angle = first + ((i + (rand() - 0.5) * 1.6) / n) * Math.PI * 2;
        // Never slow enough to come down on the sheep it came off.
        const out = 0.5 + 0.5 * rand();
        const up = 0.65 + 0.45 * rand();
        const size = params.radius * big * (1 + params.sizeVary * (rand() * 2 - 1));
        const offset = params.popSpread * rand();
        const delay = i * step;
        let px = x + Math.cos(angle) * offset;
        let pz = z + Math.sin(angle) * offset;
        let vx = Math.cos(angle) * params.popSpeed * out;
        let vy = params.popUp * up;
        let vz = Math.sin(angle) * params.popSpeed * out;
        let from = params.popFrom;
        if (thrown) {
          // The old pop, smaller, only spreads them a little round the throw.
          const way = thrown.way + (rand() * 2 - 1) * (((params.shakeSpread ?? 0) * Math.PI) / 180);
          const scatter = params.shakeScatter ?? 1;
          px += Math.cos(thrown.way) * thrown.reach;
          pz += Math.sin(thrown.way) * thrown.reach;
          vx = Math.cos(way) * thrown.speed + vx * scatter;
          vz = Math.sin(way) * thrown.speed + vz * scatter;
          vy = (params.shakeUp ?? params.popUp) * up;
          from = params.shakeFrom ?? params.popFrom;
          if (thrown.land) {
            // It comes to rest no further than a flung sheep would roll (grab.ts rollRoom): along the
            // line from the sheep's middle to where it would stop, in 0.1 m steps, short of the first
            // spot the sheep's landing rule would move (thrown at a fence, it drops this side of it).
            const land = thrown.land;
            const reach = reachPerSpeed(Math.max(size, y), vy, size, params);
            const k = reach.most;
            const moved = (qx: number, qz: number): boolean => {
              const [lx, lz] = land(qx, qz);
              return Math.hypot(lx - qx, lz - qz) > 0.02;
            };
            const rx = px + vx * k;
            const rz = pz + vz * k;
            if (k > 0 && moved(rx, rz)) {
              const far = Math.hypot(rx - x, rz - z);
              const dx = far > 0 ? (rx - x) / far : 0;
              const dz = far > 0 ? (rz - z) / far : 0;
              let ok = 0;
              for (let d = 0.1; d <= far + 1e-6 && !moved(x + dx * d, z + dz * d); d += 0.1) ok = d;
              // (aimed for its whole roll: it stops there or short of it.) Held over somewhere it may
              // not lie: to the nearest place it may, aimed to get there before it may leave.
              const along = ok > 0 || !moved(x, z);
              const [tx, tz] = along ? [x + dx * ok, z + dz * ok] : land(x, z);
              const kk = along ? k : Math.max(1e-3, reach.least);
              vx = (tx - px) / kk;
              vz = (tz - pz) / kk;
            }
          }
        }
        const p: Live = {
          id: nextId++,
          look: rand(),
          phase: 'pop',
          age: -delay,
          x: px,
          y: Math.max(size, y),
          z: pz,
          vx,
          vy,
          vz,
          size,
          worth,
          drawn: size * from,
          press: 0,
          qx: 0,
          qy: 0,
          qz: 0,
          qw: 1,
          grounded: true,
          thrown: thrown !== null,
          freeAt: time + delay + (thrown ? (params.shakeRest ?? params.rest) : params.rest),
          pressAmp: 0,
          pressT: 0,
          phaseT: 0,
          sx: 0,
          sy: 0,
          sz: 0,
          startSize: size,
          travelled: 0,
          from,
        };
        // Each lies its own way from the start.
        turn(p, 0, 1, 0, rand() * Math.PI * 2);
        turn(p, 1, 0, 0, rand() * Math.PI * 2);
        puffs.push(p);
      }
      return (wanted - n) * worth;
    },
    shed(x, y, z, puffs, params, each = 1, fling) {
      const worth = Math.max(1, Math.floor(each));
      const all = Math.max(0, Math.floor(puffs));
      const lumps = Math.floor(all / worth);
      let missed = api.burst(x, y, z, lumps, params, worth, fling);
      if (all - lumps * worth > 0) missed += api.burst(x, y, z, all - lumps * worth, params, 1, fling);
      return missed;
    },
    launch(x, y, z, size, worth, params) {
      const n = Math.floor(worth);
      if (!(n > 0)) return;
      puffs.push({
        id: nextId++,
        look: 0,
        phase: 'fly',
        // (out already: drawn from the first frame)
        age: 1,
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        size,
        worth: n,
        drawn: size,
        press: 0,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        grounded: false,
        thrown: false,
        freeAt: time,
        // off it goes: stretched, swinging back
        pressAmp: -params.crouchDepth,
        pressT: 0,
        phaseT: 0,
        sx: x,
        sy: y,
        sz: z,
        startSize: size,
        travelled: 0,
        from: 1,
      });
    },
    step(dt, params, target, arrive) {
      if (!(dt > 0)) return;
      const start = time;
      time += dt;

      // 1. Puffs already on their way.
      const arrived: Live[] = [];
      for (const p of puffs) {
        if (p.phase !== 'pop' && advance(p, dt, params, target)) arrived.push(p);
      }

      // 2. Puffs on the grass: fall, bounce, roll to a stop.
      for (const p of puffs) {
        if (p.phase !== 'pop') continue;
        const before = p.age;
        p.age += dt;
        if (p.age <= 0) continue;
        // A puff that came out during this step only moves for what is left of it.
        const h = before < 0 ? p.age : dt;
        p.vy -= params.gravity * h;
        p.x += p.vx * h;
        p.y += p.vy * h;
        p.z += p.vz * h;
        let onGround = false;
        if (p.y <= p.size) {
          p.y = p.size;
          onGround = true;
          if (p.vy < 0) {
            const impact = -p.vy;
            if (impact > REST_SPEED) {
              p.vy = impact * params.bounce;
              p.vx *= params.grip;
              p.vz *= params.grip;
              p.pressAmp = Math.min(params.squashMax, impact * params.squash);
              p.pressT = 0;
            } else {
              p.vy = 0;
            }
          }
          if (p.vy === 0) {
            const keep = Math.exp(-ROLL_DRAG * h);
            p.vx *= keep;
            p.vz *= keep;
          }
        }
        const speed = Math.hypot(p.vx, p.vz);
        if (speed > 1e-4) {
          // Rolling: the top moves the way it goes. In the air it keeps turning the same way, slower.
          turn(p, p.vz / speed, 0, -p.vx / speed, ((speed * h) / p.size) * (onGround ? 1 : 0.6));
        }
        p.drawn = p.size * (params.popGrow > 0 ? p.from + (1 - p.from) * Math.min(1, p.age / params.popGrow) : 1);
        p.pressT += h;
        p.press = p.pressAmp * Math.exp(-params.squashDecay * p.pressT) * Math.cos(2 * Math.PI * params.squashFreq * p.pressT);
      }

      // 3. Who leaves during this step? Oldest first, each at its own moment inside the step.
      for (const p of puffs) {
        if (p.phase !== 'pop') continue;
        const at = Math.max(nextLeave, p.freeAt, start);
        if (at > time) break;
        if (at - lastLeave > params.streakReset) streak = 0;
        p.phase = 'crouch';
        p.phaseT = 0;
        p.vx = p.vy = p.vz = 0;
        streak += 1;
        lastLeave = at;
        nextLeave = at + gapAfter(at, params, p.thrown);
        if (advance(p, time - at, params, target)) arrived.push(p);
      }

      // 4. Hand over the ones that got there.
      if (arrived.length > 0) {
        arrived.sort((a, b) => a.id - b.id);
        for (const p of arrived) {
          puffs.splice(puffs.indexOf(p), 1);
          arrive(p);
        }
      }
    },
  };
  return api;
}
