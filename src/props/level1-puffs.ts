// The first level's things as lumps (./lumps.ts), made of the same balls and drawn with the same
// three colours as the trees, the sheep and the clouds: the house (1, 2 and 3 of them heaped
// together), the cake (whole, a bite out of it, half of it, the empty plate), the cushion for 1, 2
// and 4 sheep with its turning spindle, a candle and a party hat. In sheep lengths, the middle of
// the foot at the origin, the front towards +z. Where things are on them: ../stations/spots.ts.
import type { BufferGeometry } from 'three';
import { SPOTS } from '../stations/spots';
import type { HouseSpots, StandSpots } from '../stations/spots';
import { mulberry32 } from '../world/layout';
import { lumpGeometry, MASS_LOOK, ring, scatter } from './lumps';
import type { Lump, Mass, MassLook, Vec3 } from './lumps';
import { paintOf } from './lump-material';
import type { Paint } from './lump-material';

export const PUFF_THINGS = ['house-1', 'house-2', 'house-3', 'stand-1', 'stand-2', 'stand-3', 'spindle', 'cake-whole', 'cake-bitten', 'cake-half', 'plate', 'plate-empty', 'candle', 'flame', 'hat'] as const;
export type PuffThing = (typeof PUFF_THINGS)[number];

const WALL: MassLook = { ...MASS_LOOK, blend: 0.3, fillet: 0.55, crease: 0.3, creaseWidth: 0.3, under: 0.32, underFrom: -1, underTo: 0.1, contact: 0.28, contactWidth: 0.05 };
const ROOF: MassLook = { ...MASS_LOOK, blend: 0.2, fillet: 0.3, crease: 0.55, creaseWidth: 0.35, under: 0.4, underFrom: -0.9, underTo: 0.1, contact: 0.2, contactWidth: 0.06 };
const SMALL: MassLook = { ...MASS_LOOK, blend: 0.25, crease: 0.35, under: 0.4, underFrom: -0.9, underTo: 0.2, contact: 0.3, contactWidth: 0.04 };
/** A thing laid on others (a door, a heart's button): no shade from what it lies on. */
const CLEAN: MassLook = { ...MASS_LOOK, blend: 0, crease: 0.3, under: 0.3, underFrom: -1, underTo: 0.4, contact: 0, contactWidth: 0.01 };

const ball = (paint: Paint, at: Vec3, r: Vec3 | number, o: Partial<Lump> = {}): Lump => ({ at, r: typeof r === 'number' ? [r, r, r] : r, paint: paintOf(paint), ...o });

// ----- the house

/** One house of the heap: how much wider (across), deeper and higher than the first level's, and where. */
interface Hut {
  x: number;
  z: number;
  wide: number;
  deep: number;
  high: number;
  seed: number;
}

/** A rounded house, its gable towards the camera: walls like a fleece, and a roof of balls laid over them in rows from eave to eave. */
function hut(h: Hut): { wall: Mass; roof: Mass } {
  const X = (x: number): number => h.x + x * h.wide;
  const Y = (y: number): number => y * h.high;
  const Z = (z: number): number => h.z + z * h.deep;
  const R = (x: number, y: number, z: number): Vec3 => [x * h.wide, y * h.high, z * h.deep];
  const rand = mulberry32(h.seed * 101 + 9);
  const near = (u: number): number => (rand() * 2 - 1) * u;
  const wall: Lump[] = [
    ball('wall', [X(0), Y(0.24), Z(-0.02)], R(0.54, 0.4, 0.4), { bump: 0.2, seed: h.seed }),
    ball('wall', [X(0), Y(0.36), Z(0.15)], R(0.4, 0.46, 0.22), { bump: 0.1, seed: h.seed + 1 }),
  ];
  // the fleece of its front: cheeks beside the door, shoulders over them, a brow behind the heart
  for (const [x, y, z, r] of [
    [-0.34, 0.15, 0.3, 0.17],
    [0.33, 0.16, 0.3, 0.16],
    [-0.5, 0.14, 0.12, 0.15],
    [0.5, 0.13, 0.12, 0.16],
    [-0.26, 0.4, 0.28, 0.15],
    [0.27, 0.39, 0.28, 0.16],
    [0.02, 0.62, 0.24, 0.17],
    [-0.42, 0.34, 0.18, 0.12],
    [0.42, 0.33, 0.18, 0.12],
  ] as const) {
    const k = 1 + near(0.1);
    wall.push(ball('wall', [X(x + near(0.015)), Y(y + near(0.015)), Z(z)], R(r * k, r * 1.05 * k, r * 0.8 * k), { bump: 0.3, seed: h.seed + 10 + wall.length }));
  }
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.62 + 0.19 * i);
    wall.push(ball('wall', [X(0.48 * Math.sin(a)), Y(0.13), Z(0.36 * Math.cos(a))], R(0.18, 0.2, 0.15), { bump: 0.3, seed: h.seed + 20 + i }));
  }
  const core = { at: [X(0), Y(0.5), Z(-0.08)] as Vec3, r: R(0.56, 0.4, 0.4) };
  const roof: Lump[] = [ball('roof', core.at, core.r, { bump: 0.2, seed: h.seed + 30 })];
  // the brim over the gable, from the left eave over the ridge to the right one, uneven
  const brim = [0.17, 0.145, 0.165, 0.15, 0.17, 0.14, 0.165];
  brim.forEach((r, i) => {
    const a = ((i / (brim.length - 1)) * 2 - 1) * 1.52 + near(0.05);
    const k = 1 + near(0.08);
    roof.push(ball('roof', [X(0.57 * Math.sin(a)), Y(0.44 + 0.4 * Math.cos(a)), Z(0.33 - 0.09 * Math.sin(a) ** 2 + near(0.02))], R(r * 1.12 * k, r * 0.95 * k, r * k), { bump: 0.3, seed: h.seed + 40 + i }));
  });
  // the eaves back along the sides, and big and small balls heaped over the top
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) roof.push(ball('roof', [X(side * (0.56 + near(0.02))), Y(0.43 + near(0.03)), Z(0.0 - 0.27 * i)], R(0.18, 0.15, 0.18), { bump: 0.3, seed: h.seed + 50 + i + side }));
  }
  roof.push(
    ...scatter(core, { n: 5, min: 0.22 * h.wide, max: 0.27 * h.wide, sink: 0.5, scale: [1.1, 0.9 * (h.high / h.wide), 1.05 * (h.deep / h.wide)], paint: paintOf('roof'), seed: h.seed + 4, above: 0.45, bump: 0.35 }),
    ...scatter(core, { n: 6, min: 0.12 * h.wide, max: 0.17 * h.wide, sink: 0.15, scale: [1.15, 0.85, 1.1], paint: paintOf('roof'), seed: h.seed + 6, above: 0.3, bump: 0.35 }),
  );
  return { wall: { lumps: wall, look: WALL, from: 0, to: 0.8 * h.high }, roof: { lumps: roof, look: ROOF } };
}

/** A short fat chimney, its mouth at `y`. */
function chimney(x: number, y: number, z: number, size = 1): Mass[] {
  const r = 0.12 * size;
  const seed = Math.round((x + 2) * 100);
  return [
    {
      lumps: [
        ball('wall', [x, y - 0.3 * size, z], [r * 0.97, 0.16 * size, r * 0.97], { bump: 0.1, seed: seed + 2 }),
        ball('wall', [x, y - 0.19 * size, z], [r * 0.96, 0.12 * size, r * 0.96], { bump: 0.15, seed }),
        ball('wall', [x, y - 0.1 * size, z], [r * 0.98, 0.08 * size, r * 0.98], { bump: 0.1, seed: seed + 1 }),
        ...ring({ n: 10, x, z, rx: r * 0.8, rz: r * 0.8, y: y - 0.05 * size, r: [r * 0.4, r * 0.42, r * 0.4], paint: paintOf('wall'), seed, bump: 0, vary: 0.05 }),
      ],
      look: { ...SMALL, under: 0.3, crease: 0.25 },
    },
    { lumps: [ball('cocoa', [x, y - 0.035 * size, z], [r * 0.7, 0.045 * size, r * 0.7], { bump: 0 })], look: CLEAN },
  ];
}

/** A round dark door (`high` up to its top), its front at `z`. */
function door(x: number, high: number, z: number, w: number): Mass[] {
  return [
    { lumps: [ball('cocoa', [x, high - w * 0.5, z - 0.11], [w * 0.5, w * 0.5, 0.11], { bump: 0, detail: 3, down: high - w * 0.5 + 0.05 })], look: { ...CLEAN, crease: 0, under: 0.12, underFrom: -1, underTo: 0, face: [0, 0.2, 0.98], flat: 0.7 } },
    { lumps: [ball('straw', [x + w * 0.27, high * 0.45, z], 0.03, { bump: 0 })], look: CLEAN },
  ];
}

/** A little round window in a gable. */
function pane(x: number, y: number, z: number, r: number): Mass[] {
  return [{ lumps: [ball('cocoa', [x, y, z - r * 0.25], [r, r, r * 0.5], { bump: 0 })], look: { ...CLEAN, crease: 0 } }];
}

const HUTS: readonly (readonly Hut[])[] = [
  [{ x: 0, z: 0, wide: 1, deep: 1, high: 1, seed: 5 }],
  [
    { x: 0.21, z: 0, wide: 1.05, deep: 1.08, high: 1.16, seed: 15 },
    { x: -0.53, z: 0.02, wide: 0.63, deep: 0.85, high: 0.78, seed: 25 },
  ],
  [
    { x: 0, z: -0.04, wide: 1.12, deep: 1.16, high: 1.28, seed: 35 },
    { x: -0.77, z: 0.02, wide: 0.64, deep: 0.9, high: 0.82, seed: 45 },
    { x: 0.77, z: 0.02, wide: 0.64, deep: 0.9, high: 0.76, seed: 55 },
  ],
];

function house(level: number): Mass[] {
  const p: HouseSpots = SPOTS.puff.house[level];
  const all = HUTS[level];
  const huts = all.map(hut);
  const main = all[0];
  return [
    ...huts.map((h) => h.wall),
    ...huts.map((h) => h.roof),
    ...door(p.door.x, 0.48 * main.high, main.z + 0.5 * main.deep, 0.36 * main.wide),
    ...all.slice(1).flatMap((h) => pane(h.x, 0.36 * h.high, h.z + 0.45 * h.deep, 0.15 * h.wide)),
    ...p.chimneys.flatMap((c) => chimney(c.x, c.y, c.z)),
  ];
}

// ----- the cushion and its spindle

function stand(level: number): Mass[] {
  const p: StandSpots = SPOTS.puff.stand[level];
  const n = [11, 14, 16][level];
  const r = [0.15, 0.165, 0.175][level];
  const up = p.floor;
  // (a seat in the ring takes the place of the ball that would be there)
  const inSeat = (l: Lump): boolean => p.seats.some((s) => Math.hypot(l.at[0] - s.x, l.at[2] - s.z) < p.pad * 0.7);
  const round = ring({ n, rx: p.radius - r * 1.2, rz: p.radius - r * 1.2, y: up - 0.055, r: [r * 1.16, 0.12, r * 1.16], paint: paintOf('mat'), seed: 70 + level, vary: 0.2, bump: 0.35 }).filter((l) => !inSeat(l));
  // the hollow in the middle: low wide balls, like the top of a cloud
  const inner = p.radius - 1.7 * r;
  const hollow: Lump[] = [ball('mat', [0, up - 0.1, 0], [p.radius * 0.92, 0.1, p.radius * 0.92], { bump: 0 })];
  const quilt = 0.19;
  for (let out = quilt * 0.5; out < inner + quilt * 0.4; out += quilt * 1.25) {
    const count = Math.max(3, Math.round((out * Math.PI * 2) / (quilt * 1.35)));
    hollow.push(...ring({ n: count, rx: out, rz: out, y: up - 0.05, r: [quilt, 0.066, quilt], paint: paintOf('mat'), seed: 60 + count, vary: 0.22, bump: 0.2, from: out * 3 }));
  }
  const masses: Mass[] = [
    { lumps: round, look: { ...WALL, crease: 0.45, creaseWidth: 0.35, under: 0.6, underFrom: -0.3, underTo: 0.7, blend: 0.25, contact: 0.15 }, from: 0, to: up + 0.065 },
    { lumps: hollow, look: { ...WALL, fillet: 0.35, crease: 0.45, creaseWidth: 0.16, under: 0, blend: 0.25, contact: 0.3, contactWidth: 0.07 } },
  ];
  p.seats.forEach((s, i) => {
    // a round pad of nine plump balls, drawn in by a button in the middle
    const top = p.cushion;
    masses.push({
      lumps: [
        ball('seat', [s.x, top - 0.085, s.z], [p.pad * 0.8, 0.07, p.pad * 0.8], { bump: 0, seed: i }),
        ...ring({ n: 9, x: s.x, z: s.z, rx: p.pad * 0.62, rz: p.pad * 0.62, y: top - 0.075, r: [p.pad * 0.38, 0.078, p.pad * 0.38], paint: paintOf('seat'), seed: 80 + i, vary: 0.08, bump: 0.1 }),
      ],
      look: { ...SMALL, blend: 0.15, fillet: 0.4, crease: 0.5, creaseWidth: 0.28, under: 0.5, underFrom: -0.5, underTo: 0.5, contact: 0.25, contactWidth: 0.03 },
    });
    masses.push({ lumps: [ball('mat', [s.x, top - 0.012, s.z], [p.pad * 0.17, 0.026, p.pad * 0.17], { bump: 0 })], look: CLEAN });
  });
  return masses;
}

/** The turning pole: a straight fat one, its stripes of one width climbing round it, each a row of balls; a collar at each end and a round head. */
function spindle(): Mass[] {
  const h = SPOTS.puff.pole;
  const R = 0.15;
  const head = 0.125;
  const from = 0.06;
  const to = h - head * 1.75;
  const collar = (y: number, r: number, seed: number): Mass => ({
    lumps: [ball('cocoa', [0, y, 0], [r, 0.05, r], { detail: 3, bump: 0.05, seed })],
    look: { ...SMALL, crease: 0, under: 0.35 },
  });
  const masses: Mass[] = [collar(from - 0.005, R * 1.28, 91), collar(to, R * 1.06, 92)];
  masses.push({ lumps: [ball('straw', [0, h - head, 0], head, { bump: 0.1 })], look: { ...CLEAN, under: 0.35, underFrom: -0.8, underTo: 0.3 } });
  const stripes: Paint[] = ['candy', 'cream', 'mist', 'cream'];
  const steps = 11;
  stripes.forEach((paint, k) => {
    const lumps: Lump[] = [];
    for (let i = 0; i < steps; i++) {
      const u = (i + 0.5) / steps;
      const a = (k / stripes.length) * Math.PI * 2 + u * Math.PI * 2 * 1.1;
      const y = from + u * (to - from);
      lumps.push(ball(paint, [Math.sin(a) * R * 0.5, y, Math.cos(a) * R * 0.5], [R * 0.6, ((to - from) / steps) * 1.15, R * 0.52], { turn: [0, a, 0], bump: 0.1, seed: k * 20 + i }));
    }
    masses.push({ lumps, look: { ...SMALL, blend: 0.15, under: 0, crease: 0.2, creaseWidth: 0.3, fillet: 0.7, contact: 0.14, contactWidth: 0.02 }, from: 0, to: h });
  });
  return masses;
}

// ----- the cake

const CAKE = SPOTS.puff.cake;

function plate(): Mass {
  const r = 0.09;
  return {
    lumps: [
      ball('plate', [0, -0.02, 0], [CAKE.plate * 0.95, 0.032, CAKE.plate * 0.95], { bump: 0 }),
      ...ring({ n: 10, rx: CAKE.plate - r * 1.2, rz: CAKE.plate - r * 1.2, y: -0.012, r: [r * 1.2, 0.036, r * 1.2], paint: paintOf('plate'), seed: 101, vary: 0.05, bump: 0.05 }),
    ],
    look: { ...WALL, fillet: 0.7, crease: 0.3, creaseWidth: 0.3, under: 0.7, underFrom: -0.3, underTo: 0.6, blend: 0.1, contact: 0.5, contactWidth: 0.07 },
    from: -0.05,
    to: 0.024,
  };
}

/** The cake with what lies between the angles from .. from + arc eaten (radians, 0 = the front, towards +x). */
function cake(eaten: { from: number; arc: number } | null): Mass[] {
  const gone = (at: Vec3, slack = 0): boolean => {
    if (!eaten) return false;
    let a = Math.atan2(at[0], at[2]) - eaten.from;
    a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return a > slack && a < eaten.arc - slack;
  };
  const keep = (lumps: Lump[]): Lump[] => lumps.filter((l) => Math.hypot(l.at[0], l.at[2]) < 0.02 || !gone(l.at));
  const body: Lump[] = keep(ring({ n: 10, rx: 0.185, rz: 0.185, y: 0.13, r: [0.085, 0.105, 0.085], paint: paintOf('cream'), seed: 111, vary: 0.1, bump: 0.2 }));
  const icing: Lump[] = keep(ring({ n: 8, rx: 0.165, rz: 0.165, y: 0.265, r: [0.085, 0.062, 0.085], paint: paintOf('rose'), seed: 121, vary: 0.12, bump: 0.2, from: 0.2 }));
  const masses: Mass[] = [plate()];
  if (!eaten) {
    body.push(ball('cream', [0, 0.13, 0], [0.2, 0.11, 0.2], { bump: 0 }));
    icing.push(ball('rose', [0, 0.275, 0], [0.16, 0.055, 0.16], { bump: 0.1 }));
  } else {
    // what is left is sponge where it was bitten
    const mid = eaten.from + eaten.arc / 2 + Math.PI;
    const s: Lump[] = [];
    for (const side of [0, 1]) {
      const a = side === 0 ? eaten.from - 0.22 : eaten.from + eaten.arc + 0.22;
      for (let i = 0; i < 3; i++) s.push(ball('sponge', [Math.sin(a) * (0.05 + 0.065 * i), 0.12 + 0.035 * ((i + side) % 2), Math.cos(a) * (0.05 + 0.065 * i)], [0.065, 0.085, 0.065], { seed: side * 5 + i }));
    }
    s.push(ball('sponge', [Math.sin(mid) * 0.06, 0.13, Math.cos(mid) * 0.06], [0.1, 0.1, 0.1], { detail: 3 }));
    masses.push({ lumps: s, look: { ...SMALL, crease: 0.4 } });
    icing.push(ball('rose', [Math.sin(mid) * 0.08, 0.275, Math.cos(mid) * 0.08], [0.11, 0.05, 0.11], { bump: 0.1 }));
  }
  masses.push({ lumps: body, look: { ...WALL, under: 0.45, underFrom: -0.8, underTo: 0.6, contact: 0.4, contactWidth: 0.05 } });
  masses.push({ lumps: icing, look: { ...ROOF, under: 0.4, contact: 0.2, contactWidth: 0.04 } });
  const berryAt: Vec3 = [0.075, 0.375, -0.02];
  if (!gone(berryAt, -0.3)) {
    masses.push({ lumps: [ball('berry', berryAt, [0.075, 0.085, 0.075], { bump: 0.15 })], look: { ...CLEAN, under: 0.35 } });
    masses.push({ lumps: ring({ n: 5, x: berryAt[0], z: berryAt[2], rx: 0.03, rz: 0.03, y: berryAt[1] + 0.078, r: [0.026, 0.014, 0.026], paint: paintOf('leaf'), seed: 131, bump: 0 }), look: CLEAN });
  }
  return masses;
}

function crumbs(): Mass[] {
  const bits: [number, number, number, Paint][] = [[-0.09, -0.06, 0.036, 'sponge'], [0.12, 0.02, 0.027, 'sponge'], [-0.03, 0.13, 0.024, 'rose'], [0.06, -0.14, 0.02, 'sponge'], [0.16, 0.13, 0.018, 'sponge'], [0.02, 0.03, 0.02, 'cream']];
  return [plate(), ...bits.map(([x, z, r, paint], i): Mass => ({ lumps: [ball(paint, [x, 0.055 + r * 0.5, z], [r, r * 0.8, r], { seed: i })], look: CLEAN }))];
}

function candle(): Mass[] {
  const h = CAKE.candle.h;
  const lumps: Lump[] = [];
  const n = 4;
  for (let i = 0; i < n; i++) lumps.push(ball(i % 2 === 0 ? 'mist' : 'cream', [0, ((i + 0.5) / n) * h, 0], [0.034, (h / n) * 0.68, 0.034], { bump: 0 }));
  return lumps.map((l): Mass => ({ lumps: [l], look: { ...CLEAN, under: 0.15 } }));
}

/** The candle's flame, its foot at the origin. */
function flame(): Mass[] {
  return [
    { lumps: [ball('flame', [0, 0.045, 0], [0.045, 0.05, 0.045], { bump: 0 }), ball('flame', [0.004, 0.095, 0], [0.03, 0.05, 0.03], { bump: 0 }), ball('flame', [0.012, 0.145, 0], [0.013, 0.035, 0.013], { bump: 0 })], look: { ...CLEAN, fillet: 1, crease: 0, under: 0 } },
    { lumps: [ball('glow', [0, 0.045, 0.028], [0.022, 0.034, 0.024], { bump: 0 })], look: CLEAN },
  ];
}

/** A party hat about 1 wide, its brim at the origin. */
function hat(): Mass[] {
  const masses: Mass[] = [];
  const rows: readonly [y: number, r: number, paint: Paint][] = [
    [0.08, 0.44, 'rose'],
    [0.36, 0.35, 'cream'],
    [0.62, 0.26, 'rose'],
    [0.85, 0.17, 'cream'],
  ];
  rows.forEach(([y, r, paint], i) => {
    masses.push({
      lumps: [ball(paint, [0, y, 0], [r * 0.95, 0.2, r * 0.95], { bump: 0, seed: i }), ...ring({ n: 8 - i, rx: r * 0.72, rz: r * 0.72, y, r: [r * 0.42, 0.17, r * 0.42], paint: paintOf(paint), seed: 140 + i, bump: 0.1 })],
      look: { ...SMALL, blend: 0.35, crease: 0.2, under: 0.12, contact: 0.15, contactWidth: 0.08 },
    });
  });
  masses.push({ lumps: [ball('straw', [0, 1.1, 0], 0.17, { bump: 0.3 })], look: CLEAN });
  return masses;
}

const MADE: Record<PuffThing, () => Mass[]> = {
  'house-1': () => house(0),
  'house-2': () => house(1),
  'house-3': () => house(2),
  'stand-1': () => stand(0),
  'stand-2': () => stand(1),
  'stand-3': () => stand(2),
  spindle,
  'cake-whole': () => cake(null).slice(1),
  'cake-bitten': () => cake({ from: -Math.PI * 0.88, arc: Math.PI * 0.64 }).slice(1),
  'cake-half': () => cake({ from: -Math.PI * 1.15, arc: Math.PI * 1.05 }).slice(1),
  plate: () => [plate()],
  'plate-empty': crumbs,
  candle,
  flame,
  hat,
};

/** The masses of a thing (tests). */
export function puffMasses(name: PuffThing): Mass[] {
  return MADE[name]();
}

const built = new Map<PuffThing, BufferGeometry>();
/** Made the first time it is asked for, then shared. */
export function puffThing(name: PuffThing): BufferGeometry {
  let g = built.get(name);
  if (!g) {
    g = lumpGeometry(MADE[name]());
    built.set(name, g);
  }
  return g;
}
