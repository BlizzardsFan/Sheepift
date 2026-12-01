// The trodden earth under the first level's things (no three.js; drawn by ../grass/earth.ts): a patch
// round the foot of each, with an apron before the house's door. It spreads out from under a thing when that
// comes, and on when it gets bigger; gone, it closes up.
import type { EarthShape } from '../grass/earth';
import { onMap } from './common';
import type { Place } from './common';
import type { HouseSpots } from './spots';

/** How much earth (metres). */
export interface GroundSize {
  /** Round the house and the stand, and round a plate. */
  around: number;
  plate: number;
  /** Before the door: how far out of it, and how much wider than it. */
  door: number;
  doorSide: number;
}

/** A round thing's. */
export function roundEarth(p: Place, radius: number, around: number): EarthShape[] {
  return [{ ax: p.x, az: p.z, bx: p.x, bz: p.z, r: radius * p.scale + around }];
}

/** A house's: along its width, and an apron before its door. */
export function houseEarth(p: Place, h: HouseSpots, g: GroundSize): EarthShape[] {
  // (an oblong with round ends, as deep as the house)
  const deep = Math.min(h.halfWidth, h.halfDepth) * 0.92;
  const a = onMap(p, -(h.halfWidth - deep), 0);
  const b = onMap(p, h.halfWidth - deep, 0);
  // before the door: a round apron wider than the door, a little askew, that runs into the rest
  const r = 0.6 * g.door;
  const half = ((h.door.w ?? 0.4) / 2) * 0.9 + (0.5 * g.doorSide) / p.scale;
  const out = h.door.z + (g.door - r) / p.scale;
  const askew = 0.1 / p.scale;
  const left = onMap(p, h.door.x - half, out - askew);
  const right = onMap(p, h.door.x + half, out + askew);
  return [
    { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: deep * p.scale + g.around },
    { ax: left.x, az: left.z, bx: right.x, bz: right.z, r },
  ];
}

interface Grown {
  now: EarthShape;
  from: EarthShape;
  to: EarthShape;
  t: number;
}

const gone = (s: EarthShape): EarthShape => {
  // (out of the middle of its line)
  const x = (s.ax + s.bx) / 2;
  const z = (s.az + s.bz) / 2;
  return { ax: x, az: z, bx: x, bz: z, r: 0 };
};

const same = (a: EarthShape, b: EarthShape): boolean => a.ax === b.ax && a.az === b.az && a.bx === b.bx && a.bz === b.bz && a.r === b.r;

export interface Earth {
  /** What there should be under a thing now (by the thing's name; [] = it is gone); `at once`: it does not spread there. */
  want(thing: string, shapes: readonly EarthShape[], atOnce?: boolean): void;
  /** Spread on; true if anything moved. */
  step(dt: number, time: number): boolean;
  /** As far as it has spread, and full grown. */
  drawn(): EarthShape[];
  wanted(): EarthShape[];
}

export function createEarth(): Earth {
  const things = new Map<string, Grown[]>();
  return {
    want(thing, shapes, atOnce = false) {
      const had = things.get(thing) ?? [];
      if (atOnce && had.length === shapes.length) {
        things.set(
          thing,
          shapes.map((to) => ({ now: to, from: to, to, t: 0 })),
        );
        return;
      }
      const next: Grown[] = shapes.map((to, i) => {
        const g = had[i];
        if (g && same(g.to, to)) return g;
        const from = g ? g.now : gone(to);
        return { now: from, from, to, t: 0 };
      });
      for (let i = shapes.length; i < had.length; i++) {
        const to = gone(had[i].to);
        next.push(same(had[i].to, to) ? had[i] : { now: had[i].now, from: had[i].now, to, t: 0 });
      }
      things.set(thing, next);
    },
    step(dt, time) {
      let moved = false;
      for (const [name, list] of things) {
        for (const g of list) {
          if (same(g.now, g.to)) continue;
          moved = true;
          g.t += dt;
          const u = Math.min(1, g.t / Math.max(1e-3, time));
          const e = 1 - (1 - u) ** 3;
          const mix = (a: number, b: number): number => (u >= 1 ? b : a + (b - a) * e);
          g.now = { ax: mix(g.from.ax, g.to.ax), az: mix(g.from.az, g.to.az), bx: mix(g.from.bx, g.to.bx), bz: mix(g.from.bz, g.to.bz), r: mix(g.from.r, g.to.r) };
        }
        // (what has closed up is forgotten)
        const left = list.filter((g) => g.to.r > 0 || g.now.r > 0);
        if (left.length !== list.length) things.set(name, left);
      }
      return moved;
    },
    drawn: () => [...things.values()].flatMap((l) => l.map((g) => g.now)).filter((s) => s.r > 0),
    wanted: () => [...things.values()].flatMap((l) => l.map((g) => g.to)).filter((s) => s.r > 0),
  };
}
