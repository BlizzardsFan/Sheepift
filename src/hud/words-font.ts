// The hand the words are written in: Latin in the hand font of the digits (src/hud/digits.ts),
// Chinese in a pen hand shipped with the game (public/fonts/Yozai-subset.ttf: only the characters
// the words use, tools/subset-cjk-font.py; its licence beside it), so no system decides whether a
// character can be shown. The system's own Chinese fonts stay behind it, for anything it lacks.
import { HAND_FONT, loadHandFont } from './digits';

export const CJK_FONT = 'Sheepift CJK';

/** The font-family list for any words the player reads. */
export const WORDS_FONT = `"${HAND_FONT}", "${CJK_FONT}", "Hannotate SC", "HanziPen SC", "Kaiti SC", "KaiTi", "STKaiti", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Noto Sans SC", sans-serif`;

let added = false;
/** Put the Chinese face on the page (once; it is fetched when a Chinese character first shows). */
export function addWordsFont(): void {
  if (added || typeof document === 'undefined') return;
  added = true;
  const style = document.createElement('style');
  // (Chinese only: the Latin letters stay in the hand font even where it is missing one)
  style.textContent = `@font-face { font-family: "${CJK_FONT}"; src: url(${import.meta.env.BASE_URL}fonts/Yozai-subset.ttf) format("truetype"); font-display: swap; unicode-range: U+3000-303F, U+4E00-9FFF, U+FF00-FFEF; }`;
  document.head.appendChild(style);
}

/** Letters with a tail under the line they stand on. */
const TAILS = /[gjpqyQ,;]/;
/** Chinese characters and their punctuation. */
const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;

/**
 * How far under a point the line a word stands on goes, for its ink to be in the middle up and down
 * at that point: `up` and `down`, how far its ink reaches over and under that line (measureText's
 * actualBoundingBoxAscent and -Descent). A word in Chinese, in capitals, in figures or in small
 * letters without tails: the middle of its ink. A word in letters where some have tails (g, p, y):
 * the middle of what stands on the line, its tails hanging under, as a row of such words is read.
 * (The font's own middle line will not do: it is the middle of the Latin hand's line box, and both
 * that hand's letters and the Chinese pen hand's characters sit above it.)
 */
export function wordLine(text: string, up: number, down: number): number {
  const under = TAILS.test(text) && !CJK.test(text) ? 0 : down;
  return (up - under) / 2;
}

let probe: CanvasRenderingContext2D | null | undefined;

/**
 * Words in WORDS_FONT in a line of the page: how far down they are to be moved, in em, for their ink
 * to be in the middle of the line (wordLine's rule). A line's own middle is the middle of the Latin
 * hand's line box, which is under the middle of every word written in it: Chinese by about a sixth of
 * its size, Latin by about a tenth. 0 where the browser does not say where the ink is.
 */
export function wordDrop(text: string): number {
  if (typeof document === 'undefined' || !text.trim()) return 0;
  if (probe === undefined) probe = document.createElement('canvas').getContext('2d');
  if (!probe) return 0;
  const size = 100;
  probe.font = `${size}px ${WORDS_FONT}`;
  probe.textBaseline = 'alphabetic';
  const m = probe.measureText(text);
  const of = [m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, m.fontBoundingBoxAscent, m.fontBoundingBoxDescent];
  if (!of.every((v) => Number.isFinite(v))) return 0;
  return (wordLine(text, of[0], of[1]) - (of[2] - of[3]) / 2) / size;
}

/** The height of a line of words on the page, as a share of their size (the menu's, the notes'). */
const LINE = 1.2;

/** The elements setWords wrote, and what: placed again when a face comes in. */
const written = new Map<HTMLElement, string>();
let watching = false;

const place = (el: HTMLElement, text: string): void => {
  const drop = wordDrop(text);
  el.style.position = 'relative';
  el.style.top = `${drop.toFixed(4)}em`;
};

/**
 * Write words into an element of the page that holds nothing else (a span in a button, a label in a
 * row), in WORDS_FONT, and move them, not the box round them, so that their ink is in the middle of
 * their line: of the button or the row the line is laid in the middle of.
 */
export function setWords(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
  // A line whose height is left to the faces is as high as the tallest face in it, the Chinese one
  // reaching further up than the hand's, and its middle is then not the hand's: such a line (or one
  // not yet on the page, of which nothing is known) gets a height of its own, LINE of its size, in
  // whole pixels where its size is known, an even number of them (as much over the middle as under). A box that has a size of its own does not change by it.
  if (!el.style.lineHeight && (!el.isConnected || getComputedStyle(el).lineHeight === 'normal')) {
    const size = parseFloat(el.style.fontSize) || (el.isConnected ? parseFloat(getComputedStyle(el).fontSize) : NaN);
    el.style.lineHeight = Number.isFinite(size) ? `${2 * Math.round((size * LINE) / 2)}px` : String(LINE);
  }
  written.set(el, text);
  place(el, text);
  if (watching || typeof document === 'undefined' || !document.fonts) return;
  watching = true;
  const again = (): void => {
    for (const [e, t] of written) {
      if (e.isConnected) place(e, t);
      else written.delete(e);
    }
  };
  // (measured with whatever face is there: again when the Chinese face or the hand's has come)
  document.fonts.addEventListener('loadingdone', again);
  void loadHandFont().then(again);
  void document.fonts.ready.then(again);
}
