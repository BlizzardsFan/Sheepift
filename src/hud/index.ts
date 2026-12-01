import type { Ctx } from '../main';
import type { WoolBank } from '../wool/bank';
import { buildWool } from '../wool/index';
import type { WoolGoal } from '../wool/index';
import { buildCounter } from './counter';

/**
 * The wool counter and the puffs that fly into it. The puffs move first each frame and the
 * counter after them, so the number changes in the very frame a puff lands.
 */
export function buildWoolCounter(ctx: Ctx): WoolBank & WoolGoal {
  const counter = buildCounter(ctx);
  const bank = buildWool(ctx, counter);
  counter.start();
  return Object.assign(bank, { target: counter.target });
}
