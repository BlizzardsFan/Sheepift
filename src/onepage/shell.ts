// The shell (./api.ts): the page the browser opened, with ?variant=onepage=on. It runs no game
// itself; each level runs in a frame over it, the next one opened hidden and built there ahead.
import { FRAME_ATTR, FRAME_EVENT, MEASURING, MUSIC_ON_EVENT, turnOnepageOff } from './api';
import { carryOver } from './carry-over';
import type { FrameHooks, ShellHooks } from './api';

/** Over everything the page itself may show (the inline script's kept frame and cloud). */
const Z_LIVE = '2147483001';
const Z_PREP = '2147483000';
/** The longest the old frame is kept (not drawing) for its music to hand over, ms. */
const MUSIC_WAIT_MS = 600;
/** The longest the old frame is kept for its sounds to play out after that, ms. */
const HOLD_MOST_MS = 4000;
/** The longest a change may take from the press to the next level shown before it is given up (ms): then the next level opens as a page of its own. */
const GO_LIMIT_MS = 20000;
/** The longest the first frame may take to put up its hooks (ms) before the page is opened again without one page. */
const FIRST_LIMIT_MS = 45000;

/** Something went wrong in one page: off for this tab, and `address` opened as a page of its own (the way the levels changed before). */
function giveUp(address: string, why: unknown): void {
  console.error('[onepage] given up:', why);
  turnOnepageOff();
  window.location.replace(address);
}

/** The frame's address for `search` (the path and hash as the shell's own). */
const addressOf = (search: string): string => `${window.location.pathname}${search}${window.location.hash}`;

const place = (f: HTMLIFrameElement, role: 'live' | 'prep'): void => {
  f.setAttribute(FRAME_ATTR, role);
  const s = f.style;
  s.position = 'fixed';
  s.left = '0';
  s.top = '0';
  s.width = '100%';
  s.height = '100%';
  s.border = '0';
  s.margin = '0';
  s.padding = '0';
  s.display = 'block';
  // (a frame being built is drawn, only not seen: hidden ones may be held back by the browser)
  s.opacity = role === 'live' ? '1' : '0';
  s.pointerEvents = role === 'live' ? 'auto' : 'none';
  s.zIndex = role === 'live' ? Z_LIVE : Z_PREP;
};

/** index.html's "loading..." line (src/title/wait.ts PAGE_LINE_ID). */
const LOADING_ID = 'title-loading';

/**
 * The shell's own "loading..." line (index.html puts it up on this page too) is handed to the first
 * frame's: once that one is up, its bar is put as far on as this one has crept (so it never goes
 * back), and this one goes. Until then this one shows through the frame, which is clear while it loads.
 */
function handLoadingOn(f: HTMLIFrameElement): void {
  const mine = document.getElementById(LOADING_ID);
  if (!mine) return;
  const mineFill = mine.querySelector<HTMLElement>('.bar i');
  const t0 = Number(mineFill?.dataset.t0);
  const since = Date.now();
  const look = (): void => {
    let theirs: HTMLElement | null = null;
    try {
      theirs = f.contentDocument?.getElementById(LOADING_ID) ?? null;
    } catch {
      theirs = null;
    }
    // (the frame shows none, a later level or a page opened with something held over it: this one just goes)
    const loaded = (() => {
      try {
        return f.contentDocument?.readyState === 'complete' || !!f.contentWindow?.__onepage;
      } catch {
        return true;
      }
    })();
    if (!theirs && !loaded && Date.now() - since < 10000) {
      requestAnimationFrame(look);
      return;
    }
    if (theirs && Number.isFinite(t0)) {
      const elapsed = performance.now() - t0;
      const fill = theirs.querySelector<HTMLElement>('.bar i');
      const anim = fill?.getAnimations?.()[0];
      if (anim) anim.currentTime = elapsed;
      if (fill && f.contentWindow) fill.dataset.t0 = String(f.contentWindow.performance.now() - elapsed);
    }
    mine.remove();
  };
  look();
}

/** This tab's loads of the page (sessionStorage), for the dev panel's count. */
const LOADS_KEY = 'onepage-loads';

export function runShell(): void {
  let loads = 1;
  try {
    loads = Number(sessionStorage.getItem(LOADS_KEY) ?? '0') + 1;
    sessionStorage.setItem(LOADS_KEY, String(loads));
  } catch {
    // (no storage: counted as the first)
  }
  let changes = 0;
  // (the game's own canvas on this page stays empty: nothing is built here)
  document.getElementById('game')?.style.setProperty('display', 'none');

  const make = (search: string, role: 'live' | 'prep'): HTMLIFrameElement => {
    const f = document.createElement('iframe');
    place(f, role);
    f.setAttribute('allow', 'autoplay; fullscreen');
    f.title = document.title;
    f.src = addressOf(search);
    document.body.appendChild(f);
    return f;
  };

  let live = make(window.location.search, 'live');
  handLoadingOn(live);
  // (the first frame never comes up: the page again, without one page)
  const first = window.setTimeout(() => giveUp(addressOf(window.location.search), 'no first frame'), FIRST_LIMIT_MS);
  /** Frames opened ahead, by their search. */
  const ahead = new Map<string, HTMLIFrameElement>();
  let going = false;

  const hooksOf = (f: HTMLIFrameElement): FrameHooks | null => {
    try {
      return f.contentWindow?.__onepage ?? null;
    } catch {
      return null;
    }
  };
  /** The frame's hooks once its script has put them up. */
  const hooksSoonRaw = (f: HTMLIFrameElement): Promise<FrameHooks> =>
    new Promise((resolve) => {
      const now = hooksOf(f);
      if (now) return resolve(now);
      const look = (): void => {
        const h = hooksOf(f);
        if (!h) return;
        window.removeEventListener(FRAME_EVENT, look);
        resolve(h);
      };
      window.addEventListener(FRAME_EVENT, look);
    });

  const hooksSoon = (f: HTMLIFrameElement): Promise<FrameHooks> => hooksSoonRaw(f);
  void hooksSoonRaw(live).then(() => window.clearTimeout(first));

  const sync = (search: string): void => {
    if (search === window.location.search) return;
    try {
      window.history.replaceState(window.history.state, '', addressOf(search));
    } catch {
      // (an address that may not change: a reload opens what the address says)
    }
  };

  const prepare = (search: string): void => {
    if (ahead.has(search) || going) return;
    ahead.set(search, make(search, 'prep'));
  };

  const goOn = (search: string): void => {
    if (going) return;
    prepare(search);
    going = true;
    const next = ahead.get(search)!;
    ahead.delete(search);
    const old = live;
    changes += 1;
    if (MEASURING) performance.mark('onepage:goOn');
    let shown = false;
    // (not shown in time, or anything on the way throws: the next level opens as a page of its own)
    const limit = window.setTimeout(() => {
      if (!shown) giveUp(addressOf(search), 'too slow');
    }, GO_LIMIT_MS);
    void (async () => {
      const hooks = await hooksSoon(next);
      await hooks.ahead;
      if (MEASURING) performance.mark('onepage:ahead');
      // (what the next takes over, written now as the old page wrote it on leaving)
      hooksOf(old)?.handOff();
      // (what the level before left over the change, the carried cloud and the paper turning: put up
      // in the next frame as index.html puts them up on a page of its own)
      try {
        if (next.contentDocument && next.contentWindow) carryOver(next.contentDocument, next.contentWindow);
      } catch (e) {
        console.error('[onepage] carry over', e);
      }
      if (MEASURING) performance.mark('onepage:arrive');
      await hooks.arrive();
      if (MEASURING) performance.mark('onepage:arrived');
      place(next, 'live');
      live = next;
      next.contentWindow?.focus();
      sync(search);
      shown = true;
      window.clearTimeout(limit);
      if (MEASURING) performance.mark('onepage:shown');
      // (the old one stops drawing at once, under the new; its music goes on until the next level's
      // own is heard, at most MUSIC_WAIT_MS, then it is let go and taken out)
      try {
        (old.contentWindow as (Window & { __onepageStill?: () => void }) | null)?.__onepageStill?.();
      } catch {
        // (gone already)
      }
      await new Promise<void>((done) => {
        const t = window.setTimeout(heard, MUSIC_WAIT_MS);
        function heard(): void {
          window.clearTimeout(t);
          window.removeEventListener(MUSIC_ON_EVENT, heard);
          done();
        }
        window.addEventListener(MUSIC_ON_EVENT, heard);
      });
      // (and anything still sounding there, a sound playing out, as long as it asks, up to HOLD_MOST_MS)
      let hold = 0;
      try {
        hold = Math.min(HOLD_MOST_MS, Math.max(0, (old.contentWindow as (Window & { __onepageHold?: () => number }) | null)?.__onepageHold?.() ?? 0));
      } catch {
        hold = 0;
      }
      if (hold > 0) await new Promise((done) => window.setTimeout(done, hold));
      hooksOf(old)?.release();
      old.remove();
      // (any other frame opened ahead is not for this level: let it go too)
      for (const f of ahead.values()) {
        hooksOf(f)?.release();
        f.remove();
      }
      ahead.clear();
      going = false;
    })().catch((e: unknown) => {
      window.clearTimeout(limit);
      // (once the next is shown, what is left is letting the old one go: not worth leaving the page for)
      if (shown) {
        console.error('[onepage] letting go', e);
        going = false;
      } else giveUp(addressOf(search), e);
    });
  };

  const lastLook = (): unknown => {
    try {
      return (live.contentWindow as (Window & { __onepageLast?: () => unknown }) | null)?.__onepageLast?.();
    } catch {
      return undefined;
    }
  };
  const counts = (): { changes: number; loads: number } => ({ changes, loads });
  const hooks: ShellHooks = { prepare, goOn, sync, lastLook, counts };
  window.__onepageShell = hooks;
}
