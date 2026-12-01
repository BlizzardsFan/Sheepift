// Which sheep is under the pointer? A ray against the sheep meshes first (what is really under
// it, nearest first); if that misses, the sheep whose body seen on screen (the outline of its wool
// and head, not its legs, its shadow or the ground round its feet), widened by `slack` CSS px,
// holds the pointer, nearest to the camera first: a sheep is small and moves, so a press just
// beside its body still picks it, but a press on the grass next to it is the grass's.
import { Box3, Raycaster, Vector2, Vector3 } from 'three';
import type { Camera } from 'three';
import type { SheepHandle } from './index';

/** A rectangle in CSS pixels of the canvas (origin top left). */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const corner = new Vector3();

/**
 * The screen rectangle around a world box: its 8 corners projected with the camera, min / max.
 * w, h are the canvas's CSS size (not the drawing buffer's, which is times the DPR). The camera's
 * matrices must be current (updateMatrixWorld). Null if a corner is behind the camera.
 */
export function projectBox(box: Box3, camera: Camera, w: number, h: number): Rect | null {
  const r: Rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    corner.applyMatrix4(camera.matrixWorldInverse);
    if (corner.z >= 0) return null; // behind the camera (camera looks down -z)
    corner.applyMatrix4(camera.projectionMatrix);
    const x = ((corner.x + 1) / 2) * w;
    const y = ((1 - corner.y) / 2) * h;
    r.left = Math.min(r.left, x);
    r.right = Math.max(r.right, x);
    r.top = Math.min(r.top, y);
    r.bottom = Math.max(r.bottom, y);
  }
  return r;
}

/**
 * World points to screen (CSS px), flat [x0, y0, x1, y1, ...] into `out`. False if one is behind
 * the camera. The camera's matrices must be current.
 */
export function projectPoints(points: readonly Vector3[], camera: Camera, w: number, h: number, out: number[]): boolean {
  out.length = 0;
  for (const p of points) {
    corner.copy(p).applyMatrix4(camera.matrixWorldInverse);
    if (corner.z >= 0) return false;
    corner.applyMatrix4(camera.projectionMatrix);
    out.push(((corner.x + 1) / 2) * w, ((1 - corner.y) / 2) * h);
  }
  return true;
}

/** Convex hull of flat [x, y, ...] points, counter-clockwise in screen axes (monotone chain), flat. */
export function convexHull(flat: readonly number[]): number[] {
  const n = flat.length >> 1;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => flat[2 * a] - flat[2 * b] || flat[2 * a + 1] - flat[2 * b + 1]);
  const cross = (o: number, a: number, b: number): number =>
    (flat[2 * a] - flat[2 * o]) * (flat[2 * b + 1] - flat[2 * o + 1]) - (flat[2 * a + 1] - flat[2 * o + 1]) * (flat[2 * b] - flat[2 * o]);
  const lower: number[] = [];
  for (const i of idx) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop();
    lower.push(i);
  }
  const upper: number[] = [];
  for (let k = idx.length - 1; k >= 0; k--) {
    const i = idx[k];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop();
    upper.push(i);
  }
  const ring = n < 3 ? idx : lower.slice(0, -1).concat(upper.slice(0, -1));
  const out: number[] = [];
  for (const i of ring) out.push(flat[2 * i], flat[2 * i + 1]);
  return out;
}

/** How far (px) a point is outside a convex polygon (flat, either winding): 0 inside or on it. */
export function outsideBy(hull: readonly number[], x: number, y: number): number {
  const n = hull.length >> 1;
  if (n === 0) return Infinity;
  if (n === 1) return Math.hypot(x - hull[0], y - hull[1]);
  let inside = n >= 3;
  let sign = 0;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const ax = hull[2 * i];
    const ay = hull[2 * i + 1];
    const bx = hull[(2 * i + 2) % (2 * n)];
    const by = hull[(2 * i + 3) % (2 * n)];
    const ex = bx - ax;
    const ey = by - ay;
    const c = ex * (y - ay) - ey * (x - ax);
    if (c !== 0) {
      if (sign === 0) sign = Math.sign(c);
      else if (Math.sign(c) !== sign) inside = false;
    }
    const len2 = ex * ex + ey * ey;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + ex * t), y - (ay + ey * t)));
  }
  return inside ? 0 : best;
}

/**
 * How far (px) a point is outside an outline of two convex pieces, the points before index `cut`
 * and the ones from it on (flat [x, y, ...]): the nearer piece. `cut` 0 (or past the end): one piece.
 */
export function outsideParts(flat: readonly number[], cut: number, x: number, y: number): number {
  if (cut <= 0 || 2 * cut >= flat.length) return outsideBy(convexHull(flat), x, y);
  return Math.min(outsideBy(convexHull(flat.slice(0, 2 * cut)), x, y), outsideBy(convexHull(flat.slice(2 * cut)), x, y));
}

export interface Picker {
  /** The sheep under this client (CSS) point, or null. Sheep for which `skip(id)` is true are passed over. */
  pick(clientX: number, clientY: number, skip?: (id: number) => boolean): number | null;
}

export function createPicker(canvas: HTMLCanvasElement, camera: Camera, sheep: SheepHandle, slack: () => number): Picker {
  const ray = new Raycaster();
  const ndc = new Vector2();
  const box = new Box3();
  const centre = new Vector3();
  const outline: Vector3[] = [];
  const flat: number[] = [];
  return {
    pick(clientX, clientY, skip) {
      const view = canvas.getBoundingClientRect();
      if (view.width <= 0 || view.height <= 0) return null;
      const x = clientX - view.left;
      const y = clientY - view.top;
      camera.updateMatrixWorld();
      // Ray first: exact, and the nearest hit wins when two sheep overlap on screen.
      ndc.set((x / view.width) * 2 - 1, -(y / view.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      for (const hit of ray.intersectObjects([...sheep.meshes], false)) {
        const id = sheep.idAt(hit.object, hit.instanceId);
        if (id !== null && !skip?.(id)) return id;
      }
      // Then the body outlines widened by the slack, nearest sheep first.
      const pad = slack();
      let best: number | null = null;
      let bestDist = Infinity;
      for (const s of sheep.sim.sheep) {
        if (skip?.(s.id)) continue;
        const b = sheep.boxOf(s.id, box);
        const r = b && projectBox(b, camera, view.width, view.height);
        // Cheap test first: the box on screen holds the whole sheep, legs and all.
        if (!b || !r || x < r.left - pad || x > r.right + pad || y < r.top - pad || y > r.bottom + pad) continue;
        const pts = sheep.outlineOf(s.id, outline, false);
        if (!pts || !projectPoints(pts, camera, view.width, view.height, flat)) continue;
        // (The second sheep's body and head each by itself: the notch between them is not part of it.)
        if (outsideParts(flat, sheep.outlineCut, x, y) > pad) continue;
        const d = camera.position.distanceTo(b.getCenter(centre));
        if (d < bestDist) {
          bestDist = d;
          best = s.id;
        }
      }
      return best;
    },
  };
}
