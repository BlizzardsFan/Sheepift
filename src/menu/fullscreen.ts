// Full screen for the whole page: in and out, and whether it is (the browser's own state: Esc or
// F11 out of it is heard too). A browser that will not (an iframe without leave to) does nothing.
export function fullscreenOn(): boolean {
  return typeof document !== 'undefined' && !!document.fullscreenElement;
}

/**
 * Full screen from outside: the page is in a frame (as on its itch.io page) that the page around it
 * has put full screen (its own button), so this page's own state says nothing, and Esc is the way out.
 * Told by the frame being the size of the screen; at a browser zoom where the two do not match,
 * false (the button then says "Full screen" as it always did).
 */
export function framedFullscreen(): boolean {
  if (typeof window === 'undefined' || fullscreenOn()) return false;
  let framed = false;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  return framed && Math.abs(window.innerWidth - window.screen.width) <= 1 && Math.abs(window.innerHeight - window.screen.height) <= 1;
}

export function canFullscreen(): boolean {
  return typeof document !== 'undefined' && !!document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function';
}

export function toggleFullscreen(): void {
  try {
    const p = fullscreenOn() ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    void p?.catch(() => undefined);
  } catch {
    // (refused: it stays as it is)
  }
}

export function onFullscreen(fn: (on: boolean) => void): () => void {
  const h = (): void => fn(fullscreenOn());
  document.addEventListener('fullscreenchange', h);
  return () => document.removeEventListener('fullscreenchange', h);
}

/** When framedFullscreen() may have changed: a frame hears nothing of the page around it going full screen, only that it is resized. */
export function onFramedFullscreen(fn: (on: boolean) => void): () => void {
  let was = framedFullscreen();
  const h = (): void => {
    const now = framedFullscreen();
    if (now !== was) fn((was = now));
  };
  window.addEventListener('resize', h);
  return () => window.removeEventListener('resize', h);
}
