// A cloning machine's shapes (./capsule-view.ts puts them together and moves them; ./busy.ts and
// ./embryo.ts say how). Its body is a model (public/props/level2/clone-base.glb): a soft cream
// block of a base on a grey foot, a cradle on it, a panel with a hood standing up behind the
// cradle with three small lights on its top, a ring at the cradle's right end with a stand for a
// sample tube on it. Made in code, here: the glass capsule lying in the cradle, full of a warm
// liquid (the next lamb is seen in it), the tube with a tuft of wool in it and the thin pipe from
// it down into the liquid, the double helix drawn on the base's front, the lights.
//
// All in the machine's own frame, in metres: on the middle of its foot, x along the capsule (the
// row of machines), +z its front (the way the new sheep come out; the door is made there, right of
// the helix).
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Where things are on the model, in its own frame: 1 high, on the middle of its foot, its length
 * along z, its front (the long side with the double helix) at +x, the panel at -x, the ring and
 * the tube's stand towards -z. Measured off the model.
 */
export const MODEL = {
  long: 0.988,
  /** Its front, at the foot. */
  front: 0.315,
  /** The cradle: the capsule's middle line (x and height), half its width, and from where to where it lies. */
  axisX: 0.09,
  axisY: 0.5,
  r: 0.165,
  from: -0.33,
  to: 0.36,
  /** The three bumps on the panel's top: their x, their z each, the height the lights stand at. */
  lightX: -0.215,
  lightZ: [0.14, 0.05, -0.045],
  lightY: 0.835,
  /** The tube's stand: its middle, its foot and the top of what stands on it. */
  tubeX: 0.06,
  tubeZ: -0.255,
  tubeFoot: 0.76,
  tubeTop: 0.97,
  /** The double helix on the front (the model has it there, in low relief): its middle (z and height), and the front there. */
  helixZ: 0.16,
  helixY: 0.17,
  helixX: 0.3,
  /** The door is made in the front this far along, right of the helix. */
  doorZ: -0.2,
} as const;

/**
 * Which of the model is its trim, in the fence's grey (the rest of it is cream): 1 there, 0
 * elsewhere, from a point on it and the way its face looks, both in the model's own frame (see
 * MODEL). Its foot; the band between the base and the cradle; the ring at the cradle's end and
 * the tube's stand on it; the back, the ends and the top of the panel; the top edge of the
 * cradle. (Shader source: ASCII only.)
 */
export const MODEL_TRIM = /* glsl */ `
float l2Between(float a, float b, float v) {
  return step(a, v) * step(v, b);
}
float l2Trim(vec3 p, vec3 n) {
  float t = step(p.y, 0.088);
  t = max(t, l2Between(0.268, 0.305, p.y));
  t = max(t, step(p.z, -0.31) * step(0.47, p.y));
  t = max(t, l2Between(-0.31, -0.19, p.z) * l2Between(-0.06, 0.18, p.x) * step(0.69, p.y));
  float panel = step(p.x, -0.125) * l2Between(-0.225, 0.33, p.z) * step(0.36, p.y);
  float shell = max(max(step(p.x, -0.285), step(0.8, p.y)), max(step(p.z, -0.185), step(0.29, p.z)));
  t = max(t, panel * shell);
  t = max(t, step(0.7, n.y) * l2Between(0.385, 0.63, p.y) * step(-0.09, p.x));
  return t;
}
`;

/** The flat floor in the capsule is this far over the glass's lowest line (m). */
const BED_UP = 0.25;
/** The sample tube: this wide (m). */
const TUBE_WIDE = 0.44;
/** The double helix: this wide and high (m), with so many rungs. */
const HELIX_WIDE = 1.2;
const HELIX_HIGH = 0.34;
const HELIX_TURNS = 1.25;
export const RUNGS = 9;

/** Where things are on a machine `long` m long (tune level2Models.cloneWide). */
export interface CapsuleFrame {
  /** The model is drawn so many times its size. */
  scale: number;
  /** Half the glass across and its length; the middle of the capsule. */
  r: number;
  glassLong: number;
  axis: Vector3;
  /** The top of the capsule's floor. */
  bedY: number;
  /** The widest round board that lies on that floor. */
  bedWide: number;
  /** The front of the base, and how far along it (to the right as it is looked at) the door is. */
  front: number;
  door: number;
  /** Where the lights stand, from the left as the door is looked at. */
  lights: Vector3[];
  /** The sample tube: the middle of its foot, and its top. */
  tube: Vector3;
  tubeTop: number;
  /** The middle of the double helix on the base's front. */
  helix: Vector3;
}

/** A spot on the model in the machine's frame: turned so that the model's front (+x) is the machine's (+z). */
const spot = (k: number, x: number, y: number, z: number): Vector3 => new Vector3(-k * z, k * y, k * x);

export function capsuleFrame(long: number): CapsuleFrame {
  const k = long / MODEL.long;
  const r = k * MODEL.r;
  const axis = spot(k, MODEL.axisX, MODEL.axisY, (MODEL.from + MODEL.to) / 2);
  return {
    scale: k,
    r,
    glassLong: k * (MODEL.to - MODEL.from),
    axis,
    bedY: axis.y - r + BED_UP,
    bedWide: 2 * Math.sqrt(Math.max(0, 2 * r * BED_UP - BED_UP * BED_UP)),
    front: k * MODEL.front,
    door: -k * MODEL.doorZ,
    lights: MODEL.lightZ.map((z) => spot(k, MODEL.lightX, MODEL.lightY, z)),
    tube: spot(k, MODEL.tubeX, MODEL.tubeFoot, MODEL.tubeZ),
    tubeTop: k * MODEL.tubeTop,
    helix: spot(k, MODEL.helixX, MODEL.helixY, MODEL.helixZ),
  };
}

/** The model (as loaded: any size, on any spot) as a machine's body `long` m long, in the machine's frame. A copy. */
export function bodyOf(model: BufferGeometry, long: number): BufferGeometry {
  const g = model.clone();
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const k = long / Math.max(b.max.z - b.min.z, 1e-6);
  return g
    .translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)
    .rotateY(-Math.PI / 2)
    .scale(k, k, k);
}

/** A round bar along x, `long` long and `r` thick, its middle `dx` along from `at`. */
const bar = (r: number, long: number, at: Vector3, dx = 0, sides = 32): BufferGeometry => new CylinderGeometry(r, r, long, sides).rotateZ(Math.PI / 2).translate(at.x + dx, at.y, at.z);

/** Several shapes as one; `each`: done to every one of them first (for its shading: each is shaded as a thing of its own). */
function merged(parts: BufferGeometry[], each?: (g: BufferGeometry) => unknown): BufferGeometry {
  // (shapes of different makes: all without an index, with the same attributes)
  const flat = parts.map((g) => {
    const f = g.index ? g.toNonIndexed() : g;
    f.deleteAttribute('uv');
    each?.(f);
    return f;
  });
  const out = mergeGeometries(flat);
  for (const g of new Set([...parts, ...flat])) g.dispose();
  return out;
}

export interface CapsuleShapes {
  /** What stands still: the bands round the capsule's ends and the strands of the helix (grey); the capsule's floor; the wool in the tube. */
  grey: BufferGeometry;
  floor: BufferGeometry;
  wool: BufferGeometry;
  /** The glass (the capsule and the sample tube) and the streaks of light on it; the thin pipe in the liquid. */
  glass: BufferGeometry;
  shine: BufferGeometry;
  /** The liquid: a bar round the origin along x, as wide and long as the inside of the glass; its top a flat 1 x 1 on the origin. */
  liquid: BufferGeometry;
  top: BufferGeometry;
  /** A ball 1 across (a bubble, a point of light), a light 1 across on the middle of its foot, a rung 1 x 1 x 1 round the origin, a flat star with four points 1 across that looks along +z. */
  ball: BufferGeometry;
  dome: BufferGeometry;
  rung: BufferGeometry;
  star: BufferGeometry;
}

/** Half the liquid across, and its length. */
export const liquidSize = (f: CapsuleFrame): { r: number; long: number } => ({ r: f.r - 0.03, long: f.glassLong - 0.04 });

/** `unit`: done to every solid part, for its shading (./props-models.ts withUnit). */
export function capsuleShapes(f: CapsuleFrame, unit?: (g: BufferGeometry) => unknown): CapsuleShapes {
  const half = f.glassLong / 2;
  const grey = merged(
    [
      // a band round each end of the glass
      bar(f.r + 0.05, 0.14, f.axis, -(half - 0.07)),
      bar(f.r + 0.05, 0.14, f.axis, half - 0.07),
      // the tube's collar on its stand
      new CylinderGeometry(TUBE_WIDE / 2 + 0.05, TUBE_WIDE / 2 + 0.05, 0.12, 24).translate(f.tube.x, f.tube.y + 0.06, f.tube.z),
      // the two strands of the double helix
      ...helixStrands(f),
    ],
    unit,
  );
  // the wool in the sample tube: a lock standing in it, a tuft out of its top
  const tall = f.tubeTop - f.tube.y;
  const wool = merged(
    [
      new SphereGeometry(0.5, 12, 8).scale(0.28, 0.75 * tall, 0.28).translate(f.tube.x, f.tube.y + 0.5 * tall, f.tube.z),
      new SphereGeometry(0.5, 12, 8).scale(0.46, 0.42, 0.46).translate(f.tube.x - 0.04, f.tubeTop + 0.04, f.tube.z),
      new SphereGeometry(0.5, 12, 8).scale(0.32, 0.36, 0.32).translate(f.tube.x + 0.1, f.tubeTop + 0.2, f.tube.z + 0.03),
    ],
    unit,
  );

  const glass = merged([
    new CylinderGeometry(f.r, f.r, f.glassLong, 40, 1, false).rotateZ(Math.PI / 2).translate(f.axis.x, f.axis.y, f.axis.z),
    new CylinderGeometry(TUBE_WIDE / 2, TUBE_WIDE / 2, tall, 20, 1, true).translate(f.tube.x, f.tube.y + tall / 2, f.tube.z),
  ]);
  // two streaks of light along the top of the glass, towards the front, a broad one and a thin one; and the pipe
  const pipe = sparkPath(f);
  const shine = merged([
    new CylinderGeometry(f.r + 0.005, f.r + 0.005, 0.6 * f.glassLong, 4, 1, true, 0.82, 0.2).rotateZ(Math.PI / 2).translate(f.axis.x - 0.08 * f.glassLong, f.axis.y, f.axis.z),
    new CylinderGeometry(f.r + 0.005, f.r + 0.005, 0.38 * f.glassLong, 2, 1, true, 1.1, 0.06).rotateZ(Math.PI / 2).translate(f.axis.x - 0.15 * f.glassLong, f.axis.y, f.axis.z),
    new TubeGeometry(new CatmullRomCurve3(pipe.getPoints(24).filter((p) => p.y <= f.axis.y + f.r)), 24, 0.03, 6, false),
  ]);

  const l = liquidSize(f);
  return {
    grey,
    floor: new BoxGeometry(f.glassLong - 0.02, 0.06, f.bedWide).translate(f.axis.x, f.bedY - 0.03, f.axis.z),
    wool,
    glass,
    shine,
    liquid: new CylinderGeometry(l.r, l.r, l.long, 40, 1, false).rotateZ(Math.PI / 2),
    top: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    ball: new SphereGeometry(0.5, 12, 8),
    dome: new SphereGeometry(0.5, 16, 8, 0, 2 * Math.PI, 0, Math.PI / 2),
    rung: new BoxGeometry(1, 1, 1),
    star: star(),
  };
}

/** A star with four points, 1 from point to point, its sides drawn in. */
function star(): BufferGeometry {
  const s = new Shape();
  for (let k = 0; k < 8; k++) {
    const r = k % 2 === 0 ? 0.5 : 0.17;
    const a = (k * Math.PI) / 4;
    if (k === 0) s.moveTo(r * Math.sin(a), r * Math.cos(a));
    else s.lineTo(r * Math.sin(a), r * Math.cos(a));
  }
  s.closePath();
  return new ShapeGeometry(s);
}

/** The way a point of light goes: from the top of the sample tube down it, through the glass, to the middle of the capsule. */
export function sparkPath(f: CapsuleFrame): CatmullRomCurve3 {
  const x = f.tube.x - f.axis.x;
  const top = f.axis.y + f.r;
  const at = (dx: number, y: number): Vector3 => new Vector3(f.axis.x + dx, y, f.axis.z);
  return new CatmullRomCurve3(
    [new Vector3(f.tube.x, f.tubeTop, f.tube.z), new Vector3(f.tube.x, f.tube.y, f.tube.z), at(x, top), at(0.94 * x, top - 0.5 * f.r), at(0.62 * x, f.axis.y + 0.25 * f.r), at(0.3 * x, f.axis.y + 0.08 * f.r), at(0.08 * x, f.axis.y)],
    false,
    'catmullrom',
    0.4,
  );
}

/** How high the helix's first strand is over its middle line, `u` of the way along it (0 .. 1); the other one is as far under. */
const strand = (u: number): number => (HELIX_HIGH / 2) * Math.sin(2 * Math.PI * HELIX_TURNS * u + 0.5);

function helixStrands(f: CapsuleFrame): BufferGeometry[] {
  return [1, -1].map((side) => {
    const points: Vector3[] = [];
    for (let k = 0; k <= 36; k++) points.push(new Vector3(f.helix.x + (k / 36 - 0.5) * HELIX_WIDE, f.helix.y + side * strand(k / 36), f.helix.z + 0.01));
    return new TubeGeometry(new CatmullRomCurve3(points), 48, 0.028, 6, false);
  });
}

/** The helix's rungs, from the left: each one's middle and its height (0: the strands cross there, none is drawn). */
export function helixRungs(f: CapsuleFrame): { at: Vector3; high: number }[] {
  return Array.from({ length: RUNGS }, (_, k) => {
    const u = (k + 0.5) / RUNGS;
    const high = 2 * Math.abs(strand(u)) - 0.05;
    return { at: new Vector3(f.helix.x + (u - 0.5) * HELIX_WIDE, f.helix.y, f.helix.z + 0.01), high: high > 0.06 ? high : 0 };
  });
}
