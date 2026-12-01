// The ending's camera: from where the third level holds it, in towards the lines (so the first
// straps to pop are seen), and at the end up into the sky over the back row. It never follows a
// sheep. Read off the ending's second, so it is the same at any speed.
import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

export interface CameraNumbers {
  pushAt: number;
  pushTime: number;
  pushNear: number;
  pushAimX: number;
  pushAimZ: number;
  pullAt: number;
  pullTime: number;
  holdNear: number;
  holdAimX: number;
  holdAimZ: number;
  panX: number;
  panZ: number;
  riseAt: number;
  riseTime: number;
  riseNear: number;
  risePitch: number;
}

export interface Shot {
  position: [number, number, number];
  target: [number, number, number];
}

const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

/**
 * Where the camera is and what it looks at, second t, from the level's own `base`: in along its
 * own line of sight (towards a point moved by the aim) to see the straps go; then on to where it
 * holds while they are at their things, nearer still, and from there slowly across the floor (the
 * pan: each thing in the middle of the picture in its turn; it follows no sheep); and at the end
 * back out and turned slowly up where it stands.
 */
export function endingShot(base: Shot, t: number, n: CameraNumbers): Shot {
  const hold = ease((t - n.pullAt) / n.pullTime);
  const rise = ease((t - n.riseAt) / n.riseTime);
  const push = ease((t - n.pushAt) / n.pushTime) * (1 - hold);
  // (across the floor at an even pace from where it begins to hold until it looks up, easing in and out)
  const across = ease((t - n.pullAt) / Math.max(1e-6, n.riseAt - n.pullAt));
  const held = hold * (1 - rise);
  const near = n.pushNear * push + n.holdNear * held + n.riseNear * rise;
  const aimX = n.pushAimX * push + (n.holdAimX + n.panX * across) * held;
  const aimZ = n.pushAimZ * push + (n.holdAimZ + n.panZ * across) * held;
  const target = new Vector3(base.target[0] + aimX, base.target[1], base.target[2] + aimZ);
  const from = new Vector3(...base.position);
  // (it moves along with what it looks at, so the angle it looks down at stays)
  from.x += aimX;
  from.z += aimZ;
  const pos = from.clone().lerp(target, near);
  const look = target.clone().sub(pos);
  const right = new Vector3().crossVectors(look, new Vector3(0, 1, 0)).normalize();
  look.applyAxisAngle(right, (n.risePitch * Math.PI * rise) / 180);
  const aim = pos.clone().add(look);
  return { position: [pos.x, pos.y, pos.z], target: [aim.x, aim.y, aim.z] };
}

export function applyShot(camera: PerspectiveCamera, s: Shot): void {
  camera.position.set(...s.position);
  camera.lookAt(...s.target);
  camera.updateMatrixWorld();
}
