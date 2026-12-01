// ?variant=balance=new|old: the levels' numbers as reworked for fewer, bigger purchases (new, the
// default) or as they were before (old). Here on its own, with nothing else in it, so that what has
// to know it as a page loads (src/level3/upgrades.ts) can ask without bringing in the shops.
import { parseVariants } from './variant';

export type Balance = 'new' | 'old';

/** What ?variant=balance=new|old asks for: new unless old. */
export function balanceVariant(search: string): Balance {
  return parseVariants(search).balance === 'old' ? 'old' : 'new';
}
