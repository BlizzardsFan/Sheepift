// The back row's shadow on the floor, painted once: how it was drawn while the houses threw none
// of their own (the floor left out whatever blocked the sun from over shadow.highFrom, and the
// houses are higher). The row throws its own now (./setup.ts), so the band is off
// (level3scene.rowShade 0) and only ?variant=l3sun=old shows it, to compare. Where the shadow
// falls is worked out here by hand, from the sun's own direction and height, into a small picture
// laid just over the paving and multiplied onto it. Each house throws the shadow of a box; where
// two overlap it is no darker.
import { DataTexture, LinearFilter, Mesh, MeshBasicMaterial, MultiplyBlending, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Tune } from '../../config/tune';

/** A house as its shadow sees it: its foot on the floor (map metres) and how high it is. */
export interface ShadeBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  high: number;
}

/** How far a point `high` up throws its shadow over the floor: azimuth 0 = to the right, 90 = towards the camera (degrees). */
export function shadowShift(high: number, azimuth: number, elevation: number): [number, number] {
  const long = high / Math.tan((Math.max(1, elevation) * Math.PI) / 180);
  const a = (azimuth * Math.PI) / 180;
  return [Math.cos(a) * long, Math.sin(a) * long];
}

type P = readonly [number, number];

/** The outline round a set of points, anticlockwise, none of them inside it. */
function hull(points: P[]): P[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: P, a: P, b: P): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P[]): P[] => {
    const out: P[] = [];
    for (const q of list) {
      while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** What a box's shadow covers on the floor: the outline round its foot and its foot moved to where its top's shadow falls. */
export function shadeOutline(box: ShadeBox, azimuth: number, elevation: number): P[] {
  const [sx, sz] = shadowShift(box.high, azimuth, elevation);
  const foot: P[] = [[box.x0, box.z0], [box.x1, box.z0], [box.x1, box.z1], [box.x0, box.z1]];
  return hull([...foot, ...foot.map(([x, z]) => [x + sx, z + sz] as const)]);
}

/** How far outside an outline a point is (metres; under 0 inside). */
function outside(outline: readonly P[], x: number, z: number): number {
  let d = -Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len = Math.hypot(ex, ez) || 1;
    // (anticlockwise: outside is to the right of each edge)
    d = Math.max(d, ((x - a[0]) * ez - (z - a[1]) * ex) / len);
  }
  return d;
}

/** How much of the shadow there is at (x, z): 1 well inside an outline, 0 well outside all of them, `soft` metres from one to the other. */
export function shadeAt(outlines: readonly (readonly P[])[], soft: number, x: number, z: number): number {
  let most = 0;
  for (const o of outlines) {
    const t = Math.max(0, Math.min(1, 0.5 - outside(o, x, z) / Math.max(1e-6, soft)));
    most = Math.max(most, t * t * (3 - 2 * t));
  }
  return most;
}

/** Pixels of the picture to a metre: the soft edge is a few of them wide and the picture is smoothed again as it is drawn. */
const PER_METRE = 4;

/**
 * The sheet with the row's shadow on it, laid over the floor inside the rectangle of half size
 * (hx, hz) round the middle (the wall's line: nothing of it falls on the paper outside). Painted
 * again when one of its numbers changes.
 */
export function buildRowShade(tune: Tune, boxes: readonly ShadeBox[], hx: number, hz: number): Mesh {
  const mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, blending: MultiplyBlending, premultipliedAlpha: true, depthWrite: false }));
  mesh.name = 'level3-row-shade';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  mesh.renderOrder = -1;
  const paint = (): void => {
    const strength = tune.get('level3scene.rowShade');
    const soft = tune.get('level3scene.rowShadeSoft');
    const outlines = boxes.map((b) => shadeOutline(b, tune.get('sun.azimuth'), tune.get('sun.elevation')));
    const all = outlines.flat();
    mesh.visible = strength > 0 && all.length > 0;
    if (!mesh.visible) return;
    const x0 = Math.max(-hx, Math.min(...all.map((p) => p[0])) - soft);
    const x1 = Math.min(hx, Math.max(...all.map((p) => p[0])) + soft);
    const z0 = Math.max(-hz, Math.min(...all.map((p) => p[1])) - soft);
    const z1 = Math.min(hz, Math.max(...all.map((p) => p[1])) + soft);
    const w = Math.max(2, Math.ceil((x1 - x0) * PER_METRE));
    const h = Math.max(2, Math.ceil((z1 - z0) * PER_METRE));
    // (the level's own shadow colour, as it is written: #rrggbb)
    const hex = parseInt(tune.get('shadow.color').slice(1), 16);
    const dark = { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 };
    const data = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++) {
      // (the sheet lies flat with its picture's top edge at the back)
      const z = z1 - ((j + 0.5) / h) * (z1 - z0);
      for (let i = 0; i < w; i++) {
        const t = strength * shadeAt(outlines, soft, x0 + ((i + 0.5) / w) * (x1 - x0), z);
        const at = (j * w + i) * 4;
        data[at] = Math.round(255 * (1 + (dark.r - 1) * t));
        data[at + 1] = Math.round(255 * (1 + (dark.g - 1) * t));
        data[at + 2] = Math.round(255 * (1 + (dark.b - 1) * t));
        data[at + 3] = 255;
      }
    }
    const map = new DataTexture(data, w, h);
    map.colorSpace = SRGBColorSpace;
    map.magFilter = LinearFilter;
    map.minFilter = LinearFilter;
    map.needsUpdate = true;
    const look = mesh.material as MeshBasicMaterial;
    look.map?.dispose();
    look.map = map;
    look.needsUpdate = true;
    mesh.scale.set(x1 - x0, z1 - z0, 1);
    mesh.position.x = (x0 + x1) / 2;
    mesh.position.z = (z0 + z1) / 2;
  };
  paint();
  tune.onChange((path) => {
    if (path.startsWith('level3scene.rowShade') || path === 'shadow.color' || path === 'sun.azimuth' || path === 'sun.elevation') paint();
  });
  return mesh;
}
