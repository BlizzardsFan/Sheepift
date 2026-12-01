// Holding the picture over a page change. Opening another page of the game (the first level going
// on to the second) is a full reload: between the old page's last frame and the new page's first,
// the browser would show an empty page. So the old page keeps its last frame (keepFrame, right
// after it is drawn) in sessionStorage, and the new page puts it over everything at once, before
// any of the game is loaded (the small script in index.html, which reads HELD_KEY and makes
// #HELD_ID). Once the new page has drawn its own frames, releaseHeldFrame takes it away.
// Nothing here depends on ?dev=: the page change itself decides when to keep a frame.
import { DefaultLoadingManager } from 'three';
import { inFrame, onRelease } from '../onepage/api';
import type { GameTime } from '../main';

/** The sessionStorage key and the id of the picture over the page (index.html uses both as written here). */
export const HELD_KEY = 'held-frame';
export const HELD_ID = 'held-frame';

/** How the kept frame is written (jpeg quality, 0..1). */
const HELD_QUALITY = 0.92;

/** What is kept: the picture, where on the page the canvas was and how big the window was. */
export interface HeldFrame {
  url: string;
  vw: number;
  vh: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** The next page shows it only until this Date.now() (it was kept hold.freshMs before). */
  until: number;
}

/**
 * Draws a piece of the page that is not in the canvas (a button made of HTML) over the kept frame.
 * `g` is set up so that one unit is one CSS pixel of the page; `k` is canvas pixels per CSS pixel
 * (for lengths a transform does not reach, such as a filter's shadow).
 */
export type HeldPainter = (g: CanvasRenderingContext2D, k: number) => Promise<void> | void;

/** Each painter with where it stands on the page (its CSS z-index): higher ones are drawn over lower ones. */
const painters = new Map<HeldPainter, number>();

/**
 * Have `paint` draw over every frame kept from now on, at `z` (the z-index of what it draws on the
 * page, so the kept frame stacks them as the page did). Returns a function that stops it.
 */
export function paintOverHeld(paint: HeldPainter, z = 0): () => void {
  painters.set(paint, z);
  return () => void painters.delete(paint);
}

/** How long the painters may take before the frame is kept without what they have not drawn yet. */
const PAINT_WAIT_MS = 400;

/**
 * What each painter drew the last time it was asked, and for which canvas size and place: a frame
 * kept all at once, as the page is left (keepFrameLeaving), cannot wait for a painter that has to
 * load a picture first, so it puts this in instead.
 */
const drawnBefore = new Map<HeldPainter, { layer: HTMLCanvasElement; key: string }>();
const placeKey = (canvas: HTMLCanvasElement, r: DOMRect): string => `${canvas.width}x${canvas.height}@${r.left},${r.top},${r.width}`;

/** Each painter on a layer of its own, as fast as each can (none waited for longer than PAINT_WAIT_MS); remembered for keepFrameLeaving. */
async function paintLayers(canvas: HTMLCanvasElement, r: DOMRect): Promise<{ z: number; layer: HTMLCanvasElement | null }[]> {
  const k = canvas.width / r.width;
  const key = placeKey(canvas, r);
  const layers = [...painters].map(([p, z]) => ({ p, z, layer: null as HTMLCanvasElement | null }));
  const paint = async (one: (typeof layers)[number]): Promise<void> => {
    const layer = document.createElement('canvas');
    layer.width = canvas.width;
    layer.height = canvas.height;
    const lg = layer.getContext('2d');
    if (!lg) return;
    lg.setTransform(k, 0, 0, k, -r.left * k, -r.top * k);
    try {
      await one.p(lg, k);
      one.layer = layer;
      drawnBefore.set(one.p, { layer, key });
    } catch {
      // (that piece is left out)
    }
  };
  await Promise.race([Promise.all(layers.map(paint)), new Promise((done) => setTimeout(done, PAINT_WAIT_MS))]);
  return layers;
}

/**
 * Keep what the canvas shows now, for the next page. Call it right after a draw, in the same task
 * (a WebGL canvas is cleared once its frame has gone to the screen): it is copied at once, then the
 * painters (paintOverHeld) draw over the copy, and it is kept when they are done; go to the next
 * page after that. False when it could not be kept (no room in sessionStorage, a canvas that cannot
 * be read): the next page then opens over the plain paper colour (index.html).
 */
export async function keepFrame(canvas: HTMLCanvasElement, freshMs: number, now = Date.now()): Promise<boolean> {
  // (in one page, ?variant=onepage=on: the level before stays on the screen until the next is drawn; nothing to keep)
  if (inFrame()) return false;
  try {
    const r = canvas.getBoundingClientRect();
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const g = copy.getContext('2d');
    if (!g || !copy.width || !r.width) return false;
    g.drawImage(canvas, 0, 0);
    // (each on a layer of its own, as fast as each can; then the layers that are done, lowest first)
    const layers = await paintLayers(canvas, r);
    for (const { layer } of layers.sort((a, b) => a.z - b.z)) if (layer) g.drawImage(layer, 0, 0);
    return storeHeld(copy, r, now + freshMs);
  } catch {
    try {
      sessionStorage.removeItem(HELD_KEY);
    } catch {
      // (no storage at all)
    }
    return false;
  }
}

/** Keep the picture (painted over already) for the next page: false when it could not be. */
function storeHeld(copy: HTMLCanvasElement, r: DOMRect, until: number): boolean {
  // (jpeg: written in a tenth of the time webp takes at this size, so the page waits less to change;
  // it is up only while the next page loads. A browser that cannot write it gives png, which is
  // bigger but fine)
  const url = copy.toDataURL('image/jpeg', HELD_QUALITY);
  if (!url.startsWith('data:image/')) return false;
  const held: HeldFrame = { url, vw: window.innerWidth, vh: window.innerHeight, left: r.left, top: r.top, width: r.width, height: r.height, until };
  sessionStorage.setItem(HELD_KEY, JSON.stringify(held));
  return true;
}

/** One page's frame, let go once the next level is up (src/onepage/api.ts): nothing kept as it goes. */
let letGo = false;
if (inFrame()) onRelease(() => void (letGo = true));

/**
 * Keep the picture as the page is being left without the game asking (the player reloads it): a
 * frame is drawn and kept all at once, in this task, since the page will not wait. A painter that
 * draws at once is drawn; one that has to wait (a picture to load) is put in as it last drew, when
 * that was for this same canvas. Nothing is kept over a frame the game kept itself just before.
 */
export function keepFrameLeaving(time: GameTime, canvas: HTMLCanvasElement, freshMs: number, now = Date.now()): boolean {
  // (a frame of one page let go by its shell: it is not being left with anything to show)
  if (letGo) return false;
  try {
    if (sessionStorage.getItem(HELD_KEY) !== null) return false;
    time.step(0);
    const r = canvas.getBoundingClientRect();
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const g = copy.getContext('2d');
    if (!g || !copy.width || !r.width) return false;
    g.drawImage(canvas, 0, 0);
    const k = canvas.width / r.width;
    const key = placeKey(canvas, r);
    const layers: { z: number; layer: HTMLCanvasElement }[] = [];
    for (const [p, z] of painters) {
      const layer = document.createElement('canvas');
      layer.width = copy.width;
      layer.height = copy.height;
      const lg = layer.getContext('2d');
      if (!lg) continue;
      lg.setTransform(k, 0, 0, k, -r.left * k, -r.top * k);
      let done = false;
      try {
        const out = p(lg, k);
        // (drawn at once only when it gave no promise: one that did may not have drawn yet)
        done = !(out instanceof Promise);
        if (out instanceof Promise) out.catch(() => undefined);
      } catch {
        done = false;
      }
      const before = drawnBefore.get(p);
      if (done) layers.push({ z, layer });
      else if (before && before.key === key) layers.push({ z, layer: before.layer });
    }
    for (const { layer } of layers.sort((a, b) => a.z - b.z)) g.drawImage(layer, 0, 0);
    return storeHeld(copy, r, now + freshMs);
  } catch {
    return false;
  }
}

/**
 * On a page that is to keep its picture when it is reloaded: the painters are asked once the page is
 * up, and again a moment after anything that may change what they draw (the window resized, a
 * click or a key: the sound turned down, the menu), so that keepFrameLeaving has it; and the
 * picture is kept as the page goes.
 */
export function keepFrameOnLeave(time: GameTime, canvas: HTMLCanvasElement, freshMs: () => number, afterMs = 400): void {
  let soon: ReturnType<typeof setTimeout> | null = null;
  const ask = (): void => {
    soon = null;
    if (document.visibilityState !== 'visible' || painters.size === 0) return;
    const r = canvas.getBoundingClientRect();
    if (!canvas.width || !r.width) return;
    void paintLayers(canvas, r);
  };
  const later = (): void => {
    if (soon !== null) clearTimeout(soon);
    soon = setTimeout(ask, afterMs);
  };
  setTimeout(ask, 300);
  setTimeout(ask, 1500);
  for (const type of ['resize', 'pointerup', 'keyup']) window.addEventListener(type, later);
  window.addEventListener('pagehide', () => void keepFrameLeaving(time, canvas, freshMs()));
}

/** keepFrame outside a frame (a click): draw one first (a step of 0 s), then keep it. */
export function keepFrameNow(time: GameTime, canvas: HTMLCanvasElement, freshMs: number): Promise<boolean> {
  time.step(0);
  return keepFrame(canvas, freshMs);
}

/**
 * Only this to wait for before the held picture goes (then its frames), instead of everything still
 * loading: set by a page that covers its own world with something of its own at first (the second
 * level come from the first lays the first level's picture over it, src/trans1/arrive.ts), so its
 * models may come in under that.
 */
let only: { done: boolean } | null = null;
export function holdOnlyFor(what: Promise<unknown>): void {
  const it = { done: false };
  only = it;
  void Promise.allSettled([what]).then(() => {
    it.done = true;
  });
}

/** What takes the held picture away when it is time, instead of it just going (null: it is removed). */
let releaser: ((held: HTMLElement) => void) | null = null;

/**
 * Have `take` take the held picture away, when releaseHeldFrame would remove it (the title blows the
 * ending's last frame off as a cloud: src/flow/title-cloud.ts). It must remove it itself.
 */
export function releaseHeldWith(take: ((held: HTMLElement) => void) | null): void {
  releaser = take;
}

/**
 * On the new page: take the held picture away once nothing is loading any more (models and
 * pictures through three's default loading manager, and whatever `waitFor` gives) and this page has
 * drawn `frames` frames of its own since. It goes in the tick before that frame's draw, so what
 * shows instead is a whole frame. Does nothing (and calls nothing) when there is none.
 */
export function releaseHeldFrame(time: GameTime, frames: number, waitFor: () => Promise<unknown>[] = () => []): void {
  const held = document.getElementById(HELD_ID);
  if (!held) return;
  const manager = DefaultLoadingManager;
  const { onStart, onLoad } = manager;
  let loading = 0;
  manager.onStart = (...a) => {
    loading = 1;
    onStart?.(...a);
  };
  manager.onLoad = () => {
    loading = 0;
    onLoad?.();
  };
  let waiting = 1;
  void Promise.allSettled(waitFor()).then(() => {
    waiting = 0;
  });
  let seen = 0;
  const off = time.onTick(() => {
    // (frames drawn with nothing left to come in)
    seen = (only ? !only.done : loading) || waiting ? 0 : seen + 1;
    if (seen < frames) return;
    off();
    manager.onStart = onStart;
    manager.onLoad = onLoad;
    if (releaser) releaser(held);
    else held.remove();
  });
}
