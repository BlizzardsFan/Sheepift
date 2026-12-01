// Something bought comes down on the second level's field: it is never just there in a frame.
// (No rules here; ./index.ts says every frame what stands where, and which drawn thing it is.)
//
// A new machine springs up from a third of its size, past its size, and settles with a wobble:
// the bounce the first level's things come in with (../factory/stage.ts popAt, tune stage.pop*),
// with a ring, a star and puffs of dust round its foot (../sheep/moments.ts).
// Where sheep stand on the spot they hop off it first (./clear.ts): the thing comes a moment
// later, as they are in the air.
//
// The views draw their things as before; each frame, after they have put a thing where it
// stands, its size is multiplied here by the bounce's and it is turned by the wobble, about the
// middle of its foot.
import type { Object3D } from 'three';
import type { Box } from '../factory/rules';
import { popAt, popLength } from '../factory/stage';
import type { PopTiming } from '../factory/stage';
import type { Moments } from '../sheep/moments';

/** A thing that stands on the field: what it fills on the ground, how high it is (m). */
export interface Landed {
  box: Box;
  high: number;
}

/** The things of one kind there are now, and each as it is drawn (null: not drawn yet). */
export interface LandingKind {
  key: string;
  things: readonly Landed[];
  object(i: number): Object3D | null | undefined;
}

export interface LandingDeps {
  pop: () => PopTiming;
  marks: Pick<Moments, 'grow' | 'cloud'>;
  /** Does a sheep stand in this (on the ground, nobody's)? */
  crowded: (box: Box) => boolean;
  /** One came down at (x, z) (for a sound). */
  landed?: (x: number, z: number) => void;
}

export interface Landings {
  /** After the views' own steps. */
  step(now: number, kinds: readonly LandingKind[]): void;
  /** Things on their way in now (for tests). */
  readonly busy: number;
}

/** With sheep on the spot the thing comes so much later (s): they are off the ground by then. */
export const LAND_WAIT = 0.3;
/** A puff of dust is this share of the thing across (the camera is far off here) but no more than so many metres, one for every so many metres round its foot, so many at least and at most. */
const DUST = 0.5;
const DUST_WIDE = 1.7;
const DUST_EVERY = 4;
const DUST_LEAST = 3;
const DUST_MOST = 6;

/** A thing `t` s after it was bought: its size across and up and its turn (radians); null: not there yet. */
export function landingAt(t: number, wait: number, p: PopTiming): { xz: number; y: number; turn: number } | null {
  if (!(t >= wait)) return null;
  return popAt(t - wait + p.swapOut, p).next;
}

interface Entry {
  /** When it was bought (-Infinity: it was there from the start). */
  since: number;
  wait: number;
  /** Its ring, star and dust are out. */
  marked: boolean;
  /** The size it was last given here, and the size its view had given it then. */
  wrote: [number, number, number] | null;
  own: [number, number, number];
}

/** Of the things drawn under `root` whose names begin with `name`, the one that stands nearest to (x, z). */
export function drawnNear(root: Object3D | null | undefined, name: string, x: number, z: number): Object3D | null {
  let best: Object3D | null = null;
  let least = Infinity;
  root?.traverse((o) => {
    if (!o.name.startsWith(name)) return;
    const d = Math.hypot(o.position.x - x, o.position.z - z);
    if (d < least) {
      least = d;
      best = o;
    }
  });
  return best;
}

/** Puffs of dust round a thing's foot (turned as the thing is). */
export function footDust(marks: Pick<Moments, 'cloud'>, box: Box, seed: number): void {
  const { x, z, hx, hz } = box;
  const wide = 2 * Math.sqrt(hx * hz);
  const c = Math.cos(box.turn);
  const s = Math.sin(box.turn);
  const n = Math.max(DUST_LEAST, Math.min(DUST_MOST, Math.round((2 * (hx + hz)) / DUST_EVERY)));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const lx = Math.cos(a) * hx * 1.2;
    const lz = Math.sin(a) * hz * 1.1;
    marks.cloud(x + lx * c + lz * s, 0.2, z - lx * s + lz * c, Math.min(DUST_WIDE, wide * DUST), seed + i * 31);
  }
}

export function createLandings(deps: LandingDeps): Landings {
  const kinds = new Map<string, Entry[]>();
  let busy = 0;

  /** A ring and a star on it, dust round its foot. */
  const marks = (t: Landed, seed: number): void => {
    const { x, z, hx, hz } = t.box;
    const wide = 2 * Math.sqrt(hx * hz);
    deps.landed?.(x, z);
    deps.marks.grow(x, 0.3, z, wide * 0.9, seed, { x: x + hx * 0.6, y: t.high, z: z + 0.4 });
    // (the things that land here stand square on the field)
    footDust(deps.marks, { ...t.box, turn: 0 }, seed);
  };

  return {
    get busy() {
      return busy;
    },
    step(now, list) {
      const p = deps.pop();
      const long = popLength(p) - p.swapOut;
      busy = 0;
      for (const kind of list) {
        let recs = kinds.get(kind.key);
        // (what stands there as the level starts was not bought now)
        const first = !recs;
        if (!recs) kinds.set(kind.key, (recs = []));
        recs.length = Math.min(recs.length, kind.things.length);
        kind.things.forEach((t, i) => {
          const r = (recs[i] ??= { since: first ? -Infinity : now, wait: !first && deps.crowded(t.box) ? LAND_WAIT : 0, marked: first, wrote: null, own: [1, 1, 1] });
          const age = now - r.since;
          if (!r.marked && age >= r.wait) {
            r.marked = true;
            marks(t, (now * 1000 + i * 7919) | 0);
          }
          const o = kind.object(i);
          if (!o) return;
          // the size its view gives it: what it has now, but along an axis where that is still what was written here
          const s = o.scale;
          const now3: [number, number, number] = [s.x, s.y, s.z];
          r.own = now3.map((v, k) => (r.wrote && v === r.wrote[k] ? r.own[k] : v)) as [number, number, number];
          s.set(r.own[0], r.own[1], r.own[2]);
          r.wrote = null;
          if (!(age < r.wait + long)) return;
          busy++;
          const at = landingAt(age, r.wait, p) ?? { xz: 1e-4, y: 1e-4, turn: 0 };
          // about the middle of its foot
          const dx = o.position.x - t.box.x;
          const dz = o.position.z - t.box.z;
          const c = Math.cos(at.turn);
          const sn = Math.sin(at.turn);
          o.position.x = t.box.x + (dx * c + dz * sn) * at.xz;
          o.position.z = t.box.z + (dz * c - dx * sn) * at.xz;
          // (its turn about the vertical is the views' to set each frame, as an angle: added to that)
          o.rotation.y += at.turn;
          s.set(s.x * at.xz, s.y * at.y, s.z * at.xz);
          r.wrote = [s.x, s.y, s.z];
        });
      }
    },
  };
}
