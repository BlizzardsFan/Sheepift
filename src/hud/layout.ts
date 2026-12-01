// Where the counter sits and how wide it is. Plain numbers (tests/hud-meter.test.ts).
// "Counter pixels" are CSS pixels at the 1188 x 716 window; `scale` turns them into real ones.

/** The window the sizes in tune are meant for. */
export const REF_WIDTH = 1188;
export const REF_HEIGHT = 716;

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const isLeft = (corner: Corner): boolean => corner === 'top-left' || corner === 'bottom-left';
const isTop = (corner: Corner): boolean => corner === 'top-left' || corner === 'top-right';

/**
 * The wool icon is at the end of the scrap that faces the middle of the picture, where the wool
 * comes from, so a puff on its way in never crosses the number: in a right-hand corner the icon
 * is on the left of the number, in a left-hand corner on its right.
 */
export function iconOnLeft(corner: Corner): boolean {
  return !isLeft(corner);
}

/**
 * The counter grows and shrinks with the window. `min` keeps it from getting tiny in a small
 * window; `max` (counter.scaleMax) is set high enough that a full screen never reaches it.
 */
export function counterScale(viewW: number, viewH: number, size: number, min: number, max: number): number {
  const fit = Math.min(viewW / REF_WIDTH, viewH / REF_HEIGHT);
  return size * Math.min(max, Math.max(min, fit));
}

export interface CounterSizes {
  /** Diameter of the wool icon. */
  icon: number;
  /** Icon to number. */
  gap: number;
  /** Width one digit takes. */
  advance: number;
  /** Free paper beyond the icon, and beyond the number. */
  padIcon: number;
  padNumber: number;
}

export interface CounterSpan {
  /** Left and right end of the scrap of paper, from the middle of the icon. */
  left: number;
  right: number;
  /** The end of the number next to the icon, and which way the number runs from there (+1 = to the right). */
  numberStart: number;
  numberDir: 1 | -1;
  numberWidth: number;
}

/**
 * The scrap around an icon at 0 and a number of `digits` digits (may be a fraction while it
 * grows). `swell`: the number drawn this many times its size; it grows away from the icon and
 * the scrap with it.
 */
export function counterSpan(sizes: CounterSizes, digits: number, iconLeft: boolean, swell = 1): CounterSpan {
  const numberWidth = sizes.advance * Math.max(1, digits) * swell;
  const near = sizes.icon / 2 + sizes.gap;
  const far = near + numberWidth + sizes.padNumber;
  const behind = sizes.icon / 2 + sizes.padIcon;
  return iconLeft
    ? { left: -behind, right: far, numberStart: near, numberDir: 1, numberWidth }
    : { left: -far, right: behind, numberStart: -near, numberDir: -1, numberWidth };
}

/**
 * The middle of the icon in CSS pixels from the window's top left. `border`: free sheet between
 * the window's side and the scrap; `y`: from the window's top or bottom to the middle of the
 * scrap; both in counter pixels. The scrap keeps the end at the window's side where it is and
 * grows towards the middle of the picture. `span`: the scrap at rest (not swollen).
 */
export function iconCentre(corner: Corner, border: number, y: number, viewW: number, viewH: number, scale: number, span: CounterSpan): [number, number] {
  const cy = isTop(corner) ? y * scale : viewH - y * scale;
  const cx = isLeft(corner) ? (border - span.left) * scale : viewW - (border + span.right) * scale;
  return [cx, cy];
}

/**
 * Middle of the wheel for `place` (0 = ones), as a distance from the number's start (the end
 * next to the icon) along the number, at the number's own size. With the icon on the right the
 * ones are next to it and stay there. With the icon on the left the ones are furthest out, and
 * while the number gets longer (`digits` is a fraction then) the icon moves aside: every wheel
 * stays where it is on screen, and the new first digit comes out from under the icon.
 */
export function wheelOffset(advance: number, digits: number, place: number, iconLeft: boolean): number {
  return advance * ((iconLeft ? digits - 1 - place : place) + 0.5);
}
