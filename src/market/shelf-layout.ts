// A shop that shows every card (Shop.all) as a shelf: one card for each thing, standing where it
// is from the start to the end of the level, as the third level's row does. A card shows the next
// row of its thing in the table; bought, it stays and shows the row after; with none left it is at
// its top. Where the cards stand and which row each shows: plain numbers and data, no three.js and
// no DOM (tests/market-shelf.test.ts). Sizes are "counter pixels" as in src/hud/layout.ts.
import type { Row } from './order';

type AnyRow = Row<string, string, string>;

/** One card's place on the shelf: its thing, that thing's rows in the table's order. */
export interface Seat {
  thing: string;
  rows: readonly AnyRow[];
  /** The end of the level (the table's last row, the only one of its thing): it stands a little apart, last. */
  last: boolean;
}

/** A seat for each thing, in the order the things first come in the table. */
export function seatsOf(order: readonly AnyRow[]): Seat[] {
  const seats: { thing: string; rows: AnyRow[]; last: boolean }[] = [];
  for (const row of order) {
    const seat = seats.find((s) => s.thing === row.thing);
    if (seat) seat.rows.push(row);
    else seats.push({ thing: row.thing, rows: [row], last: false });
  }
  const end = seats.find((s) => s.thing === order[order.length - 1]?.thing);
  if (end && end.rows.length === 1 && seats.length > 1 && seats[seats.length - 1] === end) end.last = true;
  return seats;
}

/** What a seat shows: the first of its rows not bought yet (at its top: its last row), and how many are bought. */
export function seatRow(seat: Seat, bought: (id: string) => boolean): { row: AnyRow; have: number; top: boolean } {
  const have = seat.rows.filter((r) => bought(r.id)).length;
  const next = seat.rows.find((r) => !bought(r.id));
  return { row: next ?? seat.rows[seat.rows.length - 1], have, top: !next };
}

export interface ShelfSizes {
  /** From the window's bottom to the cards' middles. */
  y: number;
  width: number;
  height: number;
  /** The free sheet between two cards, and before the last one (Seat.last). */
  gap: number;
  lastGap: number;
}

/** The shelf's width at scale 1. */
export function shelfWidth(seats: readonly { last: boolean }[], s: ShelfSizes): number {
  let w = 0;
  seats.forEach((seat, i) => {
    w += s.width + (i === 0 ? 0 : seat.last ? s.lastGap : s.gap);
  });
  return w;
}

/** The scale, made smaller where the whole shelf would run closer than `edge` px to the window's sides. */
export function fitShelfScale(scale: number, seats: readonly { last: boolean }[], viewW: number, edge: number, s: ShelfSizes): number {
  const w = shelfWidth(seats, s);
  return w > 0 ? Math.min(scale, Math.max(0, viewW - 2 * edge) / w) : scale;
}

/** Every card's middle (CSS px from the window's top left), left to right, the shelf centred along the window's bottom edge. */
export function shelfPlaces(seats: readonly { last: boolean }[], viewW: number, viewH: number, scale: number, s: ShelfSizes): { x: number; y: number }[] {
  let x = viewW / 2 - (shelfWidth(seats, s) * scale) / 2 + (s.width / 2) * scale;
  const y = viewH - s.y * scale;
  return seats.map((seat, i) => {
    if (i > 0) x += (s.width + (seat.last ? s.lastGap : s.gap)) * scale;
    return { x, y };
  });
}
