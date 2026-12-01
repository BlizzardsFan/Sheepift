// The note over a card under the pointer: a small stamped paper ticket saying what buying the card
// gets. It stands in one place over the card (it does not follow the pointer). It shows at once,
// fading in over stampui.noteIn s; when the pointer leaves it waits stampui.noteWait s, then fades
// over stampui.noteOut s. Over another card it says that one's words at once.
import { CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { Tune } from '../config/tune';
import { makePart } from '../shop/paper';
import type { Part } from '../shop/paper';
import { onLangChange } from '../title/lang';
import { statePlace } from './look';
import { makeTicket, setTicket } from './ticket';
import type { Ticket } from './ticket';
import { addWordsFont, wordLine, WORDS_FONT } from '../hud/words-font';
import { noteText } from './words';

/** The note's canvas: this many pixels to one counter pixel. */
const FINE = 3;

export interface NoteAt {
  /** Which card (its words), and the middle of its top edge in the layer's units (y up). */
  id: string;
  x: number;
  top: number;
}

export interface Note {
  readonly group: Group;
  /** One frame: `at` the card under the pointer (null: none); `scale` counter pixels to layer units. */
  step(dt: number, at: NoteAt | null, scale: number): void;
  /** What it shows now (tests): its card, how far faded in. */
  readonly shown: { id: string | null; opacity: number };
}

/** Lines of `text` no wider than `most` (pixels on `g` with its font set): by words, or by characters where there are no spaces. */
export function wrapWords(g: { measureText(t: string): { width: number } }, text: string, most: number): string[] {
  const words = text.includes(' ') ? text.split(' ') : [...text];
  const join = text.includes(' ') ? ' ' : '';
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? line + join + w : w;
    if (line && g.measureText(next).width > most) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Lines of `text` no wider than `most`, as many as wrapWords makes, but as even as they can be: the
 * narrowest width that still keeps that many lines, so the last line is never one word left over
 * ("... grow wool / back"). The words themselves are never changed.
 */
export function balanceWords(g: { measureText(t: string): { width: number } }, text: string, most: number): string[] {
  const lines = wrapWords(g, text, most);
  if (lines.length < 2) return lines;
  let lo = 0;
  let hi = most;
  for (let i = 0; i < 24 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (wrapWords(g, text, mid).length <= lines.length) hi = mid;
    else lo = mid;
  }
  return wrapWords(g, text, hi);
}

export function createNote(tune: Tune, order: number): Note {
  const group = new Group();
  group.name = 'stamp-note';
  const paper: Ticket = makeTicket('stamp-note-paper', order);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  const words: Part = makePart('stamp-note-words', texture, order + 0.1);
  group.add(paper, words);
  group.visible = false;

  let id: string | null = null;
  let written = '';
  let wide = 10;
  let high = 10;
  let opacity = 0;
  let away = 0;
  let last: NoteAt | null = null;
  let langNow = 0;
  onLangChange(() => langNow++);
  addWordsFont();
  // (a face not on the page yet is fetched when first asked for: the words are written again once it is)
  const fontsIn = new Set<string>();
  const fetchFont = (font: string, text: string): void => {
    const key = `${font}|${text}`;
    if (fontsIn.has(key) || typeof document === 'undefined' || !document.fonts) return;
    fontsIn.add(key);
    if (document.fonts.check(font, text)) return;
    void document.fonts.load(font, text).then(() => {
      written = '';
    }, () => {});
  };

  const write = (): void => {
    const text = id ? noteText(id) : '';
    const key = `${text}|${langNow}|${tune.get('stampui.noteText')}|${tune.get('stampui.noteMost')}|${tune.get('stampui.ink')}`;
    if (key === written) return;
    written = key;
    const g = canvas.getContext('2d');
    if (!g) return;
    const size = tune.get('stampui.noteText');
    const font = `${size * FINE}px ${WORDS_FONT}`;
    fetchFont(font, text);
    g.font = font;
    const lines = balanceWords(g, text, tune.get('stampui.noteMost') * FINE);
    const lineH = size * 1.2;
    wide = Math.max(1, ...lines.map((l) => g.measureText(l).width / FINE));
    high = Math.max(1, lines.length * lineH);
    canvas.width = Math.ceil(wide * FINE) + 4;
    canvas.height = Math.ceil(high * FINE) + 4;
    // (a new size clears the canvas and its settings)
    g.font = font;
    g.fillStyle = tune.get('stampui.ink');
    g.textAlign = 'center';
    // Each line stands so that the words' ink is in the middle of its share of the note (wordLine);
    // one measure for all the lines of a note, so they stay evenly apart.
    g.textBaseline = 'alphabetic';
    const inks = lines.map((l) => g.measureText(l));
    const up = Math.max(...inks.map((m) => m.actualBoundingBoxAscent));
    const down = Math.max(...inks.map((m) => m.actualBoundingBoxDescent));
    const under = Number.isFinite(up) && Number.isFinite(down) ? wordLine(lines.join(' '), up, down) : size * FINE * 0.3;
    lines.forEach((l, i) => g.fillText(l, canvas.width / 2, 2 + (i + 0.5) * lineH * FINE + under));
    texture.dispose();
    texture.needsUpdate = true;
  };

  return {
    group,
    step(dt, at, scale) {
      if (at) {
        if (at.id !== id || opacity <= 0) id = at.id;
        last = at;
        away = 0;
        opacity = Math.min(1, opacity + dt / Math.max(1e-3, tune.get('stampui.noteIn')));
        if (dt === 0 && opacity === 0) opacity = 1e-3;
      } else if (opacity > 0) {
        away += dt;
        if (away > tune.get('stampui.noteWait')) opacity = Math.max(0, opacity - dt / Math.max(1e-3, tune.get('stampui.noteOut')));
      }
      group.visible = opacity > 0 && last !== null && id !== null;
      if (!group.visible || !last) return;
      write();
      const padX = tune.get('stampui.notePadX');
      const padY = tune.get('stampui.notePadY');
      const w = wide + 2 * padX;
      const h = high + 2 * padY;
      const place = statePlace(tune, 'ready');
      setTicket(paper, {
        width: w,
        height: h,
        cut: 4,
        paper: tune.get('stampui.paper'),
        ink: tune.get('stampui.ink'),
        frame: { inset: 3, width: tune.get('stampui.frameWidth'), alpha: tune.get('stampui.frameAlpha'), uneven: tune.get('stampui.frameUneven') },
        edge: { x: place.edgeX * 0.6, y: place.edgeY * 0.6, color: tune.get('stampui.ink') },
        shadow: { x: place.shadowX, y: place.shadowY, blur: place.shadowBlur, alpha: place.shadow, color: tune.get('stampui.shadowColor') },
        opacity,
      });
      words.scale.set(canvas.width / FINE, canvas.height / FINE, 1);
      words.material.uniforms.uOpacity.value = opacity;
      group.position.set(last.x, last.top + (tune.get('stampui.noteUp') + h / 2) * scale, 0);
      group.scale.set(scale, scale, 1);
    },
    get shown() {
      return { id: opacity > 0 ? id : null, opacity };
    },
  };
}
