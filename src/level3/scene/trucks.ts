// The trucks that take the goods away, on the third level's floor (only with ?dev=level3; built
// by ./depot.ts). Each kind of truck drives its own one-way route (layout.routes): in at its gate,
// down or up beside its store, where it stands in the yellow frame of its bay while a short sloping
// belt off the store's rim drops the goods into its open back, then on round and out by the gate in
// the middle. Where a truck is, what it is doing and how much it has on are the line's own state
// (../api.ts Level3Truck): the rules move it along the route's corner points; here its front and
// back wheels follow them, so it swings round each corner with its nose turned the way the road goes
// (the road itself is drawn with its corners rounded), and when the rules have sold it at the
// route's end it drives on out of the picture.
//
// Three sizes (a pickup, an open truck with high sides, a lorry), each a model with an open back
// (public/props/l3-truck-*.glb, TRUCK_SIZES): its body in the floor's blue for the wool and red for
// the cans, its wheels turning as it goes. Until a model is in, a clay stand-in of the same size.
import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, SRGBColorSpace, Vector3 } from 'three';
import type { Material, MeshStandardMaterial, Object3D, Scene } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Tune } from '../../config/tune';
import { popAt } from '../../factory/stage';
import { readPop } from '../../factory/staged';
import { addToScene } from '../../props/add';
import { factoryMaterial } from '../../props/factory-models';
import type { Level3State, Level3Truck, TruckName } from '../api';
import { LAYOUT, routeAt, routeLength } from '../layout';
import type { Level3Layout, Pose, Pt, StorePlace } from '../layout';
import { beltMarks, chevron, kerb, markMatrix } from './belt-trim';
import { boxLoop } from './depot';
import type { Paints } from './paint';
import { wayLine } from './path';
import type { WayLine } from './path';
import { buildCargo, cameraSpot, cargoAt, cargoSize } from './cargo';
import { stackAcrossOf, stackOf } from './goods';
import { createLoading, drawTrucks, startVariant } from './loading';
import { floorBeltOf, STORE_FLOOR } from './store-gates';
import { turnAt } from './store-flow';
import { bigScale, isBigTag } from '../big-look';
import { noteTruckOut } from '../shown-bank';
import { noteTruckAtBay } from '../bay-drawn';
import { bounce } from '../../stations/curves';
import { drawnLoad, hitLoad, leaveVariant, loadVariant, mayDriveOff, pressFor, pressPart, stepLoad } from './load-press';
import type { BodyPress, LoadPress, LoadPressTune, PartPose } from './load-press';
import type { DrawnTruck, LoadTruck } from './loading';
import { band, block, createKit, placed, plate, post } from './shapes';

export const TRUCK_KINDS: readonly TruckName[] = ['wool', 'cans'];

/** A size of truck: its model, how long, wide and high it is, its open back, its wheels. */
export interface TruckSize {
  /** The model in public/props/: metres, y up, its cab towards +x, its middle on the ground at the origin. */
  file: string;
  long: number;
  wide: number;
  high: number;
  /** Its open back, inside (along the truck from its tail, + to the front): where it begins, how long and wide, how high its floor and the top of its sides. */
  back: { tail: number; long: number; wide: number; floor: number; top: number };
  /** Its wheels' radius. */
  wheel: number;
}

/** The three sizes, levels 1 to 3 of the trucks' size (the numbers measured off the models: they change with them). */
export const TRUCK_SIZES: readonly TruckSize[] = [
  { file: 'l3-truck-1.glb', long: 5.5, wide: 2.4, high: 2.36, back: { tail: -2.48, long: 2.45, wide: 1.88, floor: 1.11, top: 1.6 }, wheel: 0.5 },
  { file: 'l3-truck-2.glb', long: 7, wide: 2.8, high: 2.62, back: { tail: -3.22, long: 4.0, wide: 2.27, floor: 1.21, top: 1.78 }, wheel: 0.55 },
  { file: 'l3-truck-3.glb', long: 9.5, wide: 3.1, high: 2.82, back: { tail: -4.47, long: 6.8, wide: 2.58, floor: 1.31, top: 1.88 }, wheel: 0.6 },
];

/** The size of truck at a level (1 .. 3). */
export function truckSize(level: number): TruckSize {
  return TRUCK_SIZES[Math.max(0, Math.min(TRUCK_SIZES.length - 1, Math.round(level) - 1))];
}

// ----- the road, as plain numbers

/** A route's road: its corner points with the corners rounded, run on `out` metres past both ends (off the map), and how far along it the route's own start is. */
export interface Road {
  way: WayLine;
  /** Metres along `way` where the route (s = 0) begins. */
  from: number;
  route: readonly Pt[];
  length: number;
  /** Metres along the route and the same spot along `way`, at each end of each rounded corner (in order; on from the last with both alike). */
  knots: [number, number][];
}

export function roadOf(route: readonly Pt[], round: number, out: number): Road {
  const a = route[0];
  const b = route[1];
  const y = route[route.length - 2];
  const z = route[route.length - 1];
  const la = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const lz = Math.hypot(z.x - y.x, z.z - y.z) || 1;
  const points: [number, number][] = [
    [a.x - ((b.x - a.x) / la) * out, a.z - ((b.z - a.z) / la) * out],
    ...route.slice(1, -1).map((p): [number, number] => [p.x, p.z]),
    [z.x + ((z.x - y.x) / lz) * out, z.z + ((z.z - y.z) / lz) * out],
  ];
  const way = wayLine({ points, radius: round });
  const road: Road = { way, from: way.nearest(a.x, a.z), route, length: routeLength(route), knots: [] };
  // (each corner cut back as far as the way rounds it: as much of the runs either side as its
  // radius needs, no more than half of each, all of the first and the last)
  road.knots.push([0, road.from]);
  let at = 0;
  for (let i = 1; i < route.length - 1; i++) {
    const p = route[i - 1];
    const q = route[i];
    const r = route[i + 1];
    const inLen = Math.hypot(q.x - p.x, q.z - p.z);
    const outLen = Math.hypot(r.x - q.x, r.z - q.z);
    at += inLen;
    const turn = Math.atan2((q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x), (q.x - p.x) * (r.x - q.x) + (q.z - p.z) * (r.z - q.z));
    const tan = Math.tan(Math.abs(turn) / 2);
    if (!(tan > 1e-6)) continue;
    const cut = Math.min(round * tan, i === 1 ? inLen + out : inLen / 2, i === route.length - 2 ? outLen + out : outLen / 2);
    for (const k of [at - cut, at + cut]) {
      const spot = routeSpot(road, k);
      road.knots.push([k, way.nearest(spot.x, spot.z)]);
    }
  }
  return road;
}

/** How far along the drawn road a spot `s` metres along the route is: the same on the straight runs, a rounded corner taken evenly. */
function alongRoad(road: Road, s: number): number {
  const k = road.knots;
  if (s <= k[0][0]) return k[0][1] + (s - k[0][0]);
  for (let i = 1; i < k.length; i++) {
    if (s <= k[i][0]) {
      const [s0, u0] = k[i - 1];
      const [s1, u1] = k[i];
      return s1 - s0 > 1e-9 ? u0 + ((s - s0) / (s1 - s0)) * (u1 - u0) : u1;
    }
  }
  const [sl, ul] = k[k.length - 1];
  return ul + (s - sl);
}

/** Where on the map a spot `s` metres along the route is (before its start and past its end: on along its first and last run). */
function routeSpot(road: Road, s: number): Pt {
  const r = road.route;
  if (s < 0) {
    const a = r[0];
    const b = r[1];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: a.x + ((b.x - a.x) / l) * s, z: a.z + ((b.z - a.z) / l) * s };
  }
  if (s > road.length) {
    const y = r[r.length - 2];
    const z = r[r.length - 1];
    const l = Math.hypot(z.x - y.x, z.z - y.z) || 1;
    return { x: z.x + ((z.x - y.x) / l) * (s - road.length), z: z.z + ((z.z - y.z) / l) * (s - road.length) };
  }
  return routeAt(r, s);
}

/**
 * Where a truck `long` metres long stands with its middle `s` metres along its route, and the way
 * it faces: its front and back wheels both on the road as it is drawn (its corners rounded), so it
 * swings round a corner the way the road goes, never turning on the spot or swinging its tail out.
 * (The rules count along the route's corner points; a spot there is the nearest on the road.)
 */
export function truckPose(road: Road, s: number, long: number): Pose {
  const at = alongRoad(road, s);
  const half = long * 0.32;
  const f = road.way.at(at + half);
  const b = road.way.at(at - half);
  return { x: (f.x + b.x) / 2, z: (f.z + b.z) / 2, turn: Math.atan2(f.x - b.x, f.z - b.z) };
}

// ----- what goes in a truck's open back

/**
 * The spots goods lie at in a truck's back, in the order it is filled (truck's own metres: x across,
 * y up from the ground, z along, + to the front): rows of `size` across and along, `layers` deep;
 * with the things' height `high`, a layer on top of the one under it, and no more layers than stand
 * at most `over` of a thing over its sides.
 */
export function backSpots(t: TruckSize, size: number, layers: number, high = 0, over = 0.5): [number, number, number][] {
  const back = t.back;
  const step = high > 0 ? high : size * 0.9;
  while (high > 0 && layers > 1 && back.floor + (layers - 1) * step + high > back.top + high * over + 1e-9) layers--;
  const across = Math.max(1, Math.floor((back.wide - 0.1) / size));
  const along = Math.max(1, Math.floor((back.long - 0.1) / size));
  const out: [number, number, number][] = [];
  for (let l = 0; l < layers; l++) {
    for (let j = 0; j < along; j++) {
      for (let i = 0; i < across; i++) {
        out.push([(i + 0.5 - across / 2) * ((back.wide - 0.1) / across), back.floor + l * step, back.tail + 0.05 + (j + 0.5) * ((back.long - 0.1) / along)]);
      }
    }
  }
  return out;
}

/** How many of `spots` places to fill for `count` of `cap`: one a thing while they fit, else the same share of them (never none for something, never all before it is full). */
export function shownOf(count: number, cap: number, spots: number): number {
  if (count <= 0 || cap <= 0 || spots <= 0) return 0;
  if (cap <= spots) return Math.min(count, spots);
  if (count >= cap) return spots;
  return Math.max(1, Math.min(spots - 1, Math.round((count / cap) * spots)));
}

/**
 * How many of the rules' things the place `place` (0 = the first) in a truck's back stands for,
 * with `load` of `cap` on the truck and `spots` places in its back: one while a place is a thing,
 * else its share of the load so far (as ./loading.ts sends them: a place's thing sets off once the
 * rules have put that many on).
 */
export function placeShare(place: number, load: number, cap: number, spots: number): number {
  if (cap <= spots) return place < load ? 1 : 0;
  const upTo = (places: number): number => Math.min(load, Math.ceil((places * cap) / spots - 1e-9));
  // (the last place has whatever is left over)
  const to = place + 1 >= spots ? load : upTo(place + 1);
  return Math.max(0, to - upTo(place));
}

/**
 * The places in a truck's back, in the order it is filled, when the goods in it are as big as
 * they are on the belts: a place is where one stack stands as a goods belt carries it, two things
 * side by side across the truck (each `wide` across and `high` high at full size, drawn `scale` of
 * that in a stack, their middles `across` m either side of the place's middle), one stack after
 * another along the truck from its tail; a layer of places on the first only where it stands no
 * more than `over` of a thing over the truck's sides. A back narrower than a stack still has one
 * row of them (they stand a little over its sides). [x, y, z] in the truck's own metres, as backSpots.
 */
export function stackSpots(t: TruckSize, wide: number, high: number, scale: number, across: number, layers: number, over = 0.5): [number, number, number][] {
  const back = t.back;
  const pair = 2 * across + wide * scale;
  const long = wide * scale;
  const step = high * scale;
  while (layers > 1 && back.floor + (layers - 1) * step + step > back.top + step * over + 1e-9) layers--;
  const rows = Math.max(1, Math.floor((back.wide - 0.04) / (pair + 0.05)));
  const along = Math.max(1, Math.floor((back.long - 0.1) / (long + 0.03)));
  const out: [number, number, number][] = [];
  for (let l = 0; l < Math.max(1, layers); l++) {
    for (let j = 0; j < along; j++) {
      for (let i = 0; i < rows; i++) {
        out.push([(i + 0.5 - rows / 2) * ((back.wide - 0.04) / rows), back.floor + l * step, back.tail + 0.05 + (j + 0.5) * ((back.long - 0.1) / along)]);
      }
    }
  }
  return out;
}

/** How many things a place's stack shows for a share of `n`: one as one, more as two side by side (what stands in a place is one layer of a stack). */
export function stackShown(n: number): number {
  return Math.max(1, Math.min(2, Math.round(n)));
}

// ----- the loading belt: from each store's floor, out through a gap in its wall, up over the truck's side

export interface LoadBelt {
  /** Its low end on the store's floor and its high end beside the truck's bay: x, the height of its top there, z. */
  from: [number, number, number];
  to: [number, number, number];
  /** The post that holds it up between the store's wall and the truck: x, z, and its height (from the ground to the belt's underside). */
  post: [number, number, number];
}

/**
 * A store's loading belt (./store-gates.ts floorBeltOf): one straight belt from the store's floor
 * (`floor` high) on its middle line, out through the gap in the wall on the road's side, to
 * `above` metres over the highest truck's sides, `gap` short of the widest truck (so it never
 * stands in a truck's way). It lies `back` metres behind the truck's middle at its bay, over its
 * open back; it is `belt` thick.
 */
export function loadBeltOf(store: StorePlace, bay: Pose, sizes: readonly TruckSize[], o: { above: number; back: number; gap: number; belt: number; floor: number }): LoadBelt {
  const b = floorBeltOf(
    store,
    bay,
    sizes.map((t) => ({ wide: t.wide, top: t.back.top })),
    o,
  );
  return { from: b.from, to: b.to, post: b.post };
}

// ----- on the page

interface Seen {
  id: number;
  kind: TruckName;
  size: number;
  long: number;
  /** Where the rules have it (one sold: where it would be, driving on), and where it is drawn (./loading.ts drawTrucks: a truck that drives off stands at its bay till its last stack is in). */
  s: number;
  at: number;
  /** It drives off with stacks still on their way to it. */
  hold: boolean;
  phase: Level3Truck['phase'];
  load: number;
  cap: number;
  /** Things that have landed in its back (./loading.ts). */
  landed: number;
  /** Sold and gone from the rules: driving on out of the picture. */
  gone: boolean;
  /** Seen driving off the map on its way out (../shown-bank.ts noteTruckOut). */
  outShown?: boolean;
  body: Group;
  /** How far it has gone, metres (its wheels turn with it). */
  rolled: number;
  /**
   * Made a bigger size on its way in: the old body, pressed down where it stood and going, as the
   * new one springs up (popAt, `since` seconds in; below 0: not yet). The old one is `oldLong` long,
   * its middle at `oldAt` when the new one was put `from` along the road; it goes on as the truck does.
   */
  swap: { old: Group; oldLong: number; oldAt: number; from: number; since: number } | null;
  /** Its body pressed down as things land in its back (./load-press.ts). */
  press: LoadPress;
  /** When the thing in each spot of its back landed there (the rules' seconds). */
  spotAt: Map<number, number>;
}

/** A thing handed over by a store for the loading belt: where it is drawn, the way it is turned, who it is. */
export interface Leaving {
  at: readonly [number, number, number];
  turn: number;
  tag: string;
}

/** A curve from `a` to `b` bent towards `c` (a quadratic one): its length, and where it is `u` of the way along it (evenly: as fast all the way). */
export function bentWay(a: readonly number[], c: readonly number[], b: readonly number[]): { length: number; at(u: number): [number, number, number] } {
  const curve = (k: number): [number, number, number] => {
    const p = (1 - k) * (1 - k);
    const q = 2 * k * (1 - k);
    const r = k * k;
    return [p * a[0] + q * c[0] + r * b[0], p * a[1] + q * c[1] + r * b[1], p * a[2] + q * c[2] + r * b[2]];
  };
  const N = 24;
  const table = [0];
  let was = curve(0);
  for (let k = 1; k <= N; k++) {
    const p = curve(k / N);
    table.push(table[k - 1] + Math.hypot(p[0] - was[0], p[1] - was[1], p[2] - was[2]));
    was = p;
  }
  return {
    length: table[N],
    at(u) {
      const want = Math.max(0, Math.min(1, u)) * table[N];
      let k = 1;
      while (k < N && table[k] < want) k++;
      return curve((k - 1 + (want - table[k - 1]) / Math.max(1e-9, table[k] - table[k - 1])) / N);
    },
  };
}

/**
 * The way a thing goes from `from` (its place in a store) on to a loading belt's low end `lo` (the
 * belt going up to `hi`): a curve that comes on to the belt along it, so it goes straight on up it,
 * never lower than where it starts or the belt's low end. As bentWay.
 */
export function onToBelt(from: readonly number[], lo: readonly number[], hi: readonly number[]): ReturnType<typeof bentWay> {
  const d = Math.hypot(lo[0] - from[0], lo[1] - from[1], lo[2] - from[2]);
  const up = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const rise = (hi[1] - lo[1]) / up;
  // (back down the belt's line from its low end, no lower than the thing starts)
  const k = rise > 1e-6 ? Math.max(0, Math.min(d / 2, (lo[1] - from[1]) / rise)) : d / 2;
  return bentWay(from, [0, 1, 2].map((i) => lo[i] - ((hi[i] - lo[i]) / up) * k), lo);
}

/**
 * The way a thing goes off a loading belt's top `top` (the belt coming up from `lo`) into its place
 * `to` in a truck's back: on along the belt and over, down into it. As bentWay.
 */
export function offBelt(lo: readonly number[], top: readonly number[], to: readonly number[]): ReturnType<typeof bentWay> {
  const d = Math.hypot(to[0] - top[0], to[1] - top[1], to[2] - top[2]);
  const up = Math.hypot(top[0] - lo[0], top[1] - lo[1], top[2] - lo[2]) || 1;
  return bentWay(top, [0, 1, 2].map((i) => top[i] + ((top[i] - lo[i]) / up) * (d / 2)), to);
}

export interface Trucks {
  /** Follow the line's state (its own clock moves them on). */
  step(state: Level3State): void;
  /** Each store's loading belt. */
  readonly belts: Record<TruckName, LoadBelt>;
  /** The things the rules have put on trucks of this kind that are still drawn in its store (./loading.ts held). */
  held(kind: TruckName): number;
  /**
   * Where a thing that sets off for the loading belt comes from (./depot.ts: ./store-flow.ts take):
   * the store hands over one of its things, which goes on from where it is drawn, as it is turned,
   * as itself; none: from the belt's low end.
   */
  takeFrom(kind: TruckName, take: () => Leaving | null): void;
  /** What is on the page now (for tests). */
  rows(): { id: number; kind: TruckName; size: number; x: number; z: number; turn: number; shown: number; gone: boolean; inBack: number }[];
}

export function buildTrucks(scene: Scene, tune: Tune, layout: Pick<Level3Layout, 'routes' | 'bays' | 'woolStore' | 'canStore'>, paints: Paints): Trucks {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.roadWide');
  const roads: Record<TruckName, Road> = {
    wool: roadOf(layout.routes.wool, num('roadRound'), num('roadOut')),
    cans: roadOf(layout.routes.cans, num('roadRound'), num('roadOut')),
  };
  const stores: Record<TruckName, StorePlace> = { wool: layout.woolStore, cans: layout.canStore };
  const belts = {} as Record<TruckName, LoadBelt>;
  const group = new Group();
  group.name = 'level3-trucks';
  scene.add(group);

  // the loading belts: a dark slab from the store's floor up over the truck's side, a low cream
  // kerb along both its edges, a post under it outside the wall; chevrons run up it while it works
  const fixed = createKit(paints);
  const BARS = 3;
  const bars = new InstancedMesh(chevron(num('loadWide') * 0.62, num('chevronLong') * 0.85, num('chevronFat') * 0.85, 0.12), paints.of('chevron'), 2 * (BARS + 3));
  bars.instanceMatrix.setUsage(DynamicDrawUsage);
  bars.frustumCulled = false;
  bars.name = 'level3-load-bars';
  /** Seconds each belt still runs for, and how far its bars have gone round. */
  const run: Record<TruckName, number> = { wool: 0, cans: 0 };
  const barAt: Record<TruckName, number> = { wool: 0, cans: 0 };
  for (const kind of TRUCK_KINDS) {
    const bay = truckPose(roads[kind], layout.bays[kind], 0.01);
    const thick = num('loadThick');
    const belt = loadBeltOf(stores[kind], bay, TRUCK_SIZES, { above: num('loadAbove'), back: num('loadBack'), gap: num('loadGap'), belt: thick, floor: STORE_FLOOR });
    belts[kind] = belt;
    const [x0, y0, z0] = belt.from;
    const [x1, y1] = belt.to;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const wide = num('loadWide');
    // (built along +x with its top at 0, tilted up, its low end set on the store's floor)
    const tilt = new Matrix4().makeRotationZ(Math.atan2(y1 - y0, x1 - x0));
    fixed.add('grey', band({ points: [[0, 0], [len, 0]], half: wide / 2, y0: -thick, y1: 0, round: 0.15, ends: 'drum' }).applyMatrix4(tilt), placed(x0, y0, z0));
    // (a low cream kerb along each edge, as the other belts have, open at both ends)
    const edge = { wide: num('kerbWide'), high: num('kerbHigh'), drop: num('kerbDrop') };
    for (const side of [-1, 1]) fixed.add('cream', kerb(0.2, (side * wide) / 2, len - 0.1, (side * wide) / 2, 0, edge).applyMatrix4(tilt), placed(x0, y0, z0));
    // (a fat cream post under it, between the store's wall and the truck)
    const [px, pz, ph] = belt.post;
    fixed.add('cream', post(num('loadPost'), ph + 0.08), placed(px, 0, pz));
    // the yellow frame of the bay: where the truck stands while it is loaded
    const frame = boxLoop(bay.x, bay.z, num('bayWide') / 2, num('bayLong') / 2, bay.turn, 1.1);
    fixed.add('yellow', band({ points: frame, half: 0.34, y0: 0.1, y1: 0.3, round: 0.1, closed: true }));
  }
  fixed.build(group, 'level3-load');
  addToScene(group, bars, { cast: false });

  // the goods in the trucks' backs and on their way into them
  const MOST = 720;
  const cargo = buildCargo(group, tune, paints, 'level3-truck-goods', MOST);
  // (how many things each truck has drawn in its back this frame, for tests: rows)
  const backsShown: { truck: number; drawn: number }[] = [];
  for (const list of Object.values(cargo.meshes)) for (const mesh of list) mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const cam = cameraSpot(tune);

  // ----- a truck's body: its model, painted blue for the wool and red for the cans (the windows,
  // lamps and wheels as the model has them), turned to face +z; until the model is in, a clay
  // stand-in the same size: an open back, a cab with a cream window, four fat wheels
  const standIn = (kind: TruckName, t: TruckSize): Object3D => {
    const kit = createKit(paints);
    const paint = kind === 'wool' ? 'blue' : 'red';
    const back = t.back;
    const mid = back.tail + back.long / 2;
    kit.add(paint, block(t.wide * 0.9, back.floor - 0.45, back.long + 0.3, 0.3), placed(0, 0.45, mid));
    const ring = boxLoop(0, mid, back.wide / 2 + 0.1, back.long / 2 + 0.1, 0, 0.45);
    kit.add(paint, band({ points: ring, half: 0.2, y0: 0.5, y1: back.top, round: 0.15, closed: true }));
    kit.add('cream', band({ points: ring, half: 0.22, y0: back.top - 0.06, y1: back.top + 0.16, round: 0.1, closed: true }));
    const cabFrom = back.tail + back.long + 0.15;
    const cab = t.long / 2 - cabFrom;
    kit.add(paint, block(t.wide * 0.9, t.high - 0.45, cab, 0.5), placed(0, 0.45, cabFrom + cab / 2));
    kit.add('cream', block(t.wide * 0.75, t.high * 0.3, 0.3, 0.14), placed(0, t.high * 0.6, t.long / 2 - 0.08));
    const onEdge = new Matrix4().makeRotationZ(Math.PI / 2);
    for (const z of [cabFrom + cab / 2, back.tail + Math.min(1.1, back.long * 0.3)]) {
      for (const side of [-1, 1]) {
        kit.add('grey', plate(t.wheel, 0.45).translate(0, -0.22, 0).applyMatrix4(onEdge), placed(side * (t.wide / 2 - 0.2), t.wheel, z));
      }
    }
    const body = new Group();
    kit.build(body, `level3-truck-${kind}`);
    return body;
  };
  /** Each size's model as loaded (its wheels' nodes named TRUCK_WHEEL_*), painted for each kind. */
  const models = new Map<string, Object3D>();
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const all: Group[] = [];
  const dress = (g: Group): void => {
    const key = g.userData.key as string;
    const model = models.get(key);
    if (g.userData.dressed === (model ? 'model' : 'clay')) return;
    g.clear();
    const kind = g.userData.kind as TruckName;
    const t = truckSize(g.userData.size as number);
    let body: Object3D;
    if (model) {
      body = model.clone();
      // (from the model's +x to this floor's +z)
      body.rotation.y = -Math.PI / 2;
    } else body = standIn(kind, t);
    addToScene(g, body, { cast: true, receive: true });
    const wheels: Object3D[] = [];
    body.traverse((o) => {
      if (o.name.startsWith('TRUCK_WHEEL_')) wheels.push(o);
    });
    g.userData.wheels = wheels;
    g.userData.dressed = model ? 'model' : 'clay';
  };
  TRUCK_SIZES.forEach((t, i) => {
    void loader
      .loadAsync(`${import.meta.env.BASE_URL}props/${t.file}`)
      .then((gltf) => {
        let trim: Material | null = null;
        for (const kind of TRUCK_KINDS) {
          const model = gltf.scene.clone();
          model.traverse((o) => {
            const mesh = o as Mesh;
            if (!mesh.isMesh) return;
            const was = mesh.material as MeshStandardMaterial;
            if (was.name === 'MAT_truck_body') mesh.material = paints.of(kind === 'wool' ? 'blue' : 'red');
            else {
              if (!trim) {
                if (was.map) was.map.colorSpace = SRGBColorSpace;
                trim = factoryMaterial(tune, was.map ?? null).material;
              }
              mesh.material = trim;
            }
          });
          models.set(`${kind}-${i + 1}`, model);
        }
        for (const g of all) dress(g);
      })
      .catch(() => {});
  });
  const pool = new Map<string, Group[]>();
  const take = (kind: TruckName, size: number): Group => {
    const key = `${kind}-${size}`;
    const spare = pool.get(key)?.pop();
    if (spare) {
      spare.visible = true;
      spare.scale.set(1, 1, 1);
      return spare;
    }
    const g = new Group();
    g.name = `level3-truck-${key}`;
    g.userData = { key, kind, size };
    dress(g);
    group.add(g);
    all.push(g);
    return g;
  };
  const putBack = (g: Group): void => {
    g.visible = false;
    const key = g.userData.key as string;
    const list = pool.get(key) ?? [];
    list.push(g);
    pool.set(key, list);
  };

  const seen = new Map<number, Seen>();
  const loading = createLoading();
  let lastTime = -1;
  const m4 = new Matrix4();
  const wayUp = new Vector3();
  const topUp = new Vector3();
  const startAt = new Vector3();
  /** Seconds a thing takes up a loading belt, from its low end to its top: the belt's length at the goods' speed. */
  const rideOf = (): number => {
    const long = Math.max(...TRUCK_KINDS.map((k) => Math.hypot(belts[k].to[0] - belts[k].from[0], belts[k].to[1] - belts[k].from[1])));
    return long / Math.max(0.1, tune.get('level3.goodsSpeed'));
  };
  const counts: Record<TruckName, number> = { wool: 0, cans: 0 };
  /** One thing, `size` of its own size. */
  const put = (kind: TruckName, x: number, y: number, z: number, turn: number, size: number, who: string, sx = 1, sy = 1): void => {
    if (counts[kind] >= MOST) return;
    // (a big one, ../big-look.ts: one place like any other, drawn bigger)
    const big = isBigTag(who);
    cargo.put(kind, counts[kind]++, cargoAt(m4, kind, x, y, z, turn, size * bigScale(tune, kind, big), cam, sx, sy), who, big);
  };
  /** How a stack stands, for each kind (read again each step): the things in it so much of their size, two side by side so far either side of its middle (as the goods belts carry them: ./goods.ts). */
  const stackLook = (kind: TruckName): { wide: number; high: number; scale: number; across: number } => {
    const own = cargoSize(tune, kind);
    const scale = tune.get('level3.stackScale');
    return { ...own, scale, across: stackAcrossOf(own.wide, scale, tune.get('level3.stackAcross')) };
  };
  /**
   * The spots in a truck's back for its kind of goods, one thing a spot, in the order it is filled:
   * a place is where a pair stands side by side as on the goods belts (as big as on the belts),
   * its left spot then its right, a layer of places along the back, then (cargoLayers<size>) a
   * layer on that one, over the truck's sides. Worked out once a step for each kind and size; as
   * many as a truck of that size takes (tune level3 *TruckCap).
   */
  const backs = new Map<string, [number, number, number][]>();
  const backOf = (t: Seen): [number, number, number][] => {
    const key = `${t.kind}-${t.size}`;
    let spots = backs.get(key);
    if (!spots) {
      const look = stackLook(t.kind);
      spots = stackSpots(truckSize(t.size), look.wide, look.high, look.scale, look.across, num(`cargoLayers${t.size}`), Infinity).flatMap(([x, y, z]) => [
        [x - look.across, y, z] as [number, number, number],
        [x + look.across, y, z] as [number, number, number],
      ]);
      backs.set(key, spots);
    }
    return spots;
  };
  /** A spot in a truck's back, on the map. */
  const spotOnMap = (t: Seen, pose: Pose, k: number, wide = 1): [number, number, number] => {
    const spots = backOf(t);
    const [sx, ly, lz] = spots[Math.min(k, spots.length - 1)];
    // (`wide`: the back drawn so much wider across, the truck sitting down: ./load-press.ts)
    const lx = sx * wide;
    const c = Math.cos(pose.turn);
    const s = Math.sin(pose.turn);
    return [pose.x + lx * c + lz * s, ly, pose.z - lx * s + lz * c];
  };
  const posed = new Map<number, Pose>();
  const takers: Record<TruckName, (() => Leaving | null) | null> = { wool: null, cans: null };
  /** Each thing on its way into a truck (truck/place): where it set off from, as it was turned, who it is. */
  const starts = new Map<string, Leaving>();
  /** Who is in each place of a truck's back. */
  const inBack = new Map<number, string[]>();
  /** How many of the rules' things each place of a truck's back stands for (more than one: a truck that takes more than it has places for, ./loading.ts); and each thing's on its way. */
  const inBackPieces = new Map<number, number[]>();
  const piecesOn = new Map<string, number>();
  /**
   * One place's things at (x, y, z) in a truck's back or on their way to it: one thing as it is,
   * or a stack as the goods belts carry it, the two of it side by side along the truck's own
   * across (`yaw`: the truck's turn; a truck at its bay stands along z, so that is the map's x).
   * Nothing is drawn smaller for being in a truck.
   */
  const putShare = (kind: TruckName, share: number, x: number, y: number, z: number, turn: number, yaw: number, who: string, sx = 1, sy = 1): void => {
    const look = stackLook(kind);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    stackOf(stackShown(share), look.high, look.scale, look.across).forEach((k, i) => put(kind, x + k.across * c, y + k.up * sy, z - k.across * sn, turn, k.scale, i === 0 ? who : `${who}+${i}`, sx, sy));
  };
  /** How a truck sits down as things land in it (tune level3juice.load*; one press from rest is 1). */
  const loadTune = (): LoadPressTune => ({ depth: 1, freq: tune.get('level3juice.loadPressFreq'), decay: tune.get('level3juice.loadPressDecay') });
  // (by what lands, the default: a big block of wool or a big can presses loadStrong times as deep
  // as a plain one, ./load-press.ts pressFor; ?variant=l3load=soft|strong: every one so)
  const loadLook = typeof window === 'undefined' ? null : loadVariant(window.location.search);
  const pressOf = (big: boolean): number => pressFor(loadLook, big, tune.get('level3juice.loadStrong'));
  // (the last thing in: it stands till it has sat down for it and come back up, ?variant=l3leave)
  const leaveLook = typeof window === 'undefined' ? 'rest' : leaveVariant(window.location.search);
  // (from standing, a truck gets up to speed over level3scene.truckStart s, ?variant=l3start=none: at once)
  const startLook = typeof window === 'undefined' ? 'ease' : startVariant(window.location.search);
  const leaveWait = (): number => (leaveLook === 'none' ? 0 : tune.get(leaveLook === 'settle' ? 'level3juice.loadLeaveSettle' : 'level3juice.loadLeaveRest'));
  const bodyPress = (): BodyPress => ({ drop: tune.get('level3juice.loadDrop'), flat: tune.get('level3juice.loadFlat'), widen: tune.get('level3juice.loadWiden') });
  const partNow: PartPose = { y: 0, z: 0, sy: 1, sz: 1 };
  /**
   * A truck's body sat down `p` (1: the bottom of one press): every part of the model over its
   * wheels, the wheels left as they are (true); a stand-in has no wheels of its own (false: it is
   * pressed as a whole, by its caller).
   */
  const sitDown = (body: Group, p: number, b: BodyPress): boolean => {
    const wheels = (body.userData.wheels ?? []) as Object3D[];
    const frame = wheels[0]?.parent;
    if (!frame) return false;
    // (the wheels stay, but only so far: once the body has come down loadClear m on them they go down
    // with it, into the floor out of sight, so they never come up through the body)
    const clear = tune.get('level3juice.loadClear');
    for (const w of wheels) {
      const rest = (w.userData.rest ??= { y: w.position.y, z: w.position.z, sy: 1, sz: 1 }) as PartPose;
      const top = 2 * rest.y;
      w.position.y = rest.y - Math.max(0, (b.drop + b.flat * top) * p - clear);
    }
    for (const part of frame.children) {
      if (wheels.includes(part)) continue;
      const rest = (part.userData.rest ??= { y: part.position.y, z: part.position.z, sy: part.scale.y, sz: part.scale.z }) as PartPose;
      pressPart(rest, p, b, partNow);
      part.position.y = partNow.y;
      part.position.z = partNow.z;
      part.scale.y = partNow.sy;
      part.scale.z = partNow.sz;
    }
    return true;
  };
  /** A truck's bodies back in the pool: its own, and an old one still going. */
  const dropBodies = (t: Seen): void => {
    putBack(t.body);
    if (t.swap) putBack(t.swap.old);
    t.swap = null;
  };
  const forgetTruck = (id: number): void => {
    loading.forget(id);
    inBack.delete(id);
    inBackPieces.delete(id);
    for (const key of starts.keys()) if (key.startsWith(`${id}/`)) starts.delete(key);
    for (const key of piecesOn.keys()) if (key.startsWith(`${id}/`)) piecesOn.delete(key);
  };

  return {
    belts,
    step(state) {
      // (the rules' own clock: a page that has started the lines again, or moved them on a long way
      // at once, begins again from what is there now)
      if (state.time < lastTime || (lastTime >= 0 && state.time - lastTime > num('truckJump'))) {
        for (const t of seen.values()) dropBodies(t);
        seen.clear();
        loading.clear();
        starts.clear();
        inBack.clear();
        inBackPieces.clear();
        piecesOn.clear();
      }
      const dt = lastTime < 0 ? 0 : Math.max(0, Math.min(0.25, state.time - lastTime));
      lastTime = state.time;
      cam.can = tune.get('level3scene.canSize');
      backs.clear();
      const spotsOf = (t: Seen): number => backOf(t).length;

      // what the rules have now; the ones they have sold drive on out
      const now = new Set<number>();
      const grown: Seen[] = [];
      for (const tr of state.trucks) {
        now.add(tr.id);
        let t = seen.get(tr.id);
        if (!t) {
          t = { id: tr.id, kind: tr.kind, size: tr.size, long: tr.long, s: tr.s, at: NaN, hold: false, phase: tr.phase, load: tr.load, cap: tr.cap, landed: 0, gone: false, body: take(tr.kind, tr.size), rolled: 0, swap: null, press: { x: 0, v: 0 }, spotAt: new Map() };
          seen.set(tr.id, t);
        }
        // (a bigger size bought while it was still on its way in: it is the new one now, its front
        // where it was, as the rules have it; the old body is pressed down and goes, the new one
        // springs up, below. One with things in its back or on their way to it (the rules never make
        // one of those bigger) stays as it is, and they with it.)
        if (t.size !== tr.size && t.landed === 0 && loading.pending(t.id) === 0) {
          if (Number.isNaN(t.at)) {
            putBack(t.body);
            t.body = take(tr.kind, tr.size);
          } else {
            if (t.swap) putBack(t.swap.old);
            const oldAt = t.at;
            t.at += (t.long - tr.long) / 2;
            t.swap = { old: t.body, oldLong: t.long, oldAt, from: t.at, since: -grown.length * num('truckSwapStagger') };
            t.body = take(tr.kind, tr.size);
            t.body.visible = false;
            grown.push(t);
          }
          t.size = tr.size;
          t.long = tr.long;
        }
        t.s = tr.s;
        t.phase = tr.phase;
        t.load = tr.load;
        t.cap = tr.cap;
      }
      for (const t of seen.values()) {
        if (now.has(t.id)) continue;
        // (one the rules took off before it came in, its place wanted for bigger ones ahead of it:
        // it is out of the picture there, and goes; only one that was going out drives on)
        if (!t.gone && t.phase !== 'leaving') {
          dropBodies(t);
          seen.delete(t.id);
          forgetTruck(t.id);
          continue;
        }
        if (!t.gone) {
          t.gone = true;
          t.phase = 'leaving';
        }
        t.s += tune.get('level3.truckSpeed') * dt;
      }
      // (a truck made longer back from its front keeps as far behind the one ahead of it as the
      // rules keep them: put back so far, where its new body is still to come up)
      const room = tune.get('level3.truckRoom');
      for (const t of grown.sort((a, b) => b.at - a.at)) {
        let ahead: Seen | null = null;
        for (const o of seen.values()) if (o !== t && o.kind === t.kind && !Number.isNaN(o.at) && o.at > t.at && (!ahead || o.at < ahead.at)) ahead = o;
        if (ahead) t.at = Math.min(t.at, ahead.at - (ahead.long + t.long) / 2 - room);
        t.swap!.from = t.at;
      }

      // where they are drawn: as the rules have them, but one that drives off with stacks still on
      // their way to it stands at its bay till they are in and it has sat down for the last one and
      // come back up, the ones behind it wait behind it, and then they catch up
      const wait = leaveWait();
      for (const t of seen.values()) {
        const last = t.spotAt.size > 0 ? Math.max(...t.spotAt.values()) : -Infinity;
        t.hold = (t.gone || t.phase === 'leaving') && !mayDriveOff(loading.pending(t.id), state.time - last, wait);
      }
      const drawnList = [...seen.values()] as DrawnTruck[];
      const was = new Map(drawnList.map((t) => [t.id, t.at]));
      drawTrucks(drawnList, { bays: layout.bays, exits: (layout as Partial<Level3Layout>).exits ?? LAYOUT.exits }, tune.get('level3.truckRoom'), tune.get('level3.truckSpeed'), num('truckCatchUp'), dt, startLook === 'none' ? 0 : num('truckStart'));
      // (a truck drawn standing at its bay, also one the rules have sent off: ../bay-drawn.ts, for the bubble over a full store)
      for (const kind of ['wool', 'cans'] as const) noteTruckAtBay(kind, drawnList.some((t) => t.kind === kind && Math.abs(t.at - layout.bays[kind]) < num('loadNear')));
      // (one on its way out whose middle is past the map's edge, through the gate, is seen to drive
      // out: what it has on it goes up on the tags now, ../shown-bank.ts)
      const hx = tune.get('level3.width') / 2;
      const hz = tune.get('level3.depth') / 2;
      for (const t of seen.values()) {
        if (t.outShown || !(t.gone || t.phase === 'leaving') || Number.isNaN(t.at)) continue;
        const p = truckPose(roads[t.kind], t.at, t.long);
        if (Math.abs(p.x) <= hx && Math.abs(p.z) <= hz) continue;
        t.outShown = true;
        noteTruckOut(t.id, p.x, p.z);
      }
      for (const t of seen.values()) {
        const before = was.get(t.id) ?? NaN;
        if (!Number.isNaN(before)) t.rolled += Math.max(0, t.at - before);
        if (t.gone && t.at > roads[t.kind].length + num('roadOut') - t.long) {
          if (!t.outShown) {
            const p = truckPose(roads[t.kind], t.at, t.long);
            noteTruckOut(t.id, p.x, p.z);
          }
          dropBodies(t);
          seen.delete(t.id);
          forgetTruck(t.id);
        }
      }

      // the goods (./loading.ts): one thing a place in a truck's back sets off from the store up the
      // loading belt once the rules have put that place's share on the truck, and hops off its top
      // into the back; what the rules took for it is still drawn in the store till then
      // (up the belt as fast as the goods go on every belt before it: level3.goodsSpeed; to its low
      // end from its place in the store as fast too, ./loading.ts LoadItem off, set as it sets off)
      const goodsV = Math.max(0.1, tune.get('level3.goodsSpeed'));
      const times = { ride: rideOf(), fly: num('loadFly'), every: num('loadEvery'), behind: num('loadBehind'), hurry: false };
      const loads: LoadTruck[] = [];
      for (const t of seen.values()) {
        const atBay = !t.gone && t.phase === 'loading' && Math.abs(t.s - layout.bays[t.kind]) < num('loadNear');
        const here = Math.abs(t.at - layout.bays[t.kind]) < num('loadNear');
        loads.push({ id: t.id, kind: t.kind, load: t.load, cap: t.cap, spots: spotsOf(t), atBay, leaving: t.gone || t.phase === 'leaving', here });
      }
      loading.step(loads, dt, times);
      for (const t of seen.values()) t.landed = loading.landed(t.id);
      // (who is on the way: one that is in now lies in its place in the back; one that sets off now
      // is the thing its store hands over, going on from where that was)
      const keyOf = (h: { truck: number; spot: number }): string => `${h.truck}/${h.spot}`;
      const live = new Set(loading.items().map(keyOf));
      for (const h of loading.items()) piecesOn.set(keyOf(h), h.pieces);
      for (const [key, from] of starts) {
        if (live.has(key)) continue;
        const [truck, spot] = key.split('/').map(Number);
        const list = inBack.get(truck) ?? [];
        list[spot] = from.tag;
        inBack.set(truck, list);
        const pieces = inBackPieces.get(truck) ?? [];
        pieces[spot] = piecesOn.get(key) ?? 1;
        inBackPieces.set(truck, pieces);
        piecesOn.delete(key);
        starts.delete(key);
      }
      for (const h of loading.items()) {
        if (h.age < 0 || starts.has(keyOf(h))) continue;
        // (a place that stands for more than one of the rules' things takes as many from the store)
        const from = takers[h.kind]?.() ?? null;
        for (let i = 1; i < h.pieces; i++) takers[h.kind]?.();
        const start = from ?? { at: belts[h.kind].from, turn: 0, tag: `t${keyOf(h)}` };
        starts.set(keyOf(h), start);
        const lo = belts[h.kind].from;
        h.off = Math.max(1e-3, onToBelt(start.at, lo, belts[h.kind].to).length / goodsV);
      }

      counts.wool = 0;
      counts.cans = 0;
      posed.clear();
      backsShown.length = 0;
      // (made bigger on its way in: as anything bought, ../../factory/stage.ts popAt, but going only
      // so far past its size as keeps it off the trucks before and behind it and out of the bay;
      // sized from the ground up, its wheels on it)
      const pop = { ...readPop(tune), over: num('truckPopOver') };
      const lp = loadTune();
      const squashBy = (big: boolean): number => Math.min(0.5, tune.get('level3juice.loadSquash') * pressOf(big));
      const squashTime = tune.get('level3juice.loadSquashTime');
      const sat = bodyPress();
      // (drawn never deeper than the hardest press there is)
      const lpDrawn: LoadPressTune = { ...lp, depth: pressOf(true) };
      for (const t of seen.values()) {
        const pose = truckPose(roads[t.kind], t.at, t.long);
        // (pressed down as things land in its back, springing back; never further than one press)
        stepLoad(t.press, lp, dt);
        const sit = -drawnLoad(t.press, lpDrawn);
        posed.set(t.id, pose);
        let look: { xz: number; y: number } = { xz: 1, y: 1 };
        if (t.swap) {
          const sw = t.swap;
          sw.since += dt;
          const p = popAt(sw.since, pop);
          if (p.old) {
            const was = truckPose(roads[t.kind], sw.oldAt + t.at - sw.from, sw.oldLong);
            sw.old.position.set(was.x, 0, was.z);
            sw.old.rotation.y = was.turn;
            // (pressed down only, no wider or longer than it is: it keeps off the trucks beside it and
            // no further over its bay's line than it stands)
            sw.old.scale.set(Math.min(1, p.old.xz), p.old.y, Math.min(1, p.old.xz));
            for (const w of sw.old.userData.wheels as Object3D[]) w.rotation.z = -t.rolled / truckSize(sw.old.userData.size as number).wheel;
          } else sw.old.visible = false;
          t.body.visible = p.next !== null;
          look = p.next ?? { xz: 0, y: 0 };
          if (!p.old && p.next && sw.since >= pop.swapOut + pop.rise + pop.time) {
            putBack(sw.old);
            t.swap = null;
          }
        }
        t.body.position.set(pose.x, 0, pose.z);
        // (nor does it rock round as it springs: its ends would swing over the lines beside it)
        t.body.rotation.y = pose.turn;
        // (past its size upwards only: on the ground never longer or wider than it is, so it keeps off
        // the trucks beside it and no further over its bay's line than it stands)
        const foot = Math.max(1e-3, Math.min(1, look.xz));
        const sprung = sitDown(t.body, sit, sat);
        t.body.scale.set(foot, Math.max(1e-3, look.y * (sprung ? 1 : 1 - sat.flat * sit)), foot);
        // (a wheel turns about its own axle, the model's z; rolling forward, towards +x)
        for (const w of t.body.userData.wheels as Object3D[]) w.rotation.z = -t.rolled / truckSize(t.size).wheel;
        // (a spot in its back shows the thing in it: one a spot, as many as it has on; each goes as
        // fast as the belts from where it starts, so one may land before the one for the spot ahead
        // of it: a spot whose thing is still on its way is left till it lands)
        // (each one pressed down a little as it lands, and back; the truck under it pressed too, and
        // what is in its back goes down and up with it)
        const who = inBack.get(t.id);
        let shownHere = 0;
        const drawnFrom = counts[t.kind];
        // (how hard the hardest thing that landed this frame presses it; 0: none landed)
        let landedNow = 0;
        for (let k = 0; shownHere < t.landed && k < spotsOf(t); k++) {
          if (who?.[k] === undefined && live.has(`${t.id}/${k}`)) continue;
          shownHere++;
          let at = t.spotAt.get(k);
          if (at === undefined) {
            at = state.time;
            t.spotAt.set(k, at);
            landedNow = Math.max(landedNow, pressOf(isBigTag(who?.[k])));
          }
          const sy = bounce(state.time - at, squashTime, 0, -squashBy(isBigTag(who?.[k]))).size;
          const [x, y, z] = spotOnMap(t, pose, k, 1 + sat.widen * sit);
          // (a place that stands for more than one of the rules' things, a truck that takes more than
          // its back has places for: all of them, the rest one on another over it; the pair that came
          // up the belt for it does not lose one as it lands)
          const share = Math.max(1, inBackPieces.get(t.id)?.[k] ?? 1);
          const look = stackLook(t.kind);
          const tag = who?.[k] ?? `t${t.id}/${k}`;
          for (let i = 0; i < share; i++)
            putShare(t.kind, 1, x, y * (1 - sat.flat * sit) - (sprung ? sat.drop * sit : 0) + i * look.high * look.scale * sy, z, pose.turn, pose.turn, i === 0 ? tag : `${tag}+${i}`, 1 / Math.sqrt(Math.max(0.2, sy)), sy);
        }
        if (landedNow > 0) hitLoad(t.press, { ...lp, depth: landedNow });
        backsShown.push({ truck: t.id, drawn: counts[t.kind] - drawnFrom });
      }
      for (const h of loading.items()) {
        // (still in the store: drawn there, ./depot.ts)
        if (h.age < 0) continue;
        const t = seen.get(h.truck);
        if (!t) continue;
        run[t.kind] = Math.max(run[t.kind], 0.4);
        const belt = belts[t.kind];
        const [x0, y0, z0] = belt.to;
        const [fx, fy, fz] = belt.from;
        const from = starts.get(`${h.truck}/${h.spot}`) ?? { at: belt.from, turn: 0, tag: `t${h.truck}/${h.spot}` };
        // (off its place in the store on to the belt's low end first, curving round to come on to it
        // along the belt, as fast as the belt goes by then; turning to lie along it)
        const off = h.off ?? 0;
        if (h.age < off) {
          const u = h.age / Math.max(1e-3, off);
          const [sx, sy, sz] = onToBelt(from.at, belt.from, belt.to).at(u);
          putShare(t.kind, h.pieces, sx, sy, sz, turnAt(from.turn, 0, u), 0, from.tag);
          continue;
        }
        if (h.age < off + times.ride) {
          // up the belt, from its low end on the store's floor to its top
          const u = (h.age - off) / Math.max(1e-3, times.ride);
          putShare(t.kind, h.pieces, fx + (x0 - fx) * u, fy + (y0 - fy) * u, fz + (z0 - fz) * u, 0, 0, from.tag);
          continue;
        }
        // off the belt's top end, on along it and over, down into its spot in the back, turning as the
        // truck stands; as fast as it came up the belt
        const pose = posed.get(t.id)!;
        const way = offBelt(belt.from, belt.to, spotOnMap(t, pose, h.spot));
        h.fly ??= Math.max(0.12, way.length / goodsV);
        const u = Math.min(1, (h.age - off - times.ride) / Math.max(1e-3, h.fly));
        const [px, py, pz] = way.at(u);
        // (as big all the way: on the belt, in the air, in the truck)
        putShare(t.kind, h.pieces, px, py, pz, turnAt(0, pose.turn, u), turnAt(0, pose.turn, u), from.tag);
      }

      // the belts' bars run up them while they work, as fast as the things on them (their belt's
      // length in the time a thing takes from its low end to its top), over the drum at the top and
      // round under it out of sight, up round the drum at the low end
      let b = 0;
      for (const kind of TRUCK_KINDS) {
        const belt = belts[kind];
        const [x0, y0, z0] = belt.from;
        const [x1, y1] = belt.to;
        const len = Math.hypot(x1 - x0, y1 - y0);
        const going = run[kind] > 0;
        run[kind] = Math.max(0, run[kind] - dt);
        if (going) barAt[kind] += dt * (len / Math.max(0.05, times.ride));
        // (the belt's top: along +x tilted up, its top facing up off it)
        wayUp.set((x1 - x0) / len, (y1 - y0) / len, 0);
        topUp.set(-wayUp.y, wayUp.x, 0);
        startAt.set(x0, y0, z0).addScaledVector(topUp, -0.03);
        for (const pose of beltMarks(len, len / BARS, barAt[kind], { start: 'drum', end: 'drum' }, num('loadThick') / 2 - 0.03, 0)) {
          if (b >= 2 * (BARS + 3)) break;
          bars.setMatrixAt(b++, markMatrix(m4, startAt, wayUp, topUp, pose));
        }
      }
      bars.count = b;
      bars.instanceMatrix.needsUpdate = true;
      for (const kind of TRUCK_KINDS) cargo.show(kind, counts[kind]);
    },
    held: (kind) => loading.held(kind),
    takeFrom(kind, take) {
      takers[kind] = take;
    },
    rows() {
      return [...seen.values()].map((t) => {
        const pose = posed.get(t.id) ?? truckPose(roads[t.kind], Number.isNaN(t.at) ? t.s : t.at, t.long);
        return { id: t.id, kind: t.kind, size: t.size, x: pose.x, z: pose.z, turn: pose.turn, shown: t.landed, gone: t.gone, inBack: backsShown.find((b) => b.truck === t.id)?.drawn ?? 0 };
      });
    },
  };
}
