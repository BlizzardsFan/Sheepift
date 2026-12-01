// How much the picture asks of the computer: high (the picture as it is made), medium or low. One
// setting for the whole game, set in the menu (src/menu/**) and kept in this browser beside the
// volumes and the language; ?quality=high / medium / low says it for this visit only. The end of
// the game clears the saved game, not this.
//
// A lower setting only ever turns values down from what the page has (the third level's sheep are
// already cut coarser than the first level's, and stay so); high puts back what the page had. Each
// value takes effect as soon as it changes (the sheep and the grass are built again, the picture
// is drawn at its new size), so a change shows at once, without a reload.
import type { Tune } from '../config/tune';
import type { TuneValue } from '../config/tune-core';
import { parseVariants } from '../world/variant';

export type Quality = 'high' | 'medium' | 'low';
export const QUALITIES: readonly Quality[] = ['high', 'medium', 'low'];

const STORAGE_KEY = 'paper-pasture.quality';

/**
 * What medium and low turn down, and to what. First values, set from what was measured to cost
 * the most (a page of many sheep: the pixels drawn, their multisampling, and the sheep's coats);
 * nobody has settled them.
 */
export const TURNED_DOWN: Record<Exclude<Quality, 'high'>, Readonly<Record<string, number | boolean>>> = {
  medium: {
    // drawn at no more pixels than the screen's CSS pixels (high: up to 1.5 a CSS pixel)
    'render.dprMax': 1,
    'post.samples': 2,
    // the sheep's coats cut as coarsely as the third level's (11,008 -> 4,888 triangles a sheep
    // there, with no difference seen at twice the size)
    'sheepLook2.clumpDetail': 1,
    'sheepLook2.coatMidDetail': 1,
    'sheepLook2.coatFineDetail': 1,
    'sheepLook2.tailDetail': 1,
    'sheepLook2.coreDetail': 2,
    'sheepLook2.nubDetail': 0,
    'sheepLook2.capDetail': 2,
    'sheepLook2.headSegments': 12,
    'sheepLook2.ballSegments': 8,
  },
  low: {
    'render.dprMax': 0.75,
    'post.samples': 0,
    'shadow.mapSize': 512,
    'sheepLook2.clumpDetail': 1,
    'sheepLook2.coatMidDetail': 1,
    'sheepLook2.coatFineDetail': 1,
    'sheepLook2.tailDetail': 1,
    'sheepLook2.coreDetail': 2,
    'sheepLook2.nubDetail': 0,
    'sheepLook2.capDetail': 2,
    'sheepLook2.headSegments': 12,
    'sheepLook2.ballSegments': 8,
    // about half the blades of grass (spacing x 1.4)
    'grassBlades.spacing': 0.21,
    // the third level's cloning pods on the roof: their bubbles, the lamb in each and the sparks
    // not drawn (only where the page has these values)
    'level3feel.podBubbles': false,
    'level3feel.podLamb': false,
    'level3feel.podSparks': false,
  },
};

/** The sheep's coats as finely as they are built, or (`lite`) as coarsely as the third level's. */
export type WoolMesh = 'full' | 'lite';
/**
 * Lite: side by side on the first level (a sheep in full wool, one held up close, its wool shaken
 * off) the coarser coat showed only at three times the size, as a few fewer bumps along its edge;
 * it is about a third of the triangles (a page of a hundred sheep: 9.9 million a frame -> 3.4).
 */
export const WOOL_MESH_DEFAULT: WoolMesh = 'lite';
/** The third level's coat (src/config/tune.ts level3sheep): what `lite` and medium and low cut the coats to. */
const LITE_COAT: Readonly<Record<string, number>> = {
  'sheepLook2.clumpDetail': 1,
  'sheepLook2.coatMidDetail': 1,
  'sheepLook2.coatFineDetail': 1,
  'sheepLook2.tailDetail': 1,
  'sheepLook2.coreDetail': 2,
  'sheepLook2.nubDetail': 0,
  'sheepLook2.capDetail': 2,
  'sheepLook2.headSegments': 12,
  'sheepLook2.ballSegments': 8,
};
/** The values that say how finely a coat is cut (the title's sheep keeps them as built). */
export const COAT_KEYS: readonly string[] = Object.keys(LITE_COAT);

/** ?variant=woolmesh=full / lite (pure); WOOL_MESH_DEFAULT without it. */
export function woolMeshAsked(search: string): WoolMesh {
  const v = parseVariants(search).woolmesh;
  return v === 'full' || v === 'lite' ? v : WOOL_MESH_DEFAULT;
}

const isQuality = (v: unknown): v is Quality => v === 'high' || v === 'medium' || v === 'low';

/** ?quality= on the address (pure), or null. */
export function qualityAsked(search: string): Quality | null {
  const v = (new URLSearchParams(search).get('quality') ?? '').trim().toLowerCase();
  return isQuality(v) ? v : null;
}

function initial(): Quality {
  if (typeof window !== 'undefined') {
    const asked = qualityAsked(window.location.search);
    if (asked) return asked;
  }
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isQuality(stored)) return stored;
  } catch {
    // (no storage: the default)
  }
  return 'high';
}

let current: Quality = initial();
const listeners = new Set<(q: Quality) => void>();

export function quality(): Quality {
  return current;
}

/** Switch (and keep the choice in this browser). */
export function setQuality(next: Quality): void {
  if (next === current || !isQuality(next)) return;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // (a convenience only)
  }
  for (const fn of [...listeners]) fn(next);
}

/** Read the kept choice again (a level built ahead in one page, now shown: the player may have switched meanwhile on the level before). */
export function rereadQuality(): void {
  setQuality(initial());
}

/** Called on every switch; returns the unsubscribe. */
export function onQualityChange(fn: (q: Quality) => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** The value `path` has at quality `q`, from what the page has (`base`): never more than that (pure). */
export function valueAt(q: Quality, path: string, base: TuneValue): TuneValue {
  if (q === 'high') return base;
  const to = TURNED_DOWN[q][path];
  if (to === undefined) return base;
  // (a thing drawn or not: off turns it off, never on)
  if (typeof to === 'boolean') return typeof base === 'boolean' ? base && to : base;
  // (the multisampling and the shadow map's size are options written as numbers)
  if (typeof base === 'string') return String(Math.min(Number(base), to));
  return typeof base === 'number' ? Math.min(base, to) : base;
}

const asBuilt = new Map<string, TuneValue>();
/** What `path` was on this page before the quality (or ?variant=woolmesh) changed it; undefined before installQuality. */
export function builtValue(path: string): TuneValue | undefined {
  return asBuilt.get(path);
}

/**
 * Put the quality in place on this page, before anything is built from these values, and follow
 * every switch. What the page has (its level's own values included) is read here, as high.
 * `liteCoat`: the sheep's coats as coarse as the third level's at every quality (?variant=woolmesh=lite).
 */
export function installQuality(tune: Tune, liteCoat = false): void {
  const set = tune.set as (path: string, value: TuneValue) => void;
  const get = tune.get as (path: string) => TuneValue;
  const paths = [...new Set([...Object.values(TURNED_DOWN).flatMap((t) => Object.keys(t)), ...COAT_KEYS])].filter((p) => tune.all().some((i) => i.path === p));
  for (const p of paths) asBuilt.set(p, get(p));
  const base = new Map(paths.map((p) => [p, liteCoat && p in LITE_COAT ? Math.min(get(p) as number, LITE_COAT[p]) : get(p)] as const));
  const apply = (q: Quality): void => {
    for (const p of paths) set(p, valueAt(q, p, base.get(p)!));
  };
  apply(current);
  onQualityChange(apply);
}
