// Which language the words are in, for everything that shows words. English unless the player
// has switched (kept in this browser); ?lang=zh / en says it for this visit only.
export type Lang = 'zh' | 'en';

const STORAGE_KEY = 'paper-pasture.lang';

function initial(): Lang {
  if (typeof window !== 'undefined') {
    const asked = new URLSearchParams(window.location.search).get('lang');
    if (asked === 'zh' || asked === 'en') return asked;
  }
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'zh' || stored === 'en') return stored;
  } catch {
    // (no storage: the default)
  }
  return 'en';
}

let current: Lang = initial();
const listeners = new Set<(lang: Lang) => void>();

export function lang(): Lang {
  return current;
}

/** Switch (and keep the choice in this browser). Everything that listens writes its words again. */
export function setLang(next: Lang): void {
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // (a convenience only)
  }
  for (const fn of [...listeners]) fn(next);
}

/** Read the kept choice again (a level built ahead in one page, now shown: the player may have switched meanwhile on the level before). */
export function rereadLang(): void {
  setLang(initial());
}

/** Called on every switch; returns the unsubscribe. */
export function onLangChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
