// The second sheep's shapes, as plain numbers (tune sheepLook2): a slim body covered in low bumps
// of short fleece; over it the coat, one even layer of wool all over the body that is thicker by
// the layer (a smooth under-coat and bumpy balls standing all over it, small and all alike on a
// thin coat, a few of them big and round on a full one); a wool tail, and a tuft for the top of
// the head. Every ball is a bumpy ball (src/props/puff.ts).
//
// The coat is one mesh, built as a full fleece. Each vertex knows where its ball stands on the
// body and which way is out there, so the vertex shader of mesh2.ts can draw the coat of any
// thickness from it: coatBallAt() and coatUnder() here are that shader's arithmetic, for rays,
// outlines and tests.
//
// Model space is the wool's: the origin is the middle of the wool's box (sheepLook.width x
// height x length), +z is the way the sheep faces.
import type { Tune } from '../config/tune';
import { clumpBump, puffBall } from '../props/puff';
import { mulberry32 } from '../world/layout';

type Vec3 = [number, number, number];

/** One ball of the body or the tuft. `rank`: -1 always there; NUB_RANK a bump of the short fleece. */
export interface Clump2 {
  c: Vec3;
  /** Radius along x, y, z, and their mean. */
  r: Vec3;
  mean: number;
  rank: number;
  /** Phases and strength of its bumps. */
  ph: Vec3;
  bump: number;
  /** How finely it is cut (see puffBall). */
  detail: number;
}

export interface ClumpMesh {
  positions: Float32Array;
  /** The direction on the plain ball of the vertex's clump, leaning to a neighbour's near a valley. */
  normals: Float32Array;
  /** The middle of the vertex's clump. */
  centers: Float32Array;
  /** 0 in the open .. 1 in a valley, against the clumps that are there whenever this one is. */
  creases: Float32Array;
  /** The position over the wool's half sizes. */
  units: Float32Array;
  /** The rank of the vertex's clump. */
  ranks: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
}

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The clumps as one mesh, each rounded into its neighbours and darkened where they meet. `others`
 * are not drawn, they only shape and shade what is.
 */
export function meshClumps(
  clumps: readonly Clump2[],
  others: readonly Clump2[],
  o: { fillet: number; creaseWidth: number; pairCap: number; unit: readonly [number, number, number] },
): ClumpMesh {
  let vertexCount = 0;
  let faceCount = 0;
  for (const clump of clumps) {
    const ball = puffBall(clump.detail);
    vertexCount += ball.v.length;
    faceCount += ball.f.length;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const centers = new Float32Array(vertexCount * 3);
  const creases = new Float32Array(vertexCount);
  const units = new Float32Array(vertexCount * 3);
  const ranks = new Float32Array(vertexCount);
  const indices = new Uint32Array(faceCount * 3);
  const all = [...clumps, ...others];
  const filletShare = Math.max(0, o.fillet);
  const creaseShare = Math.max(1e-6, o.creaseWidth);

  let base = 0;
  let face = 0;
  for (const clump of clumps) {
    const ball = puffBall(clump.detail);
    const { c, r, ph } = clump;
    ball.v.forEach((p, vi) => {
      const d = clumpBump(p, ph, clump.bump);
      let x = c[0] + p[0] * r[0] * d;
      let y = c[1] + p[1] * r[1] * d;
      let z = c[2] + p[2] * r[2] * d;
      let pull = 0;
      let near: Clump2 | null = null;
      let reach = 0;
      let crease = 0;
      for (const other of all) {
        if (other === clump) continue;
        const q = Math.hypot((x - other.c[0]) / other.r[0], (y - other.c[1]) / other.r[1], (z - other.c[2]) / other.r[2]);
        const gap = Math.max(0, (q - 1) * other.mean);
        const pair = 2 * Math.min(clump.mean, other.mean, o.pairCap);
        const dark = 1 - smoothstep(0, creaseShare * pair, gap);
        crease = Math.max(crease, dark);
        const k = filletShare * pair;
        const h = k > 0 ? 1 - gap / k : 0;
        if (h > pull) {
          pull = h;
          near = other;
          reach = k;
        }
      }
      let nx = p[0];
      let ny = p[1];
      let nz = p[2];
      if (near) {
        // The smooth minimum of two balls, as in buildPuff(): lifted by k / 4 * h^2, the normal
        // turned h / 2 of the way to the other ball's.
        const lift = 0.25 * reach * pull * pull;
        x += p[0] * lift;
        y += p[1] * lift;
        z += p[2] * lift;
        let ox = (x - near.c[0]) / (near.r[0] * near.r[0]);
        let oy = (y - near.c[1]) / (near.r[1] * near.r[1]);
        let oz = (z - near.c[2]) / (near.r[2] * near.r[2]);
        const ol = Math.hypot(ox, oy, oz) || 1;
        ox /= ol;
        oy /= ol;
        oz /= ol;
        nx += (ox - nx) * pull * 0.5;
        ny += (oy - ny) * pull * 0.5;
        nz += (oz - nz) * pull * 0.5;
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
      const at = (base + vi) * 3;
      positions[at] = x;
      positions[at + 1] = y;
      positions[at + 2] = z;
      normals[at] = nx;
      normals[at + 1] = ny;
      normals[at + 2] = nz;
      centers[at] = c[0];
      centers[at + 1] = c[1];
      centers[at + 2] = c[2];
      units[at] = x / o.unit[0];
      units[at + 1] = y / o.unit[1];
      units[at + 2] = z / o.unit[2];
      creases[base + vi] = crease;
      ranks[base + vi] = clump.rank;
    });
    ball.f.forEach((tri) => {
      indices[face++] = base + tri[0];
      indices[face++] = base + tri[1];
      indices[face++] = base + tri[2];
    });
    base += ball.v.length;
  }
  return { positions, normals, centers, creases, units, ranks, indices, vertexCount };
}

/** The numbers of tune `sheepLook2` (and the wool's box from `sheepLook`) the shapes are made from. */
export interface Shape2 {
  /** Half size of the wool's box: sideways, up, lengthways. */
  half: Vec3;
  /** The body: its middle and its half sizes. */
  body: Vec3;
  bodyHalf: Vec3;
  seed: number;
  /** The balls of the coat: how much they differ, the strength of their bumps, how finely the big ones are cut. */
  clumpVary: number;
  clumpBump: number;
  clumpDetail: number;
  /** How finely the other balls are cut: the coat's middling and small ones, the tail's, the body's core and bumps, the tuft's big one. */
  coatMidDetail: number;
  coatFineDetail: number;
  tailDetail: number;
  coreDetail: number;
  nubDetail: number;
  capDetail: number;
  /** How many big, middling and small balls stand on the body, and the radius of each kind on a full fleece. */
  coatBig: number;
  coatBigSize: number;
  coatMid: number;
  coatMidSize: number;
  coatFine: number;
  coatFineSize: number;
  /** The coat is thinner than on the back and flanks: in front, behind, underneath (shares). */
  coatFront: number;
  coatBack: number;
  coatUnder: number;
  /** The tail's balls grow by this share from shorn to a full fleece. */
  tailGrow: number;
  law: CoatLaw;
  fillet: number;
  bodyFillet: number;
  nubVary: number;
  creaseWidth: number;
  nubs: number;
  nubSize: number;
  nubSink: number;
  nubBump: number;
  tailSize: number;
  capSize: number;
  /** Half size of the head: sideways, up, lengthways. */
  headHalf: Vec3;
}

export function readShape2(tune: Tune): Shape2 {
  const g = <K extends string>(key: K): number => tune.get(`sheepLook2.${key}` as 'sheepLook2.clumpBump');
  return {
    half: [tune.get('sheepLook.width') / 2, tune.get('sheepLook.height') / 2, tune.get('sheepLook.length') / 2],
    body: [0, -g('bodyDrop'), g('bodyForward')],
    bodyHalf: [g('bodyWidth') / 2, g('bodyHeight') / 2, g('bodyLength') / 2],
    seed: tune.get('sheepLook.seed'),
    clumpVary: g('clumpVary'),
    clumpBump: g('clumpBump'),
    clumpDetail: g('clumpDetail'),
    coatMidDetail: g('coatMidDetail'),
    coatFineDetail: g('coatFineDetail'),
    tailDetail: g('tailDetail'),
    coreDetail: g('coreDetail'),
    nubDetail: g('nubDetail'),
    capDetail: g('capDetail'),
    coatBig: g('coatBig'),
    coatBigSize: g('coatBigSize'),
    coatMid: g('coatMid'),
    coatMidSize: g('coatMidSize'),
    coatFine: g('coatFine'),
    coatFineSize: g('coatFineSize'),
    coatFront: g('coatFront'),
    coatBack: g('coatBack'),
    coatUnder: g('coatUnder'),
    tailGrow: g('tailGrow'),
    law: readCoatLaw(tune),
    fillet: g('fillet'),
    bodyFillet: g('bodyFillet'),
    nubVary: g('nubVary'),
    creaseWidth: g('creaseWidth'),
    nubs: g('nubs'),
    nubSize: g('nubSize'),
    nubSink: g('nubSink'),
    nubBump: g('nubBump'),
    tailSize: g('tailSize'),
    capSize: g('capSize'),
    headHalf: [g('headWidth') / 2, g('headHeight') / 2, g('headLength') / 2],
  };
}

/** Changing one of these means new geometry. */
export const SHAPE2_KEYS: ReadonlySet<string> = new Set([
  ...['on', 'clumpVary', 'clumpBump', 'clumpDetail', 'coatMidDetail', 'coatFineDetail', 'tailDetail', 'coreDetail', 'nubDetail', 'capDetail', 'headSegments', 'ballSegments', 'coatBig', 'coatBigSize', 'coatMid', 'coatMidSize', 'coatFine', 'coatFineSize', 'coatFront', 'coatBack', 'coatUnder', 'tailGrow', 'bodyFillet', 'nubVary', 'fillet', 'creaseWidth', 'bodyWidth', 'bodyHeight', 'bodyLength', 'bodyDrop', 'bodyForward'].map((k) => `sheepLook2.${k}`),
  ...['layerThin', 'layerFull', 'layerCurve', 'coatNub', 'coatSwell', 'coatLump', 'coatLumpThin', 'coatSag'].map((k) => `sheepLook2.${k}`),
  ...['fleece.perMass'],
  ...['nubs', 'nubSize', 'nubSink', 'nubBump', 'tailSize', 'capSize', 'headWidth', 'headHeight', 'headLength', 'headTaper'].map((k) => `sheepLook2.${k}`),
]);

/**
 * How the coat is drawn at any thickness (tune sheepLook2; the same numbers are the uniforms of
 * the wool's vertex shader). Lengths in metres on a sheep of size 1.
 */
export interface CoatLaw {
  /** Layers of a full fleece (tune fleece.perMass). */
  layers: number;
  /** How far out of the body the coat reaches on the back: with one layer, with all of them, and the curve between (1 = even steps). */
  thin: number;
  full: number;
  curve: number;
  /** A ball's radius: `nub` on no coat at all, `swell` more per metre of coat, up to its own size. */
  nub: number;
  swell: number;
  /** The valleys between the balls go this deep (share of the biggest ball's radius now): on a full fleece, and with one layer (0 = a smooth coat). */
  lump: number;
  lumpThin: number;
  /** A ball smaller than the biggest one sits back by this share of the difference. */
  sag: number;
  /** The radius of the biggest balls on a full fleece. */
  big: number;
  /** The tail's balls grow by this share from shorn to a full fleece. */
  tailGrow: number;
}

export function readCoatLaw(tune: Tune): CoatLaw {
  const g = <K extends string>(key: K): number => tune.get(`sheepLook2.${key}` as 'sheepLook2.clumpBump');
  return {
    layers: Math.max(1, Math.round(tune.get('fleece.perMass'))),
    thin: g('layerThin'),
    full: g('layerFull'),
    curve: g('layerCurve'),
    nub: g('coatNub'),
    swell: g('coatSwell'),
    lump: g('coatLump'),
    lumpThin: g('coatLumpThin'),
    sag: g('coatSag'),
    big: Math.max(g('coatBigSize'), g('coatMidSize'), g('coatFineSize')),
    tailGrow: g('tailGrow'),
  };
}

/** The under-coat is never less than this share of the coat's thickness out of the body ... */
export const UNDER_LEAST = 0.3;
/** ... and this far inside it (metres) on a shorn sheep, where there is none. */
export const UNDER_GAP = 0.04;
/** The tail stands on the under-coat, this share of its radius out of it at its middle. */
export const TAIL_OUT = 0.45;
/** How finely the under-coat is cut. */
const UNDER_DETAIL = 3;
/** Two balls bigger than this (metres) shade the valley between them as if they were this big. */
const PAIR_CAP = 0.3;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** 0 with one layer or none .. 1 with all of them. */
export function coatShare(k: CoatLaw, layer: number): number {
  return k.layers > 1 ? clamp01((layer - 1) / (k.layers - 1)) : clamp01(layer);
}

/** How far out of the body the coat of `layer` layers reaches on the back, metres; `swell`: metres more (or less) of it for a moment. */
export function coatThick(k: CoatLaw, layer: number, swell = 0): number {
  const first = clamp01(layer);
  const base = k.layers > 1 ? k.thin * first + (k.full - k.thin) * coatShare(k, layer) ** k.curve : k.full * first;
  return Math.max(0, base + swell * first);
}

/** The radius now of a ball that is `radius` on a full fleece. */
function ballRadius(k: CoatLaw, radius: number, thick: number, layer: number): number {
  return Math.min(radius, k.nub + k.swell * thick) * clamp01(2 * layer);
}

/** The under-coat (the smooth layer the balls stand in): how far out of the body it is where the coat is `thick`, metres. */
export function coatUnder(k: CoatLaw, thick: number, layer: number): number {
  const top = ballRadius(k, k.big, thick, layer);
  const lump = k.lumpThin + (k.lump - k.lumpThin) * coatShare(k, layer);
  return Math.max(UNDER_LEAST * thick, thick - lump * top) - UNDER_GAP * (1 - clamp01(layer));
}

/** What a vertex of the fleece is (the shader's coatSize.y). */
export const KIND = {
  /** A ball of the coat. */
  ball: 0,
  /** The under-coat. */
  under: 1,
  /** A ball of the tail: it rides on the coat and grows a little with it. */
  tail: 2,
  /** Always as built (the body). */
  fixed: 3,
  /** The bumps of the short fleece: gone under a coat. */
  nub: 4,
} as const;

/** One ball of the coat or the tail. */
export interface CoatBall {
  kind: number;
  /** Where it stands on the body, and the way out of the body there. */
  anchor: Vec3;
  out: Vec3;
  /** How far of the coat's thickness its top reaches (the coat is thinner in front and underneath; balls differ a little). */
  reach: number;
  /** Its radius on a full fleece. */
  radius: number;
  /** A ball of the tail: its middle from the tail's own, and its size against the tail's (shares of the tail's radius). */
  off: Vec3;
  size: number;
  ph: Vec3;
  bump: number;
  detail: number;
}

/** Where ball `b` is and how big, on a coat of `layer` layers (not a whole number while one grows or goes). */
export function coatBallAt(k: CoatLaw, b: CoatBall, layer: number, swell: number, out: { c: Vec3; r: number } = { c: [0, 0, 0], r: 0 }): { c: Vec3; r: number } {
  const thick = coatThick(k, layer, swell);
  let lift: number;
  if (b.kind === KIND.tail) {
    const r = b.radius * (1 + k.tailGrow * coatShare(k, layer));
    lift = b.reach * Math.max(0, coatUnder(k, thick, layer)) + TAIL_OUT * r;
    out.r = r * b.size;
    out.c[0] = b.anchor[0] + b.out[0] * lift + b.off[0] * r;
    out.c[1] = b.anchor[1] + b.out[1] * lift + b.off[1] * r;
    out.c[2] = b.anchor[2] + b.out[2] * lift + b.off[2] * r;
    return out;
  }
  const r = ballRadius(k, b.radius, thick, layer);
  const top = ballRadius(k, k.big, thick, layer);
  lift = b.reach * (thick - k.sag * (top - r)) - r;
  out.r = r;
  out.c[0] = b.anchor[0] + b.out[0] * lift;
  out.c[1] = b.anchor[1] + b.out[1] * lift;
  out.c[2] = b.anchor[2] + b.out[2] * lift;
  return out;
}

export interface CoatMesh {
  /** As a full fleece. */
  positions: Float32Array;
  normals: Float32Array;
  /** Where the vertex's ball stands on the body (the under-coat: the point of the body under the vertex). */
  centers: Float32Array;
  /** Four per vertex: the way out of the body there, and how far of the coat's thickness it reaches. */
  outs: Float32Array;
  /** Three per vertex: its ball's radius on a full fleece, what it is (KIND), the shade of its valley on a coat of one layer. */
  sizes: Float32Array;
  /** 0 in the open .. 1 in a valley, on a full fleece. */
  creases: Float32Array;
  /** The position over the wool's half sizes. */
  units: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
}

/** A point on the body's surface in the direction `dir` (a unit vector) of the ball it is squeezed from, and the way out of the body there. */
function onBody(s: Shape2, dir: Vec3): { at: Vec3; out: Vec3 } {
  const at: Vec3 = [s.body[0] + dir[0] * s.bodyHalf[0], s.body[1] + dir[1] * s.bodyHalf[1], s.body[2] + dir[2] * s.bodyHalf[2]];
  const out: Vec3 = [dir[0] / s.bodyHalf[0], dir[1] / s.bodyHalf[1], dir[2] / s.bodyHalf[2]];
  const l = Math.hypot(out[0], out[1], out[2]) || 1;
  return { at, out: [out[0] / l, out[1] / l, out[2] / l] };
}

/** How thick the coat is the way `out` (a unit vector), against the back and flanks: thinner in front, behind and underneath. */
function reachOf(s: Shape2, out: Vec3): number {
  const [x, y, z] = out;
  return x * x + y * y * (y > 0 ? 1 : s.coatUnder) + z * z * (z > 0 ? s.coatFront : s.coatBack);
}

/** The body itself as a clump (smooth, always there). */
export function bodyCore(s: Shape2): Clump2 {
  const [x, y, z] = s.bodyHalf;
  return { c: [s.body[0], s.body[1], s.body[2]], r: [x, y, z], mean: (x + y + z) / 3, rank: -1, ph: [0, 0, 0], bump: 0, detail: s.coreDetail };
}

/** No ball of the coat stands lower on the body than this (the height of the way out of it): underneath is the under-coat alone. */
const LOWEST = -0.12;
/** Places tried for each ball; the one furthest from the balls already standing is taken. */
const TRIES = 48;

/**
 * The balls of the coat of wool shape `variant`: `coatBig` big ones, then the middling, then the
 * small, each put where it is furthest from the ones already there (measured against their
 * sizes), so they are even all over the body without standing in rows. Then the tail's.
 */
export function coatBalls(s: Shape2, variant: number): CoatBall[] {
  const rand = mulberry32(s.seed * 16 + variant + 101);
  const out: CoatBall[] = [];
  const vary = (): number => rand() * 2 - 1;
  const phases = (): Vec3 => [rand() * 10, rand() * 10, rand() * 10];
  const kinds: [number, number, number][] = [
    [Math.round(s.coatBig), s.coatBigSize, s.clumpDetail],
    [Math.round(s.coatMid), s.coatMidSize, s.coatMidDetail],
    [Math.round(s.coatFine), s.coatFineSize, s.coatFineDetail],
  ];
  for (const [count, size, detail] of kinds) {
    for (let i = 0; i < count; i++) {
      let best: { at: Vec3; out: Vec3 } | null = null;
      let far = -1;
      for (let t = 0; t < TRIES; t++) {
        // Any direction, evenly; the body is long, so more of them are tried along it than across.
        const up = LOWEST + (1 - LOWEST) * rand();
        const flat = Math.sqrt(Math.max(0, 1 - up * up));
        const round = rand() * Math.PI * 2;
        const dir: Vec3 = [Math.cos(round) * flat, up, Math.sin(round) * flat];
        const spot = onBody(s, dir);
        if (spot.out[1] < LOWEST) continue;
        let near = Infinity;
        for (const o of out) near = Math.min(near, Math.hypot(spot.at[0] - o.anchor[0], spot.at[1] - o.anchor[1], spot.at[2] - o.anchor[2]) / (size + o.radius));
        if (near > far) {
          far = near;
          best = spot;
        }
      }
      if (!best) continue;
      const radius = size * (1 + s.clumpVary * vary());
      const reach = reachOf(s, best.out) * (1 - 0.8 * s.clumpVary * rand());
      out.push({ kind: KIND.ball, anchor: best.at, out: best.out, reach, radius, off: [0, 0, 0], size: 1, ph: phases(), bump: s.clumpBump, detail });
    }
  }
  if (s.tailSize > 0) {
    const t = s.tailSize;
    const spot = onBody(s, [0, 0.3, -Math.sqrt(1 - 0.09)]);
    const way: Vec3 = [0, 0.2, -0.98];
    const reach = reachOf(s, way);
    const tail = (off: Vec3, size: number): CoatBall => ({ kind: KIND.tail, anchor: spot.at, out: way, reach, radius: t, off, size, ph: phases(), bump: s.clumpBump, detail: s.tailDetail });
    out.push(tail([0, 0, 0], 1), tail([0.5, 0.45, 0.1], 0.6), tail([-0.5, 0.35, -0.25], 0.6));
  }
  return out;
}

/** The shade of the valley at a point `gap` metres out of a neighbour's surface, where the two are `pair` metres big together. */
const valley = (gap: number, pair: number, width: number): number => 1 - smoothstep(0, Math.max(1e-6, width * pair), Math.max(0, gap));

/**
 * The coat as one mesh, built as a full fleece: every ball of `balls` and the under-coat they
 * stand in. A vertex's valley shade is worked out twice, on a full fleece and on a coat of one
 * layer (the shader goes from one to the other by the layers a sheep wears).
 */
export function meshCoat(s: Shape2, balls: readonly CoatBall[], o: { creaseWidth: number; unit: readonly [number, number, number] }): CoatMesh {
  const k = s.law;
  const under = puffBall(UNDER_DETAIL);
  let vertexCount = under.v.length;
  let faceCount = under.f.length;
  for (const b of balls) {
    const ball = puffBall(b.detail);
    vertexCount += ball.v.length;
    faceCount += ball.f.length;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const centers = new Float32Array(vertexCount * 3);
  const outs = new Float32Array(vertexCount * 4);
  const sizes = new Float32Array(vertexCount * 3);
  const creases = new Float32Array(vertexCount);
  const units = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(faceCount * 3);

  // Where every ball is with one layer and with all of them.
  const levels = [1, k.layers];
  const placed = levels.map((layer) => balls.map((b) => coatBallAt(k, b, layer, 0)));
  const thick = levels.map((layer) => coatThick(k, layer));
  const floor = levels.map((layer, i) => coatUnder(k, thick[i], layer));
  /** How far the point is out of the under-coat at level `i`, about (measured along the line from the body's middle). */
  const overUnder = (x: number, y: number, z: number, i: number): number => {
    const dx = x - s.body[0];
    const dy = y - s.body[1];
    const dz = z - s.body[2];
    const q = Math.hypot(dx / s.bodyHalf[0], dy / s.bodyHalf[1], dz / s.bodyHalf[2]) || 1;
    const l = Math.hypot(dx, dy, dz) || 1;
    const way = onBody(s, [dx / s.bodyHalf[0] / q, dy / s.bodyHalf[1] / q, dz / s.bodyHalf[2] / q]).out;
    const slant = Math.max(0.5, (way[0] * dx + way[1] * dy + way[2] * dz) / l);
    return ((l * (q - 1)) / q) * slant - reachOf(s, way) * floor[i];
  };

  let base = 0;
  let face = 0;
  balls.forEach((b, bi) => {
    const ball = puffBall(b.detail);
    const fullAt = placed[1][bi];
    ball.v.forEach((p, vi) => {
      const d = clumpBump(p, b.ph, b.bump);
      const shade = [0, 0];
      const where: Vec3 = [0, 0, 0];
      for (let i = 0; i < 2; i++) {
        const me = placed[i][bi];
        const x = me.c[0] + p[0] * me.r * d;
        const y = me.c[1] + p[1] * me.r * d;
        const z = me.c[2] + p[2] * me.r * d;
        if (i === 1) {
          where[0] = x;
          where[1] = y;
          where[2] = z;
        }
        // A valley is no wider than the ball stands out of the under-coat: on a thin coat the
        // balls are low bumps, and only the lines between them are shaded.
        const poke = b.kind === KIND.tail ? me.r : Math.max(0.02, b.reach * (thick[i] - floor[i]));
        let dark = 0;
        balls.forEach((other, oi) => {
          if (oi === bi || (b.kind === KIND.tail && other.kind === KIND.tail)) return;
          const at = placed[i][oi];
          const gap = Math.hypot(x - at.c[0], y - at.c[1], z - at.c[2]) - at.r;
          dark = Math.max(dark, valley(gap, 2 * Math.min(me.r, at.r, poke, PAIR_CAP), o.creaseWidth));
        });
        // ... and where it goes into the under-coat.
        dark = Math.max(dark, valley(overUnder(x, y, z, i), 2 * Math.min(me.r, poke, PAIR_CAP), o.creaseWidth));
        shade[i] = dark;
      }
      const at = (base + vi) * 3;
      positions.set(where, at);
      normals.set([p[0], p[1], p[2]], at);
      centers.set(b.anchor, at);
      outs.set([b.out[0], b.out[1], b.out[2], b.reach], (base + vi) * 4);
      // (the tail's balls: how big the ball itself is on a full fleece, for the shader to size the vertex's own offset by)
      sizes.set([b.kind === KIND.tail ? b.radius : fullAt.r, b.kind, shade[0]], at);
      creases[base + vi] = shade[1];
      units.set([where[0] / o.unit[0], where[1] / o.unit[1], where[2] / o.unit[2]], at);
    });
    ball.f.forEach((tri) => {
      indices[face++] = base + tri[0];
      indices[face++] = base + tri[1];
      indices[face++] = base + tri[2];
    });
    base += ball.v.length;
  });
  // The under-coat: the body's own shape, pushed out along the way out of it.
  under.v.forEach((p, vi) => {
    const spot = onBody(s, [p[0], p[1], p[2]]);
    const reach = reachOf(s, spot.out);
    const h = reach * floor[1];
    const where: Vec3 = [spot.at[0] + spot.out[0] * h, spot.at[1] + spot.out[1] * h, spot.at[2] + spot.out[2] * h];
    const at = (base + vi) * 3;
    positions.set(where, at);
    normals.set(spot.out, at);
    centers.set(spot.at, at);
    outs.set([spot.out[0], spot.out[1], spot.out[2], reach], (base + vi) * 4);
    // It only shows at the bottom of the valleys between the balls.
    sizes.set([0, KIND.under, 1], at);
    creases[base + vi] = 1;
    units.set([where[0] / o.unit[0], where[1] / o.unit[1], where[2] / o.unit[2]], at);
  });
  under.f.forEach((tri) => {
    indices[face++] = base + tri[0];
    indices[face++] = base + tri[1];
    indices[face++] = base + tri[2];
  });
  return { positions, normals, centers, outs, sizes, creases, units, indices, vertexCount };
}

const ball = (c: Vec3, radius: number, rank: number, ph: Vec3, bump: number, detail: number): Clump2 => ({ c, r: [radius, radius, radius], mean: radius, rank, ph, bump, detail });

/** The rank of the bumps of the short fleece (they are gone under a coat; the body itself is rank -1). */
export const NUB_RANK = -2;

/** The body in short fleece: the core and low bumps all over it (not underneath). */
export function bodyClumps(s: Shape2): Clump2[] {
  const rand = mulberry32(s.seed * 16 + 77);
  const out: Clump2[] = [bodyCore(s)];
  const n = Math.max(0, Math.round(s.nubs));
  const mean = (s.bodyHalf[0] + s.bodyHalf[1] + s.bodyHalf[2]) / 3;
  // Evenly over the ball (a golden-angle spiral), then onto the body.
  for (let i = 0; i < n; i++) {
    const up = 1 - (2 * (i + 0.5)) / n;
    const flat = Math.sqrt(Math.max(0, 1 - up * up));
    const around = i * Math.PI * (3 - Math.sqrt(5)) + (rand() - 0.5) * 2.4 * s.nubVary;
    // The spiral's axis lies along the body, so the rows of bumps run round it.
    const dir: Vec3 = [Math.cos(around) * flat, Math.sin(around) * flat, up];
    const r = s.nubSize * (1 + s.nubVary * (rand() * 2 - 1));
    const ph: Vec3 = [rand() * 10, rand() * 10, rand() * 10];
    if (dir[1] < -0.6) continue;
    const reach = Math.max(0, 1 - (s.nubSink * r) / mean);
    out.push(ball([s.body[0] + dir[0] * s.bodyHalf[0] * reach, s.body[1] + dir[1] * s.bodyHalf[1] * reach, s.body[2] + dir[2] * s.bodyHalf[2] * reach], r, NUB_RANK, ph, s.nubBump, s.nubDetail));
  }
  return out;
}

/** The tuft on the head, in the head's own space (its middle the origin, +z the muzzle). */
export function capClumps(s: Shape2): Clump2[] {
  const rand = mulberry32(s.seed * 16 + 55);
  const [hw, hh, hl] = s.headHalf;
  const t = s.capSize;
  if (!(t > 0)) return [];
  const ph = (): Vec3 => [rand() * 10, rand() * 10, rand() * 10];
  const small = Math.max(0, s.capDetail - 1);
  return [
    ball([0, hh * 0.72, -hl * 0.5], t, -1, ph(), s.clumpBump, s.capDetail),
    ball([hw * 0.55, hh * 0.78, -hl * 0.2], t * 0.66, -1, ph(), s.clumpBump, small),
    ball([-hw * 0.5, hh * 0.84, -hl * 0.12], t * 0.7, -1, ph(), s.clumpBump, small),
    ball([hw * 0.05, hh * 1.02, hl * 0.12], t * 0.52, -1, ph(), s.clumpBump, small),
  ];
}

export interface Fleece2 {
  wool: CoatMesh;
  body: ClumpMesh;
  /** The coat's balls (for rays and outlines: coatBallAt). */
  balls: CoatBall[];
}

/** The coat and the body of wool shape `variant`. */
export function buildFleece2(s: Shape2, variant: number): Fleece2 {
  const balls = coatBalls(s, variant);
  return {
    wool: meshCoat(s, balls, { creaseWidth: s.creaseWidth, unit: s.half }),
    body: meshClumps(bodyClumps(s), [], { fillet: s.bodyFillet, creaseWidth: s.creaseWidth, pairCap: s.nubSize, unit: s.half }),
    balls,
  };
}

/** The tuft's mesh (its `units` are over the head's half sizes). */
export function buildCap(s: Shape2): ClumpMesh {
  return meshClumps(capClumps(s), [], { fillet: s.fillet, creaseWidth: s.creaseWidth, pairCap: 0.3, unit: s.headHalf });
}
