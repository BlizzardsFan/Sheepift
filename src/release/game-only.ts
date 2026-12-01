// In the build players get (vite build --mode release), this module stands in for src/dev/index.ts
// (tools/release/vite-plugin.mjs puts it there): of what that one does, only what the game itself
// needs is left. No window.__game, tune panel, level switch or other tools; no tune values saved by
// the panel. Like src/dev/early.ts, the level's own values are set while the modules load, before
// main.ts builds the scene.
import { tune } from '../config/tune';
import { levelIn, RULES } from '../levels/rules';
import type { Ctx } from '../main';
import { createMood } from '../render/mood';
import { installJumpPanel } from './jump-panel';

// (this level's own values, e.g. the second level's map and flock, the third level's factory)
RULES[levelIn(window.location.search)].setup?.(tune);

/** main.ts calls this where it calls the developer tools' installDev. */
export function installDev(ctx: Ctx): void {
  // (the mood listens to its tune values from the start, as src/dev/index.ts has it)
  createMood(ctx.tune);
  // (C + V + U held together: a small panel to go to another part of the game, ./jump-panel.ts)
  installJumpPanel();
}
