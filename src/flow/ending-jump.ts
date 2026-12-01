// Going straight to the ending from the panel C + V + U brings up in the build players get
// (src/release/jump-panel.ts), where ?dev=ending is taken off the address: a mark in sessionStorage,
// then the third level's page; that page reads the mark once (src/ending/index.ts) and does what
// ?dev=ending does. Without the mark nothing is different.

const KEY = 'paper-pasture.ending-jump';

/** Leave the mark for the next page. */
export function markEndingJump(): void {
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    // (no storage: the third level opens as it always does)
  }
}

/** Whether the mark was there; it is taken off either way, so a reload is the page as it always is. */
export function takeEndingJump(): boolean {
  try {
    const on = sessionStorage.getItem(KEY) === '1';
    sessionStorage.removeItem(KEY);
    return on;
  } catch {
    return false;
  }
}
