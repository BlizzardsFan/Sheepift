import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import type { Scene } from 'three';
import type { Point } from '../world/raster';
import { lineFragment, lineVertex } from './glsl/piece';

/** Most points one line can hold; a longer one is thinned out before it is drawn. */
const MAX_POINTS = 2048;
/** Height above the ground, metres: over the grass, under the sheep's bodies. */
const LIFT = 0.03;

export interface GroundLine {
  mesh: Mesh;
  /** Draw this line. `closed`: join its last point to its first. Returns its length in metres. */
  set(points: readonly Point[], closed?: boolean): number;
  clear(): void;
  /** Width in metres, ink colour and opacity, dash and gap in metres. */
  style(width: number, ink: string, opacity: number, dash: number, gap: number): void;
  /** The colour and opacity of the part that is already cut. */
  cutStyle(ink: string, opacity: number): void;
  /** Metres of the line, from its start, that are drawn as cut. */
  setCut(metres: number): void;
  /** How far the dashes have run along the line, metres. */
  setRun(metres: number): void;
  setFade(fade: number): void;
  /** A sideways wiggle: metres, waves per metre, phase in radians. */
  setShake(amount: number, perMetre: number, phase: number): void;
  /**
   * Over standing grass: drawn over everything (blades would hide a line lying on the ground)
   * with a dark edge of `rim` of its half width on both sides. rim 0 = lying on the ground, no edge.
   */
  overGrass(rim: number, rimInk: string): void;
}

/** A dashed line lying on the ground, as a ribbon of triangles that is rewritten whenever the line changes. */
export function buildGroundLine(scene: Scene, name: string): GroundLine {
  const position = new BufferAttribute(new Float32Array(MAX_POINTS * 2 * 3), 3);
  const across = new BufferAttribute(new Float32Array(MAX_POINTS * 2 * 2), 2);
  const side = new BufferAttribute(new Float32Array(MAX_POINTS * 2), 1);
  const along = new BufferAttribute(new Float32Array(MAX_POINTS * 2), 1);
  for (const a of [position, across, along]) a.setUsage(DynamicDrawUsage);
  for (let i = 0; i < MAX_POINTS; i++) {
    side.setX(2 * i, -1);
    side.setX(2 * i + 1, 1);
  }
  const index = new Uint16Array((MAX_POINTS - 1) * 6);
  for (let i = 0; i < MAX_POINTS - 1; i++) {
    index.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2], 6 * i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('aAcross', across);
  geometry.setAttribute('aSide', side);
  geometry.setAttribute('aAlong', along);
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);

  const uniforms = {
    uHalfWidth: { value: 0.05 },
    uShake: { value: new Vector3() },
    uInk: { value: new Vector4(0, 0, 0, 1) },
    uDash: { value: new Vector3(0.3, 0.15, 0) },
    uCutInk: { value: new Vector4(0, 0, 0, 1) },
    uCutTo: { value: -1 },
    uFade: { value: 1 },
    uRim: { value: new Vector4(0, 0, 0, 0) },
  };
  const material = new ShaderMaterial({
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  scene.add(mesh);
  const color = new Color();

  return {
    mesh,
    set(points, closed = false) {
      let pts = points;
      const limit = MAX_POINTS - 1;
      if (pts.length > limit) {
        const step = pts.length / limit;
        pts = Array.from({ length: limit }, (_, i) => points[Math.floor(i * step)]);
      }
      const n = pts.length;
      const count = closed && n > 2 ? n + 1 : n;
      if (count < 2) {
        geometry.setDrawRange(0, 0);
        mesh.visible = false;
        return 0;
      }
      const at = (i: number): Point => pts[closed ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i))];
      let run = 0;
      for (let i = 0; i < count; i++) {
        const p = at(i);
        const a = at(i - 1);
        const b = at(i + 1);
        if (i > 0) run += Math.hypot(p[0] - a[0], p[1] - a[1]);
        let tx = b[0] - a[0];
        let tz = b[1] - a[1];
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        for (const k of [2 * i, 2 * i + 1]) {
          position.setXYZ(k, p[0], LIFT, p[1]);
          across.setXY(k, -tz, tx);
          along.setX(k, run);
        }
      }
      position.needsUpdate = true;
      across.needsUpdate = true;
      along.needsUpdate = true;
      geometry.setDrawRange(0, (count - 1) * 6);
      mesh.visible = true;
      return run;
    },
    clear() {
      geometry.setDrawRange(0, 0);
      mesh.visible = false;
    },
    style(width, ink, opacity, dash, gap) {
      uniforms.uHalfWidth.value = width / 2;
      color.set(ink);
      uniforms.uInk.value.set(color.r, color.g, color.b, opacity);
      uniforms.uDash.value.x = dash;
      uniforms.uDash.value.y = gap;
    },
    cutStyle(ink, opacity) {
      color.set(ink);
      uniforms.uCutInk.value.set(color.r, color.g, color.b, opacity);
    },
    setCut(metres) {
      uniforms.uCutTo.value = metres;
    },
    setRun(metres) {
      uniforms.uDash.value.z = metres;
    },
    setFade(fade) {
      uniforms.uFade.value = fade;
    },
    setShake(amount, perMetre, phase) {
      uniforms.uShake.value.set(amount, perMetre, phase);
    },
    overGrass(rim, rimInk) {
      const on = rim > 0;
      color.set(rimInk);
      uniforms.uRim.value.set(color.r, color.g, color.b, rim);
      material.depthTest = !on;
      mesh.renderOrder = on ? 22 : 5;
    },
  };
}
