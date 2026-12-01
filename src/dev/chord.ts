// The developer tools start hidden: C, V and U held down together show them, and the same again
// hides them. Only this page remembers it: a reload starts hidden again.
//
// "The developer tools" are every panel the ?dev= / ?tune / ` tools put on the page (DEV_PANEL_IDS),
// hidden by one class on <html>, whenever they were made. On a page with none of them (the game as
// it is played, no ?dev=) the chord brings up a small panel of its own, made the first time it is
// asked for: a button for each level, one for the ending and one for the tune panel.
//
// The chord: C, V and U down at the same time, in any order, count once; it counts again only once
// one of them has come up and gone down again (holding all three, or a key's auto-repeat, never
// toggles twice). Keys are read by event.code (their place on the keyboard), so caps lock, shift and
// an input method change nothing. A key pressed with Ctrl / Cmd / Alt does not count (macOS sends no
// key-up for a letter let go while Cmd is down, so it would stay held). The window losing focus or
// the page being hidden forgets every held key. Nothing is stopped or prevented: the game still gets
// every key (none of C, V, U is one of its keys; Space, Enter, Esc are untouched).
//
// Automated tests: under a browser driven by a test (navigator.webdriver, e.g. Playwright) the
// tools are shown from the start, as they were before; ?devui=0 starts them hidden there too (and
// ?devui=1 shown anywhere).

import { DEV_CHORD, keyChord, listenChord } from './key-chord';
import type { KeyChord } from './key-chord';
import { fillQuickRow, quickRowCss } from '../flow/quick';

export { DEV_CHORD, keyChord, listenChord };
export type { KeyChord };

/** The class on <html> while the developer tools are hidden. */
export const HIDDEN_CLASS = 'devui-hidden';

/** The panels the developer tools put on the page (their element ids). */
export const DEV_PANEL_IDS: readonly string[] = [
  'tune-panel',
  'tune-badge',
  'level-switch',
  'level3-tools',
  'level1-panel',
  'level2-panel',
  'level3-panel',
  'level1-log',
  'level3-acts',
  'place2-notes',
  'idle-panel',
  'mood-panel',
  'factory-panel',
  'music-panel',
  'dev-jump',
];

/** Whether the tools start shown: ?devui=1 / 0 first, then shown only under a test's browser. */
export function startsShown(search: string, webdriver: boolean): boolean {
  const q = new URLSearchParams(search);
  if (q.has('devui')) {
    const v = (q.get('devui') ?? '').trim().toLowerCase();
    return v === '' || v === '1' || v === 'true' || v === 'yes' || v === 'on' || v === 'show';
  }
  return webdriver;
}

/** The address of the same page with ?dev= set to this one name (the other parameters stay). */
export function jumpSearch(search: string, dev: string): string {
  const q = new URLSearchParams(search);
  q.delete('dev');
  q.delete('level');
  q.set('dev', dev);
  return `?${q.toString()}`;
}

const CSS = `
html.${HIDDEN_CLASS} :is(${DEV_PANEL_IDS.map((id) => `#${id}`).join(',')}){display:none!important}
#dev-jump{position:fixed;top:8px;left:8px;z-index:21;display:flex;gap:4px;padding:6px;
  background:rgba(250,247,240,.96);border:1px solid #b9b2a3;border-radius:4px;box-shadow:0 1px 6px rgba(0,0,0,.12);
  font:12px/1.35 system-ui,-apple-system,sans-serif}
#dev-jump button{font:inherit;padding:2px 8px;border:1px solid #9d9585;border-radius:3px;background:#fff;color:#222;cursor:pointer}
#dev-jump button:hover{background:#f0ebe0}
${quickRowCss('dev-jump')}
`;

const JUMPS: readonly [label: string, dev: string][] = [
  ['Level 1', 'level1'],
  ['Level 2', 'level2'],
  ['Level 3', 'level3'],
  ['Ending', 'ending'],
];

export interface DevLayer {
  isShown(): boolean;
  toggle(): void;
}

export interface DevLayerOptions {
  /** Opens / closes the tune panel (the Tune button). */
  toggleTune?: () => void;
}

/** Hide the developer tools until the chord; the chord shows / hides them. Call once per page. */
export function installDevLayer(opts: DevLayerOptions = {}): DevLayer {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const html = document.documentElement;
  if (!startsShown(location.search, navigator.webdriver === true)) html.classList.add(HIDDEN_CLASS);

  // (a page with none of the level tools: the small panel, made the first time the tools are shown)
  // (this level's shortcuts under the jumps, src/flow/quick.ts: made again each time the panel is shown)
  const quick = document.createElement('div');
  const jumpPanel = (): void => {
    if (document.getElementById('level-switch')) return;
    if (document.getElementById('dev-jump')) {
      fillQuickRow(quick);
      return;
    }
    const root = document.createElement('div');
    root.id = 'dev-jump';
    for (const [label, dev] of JUMPS) {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.jump = dev;
      b.addEventListener('click', () => location.assign(jumpSearch(location.search, dev)));
      root.appendChild(b);
    }
    if (opts.toggleTune) {
      const b = document.createElement('button');
      b.textContent = 'Tune';
      b.dataset.jump = 'tune';
      b.addEventListener('click', () => opts.toggleTune?.());
      root.appendChild(b);
    }
    root.appendChild(quick);
    fillQuickRow(quick);
    document.body.appendChild(root);
  };

  const layer: DevLayer = {
    isShown: () => !html.classList.contains(HIDDEN_CLASS),
    toggle() {
      html.classList.toggle(HIDDEN_CLASS);
      if (layer.isShown()) jumpPanel();
      // (the tune panel's strip on the right: the page gives it room only while it can be seen)
      window.dispatchEvent(new Event('devui'));
    },
  };
  listenChord(window, () => layer.toggle(), document);
  return layer;
}
