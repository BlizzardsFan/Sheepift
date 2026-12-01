// The letters make way for the sheep's head. Its head comes out of its wool anywhere on the side
// that is to the viewer: on top it would be in front of E E P, at the sides in front of H or I.
// So what its head comes up against is pushed off, softly, on springs: one of E E P is lifted
// (and tips away), the half of the name on that side is shoved outwards as one (the letter next
// to the sheep leaning away); when the head has gone, they come back.
import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import type { Tune } from '../config/tune';
import { spring } from '../sheep/anim';
import type { SpringState } from '../sheep/anim';
import { BIG } from './letters';
import type { TitleLetters } from './letters';
import type { TitleSheep } from './sheep';

export interface TitleNudge {
  /** Once the opening is over, every tick (the letters are placed here from then on). */
  step(dt: number, camera: PerspectiveCamera): void;
  /** For tests and tools: how far each half is shoved out and each small letter lifted, metres. */
  state(): { left: number; right: number; up: number[] };
}

/** How much of a small letter's lift the one next to it, and the one after that, go up with it. */
const NEXT = [1, 0.6, 0.3];

/** How far a circle (middle `c`, radius `r`) reaches past `edge` along one axis, where it is `off` from the thing along the other (0: level with it). */
export function reachPast(c: number, r: number, off: number, edge: number, sign: 1 | -1): number {
  if (!(Math.abs(off) < r)) return 0;
  return Math.max(0, sign * (c + sign * Math.sqrt(r * r - off * off) - edge));
}

export function createNudge(tune: Tune, letters: TitleLetters, sheep: TitleSheep): TitleNudge {
  const t = <K extends string>(key: K): number => tune.get(`title.${key}` as 'title.pitch');
  const zero = (): SpringState => ({ x: 0, v: 0 });
  // The two halves (left, right): shoved outwards, metres. The small letters: lifted, metres.
  const half = [zero(), zero()];
  const up = letters.small.map(zero);
  const head = new Vector3();
  const eye = new Vector3();

  return {
    step(dt, camera) {
      // Where its head is on the letters' board, as the camera sees it, and how big there.
      const board = letters.group;
      board.updateMatrixWorld();
      const shown = sheep.head(head);
      board.worldToLocal(head);
      board.worldToLocal(eye.copy(camera.position));
      const s = Math.abs(eye.z - head.z) > 1e-6 ? eye.z / (eye.z - head.z) : 1;
      const hx = eye.x + (head.x - eye.x) * s;
      const hy = eye.y + (head.y - eye.y) * s;
      const size = (t('sheepSize') * s) / Math.max(1e-6, board.scale.x);
      const r = shown > 0 ? t('pushR') * size : 0;
      const cy = hy + t('pushUp') * size;
      const gap = t('pushGap');
      const k = t('pushSpring');
      const d = t('pushDamping');

      // The halves: the letter next to the sheep (H, I) is what the head comes up against.
      const want = [0, 0];
      letters.big.forEach((l, i) => {
        const side = BIG[i].side;
        const near = l.open.x - (side * l.w) / 2;
        // (how far the head's middle is above or below the letter, 0 if level with it)
        const off = cy < 0 ? -cy : cy > l.h ? cy - l.h : 0;
        const past = reachPast(hx, r + gap, off, near, side);
        const j = side < 0 ? 0 : 1;
        want[j] = Math.max(want[j], past);
      });
      spring(half[0], want[0], k, d, dt);
      spring(half[1], want[1], k, d, dt);
      const lean = t('pushLean');
      letters.big.forEach((l, i) => {
        const side = BIG[i].side;
        const by = Math.max(0, half[side < 0 ? 0 : 1].x);
        const next = i === 1 || i === 2;
        l.root.position.set(l.open.x + side * by, l.open.y, 0);
        l.root.rotation.z = l.open.lean - (next ? side * 0.3 * lean * by : 0);
      });

      // E E P: lifted clear of the top of its head, and tipped away from it.
      // (they go up together, the ones beside the one that is pushed a part of the way: a bump under the three, not one letter flying off)
      const need = letters.small.map((l) => {
        const off = hx < l.open.x - l.w / 2 ? l.open.x - l.w / 2 - hx : hx > l.open.x + l.w / 2 ? hx - (l.open.x + l.w / 2) : 0;
        return reachPast(cy, r + gap, off, l.open.y, 1);
      });
      letters.small.forEach((l, i) => {
        let most = 0;
        need.forEach((n, j) => (most = Math.max(most, n * NEXT[Math.abs(i - j)])));
        spring(up[i], most, k, d, dt);
        const by = Math.max(0, up[i].x);
        const away = Math.max(-1, Math.min(1, (l.open.x - hx) / Math.max(1e-6, l.w)));
        l.root.position.set(l.open.x, l.open.y + by, 0);
        l.root.rotation.z = l.open.lean - lean * by * away;
      });
    },
    state: () => ({ left: half[0].x, right: half[1].x, up: up.map((u) => u.x) }),
  };
}
