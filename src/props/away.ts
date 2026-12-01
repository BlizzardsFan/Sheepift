// Taking a thing off the map: it tips over and is squashed flat into the ground, as the old farm
// buildings go. The things of the meadow and the trees are each one merged mesh while they stand;
// to go one by one they are drawn each by itself (standAlone) for as long as any is on its way.
import { Group } from 'three';
import type { Object3D } from 'three';

/**
 * How a thing is drawn at u (0 = it stands .. 1 = gone): the angle it has tipped by (radians;
 * `side` +1 or -1 = which way) and what its width and height are times.
 */
export function goingPose(u: number, side: number): { tip: number; wide: number; tall: number } {
  const e = Math.min(1, Math.max(0, u)) ** 2;
  return { tip: side * 1.1 * e, wide: 1 + 0.25 * e, tall: 1 - 0.85 * e };
}

/** One thing by itself: its meshes, made where it stands on the map, under a group at its foot (x, z). */
export function standAlone(x: number, z: number, meshes: readonly Object3D[]): Group {
  const pivot = new Group();
  pivot.position.set(x, 0, z);
  for (const mesh of meshes) {
    mesh.position.set(-x, 0, -z);
    pivot.add(mesh);
  }
  return pivot;
}

/** Draw a thing made by standAlone at u: tipped over sideways (or, `front`, towards the camera) and squashed; not at all at 1. */
export function poseGoing(pivot: Object3D, u: number, side: number, front = false): void {
  const pose = goingPose(u, side);
  pivot.visible = u < 1;
  pivot.rotation.set(front ? Math.abs(pose.tip) : 0, 0, front ? 0 : pose.tip);
  pivot.scale.set(pose.wide, pose.tall, pose.wide);
}

/** What a group of things takes to be taken away: how far each is gone, 0 .. 1, in the order they are listed. */
export type Away = (gone: readonly number[]) => void;

/** The `away` of a group of props (its userData.away), or nothing if it has none. */
export function awayOf(group: Object3D | undefined): Away | undefined {
  const away = group?.userData.away as unknown;
  return typeof away === 'function' ? (away as Away) : undefined;
}
