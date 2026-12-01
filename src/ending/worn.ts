// What the sheep wear on the line (their straps, plasters, bits of wool: src/level3/sheep/straps.ts),
// taken over when the ending begins. The line's own meshes are hidden and copied, instance by
// instance, each given to the sheep it is nearest: from then on a plaster or a tuft goes where its
// sheep goes, and a strap stays on until its sheep's moment, then goes: strained by the swelling sheep
// (bigger round, pulled narrower), it breaks at its top, all at once, into two pieces of flat band. Their cut
// ends jump apart a little and that is all the go there is in them: each falls straight down its own
// side of where the sheep stood just then, in a third of a second, and lies there slack and flat: no
// floating, no turning over, no bounce, no roll. From then on a strap is no longer its sheep's: the
// pieces stay where they came down wherever the sheep goes, and after a while there they shrink away.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import type { Say } from './events';

/** Where a sheep is now against where it stood when the ending began. */
export interface Carry {
  x: number;
  y: number;
  z: number;
  heading: number;
  size: number;
  show: boolean;
}

interface Copy {
  mesh: InstancedMesh;
  /** ... `popped`: its ring as it went; `stillFrom`: the second its pieces lie still from; `drawnAs`, `drawnAt`: which pieces of the mesh they were last drawn as, and at which second. */
  rows: { m0: Matrix4; sheep: number; popped: Matrix4 | null; stillFrom: number; drawnAs: number; drawnAt: number }[];
  strap: boolean;
  halves: Bands | null;
}

export interface Worn {
  readonly group: Group;
  /** Draw them all for second t: `carry(id)` where each sheep is (null: as it was), `popAt(id)` when its strap pops (null: never). */
  draw(t: number, carry: (id: number) => Carry | null, start: (id: number) => Carry | null, popAt: (id: number) => number | null, n: PopNumbers, ground: (x: number, z: number) => number): void;
  /** The popped straps' halves as they were last drawn: where each is (its middle), and whose strap it was. */
  halves(): { sheep: number; x: number; y: number; z: number }[];
  /** The strap rings there were, with their sheep: where each is (its middle). */
  straps(): { sheep: number; x: number; y: number; z: number }[];
  dispose(): void;
}

export interface PopNumbers {
  popGrow: number;
  popSwell: number;
  /** How much narrower the strap is drawn as it is strained, just before it goes (a share of its width). */
  bandTaut: number;
  /** A piece of it: so many times the strap's width across, so thick (m). */
  bandWide: number;
  bandThick: number;
  /** Seconds from the break till the highest of it is down; how fast its cut end jumps as it breaks (m/s); how far out from the sheep it lies at most (m). */
  bandDrop: number;
  bandKick: number;
  bandReach: number;
  /** Down, it lies so many seconds, then shrinks away (in SHRINK s). */
  bandLie: number;
}

/** How many straight bits a piece of strap is drawn as. */
export const BAND_BITS = 14;
/** Seconds a piece that has lain its time takes to shrink away. */
const SHRINK = 0.4;
/** How far a face's shading is turned up to the sky (0: as the face lies): thin cloth is lit through, its underside is not a dark slab. */
const LIT = 0.6;

/**
 * Half a strap's ring (`across` wide, `high` tall, both from its middle; side -1: the half on -x, 1:
 * on +x) as BAND_BITS + 1 points evenly along it from its top (where it breaks) round to its bottom,
 * in the ring's own plane; and how long it is.
 */
export function halfRing(across: number, high: number, side: -1 | 1): { points: { x: number; y: number }[]; long: number } {
  const FINE = 96;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= FINE; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / FINE;
    pts.push({ x: side * across * Math.cos(a), y: high * Math.sin(a) });
  }
  const run = [0];
  for (let i = 1; i <= FINE; i++) run.push(run[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const long = run[FINE];
  const points: { x: number; y: number }[] = [];
  let j = 0;
  for (let i = 0; i <= BAND_BITS; i++) {
    const at = (long * i) / BAND_BITS;
    while (j < FINE - 1 && run[j + 1] < at) j++;
    const f = (at - run[j]) / Math.max(1e-9, run[j + 1] - run[j]);
    points.push({ x: pts[j].x + (pts[j + 1].x - pts[j].x) * f, y: pts[j].y + (pts[j + 1].y - pts[j].y) * f });
  }
  return { points, long };
}

/**
 * Where a piece `long` m long lies once it is down, slack: `u` of the way along it from its cut end
 * (0) to the end that was under the sheep (1), how far `out` from the sheep's side (the cut end
 * furthest, at most `reach` m) and how far `along` the sheep (it lies in a loose bend, not straight
 * as a ruler). `seed` 0 .. 1: its own.
 */
export function bandRest(u: number, long: number, reach: number, seed: number): { out: number; along: number } {
  const far = Math.max(0.2, Math.min(reach, long * 0.55));
  // (one loose S over its reach, at most 0.3 m to a side: it was stretched round the sheep, and cut it
  // is shorter than it was, as elastic is; tighter bends in a band this wide are folds with corners)
  const WAVES = 0.8;
  const spare = Math.max(1, long / far);
  const high = Math.min(0.3, (far / WAVES / (2 * Math.PI)) * Math.sqrt(2 * (spare * spare - 1)));
  return { out: far * (1 - u), along: high * Math.sin(2 * Math.PI * (WAVES * u + seed)) };
}

/**
 * A point of a piece `t` s after its strap broke: it was `up` m over the floor it comes down on;
 * `jump` m/s is its speed upwards as the strap breaks (the cut end jumps, the far end not at all),
 * and it falls so hard that the highest point of the piece (`top` m up, jumping `kick` m/s) is down
 * `drop` s after the break. No power in it: once down it stays down. Gives its height over that
 * floor, how far it is on its way (0: where it was on the sheep .. 1: down, where it lies), and the
 * second it is down.
 */
export function bandFall(t: number, up: number, jump: number, top: number, kick: number, drop: number): { up: number; way: number; land: number } {
  const T = Math.max(1e-3, drop);
  const pull = (2 * (Math.max(0, top) + Math.max(0, kick) * T)) / (T * T);
  // (when this point is down: up + jump s - pull s^2 / 2 = 0)
  const land = (jump + Math.sqrt(jump * jump + 2 * pull * Math.max(0, up))) / Math.max(1e-6, pull);
  if (t >= land) return { up: 0, way: 1, land };
  const s = Math.max(0, t);
  const f = s / Math.max(1e-6, land);
  // (thrown off at once, then only falling: most of its way sideways is done early)
  return { up: Math.max(0, up + jump * s - (pull / 2) * s * s), way: 1 - (1 - f) * (1 - f) * (1 - f), land };
}

const m = new Matrix4();
const a = new Matrix4();
const b = new Matrix4();
const p = new Vector3();
const q = new Quaternion();
const s = new Vector3();
const up = new Vector3(0, 1, 0);

/** The pieces of the straps that have gone: one mesh, built again each frame (a piece bends: it is no one shape turned about). */
interface Bands {
  mesh: Mesh;
  position: BufferAttribute;
  normal: BufferAttribute;
  /** Where each piece drawn is (its middle), and whose strap it was. */
  mids: { sheep: number; x: number; y: number; z: number }[];
}

/** Corners of a piece's cross-section, two for each of its four faces (top, the -b edge, underneath, the +b edge): [n, b] of each corner, and the face's own normal [n, b]. */
const FACES: readonly { from: readonly [number, number]; to: readonly [number, number]; out: readonly [number, number] }[] = [
  { from: [1, 1], to: [1, -1], out: [1, 0] },
  { from: [1, -1], to: [-1, -1], out: [0, -1] },
  { from: [-1, -1], to: [-1, 1], out: [-1, 0] },
  { from: [-1, 1], to: [1, 1], out: [0, 1] },
];
const PER_PIECE = (BAND_BITS + 1) * 8;

function makeBands(material: Material | Material[], most: number): Bands {
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(most * PER_PIECE * 3), 3);
  const normal = new BufferAttribute(new Float32Array(most * PER_PIECE * 3), 3);
  position.setUsage(DynamicDrawUsage);
  normal.setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  const index: number[] = [];
  for (let piece = 0; piece < most; piece++) {
    for (let i = 0; i < BAND_BITS; i++) {
      for (let f = 0; f < 4; f++) {
        const v0 = piece * PER_PIECE + i * 8 + f * 2;
        const v1 = v0 + 8;
        // (both ways round: whichever way a piece runs, its faces are seen from outside)
        index.push(v0, v1, v1 + 1, v0, v1 + 1, v0 + 1, v0, v1 + 1, v1, v0, v0 + 1, v1 + 1);
      }
    }
  }
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'ending-strap-pieces';
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  return { mesh, position, normal, mids: [] };
}
/** Indices drawn for one piece. */
const PIECE_INDICES = BAND_BITS * 4 * 12;

const t3 = new Vector3();
const n3 = new Vector3();
const b3 = new Vector3();
const v3 = new Vector3();
const mid3 = new Vector3();

/**
 * The two pieces of strap `sheep` (pieces h and h + 1 of `bands`), `t - at` s after it broke where
 * it was (p, q, s: its ring's middle, the way it stood, how big). It breaks at its top; the cut
 * ends jump apart a little, and that is all the go there is in it: each half falls straight down
 * its own side of the sheep, the low end first, and lies there slack and flat, then shrinks away.
 * Gives the second (after it broke) the later of the two is all down.
 */
function drawPieces(bands: Bands, sheep: number, at: number, t: number, p: Vector3, q: Quaternion, s: Vector3, fat: number, n: PopNumbers, ground: (x: number, z: number) => number, h: number, down: (k: number, x: number, z: number) => void = () => undefined): number {
  const since = t - at;
  let lands = 0;
  // (the way along the sheep, and across it; the ring's own up)
  const along = new Vector3(0, 0, 1).applyQuaternion(q).setY(0).normalize();
  const across = new Vector3(1, 0, 0).applyQuaternion(q).setY(0).normalize();
  const wide = Math.max(0.02, fat * s.z * n.bandWide);
  const thick = Math.max(0.005, n.bandThick / 2);
  for (let k = 0; k < 2; k++) {
    if (h + k >= bands.position.count / PER_PIECE) return lands;
    // (a random share of its own, from which sheep and which half)
    const r1 = Math.sin(sheep * 12.9898 + k * 78.233) * 43758.5453;
    const u0 = r1 - Math.floor(r1);
    const dir = k === 0 ? -1 : 1;
    const ring = halfRing(s.x, s.y, dir);
    // where each point of it was on the sheep, where it lies, and where it is now
    const now: Vector3[] = [];
    const flat: number[] = [];
    let last = 0;
    const tops = ring.points.map((pt) => v3.set(pt.x, pt.y, 0).applyQuaternion(q).add(p).clone());
    const rests = ring.points.map((_, i) => {
      const rest = bandRest(i / BAND_BITS, ring.long, n.bandReach, u0);
      const spot = new Vector3().copy(p).addScaledVector(across, dir * (s.x * 0.85 + rest.out)).addScaledVector(along, rest.along);
      spot.y = Math.max(0, ground(spot.x, spot.z)) + thick;
      return spot;
    });
    // (the highest it has to fall: its cut end, to the lowest floor under it)
    const top = Math.max(...tops.map((pt, i) => pt.y - rests[i].y));
    ring.points.forEach((_, i) => {
      const u = i / BAND_BITS;
      const jump = n.bandKick * (1 - u) * (1 - u);
      const high = Math.max(0, tops[i].y - rests[i].y);
      const fall = bandFall(since, high, jump, top, n.bandKick, n.bandDrop);
      last = Math.max(last, fall.land);
      now.push(new Vector3(tops[i].x + (rests[i].x - tops[i].x) * fall.way, rests[i].y + fall.up, tops[i].z + (rests[i].z - tops[i].z) * fall.way));
      flat.push(fall.way);
    });
    if (since >= last) down(k, rests[BAND_BITS / 2].x, rests[BAND_BITS / 2].z);
    // (lain its time: narrower and thinner to nothing, and drawn in to its middle)
    const gone = Math.min(1, Math.max(0, (since - last - n.bandLie) / SHRINK));
    const left = (1 - gone) * (1 - gone);
    mid3.copy(now[BAND_BITS / 2]);
    for (let i = 0; i <= BAND_BITS; i++) {
      const at3 = now[i];
      // along it here; its face: as it was round the sheep (out from the ring's middle), up once it lies
      t3.copy(now[Math.min(BAND_BITS, i + 1)]).sub(now[Math.max(0, i - 1)]);
      if (t3.lengthSq() < 1e-10) t3.copy(across);
      t3.normalize();
      n3.set(ring.points[i].x / Math.max(1e-6, s.x * s.x), ring.points[i].y / Math.max(1e-6, s.y * s.y), 0).normalize().applyQuaternion(q).lerp(up, flat[i]);
      // (square to the way it runs)
      n3.addScaledVector(t3, -n3.dot(t3));
      if (n3.lengthSq() < 1e-8) n3.copy(up).addScaledVector(t3, -t3.y);
      n3.normalize();
      b3.crossVectors(t3, n3).normalize();
      const cx = mid3.x + (at3.x - mid3.x) * (1 - gone);
      const cy = at3.y;
      const cz = mid3.z + (at3.z - mid3.z) * (1 - gone);
      const floor = rests[i].y - thick;
      for (let fi = 0; fi < 4; fi++) {
        const face = FACES[fi];
        for (const [j, corner] of [face.from, face.to].entries()) {
          const o = ((h + k) * PER_PIECE + i * 8 + fi * 2 + j) * 3;
          const y = cy + (n3.y * corner[0] * thick + b3.y * corner[1] * wide) * left;
          bands.position.array[o] = cx + (n3.x * corner[0] * thick + b3.x * corner[1] * wide) * left;
          // (nothing of it under the floor it lies on)
          bands.position.array[o + 1] = flat[i] >= 1 ? Math.max(y, floor + 0.01 * left) : y;
          bands.position.array[o + 2] = cz + (n3.z * corner[0] * thick + b3.z * corner[1] * wide) * left;
          v3.set(n3.x * face.out[0] + b3.x * face.out[1], n3.y * face.out[0] + b3.y * face.out[1] + LIT, n3.z * face.out[0] + b3.z * face.out[1]).normalize();
          bands.normal.array[o] = v3.x;
          bands.normal.array[o + 1] = v3.y;
          bands.normal.array[o + 2] = v3.z;
        }
      }
    }
    bands.mids[h + k] = { sheep, x: mid3.x, y: mid3.y, z: mid3.z };
    lands = Math.max(lands, last);
  }
  return lands;
}

/**
 * Copy the line's worn things (the group named `level3-straps` under `scene`) into a group of the
 * ending's own, hide the line's. `sheep`: every sheep that is the ending's, where it stands now.
 * `say`: for the sound, each half of a popped strap as it first comes down.
 */
export function takeWorn(scene: Object3D, sheep: readonly { id: number; x: number; z: number }[], fat: number, say: Say = () => undefined): Worn {
  const group = new Group();
  group.name = 'ending-worn';
  scene.add(group);
  const copies: Copy[] = [];
  /** (the halves that have come down, for the sound: once each) */
  const landed = new Set<string>();
  const down =
    (ci: number, id: number) =>
    (k: number, x: number, z: number): void => {
      const key = `${ci}:${id}:${k}`;
      if (landed.has(key)) return;
      landed.add(key);
      say({ beat: 'strapLand', x, z });
    };
  const theirs = scene.getObjectByName('level3-straps');
  if (theirs && sheep.length > 0) {
    theirs.traverse((o) => {
      if (!(o instanceof InstancedMesh) || o.count === 0) return;
      const mesh = new InstancedMesh(o.geometry, o.material, o.count);
      mesh.frustumCulled = false;
      mesh.castShadow = o.castShadow;
      mesh.receiveShadow = o.receiveShadow;
      const rows: Copy['rows'] = [];
      for (let i = 0; i < o.count; i++) {
        const m0 = new Matrix4();
        o.getMatrixAt(i, m0);
        p.setFromMatrixPosition(m0);
        let best = sheep[0];
        let far = Infinity;
        for (const sh of sheep) {
          const d = (sh.x - p.x) ** 2 + (sh.z - p.z) ** 2;
          if (d < far) {
            far = d;
            best = sh;
          }
        }
        rows.push({ m0, sheep: best.id, popped: null, stillFrom: Infinity, drawnAs: -1, drawnAt: -Infinity });
      }
      group.add(mesh);
      const strap = o.name === 'level3-strap-rings';
      // (each strap's two pieces, for when it goes: the same paint)
      const halves = strap ? makeBands(o.material, o.count * 2) : null;
      if (halves) group.add(halves.mesh);
      copies.push({ mesh, rows, strap, halves });
    });
    theirs.visible = false;
  }
  return {
    group,
    draw(t, carry, start, popAt, n, ground) {
      for (const [ci, c] of copies.entries()) {
        let k = 0;
        let h = 0;
        let moved = false;
        for (let i = 0; i < c.rows.length; i++) {
          const r = c.rows[i];
          const at = c.strap ? popAt(r.sheep) : null;
          if (at !== null && t >= at && r.popped) {
            // gone already: its two pieces, thrown from where the strap was at that moment (its sheep
            // goes on, is hidden, comes back: they stay where they came down; long down, they are
            // left as they were last drawn)
            if (c.halves && !(r.drawnAt >= r.stillFrom && r.drawnAs === h)) {
              r.popped.decompose(p, q, s);
              r.stillFrom = at + drawPieces(c.halves, r.sheep, at, t, p, q, s, fat, n, ground, h, down(ci, r.sheep)) + n.bandLie + SHRINK + 0.2;
              r.drawnAs = h;
              r.drawnAt = t;
              moved = true;
            }
            h += 2;
            continue;
          }
          const now = carry(r.sheep);
          const was = start(r.sheep);
          // (where it goes with its sheep: off where the sheep stood, on where it is now)
          if (now && was) {
            if (!now.show) continue;
            a.makeRotationY(-was.heading).multiply(b.makeTranslation(-was.x, -was.y, -was.z));
            m.compose(p.set(now.x, now.y, now.z), q.setFromAxisAngle(up, now.heading), s.setScalar(now.size)).multiply(a).multiply(r.m0);
          } else m.copy(r.m0);
          if (at !== null && t >= at - n.popSwell) {
            // strained by its swelling sheep: as much bigger round, and pulled narrower
            const strain = Math.min(1, (t - (at - n.popSwell)) / Math.max(1e-6, n.popSwell));
            m.decompose(p, q, s);
            s.multiplyScalar(1 + n.popGrow * strain);
            if (t >= at) {
              // it goes, at its top: one piece off to each side, from the ring as it was strained
              r.popped = new Matrix4().compose(p, q, s);
              if (c.halves) {
                r.stillFrom = at + drawPieces(c.halves, r.sheep, at, t, p, q, s, fat, n, ground, h, down(ci, r.sheep)) + n.bandLie + SHRINK + 0.2;
                r.drawnAs = h;
                r.drawnAt = t;
                moved = true;
              }
              h += 2;
              continue;
            }
            s.z *= 1 - n.bandTaut * strain;
            m.compose(p, q, s);
          }
          c.mesh.setMatrixAt(k++, m);
        }
        c.mesh.count = k;
        c.mesh.instanceMatrix.needsUpdate = true;
        if (c.halves) {
          c.halves.mids.length = h;
          c.halves.mesh.geometry.setDrawRange(0, h * PIECE_INDICES);
          if (moved) {
            c.halves.position.needsUpdate = true;
            c.halves.normal.needsUpdate = true;
          }
        }
      }
    },
    halves() {
      const c = copies.find((x) => x.strap);
      if (!c?.halves) return [];
      return c.halves.mids.map((h) => ({ ...h }));
    },
    straps() {
      const c = copies.find((x) => x.strap);
      if (!c) return [];
      return c.rows.map((r) => {
        p.setFromMatrixPosition(r.m0);
        return { sheep: r.sheep, x: p.x, y: p.y, z: p.z };
      });
    },
    dispose() {
      group.removeFromParent();
      for (const c of copies) {
        c.mesh.dispose();
        c.halves?.mesh.geometry.dispose();
      }
      if (theirs) theirs.visible = true;
    },
  };
}
