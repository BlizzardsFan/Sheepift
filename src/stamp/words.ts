// The words on the note that shows over a card under the pointer: what buying it gets. They are in
// the game's text table (src/i18n, `note`), by the card's id (the first and second levels' rows,
// the third level's upgrades); every "?" card has the one note there. Read with noteText() where
// it is drawn, never once at load.
import { en } from '../i18n/en';
import { lang } from '../i18n/index';
import type { Lang } from '../i18n/index';
import { zh } from '../i18n/zh';
import { truckEveryBySize } from '../level3/upgrades';
import { balanceVariant } from '../world/variant-balance';

/** With balance=new the first level's grass is one card, straight to its best: it says what the first grass card said (no "even more" after nothing). */
const grassOnce = (): boolean => typeof window !== 'undefined' && balanceVariant(window.location.search) === 'new';

/** The "?" cards (the first level's, the second's, the third's last one): one note for all, `qmark`. */
const QMARK_CARDS: readonly string[] = ['cloth', 'belt', 'ask'];

/** The note's words for a card, in the language that is on now (or `l`). */
export function noteText(id: string, l: Lang = lang()): string {
  const notes: Readonly<Record<string, string>> = (l === 'zh' ? zh : en).note;
  // (a bigger truck that also comes more often, when the trucks' coming is not sold on its own)
  const key = QMARK_CARDS.includes(id) ? 'qmark' : id === 'truckSize' && truckEveryBySize() ? 'truckSizeMore' : id === 'grass3' && grassOnce() ? 'grass2' : id;
  return notes[key] ?? '';
}

/** The word on the tag where the third level's next line, not bought yet, will be. */
export function unboughtWord(l: Lang = lang()): string {
  return (l === 'zh' ? zh : en).plot.unbought;
}

/** The word on a card at its top level. */
export function maxWord(l: Lang = lang()): string {
  return (l === 'zh' ? zh : en).card.max;
}
