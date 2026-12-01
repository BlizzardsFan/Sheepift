// What a paste's overflow looks like while it pours out (src/world/levels.ts says where and
// when): a band of light runs from the piece's edge through the grass to where the grass lands,
// each cell lighting up as the grass reaches it; a patch of soil that has just filled up flashes
// once more and throws up snippets. The light goes through the ground's flash mask (the same
// one a paste lights up with), so the piece just laid down is lit in it too.
import { DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector4 } from 'three';
import type { Grid, Piece, Pour } from '../world/levels';
import { LEVEL_UNIT } from '../world/levels';
import type { Point } from '../world/raster';

export interface PourLookParams {
  /** How bright a cell gets as the grass reaches it (0..1), and on the way through full grass. */
  glow: number;
  trail: number;
  /** Half the width of the band of light along its way through the grass, metres. */
  trailWidth: number;
  /** Seconds a cell takes to light up, then to fade. */
  rise: number;
  fade: number;
  /** A soil patch that has filled: how bright it flashes, over how many seconds. */
  fill: number;
  fillTime: number;
  /** Patches smaller than this (square metres) do not flash or throw snippets. */
  fillMin: number;
}

/** A patch of soil the pour filled: when its last cell came, its outline and middle. */
export interface FilledPatch {
  at: number;
  outline: Point[];
  x: number;
  z: number;
  area: number;
}

export interface PourLook {
  /** The mask (r: smoothstep(0.35, 0.65) of it = how lit) and where it lies: x0, z0, 1 / width, 1 / depth (metres). */
  readonly texture: DataTexture;
  readonly grid: Vector4;
  /** True from start() until the last light has faded. */
  readonly active: boolean;
  /** A new pour: `piece` was laid `dcol`, `drow` cells from where it was cut. */
  start(levels: Grid, pour: Pour, piece: Piece, dcol: number, drow: number, p: PourLookParams): void;
  /**
   * Redraw the mask for `elapsed` seconds into the pour, the piece itself lit `pieceLit` (0..1).
   * Returns the soil patches that filled up since the last call.
   */
  frame(elapsed: number, pieceLit: number): FilledPatch[];
  stop(): void;
}

/** The r value that smoothstep(0.35, 0.65, r) turns into k. */
const maskValue = (k: number): number => {
  if (k <= 0) return 0;
  const x = 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, k)) / 3);
  return 0.35 + 0.3 * x;
};

/** Up over `rise`, down over `fade`, 0 before and after. */
const pulse = (s: number, rise: number, fade: number): number => {
  if (s < 0) return 0;
  if (s < rise) return s / Math.max(rise, 1e-4);
  const t = (s - rise) / Math.max(fade, 1e-4);
  return t >= 1 ? 0 : (1 - t) * (1 - t);
};

export function createPourLook(): PourLook {
  const texture = new DataTexture(new Uint8Array(1), 1, 1, RedFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  const grid = new Vector4(0, 0, 1, 1);
  let bytes = new Uint8Array(1);
  /** Per texel: when the grass reaches it (-1 never), how bright then, 1 under the piece, which filled patch (-1 none). */
  let when = new Float32Array(1);
  let peak = new Float32Array(1);
  let under = new Uint8Array(1);
  let patchOf = new Int32Array(1);
  let patches: FilledPatch[] = [];
  let shown = 0;
  let end = 0;
  let active = false;
  let params: PourLookParams | null = null;

  const look: PourLook = {
    texture,
    grid,
    get active() {
      return active;
    },
    start(levels, pour, piece, dcol, drow, p) {
      params = { ...p };
      const { cols, cell, x0, z0 } = levels;
      // The rectangle round the piece and every cell the pour reaches, a texel to spare.
      let c0 = piece.col + dcol;
      let r0 = piece.row + drow;
      let c1 = c0 + piece.cols - 1;
      let r1 = r0 + piece.rows - 1;
      const grow = (at: number): void => {
        const c = at % cols;
        const r = (at - c) / cols;
        c0 = Math.min(c0, c);
        c1 = Math.max(c1, c);
        r0 = Math.min(r0, r);
        r1 = Math.max(r1, r);
      };
      for (const at of pour.cells) grow(at);
      for (const at of pour.trail) grow(at);
      const spare = 1 + Math.max(0, Math.round(p.trailWidth / cell));
      c0 -= spare;
      r0 -= spare;
      c1 += spare;
      r1 += spare;
      const w = c1 - c0 + 1;
      const h = r1 - r0 + 1;
      bytes = new Uint8Array(w * h);
      when = new Float32Array(w * h).fill(-1);
      peak = new Float32Array(w * h);
      under = new Uint8Array(w * h);
      patchOf = new Int32Array(w * h).fill(-1);
      const texel = (at: number): number => {
        const c = at % cols;
        return ((at - c) / cols - r0) * w + (c - c0);
      };
      for (let r = 0; r < piece.rows; r++) {
        for (let c = 0; c < piece.cols; c++) {
          if (piece.data[r * piece.cols + c] < LEVEL_UNIT / 2) continue;
          under[(piece.row + drow + r - r0) * w + (piece.col + dcol + c - c0)] = 1;
        }
      }
      // Its way through the grass, widened into a band (dimmer towards its sides).
      const band = Math.max(0, Math.round(p.trailWidth / cell));
      const reach = new Int32Array(w * h).fill(-1);
      const queue: number[] = [];
      for (let k = 0; k < pour.trail.length; k++) {
        const t = texel(pour.trail[k]);
        when[t] = pour.trailAt[k];
        peak[t] = p.trail;
        reach[t] = 0;
        queue.push(t);
      }
      for (let q = 0; q < queue.length; q++) {
        const t = queue[q];
        if (reach[t] >= band) continue;
        const tc = t % w;
        const tr = (t - tc) / w;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const cc = tc + dc;
          const rr = tr + dr;
          if (cc < 0 || rr < 0 || cc >= w || rr >= h) continue;
          const j = rr * w + cc;
          if (reach[j] >= 0) continue;
          reach[j] = reach[t] + 1;
          when[j] = when[t];
          peak[j] = p.trail * (1 - reach[j] / (band + 1));
          queue.push(j);
        }
      }
      for (let k = 0; k < pour.cells.length; k++) {
        const t = texel(pour.cells[k]);
        when[t] = pour.at[k];
        peak[t] = p.glow;
      }
      // The soil it filled, in patches (8 neighbours): each flashes when its last cell has come.
      const soil = new Uint8Array(w * h);
      const at = new Float32Array(w * h);
      for (let k = 0; k < pour.cells.length; k++) {
        if (!pour.soil[k]) continue;
        const t = texel(pour.cells[k]);
        soil[t] = 1;
        at[t] = pour.at[k];
      }
      patches = [];
      const stack: number[] = [];
      for (let t0 = 0; t0 < w * h; t0++) {
        if (!soil[t0] || patchOf[t0] >= 0) continue;
        const id = patches.length;
        const members: number[] = [];
        patchOf[t0] = id;
        stack.push(t0);
        while (stack.length) {
          const t = stack.pop()!;
          members.push(t);
          const tc = t % w;
          const tr = (t - tc) / w;
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              const cc = tc + dc;
              const rr = tr + dr;
              if (cc < 0 || rr < 0 || cc >= w || rr >= h) continue;
              const j = rr * w + cc;
              if (soil[j] && patchOf[j] < 0) {
                patchOf[j] = id;
                stack.push(j);
              }
            }
          }
        }
        let last = 0;
        let sx = 0;
        let sz = 0;
        const edge: Point[] = [];
        for (const t of members) {
          last = Math.max(last, at[t]);
          const tc = t % w;
          const tr = (t - tc) / w;
          const x = x0 + (c0 + tc + 0.5) * cell;
          const z = z0 + (r0 + tr + 0.5) * cell;
          sx += x;
          sz += z;
          const inside = tc > 0 && tr > 0 && tc < w - 1 && tr < h - 1 && soil[t - 1] && soil[t + 1] && soil[t - w] && soil[t + w];
          if (!inside) edge.push([x, z]);
        }
        // a few dozen points of its edge are enough to throw snippets from
        const every = Math.max(1, Math.floor(edge.length / 48));
        patches.push({
          at: last,
          outline: edge.filter((_, k) => k % every === 0),
          x: sx / members.length,
          z: sz / members.length,
          area: members.length * cell * cell,
        });
      }
      for (let t = 0; t < w * h; t++) if (patchOf[t] >= 0 && patches[patchOf[t]].area < p.fillMin) patchOf[t] = -1;
      end = pour.end + p.rise + p.fade + p.fillTime;
      shown = -1;
      grid.set(x0 + c0 * cell, z0 + r0 * cell, 1 / (w * cell), 1 / (h * cell));
      texture.dispose();
      texture.image = { data: bytes, width: w, height: h };
      texture.needsUpdate = true;
      active = true;
    },
    frame(elapsed, pieceLit) {
      if (!active || !params) return [];
      const p = params;
      for (let t = 0; t < bytes.length; t++) {
        let k = under[t] ? pieceLit : 0;
        if (when[t] >= 0) k = Math.max(k, peak[t] * pulse(elapsed - when[t], p.rise, p.fade));
        const id = patchOf[t];
        if (id >= 0) k = Math.max(k, p.fill * pulse(elapsed - patches[id].at, 0.25 * p.fillTime, 0.75 * p.fillTime));
        bytes[t] = Math.round(255 * maskValue(k));
      }
      texture.needsUpdate = true;
      const out = patches.filter((q) => q.area >= p.fillMin && q.at > shown && q.at <= elapsed);
      shown = Math.max(shown, elapsed);
      if (elapsed >= end) active = false;
      return out;
    },
    stop() {
      active = false;
    },
  };
  return look;
}
