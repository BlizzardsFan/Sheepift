// The little pictures on the cards, by name. Each level gives a table of name -> picture: a
// cut-out file in public/ui/shop/ (square, all to one scale, a paper edge and a hard shadow in
// them), or a canvas drawn on the page (a stand-in until a level has its own pictures).
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { Texture } from 'three';
import type { Pictures } from '../shop/paper';
import type { Icon } from './order';

/** A file under public/, or a canvas to draw it on. */
export type IconSource = string | (() => HTMLCanvasElement);
export type IconTable = Readonly<Record<string, IconSource>>;

const LEVEL1_NAMES: readonly Icon[] = ['sheep-full', 'sheep-bare', 'lamb', 'teen', 'wool', 'heart', 'cake', 'grass-1', 'grass-2', 'grass-3', 'stand', 'house', 'arrow', 'cloth'];

/** The first level's: every one a file of its own name. */
export const LEVEL1_ICONS: Readonly<Record<Icon, string>> = Object.fromEntries(LEVEL1_NAMES.map((i) => [i, `ui/shop/${i}.webp`])) as Record<Icon, string>;

/** How big each is drawn against the others: a lamb and a half-grown sheep are told apart at a glance. */
export const ICON_SIZE: Readonly<Partial<Record<string, number>>> = { lamb: 0.88, teen: 1.12 };

export function createIcons(pictures: Pictures, table: IconTable = LEVEL1_ICONS): (icon: string) => Texture {
  const drawn = new Map<string, Texture>();
  return (icon) => {
    const source = table[icon] ?? `ui/shop/${icon}.webp`;
    if (typeof source === 'string') return pictures.load(source);
    let t = drawn.get(icon);
    if (!t) {
      t = new CanvasTexture(source());
      t.colorSpace = SRGBColorSpace;
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      t.generateMipmaps = true;
      drawn.set(icon, t);
    }
    return t;
  };
}
