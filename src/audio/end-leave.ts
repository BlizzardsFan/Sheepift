// "Back to the title" pressed at the end: how long whatever plays takes to fade out. On the paper
// way (the default, src/ending/out.ts) the title's page is opened paperGoAfter s after the press;
// a fade longer than that is cut off halfway when the page changes. So it is over by then:
// music.endLeavePage s, never longer than the time to the page change. The wind way, and
// ?variant=endfade=old, keep the old fade (music.endLeave), as long as the wind takes.
import type { Tune } from '../config/tune';
import { endOutVariant, paperGoAfter, paperOutNumbers } from '../ending/out';

/** ?variant=endfade=old: the fade as it was (music.endLeave, cut off by the page change). */
export function endFadeVariant(search: string): 'page' | 'old' {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'endfade' && (setting === 'page' || setting === 'old')) return setting;
    }
  }
  return 'page';
}

/** The fade out on "back to the title", s (pure, but for the tune it reads). */
export function endLeaveFade(search: string, tune: Pick<Tune, 'get'>): number {
  const old = tune.get('music.endLeave');
  if (endFadeVariant(search) === 'old' || endOutVariant(search) === 'wind') return old;
  const toPage = paperGoAfter(paperOutNumbers(tune as Tune));
  return Math.max(0.05, Math.min(tune.get('music.endLeavePage'), toPage));
}
