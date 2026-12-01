// From the end of the game back to the title on the bare paper (?variant=endout=paper, the
// default: src/ending/out.ts), on the title's page.
//
// The ending's page fades to the bare paper with the sky's clouds still on it
// (src/ending/paper-out.ts) and opens the title's page while that fade is under way: the frame
// kept over the page (src/render/hold.ts) is the picture as far faded as it was, and the clouds
// are a picture of their own over it, moved on by the browser while this page is built
// (index.html, as the first level's cloud). As soon as this page's code is in, before the game is
// built, the bare paper is laid over the kept frame and faded in by the browser itself
// (goOnFading), so the fade goes on meanwhile and ends as bare paper.
// Once the title has drawn its own frames and the picture is all paper, that paper goes (the
// title's sky is the same paper; at the foot of the picture, where the title has more, it fades off), each carried cloud is
// taken to where the title's own cloud of that place is and gives way to it, and the title's
// opening begins from its start: the name is written onto the paper. The title's clouds are that
// many seconds on in their drift as the ending's were, so none of them jumps.
//
// The ending's page marks the title's (sessionStorage TITLE_PAPER_KEY); a title page opened any
// other way has no mark and opens as before.
import type { Camera, Object3D } from 'three';
import { Vector3 } from 'three';
import type { Tune } from '../config/tune';
import { fadedAt } from '../ending/out';
import type { GameTime } from '../main';
import { HELD_ID, releaseHeldWith } from '../render/hold';
import { CLOUD_ID } from '../trans1/cloud-carry';

/** The sessionStorage key that tells the title's page it is come to on the ending's paper. */
export const TITLE_PAPER_KEY = 'title-paper';
/** Older than this (ms), the mark is not for this page. */
const FRESH_MS = 15000;

/** One carried cloud: which of the title's it is, its box in the carried picture and where its own middle is in that box (CSS px). */
export interface PaperCloud {
  i: number;
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
}

/** The fade to the paper that the title's page goes on with: how far the kept frame is faded (0 .. 1), when (Date.now()) it is to be all paper, its curve (src/ending/out.ts fadedAt), a small picture of the bare paper (a data URL; '' : none) and its plain colour. */
export interface PaperFadeMark {
  from: number;
  end: number;
  curve: number;
  paper: string;
  color: string;
}

/** What the ending's page leaves for the title's: when (Date.now()) the carried clouds are where the picture has them, the second of their drift then, and how fast that second goes by (1: as the title's); and the fade. */
export interface PaperMark {
  set: number;
  at: number;
  tau: number;
  rate: number;
  clouds: PaperCloud[];
  fade: PaperFadeMark | null;
}

/** The id of the paper laid over the kept frame on the title's page. */
export const PAPER_ID = 'title-paper-fade';
/** The paper is never faded in faster than this, ms (the title's page was long in coming). */
const LEAST_FADE_MS = 250;
/** When (Date.now()) the paper over the kept frame is all there (0: none was laid). */
let paperFullAt = 0;
/** That paper has been laid and the page has not been asked about it yet. */
let justLaid = false;

/**
 * Was the paper laid over the kept frame just now, as this page's code came in (true once)? Then
 * the browser has to draw it once before the game is built, or it cannot go on fading it while
 * the page is held up building (src/main.ts runGame).
 */
export function paperJustLaid(): boolean {
  const was = justLaid;
  justLaid = false;
  return was;
}

/**
 * On the title's page come to from the ending, as soon as its code is in (the game is built after
 * this, which holds the page up for a second): the bare paper is laid over the kept frame, under
 * the carried clouds, and faded in by the browser itself, from none of it to all of it by the time
 * the ending's fade was to end, on the ending's own curve. Does nothing on any other page.
 */
export function goOnFading(now = Date.now()): void {
  if (typeof document === 'undefined' || typeof sessionStorage === 'undefined') return;
  try {
    const raw = sessionStorage.getItem(TITLE_PAPER_KEY);
    const held = document.getElementById(HELD_ID);
    if (raw === null || !held || document.getElementById(PAPER_ID)) return;
    const mark = JSON.parse(raw) as PaperMark;
    if (!mark.fade || !(now - mark.set >= 0 && now - mark.set < FRESH_MS)) return;
    const paper = mark.fade.paper ? document.createElement('img') : document.createElement('div');
    paper.id = PAPER_ID;
    // (where the kept frame is, and over it)
    paper.style.cssText = `${held.style.cssText};opacity:0;will-change:opacity`;
    if (paper instanceof HTMLImageElement) {
      paper.alt = '';
      paper.decoding = 'sync';
      paper.src = mark.fade.paper;
    } else paper.style.background = mark.fade.color;
    held.insertAdjacentElement('afterend', paper);
    const ms = Math.max(LEAST_FADE_MS, mark.fade.end - now);
    const steps = 12;
    const frames = Array.from({ length: steps + 1 }, (_, k) => ({ opacity: fadedAt(k / steps, mark.fade?.curve ?? 1) }));
    paper.animate(frames, { duration: ms, fill: 'forwards', easing: 'linear' });
    paperFullAt = now + ms;
    justLaid = true;
    // (if the game never draws, do not leave it up: as the kept frame itself, index.html)
    setTimeout(() => paper.remove(), 12000);
  } catch {
    // (the kept frame stays as it is until the title has drawn)
  }
}
goOnFading();

/** The ending is over: the title's page is come to on its paper. `carried`: the clouds that go over with it (null: none). */
export function markTitlePaper(carried: { at: number; tau: number; rate: number; clouds: PaperCloud[] } | null, fade: PaperFadeMark | null = null, now = Date.now()): void {
  try {
    const mark: PaperMark = { set: now, at: carried?.at ?? now, tau: carried?.tau ?? 0, rate: carried?.rate ?? 1, clouds: carried?.clouds ?? [], fade };
    sessionStorage.setItem(TITLE_PAPER_KEY, JSON.stringify(mark));
  } catch {
    // (no sessionStorage: the title opens as it does from the menu)
  }
}

/** Is this title page come to on the ending's paper? Read once (the mark is taken away). */
export function takeTitlePaper(now = Date.now()): PaperMark | null {
  try {
    const raw = sessionStorage.getItem(TITLE_PAPER_KEY);
    sessionStorage.removeItem(TITLE_PAPER_KEY);
    if (raw === null) return null;
    const mark = JSON.parse(raw) as PaperMark;
    if (!(now - mark.set >= 0 && now - mark.set < FRESH_MS) || !Array.isArray(mark.clouds)) return null;
    return mark;
  } catch {
    return null;
  }
}

/** How many seconds on in their drift the title's clouds are to be drawn, for them to be where the ending's were (pure): `titleNow` is the title's own clock at `now`. */
export function cloudLead(mark: Pick<PaperMark, 'at' | 'tau' | 'rate'>, now: number, titleNow: number): number {
  return mark.tau + (mark.rate * (now - mark.at)) / 1000 - titleNow;
}

/**
 * That lead `s` s after the title took them over (pure): it is let go evenly over `settle` s, so the
 * clouds drift a little slower (or faster) than the title's for that long and are then exactly
 * where a title opened by itself has them at that second; longer when it is so much that they
 * would have to drift at under a fifth of their pace (or near twice it), never backwards.
 */
export function leadLeft(lead0: number, s: number, settle: number): number {
  const over = Math.max(1e-3, settle, Math.abs(lead0) / 0.8);
  return lead0 * (1 - Math.max(0, Math.min(1, s / over)));
}

/** How much of the way a carried cloud is off still shows `s` s after it was taken, made up over `glide` s (pure): 1 .. 0. */
export function offBy(s: number, glide: number): number {
  const u = Math.max(0, Math.min(1, s / Math.max(1e-3, glide)));
  return 1 - u * u * (3 - 2 * u);
}

export interface PaperArrival {
  /** The kept frame is still over the page, or the picture has only just become all paper: the title's opening has not begun. */
  readonly waiting: boolean;
  /** Seconds to add to the title's clock for its clouds. */
  readonly lead: number;
  /** Before the title's clouds are placed, every frame: once the title has drawn and the picture over it is all paper, it shows from this frame (and `lead` is what it is to be). */
  take(): void;
  /** After the title's clouds are placed, every frame: the carried ones follow them and give way. */
  step(dt: number, clouds: readonly Object3D[], camera: Camera, canvas: HTMLCanvasElement): void;
  state(): { phase: 'held' | 'shown' | 'done'; lead: number; lead0: number; carried: number; off: number };
}

/**
 * The title's page, come to on the ending's paper. `time`: the title's own clock (it runs from the
 * page's start).
 */
export function arriveOnPaper(tune: Tune, time: GameTime, mark: PaperMark): PaperArrival {
  let phase: 'held' | 'shown' | 'done' = 'held';
  let lead = 0;
  let since = 0;
  /** The furthest any carried cloud was from the title's own when it was taken, CSS px. */
  let off = 0;
  interface Piece {
    el: HTMLCanvasElement;
    i: number;
    ox: number;
    oy: number;
    /** Where its corner was when it was taken, and how far its middle was from the title's cloud then. */
    left: number;
    top: number;
    ex: number | null;
    ey: number;
  }
  let pieces: Piece[] = [];
  const at = new Vector3();

  const begin = (): void => {
    phase = 'shown';
    since = 0;
    lead = cloudLead(mark, Date.now(), time.now);
    // the carried picture: where the browser has moved it by now; from here each cloud of it is its own
    const img = document.getElementById(CLOUD_ID) as HTMLImageElement | null;
    if (img && img.complete && img.naturalWidth > 0 && img.offsetWidth > 0) {
      const tf = getComputedStyle(img).transform;
      const m = new DOMMatrixReadOnly(tf === 'none' ? undefined : tf);
      const q = img.naturalWidth / img.offsetWidth;
      for (const c of mark.clouds) {
        const el = document.createElement('canvas');
        el.width = Math.max(1, Math.round(c.w * q));
        el.height = Math.max(1, Math.round(c.h * q));
        el.getContext('2d')?.drawImage(img, c.x * q, c.y * q, c.w * q, c.h * q, 0, 0, el.width, el.height);
        const left = img.offsetLeft + m.e + c.x;
        const top = img.offsetTop + m.f + c.y;
        el.className = 'title-paper-cloud';
        el.style.cssText = `position:fixed;margin:0;padding:0;border:0;pointer-events:none;z-index:2147483647;will-change:transform,opacity;left:0;top:0;width:${c.w}px;height:${c.h}px;transform:translate(${left}px,${top}px)`;
        document.body.appendChild(el);
        pieces.push({ el, i: c.i, ox: c.ox, oy: c.oy, left, top, ex: null, ey: 0 });
      }
    }
    img?.remove();
  };

  /** The kept frame, once the title has drawn and it may go (null: not yet, or gone). */
  let ready: HTMLElement | null = null;
  /** The title's own picture shows from now: what is over it goes. */
  const uncover = (kept: HTMLElement): void => {
    {
      begin();
      // (with the paper laid over it, src goOnFading, that paper is what is looked at: the kept frame under it just goes)
      const paper = document.getElementById(PAPER_ID);
      if (paper) kept.remove();
      const frame = paper ?? kept;
      const show = tune.get('endout.showTime');
      if (!(show > 0) || !frame.animate) {
        frame.remove();
        return;
      }
      // (the title's sky is this same paper, to the pixel: over the name the kept paper goes at once,
      // so no stroke of it is written under a veil; only the foot of the picture, where the title has
      // its meadow's roofs, comes up under it)
      // (and round each carried cloud: the title's own, a little other in outline, comes up under it there)
      const foot = Math.max(0, Math.min(1, tune.get('endout.showFoot')));
      const box = frame.getBoundingClientRect();
      const round = pieces.map((p) => {
        const w = p.el.offsetWidth;
        const h = p.el.offsetHeight;
        return `radial-gradient(ellipse ${(w * 0.8).toFixed(0)}px ${(h * 0.8).toFixed(0)}px at ${(p.left + w / 2 - box.left).toFixed(0)}px ${(p.top + h / 2 - box.top).toFixed(0)}px, #000 70%, transparent 100%)`;
      });
      const mask = [...round, `linear-gradient(to top, #000 ${(foot * 100).toFixed(1)}%, transparent ${(Math.min(1, foot + 0.1) * 100).toFixed(1)}%)`].join(', ');
      frame.style.setProperty('-webkit-mask-image', mask);
      frame.style.setProperty('mask-image', mask);
      for (const a of frame.getAnimations()) a.cancel();
      frame.style.opacity = '1';
      const go = frame.animate([{ opacity: 1 }, { opacity: 0 }], { duration: show * 1000, fill: 'forwards', easing: 'ease-in-out' });
      go.onfinish = () => frame.remove();
    }
  };
  // (no frame kept from the ending, as when it could not be kept: the title just opens, from its start)
  const held = document.getElementById(HELD_ID);
  if (!held) {
    document.getElementById(PAPER_ID)?.remove();
    begin();
  } else {
    releaseHeldWith((frame) => {
      releaseHeldWith(null);
      ready = frame;
    });
  }

  return {
    get waiting() {
      return phase === 'held' || (phase === 'shown' && since < tune.get('endout.openAt'));
    },
    get lead() {
      return phase === 'held' ? 0 : leadLeft(lead, since, tune.get('endout.settle'));
    },
    take() {
      if (phase !== 'held' || !ready || Date.now() < paperFullAt) return;
      const kept = ready;
      ready = null;
      uncover(kept);
    },
    step(dt, clouds, camera, canvas) {
      if (phase === 'held') return;
      since += Math.min(dt, 0.05);
      if (phase !== 'shown') return;
      const hand = tune.get('endout.handTime');
      const glide = tune.get('endout.handGlide');
      const r = canvas.getBoundingClientRect();
      const still = offBy(since, glide);
      // (it gives way slowly, from the first: the title's own is the same cloud seen from lower down, in its own light)
      const show = offBy(since, hand);
      for (const p of pieces) {
        const own = clouds[p.i];
        let x = p.left;
        let y = p.top;
        if (own) {
          at.copy(own.position).project(camera);
          const tx = r.left + ((at.x + 1) / 2) * r.width - p.ox;
          const ty = r.top + ((1 - at.y) / 2) * r.height - p.oy;
          if (p.ex === null) {
            p.ex = p.left - tx;
            p.ey = p.top - ty;
            off = Math.max(off, Math.hypot(p.ex, p.ey));
          }
          x = tx + p.ex * still;
          y = ty + p.ey * still;
        }
        p.el.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
        p.el.style.opacity = show.toFixed(3);
      }
      if (since >= Math.max(glide, hand) && since >= tune.get('endout.openAt')) {
        for (const p of pieces) p.el.remove();
        pieces = [];
        phase = 'done';
      }
    },
    state: () => ({ phase, lead: phase === 'held' ? 0 : leadLeft(lead, since, tune.get('endout.settle')), lead0: lead, carried: pieces.length, off }),
  };
}
