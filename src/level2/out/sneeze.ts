// The wool cart's sneeze: puffs thrown out of its funnel (plain numbers: tests/level2-sneeze.test.ts).
// With the cloud over the change of page (?variant=in3=cloud, the default) a fan of them is thrown
// far over the field as the cloud comes in, and that cloud hides them. Without it (in3=cut) the
// sneeze is all there is to see: a heap of puffs bursts out of the funnel, every way towards the
// field and up, round and spread out (not one far line of them, which stacked up into a pillar),
// swells, drifts a little, and shrinks away before the page changes.
import type { Puff } from './super-vac-view';

const clamp01 = (u: number): number => Math.max(0, Math.min(1, u));
const easeOut = (u: number, p = 3): number => 1 - (1 - clamp01(u)) ** p;
/** Always the same puffs: a fixed little hash, 0 .. 1. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface HeapNumbers {
  /** How many puffs; how far out the furthest go (m); how big the biggest grow (m); seconds from the sneeze until all are gone. */
  count: number;
  far: number;
  size: number;
  life: number;
}

/** The puffs `since` s after the sneeze (none before it, none once over). `heap`: the in3=cut heap; without it, the fan. */
export function sneezePuffs(since: number, heap: HeapNumbers | null): Puff[] {
  const puffs: Puff[] = [];
  if (since < 0) return puffs;
  if (!heap) {
    if (since >= 0.6) return puffs;
    for (let k = 0; k < 12; k++) {
      const a = Math.PI + (k / 11 - 0.5) * 1.3 + 0.1 * Math.sin(k * 7.3);
      const up = 0.15 + (0.25 * ((k * 5) % 3)) / 2;
      const lag = (k % 4) * 0.04;
      const uk = clamp01((since - lag) / 0.45);
      if (uk <= 0) continue;
      const d = Math.hypot(1, up);
      puffs.push({ dx: Math.cos(a) / d, dy: up / d, dz: -Math.sin(a) / d, far: 30 * easeOut(uk, 2), size: 2.5 + 7 * easeOut(uk, 2) });
    }
    return puffs;
  }
  const n = Math.max(1, Math.min(24, Math.round(heap.count)));
  const life = Math.max(0.2, heap.life);
  if (since >= life) return puffs;
  for (let k = 0; k < n; k++) {
    // every way towards the field (the cart stands at its right edge: away is -x) and up, spread round
    const a = Math.PI + (hash(k) - 0.5) * 2.6;
    const up = 0.1 + 1.1 * hash(k + 0.31);
    const d = Math.hypot(1, up);
    // (the near ones bigger: a round heap, thick in the middle)
    const out = 0.25 + 0.75 * hash(k + 0.67);
    const lag = 0.06 * hash(k + 0.13);
    const grow = easeOut((since - lag) / (0.3 * life), 2);
    if (grow <= 0) continue;
    // (it shrinks away over the last 40% of its life, each puff a little apart)
    const gone = clamp01((since - life * (0.55 + 0.05 * hash(k + 0.91))) / (0.4 * life));
    const size = heap.size * (1.15 - 0.55 * out) * (0.35 + 0.65 * grow) * (1 - gone * gone);
    if (size <= 0.01) continue;
    // (drifting on a little as it goes)
    const far = heap.far * out * grow + 1.2 * Math.max(0, since - 0.3 * life);
    puffs.push({ dx: Math.cos(a) / d, dy: up / d, dz: -Math.sin(a) / d, far, size });
  }
  return puffs;
}
