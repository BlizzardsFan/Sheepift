// Sheep go to the things on the meadow by themselves: now and then one that a station would take
// sets off for it, unhurried (SheepSim.trip). There, it goes in if there is a place; if not it
// hangs about near by, strolls, lies down a while, and goes in when there is one. No queue, no
// hurry, nothing it has to do. A sheep that has one place to go (`must`: a grown one in full wool,
// two with hearts) does not think about it: it sets off at once, and goes in as soon as there is a
// place for it. Plain numbers; no three.js and no DOM.
import type { Sheep, SheepSim } from '../sheep/sim';
import type { Station } from '../host/api';

export interface WantDeps {
  sim: () => SheepSim;
  stations: () => readonly Station[];
  arrive: (id: number, station: Station) => boolean;
  /** Something has this sheep (the hand, a station, another sheep). */
  busy: (id: number) => boolean;
  /** Where it goes now whatever else there is, or null. Default: null. */
  must?: (id: number) => Station | null;
  /** May it go there as it likes (as a rule: whatever takes it)? Default: yes. */
  may?: (id: number, station: Station) => boolean;
  /** Places the station has for this sheep. Default: station.free(). */
  room?: (id: number, station: Station) => number;
  /** At the door of where it must: does it go in now (else it waits there)? Default: yes. */
  ready?: (id: number, station: Station) => boolean;
  num: (key: 'wantEvery' | 'wantChance' | 'waitEvery' | 'waitNear' | 'waitFar' | 'waitLie' | 'tripMost') => number;
}

interface Want {
  /** Seconds until it thinks about it again. */
  next: number;
  /** Where it is going, or hangs about. */
  station: Station | null;
  /** 'go': on its way in; 'wait': on its way to hang about, or doing so. */
  how: 'go' | 'wait' | null;
  /** It is there because it must (WantDeps.must). */
  must: boolean;
  /** Since when it has hung about (clock), and seconds until it sets off where it must (it has just been put down). */
  since: number;
  pause: number;
  rng: number;
}

export interface Wants {
  step(dt: number): void;
  /** Where it is going or hangs about (tests, state). */
  of(id: number): { station: string; how: 'go' | 'wait' } | null;
  reset(): void;
}

/** After this long on its way (s), this much further from the door (m) is there too. */
const CROWD_AFTER = 5;
const CROWD_MORE = 1.1;

export function createWants(deps: WantDeps): Wants {
  const wants = new Map<number, Want>();
  let clock = 0;
  const rand = (w: Want): number => {
    const a = (w.rng = (w.rng + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const drop = (id: number, w: Want): void => {
    if (w.how === 'go') deps.sim().trip(id, null);
    w.station = null;
    w.how = null;
    w.must = false;
  };
  const room = (id: number, station: Station): number => deps.room?.(id, station) ?? station.free();

  /** To hang about near it: where it is, if that is near enough and not right at the door; else a spot on the side it comes from. */
  const hangAbout = (s: Readonly<Sheep>, w: Want, station: Station, door: { x: number; z: number; r: number }): void => {
    const lo = deps.num('waitNear');
    const hi = Math.max(lo, deps.num('waitFar'));
    const far = Math.hypot(s.x - door.x, s.z - door.z);
    // (a thing that has its own place for them)
    const own = station.waitAt ? station.waitAt(s.id, rand(w), rand(w)) : null;
    if (own) {
      const [x, z] = deps.sim().landingSpot(own.x, own.z);
      deps.sim().setHome(s.id, x, z);
      deps.sim().trip(s.id, Math.hypot(x - s.x, z - s.z) < 0.4 ? null : { x, z, r: 0.8 });
    } else if (far > door.r + 0.8 && far < hi) {
      deps.sim().setHome(s.id, s.x, s.z);
      deps.sim().trip(s.id, null);
    } else {
      // (right at the door: out of the way to the side)
      const a = far > hi ? Math.atan2(s.x - door.x, s.z - door.z) + 0.9 * (rand(w) - 0.5) : (s.x < door.x ? -1 : 1) * (0.75 + 0.95 * rand(w));
      const d = lo + (hi - lo) * (far > hi ? 0.5 + 0.5 * rand(w) : rand(w));
      const [x, z] = deps.sim().landingSpot(door.x + Math.sin(a) * d, door.z + Math.cos(a) * d);
      deps.sim().setHome(s.id, x, z);
      deps.sim().trip(s.id, { x, z, r: 0.8 });
    }
    if (w.how !== 'wait') w.since = clock;
    w.station = station;
    w.how = 'wait';
    w.next = deps.num('waitEvery') * (0.6 + 0.8 * rand(w));
  };

  /** Still no place where it hangs about. */
  const linger = (s: Readonly<Sheep>, w: Want, station: Station, door: { x: number; z: number; r: number }): void => {
    const trip = deps.sim().tripOf(s.id);
    if (trip && !trip.there && trip.t > 12) deps.sim().trip(s.id, null);
    // Strayed off: back to it.
    if ((!trip || trip.there) && Math.hypot(s.x - door.x, s.z - door.z) > deps.num('waitFar') + 1) {
      hangAbout(s, w, station, door);
      return;
    }
    // It lies down for a bit, or strolls on where it is.
    w.next = deps.num('waitEvery') * (0.6 + 0.8 * rand(w));
    if (s.state === 'Idle' && rand(w) < deps.num('waitLie')) deps.sim().sleep(s.id);
  };

  /** A place for it there that none on its way, nearer than it or about the door already, is going to have. */
  const placeFor = (s: Readonly<Sheep>, station: Station, door: { x: number; z: number }): boolean => {
    const far = Math.max(Math.hypot(door.x - s.x, door.z - s.z), deps.num('waitFar') + 1);
    let ahead = 0;
    for (const [id, w] of wants) {
      // (one there is no place for anyway takes none)
      if (id === s.id || w.station !== station || w.how !== 'go' || room(id, station) <= 0) continue;
      const o = deps.sim().get(id);
      if (o && Math.hypot(door.x - o.x, door.z - o.z) < far) ahead++;
    }
    return room(s.id, station) > ahead;
  };

  /** Off where it must, whatever it was about. */
  const setOff = (s: Readonly<Sheep>, w: Want, station: Station, door: { x: number; z: number; r: number }): void => {
    if (s.asleep) deps.sim().command(s.id, 'Idle');
    if (!deps.sim().trip(s.id, door)) return;
    w.station = station;
    w.how = 'go';
    w.must = true;
  };

  const think = (s: Readonly<Sheep>, w: Want): void => {
    w.next = deps.num('wantEvery') * (0.6 + 0.8 * rand(w));
    const open: { station: Station; door: { x: number; z: number; r: number }; weight: number }[] = [];
    const full: typeof open = [];
    for (const station of deps.stations()) {
      if (!station.takes(s.id)) continue;
      const door = station.door(s.id);
      if (!door) continue;
      if (deps.may?.(s.id, station) === false) continue;
      const weight = 1 / (3 + Math.hypot(door.x - s.x, door.z - s.z));
      (placeFor(s, station, door) ? open : full).push({ station, door, weight });
    }
    const waiting = w.how === 'wait';
    const pickFrom = (list: typeof open): (typeof open)[number] => {
      let r = rand(w) * list.reduce((sum, o) => sum + o.weight, 0);
      for (const o of list) if ((r -= o.weight) < 0) return o;
      return list[list.length - 1];
    };
    if (open.length > 0) {
      // One that hangs about goes in as soon as there is a place.
      const own = waiting ? open.find((o) => o.station === w.station) : undefined;
      const to = own ?? pickFrom(open);
      if (!own && rand(w) >= deps.num('wantChance')) return;
      if (!deps.sim().trip(s.id, to.door)) return;
      w.station = to.station;
      w.how = 'go';
      return;
    }
    if (full.length === 0) {
      drop(s.id, w);
      return;
    }
    const here = waiting ? full.find((o) => o.station === w.station) : undefined;
    if (here) {
      linger(s, w, here.station, here.door);
      return;
    }
    if (rand(w) < deps.num('wantChance')) {
      const to = pickFrom(full);
      hangAbout(s, w, to.station, to.door);
    }
  };

  return {
    of(id) {
      const w = wants.get(id);
      return w?.station && w.how ? { station: w.station.name, how: w.how } : null;
    },
    reset() {
      wants.clear();
      clock = 0;
    },
    step(dt) {
      const sim = deps.sim();
      clock += dt;
      for (const id of [...wants.keys()]) if (!sim.get(id)) wants.delete(id);
      const all = deps.stations();
      if (all.length === 0 && wants.size === 0) return;
      // (a place that is free goes to the one that has hung about for it longest)
      const since = (id: number): number => {
        const w = wants.get(id);
        return w?.how === 'wait' ? w.since : Infinity;
      };
      for (const s of [...sim.sheep].sort((a, b) => (since(a.id) < since(b.id) ? -1 : since(a.id) > since(b.id) ? 1 : 0))) {
        let w = wants.get(s.id);
        if (!w) {
          wants.set(s.id, (w = { next: 0, station: null, how: null, must: false, since: 0, pause: 0, rng: (s.bodySeed ^ 0x2f6b1c3d) | 0 }));
          w.next = deps.num('wantEvery') * rand(w);
        }
        if (w.station && !all.includes(w.station)) drop(s.id, w);
        if (s.held || deps.busy(s.id)) {
          w.station = null;
          w.how = null;
          w.must = false;
          w.pause = 1.5;
          // (put down, it does not turn round and leave at once)
          w.next = Math.max(w.next, 1.5);
          continue;
        }
        w.pause -= dt;
        const must = deps.must?.(s.id) ?? null;
        if (w.must && w.station !== must) drop(s.id, w);
        if (must && !(w.must && w.station === must)) {
          const door = w.pause > 0 || s.state === 'Jump' ? null : must.door(s.id);
          if (door) setOff(s, w, must, door);
          if (!w.must) {
            // (nowhere else meanwhile)
            if (w.how) drop(s.id, w);
            continue;
          }
        }
        if (w.must && w.how === 'wait' && w.station) {
          const door = w.station.door(s.id);
          w.next -= dt;
          if (!door) drop(s.id, w);
          else if (s.state !== 'Jump' && placeFor(s, w.station, door)) setOff(s, w, w.station, door);
          else if (w.next <= 0 && !s.asleep && s.state !== 'Jump') linger(s, w, w.station, door);
          continue;
        }
        if (w.how === 'go' && w.station) {
          const trip = sim.tripOf(s.id);
          const door = w.station.door(s.id);
          const far = door ? Math.hypot(door.x - s.x, door.z - s.z) : Infinity;
          // (Others crowd the door: a little further off is there too, a hop away.)
          const near = door !== null && far < door.r + CROWD_MORE;
          const there = trip !== null && near && (trip.there || trip.t > CROWD_AFTER);
          if (!trip || !door || trip.t > deps.num('tripMost') || !w.station.takes(s.id)) {
            drop(s.id, w);
            w.next = deps.num('wantEvery');
            w.pause = deps.num('waitEvery');
          } else if (!placeFor(s, w.station, door) && far < deps.num('waitFar')) {
            // It sees that there is no place any more.
            hangAbout(s, w, w.station, door);
          } else if (trip.there && !near) {
            // It was sent somewhere else on the way, or the door is not where it was: on to it.
            sim.trip(s.id, door);
          } else if (there && w.must && room(s.id, w.station) > 0 && (w.station.free() <= 0 || deps.ready?.(s.id, w.station) === false)) {
            // At the door, and next: it waits there.
          } else if (there) {
            const { station, must } = w;
            sim.trip(s.id, null);
            w.station = null;
            w.how = null;
            w.must = false;
            if (!deps.arrive(s.id, station)) {
              // Somebody was quicker.
              if (station.takes(s.id)) {
                hangAbout(s, w, station, door);
                w.must = must;
              }
            }
          }
          continue;
        }
        w.next -= dt;
        if (w.next <= 0 && !s.asleep && s.state !== 'Jump') think(s, w);
      }
    },
  };
}
