// The second level's things drawn from their models (./props-models.ts): the fence round the
// field and the cloning machines, each where the rules have it. This is what is shown; the shapes made in code
// (./pen-view.ts, ./clone-view.ts) stay to look back at:
//   ?variant=props=code   the shapes made in code instead of the models
// A file that cannot be read: the shapes made in code again.
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import type { Box } from '../factory/rules';
import { cloneBusyNumbers, clonePose } from './busy';
import type { Clone } from './clone';
import { embryoNumbers, embryoPose } from './embryo';
import type { Pen } from './layout';
import { fenceGaps, fenceRing } from './props-layout';
import { capsuleFrame } from './capsule-shapes';
import { buildPropModels } from './props-models';

export type PropsKind = 'models' | 'code';
const KINDS: readonly PropsKind[] = ['models', 'code'];

/** The kind ?variant=props= names, or null. */
export function propsVariant(search: string): PropsKind | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'props' && (KINDS as readonly string[]).includes(setting)) return setting as PropsKind;
    }
  }
  return null;
}

export interface PropsParts {
  /** The field the fence goes round. */
  pen: () => Pen;
  clone: Clone;
  /** What goes out over the fence (the belt): the fence opens where it crosses. */
  through?: () => Box[];
  /** The way the new sheep come out of cloning machine `i` (radians round y; 0 = +z). Default -x. */
  cloneOut?: (i: number) => number;
}

export interface PropsView {
  /** Are the models what is shown (not switched off in the address, no file that could not be read)? */
  readonly on: boolean;
  /** How far a cloning machine's door is from its middle, m (while the models are shown): the new sheep walks out there; how far to the right of its middle; and half the machine's size along the row and front to back. */
  cloneDoor(): number;
  cloneDoorSide(): number;
  cloneHalf(): { w: number; d: number };
  /** ... and how high it is drawn: the top of its sample tube, the highest of it. */
  cloneHigh(): number;
  /** For tests: the kind, whether the files are in, and how many pieces of each part are drawn. */
  state(): { kind: PropsKind; ready: boolean; failed: string[]; pieces: Record<string, number> };
  step(dt: number, now: number): void;
}

/** A cloning machine's door stays open at least this long (s), whatever becomes of the new sheep. */
const DOOR_OPEN = 0.5;
/** The fence stops this far (m) from what goes out over it, past its post. */
const GAP_ROOM = 0.15;

export function buildPropsView(tune: Tune, parent: Object3D, parts: PropsParts, search = typeof window === 'undefined' ? '' : window.location.search): PropsView {
  const kind = propsVariant(search) ?? 'models';
  const num = (k: string): number => tune.get(`level2Models.${k}` as 'level2Models.fenceHigh');
  const cloneDoor = (): number => capsuleFrame(num('cloneWide')).front;
  const cloneDoorSide = (): number => capsuleFrame(num('cloneWide')).door;
  const cloneHalf = (): { w: number; d: number } => ({ w: num('cloneWide') / 2, d: capsuleFrame(num('cloneWide')).front });
  const cloneHigh = (): number => capsuleFrame(num('cloneWide')).tubeTop;
  if (kind === 'code') {
    return { on: false, cloneDoor, cloneDoorSide, cloneHalf, cloneHigh, state: () => ({ kind, ready: false, failed: [], pieces: {} }), step() {} };
  }
  const models = buildPropModels(tune);
  parent.add(models.group);
  let ready = false;
  void models.ready.then((ok) => {
    ready = ok;
  });

  let fenceKey = '';
  /** For each cloning machine: how many sheep it had let out, when it last let one out, and when its door began to shut behind that one (before that: it is open still). */
  const machines: { outs: number; popAt: number; shutAt: number }[] = [];

  return {
    get on() {
      return models.failed.length === 0;
    },
    cloneDoor,
    cloneDoorSide,
    cloneHalf,
    cloneHigh,
    state: () => ({ kind, ready, failed: models.failed, pieces: models.counts() }),
    step(_dt, now) {
      models.group.visible = ready;
      if (!ready) return;

      // the fence round the field
      const p = parts.pen();
      const rect = { x0: p.x - p.hx, x1: p.x + p.hx, z0: p.z - p.hz, z1: p.z + p.hz };
      const through = parts.through?.() ?? [];
      const key = JSON.stringify([rect, num('fenceSpan'), num('fenceThick'), num('fenceHigh'), through]);
      if (key !== fenceKey) {
        fenceKey = key;
        // (open where the belt goes out: a post at each side of it, clear of it)
        models.fence(fenceGaps(fenceRing(rect), through, num('fenceThick') / 2 + GAP_ROOM));
      }

      // the cloning machines: in the capsule of each one that works the next lamb is seen, first as an
      // outline, then filling (not a sheep of the flock: only drawn; ./embryo.ts), as far along as the
      // machine is; its lights come on one by one, and as the new sheep comes out the door in its base
      // jumps open, and shuts behind it (./busy.ts)
      const inside = parts.clone.inside;
      const since = parts.clone.t;
      const every = parts.clone.time();
      const outs = parts.clone.outs;
      const leaving = parts.clone.leaving;
      const busy = cloneBusyNumbers(num);
      const growing = embryoNumbers(num);
      machines.length = Math.min(machines.length, outs.length);
      models.clones(
        parts.clone.spots().map((s, i) => {
          const id = inside[i] ?? null;
          const m = (machines[i] ??= { outs: outs[i] ?? 0, popAt: -Infinity, shutAt: -Infinity });
          if ((outs[i] ?? 0) > m.outs) m.popAt = now;
          m.outs = outs[i] ?? 0;
          const gone = now - m.popAt;
          // (the door stays open while the new sheep is in the doorway, and a moment at least)
          if (m.shutAt < m.popAt && (leaving[i] ?? null) === null && gone >= DOOR_OPEN) m.shutAt = now;
          const works = id !== null && every > 0 && Number.isFinite(every);
          const pose = clonePose({ works, t: since[i] ?? 0, every, gone, shut: m.shutAt < m.popAt ? -1 : now - m.shutAt }, busy);
          // (as the new sheep walks out, what stood in the capsule is that sheep: nothing is drawn there until the next outline)
          const embryo = embryoPose({ works, t: since[i] ?? 0, every }, growing);
          return { x: s.x, z: s.z, out: parts.cloneOut?.(i) ?? 0, swell: pose.swell, kick: pose.kick, door: pose.door, lift: pose.lift, lights: pose.lights, liquid: pose.liquid, flow: pose.flow, helix: pose.helix, stars: pose.stars, fizz: works ? now : undefined, embryo };
        }),
      );
    },
  };
}
