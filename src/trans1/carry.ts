// From the first level to the second with the flock (the way between them, ./leave.ts and
// ./arrive.ts): what the first level's page hands the second's. The page changes once every sheep
// stands on the ground; the second level's page then plays the change itself, from the first
// level's camera and with the first level's world as one picture laid on the ground
// (./picture.ts), and goes on with these same sheep where they stood.
//
// Kept in sessionStorage, read once: a reload, or ?level=2&from=1 opened by hand with nothing
// kept, starts the second level as it always did.
import type { SheepSnapshot } from '../sheep/sim';

/** Which way the first level becomes the second (?variant=trans1=d|a|c|off): d the line across (default), a the cloth pulled away, c cut out and pasted onto the new page; off as before (the camera draws back, the new page opens with its own flock). */
export type Trans1Way = 'd' | 'a' | 'c' | 'off';

export interface Trans1Options {
  way: Trans1Way;
  /** The first level's end before it: on at once once the last card is bought (plain, default), or the cloth, the wind and all the wool first (burst). */
  out: 'burst' | 'plain';
  /** The line in d: a torn paper edge (default) or a clean line. */
  line: 'torn' | 'clean';
  /** The things in d: pasted on one by one once the line is through (after, default) or shown as the line goes (with). */
  props: 'after' | 'with';
  /** How a thing is put down: dropped from above (default) or popped up where it stands. */
  paste: 'drop' | 'pop';
  /** A sheep standing where a thing comes down: the thing comes down on time and the sheep hops off once the trough is down (hop, default); or it walks off first, each its own way, and the thing waits for it (walk: not right yet). */
  land: 'walk' | 'hop';
}

/**
 * How long the way waits (?variant=trans1wait=short, the default, or =old): short, with the cloud
 * carried, the first level's page goes once the sheep are down and a short beat (trans1.glanceShort)
 * has passed, not after trans1.cloudOut as well; the second level's line sets off as soon as the
 * page is up (trans1.lineInShort, not trans1.lineIn). Old: every beat as it was.
 */
export function trans1Wait(search: string): 'short' | 'old' {
  return new URLSearchParams(search).getAll('variant').includes('trans1wait=old') ? 'old' : 'short';
}

export function trans1Options(search: string): Trans1Options {
  const o: Trans1Options = { way: 'd', out: 'plain', line: 'torn', props: 'after', paste: 'drop', land: 'hop' };
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((s) => s.trim());
      if (k === 'trans1' && (v === 'd' || v === 'a' || v === 'c' || v === 'off')) o.way = v;
      if (k === 'out1' && (v === 'burst' || v === 'plain')) o.out = v;
      if (k === 'sweepLine' && (v === 'torn' || v === 'clean')) o.line = v;
      if (k === 'sweepProps' && (v === 'after' || v === 'with')) o.props = v;
      if (k === 'paste' && (v === 'drop' || v === 'pop')) o.paste = v;
      if (k === 'land1' && (v === 'walk' || v === 'hop')) o.land = v;
    }
  }
  return o;
}

/** One sheep's own look on the first level: its stage. */
export type CarriedStage = 'lamb' | 'teen' | 'adult';

export interface CarriedCamera {
  position: [number, number, number];
  /** Where its line of sight meets the ground. */
  target: [number, number, number];
  fov: number;
  near: number;
  far: number;
}

export interface Carried {
  /** When it was kept (Date.now()). */
  at: number;
  flock: SheepSnapshot;
  stages: Record<number, CarriedStage>;
  /** Each sheep's drawn size at the change (its grow spring), so it is drawn as big at once. */
  grown: Record<number, number>;
  camera: CarriedCamera;
  /** The first level's world without the sheep (./picture.ts). */
  picture: PictureInfo | null;
  /** The wool on the counter. */
  wool: number;
  /** The way the first level's sun stood (tune sun.azimuth): the second level's page turns it to its own as the change goes. */
  sun: number;
}

export interface PictureInfo {
  /** The camera the picture was taken with: projection times view, column-major. */
  viewProj: number[];
  /** The paper's colour round it (hex, sRGB), for where the picture does not reach. */
  paper: string;
  width: number;
  height: number;
}

export const CARRY_KEY = 'trans1-carry';
export const PICTURE_KEY = 'trans1-picture';
/** Kept longer ago than this, it is not taken (a page opened much later starts as always). */
const FRESH_MS = 60_000;

export function keepCarried(c: Carried, pictureUrl: string | null): boolean {
  try {
    sessionStorage.removeItem(PICTURE_KEY);
    sessionStorage.setItem(CARRY_KEY, JSON.stringify(c));
    if (pictureUrl) {
      try {
        sessionStorage.setItem(PICTURE_KEY, pictureUrl);
      } catch {
        // (no room: the change goes on without the picture)
        c.picture = null;
        sessionStorage.setItem(CARRY_KEY, JSON.stringify(c));
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** What the first level kept, once (it is taken away as it is read); null when there is nothing fresh. */
export function takeCarried(): { carried: Carried; picture: string | null } | null {
  try {
    const raw = sessionStorage.getItem(CARRY_KEY);
    const picture = sessionStorage.getItem(PICTURE_KEY);
    sessionStorage.removeItem(CARRY_KEY);
    sessionStorage.removeItem(PICTURE_KEY);
    if (!raw) return null;
    const carried = JSON.parse(raw) as Carried;
    if (!carried || !carried.flock || !Array.isArray(carried.flock.sheep)) return null;
    if (!(Date.now() - carried.at < FRESH_MS)) return null;
    return { carried, picture: carried.picture ? picture : null };
  } catch {
    return null;
  }
}

/** A thing's foot on the map: its box (m). */
export interface Foot {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Is (x, z) under the foot, or within `pad` m of it (pure)? */
export function underFoot(f: Foot, x: number, z: number, pad: number): boolean {
  return x > f.minX - pad && x < f.maxX + pad && z > f.minZ - pad && z < f.maxZ + pad;
}

/**
 * Where a sheep at (x, z) under a thing's foot walks to so as to be clear of it: `room` m past the
 * nearest side of it that leaves it on the field (half sizes halfX, halfZ, kept `edge` m inside), at
 * its own place along that side (pure).
 */
export function offFoot(f: Foot, x: number, z: number, room: number, field: { halfX: number; halfZ: number; edge: number }): { x: number; z: number } {
  const ins = (p: { x: number; z: number }): boolean => Math.abs(p.x) <= field.halfX - field.edge && Math.abs(p.z) <= field.halfZ - field.edge;
  const ways = [
    { d: x - f.minX, p: { x: f.minX - room, z } },
    { d: f.maxX - x, p: { x: f.maxX + room, z } },
    { d: z - f.minZ, p: { x, z: f.minZ - room } },
    { d: f.maxZ - z, p: { x, z: f.maxZ + room } },
  ].sort((a, b) => a.d - b.d);
  const way = ways.find((w) => ins(w.p)) ?? ways[0];
  return { x: Math.max(-field.halfX + field.edge, Math.min(field.halfX - field.edge, way.p.x)), z: Math.max(-field.halfZ + field.edge, Math.min(field.halfZ - field.edge, way.p.z)) };
}

/** Was this page opened by the way from the first level (?from=1)? */
export function cameFromLevel1(search: string): boolean {
  return new URLSearchParams(search).get('from') === '1';
}

let arrived: { carried: Carried; picture: string | null } | null | undefined;

/** On the second level's page: what the first level handed it, if it came that way (read once, the same every call). */
export function arrival(): { carried: Carried; picture: string | null } | null {
  if (arrived === undefined) arrived = typeof window !== 'undefined' && cameFromLevel1(window.location.search) ? takeCarried() : null;
  return arrived;
}

/**
 * While the second level's things are not put down yet (./arrive.ts), the sheep where one will
 * come down are not sent off it: ../level2/index.ts leaves its clearing (../level2/clear.ts) till
 * `clear` is false again; and then sends off only those `may` lets go (each a little after the
 * thing on it came down).
 */
export const arrivalHold: { clear: boolean; may: (id: number) => boolean } = { clear: false, may: () => true };

/**
 * Each lamb and teen of the flock as carried is given the size it will have grown (`grown`, of its
 * body's seed). The first level draws a lamb or teen small by its own size (src/level1/index.ts
 * sets it to its stage's), but the second level takes a sheep's own size, as it is when it is put
 * at a stage, for the size it grows into (src/level2/lambs-look.ts): left as it came, a carried
 * lamb was made small a second time there and grew up only to the lamb it had been.
 */
export function growCarried(
  sim: { readonly sheep: readonly { id: number; bodySeed: number }[]; setSize(id: number, size: number): boolean },
  stages: Readonly<Record<number, CarriedStage>>,
  grown: (seed: number) => number,
): void {
  for (const s of sim.sheep) {
    const stage = stages[s.id];
    if (stage === 'lamb' || stage === 'teen') sim.setSize(s.id, grown(s.bodySeed));
  }
}

/** The stages as the save writes a sheep (1 lamb, 2 teen, 3 grown: src/game/save.ts). */
const STAGE_NUMBER: Readonly<Record<CarriedStage, number>> = { lamb: 1, teen: 2, adult: 3 };

/**
 * The second level as the flock from the first begins it, in the saved game's terms (pure): every
 * thing at level 1 (as its shop has them, src/level2/order.ts carriedShop), the wool, each sheep's stage and the wool on it.
 */
export function carriedSave(c: Pick<Carried, 'flock' | 'stages' | 'wool'>): { ups: Record<string, number>; held: Record<string, number>; sheep: number[]; fleece: number[] } {
  const flock = [...c.flock.sheep].sort((a, b) => a.id - b.id);
  return {
    ups: { clone: 1, shear: 1, milk: 1, trough: 1 },
    held: { wool: Math.max(0, Math.round(c.wool)) },
    sheep: flock.map((s) => STAGE_NUMBER[c.stages[s.id] ?? 'adult']),
    // (the wool on each as it left: a sheep shorn there is not in full wool here)
    fleece: flock.map((s) => Math.max(0, s.fleece ?? 0)),
  };
}
