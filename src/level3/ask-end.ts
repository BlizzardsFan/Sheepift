// What the saved game is once the "?" has ended the game, and so what the title offers after it.
// ?variant=afterend=fresh (the default): the moment the end is over (played through or hurried) and
// the title comes up, this game's save is dropped (the settings, kept elsewhere, stay): the title is
// as it is with no save, "new game" begins a new one, its counts from 0.
// ?variant=afterend=replay: the save stays; "continue" opens the third level with the "?" up again
// (./ask.ts): pressed, nothing is paid and the end plays again; the counts stand as they were when it
// was first bought (src/game/stats.ts holdStats).
import { clearSave } from '../game/save';
import { toTitleUnderCloud } from '../flow/title-cloud';

export type AfterEnd = 'fresh' | 'replay';

/** What ?variant=afterend=fresh|replay asks for (pure); fresh without it. */
export function afterEndVariant(search: string): AfterEnd {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'afterend' && (setting === 'fresh' || setting === 'replay')) return setting;
    }
  }
  return 'fresh';
}

/** The ending's onDone as the game ends it: back to the title under the cloud, the save dropped or kept. */
export function endingDone(search: string = window.location.search): () => void {
  const mode = afterEndVariant(search);
  return () => toTitleUnderCloud(mode === 'fresh' ? clearSave : undefined);
}
