// The parts of a machine's model that move together, put in one group of their own that turns and
// scales about a given point (the rest of the machine, its base and body, stays out of it and is
// never moved with them).
import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';

export interface PartGroup {
  /** The group (a child of the model): turn or scale it and the parts in it go round `pivot`. */
  group: Group;
  /** The names asked for that are not in the model. */
  missing: string[];
  /**
   * The names of nodes left where they were, out of the group: under a parent turned and stretched
   * unevenly they are skewed, which a place, turn and size under the group cannot give, so taken
   * in they would change on the page. (Such a part wants its own group, or the model fixed.)
   */
  skewed: string[];
}

/**
 * Takes the nodes of `model` with these names into a new group, a child of the model standing at
 * `pivot` (in the model's own space), each node kept just where it was (its place, turn and size
 * in the world do not change). A node under another one asked for goes with that one. With the
 * group left as it is, nothing on the page changes (a node that would be is left out: `skewed`).
 */
export function groupParts(model: Object3D, names: readonly string[], pivot: { x: number; y: number; z: number }, name = 'moving-parts'): PartGroup {
  model.updateMatrixWorld(true);
  const found: Object3D[] = [];
  const missing: string[] = [];
  for (const n of names) {
    const node = model.getObjectByName(n);
    if (node && node !== model) found.push(node);
    else missing.push(n);
  }
  const group = new Group();
  group.name = name;
  group.position.set(pivot.x, pivot.y, pivot.z);
  model.add(group);
  group.updateMatrixWorld(true);
  const isUnder = (o: Object3D, others: Object3D[]): boolean => {
    for (let p = o.parent; p; p = p.parent) if (others.includes(p)) return true;
    return false;
  };
  const skewed: string[] = [];
  const inverse = new Matrix4().copy(group.matrixWorld).invert();
  const local = new Matrix4();
  const back = new Matrix4();
  const p = new Vector3();
  const q = new Quaternion();
  const s = new Vector3();
  for (const node of found) {
    if (isUnder(node, found)) continue;
    // (what it would stand as under the group, and whether that is the same as it is now)
    local.multiplyMatrices(inverse, node.matrixWorld);
    local.decompose(p, q, s);
    back.compose(p, q, s);
    if (!sameMatrix(local, back)) {
      skewed.push(node.name);
      continue;
    }
    group.attach(node);
  }
  return { group, missing, skewed };
}

const sameMatrix = (a: Matrix4, b: Matrix4): boolean => {
  const size = Math.max(1, ...a.elements.map(Math.abs));
  return a.elements.every((v, i) => Math.abs(v - b.elements[i]) <= 1e-6 * size);
};

/** Where a node of a model is, in the model's own space (to give as a pivot). */
export function placeIn(model: Object3D, node: Object3D): Vector3 {
  model.updateMatrixWorld(true);
  return model.worldToLocal(node.getWorldPosition(new Vector3()));
}
