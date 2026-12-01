// The cloning machine's capsules on its roof: one for each of its levels, and each one is the
// second level's cloning machine itself, smaller (the same model, glass, pale blue liquid, lamb
// in it, lights and tuft of wool: ../../level2/capsule-view.ts draws them; nothing of the second
// level is changed). They stand two abreast on three steps, the fifth alone on the top one, so
// every one is seen over the one before it.
//
// They take turns: the lamb that comes out of the pipe was in the capsule whose turn it was. A
// lamb is first an outline in the liquid, then whole, afloat and asleep; a moment before its turn
// the board under it takes it down into the base; as it comes out of the pipe the capsule's
// lights flash, stars fly, it springs tall once, and it starts on the next. One that waits for
// room in the trough holds its lamb down.
//
// podSpots and podPose are plain numbers.
import { DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../../config/tune';
import { popAt } from '../../factory/stage';
import type { PopTiming } from '../../factory/stage';
import { FLASH_TIME } from '../../level2/busy';
import { MODEL, MODEL_TRIM } from '../../level2/capsule-shapes';
import { buildCapsules } from '../../level2/capsule-view';
import type { CapsuleMaterials, CapsuleView, CloneAt } from '../../level2/capsule-view';
import { embryoNumbers, embryoPose, OUTLINE_AT } from '../../level2/embryo';
import type { EmbryoNumbers, EmbryoPose } from '../../level2/embryo';
import { bubbleMaterial } from '../../level2/embryo-shapes';
import { CREAM_SHIFT, modelMaterial, PAINT, PROP_FILES, withUnit } from '../../level2/props-models';
import { loadModelFile } from '../../props/factory-models';
import { bounce, clamp01, track } from '../../stations/curves';

/** A capsule's depth (front to back) and its height to the top of its hood, as shares of its length (the model's own: ../../level2/capsule-shapes.ts). */
export const POD_DEEP = (2 * MODEL.front) / MODEL.long;
export const POD_HIGH = 0.86 / MODEL.long;

/** The steps the capsules stand on: the first so high over the roof's slab, each next one so much higher. */
export const STEP = { first: 0.25, rise: 0.6 };

export interface PodSpot {
  x: number;
  z: number;
  /** Which step it stands on (0: the front one). */
  step: number;
}

/**
 * Where the capsules stand on the roof, in the order they are bought: `n` of them `long` each,
 * two abreast about the house's middle `x`, the front pair's middle `back` m in from the roof's
 * front edge `front`, each pair behind a step back; an odd last one alone in the middle of its step.
 */
export function podSpots(x: number, front: number, back: number, n: number, long: number): PodSpot[] {
  const side = long / 2 + 0.12;
  const gap = podRowGap(long);
  return Array.from({ length: n }, (_, i): PodSpot => {
    const step = Math.floor(i / 2);
    const alone = i === n - 1 && n % 2 === 1;
    return { x: alone ? x : x + (i % 2 === 0 ? -side : side), z: front - back - step * gap, step };
  });
}

/** From one row of capsules to the next behind it. */
export const podRowGap = (long: number): number => POD_DEEP * long + 0.35;

/** How a capsule works (tune level3feel.pod*). */
export interface PodNumbers {
  /** The lamb is whole by this share of its round. */
  wholeBy: number;
  /** The board takes it down in so long (s) before its turn. */
  sink: number;
  /** As its lamb comes out it springs this much taller, over so long (s). */
  pop: number;
  popTime: number;
  /** The liquid drops to this share as the lamb goes, and is full again in so long (s). */
  liquidLow: number;
  refill: number;
  /** Bubbles in the liquid, the lamb in it, the points of light and the stars: each can be left out. */
  bubbles: boolean;
  lamb: boolean;
  sparks: boolean;
}

export function podNumbers(tune: Tune): PodNumbers {
  const num = (k: string): number => tune.get(`level3feel.${k}` as 'level3feel.podWholeBy');
  const on = (k: string): boolean => tune.get(`level3feel.${k}` as 'level3feel.podBubbles');
  return { wholeBy: num('podWholeBy'), sink: num('podSink'), pop: num('podPop'), popTime: num('podPopTime'), liquidLow: num('podLiquidLow'), refill: num('podRefill'), bubbles: on('podBubbles'), lamb: on('podLamb'), sparks: on('podSparks') };
}

/** A capsule now. */
export interface PodNow {
  /** Seconds since its last lamb came out (it began its round then), and how long a round is. */
  t: number;
  round: number;
  /** Its turn is next and its lamb is due in so many seconds; null: not next, or not known. */
  due: number | null;
  /** Its turn is next and its lamb waits for room in the trough. */
  held: boolean;
  /** The clock its bubbles and its lamb's bobbing go by (s). */
  now: number;
}

/** The lamb begins as an outline so long (s) into a round (the board is up again by then). */
const LAMB_FROM = 0.45;
/** On the second level's clock a lamb is whole at this time (s) of a round this long with no wind-up: ours is laid on it. */
const THEIR_ROUND = 10;
const THEIR_WHOLE = 0.6;
/** The board stays down so long (s) after the lamb is gone, and is up again so much later. */
const BOARD_STAYS = 0.12;
const BOARD_BACK = 0.3;
const STAR_TIME = 0.6;
const LIGHT_POP = 0.4;
const smooth = (u: number): number => {
  const x = clamp01(u);
  return x * x * (3 - 2 * x);
};

/** What is drawn of a capsule now (the second level's own words for it: ../../level2/capsule-view.ts CloneAt, without where it stands). */
export function podPose(m: PodNow, n: PodNumbers, lamb: EmbryoNumbers): Omit<CloneAt, 'x' | 'z' | 'out'> {
  const t = Math.max(0, m.t);
  const round = Math.max(1, m.round);
  const u = clamp01(t / round);
  // the board: down as its turn comes (and held down while its lamb waits), down still for a beat after, then up
  const going = m.held ? 1 : m.due !== null ? smooth(1 - m.due / Math.max(n.sink, 1e-6)) : 0;
  const lift = Math.max(going, 1 - smooth((t - BOARD_STAYS) / BOARD_BACK));
  // the lamb: an outline from LAMB_FROM, whole by wholeBy of the round (at the latest half a second after it began), then afloat
  let embryo: EmbryoPose | null = null;
  const wholeAt = Math.max(LAMB_FROM + 0.5, n.wholeBy * round);
  if (n.lamb && t >= LAMB_FROM) {
    const theirs = t < wholeAt ? OUTLINE_AT + ((t - LAMB_FROM) / (wholeAt - LAMB_FROM)) * (THEIR_WHOLE * THEIR_ROUND - OUTLINE_AT) : THEIR_WHOLE * THEIR_ROUND + (t - wholeAt);
    const e = embryoPose({ works: true, t: Math.min(theirs, THEIR_ROUND - 0.01), every: THEIR_ROUND }, { ...lamb, fillFrom: THEIR_WHOLE, lambBy: THEIR_WHOLE, wind: 0 });
    // (not filled from below: that is cut at a height on the map, and these stand on a roof. An outline, then all of it at once.)
    if (e) embryo = { ...e, solidTo: Infinity, lamb: t >= wholeAt ? 1 : 0 };
  }
  // its three lights come on one by one as the round goes, and flash together as the lamb comes out
  const lights = [0.25, 0.5, 0.75].map((from) => {
    const since = t - from * round;
    return since >= 0 ? 1 + 0.6 * track(since, [[0, 0], [0.3 * LIGHT_POP, 1, 'out'], [LIGHT_POP, 0, 'both']]) : 0;
  });
  if (t < FLASH_TIME && Number.isFinite(m.t)) lights.fill(1 + 0.6 * track(t, [[0, 0], [0.14 * FLASH_TIME, 1, 'out'], [0.4 * FLASH_TIME, 1], [0.85 * FLASH_TIME, 0, 'both']]));
  // springs tall as the lamb goes (our bounce), a little wider while it is taken down
  const pop = bounce(t, n.popTime, 0, n.pop).size;
  return {
    swell: (1 + 0.04 * going) / pop,
    kick: 0,
    door: 0,
    lift,
    lights,
    liquid: track(t, [[0, n.liquidLow], [0.1, n.liquidLow], [0.1 + n.refill, 1, 'back']]),
    flow: n.sparks ? clamp01((t - 0.05) / Math.max(LAMB_FROM, 1e-6)) : 0,
    helix: u,
    stars: n.sparks && t < STAR_TIME && Number.isFinite(m.t) ? t / STAR_TIME : -1,
    fizz: n.bubbles ? m.now : undefined,
    embryo,
  };
}

/** Whose turn it is and how far each is into its round. */
export interface PodTurns {
  /** Seconds since each one's last lamb. */
  t: number[];
  /** The one whose lamb comes out next. */
  next: number;
}

/** `have` capsules as they are when the page opens or one is bought: their rounds spread evenly, the first one's lamb due next. */
export function podTurnsFor(have: number, round: number): PodTurns {
  // (none as if its lamb had only just gone: no flash, no stars at the start)
  return { t: Array.from({ length: have }, (_, i) => Math.max(1, round * (1 - (i + 1) / have))), next: 0 };
}

/** The turns `dt` later; `out`: a lamb came out of the pipe now (the next one's: it starts again, and the one after it is next). */
export function podTurnsStep(p: PodTurns, dt: number, out: boolean): PodTurns {
  const t = p.t.map((v) => v + dt);
  if (!out || t.length === 0) return { t, next: p.next };
  t[p.next] = 0;
  return { t, next: (p.next + 1) % t.length };
}

export interface ClonePods {
  /** Every model is in (or could not be read: then nothing is drawn). */
  readonly loaded: boolean;
  /**
   * `have`: how many capsules there are now; `out`: a lamb came out of the pipe this frame;
   * `every`: seconds from one lamb to the next; `left`: seconds to the next one; `held`: it waits for room.
   */
  step(dt: number, now: number, have: number, out: boolean, every: number, left: number, held: boolean): void;
}

/** `spots`: where each stands and how high its foot is (in the order bought); `long`: how long each is drawn (m). */
export function buildClonePods(scene: Object3D, tune: Tune, spots: readonly { x: number; y: number; z: number }[], long: number, pop: PopTiming): ClonePods {
  const l2 = (k: string): number => tune.get(`level2Models.${k}` as 'level2Models.cloneWide');
  const root = new Group();
  root.name = 'level3-clone-pods';
  scene.add(root);
  // (each one's own holder: it is as small as `long` makes it, and springs up when it is bought.
  // Named as the vats they stand in for were: what counts them still does.)
  const holders = spots.map((s, i) => {
    const g = new Group();
    g.name = `level3-clone-vat-${i}`;
    g.position.set(s.x, s.y, s.z);
    g.visible = false;
    root.add(g);
    return g;
  });
  const views: (CapsuleView | null)[] = spots.map(() => null);
  /**
   * A capsule's small moving things, to leave out of the picture when they are switched off (not
   * drawn at all then, not only made too small to see): the second level draws each kind as so
   * many copies of one shape (its capsule-view.ts: 8 bubbles, 5 points of light, 6 stars).
   */
  const SMALL: Record<number, 'bubbles' | 'sparks'> = { 8: 'bubbles', 5: 'sparks', 6: 'sparks' };
  const small: { mesh: InstancedMesh; kind: 'bubbles' | 'sparks' }[][] = spots.map(() => []);
  const since: number[] = spots.map(() => Infinity);

  // what the second level makes its machines of (./../level2/props-models.ts buildPropModels), made here again from its own makers
  const glass = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const shine = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const dark = new MeshBasicMaterial();
  const bubble = bubbleMaterial();
  const cream = modelMaterial(tune, null, ['cloneBody']);
  const grey = modelMaterial(tune, null, ['fence']);
  cream.set({ rampShift: CREAM_SHIFT });
  const bodyFrame = { value: new Matrix4() };
  const body = modelMaterial(tune, null, PAINT.clone, 'paint', { glsl: MODEL_TRIM, frame: bodyFrame });
  body.set({ rampShift: CREAM_SHIFT });
  const look = (): void => {
    bubble.set({ colour: tune.get('level2Models.bubble'), fill: l2('bubbleOpacity'), rim: l2('bubbleRim'), sharp: l2('bubbleRimSharp') });
    dark.color.set(tune.get('level2Models.doorDark'));
    glass.color.set(tune.get('level2Models.glass'));
    glass.opacity = l2('glassOpacity');
    shine.color.set(tune.get('level2Models.glassShineColor'));
    shine.opacity = l2('glassShine');
    const k = MODEL.long / l2('cloneWide');
    bodyFrame.value.makeRotationY(Math.PI / 2).scale(new Vector3(k, k, k));
  };
  look();
  tune.onChange((path) => {
    if (path.startsWith('level2Models.')) look();
  });
  const mats: CapsuleMaterials = { body: body.material, cream: cream.material, grey: grey.material, glass, shine, bubble: bubble.material, dark };

  let loaded = false;
  let model: Awaited<ReturnType<typeof loadModelFile>> | null = null;
  void loadModelFile(`level2/${PROP_FILES.clone}`)
    .then((m) => {
      model = m;
    })
    .catch(() => {})
    .finally(() => {
      loaded = true;
    });

  let turns: PodTurns = { t: [], next: 0 };
  let had = -1;
  return {
    get loaded() {
      return loaded;
    },
    step(dt, now, have, out, every, left, held) {
      const n = Math.max(0, Math.min(spots.length, have));
      const round = Math.max(0.2, every) * Math.max(1, n);
      if (n !== turns.t.length) turns = podTurnsFor(n, round);
      else turns = podTurnsStep(turns, dt, out);
      if (!model) return;
      const numbers = podNumbers(tune);
      const lamb = embryoNumbers(l2);
      // (as small as its length here against the second level's)
      const size = long / l2('cloneWide');
      holders.forEach((g, i) => {
        const here = i < n;
        // a new one springs up out of the roof
        if (here && had >= 0 && i >= had) since[i] = 0;
        else since[i] += dt;
        g.visible = here;
        if (!here) return;
        const view = (views[i] ??= buildCapsules(tune, g, mats, model!.geometry, withUnit));
        const p = popAt(since[i] + pop.swapOut, pop).next ?? { xz: 1, y: 1, turn: 0 };
        g.scale.set(size * p.xz, size * p.y, size * p.xz);
        g.rotation.y = p.turn;
        const mine = i === turns.next;
        view.lay([{ x: 0, z: 0, out: 0, ...podPose({ t: turns.t[i], round, due: mine && !held ? left : null, held: mine && held, now }, numbers, lamb) }]);
        if (small[i].length === 0) {
          g.traverse((o) => {
            const kind = o instanceof InstancedMesh ? SMALL[o.instanceMatrix.count] : undefined;
            if (kind) small[i].push({ mesh: o as InstancedMesh, kind });
          });
        }
        for (const it of small[i]) it.mesh.visible = numbers[it.kind];
      });
      had = n;
    },
  };
}
