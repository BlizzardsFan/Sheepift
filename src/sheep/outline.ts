// A sheep seen from above, as it is drawn: its coat, as thick as the wool on it makes it (an
// ellipse, longer in front of its middle or behind it), and its head, a disc that sticks out in
// front. How near two of them are, and which way they have to go to get off each other. Plain
// numbers; the coat's thickness and the head's place are given (src/level1/stages.ts).

/** Everything in metres for a sheep of size 1. */
export interface Outline {
  /** Shorn: half its width, how far it reaches in front of its middle and behind. */
  wide: number;
  front: number;
  back: number;
  /** How far out of it the coat is, by whole layers of wool; in front and behind that share of it. */
  coat: readonly number[];
  coatFront: number;
  coatBack: number;
  /** The middle of the head in front of its middle, by whole layers of wool, and how big round it is. */
  head: readonly number[];
  headRound: number;
}

/** One where it is now: in metres on the map. */
export interface Placed {
  x: number;
  z: number;
  sin: number;
  cos: number;
  wide: number;
  front: number;
  back: number;
  headX: number;
  headZ: number;
  headR: number;
  /** A second disc in front of the head (its muzzle, as drawn); 0 round: none. */
  muzzleX: number;
  muzzleZ: number;
  muzzleR: number;
  /** Nothing of it is further from its middle. */
  reach: number;
}

/**
 * One sheep as it is drawn now, from above, in metres from its middle: its coat (half its width,
 * how far it reaches in front and behind) and the discs of its head and muzzle, across (to the
 * +x side of a sheep that faces +z) and along. What src/sheep/drawn.ts reads off the pose.
 */
export interface Drawn {
  wide: number;
  front: number;
  back: number;
  headAcross: number;
  headAlong: number;
  headR: number;
  muzzleAcross: number;
  muzzleAlong: number;
  muzzleR: number;
}

/** This deep in each other (m), two sheep go apart by the line between their middles. */
const THROUGH = 0.35;

const at = (by: readonly number[], layers: number): number => by[Math.min(by.length - 1, Math.max(0, layers))] ?? 0;

export function placeOutline(o: Outline, x: number, z: number, heading: number, scale: number, layers: number): Placed {
  const coat = at(o.coat, layers);
  const head = at(o.head, layers) * scale;
  const headR = o.headRound * scale;
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const back = (o.back + o.coatBack * coat) * scale;
  const wide = (o.wide + coat) * scale;
  const front = (o.front + o.coatFront * coat) * scale;
  return { x, z, sin, cos, wide, front, back, headX: x + sin * head, headZ: z + cos * head, headR, muzzleX: x, muzzleZ: z, muzzleR: 0, reach: Math.max(back, wide, front, head + headR) };
}

/** A drawn one (Drawn) at (x, z), facing `heading`. */
export function placeDrawn(d: Drawn, x: number, z: number, heading: number): Placed {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  // (across is (cos, -sin), along (sin, cos))
  const headX = x + d.headAcross * cos + d.headAlong * sin;
  const headZ = z - d.headAcross * sin + d.headAlong * cos;
  const muzzleX = x + d.muzzleAcross * cos + d.muzzleAlong * sin;
  const muzzleZ = z - d.muzzleAcross * sin + d.muzzleAlong * cos;
  const reach = Math.max(d.back, d.wide, d.front, Math.hypot(d.headAcross, d.headAlong) + d.headR, Math.hypot(d.muzzleAcross, d.muzzleAlong) + d.muzzleR);
  return { x, z, sin, cos, wide: d.wide, front: d.front, back: d.back, headX, headZ, headR: d.headR, muzzleX, muzzleZ, muzzleR: d.muzzleR, reach };
}

/** How far the coat reaches from its middle towards (dx, dz). */
function coatTowards(p: Placed, dx: number, dz: number): number {
  const u = dx * p.sin + dz * p.cos;
  const v = dx * p.cos - dz * p.sin;
  const a = u >= 0 ? p.front : p.back;
  const l = Math.hypot(u, v);
  return l < 1e-9 ? p.wide : l / Math.hypot(u / a, v / p.wide);
}

/** Air between a disc and a coat (below 0: that deep in it). */
function discGap(x: number, z: number, r: number, p: Placed): number {
  const dx = x - p.x;
  const dz = z - p.z;
  return Math.hypot(dx, dz) - coatTowards(p, dx, dz) - r;
}

/** The outward normal of the coat at the side of (x, z). */
function coatNormal(x: number, z: number, p: Placed): [number, number] {
  const dx = x - p.x;
  const dz = z - p.z;
  const u = dx * p.sin + dz * p.cos;
  const v = dx * p.cos - dz * p.sin;
  const a = u >= 0 ? p.front : p.back;
  const nu = u / (a * a);
  const nv = v / (p.wide * p.wide);
  const l = Math.hypot(nu, nv);
  if (l < 1e-9) return [p.cos, -p.sin];
  return [(nu * p.sin + nv * p.cos) / l, (nu * p.cos - nv * p.sin) / l];
}

/** Air between two sheep (below 0: that deep in each other). Beyond `far` only that it is no less than what is returned. */
export function outlineGap(a: Placed, b: Placed, far = Infinity): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  const least = d - a.reach - b.reach;
  if (least > far) return least;
  let gap = Math.min(
    d - coatTowards(a, dx, dz) - coatTowards(b, -dx, -dz),
    discGap(a.headX, a.headZ, a.headR, b),
    discGap(b.headX, b.headZ, b.headR, a),
    Math.hypot(a.headX - b.headX, a.headZ - b.headZ) - a.headR - b.headR,
  );
  if (a.muzzleR > 0) {
    gap = Math.min(gap, discGap(a.muzzleX, a.muzzleZ, a.muzzleR, b), Math.hypot(a.muzzleX - b.headX, a.muzzleZ - b.headZ) - a.muzzleR - b.headR);
    if (b.muzzleR > 0) gap = Math.min(gap, Math.hypot(a.muzzleX - b.muzzleX, a.muzzleZ - b.muzzleZ) - a.muzzleR - b.muzzleR);
  }
  if (b.muzzleR > 0) gap = Math.min(gap, discGap(b.muzzleX, b.muzzleZ, b.muzzleR, a), Math.hypot(b.muzzleX - a.headX, b.muzzleZ - a.headZ) - b.muzzleR - a.headR);
  return gap;
}

/** The same with which way `a` has to go to get off `b` (a unit vector). */
export interface Contact {
  gap: number;
  x: number;
  z: number;
}

export function outlineContact(a: Placed, b: Placed): Contact {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const d = Math.hypot(dx, dz);
  const mx = d < 1e-6 ? b.cos : dx / d;
  const mz = d < 1e-6 ? -b.sin : dz / d;
  const out: Contact = { gap: d - coatTowards(a, -dx, -dz) - coatTowards(b, dx, dz), x: mx, z: mz };
  // (each disc of one in the other's coat, and the discs against each other)
  const discsA: [number, number, number][] = a.muzzleR > 0 ? [[a.headX, a.headZ, a.headR], [a.muzzleX, a.muzzleZ, a.muzzleR]] : [[a.headX, a.headZ, a.headR]];
  const discsB: [number, number, number][] = b.muzzleR > 0 ? [[b.headX, b.headZ, b.headR], [b.muzzleX, b.muzzleZ, b.muzzleR]] : [[b.headX, b.headZ, b.headR]];
  for (const [x0, z0, r] of discsA) {
    const g = discGap(x0, z0, r, b);
    if (g < out.gap) {
      const [x, z] = coatNormal(x0, z0, b);
      Object.assign(out, { gap: g, x, z });
    }
  }
  for (const [x0, z0, r] of discsB) {
    const g = discGap(x0, z0, r, a);
    if (g < out.gap) {
      const [x, z] = coatNormal(x0, z0, a);
      Object.assign(out, { gap: g, x: -x, z: -z });
    }
  }
  for (const [ax, az, ar] of discsA) {
    for (const [bx, bz, br] of discsB) {
      const hx = ax - bx;
      const hz = az - bz;
      const h = Math.hypot(hx, hz);
      if (h - ar - br < out.gap) Object.assign(out, { gap: h - ar - br, x: h < 1e-6 ? b.cos : hx / h, z: h < 1e-6 ? -b.sin : hz / h });
    }
  }
  // (Deep in each other, a head may be through to the other side: then apart by their middles.)
  const k = Math.min(1, Math.max(0, -out.gap / THROUGH));
  if (k > 0) {
    const x = out.x * (1 - k) + mx * k;
    const z = out.z * (1 - k) + mz * k;
    const l = Math.hypot(x, z);
    if (l > 1e-6) {
      out.x = x / l;
      out.z = z / l;
    }
  }
  return out;
}
