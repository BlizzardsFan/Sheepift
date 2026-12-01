// The wool carts as drawn (no rules here; ./vacuum.ts has them): a model (public/props/level2/
// vacuum.glb: a cream cart on a grey bed and four wheels, a round funnel at its front, a grey band
// round its body, an open box on its back deck), drawn in the stuff this level's other things are
// made of (./props-models.ts modelMaterial) in the colours its own picture has, as what stands
// behind the fence is (./backdrop.ts). It is in two pieces only so that the box can move. Each
// stands where the rules have it, its funnel the way they say, as long as they say (the model is
// 1 long; its height and width follow).
//
// What moves, all of it by being moved, turned or scaled:
//   - the wind before a funnel (./vacuum-wind.ts): light and thin, in the fan the cart draws
//     from, there while it draws (./vacuum-pose.ts drawOf) and gone when it does not;
//   - the wool of the sheep at a funnel: bit after bit of it, a small tuft off the sheep's back
//     that is drawn out long and thin and goes into the funnel (./vacuum-pose.ts bitsNow), from
//     the moment the sheep is caught till it is bare;
//   - one caught by a fan (./vacuum.ts) skids to the funnel as the super wool cart's sheep do: a
//     puff of dust at its feet as it is caught, and two tracks on the floor behind it as far as it
//     has been dragged (closing up once it is let go);
//   - a cart: it hums while it draws and swallows again and again as the bits go in;
//   - the box, cut out of the model so that it can: one bounce as a sheep's first wool comes into
//     it, and no more for that sheep; and wool heaped in it, as much as there is, up over its rim:
//     it grows as the coat on the sheep goes (woolIn), and is whole as the last of that is in. A
//     ball of wool goes off from where the heap lies (bagMouth), and the heap is gone with it. With
//     no wool in it it is seen to be empty.
// Nothing is drawn before there is a cart.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { loadModelFile } from '../props/factory-models';
import { clayGeometry } from '../props/level1-clay';
import { puffGeometry } from '../props/puff';
import { createToon } from '../props/toon';
import type { Toon } from '../props/toon';
import { sheepShape } from '../sheep/anim';
import type { SheepHandle } from '../sheep/index';
import { layersOf } from '../sheep/sim';
import { springTo } from '../stations/curves';
import type { Spring } from '../stations/curves';
import { woolLook } from '../wool/look';
import { woolPuffSpec } from '../wool/params';
import { CREAM_SHIFT, modelMaterial, slice } from './props-models';
import { caughtAt, caughtHeading } from './vacuum';
import type { Caught, Vacuum, VacuumNumbers } from './vacuum';
import { bitsIn, bitsNow, cartLean, drawOf, woolIn, woolOff } from './vacuum-pose';
import { buildVacuumWind } from './vacuum-wind';
import type { WindKind } from './vacuum-wind';

/** The model, in public/props/. */
export const VACUUM_FILE = 'level2/vacuum.glb';

/**
 * Where things are on the model, in its own frame (1 long, its middle on the floor at 0; x towards
 * the funnel, y up): the funnel's lip (its middle's height, its radius) and where the funnel
 * begins; the box (what of the model is behind `front` and over `deck`, and the floor of its
 * hollow), its hollow, the middle of its foot, and its mouth (where a ball of wool goes off
 * from).
 */
export const CART = {
  high: 0.737,
  wide: 0.733,
  lip: { y: 0.48, r: 0.2 },
  funnel: 0.33,
  box: {
    front: -0.055,
    deck: 0.378,
    /** Its hollow: from `back` to `fore` along the cart, `half` to each side, its floor `floor` up. */
    hollow: { back: -0.435, fore: -0.095, half: 0.195, floor: 0.37 },
    foot: { x: -0.27, y: 0.378 },
    mouth: { x: -0.265, y: 0.72 },
    /** The wool in it lies this high up (the box is deep: on its floor a little wool would not be seen from above), and no wider than this to its front and back, and to its sides. */
    wool: { y: 0.6, long: 0.15, wide: 0.17 },
  },
  /** Its wheels stand this far before and behind its middle. */
  wheels: 0.24,
} as const;

export interface VacuumView {
  /** For tests: is the model there, how many carts are drawn, how many funnels have wind before them, how many bits of wool are in the air, how many boxes show wool; each box's height against its own and the size of the wool heaped in it (m); the wind: which way it is drawn and how much of it is seen. */
  state(): { on: boolean; drawn: number; winds: number; bits: number; heaps: number; boxes: number[]; heaped: number[]; wind: { kind: WindKind; lines: number; arcs: number } };
  /** Where a ball of wool goes off from: the middle of the wool heaped in that cart's box, or with none shown its mouth, on the map. */
  bagMouth(cart: number): { x: number; y: number; z: number };
  step(dt: number, now: number): void;
}

export interface VacuumParts {
  num: () => VacuumNumbers;
  vacuum: Vacuum;
  sheep: SheepHandle;
  /** A ball of so many puffs is this big (m). */
  ball: (puffs: number) => number;
  /** A puff of dust this wide (m) at a spot on the floor (one caught by a fan, at its feet). */
  dust?: (x: number, z: number, wide: number) => void;
  /** How the wind is drawn (./vacuum-wind.ts). Left out: arcs. */
  wind?: WindKind;
}

/** The corners of `g`'s faces, three by three: its index, or with none its points in their order. */
function cornersOf(g: BufferGeometry): { count: number; at: (k: number) => number } {
  const index = g.index;
  return index ? { count: index.count, at: (k) => index.getX(k) } : { count: g.getAttribute('position').count, at: (k) => k };
}

/** The faces of `g` for which `pick` says so (by the middle of each), as a geometry of its own with only the points they use. */
function facesOf(g: BufferGeometry, pick: (x: number, y: number, z: number) => boolean): BufferGeometry {
  const p = g.getAttribute('position');
  const corners = cornersOf(g);
  const map = new Map<number, number>();
  const faces: number[] = [];
  for (let i = 0; i + 2 < corners.count; i += 3) {
    const [a, b, c] = [corners.at(i), corners.at(i + 1), corners.at(i + 2)];
    if (!pick((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3)) continue;
    for (const v of [a, b, c]) {
      if (!map.has(v)) map.set(v, map.size);
      faces.push(map.get(v)!);
    }
  }
  const out = new BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const from = g.getAttribute(name);
    const to = new Float32Array(map.size * from.itemSize);
    for (const [v, k] of map) for (let a = 0; a < from.itemSize; a++) to[k * from.itemSize + a] = from.getComponent(v, a);
    out.setAttribute(name, new BufferAttribute(to, from.itemSize));
  }
  out.setIndex(faces);
  out.computeBoundingSphere();
  return out;
}

/** For the toon's rounding and its shade low down (attribute puffUnit): where each point of `g` is in the box round it, -1 .. 1. */
function unitIn(g: BufferGeometry): BufferGeometry {
  g.computeBoundingBox();
  const frame = g.boundingBox!;
  const mid = frame.getCenter(new Vector3());
  const half = frame.getSize(new Vector3()).multiplyScalar(0.5).max(new Vector3(1e-3, 1e-3, 1e-3));
  g.setAttribute('puffUnit', new BufferAttribute(Float32Array.from(g.getAttribute('position').array, (v, k) => (v - mid.getComponent(k % 3)) / half.getComponent(k % 3)), 3));
  return g;
}

/**
 * The cart's model in two pieces (CART says where they are): the box, which moves, and the
 * rest. `whole` is the model as its file has it (its funnel towards +z) and is turned here. The
 * box is cut off straight, at its front and at the deck it stands on. Each piece is rounded and
 * shaded low down in its own box.
 */
function cartParts(whole: BufferGeometry): { body: BufferGeometry; box: BufferGeometry } {
  const g = whole.index ? whole.toNonIndexed() : whole.clone();
  g.rotateY(Math.PI / 2);
  const C = CART;
  const h = C.box.hollow;
  const inHollow = (x: number, y: number, z: number): boolean => x > h.back && x < h.fore && Math.abs(z) < h.half && y > h.floor - 0.03;
  const back = slice(g, 0, -2, C.box.front);
  const deck = slice(back, 1, -1, C.box.deck);
  const box = merged([slice(back, 1, C.box.deck, 2), facesOf(deck, inHollow)]);
  const body = merged([slice(g, 0, C.box.front, 2), facesOf(deck, (x, y, z) => !inHollow(x, y, z))]);
  for (const part of [body, box]) unitIn(part);
  for (const used of [g, back, deck]) used.dispose();
  return { body, box };
}

/** Shapes with no index and the same attributes, as one. */
function merged(parts: BufferGeometry[]): BufferGeometry {
  const out = new BufferGeometry();
  for (const name of Object.keys(parts[0].attributes)) {
    const size = parts[0].getAttribute(name).itemSize;
    const all = parts.map((g) => (g.index ? g.toNonIndexed() : g).getAttribute(name).array as Float32Array);
    const joined = new Float32Array(all.reduce((n, a) => n + a.length, 0));
    let at = 0;
    for (const a of all) {
      joined.set(a, at);
      at += a.length;
    }
    out.setAttribute(name, new BufferAttribute(joined, size));
  }
  return out;
}

/**
 * The super wool cart's wind (./out/super-vac-view.ts), in the funnel's own frame (x out of it, 1 = the lip's radius): `count`
 * round strands winding in to its middle, each fat in its middle and thin to a point at its ends.
 */
export function windShape(count = 3): BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  const steps = 36;
  const round = 6;
  const line = (phase: number, s: number): Vector3 => {
    // (from before the lip and a little wider than it, round and in to its middle)
    const r = 0.18 + 0.9 * (1 - s) ** 0.9;
    const a = phase + 2 * Math.PI * 0.8 * s;
    return new Vector3(1.8 * (1 - s) ** 1.2 - 0.2, r * Math.cos(a), r * Math.sin(a));
  };
  const along = new Vector3();
  const u = new Vector3();
  const v = new Vector3();
  for (let k = 0; k < count; k++) {
    const base = at.length / 3;
    const phase = (k / count) * 2 * Math.PI;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const p = line(phase, s);
      along.subVectors(line(phase, Math.min(1, s + 0.01)), line(phase, Math.max(0, s - 0.01))).normalize();
      // (two ways across the strand: away from the funnel's middle line, and across that)
      u.set(0, p.y, p.z).normalize();
      v.crossVectors(along, u).normalize();
      u.crossVectors(v, along).normalize();
      const thick = 0.1 * Math.sin(Math.PI * s) ** 0.7;
      for (let j = 0; j < round; j++) {
        const a = (j / round) * 2 * Math.PI;
        at.push(p.x + thick * (Math.cos(a) * u.x + Math.sin(a) * v.x), p.y + thick * (Math.cos(a) * u.y + Math.sin(a) * v.y), p.z + thick * (Math.cos(a) * u.z + Math.sin(a) * v.z));
      }
      if (i < steps) {
        for (let j = 0; j < round; j++) {
          const q = base + i * round + j;
          const next = base + i * round + ((j + 1) % round);
          index.push(q, next, q + round, next, next + round, q + round);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The wool heaped in a box, 2 across: a few lumps round a middle. */
function heapShape(tune: Tune): BufferGeometry {
  const round = puffGeometry({ ...woolPuffSpec(tune, 0), count: 22, core: 0.8, lobeMin: 0.3, lobeMax: 0.42, bump: 0.5 });
  const box = round.boundingBox!.getSize(new Vector3());
  round.scale(2 / box.x, 2 / box.y, 2 / box.z);
  return round;
}

/** The wool in a box against the ball it flies off as: so much wider, and so high. */
const HEAP = { wide: 1.3, high: 0.8 };
/** Of a coat on its way in, the heap in the box is this big against the whole of it with a share `s` of it in: s to the power GROW (1: its size grows evenly; 1/3: its bulk does). */
const GROW = 0.55;
/** Wool coming into the box bounces it: a kick on this spring for the first bit of a coat, and none for the bits after; at the spring's 1 it is `by` taller (and as much lower and wider at its -1). */
const SWELL = { kick: 6, freq: 5, damping: 0.26, by: 0.3 };
/** A cart swallows: a kick on this spring for every `every`th bit that goes in; at the spring's 1 it is so much shorter, taller and wider. */
const GULP = { kick: 3, every: 5, freq: 5.5, damping: 0.3, long: 0.1, up: 0.18, wide: 0.14 };
/** A cart leans this far (m, at its top) and is this much shorter or longer along its way for a full lean (./vacuum-pose.ts cartLean), on a spring. */
const LEAN = { far: 0.45, long: 0.12, freq: 9, damping: 0.5 };
/** The wind comes and goes on this spring. */
const WIND = { freq: 5, damping: 0.8 };
/** A skid's tracks (./out/super-vac.ts's): so wide (m, for a sheep of size 1) and so far to each side of its middle, just over the floor, none shorter than `least` (m); gone `close` s after it is let go; no more than `most` at once. */
const RUTS = { wide: 0.26, apart: 0.2, y: 0.07, least: 0.15, close: 0.9, most: 48 };
/** A bit of wool ends this far inside the lip, and goes by way of a spot this far before it (in lip radii). */
const INSIDE = 0.6;
const BEFORE = 1.5;
/** A bit of wool off a grown sheep in full wool is this big (m, half across), is lifted this far off the back on its way (m), and comes off no nearer the coat's edge than this share of it. */
const BIT = { size: 0.34, lift: 0.5, within: 0.85 };
/** The wool a cart has counted is in its box's own count this long after at the most (s, over the rules' own time for it): the heap waits no longer for it. */
const LATE = 0.25;

/** A sheep's wool on its way into a cart: from the moment it is caught till the rules have its wool in the box. */
interface Take {
  cart: number;
  /** What its whole coat is worth (puffs), and the share of it in the box by now. */
  puffs: number;
  share: number;
  /** How many of its bits are in, and how many of them came in at the last step. */
  bitsIn: number;
  fresh: number;
  /** Seconds since it left the funnel bare (null: at it still). */
  left: number | null;
  /** The sheep as it stood: its size, half its coat's width, height and length (on a sheep of size 1), how high its middle is, and how thick its coat was against a full one. */
  scale: number;
  hw: number;
  hh: number;
  hl: number;
  middle: number;
  thick: number;
}

/** One cart as drawn. */
interface Cart {
  group: Group;
  box: Mesh;
  heap: Mesh;
  /** How hard it is seen to draw, and whether there is wind before it. */
  draw: Spring;
  windy: boolean;
  gulp: Spring;
  lean: Spring;
  swell: Spring;
  heaped: Spring;
  boxWas: number;
}

export function buildVacuumView(tune: Tune, parent: Object3D, parts: VacuumParts): VacuumView {
  const group = new Group();
  group.name = 'level2-vacuum';
  addToScene(parent, group, { cast: true });
  // the model, in its parts, and what each is drawn with
  let shapes: ReturnType<typeof cartParts> | null = null;
  let paint: Toon | null = null;
  void loadModelFile(VACUUM_FILE)
    .then((model) => {
      const whole = clayGeometry(model, tune.get('stations.claySmooth'));
      shapes = cartParts(whole);
      whole.dispose();
      // (in the colours its picture has; its funnel's end is looked at from the shady side, as a cloning machine's front: drawn a step lighter, so it is those colours there too)
      paint = modelMaterial(tune, model.map, ['fence'], 'own');
      paint.set({ rampShift: CREAM_SHIFT });
    })
    .catch((error: unknown) => console.warn(`level2: ${VACUUM_FILE}: ${String(error)}`));

  // the wool: in the boxes, and the bits in the air
  const white = createToon(tune, woolLook(tune));
  const heapGeo = heapShape(tune);
  tune.onChange((path) => {
    if (path.startsWith('sheepLook2.') || path.startsWith('wool.')) white.set(woolLook(tune));
  });
  const takes = new Map<Caught, Take>();
  const takeOf = (c: Caught): Take => {
    const s = parts.sheep.sim.get(c.id);
    const look = parts.sheep.lookOf(c.id);
    const shape = sheepShape(s?.bodySeed ?? 0, look);
    const layers = s ? layersOf(s) : 0;
    const take: Take = {
      cart: c.cart,
      puffs: layers * Math.max(s?.mass ?? 1, 1),
      share: 0,
      bitsIn: 0,
      fresh: 0,
      left: null,
      scale: s?.scale ?? 1,
      hw: shape.halfWidth,
      hh: shape.halfHeight,
      hl: shape.halfLength,
      middle: look.clear + shape.halfHeight,
      thick: Math.min(1, layers / Math.max(1, tune.get('fleece.perMass'))),
    };
    takes.set(c, take);
    // (caught by a fan: dust kicked up at its feet, on the side away from the funnel)
    const lip = parts.vacuum.mouths()[c.cart];
    if (c.skid !== undefined && lip && parts.dust) {
      const d = Math.hypot(lip.x - c.fromX, lip.z - c.fromZ) || 1;
      parts.dust(c.fromX - ((lip.x - c.fromX) / d) * 0.4 * take.scale, c.fromZ - ((lip.z - c.fromZ) / d) * 0.4 * take.scale, tune.get('level2.vacuumFanDust') * take.scale);
    }
    return take;
  };
  // the tracks a skid leaves on the floor (the super wool cart's: ./out/super-vac-view.ts): two from
  // where each was caught to where it is, closing up over RUTS.close s once it is let go
  const rutGeo = new PlaneGeometry(1, 1);
  rutGeo.rotateX(-Math.PI / 2);
  const ruts = new InstancedMesh(rutGeo, new MeshBasicMaterial({ color: '#70420f', transparent: true, opacity: 0.7, depthWrite: false }), RUTS.most);
  ruts.instanceMatrix.setUsage(DynamicDrawUsage);
  ruts.frustumCulled = false;
  ruts.count = 0;
  ruts.renderOrder = 1;
  group.add(ruts);
  /** Each skid seen: from where to where, how big the sheep, seconds since it was let go (null: still at the funnel). */
  const skids = new Map<Caught, { x0: number; z0: number; x1: number; z1: number; scale: number; gone: number | null }>();
  /** The bits in the air: as many meshes as were ever needed at once, the first `flying` of them seen. */
  const bits: Mesh[] = [];
  let flying = 0;
  const bitMesh = (): Mesh => {
    if (flying < bits.length) return bits[flying++];
    const mesh = new Mesh(heapGeo, white.material);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    addToScene(group, mesh, { cast: true });
    bits.push(mesh);
    flying++;
    return mesh;
  };

  const wind = buildVacuumWind(tune, parent, parts.wind ?? 'arcs');
  const carts: Cart[] = [];
  const cartOf = (k: number): Cart => {
    const g = new Group();
    g.name = `level2-vacuum-cart-${k}`;
    const add = (shape: BufferGeometry): Mesh => {
      const mesh = new Mesh(shape, paint!.material);
      addToScene(g, mesh, { cast: true, receive: true });
      return mesh;
    };
    add(shapes!.body);
    // (the box by itself: it bounces)
    const box = add(shapes!.box);
    const heap = new Mesh(heapGeo, white.material);
    heap.visible = false;
    addToScene(g, heap, { cast: true });
    group.add(g);
    const rest = (): Spring => ({ x: 0, v: 0 });
    return (carts[k] = { group: g, box, heap, draw: rest(), windy: false, gulp: rest(), lean: rest(), swell: rest(), heaped: rest(), boxWas: 0 });
  };
  const drop = (c: Cart): void => {
    group.remove(c.group);
  };

  const at = new Vector3();
  const size = new Vector3();
  const turn = new Quaternion();
  const along = new Vector3();
  const AHEAD = new Vector3(0, 0, 1);
  const UP = new Vector3(0, 1, 0);
  const m = new Matrix4();
  /** The way round y that turns a thing's own +x along (nx, nz). */
  const facing = (n: { nx: number; nz: number }): number => Math.atan2(-n.nz, n.nx);

  return {
    state: () => ({
      on: shapes !== null,
      drawn: carts.length,
      winds: carts.filter((c) => c.windy).length,
      bits: flying,
      heaps: carts.filter((c) => c.heap.visible).length,
      boxes: carts.map((c) => c.box.scale.y),
      heaped: carts.map((c) => (c.heap.visible ? Math.max(0, c.heaped.x) : 0)),
      wind: wind.state(),
    }),
    bagMouth(cart) {
      // (from the heap: the ball is the wool that lay there)
      const shown = carts[cart];
      if (shown?.heap.visible) {
        const p = shown.heap.getWorldPosition(new Vector3());
        group.parent?.worldToLocal(p);
        return { x: p.x, y: p.y, z: p.z };
      }
      const n = parts.num();
      const c = n.carts[cart] ?? n.carts[0] ?? { x: 0, z: 0, nx: 1, nz: 0 };
      const back = CART.box.mouth.x * n.long;
      return { x: c.x + c.nx * back, y: (CART.box.mouth.y + 0.06) * n.long, z: c.z + c.nz * back };
    },
    step(dt, now) {
      const n = parts.num();
      const caught = parts.vacuum.caught;
      // the skids' tracks
      for (const c of caught) {
        if (c.skid === undefined) continue;
        const at = caughtAt(c);
        const k = skids.get(c);
        if (k) {
          k.x1 = at.x;
          k.z1 = at.z;
        } else skids.set(c, { x0: c.fromX, z0: c.fromZ, x1: at.x, z1: at.z, scale: c.scale, gone: null });
      }
      let r = 0;
      for (const [c, k] of skids) {
        if (!caught.includes(c)) k.gone = (k.gone ?? 0) + dt;
        const left = k.gone === null ? 1 : 1 - k.gone / RUTS.close;
        if (left <= 0) {
          skids.delete(c);
          continue;
        }
        const dx = k.x1 - k.x0;
        const dz = k.z1 - k.z0;
        const far = Math.hypot(dx, dz);
        if (far < RUTS.least) continue;
        for (const side of [-1, 1]) {
          if (r >= RUTS.most) break;
          const ox = (-dz / far) * side * RUTS.apart * k.scale;
          const oz = (dx / far) * side * RUTS.apart * k.scale;
          at.set((k.x0 + k.x1) / 2 + ox, RUTS.y, (k.z0 + k.z1) / 2 + oz);
          turn.setFromAxisAngle(UP, Math.atan2(dx, dz));
          size.set(RUTS.wide * k.scale * left, 1, far);
          m.compose(at, turn, size);
          ruts.setMatrixAt(r++, m);
        }
      }
      ruts.count = r;
      ruts.instanceMatrix.needsUpdate = true;
      const mouths = parts.vacuum.mouths();
      const lipY = CART.lip.y * n.long;
      const lipR = CART.lip.r * n.long;
      // as many carts as there are (once the model is there)
      const count = shapes && paint ? n.carts.length : 0;
      while (carts.length > count) drop(carts.pop()!);
      for (let k = carts.length; k < count; k++) cartOf(k);

      // the wool on its way: of each sheep at a funnel, how much of it is in by now
      for (const c of caught) {
        const take = takes.get(c) ?? takeOf(c);
        const into = bitsIn(c.t, c.time);
        take.fresh = Math.max(0, into - take.bitsIn);
        take.bitsIn = into;
        take.share = woolIn(c.t, c.time);
      }
      for (const [c, take] of takes) {
        if (caught.includes(c)) continue;
        take.fresh = 0;
        if (take.left === null) {
          // (gone from the funnel. Bare: the rules have its wool, and all of it is in the box, though the hand took it half-way.
          //  With its wool on still, taken before it counted: none of it is)
          const s = parts.sheep.sim.get(c.id);
          if (!s || layersOf(s) >= 1 || take.puffs <= 0) {
            takes.delete(c);
            continue;
          }
          take.left = 0;
          if (take.share < 1) take.fresh = 1;
          take.share = 1;
        } else if ((take.left += dt) > n.pipe + LATE) takes.delete(c);
      }

      carts.forEach((c, k) => {
        const place = n.carts[k];
        // (with several at a fan: it draws as hard as for the one it draws hardest for, and leans to the one that came last)
        const here = caught.filter((o) => o.cart === k);
        const sheep = here.reduce<Caught | undefined>((a, o) => (!a || o.t < a.t ? o : a), undefined);
        // it hums while its funnel draws, and swallows as the bits go in
        const pull = here.reduce((a, o) => Math.max(a, drawOf(o.t, o.time)), 0);
        const mine = [...takes.values()].filter((take) => take.cart === k);
        for (const take of mine) {
          if (take.left !== null) continue;
          for (let b = take.bitsIn - take.fresh; b < take.bitsIn; b++) if (b % GULP.every === 0) c.gulp.v += GULP.kick;
        }
        springTo(c.gulp, 0, GULP.freq, GULP.damping, dt);
        // (drawn back before it pulls, then leant into it: shorter and taller, then longer and lower, tipped about its wheels)
        const lean = springTo(c.lean, sheep ? cartLean(sheep.t, sheep.time) : 0, LEAN.freq, LEAN.damping, dt);
        const buzz = 0.012 * pull * Math.sin(now * 52 + k);
        const tip = (LEAN.far * lean) / (CART.high * n.long);
        // (tipped about its middle: lifted as much as its lower wheels would go into the floor)
        c.group.position.set(place.x - place.nx * LEAN.far * 0.5 * lean, CART.wheels * n.long * Math.abs(Math.sin(tip)), place.z - place.nz * LEAN.far * 0.5 * lean);
        c.group.rotation.set(0, facing(place), tip);
        c.group.scale.set(n.long * (1 - GULP.long * c.gulp.x - LEAN.long * lean), n.long * (1 + GULP.up * c.gulp.x + buzz + LEAN.long * 0.6 * lean), n.long * (1 + GULP.wide * c.gulp.x - buzz * 0.5));

        // the box: one bounce as a sheep's first wool comes into it
        const inBox = parts.vacuum.bag(k);
        const gone = inBox < c.boxWas - 1e-6;
        if (inBox > c.boxWas + 1e-6) {
          // (the rules have a coat in the box now: the one that went in first of those it was waited for; one never seen on its way comes with a bounce)
          const waited = [...takes].find(([, take]) => take.cart === k && take.left !== null);
          if (waited) {
            takes.delete(waited[0]);
            mine.splice(mine.indexOf(waited[1]), 1);
          } else c.swell.v += SWELL.kick;
        }
        c.boxWas = inBox;
        for (const take of mine) {
          if (take.left !== null) {
            // (taken off the funnel half-way: the rest of its wool at once)
            if (take.fresh > 0) c.swell.v += SWELL.kick;
            continue;
          }
          if (take.bitsIn - take.fresh <= 0 && take.bitsIn > 0) c.swell.v += SWELL.kick;
        }
        springTo(c.swell, 0, SWELL.freq, SWELL.damping, dt);
        const up = Math.min(1.35, Math.max(0.8, 1 + SWELL.by * c.swell.x));
        // (lower, it is wider; taller, no narrower: it stands on the deck, and what is under it is not drawn)
        const across = Math.max(1, 1 + (1 - up) * 0.6);
        c.box.scale.set(across, up, across);
        c.box.position.set(CART.box.foot.x * (1 - across), CART.box.foot.y * (1 - up), 0);
        // (what the rules have in it, and of each coat on its way in as much as is in by now: their bulk together)
        let bulk = inBox > 0 ? parts.ball(inBox) ** 3 : 0;
        for (const take of mine) if (take.share > 0) bulk += (parts.ball(take.puffs) * take.share ** GROW) ** 3;
        // (a ball gone off: it is the heap that went, and what is left is there at once)
        if (gone) c.heaped = { x: Math.min(c.heaped.x, Math.cbrt(bulk)), v: 0 };
        const heapSize = Math.max(0, springTo(c.heaped, Math.cbrt(bulk), 6, 0.5, dt));
        c.heap.visible = heapSize > 0.03;
        if (c.heap.visible) {
          // (in the cart's frame, which is n.long to a metre)
          const r = (0.5 * heapSize) / n.long;
          const wool = CART.box.wool;
          // (lying in the box, no wider than its hollow: wider than the ball it flies off as, and lower; over the rim as there is more of it)
          c.heap.scale.set(Math.min(wool.long, r * HEAP.wide), r * HEAP.high, Math.min(wool.wide, r * HEAP.wide));
          c.heap.position.set(CART.box.mouth.x, wool.y * up + r * HEAP.high * 0.7, 0);
        }

        // the wind before its funnel: how hard it is seen to draw
        const draw = Math.max(0, springTo(c.draw, pull, WIND.freq, WIND.damping, dt));
        c.windy = draw > 0.02;
      });
      wind.step(
        now,
        carts.map((c, k) => ({ mouth: mouths[k], draw: c.windy ? c.draw.x : 0 })),
        { reach: n.reach, angle: n.fan?.angle ?? Math.PI, lipY, lipR },
      );

      // the bits of wool on their way in
      flying = 0;
      for (const c of caught) {
        const take = takes.get(c);
        const mouth = mouths[c.cart];
        if (!take || !mouth) continue;
        const from = caughtAt(c);
        // (to a little inside the lip, by way of a spot before it, so that it goes in along the funnel's middle line, not through its rim)
        const tx = mouth.x - mouth.nx * INSIDE * lipR;
        const tz = mouth.z - mouth.nz * INSIDE * lipR;
        const bx = mouth.x + mouth.nx * BEFORE * lipR;
        const bz = mouth.z + mouth.nz * BEFORE * lipR;
        // (the coat is as thick as what is left of it: its bits come off nearer the body)
        const cover = 0.6 + 0.4 * take.thick * (1 - woolOff(c.t, c.time));
        const facing = caughtHeading(c);
        const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
        for (const bit of bitsNow(c.t, c.time)) {
          // (where it lay: a spot on the upper half of the coat, another for each bit, all over it)
          const round = bit.k * 2.39996;
          const out = BIT.within * Math.sqrt(((bit.k * 0.618034) % 1) * 0.9 + 0.1);
          const lx = take.hw * out * Math.cos(round) * cover * take.scale;
          const lz = take.hl * out * Math.sin(round) * cover * take.scale;
          const x0 = from.x + lx * cos + lz * sin;
          const z0 = from.z - lx * sin + lz * cos;
          const y0 = (take.middle + take.hh * Math.sqrt(1 - out * out) * cover) * take.scale;
          const g = bit.go;
          const [a0, a1, a2] = [(1 - g) * (1 - g), 2 * g * (1 - g), g * g];
          at.set(a0 * x0 + a1 * bx + a2 * tx, a0 * y0 + (a1 + a2) * lipY + BIT.lift * bit.lift * take.scale * (1 - g), a0 * z0 + a1 * bz + a2 * tz);
          // (its length along the way it goes: from where it lay towards the spot before the lip, then into the lip)
          along.set((1 - g) * (bx - x0) + g * (tx - bx), (1 - g) * (lipY - y0), (1 - g) * (bz - z0) + g * (tz - bz));
          if (along.lengthSq() < 1e-9) along.set(-mouth.nx, 0, -mouth.nz);
          // (a thin coat goes in as many bits, smaller ones)
          const r = BIT.size * take.scale * Math.cbrt(take.thick) * bit.size;
          const mesh = bitMesh();
          mesh.visible = true;
          m.compose(at, turn.setFromUnitVectors(AHEAD, along.normalize()), size.set(r * bit.thin, r * bit.thin, r * bit.long));
          mesh.matrix.copy(m);
          mesh.matrixWorldNeedsUpdate = true;
        }
      }
      for (let k = flying; k < bits.length; k++) bits[k].visible = false;
    },
  };
}
