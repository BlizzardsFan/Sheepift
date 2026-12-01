// A sheep in the hand (or falling, or flying back) is drawn once more on top of the counter and
// the shop strip. Those are drawn in front of the camera after everything opaque and write no
// depth, so the flock's own draw, which comes first, ends up under them. The copy uses the same
// geometry and the same toon shading (the materials share their uniforms), drawn with the
// transparent things at a later renderOrder; where nothing covers the sheep it lands exactly on
// the first draw (same depth), so the sheep looks just as before.
//
// Over that paper the white wool would have no edge on the cream, so there the sheep also throws
// a shadow on it, as the counter does on the sheet: its outline, shifted down and to the right,
// in the shade colour. Only on the paper (each part of it registers with paperUnder): on the map
// it has its own shadow already.
//
// While it is over the paper, five passes go in front of the copy, in renderOrder:
//   1. the depth on the paper is cleared (nothing behind the paper should hide the shadow)
//   2. the shifted outline writes its depth only (the nearest surface per pixel)
//   3. the shifted outline darkens the paper where its depth matches (each pixel once)
//   4. the depth on the paper is cleared again (so the shadow cannot hide the sheep)
//   5. the copy itself.
import {
  AlwaysDepth,
  BufferGeometry,
  Color,
  CustomBlending,
  DstColorFactor,
  EqualDepth,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  Vector2,
  Vector3,
  ZeroFactor,
} from 'three';
import type { Material, MeshLambertMaterial, Object3D, WebGLProgramParametersWithUniforms } from 'three';
import type { Ctx } from '../main';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { growOf, growWool } from '../sheep/mesh2';

/** After the counter (10 .. 13), the shop strip (14 .. 14.9) and the wool on its way (15); before the seed bag and the grass piece in the hand (20 ..). */
export const HELD_ORDER = 19;
/** Instances one sheep can have in one mesh (legs: 4). */
const PER_SHEEP = 4;
/** Most pieces of paper the shadow can fall on (the counter's tag, the slots and their tags). */
const MAX_PAPERS = 12;

// ------------------------------------------------------------------------------------------
// The paper the shadow falls on.

interface Paper {
  mesh: Object3D;
  /** The share of the unit quad, across and up, that is paper (the rest is room for its own shadow). */
  share: () => [number, number];
}
const papers: Paper[] = [];

/**
 * A piece of paper in front of the camera (a unit quad, scaled and placed): a carried sheep
 * throws its shadow on it. `share`: how much of the quad across and up is the paper itself.
 */
export function paperUnder(mesh: Object3D, share: () => [number, number] = () => [1, 1]): void {
  papers.push({ mesh, share });
}

function shownInWorld(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

// ------------------------------------------------------------------------------------------
// GLSL (ASCII only). The quads are corners in drawing-buffer pixels, y up, four per paper.

const MASK_PARS = /* glsl */ `
uniform vec2 uQuads[${MAX_PAPERS * 4}];
uniform int uQuadCount;
float crossOf(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
bool onPaper(vec2 p) {
  for (int q = 0; q < ${MAX_PAPERS}; q++) {
    if (q >= uQuadCount) break;
    vec2 a = uQuads[q * 4];
    vec2 b = uQuads[q * 4 + 1];
    vec2 c = uQuads[q * 4 + 2];
    vec2 d = uQuads[q * 4 + 3];
    float s1 = crossOf(b - a, p - a);
    float s2 = crossOf(c - b, p - b);
    float s3 = crossOf(d - c, p - c);
    float s4 = crossOf(a - d, p - d);
    if ((s1 >= 0.0 && s2 >= 0.0 && s3 >= 0.0 && s4 >= 0.0) || (s1 <= 0.0 && s2 <= 0.0 && s3 <= 0.0 && s4 <= 0.0)) return true;
  }
  return false;
}
`;

const clearVertex = /* glsl */ `
void main() {
  // A triangle over the whole picture, on the far plane.
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;
const clearFragment = /* glsl */ `
${MASK_PARS}
void main() {
  if (!onPaper(gl_FragCoord.xy)) discard;
  gl_FragColor = vec4(0.0);
}
`;

// ------------------------------------------------------------------------------------------

interface Copy {
  from: InstancedMesh;
  /** The geometry of `from` the copy was made for. */
  source: BufferGeometry;
  /** Per-sheep attributes of the source (the second sheep's fleece) and the copy's own of each. */
  own: { from: InstancedBufferAttribute; to: InstancedBufferAttribute }[];
  /** Write this frame's matrices. */
  fill: () => void;
  /** The sheep itself, the shadow's depth, the shadow's colour. */
  mesh: InstancedMesh;
  depth: InstancedMesh;
  shade: InstancedMesh;
}

/** The same toon program, drawn with the transparent things. */
function onTop(material: Material): Material {
  const source = material as MeshLambertMaterial;
  const copy = source.clone();
  copy.onBeforeCompile = source.onBeforeCompile;
  copy.customProgramCacheKey = source.customProgramCacheKey;
  // clone() leaves defines behind (TN_SUN: the cloud shade on things); share the source's, so the
  // copy is drawn the same as the sheep under it.
  if (source.defines) copy.defines = source.defines;
  copy.transparent = true;
  copy.name = `${source.name || 'sheep'} on top`;
  return copy;
}

export function installHeldOnTop(ctx: Ctx, { sheep, grab }: { sheep: SheepHandle; grab: GrabHandle }): void {
  const { scene, camera, renderer, time, tune } = ctx;
  const copies = new Map<InstancedMesh, Copy>();
  const matrix = new Matrix4();
  const carried: number[] = [];

  // Shared by the clear passes and both shadow passes.
  const quads = { value: Array.from({ length: MAX_PAPERS * 4 }, () => new Vector2()) };
  const quadCount = { value: 0 };
  /** The shadow's shift, in the picture's -1..1 units. */
  const shift = { value: new Vector2() };
  const shadeColor = new Color();

  /** The second sheep's wool: how its clumps grow (the uniform of its material, src/sheep/mesh2.ts). */
  const grow = { value: null as unknown };

  /** A shadow material: the outline shifted by uShift, only on the paper; `grown`: of the second sheep's wool, its clumps grown as on the sheep. */
  const shadowMaterial = (name: string, grown = false): MeshBasicMaterial => {
    const m = new MeshBasicMaterial({ color: 0xffffff });
    m.name = name;
    m.transparent = true;
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uQuads = quads;
      shader.uniforms.uQuadCount = quadCount;
      shader.uniforms.uShift = shift;
      const v = '#include <project_vertex>';
      const f = 'void main() {';
      if (!shader.vertexShader.includes(v) || !shader.fragmentShader.includes(f)) throw new Error('held sheep shadow: three.js shader changed');
      shader.vertexShader = `uniform vec2 uShift;\n${shader.vertexShader.replace(v, `${v}\ngl_Position.xy += uShift * gl_Position.w;`)}`;
      shader.fragmentShader = `${MASK_PARS}\n${shader.fragmentShader.replace(f, `${f}\nif (!onPaper(gl_FragCoord.xy)) discard;`)}`;
      if (grown) {
        shader.uniforms.uGrow = grow;
        shader.vertexShader = growWool(shader.vertexShader);
      }
    };
    m.customProgramCacheKey = () => (grown ? 'held-sheep-shadow-grown' : 'held-sheep-shadow');
    return m;
  };
  const shadowPair = (grown: boolean): [MeshBasicMaterial, MeshBasicMaterial] => {
    const depthOnly = shadowMaterial('held sheep shadow depth', grown);
    depthOnly.colorWrite = false;
    depthOnly.depthWrite = true;
    const shade = shadowMaterial('held sheep shadow', grown);
    shade.depthFunc = EqualDepth;
    shade.depthWrite = false;
    // Multiply: the paper times the shade colour.
    shade.blending = CustomBlending;
    shade.blendSrc = DstColorFactor;
    shade.blendDst = ZeroFactor;
    return [depthOnly, shade];
  };
  const [depthOnly, shade] = shadowPair(false);
  const [depthOnlyGrown, shadeGrown] = shadowPair(true);

  const clearMaterial = new ShaderMaterial({
    name: 'held sheep paper depth clear',
    vertexShader: clearVertex,
    fragmentShader: clearFragment,
    uniforms: { uQuads: quads, uQuadCount: quadCount },
    transparent: true,
    colorWrite: false,
    depthWrite: true,
    depthFunc: AlwaysDepth,
  });
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const clears = [HELD_ORDER - 0.9, HELD_ORDER - 0.6].map((order) => {
    const m = new Mesh(triangle, clearMaterial);
    m.name = 'held sheep paper depth clear';
    m.renderOrder = order;
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
    return m;
  });

  /**
   * The source's geometry for the copy: the same buffers, but a per-sheep attribute (one value per
   * instance, as the second sheep's fleece) is the copy's own, as its instances are numbered anew.
   */
  const geometryFor = (from: InstancedMesh): { geometry: BufferGeometry; own: Copy['own'] } => {
    const source = from.geometry;
    const own: Copy['own'] = [];
    for (const name of Object.keys(source.attributes)) {
      const a = source.attributes[name] as InstancedBufferAttribute;
      if (a.isInstancedBufferAttribute) own.push({ from: a, to: new InstancedBufferAttribute(new Float32Array(PER_SHEEP * 4 * a.itemSize), a.itemSize) });
    }
    if (own.length === 0) return { geometry: source, own };
    const geometry = new BufferGeometry();
    for (const name of Object.keys(source.attributes)) geometry.setAttribute(name, source.attributes[name]);
    for (const { from: a, to } of own) {
      const name = Object.keys(source.attributes).find((k) => source.attributes[k] === a)!;
      geometry.setAttribute(name, to);
    }
    geometry.setIndex(source.index);
    geometry.boundingSphere = source.boundingSphere;
    geometry.boundingBox = source.boundingBox;
    return { geometry, own };
  };

  const instanced = (geometry: BufferGeometry, material: Material, order: number): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, PER_SHEEP * 4);
    mesh.name = 'held sheep on top';
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const drop = (c: Copy): void => {
    for (const m of [c.mesh, c.depth, c.shade]) {
      scene.remove(m);
      m.dispose();
    }
    (c.mesh.material as Material).dispose();
    if (c.mesh.geometry !== c.source) c.mesh.geometry.dispose();
  };
  const copyOf = (from: InstancedMesh): Copy => {
    let c = copies.get(from);
    if (!c || c.source !== from.geometry) {
      if (c) drop(c);
      const { geometry, own } = geometryFor(from);
      // The second sheep's wool grows clump by clump in its vertex shader: so does its shadow.
      const grown = own.length > 0 && growOf(from.material as Material) !== null;
      if (grown) grow.value = growOf(from.material as Material);
      const mesh = instanced(geometry, onTop(from.material as Material), HELD_ORDER);
      const depth = instanced(geometry, grown ? depthOnlyGrown : depthOnly, HELD_ORDER - 0.8);
      const shaded = instanced(geometry, grown ? shadeGrown : shade, HELD_ORDER - 0.7);
      depth.name = shaded.name = 'held sheep shadow';
      // The flock has written its poses for this frame by the time of our tick (it is built first).
      // (Not in onBeforeRender: by then three.js has sent this frame's matrices on their way, and
      // the copy would be drawn where the sheep was a frame ago.)
      const fill = (): void => {
        const copy = c!;
        let n = 0;
        const cap = copy.mesh.instanceMatrix.count;
        for (let i = 0; i < from.count && n < cap; i++) {
          const id = sheep.idAt(from, i);
          if (id === null || !carried.includes(id)) continue;
          from.getMatrixAt(i, matrix);
          copy.mesh.setMatrixAt(n, matrix);
          copy.depth.setMatrixAt(n, matrix);
          copy.shade.setMatrixAt(n, matrix);
          for (const { from: a, to } of copy.own) {
            const k = a.itemSize;
            (to.array as Float32Array).set((a.array as Float32Array).subarray(i * k, i * k + k), n * k);
          }
          n++;
        }
        copy.mesh.count = copy.depth.count = copy.shade.count = n;
        for (const { to } of copy.own) to.needsUpdate = true;
        for (const m of [copy.mesh, copy.depth, copy.shade]) m.instanceMatrix.needsUpdate = true;
      };
      c = { from, source: from.geometry, own, fill, mesh, depth, shade: shaded };
      copies.set(from, c);
    }
    return c;
  };

  // --- where the paper is this frame, and whether the carried sheep is over any of it
  const corner = new Vector3();
  const size = new Vector2();
  const box = { l: 0, r: 0, b: 0, t: 0 };
  const sheepBox = { l: 0, r: 0, b: 0, t: 0 };
  const toPixels = (v: Vector3): Vector2 => new Vector2(((v.x + 1) / 2) * size.x, ((v.y + 1) / 2) * size.y);
  const findPaper = (): void => {
    renderer.getDrawingBufferSize(size);
    camera.updateMatrixWorld();
    let n = 0;
    for (const p of papers) {
      if (n >= MAX_PAPERS || !shownInWorld(p.mesh)) continue;
      p.mesh.updateWorldMatrix(true, false);
      const [sx, sy] = p.share();
      const pts = [
        [-0.5 * sx, -0.5 * sy],
        [0.5 * sx, -0.5 * sy],
        [0.5 * sx, 0.5 * sy],
        [-0.5 * sx, 0.5 * sy],
      ].map(([x, y]) => toPixels(corner.set(x, y, 0).applyMatrix4(p.mesh.matrixWorld).project(camera)));
      // Only the ones the sheep is over.
      box.l = Math.min(...pts.map((q) => q.x));
      box.r = Math.max(...pts.map((q) => q.x));
      box.b = Math.min(...pts.map((q) => q.y));
      box.t = Math.max(...pts.map((q) => q.y));
      if (box.r < sheepBox.l || box.l > sheepBox.r || box.t < sheepBox.b || box.b > sheepBox.t) continue;
      for (let k = 0; k < 4; k++) quads.value[n * 4 + k].copy(pts[k]);
      n++;
    }
    quadCount.value = n;
  };

  const sheepBounds = new Vector3();
  time.onTick(() => {
    carried.length = 0;
    // (one that a thing on the meadow has is out of the sim, but stands on the meadow)
    for (const s of sheep.sim.sheep) if ((s.held || grab.busy(s.id)) && !sheep.animOf(s.id)?.placed) carried.push(s.id);
    const live = new Set(sheep.meshes);
    for (const [from, c] of copies) {
      if (live.has(from)) continue;
      drop(c);
      copies.delete(from);
    }

    // The carried sheep on the picture, padded by the shadow's shift: which paper it may shade.
    quadCount.value = 0;
    if (carried.length > 0) {
      renderer.getDrawingBufferSize(size);
      sheepBox.l = sheepBox.b = Infinity;
      sheepBox.r = sheepBox.t = -Infinity;
      for (const id of carried) {
        const b = sheep.boxOf(id);
        if (!b) continue;
        for (let k = 0; k < 8; k++) {
          sheepBounds.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).project(camera);
          const q = toPixels(sheepBounds);
          sheepBox.l = Math.min(sheepBox.l, q.x);
          sheepBox.r = Math.max(sheepBox.r, q.x);
          sheepBox.b = Math.min(sheepBox.b, q.y);
          sheepBox.t = Math.max(sheepBox.t, q.y);
        }
      }
      const pad = 40 * renderer.getPixelRatio();
      sheepBox.l -= pad;
      sheepBox.r += pad;
      sheepBox.b -= pad;
      sheepBox.t += pad;
      findPaper();
    }
    const shading = quadCount.value > 0;
    for (const m of clears) m.visible = shading;

    // The shadow: shifted as the counter's own (x right, y down; CSS pixels), in its colour.
    const canvas = renderer.domElement;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    shift.value.set((2 * tune.get('counter.heldShadowX')) / w, (-2 * tune.get('counter.heldShadowY')) / h);
    shadeColor.set(tune.get('counter.shadowColor'));
    shade.color.setRGB(1, 1, 1).lerp(shadeColor, tune.get('counter.heldShadow'));
    shadeGrown.color.copy(shade.color);

    for (const from of sheep.meshes) {
      if (carried.length === 0 && !copies.has(from)) continue;
      const c = copyOf(from);
      const on = carried.length > 0 && from.visible;
      c.mesh.visible = on;
      c.mesh.receiveShadow = from.receiveShadow;
      c.depth.visible = c.shade.visible = on && shading;
      if (on) c.fill();
      else c.mesh.count = c.depth.count = c.shade.count = 0;
    }
  });
}
