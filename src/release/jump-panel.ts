// The build players get (vite build --mode release): C, V and U held down together bring up a small
// panel at the top left, and the same again hides it (as in the last game, it is
// in the build, but nobody sees it who does not know the keys). Made the first time it is asked for;
// a reload starts without it.
//
// Its buttons open another page the way the game itself goes: Title (the address with nothing on it),
// Level 2 / Level 3 (?level=2 / 3, which src/release/player-url.ts keeps), Ending (a mark, then
// ?level=3: src/flow/ending-jump.ts). The address that changes is the topmost page's when it is of
// this same site (the one-page way: the levels run in frames under it), else this page's own.
import { markEndingJump } from '../flow/ending-jump';
import { listenChord } from '../dev/key-chord';
import { fillQuickRow, quickRowCss } from '../flow/quick';

const CSS = `
#jump-panel{position:fixed;top:8px;left:8px;z-index:30;display:flex;gap:4px;padding:6px;
  background:rgba(250,247,240,.96);border:1px solid #b9b2a3;border-radius:4px;box-shadow:0 1px 6px rgba(0,0,0,.12);
  font:12px/1.35 system-ui,-apple-system,sans-serif}
#jump-panel[hidden]{display:none}
#jump-panel button{font:inherit;padding:2px 8px;border:1px solid #9d9585;border-radius:3px;background:#fff;color:#222;cursor:pointer}
#jump-panel button:hover{background:#f0ebe0}
`;

/** The buttons: what each says, and the address's search it opens ('' = none). */
export const JUMPS: readonly { label: string; search: string; ending?: true }[] = [
  { label: 'Title', search: '' },
  { label: 'Level 2', search: '?level=2' },
  { label: 'Level 3', search: '?level=3' },
  { label: 'Ending', search: '?level=3', ending: true },
];

/**
 * The outermost page of this site around this one (its address can be read): in one page, the
 * shell (also inside itch's frame, whose page is of another site); else this page itself.
 */
function pageToMove(): Window {
  let w: Window = window;
  try {
    while (w.parent !== w && typeof w.parent.location.pathname === 'string') w = w.parent;
  } catch {
    // (a page of another site around it, as itch's: no further)
  }
  return w;
}

/** In a frame under a page of this same site (the one-page way): the shell is what goes to the address, as a page opened at it. */
export const IN_SHELL_FRAMES = true;

export function installJumpPanel(): void {
  if (!IN_SHELL_FRAMES && pageToMove() !== window) return;
  let root: HTMLElement | null = null;
  // (this level's shortcuts under the jumps, src/flow/quick.ts: made again each time the panel is shown)
  const quick = document.createElement('div');
  const make = (): HTMLElement => {
    const style = document.createElement('style');
    style.textContent = CSS + quickRowCss('jump-panel');
    document.head.appendChild(style);
    const el = document.createElement('div');
    el.id = 'jump-panel';
    for (const j of JUMPS) {
      const b = document.createElement('button');
      b.textContent = j.label;
      b.addEventListener('click', () => {
        if (j.ending) markEndingJump();
        const w = pageToMove();
        w.location.assign(`${w.location.pathname}${j.search}`);
      });
      el.appendChild(b);
    }
    el.appendChild(quick);
    document.body.appendChild(el);
    return el;
  };
  listenChord(
    window,
    () => {
      if (!root) root = make();
      else root.hidden = !root.hidden;
      if (!root.hidden) fillQuickRow(quick);
    },
    document,
  );
}
