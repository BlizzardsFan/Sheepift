// What an upgrade on the third level costs, written on a canvas: a lump of wool and its number,
// a can and its number (there is no money on this level: both are paid at once; an upgrade that
// asks for one kind only shows that one alone). The two are one above the other, or side by side; the one there is not enough of is written in the "short" ink
// with its picture faded, so it shows which of the two the player still waits for. Used by the
// cards' price tags (./cards.ts) and the tag on the next line's plot (../scene/plot-tag.ts).
import { writeNumber } from '../../hud/digits';
import type { Level3Price } from '../api';

export interface PriceInk {
  /** The digits' ink, and the ink of the side there is not enough of. */
  ink: string;
  short: string;
  /** How faded the picture of the side there is not enough of is drawn (0 .. 1: its opacity). */
  shortIcon: number;
}

export interface PriceLook {
  /** A digit's cell height, the pictures' size, the gap from a picture to its digits, from one digit to the next (a share of the cell, as the counter's), all canvas pixels. */
  cell: number;
  icon: number;
  gap: number;
  advance: number;
  /** One above the other (`rows`), or side by side `between` apart. */
  rows: boolean;
  between: number;
}

/** Which side there is not enough of. */
export function shortOf(price: Level3Price, have: { wool: number; cans: number }): { wool: boolean; cans: boolean } {
  return { wool: have.wool < price.wool - 1e-9, cans: have.cans < price.cans - 1e-9 };
}

/** The same price, the same sides short, the same look: no need to draw it again. */
export function priceKey(price: Level3Price, short: { wool: boolean; cans: boolean }, extra = ''): string {
  return `${price.wool}|${price.cans}|${short.wool ? 1 : 0}${short.cans ? 1 : 0}|${extra}`;
}

/**
 * The sides a price shows: wool, cans, or the one of them it asks for when it asks for one kind only
 * (the other 0: that side is not drawn at all). Both when it asks for neither.
 */
export function priceSides(price: Level3Price): ('wool' | 'cans')[] {
  const asks = (['wool', 'cans'] as const).filter((k) => Math.round(price[k]) > 0);
  return asks.length > 0 ? asks : ['wool', 'cans'];
}

/** How wide each side shown runs (its picture and its digits) and the whole price, and how high, canvas pixels. */
export function priceSize(price: Level3Price, atlas: HTMLCanvasElement, inkShare: number, look: PriceLook): { sides: number[]; wide: number; high: number } {
  const side = (n: number): number => {
    const text = String(Math.max(0, Math.round(n)));
    const w = text.length > 0 ? (text.length - 1) * look.advance * look.cell + look.cell * (atlas.width / 10 / atlas.height) * inkShare : 0;
    return look.icon + look.gap + w;
  };
  const shown = priceSides(price);
  const sides = shown.map((k) => side(price[k]));
  const wide = look.rows ? Math.max(...sides) : sides.reduce((a, b) => a + b, 0) + look.between * (sides.length - 1);
  const high = (look.rows ? shown.length : 1) * Math.max(look.cell, look.icon);
  return { sides, wide, high };
}

/**
 * Write a price on `g`, its middle at (`mid`, `y`) (the two rows round `y` when they are rows).
 * `atlas` / `inkShare`: the digits, as drawDigitAtlas made them; `scratch`: a canvas to colour the
 * digits on. Returns how wide it runs and how high (canvas pixels).
 */
export function drawPrice(
  g: CanvasRenderingContext2D,
  atlas: HTMLCanvasElement,
  inkShare: number,
  scratch: HTMLCanvasElement,
  price: Level3Price,
  short: { wool: boolean; cans: boolean },
  icons: { wool: CanvasImageSource | null; can: CanvasImageSource },
  look: PriceLook,
  ink: PriceInk,
  mid: number,
  y: number,
): { wide: number; high: number } {
  const all = {
    wool: { n: price.wool, short: short.wool, icon: icons.wool },
    cans: { n: price.cans, short: short.cans, icon: icons.can },
  };
  // (a price of one kind only: that side alone, in the middle)
  const sides = priceSides(price).map((k) => all[k]);
  // each side's digits on the scratch canvas, coloured, then the picture and the digits on g
  const { sides: widths, wide, high } = priceSize(price, atlas, inkShare, look);
  let x = mid - wide / 2;
  sides.forEach((s, i) => {
    const rowY = look.rows && sides.length > 1 ? y + (i === 0 ? -0.5 : 0.5) * Math.max(look.cell, look.icon) : y;
    const left = look.rows ? mid - wide / 2 : x;
    if (s.icon) {
      g.save();
      g.globalAlpha = s.short ? ink.shortIcon : 1;
      g.drawImage(s.icon, left, rowY - look.icon / 2, look.icon, look.icon);
      g.restore();
    }
    scratch.width = Math.max(1, Math.ceil(widths[i]));
    scratch.height = Math.max(1, Math.ceil(look.cell * 1.4));
    const d = scratch.getContext('2d');
    if (d) {
      d.clearRect(0, 0, scratch.width, scratch.height);
      writeNumber(d, atlas, String(Math.max(0, Math.round(s.n))), 0, scratch.height / 2, look.cell, look.advance, inkShare);
      d.globalCompositeOperation = 'source-in';
      d.fillStyle = s.short ? ink.short : ink.ink;
      d.fillRect(0, 0, scratch.width, scratch.height);
      d.globalCompositeOperation = 'source-over';
      g.drawImage(scratch, left + look.icon + look.gap, rowY - scratch.height / 2);
    }
    x += widths[i] + look.between;
  });
  return { wide, high };
}
