// What a sheep fills seen from above as it is drawn this frame (its pose), for keeping the others
// off it: the coat as thick as the wool on it is drawn, its own build, and its head and muzzle
// where the head is turned to. Read off the pose only (src/sheep/anim.ts works it out); the same
// shapes as the first level's tests measure (tests/level1-moves.ts). Plain numbers; no three.js.
import type { SheepLook, SheepPose, SheepShape } from './anim';
import { coatThick } from './fleece2';
import type { CoatLaw } from './fleece2';
import type { Drawn } from './outline';

/** The muzzle is narrower than the head: its disc is this share of the head's half width, the head's this. */
const HEAD_ROUND = 0.85;
const MUZZLE_ROUND = 0.6;

/** Of a second sheep (look.v2) in `pose`; null for one of the first look. Into `out` if given. */
export function drawnOf(pose: Readonly<SheepPose>, look: SheepLook, shape: SheepShape, law: CoatLaw, coatFront: number, coatBack: number, out?: Drawn): Drawn | null {
  const v2 = look.v2;
  if (!v2) return null;
  const scale = pose.scale;
  const coat = coatThick(law, pose.coat) * scale;
  const long = 0.5 * v2.bodyLength * shape.mz * scale;
  const on = v2.bodyForward * shape.mz * scale;
  const half = 0.5 * look.headLength * pose.headSize * Math.cos(pose.headPitch);
  const round = 0.5 * look.headWidth * pose.headSize;
  const tip = half - MUZZLE_ROUND * round;
  const d = out ?? { wide: 0, front: 0, back: 0, headAcross: 0, headAlong: 0, headR: 0, muzzleAcross: 0, muzzleAlong: 0, muzzleR: 0 };
  d.wide = 0.5 * v2.bodyWidth * shape.mx * scale + coat;
  d.front = long + on + coatFront * coat;
  d.back = long - on + coatBack * coat;
  d.headAcross = pose.headX * scale;
  d.headAlong = pose.headZ * scale;
  d.headR = HEAD_ROUND * round * scale;
  d.muzzleAcross = (pose.headX + tip * Math.sin(pose.headYaw)) * scale;
  d.muzzleAlong = (pose.headZ + tip * Math.cos(pose.headYaw)) * scale;
  d.muzzleR = MUZZLE_ROUND * round * scale;
  return d;
}
