// Where the first level's sheep go by themselves, put together: a grown one in full wool goes to the
// stand, two with hearts to the house (./pairs.ts) before anything else, the young ones to a cake or
// the stand as they like (./wants.ts). Plain numbers; no three.js and no DOM.
import type { SheepSim } from '../sheep/sim';
import type { Life } from './api';
import type { Station, Stations } from '../host/api';
import { createPairs } from './pairs';
import type { PairNum, Pairs } from './pairs';
import { createWants } from './wants';
import type { WantDeps, Wants } from './wants';

export interface GoingDeps {
  sim: () => SheepSim;
  life: Pick<Life, 'stageOf' | 'hasHeart' | 'isFull' | 'room'>;
  stations: Pick<Stations, 'all' | 'inside'>;
  arrive: WantDeps['arrive'];
  /** Something has this sheep (the hand, a thing on the meadow, the air). */
  busy: (id: number) => boolean;
  /** The level of the house that stands on the meadow (0: none). */
  houseLevel: () => number;
  num: (key: PairNum | Parameters<WantDeps['num']>[0]) => number;
}

export interface Going {
  readonly pairs: Pairs;
  readonly wants: Wants;
  step(dt: number): void;
  reset(): void;
}

/** A house's pace of hearts: the least and the most seconds between two (./life.ts), or null with no house. */
export function heartEvery(level: number, num: (key: `heart${'Least' | 'Most'}${1 | 2 | 3}`) => number): readonly [number, number] | null {
  const l = Math.min(3, Math.round(level));
  return l >= 1 ? [num(`heartLeast${l as 1 | 2 | 3}`), num(`heartMost${l as 1 | 2 | 3}`)] : null;
}

export function createGoing(deps: GoingDeps): Going {
  const named = (name: string): Station | undefined => deps.stations.all.find((s) => s.name === name);
  const house = (): Station | undefined => (deps.houseLevel() > 0 ? named('house') : undefined);
  const ripe = (id: number): boolean => deps.life.stageOf(id) === 'adult' && deps.life.isFull(id);
  const pairs = createPairs({
    sim: deps.sim,
    life: deps.life,
    stations: deps.stations,
    house,
    busy: deps.busy,
    // (at the stand in full wool, with a place for it: it is shorn first and does not turn round at the cushion)
    soon(id) {
      const w = wants.of(id);
      if (w?.station !== 'stand' || w.how !== 'go') return false;
      const s = deps.sim().get(id);
      const door = named('stand')?.door(id);
      return !!s && !!door && Math.hypot(door.x - s.x, door.z - s.z) < deps.num('waitFar');
    },
    num: deps.num,
  });
  const wants = createWants({
    sim: deps.sim,
    stations: () => deps.stations.all,
    arrive: deps.arrive,
    busy: deps.busy,
    must(id) {
      // (wantChance 0: none of them goes anywhere by itself)
      if (!(deps.num('wantChance') > 0)) return null;
      if (pairs.has(id)) return house() ?? null;
      if (!ripe(id)) return null;
      const stand = named('stand');
      return stand?.takes(id) ? stand : null;
    },
    may: (_id, station) => station.name !== 'house',
    room: (id, station) => (station.name === 'house' ? pairs.room(id) : station.free()),
    ready: (id, station) => station.name !== 'house' || pairs.ready(id),
    num: deps.num,
  });
  return {
    pairs,
    wants,
    step(dt) {
      pairs.step(dt);
      wants.step(dt);
    },
    reset() {
      pairs.reset();
      wants.reset();
    },
  };
}
