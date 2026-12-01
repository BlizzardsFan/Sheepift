// ?dev=level1: a small panel at the top left for the first level's things (src/stations/**): which
// level of each stands (0 = none), one more sheep of each stage, every fleece full, a heart for
// every grown sheep, all together on the stand or each by itself, everything at a quarter of its speed, and putting the
// things somewhere else by hand (../dev/place.ts).
import type { Stage } from './api';
import type { Level1Tools } from './index';
import type { MarketTools } from '../market/index';
import type { Ctx } from '../main';
import type { StationsApi, ThingName } from '../stations/index';
import type { PlaceTools } from '../dev/place';
import { installPlace } from '../dev/place';

const CSS = `
#level1-panel{position:fixed;top:8px;left:8px;z-index:19;display:flex;flex-direction:column;gap:4px;width:188px;padding:7px;
  border:1px solid #9d9585;border-radius:6px;background:rgba(255,253,246,.9);color:#222;
  font:12px/1.2 system-ui,sans-serif;user-select:none}
#level1-panel button{font:inherit;padding:3px 5px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;color:#222;cursor:pointer}
#level1-panel button:hover{background:#f0ebe0}
#level1-panel button.on{background:#3a2a33;border-color:#3a2a33;color:#fffdf6}
#level1-panel .row{display:grid;grid-template-columns:52px repeat(4,1fr);gap:3px;align-items:center}
#level1-panel .two{display:grid;grid-template-columns:1fr 1fr;gap:3px}
#level1-panel .three{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3px}
#level1-panel.shut>:not(:first-child){display:none}
`;

const THINGS: readonly [ThingName, string][] = [
  ['house', '爱心小屋'],
  ['cake', '生日蛋糕'],
  ['stand', '理发台'],
];

const STAGES: readonly [Stage, string][] = [
  ['lamb', '+ 小羊'],
  ['teen', '+ 中羊'],
  ['adult', '+ 大羊'],
];

export function installLevel1Panel(ctx: Ctx): void {
  const game = window.__game;
  const tune = game.tune;
  const stations = (): StationsApi | undefined => (game as unknown as { stations?: StationsApi }).stations;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'level1-panel';
  document.body.appendChild(root);

  const button = (label: string, name: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.level1 = name;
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

  const placing = button('摆放', 'place', () => place.toggle());
  row('two', button('第一关 ▾', 'fold', () => root.classList.toggle('shut')), placing);
  const levels: [ThingName, number, HTMLButtonElement][] = [];
  for (const [thing, label] of THINGS) {
    const name = document.createElement('span');
    name.textContent = label;
    const set = [0, 1, 2, 3].map((n) => {
      const b = button(String(n), `${thing}-${n}`, () => void tune.set(`stations.${thing}Level` as 'stations.standLevel', n));
      levels.push([thing, n, b]);
      return b;
    });
    row('row', name, ...set);
  }
  const grass = document.createElement('span');
  grass.textContent = '草';
  row('row', grass, ...[1, 2, 3].map((n) => button(String(n), `grass-${n}`, () => (game.state().grass as { meadow(n: number): void }).meadow(n))));
  const flowers = document.createElement('span');
  flowers.textContent = '花';
  const MIXES: readonly ['even' | 'small' | 'drifts' | 'small-drifts', string][] = [
    ['even', '匀'],
    ['small', '小'],
    ['drifts', '疏密'],
    ['small-drifts', '密小'],
  ];
  const mixes = MIXES.map(([mix, label]) => [mix, button(label, `flowers-${mix}`, () => tune.set('flowers.mix', mix))] as const);
  row('row', flowers, ...mixes.map(([, b]) => b));
  row('three', ...STAGES.map(([stage, label]) => button(label, `add-${stage}`, () => void stations()?.add(stage))));
  row(
    'two',
    button('全部毛满', 'full', () => stations()?.full()),
    button('给爱心', 'hearts', () => stations()?.hearts()),
  );
  // The end of the level as the player comes to it: everything else is had, the meadow is full of
  // sheep and eaten bald in places, the cloth is up and there is the wool for it.
  const END: readonly [Stage, number][] = [
    ['adult', 8],
    ['teen', 4],
    ['lamb', 3],
  ];
  row(
    'two',
    // (as the second level's: every card but the "?" had, the flock and the wool for the "?"; the "?" is left to click)
    button('快速通关', 'cloth', () => {
      const g = game as unknown as { market?: MarketTools; level1?: Level1Tools };
      g.market?.rush();
      const flock = (game.state().sheep as { stage?: Stage }[]).map((s) => s.stage ?? 'adult');
      for (const [stage, n] of END)
        for (let k = flock.filter((s) => s === stage).length; k < n; k++) {
          try {
            g.level1?.setStage(game.addSheep(), stage);
          } catch {
            stations()?.add(stage);
          }
        }
    }),
    // (as 快速通关, then the "?" pressed once it is up: on to the second level the way the game goes on)
    button('过关 →', 'pass', () => {
      (game as unknown as { market?: MarketTools }).market?.pass();
    }),
  );
  const together = button('坐满一起开', 'together', () => void tune.set('stations.standFull', !tune.get('stations.standFull')));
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
  row('two', together, slower);
  const place = installPlace(ctx, root, () => show());
  (game as unknown as { place: PlaceTools }).place = place;

  function show(): void {
    for (const [thing, n, b] of levels) b.classList.toggle('on', Math.round(tune.get(`stations.${thing}Level` as 'stations.standLevel')) === n);
    together.classList.toggle('on', tune.get('stations.standFull'));
    slower.classList.toggle('on', slow !== null);
    placing.classList.toggle('on', place.on);
    for (const [mix, b] of mixes) b.classList.toggle('on', tune.get('flowers.mix') === mix);
  }
  tune.onChange((path) => {
    if (path.startsWith('stations.')) show();
  });
  show();
}
