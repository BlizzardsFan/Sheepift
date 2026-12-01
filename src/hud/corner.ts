// The top right corner: the menu's ticket (a gear) sits in the very corner, and the counters make
// room for it, either all moving left of it (the ticket at the height of the top counter) or all
// moving down under it (?variant=corner=left|down). Each counter puts its paper's box here every
// frame it is drawn (at rest: not swollen, not shaken, and where it would be without the room it
// makes); the menu works out where the ticket goes and how much room that takes, and the counters
// read it back the next frame. CSS pixels from the canvas's top left. Plain numbers; tests/corner.test.ts.

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type CornerWay = 'left' | 'down';

/** ?variant=corner=... (pure); left by default. */
export function cornerWay(search: string): CornerWay {
  for (const v of new URLSearchParams(search).getAll('variant')) {
    for (const part of v.split(',')) {
      const [name, value] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'corner' && (value === 'left' || value === 'down')) return value;
    }
  }
  return 'left';
}

/** How far every counter in the top right corner moves to leave the ticket its corner. */
export interface Room {
  left: number;
  down: number;
}

const boxes = new Map<string, Box>();
let room: Room = { left: 0, down: 0 };

/** A counter in the top right corner is at `box` (without the room it makes) now; null: it is not drawn. */
export function setCornerBox(name: string, box: Box | null): void {
  if (box) boxes.set(name, box);
  else boxes.delete(name);
}

/** The counters in the top right corner, top to bottom, where they would be without making room. */
export function cornerBoxes(): Box[] {
  return [...boxes.values()].sort((a, b) => a.top - b.top);
}

export function setCornerRoom(r: Room): void {
  room = { left: r.left, down: r.down };
}

export function cornerRoom(): Room {
  return room;
}

/** `b` moved by the room the counters make (where they are drawn). */
export function withRoom(b: Box, r: Room = room): Box {
  return { left: b.left - r.left, right: b.right - r.left, top: b.top + r.down, bottom: b.bottom + r.down };
}

/** The space between the counters (the closest two), or `gap` with fewer than two. */
export function counterSpace(counters: readonly Box[], gap: number): number {
  if (counters.length < 2) return gap;
  let space = Infinity;
  for (let i = 1; i < counters.length; i++) space = Math.min(space, Math.max(0, counters[i].top - counters[i - 1].bottom));
  return space;
}

export interface CornerPlace {
  /** The ticket's top left. */
  left: number;
  top: number;
  /** Something sharing its row (the first level's loudspeaker, ?variant=menubtn=beside): on its left, top edges in line. */
  beside?: { left: number; top: number };
  room: Room;
}

/**
 * Where a ticket of `size` goes in the corner of a canvas `viewW` wide, and how far the counters
 * (`counters`, without any room) move for it. Its right edge is `margin` in from the canvas's;
 * `left`: its middle at the height of the top counter's (`row`, the middle of that row, when there
 * is no counter), the counters left of it (and of what shares its row) by the space they keep
 * between each other; `down`: `margin` down from the top too, the counters under it by that space.
 * `gap`: that space with fewer than two counters. `beside`: the size of what shares its row.
 */
export function cornerPlace(way: CornerWay, viewW: number, counters: readonly Box[], size: number, margin: number, row: number, gap: number, beside?: number): CornerPlace {
  const space = counterSpace(counters, gap);
  const first = counters[0];
  const right = viewW - margin;
  const left = right - size;
  const top = way === 'down' ? margin : (first ? (first.top + first.bottom) / 2 : row) - size / 2;
  const by = beside === undefined ? undefined : { left: left - space - beside, top };
  const rowLeft = by ? by.left : left;
  let r: Room = { left: 0, down: 0 };
  if (first) {
    const rightmost = Math.max(...counters.map((c) => c.right));
    const topmost = Math.min(...counters.map((c) => c.top));
    r = way === 'left' ? { left: Math.max(0, rightmost - (rowLeft - space)), down: 0 } : { left: 0, down: Math.max(0, top + Math.max(size, beside ?? 0) + space - topmost) };
  }
  return by ? { left, top, beside: by, room: r } : { left, top, room: r };
}
