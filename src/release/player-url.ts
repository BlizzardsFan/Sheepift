// The address in the build players get (vite build --mode release): only the parameters the game
// itself puts there as it goes from page to page are kept; every developer one (?dev=, ?test=,
// ?tune, ?variant=, ?seed=, ...) is taken off before any of the game's code reads the address, so
// the game always plays with the defaults written in the code. src/boot.ts calls it first thing.

/** The parameters the game writes itself: ?level=2 / 3 (src/flow/onward.ts, src/title/index.ts) and ?from=1 (src/trans1/**); and ?one=0 (src/onepage/api.ts). */
const KEPT: Readonly<Record<string, RegExp>> = {
  level: /^[23]$/,
  from: /^1$/,
  // (?one=0: the levels each a page of their own again, for this tab: src/onepage/api.ts)
  one: /^0$/,
};

/** The address's search with only the game's own parameters left, in their order (pure). */
export function playerSearch(search: string): string {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const out = new URLSearchParams();
  for (const [name, value] of q) {
    const ok = KEPT[name];
    if (ok && ok.test(value) && !out.has(name)) out.set(name, value);
  }
  const text = out.toString();
  return text ? `?${text}` : '';
}

/** Put the cleaned address in place of this one (no new history entry, nothing loaded). */
export function keepPlayerParams(): void {
  const clean = playerSearch(window.location.search);
  if (clean === window.location.search) return;
  try {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${clean}${window.location.hash}`);
  } catch {
    // (a page that may not change its address: the game reads it as it is)
  }
}
