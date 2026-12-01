import {
  BufferGeometry,
  Color,
  DataTexture,
  DataUtils,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  LinearFilter,
  Mesh,
  RedFormat,
  RGFormat,
  ShaderMaterial,
  Vector2,
  Vector4,
} from 'three';
import type { Ctx } from '../main';
import type { Ground } from '../world/ground';
import { LEVEL_UNIT } from '../world/levels';
import type { Levels, Piece } from '../world/levels';
import { pieceEdgeFragment, pieceEdgeVertex, pieceFragment, pieceVertex } from './glsl/piece';

/** The blurred copy of a piece that its shadow is drawn from: cells per texel, and empty texels kept around it. */
const SOFT_STEP = 2;
const SOFT_PAD = 5;

export interface PieceView {
  /** Moves, turns and swells the sheet: position = where its middle is, scale.x / .z = its size on the ground. */
  readonly pivot: Group;
  /** r = the piece's cover: for the flash on the ground after a paste. */
  readonly map: DataTexture;
  /** The piece blurred, for its shadow on the ground. */
  readonly soft: DataTexture;
  /** The rectangle `map` covers where the piece was cut: corner x, z and size, metres. */
  readonly rect: Vector4;
  /** The same for `soft`. */
  readonly softRect: Vector4;
  /** Show this piece, picturing what lay on the ground where it was cut. */
  show(piece: Piece, levels: Levels): void;
  /** The piece now lies (dcol, drow) cells from where it was cut: picture what the ground holds there. */
  relook(piece: Piece, levels: Levels, dcol: number, drow: number): void;
  hide(): void;
  setAlpha(alpha: number): void;
  /** Light the sheet up towards its glow colour, 0..1. */
  setGlow(amount: number): void;
  /**
   * Show its edge (the rim and the soil under the grass, see tune cut.edge*), 0..1; 0 hides it.
   * `scale`: how much bigger than itself the piece is shown (the edge keeps its own size).
   */
  setEdge(amount: number, scale?: number): void;
  /** The colour under the grass inside the outline (where the grass dressed on the piece thins out). */
  setInner(color: string): void;
}

/** Copies of the outline stacked down through the soil under a piece in hand. */
const EDGE_LAYERS = 16;

/**
 * The piece of grass in hand: one flat sheet with the piece's outline, drawn with the same
 * shader code as the ground so that it shows exactly what the ground showed. It is drawn over
 * everything (no depth test): a sheet held up in front of the picture.
 */
export function buildPieceView(ctx: Ctx, ground: Ground): PieceView {
  const { scene, tune } = ctx;
  const map = new DataTexture(new Uint16Array(2), 1, 1, RGFormat, HalfFloatType);
  const soft = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  for (const t of [map, soft]) {
    t.minFilter = LinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
  }
  const rect = new Vector4();
  const softRect = new Vector4(0, 0, 1, 1);
  const uniforms = {
    ...ground.turf,
    uSeedShift: ground.seedShift,
    uPieceMap: { value: map },
    uPieceGrid: { value: new Vector4(0, 0, 1, 1) },
    uPieceRect: { value: rect },
    uPieceMiddle: { value: new Vector2() },
    uPatternShift: { value: new Vector2() },
    uPieceAlpha: { value: 1 },
    uPieceGlow: { value: new Vector4(1, 1, 1, 0) },
  };
  const material = new ShaderMaterial({
    vertexShader: pieceVertex,
    fragmentShader: pieceFragment,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'grass piece';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 20;
  // The rim and the soil under it: drawn before the piece (and before any grass dressed on it).
  const edgeUniforms = {
    uPieceMap: uniforms.uPieceMap,
    uPieceGrid: uniforms.uPieceGrid,
    uPieceRect: uniforms.uPieceRect,
    uPieceMiddle: uniforms.uPieceMiddle,
    uEdgeSize: { value: new Vector4() },
    uEdgeTop: { value: new Color() },
    uEdgeSide: { value: new Color() },
    uEdgeInner: { value: new Color() },
    uEdgeAlpha: { value: 0 },
  };
  const edgeGeometry = new BufferGeometry();
  {
    const pos: number[] = [];
    const depth: number[] = [];
    const index: number[] = [];
    // deepest first: with no depth test the copies are drawn in this order, the top one last
    for (let i = 0; i < EDGE_LAYERS; i++) {
      const d = 1 - i / (EDGE_LAYERS - 1);
      const k = pos.length / 3;
      pos.push(0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1);
      depth.push(d, d, d, d);
      index.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
    edgeGeometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
    edgeGeometry.setAttribute('aDepth', new Float32BufferAttribute(depth, 1));
    edgeGeometry.setIndex(index);
  }
  const edge = new Mesh(
    edgeGeometry,
    new ShaderMaterial({
      vertexShader: pieceEdgeVertex,
      fragmentShader: pieceEdgeFragment,
      uniforms: edgeUniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  edge.name = 'grass piece edge';
  edge.frustumCulled = false;
  edge.renderOrder = 19.5;
  edge.visible = false;
  const pivot = new Group();
  pivot.add(edge, mesh);
  pivot.visible = false;
  scene.add(pivot);

  const glow = new Color();
  let edgeScale = 1;
  const edgeSize = (): void => {
    const k = 1 / edgeScale;
    edgeUniforms.uEdgeSize.value.set(tune.get('cut.edgeRim') * k, tune.get('cut.edgeDepth') * k, tune.get('cut.edgeFray') * k, tune.get('cut.edgeSoft') * k);
  };
  const applyTune = (): void => {
    glow.set(tune.get('cut.glowColor'));
    const u = uniforms.uPieceGlow.value;
    u.set(glow.r, glow.g, glow.b, u.w);
    edgeSize();
    edgeUniforms.uEdgeTop.value.set(tune.get('cut.edgeColor'));
    edgeUniforms.uEdgeSide.value.set(tune.get('cut.edgeSoil'));
  };
  applyTune();
  tune.onChange(applyTune);

  let half = new Uint16Array(2);

  /** Fill the g channel: the layers under each cell, never more than the highest sheet the piece itself holds. */
  const picture = (piece: Piece, value: (i: number) => number): void => {
    let top = LEVEL_UNIT;
    for (let i = 0; i < piece.data.length; i++) if (piece.data[i] >= LEVEL_UNIT / 2) top = Math.max(top, value(i));
    for (let i = 0; i < piece.data.length; i++) {
      half[2 * i] = DataUtils.toHalfFloat(piece.data[i] / LEVEL_UNIT);
      half[2 * i + 1] = DataUtils.toHalfFloat(Math.min(value(i), top) / LEVEL_UNIT);
    }
    map.needsUpdate = true;
  };

  /** The cover at a coarser step, padded and smoothed four times: a soft blob for the shadow. */
  const blur = (piece: Piece, cell: number, x0: number, z0: number): void => {
    const w = Math.ceil(piece.cols / SOFT_STEP) + 2 * SOFT_PAD;
    const h = Math.ceil(piece.rows / SOFT_STEP) + 2 * SOFT_PAD;
    const a = new Float32Array(w * h);
    const b = new Float32Array(w * h);
    for (let r = 0; r < piece.rows; r++) {
      for (let c = 0; c < piece.cols; c++) {
        a[(Math.floor(r / SOFT_STEP) + SOFT_PAD) * w + Math.floor(c / SOFT_STEP) + SOFT_PAD] +=
          piece.data[r * piece.cols + c] / (LEVEL_UNIT * SOFT_STEP * SOFT_STEP);
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const i = r * w + c;
          b[i] = 0.25 * a[r * w + Math.max(0, c - 1)] + 0.5 * a[i] + 0.25 * a[r * w + Math.min(w - 1, c + 1)];
        }
      }
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const i = r * w + c;
          a[i] = 0.25 * b[Math.max(0, r - 1) * w + c] + 0.5 * b[i] + 0.25 * b[Math.min(h - 1, r + 1) * w + c];
        }
      }
    }
    const bytes = new Uint8Array(w * h);
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(255 * Math.min(1, a[i]));
    soft.dispose();
    soft.image = { data: bytes, width: w, height: h };
    soft.needsUpdate = true;
    const step = cell * SOFT_STEP;
    softRect.set(x0 + piece.col * cell - SOFT_PAD * step, z0 + piece.row * cell - SOFT_PAD * step, w * step, h * step);
  };

  return {
    pivot,
    map,
    soft,
    rect,
    softRect,
    show(piece, levels) {
      const { cell, x0, z0 } = levels;
      half = new Uint16Array(2 * piece.cols * piece.rows);
      map.dispose();
      map.image = { data: half, width: piece.cols, height: piece.rows };
      picture(piece, (i) => piece.before[i]);
      blur(piece, cell, x0, z0);
      rect.set(x0 + piece.col * cell, z0 + piece.row * cell, piece.cols * cell, piece.rows * cell);
      uniforms.uPieceGrid.value.set(rect.x, rect.y, 1 / rect.z, 1 / rect.w);
      uniforms.uPieceMiddle.value.set(piece.x, piece.z);
      uniforms.uPatternShift.value.set(0, 0);
      uniforms.uPieceAlpha.value = 1;
      uniforms.uPieceGlow.value.w = 0;
      pivot.visible = true;
    },
    setInner(color) {
      edgeUniforms.uEdgeInner.value.set(color);
    },
    setEdge(amount, scale = 1) {
      if (scale !== edgeScale) {
        edgeScale = Math.max(scale, 1e-3);
        edgeSize();
      }
      edgeUniforms.uEdgeAlpha.value = amount;
      edge.visible = amount > 0;
    },
    relook(piece, levels, dcol, drow) {
      picture(piece, (i) => {
        const c = piece.col + dcol + (i % piece.cols);
        const r = piece.row + drow + Math.floor(i / piece.cols);
        return levels.valueAt(c, r) * LEVEL_UNIT;
      });
      uniforms.uPatternShift.value.set(dcol * levels.cell, drow * levels.cell);
    },
    hide() {
      pivot.visible = false;
    },
    setAlpha(alpha) {
      uniforms.uPieceAlpha.value = alpha;
    },
    setGlow(amount) {
      uniforms.uPieceGlow.value.w = amount;
    },
  };
}
