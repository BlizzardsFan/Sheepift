// The camera draws back a bit at a time (?dev=factory): a first step with the factory age (the
// bigger ground and the row of buildings behind it), then one more each time something new comes
// in (each late machine, the cloning tanks), and all the way when the second line comes. Between
// two steps it stands still. Each stop is a share of stage.pullBack (how far back) and of
// stage.pullAim (how far its aim is moved); the last stop is always 1, 1 (the full pull-back).
import type { Tune } from '../config/tune';

export interface PullStop {
  /** From this stage on (the first stop: the factory age, whatever its stage). */
  at: number;
  back: number;
  aim: number;
}

/** The stops, in order, from tune stage.pull* (the last one at stage.line2At, the full pull-back). */
export function pullStops(tune: Tune): PullStop[] {
  const get = tune.get.bind(tune);
  const stops: PullStop[] = [{ at: -Infinity, back: get('stage.pull1Back'), aim: get('stage.pull1Aim') }];
  for (const k of [2, 3, 4, 5, 6, 7, 8] as const) {
    stops.push({ at: get(`stage.pull${k}At`), back: get(`stage.pull${k}Back`), aim: get(`stage.pull${k}Aim`) });
  }
  stops.push({ at: get('stage.line2At'), back: 1, aim: 1 });
  return stops;
}

/** Where the camera is to stop at this stage, once in the factory age: the last stop whose stage it has got to. */
export function pullStopAt(stage: number, stops: readonly PullStop[]): { back: number; aim: number } {
  let best = stops[0];
  for (const s of stops) if (stage >= s.at) best = s;
  return { back: best.back, aim: best.aim };
}

const ease = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10);

/** A value that glides to each new stop over `time` seconds, eased in and out, from wherever it was when the stop changed. */
export interface Glide {
  /** Go on by dt toward (back, aim); returns where it is then. */
  step(back: number, aim: number, dt: number, time: number): { back: number; aim: number };
  /** Where it would be `dt` seconds on (without going on). */
  ahead(dt: number, time: number): { back: number; aim: number };
  /** Stand at (back, aim) at once. */
  jump(back: number, aim: number): void;
}

export function createGlide(back: number, aim: number): Glide {
  let from = { back, aim };
  let to = { back, aim };
  let t = 0;
  const at = (s: number, time: number): { back: number; aim: number } => {
    const v = s / Math.max(time, 1e-6);
    // (there exactly once there: the last stop is the full pull-back to the last digit)
    if (v >= 1) return { ...to };
    const u = ease(Math.max(0, v));
    return { back: from.back + (to.back - from.back) * u, aim: from.aim + (to.aim - from.aim) * u };
  };
  return {
    step(b, a, dt, time) {
      if (b !== to.back || a !== to.aim) {
        from = at(t, time);
        to = { back: b, aim: a };
        t = 0;
      }
      t += dt;
      return at(t, time);
    },
    ahead(dt, time) {
      return at(t + dt, time);
    },
    jump(b, a) {
      from = { back: b, aim: a };
      to = { back: b, aim: a };
      t = 0;
    },
  };
}
