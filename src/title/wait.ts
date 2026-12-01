// The title's opening waits for its pictures (the meadow's models, the name's letters, the buttons'
// faces: everything src/render/loading.ts counts), so on a slow line nothing pops in one by one.
// Until they are in, a page opened cold shows the bare paper (the canvas is hidden; the page behind
// it is the paper's colour) and a small "loading…" in the hand of the game's words, under the middle,
// with a thin bar under it (the menu's sound slider, thinner and shorter) that never stands still;
// they fade as the pictures come in and the opening plays from its start.
// The line and its bar are put on the page by index.html itself, before any of the game's code has
// come (the letters carried in the page, so they are there from the first paint and never change
// face): this takes them over. Where the page did not put them there, they are made here, at once.
// The bar: what has come in of what the title waits for (three's loading manager: items in over items
// asked for) moves it on, and between those it goes on creeping by itself, slower the further it is,
// never reaching its end; it only goes forward, and it is full only once everything is in. Its
// movement is a Web Animation of its transform, which the browser's compositor runs on its own: it
// goes on while the page is busy building the game.
// ?variant=loadtext=late: as it was before, the line (no bar) only once title.loadingAfter s have gone by.
// On a page with the last page's frame held over it, or the ending's paper, those cover it already
// (the page puts no line there; one comes only after title.loadingAfter s, as before, without a bar).
import { DefaultLoadingManager } from 'three';
import type { Tune } from '../config/tune';
import { addWordsFont, setWords, WORDS_FONT } from '../hud/words-font';
import { T } from '../i18n';
import { whenLoaded } from '../render/loading';
import { parseVariants } from '../world/variant';

/** Browser frames with nothing coming in before the opening may begin. */
const QUIET = 2;

/** The line index.html puts on the page. */
export const PAGE_LINE_ID = 'title-loading';

/** How far the bar may get before everything is in (it is full only then). */
export const BAR_SHORT_OF = 0.95;

/** ?variant=loadtext=late: the line only after title.loadingAfter s (the way it was first done). */
export function lateWords(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  return parseVariants(search).loadtext === 'late';
}

/** Where the bar creeps: from `from` toward `cap`, `from + (cap - from) * t / (t + tau)`, `t` in s (never there). */
export function creepAt(from: number, cap: number, tau: number, t: number): number {
  return from + ((cap - from) * t) / (t + Math.max(1e-3, tau));
}

/** Points along the creep, in units of tau (the same as index.html's). */
const STEPS = [0, 0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128];

/**
 * The keyframes of the bar's fill (scaleX): `lead` ms from `from` to `to`, then creeping from `to`
 * toward `cap` (creepAt) for 128 tau. Each one at least as far as the one before.
 */
export function creepFrames(from: number, to: number, cap: number, tau: number, lead: number): { frames: Keyframe[]; ms: number } {
  const creep = STEPS[STEPS.length - 1] * tau * 1000;
  const ms = lead + creep;
  const frames: Keyframe[] = [];
  const at = (offset: number, v: number): void => void frames.push({ offset, transform: `scaleX(${v.toFixed(4)})` });
  if (lead > 0) at(0, from);
  for (const s of STEPS) at((lead + s * tau * 1000) / ms, creepAt(to, cap, 1, s));
  return { frames, ms };
}

/** The page's own creep (index.html), before the game's code has come: toward this, half way in PAGE_TAU s. */
export const PAGE_CAP = 0.35;
export const PAGE_TAU = 3;

/** Where a bar's fill is along its keyframes (piecewise straight, as the browser plays them), `ms` after it began. */
export function frameValue(frames: readonly Keyframe[], duration: number, ms: number): number {
  const at = Math.min(1, Math.max(0, ms / duration));
  const v = (f: Keyframe): number => Number(/scaleX\(([-\d.e]+)\)/.exec(String(f.transform))?.[1] ?? 0);
  let prev = frames[0];
  for (const f of frames) {
    const o = f.offset ?? 0;
    const po = prev.offset ?? 0;
    if (o >= at) return o === po ? v(f) : v(prev) + ((v(f) - v(prev)) * (at - po)) / (o - po);
    prev = f;
  }
  return v(prev);
}

export interface LineBox {
  /** The words' size, px. */
  size: number;
  /** The bar, px. */
  wide: number;
  high: number;
  /** The top of the line, px from the top of the page. */
  top: number;
}

/**
 * Where the line and its bar are on a page `height` px high: title.loadingScale times the sizes, the
 * middle of the two at title.loadingAt of the height (the line 1.2 of the words' size high, 0.2 of it
 * over the bar). index.html works it out the same way.
 */
export function lineBox(tune: Tune, height: number): LineBox {
  const k = (tune.get('title.loadingScale') * height) / 900;
  const size = tune.get('title.loadingSize') * k;
  const high = Math.max(3, tune.get('title.loadingBarHigh') * k);
  return { size, wide: tune.get('title.loadingBar') * k, high, top: Math.round(tune.get('title.loadingAt') * height - (1.4 * size + high) / 2) };
}

/** A fill of the bar and what it is playing. */
interface Fill {
  el: HTMLElement;
  frames: Keyframe[];
  ms: number;
  /** When it began (performance.now()). */
  t0: number;
}

const valueOf = (f: Fill, now: number): number => (f.frames.length ? frameValue(f.frames, f.ms, now - f.t0) : 0);

export interface PictureWait {
  /** The pictures are not all in yet: the opening does not go on. */
  readonly waiting: boolean;
  /** Each tick of the title's clock (s): shows the words once it has waited long enough. */
  step(now: number): void;
  state(): { waiting: boolean; waited: number; words: boolean; fromPage: boolean; bar: number | null; takenAt: number | null };
}

export function waitForTitlePictures(tune: Tune, canvas: HTMLCanvasElement, cover: boolean, late: boolean = lateWords()): PictureWait {
  let waiting = true;
  let since: number | null = null;
  let waited = 0;
  let words: HTMLDivElement | null = null;
  let fromPage = false;
  /** Everything is in (the opening may still be waiting for the line to fade). */
  let done = false;
  let takenAt: number | null = null;
  if (cover) canvas.style.visibility = 'hidden';
  // (the line with its bar, in the middle of the page, on a page opened cold; else the first way:
  // a smaller line, no bar, low on the page)
  const fresh = cover && !late;
  const fade = (): number => Math.max(0.05, tune.get(fresh ? 'title.loadingOut' : 'title.loadingFade'));
  const box = (): LineBox => lineBox(tune, window.innerHeight);
  const size = (): number => (fresh ? box().size : (tune.get('title.loadingSize') * window.innerHeight) / 900);
  const top = (): string => (fresh ? `${box().top}px` : `${(tune.get('title.loadingY') * 100).toFixed(2)}%`);
  const sizeBar = (bar: HTMLElement): void => {
    const b = box();
    bar.style.width = `${b.wide.toFixed(1)}px`;
    bar.style.height = `${b.high.toFixed(1)}px`;
  };

  // --- the bar: two fills one over the other, the bar as far as the further of them. Moving it on
  // restarts the one behind, from a little ahead of the one in front, which goes on meanwhile: the
  // browser shows a restarted animation only once the page is drawn again (late while it is busy),
  // and the bar is not seen to stop or go back while it waits.
  let fills: Fill[] = [];
  let start = 0;
  const shown = (now: number): number => Math.max(0, ...fills.map((f) => valueOf(f, now)));
  const play = (f: Fill, frames: Keyframe[], ms: number): void => {
    for (const a of f.el.getAnimations?.() ?? []) a.cancel();
    f.frames = frames;
    f.ms = ms;
    f.t0 = performance.now();
    f.el.style.transform = String(frames[0].transform);
    if (f.el.animate) f.el.animate(frames, { duration: ms, fill: 'forwards', easing: 'linear' });
    else f.el.style.transform = String(frames[frames.length - 1].transform);
  };
  const behind = (): Fill => {
    const now = performance.now();
    return fills.reduce((a, b) => (valueOf(b, now) < valueOf(a, now) ? b : a));
  };
  const go = (to: number, lead: number): void => {
    if (fills.length < 2) return;
    const now = performance.now();
    const from = Math.max(shown(now + 500), 0);
    const { frames, ms } = creepFrames(from, Math.max(from, to), BAR_SHORT_OF, tune.get('title.loadingCreep'), lead);
    play(behind(), frames, ms);
  };
  const took = (loaded: number, total: number): void => {
    if (fills.length < 2 || !waiting || total <= 0) return;
    const to = start + (BAR_SHORT_OF - start) * Math.min(1, loaded / total);
    if (to > shown(performance.now()) + 0.005) go(to, 250);
  };
  const before = DefaultLoadingManager.onProgress;
  const onProgress = (url: string, loaded: number, total: number): void => {
    before?.(url, loaded, total);
    took(loaded, total);
  };
  const takeBar = (bar: HTMLElement, fromPage: boolean): void => {
    const els = [...bar.querySelectorAll<HTMLElement>('i')];
    if (els.length < 2) return;
    fills = els.map((el) => ({ el, frames: [], ms: 1, t0: 0 }));
    if (fromPage) {
      // (the page's creep, as index.html plays it)
      const page = creepFrames(0, 0, PAGE_CAP, PAGE_TAU, 0);
      const anim = els[0].getAnimations?.()[0];
      const began = typeof anim?.startTime === 'number' ? anim.startTime : Number(els[0].dataset.t0);
      Object.assign(fills[0], page, { t0: Number.isFinite(began) ? began : performance.now() });
    }
    start = shown(performance.now());
    DefaultLoadingManager.onProgress = onProgress;
    go(start, 0);
  };

  // (the page's own line: taken over where this page shows one, else gone)
  const pageLine = document.getElementById(PAGE_LINE_ID) as HTMLDivElement | null;
  if (pageLine && fresh) {
    words = pageLine;
    fromPage = true;
    takenAt = performance.now();
    // (the tune's values, which are the page's unless changed in the tune panel)
    pageLine.style.fontSize = `${size().toFixed(1)}px`;
    pageLine.style.top = top();
    pageLine.style.transition = `opacity ${fade()}s ease`;
    const bar = pageLine.querySelector<HTMLElement>('.bar');
    if (bar) {
      sizeBar(bar);
      takeBar(bar, true);
    }
  } else pageLine?.remove();

  void whenLoaded(QUIET).then(() => {
    // (with the line in the middle, where the opening begins: it fades over the bare paper first,
    // and the opening starts once it is gone, title.loadingOut s later)
    done = true;
    const went = (): void => {
      waiting = false;
      if (cover) canvas.style.visibility = '';
    };
    if (fresh && words) setTimeout(went, fade() * 1000);
    else went();
    if (DefaultLoadingManager.onProgress === onProgress) DefaultLoadingManager.onProgress = before;
    // (all in: the bar runs to its end as the line fades)
    if (fills.length >= 2) {
      const from = Math.min(1, shown(performance.now() + 50));
      play(behind(), [{ offset: 0, transform: `scaleX(${from.toFixed(4)})` }, { offset: 1, transform: 'scaleX(1)' }], 100);
    }
    if (words) {
      const el = words;
      // (from where its fading in has got to, if it is still fading in)
      const now = getComputedStyle(el).opacity;
      for (const a of el.getAnimations?.() ?? []) a.cancel();
      el.style.opacity = now;
      void el.offsetWidth;
      el.style.opacity = '0';
      setTimeout(() => el.remove(), fade() * 1000 + 50);
      words = null;
    }
  });
  const show = (withBar: boolean): void => {
    addWordsFont();
    const el = document.createElement('div');
    el.className = 'title-loading';
    Object.assign(el.style, {
      position: 'fixed',
      left: '0',
      right: '0',
      top: top(),
      textAlign: 'center',
      font: `${size().toFixed(1)}px/1.2 ${WORDS_FONT}`,
      color: '#3a2a33',
      opacity: '0',
      transition: `opacity ${fade()}s ease`,
      pointerEvents: 'none',
      zIndex: '5',
    });
    const line = document.createElement('span');
    el.appendChild(line);
    if (withBar) {
      // (as index.html's)
      const bar = document.createElement('div');
      bar.className = 'bar';
      Object.assign(bar.style, { position: 'relative', margin: '0.2em auto 0', borderRadius: '999px', background: '#e4d6bd', boxShadow: 'inset 0 0 0 1px rgba(58, 42, 51, 0.5)', overflow: 'hidden' });
      sizeBar(bar);
      for (let n = 0; n < 2; n++) {
        const i = document.createElement('i');
        Object.assign(i.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', background: '#c9486a', transform: 'scaleX(0)', transformOrigin: '0 50%', willChange: 'transform' });
        bar.appendChild(i);
      }
      el.appendChild(bar);
    }
    document.body.appendChild(el);
    setWords(line, T().title.loading);
    if (withBar) takeBar(el.querySelector<HTMLElement>('.bar')!, false);
    // (laid down first, then faded in)
    requestAnimationFrame(() => {
      if (words === el) el.style.opacity = '0.75';
    });
    words = el;
  };
  return {
    get waiting() {
      return waiting;
    },
    step(now) {
      if (!waiting) return;
      if (since === null) since = now;
      waited = now - since;
      if (!words && !done && waited >= (fresh ? 0 : tune.get('title.loadingAfter'))) show(fresh);
    },
    state() {
      return { waiting, waited, words: words !== null || done, fromPage, bar: fills.length ? shown(performance.now()) : null, takenAt };
    },
  };
}
