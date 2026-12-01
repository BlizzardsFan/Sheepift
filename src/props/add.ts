import { Mesh } from 'three';
import type { Object3D } from 'three';

export interface AddOptions {
  /** Does it throw a shadow? There is no default on purpose: leaving it out is a type error. */
  cast: boolean;
  /** Does it take shadows from other things? Off unless asked for. */
  receive?: boolean;
}

/**
 * The one way props get into the scene. A mesh that never had castShadow set simply throws no
 * shadow, and that looks like a lighting bug, so every caller has to say `cast` here; it is
 * written onto every mesh under `obj`. `parent` is the scene, or a group that is already in it
 * (for things that are rebuilt later).
 */
export function addToScene(parent: Object3D, obj: Object3D, options: AddOptions): void {
  obj.traverse((child) => {
    if (child instanceof Mesh) {
      child.castShadow = options.cast;
      child.receiveShadow = options.receive ?? false;
    }
  });
  parent.add(obj);
}
