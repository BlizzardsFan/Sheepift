// Where the cards sit on the window, what a click hits, and where the little pictures lie on a
// card. Plain numbers (tests/market-logic.test.ts). Sizes are "counter pixels" as in
// src/hud/layout.ts: CSS pixels at the 1188 x 716 window, times `scale`.

export interface CardSizes {
  y: number;
  width: number;
  height: number;
  gap: number;
  tagX: number;
  tagY: number;
  tagWidth: number;
  tagHeight: number;
}

/** How far a card with its tag reaches left and right of the card's middle. */
export function cardReach(s: CardSizes): [number, number] {
  return [Math.max(s.width / 2, s.tagWidth / 2 - s.tagX), Math.max(s.width / 2, s.tagX + s.tagWidth / 2)];
}

/** The row's width at scale 1. */
export function rowWidth(count: number, s: CardSizes): number {
  const [l, r] = cardReach(s);
  return count * (l + r) + Math.max(0, count - 1) * s.gap;
}

/** The scale, made smaller where a full row would run closer than `edge` px to the window's sides. */
export function fitRowScale(scale: number, count: number, viewW: number, edge: number, s: CardSizes): number {
  const w = rowWidth(count, s);
  return w > 0 ? Math.min(scale, Math.max(0, viewW - 2 * edge) / w) : scale;
}

/** Middle of card `i` of `count`, CSS px from the window's top left: the row is centred. */
export function cardPlace(i: number, count: number, viewW: number, viewH: number, scale: number, s: CardSizes): { x: number; y: number } {
  const [l, r] = cardReach(s);
  const step = (l + r + s.gap) * scale;
  return { x: viewW / 2 + ((l - r) / 2) * scale + (i - (count - 1) / 2) * step, y: viewH - s.y * scale };
}

/** How far around a card (and its tag) a click still counts, counter pixels. */
export const HIT_SLACK = 6;

/** Is a point (CSS px) on the card whose middle is (x, y), its tag included? */
export function onCard(px: number, py: number, x: number, y: number, scale: number, s: CardSizes): boolean {
  const near = (cx: number, cy: number, w: number, h: number): boolean => Math.abs(px - cx) <= (w / 2 + HIT_SLACK) * scale && Math.abs(py - cy) <= (h / 2 + HIT_SLACK) * scale;
  return near(x, y, s.width, s.height) || near(x + s.tagX * scale, y + s.tagY * scale, s.tagWidth, s.tagHeight);
}

export interface PlacedIcon {
  /** Which picture of the list (in or out). */
  index: number;
  /** From the middle of the group, in widths of a full-sized picture; its size (1 = full). */
  x: number;
  y: number;
  size: number;
}

/**
 * A group of little pictures: the `kinds` of a side, each `times` times. One lies in the middle;
 * two lean on each other; four stand two over two; more than four in two rows. `few` and `many`:
 * how big each is drawn when there are two, and more. `apart`: from one to the next.
 */
export function groupIcons(kinds: number, times: number, few: number, many: number, apart: number): PlacedIcon[] {
  const n = kinds * times;
  if (n <= 0) return [];
  const size = n === 1 ? 1 : n === 2 ? few : many;
  const rows = n > 2 ? 2 : 1;
  const cols = Math.ceil(n / rows);
  // never wider than two full pictures' worth of one side
  const dx = apart * Math.min(1, 2.2 / cols) * (rows === 2 ? 1 : 1.15);
  const out: PlacedIcon[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    const col = i - row * cols;
    // back row first (drawn first), a little shifted
    const x = (col - (inRow - 1) / 2) * dx + (rows === 2 && row === 0 ? dx * 0.18 : 0);
    const y = n === 1 ? 0 : rows === 1 ? (col % 2 === 0 ? 0.03 : -0.03) : (0.5 - row) * apart * 1.1;
    out.push({ index: i % kinds, x, y, size });
  }
  return out;
}
