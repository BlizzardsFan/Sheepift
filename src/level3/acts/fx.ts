// The bits that fly at the third level's big moments: the first level's own (../../sheep/moments.ts:
// a ring, a star and bits of wool as a layer grows; a cloud of wool balls), drawn as big as for a
// sheep tune level3actFx.scale times the size of the one there (the ring, the star and the bits
// growScale of that). Each machine's moment has its own mix, so a line does not show the same thing
// three times a beat: the needle a ring, a star and bits of wool (it grows, as the first level's);
// the spray a ring and more bits, no star (its wool bursts out); the rollers bits only, no ring and
// no star (the wool is taken off); the rollers' press shutting on the block of wool a smaller ring,
// star and bits (the first level's barber pop, smaller: level3juice.press*). The lines all work in one beat; so that four lines do not flash at
// once, a line's bits come level3actFx.stagger s after the line before's.
//
// And the canning machine's own: a puff of smoke out of a chimney as a sheep is canned (deep
// purple grey, as the floor's shadows are), and a little puff of steam at each knock inside.
import { Group, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Tune } from '../../config/tune';
import type { Ctx } from '../../main';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import { buildMoments } from '../../sheep/moments';
import type { Moments } from '../../sheep/moments';
import { sceneSound } from '../../audio/ui';

/**
 * Whose moment it is: which mix of ring, star and bits (`reveal`: the bare sheep out of the rollers,
 * a star and a few bits; `press`: the rollers' press shutting on a block of wool).
 */
export type FxKind = 'needle' | 'spray' | 'rollers' | 'reveal' | 'press';

/**
 * How big a press pop is drawn when `others` pops on other lines came in the crowd window before it:
 * `crowd` (0..1) times as big for each, never below a third.
 */
export function crowdShare(others: number, crowd: number): number {
  return Math.max(1 / 3, Math.max(0, Math.min(1, crowd)) ** Math.max(0, others));
}

export interface Level3Fx {
  /**
   * A sheep `width` m across on line `line`, its middle at (x, y, z), changed by `kind`'s machine:
   * its mix of ring, star and bits of wool; the star at `top` m up (over its head, clear of it), or
   * over the ring; `ring`: the ring this many metres across (round the sheep), else as wide as the
   * moments make it for `width`; `aside`: the star this far off its middle (x, z metres), else as
   * starAt has it.
   */
  grow(line: number, x: number, y: number, z: number, width: number, seed: number, top?: number, kind?: FxKind, ring?: number, aside?: { x: number; z: number }): void;
  /** Only `count` bits of wool flying out of a sheep `width` m across at (x, y, z) (no ring, no star), for line `line`. */
  bits(line: number, x: number, y: number, z: number, width: number, seed: number, count: number): void;
  /** A cloud of wool `width` m across at (x, y, z), for line `line`. */
  cloud(line: number, x: number, y: number, z: number, width: number, seed: number): void;
  /** A puff of dark smoke up out of a chimney's mouth at (x, y, z), now (line `line`'s: it is not put off). */
  smoke(line: number, x: number, y: number, z: number, seed: number): void;
  /** A little puff of white steam `size` m across at (x, y, z), now. */
  puff(line: number, x: number, y: number, z: number, size: number): void;
}

/**
 * Where a big moment's star is: `top` m up, over the sheep's middle (x, z), but for the needle and
 * the spray out to the side away from the machine (they stand behind the belt: level3actFx
 * starAsideX / starAsideZ), so it is not drawn over the syringe or the nozzle; `aside` instead
 * when it is given.
 */
export function starAt(tune: Tune, kind: FxKind, x: number, _y: number, z: number, top: number, aside?: { x: number; z: number }): { x: number; y: number; z: number } {
  const off = aside ?? (kind === 'needle' || kind === 'spray' ? { x: tune.get('level3actFx.starAsideX'), z: tune.get('level3actFx.starAsideZ') } : { x: 0, z: 0 });
  return { x: x + off.x, y: top, z: z + off.z };
}

/** A ball of smoke or steam in the air. */
interface Ball {
  at: number;
  x: number;
  y: number;
  z: number;
  /** Where it drifts to by the end, and how far up. */
  dx: number;
  dz: number;
  up: number;
  size: number;
  life: number;
  /** Seconds to its biggest. */
  grow: number;
  /** Its size on its first frame, and at its biggest, as shares of `size`; and the share of its life it keeps its size. */
  from: number;
  over: number;
  hold: number;
  /** How quickly it goes up at first: up as 1 - e^(-rise u). */
  rise: number;
}

/**
 * A ball `age` s old: where it is (as an offset from where it set off) and how big. Up quickly,
 * slower as it goes (as against the air: 1 - e^(-rise u), u its share of its life). Big from its first
 * frame (`from` of its size), past its size (`over`) in `grow` s and back to it as long again; so
 * till `hold` of its life, solid; then shrinking away as 1 - ((u - hold) / (1 - hold))².
 */
export function ballAt(b: Ball, age: number): { x: number; y: number; z: number; size: number } | null {
  if (!(age >= 0) || age >= b.life) return null;
  const u = age / b.life;
  const rise = Math.max(0.1, b.rise);
  const go = (1 - Math.exp(-rise * u)) / (1 - Math.exp(-rise));
  const g = Math.max(1e-3, b.grow);
  let k: number;
  if (age < g) k = b.from + (b.over - b.from) * (age / g);
  else if (age < 2 * g) k = b.over + (1 - b.over) * ((age - g) / g);
  else if (u < b.hold) k = 1;
  else k = 1 - ((u - b.hold) / Math.max(1e-3, 1 - b.hold)) ** 2;
  return { x: b.dx * go, y: b.up * go, z: b.dz * go, size: Math.max(0, b.size * k) };
}

const made = new WeakMap<object, Level3Fx>();

/** tune as the first level's moments read it, but with some of their numbers set otherwise. */
function withOverrides(tune: Tune, over: Readonly<Record<string, () => number>>): Tune {
  return new Proxy(tune, {
    get(target, prop, receiver) {
      if (prop === 'get') return (path: string) => (over[path] ? over[path]() : target.get(path as 'sheepMotion.growMotes'));
      const v = Reflect.get(target, prop, receiver) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

export function level3Fx(ctx: Ctx): Level3Fx {
  const had = made.get(ctx.scene);
  if (had) return had;
  const { tune, scene, time } = ctx;
  // (in a group of their own, not drawn at all while nothing is in the air: no draw calls when idle)
  const holder = new Group();
  holder.name = 'level3-fx';
  scene.add(holder);
  const mixes: Record<FxKind, Moments> = {
    needle: buildMoments(holder, tune),
    spray: buildMoments(holder, withOverrides(tune, { 'sheepMotion.starSize': () => 0, 'sheepMotion.growMotes': () => tune.get('level3actFx.sprayMotes') })),
    rollers: buildMoments(holder, withOverrides(tune, { 'sheepMotion.starSize': () => 0, 'sheepMotion.ringSize': () => 0, 'sheepMotion.growMotes': () => tune.get('level3actFx.rollerMotes') })),
    reveal: buildMoments(holder, withOverrides(tune, { 'sheepMotion.ringSize': () => 0, 'sheepMotion.growMotes': () => tune.get('level3actRoller.revealBits') })),
    press: buildMoments(
      holder,
      withOverrides(tune, {
        'sheepMotion.starSize': () => tune.get('sheepMotion.starSize') * tune.get('level3juice.pressStar'),
        'sheepMotion.ringSize': () => tune.get('sheepMotion.ringSize') * tune.get('level3juice.pressRing'),
        'sheepMotion.growMotes': () => tune.get('level3juice.pressMotes'),
      }),
    ),
  };
  /** When each line's press last popped (game time). */
  const pressed = new Map<number, number>();
  // the canning machine's smoke and steam: soft balls (one mesh each, as many as four lines can
  // have in the air at once)
  const ballMesh = (light: string, mid: string, dark: string, most: number): InstancedMesh => {
    const m = new InstancedMesh(new IcosahedronGeometry(1, 2), createToon(tune, { ...PLAIN_LOOK, light, mid, dark }).material, most);
    m.count = 0;
    m.frustumCulled = false;
    holder.add(m);
    return m;
  };
  // (the knocks' little puffs are the same smoke: one mesh for both)
  const smokeMesh = ballMesh(tune.get('level3actCanner.smokeLight'), tune.get('level3actCanner.smokeMid'), tune.get('level3actCanner.smokeDark'), 4 * 2 * 12 * 2);
  smokeMesh.name = 'level3-canner-smoke';
  const smokes: Ball[] = [];
  const C = (k: string): number => tune.get(`level3actCanner.${k}` as 'level3actCanner.smokeGap');
  const curve = (): Pick<Ball, 'from' | 'over' | 'hold' | 'rise'> => ({ from: C('smokeFrom'), over: C('smokeOver'), hold: C('smokeHold'), rise: C('smokeRise') });
  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s3 = new Vector3();
  const drawBalls = (list: Ball[], mesh: InstancedMesh, now: number): number => {
    let k = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      const at = ballAt(b, now - b.at);
      if (!at) {
        if (now - b.at >= b.life) list.splice(i, 1);
        continue;
      }
      if (k >= mesh.instanceMatrix.count) continue;
      mesh.setMatrixAt(k++, m4.compose(p.set(b.x + at.x, b.y + at.y, b.z + at.z), q, s3.setScalar(Math.max(1e-3, at.size / 2))));
    }
    mesh.count = k;
    mesh.visible = k > 0;
    mesh.instanceMatrix.needsUpdate = true;
    return k;
  };
  // (bits only, as many as asked for each time)
  let bitCount = 3;
  const bitsOnly = buildMoments(holder, withOverrides(tune, { 'sheepMotion.starSize': () => 0, 'sheepMotion.ringSize': () => 0, 'sheepMotion.growMotes': () => bitCount }));
  const all = [...Object.values(mixes), bitsOnly];
  const k = (): number => tune.get('level3actFx.scale');
  /** Bits to come, at game time `at`. */
  const queue: { at: number; go: () => void }[] = [];
  const later = (line: number, go: () => void): void => {
    const wait = Math.max(0, line) * tune.get('level3actFx.stagger');
    if (wait <= 0) {
      holder.visible = true;
      go();
    } else queue.push({ at: time.now + wait, go });
  };
  time.onTick((dt, now) => {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].at > now) continue;
      holder.visible = true;
      queue[i].go();
      queue.splice(i, 1);
    }
    let count = 0;
    for (const m of all) {
      m.step(dt);
      count += m.count;
    }
    count += drawBalls(smokes, smokeMesh, now) + smokes.length;
    holder.visible = count > 0 || queue.length > 0;
  });
  const fx: Level3Fx = {
    grow: (line, x, y, z, width, seed, top, kind = 'needle', ring, aside) =>
      later(line, () => {
        // (the moments' ring is drawn about half sheepMotion.ringSize times the size they are given
        // across, measured on the page)
        let w = ring !== undefined ? ring / Math.max(0.1, 0.5 * tune.get('sheepMotion.ringSize')) : width * k() * tune.get('level3actFx.growScale');
        if (kind === 'press') {
          // (other lines' pops just before this one: this one smaller, so they do not run together)
          const window = tune.get('level3juice.pressCrowdWindow');
          let others = 0;
          for (const [l, at] of pressed) if (l !== line && time.now - at <= window + 1e-9) others++;
          pressed.set(line, time.now);
          sceneSound('l3-press');
          // (counted where pictures and tests of the page can read it)
          holder.userData.pressPops = ((holder.userData.pressPops as number | undefined) ?? 0) + 1;
          w *= tune.get('level3juice.pressSize') * crowdShare(others, tune.get('level3juice.pressCrowd'));
        }
        mixes[kind].grow(x, y, z, w, seed, starAt(tune, kind, x, y, z, top ?? y + 0.5 * w, aside));
      }),
    bits: (line, x, y, z, width, seed, count) =>
      later(line, () => {
        bitCount = count;
        const w = width * k() * tune.get('level3actFx.growScale');
        bitsOnly.grow(x, y, z, w, seed, { x, y: y + 0.5 * w, z });
      }),
    cloud: (line, x, y, z, width, seed) => later(line, () => mixes.needle.cloud(x, y, z, width * k(), seed)),
    smoke: (_line, x, y, z, seed) => {
      // (a cloud of three bumps from its first frame: the middle ball rising a little slower, the
      // rest set off round it and drifting apart; then a tail of two little balls up the same way)
      const n = Math.max(1, Math.round(C('smokeBalls')));
      const lo = C('smokeSmall');
      const hi = C('smokeBig');
      const spread = C('smokeSpread');
      const up = C('smokeUp');
      const r = (i: number, v: number): number => {
        const h = Math.sin(seed * 12.9898 + i * 78.233 + v * 37.719) * 43758.5453;
        return h - Math.floor(h);
      };
      const turn = r(0, 9) * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const middle = i === 0;
        // (the others evenly round the middle one, a little off even)
        const a = turn + ((i - 1) / Math.max(1, n - 1)) * Math.PI * 2 + (r(i, 1) - 0.5) * 0.6;
        const off = middle ? 0 : C('smokeStartOff');
        smokes.push({
          at: time.now + i * C('smokeGap'),
          x: x + Math.cos(a) * off,
          y: y + (middle ? 0 : (r(i, 5) * 2 - 1) * C('smokeStartHigh')),
          z: z + Math.sin(a) * off,
          dx: Math.cos(a) * spread * (0.3 + 0.7 * r(i, 2)) * (middle ? 0.2 : 1),
          dz: Math.sin(a) * spread * (0.3 + 0.7 * r(i, 2)) * (middle ? 0.2 : 1),
          up: up * (middle ? C('smokeMiddleUp') : 0.85 + 0.3 * r(i, 3)),
          size: middle ? C('smokeMiddle') : lo + (hi - lo) * r(i, 4),
          life: C('smokeLife'),
          grow: C('smokeGrow'),
          ...curve(),
        });
      }
      for (const k of [1, 2]) {
        const size = C(`smokeTail${k}`);
        if (size <= 0) continue;
        smokes.push({ at: time.now + C(`smokeTailAt${k}`), x, y, z, dx: 0, dz: 0, up, size, life: C('smokeTailLife'), grow: C('smokeGrow'), ...curve() });
      }
      holder.visible = true;
    },
    puff: (_line, x, y, z, size) => {
      // (two balls: one, and a smaller one beside it)
      const ball = (dx: number, s: number): Ball => ({ at: time.now, x: x + dx, y, z, dx: 0, dz: 0, up: C('knockSmokeUp'), size: s, life: C('knockSmokeLife'), grow: C('knockSmokeGrow'), ...curve() });
      smokes.push(ball(0, size));
      if (C('knockPair') > 0) smokes.push(ball(C('knockPairOff'), size * C('knockPair')));
      holder.visible = true;
    },
  };
  made.set(scene, fx);
  return fx;
}
