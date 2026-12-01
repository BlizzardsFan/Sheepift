// The menu (settings): opened from the title's "settings" button, and on the levels from the
// ticket at the top right or Esc. Who draws it registers here; until then opening it does nothing.
let opener: (() => void) | null = null;

/** The menu's own install says how it is opened. */
export function setMenuOpener(fn: (() => void) | null): void {
  opener = fn;
}

export function openMenu(): void {
  opener?.();
}
