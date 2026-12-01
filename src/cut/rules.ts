// The rules a loop is judged by, read from tune (cut group). One place, so the game and the tests
// (tests/cut-fast.test.ts, tests/cut-snap.test.ts) judge a stroke the same way.
import type { Tune } from '../config/tune';
import type { LoopRules } from './path';

/** How wide the line is drawn, metres (wider over grass that stands up). */
export function drawnWidth(tune: Pick<Tune, 'get'>): number {
  return tune.get('cut.lineWidth') * (tune.get('grass.kind') !== 'paint' ? tune.get('cut.overWidth') : 1);
}

export function loopRules(tune: Pick<Tune, 'get'>): LoopRules {
  return {
    snap: tune.get('cut.snap'),
    snapShare: tune.get('cut.snapShare'),
    snapMax: tune.get('cut.snapMax'),
    snapSize: tune.get('cut.snapSize'),
    loopRound: tune.get('cut.loopRound'),
    minArea: tune.get('cut.minArea'),
    gapTurn: tune.get('cut.gapTurn'),
    gapShare: tune.get('cut.gapShare'),
    gapMax: tune.get('cut.gapMax'),
    gapRound: tune.get('cut.gapRound'),
    gapArea: tune.get('cut.gapArea'),
    turnStep: tune.get('cut.turnStep'),
    touch: tune.get('cut.touchWidth') * drawnWidth(tune),
    touchTurn: tune.get('cut.touchTurn'),
  };
}
