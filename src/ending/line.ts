// A few words to the player at the end, written by hand on the sky under the tickets once the
// numbers are all in: two sentences, one after the other, each written out from left to right, one
// under the other. They stay; they go with the tickets once "back to title" is pressed. A click
// while one is still to come brings it at once. With them the button "back to title" stands in the
// bottom right-hand corner of the picture (./tally.ts), not under the tickets where they are.
//
// ?variant=endline=off: none of it (the ending as it was before these words, the button in the
// middle under the tickets).
//
// The words are the text table's `ending.line1` and `line2`; the times and sizes are tune
// `endline.*`. Laid out on the tickets' 1600 x 900 page (./tally.ts), scaled as they are.
import type { Tune } from '../config/tune';
import { addWordsFont, setWords, WORDS_FONT } from '../hud/words-font';
import { onLangChange, T } from '../i18n';

export type EndLine = 'on' | 'off';

/** What ?variant=endline=off asks for (pure); on without it. */
export function endLineVariant(search: string): EndLine {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'endline' && setting === 'off') return 'off';
    }
  }
  return 'on';
}

/** The sentences, as the text table's `ending` has them. */
export const LINE_KEYS = ['line1', 'line2'] as const;

export interface LineNumbers {
  /** When each sentence begins, seconds after the numbers are all in. */
  at1: number;
  at2: number;
  /** How long one is in being written out, s. */
  write: number;
  /** After a click: how far apart the ones still to come begin, and how long each is in being written, s. */
  hurry: number;
  hurryWrite: number;
  /** Going: over this long, this far up, px. */
  away: number;
  lift: number;
  /** The size of the hand, the first row's middle and how far apart the rows are, px of the 1600 x 900 page. */
  size: number;
  y: number;
  pitch: number;
}

export function lineNumbers(tune: Tune): LineNumbers {
  const g = (k: keyof LineNumbers): number => tune.get(`endline.${k}`);
  return { at1: g('at1'), at2: g('at2'), write: g('write'), hurry: g('hurry'), hurryWrite: g('hurryWrite'), away: g('away'), lift: g('lift'), size: g('size'), y: g('y'), pitch: g('pitch') };
}

/** When each sentence begins and how long it is in being written (seconds of the ending). */
export interface LinePlan {
  at: number[];
  write: number[];
}

export function linePlan(allIn: number, n: LineNumbers): LinePlan {
  return { at: [allIn + n.at1, allIn + n.at2], write: [n.write, n.write] };
}

/** A click at t: the sentences not begun yet come now, `hurry` apart, written quickly. Null: there was none to bring (nothing changes). */
export function hurried(p: LinePlan, t: number, n: LineNumbers): LinePlan | null {
  let k = 0;
  const at = [...p.at];
  const write = [...p.write];
  for (let i = 0; i < at.length; i++) {
    if (at[i] <= t || at[i] <= t + k * n.hurry) continue;
    at[i] = t + k * n.hurry;
    write[i] = Math.min(write[i], n.hurryWrite);
    k++;
  }
  return k > 0 ? { at, write } : null;
}

/** When the last sentence is written out. */
export function lineInBy(p: LinePlan): number {
  return Math.max(...p.at.map((a, i) => a + p.write[i]));
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (u: number): number => {
  const t = clamp(u);
  return t * t * (3 - 2 * t);
};

/**
 * Sentence i at second t: how much of it is written (0 .. 1, from its left), how much it shows
 * (0 .. 1) and how far up it has gone (px). `goneAt`: when they began to go (null: not yet).
 */
export function sentenceAt(p: LinePlan, i: number, t: number, goneAt: number | null, n: LineNumbers): { written: number; show: number; lift: number } {
  const written = clamp((t - p.at[i]) / Math.max(1e-3, p.write[i]));
  let show = t > p.at[i] ? 1 : 0;
  let lift = 0;
  if (goneAt !== null) {
    const u = ease((t - goneAt) / Math.max(1e-3, n.away));
    show *= 1 - u;
    lift = n.lift * u;
  }
  return { written, show, lift };
}

export interface Line {
  /** Second t of the ending; `goneAt`: when the words began to go, "back to title" pressed (null: not yet). */
  draw(t: number, goneAt: number | null): void;
  /** A click at t: brings the sentences still to come at once. True when there was one. */
  hurry(t: number): boolean;
  /** When the last sentence is written out. */
  inBy(): number;
  /** For tests: what shows now, and where each row is on the page (px). */
  state(): { at: number[]; inBy: number; written: number[]; show: number[]; rows: { x: number; y: number; w: number; h: number }[]; words: string[] };
  remove(): void;
}

const INK = '#3a2a33';
/** How far each row is turned, degrees (as the tickets: none quite straight). */
const TURN = [-1, 0.7];
/** The soft edge of the writing, as a share of the row's width. */
const FEATHER = 6;

/** `allIn`: when the numbers are all in; `numbers`: tune's, read every frame. */
export function buildLine(parent: HTMLElement, allIn: () => number, numbers: () => LineNumbers): Line {
  addWordsFont();
  const holder = document.createElement('div');
  holder.id = 'ending-line';
  // (under the tickets and the button)
  Object.assign(holder.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '4' });
  const page = document.createElement('div');
  Object.assign(page.style, { position: 'absolute', left: '50%', top: '0', width: '1600px', height: '900px', transformOrigin: 'top center', fontFamily: WORDS_FONT, color: INK });
  holder.appendChild(page);
  parent.appendChild(holder);
  const rows: HTMLDivElement[] = [];
  /** (the words in a span of their own: put in the middle of their row by their ink, src/hud/words-font.ts, so both languages stand at the same height) */
  const spans: HTMLSpanElement[] = [];
  for (let i = 0; i < LINE_KEYS.length; i++) {
    const d = document.createElement('div');
    // (room round the words, so the soft edge of the writing cuts no tail off)
    Object.assign(d.style, { position: 'absolute', left: '800px', whiteSpace: 'nowrap', lineHeight: '1.2', padding: '8px 16px', opacity: '0', transform: 'translate(-50%, -50%)' });
    const span = document.createElement('span');
    d.appendChild(span);
    page.appendChild(d);
    rows.push(d);
    spans.push(span);
  }
  const write = (): void => {
    const w = T().ending;
    spans.forEach((el, i) => setWords(el, w[LINE_KEYS[i]]));
  };
  write();
  const stopListening = onLangChange(write);
  const fit = (): void => {
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    page.style.transform = `translateX(-50%) scale(${Math.min(w / 1600, h / 900)})`;
  };

  /** The plan a click made (null: as tune has it). */
  let quick: LinePlan | null = null;
  const plan = (): LinePlan => quick ?? linePlan(allIn(), numbers());
  const last = { written: rows.map(() => 0), show: rows.map(() => 0) };

  return {
    draw(t, goneAt) {
      fit();
      const n = numbers();
      const p = plan();
      rows.forEach((d, i) => {
        const s = sentenceAt(p, i, t, goneAt, n);
        last.written[i] = s.written;
        last.show[i] = s.show;
        d.style.fontSize = `${n.size}px`;
        d.style.top = `${n.y + i * n.pitch}px`;
        d.style.opacity = s.show.toFixed(3);
        // (while it waits it stirs a little in the air, as the tickets do)
        const stir = 2 * Math.sin(t * 1.1 + i * 1.7);
        d.style.transform = `translate(-50%, -50%) translate(0px, ${(stir - s.lift).toFixed(2)}px) rotate(${TURN[i]}deg)`;
        const edge = s.written >= 1 ? 'none' : `linear-gradient(90deg, #000 ${(s.written * (100 + FEATHER) - FEATHER).toFixed(2)}%, transparent ${(s.written * (100 + FEATHER)).toFixed(2)}%)`;
        d.style.maskImage = edge;
        d.style.setProperty('-webkit-mask-image', edge);
      });
    },
    hurry(t) {
      const q = hurried(plan(), t, numbers());
      if (!q) return false;
      quick = q;
      return true;
    },
    inBy: () => lineInBy(plan()),
    state() {
      const p = plan();
      return {
        at: [...p.at],
        inBy: lineInBy(p),
        written: [...last.written],
        show: [...last.show],
        rows: rows.map((d) => {
          const b = d.getBoundingClientRect();
          return { x: b.left, y: b.top, w: b.width, h: b.height };
        }),
        words: spans.map((el) => el.textContent ?? ''),
      };
    },
    remove() {
      stopListening();
      holder.remove();
    },
  };
}
