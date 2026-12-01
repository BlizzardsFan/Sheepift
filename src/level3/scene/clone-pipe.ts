// The cloning machine's pipe: a fat cream spout down the machine's front, over the far end of the
// lambs' trough: out of the wall high up, a domed top, straight down, an open mouth with a lip.
// It is one thing that moves by itself: every lamb that comes out gives it one kick (our bounce:
// fat and short, then long and thin, dying away), its lip opening as the lamb goes through; a
// moment before a lamb is due it draws itself up a little, and stays so while the trough has no
// room for the next.
//
// It stands close in to the wall, most of its width in it: the claw of the line nearest the
// machine follows its lamb from the spot where it drops in, its hand held up over it, and reaches
// back to within a hand of the wall there. Nothing of the pipe is where that hand goes, and its
// mouth is well over the lambs lying in the trough under it.
//
// pipeForm is plain numbers (the lambs' way out of it, ../sheep/spit.ts, starts in it).
import { Group, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../../config/tune';
import { addToScene } from '../../props/add';
import { bounce, clamp01, springTo, track } from '../../stations/curves';
import type { Spring } from '../../stations/curves';
import type { Paints } from './paint';
import { hoop, plate, post } from './shapes';

/** What the pipe is made from (tune level3scene.pipe*, and where the machine's front and the trough are). */
export interface PipeNumbers {
  /** Its middle line: over the trough's (x). */
  x: number;
  /** The machine's front wall (z). */
  wall: number;
  /** Its mouth is this high, and it is this long from its mouth up to its top. */
  high: number;
  long: number;
  /** How thick it is, and how far before the wall its middle line stands (less than half its width: the rest of it is in the wall). */
  wide: number;
  out: number;
  /** Its lip: this fat. */
  lip: number;
}

export interface PipeForm {
  x: number;
  /** Its middle line (z), and half its width inside. */
  z: number;
  r: number;
  /** Its mouth (the height of its open end) and its top. */
  mouth: number;
  top: number;
  /** Its lip: the ring's middle line is this far out from the pipe's, the ring this fat. */
  lipOut: number;
  lipFat: number;
  /** The lowest point of it (the underside of its lip), and the furthest forward (z: its lip's rim). */
  low: number;
  front: number;
  /** The machine's front wall (z). */
  wall: number;
}

export function pipeForm(n: PipeNumbers): PipeForm {
  const r = n.wide / 2;
  const lipOut = r + 0.02;
  return {
    x: n.x,
    z: n.wall + n.out,
    r,
    mouth: n.high,
    top: n.high + n.long,
    lipOut,
    lipFat: n.lip,
    low: n.high - n.lip / 2,
    front: n.wall + n.out + lipOut + n.lip / 2,
    wall: n.wall,
  };
}

/** The pipe's numbers as tune has them, for a machine whose front is at `wall` over a trough whose middle line is `x`. */
export function pipeNumbers(tune: Tune, x: number, wall: number): PipeNumbers {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.pipeHigh');
  return { x, wall, high: num('pipeHigh'), long: num('pipeLong'), wide: num('pipeWide'), out: num('pipeOut'), lip: num('pipeLip') };
}

/** How the pipe moves (tune level3feel.puff* and pipe*). */
export interface KickNumbers {
  /** A lamb out: our bounce over `time` s, a swell of `swell`. */
  time: number;
  swell: number;
  /** Its lip opens this much wider as the lamb goes through. */
  lipOpen: number;
  /** Drawn up before a lamb: this much shorter and fatter. */
  tense: number;
}

export interface PipePose {
  /** Its size across, and how long it is (from its top down). */
  fat: number;
  long: number;
  /** Its lip's size. */
  lip: number;
}

/**
 * The pipe `since` seconds after its last lamb came out (Infinity: none yet), drawn up by `tense`
 * (0 at rest .. 1 a lamb is due or waits in it). Fat and short first, then long and thin as the
 * lamb is pushed out, and back in smaller swings. It is fatter by half its swell only (its front
 * stays out of the claw's way), and never thinner than it is: the lamb in it has no room to spare.
 */
export function pipePose(since: number, tense: number, n: KickNumbers): PipePose {
  const w = bounce(since, n.time, 0, n.swell).size - 1;
  const lip = since >= 0 && since < n.time ? track(since, [[0, 0], [0.18 * n.time, 1, 'out'], [n.time, 0, 'both']]) : 0;
  return {
    fat: 1 + 0.5 * Math.max(0, w) + 0.5 * n.tense * tense,
    long: 1 - w - n.tense * tense,
    lip: 1 + n.lipOpen * lip + 0.5 * w,
  };
}

/** A lamb is due in so many seconds or less: the pipe draws itself up. */
const TENSE_AHEAD = 0.2;

export interface ClonePipe {
  readonly group: Object3D;
  /** `out`: a lamb came out this frame; `left`: seconds to the next (when the machine works), `held`: one waits in it for room. */
  step(dt: number, now: number, out: boolean, left: number, held: boolean): void;
}

export function buildClonePipe(scene: Object3D, tune: Tune, paints: Paints, n: PipeNumbers): ClonePipe {
  const f = pipeForm(n);
  const feel = (k: string): number => tune.get(`level3feel.${k}` as 'level3feel.puffTime');
  // (everything in the pipe's own frame: hung from its top, so it grows and shrinks downwards)
  const group = new Group();
  group.name = 'level3-clone-pipe';
  group.position.set(f.x, f.top, f.z);
  const long = f.top - f.mouth;
  const body = new Mesh(post(f.r, long), paints.of('cream'));
  body.position.y = -long;
  // two grey bands round it, the lip at its mouth, and the dark of its inside a little way up
  const bands = [0.42, long - f.r - 0.1].map((up) => {
    const band = new Mesh(hoop(f.r + 0.02, 0.2, 0), paints.of('grey'));
    band.position.y = -long + up;
    return band;
  });
  const lip = new Mesh(hoop(f.lipOut, f.lipFat, 0), paints.of('cream'));
  lip.name = 'level3-clone-pipe-lip';
  lip.position.y = -long;
  const dark = new Mesh(plate(f.r - 0.02, 0.06), paints.of('grey'));
  dark.position.y = -long - 0.02;
  group.add(body, ...bands, lip, dark);
  addToScene(scene, group, { cast: true, receive: true });
  // (the dark inside takes no shadow and throws none: it is the hole)
  dark.castShadow = false;

  let outAt = -Infinity;
  const tense: Spring = { x: 0, v: 0 };
  return {
    group,
    step(dt, now, out, left, held) {
      if (out) {
        // (let go at once as the lamb comes out: the kick takes over)
        outAt = now;
        tense.x = 0;
        tense.v = 0;
      }
      const due = held ? 1 : clamp01(1 - left / TENSE_AHEAD);
      springTo(tense, now - outAt < feel('puffTime') ? 0 : due, 6, 0.7, dt);
      const p = pipePose(now - outAt, clamp01(tense.x), { time: feel('puffTime'), swell: feel('puffSwell'), lipOpen: feel('pipeLipOpen'), tense: feel('pipeTense') });
      group.scale.set(p.fat, p.long, p.fat);
      // (its lip keeps its own thickness: only wider)
      lip.scale.set(p.lip / p.fat, 1 / p.long, p.lip / p.fat);
    },
  };
}
