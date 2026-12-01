// From the end of the game back to the title, under cloud. The ending's wind covers the whole
// picture with cloud (src/ending/wind.ts); that last frame is kept (src/render/hold.ts) and the
// title's page opens under it, its opening already over (the name, the sheep and the three buttons
// as they stand once it is done: src/title/index.ts). Once the title has drawn its own frames, the
// kept frame is not just taken away: it is blown off to the right as the wind was going, its left
// edge cut into a row of puffs with a soft lilac shadow under them, and the title shows from the
// left. The picture is never empty, never the first level's meadow, and nothing fades.
//
// The ending's page marks the title's (sessionStorage TITLE_CLOUD_KEY, the time); a title page
// opened any other way (the menu's "back to title", a reload) has no mark and opens as before.
import type { GameTime, Ctx } from '../main';
import { endOutVariant } from '../ending/out';
import { CLOUD_TONES } from '../ending/wind';
import { backToTitle } from '../game/saving';
import { HELD_ID, releaseHeldWith } from '../render/hold';
import { COVERED } from './cloud-cover';

/** The sessionStorage key that tells the title's page it opens under the ending's cloud (when it was set). */
export const TITLE_CLOUD_KEY = 'title-cloud';
/** Older than this (ms), the mark is not for this page. */
const FRESH_MS = 15000;

/** The ending is over: the title's page is to open under its cloud. */
export function markTitleCloud(now = Date.now()): void {
  try {
    sessionStorage.setItem(TITLE_CLOUD_KEY, String(now));
  } catch {
    // (no sessionStorage: the title opens as it does from the menu)
  }
}

/** Is this title page to open under the ending's cloud? Read once (the mark is taken away). */
export function takeTitleCloud(now = Date.now()): boolean {
  try {
    const set = sessionStorage.getItem(TITLE_CLOUD_KEY);
    sessionStorage.removeItem(TITLE_CLOUD_KEY);
    return set !== null && now - Number(set) >= 0 && now - Number(set) < FRESH_MS;
  } catch {
    return false;
  }
}

/** The end of the ending: back to the title (saved first, src/game/saving.ts), which opens under this cloud. `then`: after the save, before the page changes. */
export function toTitleUnderCloud(then?: () => void): void {
  // (?variant=endout=paper, the default: the ending has left its own mark, src/ending/paper-out.ts, and the title is come to on the bare paper: ./title-paper.ts)
  if (endOutVariant(window.location.search) === 'wind') markTitleCloud();
  // (the menu's ticket is not on the title: it has gone under the cloud by now, src/ending/index.ts, and is not in the frame kept for it)
  document.querySelector<HTMLElement>('.menu-ticket')?.style.setProperty('display', 'none');
  backToTitle(then);
}

/** How far the kept frame has been blown to the right, in widths of the picture, `since` s after the title drew (pure). */
export function blownBy(since: number, wait: number, speed: number): number {
  return since <= wait ? 0 : (since - wait) * speed;
}

/** Gone by: the frame is this far to the right (its puffs, `edge` picture heights deep, are off the picture too). */
export function blownOff(by: number, edge: number, aspect: number): boolean {
  return by >= 1 + edge / Math.max(0.1, aspect);
}

/** The mask for the kept frame: all of it but a row of puffs down its left edge, `edge` of its height deep. */
function edgeMask(width: number, height: number, edge: number): string {
  const k = 0.25;
  const w = Math.max(8, Math.round(width * k));
  const h = Math.max(8, Math.round(height * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) return '';
  const deep = edge * h;
  g.fillStyle = '#000';
  g.fillRect(deep * 0.45, 0, w, h);
  // (always the same puffs: a fixed little hash; round heaps a little apart, so the edge dips between them)
  const hash = (n: number): number => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const n = Math.max(3, Math.ceil(h / (deep * 0.95)));
  for (let i = -1; i <= n + 1; i++) {
    const r = deep * 0.5 * (0.85 + 0.3 * hash(i));
    const x = deep * (0.5 + 0.3 * (hash(i + 0.5) - 0.5));
    const y = (i / n) * h + (hash(i + 0.25) - 0.5) * deep * 0.2;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return canvas.toDataURL('image/png');
}

export interface BlowState {
  /** 'none': no cloud on this page; 'held': the frame is up and still; 'blowing'; 'gone'. */
  phase: 'none' | 'held' | 'blowing' | 'gone';
  /** How far it has gone, widths of the picture. */
  by: number;
}

/**
 * The title's page, opened under the ending's cloud: when the kept frame would be taken away
 * (src/render/hold.ts releaseHeldFrame), blow it off to the right instead. `time`: the title's own
 * clock (it runs from the page's start).
 */
export function blowHeldOff(ctx: Pick<Ctx, 'tune'>, time: GameTime): BlowState {
  const { tune } = ctx;
  // (no frame kept from the ending, as when it could not be kept: the title just shows)
  if (!document.getElementById(HELD_ID)) return { phase: 'none', by: 0 };
  const state: BlowState = { phase: 'held', by: 0 };
  releaseHeldWith((held) => {
    releaseHeldWith(null);
    const box = held.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) {
      held.remove();
      state.phase = 'gone';
      return;
    }
    const edge = tune.get('handover.edge');
    // (on a layer of its own, so its shadow follows the puffs: the mask cuts the picture, the filter is on the layer)
    const layer = document.createElement('div');
    layer.className = 'title-cloud-frame';
    const shade = tune.get('handover.shade');
    const lilac = CLOUD_TONES.dark;
    const a = Math.round(Math.min(1, shade) * 255)
      .toString(16)
      .padStart(2, '0');
    Object.assign(layer.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '100vw',
      height: '100vh',
      pointerEvents: 'none',
      zIndex: '2147483647',
      filter: shade > 0 ? `drop-shadow(${-0.008 * box.height}px ${0.012 * box.height}px ${0.01 * box.height}px ${lilac}${a})` : 'none',
      willChange: 'transform',
    });
    const mask = `url(${edgeMask(box.width, box.height, edge)})`;
    const st = held.style as CSSStyleDeclaration & Record<string, string>;
    for (const [k, v] of [
      ['maskImage', mask],
      ['webkitMaskImage', mask],
      ['maskSize', '100% 100%'],
      ['webkitMaskSize', '100% 100%'],
      ['maskRepeat', 'no-repeat'],
      ['webkitMaskRepeat', 'no-repeat'],
    ] as const)
      st[k] = v;
    held.parentNode?.insertBefore(layer, held);
    layer.appendChild(held);
    let since = 0;
    state.phase = 'blowing';
    const off = time.onTick((dt) => {
      // (the first frames after loading may come late: never more than a frame's worth at once)
      since += Math.min(dt, 0.05);
      const by = blownBy(since, tune.get('handover.blowWait'), tune.get('handover.blowSpeed'));
      state.by = by;
      layer.style.transform = `translateX(${(by * window.innerWidth).toFixed(1)}px)`;
      if (blownOff(by, edge, box.width / box.height)) {
        off();
        layer.remove();
        state.phase = 'gone';
      }
    });
  });
  return state;
}

/** Where the title's cloud's left edge is `since` s after "continue" (cloud-cover.ts `at`): from out of the picture on the right to all of it cloud over `time` s, fast at first (pure). */
export function coverComing(since: number, time: number): number {
  const u = Math.min(1, Math.max(0, since) / Math.max(1e-3, time));
  const e = 1 - (1 - u) ** 2;
  return 1 + (COVERED - 1) * e;
}

/**
 * How much of something over the picture still shows as the end's wind goes over it (pure): `x` is
 * where it is across the picture (0 left .. 1 right); the bank's front gets there as it gets to the
 * numbers' tickets (src/ending/tally.ts), and it is gone `fade` s after.
 */
export function underWind(t: number, windAt: number, x: number, fade: number): number {
  const at = windAt + (x + 0.3) / 1.1;
  return Math.max(0, Math.min(1, 1 - (t - at) / Math.max(1e-3, fade)));
}
