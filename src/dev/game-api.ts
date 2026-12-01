// window.__game: the handle tests and tools/shots.mjs use to drive the page.
//
//   __game.ready                 true once the scene is built and the first frame is drawn
//   __game.time.step(dt, n = 1)  advance n frames of dt seconds each, drawing every one
//   __game.time.pause() / resume() / now / frame / paused
//   __game.state()               { seed, time, frame, sheep }
//   __game.emit(type, payload)   send a game event on ctx.bus (src/game/bus.ts), as if a system had
//   __game.setSheepState(id, s)  hooks: the sheep fill them in with _register
//   __game.grab(id)              pick a sheep up (as a press on it would)
//   __game.dropAt(x, z)          let go of the sheep in the hand there (on another sheep = merge)
//   __game.shake(id, times)      shake it that many times (wool off, sheep:shear each time)
//   __game.addSheep()            one more sheep somewhere free; returns its id
//   __game.cutAt(points)         cut the grass inside a loop of [x, z] world points; true if a piece came off
//   __game.pasteAt(x, z)         put the piece in hand down with its middle at (x, z); true if it stuck
//   __game.strokes()             the last 30 presses on the ground: every pointer position, and what came of it
//                                (why it did not cut); the L key copies them as JSON (dev server, ?test=1)
//   __game.replayStroke(stroke)  draw one of those again (or a list of [x, z] ground points) and let go
//   __game.grassAt(x, z)         grade of the grass at a point on the ground (ctx.grass.levelAt)
//   __game.fullnessAt(x, z)      how full the grass there is (0 = grazed to stubble .. 1)
//   __game.grazeAt(x, z, r, amount)  graze a disc as a sheep would; returns the food eaten
//   __game.growFor(seconds)      let that much growing pass at once
//   __game.addWool(n)            n wool straight onto the total (as if that many puffs arrived)
//   __game.setFleece(id, fleece) set the wool on a sheep, in puffs (kept within its cap); false for an unknown id
//   __game.idle(id, name)        have a sheep do one of its idle moments now ('look', 'stretch', 'rear', 'dash', 'bound',
//                                'shake', 'nap'; 'wake' gets a sleeping one up); false when it cannot (it is in the
//                                hand, the way is not clear). The second sheep only.
//   __game.stand(id, x, z, heading)  put a sheep there, facing that way (radians), standing
//   __game.mood(amount, direction)  how far the meadow has turned, 0..100, and which way (src/render/mood.ts;
//                                the direction stays as it is when left out); returns { amount, direction }
//   __game.level1log()           what the player did in the first level so far, and when (src/market/log.ts; ?dev=level1)
//   __game.renderer / scene / camera / tune
//   __game.errors                { count, errors, warnings, items } since the page started
//   __game.params                the parsed URL parameters
//
// Hooks: a system calls __game._register({ state, setSheepState, ... }) with any subset.
// Every registered `state` hook is kept and their fields are merged in the order they came
// (the sheep add `sheep`; two hooks that both give an object under one name, such as `grass`,
// have those objects merged too, and two that both give a list of rows with an `id`, such as
// `sheep`, have the rows with the same id merged); the other hooks replace.
// A hook that nobody registered throws a clear error instead of quietly doing nothing.

import type { StrokeRecord } from '../cut/record';
import type { GameEvents } from '../game/bus';
import type { Ctx } from '../main';
import type { LogReport } from '../market/log';
import { whenLoaded } from '../render/loading';
import { createMood } from '../render/mood';
import type { ErrorLog } from './errors';
import type { DevParams } from './params';

export interface GameState {
  seed: number;
  time: number;
  frame: number;
  sheep: unknown[];
  /** Fields added by registered hooks. */
  [extra: string]: unknown;
}

/** What other tasks can plug in. `state` returns extra fields that are merged over the base state. */
export interface GameHooks {
  state?: () => Partial<GameState>;
  setSheepState?: (id: number, s: string) => void;
  grab?: (id: number) => void;
  dropAt?: (x: number, z: number) => void;
  shake?: (id: number, times: number) => number;
  addSheep?: () => number;
  cutAt?: (points: [number, number][]) => boolean;
  pasteAt?: (x: number, z: number) => boolean;
  strokes?: () => StrokeRecord[];
  replayStroke?: (stroke: StrokeRecord | readonly (readonly [number, number])[]) => StrokeRecord | null;
  grazeAt?: (x: number, z: number, r: number, amount: number) => number;
  growFor?: (seconds: number) => void;
  fullnessAt?: (x: number, z: number) => number;
  addWool?: (n: number) => void;
  setFleece?: (id: number, fleece: number) => boolean;
  idle?: (id: number, name: string) => boolean;
  stand?: (id: number, x: number, z: number, heading: number) => boolean;
  level1log?: () => LogReport;
}

/** The hooks besides `state`, in the order _register reports them. */
const HOOKS = ['setSheepState', 'grab', 'dropAt', 'shake', 'addSheep', 'cutAt', 'pasteAt', 'strokes', 'replayStroke', 'grazeAt', 'growFor', 'fullnessAt', 'addWool', 'setFleece', 'idle', 'stand', 'level1log'] as const;

export interface GameApi {
  ready: boolean;
  time: {
    readonly now: number;
    readonly frame: number;
    readonly paused: boolean;
    step(dt: number, frames?: number): void;
    pause(): void;
    resume(): void;
  };
  state(): GameState;
  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void;
  setSheepState(id: number, s: string): void;
  grab(id: number): void;
  dropAt(x: number, z: number): void;
  /** Returns the wool puffs that came off. */
  shake(id: number, times?: number): number;
  addSheep(): number;
  cutAt(points: [number, number][]): boolean;
  pasteAt(x: number, z: number): boolean;
  strokes(): StrokeRecord[];
  replayStroke(stroke: StrokeRecord | readonly (readonly [number, number])[]): StrokeRecord | null;
  grassAt(x: number, z: number): number;
  /** Returns the food eaten. */
  grazeAt(x: number, z: number, r: number, amount: number): number;
  growFor(seconds: number): void;
  fullnessAt(x: number, z: number): number;
  addWool(n: number): void;
  setFleece(id: number, fleece: number): boolean;
  idle(id: number, name: string): boolean;
  stand(id: number, x: number, z: number, heading: number): boolean;
  level1log(): LogReport;
  mood(amount: number, direction?: string): { amount: number; direction: string };
  renderer: Ctx['renderer'];
  scene: Ctx['scene'];
  camera: Ctx['camera'];
  tune: Ctx['tune'];
  errors: ErrorLog;
  params: DevParams;
  /** For other tasks, not for tests: plug in hooks. Returns the names that were registered. */
  _register(hooks: GameHooks): string[];
}

export interface GameApiDeps {
  ctx: Ctx;
  errors: ErrorLog;
  params: DevParams;
  seed: () => number;
}

function missing(name: string): Error {
  return new Error(
    `__game.${name}() is not available yet: nothing has registered it. ` +
      `The task that adds it calls __game._register({ ${name} }) (see src/dev/game-api.ts).`,
  );
}

export function createGameApi({ ctx, errors, params, seed }: GameApiDeps): GameApi {
  const hooks: GameHooks = {};
  const stateHooks: NonNullable<GameHooks['state']>[] = [];
  const { time } = ctx;

  const api: GameApi = {
    ready: false,
    time: {
      get now() {
        return time.now;
      },
      get frame() {
        return time.frame;
      },
      get paused() {
        return time.paused;
      },
      step(dt, frames = 1) {
        const n = Math.max(1, Math.floor(frames));
        for (let i = 0; i < n; i++) time.step(dt);
      },
      pause() {
        time.pause();
      },
      resume() {
        time.resume();
      },
    },
    state() {
      const base: GameState = { seed: seed(), time: time.now, frame: time.frame, sheep: [] };
      const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
      const rows = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.length > 0 && v.every((r) => plain(r) && 'id' in r);
      /** Rows of `b` merged into the rows of `a` with the same id; rows only `b` has go at the end. */
      const byId = (a: Record<string, unknown>[], b: Record<string, unknown>[]): Record<string, unknown>[] => {
        const more = new Map(b.map((r) => [r.id, r]));
        const out = a.map((r) => (more.has(r.id) ? { ...r, ...more.get(r.id) } : r));
        const seen = new Set(a.map((r) => r.id));
        return out.concat(b.filter((r) => !seen.has(r.id)));
      };
      return stateHooks.reduce<GameState>((st, fn) => {
        const next: GameState = { ...st };
        for (const [k, v] of Object.entries(fn())) {
          const was = st[k];
          next[k] = plain(v) && plain(was) ? { ...was, ...v } : rows(v) && rows(was) ? byId(was, v) : v;
        }
        return next;
      }, base);
    },
    emit(type, payload) {
      ctx.bus.emit(type, payload);
    },
    setSheepState(id, s) {
      if (!hooks.setSheepState) throw missing('setSheepState');
      hooks.setSheepState(id, s);
    },
    grab(id) {
      if (!hooks.grab) throw missing('grab');
      hooks.grab(id);
    },
    dropAt(x, z) {
      if (!hooks.dropAt) throw missing('dropAt');
      hooks.dropAt(x, z);
    },
    shake(id, times = 1) {
      if (!hooks.shake) throw missing('shake');
      return hooks.shake(id, times);
    },
    addSheep() {
      if (!hooks.addSheep) throw missing('addSheep');
      return hooks.addSheep();
    },
    cutAt(points) {
      if (!hooks.cutAt) throw missing('cutAt');
      return hooks.cutAt(points);
    },
    pasteAt(x, z) {
      if (!hooks.pasteAt) throw missing('pasteAt');
      return hooks.pasteAt(x, z);
    },
    strokes() {
      if (!hooks.strokes) throw missing('strokes');
      return hooks.strokes();
    },
    replayStroke(stroke) {
      if (!hooks.replayStroke) throw missing('replayStroke');
      return hooks.replayStroke(stroke);
    },
    grassAt: (x, z) => ctx.grass.levelAt(x, z),
    grazeAt(x, z, r, amount) {
      if (!hooks.grazeAt) throw missing('grazeAt');
      return hooks.grazeAt(x, z, r, amount);
    },
    growFor(seconds) {
      if (!hooks.growFor) throw missing('growFor');
      hooks.growFor(seconds);
    },
    fullnessAt(x, z) {
      if (!hooks.fullnessAt) throw missing('fullnessAt');
      return hooks.fullnessAt(x, z);
    },
    addWool(n) {
      if (!hooks.addWool) throw missing('addWool');
      hooks.addWool(n);
    },
    setFleece(id, fleece) {
      if (!hooks.setFleece) throw missing('setFleece');
      return hooks.setFleece(id, fleece);
    },
    idle(id, name) {
      if (!hooks.idle) throw missing('idle');
      return hooks.idle(id, name);
    },
    stand(id, x, z, heading) {
      if (!hooks.stand) throw missing('stand');
      return hooks.stand(id, x, z, heading);
    },
    level1log() {
      if (!hooks.level1log) throw missing('level1log');
      return hooks.level1log();
    },
    mood: (amount, direction) => createMood(ctx.tune).set(amount, direction),
    renderer: ctx.renderer,
    scene: ctx.scene,
    camera: ctx.camera,
    tune: ctx.tune,
    errors,
    params,
    _register(next) {
      const names: string[] = [];
      for (const name of ['state', ...HOOKS] as const) {
        const fn = next[name];
        if (typeof fn !== 'function') continue;
        if (name === 'state') stateHooks.push(fn as NonNullable<GameHooks['state']>);
        else (hooks as Record<string, unknown>)[name] = fn;
        names.push(name);
      }
      return names;
    },
  };
  return api;
}

/**
 * Marks the api ready after the first frame, once the page's models and pictures are in as well
 * (src/render/loading.ts): the first tick runs right before the first draw, and a microtask queued
 * there runs once that draw has finished.
 */
export function markReadyAfterFirstFrame(api: GameApi, ctx: Ctx): void {
  const off = ctx.time.onTick(() => {
    off();
    queueMicrotask(() => {
      void whenLoaded(READY_QUIET).then(() => {
        api.ready = true;
      });
    });
  });
}

/** Browser frames with nothing coming in before the page counts as ready. */
const READY_QUIET = 2;

declare global {
  interface Window {
    __game: GameApi;
  }
}
