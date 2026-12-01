// ?dev=level2: a small panel at the top left for the second level's things (src/level2/**): the
// cloning machine's level (0 = none), how many wool carts and milk bars (0 = none), rows
// of troughs, one more sheep, every fleece full, everything at a quarter of its speed, and a lot of wool (the shop's devRich) to try the shop with.
// 摆放: every thing put down by hand (./place.ts).
import { moreLevels } from './more';
import type { Ctx } from '../main';
import type { Level2Tools } from './index';
import { installLevel2Place } from './place';

const CSS = `
#level2-panel{position:fixed;top:8px;left:8px;z-index:19;display:flex;flex-direction:column;gap:4px;width:188px;padding:7px;
  border:1px solid #9d9585;border-radius:6px;background:rgba(255,253,246,.9);color:#222;
  font:12px/1.2 system-ui,sans-serif;user-select:none}
#level2-panel button{font:inherit;padding:3px 5px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;color:#222;cursor:pointer}
#level2-panel button:hover{background:#f0ebe0}
#level2-panel button.on{background:#3a2a33;border-color:#3a2a33;color:#fffdf6}
#level2-panel .row{display:grid;grid-template-columns:52px repeat(4,1fr);gap:3px;align-items:center}
#level2-panel .two{display:grid;grid-template-columns:1fr 1fr;gap:3px}
#level2-panel.shut>:not(:first-child){display:none}
`;

/** The quick way through brings the flock up to this many (to see the way out with a field of sheep). */
const QUICK_FLOCK = 24;

export function installLevel2Panel(ctx: Ctx): void {
  const game = window.__game;
  const tools = (): Level2Tools | undefined => (game as unknown as { level2?: Level2Tools }).level2;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'level2-panel';
  document.body.appendChild(root);

  const button = (label: string, name: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.level2 = name;
    b.addEventListener('click', () => {
      fn();
      b.blur();
      show();
    });
    return b;
  };
  const row = (kind: string, ...parts: HTMLElement[]): void => {
    const r = document.createElement('div');
    r.className = kind;
    r.append(...parts);
    root.appendChild(r);
  };
  const label = (text: string): HTMLSpanElement => {
    const s = document.createElement('span');
    s.textContent = text;
    return s;
  };

  const placeButton = button('摆放', 'place', () => place.toggle());
  placeButton.title = '用手摆克隆机、奶吧、食槽、吸毛车：拖着走，滚轮转方向';
  row('two', button('第二关 ▾', 'fold', () => root.classList.toggle('shut')), placeButton);
  const place = installLevel2Place(ctx, root, () => show());
  (game as unknown as { level2Place: typeof place }).level2Place = place;
  const levels: ['clone' | 'shear' | 'milk' | 'troughs', number, HTMLButtonElement][] = [];
  // (a third level of each with ?variant=l2more=on, ./more.ts)
  const upTo = moreLevels() ? [0, 1, 2, 3] : [0, 1, 2];
  const cloneButtons = upTo.map((n) => {
    const b = button(String(n), `clone-${n}`, () => void tools()?.level('clone', n));
    levels.push(['clone', n, b]);
    return b;
  });
  row('row', label('克隆机'), ...cloneButtons);
  const shearButtons = [0, 1, 2, 3].map((n) => {
    const b = button(String(n), `shear-${n}`, () => void tools()?.level('shear', n));
    levels.push(['shear', n, b]);
    return b;
  });
  row('row', label('吸毛车'), ...shearButtons);
  const milkButtons = upTo.map((n) => {
    // (the level: none, one bar or two)
    const b = button(String(n), `milk-${n}`, () => void tools()?.level('milk', n));
    levels.push(['milk', n, b]);
    return b;
  });
  row('row', label('奶吧'), ...milkButtons);
  // (as the shop sets it: one, two or three troughs)
  for (const [thing, name, ns] of [['troughs', '食槽', [1, 2, 3]]] as const) {
    const bs = ns.map((n) => {
      const b = button(String(n), `${thing}-${n}`, () => void tools()?.level(thing, n));
      levels.push([thing, n, b]);
      return b;
    });
    row('row', label(name), ...bs);
  }
  row(
    'two',
    button('+ 羊', 'add', () => void tools()?.add()),
    button('全部毛满', 'full', () => tools()?.full()),
  );
  // Slow: the page's own clock is stopped and run from here, a quarter as fast.
  let slow: { frame: number; last: number } | null = null;
  const SLOW = 0.25;
  const run = (now: number): void => {
    if (!slow) return;
    const dt = Math.min(0.05, Math.max(0, (now - slow.last) / 1000));
    slow.last = now;
    if (dt > 0) game.time.step(dt * SLOW);
    slow.frame = requestAnimationFrame(run);
  };
  const slower = button('慢放 0.25×', 'slow', () => {
    if (slow) {
      cancelAnimationFrame(slow.frame);
      slow = null;
      game.time.resume();
    } else {
      game.time.pause();
      slow = { frame: requestAnimationFrame(run), last: performance.now() };
    }
  });
  row('two', slower, document.createElement('span'));
  row(
    'two',
    button('+ 很多毛', 'rich', () => game.addWool(game.tune.get('shop.devRich'))),
    // (as the first level's 掀布: every card but the "?" had for nothing, wool enough for the "?",
    // a flock of QUICK_FLOCK at least, all their wool on; the "?" is left to click, to see the way out)
    button('快速通关', 'quick', () => {
      (game as unknown as { market?: { rush(): void } }).market?.rush();
      const t = tools();
      if (!t) return;
      for (let k = game.state().sheep.length; k < QUICK_FLOCK; k++) t.add();
      t.full();
    }),
  );
  // (as 快速通关, then the "?" pressed once it is up: on to the third level the way the game goes on)
  row(
    'two',
    button('过关 →', 'pass', () => {
      (game as unknown as { market?: { pass(): void } }).market?.pass();
      const t = tools();
      if (!t) return;
      for (let k = game.state().sheep.length; k < QUICK_FLOCK; k++) t.add();
      t.full();
    }),
    document.createElement('span'),
  );

  function show(): void {
    const t = tools();
    for (const [thing, n, b] of levels) b.classList.toggle('on', t !== undefined && t.level(thing) === n);
    slower.classList.toggle('on', slow !== null);
    placeButton.classList.toggle('on', place.on);
  }
  game.tune.onChange((path) => {
    if (path.startsWith('level2.')) show();
  });
  // (the level registers its tools on its first tick)
  requestAnimationFrame(() => show());
}
