// The cans of the ending that move: the one kicked about (it stood in the cans' store: that one is
// taken out of the store's own picture and drawn here instead, from the same place) and those
// that pop out of the canning machine. They are the line's own cans (its shapes and paints), each
// drawn where its track has it (./plan.ts canAt): standing as it stood, or on its side, turned by
// how far it has rolled.
import { Color, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import { canAt } from './plan';
import type { CanPose, CanTrack, Pt3 } from './plan';

/** The line's cans as they are drawn (its side and its lid), or null when there are none. */
function sources(scene: Object3D): InstancedMesh[] {
  const out: InstancedMesh[] = [];
  for (const name of ['level3-goods-cans-0', 'level3-goods-cans-1']) {
    const o = scene.getObjectByName(name);
    if (o && (o as InstancedMesh).isInstancedMesh) out.push(o as InstancedMesh);
  }
  return out;
}

export interface Ball {
  at: Pt3;
  index: number;
  matrix: Matrix4;
}

/**
 * One of the line's cans as it stands: the one furthest to the front (the store's front row; of
 * those, the one furthest left), which is the one to kick about; or, asked for one `near` a spot,
 * the nearest to it that is not `not`.
 */
export function findBall(scene: Object3D, near?: { x: number; z: number }, not?: Ball | null): Ball | null {
  const src = sources(scene)[0];
  if (!src) return null;
  const m = new Matrix4();
  let best: Ball | null = null;
  let least = Infinity;
  for (let i = 0; i < src.count; i++) {
    src.getMatrixAt(i, m);
    const e = m.elements;
    if (Math.hypot(e[0], e[1], e[2]) < 0.2 || i === not?.index) continue;
    const d = near ? Math.hypot(e[12] - near.x, e[14] - near.z) : 0;
    const better = near ? d < least : !best || e[14] > best.at.z + 0.01 || (Math.abs(e[14] - best.at.z) <= 0.01 && e[12] < best.at.x);
    if (better) {
      least = d;
      best = { at: { x: e[12], y: e[13], z: e[14] }, index: i, matrix: m.clone() };
    }
  }
  return best;
}

/** Where a sheep is now, for the can on its head. */
export interface Wearer {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** How long it is, metres. */
  long: number;
  /** Rolled about its length, radians. */
  roll: number;
}

export interface Cans {
  /** Second t of the ending; `wearer(id)`: where that sheep is now. */
  draw(t: number, wearer: (id: number) => Wearer | null): void;
  remove(): void;
}

export function buildCans(scene: Object3D, tracks: readonly CanTrack[], ball: Ball | null, hat: Ball | null = null): Cans {
  const src = sources(scene);
  if (src.length === 0 || tracks.length === 0) return { draw: () => undefined, remove: () => undefined };
  const meshes = src.map((s, k) => {
    const mesh = new InstancedMesh(s.geometry, s.material, tracks.length);
    mesh.name = `ending-cans-${k}`;
    mesh.castShadow = s.castShadow;
    mesh.receiveShadow = s.receiveShadow;
    mesh.frustumCulled = false;
    const c = new Color(1, 1, 1);
    if (s.instanceColor && s.count > 0) s.getColorAt(0, c);
    for (let i = 0; i < tracks.length; i++) mesh.setColorAt(i, c);
    scene.add(mesh);
    return mesh;
  });
  // (a can's own size, from its side's shape: how far out, how high)
  src[0].geometry.computeBoundingBox();
  const box = src[0].geometry.boundingBox;
  const radius = box ? Math.max(box.max.x, box.max.z) : 0.56;
  const high = box ? box.max.y : 0.92;
  const stood = new Vector3();
  const stoodTurn = new Quaternion();
  const stoodSize = new Vector3(1, 1, 1);
  if (ball) ball.matrix.decompose(stood, stoodTurn, stoodSize);
  const size0 = stoodSize.x;
  // (the one in the store is drawn here from now on)
  const gone = new Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -50, 0);
  const hide = (): void => {
    for (const taken of [ball, hat]) {
      if (!taken) continue;
      for (const s of src) {
        s.setMatrixAt(taken.index, gone);
        s.instanceMatrix.needsUpdate = true;
      }
    }
  };
  const hatAt = new Vector3();
  const hatTurn = new Quaternion();
  const hatSize = new Vector3(1, 1, 1);
  if (hat) hat.matrix.decompose(hatAt, hatTurn, hatSize);
  const onHead = new Quaternion();
  const sway = new Quaternion();
  const FORWARD = new Vector3();
  const UP = new Vector3(0, 1, 0);
  const axis = new Vector3();
  const lay = new Quaternion();
  const turn = new Quaternion();
  const q = new Quaternion();
  const at = new Vector3();
  const half = new Vector3();
  const sc = new Vector3();
  const m = new Matrix4();
  /** `m`: a can on its side where `c` has it, `k` times a can's size. */
  const laid = (c: CanPose, k: number): void => {
    axis.set(c.dirZ, 0, -c.dirX);
    lay.setFromUnitVectors(UP, axis);
    turn.setFromAxisAngle(axis, c.turned);
    q.copy(turn).multiply(lay);
    half.set(0, (high * k) / 2, 0).applyQuaternion(q);
    at.set(c.x, c.y + radius * k, c.z).sub(half);
    m.compose(at, q, sc.setScalar(k));
  };
  return {
    draw(t, wearer) {
      hide();
      tracks.forEach((track, i) => {
        const c = canAt(track, t);
        const w = track.kind === 'hat' && track.worn && c.moving >= 0 ? wearer(track.worn.sheep) : null;
        // (a can a machine let out, that a sheep gets its head into: lying where it rolled to, as the others that pop out)
        const lie = track.kind === 'hat' && track.segs.length > 0 ? canAt({ kind: 'pop', size: 1, segs: track.segs }, t) : null;
        if (lie && c.show) {
          laid(lie, size0 * (0.35 + 0.65 * Math.min(1, Math.max(0, lie.moving) / 0.15)));
          if (w) m.decompose(hatAt, hatTurn, hatSize);
        }
        if (!c.show) m.copy(gone);
        else if (track.kind === 'hat' && lie && !w) {
          // (as laid)
        } else if (track.kind === 'hat' && hat && !w) m.copy(hat.matrix);
        else if (track.kind === 'hat' && (hat || lie) && w) {
          // over its head: on its side, its lid forward and a little up, going with the sheep as it sways;
          // tipped onto it from where it stood in a quarter of a second
          const k = hatSize.x * track.size;
          FORWARD.set(Math.sin(w.heading), 0.35, Math.cos(w.heading)).normalize();
          onHead.setFromUnitVectors(UP, FORWARD);
          sway.setFromAxisAngle(axis.set(Math.sin(w.heading), 0, Math.cos(w.heading)), w.roll);
          onHead.premultiply(sway);
          const on = Math.min(1, c.moving / 0.25);
          q.copy(hatTurn).slerp(onHead, on);
          // (its middle a little before the sheep's nose end, as high as its head)
          at.set(w.x + Math.sin(w.heading) * w.long * 0.36, w.y + w.long * 0.3, w.z + Math.cos(w.heading) * w.long * 0.36);
          half.set(0, (high * k) / 2, 0).applyQuaternion(q);
          at.sub(half).lerp(hatAt, 1 - on);
          m.compose(at, q, sc.setScalar(hatSize.x * (1 + (track.size - 1) * on)));
        } else if (c.standing) m.copy(ball && track.kind === 'ball' ? ball.matrix : gone);
        else {
          // on its side across the way it goes, turned about its own middle by how far it has gone;
          // out of the machine it comes small and is its size in a moment, the kicked one grows to its own
          const grow = Math.min(1, Math.max(0, c.moving) / 0.15);
          laid(c, size0 * (track.kind === 'ball' ? 1 + (track.size - 1) * grow : track.size * (0.35 + 0.65 * grow)));
        }
        for (const mesh of meshes) mesh.setMatrixAt(i, m);
      });
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
    remove() {
      for (const mesh of meshes) mesh.removeFromParent();
    },
  };
}
