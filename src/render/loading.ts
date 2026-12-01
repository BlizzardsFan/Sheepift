// How many of the page's models and pictures are still coming in: everything three's loaders read
// goes through its default loading manager, counted here from when this module is first imported
// (src/main.ts imports it before anything is loaded). The sounds wait for these (src/audio/index.ts).
import { DefaultLoadingManager } from 'three';
import { HELD_ID } from './hold';

let open = 0;
let wrapped = false;

function wrap(): void {
  if (wrapped) return;
  wrapped = true;
  const manager = DefaultLoadingManager;
  const start = manager.itemStart.bind(manager);
  const end = manager.itemEnd.bind(manager);
  // (an error is followed by itemEnd as well)
  manager.itemStart = (url: string): void => {
    open++;
    start(url);
  };
  manager.itemEnd = (url: string): void => {
    open = Math.max(0, open - 1);
    end(url);
  };
}
wrap();

/** Models and pictures asked for and not in yet. */
export const loadingNow = (): number => open;

/**
 * Resolves once nothing has been loading for `frames` frames of the browser in a row (and, with
 * `heldGone`, the last page's held frame is gone as well). Counted on the browser's frames, not the
 * game's, so it comes the same whether the game's clock runs or is stepped.
 */
export function whenLoaded(frames: number, heldGone = false): Promise<void> {
  wrap();
  return new Promise((resolve) => {
    let quiet = 0;
    const look = (): void => {
      const held = heldGone && document.getElementById(HELD_ID) !== null;
      quiet = open > 0 || held ? 0 : quiet + 1;
      if (quiet >= frames) resolve();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

/**
 * Read and decode a picture the page shows outside three (a button's face, as a CSS background),
 * counted with the models and pictures above: the held frame, the game's ready and the title's
 * opening wait for it too. The browser keeps it, so the element that shows it has it at once.
 */
export function loadPicture(url: string): Promise<void> {
  wrap();
  if (typeof Image !== 'function') return Promise.resolve();
  const img = new Image();
  // (a page without decode(), as in tests, is not held up by it)
  if (typeof img.decode !== 'function') return Promise.resolve();
  const manager = DefaultLoadingManager;
  manager.itemStart(url);
  img.src = url;
  return img
    .decode()
    .catch(() => undefined)
    .then(() => manager.itemEnd(url));
}
