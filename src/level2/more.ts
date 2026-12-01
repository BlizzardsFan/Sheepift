// ?variant=l2more=on|off (on by default): one level more of two things the second level sells, so
// that it takes about 7 minutes without a minute between two purchases: a third cloning machine,
// and the milk bar grown once more (two bottles more). Each looks as the level before it did, one
// more of the same. Off: the level as it was, with the cloning machine's and the milk bar's two
// levels. The page sets it as the level is set up (./setup.ts); in Node it is off till set.
import { setClonesMost } from './clone';
import { setMilkLevels } from './milk';
import { parseVariants } from '../world/variant';

let on = false;

/** Whether there is the level more now. */
export function moreLevels(): boolean {
  return on;
}

export function setMoreLevels(more: boolean): void {
  on = more;
  setClonesMost(more ? 3 : 2);
  setMilkLevels(more ? 3 : 2);
}

/** What ?variant=l2more=on|off asks for: on unless off. */
export function moreVariant(search: string): boolean {
  return parseVariants(search).l2more !== 'off';
}
