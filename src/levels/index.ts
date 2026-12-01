// What each level puts on the page: its own systems (buildScene calls install after the shared
// ones, src/scene.ts) and its developer tools (installDev calls panel, src/dev/index.ts). What is
// different on each level besides is plain data in ./rules.ts.
import { installBurst } from '../burst/index';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { installLevel1 } from '../level1/index';
import { installLevel1Log } from '../level1/log';
import { installLevel1Panel } from '../level1/panel';
import { installLevel2 } from '../level2/index';
import { installLevel2Panel } from '../level2/panel';
import { installLevel2Shop } from '../level2/shop';
import { installLevel3 } from '../level3/index';
import type { Ctx } from '../main';
import { installStations } from '../stations/index';
import { installArrive } from '../trans1/arrive';
import type { WoolBank } from '../wool/bank';
import type { WoolGoal } from '../wool/index';
import { rulesHere } from './rules';
import type { LevelId, LevelRules } from './rules';

export type { LevelId, LevelRules } from './rules';

/** What buildScene hands a level. */
export interface LevelDeps {
  sheep: SheepHandle;
  grab: GrabHandle;
  wool: WoolBank & WoolGoal;
}

export interface LevelParts {
  /** Its own systems, once, after the shared ones and before the first frame. */
  install?(ctx: Ctx, deps: LevelDeps): void;
  /** Its developer tools, once, after window.__game is there. */
  panel?(ctx: Ctx): void;
}

export interface LevelSpec extends LevelRules, LevelParts {}

export const PARTS: Readonly<Record<LevelId, LevelParts>> = {
  older: {},
  level1: {
    install(ctx, deps) {
      // the sheep's lives and the host (ctx.level1), the things on the meadow, the cloth's burst at the end
      installLevel1(ctx, deps);
      installStations(ctx, deps);
      installBurst(ctx, deps);
    },
    panel(ctx) {
      installLevel1Log();
      installLevel1Panel(ctx);
    },
  },
  level2: {
    install(ctx, deps) {
      // the pen, gates, machines and troughs; then its shop, which sets their levels to the start
      installLevel2(ctx, deps);
      installLevel2Shop(ctx, deps.wool, deps.sheep);
      // (come from the first level with its flock: that flock, and the change played here)
      installArrive(ctx, deps);
    },
    panel: (ctx) => installLevel2Panel(ctx),
  },
  level3: {
    // the line, its floor, machines, sheep and shop (its panel for trying it out comes with it)
    install: (ctx, deps) => installLevel3(ctx, deps),
  },
};

/** This page's level: its rules and its parts. */
export function levelHere(): LevelSpec {
  const rules = rulesHere();
  return { ...rules, ...PARTS[rules.id] };
}
