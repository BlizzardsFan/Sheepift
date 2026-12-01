// The key chord: C, V and U held down together (src/dev/chord.ts in the developer builds, src/release/jump-panel.ts in
// the build players get). Pure: nothing on the page, only the keys it is told of.

export const DEV_CHORD: readonly string[] = ['KeyC', 'KeyV', 'KeyU'];

export interface KeyChord {
  /** A key went down; true when this press closes the chord. */
  press(code: string): boolean;
  /** A key came up. */
  release(code: string): void;
  /** Forget every held key (focus lost). */
  clear(): void;
}

export function keyChord(codes: readonly string[] = DEV_CHORD): KeyChord {
  const held = new Set<string>();
  // the chord closed and none of its keys has come up since
  let spent = false;
  return {
    press(code) {
      if (!codes.includes(code)) return false;
      held.add(code);
      if (spent || held.size < codes.length) return false;
      spent = true;
      return true;
    },
    release(code) {
      if (held.delete(code)) spent = false;
    },
    clear() {
      held.clear();
      spent = false;
    },
  };
}

type KeyLike = { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean };
type Target = {
  addEventListener(type: string, fn: (e: Event) => void, capture?: boolean): void;
  removeEventListener(type: string, fn: (e: Event) => void, capture?: boolean): void;
};

/**
 * Call `toggle` each time the chord closes on `win`; `doc` (when given) forgets the held keys when
 * the page is hidden. Returns a function that stops listening.
 */
export function listenChord(
  win: Target,
  toggle: () => void,
  doc?: Target & { visibilityState?: string },
  codes: readonly string[] = DEV_CHORD,
): () => void {
  const chord = keyChord(codes);
  const down = (e: Event): void => {
    const k = e as unknown as KeyLike;
    if (k.ctrlKey || k.metaKey || k.altKey) return;
    if (chord.press(k.code)) toggle();
  };
  const up = (e: Event): void => chord.release((e as unknown as KeyLike).code);
  const clear = (): void => chord.clear();
  const hidden = (): void => {
    if (doc?.visibilityState === 'hidden') chord.clear();
  };
  // (capture: a part of the page that stops a key on its way cannot keep it from here)
  win.addEventListener('keydown', down, true);
  win.addEventListener('keyup', up, true);
  win.addEventListener('blur', clear);
  doc?.addEventListener('visibilitychange', hidden);
  return () => {
    win.removeEventListener('keydown', down, true);
    win.removeEventListener('keyup', up, true);
    win.removeEventListener('blur', clear);
    doc?.removeEventListener('visibilitychange', hidden);
  };
}

