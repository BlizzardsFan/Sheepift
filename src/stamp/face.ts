// What is written on a stamped card besides its pictures, on a canvas: the level dots, the price
// strip (the level's colour; filling up while there is not yet enough; hollow with "max" at the
// top) and the price on it (a picture of the money and its hand-written number, one or two of them).
import { writeNumber } from '../hud/digits';
import { addWordsFont, wordLine, WORDS_FONT } from '../hud/words-font';
import { drawTinted } from './icons';

/** A digit's ink is this share of its cell's height (src/hud/digits.ts drawDigitAtlas). */
const INK_HIGH = 0.78;

/** The level dots: `have` of `top` lit (filled ink), the rest a thin ring. `x`: the first's middle, or the row's middle (`centred`). */
export function drawDots(g: CanvasRenderingContext2D, o: { x: number; y: number; have: number; top: number; size: number; gap: number; ink: string; alpha: number; centred: boolean; one?: boolean }): void {
  // (one dot only with `one`: a thing bought once, on the cards that count what is bought)
  if (o.top < (o.one ? 1 : 2)) return;
  const step = o.size + o.gap;
  const x0 = o.centred ? o.x - ((o.top - 1) * step) / 2 : o.x;
  const r = o.size / 2;
  g.save();
  g.globalAlpha = o.alpha;
  g.fillStyle = o.ink;
  g.strokeStyle = o.ink;
  g.lineWidth = Math.max(0.5, o.size * 0.16);
  for (let i = 0; i < o.top; i++) {
    g.beginPath();
    if (i < o.have) {
      g.arc(x0 + i * step, o.y, r, 0, Math.PI * 2);
      g.fill();
    } else {
      g.arc(x0 + i * step, o.y, r - g.lineWidth / 2, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.restore();
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The price strip. `fill`: its colour; `share` (0..1) of it from the left in `shareColor` (what
 * has come in towards the price); `hollow`: only a line round it, `line` wide, in `fill`.
 */
export function drawStrip(g: CanvasRenderingContext2D, r: Rect, o: { fill: string; share?: number; shareColor?: string; hollow?: boolean; line?: number; wash?: { color: string; alpha: number } }): void {
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  g.save();
  if (o.hollow) {
    const l = o.line ?? 1;
    if (o.wash) {
      // (a thin wash of ink inside the line)
      g.globalAlpha = o.wash.alpha;
      g.fillStyle = o.wash.color;
      g.fillRect(r.x0, r.y0, w, h);
      g.globalAlpha = 1;
    }
    g.strokeStyle = o.fill;
    g.lineWidth = l;
    g.strokeRect(r.x0 + l / 2, r.y0 + l / 2, w - l, h - l);
  } else {
    g.fillStyle = o.fill;
    g.fillRect(r.x0, r.y0, w, h);
    const share = Math.max(0, Math.min(1, o.share ?? 0));
    if (share > 0 && o.shareColor) {
      g.fillStyle = o.shareColor;
      g.fillRect(r.x0, r.y0, w * share, h);
    }
  }
  g.restore();
}

/** A flash over part of a strip (a card pressed without enough for it): `color` at `alpha` (nothing at 0). */
export function drawFlash(g: CanvasRenderingContext2D, r: Rect, color: string, alpha: number): void {
  if (!(alpha > 0)) return;
  g.save();
  g.globalAlpha = Math.min(1, alpha);
  g.fillStyle = color;
  g.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  g.restore();
}

/** One amount on a strip: its money's picture (null while it loads) and how much. `faint`: written fainter (there is not enough of it). */
export interface Amount {
  icon: CanvasImageSource | null;
  n: number;
  faint: boolean;
}

/** How wide an amount runs: its picture, a gap, its digits. */
export function amountWide(n: number, atlas: HTMLCanvasElement, inkShare: number, o: { digit: number; money: number; advance: number }): number {
  const cell = o.digit / INK_HIGH;
  const text = String(Math.max(0, Math.round(n)));
  const digits = (text.length - 1) * o.advance * cell + cell * (atlas.width / 10 / atlas.height) * inkShare;
  return o.money + o.money * 0.12 + digits;
}

/**
 * Amounts side by side, the whole centred on (cx, cy): each its picture and its number, in `color`
 * (the faint ones at `faint` opacity). Each a step apart of `between`. Returns how wide it ran.
 */
export function drawAmounts(
  g: CanvasRenderingContext2D,
  atlas: HTMLCanvasElement,
  inkShare: number,
  scratch: HTMLCanvasElement,
  amounts: readonly Amount[],
  o: { cx: number; cy: number; digit: number; money: number; advance: number; between: number; color: string; faint: number; bold?: number },
): number {
  const widths = amounts.map((a) => amountWide(a.n, atlas, inkShare, o));
  const wide = widths.reduce((s, w) => s + w, 0) + Math.max(0, amounts.length - 1) * o.between;
  const cell = o.digit / INK_HIGH;
  let x = o.cx - wide / 2;
  amounts.forEach((a, i) => {
    const alpha = a.faint ? o.faint : 1;
    if (a.icon) drawTinted(g, scratch, a.icon, o.color, x, o.cy - o.money / 2, o.money, o.money, alpha, o.bold ?? 0);
    const left = x + o.money * 1.12;
    // (written at the pixels it lands on: g may be drawn on at a scale)
    const t = g.getTransform();
    const f = Math.max(1, Math.hypot(t.a, t.b));
    const w = widths[i] - o.money * 1.12 + cell;
    const h = cell * 1.4;
    scratch.width = Math.max(1, Math.ceil(w * f));
    scratch.height = Math.max(1, Math.ceil(h * f));
    const d = scratch.getContext('2d');
    if (d) {
      d.clearRect(0, 0, scratch.width, scratch.height);
      writeNumber(d, atlas, String(Math.max(0, Math.round(a.n))), 0, scratch.height / 2, cell * f, o.advance, inkShare);
      d.globalCompositeOperation = 'source-in';
      d.fillStyle = o.color;
      d.fillRect(0, 0, scratch.width, scratch.height);
      d.globalCompositeOperation = 'source-over';
      g.save();
      g.globalAlpha = alpha;
      g.drawImage(scratch, left, o.cy - h / 2, w, h);
      g.restore();
    }
    x += widths[i] + o.between;
  });
  return wide;
}

/** Faces asked for by drawWord: being fetched, or in (or given up on). */
const faces = new Map<string, boolean>();

/**
 * A word in the hand of the words (src/hud/words-font.ts: the digits' hand, Chinese in the pen
 * hand shipped with the game), its ink centred on (cx, cy) (up and down: wordLine, src/hud/words-font.ts), `high` tall
 * (its x-height and caps); `bold`: its pen widened by so much. False while a face it needs is still
 * coming: draw it again later.
 */
export function drawWord(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, high: number, color: string, bold = 0): boolean {
  g.save();
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `${high * 1.25}px ${WORDS_FONT}`;
  let ready = true;
  if (typeof document !== 'undefined' && document.fonts) {
    addWordsFont();
    const key = `${g.font}|${text}`;
    if (!faces.has(key) && !document.fonts.check(g.font, text)) {
      faces.set(key, false);
      const done = (): void => void faces.set(key, true);
      void document.fonts.load(g.font, text).then(done, done);
    }
    ready = faces.get(key) !== false;
  }
  const m = g.measureText(text);
  // (a browser that does not say where the ink is: half the word's height under the point)
  const y = cy + (Number.isFinite(m.actualBoundingBoxAscent) && Number.isFinite(m.actualBoundingBoxDescent) ? wordLine(text, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent) : high / 2);
  if (bold > 0) {
    g.lineWidth = bold;
    g.strokeText(text, cx, y);
  }
  g.fillText(text, cx, y);
  g.restore();
  return ready;
}


/** The chamfered outline of a ticket on a canvas. */
function ticketPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cut: number): void {
  g.beginPath();
  g.moveTo(x + cut, y);
  g.lineTo(x + w - cut, y);
  g.lineTo(x + w, y + cut);
  g.lineTo(x + w, y + h - cut);
  g.lineTo(x + w - cut, y + h);
  g.lineTo(x + cut, y + h);
  g.lineTo(x, y + h - cut);
  g.lineTo(x, y + cut);
  g.closePath();
}

/**
 * A stamped ticket drawn on a canvas (for one that is not on the screen layer: the price on the third
 * level's floor): its thick ink edge at the bottom right, the paper, the thin stamped frame inside.
 */
export function drawTicket(g: CanvasRenderingContext2D, o: { x: number; y: number; w: number; h: number; cut: number; paper: string; ink: string; edgeX: number; edgeY: number; inset: number; line: number; frame: number }): void {
  g.save();
  g.fillStyle = o.ink;
  ticketPath(g, o.x + o.edgeX, o.y + o.edgeY, o.w, o.h, o.cut);
  g.fill();
  g.fillStyle = o.paper;
  ticketPath(g, o.x, o.y, o.w, o.h, o.cut);
  g.fill();
  g.globalAlpha = o.frame;
  g.strokeStyle = o.ink;
  g.lineWidth = o.line;
  const i = o.inset;
  ticketPath(g, o.x + i, o.y + i, o.w - 2 * i, o.h - 2 * i, Math.max(0, o.cut - i * 0.6));
  g.stroke();
  g.restore();
}
