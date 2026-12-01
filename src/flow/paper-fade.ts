// The paper turning from the second level's colour to the third's over the page change (src/flow/onward.ts).
//
// From the moment the second level's page goes, a layer over the whole page multiplies what is under
// it by the third level's paper over the second's, fading in evenly over trans2.paperFade s: on the
// kept frame (the bare paper) that is the paper turning. The browser fades it by itself, so it goes on
// turning while the third level's page is being built (the small script in index.html puts it up
// again there, as far on as it has got). Once the third level draws its own frames, its paper is as
// far on by the same clock (paperFadeAt) and the layer goes.
import { Color } from 'three';

/** The sessionStorage key and the id of the layer (index.html uses both as written here). */
export const FADE_KEY = 'paper-fade';
export const FADE_ID = 'paper-fade';

/** What is kept: when it began (Date.now()), how long it takes (ms), the colour it multiplies by, and the two papers. */
export interface PaperFade {
  at: number;
  ms: number;
  by: string;
  from: string;
  to: string;
}

/** The colour that turns `from` into `to` when multiplied (each channel at most 1; pure). */
export function multiplyBy(from: string, to: string): string {
  // (in the page's own sRGB numbers, as the browser multiplies them)
  const rgb = (c: string): number[] => {
    const hex = `#${new Color(c).getHexString()}`;
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  };
  const a = rgb(from);
  const b = rgb(to);
  const by = a.map((x, i) => (x === 0 ? 1 : Math.min(1, b[i] / x))).map((v) => Math.round(v * 255).toString(16).padStart(2, '0'));
  return `#${by.join('')}`;
}

/** How far on it is now, 0 .. 1 (pure). */
export function fadeAt(f: Pick<PaperFade, 'at' | 'ms'>, now: number): number {
  return f.ms <= 0 ? 1 : Math.min(1, Math.max(0, (now - f.at) / f.ms));
}

function putUp(f: PaperFade, now: number): HTMLElement {
  const layer = document.createElement('div');
  layer.id = FADE_ID;
  layer.style.cssText = `position:fixed;inset:0;margin:0;pointer-events:none;z-index:2147483647;mix-blend-mode:multiply;background:${f.by};will-change:opacity`;
  document.body.appendChild(layer);
  const u = fadeAt(f, now);
  layer.style.opacity = String(u);
  const left = (1 - u) * f.ms;
  if (left > 0) layer.animate([{ opacity: u }, { opacity: 1 }], { duration: left, fill: 'forwards' });
  return layer;
}

/** On the second level's page, as it goes (after its last frame is kept): the paper begins to turn, and the next page is told. */
export function beginPaperFade(from: string, to: string, seconds: number, now = Date.now()): void {
  const f: PaperFade = { at: now, ms: Math.max(0, seconds * 1000), by: multiplyBy(from, to), from, to };
  try {
    sessionStorage.setItem(FADE_KEY, JSON.stringify(f));
  } catch {
    return;
  }
  putUp(f, now);
}

/** On the third level's page: the fade under way (index.html has its layer up), or null. Read once. */
export function takePaperFade(): PaperFade | null {
  const layer = document.getElementById(FADE_ID);
  const raw = layer?.dataset.fade;
  if (!layer || !raw) return null;
  try {
    return JSON.parse(raw) as PaperFade;
  } catch {
    return null;
  }
}

/** The layer goes (this page draws the paper as far on itself now). */
export function dropPaperFade(): void {
  document.getElementById(FADE_ID)?.remove();
}
