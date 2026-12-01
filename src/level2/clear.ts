// When something new comes down on the second level's map (a wool cart, a row of troughs bought) a
// sheep must not be left under it (no three.js). A sheep the new thing came down on, or one left
// in a gap too narrow to stand in, hops off to the nearest spot it
// may stand on: the sheep's own way of getting off a thing (it slides off it, down the slope of
// the map's distance) takes seconds through a thing, and in such a gap, as wide all along and the
// same on both sides, no step makes it roomier, so it never gets out at all.
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import type { SheepSim } from '../sheep/sim';
import { sceneSound } from '../audio/ui';

export interface ClearDeps {
  sim: () => SheepSim;
  stations: StationHost;
  /** How far a spot is inside the map and off the things on it now, metres (below 0: in one). */
  room: (x: number, z: number) => number;
  /** The least of that a sheep stands in (sheep.edgeHard). */
  least: () => number;
  /** May this sheep be sent off now? Default: yes. (The way from the first level lets each go as the thing on it comes down: src/trans1/arrive.ts.) */
  may?: (id: number) => boolean;
}

export interface Clear {
  station: Station;
  /** The map was put together anew: for a while, a sheep left in a thing hops off it. */
  moved(): void;
  step(dt: number): void;
}

/** Seconds after the map changes that a sheep in a thing is looked for (one that was in the air then comes down by now). */
const LOOK_FOR = 3;
/** In a thing, or with less room than a sheep stands in by this much, metres. */
const SLACK = 0.02;
/** The hop off: so high, so long. */
const HOP_HIGH = 0.5;
const HOP_TIME = 0.4;

export function createClear(deps: ClearDeps): Clear {
  let left = 0;

  const station: Station = {
    name: 'clear',
    takes: () => false,
    free: () => 0,
    door: () => null,
    over: () => null,
    cue() {},
    enter() {},
    lost() {},
  };

  /** Off whatever it is in: a small hop to the nearest spot it may stand on (the host finds it, clear of the others). */
  const hopOff = (id: number): void => {
    const s = deps.sim().get(id);
    if (!s || !deps.stations.seize(id, station)) return;
    deps.stations.letOut(id, { x: s.x, z: s.z, height: HOP_HIGH, time: HOP_TIME, heading: s.heading });
    sceneSound('l2-clear');
  };

  return {
    station,
    moved() {
      left = LOOK_FOR;
    },
    step(dt) {
      if (left <= 0) return;
      left -= dt;
      const sim = deps.sim();
      const least = deps.least();
      for (const s of sim.sheep) {
        if (s.held || deps.stations.has(s.id) || sim.pinned(s.id) || (deps.may && !deps.may(s.id))) continue;
        if (deps.room(s.x, s.z) < least - SLACK) hopOff(s.id);
      }
    },
  };
}
