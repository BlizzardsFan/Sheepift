// Where a row's stamped pictures lie on its card (the stamped cards of the first and second
// levels: ./stamp-strip.ts, ./shelf.ts): what goes in on the left, the thing itself, an arrow, what
// comes out on the right, the hearts over the left side. Plain numbers.
import type { Row } from './order';

export interface LaidPicture {
  name: string;
  /** Its middle, card pixels from the card's top left; its size as drawn. */
  x: number;
  y: number;
  size: number;
}

/** The pictures of a row on a card `w` wide. `num`: tune stampui.<key>. */
export function layStampPictures(row: Row<string, string, string>, w: number, num: (key: string) => number, max = false): LaidPicture[] {
  const out: LaidPicture[] = [];
  const { picture } = row;
  const y = num('rowY');
  // (a card bought to the top, on the shelf: only the thing itself, in the middle; what it has is
  // written under it, "max")
  if (max) {
    const thing = picture.into ?? picture.out[picture.out.length - 1];
    if (thing) out.push({ name: thing, x: w / 2, y, size: num('alone') });
    return out;
  }
  const group = (list: readonly string[], times: number, cx: number): void => {
    const n = list.length > 1 ? list.length : times;
    const at = (i: number): string => list[i % list.length];
    if (n <= 1) out.push({ name: at(0), x: cx, y, size: num('one') });
    else if (n === 2) for (const s of [-1, 1]) out.push({ name: at(s < 0 ? 0 : 1), x: cx + s * num('twoApart'), y, size: num('two') });
    else if (n >= 6)
      // (three across, two down: the back row first)
      for (let i = 0; i < 6; i++) out.push({ name: at(i), x: cx + ((i % 3) - 1) * num('sixApartX'), y: y + (i < 3 ? -1 : 1) * num('sixApartY'), size: num('six') });
    else
      for (let i = 0; i < 4; i++) {
        const sx = i % 2 ? 1 : -1;
        const sy = i < 2 ? -1 : 1;
        out.push({ name: at(i), x: cx + sx * num('fourApartX'), y: y + sy * num('fourApartY'), size: num('four') });
      }
  };
  if (picture.more && picture.into) {
    // (the thing a little left of the middle; the word, drawn with the card's words, or the stamp at its right)
    out.push({ name: picture.into, x: num('moreThingX'), y, size: num('moreThing') });
    if (picture.more.icon) out.push({ name: picture.more.icon, x: num('moreX'), y, size: num('moreIcon') });
    return out;
  }
  if (picture.in.length + picture.out.length === 0) {
    if (picture.into) out.push({ name: picture.into, x: w / 2, y, size: num('alone') });
    return out;
  }
  if (!picture.into) {
    out.push({ name: picture.in[0], x: num('grassLeft'), y, size: num('grass') });
    out.push({ name: 'arrow', x: num('grassArrow'), y, size: num('arrow') });
    out.push({ name: picture.out[0], x: num('grassRight'), y, size: num('grass') });
    return out;
  }
  group(picture.in, picture.in.length > 1 ? 1 : picture.times, num('leftX'));
  out.push({ name: picture.into, x: num('thingX'), y, size: num('thing') });
  out.push({ name: 'arrow', x: num('arrowX'), y, size: num('arrow') });
  group(picture.out, picture.times, num('rightX'));
  if (picture.mark) {
    const { icon: what, times } = picture.mark;
    for (let i = 0; i < times; i++) out.push({ name: what, x: num('heartX') + (i - (times - 1) / 2) * num('heartApart'), y: num('heartY'), size: num('heart') });
  }
  return out;
}
