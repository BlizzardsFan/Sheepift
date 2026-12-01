// The menu's ticket over the first change of level (src/trans1/**), as over the other two (the
// second level's cart, the end's wind): it fades out over handover.ticketFade s the moment the change
// begins (left, it would be lost in the page change and come back at the second level's place, a
// jump), stays away while the second level's things come down, and fades back in over the same time
// once they are all down. Nothing else of the ticket changes.
import type { Tune } from '../config/tune';
import type { GameTime } from '../main';

const ticket = (): HTMLElement | null => document.querySelector<HTMLElement>('.menu-ticket');

/** 0 .. 1 eased in and out (pure). */
export function eased(u: number): number {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
}

/** The ticket's opacity `since` s into a fade over `time` s from `from` to `to` (pure). */
export function fadeAt(since: number, time: number, from: number, to: number): number {
  return from + (to - from) * eased(since / Math.max(0.05, time));
}

/**
 * Fade the ticket to `to` (0: away, 1: there) over handover.ticketFade s, from where it is now.
 * While it is not all there it takes no presses.
 */
export function fadeTicket(time: GameTime, tune: Tune, to: 0 | 1): void {
  const t = ticket();
  const from = t ? Number(t.style.opacity === '' ? 1 : t.style.opacity) : 1 - to;
  let since = 0;
  const off = time.onTick((dt) => {
    since += dt;
    const el = ticket();
    if (!el) return;
    const k = fadeAt(since, tune.get('handover.ticketFade'), from, to);
    el.style.opacity = k.toFixed(3);
    el.style.pointerEvents = k >= 0.999 ? '' : 'none';
    if (since >= tune.get('handover.ticketFade')) {
      el.style.opacity = to === 1 ? '' : '0';
      off();
    }
  });
}

/** Keep the ticket away (opacity 0, no presses) while `away()`; then fade it back in. */
export function ticketAwayWhile(time: GameTime, tune: Tune, away: () => boolean): void {
  const hide = (): void => {
    const el = ticket();
    if (!el) return;
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
  };
  hide();
  const off = time.onTick(() => {
    if (away()) {
      hide();
      return;
    }
    off();
    fadeTicket(time, tune, 1);
  });
}
