// What the machines on the page share (./index.ts builds them; each machine's own file moves it):
// a machine as it stands on its line, what a frame knows, and the meshes the flying things are
// drawn with.
import type { Group, InstancedMesh, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { Tune } from '../../config/tune';
import type { Level3State } from '../api';
import type { Acts } from '../acts/timeline';
import type { Level3Fx } from '../acts/fx';
import type { AppearTimes } from '../appear';
import type { BeltMachine } from '../layout';
import type { Cargo } from '../scene/cargo';
import type { MachineSizes } from './build';
import type { Work } from './drive';

export interface Machine {
  line: number;
  name: BeltMachine;
  root: Group;
  /** What bounces when it is done with a sheep. */
  body: Object3D;
  /** The clay one (the needle, the spray, the rollers) and the model, once it is in. */
  clay: Group | null;
  model: Object3D | null;
  /** The rollers: where the roller is in the clay one and in the model (axle height, radius, from / to along z). */
  rolls: { clay: Roll | null; model: Roll | null };
  was: number;
  popAt: number;
  /** The needle's syringe turned this far towards the rump it aims at. */
  yaw: number;
  /** Its own upgrade's level, as last seen (./extras.ts). */
  level: number;
  /** The canning machine's spout, cut out of its model (it is not pressed with it). */
  spout: Object3D | null;
  /** The canning machine: when its steam comes (its line's turn after it bursts). */
  steamAt: number;
  /** The spray: when its first puff got to the sheep (its little cloud of water). */
  cloudAt: number;
  /** The canning machine: when the two bits of wool flew back out of its mouth as a sheep went in; how far round its breathing is. */
  inBitsAt: number;
  breathPhase: number;
  /** The rollers: how much wool they had taken last frame, the clumps of it in the air (when each left), and their wool's swell (a spring). */
  shear: number;
  clumps: { at: number; side: number }[];
  /** When each ring of wool landed on the roller (one a clump). */
  rings: number[];
  swellX: number;
  swellV: number;
}

/**
 * What the moves need to know of a model, measured on it when it is in (so another file with the
 * same node names does as well): the spray's nozzle (the SPRAY_NOZZLE node: its mouth's middle, and
 * its own +z the way it sprays; without it, the middle of the part of the mesh named `head` that
 * reaches furthest towards the sheep, spraying at it), the roller (its axle's height: the ROLL_ROLLER node;
 * how thick, from where to where).
 */
export interface Roll {
  x: number;
  high: number;
  round: number;
  from: number;
  to: number;
}

export interface Nozzle {
  at: Vector3;
  /** The way it sprays (null: at the sheep). */
  way: Vector3 | null;
}

/** How many lines there are, how fast they go, and what a machine is doing: the rules', or the floor's made-up beat. */
export interface View {
  fake: boolean;
  built(li: number): boolean;
  speed: number;
  work(li: number, name: BeltMachine): Work;
  claw(li: number): { holding: boolean; done: number };
}

/** How many of each flying thing have been drawn so far this frame. */
export interface Counts {
  breath: number;
  mistCloud: number;
  jetBits: number;
  clumps: number;
  bands: number;
  blocks: number;
  cans: number;
  steam: number;
}

/** What a frame knows, the same for every machine in it. */
export interface Frame {
  now: number;
  dt: number;
  state: Level3State;
  v: View;
  pace: number;
  acts: Acts;
  times: AppearTimes;
  trayTop: number;
  /** Seconds a machine takes with a sheep now: its time at the line's first speed, times the line's pace. */
  workSeconds(m: BeltMachine): number;
  counts: Counts;
}

/** One machine this frame: the clay one or the model (whichever is shown), what it is doing, and how far it had got last frame. */
export interface Turn {
  part: Object3D;
  useModel: boolean;
  w: Work;
  wasDone: number;
}

/** How its whole body is pressed (tall), rocked and leant this frame, and its bounce (at its moment, or as its upgrade is bought: a swell and a turn). */
export interface BodyPose {
  tall: number;
  rock: number;
  tiltX: number;
  tiltZ: number;
  pop: { size: number; turn: number };
}

/** The scratch numbers every machine's frame writes matrices with. */
export interface Scratch {
  m4: Matrix4;
  q: Quaternion;
  p: Vector3;
  s3: Vector3;
  v3: Vector3;
  dir: Vector3;
  side: Vector3;
  lift: Vector3;
}

/** What ./index.ts builds once and the machines' own files draw with. */
export interface MachineKit {
  tune: Tune;
  num(k: string): number;
  sizes: MachineSizes;
  fx: Level3Fx;
  cargo: Cargo;
  cam: { x: number; z: number; can: number };
  scratch: Scratch;
  meshes: {
    jetShapes: InstancedMesh[];
    jetBits: InstancedMesh;
    breath: InstancedMesh;
    mistCloud: InstancedMesh;
    clumps: InstancedMesh;
    bands: InstancedMesh;
    steam: InstancedMesh;
  };
  /** Measured on the models once they are in (null / 0 until then). */
  measured: { sprayNozzle: Nozzle | null; clayNozzle: Nozzle; cannerHalf: number };
}

export const frac = (v: number): number => v - Math.floor(v);
