// A truck's body as things land in its back: pressed down and springing back, as the first level's
// stand is when a sheep is set on it (src/stations/stand-view.ts: a spring kicked downwards, so it
// goes down smoothly from where it is and never jumps). Things landing one after another do not press
// it down further and further: each kick only makes the bottom of the coming swing the depth one
// press from rest reaches, and the drawn press never goes past that depth.
//
// Plain numbers, no three.js (tests/level3-load-press.test.ts).

export interface LoadPress {
  /** How far down now, as a share of the height (0 at rest, negative pressed down). */
  x: number;
  /** How fast it is moving (shares a second). */
  v: number;
}

export interface LoadPressTune {
  /** How deep one press from rest goes (a share of the height). */
  depth: number;
  /** Swings a second. */
  freq: number;
  /** How quickly it dies away (per second). */
  decay: number;
}

const springOf = (t: LoadPressTune): { w: number; z: number } => {
  const w = 2 * Math.PI * Math.max(0.05, t.freq);
  return { w, z: Math.min(0.95, Math.max(0, t.decay) / w) };
};

/** The speed a press from rest is kicked with to go down exactly `depth`. */
export function kickOf(t: LoadPressTune): number {
  const { w, z } = springOf(t);
  const r = Math.sqrt(1 - z * z);
  const phase = Math.atan2(r, z);
  return w * Math.max(0, t.depth) * Math.exp((z * phase) / r);
}

/** The lowest it will go from (x, v), with nothing more landing (the next swing's bottom, or now). */
export function lowestFrom(x: number, v: number, t: LoadPressTune): number {
  const { w, z } = springOf(t);
  const wd = w * Math.sqrt(1 - z * z);
  const a = x;
  const b = (v + z * w * x) / wd;
  let low = x;
  // (over one whole swing, in small steps: the bottom is in it)
  const span = (2 * Math.PI) / wd;
  for (let i = 1; i <= 96; i++) {
    const tt = (span * i) / 96;
    low = Math.min(low, Math.exp(-z * w * tt) * (a * Math.cos(wd * tt) + b * Math.sin(wd * tt)));
  }
  return low;
}

/**
 * A thing landed: kick the spring downwards just so far that the bottom of its swing is the depth
 * one press from rest goes to; if it is already going that deep, leave it be.
 */
export function hitLoad(p: LoadPress, t: LoadPressTune): void {
  const depth = Math.max(0, t.depth);
  if (depth <= 0 || lowestFrom(p.x, p.v, t) <= -depth) return;
  // (the deeper the kick, the deeper the swing: halve the way to the speed that reaches it)
  let hi = Math.min(p.v, 0);
  let lo = Math.min(hi, -3 * kickOf(t));
  while (lowestFrom(p.x, lo, t) > -depth) lo *= 2;
  for (let i = 0; i < 24; i++) {
    const mid = (hi + lo) / 2;
    if (lowestFrom(p.x, mid, t) > -depth) hi = mid;
    else lo = mid;
  }
  p.v = hi;
}

/** Move on `dt` seconds. */
export function stepLoad(p: LoadPress, t: LoadPressTune, dt: number): void {
  if (p.x === 0 && p.v === 0) return;
  const { w, z } = springOf(t);
  // (in small steps, so a slow frame does not blow it up)
  let left = Math.max(0, dt);
  while (left > 1e-9) {
    const h = Math.min(1 / 240, left);
    p.v += (-w * w * p.x - 2 * z * w * p.v) * h;
    p.x += p.v * h;
    left -= h;
  }
  if (Math.abs(p.x) < 1e-5 && Math.abs(p.v) < 1e-4) {
    p.x = 0;
    p.v = 0;
  }
}

/** How far down it is drawn: never past `depth`. */
export function drawnLoad(p: LoadPress, t: LoadPressTune): number {
  return Math.max(-Math.max(0, t.depth), p.x);
}

/** How hard trucks sit down (?variant=l3load=soft|strong). */
export type LoadLook = 'soft' | 'strong';

/** What ?variant=l3load=soft|strong asks for, or null. */
export function loadVariant(search: string): LoadLook | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'l3load' && (setting === 'soft' || setting === 'strong')) return setting;
    }
  }
  return null;
}

/**
 * How deep a thing landing presses its truck, as a share of a light press: a big block of wool or a
 * big can (from an upgrade) presses `strong` times as hard, a plain one lightly; ?variant=l3load=
 * soft|strong (`look`) makes every one so.
 */
export function pressFor(look: LoadLook | null, big: boolean, strong: number): number {
  const hard = Math.max(1, strong);
  if (look === 'soft') return 1;
  if (look === 'strong') return hard;
  return big ? hard : 1;
}

/** How far the body over the wheels goes at the bottom of one press: down (m), shorter and wider across (shares). */
export interface BodyPress {
  drop: number;
  flat: number;
  widen: number;
}

/** A part of the body in the truck's own frame (y up from the ground, z across), as it rests. */
export interface PartPose {
  y: number;
  z: number;
  sy: number;
  sz: number;
}

/**
 * A part of the body (not a wheel) with the truck pressed `p` (1: the bottom of one press; below 0:
 * past its rest, upwards): lower by `drop`, its height from the ground `flat` shorter, `widen` wider
 * across. Never longer: along the truck nothing changes.
 */
export function pressPart(rest: PartPose, p: number, b: BodyPress, out: PartPose = { y: 0, z: 0, sy: 1, sz: 1 }): PartPose {
  const tall = 1 - b.flat * p;
  const wide = 1 + b.widen * p;
  out.y = rest.y * tall - b.drop * p;
  out.sy = rest.sy * tall;
  out.z = rest.z * wide;
  out.sz = rest.sz * wide;
  return out;
}

/** How long a truck sent off stands after the last thing lands in it (?variant=l3leave=rest|settle|none). */
export type LeaveLook = 'rest' | 'settle' | 'none';

/** What ?variant=l3leave=rest|settle|none asks for; rest when it says nothing. */
export function leaveVariant(search: string): LeaveLook {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'l3leave' && (setting === 'rest' || setting === 'settle' || setting === 'none')) return setting;
    }
  }
  return 'rest';
}

/**
 * May a truck the rules have sent off drive away now: nothing it took is still on its way to it,
 * and `wait` s have gone by since the last thing landed in it (`sinceLast`: Infinity when none has),
 * so it sits down for that one too and comes back up first.
 */
export function mayDriveOff(pending: number, sinceLast: number, wait: number): boolean {
  return pending === 0 && sinceLast >= wait - 1e-9;
}
