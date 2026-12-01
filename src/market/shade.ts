// How a card on the shelf looks while it is not for sale yet (./shelf.ts): it is there, with what
// it will be and what it will cost, but stands back behind the ones that can be bought.
//
//   ?variant=shade=dark    (default) the card's shadow on the sheet: its pictures dark shapes in it, its price in ink
//   ?variant=shade=back    the card face down: the paper's hatched back, only its price to read
//   ?variant=shade=pencil  the card pencilled in: a thin outline, its pictures faint, its price in ink
import type { Tune } from '../config/tune';
import { parseVariants } from '../world/variant';

export type Shade = 'dark' | 'back' | 'pencil';

/** ?variant=shelf=rows (pure): a card for each row of the table, as before the shelf; without it the shelf (./shelf.ts). */
export function shelfOn(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  return parseVariants(search).shelf !== 'rows';
}

/** ?variant=shade=... (pure). */
export function shadeVariant(search: string = typeof window !== 'undefined' ? window.location.search : ''): Shade {
  const v = parseVariants(search).shade;
  return v === 'back' || v === 'pencil' ? v : 'dark';
}

/** A card not for sale yet: colours '#rrggbb', the rest opacities (of the paper, the frame, the thick edge ...). */
export interface ShadeLook {
  paper: string;
  fill: number;
  frame: number;
  edge: string;
  edgeOn: number;
  /** Of the shadow a card there is not enough for has. */
  shadow: number;
  icon: string;
  iconOn: number;
  /** The last card's picture (the "?"): the end of the level is always to be seen. */
  lastIconOn: number;
  strip: string;
  stripOn: number;
  price: string;
  priceOn: number;
  dots: number;
  /** Hatching on the paper (its back). */
  hatch: number;
}

/** The look of `shade`, from tune stampui.shade<Shade><Key> (first values, set on screen). */
export function shadeLook(tune: Tune, shade: Shade): ShadeLook {
  const name = shade === 'dark' ? 'Dark' : shade === 'back' ? 'Back' : 'Pencil';
  const num = (k: string): number => tune.get(`stampui.shade${name}${k}` as 'stampui.shadeDarkFill') as number;
  const str = (k: string): string => tune.get(`stampui.shade${name}${k}` as 'stampui.shadeDarkPaper') as unknown as string;
  return {
    paper: str('Paper'),
    fill: num('Fill'),
    frame: num('Frame'),
    edge: str('Edge'),
    edgeOn: num('EdgeOn'),
    shadow: num('Shadow'),
    icon: str('Icon'),
    iconOn: num('IconOn'),
    lastIconOn: num('LastIconOn'),
    strip: str('Strip'),
    stripOn: num('StripOn'),
    price: str('Price'),
    priceOn: num('PriceOn'),
    dots: num('Dots'),
    hatch: num('Hatch'),
  };
}
