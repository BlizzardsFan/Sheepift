// Things made of the same bumpy balls as the trees, the sheep and the clouds (./puff.ts), but every
// ball put where its maker wants it and in a paint of its own: a house, a cake, a cushion. Balls of
// one mass melt into each other as a crown's do; where two masses touch there is a clean line and
// a little shade.
//
// buildLumps() is plain numbers (no three.js), so it can be unit tested; lumpGeometry() wraps the
// result. One thing is one geometry: the paint is a number per vertex (./lump-material.ts).
import { BufferAttribute, BufferGeometry } from 'three';
import { mulberry32 } from '../world/layout';
import { clumpBump, puffBall } from './puff';

export type Vec3 = [number, number, number];

/** One ball (an ellipsoid). */
export interface Lump {
  /** Its middle and its half sizes. */
  at: Vec3;
  r: Vec3;
  /** Which paint (an index: ./lump-material.ts). */
  paint: number;
  /** Turned about x, then y, then z (radians). Not turned if missing. */
  turn?: Vec3;
  /** An arch (a door): its lower half goes down this far instead of r[1], with straight sides. */
  down?: number;
  /** Strength of its bumps (0 = a smooth ball), how finely it is cut (puffBall; by its size if missing), and the seed of its bumps. */
  bump?: number;
  detail?: number;
  seed?: number;
}

/** How a mass of balls is rounded and shaded. Strengths are in ramp units, as in ./toon.ts. */
export interface MassLook {
  /** How much of the whole mass's normal is mixed into each ball's own. */
  blend: number;
  /** Two balls are rounded into each other, and darkened where they meet, over this far (share of the smaller one's diameter, at most that of a ball of `cap`). */
  fillet: number;
  creaseWidth: number;
  crease: number;
  /** Darker low down: below underFrom .. underTo (-1 = the mass's bottom, 1 = its top). */
  under: number;
  underFrom: number;
  underTo: number;
  /** Darker where it touches another mass, over `contactWidth` (in the thing's own units). */
  contact: number;
  contactWidth: number;
  /** A flat face (a door): all its normals are pulled this way, this much (0 .. 1). */
  face?: Vec3;
  flat?: number;
}

export interface Mass {
  lumps: readonly Lump[];
  look: MassLook;
  /** Balls that shape and shade this mass but are not drawn (a hidden core). */
  ghosts?: readonly Lump[];
  /** The bottom and top that `under` goes by (the mass's own if missing). */
  from?: number;
  to?: number;
  /** Takes no shade from these masses (a thing that lies on top of them without pressing in). */
  clear?: readonly number[];
}

export const MASS_LOOK: MassLook = {
  blend: 0.3,
  fillet: 0.6,
  creaseWidth: 0.45,
  crease: 0.5,
  under: 0.5,
  underFrom: -0.5,
  underTo: 0.5,
  contact: 0.4,
  contactWidth: 0.09,
};

export interface LumpData {
  positions: Float32Array;
  normals: Float32Array;
  /** One per vertex: how far down the ramp it is pushed, whatever the sun does. */
  shades: Float32Array;
  /** One per vertex: its paint. */
  paints: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
}

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The matrix of a turn about x, then y, then z, by rows. */
function turnOf(t: Vec3 | undefined): number[] | null {
  if (!t || (t[0] === 0 && t[1] === 0 && t[2] === 0)) return null;
  const [ca, sa] = [Math.cos(t[0]), Math.sin(t[0])];
  const [cb, sb] = [Math.cos(t[1]), Math.sin(t[1])];
  const [cc, sc] = [Math.cos(t[2]), Math.sin(t[2])];
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca];
}

/** How finely a ball is cut: the big ones three times, the little ones once. */
const detailOf = (lump: Lump): number => {
  const big = Math.max(lump.r[0], lump.r[1], lump.r[2]);
  return lump.detail ?? (big > 0.3 ? 3 : big > 0.035 ? 2 : 1);
};

interface Ready {
  lump: Lump;
  mean: number;
  /** It is within this far of its middle, bumps and all. */
  most: number;
  m: number[] | null;
  ph: Vec3;
}

function ready(lump: Lump): Ready {
  const rand = mulberry32(((lump.seed ?? 0) * 7919 + 13) >>> 0);
  return { lump, mean: (lump.r[0] + lump.r[1] + lump.r[2]) / 3, most: Math.max(lump.r[0], lump.r[1], lump.r[2], lump.down ?? 0) * (1 + 0.4 * (lump.bump ?? 0.5)), m: turnOf(lump.turn), ph: [rand() * 10, rand() * 10, rand() * 10] };
}

/** At least this far apart are the surfaces of two balls (below 0: they may touch). */
const apart = (a: Ready, b: Ready): number => Math.hypot(a.lump.at[0] - b.lump.at[0], a.lump.at[1] - b.lump.at[1], a.lump.at[2] - b.lump.at[2]) - a.most - b.most;

/** How far outside the plain ball a point is, about (negative = inside). */
function outside(b: Ready, x: number, y: number, z: number): number {
  let dx = x - b.lump.at[0];
  let dy = y - b.lump.at[1];
  let dz = z - b.lump.at[2];
  const m = b.m;
  if (m) [dx, dy, dz] = [m[0] * dx + m[3] * dy + m[6] * dz, m[1] * dx + m[4] * dy + m[7] * dz, m[2] * dx + m[5] * dy + m[8] * dz];
  const r = b.lump.r;
  const q = Math.hypot(dx / r[0], dy / r[1], dz / r[2]);
  // (over the slope there, so a flat ball's distance above its flat side is right too)
  const g = Math.hypot(dx / (r[0] * r[0]), dy / (r[1] * r[1]), dz / (r[2] * r[2]));
  return g > 1e-9 ? (q * (q - 1)) / g : -Math.min(r[0], r[1], r[2]);
}

/** The way out of the plain ball at a point. */
function wayOut(b: Ready, x: number, y: number, z: number): Vec3 {
  let dx = x - b.lump.at[0];
  let dy = y - b.lump.at[1];
  let dz = z - b.lump.at[2];
  const m = b.m;
  if (m) [dx, dy, dz] = [m[0] * dx + m[3] * dy + m[6] * dz, m[1] * dx + m[4] * dy + m[7] * dz, m[2] * dx + m[5] * dy + m[8] * dz];
  const r = b.lump.r;
  let n: Vec3 = [dx / (r[0] * r[0]), dy / (r[1] * r[1]), dz / (r[2] * r[2])];
  if (m) n = [m[0] * n[0] + m[1] * n[1] + m[2] * n[2], m[3] * n[0] + m[4] * n[1] + m[5] * n[2], m[6] * n[0] + m[7] * n[1] + m[8] * n[2]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** The masses as one mesh. Same masses, same mesh, bit for bit. */
export function buildLumps(masses: readonly Mass[]): LumpData {
  let vertexCount = 0;
  let faceCount = 0;
  for (const mass of masses) {
    for (const lump of mass.lumps) {
      const ball = puffBall(detailOf(lump));
      vertexCount += ball.v.length;
      faceCount += ball.f.length;
    }
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const shades = new Float32Array(vertexCount);
  const paints = new Float32Array(vertexCount);
  const indices = new Uint32Array(faceCount * 3);
  const sets = masses.map((mass) => ({ own: mass.lumps.map(ready), ghosts: (mass.ghosts ?? []).map(ready) }));

  let base = 0;
  let face = 0;
  masses.forEach((mass, mi) => {
    const { look } = mass;
    const own = [...sets[mi].own, ...sets[mi].ghosts];
    const others = sets.flatMap((s, i) => (i === mi || mass.clear?.includes(i) ? [] : s.own));
    // The mass's box: for `under` and for its own normal.
    const lo: Vec3 = [Infinity, Infinity, Infinity];
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const b of own) {
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], b.lump.at[a] - b.lump.r[a]);
        hi[a] = Math.max(hi[a], b.lump.at[a] + b.lump.r[a]);
      }
    }
    const mid: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const half: Vec3 = [Math.max(1e-6, (hi[0] - lo[0]) / 2), Math.max(1e-6, (hi[1] - lo[1]) / 2), Math.max(1e-6, (hi[2] - lo[2]) / 2)];
    const from = mass.from ?? lo[1];
    const to = Math.max(from + 1e-6, mass.to ?? hi[1]);

    for (const b of sets[mi].own) {
      const { lump, mean, m, ph } = b;
      const ball = puffBall(detailOf(lump));
      // (only those that can reach it)
      const beside = own.filter((o) => o !== b && apart(b, o) < Math.max(look.fillet, look.creaseWidth) * 2 * Math.min(mean, o.mean));
      const against = look.contact > 0 ? others.filter((o) => apart(b, o) < look.contactWidth) : [];
      const bump = lump.bump ?? 0.5;
      ball.v.forEach((p, vi) => {
        const d = clumpBump(p, ph, bump);
        let [px, py, pz] = [p[0], p[1], p[2]];
        if (lump.down !== undefined && py < 0) {
          // (from a circle to nearly a square in x and y)
          const l = Math.hypot(px, py);
          const s = l / (Math.abs(px) ** 6 + Math.abs(py) ** 6) ** (1 / 6);
          if (Number.isFinite(s)) [px, py] = [px * s, py * s];
          py *= lump.down / lump.r[1];
        }
        // (and its front flat, its rim steep)
        if (lump.down !== undefined) pz = Math.sign(pz) * Math.abs(pz) ** 0.45;
        let [ox, oy, oz] = [px * lump.r[0] * d, py * lump.r[1] * d, pz * lump.r[2] * d];
        if (m) [ox, oy, oz] = [m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz];
        let x = lump.at[0] + ox;
        let y = lump.at[1] + oy;
        let z = lump.at[2] + oz;
        let pull = 0;
        let near: Ready | null = null;
        let reach = 0;
        let crease = 0;
        for (const o of beside) {
          const gap = Math.max(0, outside(o, x, y, z));
          const pair = 2 * Math.min(mean, o.mean);
          const k = look.fillet * pair;
          const h = k > 0 ? 1 - gap / k : 0;
          if (h > pull) {
            pull = h;
            near = o;
            reach = k;
          }
          crease = Math.max(crease, 1 - smoothstep(0, Math.max(1e-6, look.creaseWidth * pair), gap));
        }
        let touch = 0;
        for (const o of against) touch = Math.max(touch, 1 - smoothstep(0, Math.max(1e-6, look.contactWidth), Math.max(0, outside(o, x, y, z))));

        let n = wayOut(b, x, y, z);
        if (near) {
          // The smooth minimum of two balls, as in buildPuff(): lifted by k / 4 * h^2, the normal
          // turned h / 2 of the way to the other ball's.
          const lift = 0.25 * reach * pull * pull;
          x += n[0] * lift;
          y += n[1] * lift;
          z += n[2] * lift;
          const o = wayOut(near, x, y, z);
          n = [n[0] + (o[0] - n[0]) * pull * 0.5, n[1] + (o[1] - n[1]) * pull * 0.5, n[2] + (o[2] - n[2]) * pull * 0.5];
        }
        if (look.blend > 0) {
          let w: Vec3 = [(x - mid[0]) / (half[0] * half[0]), (y - mid[1]) / (half[1] * half[1]), (z - mid[2]) / (half[2] * half[2])];
          const l = Math.hypot(w[0], w[1], w[2]) || 1;
          w = [w[0] / l, w[1] / l, w[2] / l];
          const nl = Math.hypot(n[0], n[1], n[2]) || 1;
          n = [0, 1, 2].map((a) => n[a] / nl + (w[a] - n[a] / nl) * look.blend) as Vec3;
        }
        if (look.face && look.flat) {
          const l = Math.hypot(n[0], n[1], n[2]) || 1;
          n = [0, 1, 2].map((a) => n[a] / l + (look.face![a] - n[a] / l) * look.flat!) as Vec3;
        }
        const nl = Math.hypot(n[0], n[1], n[2]) || 1;
        const high = ((y - from) / (to - from)) * 2 - 1;
        const at = (base + vi) * 3;
        positions[at] = x;
        positions[at + 1] = y;
        positions[at + 2] = z;
        normals[at] = n[0] / nl;
        normals[at + 1] = n[1] / nl;
        normals[at + 2] = n[2] / nl;
        shades[base + vi] = crease * look.crease + (1 - smoothstep(look.underFrom, Math.max(look.underFrom + 1e-3, look.underTo), high)) * look.under + touch * look.contact;
        paints[base + vi] = lump.paint;
      });
      for (const tri of ball.f) {
        indices[face++] = base + tri[0];
        indices[face++] = base + tri[1];
        indices[face++] = base + tri[2];
      }
      base += ball.v.length;
    }
  });
  return { positions, normals, shades, paints, indices, vertexCount };
}

/** Attributes: position, normal, puffCrease (the whole of the shade that is not the sun's: give the material crease 1), lumpPaint. */
export function lumpGeometry(masses: readonly Mass[]): BufferGeometry {
  const data = buildLumps(masses);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('puffCrease', new BufferAttribute(data.shades, 1));
  geometry.setAttribute('lumpPaint', new BufferAttribute(data.paints, 1));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

// ----- laying balls out

export interface RingSpec {
  n: number;
  /** Half width and half depth of the ring, its height, and a ball's half sizes. */
  rx: number;
  rz: number;
  y: number;
  r: Vec3;
  paint: number;
  seed: number;
  /** How uneven the balls are (share of their size and of the step round). */
  vary?: number;
  /** Where the first one is (radians; 0 = towards +z, the camera) and how far round the ring goes (whole if missing). */
  from?: number;
  arc?: number;
  /** Middle of the ring. */
  x?: number;
  z?: number;
  bump?: number;
  detail?: number;
}

/** Balls in a ring. */
export function ring(s: RingSpec): Lump[] {
  const rand = mulberry32((s.seed * 613 + 7) >>> 0);
  const vary = s.vary ?? 0.12;
  const whole = s.arc === undefined;
  const arc = s.arc ?? Math.PI * 2;
  const out: Lump[] = [];
  for (let i = 0; i < s.n; i++) {
    const u = whole ? i / s.n : s.n > 1 ? i / (s.n - 1) : 0.5;
    const a = (s.from ?? 0) + arc * u + (rand() - 0.5) * vary * (arc / s.n) * (whole ? 1 : 0.6);
    const k = 1 + vary * (rand() * 2 - 1);
    out.push({
      at: [(s.x ?? 0) + Math.sin(a) * s.rx, s.y + s.r[1] * vary * 0.5 * (rand() * 2 - 1), (s.z ?? 0) + Math.cos(a) * s.rz],
      r: [s.r[0] * k, s.r[1] * k, s.r[2] * k],
      paint: s.paint,
      bump: s.bump,
      detail: s.detail,
      seed: s.seed * 31 + i,
    });
  }
  return out;
}

export interface ScatterSpec {
  n: number;
  /** A ball's size, from .. to; it is sunk this much of it into the core. */
  min: number;
  max: number;
  sink: number;
  /** Wider and lower than round by this. */
  scale?: Vec3;
  paint: number;
  seed: number;
  /** Only where the way out of the core has y at least this. */
  above?: number;
  /** Where a ball may not be. */
  avoid?: (at: Vec3) => boolean;
  bump?: number;
  detail?: number;
}

/** Balls all over a core, each where there is most room. */
export function scatter(core: { at: Vec3; r: Vec3 }, s: ScatterSpec): Lump[] {
  const rand = mulberry32((s.seed * 977 + 3) >>> 0);
  const out: Lump[] = [];
  const dirs: Vec3[] = [];
  const scale = s.scale ?? [1, 1, 1];
  for (let i = 0; i < s.n; i++) {
    const size = s.min + (s.max - s.min) * rand();
    let best: Vec3 | null = null;
    let far = -1;
    for (let t = 0; t < 24; t++) {
      const up = Math.max(-1, s.above ?? -1) + (1 - Math.max(-1, s.above ?? -1)) * rand();
      const a = rand() * Math.PI * 2;
      const flat = Math.sqrt(Math.max(0, 1 - up * up));
      const dir: Vec3 = [Math.cos(a) * flat, up, Math.sin(a) * flat];
      const at: Vec3 = [core.at[0] + dir[0] * core.r[0], core.at[1] + dir[1] * core.r[1], core.at[2] + dir[2] * core.r[2]];
      if (s.avoid?.(at)) continue;
      let gap = Infinity;
      for (const d of dirs) gap = Math.min(gap, Math.hypot(dir[0] - d[0], dir[1] - d[1], dir[2] - d[2]));
      if (gap > far) {
        far = gap;
        best = dir;
      }
    }
    if (!best) continue;
    dirs.push(best);
    const n = wayOut(ready({ at: core.at, r: core.r, paint: 0 }), core.at[0] + best[0] * core.r[0], core.at[1] + best[1] * core.r[1], core.at[2] + best[2] * core.r[2]);
    const in1 = s.sink * size;
    out.push({
      at: [core.at[0] + best[0] * core.r[0] - n[0] * in1, core.at[1] + best[1] * core.r[1] - n[1] * in1, core.at[2] + best[2] * core.r[2] - n[2] * in1],
      r: [size * scale[0], size * scale[1], size * scale[2]],
      paint: s.paint,
      bump: s.bump,
      detail: s.detail,
      seed: s.seed * 17 + i,
    });
  }
  return out;
}
