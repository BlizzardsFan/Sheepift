// A lamb hanging from a claw's fingertips swings as a sheep held in the first level swings from the
// hand: a pendulum tilted by how the fingertips speed up and slow down (grab.swingGain radians per
// m/s², at most grab.swingMax), swinging back at grab.swing rad/s with damping grab.swingDamping. So
// it trails a beat behind the arm as it turns and swings a little once it stops. Waiting with it
// over the trough the claw lets it sway slowly and kick now and then.
//
// Plain numbers, no three.js.

export interface SwingNumbers {
  /** rad per m/s² of the fingertips' speeding up, at most `most` rad. */
  gain: number;
  most: number;
  /** rad/s and damping ratio it swings back with. */
  w: number;
  zeta: number;
}

export interface Swing {
  /** Tilted across the arm (roll) and along it (pitch), radians, and how fast. */
  roll: number;
  pitch: number;
  vRoll: number;
  vPitch: number;
  /** The fingertips last frame and how fast they went (for how they speed up). */
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** No frame before this one. */
  fresh: boolean;
}

export function newSwing(): Swing {
  return { roll: 0, pitch: 0, vRoll: 0, vPitch: 0, x: 0, z: 0, vx: 0, vz: 0, fresh: true };
}

/**
 * One frame of the swing: the fingertips at (x, z) now, the lamb facing `heading` (as three.js
 * rotation.y). Roll leans it across its own length, pitch along it.
 */
export function stepSwing(s: Swing, x: number, z: number, heading: number, dt: number, n: SwingNumbers): void {
  if (s.fresh || !(dt > 0)) {
    s.x = x;
    s.z = z;
    s.vx = s.vz = 0;
    s.fresh = false;
    return;
  }
  const h = Math.min(dt, 1 / 30);
  const vx = (x - s.x) / dt;
  const vz = (z - s.z) / dt;
  const ax = (vx - s.vx) / dt;
  const az = (vz - s.vz) / dt;
  s.x = x;
  s.z = z;
  s.vx = vx;
  s.vz = vz;
  const cs = Math.cos(heading);
  const sn = Math.sin(heading);
  const lim = (v: number): number => Math.max(-n.most, Math.min(n.most, v));
  // (left behind by the speeding up: the body leans the other way)
  const wantRoll = lim(-(ax * cs - az * sn) * n.gain);
  const wantPitch = lim((ax * sn + az * cs) * n.gain);
  s.vRoll += (n.w * n.w * (wantRoll - s.roll) - 2 * n.zeta * n.w * s.vRoll) * h;
  s.vPitch += (n.w * n.w * (wantPitch - s.pitch) - 2 * n.zeta * n.w * s.vPitch) * h;
  s.roll = lim(s.roll + s.vRoll * h);
  s.pitch = lim(s.pitch + s.vPitch * h);
}

/**
 * Waiting in the claw's hand: a slow sway (`by` rad, `rate` a second) and now and then a kick of
 * its legs (0 .. 1, a third of a second once every 2.5-4.1 s), each lamb on its own beat (`id`).
 */
export function waitingSway(t: number, id: number, by: number, rate: number): { roll: number; kick: number } {
  const phase = ((id * 0.618) % 1) * 2 * Math.PI;
  const roll = by * Math.sin(2 * Math.PI * rate * t + phase);
  const every = 2.5 + (id % 5) * 0.4;
  const at = (t + id * 0.37) % every;
  const kick = at < 0.3 ? Math.sin((Math.PI * at) / 0.3) : 0;
  return { roll, kick };
}

/**
 * A lamb held tight in the claw's hand tips as the hand swings from the runner (../claw-rig.ts:
 * `along` the arm, about its z; `across` it, about its x), turned `turn` in the hand from across
 * the arm (facing the arm's -z): how much that is about its own length (roll, about the way it
 * faces) and nose up or down (pitch, about its side), as the sheep's body is turned (pitch about x,
 * then roll about z).
 */
export function handTip(swing: { along: number; across: number }, turn: number): { roll: number; pitch: number } {
  const s = Math.sin(turn);
  const c = Math.cos(turn);
  return { roll: swing.across * s - swing.along * c, pitch: swing.across * c + swing.along * s };
}
