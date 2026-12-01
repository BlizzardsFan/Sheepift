// The paper heart over a sheep that may have a lamb: it pops up, rides along over the sheep, all of
// it clear of the sheep as it is seen (whichever way that stands, asleep, or hanging from the
// hand), swaying a little, and pops away when it is spent. Drawn as marks that face the camera
// (src/sheep/moments.ts): a cut-out with a paper rim.
import { Color, Matrix4, Vector3 } from 'three';
import type { Camera } from 'three';
import { springTo } from '../sheep/anim';
import type { SheepHandle } from '../sheep/index';
import { HEART } from '../sheep/moments';
import type { Moments } from '../sheep/moments';
import type { Tune } from '../config/tune';

interface Heart {
  /** Seconds since it popped up, and since it was spent (below 0: not). */
  t: number;
  gone: number;
  /** From its sheep's feet (wherever they are now) to its middle, and where that is. */
  off: Vector3;
  at: Vector3;
  fresh: boolean;
  /** How far it has moved aside for the z over a sleeping one (0 .. 1). */
  aside: number;
}

export interface Hearts {
  step(dt: number): void;
  readonly count: number;
  /** Where the hearts are (their middles) and how big, for tests. */
  readonly places: readonly { id: number; x: number; y: number; z: number; size: number }[];
}

export interface HeartDeps {
  camera: Camera;
  sheep: SheepHandle;
  moments: Moments;
  /** Sheep with a heart to be seen now. */
  shown: () => Iterable<number>;
}

/** The paper rim's size, times the heart's; how far below its middle the heart's tip is, times its size. */
const RIM = 1.28;
const TIP = 0.46;
/** How far the top of a head (its tuft of wool) is over its middle, in head lengths. */
const HEAD = 0.62;

export function createHearts(tune: Tune, { camera, sheep, moments, shown }: HeartDeps): Hearts {
  const hearts = new Map<number, Heart>();
  const want = new Vector3();
  const head = new Vector3();
  const foot = new Vector3();
  const v = new Vector3();
  const view = new Matrix4();
  const outline: Vector3[] = [];
  let places: { id: number; x: number; y: number; z: number; size: number }[] = [];
  const on = new Set<number>();
  const colours = { fill: new Color(), edge: new Color(), rim: new Color() };
  const read = (): void => {
    colours.fill.set(tune.get('level1.heartFill'));
    colours.edge.set(tune.get('level1.heartEdge'));
    colours.rim.set(tune.get('level1.heartRim'));
  };
  read();
  tune.onChange((path) => {
    if (path.startsWith('level1.heart')) read();
  });

  /** The middle of a heart of this size over a sheep: above all of it in the picture (`lift`: how high it is held). False: not drawn yet. */
  const over = (id: number, lift: number, size: number, ahead: number, out: Vector3): boolean => {
    const points = sheep.outlineOf(id, outline, false);
    if (!points || points.length === 0 || !sheep.headOf(id, head)) return false;
    // In the camera's own space, as far off as the sheep's middle: x and y there are those of the picture.
    let deep = 0;
    let top = -Infinity;
    let left = Infinity;
    let right = -Infinity;
    for (const p of points) {
      v.set(p.x, p.y + lift, p.z).applyMatrix4(view);
      deep += -v.z;
      top = Math.max(top, v.y / -v.z);
      left = Math.min(left, v.x / -v.z);
      right = Math.max(right, v.x / -v.z);
    }
    deep /= points.length;
    // (and over its head, as that is held now)
    v.copy(head).applyMatrix4(view);
    const s = sheep.sim.get(id);
    const look = sheep.lookOf(id);
    if (s) top = Math.max(top, (v.y + HEAD * look.headLength * s.scale) / -v.z);
    const mid = (left + right) / 2;
    out.set((mid + ahead * (v.x / -v.z - mid)) * deep, top * deep + tune.get('level1.heartUp') + size * RIM * TIP, -deep).applyMatrix4(camera.matrixWorld);
    return true;
  };

  return {
    get count() {
      return hearts.size;
    },
    get places() {
      return places;
    },
    step(dt) {
      view.copy(camera.matrixWorld).invert();
      places = [];
      on.clear();
      for (const id of shown()) on.add(id);
      for (const id of on) if (!hearts.has(id)) hearts.set(id, { t: 0, gone: -1, off: new Vector3(), at: new Vector3(), fresh: true, aside: 0 });
      const size = tune.get('level1.heartSize');
      for (const [id, h] of hearts) {
        const s = sheep.sim.get(id);
        const a = sheep.animOf(id);
        const there = on.has(id) && !!s && !!a;
        if (there) {
          if (h.gone >= 0) Object.assign(h, { t: 0, gone: -1 });
        } else if (h.gone < 0) h.gone = 0;
        h.t += dt;
        if (h.gone >= 0) h.gone += dt;
        const out = Math.max(0.02, tune.get('level1.heartOut'));
        if (h.gone > out || !s) {
          hearts.delete(id);
          continue;
        }
        if (there) {
          // (asleep: over its back, its z are over the head)
          h.aside += ((s.asleep ? 1 : 0) - h.aside) * (1 - Math.exp(-dt * 6));
          foot.set(s.x, s.y + a!.lift, s.z);
          // (its outline is on the ground while it hangs from the hand)
          if (over(id, a!.placed ? 0 : a!.lift, size, 0.35 - 0.9 * h.aside, want)) {
            // It goes with the sheep, and follows how that is drawn (its head, the swing in the hand).
            want.sub(foot);
            if (h.fresh) h.off.copy(want);
            else h.off.lerp(want, 1 - Math.exp(-dt * tune.get('level1.heartFollow')));
            h.at.copy(foot).add(h.off);
            h.fresh = false;
          }
        }
        if (h.fresh) continue;
        // In: past its size and back. A breath and a sway while it is there. Out: swells and is gone.
        const u = (h.t - tune.get('level1.heartWait')) / Math.max(tune.get('level1.heartIn'), 1e-3);
        const breath = 1 + 0.06 * Math.sin(h.t * 5.2);
        const left = h.gone >= 0 ? (h.gone < out * 0.35 ? 1 + (0.4 * h.gone) / (out * 0.35) : 1.4 * (1 - (h.gone - out * 0.35) / (out * 0.65))) : 1;
        const big = size * springTo(u, 0.55, 0.45) * breath * Math.max(0, left);
        const turn = tune.get('level1.heartSway') * Math.sin(h.t * 2.6 + id);
        const y = h.at.y + 0.08 * Math.sin(h.t * 2.6 + id * 1.7);
        places.push({ id, x: h.at.x, y, z: h.at.z, size: big * RIM });
        moments.hold(HEART, h.at.x, y, h.at.z, big * RIM, turn, colours.rim, colours.rim);
        moments.hold(HEART, h.at.x, y, h.at.z, big, turn, colours.fill, colours.edge);
      }
    },
  };
}
