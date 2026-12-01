// How a big block of wool or a big can is drawn (from a sheep the spray's upgrade made fluffier, or
// the needle's made bigger; it counts for more once its truck drives out, src/level3/rules.ts): the
// same thing, level3.bigWoolBy / bigCanBy times as big, and with the bigTint option on, in the colours
// of the upgrade that made it (./tint.ts), so it shows at a glance it is not like the others. Everything that draws the
// goods (the belts, the stores, the trucks, the machines' doors) asks here.
//
// A thing drawn in a store or a truck is known by its tag (`g<id>`: one of the rules' goods as it was
// on the belts); the rules have no ids for what is in them, so whoever sees the goods on the belts
// notes which ids are big (noteBigGoods), and the rest look them up by tag (isBigTag). One found in
// the store as the page opened (stocked) is never big.
import { Color } from 'three';
import type { Tune } from '../config/tune';
import type { Level3Good } from './api';
import { tintsOn } from './tint';

/** Ids of the big goods seen, the newest last (only so many kept: the oldest are long gone). */
const bigIds = new Set<number>();
const KEEP = 4096;

/** Note which of these goods are big (call with what is on the belts, every frame). */
export function noteBigGoods(goods: readonly Level3Good[]): void {
  for (const g of goods) {
    if (!g.big || bigIds.has(g.id)) continue;
    bigIds.add(g.id);
    if (bigIds.size > KEEP) bigIds.delete(bigIds.values().next().value as number);
  }
}

/** Is the thing with this tag (`g<id>`, `g<id>+<n>` for one in its stack) a big one? */
export function isBigTag(who: string | undefined): boolean {
  if (!who || who[0] !== 'g') return false;
  const id = Number.parseInt(who.slice(1), 10);
  return Number.isFinite(id) && bigIds.has(id);
}

/** How much bigger than the others it is drawn. */
export function bigScale(tune: Tune, kind: 'wool' | 'cans', big: boolean): number {
  return big ? Math.max(1, tune.get(kind === 'wool' ? 'level3.bigWoolBy' : 'level3.bigCanBy')) : 1;
}

const WHITE = new Color(1, 1, 1);
/** A big can's mark: any colour but white (its picture is painted over where it is drawn, ./scene/cargo.ts; this colour itself is not seen). */
const MARK = new Color(0, 0, 0);
const tint = new Color();

/**
 * A thing's own colour: white (as it is) unless it is big and the bigTint option is on. A big
 * block of wool stays white (it is told by its band: bigBand). A big can's only marks it: its red
 * is painted the upgrade's colour where it is drawn. With ?variant=l3tint=old, as it was: both
 * multiplied by a yellow.
 */
export function bigColour(tune: Tune, kind: 'wool' | 'cans', big: boolean, out: Color): Color {
  if (!big || !tune.get('level3.bigTint')) return out.copy(WHITE);
  if (!tintsOn(tune)) return out.copy(WHITE).lerp(tint.set(tune.get(kind === 'wool' ? 'level3tint.oldWool' : 'level3tint.oldCan')), Math.max(0, Math.min(1, tune.get('level3tint.oldBy'))));
  return kind === 'wool' ? out.copy(WHITE) : out.copy(MARK);
}

/** Whether a block of wool wears the upgrade's band (not the plain blue one). */
export function bigBand(tune: Tune, big: boolean): boolean {
  return big && tune.get('level3.bigTint') && tintsOn(tune);
}

/** What ?variant=bigtint=on|off asks for (true / false), or null: keep the tune value. */
export function bigTintVariant(search: string): boolean | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'bigtint' && (setting === 'on' || setting === 'off')) return setting === 'on';
    }
  }
  return null;
}
