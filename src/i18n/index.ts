// The words the player reads, in two languages: one table each (./en.ts, ./zh.ts, the same keys).
// Read the table where the words are drawn, with T(), never once at load: a language switch then
// only has to draw them again (onLangChange). Which language: src/title/lang.ts (one switch for the
// whole game: the title's corner ticket and the menu's).
import { lang } from '../title/lang';
import { en } from './en';
import { zh } from './zh';

export { lang, onLangChange, setLang } from '../title/lang';
export type { Lang } from '../title/lang';

/** en's shape with every string widened (so zh can say other words). */
type Widen<T> = T extends string ? string : T extends (...args: infer A) => infer R ? (...args: A) => Widen<R> : { [K in keyof T]: Widen<T[K]> };
export type Dict = Widen<typeof en>;

/** The table in the language that is on now. */
export function T(): Dict {
  return lang() === 'zh' ? zh : en;
}
