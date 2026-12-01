// The things that take a sheep over for a while and let it go again (a house, a cake, a stand on
// the first level; a gate, a shearing machine, the cloning machine on the second): they say which
// sheep they want and how many places are free; sheep come by themselves or are let go over them
// by the hand. ./index.ts is the host that keeps them and the sheep they have.
//
// A station never moves a sheep through the sim: while a sheep is its own, it says where and how
// the sheep is drawn (pose), frame after frame, and in the end lets it out (letOut). The player may
// take the sheep away at any moment (lost); from then on it is none of the station's business.
import type { SheepObstacle } from '../sheep/sim';

/** How a sheep in a station is drawn. Whatever is left out of a pose() stays as it was. */
export interface StationPose {
  /** Feet on the map and off the ground, metres; the way it faces, radians (0 = +z, towards the camera). */
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Its height pressed (below 0) or stretched (above 0) by this share, its volume kept. */
  squash: number;
  /** Its length stretched (above 0) by this share, nose to rump, its volume kept (none left out). */
  long?: number;
  /** The whole sheep's size against its own (1), about its feet. */
  size: number;
  /** Drawn at all. */
  show: boolean;
  /** Layers of wool drawn on it (between two whole numbers one is going); null = what it has. */
  layers: number | null;
  /** The body pitched, radians (above 0: nose down). It is followed on a spring, as are the next four. */
  pitch: number;
  /** The head down (above 0: muzzle down) and turned (above 0: to its left), radians, on top of how it holds it. */
  headDown: number;
  headTurn: number;
  /** Both ears up by this many radians. */
  ears: number;
  /** 0 .. 1: legs pulled up (in the air). */
  tuck: number;
  /** Rocked about its feet and rolled about its length, radians, drawn as they are (to shiver with). */
  sway: number;
  roll: number;
  /** Eyes shut. */
  shut: boolean;
  /** Its wool stands out so much further than its layers do, metres. */
  swell: number;
  /** The eyes this much bigger (share), followed on a spring as the ears. */
  wide: number;
  /** May the hand take it right now? */
  grab: boolean;
}

/** An arc through the air. */
export interface HopPlan {
  x: number;
  z: number;
  /** Height of the feet where it ends (a seat, a step), metres. Default 0. */
  y?: number;
  /** How high over the higher end of its way the top of the arc is, metres. Default tune level1.hopHeight. */
  height?: number;
  /** Seconds. Default tune level1.hopTime. */
  time?: number;
  /** Facing this way when it lands, radians. Default: the way it flies. */
  heading?: number;
  /** The size it has when it lands, against its own (a door it vanishes into). Default: as it is. */
  size?: number;
  /** How often it bounces where it lands, each bounce lower than the last. Default 0. */
  bounces?: number;
  /** From its feet to a place on the ground: it waits a moment for those who stand there to step aside. Default false. */
  patient?: boolean;
  /** When it lands (letOut: it is the meadow's again by then). Not called if it is taken away on the way. */
  then?: () => void;
}

/** How a sheep came: on its own legs, or let go by the hand (from where, how high, how fast). */
export interface Entry {
  how: 'walk' | 'drop';
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

/** What a station is told about the hand, every tick. */
export interface HandCue {
  /** The sheep in the hand, or null. */
  held: number | null;
  /** That sheep is one it takes and there is a free place: look up. */
  can: boolean;
  /** It hangs over this station now: letting go puts it in (`can`), or has it shake its head and hop off. */
  over: boolean;
}

export interface Station {
  /** Its own name ('house', 'cake 1'), for tests and the panel. */
  readonly name: string;
  /** Is this a sheep for it (its stage, its wool, its heart)? Places do not matter here. */
  takes(id: number): boolean;
  /** Places free now. Sheep on their way on foot do not hold one. */
  free(): number;
  /** Where a sheep that comes by itself walks to on the map, and how near (metres) counts as there. Null: none come now. */
  door(id: number): { x: number; z: number; r: number } | null;
  /**
   * Is a sheep in the hand over it? (x, z): the spot under the sheep; (seeX, seeZ): the ground its
   * body is seen over from the camera. How far off, metres (the nearest station wins), or null.
   */
  over(id: number, x: number, z: number, seeX: number, seeZ: number): number | null;
  /** The feet of a sheep hanging over it are held at least this high, metres. */
  top?(): number;
  /** Called every tick (all null / false when the hand is empty). */
  cue(hand: HandCue): void;
  /** The sheep is yours from now on: pose() it every frame, let it out in the end. */
  enter(id: number, entry: Entry): void;
  /** It is no longer yours: the player took it ('hand'), or it is gone from the meadow ('gone'). */
  lost(id: number, why: 'hand' | 'gone'): void;
  /**
   * Where a sheep that finds no place here hangs about until there is one, `u` and `v` (0 .. 1) to
   * pick a spot with; its own spot when it is well where it is. Null, or left out: round the door.
   */
  waitAt?(id: number, u: number, v: number): { x: number; z: number } | null;
  /** Where a sheep it does not want (or has no place for) hops off to. Default: towards the camera, clear of `blocks`. */
  off?(id: number): { x: number; z: number };
  /** Round places on the map the sheep walk round. Call stations.moved() when they change. */
  blocks?(): SheepObstacle[];
}

export interface Stations {
  /** Register one; returns a function that takes it away again (its sheep are put down where they are). */
  add(station: Station): () => void;
  readonly all: readonly Station[];
  /** The station that has this sheep, or null. */
  ownerOf(id: number): Station | null;
  /** The sheep a station has. */
  inside(station: Station): number[];
  /** Draw a station's sheep so from now on. False when it is in no station. */
  pose(id: number, pose: Partial<StationPose>): boolean;
  /** How it is drawn now (a copy), or null when it is in no station. */
  poseOf(id: number): StationPose | null;
  /** It hops to a spot and stays the station's (poses in between are overwritten by the hop). */
  hop(id: number, plan: HopPlan): boolean;
  /** It hops out and, where it lands (the nearest spot it may stand on), is the meadow's again. At once no longer the station's. */
  letOut(id: number, plan: HopPlan): boolean;
  /**
   * Take a sheep over, wherever it is: from the meadow, or out of the thing that has it (it hops off
   * that). Nothing of the station is asked or told. False: it is in the hand or in the air.
   */
  seize(id: number, station: Station): boolean;
  /** Its head shakes once: no. */
  shakeHead(id: number): boolean;
  /** A place's blocks, or its doors, moved. */
  moved(): void;
}
