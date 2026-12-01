// How the ending goes back to the title once "back to title" is pressed.
// ?variant=endout=paper (the default): the tickets lift off, the picture fades quietly to the bare
// paper while the sky's clouds stay where they are, and the title is written onto that paper
// (./paper-out.ts on this page, src/flow/title-paper.ts on the title's).
// ?variant=endout=wind: a bank of cloud is blown across and the title shows as it is blown off
// again (./wind.ts, src/flow/title-cloud.ts).
import type { Tune } from '../config/tune';

export type EndOut = 'paper' | 'wind';

/** What ?variant=endout=paper|wind asks for (pure); paper without it. */
export function endOutVariant(search: string): EndOut {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'endout' && (setting === 'paper' || setting === 'wind')) return setting;
    }
  }
  return 'paper';
}

/** The paper way's times, seconds after the press (tune `endout.*`). */
export interface PaperOutNumbers {
  ticketsOver: number;
  ticketTime: number;
  ticketFar: number;
  ticketUp: number;
  ticketTurn: number;
  fadeAt: number;
  fadeTime: number;
  fadeCurve: number;
  leaveAt: number;
}

export function paperOutNumbers(tune: Tune): PaperOutNumbers {
  const get = (key: keyof PaperOutNumbers): number => tune.get(`endout.${key}`);
  return { ticketsOver: get('ticketsOver'), ticketTime: get('ticketTime'), ticketFar: get('ticketFar'), ticketUp: get('ticketUp'), ticketTurn: get('ticketTurn'), fadeAt: get('fadeAt'), fadeTime: get('fadeTime'), fadeCurve: get('fadeCurve'), leaveAt: get('leaveAt') };
}

/**
 * How long after the press the title's page is opened (pure): at `leaveAt`, the fade still under
 * way (it goes on over the frame kept for that page), but never before the last ticket has gone:
 * the tickets are of this page.
 */
export function paperGoAfter(n: Pick<PaperOutNumbers, 'leaveAt' | 'ticketsOver' | 'ticketTime'>): number {
  return Math.max(0, n.leaveAt, Math.max(0, n.ticketsOver) + Math.max(0, n.ticketTime));
}

/** How far the picture has faded to the paper at share `u` of the fade's time (pure): fast at first, slower and slower into its end (`curve` 1: evenly). */
export function fadedAt(u: number, curve: number): number {
  return 1 - (1 - Math.max(0, Math.min(1, u))) ** Math.max(1, curve);
}

/** How far the picture has faded `s` s after the press (pure). */
export function paperFaded(s: number, n: Pick<PaperOutNumbers, 'fadeAt' | 'fadeTime' | 'fadeCurve'>): number {
  return fadedAt((s - n.fadeAt) / Math.max(1e-3, n.fadeTime), n.fadeCurve);
}

/**
 * The second of their drift the sky's clouds are drawn at on the paper way, at the ending's second
 * `t` (pure). Up to `allIn` (the numbers are all in) they drift as the title's do and are then
 * where the title's are at its second 0; from there they slow down, over about `ease` s, to `slow`
 * of that pace, and go on so for as long as the player waits. So whenever "back to title" is
 * pressed they are near where the title has its clouds as it opens, and still drifting.
 */
export function skyClock(t: number, allIn: number, ease: number, slow: number): number {
  const x = t - allIn;
  if (x <= 0) return x;
  const f = Math.max(0, Math.min(1, slow));
  const c = Math.max(1e-3, ease);
  return (1 - f) * c * (1 - Math.exp(-x / c)) + f * x;
}

/** How a ticket goes once the press has got to it (./tally.ts). */
export interface TicketLeave {
  /** When the ticket whose middle is `x` px across the 1600 px page begins to go, the ending's second. */
  at(x: number): number;
  /** Gone in this long, s; this far to the right and up, px of the page; turned this much, degrees. */
  time: number;
  far: number;
  up: number;
  turn: number;
}

/** The tickets lift off from the left, one after another (pure): `leftAt` is the press. */
export function ticketLeave(leftAt: number, n: PaperOutNumbers): TicketLeave {
  return { at: (x) => leftAt + Math.max(0, n.ticketsOver) * Math.max(0, Math.min(1, x / 1600)), time: Math.max(0.05, n.ticketTime), far: n.ticketFar, up: n.ticketUp, turn: n.ticketTurn };
}

/** Where a ticket is `s` s after it began to go, and how much of it shows (pure): it lifts, slowly at first, and thins out over the second half. */
export function ticketGone(s: number, leave: Pick<TicketLeave, 'time' | 'far' | 'up' | 'turn'>): { x: number; y: number; turn: number; show: number } {
  const u = Math.max(0, Math.min(1, s / leave.time));
  const go = u * u;
  return { x: leave.far * go, y: -leave.up * (0.35 * u + 0.65 * go), turn: leave.turn * go, show: 1 - Math.max(0, Math.min(1, (u - 0.35) / 0.65)) ** 1.5 };
}
