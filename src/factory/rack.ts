// The feeding rack: a low trough of hay with a row of slots behind it. Let a sheep go over a free
// slot (a white ring shows which one) and it drops into it, facing the camera over the hay: it
// stays there and eats on (from a feed that never runs out, tune factory.feed times as fast as on
// grass, so its wool grows that much faster), a note popping over it now and then. Pick it up
// again and it is free.
import { BoxGeometry, Group, Mesh } from 'three';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { putDown } from '../sheep/anim';
import type { GrabFx } from '../sheep/fx';
import type { SheepHandle } from '../sheep/index';
import { NOTE } from '../sheep/moments';
import type { Moments } from '../sheep/moments';
import { slotNear, slotSpots, smooth } from './rules';

/** How far behind the trough (towards the back of the map) a sheep in a slot stands, metres. */
export const SLOT_BACK = 1.05;

interface Fall {
  id: number;
  slot: number;
  t: number;
  fromX: number;
  fromZ: number;
  fromLift: number;
}

export interface Rack {
  /** Where each slot's sheep stands, on the map. */
  spots(): [number, number][];
  /** The sheep in each slot (null: free). */
  readonly sheepIn: readonly (number | null)[];
  over(x: number, z: number, seeX: number, seeZ: number): number | null;
  hover(id: number | null, x: number, z: number): void;
  take(id: number, x: number, z: number, lift: number): void;
  has(id: number): boolean;
  /** Put a sheep straight into a slot (tests). */
  put(id: number, slot: number): boolean;
  beforeStep(dt: number): void;
  step(dt: number, now: number): void;
}

export function buildRack(ctx: Ctx, deps: { sheep: SheepHandle; fx: GrabFx; moments: Moments }): Rack {
  const { scene, tune, bus } = ctx;
  const { sheep, fx, moments } = deps;
  const get = tune.get.bind(tune);
  const wood = createToon(tune, { ...PLAIN_LOOK, light: get('rocks.wood'), mid: get('rocks.wood'), dark: get('rocks.woodShade') });
  const hay = createToon(tune, { ...PLAIN_LOOK, light: get('factory.hay'), mid: get('factory.hay'), dark: get('factory.hayShade') });

  const root = new Group();
  root.name = 'feeding-rack';
  addToScene(scene, root, { cast: true });
  let slots: (number | null)[] = [];
  const falls: Fall[] = [];

  const spots = (): [number, number][] => slotSpots(get('factory.rackX'), get('factory.rackZ') - SLOT_BACK, get('factory.slots'), get('factory.slotGap'));

  const build = (): void => {
    root.children.forEach((c) => (c as Mesh).geometry.dispose());
    root.clear();
    const n = Math.max(1, Math.round(get('factory.slots')));
    const gap = get('factory.slotGap');
    const long = n * gap;
    const x = get('factory.rackX');
    const z = get('factory.rackZ');
    // The trough: a long low box, hay heaped in it, a post at each end and between the slots.
    const trough = new Mesh(new BoxGeometry(long, 0.32, 0.6), wood.material);
    trough.position.set(x, 0.16, z);
    const fill = new Mesh(new BoxGeometry(long - 0.16, 0.16, 0.46), hay.material);
    fill.position.set(x, 0.36, z);
    addToScene(root, trough, { cast: true });
    addToScene(root, fill, { cast: false });
    for (let i = 0; i <= n; i++) {
      const post = new Mesh(new BoxGeometry(0.12, 0.62, 0.12), wood.material);
      post.position.set(x + (i - n / 2) * gap, 0.31, z - 0.36);
      addToScene(root, post, { cast: true });
    }
    // A few tufts of hay sticking up, so it reads as hay.
    for (let i = 0; i < n * 3; i++) {
      const tuft = new Mesh(new BoxGeometry(0.22, 0.12, 0.2), hay.material);
      tuft.position.set(x - long / 2 + 0.25 + ((i + 0.5) / (n * 3)) * (long - 0.5), 0.47 + 0.03 * Math.sin(i * 2.1), z + 0.1 * Math.sin(i * 1.3));
      tuft.rotation.y = i * 0.7;
      addToScene(root, tuft, { cast: false });
    }
    const keep = slots;
    slots = Array.from({ length: n }, (_, i) => keep[i] ?? null);
  };
  build();
  tune.onChange((path) => {
    if (path === 'factory.rackX' || path === 'factory.rackZ' || path === 'factory.slots' || path === 'factory.slotGap') build();
    if (path === 'factory.hay' || path === 'factory.hayShade') hay.set({ light: get('factory.hay'), mid: get('factory.hay'), dark: get('factory.hayShade') });
  });

  // A sheep picked up out of its slot (the sim lets it go on hold) frees the slot.
  bus.on('sheep:grab', ({ id }) => {
    const i = slots.indexOf(id);
    if (i >= 0) slots[i] = null;
  });

  const free = (i: number): boolean => slots[i] === null && !falls.some((f) => f.slot === i);
  let hoverSlot = -1;
  let cue = 0;
  const noteAt = new Map<number, number>();

  const seat = (id: number, slot: number): void => {
    const [sx, sz] = spots()[slot];
    const sim = sheep.sim;
    sim.release(id, sx, sz);
    sim.pin(id, sx, sz, 0, get('factory.feed'));
    slots[slot] = id;
    const a = sheep.animOf(id);
    if (a) {
      a.cueOn = false;
      putDown(a, sheep.look);
    }
    bus.emit('sheep:drop', { id });
  };

  return {
    spots,
    get sheepIn() {
      return slots;
    },
    over(x, z, seeX, seeZ) {
      const all = spots();
      const reach = get('factory.slotReach');
      let best: number | null = null;
      for (const [px, pz] of [
        [x, z],
        [seeX, seeZ],
      ]) {
        const i = slotNear(all, px, pz, reach, free);
        if (i >= 0) {
          const d = Math.hypot(px - all[i][0], pz - all[i][1]);
          if (best === null || d < best) best = d;
        }
      }
      return best;
    },
    hover(id, x, z) {
      hoverSlot = id === null ? -1 : slotNear(spots(), x, z, Infinity, free);
    },
    take(id, x, z, lift) {
      const slot = slotNear(spots(), x, z, Infinity, free);
      if (slot < 0) {
        // (no free slot after all: down where it is)
        sheep.sim.release(id, x, z);
        return;
      }
      falls.push({ id, slot, t: 0, fromX: x, fromZ: z, fromLift: lift });
    },
    has(id) {
      return falls.some((f) => f.id === id);
    },
    put(id, slot) {
      if (!(slot >= 0 && slot < slots.length) || !free(slot) || !sheep.sim.get(id)) return false;
      sheep.sim.hold(id);
      seat(id, slot);
      return true;
    },
    beforeStep(dt) {
      // A sheep that went away (into the machine, merged) or was moved off by hand frees its slot.
      for (let i = 0; i < slots.length; i++) {
        const id = slots[i];
        if (id !== null && (!sheep.sim.get(id) || !sheep.sim.pinned(id))) slots[i] = null;
      }
      const T = get('factory.slotFall');
      for (const f of [...falls]) {
        f.t += dt;
        const u = Math.min(1, f.t / Math.max(T, 1e-3));
        const [sx, sz] = spots()[f.slot];
        const e = smooth(Math.min(1, u * 1.3));
        sheep.sim.carry(f.id, f.fromX + (sx - f.fromX) * e, f.fromZ + (sz - f.fromZ) * e);
        const a = sheep.animOf(f.id);
        if (a) a.lift = f.fromLift * (1 - u * u);
        if (u >= 1) {
          falls.splice(falls.indexOf(f), 1);
          if (sheep.sim.get(f.id)) seat(f.id, f.slot);
        }
      }
    },
    step(dt, now) {
      cue += ((hoverSlot >= 0 ? 1 : 0) - cue) * (1 - Math.exp(-dt * 20));
      const all = spots();
      const at = hoverSlot >= 0 ? all[hoverSlot] : null;
      if (at) fx.ring(at[0], at[1], 0.85, cue, now);
      else fx.ring(0, 0, 0, 0, now);
      // Now and then a note over a sheep that is eating.
      const every = get('factory.noteEvery');
      for (const id of slots) {
        if (id === null || !(every > 0)) continue;
        const s = sheep.sim.get(id);
        if (!s) continue;
        const next = noteAt.get(id) ?? now + every * (0.4 + 0.6 * ((id * 0.618) % 1));
        if (now >= next) {
          if (s.state === 'Graze') moments.icon(NOTE, s.x + 0.25, sheep.topOf(id) + 0.35, s.z + 0.3, tune.get('sheepMotion.iconSize'), 1.1);
          noteAt.set(id, now + every * (0.75 + 0.5 * ((now * 7.31 + id) % 1)));
        } else noteAt.set(id, next);
      }
    },
  };
}
