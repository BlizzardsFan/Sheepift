// A box with every edge rounded, standing on the ground, as shapes.ts block() makes it, but with
// `steps` cuts round each rounded edge (block() has 4: 972 triangles; 2: 300; 1: 108). For small
// things there are many of (the goods, the goods belts' bars).
import type { BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function roundBlock(w: number, h: number, d: number, round: number, steps: number): BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, Math.max(1, Math.round(steps)), Math.min(round, w / 2, h / 2, d / 2));
  g.translate(0, h / 2, 0);
  // (shaded as one soft lump, as block(): corners' normals joined, no picture)
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const out = mergeVertices(g, 1e-4);
  out.computeVertexNormals();
  return out;
}
