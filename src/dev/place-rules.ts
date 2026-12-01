// Putting the first level's things down by hand (./place.ts): which values that is, what is wrong
// with a spot, and how far out a thing can go. Plain numbers, no page.
import type { TuneItem, TuneSnapshot } from '../config/tune-core';
import { earthDistance } from '../grass/earth';
import type { EarthShape } from '../grass/earth';
import type { Ways } from '../sheep/ways';
import type { ThingName } from '../stations/index';
import { changedSnapshot, formatSaveText } from './saved';

/** The values that say where a thing stands (and how it is turned). */
export const PLACE_KEYS: Readonly<Record<ThingName, readonly string[]>> = {
  house: ['houseX', 'houseZ', 'houseTurn'],
  stand: ['standX', 'standZ', 'standTurn'],
  cake: ['cake1X', 'cake1Z', 'cake2X', 'cake2Z', 'cake3X', 'cake3Z', 'cake4X', 'cake4Z'],
};

const ALL: ReadonlySet<string> = new Set(Object.values(PLACE_KEYS).flat().map((k) => `stations.${k}`));

/** Only those values, of everything there is. */
export function placeItems<T extends TuneItem>(items: readonly T[]): T[] {
  return items.filter((i) => ALL.has(i.path));
}

/** The places as text: `stations.houseX = -8.9`, one a line, those that are not where they come. */
export function placeText(items: readonly TuneItem[]): string {
  return formatSaveText(placeItems(items));
}

/** What is saved in this browser, with the places as they are now and everything else in it as it was. */
export function withPlaces(saved: TuneSnapshot | null, items: readonly TuneItem[]): TuneSnapshot {
  const out: TuneSnapshot = {};
  for (const [group, values] of Object.entries(saved ?? {})) {
    const kept = Object.entries(values).filter(([key]) => !ALL.has(`${group}.${key}`));
    if (kept.length > 0) out[group] = Object.fromEntries(kept);
  }
  for (const [group, values] of Object.entries(changedSnapshot(placeItems(items)))) out[group] = { ...out[group], ...values };
  return out;
}

export interface Round {
  x: number;
  z: number;
  r: number;
}

/** A shape's ground as circles along its line. */
export function rounds(s: EarthShape): Round[] {
  const long = Math.hypot(s.bx - s.ax, s.bz - s.az);
  const n = Math.max(1, Math.ceil(long / Math.max(0.1, s.r * 0.5)) + 1);
  return Array.from({ length: n }, (_, i) => {
    const u = n > 1 ? i / (n - 1) : 0;
    return { x: s.ax + (s.bx - s.ax) * u, z: s.az + (s.bz - s.az) * u, r: s.r };
  });
}

/** How far apart the grounds of two shapes are, metres (below 0: they overlap by so much). */
export function apart(a: EarthShape, b: EarthShape): number {
  return Math.min(...rounds(a).map((c) => earthDistance(b, c.x, c.z) - c.r)) - b.r;
}

/** Something a thing must not stand on: how far a point is from it (below 0: in it). */
export interface InTheWay {
  label: string;
  distance(x: number, z: number): number;
}

/** A box on the ground, turned as three.js turns (rotation.y). */
export function boxInTheWay(label: string, at: { x: number; z: number; turn: number; width: number; depth: number }): InTheWay {
  const c = Math.cos(at.turn);
  const s = Math.sin(at.turn);
  return {
    label,
    distance(x, z) {
      const dx = x - at.x;
      const dz = z - at.z;
      const qx = Math.abs(dx * c - dz * s) - at.width / 2;
      const qz = Math.abs(dx * s + dz * c) - at.depth / 2;
      return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
    },
  };
}

export const roundInTheWay = (label: string, o: Round): InTheWay => ({ label, distance: (x, z) => Math.hypot(x - o.x, z - o.z) - o.r });

/** A thing as it stands there, for the check. */
export interface Placed {
  name: string;
  label: string;
  foot: EarthShape;
  doors: readonly { x: number; z: number }[];
}

export interface Ground {
  /** How far a point is outside the map's outline, metres (below 0: inside). */
  edge(x: number, z: number): number;
  /** Rocks, trees, the barn. */
  fixed: readonly InTheWay[];
  /** Room round a point for a sheep, the least it stands in, and the ways there are. */
  room(x: number, z: number): number;
  least: number;
  ways: Pick<Ways, 'open'>;
}

/** Touching by so much is no harm, metres. */
const TOUCH = 0.05;
/** A sheep is at a door this near it, metres. */
const AT_DOOR = 0.6;

/** What is wrong with where each of them stands, by name (nothing: an empty list). */
export function problems(things: readonly Placed[], ground: Ground): Map<string, string[]> {
  const out = new Map<string, string[]>(things.map((t) => [t.name, []]));
  for (const t of things) {
    const say = (what: string): void => {
      const list = out.get(t.name)!;
      if (!list.includes(what)) list.push(what);
    };
    for (const o of things) if (o !== t && apart(t.foot, o.foot) < -TOUCH) say(`压到${o.label}`);
    const on = rounds(t.foot);
    for (const f of ground.fixed) if (on.some((c) => f.distance(c.x, c.z) - c.r < -TOUCH)) say(`压到${f.label}`);
    if (on.some((c) => ground.edge(c.x, c.z) + c.r > TOUCH)) say('出了纸边');
    if (!t.doors.some((d) => ground.room(d.x, d.z) >= ground.least - AT_DOOR && ground.ways.open(d.x, d.z))) say('羊走不到');
  }
  return out;
}

/** The nearest spot to (x, z) that is at least `inside` metres within the outline. */
export function keepIn(x: number, z: number, edge: Ground['edge'], inside: number): { x: number; z: number } {
  const e = 0.01;
  for (let i = 0; i < 24; i++) {
    const over = edge(x, z) + inside;
    if (over <= 1e-4) break;
    const gx = (edge(x + e, z) - edge(x - e, z)) / (2 * e);
    const gz = (edge(x, z + e) - edge(x, z - e)) / (2 * e);
    const l = Math.hypot(gx, gz) || 1;
    x -= (gx / l) * over;
    z -= (gz / l) * over;
  }
  return { x, z };
}

/** The same for several moved together by (dx, dz): how far they can go, all of them staying within it. */
export function keepAllIn(from: readonly { x: number; z: number }[], dx: number, dz: number, edge: Ground['edge'], inside: number): { dx: number; dz: number } {
  for (let k = 0; k < 6; k++) {
    let moved = false;
    for (const p of from) {
      const to = keepIn(p.x + dx, p.z + dz, edge, inside);
      if (Math.hypot(to.x - p.x - dx, to.z - p.z - dz) < 1e-3) continue;
      dx = to.x - p.x;
      dz = to.z - p.z;
      moved = true;
    }
    if (!moved) break;
  }
  return { dx, dz };
}

/** An angle in degrees, from over -180 to 180, whole. */
export function wholeTurn(deg: number): number {
  const d = ((((Math.round(deg) + 180) % 360) + 360) % 360) - 180;
  return d === -180 ? 180 : d;
}
