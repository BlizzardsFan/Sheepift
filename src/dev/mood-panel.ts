// ?dev=mood: a small panel at the top left of the page for the mood trial (src/render/mood.ts):
// a slider for how far the meadow has turned, a button for each direction, and a play button that
// runs the slider from 0 to 100 at an even pace (mood.autoSeconds), or puts it back to 0.
// Everything goes through window.__game.mood, as a test would.
import { MOOD_NAMES } from '../render/mood-directions';
import type { MoodName } from '../render/mood-directions';

/** Each direction's name on its button. */
const LABELS: Record<MoodName, string> = {
  red: '罐头红',
  redFull: '红满纸',
  pink: '肉柜粉',
  pop: '波普丝网',
  cold: '冷灰',
  dark: '变黑',
};

/** With "laid along": the first tile goes down at this amount, and at 100 this much is laid (a corner of grass is left). */
const TILES_FROM = 30;
const TILES_END = 70;

const CSS = `
#mood-panel{position:fixed;top:8px;left:8px;z-index:19;display:flex;flex-direction:column;gap:4px;width:176px;padding:6px;
  border:1px solid #9d9585;border-radius:6px;background:rgba(255,253,246,.92);color:#222;
  font:12px/1.2 system-ui,sans-serif;user-select:none}
#mood-panel button{font:inherit;padding:4px 6px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;color:#222;cursor:pointer}
#mood-panel button:hover{background:#f0ebe0}
#mood-panel button.on{background:#3a2a33;border-color:#3a2a33;color:#fffdf6}
#mood-panel input[type=range]{width:100%;margin:0}
#mood-panel .mp-row{display:grid;grid-template-columns:1fr 1fr;gap:4px}
#mood-panel .mp-head{display:flex;justify-content:space-between}
`;

export function installMoodPanel(): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'mood-panel';
  document.body.appendChild(root);
  const game = window.__game;

  // a slider from 0 to 100 with its name and its number over it
  const range = (label: string, name: string): { slider: HTMLInputElement; number: HTMLElement } => {
    const head = document.createElement('div');
    head.className = 'mp-head';
    const title = document.createElement('span');
    title.textContent = label;
    const number = document.createElement('span');
    head.append(title, number);
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '0.5';
    slider.dataset.mood = name;
    root.append(head, slider);
    return { slider, number };
  };
  const { slider, number } = range('变了多少', 'amount');

  // the play button: a run from 0 to 100, stopped by a touch on the slider or a second click
  let run: { from: number; frame: number } | null = null;
  const stop = (): void => {
    if (run) cancelAnimationFrame(run.frame);
    run = null;
  };
  const tick = (now: number): void => {
    if (!run) return;
    const amount = Math.min(100, ((now - run.from) / 1000 / game.tune.get('mood.autoSeconds')) * 100);
    game.mood(amount);
    if (amount >= 100) run = null;
    else run.frame = requestAnimationFrame(tick);
  };

  slider.addEventListener('input', () => {
    stop();
    game.mood(Number(slider.value));
  });

  const row = document.createElement('div');
  row.className = 'mp-row';
  root.appendChild(row);
  const buttons = new Map<string, HTMLButtonElement>();
  for (const name of MOOD_NAMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = LABELS[name];
    b.dataset.moodDirection = name;
    b.addEventListener('click', () => {
      game.mood(game.tune.get('mood.amount'), name);
      b.blur();
    });
    row.appendChild(b);
    buttons.set(name, b);
  }

  const play = document.createElement('button');
  play.type = 'button';
  play.dataset.mood = 'auto';
  play.addEventListener('click', () => {
    const running = run !== null;
    stop();
    if (running || game.tune.get('mood.amount') > 0) game.mood(0);
    else run = { from: performance.now(), frame: requestAnimationFrame(tick) };
    play.blur();
  });
  root.appendChild(play);

  // paving over the ground, on a slider of its own (src/world/tiles.ts)
  const tiles = range('铺了多少砖', 'tiles');
  tiles.slider.addEventListener('input', () => game.tune.set('mood.tiles', Number(tiles.slider.value)));
  // ... or laid along with the first slider: none up to TILES_FROM, then evenly up to TILES_END at 100
  let follow = false;
  const followButton = document.createElement('button');
  followButton.type = 'button';
  followButton.dataset.mood = 'follow';
  followButton.textContent = '砖跟着上面一起铺';
  const laidAt = (amount: number): number => (Math.max(0, amount - TILES_FROM) / (100 - TILES_FROM)) * TILES_END;
  followButton.addEventListener('click', () => {
    follow = !follow;
    followButton.classList.toggle('on', follow);
    if (follow) game.tune.set('mood.tiles', laidAt(game.tune.get('mood.amount')));
    followButton.blur();
  });
  root.appendChild(followButton);

  const show = (): void => {
    const amount = game.tune.get('mood.amount');
    const direction = game.tune.get('mood.direction');
    number.textContent = String(Math.round(amount));
    if (document.activeElement !== slider) slider.value = String(amount);
    const laid = game.tune.get('mood.tiles');
    tiles.number.textContent = String(Math.round(laid));
    if (document.activeElement !== tiles.slider) tiles.slider.value = String(laid);
    for (const [name, b] of buttons) b.classList.toggle('on', name === direction);
    play.textContent = run ? '停（回到 0）' : amount > 0 ? '回到 0' : `自动播（${game.tune.get('mood.autoSeconds')} 秒）`;
  };
  game.tune.onChange((path) => {
    if (follow && path === 'mood.amount') game.tune.set('mood.tiles', laidAt(game.tune.get('mood.amount')));
    if (path.startsWith('mood.')) show();
  });
  show();
}
