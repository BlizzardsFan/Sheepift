// A layer of things drawn just in front of the camera, facing it, laid out in CSS pixels of the
// window (x right, y down from the top left), as the wool counter is: they are part of the
// scene, so they get the same grain, colour grade and darker corners as everything else, and
// nothing on the map can cover them.
import { Group, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

export interface ScreenLayer {
  /** Everything on the layer goes in here; its units are CSS pixels, its middle the window's middle, y up. */
  readonly root: Group;
  /** Place the layer for this frame. `depth`: metres in front of the camera. */
  place(camera: PerspectiveCamera, viewW: number, viewH: number, depth: number): void;
  /** A point on the window (CSS px from the top left) in the layer's own units. */
  at(px: number, py: number, out?: Vector3, z?: number): Vector3;
}

export function createScreenLayer(name: string): ScreenLayer {
  const root = new Group();
  root.name = name;
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  let w = 1;
  let h = 1;
  return {
    root,
    place(camera, viewW, viewH, depth) {
      w = viewW;
      h = viewH;
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(right, up, back);
      const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360) * depth) / Math.max(1, viewH);
      root.position.copy(camera.position).addScaledVector(back, -depth);
      root.quaternion.copy(camera.quaternion);
      root.scale.setScalar(perPixel);
      root.updateMatrixWorld(true);
    },
    at(px, py, out = new Vector3(), z = 0) {
      return out.set(px - w / 2, h / 2 - py, z);
    },
  };
}
