// The wool and the cans on their way to the stores, where the line's rules have them (../api.ts
// goods): on the goods belt before each line, on the belt across the lines' ends, on the short way
// from there to where they part. They are drawn as in the stores (./cargo.ts: a can with its face
// on, a block of wool with a blue band). One sheep's wool goes as one thing and its cans as another
// (`count` of them): more than one is a stack, two side by side across the belt and so on up,
// smaller (stackOf). Each one gives a little bounce when it first shows (dropped on its belt).
// From the block where the wool and the cans part on, they are the stores' (./depot.ts).
import { Matrix4 } from 'three';
import type { Scene } from 'three';
import type { Tune } from '../../config/tune';
import { bounce } from '../../stations/curves';
import type { Level3Good } from '../api';
import { nearestOn, routeAt, routeLength } from '../layout';
import type { Level3Layout } from '../layout';
import { buildCargo, cameraSpot, cargoAt, cargoSize } from './cargo';
import type { Paints } from './paint';
import { inChute } from '../machines/drive';
import { landHop } from '../acts/land';
import { bigScale, noteBigGoods } from '../big-look';

export interface GoodSpot {
  id: number;
  kind: Level3Good['kind'];
  /** Where it stands: its bottom, on the belt's top. */
  x: number;
  y: number;
  z: number;
  /** The way its belt goes there (as three.js rotation.y). */
  turn: number;
  /** How many it is (a stack when more than one). */
  count: number;
  /** On its line's goods belt (where a machine drops it), not on the gather belt or the short ones. */
  onGoods: boolean;
  /** A big one (../big-look.ts). */
  big: boolean;
}

/** One in a stack: where it sits from the stack's bottom middle (`across` the belt, `up`), and its scale. */
export interface StackPlace {
  across: number;
  up: number;
  scale: number;
}

/**
 * How a stack of `count` stands on the belt, each thing `scale` of its full size (one on its own
 * too: a thing is one size wherever it is): one stands in the middle; more go two side by side
 * across the belt and `across` m either side of the middle, in layers one on
 * the other (a layer is `high` m at full size), an odd one on top in the middle.
 */
export function stackOf(count: number, high: number, scale: number, across: number): StackPlace[] {
  const n = Math.max(1, Math.round(count));
  if (n === 1) return [{ across: 0, up: 0, scale }];
  const out: StackPlace[] = [];
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / 2);
    const alone = i === n - 1 && n % 2 === 1;
    out.push({ across: alone ? 0 : i % 2 === 0 ? -across : across, up: layer * high * scale, scale });
  }
  return out;
}

/** How far either side of the belt's middle two side by side in a stack stand: `least`, or as far as keeps two things `wide` across (scaled `scale`) from running into each other. */
export function stackAcrossOf(wide: number, scale: number, least: number): number {
  return Math.max(least, (wide * scale) / 2);
}

/** The route a thing is on, as the rules have it. */
export function routeOfGood(g: Level3Good, layout: Level3Layout): Level3Layout['toStore']['wool'] | undefined {
  return g.on === 'goods' ? layout.lines[g.line]?.goods : g.on === 'gather' ? layout.gather[g.seg] : layout.toStore[g.kind];
}

type Flat = { x: number; z: number };

/**
 * A turn from one belt on to the next as drawn: the rules take a thing straight to the corner `c`
 * (coming along `din`) and straight on from it (along `dout`); drawn, it leaves the first line `rin`
 * m before the corner and comes on to the second `rout` m after it along one smooth curve (its way
 * turning all the time, no corner) exactly as long as that, so it goes round as fast as on the
 * belts. Given metres along it, from where it leaves the first line: where it is, and its way (as
 * three.js rotation.y).
 */
export function cornerCurve(c: Flat, din: Flat, dout: Flat, rin: number, rout: number): (d: number) => { x: number; z: number; turn: number } {
  const p0 = { x: c.x - din.x * rin, z: c.z - din.z * rin };
  const p1 = { x: c.x + dout.x * rout, z: c.z + dout.z * rout };
  const total = rin + rout;
  const N = 64;
  const at = (a: number, t: number): Flat => {
    const u = 1 - t;
    const q1 = { x: p0.x + din.x * a, z: p0.z + din.z * a };
    const q2 = { x: p1.x - dout.x * a, z: p1.z - dout.z * a };
    return { x: u * u * u * p0.x + 3 * u * u * t * q1.x + 3 * u * t * t * q2.x + t * t * t * p1.x, z: u * u * u * p0.z + 3 * u * u * t * q1.z + 3 * u * t * t * q2.z + t * t * t * p1.z };
  };
  const lengths = (a: number): number[] => {
    const out = [0];
    let was = at(a, 0);
    for (let k = 1; k <= N; k++) {
      const p = at(a, k / N);
      out.push(out[k - 1] + Math.hypot(p.x - was.x, p.z - was.z));
      was = p;
    }
    return out;
  };
  // (how far its handles reach: as far as makes it as long as the way the rules take, found by halving)
  let lo = 0;
  let hi = 3 * total;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (lengths(mid)[N] < total) lo = mid;
    else hi = mid;
  }
  const a = (lo + hi) / 2;
  const table = lengths(a);
  return (d) => {
    const want = Math.max(0, Math.min(table[N], d));
    let k = 1;
    while (k < N && table[k] < want) k++;
    const t = (k - 1 + (want - table[k - 1]) / Math.max(1e-9, table[k] - table[k - 1])) / N;
    const p = at(a, t);
    const q = at(a, Math.min(1, t + 1e-3));
    const b = at(a, Math.max(0, t - 1e-3));
    return { x: p.x, z: p.z, turn: Math.atan2(q.x - b.x, q.z - b.z) };
  };
}

interface Corners {
  /** Each line's goods belt on to the gather belt: the piece of it, where along it, how far either side the turn reaches, and the turn. */
  join: { seg: number; at: number; r: number; way: ReturnType<typeof cornerCurve> }[];
  /** Each piece of the gather belt on to the belts to the stores. */
  out: { r: number; way: ReturnType<typeof cornerCurve> }[];
}

const cornersOf = new WeakMap<Level3Layout, Corners>();

/** Which way a route goes `s` metres along it (a unit [x, z]). */
function wayAlong(route: readonly Flat[], s: number): Flat {
  const t = routeAt(route, s).turn;
  return { x: Math.sin(t), z: Math.cos(t) };
}

/** The turns as drawn between the goods belts, the gather belt and the belts to the stores (cornerCurve). */
export function goodsCorners(layout: Level3Layout): Corners {
  const had = cornersOf.get(layout);
  if (had) return had;
  const lenOf = layout.gather.map((r) => routeLength(r));
  const toStore = layout.toStore.wool;
  const first = Math.hypot(toStore[1].x - toStore[0].x, toStore[1].z - toStore[0].z);
  const out = layout.gather.map((r, k) => {
    // (as far as the gather belt is half wide, short of a join near its end and of half the first stretch to the stores)
    const rr = Math.max(0.05, Math.min(1, lenOf[k] / 2, first / 2));
    return { r: rr, way: cornerCurve(r[r.length - 1], wayAlong(r, lenOf[k]), wayAlong(toStore, 0), rr, rr) };
  });
  const join = layout.lines.map((l) => {
    const route = l.goods;
    const end = route[route.length - 1];
    let seg = 0;
    let best = Infinity;
    layout.gather.forEach((r, k) => {
      const p = routeAt(r, nearestOn(r, end));
      const d = Math.hypot(p.x - end.x, p.z - end.z);
      if (d < best) {
        best = d;
        seg = k;
      }
    });
    const at = nearestOn(layout.gather[seg], end);
    const len = routeLength(route);
    // (from where the goods belt is drawn to, over the gather belt to its middle; as far on along it, short of its end's turn)
    const r = Math.max(0.05, Math.min(1.15, len / 2, (lenOf[seg] - at - out[seg].r) / 2));
    return { seg, at, r, way: cornerCurve(end, wayAlong(route, len), wayAlong(layout.gather[seg], Math.min(lenOf[seg], at + 0.01)), r, r) };
  });
  const made = { join, out };
  cornersOf.set(layout, made);
  return made;
}

/** Where a thing `s` metres along the belt the rules have it on is drawn, its corners turned as cornerCurve has them. */
export function drawnAt(g: Level3Good, layout: Level3Layout, s: number): { x: number; z: number; turn: number } | null {
  const route = routeOfGood(g, layout);
  if (!route) return null;
  const c = goodsCorners(layout);
  const len = routeLength(route);
  const j = c.join[g.line];
  if (g.on === 'goods' && j && s > len - j.r) return j.way(s - (len - j.r));
  if (g.on === 'gather') {
    const o = c.out[g.seg];
    if (o && s > len - o.r) return o.way(s - (len - o.r));
    if (j && j.seg === g.seg && s >= j.at && s < j.at + j.r) return j.way(j.r + s - j.at);
  }
  if (g.on === 'toStore' && j) {
    const o = c.out[j.seg];
    if (o && s < o.r) return o.way(o.r + s);
  }
  return routeAt(route, Math.min(len, s));
}

/**
 * Where the goods are drawn: on top (`top` m up) of the belt each is on, as far along as the rules
 * have it (and `ahead` m more: see createCarry), round the corners from belt to belt as drawnAt has
 * them; the ones on their way to a store only while left of `until` (the block where they part).
 */
export function goodsSpots(goods: readonly Level3Good[], layout: Level3Layout, top: number, until: number, ahead: (g: Level3Good) => number = () => 0): GoodSpot[] {
  const out: GoodSpot[] = [];
  for (const g of goods) {
    // (one waiting in its machine's chute is the machine's to draw, in its outlet: ../machines/drive.ts inChute)
    if (inChute(g, layout)) continue;
    const route = routeOfGood(g, layout);
    if (!route) continue;
    // (on the way to the stores it is the depot's from `until` on, where the rules have it: by then
    // it is drawn where the rules have it, ahead of it by less and less as it comes near there)
    const plain = routeAt(route, g.s);
    if (g.on === 'toStore' && plain.x >= until) continue;
    const more = g.on === 'toStore' ? Math.min(ahead(g), 0.04 * (until - plain.x)) : ahead(g);
    const at = drawnAt(g, layout, g.s + more) ?? plain;
    out.push({ id: g.id, kind: g.kind, x: at.x, y: top, z: at.z, turn: at.turn, count: g.count ?? 1, onGoods: g.on === 'goods', big: g.big === true });
  }
  return out;
}

/**
 * What the rules lose of a thing's way for a frame: a step that takes it past a belt's end puts it
 * at the next belt's start, the rest of that step's way dropped; one that comes to where a goods
 * belt waits its turn to go on to the gather belt stops there for that frame, though it goes on the
 * next. Either way it would all but stand for a frame. Drawn, it goes on at its belt's speed, at
 * most `most` m ahead of where the rules have it (never behind), and gives that back slowly
 * (`giveBack` of its belt's speed), so it neither stands nor is ever seen going back. One that
 * really stops is drawn stopping that little way on, and goes on from there as the rules do.
 */
export interface Carry {
  /** Follow the goods one more step, `dt` s on (the rules' own time); `speed` is how fast the rules move a thing on that belt. */
  step(goods: readonly Level3Good[], dt: number, speed: (g: Level3Good) => number): void;
  ahead(g: Level3Good): number;
}

export function createCarry(layout: Level3Layout, giveBack: number, most: number): Carry {
  const was = new Map<number, { belt: string; s: number; c: number; moving: boolean }>();
  const beltOf = (g: Level3Good): string => `${g.on}/${g.on === 'goods' ? g.line : g.seg}`;
  const routeOfBelt = (belt: string): Level3Layout['toStore']['wool'] | undefined => {
    const [on, k] = belt.split('/');
    return on === 'goods' ? layout.lines[Number(k)]?.goods : on === 'gather' ? layout.gather[Number(k)] : undefined;
  };
  return {
    step(goods, dt, speed) {
      const here = new Set<number>();
      for (const g of goods) {
        here.add(g.id);
        const route = routeOfGood(g, layout);
        const before = was.get(g.id);
        const belt = beltOf(g);
        let c = 0;
        let moving = false;
        if (before && route && dt > 0 && dt < 0.25) {
          let went = g.s - before.s;
          if (before.belt !== belt) {
            // (from the last belt's end to where it came on to this one: the gather belt is joined part way along)
            const old = routeOfBelt(before.belt);
            went = old ? routeLength(old) - before.s + (g.s - nearestOn(route, old[old.length - 1])) : speed(g) * dt;
          }
          went = Math.max(0, went);
          const step = speed(g) * dt;
          moving = went > 0.5 * step;
          c = before.c;
          // (held for a frame after going on: drawn going on; held longer: drawn standing where it got to)
          if (went < step && (moving || before.moving)) c = Math.min(most, c + step - went);
          // (given back only while it goes on, never so much that it is drawn going back)
          if (went > 0) c = Math.max(0, c - Math.min(went, giveBack * step));
        }
        was.set(g.id, { belt, s: g.s, c, moving });
      }
      for (const id of was.keys()) if (!here.has(id)) was.delete(id);
    },
    ahead: (g) => was.get(g.id)?.c ?? 0,
  };
}

export interface BeltGoods {
  step(goods: readonly Level3Good[], now: number): void;
  /** Drawn in the last step. */
  readonly shown: number;
}

export function buildBeltGoods(scene: Scene, tune: Tune, layout: Level3Layout, paints: Paints, until: number): BeltGoods {
  const MOST = 1024;
  const cargo = buildCargo(scene, tune, paints, 'level3-belt', MOST);
  const cam = cameraSpot(tune);
  /** When each one was first seen (for its bounce). */
  const seen = new Map<number, number>();
  const carry = createCarry(layout, tune.get('level3scene.carryBack'), tune.get('level3scene.carryMost'));
  let last = -1;
  const speedOf = (g: Level3Good): number => tune.get(g.on === 'goods' ? 'level3.goodsSpeed' : g.on === 'gather' ? 'level3.gatherSpeed' : 'level3.storeSpeed');
  const m4 = new Matrix4();
  let shown = 0;

  return {
    get shown() {
      return shown;
    },
    step(goods, now) {
      noteBigGoods(goods);
      carry.step(goods, last < 0 ? 0 : now - last, speedOf);
      last = now;
      const spots = goodsSpots(goods, layout, tune.get('level3scene.goodsTop'), until, carry.ahead);
      cam.can = tune.get('level3scene.canSize');
      const scale = tune.get('level3.stackScale');
      // (a layer of a stack is a thing's height; two side by side never closer than they are wide)
      const size = { cans: cargoSize(tune, 'cans'), wool: cargoSize(tune, 'wool') };
      const least = tune.get('level3.stackAcross');
      const across = { cans: stackAcrossOf(size.cans.wide, scale, least), wool: stackAcrossOf(size.wool.wide, scale, least) };
      const here = new Set<number>();
      const n = { cans: 0, wool: 0 };
      for (const g of spots) {
        here.add(g.id);
        if (!seen.has(g.id)) seen.set(g.id, now);
        if (n[g.kind] >= MOST) continue;
        // (a thing on its goods belt has come all the way out of its machine's door, drawn by the
        // machine every frame: down the rollers' slide, or a can hopping down out of the canning
        // machine's door; it does not show itself again as if out of nothing, it only lands)
        const outOfDoor = g.onGoods;
        const b = outOfDoor ? { turn: 0, size: 1 } : bounce(now - (seen.get(g.id) ?? now), tune.get('level3scene.goodsPopTime'), 0, tune.get('level3scene.goodsPop'));
        // (across the belt is the thing's own x: its belt runs along its own z; it squashes and
        // stretches as it lands, keeping its volume about the same)
        const c = Math.cos(g.turn);
        const sn = Math.sin(g.turn);
        // (just landed on its goods belt out of its machine: knocked flat, two little hops: ../acts/land.ts;
        // a block of wool has come down onto it off the rollers' slide, ../machines/roller.ts)
        const since = now - (seen.get(g.id) ?? now);
        const drop = tune.get('level3scene.landDrop');
        const fall = 0;
        const hop = !g.onGoods ? { up: 0, squash: 0 } : since < fall ? { up: drop * (1 - (since / fall) ** 2), squash: 0 } : landHop(since - fall, drop, tune.get('level3scene.landFall'), g.kind === 'cans' ? 1 : tune.get('level3scene.landWool'));
        const tall = 1 + hop.squash;
        for (const at of stackOf(g.count, size[g.kind].high, scale, across[g.kind])) {
          if (n[g.kind] >= MOST) break;
          const off = at.across * b.size;
          cargoAt(m4, g.kind, g.x + off * c, g.y + hop.up + (at.up / b.size) * tall, g.z - off * sn, g.turn, at.scale * bigScale(tune, g.kind, g.big), cam, b.size / Math.sqrt(tall), tall / b.size);
          cargo.put(g.kind, n[g.kind]++, m4, `g${g.id}`, g.big);
        }
      }
      for (const id of seen.keys()) if (!here.has(id)) seen.delete(id);
      cargo.show('cans', n.cans);
      cargo.show('wool', n.wool);
      shown = n.cans + n.wool;
    },
  };
}
