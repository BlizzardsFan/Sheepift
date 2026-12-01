// The door in the front of a cloning machine's base and the lift in its capsule, made in code
// (./capsule-view.ts lays them, ./busy.ts says how far open and how far down). Of a piece with the
// machine: the door's frame is a fat soft arch in the fence's grey; the door itself a cream board
// that slides straight up behind the frame's top and stands out over it while it is open; behind
// it a doorway in a soft dusky brown (not black). The lift is a round grey board on the capsule's
// floor that the lamb stands on, and goes down into the base with it; the pit it leaves is in the
// doorway's colour.
//
// The door's shapes are in a frame of ones: its opening 1 wide and 1 high (straight for the lower
// half, a half circle over it), on the middle of its sill, looking along +z, z = 0 the base's side.
// The lift's are 1 across: the board 1 high on the middle of its foot, the pit flat.
import { BufferGeometry, CatmullRomCurve3, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Shape, ShapeGeometry, TubeGeometry, Vector3 } from 'three';

export interface DoorShapes {
  frame: BufferGeometry;
  leaf: BufferGeometry;
  hole: BufferGeometry;
  pad: BufferGeometry;
  pit: BufferGeometry;
}

/** The frame's tube is this thick, its middle line this far before the base's side; the board is this thick. */
const TUBE = 0.2;
const PROUD = 0.2;
const BOARD = 0.05;
/** The open door stands this far up (of its height: the doorway is clear for a lamb), this share less high than shut (its top stands only a little over the rim of the base). */
export const DOOR_RISE = 0.92;
export const DOOR_TUCK = 0.3;

/** The doorway's outline, `grow` times its size about the middle of its sill. */
function arch(grow: number): Shape {
  const s = new Shape();
  const r = 0.5 * grow;
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, r);
  s.absarc(0, r, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  return s;
}

export function doorShapes(): DoorShapes {
  // the frame: up one side, over in a half circle, down the other, its inner side on the doorway's edge
  const r = 0.5 + TUBE / 2;
  const points: Vector3[] = [new Vector3(-r, 0, PROUD), new Vector3(-r, 0.25, PROUD)];
  for (let k = 0; k <= 16; k++) {
    const a = Math.PI - (k / 16) * Math.PI;
    points.push(new Vector3(r * Math.cos(a), 0.5 + r * Math.sin(a), PROUD));
  }
  points.push(new Vector3(r, 0.25, PROUD), new Vector3(r, 0, PROUD));
  const frame = new TubeGeometry(new CatmullRomCurve3(points, false, 'catmullrom', 0.2), 48, TUBE / 2, 10, false);
  // the board: flat, between the base's side and the frame
  const leaf = new ExtrudeGeometry(arch(1.04), { depth: BOARD, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, 0.03);
  // the doorway: a flat patch on the base's side, behind the board
  const hole = new ShapeGeometry(arch(1.04), 16).translate(0, 0, 0.02);
  const pad = new CylinderGeometry(0.5, 0.5, 1, 32).translate(0, 0.5, 0);
  const pit = new CircleGeometry(0.5, 32).rotateX(-Math.PI / 2);
  return { frame, leaf, hole, pad, pit };
}
