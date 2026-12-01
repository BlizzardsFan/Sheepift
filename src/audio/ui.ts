// Sounds of the pages' own buttons and papers (the title, the menu, the little notes), which are
// built without the game's bus: they call uiSound(...) and whatever src/audio/index.ts listens with
// hears it. Nothing listens in tests or without sound; then this does nothing.

export type UiSound =
  /** The pointer came onto a paper button; one was pressed in. */
  | 'hover'
  | 'press'
  /** The menu opened; it closed. */
  | 'open'
  | 'close'
  /** The sound slider was let go (a sample at the new level); the sound or music was taped off, or the tape torn off it. */
  | 'sample'
  | 'tapeOn'
  | 'tapeOff'
  /** The language was switched. */
  | 'lang'
  /** "Start again?" popped up on the title; a price note came up over a card. */
  | 'again'
  | 'note'
  /** A cloud came over the page, or was blown off it. */
  | 'cloud';

let hear: ((what: UiSound) => void) | null = null;

export function uiSound(what: UiSound): void {
  hear?.(what);
}

/** src/audio/index.ts: from now on these go to `fn`. */
export function listenUi(fn: ((what: UiSound) => void) | null): void {
  hear = fn;
}

/**
 * A sound for a moment of a scene that has no event of its own on the bus (a key of
 * src/audio/catalog.ts): the third level's goods landing on their tag, its sorter's arm ...
 */
export function sceneSound(key: string): void {
  scene?.(key);
}

let scene: ((key: string) => void) | null = null;

/** src/audio/index.ts: from now on these go to `fn`. */
export function listenScene(fn: ((key: string) => void) | null): void {
  scene = fn;
}

/** The moment a machine's work is SEEN to hit (the frame its drawing crosses that beat): its sound, on that frame. */
export function drawnSound(key: string): void {
  sceneSound(key);
}
