// The pointer over the game is a pair of paper scissors. What it looks like, and how it gives
// way to the hand over a sheep, is in src/hud/pointer.ts; cutting only says what the scissors
// are doing.
import { installPointer } from '../hud/pointer';

export interface CutCursor {
  /** 'open' and 'shut': the scissors; 'hold': a piece is in hand. */
  set(state: 'open' | 'shut' | 'hold'): void;
}

export function installCursor(canvas: HTMLCanvasElement): CutCursor {
  const pointer = installPointer(canvas);
  return {
    set(state) {
      pointer.tool(state);
    },
  };
}
