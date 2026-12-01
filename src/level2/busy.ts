// How the second level's machines show that they are at work (no three.js; ./props-view.ts and
// ./props-models.ts draw it). Everything here is read off the rules' own clocks (./clone.ts) and
// changes none of them.
//
// A cloning machine at work. Its glass capsule is full of a warm liquid, with small bubbles going
// up in it. A moment into a round a few points of light run from the sample tube on top down into
// the capsule, where the next lamb is then seen, first as an outline that fills from below
// (./embryo.ts); the rungs of the double helix on the base come on from the left as the round goes
// by, and the three small lights on top of the machine one by one: the first a moment into the
// round, one more as each third of the time to the next sheep is over, each with a small swell as
// it lights. A moment before the new sheep comes out the liquid runs out of the capsule, the lamb
// comes down on the round board in the capsule's floor, and that goes down into the base with it,
// a lift; the whole machine sinks a little, and in the last moment a little more: it draws
// itself in to spit. As the sheep comes out (the one high point) the three lights flash together,
// once, and go dark, a few small stars fly up from them; the door in the front of the base jumps
// open, straight up, past its mark and back, and the machine spits the sheep out of it: it
// springs tall and is thrown back from its door at once, stays so for a beat, and settles in
// smaller swings. The door stays up until
// the sheep has landed; then it falls shut with a small knock, the lift comes back up and
// the capsule fills again, to start over. A machine that stands still (the flock is full) does not
// move: its capsule full, its lights dark, its door shut.
import { clamp01, knock, track } from '../stations/curves';

export interface CloneBusyNumbers {
  /** So many seconds before a sheep comes out the lamb in the capsule wakes (./embryo.ts); in the last of them the lift goes down and the machine sinks, by this much (a share of its height; as much wider). */
  wind: number;
  sink: number;
  /** As the sheep comes out the machine springs this much taller and settles over so long (s). */
  pop: number;
  popTime: number;
}

/** The numbers above from the tune group they are in. */
export function cloneBusyNumbers(get: (key: string) => number): CloneBusyNumbers {
  return {
    wind: get('cloneWind'),
    sink: get('cloneSink'),
    pop: get('popSwell'),
    popTime: get('popTime'),
  };
}

/**
 * A machine now, from the rules: does it work, seconds since its last sheep, seconds from one
 * sheep to the next, seconds since it last let one out (Infinity: never), and seconds since its
 * door began to shut behind that one (below 0: the sheep is in the doorway still).
 */
export interface CloneNow {
  works: boolean;
  t: number;
  every: number;
  gone: number;
  shut: number;
}

/** A machine as drawn. */
export interface ClonePose {
  /** This much wider, and as much lower (1: at rest). */
  swell: number;
  /** Thrown back from its door by this much (m), as it spits. */
  kick: number;
  /** Its door: 0 shut .. 1 open (more as it jumps past its mark). */
  door: number;
  /** The lift in its capsule: 0 up, level with the capsule's floor .. 1 down in the base. */
  lift: number;
  /** Its lights, from the left as its door is looked at: 0 dark, 1 lit, more as one swells coming on. */
  lights: number[];
  /** The liquid in its capsule: 0 none .. 1 full. */
  liquid: number;
  /** The points of light from the sample tube: 0 not yet .. 1 all in the capsule (in between they are on their way). */
  flow: number;
  /** The double helix on its base: this share of its rungs is lit, from the left. */
  helix: number;
  /** The stars that fly up as a sheep comes out: 0 just off .. 1 gone; below 0: none. */
  stars: number;
}

/** A machine has so many lights. */
export const LIGHTS = 3;
/** A light swells by this share as it comes on, and is back to its size in so long (s). */
const LIGHT_SWELL = 0.6;
const LIGHT_POP = 0.4;
/** The first comes on so long into a round (s: after the flash of the round before). */
export const LIGHT_FIRST = 1;
/** The flash as a sheep comes out: all of them this much bigger at once (and so for a beat), lit for so long (s), then dark; the stars fly for so long. */
const FLASH_SWELL = 0.6;
export const FLASH_TIME = 0.6;
const STAR_TIME = 0.7;

/** A light that came on `since` seconds ago. */
const lit = (since: number): number => 1 + LIGHT_SWELL * track(since, [[0, 0], [0.3 * LIGHT_POP, 1, 'out'], [LIGHT_POP, 0, 'both']]);
/** All of them, `since` seconds into the flash. */
const flash = (since: number): number => 1 + FLASH_SWELL * track(since, [[0, 0], [0.14 * FLASH_TIME, 1, 'out'], [0.4 * FLASH_TIME, 1], [0.85 * FLASH_TIME, 0, 'both']]);

/** The capsule fills from so long after a sheep is out, in so long (s: up past full and back); it has run out by this share of the wind-up. */
const FILL_FROM = 0.5;
const FILL_TIME = 1.3;
export const DRAIN_BY = 0.34;
/** Running out, `u` of the way (0 .. 1): fast, then the last of it slops up once more and is gone. */
const drained = (u: number): number => track(u, [[0, 1], [0.6, 0.1, 'in'], [0.74, 0.02, 'out'], [0.87, 0.08], [1, 0]]);
/** The points of light set off so long into a round, and are all in so much later (s). */
export const FLOW_FROM = 0.8;
export const FLOW_TIME = 1.7;

/** The lift goes down from this share of the wind-up to this one (what the lamb does before: ./embryo.ts). */
export const LIFT_FROM = 0.62;
const LIFT_BY = 0.96;
/** With the sheep out it stays down for so long (s), and is up again so much later. */
const LIFT_STAYS = 0.3;
const LIFT_BACK = 0.4;
/** The door is up in so long, and down again in so long (s); shut, it knocks this much of its way. */
const DOOR_UP = 0.12;
const DOOR_DOWN = 0.22;
const DOOR_KNOCK = 0.06;

/**
 * The spit. In the last GULP_TIME s before the sheep comes out the machine draws itself in by
 * GULP more (a share of its height, on top of how far it has sunk). Then it is tall in SPIT_UP s,
 * thrown back from its door by SPIT_KICK m, and holds that until SPIT_HOLD s (the beat the sheep
 * leaves the door in: ./clone.ts); from there it swings back to rest by the end of its pop.
 */
const GULP = 0.07;
const GULP_TIME = 0.22;
const SPIT_UP = 0.08;
export const SPIT_HOLD = 0.2;
const SPIT_KICK = 0.25;

const smooth = (u: number): number => u * u * (3 - 2 * u);

export function clonePose(m: CloneNow, n: CloneBusyNumbers): ClonePose {
  // (the capsule fills again behind a sheep, whether the machine works on or not; one that has let none out yet is full)
  const filled = m.gone >= 0 && Number.isFinite(m.gone) ? track(m.gone, [[FILL_FROM, 0], [FILL_FROM + FILL_TIME, 1, 'back']]) : 1;
  const pose: ClonePose = { swell: 1, kick: 0, door: 0, lift: 0, lights: Array.from({ length: LIGHTS }, () => 0), liquid: filled, flow: 0, helix: 0, stars: -1 };
  if (m.works) {
    pose.flow = clamp01((m.t - FLOW_FROM) / FLOW_TIME);
    pose.helix = m.every > 0 ? clamp01(m.t / m.every) : 0;
    // one light for each third of the round: the first a moment in, one more as each third is over
    for (let k = 0; k < LIGHTS; k++) {
      const since = m.t - Math.max(LIGHT_FIRST, (k / LIGHTS) * m.every);
      if (since >= 0) pose.lights[k] = lit(since);
    }
    // the end of the wind-up before the next sheep: the lift goes down, the machine sinks with it
    const wind = n.wind > 0 ? clamp01((m.t - (m.every - n.wind)) / n.wind) : 0;
    pose.lift = smooth(clamp01((wind - LIFT_FROM) / (LIFT_BY - LIFT_FROM)));
    // ... and draws itself in at the very end
    const gulp = smooth(clamp01((m.t - (m.every - GULP_TIME)) / GULP_TIME));
    pose.swell = 1 + n.sink * pose.lift + GULP * gulp;
    // ... and before that the liquid runs out
    pose.liquid = Math.min(filled, drained(clamp01(wind / DRAIN_BY)));
  }
  if (m.gone >= 0 && m.gone < Math.max(n.popTime, SPIT_HOLD + 0.1)) {
    // the spit: from drawn in up past its height and back from its door, so for a beat, and back in smaller swings
    const T = Math.max(n.popTime, SPIT_HOLD + 0.1);
    const rest = T - SPIT_HOLD;
    pose.swell = track(m.gone, [
      [0, 1 + n.sink + GULP],
      [SPIT_UP, 1 - n.pop, 'out'],
      [SPIT_HOLD, 1 - n.pop],
      [SPIT_HOLD + 0.38 * rest, 1 + 0.45 * n.pop],
      [SPIT_HOLD + 0.7 * rest, 1 - 0.18 * n.pop],
      [T, 1],
    ]);
    pose.kick = SPIT_KICK * track(m.gone, [[0, 0], [SPIT_UP, 1, 'out'], [SPIT_HOLD, 1], [SPIT_HOLD + 0.5 * rest, -0.12], [T, 0]]);
  }
  // the sheep is out: the lights flash together, and are dark after; the stars fly
  if (m.gone >= 0 && m.gone < FLASH_TIME) pose.lights.fill(flash(m.gone));
  if (m.gone >= 0 && m.gone < STAR_TIME) pose.stars = m.gone / STAR_TIME;
  if (m.gone >= 0 && Number.isFinite(m.gone)) {
    // the lift: down still as the sheep walks off it, then up again
    pose.lift = Math.max(pose.lift, 1 - smooth(clamp01((m.gone - LIFT_STAYS) / LIFT_BACK)));
    if (m.shut < 0) {
      // the door: up past its mark and back to it, and there while the sheep is in the doorway
      pose.door = track(m.gone, [[0, 0], [DOOR_UP, 1, 'back']]);
    } else {
      // ... then down; it lands with a small hop
      pose.door = track(m.shut, [[0, 1], [DOOR_DOWN, 0, 'in']]) + DOOR_KNOCK * Math.abs(knock(m.shut - DOOR_DOWN, 1, 5, 10));
    }
  }
  return pose;
}
