// The page's own script. When the last page left its frame over this one (index.html: the frame,
// and over it what goes on moving by itself, as the carried cloud or the paper turning), the browser
// is let draw that first, and only then is the game built (./main.ts runGame): building it holds the
// page up for a second or so, and what is drawn over the kept frame goes on moving meanwhile only
// once it has been drawn once. The game's code is fetched at once either way; without a kept frame
// it is built as soon as it is there, as it always was.
import { keepPlayerParams } from './release/player-url';
import { reopenOnRestore } from './flow/back-restore';
import { frameRole, onepageOn } from './onepage/api';

// (back or forward to a page the browser kept as it was left: opened again, ./flow/back-restore.ts)
reopenOnRestore();

// (the build players get: the developer parameters off the address before the game reads it)
if (import.meta.env.MODE === 'release') keepPlayerParams();
// (?variant=onepage=on: this page is only the shell the levels run in, each in a frame of its own; src/onepage/**)
if (onepageOn() && frameRole() === 'top') void import('./onepage/shell').then((m) => m.runShell());
else runHere();

function runHere(): void {
  // (loaded at once either way; only building it waits)
  const game = import('./main');
  const run = (): void => void game.then((m) => m.runGame());
  if (document.getElementById('held-frame') && document.visibilityState === 'visible') requestAnimationFrame(() => setTimeout(run, 0));
  else run();
}
