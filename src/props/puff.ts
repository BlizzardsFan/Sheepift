// A "puff": a handful of bumpy balls that overlap into one lump. Trees, the sheep's body and the
// clouds are all made of these; src/props/toon.ts shades them.
//
// buildPuff() is plain numbers (no three.js), so it can be unit tested; puffGeometry() wraps the
// result in a BufferGeometry. The middle of the lump is the origin of the geometry.
import { BufferAttribute, BufferGeometry } from 'three';
import { mulberry32 } from '../world/layout';

export interface PuffSpec {
  /** Same seed, same lump. */
  seed: number;
  /** Number of clumps, the middle one included. */
  count: number;
  /** Half size of the finished lump along x, y, z, metres (before the bumps, which average out). */
  size: readonly [number, number, number];
  /** Radius of the middle clump, as a share of `size`. 0 = no middle clump. */
  core: number;
  /**
   * A few big clumps give the lump its outline: how many, and their radius as a share of the
   * mean of `size` (each one varies by 15 % either way). They sit out at the rim, well apart.
   * 0 big clumps = an even ball with small bumps all over (a sheep).
   */
  bigCount: number;
  bigSize: number;
  /**
   * All remaining clumps are small ones that sit on the surface made by the middle clump and
   * the big ones, and in the valleys between those. Their radius, from .. to, as a share of
   * the mean of `size`.
   */
  lobeMin: number;
  lobeMax: number;
  /** How deep a small clump is sunk into the surface it sits on, in its own radii: 0 = a ball laid on top, 1 = half a ball. */
  sink: number;
  /**
   * How often a small clump is put right beside the one before it, carrying on in the same
   * direction (0 .. 1). Such runs melt into a ridge; 0 = every small clump finds its own free spot.
   */
  chain: number;
  /** Every clump but the middle one is stretched by this along x, y, z. */
  lobeScale: readonly [number, number, number];
  /** Strength of the cauliflower bumps: 1 = the three terms at full strength (0.20 / 0.14 / 0.09). */
  bump: number;
  /** How often each icosahedron is subdivided: 2 = 162 vertices a clump, 3 = 642. */
  detail: number;
  /**
   * Rounds off the valley where two clumps meet, over this distance (a share of the smaller
   * clump's diameter, and of no more than the diameter of the largest small clump): the surface is lifted there by up to a quarter of it, and the normals
   * of the two clumps are blended. 0 = clumps cut into each other with a sharp valley, a bag
   * of balls.
   */
  fillet: number;
  /** How far from such a valley the `crease` value reaches, as the same kind of share. */
  creaseWidth: number;
}

export interface PuffData {
  /** xyz per vertex, metres, around the origin. */
  positions: Float32Array;
  /**
   * xyz per vertex, unit length: the direction on the plain ball of its clump, not the bumpy
   * surface's normal. Near a valley (within `fillet`) it leans towards the neighbouring clump's.
   */
  normals: Float32Array;
  /** xyz per vertex: the centre of the clump the vertex belongs to. */
  centers: Float32Array;
  /** One per vertex: 0 = out in the open, 1 = down in the valley between two clumps (or inside another clump). */
  creases: Float32Array;
  /**
   * xyz per vertex: the position divided by `size`, so the middle of the lump is 0 and its rim
   * about 1 whatever the lump's size. Shading uses it for "how deep inside" and "how low".
   */
  units: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  /** One per clump, in the order they were made (middle, big ones, small ones): its mean radius, metres. */
  clumpRadii: Float32Array;
}

interface Icosphere {
  /** Unit vectors. */
  v: number[][];
  f: number[][];
}

const icospheres: Icosphere[] = [];

// The icosahedron table and its subdivision are adapted from hoshi-no-tani (MIT, see THIRD-PARTY-NOTICES.md).
/** Icosahedron subdivided `detail` times, vertices shared. 12, 42, 162, 642, 2562 vertices. */
function icosphere(detail: number): Icosphere {
  if (icospheres.length === 0) {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
      [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map((p) => {
      const l = Math.hypot(p[0], p[1], p[2]);
      return [p[0] / l, p[1] / l, p[2] / l];
    });
    const f = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4],
      [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8],
      [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    icospheres.push({ v, f });
  }
  while (icospheres.length <= detail) {
    const prev = icospheres[icospheres.length - 1];
    const v = prev.v.map((p) => p.slice());
    const cache = new Map<number, number>();
    const mid = (a: number, b: number): number => {
      const key = a < b ? a * 65536 + b : b * 65536 + a;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const p = [(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2];
      const l = Math.hypot(p[0], p[1], p[2]);
      v.push([p[0] / l, p[1] / l, p[2] / l]);
      cache.set(key, v.length - 1);
      return v.length - 1;
    };
    const f: number[][] = [];
    for (const tri of prev.f) {
      const a = mid(tri[0], tri[1]);
      const b = mid(tri[1], tri[2]);
      const c = mid(tri[2], tri[0]);
      f.push([tri[0], a, c], [tri[1], b, a], [tri[2], c, b], [a, b, c]);
    }
    icospheres.push({ v, f });
  }
  return icospheres[detail];
}

/** Upper limit for PuffSpec.detail: 4 is 2562 vertices a clump. */
export const PUFF_MAX_DETAIL = 4;

/** Vertices of one clump at this detail. */
export function puffClumpVertices(detail: number): number {
  return 10 * 4 ** detail + 2;
}

// 2D gradient noise with a permutation table, about -1 .. 1, adapted from hoshi-no-tani's noise2
// (MIT, see THIRD-PARTY-NOTICES.md).
const PERM = new Uint8Array(512);
const GRAD_X = new Float32Array(256);
const GRAD_Y = new Float32Array(256);
{
  const r = mulberry32(20240715);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) {
    const a = r() * Math.PI * 2;
    GRAD_X[i] = Math.cos(a);
    GRAD_Y[i] = Math.sin(a);
  }
}

function noise2(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const X = xi & 255;
  const Y = yi & 255;
  const a = PERM[X + PERM[Y]];
  const b = PERM[X + 1 + PERM[Y]];
  const c = PERM[X + PERM[Y + 1]];
  const d = PERM[X + 1 + PERM[Y + 1]];
  const n00 = GRAD_X[a] * xf + GRAD_Y[a] * yf;
  const n10 = GRAD_X[b] * (xf - 1) + GRAD_Y[b] * yf;
  const n01 = GRAD_X[c] * xf + GRAD_Y[c] * (yf - 1);
  const n11 = GRAD_X[d] * (xf - 1) + GRAD_Y[d] * (yf - 1);
  const top = n00 + (n10 - n00) * u;
  const bottom = n01 + (n11 - n01) * u;
  return (top + (bottom - top) * v) * 1.4;
}

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

interface Clump {
  /** Centre, metres. */
  c: [number, number, number];
  /** Radius along x, y, z. */
  r: [number, number, number];
  /** Mean radius, for distances. */
  mean: number;
  /** Phases of the bumps. */
  ph: [number, number, number];
}

type Vec3 = [number, number, number];

/** How many random directions are tried for a big clump / a small clump; the one with the most room wins. */
const BIG_TRIES = 12;
const SMALL_TRIES = 4;
/** A big clump's radius varies by this share either way. */
const BIG_VARY = 0.15;
/** In a run of small clumps, the next one sits this many (sum of the two radii) further on. */
const CHAIN_STEP = 0.8;

/**
 * Lay the clumps out. All of this happens in "unit" space, where the lump is a ball of radius
 * 1 (positions are divided by `size`): the middle clump, then the big ones out at the rim,
 * then the small ones on the surface the others make.
 */
function placeClumps(spec: PuffSpec): Clump[] {
  const rand = mulberry32(spec.seed);
  const [sx, sy, sz] = spec.size;
  const mean = (sx + sy + sz) / 3;
  const count = Math.max(1, Math.round(spec.count));
  const clumps: Clump[] = [];
  /** Centre and radii of every clump so far, in unit space. */
  const units: { u: Vec3; r: Vec3 }[] = [];
  const phases = (): Vec3 => [rand() * 10, rand() * 10, rand() * 10];
  const direction = (): Vec3 => {
    const up = rand() * 2 - 1;
    const around = rand() * Math.PI * 2;
    const flat = Math.sqrt(Math.max(0, 1 - up * up));
    return [Math.cos(around) * flat, up, Math.sin(around) * flat];
  };
  /** A clump of radius `rr` (share of the mean size) centred `dist` along `dir`, in unit space. */
  const add = (dir: Vec3, dist: number, rr: number, scale: readonly [number, number, number]): void => {
    const m = mean * rr;
    const r: Vec3 = [m * scale[0], m * scale[1], m * scale[2]];
    const u: Vec3 = [dir[0] * dist, dir[1] * dist, dir[2] * dist];
    units.push({ u, r: [r[0] / sx, r[1] / sy, r[2] / sz] });
    clumps.push({ c: [u[0] * sx, u[1] * sy, u[2] * sz], r, mean: m, ph: phases() });
  };
  /** How far out the surface of the clumps so far is along `dir` from the middle, in unit space; 0 if nothing is there. */
  const surface = (dir: Vec3): number => {
    let far = 0;
    for (const { u, r } of units) {
      // Ray from the origin against an ellipsoid: scale space so that it is a unit ball.
      const dx = dir[0] / r[0];
      const dy = dir[1] / r[1];
      const dz = dir[2] / r[2];
      const ox = -u[0] / r[0];
      const oy = -u[1] / r[1];
      const oz = -u[2] / r[2];
      const a = dx * dx + dy * dy + dz * dz;
      const b = ox * dx + oy * dy + oz * dz;
      const disc = b * b - a * (ox * ox + oy * oy + oz * oz - 1);
      if (disc < 0) continue;
      far = Math.max(far, (-b + Math.sqrt(disc)) / a);
    }
    return far;
  };
  /** Of a few random directions, the one furthest from the directions in `taken`. */
  const freeDirection = (taken: Vec3[], tries: number): Vec3 => {
    let best = direction();
    let bestGap = -Infinity;
    for (let k = 0; k < tries; k++) {
      const dir = k === 0 ? best : direction();
      let gap = Infinity;
      for (const t of taken) gap = Math.min(gap, Math.hypot(dir[0] - t[0], dir[1] - t[1], dir[2] - t[2]));
      if (gap > bestGap) {
        bestGap = gap;
        best = dir;
      }
    }
    return best;
  };

  let left = count;
  if (spec.core > 0) {
    add([0, 1, 0], 0, spec.core, [sx / mean, sy / mean, sz / mean]);
    left -= 1;
  }

  const bigDirs: Vec3[] = [];
  const big = Math.min(left, Math.max(0, Math.round(spec.bigCount)));
  for (let i = 0; i < big; i++) {
    const rr = spec.bigSize * (1 - BIG_VARY + 2 * BIG_VARY * rand());
    const dir = freeDirection(bigDirs, BIG_TRIES);
    bigDirs.push(dir);
    // Out at the rim: its far side touches the outline of the lump.
    add(dir, Math.max(0, 1 - rr), rr, spec.lobeScale);
  }
  left -= big;

  const smallDirs: Vec3[] = [];
  let last: { dir: Vec3; rr: number; out: number } | null = null;
  let heading: Vec3 = [1, 0, 0];
  for (let i = 0; i < left; i++) {
    const rr = spec.lobeMin + (spec.lobeMax - spec.lobeMin) * rand();
    let dir: Vec3;
    const chained = last !== null && rand() < spec.chain;
    if (chained && last !== null) {
      // Carry on from the last one along `heading`, by an arc of about the two radii.
      const step = (CHAIN_STEP * (last.rr + rr)) / Math.max(last.out, 0.3);
      dir = [last.dir[0] + heading[0] * step, last.dir[1] + heading[1] * step, last.dir[2] + heading[2] * step];
    } else {
      dir = freeDirection(smallDirs, SMALL_TRIES);
      heading = direction();
    }
    const dl = Math.hypot(dir[0], dir[1], dir[2]);
    dir = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
    // Keep the heading at right angles to the new direction, so a run follows the surface.
    const along = heading[0] * dir[0] + heading[1] * dir[1] + heading[2] * dir[2];
    heading = [heading[0] - dir[0] * along, heading[1] - dir[1] * along, heading[2] - dir[2] * along];
    const hl = Math.hypot(heading[0], heading[1], heading[2]);
    heading = hl > 1e-6 ? [heading[0] / hl, heading[1] / hl, heading[2] / hl] : direction();

    const skin = surface(dir);
    // On the skin of what is there, sunk in a little. With nothing there yet, out at the rim.
    const out = skin > 0 ? Math.max(0, skin - spec.sink * rr) : Math.max(0, 1 - rr);
    smallDirs.push(dir);
    last = { dir, rr, out };
    add(dir, out, rr, spec.lobeScale);
  }
  return clumps;
}

/** The lump as plain arrays. Same spec, same result, bit for bit. */
export function buildPuff(spec: PuffSpec): PuffData {
  const detail = Math.min(PUFF_MAX_DETAIL, Math.max(0, Math.round(spec.detail)));
  const ico = icosphere(detail);
  const clumps = placeClumps(spec);
  const perClump = ico.v.length;
  const vertexCount = perClump * clumps.length;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const centers = new Float32Array(vertexCount * 3);
  const creases = new Float32Array(vertexCount);
  const units = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(ico.f.length * 3 * clumps.length);

  const clumpRadii = Float32Array.from(clumps, (clump) => clump.mean);
  const filletShare = Math.max(0, spec.fillet);
  const creaseShare = Math.max(1e-6, spec.creaseWidth);
  // Two big clumps are rounded into each other no further than two of the largest small ones would be.
  const pairCap = Math.max(spec.lobeMin, spec.lobeMax) * ((spec.size[0] + spec.size[1] + spec.size[2]) / 3);

  clumps.forEach((clump, ci) => {
    const { c, r, ph } = clump;
    const base = ci * perClump;
    ico.v.forEach((p, vi) => {
      // Scalloped displacement: cauliflower lobes, not a smooth ball. The three bump terms are
      // adapted from hoshi-no-tani (MIT, see THIRD-PARTY-NOTICES.md).
      const d =
        1 +
        spec.bump *
          (0.2 * Math.sin(p[0] * 4.1 + ph[0]) * Math.sin(p[1] * 3.7 + ph[1]) +
            0.14 * Math.sin(p[2] * 6.3 + ph[2]) * Math.cos(p[0] * 5.1 + ph[1]) +
            0.09 * noise2(p[0] * 3.4 + ph[0], p[2] * 3.4 + ph[2]));
      let x = c[0] + p[0] * r[0] * d;
      let y = c[1] + p[1] * r[1] * d;
      let z = c[2] + p[2] * r[2] * d;

      // For every other clump: how far outside it this point is, metres (negative = inside
      // it; the other clump counts as its plain ellipsoid, without bumps). Rounding and
      // darkening reach as far as a share of the smaller of the two clumps' diameter (at most
      // that of the largest small clump), so a small bump on a big one stays a bump. `pull` is the h of the smooth minimum below:
      // 1 in the valley, 0 at the rounding distance; the clump that pulls hardest is used.
      let pull = 0;
      let near = -1;
      let reach = 0;
      let crease = 0;
      for (let j = 0; j < clumps.length; j++) {
        if (j === ci) continue;
        const o = clumps[j];
        const q = Math.hypot((x - o.c[0]) / o.r[0], (y - o.c[1]) / o.r[1], (z - o.c[2]) / o.r[2]);
        const gap = Math.max(0, (q - 1) * o.mean);
        const pair = 2 * Math.min(clump.mean, o.mean, pairCap);
        const k = filletShare * pair;
        const h = k > 0 ? 1 - gap / k : 0;
        if (h > pull) {
          pull = h;
          near = j;
          reach = k;
        }
        crease = Math.max(crease, 1 - smoothstep(0, creaseShare * pair, gap));
      }
      let nx = p[0];
      let ny = p[1];
      let nz = p[2];
      if (near >= 0) {
        // Two balls joined by a polynomial smooth minimum of width k: h falls from 1 in the
        // valley to 0 at k away from the other ball; the joined surface bulges out by
        // k / 4 * h^2, and its normal is this ball's turned h / 2 of the way to the other's
        // (half way in the valley, so both sides agree there and no seam shows in the shading).
        const h = pull;
        const lift = 0.25 * reach * h * h;
        x += p[0] * lift;
        y += p[1] * lift;
        z += p[2] * lift;
        const o = clumps[near];
        let ox = (x - o.c[0]) / (o.r[0] * o.r[0]);
        let oy = (y - o.c[1]) / (o.r[1] * o.r[1]);
        let oz = (z - o.c[2]) / (o.r[2] * o.r[2]);
        const ol = Math.hypot(ox, oy, oz) || 1;
        ox /= ol;
        oy /= ol;
        oz /= ol;
        nx += (ox - nx) * h * 0.5;
        ny += (oy - ny) * h * 0.5;
        nz += (oz - nz) * h * 0.5;
        const nl = Math.hypot(nx, ny, nz);
        if (nl > 1e-6) {
          nx /= nl;
          ny /= nl;
          nz /= nl;
        } else {
          nx = p[0];
          ny = p[1];
          nz = p[2];
        }
      }

      const o = (base + vi) * 3;
      positions[o] = x;
      positions[o + 1] = y;
      positions[o + 2] = z;
      normals[o] = nx;
      normals[o + 1] = ny;
      normals[o + 2] = nz;
      centers[o] = c[0];
      centers[o + 1] = c[1];
      centers[o + 2] = c[2];
      units[o] = x / spec.size[0];
      units[o + 1] = y / spec.size[1];
      units[o + 2] = z / spec.size[2];
      creases[base + vi] = crease;
    });
    const fo = ci * ico.f.length * 3;
    ico.f.forEach((tri, fi) => {
      indices[fo + fi * 3] = base + tri[0];
      indices[fo + fi * 3 + 1] = base + tri[1];
      indices[fo + fi * 3 + 2] = base + tri[2];
    });
  });

  return { positions, normals, centers, creases, units, indices, vertexCount, clumpRadii };
}

/**
 * The lump as one BufferGeometry. Attributes: `position`, `normal` (the direction on the plain
 * ball, blended across valleys), `puffCenter` (the clump centre), `puffCrease` (0 in the open
 * .. 1 in a valley) and `puffUnit` (the position in a lump of half size 1).
 */
export function puffGeometry(spec: PuffSpec): BufferGeometry {
  const data = buildPuff(spec);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('puffCenter', new BufferAttribute(data.centers, 3));
  geometry.setAttribute('puffCrease', new BufferAttribute(data.creases, 1));
  geometry.setAttribute('puffUnit', new BufferAttribute(data.units, 3));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** The ball every clump is made from: unit vectors and triangles of an icosahedron subdivided `detail` times. */
export function puffBall(detail: number): { readonly v: readonly (readonly number[])[]; readonly f: readonly (readonly number[])[] } {
  return icosphere(Math.min(PUFF_MAX_DETAIL, Math.max(0, Math.round(detail))));
}

/**
 * How far out a clump's surface is in the direction `p` (a unit vector), as a share of its radius:
 * 1 plus the three terms of buildPuff() above, times `bump`. `ph` are the clump's three phases.
 */
export function clumpBump(p: readonly number[], ph: readonly number[], bump: number): number {
  return (
    1 +
    bump *
      (0.2 * Math.sin(p[0] * 4.1 + ph[0]) * Math.sin(p[1] * 3.7 + ph[1]) +
        0.14 * Math.sin(p[2] * 6.3 + ph[2]) * Math.cos(p[0] * 5.1 + ph[1]) +
        0.09 * noise2(p[0] * 3.4 + ph[0], p[2] * 3.4 + ph[2]))
  );
}
