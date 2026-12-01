// The camera draws back for the factory age (?dev=factory): further off along the way it looks,
// its aim moved towards the back, so the whole bigger ground and the row of factory buildings
// behind it are in the picture and everything on it reads smaller. The fixed camera
// (src/world/camera.ts) still frames the map as before; this only moves it on from there, and at
// 0 leaves it exactly as that put it.
//
// The labels drawn in front of the camera (the counters, the shop strip) are placed for the
// camera in their own ticks, which run before the factory's: so the camera is moved on right
// after each frame is drawn, to where it is to be for the next one, and they find it there.
// (A tune change puts the camera back where it fits the map at once: it is moved on again at once.)
import { Vector3 } from 'three';
import type { PerspectiveCamera, Quaternion, Scene } from 'three';
import type { Tune } from '../config/tune';

export interface Pull {
  /**
   * How far drawn back it is to be in the next frame, 0 .. 1 of stage.pullBack (eased by the
   * caller), and how far its aim is moved, 0 .. 1 of stage.pullAim (default: the same); it goes
   * there once this frame is drawn.
   */
  set(amount: number, aim?: number): void;
  /** The amount the camera stands at now (drawn back). */
  readonly shown: number;
}

/** Where the camera stands drawn back `e` and its aim moved `a` (0 .. 1 each; a defaults to e), from where the map's fit put it. */
export function pulledPose(
  base: { position: Vector3; target: Vector3 },
  e: number,
  back: number,
  aimZ: number,
  out: { position: Vector3; target: Vector3 },
  a = e,
): void {
  out.target.copy(base.target);
  out.target.z += aimZ * a;
  out.position.copy(base.position).sub(base.target).multiplyScalar(1 + back * e).add(out.target);
}

export function buildPull(scene: Scene, camera: PerspectiveCamera, tune: Tune): Pull {
  const get = tune.get.bind(tune);
  /** Where the fit put the camera (taken whenever the camera is found not where this left it). */
  const base = { position: new Vector3(), target: new Vector3(), quaternion: null as Quaternion | null, far: 0 };
  const pose = { position: new Vector3(), target: new Vector3() };
  /** Where this last put the camera; null = it is the fit's own. */
  let written: Vector3 | null = null;
  let want = 0;
  let wantAim = 0;
  let shown = 0;
  let shownAim = 0;
  const dir = new Vector3();

  const takeBase = (): void => {
    base.position.copy(camera.position);
    base.quaternion = camera.quaternion.clone();
    base.far = camera.far;
    camera.getWorldDirection(dir);
    // the aim: where the line of sight meets the ground
    const t = dir.y < -1e-6 ? camera.position.y / -dir.y : 10;
    base.target.copy(camera.position).addScaledVector(dir, t);
  };
  const apply = (e: number, a: number): void => {
    if (written && !camera.position.equals(written)) written = null;
    if (e <= 0 && a <= 0) {
      // hand the camera back exactly as the fit left it
      if (written && base.quaternion) {
        camera.position.copy(base.position);
        camera.quaternion.copy(base.quaternion);
        camera.far = base.far;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      }
      written = null;
      shown = 0;
      shownAim = 0;
      return;
    }
    if (!written) takeBase();
    pulledPose(base, e, get('stage.pullBack'), get('stage.pullAim'), pose, a);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    // (the far plane goes back with it, and past the bigger ground and the buildings behind)
    camera.far = base.far * (1 + get('stage.pullBack') * e) + get('stage.pullFar') * Math.max(e, Math.min(1, a));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    written = camera.position.clone();
    shown = e;
    shownAim = a;
  };
  // after a frame of the scene's own camera is drawn: on to where it is to be next
  const after = scene.onAfterRender;
  scene.onAfterRender = function (renderer, s, cam, ...rest) {
    after.call(this, renderer, s, cam, ...rest);
    if (cam === camera && (want !== shown || wantAim !== shownAim)) apply(want, wantAim);
  };
  // the fit put it back (any tune change): on again at once
  tune.onChange(() => {
    if (written && !camera.position.equals(written)) {
      written = null;
      apply(shown, shownAim);
    }
  });
  return {
    set(amount, aim = amount) {
      want = Math.max(0, Math.min(1, amount));
      wantAim = Math.max(0, Math.min(1.5, aim));
    },
    get shown() {
      return shown;
    },
  };
}
