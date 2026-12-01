// Paving laid over the ground, tile by tile (tune `mood`, the tile* values; a trial). The tiles
// are paper too: each cut by hand, a little askew and not quite to size, its own tone. Where one
// lies there is no grass and no flower: every shader that asks what grows at a spot
// (glsl/turf.ts levelsPars) is told "soil" there, and the ground paints the tile over it
// (glsl/ground.ts). The rules know nothing of it: sheep walk and graze as before.
//
// tileLaid() is the same order of laying as the shader's grTileAt, in plain numbers.
import { Color, Vector3, Vector4 } from 'three';
import type { Tune } from '../config/tune';
import { readMapShape } from './params';

export interface TileField {
  /** How much is laid, 0..1. */
  laid: number;
  length: number;
  depth: number;
  /** How long the front is where tiles are going down, and how far out of turn one may go (shares of the way). */
  front: number;
  uneven: number;
  /** Where the laying starts, and the furthest it has to go (m). */
  fromX: number;
  fromZ: number;
  reach: number;
  /** Rectangles paved on their own (`Tiles.pads`); none by default. */
  pads?: readonly TilePad[];
}

/**
 * A rectangle paved whole, its edges straight: middle and half size (m), how far it is laid
 * (0..1), and the way it is laid: (sweepX, sweepZ) a unit vector the front sweeps across it, or
 * 0, 0 (it grows from its middle out; the default).
 */
export interface TilePad {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  laid: number;
  sweepX?: number;
  sweepZ?: number;
  /**
   * false: it lays no tiles of its own (what is under it stays as it is, grass or paving); it only
   * marks the ground a thing stands on, for the dirt on paving round it (glsl/grime.ts). Default true.
   */
  paves?: boolean;
}

/** As many pads as the shaders take (GR_PADS in glsl/turf.ts). */
export const TILE_PADS = 12;

/** How far inside the paved part of a pad a spot is, metres (< 0 outside): the shader's grPadIn for one pad. */
export function padInside(p: TilePad, x: number, z: number): number {
  if (!(p.laid > 0) || !(p.halfX > 0) || !(p.halfZ > 0)) return -1000;
  const dx = x - p.x;
  const dz = z - p.z;
  const sx = p.sweepX ?? 0;
  const sz = p.sweepZ ?? 0;
  if (sx * sx + sz * sz > 0) {
    const reach = Math.abs(sx) * p.halfX + Math.abs(sz) * p.halfZ;
    const front = -reach + 2 * reach * p.laid;
    return Math.min(p.halfX - Math.abs(dx), p.halfZ - Math.abs(dz), front - (dx * sx + dz * sz));
  }
  return Math.min(p.halfX * p.laid - Math.abs(dx), p.halfZ * p.laid - Math.abs(dz));
}

export function readTileField(tune: Tune): TileField {
  const shape = readMapShape(tune);
  const fromX = (tune.get('mood.tileFromX') * shape.width) / 2;
  const fromZ = (tune.get('mood.tileFromZ') * shape.depth) / 2;
  // the furthest corner of the map from there
  const reach = Math.hypot(Math.abs(fromX) + shape.width / 2, Math.abs(fromZ) + shape.depth / 2);
  return {
    laid: tune.get('mood.tiles') / 100,
    length: tune.get('mood.tileLength'),
    depth: tune.get('mood.tileDepth'),
    front: tune.get('mood.tileFront'),
    uneven: tune.get('mood.tileUneven'),
    fromX,
    fromZ,
    reach,
  };
}

const fract = (v: number): number => v - Math.floor(v);

/** The shader's grTileHash. */
export function tileHash(col: number, row: number): number {
  let x = fract(col * 0.1031);
  let y = fract(row * 0.1031);
  let z = fract(col * 0.1031);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d;
  y += d;
  z += d;
  return fract((x + y) * z);
}

/** How far the tile at a spot on the ground is down: 0 = not yet, 1 = laid (the shader's grTileAt). */
export function tileLaid(x: number, z: number, f: TileField): number {
  if ((f.pads ?? []).slice(0, TILE_PADS).some((p) => p.paves !== false && padInside(p, x, z) >= 0)) return 1;
  if (f.laid <= 0) return 0;
  const row = Math.floor(z / f.depth);
  const shift = 0.5 * (((row % 2) + 2) % 2);
  const col = Math.floor(x / f.length + shift);
  const midX = (col + 0.5 - shift) * f.length;
  const midZ = (row + 0.5) * f.depth;
  const turn = (Math.hypot(midX - f.fromX, midZ - f.fromZ) / f.reach) * (1 - f.uneven) + tileHash(col, row) * f.uneven;
  return Math.min(1, Math.max(0, (f.laid * (1 + f.front) - turn) / f.front));
}

export interface Tiles {
  /** For every shader that reads the grass (names as in glsl/turf.ts levelsPars). */
  readonly field: {
    uTiles: { value: Vector4 };
    uTileFrom: { value: Vector4 };
    uTilePad: { value: Vector4[] };
    uTilePadHow: { value: Vector4[] };
    uTilePadsOn: { value: number };
    uTilePadsAll: { value: number };
  };
  /** For the ground, which paints them (names as in glsl/ground.ts). */
  readonly look: {
    uTileColor: { value: Color };
    uTileJoint: { value: Vector4 };
    uTileCut: { value: Vector4 };
    uTileTone: { value: Vector4 };
    uTileEdge: { value: Vector3 };
  };
  /** Read the tune values again. */
  apply(): void;
  /**
   * Pave these rectangles on their own (at most TILE_PADS; the rest are left out). [] = none.
   * `whole`: they cover all the ground, every one fully laid (the shaders then skip them).
   */
  pads(list: readonly TilePad[], whole?: boolean): void;
}

const made = new WeakMap<object, Tiles>();

/** The paving of this tune store: the same uniforms for everyone who draws with them. */
export function tilesOf(tune: Tune): Tiles {
  const have = made.get(tune);
  if (have) return have;
  const field = {
    uTiles: { value: new Vector4() },
    uTileFrom: { value: new Vector4() },
    uTilePad: { value: Array.from({ length: TILE_PADS }, () => new Vector4()) },
    uTilePadHow: { value: Array.from({ length: TILE_PADS }, () => new Vector4()) },
    uTilePadsOn: { value: 0 },
    uTilePadsAll: { value: 0 },
  };
  const look = {
    uTileColor: { value: new Color() },
    uTileJoint: { value: new Vector4() },
    uTileCut: { value: new Vector4() },
    uTileTone: { value: new Vector4() },
    uTileEdge: { value: new Vector3() },
  };
  const joint = new Color();
  const tiles: Tiles = {
    field,
    look,
    apply() {
      const f = readTileField(tune);
      field.uTiles.value.set(f.laid, f.length, f.depth, f.front);
      field.uTileFrom.value.set(f.fromX, f.fromZ, 1 / f.reach, f.uneven);
      look.uTileColor.value.set(tune.get('mood.tileColor'));
      joint.set(tune.get('mood.tileJointColor'));
      look.uTileJoint.value.set(joint.r, joint.g, joint.b, tune.get('mood.tileJoint'));
      look.uTileCut.value.set(tune.get('mood.tileAskew'), tune.get('mood.tileGap'), 1 / tune.get('mood.tileWanderSize'), tune.get('mood.tileWander'));
      look.uTileTone.value.set(tune.get('mood.tileTone'), tune.get('mood.tileStroke'), tune.get('mood.tileRim'), tune.get('mood.tileShadow'));
      look.uTileEdge.value.set(tune.get('mood.tileRimWidth'), tune.get('mood.tileShadowX'), tune.get('mood.tileShadowZ'));
    },
    pads(list, whole = false) {
      let on = 0;
      for (let i = 0; i < TILE_PADS; i++) {
        const p = list[i];
        if (p) {
          const laid = Math.max(0, Math.min(1, p.laid));
          const sx = p.sweepX ?? 0;
          const sz = p.sweepZ ?? 0;
          const l = Math.hypot(sx, sz);
          field.uTilePad.value[i].set(p.x, p.z, p.halfX, p.halfZ);
          field.uTilePadHow.value[i].set(laid, l > 0 ? sx / l : 0, l > 0 ? sz / l : 0, p.paves === false ? 1 : 0);
          on = Math.max(on, laid);
        } else {
          field.uTilePad.value[i].set(0, 0, 0, 0);
          field.uTilePadHow.value[i].set(0, 0, 0, 0);
        }
      }
      field.uTilePadsOn.value = on;
      field.uTilePadsAll.value = whole && on > 0 ? 1 : 0;
    },
  };
  tiles.apply();
  tune.onChange((path) => {
    if (path.startsWith('mood.tile') || path.startsWith('world.')) tiles.apply();
  });
  made.set(tune, tiles);
  return tiles;
}
