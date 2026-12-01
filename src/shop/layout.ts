// Where the shop's strip sits on the window and what a click hits. Plain numbers
// (tests/shop-logic.test.ts). Sizes are "counter pixels" as in src/hud/layout.ts: CSS pixels at
// the 1188 x 716 window, times `scale`.

export interface StripSizes {
  /** From the window's bottom to the slots' middles. */
  y: number;
  /** A slot's side, and the free sheet between one slot with its tag and the next. */
  slot: number;
  gap: number;
  /** The price tag's middle from its slot's middle (right, down), its length and height. */
  tagX: number;
  tagY: number;
  tagWidth: number;
  tagHeight: number;
}

export interface SlotPlace {
  /** Middle of the slot, CSS pixels from the window's top left. */
  x: number;
  y: number;
  /** Middle of its price tag, CSS pixels. */
  tagX: number;
  tagY: number;
}

/** How far a slot with its tag reaches left and right of the slot's middle. */
export function unitReach(s: StripSizes): [number, number] {
  return [Math.max(s.slot / 2, s.tagWidth / 2 - s.tagX), Math.max(s.slot / 2, s.tagX + s.tagWidth / 2)];
}

/**
 * The slots, left to right, in the middle of the window's bottom edge: each slot with its tag
 * is one piece, `gap` apart from the next, and the whole row is centred.
 */
export function stripPlaces(count: number, viewW: number, viewH: number, scale: number, s: StripSizes): SlotPlace[] {
  const [left, right] = unitReach(s);
  const step = (left + right + s.gap) * scale;
  const shift = ((left - right) / 2) * scale;
  const y = viewH - s.y * scale;
  return Array.from({ length: count }, (_, i) => {
    const x = viewW / 2 + shift + (i - (count - 1) / 2) * step;
    return { x, y, tagX: x + s.tagX * scale, tagY: y + s.tagY * scale };
  });
}

/** The whole row's width at scale 1: every slot with its tag, and the gaps between. */
export function stripWidth(count: number, s: StripSizes): number {
  const [left, right] = unitReach(s);
  return count * (left + right) + Math.max(0, count - 1) * s.gap;
}

/**
 * The strip's scale: the counter's (it grows and shrinks with the window as the counter does),
 * but never so big that the row runs closer than `edge` CSS pixels to the window's sides.
 */
export function fitStripScale(scale: number, count: number, viewW: number, edge: number, s: StripSizes): number {
  const width = stripWidth(count, s);
  return width > 0 ? Math.min(scale, Math.max(0, viewW - 2 * edge) / width) : scale;
}

/** How far around a slot (and its tag) a click still counts, counter pixels. */
export const HIT_SLACK = 4;

/** The slot (index) under a point in CSS pixels, its tag included; -1 for none. */
export function slotAt(px: number, py: number, places: readonly SlotPlace[], scale: number, s: StripSizes): number {
  const half = (s.slot / 2 + HIT_SLACK) * scale;
  const tw = (s.tagWidth / 2 + HIT_SLACK) * scale;
  const th = (s.tagHeight / 2 + HIT_SLACK) * scale;
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    if (Math.abs(px - p.x) <= half && Math.abs(py - p.y) <= half) return i;
    if (Math.abs(px - p.tagX) <= tw && Math.abs(py - p.tagY) <= th) return i;
  }
  return -1;
}

/** The strip's bounds, CSS pixels: left, top, right, bottom (slots and tags). */
export function stripBounds(places: readonly SlotPlace[], scale: number, s: StripSizes): [number, number, number, number] {
  let l = Infinity;
  let t = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  const half = (s.slot / 2) * scale;
  for (const p of places) {
    l = Math.min(l, p.x - half, p.tagX - (s.tagWidth / 2) * scale);
    r = Math.max(r, p.x + half, p.tagX + (s.tagWidth / 2) * scale);
    t = Math.min(t, p.y - half, p.tagY - (s.tagHeight / 2) * scale);
    b = Math.max(b, p.y + half, p.tagY + (s.tagHeight / 2) * scale);
  }
  return [l, t, r, b];
}
