// The next level's files fetched ahead (each level is a page of its own: ./onward.ts). Once this
// level's last card (the "?") first shows, the models and pictures the next level's page loads are
// asked for as <link rel="prefetch">: the browser fetches them at its lowest priority, when it is
// idle, off the game's own thread, and keeps them, so the next page finds them already here instead
// of downloading them while its change plays (on itch.io: over the network). Nothing is decoded or
// built here; the music and sounds are the audio's own (src/audio).
// ?variant=preload=off: nothing fetched ahead, as before.
import type { Bus } from '../game/bus';
import { BACKDROP_FILES } from '../level2/backdrop';
import { PROP_FILES } from '../level2/props-models';
import { VACUUM_FILE } from '../level2/vacuum-view';
import { MACHINE_MODELS } from '../level3/machines/models';
import { TRUCK_SIZES } from '../level3/scene/trucks';
import { PRICE_TAG } from '../shop/parts';
import { stampFile } from '../stamp/icons';

/** The last card on a level's shop: the "?" that goes on to the next level. */
export const ONWARD_CARD: Readonly<Record<'level1' | 'level2', string>> = { level1: 'cloth', level2: 'belt' };

/** Is fetching ahead on (?variant=preload=off turns it off)? Pure. */
export function preloadOn(search: string): boolean {
  for (const value of new URLSearchParams(search).getAll('variant'))
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((s) => s.trim());
      if (k === 'preload' && v === 'off') return false;
    }
  return true;
}

/** The files (under the game's base, no leading slash) the next level's page loads that this one did not. Pure. */
export function nextFiles(next: 'level2' | 'level3'): string[] {
  const props = (f: string): string => `props/${f}`;
  if (next === 'level2')
    return [
      ...Object.values(BACKDROP_FILES).map((f) => props(f!)),
      ...Object.values(PROP_FILES).map((f) => props(`level2/${f}`)),
      props(VACUUM_FILE),
      props('level2/trough.glb'),
      ...['shear', 'clone', 'milk', 'milk-six', 'trough', 'sheep-bare'].map(stampFile),
    ];
  return [
    ...Object.values(MACHINE_MODELS).map(props),
    ...TRUCK_SIZES.map((t) => props(t.file)),
    props('l3-billboard.png'),
    props('l3-can-side.webp'),
    props('l3-can-top.webp'),
    PRICE_TAG.file,
    ...['lines', 'speed', 'needleDose', 'sprayThick', 'woolStore', 'canStore', 'truckEvery', 'truckSize'].map(stampFile),
    'ui/stamp/can.png',
  ];
}

/** What has been asked for on this page (tests). */
const asked: string[] = [];
export function prefetched(): readonly string[] {
  return asked;
}

/** Ask the browser for each file once, at its lowest priority (a link it fetches when idle). */
export function prefetchFiles(files: readonly string[], doc: Document = document, base: string = import.meta.env.BASE_URL): void {
  for (const f of files) {
    const href = `${base}${f}`;
    if (asked.includes(href)) continue;
    asked.push(href);
    const link = doc.createElement('link');
    link.rel = 'prefetch';
    link.href = href;
    doc.head.appendChild(link);
  }
}

/**
 * On a level that goes on (the first, the second): once its "?" card first shows, the next level's
 * files are fetched ahead. Called once by installOnward.
 */
export function installPrefetch(bus: Bus, level: 'level1' | 'level2', search: string = window.location.search, ask: (files: string[]) => void = (files) => prefetchFiles(files)): void {
  if (!preloadOn(search)) return;
  const card = ONWARD_CARD[level];
  const next = level === 'level1' ? 'level2' : 'level3';
  let done = false;
  const go = ({ id }: { id: string }): void => {
    if (done || id !== card) return;
    done = true;
    ask(nextFiles(next));
  };
  bus.on('market:show', go);
  bus.on('market:ready', go);
}
