// The house with the heart window (no three.js; ./house-view.ts draws it). Two grown sheep with a
// heart each hop at the door, shrink and are gone inside; the house gulps and the window lights.
// Then the lamb takes its time (tune stations.houseTime1/2/3: the bigger the house, the less): the
// heart on the house fills from its tip up as it goes on, hearts come out of its chimneys one by
// one, it breathes and rocks, more and more; full, everything stops for a moment, and the house
// springs up long with a bang: the two parents fly out to the sides, and from the chimney,
// highest, landing last, a lamb. One sheep alone waits, the house breathing round it, and after a
// while comes out again. One pair at a time.
//
// Hearts are spent at the bang: a sheep the player takes out before has its own still.
import type { Entry, HandCue, Station } from '../host/api';
import { inFrame, onMap, spotsOf } from './common';
import type { Place, StationDeps } from './common';
import type { HouseSpots } from './spots';

export type HousePhase = 'idle' | 'run' | 'burst';

export interface HouseGuest {
  id: number;
  /** It is inside (false: in the air on its way in). */
  in: boolean;
  since: number;
}

export interface HouseTimes {
  /** From the start of a run: the bang, and before it when the heart is full (from then on all is still). */
  bang: number;
  full: number;
  /** When each heart comes out of a chimney, and when the house is knocked from inside. */
  puffs: readonly number[];
  knocks: readonly number[];
  /** The bang held. */
  hold: number;
}

export interface House {
  station: Station;
  readonly level: number;
  readonly phase: HousePhase;
  readonly t: number;
  readonly clock: number;
  readonly guests: readonly HouseGuest[];
  readonly times: HouseTimes;
  /** How far the lamb under way is, 0 .. 1 (0: none is). */
  readonly fill: number;
  /** When each of these last happened (clock). */
  readonly gulpAt: number;
  readonly bangAt: number;
  readonly bangs: number;
  readonly hand: HandCue;
  readonly cueAt: number;
  set(level: number): void;
  /** One sheep in it comes out of the door on its own feet, as they always do; a lamb under way is not made. False when nobody is in it. */
  outOne(): boolean;
  spots(): HouseSpots;
  place(): Place;
  step(dt: number): void;
}

/** Where in a run (shares of it up to the full heart) the house is knocked from inside. */
const KNOCKS = [0.46, 0.7, 0.9] as const;

/** A run of `bang` seconds with a stop of `stop` at its end and `puffs` hearts out of the chimneys, closer and closer. */
export function houseTimes(bang: number, stop: number, puffs: number, hold: number): HouseTimes {
  const full = bang - Math.min(stop, 0.2 * bang);
  return {
    bang,
    full,
    puffs: Array.from({ length: puffs }, (_, k) => full * ((k + 0.5) / puffs) ** 0.72),
    knocks: KNOCKS.map((u) => u * full),
    hold,
  };
}

export function createHouse(deps: StationDeps, place: (level: number) => Place): House {
  const { tune, life, stations } = deps;
  const get = (key: 'houseWait' | 'houseTime1' | 'houseTime2' | 'houseTime3' | 'housePuffs1' | 'housePuffs2' | 'housePuffs3' | 'houseStop' | 'houseHold' | 'houseShort' | 'houseHop' | 'houseReach' | 'houseOut' | 'houseLambUp' | 'houseLambTime' | 'houseLambFar'): number => tune.get(`stations.${key}`);

  let level = 0;
  let clock = 0;
  let phase: HousePhase = 'idle';
  let t = 0;
  let runs = 0;
  let guests: HouseGuest[] = [];
  let gulpAt = -Infinity;
  let bangAt = -Infinity;
  let bangs = 0;
  let hand: HandCue = { held: null, can: false, over: false };
  let cueAt = -Infinity;
  /** Sheep that came out again by themselves: not back in at once on their own legs. */
  const rested = new Map<number, number>();
  /** The two of this run, and how many of its hearts have come out of the chimneys. */
  let pair: [number, number] | null = null;
  let puffed = 0;

  const spots = (): HouseSpots => spotsOf(tune).house[Math.max(0, level - 1)];
  const at = (): Place => place(Math.max(1, level));
  const times = (): HouseTimes => {
    const l = Math.max(1, level) as 1 | 2 | 3;
    return houseTimes(Math.max(0.5, get(`houseTime${l}`)), get('houseStop') * (runs <= 1 ? 1 : get('houseShort')), Math.round(get(`housePuffs${l}`)), get('houseHold'));
  };
  const inFront = (by: number): { x: number; z: number } => {
    const p = at();
    const d = spots().door;
    return onMap(p, d.x, d.z + by / p.scale);
  };
  const door = (): { x: number; y: number; z: number } => {
    const p = at();
    const d = spots().door;
    const m = onMap(p, d.x, d.z);
    return { x: m.x, y: d.y * p.scale, z: m.z };
  };
  const chimney = (k: number): { x: number; y: number; z: number } => {
    const p = at();
    const c = spots().chimneys[Math.min(k, spots().chimneys.length - 1)];
    const m = onMap(p, c.x, c.z);
    return { x: m.x, y: c.y * p.scale, z: m.z };
  };
  const indoors = (): HouseGuest[] => guests.filter((g) => g.in);
  /** Out of the door by itself, on its own feet. */
  const comeOut = (g: HouseGuest, side = 0): void => {
    guests = guests.filter((o) => o !== g);
    rested.set(g.id, clock);
    const d = door();
    stations.pose(g.id, { x: d.x, z: d.z, y: 0.2, size: 0.35, show: true, heading: at().turn });
    const f = inFront(get('houseOut') * 0.75);
    stations.letOut(g.id, { x: f.x + side, z: f.z, height: 0.8, time: 0.45 });
  };

  const start = (): void => {
    const [a, b] = indoors();
    phase = 'run';
    t = 0;
    runs++;
    puffed = 0;
    pair = [a.id, b.id];
    deps.beat('go', door());
  };

  /** The two out, with their lamb. */
  const burst = ([a, b]: [number, number]): void => {
    if (life.room() <= 0) {
      // (a lamb born elsewhere on the meadow took the last place: out they come, with their hearts)
      [a, b].forEach((id, i) => {
        const g = guests.find((o) => o.id === id);
        if (g) comeOut(g, (i - 0.5) * 1.4);
      });
      return;
    }
    bangAt = clock;
    bangs++;
    const p = at();
    const d = door();
    const far = get('houseOut') + spots().halfWidth * p.scale * 0.45;
    const round = 80 * (Math.PI / 180);
    for (const [id, side] of [
      [a, -1],
      [b, 1],
    ] as const) {
      guests = guests.filter((g) => g.id !== id);
      life.useHeart(id);
      rested.set(id, clock);
      const m = onMap(p, spots().door.x + (side * Math.sin(round) * far) / p.scale, spots().door.z + (0.3 * p.scale + Math.cos(round) * far) / p.scale);
      stations.pose(id, { x: d.x + side * 0.3, z: d.z + 0.2, y: d.y * 0.7, size: 0.5, show: true, heading: p.turn + side * 0.9 });
      stations.letOut(id, { x: m.x, z: m.z, height: 2, time: 0.68, heading: p.turn + side * 0.7 });
    }
    const c = chimney(0);
    const to = onMap(p, 0.15 * spots().halfWidth * 0.9, spots().door.z + get('houseLambFar') / p.scale);
    life.birth({ x: c.x, y: c.y, z: c.z, toX: to.x, toZ: to.z, height: get('houseLambUp'), time: get('houseLambTime') });
    deps.beat('pop', { ...c, n: 0 });
  };

  const station: Station = {
    name: 'house',
    takes: (id) => level > 0 && life.stageOf(id) === 'adult' && life.hasHeart(id) && life.room() > 0,
    free: () => (phase === 'idle' && life.room() > 0 ? Math.max(0, 2 - guests.length) : 0),
    door(id) {
      if (level === 0 || clock - (rested.get(id) ?? -Infinity) < 10) return null;
      const f = inFront(1.6);
      return { x: f.x, z: f.z, r: 1.1 };
    },
    over(_id, x, z, seeX, seeZ) {
      if (level === 0) return null;
      const p = at();
      const reach = get('houseReach');
      let best: number | null = null;
      for (const [px, pz] of [
        [x, z],
        [seeX, seeZ],
      ]) {
        const m = inFrame(p, px, pz);
        // (its foot, and the ground in front of the door)
        const dx = Math.max(0, Math.abs(m.x) - spots().halfWidth) * p.scale;
        const dz = Math.max(0, m.z > 0 ? m.z - spots().halfDepth - 0.35 : -m.z - spots().halfDepth) * p.scale;
        const d = Math.hypot(dx, dz);
        if (d > reach) continue;
        const w = door();
        const far = Math.hypot(px - w.x, pz - w.z);
        if (best === null || far < best) best = far;
      }
      return best;
    },
    top: () => 1.3,
    cue(next) {
      if (next.can && !hand.can) cueAt = clock;
      hand = next;
    },
    enter(id, entry: Entry) {
      const g: HouseGuest = { id, in: false, since: clock };
      guests.push(g);
      const d = door();
      const far = Math.hypot(entry.x - d.x, entry.z - d.z);
      stations.pose(id, { grab: true });
      stations.hop(id, {
        x: d.x,
        z: d.z,
        y: d.y * 0.6,
        heading: at().turn + Math.PI,
        height: entry.how === 'drop' ? 0.5 : 0.9,
        time: get('houseHop') * (entry.how === 'drop' ? 0.85 : Math.max(1, far / 2.4)),
        size: 0.4,
        then() {
          g.in = true;
          g.since = clock;
          gulpAt = clock;
          stations.pose(id, { show: false, size: 0.28, y: 0 });
          deps.beat('in', { ...d, id, n: guests.length });
        },
      });
    },
    lost(id) {
      guests = guests.filter((g) => g.id !== id);
      if (phase !== 'run' || !pair?.includes(id)) return;
      // the other waits on, as if it had only just come
      phase = 'idle';
      pair = null;
      for (const g of guests) g.since = clock;
    },
    off() {
      const f = inFront(2.6);
      return { x: f.x, z: f.z };
    },
    blocks() {
      if (level === 0) return [];
      // circles along its width, and behind it (a sheep there could not be seen)
      const p = at();
      const s = spots();
      const r = s.halfDepth * 0.95;
      const out: { x: number; z: number; r: number }[] = [];
      for (const back of [0, -1.1 - 0.3 * level]) {
        const n = Math.max(2, Math.ceil((2 * s.halfWidth) / (r * 1.3)));
        for (let i = 0; i < n; i++) {
          const m = onMap(p, ((i + 0.5) / n - 0.5) * 2 * Math.max(0, s.halfWidth - r * 0.4), back * s.halfDepth);
          out.push({ x: m.x, z: m.z, r: r * p.scale });
        }
      }
      return out;
    },
  };

  const step = (dt: number): void => {
    clock += dt;
    if (level === 0) return;
    t += dt;
    if (phase === 'idle') {
      const inside = indoors();
      if (inside.length >= 2 && guests.every((g) => g.in) && life.room() > 0) start();
      else if (inside.length > 0 && clock - Math.max(...inside.map((g) => g.since)) >= get('houseWait')) {
        // one left over, or nowhere for a lamb: out again after a while
        inside.forEach((g, i) => comeOut(g, (i - (inside.length - 1) / 2) * 1.4));
      }
    } else if (phase === 'run') {
      const T = times();
      const was = t - dt;
      for (; puffed < T.puffs.length && t >= T.puffs[puffed]; puffed++) deps.beat('blow', { ...chimney(puffed % spots().chimneys.length), n: puffed });
      for (const k of T.knocks) if (was < k && t >= k) deps.beat('tick', chimney(0));
      if (t >= T.bang) {
        phase = 'burst';
        t = 0;
        if (pair) burst(pair);
        pair = null;
      }
    } else if (t >= 0.5) phase = 'idle';
    // (a sheep inside can be pulled out by its house, until the heart is full)
    const d = door();
    const grab = phase !== 'run' || t < times().full;
    for (const g of indoors()) stations.pose(g.id, { x: d.x, z: d.z, y: 0, show: false, grab });
  };

  return {
    station,
    get level() {
      return level;
    },
    get phase() {
      return phase;
    },
    get t() {
      return t;
    },
    get clock() {
      return clock;
    },
    get guests() {
      return guests;
    },
    get times() {
      return times();
    },
    get fill() {
      return phase === 'run' ? Math.min(1, t / times().full) : 0;
    },
    get gulpAt() {
      return gulpAt;
    },
    get bangAt() {
      return bangAt;
    },
    get bangs() {
      return bangs;
    },
    get hand() {
      return hand;
    },
    get cueAt() {
      return cueAt;
    },
    set(next) {
      if (next === level) return;
      if (next === 0) {
        // whoever is inside comes out of it
        phase = 'idle';
        pair = null;
        [...guests].forEach((g, i, all) => comeOut(g, (i - (all.length - 1) / 2) * 1.4));
        level = next;
      } else if (phase === 'run') {
        // a lamb under way comes on from where it is, at the pace of the new one
        const u = t / times().bang;
        level = next;
        t = u * times().bang;
        puffed = times().puffs.filter((at) => at < t).length;
      } else level = next;
      stations.moved();
    },
    outOne() {
      const g = guests[0];
      if (!g) return false;
      phase = 'idle';
      pair = null;
      comeOut(g);
      return true;
    },
    spots,
    place: at,
    step,
  };
}
