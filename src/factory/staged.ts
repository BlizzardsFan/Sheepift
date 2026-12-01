// One thing of the cannery that comes in and is swapped as the stage goes on (?dev=factory): the
// machine, the pen or the feeding rack, each in an early, a mid and a late model. A swap is our
// bounce: the old one is pressed down and gone, the new one springs up past its size and settles
// with a wobble (./stage.ts popAt), a ring, a star and a little dust where it lands.
import { Group, Mesh, Vector3 } from 'three';
import type { Texture } from 'three';

const at = new Vector3();
import type { Tune } from '../config/tune';
import { FACTORY_AGES } from '../props/factory-models';
import type { FactoryAge, FactoryModel, FactoryModels, FactoryProp } from '../props/factory-models';
import { factoryMaterial } from '../props/factory-models';
import type { Moments } from '../sheep/moments';
import { popAt, popLength } from './stage';
import type { PopTiming } from './stage';

export interface Staged {
  /** Its name in tune stage (stage.<key>Size, ...) and the scene. */
  readonly key: string;
  readonly prop: FactoryProp;
  /** Put this where the thing stands (the middle of its foot) and turn it; it holds the models. */
  readonly group: Group;
  /** The age standing now (the new one, from the moment of a swap); null = none. */
  readonly age: FactoryAge | null;
  /** Game time of the last swap (or coming in, or going), -Infinity before any. */
  readonly since: number;
  /** Is the swap over? */
  readonly settled: boolean;
  /** Metres per model unit of the age standing (tune stage.unit times the thing's own size times its age's: stage.midScale / lateScale). */
  scale(): number;
  /** ... of an age. */
  scaleOf(age: FactoryAge): number;
  /** The size of a model in metres (across, up, front to back), or null while it is loading. */
  size(age: FactoryAge): Vector3 | null;
  /** Have all three models arrived (or failed)? */
  readonly loaded: boolean;
  set(age: FactoryAge | null, now: number): void;
  step(now: number): void;
  /** Where on the map a spot in the thing's own frame (metres) is: [x, z]. */
  toMap(x: number, z: number): [number, number];
  /** Show every model there is, until the next step (to have them drawn once, ahead of need); their colour pictures. */
  showAll(): Texture[];
  /** Where in the world a spot on the standing model (model units) is now, bounce and all; null if none stands. */
  worldOf(x: number, y: number, z: number): [number, number, number] | null;
}

export function readPop(tune: Tune): PopTiming {
  return {
    swapOut: tune.get('stage.swapOut'),
    from: tune.get('stage.popFrom'),
    over: tune.get('stage.popOver'),
    rise: tune.get('stage.popRise'),
    time: tune.get('stage.popTime'),
    wobble: tune.get('stage.popWobble'),
  };
}

export function buildStaged(
  tune: Tune,
  models: FactoryModels,
  prop: FactoryProp,
  deps: { moments: Moments; cast: (mesh: Mesh) => void },
  key: string = prop,
  /** Its own size in tune: stage.<sizeKey>Size (a copy shares the one it copies). */
  sizeKey: string = key,
  /** false: the ages are not made bigger (stage.midScale / lateScale); its models have their own sizes. */
  grows = true,
): Staged {
  const group = new Group();
  group.name = `factory-${key}`;
  /** One group per age, holding its mesh once it has arrived. */
  const holders = new Map<FactoryAge, Group>();
  const got = new Map<FactoryAge, FactoryModel>();
  let arrived = 0;
  for (const age of FACTORY_AGES) {
    const holder = new Group();
    holder.visible = false;
    group.add(holder);
    holders.set(age, holder);
    void models.get(prop, age).then((model) => {
      arrived++;
      if (!model) return;
      got.set(age, model);
      const mesh = new Mesh(model.geometry, factoryMaterial(tune, model.map).material);
      mesh.name = `factory-${prop}-${age}`;
      deps.cast(mesh);
      holder.add(mesh);
    });
  }

  let age: FactoryAge | null = null;
  let old: FactoryAge | null = null;
  let since = -Infinity;
  /** When it last landed (for the dust), so it is shown once per swap. */
  let landed = true;
  const scaleOf = (a: FactoryAge): number =>
    tune.get('stage.unit') * tune.get(`stage.${sizeKey}Size` as 'stage.cannerSize') * (!grows ? 1 : a === 'late' ? tune.get('stage.lateScale') : a === 'mid' ? tune.get('stage.midScale') : 1);
  const scale = (): number => scaleOf(age ?? old ?? 'early');

  /** Where it stands in the world (it may be inside another group, as the machine's is). */
  const where = new Vector3();
  const toMap = (x: number, z: number): [number, number] => {
    group.updateWorldMatrix(true, false);
    at.set(x, 0, z);
    group.localToWorld(at);
    return [at.x, at.z];
  };

  const land = (now: number): void => {
    if (!age) return;
    const m = got.get(age);
    const k = scale();
    const w = m ? Math.max(m.size.x, m.size.z) * k : 2;
    const h = m ? m.size.y * k : 1;
    const seed = (Math.round(now * 1000) + key.length * 977) | 0;
    const [gx, gz] = toMap(0, 0);
    where.set(gx, 0, gz);
    deps.moments.grow(where.x, 0.15, where.z, w * 0.75, seed, { x: where.x + w * 0.15, y: h * 0.95, z: where.z + 0.2 * w });
    // dust off the corners of its foot
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const [x, z] = toMap(Math.cos(a) * w * 0.45, Math.sin(a) * w * 0.4);
      deps.moments.cloud(x, 0.2, z, w * 0.3, seed + i * 31);
    }
  };

  return {
    key,
    prop,
    group,
    get age() {
      return age;
    },
    get since() {
      return since;
    },
    get settled() {
      return !(group.userData.swapT < popLength(readPop(tune)));
    },
    get loaded() {
      return arrived >= FACTORY_AGES.length;
    },
    scale,
    scaleOf,
    size(a) {
      const m = got.get(a);
      return m ? m.size.clone().multiplyScalar(scaleOf(a)) : null;
    },
    set(next, now) {
      if (next === age) return;
      old = age;
      age = next;
      since = now;
      landed = next === null;
    },
    step(now) {
      const p = readPop(tune);
      const t = now - since;
      group.userData.swapT = t;
      const pop = popAt(old === null ? t + p.swapOut : t, p);
      for (const [a, holder] of holders) {
        const k = scaleOf(a);
        if (a === age && pop.next) {
          holder.visible = true;
          holder.scale.set(k * pop.next.xz, k * pop.next.y, k * pop.next.xz);
          holder.rotation.y = pop.next.turn;
        } else if (a === old && pop.old) {
          holder.visible = true;
          holder.scale.set(k * pop.old.xz, k * pop.old.y, k * pop.old.xz);
          holder.rotation.y = 0;
        } else holder.visible = false;
      }
      if (!landed && pop.next) {
        landed = true;
        land(now);
      }
    },
    toMap,
    showAll() {
      for (const holder of holders.values()) holder.visible = true;
      return [...got.values()].map((m) => m.map).filter((t): t is Texture => t !== null);
    },
    worldOf(x, y, z) {
      if (!age) return null;
      const holder = holders.get(age)!;
      holder.updateWorldMatrix(true, false);
      at.set(x, y, z);
      holder.localToWorld(at);
      return [at.x, at.y, at.z];
    },
  };
}
