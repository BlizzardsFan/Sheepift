// Where the farm things stand: fences, a barn, a shed and a few small things, all on the edge of
// the paper or on the white paper outside it, never on ground the grass can grow on.
//
// Plain numbers only (no three.js), so the layouts can be unit tested; src/props/farm.ts loads the
// models and draws them.

/** The models in public/props/. */
export type ModelKind =
  | 'fence'
  | 'fenceLean'
  | 'fenceFallen'
  | 'barnA'
  | 'barnRound'
  | 'barnB'
  | 'shed'
  | 'shedRound'
  | 'trough'
  | 'barrel'
  | 'scarecrow'
  | 'sign'
  | 'milkCan'
  | 'weatherVane';

/** A model, or a haystack (a puff, no model). */
export type PropKind = ModelKind | 'hay';

/** Which tune size a thing takes: scene.<size> is its height in metres before scene.scale. */
export type SizeKey = 'fenceSize' | 'barnSize' | 'shedSize' | 'troughSize' | 'barrelSize' | 'scarecrowSize' | 'signSize' | 'milkCanSize' | 'vaneSize' | 'haySize';

export interface ModelInfo {
  /** File in public/props/. */
  file: string;
  /** Size of the model as it comes, x (across its front), y (up), z (front to back). The models stand on y = 0, centred in x and z, front towards +z. */
  dims: readonly [number, number, number];
  size: SizeKey;
}

export const MODELS: Readonly<Record<ModelKind, ModelInfo>> = {
  fence: { file: 'fence-straight.glb', dims: [1, 0.573, 0.243], size: 'fenceSize' },
  fenceLean: { file: 'fence-broken-lean.glb', dims: [1.046, 0.58, 0.327], size: 'fenceSize' },
  fenceFallen: { file: 'fence-broken-fallen.glb', dims: [1.002, 0.532, 0.422], size: 'fenceSize' },
  barnA: { file: 'barn-a.glb', dims: [1, 0.79, 0.937], size: 'barnSize' },
  barnRound: { file: 'barn-round.glb', dims: [1, 0.725, 0.731], size: 'barnSize' },
  barnB: { file: 'barn-b.glb', dims: [1, 0.733, 0.764], size: 'barnSize' },
  shed: { file: 'shed.glb', dims: [1, 0.735, 0.999], size: 'shedSize' },
  shedRound: { file: 'shed-round.glb', dims: [0.892, 0.681, 1], size: 'shedSize' },
  trough: { file: 'trough.glb', dims: [1, 0.406, 0.647], size: 'troughSize' },
  barrel: { file: 'barrel.glb', dims: [0.952, 1, 0.94], size: 'barrelSize' },
  scarecrow: { file: 'scarecrow.glb', dims: [0.8, 1, 0.424], size: 'scarecrowSize' },
  sign: { file: 'sign.glb', dims: [0.7, 1, 0.226], size: 'signSize' },
  milkCan: { file: 'milk-can.glb', dims: [0.873, 1, 0.701], size: 'milkCanSize' },
  weatherVane: { file: 'weather-vane.glb', dims: [0.931, 1, 0.472], size: 'vaneSize' },
};

export const MODEL_KINDS = Object.keys(MODELS) as ModelKind[];

/** A haystack's width and depth over its height. */
export const HAY_SPREAD = 1.5;

export interface PropSpot {
  kind: PropKind;
  /** Where it stands, metres on the map (the map's middle is 0, 0; the far edge is at -world.depth / 2). */
  x: number;
  z: number;
  /** Degrees about the vertical: 0 = its front faces the camera, 90 = its front faces right. */
  turn: number;
  /** Times its usual size (default 1). */
  size?: number;
  /** Shape of a haystack: same seed, same stack. */
  seed?: number;
}

export interface FenceRun {
  /** From one end to the other, metres; the segments are laid along this line, front towards the camera side. */
  from: readonly [number, number];
  to: readonly [number, number];
  /** Stretches left open, metres along the run from `from`: a segment whose middle is in one is left out (a gate, a tree, a door). */
  gaps?: readonly (readonly [number, number])[];
  /** A broken segment instead of the one whose middle is nearest this many metres along the run. */
  broken?: readonly { at: number; kind: 'fenceLean' | 'fenceFallen' }[];
}

export interface Layout {
  spots: readonly PropSpot[];
  fences: readonly FenceRun[];
}

export type LayoutName = 'none' | 'a' | 'b' | 'c';

/**
 * Three layouts that are meant to differ, for comparing; `none` is the trees alone.
 *
 * The far edge is at z = -12.5 and the sides at x = +-16.5 (world.width 33, world.depth 25). Things
 * stand on the far edge or beyond it, or outside the left and right edges: a thing outside the map
 * only hides paper behind it, never ground. Nothing goes in the top right corner under the counter
 * or near the bottom of the picture (the shop strip). The trees are at the far left corner, at x = 1.2
 * and at x = 13.8 on the far edge (src/props/trees.ts): things keep clear of them.
 *
 * a: few. A barn beyond the far edge, left of the middle; a short fence on the far edge right of the middle.
 * b: some. A fence along the far edge and down the left side, with gaps in front of the barn and the
 *    shed and around the middle tree; a barn with a haystack, a shed, a trough and a barrel.
 * c: small things in little groups, no barn: the round shed with two haystacks and a weather vane; a
 *    scarecrow; a trough and a barrel; a milk can and a sign outside the right edge; a bit of old fence
 *    on the left side.
 */
export const LAYOUTS: Readonly<Record<LayoutName, Layout>> = {
  none: { spots: [], fences: [] },
  a: {
    spots: [{ kind: 'barnA', x: -6.4, z: -14.9, turn: 8 }],
    fences: [{ from: [4.0, -12.75], to: [9.6, -12.75], broken: [{ at: 4.8, kind: 'fenceLean' }] }],
  },
  b: {
    spots: [
      { kind: 'barnB', x: -6.8, z: -15.0, turn: -6 },
      { kind: 'hay', x: -10.1, z: -14.0, turn: 0, seed: 31 },
      { kind: 'shed', x: -2.0, z: -14.45, turn: 6 },
      { kind: 'trough', x: 6.2, z: -13.65, turn: 4 },
      { kind: 'barrel', x: 10.2, z: -13.9, turn: 20 },
    ],
    fences: [
      // Open in front of the barn's door, in front of the shed, around the middle tree's trunk and in front of the trough.
      { from: [-10.6, -12.75], to: [11.8, -12.75], gaps: [[2.6, 5.4], [7.4, 10.0], [10.9, 12.7], [15.9, 17.7]] },
      { from: [-16.85, -8.6], to: [-16.85, 6.4], broken: [{ at: 9.5, kind: 'fenceFallen' }] },
    ],
  },
  c: {
    spots: [
      // Left of the middle: the round shed with two haystacks, a weather vane behind.
      { kind: 'shedRound', x: -6.4, z: -13.8, turn: 6 },
      { kind: 'hay', x: -4.0, z: -13.2, turn: 0, seed: 41 },
      { kind: 'hay', x: -3.0, z: -13.8, turn: 0, size: 0.75, seed: 42 },
      { kind: 'weatherVane', x: -8.7, z: -13.3, turn: 15 },
      // Right of the middle tree: a scarecrow; further right a trough and a barrel.
      { kind: 'scarecrow', x: 3.4, z: -13.0, turn: -8 },
      { kind: 'trough', x: 9.6, z: -13.1, turn: -4 },
      { kind: 'barrel', x: 11.5, z: -13.85, turn: -15 },
      // Outside the right edge: a milk can and a sign.
      { kind: 'milkCan', x: 17.3, z: -4.0, turn: -30 },
      { kind: 'sign', x: 17.4, z: -2.7, turn: -35 },
    ],
    // A bit of old fence on the left side, one segment leaning.
    fences: [{ from: [-16.85, -3.6], to: [-16.85, 1.0], broken: [{ at: 2.3, kind: 'fenceLean' }] }],
  },
};

/** Everything the size of a thing depends on: the tune values scene.scale, scene.<size> and scene.fenceOverlap. */
export interface PropSizes {
  scale: number;
  sizes: Readonly<Record<SizeKey, number>>;
  /** How far two fence segments overlap, as a share of a segment: their end posts sit on top of each other. */
  fenceOverlap: number;
}

/** One thing in its place. */
export interface Placed {
  kind: PropKind;
  x: number;
  z: number;
  /** Radians about the vertical (three's rotation.y): 0 = front towards +z, the camera. */
  turn: number;
  /** Times the model (for a haystack: its height in metres). */
  scale: number;
  /** Its size once scaled: across its front, height, front to back, metres. */
  width: number;
  height: number;
  depth: number;
  seed: number;
}

/** Height of a model kind or a haystack, metres. */
export function heightOf(kind: PropKind, s: PropSizes, size = 1): number {
  const key: SizeKey = kind === 'hay' ? 'haySize' : MODELS[kind].size;
  return s.sizes[key] * s.scale * size;
}

function place(spot: PropSpot, s: PropSizes, index: number): Placed {
  const height = heightOf(spot.kind, s, spot.size);
  const turn = (spot.turn * Math.PI) / 180;
  if (spot.kind === 'hay') {
    const w = height * HAY_SPREAD;
    return { kind: 'hay', x: spot.x, z: spot.z, turn, scale: height, width: w, height, depth: w, seed: spot.seed ?? index + 1 };
  }
  const d = MODELS[spot.kind].dims;
  const scale = height / d[1];
  return { kind: spot.kind, x: spot.x, z: spot.z, turn, scale, width: d[0] * scale, height, depth: d[2] * scale, seed: spot.seed ?? index + 1 };
}

/** The segments of a run: as many as fit, spread out to reach both ends. */
export function fenceSegments(run: FenceRun, s: PropSizes): PropSpot[] {
  const dx = run.to[0] - run.from[0];
  const dz = run.to[1] - run.from[1];
  const length = Math.hypot(dx, dz);
  const segment = heightOf('fence', s) / MODELS.fence.dims[1];
  const step = segment * (1 - s.fenceOverlap);
  // n segments cover segment + (n - 1) * step.
  const n = Math.max(1, Math.round((length - segment) / step) + 1);
  const along = n > 1 ? (length - segment) / (n - 1) : 0;
  // The run's direction as a turn: a segment's own +x runs along it.
  const turn = (-Math.atan2(dz, dx) * 180) / Math.PI;
  const middles = Array.from({ length: n }, (_, i) => (length > 0 ? segment / 2 + i * along : 0));
  const broken = new Map<number, 'fenceLean' | 'fenceFallen'>();
  for (const b of run.broken ?? []) {
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(middles[i] - b.at) < Math.abs(middles[best] - b.at)) best = i;
    broken.set(best, b.kind);
  }
  const out: PropSpot[] = [];
  middles.forEach((m, i) => {
    if (run.gaps?.some(([a, b]) => m >= a && m <= b)) return;
    const t = length > 0 ? m / length : 0.5;
    out.push({ kind: broken.get(i) ?? 'fence', x: run.from[0] + dx * t, z: run.from[1] + dz * t, turn });
  });
  return out;
}

/** Every thing of a layout in its place, fences laid out segment by segment. */
export function placeLayout(layout: Layout, s: PropSizes): Placed[] {
  const spots = [...layout.spots, ...layout.fences.flatMap((run) => fenceSegments(run, s))];
  return spots.map((spot, i) => place(spot, s, i));
}

/** The four corners of what a thing covers on the ground, metres. */
export function footprint(p: Placed): [number, number][] {
  const c = Math.cos(p.turn);
  const s = Math.sin(p.turn);
  const hw = p.width / 2;
  const hd = p.depth / 2;
  // three's rotation.y: x' = x cos + z sin, z' = -x sin + z cos.
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => [p.x + x * c + z * s, p.z - x * s + z * c]);
}

/**
 * The model kinds a layout needs, with the barn and the shed swapped as tune scene.barn /
 * scene.shed say ('layout' = keep the layout's own).
 */
export function swapKind(kind: PropKind, barn: string, shed: string): PropKind {
  if ((kind === 'barnA' || kind === 'barnRound' || kind === 'barnB') && barn !== 'layout') return barn as ModelKind;
  if ((kind === 'shed' || kind === 'shedRound') && shed !== 'layout') return shed as ModelKind;
  return kind;
}
