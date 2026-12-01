// The factory's yard: what stands round the lines. A low fat wall round the floor with a gate
// wherever a truck's road crosses it; the row of factory buildings along the back, in the same
// soft clay as everything on the floor: in its left corner the cloning machine (a house with three
// lamps on its roof and a fat pipe out of its front, down to the lambs' trough), then a boiler
// house, the main hall with a billboard on its roof, a gate house and a warehouse, and three
// fat chimneys behind; the chimneys' smoke, in paper puffs. The cloning machine shows its own
// level: a glowing vat on its roof for each (a new one springs up as it is bought), and its pipe's
// mouth puffs every time a lamb comes out of it. The grass and flowers under the
// paving, the meadow's cloud and its wool counter are not drawn.
import { DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import type { Scene } from 'three';
import type { Tune } from '../../config/tune';
import { addToScene } from '../../props/add';
import { factoryMaterial } from '../../props/factory-models';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import { mixHex } from '../../render/oklab';
import { readPop } from '../../factory/staged';
import { mulberry32 } from '../../world/layout';
import { level3State } from '../api';
import { LAYOUT } from '../layout';
import { lookLevel } from '../upgrades';
import type { Level3Layout, Pt } from '../layout';
import { buildClonePipe, pipeForm, pipeNumbers } from './clone-pipe';
import { buildClonePods, POD_DEEP, podRowGap, podSpots, STEP } from './clone-pods';
import { boxLoop } from './depot';
import { wayLine } from './path';
import type { Paints } from './paint';
import { roofBit } from './roof-bits';
import type { RoofBit } from './roof-bits';
import { createRowKit, rowBack } from './row';
import { buildRowShade } from './row-shade';
import type { ShadeBox } from './row-shade';
import { wobbleAt } from './wobble';
import { ball, band, block, hoop, placed, plate, post, turned } from './shapes';
import type { Kit } from './shapes';

/** The numbers that say how far the row stands back (the smoke goes with it; the billboard's picture does not). */
const BACK = ['level3scene.rowFade', 'level3scene.rowPale', 'level3scene.rowHaze'];

/** What draws the grass and the flowers. */
const GRASS_MESHES = ['grass cards', 'grass blades', 'grass shells', 'flowers'];

/** Where a road from a to b crosses the rectangle of half size (hx, hz) round the middle, if it does. */
export function wallCrossing(a: Pt, b: Pt, hx: number, hz: number): Pt | null {
  const inside = (p: Pt): boolean => Math.abs(p.x) < hx && Math.abs(p.z) < hz;
  if (inside(a) === inside(b)) return null;
  let best: Pt | null = null;
  let bestK = Infinity;
  const tryAt = (k: number): void => {
    if (!(k >= 0 && k <= 1) || k >= bestK) return;
    const p = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
    if (Math.abs(p.x) <= hx + 1e-6 && Math.abs(p.z) <= hz + 1e-6) {
      best = p;
      bestK = k;
    }
  };
  if (b.x !== a.x) for (const x of [-hx, hx]) tryAt((x - a.x) / (b.x - a.x));
  if (b.z !== a.z) for (const z of [-hz, hz]) tryAt((z - a.z) / (b.z - a.z));
  return best;
}

/** The stretches of a wall `length` long left standing between gates `wide` wide at these distances along it: [from, to] each. */
export function wallRuns(length: number, gates: readonly number[], wide: number): [number, number][] {
  const runs: [number, number][] = [];
  let from = 0;
  for (const g of [...gates].sort((p, q) => p - q)) {
    const to = g - wide / 2;
    if (to - from > 0.5) runs.push([from, to]);
    from = Math.max(from, g + wide / 2);
  }
  if (length - from > 0.5) runs.push([from, length]);
  return runs;
}

/** The most capsules the cloning machine's roof has room for (one a level). */
export const CLONE_VATS = 5;

/**
 * Where the cloning machine's capsules stand on its roof ([x, z] each, in the order they are
 * bought): `n` on a house whose middle is at x (`wide` across), each `vat` long, two abreast on
 * steps going back, the front pair `back` metres in from its front `front` (./clone-pods.ts).
 */
export function cloneVatSpots(x: number, _wide: number, front: number, back: number, n: number, vat: number): [number, number][] {
  return podSpots(x, front, back, n, vat).map((s): [number, number] => [s.x, s.z]);
}

/** How many of the cloning machine's `lamps` are lit at a level (1 ..) of the line's speed: one a level. */
export function lampsLit(level: number, lamps: number): number {
  return Math.max(1, Math.min(lamps, Math.round(level)));
}

/** How often the chimneys puff (seconds between) and how fast the smoke rises (m/s) at a level (1 ..) of the line's speed. */
export function smokePace(tune: Tune, level: number): { every: number; rise: number } {
  const up = Math.max(0, level - 1);
  return {
    every: tune.get('level3scene.smokeEvery') / (1 + tune.get('level3scene.smokeQuicker') * up),
    rise: tune.get('level3scene.smokeRise') * (1 + tune.get('level3scene.smokeFaster') * up),
  };
}

/**
 * The gates the trucks' routes go through (where the first and the last run of each crosses the
 * wall round the middle, half size hx by hz): one each kind comes in by, and the one both go out
 * by, only once.
 */
export function gatesOf(routes: Readonly<Record<string, readonly Pt[]>>, hx: number, hz: number): Pt[] {
  const out: Pt[] = [];
  for (const route of Object.values(routes)) {
    const n = route.length;
    for (const [a, b] of [
      [route[0], route[1]],
      [route[n - 2], route[n - 1]],
    ]) {
      const p = wallCrossing(a, b, hx, hz);
      if (p && !out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.01)) out.push(p);
    }
  }
  return out;
}

/** The wall round the floor as plain numbers: the stretches standing between the gates (their middle lines, each so thick with its cap), and the fat post at each end of one by a gate. */
export interface WallShape {
  runs: (readonly [number, number])[][];
  /** Half the wall's thickness with its cap (the widest it is). */
  half: number;
  posts: Pt[];
  /** A post's radius at its foot (the widest it is). */
  postR: number;
}

/** The wall a floor of half size (halfW, halfD) has, with a gate wherever one of these routes crosses it. */
export function wallShape(tune: Tune, routes: Readonly<Record<string, readonly Pt[]>>, halfW: number, halfD: number): WallShape {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.wallInset');
  const hx = halfW - num('wallInset');
  const hz = halfD - num('wallInset');
  const round = wayLine({
    points: [
      [0, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
      [-hx, -hz],
      [0, -hz],
    ],
    radius: 2.5,
  });
  const gates = gatesOf(routes, hx, hz).map((p) => round.nearest(p.x, p.z));
  const thick = num('wallThick');
  const spans = wallRuns(round.length, gates, num('gateWide'));
  const posts: Pt[] = [];
  spans.forEach(([from, to], i) => {
    // (not at the seam on the far side)
    if (i !== 0) posts.push(round.at(from));
    if (i !== spans.length - 1) posts.push(round.at(to));
  });
  return {
    runs: spans.map(([from, to]) => round.walk(3, from, to, 0.6).map((p) => [p.x, p.z] as const)),
    half: thick / 2 + 0.12,
    posts: posts.map((p) => ({ x: p.x, z: p.z })),
    postR: thick * 0.95,
  };
}

export interface Yard {
  /** `speed`: the line's speed level (1 ..): the lamps lit, how thick the smoke is. */
  step(dt: number, now: number, speed: number): void;
  /** Every model of the row is in (or could not be read). */
  readonly loaded: boolean;
}

/** Where the yard's row stands, as built last (read only: for what happens on the floor at the end). */
export interface YardSpots {
  /** The row's front wall and back (z, metres), and how high its plain houses are. */
  front: number;
  back: number;
  rowHigh: number;
  /** The chimneys: the middle of each mouth (x, top, z). */
  chimneys: [number, number, number][];
  /** The doors in the row's fronts: their middle (x), how wide and high. */
  doors: { x: number; w: number; h: number }[];
  /** Each house's roof: its outline and the height of its top (where a thing stands on it). */
  roofs: { x0: number; x1: number; z0: number; z1: number; top: number }[];
  /** The feet of what stands up on and over the roofs (the little things, the piers, the billboard, the vats, the chimneys). */
  roofThings: { x0: number; x1: number; z0: number; z1: number }[];
}
let builtSpots: YardSpots | null = null;
/** The row as yardParts last laid it out (null before). */
export function yardSpots(): Readonly<YardSpots> | null {
  return builtSpots;
}

/** The yard, in parts: cut only between two of its builds (run to its end at once as the level is installed; ./index.ts level3SceneParts). */
export function* yardParts(scene: Scene, tune: Tune, layout: Pick<Level3Layout, 'clone' | 'trough'>, _kit: Kit, paints: Paints): Generator<string, Yard, void> {
  // (the floor's shared kit is not used here any more: everything of the row is in the row's own paints)
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.wallInset');
  const halfW = tune.get('world.width') / 2;
  const halfD = tune.get('world.depth') / 2;

  for (const name of GRASS_MESHES) {
    const o = scene.getObjectByName(name);
    if (o) o.visible = false;
  }
  // no cloud over this floor (the chimneys' smoke is the only thing in its sky), and the meadow's
  // wool counter is not this level's: both are still built with the rest of the page, and left out
  // here (the counter shows and hides itself every tick, so it is hidden from above)
  const sky = scene.getObjectByName('clouds');
  if (sky) sky.visible = false;
  const counter = scene.getObjectByName('wool-counter');
  if (counter) {
    const holder = new Group();
    holder.name = 'level3-hidden';
    holder.visible = false;
    scene.add(holder);
    holder.add(counter);
  }

  // ----- the wall: round the floor from the middle of its far side, a gate where a road crosses
  const high = num('wallHeight');
  const thick = num('wallThick');
  const wall = wallShape(tune, LAYOUT.routes, halfW, halfD);
  // (the wall, its posts, the row of buildings and the chimneys: their own materials, their
  // fronts lit a tone up, their outlines pushed about by hand; nothing pushed into a gate, see ./row.ts)
  const gates = gatesOf(LAYOUT.routes, halfW - num('wallInset'), halfD - num('wallInset')).map((g) => [g.x, g.z] as const);
  const row = createRowKit(tune, { wobble: true, clay: true, clear: gates });
  for (const points of wall.runs) {
    row.add('brick', band({ points, half: thick / 2, y0: 0, y1: high, round: 0.3, ends: 'round' }));
    row.add('cream', band({ points, half: thick / 2 + 0.12, y0: high - 0.08, y1: high + 0.3, round: 0.19, ends: 'round' }));
  }
  // a fat post at each end that stands by a gate
  for (const p of wall.posts) {
    row.add('cream', post(thick * 0.95, num('postHeight')), placed(p.x, 0, p.z));
    row.add('yellow', ball(thick * 0.62, num('postHeight') + thick * 0.3), placed(p.x, 0, p.z));
  }

  // ----- the row of buildings: fat blocks with their backs on one line, a cream roof slab on each
  const back = -halfD + num('rowBack');
  const deep = num('rowDeep');
  const rowHigh = num('rowHigh');
  const front = back + deep;
  const spots: YardSpots = { front, back, rowHigh, chimneys: [], doors: [], roofs: [], roofThings: [] };
  builtSpots = spots;
  /** Each house's foot and height, for the shadow the row throws on the floor. */
  const boxes: ShadeBox[] = [];
  const house = (x0: number, x1: number, h: number, d: number, paint: 'brick' | 'brickDeep'): void => {
    boxes.push({ x0, x1, z0: back, z1: back + d, high: h });
    spots.roofs.push({ x0, x1, z0: back, z1: back + d, top: h + 0.3 });
    row.add(paint, block(x1 - x0, h, d, 0.7), placed((x0 + x1) / 2, 0, back + d / 2), { front: true });
    // the plinth it stands on: a low dark step a little proud of its walls
    const [plinth, out] = [num('plinthHigh'), num('plinthOut')];
    if (plinth > 0) row.add('grey', block(x1 - x0 + out * 2, plinth, d + out * 2, Math.min(0.3, plinth / 2)), placed((x0 + x1) / 2, 0, back + d / 2));
    // its roof: a dark flat, a fat cream rim round it
    row.add('grey', block(x1 - x0 - 0.5, 0.5, d - 0.5, 0.2), placed((x0 + x1) / 2, h - 0.2, back + d / 2));
    row.add('cream', band({ points: boxLoop((x0 + x1) / 2, back + d / 2, (x1 - x0) / 2 - 0.1, d / 2 - 0.1, 0, 0.9), half: 0.42, y0: h - 0.35, y1: h + 0.5, round: 0.3, closed: true }));
  };
  /** A big round window in a front wall: a dark pane in a fat cream ring. */
  const facing = new Matrix4().makeRotationX(Math.PI / 2);
  const windowAt = (x: number, y: number, z: number, r: number): void => {
    row.add('grey', plate(r, 0.3), placed(x, y, z - 0.12).multiply(facing));
    row.add('cream', hoop(r, 0.42, 0), placed(x, y, z + 0.1).multiply(facing));
  };
  /** A big door: a dark panel with a round top, in the front wall. */
  const doorAt = (x: number, w: number, h: number, z: number): void => {
    spots.doors.push({ x, w, h });
    row.add('grey', block(w, h + 1.5, 0.5, Math.min(w / 2, 1.6)), placed(x, -1.5, z));
  };
  // the cloning machine, in the left corner: a little deeper than the rest, three lamps on its roof
  const clone = layout.clone;
  const cloneW = num('cloneWide');
  const cloneFront = clone.z + num('cloneDeep') / 2;
  house(clone.x - cloneW / 2, clone.x + cloneW / 2, num('cloneHigh'), cloneFront - back, 'brickDeep');
  // its capsules: one on its roof for each level of the cloning machine, each the second level's
  // cloning machine, smaller (./clone-pods.ts); those not bought yet are not there. They stand on
  // three steps, each pair higher than the one before it, so none hides another.
  const feel = (k: string): number => tune.get(`level3feel.${k}` as 'level3feel.vatWide');
  const podLong = feel('vatWide');
  const podDeep = POD_DEEP * podLong;
  const podAt = podSpots(clone.x, cloneFront, feel('vatBack'), CLONE_VATS, podLong);
  const roofTop = num('cloneHigh') + 0.3;
  const steps = Math.max(...podAt.map((s) => s.step)) + 1;
  const standBack = cloneFront - feel('vatBack') - (steps - 1) * podRowGap(podLong) - podDeep / 2 - 0.3;
  // (as wide as the house: it lies on the roof's rim, the capsules' ends over it)
  const standWide = cloneW + 0.1;
  for (let k = 0; k < steps; k++) {
    // (each step from its own front edge to the back of the stand; the higher ones stand in the lower)
    const edge = cloneFront - feel('vatBack') - k * podRowGap(podLong) + podDeep / 2 + 0.2;
    row.add('cream', block(standWide, STEP.first + k * STEP.rise, edge - standBack, 0.2), placed(clone.x, roofTop, (edge + standBack) / 2));
  }
  spots.roofThings.push({ x0: clone.x - standWide / 2, x1: clone.x + standWide / 2, z0: standBack, z1: cloneFront - feel('vatBack') + podDeep / 2 + 0.2 });
  const pop = { ...readPop(tune), over: tune.get('level3feel.popOver') };
  yield 'yard-row';
  const pods = buildClonePods(
    scene,
    tune,
    // (the stand is pushed up or down with the row's outline: so much at the most)
    podAt.map((s) => {
      const y = roofTop + STEP.first + s.step * STEP.rise;
      return { x: s.x, y: y - 0.02 + wobbleAt(s.x, y, s.z, num('rowWobbleSize'))[1] * num('rowWobble'), z: s.z };
    }),
    podLong,
    pop,
  );
  // the pipe: down the machine's front over the far end of the trough; it kicks once for every lamb out of it (./clone-pipe.ts)
  const pipeAs = pipeNumbers(tune, layout.trough.from.x, cloneFront);
  const pipe = buildClonePipe(scene, tune, paints, pipeAs);
  // (the ring in the wall it comes out of, round its top; it stands still: the pipe is what moves)
  const pipeIs = pipeForm(pipeAs);
  yield 'yard-pods';
  const ring = new Mesh(hoop(pipeIs.r + 0.22, 0.4, 0), paints.of('cream'));
  ring.name = 'level3-clone-ring';
  ring.position.set(pipeIs.x, pipeIs.top - pipeIs.r, cloneFront + 0.05);
  ring.quaternion.setFromRotationMatrix(facing);
  addToScene(scene, ring, { cast: true, receive: true });
  // (where the lambs come out, for what looks for the machine's mouth: just under the pipe's mouth, where a lamb is first seen)
  const mouth = new Group();
  mouth.name = 'level3-clone-mouth';
  mouth.position.set(pipeIs.x, pipeIs.mouth - 0.5, pipeIs.z);
  scene.add(mouth);
  /** The newest lamb the machine has made (ids only go up): a higher one is a lamb out. */
  let lambHad: number | null = null;
  // the boiler house, the main hall, the gate house, the warehouse
  const x0 = clone.x + cloneW / 2 + 0.5;
  const hallX = num('hallX');
  const hallW = num('hallWide');
  const x3 = halfW - num('rowRight');
  const gateX = hallX + hallW / 2 + 0.5 + (x3 - hallX - hallW / 2 - 1) * 0.42;
  // (drawn up in line: the four fronts on one line, the roofs at two heights only (the hall's
  // and the plain houses'), every window's middle and every door's top at one height. Fronts
  // half a metre apart and roofs a metre apart read as a row that would not stand straight.)
  const windowHigh = rowHigh * 0.55;
  const doorHigh = 3.2;
  house(x0, hallX - hallW / 2 - 0.5, rowHigh, deep, 'brick');
  for (const u of [0.25, 0.5, 0.75]) windowAt(x0 + (hallX - hallW / 2 - 0.5 - x0) * u, windowHigh, front, 1.15);
  house(hallX - hallW / 2, hallX + hallW / 2, rowHigh + 1.2, deep, 'brickDeep');
  for (const side of [-1, 1]) {
    row.add('brick', block(hallW * 0.24, 2.2, deep * 0.8, 1.05), placed(hallX + side * hallW * 0.34, rowHigh + 1.4, back + deep / 2), { front: true });
    spots.roofThings.push({ x0: hallX + side * hallW * 0.34 - hallW * 0.12, x1: hallX + side * hallW * 0.34 + hallW * 0.12, z0: back + deep * 0.1, z1: back + deep * 0.9 });
    windowAt(hallX + side * hallW * 0.3, windowHigh, front, 1.3);
  }
  doorAt(hallX, 3.4, doorHigh, front - 0.05);
  house(hallX + hallW / 2 + 0.5, gateX, rowHigh, deep, 'brick');
  doorAt((hallX + hallW / 2 + 0.5 + gateX) / 2, 4.6, doorHigh, front - 0.05);
  house(gateX + 0.5, x3, rowHigh, deep, 'brickDeep');
  for (const u of [0.3, 0.7]) doorAt(gateX + 0.5 + (x3 - gateX - 0.5) * u, 3.2, doorHigh, front - 0.05);
  row.add('cream', block((x3 - gateX - 0.5) * 0.8, 0.5, 2, 0.24), placed(gateX + 0.5 + (x3 - gateX - 0.5) / 2, rowHigh * 0.72, front + 0.7));

  // ----- the little things on the roofs: on the slab's top (h + 0.3), a little behind its middle
  // (pushed with the roofs they stand on)
  const bits = createRowKit(tune, { wobble: true, clay: true });
  const roofAt = (kind: RoofBit, wideKey: string, atKey: string, xa: number, xb: number, h: number, d: number, turn = 0): void => {
    const x = xa + (xb - xa) * num(atKey);
    const z = back + d / 2 - num('roofBitsBack');
    // (the cowl's mouth reaches out past its foot: a little more room round it)
    const reach = num(wideKey) * (kind === 'cowl' ? 0.65 : 0.5);
    spots.roofThings.push({ x0: x - reach, x1: x + reach, z0: z - reach, z1: z + reach });
    // (no pane at all when it is off: a grey one sank into the grey roof)
    const pane = num('roofSkyPane') >= 0.5;
    for (const b of roofBit(kind, num(wideKey), (num('boilerCowlTilt') * Math.PI) / 180)) {
      if (kind === 'skylight' && b.paint === 'blue' && !pane) continue;
      bits.add(b.paint, b.shape, placed(x, h + 0.3, z, turn).multiply(b.at));
    }
  };
  const boilerX1 = hallX - hallW / 2 - 0.5;
  roofAt('cowl', 'boilerCowlWide', 'boilerCowlAt', x0, boilerX1, rowHigh, deep, (num('boilerCowlTurn') * Math.PI) / 180);
  roofAt('vent', 'boilerVentWide', 'boilerVentAt', x0, boilerX1, rowHigh, deep);
  roofAt('skylight', 'gateSkyWide', 'gateSkyAt', hallX + hallW / 2 + 0.5, gateX, rowHigh, deep);
  roofAt('tank', 'wareTankWide', 'wareTankAt', gateX + 0.5, x3, rowHigh, deep);
  roofAt('vent', 'wareVentWide', 'wareVentAt', gateX + 0.5, x3, rowHigh, deep);
  const roofBits = new Group();
  roofBits.name = 'level3-roof-bits';
  scene.add(roofBits);
  yield 'yard-roof';
  bits.build(roofBits, 'level3-roof-bits');
  roofBits.visible = tune.get('level3scene.roofBits');
  tune.onChange((path) => {
    if (path === 'level3scene.roofBits') roofBits.visible = tune.get('level3scene.roofBits');
  });

  // the three chimneys behind: fat, a little thinner towards the top, two cream bands and a dark rim
  const chimneyHigh = num('chimneyHigh');
  const chimneyR = num('chimneyWide') / 2;
  const chimneys: [number, number, number][] = [x0 + 2.2, x0 + 8.6, hallX + hallW * 0.36].map((x) => [x, chimneyHigh, back - 1.6]);
  spots.chimneys = chimneys.map(([x, y, z]) => [x, y, z]);
  for (const [x, , z] of chimneys) {
    spots.roofThings.push({ x0: x - chimneyR, x1: x + chimneyR, z0: z - chimneyR, z1: z + chimneyR });
    row.add('brick', turned([[0, 0], [chimneyR, 0], [chimneyR * 0.74, chimneyHigh - 0.5], [chimneyR * 0.74, chimneyHigh], [chimneyR * 0.5, chimneyHigh], [chimneyR * 0.5, chimneyHigh - 0.6], [0, chimneyHigh - 0.6]], 22), placed(x, 0, z));
    for (const u of [0.42, 0.74]) row.add('cream', hoop(chimneyR * (1 - 0.26 * u) + 0.05, 0.75, chimneyHigh * u), placed(x, 0, z));
    row.add('grey', hoop(chimneyR * 0.74 + 0.08, 0.6, chimneyHigh - 0.1), placed(x, 0, z));
  }

  // the billboard on the main hall's roof, held up over its two brick piers on two fat stubs: a
  // deep-brick board, a fat cream rim round its front, the happy sheep's picture in it, fat yellow
  // bulbs all round
  const piersTop = rowHigh + 1.4 + 2.2;
  const lift = num('billboardLift');
  const boardW = num('billboardWide');
  const boardH = num('billboardHigh');
  const boardD = num('billboardDeep');
  // (its front flush with the piers' fronts, so they do not hide its lower edge)
  const boardZ = back + deep / 2 + deep * 0.4 - num('billboardDeep') / 2;
  const boardFront = boardZ + boardD / 2;
  spots.roofThings.push({ x0: hallX - boardW / 2, x1: hallX + boardW / 2, z0: boardZ - boardD / 2, z1: boardFront });
  const boardMid = piersTop + lift + boardH / 2;
  for (const side of [-1, 1]) row.add('cream', block(1.3, lift + 0.4, boardD + 0.3, 0.35), placed(hallX + side * hallW * 0.34, piersTop - 0.2, boardZ));
  // (the board, its rim, stubs and bulbs in the row's own paints: as dark or as faded as the houses under them)
  row.add('brickDeep', block(boardW, boardH, boardD, 0.5), placed(hallX, piersTop + lift, boardZ));
  // (the rim: a closed band round the front, laid flat and stood up facing the camera)
  const standUp = new Matrix4().makeRotationX(Math.PI / 2);
  row.add('cream', band({ points: boxLoop(0, 0, boardW / 2 - 0.25, boardH / 2 - 0.25, 0, 0.5), half: 0.25, y0: 0, y1: 0.3, round: 0.15, closed: true }), placed(hallX, boardMid, boardFront - 0.05).multiply(standUp));
  // (on the rim's middle line: so many along the top and the bottom, corners included, and the sides as far apart)
  const bulbs = Math.max(2, Math.round(num('billboardBulbs')));
  const rimW = boardW - 0.5;
  const rimH = boardH - 0.5;
  const apart = rimW / (bulbs - 1);
  // (cream bulbs, yellow only at the four corners)
  const bulbAt = (x: number, y: number, corner = false): void => row.add(corner ? 'yellow' : 'cream', ball(num('bulbSize') / 2, 0), placed(hallX + x, boardMid + y, boardFront + 0.25));
  for (let i = 0; i < bulbs; i++) for (const y of [-rimH / 2, rimH / 2]) bulbAt(-rimW / 2 + i * apart, y, i === 0 || i === bulbs - 1);
  const sides = Math.max(0, Math.round(rimH / apart) - 1);
  for (let j = 1; j <= sides; j++) for (const x of [-rimW / 2, rimW / 2]) bulbAt(x, -rimH / 2 + (j * rimH) / (sides + 1));
  yield 'yard-bits';
  row.build(scene, 'level3-row');
  // the row's shadow on the floor before it, painted once (./row-shade.ts), inside the wall's line
  scene.add(buildRowShade(tune, boxes, halfW - num('wallInset'), halfD - num('wallInset')));
  let pending = 1;
  void new TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}props/l3-billboard.png`)
    .then((map) => {
      map.colorSpace = SRGBColorSpace;
      // (it faces the camera, so away from the sun: the ramp gave it its darkest tone, about two
      // thirds of the picture's own colours. Moved pictureLift up the ramp, it takes the sunny tone,
      // a little under white, as a thing in the sun; it does not glow.)
      const look = factoryMaterial(tune, map);
      const lift = (): void => look.set({ rampShift: tune.get('scene.rampShift') + num('pictureLift') });
      lift();
      tune.onChange((path) => {
        if (path.startsWith('scene.') || path === 'level3scene.pictureLift') lift();
      });
      const picture = new Mesh(new PlaneGeometry(num('pictureWide'), num('pictureHigh')), look.material);
      picture.name = 'level3-billboard';
      picture.position.set(hallX, boardMid, boardFront + 0.02);
      scene.add(picture);
    })
    .catch(() => {})
    .finally(() => pending--);

  // ----- smoke: paper puffs, a few round lumps each, that rise, drift, swell and shrink away
  const LUMPS = 240;
  const PER_PUFF = 4;
  // (faded with the row it rises from, smokeFade times as far)
  const thin = (hex: string): string => mixHex(hex, tune.get('level3scene.rowFadeTo'), rowBack(tune, num('chimneyHigh'), num('smokeFade')));
  const shade = (): { light: string; mid: string; dark: string } => ({ light: thin(tune.get('level3scene.smokeLight')), mid: thin(tune.get('level3scene.smokeMid')), dark: thin(tune.get('level3scene.smokeDark')) });
  const toon = createToon(tune, { ...PLAIN_LOOK, ...shade(), blend: 0.7 });
  tune.onChange((path) => {
    if (path.startsWith('level3scene.smoke') || BACK.some((p) => path.startsWith(p))) toon.set(shade());
  });
  const lumpsMesh = new InstancedMesh(new IcosahedronGeometry(1, 2), toon.material, LUMPS);
  lumpsMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  lumpsMesh.count = 0;
  lumpsMesh.frustumCulled = false;
  lumpsMesh.name = 'level3-smoke';
  addToScene(scene, lumpsMesh, { cast: false });
  interface Lump {
    x: number;
    y: number;
    z: number;
    ox: number;
    oy: number;
    oz: number;
    size: number;
    age: number;
    life: number;
    vx: number;
    vy: number;
  }
  const lumps: Lump[] = [];
  let next = 0;
  let seed = 1;
  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();
  return {
    get loaded() {
      return pending === 0 && pods.loaded;
    },
    step(dt, now, speed) {
      const st = level3State();
      // (drawn as the level it stands for: with three levels, the old first, third and fifth capsules)
      const level = st.lines.length === 0 ? 1 : st.upgrades.clone.level;
      const cloneLevel = lookLevel('clone', level);
      const have = Math.max(1, Math.min(CLONE_VATS, Math.round(cloneLevel)));
      // a lamb out (a newer one in the trough than any before): the pipe kicks, once for each
      const newest = st.trough.lambs.reduce((most, l) => Math.max(most, l.id), -1);
      const out = lambHad !== null && newest > lambHad;
      lambHad = Math.max(lambHad ?? -1, newest);
      pipe.step(dt, now, out, st.stations.clone.left, st.stations.clone.blocked);
      // its capsules: one for each of its levels (a new one springs up out of the roof); the lamb that came out was the next one's
      pods.step(dt, now, have, out, tune.get(`level3.cloneEvery${level}` as 'level3.cloneEvery1'), st.stations.clone.left, st.stations.clone.blocked);
      const pace = smokePace(tune, speed);
      const from = chimneys;
      if (from.length > 0) {
        if (next <= 0) next = now;
        while (now >= next) {
          const rand = mulberry32(seed++);
          for (const [x, y, z] of from) {
            const r = num('smokeSize') * 0.35;
            for (let i = 0; i < PER_PUFF; i++) {
              if (lumps.length >= LUMPS) lumps.shift();
              const a = (i / PER_PUFF) * Math.PI * 2 + rand() * 0.8;
              lumps.push({
                x,
                y,
                z,
                ox: i === 0 ? 0 : Math.cos(a) * r * 0.7,
                oy: i === 0 ? r * 0.2 : (rand() - 0.4) * r * 0.6,
                oz: i === 0 ? 0 : Math.sin(a) * r * 0.5,
                size: r * (i === 0 ? 1 : 0.6 + rand() * 0.3),
                age: -rand() * 0.06,
                life: num('smokeLife') * (0.85 + rand() * 0.3),
                vx: num('smokeDrift') * (0.8 + rand() * 0.4),
                vy: pace.rise * (0.85 + rand() * 0.3),
              });
            }
          }
          next += Math.max(0.05, pace.every);
        }
      }
      let n = 0;
      for (let i = lumps.length - 1; i >= 0; i--) {
        const l = lumps[i];
        l.age += dt;
        if (l.age >= l.life) {
          lumps.splice(i, 1);
          continue;
        }
        if (l.age <= 0) continue;
        const u = l.age / l.life;
        // slows as it rises
        l.x += l.vx * dt;
        l.y += l.vy * (1 - 0.55 * u) * dt;
      }
      for (const l of lumps) {
        if (l.age <= 0) continue;
        const u = l.age / l.life;
        // swells fast at the start, holds, then shrinks away (no see-through: paper)
        const grow = Math.min(1, u / 0.18);
        const size = l.size * (0.35 + 0.65 * (1 - (1 - grow) ** 2)) * (1 + 0.9 * u) * (u > 0.7 ? 1 - ((u - 0.7) / 0.3) ** 2 : 1);
        const spread = 1 + 1.4 * u;
        p.set(l.x + l.ox * spread, l.y + l.oy * spread, l.z + l.oz * spread);
        s.setScalar(Math.max(1e-4, size));
        lumpsMesh.setMatrixAt(n++, m4.compose(p, q, s));
      }
      lumpsMesh.count = n;
      lumpsMesh.instanceMatrix.needsUpdate = true;
    },
  };
}
