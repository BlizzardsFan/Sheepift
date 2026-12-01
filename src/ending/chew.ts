// The belt chewed through (the third line, between its needle and its spray): at each bite a half
// round goes out of the belt's near edge (the brick floor shows in it) and three crumbs of belt fall;
// then the belt gives: a gap across it, its two broken ends curled up into rolls that shake a moment.
// All of it shapes laid on the belt's top (the belt is one with the rest of the floor's mesh).
import { BoxGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';

export interface ChewNumbers {
  chewBreak: number;
}

export interface Chew {
  draw(t: number, n: ChewNumbers): void;
}

const BRICK = '#a85a46';
const BELT = '#514551';
const CREAM = '#efddc4';

/**
 * `belt`: the stretch (its line's z, from x0 to x1), its top and width; `bites`: where along it (x)
 * and when each bite is. The gap is `gap` m wide, in the middle of the stretch.
 */
export function buildChew(parent: Object3D, belt: { z: number; x0: number; x1: number; top: number; wide: number }, bites: readonly { x: number; at: number }[], trays: InstancedMesh | null, gap = 5): Chew {
  const group = new Group();
  group.name = 'ending-chew';
  parent.add(group);
  const brick = new MeshBasicMaterial({ color: BRICK });
  const edge = belt.z + belt.wide / 2;
  // the notches: half rounds out of the near edge
  const notches = bites.map((b) => {
    const m = new Mesh(new CircleGeometry(0.9, 16, Math.PI, Math.PI).rotateX(-Math.PI / 2), brick);
    m.position.set(b.x, belt.top + 0.03, edge);
    m.visible = false;
    group.add(m);
    return { m, at: b.at };
  });
  // the crumbs: three little bits of belt off each bite
  const crumbs = new InstancedMesh(new BoxGeometry(0.22, 0.12, 0.22), new MeshBasicMaterial({ color: BELT }), bites.length * 3);
  crumbs.frustumCulled = false;
  crumbs.count = 0;
  group.add(crumbs);
  // the gap, and the two rolled-up ends either side of it
  const mid = (belt.x0 + belt.x1) / 2;
  const hole = new Mesh(new BoxGeometry(gap, 0.04, belt.wide + 0.1), brick);
  hole.position.set(mid, belt.top + 0.04, belt.z);
  hole.visible = false;
  group.add(hole);
  const roll = (side: number): Group => {
    const g = new Group();
    const outer = new Mesh(new CylinderGeometry(0.7, 0.7, belt.wide, 16, 1, true, 0, Math.PI), new MeshBasicMaterial({ color: BELT, side: DoubleSide }));
    const inner = new Mesh(new CylinderGeometry(0.62, 0.62, belt.wide - 0.05, 16, 1, true, 0, Math.PI), new MeshBasicMaterial({ color: CREAM, side: DoubleSide }));
    for (const c of [outer, inner]) {
      // (lying across the belt, open side down)
      c.rotation.set(-Math.PI / 2, 0, side > 0 ? 0 : Math.PI);
      g.add(c);
    }
    g.position.set(mid + side * (gap / 2 + 0.2), belt.top, belt.z);
    g.visible = false;
    group.add(g);
    return g;
  };
  const rolls = [roll(-1), roll(1)];
  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const one = new Vector3(1, 1, 1);
  // the trays on that line, as the line left them: when it gives they all jump; those over the gap fall off it
  const mid0 = (belt.x0 + belt.x1) / 2;
  const onLine: { i: number; m0: Matrix4; x: number; inGap: boolean; side: number }[] = [];
  if (trays) {
    for (let i = 0; i < trays.count; i++) {
      const m0 = new Matrix4();
      trays.getMatrixAt(i, m0);
      const at = new Vector3().setFromMatrixPosition(m0);
      if (Math.abs(at.z - belt.z) > 1) continue;
      onLine.push({ i, m0, x: at.x, inGap: Math.abs(at.x - mid0) < gap / 2 + 0.6, side: at.x < mid0 ? -1 : 1 });
    }
  }
  const tp = new Vector3();
  const tq = new Quaternion();
  const ts = new Vector3();
  const tilt = new Quaternion();
  const axisX = new Vector3(1, 0, 0);
  return {
    draw(t, n) {
      let k = 0;
      bites.forEach((b, i) => {
        const s = t - b.at;
        const notch = notches[i];
        notch.m.visible = s >= 0;
        notch.m.scale.setScalar(s < 0 ? 0.01 : Math.min(1, 0.3 + s / 0.1));
        // crumbs: off the edge and down to the floor
        for (let j = 0; s >= 0 && j < 3; j++) {
          const f = Math.min(s, 0.6);
          const y = Math.max(0.06, belt.top + 0.1 + 2 * f - 6 * f * f);
          p.set(b.x + (j - 1) * 0.35 + (j - 1) * f * 0.8, y, edge + 0.3 + f * 1.4);
          q.setFromAxisAngle(p.clone().normalize(), f * 6 + j);
          crumbs.setMatrixAt(k++, m4.compose(p, q, one));
        }
      });
      crumbs.count = k;
      crumbs.instanceMatrix.needsUpdate = true;
      const g = t - n.chewBreak;
      hole.visible = g >= 0;
      hole.scale.x = g < 0 ? 0.01 : Math.min(1, g / 0.1);
      if (trays && g >= 0) {
        for (const tr of onLine) {
          tr.m0.decompose(tp, tq, ts);
          if (!tr.inGap) {
            // a hop on the spot
            const u = Math.min(1, g / 0.35);
            tp.y += 0.5 * 4 * u * (1 - u);
          } else {
            // up, off the near edge, down onto the floor, rolling over like a coin as it falls flat
            const f = Math.min(g, 1.2);
            const fall = Math.min(1, f / 0.6);
            tp.y = Math.max(0.12, tp.y + 0.5 * Math.sin(Math.min(1, f / 0.3) * Math.PI) - (tp.y - 0.12) * fall * fall);
            tp.z += 2.6 * fall;
            tp.x += tr.side * 0.6 * fall;
            tilt.setFromAxisAngle(axisX, Math.min(1, f / 1.2) * Math.PI * 1.5 + Math.sin(f * 14) * 0.2 * (1 - f / 1.2));
            tq.premultiply(tilt);
          }
          trays.setMatrixAt(tr.i, m4.compose(tp, tq, ts));
        }
        trays.instanceMatrix.needsUpdate = true;
      }
      rolls.forEach((r, i) => {
        r.visible = g >= 0;
        // (curling up as it goes, then shaking a moment)
        const curl = Math.min(1, Math.max(0, g) / 0.15);
        const shake = g > 0.15 && g < 0.75 ? 0.15 * Math.sin((g - 0.15) * 40) * (1 - (g - 0.15) / 0.6) : 0;
        r.scale.setScalar(Math.max(0.01, curl));
        r.rotation.z = (i === 0 ? 1 : -1) * shake;
      });
    },
  };
}
