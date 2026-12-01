// The cloning machines as drawn (their shapes: ./capsule-shapes.ts; what each does now: ./busy.ts
// and ./embryo.ts, handed over by ./props-view.ts). One group for each machine: its body (the
// model) and the few solid parts made in code, the glass, and what moves: the liquid in the
// capsule and the small bubbles going up in it, the lamb (first its outline, then solid from
// below), the points of light from the sample tube, the lights on top, the rungs of the double
// helix, the door in the base and the lift in the capsule's floor.
import { Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, ShaderMaterial, Vector3 } from 'three';
import type { BufferGeometry, CatmullRomCurve3, Material, WebGLProgramParametersWithUniforms } from 'three';
import type { Tune } from '../config/tune';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { Toon } from '../props/toon';
import { bodyOf, capsuleFrame, capsuleShapes, helixRungs, liquidSize, sparkPath } from './capsule-shapes';
import type { CapsuleFrame, CapsuleShapes } from './capsule-shapes';
import { DOOR_RISE, DOOR_TUCK, doorShapes } from './clone-door';
import type { DoorShapes } from './clone-door';
import type { EmbryoPose } from './embryo';
import { embryoMatrices, embryoShapes } from './embryo-shapes';
import type { EmbryoShapes } from './embryo-shapes';

/** A cloning machine on the map. */
export interface CloneAt {
  x: number;
  z: number;
  /** The way the new sheep come out (radians round y; 0 = +z): its front, with the door, looks that way. */
  out?: number;
  /** This much wider, and as much lower (1: at rest). */
  swell?: number;
  /** Thrown back from its door by this much (m: as it spits a sheep out). */
  kick?: number;
  /** The door in its base: 0 shut .. 1 open. */
  door?: number;
  /** The lift in its capsule's floor, and what stands on it: 0 up .. 1 down in the base. */
  lift?: number;
  /** Its lights, from the left as its door is looked at: 0 dark, 1 lit, more as one swells coming on (./busy.ts). Left out: all dark. */
  lights?: readonly number[];
  /** The liquid in its capsule: 0 none .. 1 full. Left out: full. */
  liquid?: number;
  /** The points of light from its sample tube: 0 not yet .. 1 all in. */
  flow?: number;
  /** The stars that fly up from its lights as a sheep comes out: 0 just off .. 1 gone; left out or below 0: none. */
  stars?: number;
  /** This share of the rungs of its double helix is lit. */
  helix?: number;
  /** Seconds its bubbles have been going up; left out: none are seen (it stands still). */
  fizz?: number;
  /** What is seen in its capsule (./embryo.ts); left out or null: nothing. */
  embryo?: EmbryoPose | null;
}

/** What the machines are made of that other things are made of too (./props-models.ts). */
export interface CapsuleMaterials {
  /** The model's own, and the same stuff in one colour each for the parts made in code. */
  body: Material;
  cream: Material;
  grey: Material;
  glass: Material;
  shine: Material;
  /** A bubble, and the lamb's outline. */
  bubble: Material;
  /** Behind the door, and down the lift's pit. */
  dark: Material;
}

export interface CapsuleView {
  /** Draw these machines (in place of those drawn before). */
  lay(list: readonly CloneAt[]): void;
  readonly count: number;
  dispose(): void;
}

/** The lift's board is this thick (m), and this far over the capsule's floor when it is up. */
const LIFT_THICK = 0.07;
const LIFT_UP = 0.02;
/** So many bubbles in a capsule, so many points of light from a sample tube (one behind the other, the last this share of the way behind the first). */
const BUBBLES = 8;
const SPARKS = 5;
const SPARK_TAIL = 0.55;
/** So many stars fly up from the lights, this far (m), each this big at its biggest (m). */
const STARS = 6;
const STAR_FAR = 1.5;
const STAR_SIZE = 0.42;
/** The lamb's outline is this much bigger than the lamb. */
const OUTLINE = 1.12;

const liquidVertex = /* glsl */ `
varying float vLiquidY;
void main() {
  vLiquidY = position.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const liquidFragment = /* glsl */ `
uniform vec3 uLiquidColour;
uniform vec3 uLiquidLook;
uniform float uLiquidLevel;
varying float vLiquidY;
void main() {
  if (vLiquidY > uLiquidLevel) discard;
  // (a little deeper in colour low down; thin before what is in it, solid behind it)
  float low = 1.0 - smoothstep(-uLiquidLook.y, uLiquidLook.y, vLiquidY);
  gl_FragColor = vec4(uLiquidColour * (1.0 - 0.1 * low), (gl_FrontFacing ? uLiquidLook.z : uLiquidLook.x) * (1.0 + 0.2 * low));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** A lamb's own material, drawn only below a height in the world (uniform uLambTo): it is seen filling from its feet up. */
function fillingToon(tune: Tune, light: string, mid: string, dark: string, to: { value: number }): Toon {
  const toon = createToon(tune, { ...PLAIN_LOOK, light, mid, dark });
  const material = toon.material;
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uLambTo = to;
    if (!shader.vertexShader.includes('#include <project_vertex>') || !shader.fragmentShader.includes('void main() {')) throw new Error('level 2 lamb: shader lines not found');
    shader.vertexShader = `varying float vLambY;\n${shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvLambY = (modelMatrix * vec4(transformed, 1.0)).y;')}`;
    shader.fragmentShader = `uniform float uLambTo;\nvarying float vLambY;\n${shader.fragmentShader.replace('void main() {', 'void main() {\nif (vLambY > uLambTo) discard;')}`;
  };
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${cacheKey()}-level2-lamb`;
  return toon;
}

/** A number from 0 to 1 that is always the same for the same two numbers. */
const chance = (i: number, k: number): number => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const UP = new Vector3(0, 1, 0);
const NONE = new Matrix4().makeScale(0, 0, 0);
const at = (x: number, y: number, z: number, sx: number, sy = sx, sz = sx): Matrix4 => new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeScale(sx, sy, sz));

interface Machine {
  group: Group;
  liquid: Mesh;
  level: { value: number };
  top: Mesh;
  bubbles: InstancedMesh;
  sparks: InstancedMesh;
  stars: InstancedMesh;
  lights: InstancedMesh;
  rungs: InstancedMesh;
  leaf: Mesh;
  pad: Mesh;
  /** The lamb's parts, solid and as an outline, and the height it is solid to. */
  lamb: Record<'body' | 'head' | 'face' | 'tuft' | 'legs', Mesh>;
  outline: Record<'body' | 'head' | 'legs', Mesh>;
  solidTo: { value: number };
  freeing: { dispose(): void }[];
}

/** `model`: the body's model as loaded; `unit`: done to every solid shape, for its shading (./props-models.ts withUnit). */
export function buildCapsules(tune: Tune, parent: Group, mats: CapsuleMaterials, model: BufferGeometry, unit: (g: BufferGeometry) => BufferGeometry): CapsuleView {
  const num = (k: string): number => tune.get(`level2Models.${k}` as 'level2Models.cloneWide');
  const hex = (k: string): string => tune.get(`level2Models.${k}` as 'level2Models.accent') as string;
  const look = (k: string): string => tune.get(`sheepLook2.${k}` as 'sheepLook2.leg') as string;

  // what every machine shares: its shapes (made again when a size changes), and the stuff of its small parts
  let frame: CapsuleFrame | null = null;
  let shapes: CapsuleShapes | null = null;
  let body: BufferGeometry | null = null;
  let path: CatmullRomCurve3 | null = null;
  let long = 0;
  const lamb: EmbryoShapes = embryoShapes();
  const door: DoorShapes = doorShapes();
  for (const g of [door.frame, door.leaf, door.pad]) unit(g);
  let machines: Machine[] = [];
  /** A light, a rung, a point of light: unlit, each in its own colour (lit or not). */
  const lampMat = new MeshBasicMaterial();
  const woolToon = createToon(tune, { ...PLAIN_LOOK, light: look('woolLight'), mid: look('woolMid'), dark: look('woolDark') });
  const topMat = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  /** The capsule's floor: unlit, in the colour the liquid gives the cradle behind it, so the capsule is one colour when full. */
  const floorMat = new MeshBasicMaterial();
  const liquidColour = { value: new Color() };
  const liquidLook = { value: new Vector3() };
  const silver = new Color();
  const accent = new Color();
  const colours = (): void => {
    silver.set(hex('silver'));
    accent.set(hex('accent'));
    liquidColour.value.set(hex('liquid'));
    topMat.color.set(hex('liquidTop'));
    floorMat.color.set(hex('capsuleFloor'));
    topMat.opacity = num('liquidTopOpacity');
  };
  colours();
  const stop = tune.onChange((p) => {
    if (p.startsWith('level2Models.')) colours();
  });

  const drop = (): void => {
    for (const m of machines) {
      parent.remove(m.group);
      for (const f of m.freeing) f.dispose();
    }
    machines = [];
    if (shapes) for (const g of Object.values(shapes)) g.dispose();
    body?.dispose();
    shapes = null;
    body = null;
  };

  const shaped = (): void => {
    const next = num('cloneWide');
    if (next === long && shapes) return;
    drop();
    long = next;
    frame = capsuleFrame(next);
    shapes = capsuleShapes(frame, unit);
    body = unit(bodyOf(model, next));
    path = sparkPath(frame);
  };

  const make = (): Machine => {
    const s = shapes!;
    const f = frame!;
    const group = new Group();
    group.name = 'level2-clone-capsule';
    const freeing: { dispose(): void }[] = [];
    const mesh = (g: BufferGeometry, m: Material, cast = false, order = 0): Mesh => {
      const it = new Mesh(g, m);
      it.castShadow = cast;
      it.receiveShadow = false;
      it.renderOrder = order;
      it.frustumCulled = false;
      group.add(it);
      return it;
    };
    const many = (g: BufferGeometry, m: Material, n: number, order = 0): InstancedMesh => {
      const it = new InstancedMesh(g, m, n);
      it.castShadow = false;
      it.receiveShadow = false;
      it.renderOrder = order;
      it.frustumCulled = false;
      for (let i = 0; i < n; i++) it.setMatrixAt(i, NONE);
      group.add(it);
      freeing.push(it);
      return it;
    };
    // what stands still
    mesh(body!, mats.body, true);
    mesh(s.grey, mats.grey);
    mesh(s.floor, floorMat);
    mesh(s.wool, woolToon.material);
    const fixed = (g: BufferGeometry, m: Material, cast: boolean, where: Matrix4): Mesh => {
      const it = mesh(g, m, cast);
      it.matrixAutoUpdate = false;
      it.matrix.copy(where);
      return it;
    };
    fixed(door.frame, mats.grey, true, doorAt(f));
    fixed(door.hole, mats.dark, false, doorAt(f));
    fixed(door.pit, mats.dark, false, at(f.axis.x, f.bedY + LIFT_UP / 2, f.axis.z, 0.96 * padWide(f)));
    const leaf = fixed(door.leaf, mats.cream, true, doorAt(f));
    const pad = fixed(door.pad, mats.grey, false, at(f.axis.x, f.bedY + LIFT_UP, f.axis.z, padWide(f), LIFT_THICK, padWide(f)));

    // the lamb: solid as far up as it is filled, and its outline (drawn before the liquid, which is before the glass)
    const solidTo = { value: Infinity };
    const skin = fillingToon(tune, look('bodyLight'), look('bodyMid'), look('bodyDark'), solidTo);
    const face = fillingToon(tune, look('head'), look('headMid'), look('headDark'), solidTo);
    const legs = fillingToon(tune, look('leg'), look('leg'), look('leg'), solidTo);
    freeing.push(skin, face, legs);
    const part = (g: BufferGeometry, m: Material, order = 0): Mesh => {
      const it = mesh(g, m, false, order);
      it.matrixAutoUpdate = false;
      it.visible = false;
      return it;
    };
    const parts = {
      body: part(lamb.ball, skin.material),
      head: part(lamb.ball, face.material),
      face: part(lamb.face, legs.material),
      tuft: part(lamb.tuft, skin.material),
      legs: part(lamb.legs, legs.material),
    };
    const outline = { body: part(lamb.ball, mats.bubble, 1), head: part(lamb.ball, mats.bubble, 1), legs: part(lamb.legs, mats.bubble, 1) };

    // the liquid, its top, the bubbles in it
    const level = { value: 0 };
    const liquidMat = new ShaderMaterial({
      vertexShader: liquidVertex,
      fragmentShader: liquidFragment,
      uniforms: { uLiquidColour: liquidColour, uLiquidLook: liquidLook, uLiquidLevel: level },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    freeing.push(liquidMat);
    const liquid = mesh(s.liquid, liquidMat, false, 2);
    liquid.position.copy(f.axis);
    const top = mesh(s.top, topMat, false, 3);
    const bubbles = many(s.ball, mats.bubble, BUBBLES, 1);
    const sparks = many(s.ball, lampMat, SPARKS);
    const stars = many(s.star, lampMat, STARS);
    const lights = many(s.dome, lampMat, f.lights.length);
    const rungs = many(s.rung, lampMat, helixRungs(f).length);
    mesh(s.glass, mats.glass, false, 4);
    mesh(s.shine, mats.shine, false, 5);
    parent.add(group);
    return { group, liquid, level, top, bubbles, sparks, stars, lights, rungs, leaf, pad, lamb: parts, outline, solidTo, freeing };
  };

  /** The lift's board: as wide as tune says, or as the capsule's floor has room for. */
  const padWide = (f: CapsuleFrame): number => Math.min(num('liftWide'), 0.96 * f.bedWide);
  /** The door: in the base's front, on the ground. */
  const doorAt = (f: CapsuleFrame): Matrix4 => at(f.door, 0, f.front, num('doorSize'));

  const pose = (m: Machine, c: CloneAt): void => {
    const f = frame!;
    const s = c.swell ?? 1;
    const kick = c.kick ?? 0;
    m.group.position.set(c.x - Math.sin(c.out ?? 0) * kick, 0, c.z - Math.cos(c.out ?? 0) * kick);
    m.group.quaternion.copy(new Quaternion().setFromAxisAngle(UP, c.out ?? 0));
    m.group.scale.set(s, 1 / s, s);

    // the door's board slides up (its top tucked in a little: it stands only a little over the base)
    const open = c.door ?? 0;
    m.leaf.matrix.copy(doorAt(f).multiply(at(0, DOOR_RISE * open, 0, 1, 1 - DOOR_TUCK * Math.min(1, Math.max(0, open)), 1)));
    // the lift: a round board on the capsule's floor, down into the base by as much as that floor is up
    const down = (c.lift ?? 0) * f.bedY;
    const wide = padWide(f);
    m.pad.matrix.copy(at(f.axis.x, f.bedY + LIFT_UP - down, f.axis.z, wide, LIFT_THICK, wide));

    // the lights on the panel behind, in a row; the rungs of the helix
    const lightSize = num('lightSize');
    f.lights.forEach((p, k) => {
      const on = c.lights?.[k] ?? 0;
      m.lights.setMatrixAt(k, at(p.x, p.y, p.z, lightSize * (on > 0 ? on : 1)));
      m.lights.setColorAt(k, on > 0 ? accent : silver);
    });
    const rungs = helixRungs(f);
    rungs.forEach((r, k) => {
      m.rungs.setMatrixAt(k, r.high > 0 ? at(r.at.x, r.at.y, r.at.z, 0.04, r.high, 0.03) : NONE);
      m.rungs.setColorAt(k, (c.helix ?? 0) * rungs.length >= k + 0.5 ? accent : silver);
    });

    // the liquid, up to its level; its top is as wide as the capsule is there
    const l = liquidSize(f);
    const full = Math.min(0.97, Math.max(0, c.liquid ?? 1) * num('liquidFull'));
    const levelY = -l.r + full * 2 * l.r;
    m.level.value = levelY;
    liquidLook.value.set(num('liquidOpacity'), l.r, num('liquidFront'));
    const chord = 2 * Math.sqrt(Math.max(0, l.r * l.r - levelY * levelY));
    const surface = f.axis.y + levelY;
    m.liquid.visible = full > 0.01;
    // (under the capsule's floor it is not seen)
    m.top.visible = surface > f.bedY + 0.03;
    m.top.position.set(f.axis.x, surface, f.axis.z);
    m.top.scale.set(l.long, 1, chord);

    // the bubbles: each on its own spot, going up from the floor to the top again and again
    const fizz = c.fizz;
    const deep = surface - f.bedY;
    const small = num('fizzSize');
    for (let i = 0; i < BUBBLES; i++) {
      if (fizz === undefined || deep < 0.3) {
        m.bubbles.setMatrixAt(i, NONE);
        continue;
      }
      // (slowly: the liquid is thick)
      const u = (fizz / (num('fizzTime') * (0.75 + 0.5 * chance(i, 1))) + chance(i, 2)) % 1;
      const y = f.bedY + 0.06 + u * (deep - 0.1);
      const room = 0.8 * Math.sqrt(Math.max(0, f.r * f.r - (y - f.axis.y) ** 2));
      // (every other one near the middle, where the lamb is)
      const x = f.axis.x + (i % 2 === 0 ? 0.16 : 0.44) * f.glassLong * (2 * chance(i, 3) - 1) + 0.04 * Math.sin(2 * Math.PI * (u * 1.5 + chance(i, 4)));
      const d = small * (0.6 + 0.7 * chance(i, 5)) * Math.min(1, 8 * u, 12 * (1 - u));
      m.bubbles.setMatrixAt(i, at(x, y, f.axis.z + room * (2 * chance(i, 6) - 1), d));
    }

    // the points of light from the sample tube, one behind the other
    const flow = c.flow ?? 0;
    for (let k = 0; k < SPARKS; k++) {
      const u = flow * (1 + SPARK_TAIL) - (SPARK_TAIL * k) / (SPARKS - 1);
      if (!(flow > 0 && flow < 1 && u > 0 && u < 1)) {
        m.sparks.setMatrixAt(k, NONE);
        continue;
      }
      const p = path!.getPoint(u);
      m.sparks.setMatrixAt(k, at(p.x, p.y, p.z, num('sparkSize') * Math.sqrt(Math.sin(Math.PI * u))));
      m.sparks.setColorAt(k, accent);
    }
    // the stars: out of the middle light, up and to both sides, fast at first, turning; small, big, small
    const flown = c.stars ?? -1;
    const middle = f.lights[Math.floor(f.lights.length / 2)];
    for (let k = 0; k < STARS; k++) {
      if (!(flown >= 0 && flown < 1)) {
        m.stars.setMatrixAt(k, NONE);
        continue;
      }
      const a = (-0.95 + (1.9 * (k + 0.5)) / STARS) * (Math.PI / 2);
      const far = STAR_FAR * (0.7 + 0.5 * chance(k, 7)) * (1 - (1 - flown) ** 3);
      const size = STAR_SIZE * (0.7 + 0.5 * chance(k, 8)) * Math.sin(Math.PI * Math.min(1, flown * 1.05)) ** 0.6;
      m.stars.setMatrixAt(
        k,
        new Matrix4()
          .makeTranslation(middle.x + far * Math.sin(a), middle.y + 0.3 + far * Math.cos(a), middle.z + 0.4)
          .multiply(new Matrix4().makeRotationX(-0.6))
          .multiply(new Matrix4().makeRotationZ(2.5 * flown + k))
          .multiply(new Matrix4().makeScale(size, size, size)),
      );
      m.stars.setColorAt(k, accent);
    }
    for (const it of [m.bubbles, m.sparks, m.stars, m.lights, m.rungs]) {
      it.instanceMatrix.needsUpdate = true;
      if (it.instanceColor) it.instanceColor.needsUpdate = true;
    }

    // the lamb: it stands on the lift, and goes down with it
    const e = c.embryo ?? null;
    for (const p of [...Object.values(m.lamb), ...Object.values(m.outline)]) p.visible = false;
    if (!e) return;
    const floorY = f.bedY + LIFT_UP + LIFT_THICK - down;
    const floor = new Matrix4().makeTranslation(f.axis.x, floorY, f.axis.z);
    const solid = embryoMatrices(e, floor);
    // (in the world: the machine is as much lower as it is wider)
    m.solidTo.value = Number.isFinite(e.solidTo) ? (floorY + e.solidTo) / s : 1e9;
    const some = e.lamb > 0;
    for (const k of ['body', 'head', 'face', 'legs'] as const) {
      m.lamb[k].visible = some;
      m.lamb[k].matrix.copy(solid[k]);
    }
    m.lamb.tuft.visible = some;
    m.lamb.tuft.matrix.copy(solid.face);
    if (e.outline > 0) {
      const round = embryoMatrices(e, floor, OUTLINE * e.outline);
      for (const k of ['body', 'head', 'legs'] as const) {
        m.outline[k].visible = true;
        m.outline[k].matrix.copy(round[k]);
      }
    }
  };

  return {
    lay(list) {
      shaped();
      while (machines.length > list.length) {
        const m = machines.pop()!;
        parent.remove(m.group);
        for (const f of m.freeing) f.dispose();
      }
      while (machines.length < list.length) machines.push(make());
      list.forEach((c, i) => pose(machines[i], c));
    },
    get count() {
      return machines.length;
    },
    dispose() {
      stop();
      drop();
      for (const g of [...Object.values(lamb), ...Object.values(door)]) g.dispose();
      lampMat.dispose();
      topMat.dispose();
      floorMat.dispose();
      woolToon.dispose();
    },
  };
}
