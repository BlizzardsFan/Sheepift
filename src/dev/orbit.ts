// ?dev=orbit: OrbitControls on the main camera, to look at things from the side.
// Loaded on demand, so the controls are not in the page unless asked for.
// The orbit centre is where the camera's view line meets the ground (y = 0), or 10 m ahead.

import { Plane, Ray, Vector3 } from 'three';
import type { Ctx } from '../main';

export async function installOrbit({ camera, renderer, time }: Ctx): Promise<void> {
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  const dir = camera.getWorldDirection(new Vector3());
  const ray = new Ray(camera.position.clone(), dir);
  const target = ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3()) ?? camera.position.clone().addScaledVector(dir, 10);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.update();
  // While paused the loop does not draw: draw one frame (dt 0) after each move.
  controls.addEventListener('change', () => {
    if (time.paused) time.step(0);
  });
}
