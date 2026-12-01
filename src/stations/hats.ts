// Party hats on the heads of sheep that have just grown: one pops on, stays on for a while as the
// sheep walks about, then falls off, tips over on the ground, rocks, lies still and is gone.
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import type { SheepHandle } from '../sheep/index';
import { track } from './curves';
import { buildPart } from './thing';

export interface Hats {
  put(id: number): void;
  step(dt: number): void;
  readonly count: number;
}

const MOST = 8;
/** The hat's rim (its radius) and how tall it is, in its own units. */
const HAT_RIM = 0.48;
const HAT_TALL = 1.2;
/** Lying on its side its point is on the ground: so far below level (radians). */
const HAT_LIES = Math.atan2(HAT_RIM, HAT_TALL);
/** On the ground it lies so long (s) before it is gone in so long. */
const HAT_RESTS = 0.6;
const HAT_GOES = 0.4;

/** A hat on its way down: how fast, how fast it turns; once it is down, how long ago, and how it tips over from how it came down. */
interface Fall {
  v: Vector3;
  spin: number;
  size: number;
  down: number;
  from: Quaternion;
  about: Vector3;
  by: number;
}

export function buildHats(tune: Tune, parent: Object3D, sheep: SheepHandle): Hats {
  const spare: Group[] = [];
  const worn: { id: number; t: number; group: Group; fall: Fall | null }[] = [];
  const make = (): Group => {
    const g = new Group();
    g.visible = false;
    buildPart(tune, g, { puff: 'hat', model: 'hat', clay: 'hat' });
    parent.add(g);
    return g;
  };
  // (there from the start: nothing is made in the middle of the party)
  for (let i = 0; i < 4; i++) spare.push(make());
  const m4 = new Matrix4();
  const pos = new Vector3();
  const q = new Quaternion();
  const scl = new Vector3();
  const up = new Vector3();
  const tip = new Quaternion();
  const side = new Vector3();
  const lie = new Vector3();

  /** The head as drawn (its own box: 1 across each way), or null. */
  const headOf = (id: number): Matrix4 | null => {
    const i = sheep.sim.sheep.findIndex((s) => s.id === id);
    const meshes = sheep.meshes;
    // (the last four of the sheep's meshes: heads, the tufts on them, ears, legs)
    const heads = meshes[meshes.length - 4] as InstancedMesh | undefined;
    if (i < 0 || !heads || i >= heads.count) return null;
    heads.getMatrixAt(i, m4);
    return m4;
  };
  const gone = (k: number): void => {
    worn[k].group.visible = false;
    spare.push(worn[k].group);
    worn.splice(k, 1);
  };

  return {
    get count() {
      return worn.length;
    },
    put(id) {
      const had = worn.findIndex((w) => w.id === id && !w.fall);
      if (had >= 0) gone(had);
      if (worn.length >= MOST) gone(0);
      worn.push({ id, t: 0, group: spare.pop() ?? make(), fall: null });
    },
    step(dt) {
      const stay = tune.get('stations.hatTime');
      for (let k = worn.length - 1; k >= 0; k--) {
        const w = worn[k];
        w.t += dt;
        const g = w.group;
        if (w.fall) {
          const f = w.fall;
          /** How high its foot (the middle of its open end) is when it rests on the ground as it is turned now: on its rim, or on its point. */
          const floor = (): number => {
            const lean = up.set(0, 1, 0).applyQuaternion(g.quaternion).y;
            return 0.05 + f.size * Math.max(HAT_RIM * Math.sqrt(Math.max(0, 1 - lean * lean)), -HAT_TALL * lean);
          };
          if (f.down < 0) {
            f.v.y -= 12 * dt;
            g.position.addScaledVector(f.v, dt);
            g.rotation.z += f.spin * dt;
            if (g.position.y < floor()) {
              // Down: from how it is turned now it tips over onto its side, the way its point looks
              // (or the way it flew, if that is straight up or down).
              f.down = 0;
              f.from.copy(g.quaternion);
              up.set(0, 1, 0).applyQuaternion(g.quaternion);
              lie.set(up.x, 0, up.z);
              if (lie.lengthSq() < 0.03) lie.set(f.v.x, 0, f.v.z);
              if (lie.lengthSq() < 1e-6) lie.set(0, 0, 1);
              lie.normalize().multiplyScalar(Math.cos(HAT_LIES));
              lie.y = -Math.sin(HAT_LIES);
              f.by = up.angleTo(lie);
              f.about.crossVectors(up, lie);
              if (f.about.lengthSq() < 1e-8) f.about.set(1, 0, 0);
              f.about.normalize();
              f.v.y = 0;
              f.v.multiplyScalar(0.5);
            }
          } else {
            // It tips over past where it will lie and rocks back, twice, less each time; it slides on a little.
            f.down += dt;
            const over = 1 - Math.exp(-7 * f.down) * Math.cos(13 * f.down);
            g.quaternion.setFromAxisAngle(f.about, f.by * over).multiply(f.from);
            g.position.addScaledVector(f.v, Math.exp(-6 * f.down) * dt);
            const gone1 = (f.down - HAT_RESTS) / HAT_GOES;
            if (gone1 > 0) g.scale.setScalar(f.size * Math.max(0.01, 1 - gone1));
            if (gone1 >= 1) {
              gone(k);
              continue;
            }
          }
          if (f.down >= 0) g.position.y = floor() * (g.scale.x / f.size);
          // (never down, somehow: gone all the same)
          if (w.t - stay > 4) gone(k);
          continue;
        }
        const head = headOf(w.id);
        if (!head) {
          gone(k);
          continue;
        }
        head.decompose(pos, q, scl);
        const own = sheep.sim.get(w.id)?.scale ?? 1;
        up.set(0, 1, 0).applyQuaternion(q);
        g.visible = true;
        const pop = track(w.t, [[0, 0.3], [0.08, 1.5, 'out'], [0.2, 0.9, 'both'], [0.34, 1]]);
        const s = tune.get('stations.hatSize') * own * pop;
        // (on top of the tuft, tipped a little)
        g.position.copy(pos).addScaledVector(up, tune.get('stations.hatUp') * own);
        g.quaternion.copy(q).multiply(tip.setFromAxisAngle(up.set(0, 0, 1), -0.2));
        g.scale.set(s, s * (1 + 0.25 * Math.sin(Math.min(1, w.t * 3) * Math.PI)), s);
        if (w.t >= stay) {
          g.rotation.setFromQuaternion(g.quaternion);
          // Off to one side of the head, the side that is nearer the camera: out where it is seen,
          // not into what the sheep stands at.
          side.set(1, 0, 0).applyQuaternion(q);
          if (side.z < 0 || (side.z === 0 && side.x < 0)) side.negate();
          const l = Math.hypot(side.x, side.z) || 1;
          w.fall = { v: new Vector3((side.x / l) * 1.1, 3.2, (side.z / l) * 1.1 + 0.6), spin: side.x < 0 ? 5 : -5, size: g.scale.x, down: -1, from: new Quaternion(), about: new Vector3(), by: 0 };
        }
      }
    },
  };
}
