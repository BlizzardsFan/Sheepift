// Where the goods go: the two stores (an open box each, so what is in it shows from above: red
// for the cans, blue for the wool); the short level belt into each from where the goods part, in
// through a gap in the wall that faces there; the trucks' two roads, each a U of its own in by its
// gate and both out by the gate in the middle; and the trucks themselves, with the loading belts
// and the frames where they stand (./trucks.ts). A store's floor is its wall's colour a step
// darker. A loading belt starts on its store's floor and goes out through a second gap, in the
// wall on the road's side. A store bought bigger has its wall itself built higher, its cream cap
// going up with it (it springs up as it is bought), the two gaps left open; and its heap shows higher.
import { InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Scene } from 'three';
import type { Tune } from '../../config/tune';
import { popAt } from '../../factory/stage';
import { readPop } from '../../factory/staged';
import { addToScene } from '../../props/add';
import { level3State } from '../api';
import type { TruckName } from '../api';
import { LAYOUT, routeAt, routeLength } from '../layout';
import type { Level3Layout, StorePlace } from '../layout';
import type { Paint, Paints } from './paint';
import { wayLine } from './path';
import { beltMarks, chevron, kerb, markMatrix, stubFoot } from './belt-trim';
import { buildCargo, cameraSpot, cargoAt, cargoSize, clayTone } from './cargo';
import { onPlate } from './gate-view';
import { stackAcrossOf, stackOf } from './goods';
import { gatePlanOf, plateWay, wayLength } from './sorter-gate';
import { beltTakes, entryBeltOf, STORE_FLOOR, storeGaps } from './store-gates';
import type { EntryBelt } from './store-gates';
import { createStoreFlow } from './store-flow';
import type { FlowComing, StoreFlow, Vec3 } from './store-flow';
import { bounce } from '../../stations/curves';
import { band, block, placed } from './shapes';
import type { Kit } from './shapes';
import { buildTrucks, roadOf } from './trucks';
import { bigScale, isBigTag, noteBigGoods } from '../big-look';

/** A rectangle's outline on the ground as points round it, its corners rounded: half `hw` across and `hd` front to back, turned `turn`. */
export function boxLoop(x: number, z: number, hw: number, hd: number, turn: number, round: number): [number, number][] {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const line = wayLine({
    points: [
      [0, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
      [-hw, -hd],
      [0, -hd],
    ],
    radius: round,
  });
  const out = line.walk(1.5, 0, line.length, 0.35).map((p): [number, number] => [x + p.x * c + p.z * s, z - p.x * s + p.z * c]);
  // (a ring: its last point is its first again)
  out.pop();
  return out;
}

/** Where the n-th thing in a heap lies: rows of `across` by `deep`, a layer on a layer, in a box `w` by `d` (its middle at 0, 0), each thing `size` high: [x, y, z]. */
export function heapSpot(n: number, across: number, deep: number, w: number, d: number, size: number): [number, number, number] {
  const per = across * deep;
  const layer = Math.floor(n / per);
  const k = n % per;
  const col = k % across;
  const row = Math.floor(k / across);
  // (every other layer half a place along, as things heaped up lie)
  const nudge = layer % 2 === 0 ? 0 : 0.18;
  return [((col + 0.5) / across - 0.5 + nudge / across) * w, layer * size, ((row + 0.5) / deep - 0.5 + nudge / deep) * d];
}

/**
 * A store's wall split where things come through it: walking round its middle line (`loop`, a ring of
 * [x, z]) `step` m at a time, the runs within `half` m of one of the `gaps` ([x, z]) are `open`, the
 * rest `solid`. Each run is a line of points (in order round the ring, its ends where the two meet).
 */
export function wallRuns(loop: readonly (readonly [number, number])[], gaps: readonly { x: number; z: number; half: number }[], step = 0.1): { solid: [number, number][][]; open: [number, number][][] } {
  // the ring walked evenly
  const ring: [number, number][] = [];
  for (let i = 0; i < loop.length; i++) {
    const [ax, az] = loop[i];
    const [bx, bz] = loop[(i + 1) % loop.length];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) ring.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  const isOpen = ([x, z]: readonly [number, number]): boolean => gaps.some((g) => Math.hypot(x - g.x, z - g.z) < g.half);
  const flags = ring.map(isOpen);
  if (flags.every((f) => !f)) return { solid: [[...ring, ring[0]]], open: [] };
  if (flags.every((f) => f)) return { solid: [], open: [[...ring, ring[0]]] };
  // (start where one kind of run ends and the other begins, and go once round)
  const start = flags.findIndex((f, i) => f !== flags[(i + flags.length - 1) % flags.length]);
  const out = { solid: [] as [number, number][][], open: [] as [number, number][][] };
  let run: [number, number][] = [];
  for (let k = 0; k <= ring.length; k++) {
    const i = (start + k) % ring.length;
    if (k > 0 && (k === ring.length || flags[i] !== flags[(i + ring.length - 1) % ring.length])) {
      // (a run ends on the next one's first point, so the two meet)
      run.push(ring[i]);
      (flags[(i + ring.length - 1) % ring.length] ? out.open : out.solid).push(run);
      run = [];
    }
    if (k < ring.length) run.push(ring[i]);
  }
  return out;
}

/**
 * Where over the plate where the goods part a thing is drawn (what ./gate-view.ts onPlate takes:
 * metres from the plate's middle, -plate / 2 .. plate / 2, laid evenly along its way over it), for a
 * thing the rules have `at` metres from the plate's middle. Its way over the plate is `way` m long,
 * not `plate`: laid evenly it would go `way / plate` as fast there as on the belts before and after,
 * all at once. So it goes as fast as they do where it comes on and goes off, and slows (or, on a way
 * longer than the plate, speeds up) smoothly in between, in the same time.
 */
export function plateEase(at: number, plate: number, way: number): number {
  if (at <= -plate / 2 || at >= plate / 2 || way <= 0) return at;
  const r = (at + plate / 2) / plate;
  const k = plate / way;
  // (its speed over the way, as a share of the belts': k (1 - c sin^2(pi r)), which is 1 at both ends and comes to 1 on the whole)
  const c = 2 * (1 - 1 / k);
  const u = k * (r - c * (r / 2 - Math.sin(2 * Math.PI * r) / (4 * Math.PI)));
  return u * plate - plate / 2;
}

/** How many to show in a store of `places` spots: one a thing while they fit, else the same share of them. */
export function inStore(count: number, cap: number, places: number): number {
  const n = Math.max(0, Math.round(count));
  if (cap <= places || n === 0) return Math.min(n, places);
  return Math.max(1, Math.min(places, Math.round((n / cap) * places)));
}

/** How long a run of [x, z] points is. */
export function runLength(run: readonly (readonly [number, number])[]): number {
  let n = 0;
  for (let i = 1; i < run.length; i++) n += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
  return n;
}

/**
 * The places of one layer of a store's heap, in the order they fill: [col, row] of `across` by
 * `deep`, without the ones the loading belt's foot takes (it lies at `beltZ` in the heap's own
 * frame, the heap `d` long, and takes the places within `reach` of it: ./store-gates.ts beltTakes).
 */
export function heapPlaces(across: number, deep: number, d: number, beltZ: number, reach = 0): [number, number][] {
  const out: [number, number][] = [];
  for (let row = 0; row < deep; row++) for (let col = 0; col < across; col++) if (!beltTakes(col, row, across, deep, d, beltZ, reach)) out.push([col, row]);
  return out;
}

/**
 * How a store's heap is laid in a box `w` by `d`: the things in it are drawn as big as each one
 * of a stack on the goods belts (`scale` of a thing `wide` across), a place a thing and a little.
 */
export function heapGrid(w: number, d: number, wide: number, scale: number): { across: number; deep: number } {
  const room = wide * scale + 0.1;
  return { across: Math.max(1, Math.floor(w / room)), deep: Math.max(1, Math.floor(d / room)) };
}

/** How many layers a store's heap may have: as many as the most it holds takes, `per` places a layer (at least one). */
export function heapLayers(cap: number, per: number): number {
  return Math.max(1, Math.ceil(Math.max(0, cap) / Math.max(1, per) - 1e-9));
}

export interface Depot {
  /** How many things are in each store; and (a layout sketch) spots where a few cans stand on a tray. */
  step(stores: Record<TruckName, number>, cansAt?: readonly (readonly [number, number, number])[]): void;
}

export function buildDepot(scene: Scene, tune: Tune, layout: Pick<Level3Layout, 'woolStore' | 'canStore'>, kit: Kit, paints: Paints): Depot {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.storeHigh');
  // (the trucks' routes and bays, and the goods' way into the stores, as the line's layout has them)
  const plan: Pick<Level3Layout, 'routes' | 'bays' | 'toStore' | 'woolStore' | 'canStore'> = { ...LAYOUT, ...layout };
  const places: Record<TruckName, StorePlace> = { cans: layout.canStore, wool: layout.woolStore };
  const KINDS = ['cans', 'wool'] as const;

  // the roads: each kind's U, its corners rounded, run on out of the picture at both ends (where
  // the two come together they lie one on the other)
  for (const kind of ['wool', 'cans'] as const) {
    const road = roadOf(plan.routes[kind], num('roadRound'), num('roadOut'));
    const points = road.way.walk(3, 0, road.way.length, 0.5).map((p) => [p.x, p.z] as const);
    kit.add('road', band({ points, half: num('roadWide') / 2, y0: 0, y1: kind === 'wool' ? 0.14 : 0.13, round: 0.1, ends: 'flat' }));
  }
  const trucks = buildTrucks(scene, tune, plan, paints);

  const feel = (k: string): number => tune.get(`level3feel.${k}` as 'level3feel.railHigh');
  /** A store's cream cap; bought bigger, the wall built up `railHigh` higher under it. */
  interface Store {
    cap: Mesh;
    more: Mesh;
    since: number;
    had: number;
  }
  const store = (at: StorePlace, paint: Paint, name: TruckName): Store => {
    const thick = num('storeThick');
    const high = num('storeHigh');
    const loop = boxLoop(at.x, at.z, at.w / 2 - thick / 2, at.d / 2 - thick / 2, at.turn, 0.9);
    // its wall, open from the ground up in two places: where the short belt comes in from where
    // the goods part, and where the loading belt goes out to the truck (a stub of wall left
    // between a gap and a corner is not built)
    const gap = storeGaps(at, plan.toStore[name][1], trucks.belts[name].from[2], thick, num('storeInGap'), num('storeOutGap'));
    const solid = wallRuns(loop, [gap.out, gap.in]).solid.filter((run) => runLength(run) >= 1);
    for (const points of solid) kit.add(paint, band({ points, half: thick / 2, y0: 0, y1: high, round: 0.3, ends: 'round' }));
    // (its floor its wall's colour a step darker)
    const floor = new Mesh(block(at.w - thick, STORE_FLOOR, at.d - thick, 0.12).applyMatrix4(placed(at.x, 0, at.z, at.turn)), clayTone(tune, name === 'cans' ? 'level3scene.canStoreFloor' : 'level3scene.woolStoreFloor'));
    floor.name = `level3-store-floor-${name}`;
    addToScene(scene, floor, { cast: false, receive: true });
    const meshOf = (parts: ReturnType<typeof band>[], material: ReturnType<Paints['of']>, label: string): Mesh => {
      const mesh = new Mesh(parts.length ? mergeGeometries(parts, false)! : band({ points: [[0, 0], [0.01, 0]], half: 0.01, y0: 0, y1: 0.01, round: 0 }), material);
      mesh.name = `level3-store-${label}-${name}`;
      addToScene(scene, mesh, { cast: true, receive: true });
      return mesh;
    };
    const cap = meshOf(solid.map((points) => band({ points, half: thick / 2 + 0.1, y0: high - 0.08, y1: high + 0.28, round: 0.18, ends: 'round' })), paints.of('cream'), 'cap');
    // (the wall built up: from just under its old top, as high again as railHigh, under the cap)
    const more = meshOf(solid.map((points) => band({ points, half: thick / 2, y0: 0, y1: 1, round: 0.3, ends: 'round' })), paints.of(paint), 'more');
    more.position.y = high - 0.05;
    more.visible = false;
    return { cap, more, since: Infinity, had: -1 };
  };
  const rails: Record<TruckName, Store> = { cans: store(layout.canStore, 'red', 'cans'), wool: store(layout.woolStore, 'blue', 'wool') };
  const pop = { ...readPop(tune), over: tune.get('level3feel.popOver') };
  let last = -1;

  // ----- the short belts into the stores: level, at the goods belts' height, from the edge of the
  // block where the goods part in through the gap in each store's wall; a kerb in the store's own
  // colour along both edges, feet where it is out in the open, chevrons running in
  const goodsTop = num('goodsTop');
  const goodsUnder = goodsTop - num('goodsThick');
  const entryWide = num('goodsWide');
  const kerbOf = { wide: num('kerbWide'), high: num('kerbHigh'), drop: num('kerbDrop') };
  const entries = {} as Record<TruckName, EntryBelt>;
  for (const name of KINDS) {
    const at = places[name];
    // (the block is the turntable's size: a model 4 m across, drawn sortScale as big)
    const e = entryBeltOf(at, plan.toStore[name][1], 2 * tune.get('level3machines.sortScale'), num('storeThick'), num('entryIn'));
    entries[name] = e;
    if ((e.to - e.from) * e.way < 0.3) continue;
    kit.add('grey', band({ points: [[e.x, e.from - e.way * 0.3], [e.x, e.to]], half: entryWide / 2, y0: goodsUnder, y1: goodsTop - 0.02, round: 0.25, ends: 'drum' }));
    for (const side of [-1, 1]) kit.add(name === 'wool' ? 'blue' : 'red', kerb(e.x + (side * entryWide) / 2, e.from + e.way * 0.2, e.x + (side * entryWide) / 2, e.to, goodsTop, kerbOf));
    const wall = at.z - (e.way * at.d) / 2;
    if ((wall - e.from) * e.way > 1.6) for (const side of [-1, 1]) kit.add('cream', stubFoot(num('beltFoot'), goodsUnder + 0.12), placed(e.x + side * (entryWide / 2 + num('beltFootOut')), 0, (e.from + wall) / 2));
  }
  const gate = gatePlanOf(plan.toStore.wool[1].x, plan.toStore.wool[1].z, 4 * tune.get('level3machines.sortScale'), goodsTop);
  const plateWays: Record<TruckName, number> = { wool: wayLength(plateWay(gate, 'wool')), cans: wayLength(plateWay(gate, 'cans')) };
  const ENTRY_BARS = 16;
  const entryFrom = new Vector3();
  const entryWay = new Vector3();
  const UP = new Vector3(0, 1, 0);
  const entryBars = new InstancedMesh(chevron(num('chevronAcross'), num('chevronLong'), num('chevronFat'), num('chevronHigh')), paints.of('chevron'), ENTRY_BARS);
  entryBars.name = 'level3-entry-bars';
  entryBars.frustumCulled = false;
  addToScene(scene, entryBars, { cast: false });

  // ----- what is in the stores: cans and blocks of wool (./cargo.ts); each one the same thing from
  // the short belt's end, about the heap, till it sets off up the loading belt (./store-flow.ts)
  const MOST = 160;
  const cargo = buildCargo(scene, tune, paints, 'level3-goods', MOST);
  const cam = cameraSpot(tune);
  const m4 = new Matrix4();
  const flows: Record<TruckName, StoreFlow> = { cans: createStoreFlow(), wool: createStoreFlow() };
  for (const name of KINDS)
    trucks.takeFrom(name, () => {
      const t = flows[name].take();
      return t && { at: t.at, turn: t.turn, tag: t.tag };
    });
  /** How far along its short belt each of the rules' goods was last step. */
  const lastS: Record<TruckName, Map<number, number>> = { cans: new Map(), wool: new Map() };
  /** The rules' goods on each short belt last step. */
  const onWay: Record<TruckName, Set<number>> = { cans: new Set(), wool: new Set() };
  // (each short belt's way as the rules have it: how long, how far along it the goods part, and the
  // belt's end, from where what goes on is in the air to its place)
  const lanes = {} as Record<TruckName, { way: Level3Layout['toStore'][TruckName]; total: number; partAt: number; endAt: number }>;
  for (const name of KINDS) {
    const way = plan.toStore[name];
    const e = entries[name];
    let endAt = 0;
    for (let i = 1; i < way.length; i++) {
      const a0 = way[i - 1];
      const b0 = way[i];
      const len = Math.hypot(b0.x - a0.x, b0.z - a0.z);
      if (Math.abs(a0.x - e.x) < 1e-6 && Math.abs(b0.x - e.x) < 1e-6 && (e.to - a0.z) * (e.to - b0.z) <= 0 && len > 0) {
        endAt += Math.abs(e.to - a0.z);
        break;
      }
      endAt += len;
    }
    lanes[name] = { way, total: routeLength(way), partAt: Math.hypot(way[1].x - way[0].x, way[1].z - way[0].z), endAt };
  }
  let first = true;

  return {
    step(stores, cansAt = []) {
      const state = level3State();
      const dt = last < 0 ? 0 : Math.max(0, state.time - last);
      const jumped = last >= 0 && (state.time < last || dt > num('truckJump'));
      last = state.time;
      cam.can = tune.get('level3scene.canSize');
      const scale = tune.get('level3.stackScale');
      const least = tune.get('level3.stackAcross');
      const goodsTopNow = num('goodsTop');
      // (off the short belt's end on to its place as fast as the belt goes, so it does not stop there or dart off)
      const times = { hop: num('entryFall'), arc: num('entryHop'), slide: num('storeSlide'), most: num('storeMost'), in: tune.get('level3.storeSpeed') };

      // each store's heap and what comes into it this step (before a truck may take from it)
      const now = {} as Record<TruckName, FlowComing & { own: { wide: number; high: number }; coming: number[] }>;
      for (const name of KINDS) {
        const at = places[name];
        const inner = { w: at.w - 2 * num('storeThick') - 0.3, d: at.d - 2 * num('storeThick') - 0.3 };
        // (a thing in the heap is as big as each one of a stack on the belts; a place a thing, a layer a thing high)
        const own = cargoSize(tune, name);
        const { across, deep } = heapGrid(inner.w, inner.d, own.wide, scale);
        const size = own.high * scale;
        // the heap's places: all but the ones the loading belt's foot lies in, a layer on a layer
        const c = Math.cos(at.turn);
        const s = Math.sin(at.turn);
        const free = heapPlaces(across, deep, inner.d, trucks.belts[name].from[2] - at.z, num('loadWide') / 2 + num('kerbWide') / 2 + (own.wide * scale) / 2 - 0.2);
        const per = Math.max(1, free.length);
        // (never more layers than the store holds: what the picture still has to load beyond that
        // lies in the top layer's places, not heaped up out of the box)
        const layers = heapLayers(state.stores[name].cap, per);
        const spot = (i: number): Vec3 => {
          const [col, row] = free[i % per] ?? [0, 0];
          const [lx, ly, lz] = heapSpot(Math.min(Math.floor(i / per), layers - 1) * across * deep + row * across + col, across, deep, inner.w, inner.d, size);
          return [at.x + lx * c + lz * s, STORE_FLOOR + ly, at.z - lx * s + lz * c];
        };
        // what is past the short belt's end (the rules still have it on the belt) is in the air to
        // its place; what has gone off the belt into the store since the last step too
        const lane = lanes[name];
        const here = new Set<number>();
        const coming: number[] = [];
        const past = new Map<number, number>();
        // (as far as it would have gone at the belt's speed: one that comes to the end of the rules'
        // way, where the belt ends too, stops there for a frame till the rules take it in)
        const step = tune.get('level3.storeSpeed') * dt;
        for (const g of state.goods) {
          if (g.kind !== name || g.on !== 'toStore') continue;
          here.add(g.id);
          const was = lastS[name].get(g.id) ?? g.s;
          lastS[name].set(g.id, g.s);
          if ((g.s > lane.endAt && lane.total > lane.endAt) || g.s >= lane.endAt - 1e-6) {
            coming.push(g.id);
            past.set(g.id, Math.max(g.s - lane.endAt, was + step - lane.endAt, 0));
          }
        }
        const arrived = jumped ? [] : [...onWay[name]].filter((id) => !here.has(id));
        // (one the rules took in this step: as far past the end as it would have gone)
        for (const id of arrived) past.set(id, Math.max(0, (lastS[name].get(id) ?? lane.endAt) + step - lane.endAt));
        for (const id of [...lastS[name].keys()]) if (!here.has(id)) lastS[name].delete(id);
        onWay[name] = here;
        // (it sets off from where it was drawn last on the belt: its end, or over the plate where the goods part)
        const endPose = onPlate(gate, name, lane.endAt - lane.partAt) ?? routeAt(lane.way, lane.endAt);
        now[name] = { own, coming, arrived, past: (id) => past.get(id) ?? 0, end: [endPose.x, goodsTopNow, endPose.z], endTurn: endPose.turn, spot, rest: (i) => at.turn + i * 1.3 };
        if (first || jumped) flows[name].clear();
        else flows[name].come(now[name], times);
      }

      noteBigGoods(state.goods);
      trucks.step(state);
      // a store bought bigger: its rail springs up (from the floor of its rim)
      for (const name of KINDS) {
        const r = rails[name];
        const level = state.lines.length === 0 ? 1 : state.upgrades[name === 'cans' ? 'canStore' : 'woolStore'].level;
        if (r.had >= 0 && level > r.had) r.since = 0;
        else r.since += dt;
        r.had = level;
        // (the wall going up out of its old top, the cap riding on it)
        const k = level >= 2 ? (popAt(r.since + pop.swapOut, pop).next ?? { xz: 1, y: 1, turn: 0 }).y : 0;
        r.more.visible = k > 0;
        r.more.scale.y = Math.max(1e-3, feel('railHigh') * k);
        r.cap.position.y = feel('railHigh') * k;
      }
      // the chevrons on the short belts run in, as fast as the things on them go (the rules' own
      // speed for that belt): out from under the block where the goods part, and over the drum at
      // the belt's end in the store, out of sight under it
      let b = 0;
      const drum = (goodsTop - 0.02 - goodsUnder) / 2 - 0.04;
      for (const name of KINDS) {
        const e = entries[name];
        const long = (e.to - e.from) * e.way;
        if (long < 0.3) continue;
        const speed = tune.get(name === 'wool' ? 'level3.woolStoreSpeed' : 'level3.storeSpeed');
        entryFrom.set(e.x, goodsTop - 0.06, e.from);
        entryWay.set(0, 0, e.way);
        for (const pose of beltMarks(long, 1.3, state.time * speed, { start: 'fade', end: 'drum' }, drum, 0.6)) {
          if (b >= ENTRY_BARS) break;
          entryBars.setMatrixAt(b++, markMatrix(m4, entryFrom, entryWay, UP, pose));
        }
      }
      entryBars.count = b;
      entryBars.instanceMatrix.needsUpdate = true;

      for (const name of KINDS) {
        const own = now[name].own;
        let n = 0;
        const put = (x: number, y: number, z: number, turn: number, s: number, who?: string, sx = 1, sy = 1): void => {
          if (n >= MOST) return;
          // (a big one, ../big-look.ts: as big and as tinted in the store and in the air to it as on the belt)
          const big = isBigTag(who);
          cargo.put(name, n++, cargoAt(m4, name, x, y, z, turn, s * bigScale(tune, name, big), cam, sx, sy), who, big);
        };
        // in the store (and what the rules have put on a truck that is still to go up the loading
        // belt: ./loading.ts), and in the air to it: as many as that, each where it is
        const flow = flows[name];
        flow.step(dt, { ...now[name], want: stores[name] + trucks.held(name) + now[name].coming.length, snap: first || jumped }, times);
        for (const t of flow.things()) {
          // (just landed: pressed a little, and back)
          const sy = t.landed >= 0 ? bounce(t.landed, num('storePressTime'), 0, -num('storePress')).size : 1;
          put(t.at[0], t.at[1], t.at[2], t.turn, scale, t.tag, 1 / Math.sqrt(sy), sy);
        }
        // on the short belt, from where ./index.ts leaves off drawing them (1.1 m before where the
        // goods part) to its end: along it as the rules have them, a stack as a stack
        const lane = lanes[name];
        const until = lane.way[1].x - 1.1;
        const side = stackAcrossOf(own.wide, scale, least);
        for (const g of state.goods) {
          if (g.kind !== name || g.on !== 'toStore') continue;
          // (off the belt's end: the store's, in the air to its place)
          if (now[name].coming.includes(g.id)) continue;
          const p = routeAt(lane.way, Math.min(g.s, lane.endAt));
          if (p.x < until) continue;
          // (over the plate where the goods part: on to it, along the gate's arm, and off to its own side)
          const over = onPlate(gate, name, plateEase(g.s - lane.partAt, gate.plate, plateWays[name])) ?? p;
          const cs = Math.cos(over.turn);
          const sn = Math.sin(over.turn);
          stackOf(g.count ?? 1, own.high, scale, side).forEach((k, i) => put(over.x + k.across * cs, goodsTop + k.up, over.z - k.across * sn, over.turn, k.scale, i === 0 ? `g${g.id}` : `g${g.id}+${i}`));
        }
        if (name === 'cans') {
          for (const [x, y, z] of cansAt) {
            for (let i = 0; i < 3; i++) put(x + Math.cos(i * 2.1) * 0.75, y, z + Math.sin(i * 2.1) * 0.75, i, 1);
          }
        }
        cargo.show(name, n);
      }
      first = false;
    },
  };
}
