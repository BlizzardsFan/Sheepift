// The game on the page (src/boot.ts runs it). runGame does three things and nothing else:
//   1. build ctx (renderer, scene, camera, time, tune, bus, press, grass)
//   2. buildScene(ctx)   -> src/scene.ts       (everything that is drawn)
//   3. installDev(ctx)   -> src/dev/index.ts   (tune panel, window.__game, URL parameters)
// New features hook in through those two calls; they should not need to edit this file.
import { NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
// (counts the models and pictures coming in from the start: the sounds wait for them)
import './render/loading';
import { tune } from './config/tune';
import type { Tune } from './config/tune';
import { installDev } from './dev/index';
import { createBus } from './game/bus';
import type { Bus } from './game/bus';
import { createFlatGrass } from './game/services';
import type { GrassService } from './game/services';
import { paperJustLaid } from './flow/title-paper';
import { installPress } from './input/press';
import { createNoLevel1 } from './level1/api';
import type { Level1 } from './level1/api';
import type { PressRouter } from './input/press';
import { createPost } from './render/post';
import { buildScene, planScene } from './scene';
import type { SceneStep } from './scene';
import { levelCome } from './game/saving';
import { exposeFrame, frameRole, inFrame, MEASURING, runHandOff, runRelease, runSettle, shell } from './onepage/api';
import { installRelease } from './onepage/release';
import { rereadLang } from './title/lang';
import { rereadQuality } from './render/quality';
import { rereadVolumes } from './audio/levels';

/** `dt` is seconds since the previous tick and can be 0 (a redraw while paused). `now` is `time.now`. */
export type TickFn = (dt: number, now: number) => void;

export interface GameTime {
  /** Game seconds so far. Only the loop and `step` move it; it stands still while paused. */
  readonly now: number;
  /** Frames drawn so far. */
  readonly frame: number;
  readonly paused: boolean;
  /** Stop the loop. The picture stays; resize and tune changes still redraw it (as ticks with dt 0). */
  pause(): void;
  resume(): void;
  /** Advance exactly `dt` seconds (not clamped) and draw one frame, right now. Meant for use while paused. */
  step(dt: number): void;
  /** Run `cb` on every tick, before the draw. Returns an unsubscribe function. */
  onTick(cb: TickFn): () => void;
}

export interface Ctx {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  time: GameTime;
  tune: Tune;
  /** Typed game events (src/game/bus.ts). */
  bus: Bus;
  /** Which system takes a press on the canvas (src/input/press.ts). */
  press: PressRouter;
  /** Grass level on the ground. A default until the ground system replaces it. */
  grass: GrassService;
  /** The first level's rules (src/level1/api.ts): nothing behind them without ?dev=level1. */
  level1: Level1;
}

function createTime(draw: () => void, setLoop: (cb: ((ms: number) => void) | null) => void) {
  const ticks = new Set<TickFn>();
  let now = 0;
  let frame = 0;
  let paused = false;
  let started = false;
  let last = -1;
  let redraw = 0;

  /** One-page frames only (runFramed): each callback of the next tick timed, once. */
  let probe: ((cb: TickFn, ms: number) => void) | null = null;
  const advance = (dt: number): void => {
    now += dt;
    frame += 1;
    if (probe) {
      const p = probe;
      probe = null;
      for (const cb of [...ticks]) {
        const t0 = performance.now();
        cb(dt, now);
        p(cb, performance.now() - t0);
      }
    } else for (const cb of [...ticks]) cb(dt, now);
    draw();
  };
  const loop = (ms: number): void => {
    // Own dt instead of THREE.Clock, capped at 0.05 s so a stall never turns into one huge step.
    const dt = last < 0 ? 0 : Math.max(0, Math.min(0.05, (ms - last) / 1000));
    last = ms;
    advance(dt);
  };
  const run = (): void => {
    last = -1;
    setLoop(loop);
  };

  const time: GameTime = {
    get now() {
      return now;
    },
    get frame() {
      return frame;
    },
    get paused() {
      return paused;
    },
    pause() {
      if (paused) return;
      paused = true;
      setLoop(null);
    },
    resume() {
      if (!paused) return;
      paused = false;
      if (started) run();
    },
    step(dt) {
      advance(Number.isFinite(dt) && dt > 0 ? dt : 0);
    },
    onTick(cb) {
      ticks.add(cb);
      return () => {
        ticks.delete(cb);
      };
    },
  };

  return {
    time,
    /** First frame. If something paused during setup, draw once and stay paused. */
    start(): void {
      started = true;
      if (paused) advance(0);
      else run();
    },
    /** The callbacks given so far (one-page frames: which step gave which, runFramed). */
    ticks: ticks as ReadonlySet<TickFn>,
    /** Time each callback of the next tick, once (one-page frames: runFramed). */
    probeNextTick(fn: (cb: TickFn, ms: number) => void): void {
      probe = fn;
    },
    /** Something visible changed outside the loop: while paused, redraw once on the next animation frame. */
    invalidate(): void {
      if (!started || !paused || redraw) return;
      redraw = requestAnimationFrame(() => {
        redraw = 0;
        if (paused) advance(0);
      });
    },
  };
}

/**
 * Build the game on this page and start it (src/boot.ts calls it once, as soon as the page may be
 * held up for that). Come to from the ending with its fade to the paper under way
 * (src/flow/title-paper.ts lays the paper over the kept frame as this code comes in), the browser
 * is let draw that once first, so that it goes on fading it while the game is built.
 */
export function runGame(): void {
  // (one of the shell's frames, ?variant=onepage=on: src/onepage/**)
  if (inFrame()) return runFramed();
  if (paperJustLaid() && document.visibilityState === 'visible') requestAnimationFrame(() => setTimeout(build, 0));
  else build();
}

/** One step's time in one of the one-page frames (window.__onepageSteps): which part, how long, ms from the frame's start. */
export interface StepTime {
  part: 'ahead' | 'arrive';
  name: string;
  ms: number;
  at: number;
}

/** Ahead, between two steps: until the level being played has drawn its next frame (or a hidden page's timer comes). */
const afterAFrame = (): Promise<void> =>
  new Promise((done) => {
    let gone = false;
    const go = (): void => {
      if (gone) return;
      gone = true;
      done();
    };
    // (just after a frame: the most of the time until the next is left for this step)
    requestAnimationFrame(() => setTimeout(go, 0));
    // (a page the browser holds back draws no frames: on by its timers then)
    setTimeout(go, 100);
  });

/** On arrival the level before goes on (its flock walks on): it is let draw a frame once this has kept it this long, ms. */
const ARRIVE_SLICE = 8;

/** On arrival, between two steps: a frame for the level before once ARRIVE_SLICE ms have gone since the last (else straight on). */
function slices(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < ARRIVE_SLICE) return;
    await afterAFrame();
    since = performance.now();
  };
}

/** The steps in order, each timed, the page let go on between two (`between`). */
async function runSteps(steps: readonly SceneStep[], part: StepTime['part'], between: () => Promise<void>, log: StepTime[], named?: () => void): Promise<void> {
  for (let i = 0; i < steps.length; i++) {
    if (i > 0) await between();
    const step = steps[i];
    let t0 = performance.now();
    if (step.parts) {
      // (a step in parts: let go between two of them too)
      const parts = step.parts();
      for (let got = parts.next(); ; got = parts.next()) {
        log.push({ part, name: `${step.name}:${got.done ? 'end' : got.value}`, ms: performance.now() - t0, at: t0 });
        if (got.done) break;
        await between();
        t0 = performance.now();
      }
    } else {
      step.run();
      log.push({ part, name: step.name, ms: performance.now() - t0, at: t0 });
    }
    named?.();
  }
}

/** The two drawn frames after `start()`: the first is on the screen once the second begins. */
const twoFrames = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/**
 * In one of the shell's frames (src/onepage/api.ts): the hooks for the shell, and the game built
 * as the frame's role says.
 *   - a frame being played from its start (the first one, or one that went to another address by
 *     itself): built at once, as on a page of its own;
 *   - a frame the shell opened ahead: the steps before the level's arrival (src/scene.ts
 *     ScenePlan.cut) now, one a frame so the level being played keeps its frames, its shaders
 *     compiled and one frame drawn; the rest on arrive(), then its first frame and the loop.
 * Each step's time is kept on window.__onepageSteps.
 */
function runFramed(): void {
  const log: StepTime[] = [];
  if (MEASURING) (window as unknown as { __onepageSteps: StepTime[] }).__onepageSteps = log;
  const made = makeGame();
  const { ctx, post, start, clock } = made;
  /** Which step gave each per-frame callback (the first tick taken apart, window.__onepageTicks). */
  const giver = new Map<TickFn, string>();
  let stepNow = 'make';
  const name = (): void => {
    for (const cb of clock.ticks) if (!giver.has(cb)) giver.set(cb, stepNow);
  };
  const playedNow = frameRole() === 'live';
  const plan = planScene(ctx, playedNow ? 'at-once' : 'ahead');
  /** What the GPU holds at a point of the build (window.__onepageCounts): its programs, geometries and textures. */
  const counts: Array<{ at: string; programs: number; geometries: number; textures: number }> = [];
  if (MEASURING) (window as unknown as { __onepageCounts: typeof counts }).__onepageCounts = counts;
  const count = (at: string): void => {
    const { info } = ctx.renderer;
    counts.push({ at, programs: info.programs?.length ?? 0, geometries: info.memory.geometries, textures: info.memory.textures });
  };

  const ahead = playedNow
    ? Promise.resolve()
    : (async () => {
        name();
        await runSteps(plan.steps.slice(0, plan.cut), 'ahead', afterAFrame, log, () => ((stepNow = log[log.length - 1].name.split(':')[0]), name()));
        const t0 = performance.now();
        await post.warm();
        log.push({ part: 'ahead', name: 'compile', ms: performance.now() - t0, at: t0 });
        await afterAFrame();
        const t1 = performance.now();
        // (drawn once unseen: what it shows goes up to the GPU now, not on its first frame)
        post.render();
        log.push({ part: 'ahead', name: 'draw', ms: performance.now() - t1, at: t1 });
        count('ahead drawn');
      })();

  let arrived: Promise<void> | null = null;
  const arrive = (): Promise<void> =>
    (arrived ??= (async () => {
      if (playedNow) {
        // (as build(): everything at once)
        const t0 = performance.now();
        levelCome();
        buildScene(ctx);
        installDev(ctx);
        void post.warm();
        start();
        log.push({ part: 'arrive', name: 'all', ms: performance.now() - t0, at: t0 });
      } else {
        await ahead;
        const came = performance.now();
        // (built ahead while the level before was played: the language, quality and volumes the
        // player may have set on it since are taken now, before the rest is built)
        rereadLang();
        rereadQuality();
        rereadVolumes();
        levelCome();
        const slice = slices();
        await runSteps(plan.steps.slice(plan.cut), 'arrive', slice, log, () => ((stepNow = log[log.length - 1].name.split(':')[0]), name()));
        await slice();
        let t0 = performance.now();
        installDev(ctx);
        log.push({ part: 'arrive', name: 'dev', ms: performance.now() - t0, at: t0 });
        stepNow = 'dev';
        name();
        count('arrive built');
        t0 = performance.now();
        // (what the arrival added: compiled side by side before its first frame needs it)
        await post.warm();
        log.push({ part: 'arrive', name: 'compile', ms: performance.now() - t0, at: t0 });
        count('arrive compiled');
        await slice();
        // (drawn once more unseen, as it is now, no tick run: what the arrival added goes up to the GPU here, not on its first frame)
        t0 = performance.now();
        post.render();
        log.push({ part: 'arrive', name: 'pre-draw', ms: performance.now() - t0, at: t0 });
        count('arrive drawn');
        await afterAFrame();
        // (the level before as it is now: its flock as it has walked on meanwhile, src/onepage/api.ts)
        t0 = performance.now();
        runSettle();
        log.push({ part: 'arrive', name: 'settle', ms: performance.now() - t0, at: t0 });
        // (the first frame taken apart: the wait for it, its ticks, its draw, and on to the next)
        let before = 0;
        let ticked = 0;
        let drawn = 0;
        requestAnimationFrame(() => void (before = performance.now()));
        const offTick = ctx.time.onTick(() => {
          offTick();
          ticked = performance.now();
        });
        const firstTick = new Map<string, number>();
        clock.probeNextTick((cb, ms) => {
          const by = giver.get(cb) ?? 'later';
          firstTick.set(by, (firstTick.get(by) ?? 0) + ms);
        });
        if (MEASURING) (window as unknown as { __onepageTicks: typeof firstTick }).__onepageTicks = firstTick;
        t0 = performance.now();
        start();
        log.push({ part: 'arrive', name: 'start', ms: performance.now() - t0, at: t0 });
        requestAnimationFrame(() => void (drawn = performance.now()));
        installRelease(ctx);
        await twoFrames();
        const shown = performance.now();
        log.push({ part: 'arrive', name: 'first-frame', ms: shown - t0, at: t0 });
        log.push({ part: 'arrive', name: 'ff-wait', ms: before - t0, at: t0 });
        log.push({ part: 'arrive', name: 'ff-ticks', ms: ticked - before, at: before });
        log.push({ part: 'arrive', name: 'ff-draw', ms: drawn - ticked, at: ticked });
        log.push({ part: 'arrive', name: 'ff-next', ms: shown - drawn, at: drawn });
        count('first frame');
        // (all of the arrival, the yields between its steps and its first frame with it)
        log.push({ part: 'arrive', name: 'total', ms: performance.now() - came, at: came });
        return;
      }
      installRelease(ctx);
      await twoFrames();
    })());
  exposeFrame({ ahead, arrive, handOff: runHandOff, release: runRelease });
  if (playedNow) {
    shell()?.sync(window.location.search);
    void arrive();
  }
}

function build(): Ctx {
  const { ctx, post, start } = makeGame();
  buildScene(ctx);
  installDev(ctx);
  // (the shaders begin compiling side by side before the first frame needs them)
  void post.warm();
  start();
  return ctx;
}

/** The renderer, its scene and camera, the clock and the rest of ctx: everything buildScene builds on. */
function makeGame(): { ctx: Ctx; post: ReturnType<typeof createPost>; start: () => void; clock: Pick<ReturnType<typeof createTime>, 'ticks' | 'probeNextTick'> } {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  // antialias is fixed when the context is created, so render.antialias only takes effect on load.
  // With post.enabled on, every frame is drawn into the composer's own (multisampled) targets and
  // reaches the canvas as one full-screen triangle that covers every pixel: multisampling the canvas
  // changes no pixel there and costs its multisampled colour and depth buffers (at 2400 x 1350 about
  // 100 MB on the GPU), so the canvas has none. With post.enabled off when the page loads it keeps
  // them; switched off later (the ?tune panel), the canvas still has depth, only no multisampling.
  const renderer = new WebGLRenderer({ canvas, antialias: !tune.get('post.enabled') && tune.get('render.antialias') });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera();
  // A frame goes through the last full-screen pass (src/render/post.ts) unless post.enabled is off.
  const post = createPost(renderer, scene, camera, tune);
  const { time, start, invalidate, ticks, probeNextTick } = createTime(
    () => post.render(),
    (cb) => renderer.setAnimationLoop(cb),
  );

  // The canvas fills its parent (body), which is the window unless a dev tool (the ?tune panel)
  // reserves a strip of it with a margin.
  const view = canvas.parentElement!;
  const resize = (): void => {
    const w = view.clientWidth || window.innerWidth;
    const h = view.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, tune.get('render.dprMax')));
    renderer.setSize(w, h);
    post.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  };
  // Listen before anything else is built: the window can change size while the scene is still loading.
  window.addEventListener('resize', resize);
  resize();
  new ResizeObserver(() => {
    if (view.clientWidth !== canvas.clientWidth || view.clientHeight !== canvas.clientHeight) resize();
  }).observe(view);
  tune.onChange((path) => {
    if (path === 'render.dprMax') resize();
    else invalidate();
  });

  const ctx: Ctx = {
    renderer,
    scene,
    camera,
    time,
    tune,
    bus: createBus(),
    press: installPress(canvas),
    grass: createFlatGrass(),
    level1: createNoLevel1(),
  };
  return { ctx, post, start, clock: { ticks, probeNextTick } };
}
