// The level switch, at the top left of any level's page (?dev=level1, level2 or level3):
//   - a button for each of the three levels, under a line saying so: the page is reloaded on that level, from its start,
//     with that level's own camera (the other ?dev= names and parameters stay);
//   - "camera": how far off this level's camera stands, as times the first level's (the fixed
//     camera's distance from its aim for the first level's map, in this window), with the value the
//     level frames itself at and a button back to it. It sets levelCam.<level> (src/config/tune.ts),
//     kept in this browser as the tune panel keeps values (src/dev/saved.ts), each level its own;
//   - on the second level also how far the camera draws back once the belt runs, as times the first
//     level's too (level2Belt.camBack), and a button back to that;
//   - what the camera stands at now (the second level's draw-back moves it).
// window.__game.levelCam reads the same (tests).
import type { PerspectiveCamera } from 'three';
import { inFrame } from '../onepage/api';
import type { Tune } from '../config/tune';
import type { TuneSnapshot } from '../config/tune-core';
import type { Ctx } from '../main';
import { keepFrameNow } from '../render/hold';
import { fitMap } from '../world/camera';
import type { DevParams } from './params';
import { readSaved, writeSaved } from './saved';

export const SWITCH_LEVELS = ['level1', 'level2', 'level3'] as const;
export type SwitchLevel = (typeof SWITCH_LEVELS)[number];

const NAMES: Record<SwitchLevel, string> = { level1: '第一关', level2: '第二关', level3: '第三关' };

/** The slider's reach, as times the first level's distance. */
export const RATIO_MIN = 0.6;
export const RATIO_MAX = 3.2;

/** Which level this page is, for the switch (the third wins, then the second, as the scene picks them); null: none asked for. */
export function switchLevelOf(dev: ReadonlySet<string>): SwitchLevel | null {
  if (dev.has('level3')) return 'level3';
  if (dev.has('level2')) return 'level2';
  if (dev.has('level1')) return 'level1';
  return null;
}

/** The address of the same page on another level: its ?dev= without the other levels, with this one; the rest as it was. */
export function levelSearch(search: string, level: SwitchLevel): string {
  const q = new URLSearchParams(search);
  const dev = (q.get('dev') ?? '')
    .split(',')
    .filter((m) => m !== '' && !(SWITCH_LEVELS as readonly string[]).includes(m));
  dev.push(level);
  q.set('dev', dev.join(','));
  return `?${q.toString().replace(/%2C/gi, ',')}`;
}

/** The first value a tune path had, before the saved ones and the level's own. */
function defaultOf(tune: Tune, path: string): number {
  const item = tune.all().find((i) => i.path === path);
  return typeof item?.default === 'number' ? item.default : 0;
}

export interface CamRatios {
  /** How far off this level frames itself (levelCam 1), as times the first level's. */
  own: number;
  /** As it is set now (own x levelCam). */
  set: number;
  /** The second level: where it draws back to once the belt runs (set x (1 + camBack)); null on the others. */
  belt: number | null;
  /** The first level's camera distance from its aim in this window, m (what the ratios are of). */
  first: number;
  /** The second level's draw-back as it was first given (level2Belt.camBack's default); null on the others. */
  beltOwn: number | null;
}

/** The ratios for this level, in a window of this shape and size (pure: reads tune only). */
export function camRatios(tune: Tune, level: SwitchLevel, aspect: number, viewW: number, viewH: number): CamRatios {
  const first = fitMap(tune, aspect, viewW, viewH, defaultOf(tune, 'world.width'), defaultOf(tune, 'world.depth')).fit.distance;
  let own: number;
  if (level === 'level3') {
    // (src/level3/scene/camera.ts: the small map's framing, pulled back by level3scene.pullBack)
    const small = fitMap(tune, aspect, viewW, viewH, tune.get('level3scene.fitWidth'), tune.get('level3scene.fitDepth')).fit.distance;
    own = ((1 + tune.get('level3scene.pullBack')) * small) / first;
  } else if (level === 'level2' && tune.get('levelCam.level2Own') > 0) {
    // (src/world/camera.ts levelFit: so many times the first level's)
    own = tune.get('levelCam.level2Own');
  } else {
    own = fitMap(tune, aspect, viewW, viewH, tune.get('world.width'), tune.get('world.depth')).fit.distance / first;
  }
  const set = own * tune.get(`levelCam.${level}`);
  if (level !== 'level2') return { own, set, belt: null, beltOwn: null, first };
  return {
    own,
    set,
    belt: set * (1 + tune.get('level2Belt.camBack')),
    beltOwn: set * (1 + defaultOf(tune, 'level2Belt.camBack')),
    first,
  };
}

/** How far the camera stands from where its line of sight meets the ground, m. */
export function aimDistance(camera: PerspectiveCamera): number {
  const e = camera.matrixWorld.elements;
  // (it looks down its -z axis)
  const dy = -e[9];
  const len = Math.hypot(e[8], e[9], e[10]);
  return dy < -1e-6 ? (camera.position.y * len) / -dy : NaN;
}

export interface LevelCamTools {
  level(): SwitchLevel;
  ratios(): CamRatios;
  /** What the camera stands at now, as times the first level's. */
  now(): number;
  /** As the sliders do it: this level's distance, the second level's after the belt (times the first level's). */
  setRatio(ratio: number): void;
  setBelt(ratio: number): void;
  /** As the buttons back do it. */
  reset(): void;
  resetBelt(): void;
}

const CSS = `
#level-switch{position:fixed;top:8px;left:8px;z-index:21;display:flex;flex-direction:column;gap:4px;width:236px;padding:7px;
  border:1px solid #9d9585;border-radius:6px;background:rgba(255,253,246,.9);color:#222;
  font:12px/1.25 system-ui,sans-serif;user-select:none}
#level-switch button{font:inherit;padding:3px 5px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;color:#222;cursor:pointer}
#level-switch button:hover{background:#f0ebe0}
#level-switch button.on{background:#3a2a33;border-color:#3a2a33;color:#fffdf6;cursor:default}
#level-switch .levels{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3px}
#level-switch .row{display:grid;grid-template-columns:1fr auto auto;gap:6px;align-items:center}
#level-switch input[type=range]{width:100%;margin:0}
#level-switch .num{font-variant-numeric:tabular-nums}
#level-switch .dim{color:#7a7268}
`;

/** The extra room the other panels at the top left keep above them, so the switch does not cover them. */
const BELOW = '#level1-panel,#level2-panel,#idle-panel,#mood-panel';

const fmt = (x: number | null): string => (x === null || !Number.isFinite(x) ? '–' : `${x.toFixed(2)}×`);

export function installLevelSwitch(ctx: Ctx, params: DevParams): void {
  const level = switchLevelOf(params.dev);
  if (!level) return;
  const { tune, camera, renderer } = ctx;
  const path = `levelCam.${level}` as const;

  const size = (): [number, number] => [renderer.domElement.clientWidth || 1, renderer.domElement.clientHeight || 1];
  // (the fits are worked out again only after a tune change or in a window of another size: with the
  // lens look each is a search, too much for every frame)
  let changes = 0;
  tune.onChange(() => changes++);
  let cached: { key: string; r: CamRatios } | null = null;
  const ratios = (): CamRatios => {
    const [w, h] = size();
    const key = `${changes};${camera.aspect};${w};${h}`;
    if (cached?.key !== key) cached = { key, r: camRatios(tune, level, camera.aspect, w, h) };
    return cached.r;
  };
  const now = (): number => aimDistance(camera) / ratios().first;

  /** Keep the changed values (and drop them when back at their first value), as the tune panel's Save does. */
  const keep = (key: string, group: string, name: string): void => {
    const saved: TuneSnapshot = readSaved() ?? {};
    const value = tune.get(key as typeof path);
    const row = { ...(saved[group] ?? {}) };
    if (value === defaultOf(tune, key)) delete row[name];
    else row[name] = value;
    if (Object.keys(row).length) saved[group] = row;
    else delete saved[group];
    writeSaved(saved);
  };

  const tools: LevelCamTools = {
    level: () => level,
    ratios,
    now,
    setRatio(ratio) {
      tune.set(path, ratio / ratios().own);
      keep(path, 'levelCam', level);
    },
    setBelt(ratio) {
      if (level !== 'level2') return;
      tune.set('level2Belt.camBack', ratio / ratios().set - 1);
      keep('level2Belt.camBack', 'level2Belt', 'camBack');
    },
    reset() {
      tune.reset(path);
      keep(path, 'levelCam', level);
    },
    resetBelt() {
      if (level !== 'level2') return;
      tune.reset('level2Belt.camBack');
      keep('level2Belt.camBack', 'level2Belt', 'camBack');
    },
  };
  const game = window.__game as unknown as { levelCam?: LevelCamTools } | undefined;
  if (game) game.levelCam = tools;

  // ----- the panel
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'level-switch';
  root.dataset.level = level;

  // (these open the page again on a level, from its start: not the way the game goes on, which is
  // each level's own "过关 →")
  // (in one page, ?variant=onepage=on: said at the top, so it is plain which way the levels change)
  if (inFrame()) {
    const one = document.createElement('div');
    one.dataset.onepage = '';
    let counts = '';
    try {
      const c = (window.parent as Window & { __onepageShell?: { counts?(): { changes: number; loads: number } } }).__onepageShell?.counts?.();
      if (c) counts = ` · 本页换关 ${c.changes} 次 · 整页加载 ${c.loads} 次`;
    } catch {
      // (no shell to ask)
    }
    one.textContent = `新做法：一页换关（不整页跳）${counts}`;
    one.style.cssText = 'font-weight:600;color:#2f6f3e;margin-bottom:4px';
    root.appendChild(one);
  }
  const reload = document.createElement('div');
  reload.className = 'dim';
  reload.dataset.reload = '';
  reload.textContent = '重载到某一关（换网址、从头开）';
  root.appendChild(reload);
  const levels = document.createElement('div');
  levels.className = 'levels';
  for (const l of SWITCH_LEVELS) {
    const b = document.createElement('button');
    b.textContent = NAMES[l];
    b.title = `重载到${NAMES[l]}`;
    b.dataset.level = l;
    if (l === level) b.className = 'on';
    b.addEventListener('click', () => {
      if (l === level) return;
      void keepFrameNow(ctx.time, renderer.domElement, tune.get('hold.freshMs')).then(() => {
        window.location.search = levelSearch(window.location.search, l);
      });
    });
    levels.appendChild(b);
  }
  root.appendChild(levels);

  /** One slider over a ratio, with its number and a button back to the value it was given. */
  const slider = (label: string, name: string, onSet: (r: number) => void, onReset: () => void): { input: HTMLInputElement; num: HTMLElement; own: HTMLElement } => {
    const head = document.createElement('div');
    head.className = 'row';
    const title = document.createElement('span');
    title.textContent = label;
    const num = document.createElement('span');
    num.className = 'num';
    const back = document.createElement('button');
    back.textContent = '回到定好的';
    back.dataset.back = name;
    back.addEventListener('click', onReset);
    head.append(title, num, back);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(RATIO_MIN);
    input.max = String(RATIO_MAX);
    input.step = '0.01';
    input.dataset.cam = name;
    input.addEventListener('input', () => onSet(Number(input.value)));
    const own = document.createElement('div');
    own.className = 'dim num';
    root.append(head, input, own);
    return { input, num, own };
  };

  const main = slider('镜头远近', 'level', (r) => tools.setRatio(r), () => tools.reset());
  const belt = level === 'level2' ? slider('传送带出来后退到', 'belt', (r) => tools.setBelt(r), () => tools.resetBelt()) : null;
  const live = document.createElement('div');
  live.className = 'dim num';
  root.appendChild(live);
  document.body.appendChild(root);

  // the panels that were at the top left go down below it
  const room = document.createElement('style');
  document.head.appendChild(room);
  let roomFor = -1;

  let shown = '';
  const show = (): void => {
    const r = ratios();
    const text = `${r.set};${r.own};${r.belt};${r.beltOwn}`;
    if (text !== shown) {
      shown = text;
      main.num.textContent = fmt(r.set);
      main.own.textContent = `定好的 ${fmt(r.own)}`;
      if (document.activeElement !== main.input) main.input.value = String(r.set);
      if (belt) {
        belt.num.textContent = fmt(r.belt);
        belt.own.textContent = `定好的 ${fmt(r.beltOwn)}（开始的 ×${(1 + tune.get('level2Belt.camBack')).toFixed(3)}）`;
        if (document.activeElement !== belt.input) belt.input.value = String(r.belt);
      }
    }
    live.textContent = `现在 ${fmt(now())}（倍数都是比第一关的镜头）`;
    const h = root.offsetHeight;
    if (h !== roomFor) {
      roomFor = h;
      room.textContent = `${BELOW}{top:${8 + h + 8}px !important}`;
    }
  };
  show();
  ctx.time.onTick(show);
}
