// One page for all three levels (?variant=onepage=on; off by default, and then nothing here runs).
//
// The page the browser opens becomes a shell (./shell.ts): each level runs in a same-origin frame
// filling it, at the address that level's own page has now (?level=2&from=1 ...), so every part of
// the game reads its level and its switches from the address as it always did. The next level's
// frame is opened hidden while the one before is still played, and built there ahead in two parts:
//   - ahead: everything that does not depend on how the level before ended (the renderer, the
//     ground, the scenery, ...), a step at a time so the level being played keeps its frames;
//   - arrive: the rest, once the level before has handed over (its flock, its music's place,
//     the save), then its first frame; and only then it is shown over the old one.
// The old frame is then let go and taken out: what it held (its scene, its sounds, its listeners)
// goes with it, as it went with the page before.
//
// This file is only the contract between the shell, the frames and the parts of the game that hook
// in: it imports nothing of the game, so the page's first script stays as small as it was.

/** The parameter value that turns it on: ?variant=onepage=on. */
export const ONEPAGE_VARIANT = 'onepage';

/** ?variant=onepage=on / =off in `search`, or null when it names neither (pure). */
export function onepageAsked(search: string): boolean | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === ONEPAGE_VARIANT) return setting === 'on' ? true : setting === 'off' ? false : null;
    }
  }
  return null;
}

/** The sessionStorage key that turns one page off for this tab: set by ?one=0, and by the shell when a change in one page went wrong. */
export const OFF_KEY = 'onepage-off';

/** The timings and counts put out for measuring (window.__onepageSteps / Ticks / Counts, the shell's performance marks, its dataset.onepageRelease): never in the build players get. */
export const MEASURING = import.meta.env.MODE !== 'release';

/** Is one page off for this tab (sessionStorage OFF_KEY)? */
export function onepageOffHere(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(OFF_KEY) === '1';
  } catch {
    return false;
  }
}

/** Turn one page off for this tab: from here on every level is a page of its own again. */
export function turnOnepageOff(): void {
  try {
    sessionStorage.setItem(OFF_KEY, '1');
  } catch {
    // (no storage: the page goes on the way it is told by its address)
  }
}

/**
 * Do the levels change in one page here (pure but for `off`)? ?variant=onepage=on / =off says so
 * (the developer builds; the build players get has no ?variant=); otherwise the build players get
 * (`release`) does, unless ?one=0 or a change gone wrong turned it off for this tab; every other build does not.
 */
export function onepageOn(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  // (the build players get, and its test twin with the tools in: tools/release/vite-plugin.mjs;
  // VITE_ONEPAGE=off when building: those too each level a page of its own, as before)
  release: boolean = (import.meta.env.MODE === 'release' || import.meta.env.MODE === 'testkit') && import.meta.env.VITE_ONEPAGE !== 'off',
  off: () => boolean = onepageOffHere,
): boolean {
  const asked = onepageAsked(search);
  if (asked !== null) return asked;
  if (!release) return false;
  if (new URLSearchParams(search).get('one') === '0') {
    turnOnepageOff();
    return false;
  }
  return !off();
}

/** The attribute the shell gives each of its frames, and its values. */
export const FRAME_ATTR = 'data-onepage';

/**
 * Where this code runs: 'top' a page of its own (always so without ?variant=onepage=on, and the
 * shell itself); 'live' the frame being played; 'prep' a frame still being built hidden.
 */
export type FrameRole = 'top' | 'live' | 'prep';

export function frameRole(): FrameRole {
  if (typeof window === 'undefined') return 'top';
  let el: Element | null = null;
  try {
    el = window.frameElement;
  } catch {
    // (a frame of another origin's page: not one of ours)
    return 'top';
  }
  const v = el?.getAttribute(FRAME_ATTR);
  return v === 'live' || v === 'prep' ? v : 'top';
}

/** Is this code in one of the shell's frames (either role)? */
export function inFrame(): boolean {
  return frameRole() !== 'top';
}

/** What a frame shows its shell: window.__onepage, set by src/main.ts once the frame's script runs. */
export interface FrameHooks {
  /** Built ahead: everything that does not wait for the level before, its shaders compiled, one frame drawn, the loop not yet going. */
  readonly ahead: Promise<void>;
  /** The rest, now that the level before has handed over; resolves once its first frame is drawn and the loop goes. */
  arrive(): Promise<void>;
  /** The old frame, just before the next arrives: write what the next takes over (as each part writes it on pagehide now). */
  handOff(): void;
  /** The old frame, once the next is shown: stop the loop and the sounds, let the GPU's things go. It is taken out after. */
  release(): void;
}

/** What the shell shows its frames: window.__onepageShell on the top page (a frame reaches it as parent.__onepageShell). */
export interface ShellHooks {
  /** Open the next level's frame hidden at `search` and build it ahead (again for the same search: nothing). */
  prepare(search: string): void;
  /** Instead of window.location.search = search: on to that level, in its frame (opened now if prepare was not called). */
  goOn(search: string): void;
  /** A frame opened or went to `search` by itself (a reload, back to the title): the address bar follows. */
  sync(search: string): void;
  /** What the frame being played says of itself now (its onLastLook), for the next as it is about to go: undefined when it says nothing. */
  lastLook?(): unknown;
  /** How many times this page changed level in place, and how many times the page itself was loaded (this tab). */
  counts?(): { changes: number; loads: number };
}

declare global {
  interface Window {
    __onepage?: FrameHooks;
    __onepageShell?: ShellHooks;
  }
}

/** This frame's shell, or null on a page of its own. */
export function shell(): ShellHooks | null {
  if (!inFrame()) return null;
  try {
    return window.parent.__onepageShell ?? null;
  } catch {
    return null;
  }
}

/** src/main.ts: this frame's hooks, for the shell. */
export function exposeFrame(hooks: FrameHooks): void {
  window.__onepage = hooks;
  // (the shell looks at its frames again: ./shell.ts)
  try {
    window.parent.dispatchEvent(new Event(FRAME_EVENT));
  } catch {
    // (no shell to tell)
  }
}

/** Sent on the shell's window when a frame has put up its hooks. */
export const FRAME_EVENT = 'onepage:frame';

const handOffs: Array<() => void> = [];
const releases: Array<() => void> = [];

/** A part of the game that writes something for the next level on pagehide writes it here too (only called in a frame). */
export function onHandOff(fn: () => void): void {
  handOffs.push(fn);
}

/** A part of the game that lets something go on pagehide lets it go here too (only called in a frame). */
export function onRelease(fn: () => void): void {
  releases.push(fn);
}

const each = (fns: Array<() => void>): void => {
  for (const fn of fns) {
    try {
      fn();
    } catch (e) {
      console.error('[onepage]', e);
    }
  }
};

/** FrameHooks.handOff: every part's, in the order they were given. */
export function runHandOff(): void {
  each(handOffs);
}

/** FrameHooks.release: every part's, in the order they were given (once). */
export function runRelease(): void {
  each(releases.splice(0));
}

/**
 * Something one frame hands the next directly (on the shell's window), rather than writing it out
 * for the next page to read: taken once by takeHanded.
 */
export function handOver(key: string, value: unknown): void {
  try {
    const top = window.parent as Window & { __onepageHand?: Record<string, unknown> };
    (top.__onepageHand ??= {})[key] = value;
  } catch {
    // (no shell)
  }
}

/** What the frame before handed over under `key` (taken away as it is read); null when nothing. */
export function takeHanded<T>(key: string): T | null {
  try {
    const top = window.parent as Window & { __onepageHand?: Record<string, unknown> };
    const v = top.__onepageHand?.[key];
    if (top.__onepageHand) delete top.__onepageHand[key];
    return (v as T | undefined) ?? null;
  } catch {
    return null;
  }
}

/** The level before, still being played while the next is built: what it is like now, asked once just before the next goes on (only called in a frame). */
export function onLastLook(fn: () => unknown): void {
  (window as Window & { __onepageLast?: () => unknown }).__onepageLast = fn;
}

const settles: Array<(last: unknown) => void> = [];

/** The next level, about to go on: given what the level before is like now (only called in a frame). */
export function onSettle(fn: (last: unknown) => void): void {
  settles.push(fn);
}

/** src/main.ts, just before the loop starts in a frame that arrives: every part's onSettle, with the level before as it is now. */
export function runSettle(): void {
  if (!inFrame() || settles.length === 0) return;
  let last: unknown;
  try {
    last = shell()?.lastLook?.();
  } catch (e) {
    console.error('[onepage] last look', e);
    return;
  }
  if (last === undefined) return;
  for (const fn of settles.splice(0)) {
    try {
      fn(last);
    } catch (e) {
      console.error('[onepage]', e);
    }
  }
}

/** Sent on the shell's window once the next level's frame is heard (src/audio/music.ts): the old one's music may go. */
export const MUSIC_ON_EVENT = 'onepage:music-on';

const stills: Array<() => void> = [];

/** The old frame, once the next is shown over it: what stops it drawing (its sounds go on until release). Only called in a frame. */
export function onStill(fn: () => void): void {
  stills.push(fn);
  (window as Window & { __onepageStill?: () => void }).__onepageStill = () => each(stills.splice(0));
}

const holds: Array<() => number> = [];

/**
 * The old frame, once covered: how much longer (ms) something in it wants it kept before it is let
 * go (a sound still playing out). The shell waits for the longest, never more than its own limit. Only called in a frame.
 */
export function onHoldRelease(fn: () => number): void {
  holds.push(fn);
  (window as Window & { __onepageHold?: () => number }).__onepageHold = () => {
    let most = 0;
    for (const h of holds) {
      try {
        most = Math.max(most, h() || 0);
      } catch {
        // (one that cannot say holds nothing)
      }
    }
    return most;
  };
}
