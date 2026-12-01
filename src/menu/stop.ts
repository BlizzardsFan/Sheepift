// While the menu is open the level stands still: everything the level's systems are ticked with
// says no time is passing (dt 0, the same `now`), but every frame is still drawn, so the page stays
// alive under the menu (and the scenery, on the page's own clock, goes on). Closed, the level's
// time goes on from where it stood. As the title's hold (src/title/hold.ts), one level further out.
import type { GameTime, TickFn } from '../main';

export interface Stop {
  /** The clock to hand the level's systems. */
  readonly time: GameTime;
  readonly stopped: boolean;
  set(stopped: boolean): void;
}

export function stoppable(real: GameTime): Stop {
  let stopped = false;
  let now = real.now;
  let step = 0;
  // (first of the ticks it hands out: what this tick is to the level)
  real.onTick((dt) => {
    step = stopped ? 0 : dt;
    now += step;
  });
  const time: GameTime = {
    get now() {
      return now;
    },
    get frame() {
      return real.frame;
    },
    get paused() {
      return real.paused;
    },
    pause: () => real.pause(),
    resume: () => real.resume(),
    step: (dt) => real.step(dt),
    onTick: (cb: TickFn) => real.onTick(() => cb(step, now)),
  };
  return {
    time,
    get stopped() {
      return stopped;
    },
    set(on) {
      stopped = on;
    },
  };
}
