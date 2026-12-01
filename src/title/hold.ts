// While the title is up the level underneath stands still: everything the level's systems are
// ticked with says no time is passing (dt 0, the same `now`), so no wool grows, no lamb comes and
// no clock of the level runs, though every frame is drawn. Released, its time goes on from where
// it stood: the level begins at its own second 0 when the camera has come down to it.
import type { GameTime, TickFn } from '../main';

export interface TimeHold {
  /** The clock to hand the level's systems (ctx.time while the title is there). */
  readonly time: GameTime;
  /** The page's own clock, which goes on: the title runs on it. */
  readonly real: GameTime;
  readonly held: boolean;
  /** From the next tick on the level's time passes again. */
  release(): void;
}

export function holdTime(real: GameTime): TimeHold {
  let held = true;
  let now = real.now;
  let step = 0;
  // (first of all ticks: what this tick is to the level)
  real.onTick((dt) => {
    step = held ? 0 : dt;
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
    real,
    get held() {
      return held;
    },
    release() {
      held = false;
    },
  };
}
