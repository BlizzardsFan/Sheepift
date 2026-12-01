// The third level on the page (only with ?dev=level3): the line in the factory (./rules.ts), its
// read only state (./api.ts), and what tests and the panel may do (window.__game.level3).
import { keepLevel3 } from './keep';
import type { Ctx } from '../main';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { rulesHere } from '../levels/rules';
import { provideLevel3State } from './api';
import type { Level3State, UpgradeName } from './api';
import { buildLevel3Blocks } from './blocks';
import { LAYOUT } from './layout';
import { installLevel3Acts } from './acts/page';
import { installLevel3Machines } from './machines/index';
import { installLevel3Panel } from './panel';
import { levelByDevName } from '../flow/page';
import { installLevel3Hud } from './hud/index';
import { createLine, numbersFromTune, warmUp } from './rules';
import { level3SceneParts } from './scene/index';
import { stateOnce } from './state-once';
import { installLevel3Sheep } from './sheep/index';
import { installEnding, startEnding } from '../ending/index';
import { ASK, createLevel3Ask } from './ask';
import { endingDone } from './ask-end';
import { lineStopped } from '../ending/hold';
import { soundLine } from '../audio/stage';
import { offerQuick } from '../flow/quick';

/** On window.__game.level3 (tests, the panel). */
export interface Level3Tools {
  state(): Level3State;
  /** Pay for the next level of an upgrade; false without the money or at the top. */
  buy(name: UpgradeName): boolean;
  /** Run the line on by so many seconds at once (in small steps; the picture follows on the next frame). */
  step(seconds: number): void;
  /** Put an upgrade at a level without paying. */
  set(name: UpgradeName, level: number): void;
  /** Set how much wool and how many cans the player has. */
  setBank(wool: number, cans: number): void;
  /** Put up to so many more wool blocks or cans in their store (never past its room). */
  fill(kind: 'wool' | 'cans', n: number): void;
  /** Every upgrade at its top and the wool and cans for the "?", then the "?" pressed as a player would once it is up: the end begins as in the game. */
  pass(): void;
}

/** The line is run in steps no longer than this, seconds (also when it is run on at once). */
const MOST_STEP = 0.05;

export function installLevel3(ctx: Ctx, deps?: { sheep: SheepHandle; grab?: GrabHandle }): void {
  const parts = level3Parts(ctx, deps);
  while (!parts.next().done);
}

/**
 * installLevel3 in parts: run to the end at once it is installLevel3; a page built ahead while the
 * level before is still played (?variant=onepage=on, src/scene.ts) lets that level draw a frame
 * between two parts. The parts are only cut where one build ends and the next begins.
 */
export function* level3Parts(ctx: Ctx, deps?: { sheep: SheepHandle; grab?: GrabHandle }): Generator<string, void, void> {
  if (rulesHere().id !== 'level3') return;
  // From the third level on the line does it all: the hand takes no sheep (every sheep on this
  // page is the line's, so none can be picked up, none is ever dropped here).
  deps?.grab?.addSink({ over: () => null, cue: () => {}, take: () => {}, has: () => true });
  const { tune, bus, time } = ctx;

  // (read again when one of them changes, so the ?tune sliders work while it runs)
  let numbers = numbersFromTune(tune);
  tune.onChange((path) => {
    if (!path.startsWith('level3.')) return;
    numbers = numbersFromTune(tune);
    line.changed();
  });
  let shown = false;
  // (its state is made once until the line changes, and shared by everything that reads it)
  const line = stateOnce(
    createLine({
      layout: () => LAYOUT,
      num: () => numbers,
      emit: (type, e) => {
        if (shown) bus.emit(type, e);
      },
    }),
  );
  const run = (seconds: number): void => {
    let left = seconds;
    while (left > 1e-9) {
      const dt = Math.min(MOST_STEP, left);
      line.step(dt);
      left -= dt;
    }
  };
  // the line is already going when the page opens; what its trucks took away before is not kept
  warmUp(line, tune.get('level3.warmMore'), MOST_STEP);
  line.setBank(tune.get('level3.startWool'), tune.get('level3.startCans'));
  shown = true;
  provideLevel3State(line.state);
  // (its part of the saved game: src/level3/keep.ts)
  keepLevel3(line);
  yield 'level3-line';
  // (after the rules: the floor reads the line as it is in this frame)
  yield* level3SceneParts(ctx, deps?.sheep);
  yield 'level3-scene';
  installLevel3Machines(ctx);
  yield 'level3-machines';
  const riders = installLevel3Sheep(ctx, deps?.sheep);
  installLevel3Acts(ctx, line.state);

  // what is drawn for now (./blocks.ts), and the panel for trying it
  const blocks = buildLevel3Blocks(tune, bus, ctx.scene, LAYOUT);
  // (the panel only on ?dev=level3: not as the game itself goes on to this level)
  const panel = levelByDevName() ? installLevel3Panel({ state: line.state, buy: (name) => line.buy(name), run }) : { step() {} };

  soundLine(line.state);
  // (C + V + U's shortcuts, ../flow/quick.ts: wool and cans onto the bank as setBank puts them, and
  // "everything bought" as the panel's 过关 has it, ../dev/level3-tools.ts, with the "?" left to press)
  const bankBy = (wool: number, cans: number): void => {
    const b = line.state().bank;
    line.setBank(b.wool + wool, b.cans + cans);
  };
  const topAll = (): void => {
    for (const u of Object.values(line.state().upgrades)) line.set(u.name, u.top);
    const s = line.state();
    line.setBank(Math.max(s.bank.wool, s.ask.wool), Math.max(s.bank.cans, s.ask.cans));
  };
  offerQuick({ held: lineStopped, wool: (n) => bankBy(n, 0), cans: (n) => bankBy(0, n), buy: topAll });
  let registered = false;
  time.onTick((dt, now) => {
    // (the ending stops the line where it is: src/ending/**)
    run(lineStopped() ? 0 : dt);
    blocks.step(line.state(), now);
    panel.step();
    if (registered) return;
    registered = true;
    const g = window.__game;
    if (!g) return;
    const tools: Level3Tools = {
      state: line.state,
      buy: (name) => line.buy(name),
      step: run,
      set: (name, level) => line.set(name, level),
      setBank: (wool, cans) => line.setBank(wool, cans),
      fill: (kind, n) => line.fill(kind, n),
      pass() {
        topAll();
        hud.pressWhenUp(ASK);
      },
    };
    (g as unknown as { level3: Level3Tools }).level3 = tools;
    g._register({ state: () => ({ level3: line.state() }) });
  });
  // the last "?" (./ask.ts): every upgrade at its top, bought, the end of the game begins
  const ask = createLevel3Ask({ state: line.state, setBank: (wool, cans) => line.setBank(wool, cans), bus, begin: () => void startEnding({ onDone: endingDone() }) });
  const hud = installLevel3Hud(ctx, { state: line.state, buy: (name) => line.buy(name), ask });
  // the end of the game (the last upgrade begins it; ?dev=ending by itself)
  installEnding(ctx, { sheep: deps?.sheep, riders, line: { set: (name, level) => line.set(name, level), run } });
}
