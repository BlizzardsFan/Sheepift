// Grass grown out of layers (grass.kind 'shell'): see ./glsl.ts for how a blade is drawn and
// ./shape.ts for the numbers. This file keeps the textures the blades read in step with the
// level grid (a cut or a paste changes the textures only, never the geometry), builds the two
// meshes (the ground's and the one on the piece in hand) and the flowers, and fills in the
// uniforms from tune (group grassShell).
import {
  Color,
  DataTexture,
  DataUtils,
  DoubleSide,
  Float32BufferAttribute,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  NearestFilter,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { Object3D, Texture } from 'three';
import type { Tune } from '../../config/tune';
import type { Ctx } from '../../main';
import type { Ground } from '../../world/ground';
import { uploadRects } from '../../world/grass';
import { LEVEL_CELL } from '../../world/levels';
import type { Levels, Rect } from '../../world/levels';
import { sunDirection } from '../../world/lights';
import { buildShellFlowers } from './flowers';
import {
  groundShellFinish,
  groundShellPars,
  groundShellVertex,
  pieceShellFinish,
  pieceShellPars,
  pieceShellVertex,
  shellFragment,
} from './glsl';
import { grassHeight, layerHeights, softenLevels, tileGrid, tileHeights, tileHeightsIn, tilingNoise } from './shape';
import type { GrowthCurve } from './shape';

/** Seconds between redrawing the field for grass that grew by itself. */
const GROWN_EVERY = 2;

/** The field texture holds layers / FIELD_RANGE in 8 bits; level 4 and up look alike anyway. */
export const FIELD_RANGE = 5;
/** Tallest clumps over the plain height of a level: what the tiles and the piece leave room for. */
const headroom = (tune: Tune): number => (1 + tune.get('grassShell.mound')) * 1.02;
/** The name of the piece in hand's mesh (src/cut/piece.ts): the grass on it is hung on its parent. */
const PIECE_NAME = 'grass piece';

export function readCurve(tune: Tune): GrowthCurve {
  return {
    heights: [tune.get('grassShell.height1'), tune.get('grassShell.height2'), tune.get('grassShell.height3'), tune.get('grassShell.height4')],
    densities: [tune.get('grassShell.density1'), tune.get('grassShell.density2'), tune.get('grassShell.density3'), tune.get('grassShell.density4')],
    edgeHeight: tune.get('grassShell.edgeHeight'),
    edgeDensity: tune.get('grassShell.edgeDensity'),
    edgeFrom: tune.get('grassShell.edgeFrom'),
    edgeTo: tune.get('grassShell.edgeTo'),
  };
}

/**
 * The level grid as a field texture (RGBA, 8 bits each): r = layers, g = layers softened over
 * `blurCells`, b = softened over `wideCells` (or the same as g), all / FIELD_RANGE. Returns
 * the first two in layers too.
 */
export function fieldFromLevels(
  values: (i: number) => number,
  cols: number,
  rows: number,
  blurCells: number,
  wideCells?: number,
): { sharp: Float32Array; soft: Float32Array; bytes: Uint8Array } {
  const sharp = new Float32Array(cols * rows);
  for (let i = 0; i < sharp.length; i++) sharp[i] = Math.min(FIELD_RANGE, values(i));
  const soft = softenLevels(sharp, cols, rows, blurCells);
  const wide = wideCells === undefined ? soft : softenLevels(sharp, cols, rows, wideCells);
  const byte = (v: number): number => Math.round((255 * Math.min(FIELD_RANGE, Math.max(0, v))) / FIELD_RANGE);
  const bytes = new Uint8Array(4 * sharp.length);
  for (let i = 0; i < sharp.length; i++) {
    bytes[4 * i] = byte(sharp[i]);
    bytes[4 * i + 1] = byte(soft[i]);
    bytes[4 * i + 2] = byte(wide[i]);
    bytes[4 * i + 3] = 255;
  }
  return { sharp, soft, bytes };
}

function fieldTexture(): DataTexture {
  const t = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

function setImage(t: DataTexture, data: Uint8Array | Float32Array, width: number, height: number): void {
  if (t.image.width !== width || t.image.height !== height) t.dispose();
  t.image = { data, width, height };
  t.needsUpdate = true;
}

/**
 * The layers as two instanced attributes: height of each (m) and the gap to the one under it.
 * `topFirst`: drawn from the top down, so that with the depth test on, what a higher layer
 * already covers is thrown away before its shader runs (the grass on the ground). Without depth
 * test (the piece in hand) they must go bottom up.
 */
function setLayers(geometry: InstancedBufferGeometry, heights: Float32Array, topFirst = false): void {
  const n = heights.length;
  const at = new Float32Array(n);
  const gaps = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = topFirst ? n - 1 - i : i;
    at[i] = heights[k];
    gaps[i] = k > 0 ? heights[k] - heights[k - 1] : 0;
  }
  geometry.setAttribute('aLayer', new InstancedBufferAttribute(at, 1));
  geometry.setAttribute('aGap', new InstancedBufferAttribute(gaps, 1));
  geometry.instanceCount = heights.length;
}

/** Texels across the noise texture, and lattice cells across it (it repeats after that many mound sizes). */
const NOISE_SIZE = 256;
export const NOISE_CELLS = 32;

/**
 * The tiling noise the shaders read instead of working noise out per pixel and layer:
 * r = the mounds of the pile, g = the clumps an edge breaks into, b / a = the slope of r along
 * x / z over a quarter of a lattice cell, around 0.5.
 */
export function noiseBytes(): Uint8Array {
  const n = NOISE_SIZE;
  const mound = tilingNoise(n, NOISE_CELLS, 0.35, 7);
  const clumps = tilingNoise(n, NOISE_CELLS, 0.4, 19);
  const out = new Uint8Array(4 * n * n);
  const byte = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v)));
  // texels per lattice cell; the slope is taken over a quarter of a cell either side
  const per = n / NOISE_CELLS;
  const reach = Math.max(1, Math.round(per * 0.12));
  const at = (i: number, j: number): number => mound[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      out[4 * k] = byte(mound[k]);
      out[4 * k + 1] = byte(clumps[k]);
      out[4 * k + 2] = byte(0.5 + (at(i + reach, j) - at(i - reach, j)));
      out[4 * k + 3] = byte(0.5 + (at(i, j + reach) - at(i, j - reach)));
    }
  }
  return out;
}

function noiseTexture(): DataTexture {
  const t = new DataTexture(noiseBytes(), NOISE_SIZE, NOISE_SIZE, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** The uniforms every shell shares (names as in glsl.ts shellPars), filled from tune by apply(). */
function shellUniforms(tune: Tune) {
  const u = {
    uShNoise: { value: noiseTexture() as Texture },
    uShNoiseCells: { value: NOISE_CELLS },
    uShH: { value: new Vector4() },
    uShD: { value: new Vector4() },
    uShEdge: { value: new Vector4() },
    uShCell: { value: new Vector4(0.06, 0.6, 0.8, 1) },
    uShVar: { value: new Vector4() },
    uShShape: { value: new Vector4() },
    uShLean: { value: new Vector4() },
    uShWind: { value: new Vector4() },
    uShTurn: { value: new Vector2() },
    uShBase: { value: new Vector4() },
    uShPatch: { value: new Vector4() },
    uShSoil: { value: new Color() },
    uShSlice: { value: 0 },
    uShStep: { value: 0 },
    uShColor: { value: [new Color(), new Color(), new Color(), new Color()] },
    uShSunTint: { value: new Color() },
    uShShadeTint: { value: new Color() },
    uShTone: { value: new Vector4() },
    uShTip: { value: new Vector4() },
    uShRamp: { value: new Vector4() },
    uShWrap: { value: new Vector2() },
    uShSun: { value: new Vector3() },
    uShBaseTone: { value: new Color() },
    uShRootTint: { value: new Color() },
    uShSelf: { value: new Vector4() },
    uShLift: { value: 0 },
  };
  const c = new Color();
  const rad = Math.PI / 180;
  const apply = (): void => {
    const curve = readCurve(tune);
    u.uShH.value.set(...curve.heights);
    u.uShD.value.set(...curve.densities);
    u.uShEdge.value.set(curve.edgeHeight, curve.edgeDensity, curve.edgeFrom, curve.edgeTo);
    u.uShCell.value.set(u.uShCell.value.x, tune.get('grassShell.radius'), tune.get('grassShell.jitter'), tune.get('grassShell.taper'));
    u.uShShape.value.set(0, tune.get('grassShell.moundLight'), 0, 0);
    u.uShVar.value.set(
      tune.get('grassShell.heightJitter'),
      tune.get('grassShell.mound'),
      1 / tune.get('grassShell.moundSize'),
      0,
    );
    // On the ground, 0 degrees = to the right on screen (+x), 90 = towards the camera (+z).
    const a = tune.get('grassShell.leanAngle') * rad;
    const windDir = new Vector2(Math.cos(a), Math.sin(a));
    const lean = tune.get('grassShell.lean');
    u.uShLean.value.set(windDir.x * lean, windDir.y * lean, 0, curve.heights[3]);
    const wind = tune.get('grassShell.wind');
    u.uShWind.value.set(windDir.x * wind, windDir.y * wind, u.uShWind.value.z, 1 / tune.get('grassShell.windWave'));
    const turn = tune.get('grassShell.turn') * rad;
    u.uShTurn.value.set(Math.cos(turn), Math.sin(turn));
    u.uShBase.value.set(tune.get('grassShell.baseAt'), 0, 0, 0);
    u.uShPatch.value.set(1 / tune.get('grassShell.patchSize'), tune.get('grassShell.patchSoft'), tune.get('grassShell.edgeWideMix'), tune.get('grassShell.edgeSoil'));
    u.uShSoil.value.set(tune.get('soil.color'));
    // A layer gap dy shows on screen as dy * cos(pitch); the ground towards the camera as
    // dz * sin(pitch). So reaching dy * cot(pitch) towards the camera closes the gap.
    const pitch = tune.get('camera.pitch') * rad;
    u.uShSlice.value = tune.get('grassShell.slice') / Math.tan(pitch);
    u.uShStep.value = tune.get('grassShell.stepSoft');
    (['grassShell.color1', 'grassShell.color2', 'grassShell.color3', 'grassShell.color4'] as const).forEach((key, i) =>
      u.uShColor.value[i].set(tune.get(key)),
    );
    u.uShSunTint.value.set(tune.get('grassShell.sunTint'));
    u.uShShadeTint.value.set(tune.get('grassShell.shadeTint'));
    u.uShTone.value.set(tune.get('grassShell.sunMix'), 0, tune.get('grassShell.rootReach'), tune.get('grassShell.colourJitter'));
    u.uShRootTint.value.set(tune.get('grassShell.root'));
    u.uShSelf.value.set(tune.get('grassShell.selfShadow'), tune.get('grassShell.selfStep'), 2.5 * tune.get('grassShell.selfStep'), tune.get('grassShell.selfSoft'));
    c.set(tune.get('grassShell.tipColor'));
    u.uShTip.value.set(c.r, c.g, c.b, tune.get('grassShell.tip'));
    u.uShRamp.value.set(tune.get('toon.cut1'), tune.get('toon.cut2'), tune.get('toon.soft'), tune.get('toon.shadowLight'));
    u.uShWrap.value.set(tune.get('toon.wrapScale'), tune.get('toon.wrapBias'));
    const sun = sunDirection(tune.get('light.azimuth'), tune.get('light.elevation'));
    u.uShSun.value.set(sun[0], sun[1], sun[2]).normalize();
    u.uShBaseTone.value.set(tune.get('grassShell.baseTone'));
    u.uShLift.value = tune.get('grassShell.lift');
  };
  apply();
  /** The wind's phase moves on with the game clock. */
  const tick = (now: number): void => {
    u.uShWind.value.z = now * tune.get('grassShell.windSpeed') * 2 * Math.PI;
  };
  /** A strand cell is strandPx pixels of the drawing buffer wide, measured across the middle of the picture. */
  const fit = (pixelsPerMetre: number): void => {
    u.uShCell.value.x = tune.get('grassShell.strandPx') / Math.max(pixelsPerMetre, 1e-3);
  };
  return { uniforms: u, apply, tick, fit };
}

/** Tiles over the level grid, each its own quad (corners not shared) that knows where it is in the tile texture. */
function tileGeometry(levels: Levels, step: number): { geometry: InstancedBufferGeometry; cols: number; rows: number } {
  const tiles = tileGrid(levels.cols, levels.rows, step);
  const size = tiles.step * levels.cell;
  const n = tiles.cols * tiles.rows;
  const pos = new Float32Array(n * 4 * 3);
  const at = new Float32Array(n * 4 * 2);
  const index: number[] = [];
  for (let s = 0; s < tiles.rows; s++) {
    for (let t = 0; t < tiles.cols; t++) {
      const k = s * tiles.cols + t;
      const x0 = levels.x0 + t * size;
      const z0 = levels.z0 + s * size;
      const corners = [x0, z0, x0 + size, z0, x0 + size, z0 + size, x0, z0 + size];
      for (let v = 0; v < 4; v++) {
        pos.set([corners[2 * v], 0, corners[2 * v + 1]], (4 * k + v) * 3);
        at.set([(t + 0.5) / tiles.cols, (s + 0.5) / tiles.rows], (4 * k + v) * 2);
      }
      const b = 4 * k;
      index.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aTile', new Float32BufferAttribute(at, 2));
  geometry.setIndex(index);
  return { geometry, cols: tiles.cols, rows: tiles.rows };
}

export function installShellGrass(ctx: Ctx, ground: Ground): void {
  const { scene, tune, time } = ctx;
  ground.paintGrass.value = 0;
  const shared = shellUniforms(tune);
  let layers: Float32Array = new Float32Array(1);
  const readLayers = (): void => {
    const top = Math.max(...readCurve(tune).heights) * headroom(tune) + tune.get('grassShell.lean') * 0.1;
    layers = layerHeights(tune.get('grassShell.layers'), top, tune.get('grassShell.layerPower'));
  };
  readLayers();

  // --- the grass on the ground
  const field = fieldTexture();
  const tileTex = new DataTexture(new Float32Array(1), 1, 1, RedFormat, FloatType);
  tileTex.minFilter = NearestFilter;
  tileTex.magFilter = NearestFilter;
  tileTex.generateMipmaps = false;
  tileTex.needsUpdate = true;
  const groundUniforms = {
    ...shared.uniforms,
    ...ground.shade,
    uHeldSoft: ground.overlay.uHeldSoft,
    uHeldAt: ground.overlay.uHeldAt,
    uHeldShade: ground.overlay.uHeldShade,
    uLoopMask: ground.overlay.uLoopMask,
    uLoopGrid: ground.overlay.uLoopGrid,
    uLoopTint: ground.overlay.uLoopTint,
    uFlashMask: ground.overlay.uFlashMask,
    uFlashGrid: ground.overlay.uFlashGrid,
    uFlash: ground.overlay.uFlash,
    uShField: { value: field as Texture },
    uShFieldGrid: ground.grass.uniforms.uLevelGrid,
    uShShift: { value: new Vector2() },
    uShTiles: { value: tileTex as Texture },
    uShHeldTint: { value: new Vector4() },
  };
  const heldTint = new Color();
  const applyHeld = (): void => {
    heldTint.set(tune.get('grassShell.heldShadowColor'));
    groundUniforms.uShHeldTint.value.set(heldTint.r, heldTint.g, heldTint.b, tune.get('grassShell.heldShadow'));
  };
  applyHeld();
  const groundMaterial = new ShaderMaterial({
    vertexShader: groundShellVertex,
    fragmentShader: shellFragment(groundShellPars, groundShellFinish),
    uniforms: groundUniforms,
    side: DoubleSide,
  });
  let tiles = tileGeometry(ground.grass.levels, 1);
  const mesh = new Mesh(tiles.geometry, groundMaterial);
  mesh.name = 'grass shells';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // For measuring from the console: the level grid, and the switch back to the painted grass.
  mesh.userData = { grass: ground.grass, paintGrass: ground.paintGrass };
  scene.add(mesh);

  const flowers = buildShellFlowers(ctx, ground, { ...shared.uniforms, uShHeldTint: groundUniforms.uShHeldTint }, groundUniforms.uShField, groundUniforms.uShFieldGrid);

  let seen = -1;
  let seenEdit = -1;
  let grownAt = -Infinity;
  let tileStep = 0;
  /** The field as last worked out over the whole grid, kept to be patched where the grades change. */
  let whole: { sharp: Float32Array; soft: Float32Array; bytes: Uint8Array } | null = null;
  let heights: Float32Array = new Float32Array(1);
  /** The same bytes as the field texture, never drawn: what the partial uploads are sent from. */
  const fieldSource = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  const blurs = (levels: Levels) => ({
    blur: tune.get('grassShell.edgeBlur') / levels.cell / 2,
    wide: tune.get('grassShell.edgeWide') / levels.cell / 2,
  });
  const tileMargin = (levels: Levels, curve: GrowthCurve): number => {
    // The pile leans at most lean plus wind times the tallest height (and a strand is a few cm wide).
    const reach = (tune.get('grassShell.lean') + tune.get('grassShell.wind')) * curve.heights[3] + 0.1;
    return Math.ceil(reach / levels.cell) + 2;
  };
  const seenNow = (levels: Levels): void => {
    seen = levels.gradeRevision;
    seenEdit = levels.editRevision;
    grownAt = ctx.time.now;
  };
  /** The level grid changed (or the map): refresh the field and the tiles, all of them. */
  const refresh = (): void => {
    const levels = ground.grass.levels;
    const step = Math.max(1, Math.round(tune.get('grassShell.tile') / levels.cell));
    if (step !== tileStep || tiles.cols * step < levels.cols || tiles.rows * step < levels.rows) {
      tileStep = step;
      tiles.geometry.dispose();
      tiles = tileGeometry(levels, step);
      setLayers(tiles.geometry, layers, true);
      mesh.geometry = tiles.geometry;
    }
    const { blur, wide } = blurs(levels);
    // The grade stands in for the layers this grass was made for: grade 2 is drawn as two layers.
    const f = fieldFromLevels((i) => levels.grade[i], levels.cols, levels.rows, blur, wide);
    whole = f;
    setImage(field, f.bytes, levels.cols, levels.rows);
    fieldSource.image = { data: f.bytes, width: levels.cols, height: levels.rows };
    const curve = readCurve(tune);
    heights = tileHeights(f.sharp, f.soft, levels.cols, levels.rows, tileGrid(levels.cols, levels.rows, step), tileMargin(levels, curve), curve, headroom(tune));
    setImage(tileTex, heights, tiles.cols, tiles.rows);
    seenNow(levels);
    flowers.refresh();
  };
  /** Only where grades changed: the field over those rectangles (and as far as its blur reaches), and the tiles over them. */
  const patch = (rects: Rect[]): void => {
    const levels = ground.grass.levels;
    const f = whole;
    if (!f) return refresh();
    const { cols, rows } = levels;
    const { blur, wide } = blurs(levels);
    // softenLevels runs two box passes each way: what changes moves at most twice its radius.
    const reach = 2 * Math.max(Math.round(blur), Math.round(wide)) + 1;
    const grow = (r: Rect, by: number): Rect => {
      const col = Math.max(0, r.col - by);
      const row = Math.max(0, r.row - by);
      return { col, row, cols: Math.min(cols, r.col + r.cols + by) - col, rows: Math.min(rows, r.row + r.rows + by) - row };
    };
    const curve = readCurve(tune);
    const margin = tileMargin(levels, curve);
    const grid = tileGrid(cols, rows, tileStep);
    const sent: Rect[] = [];
    for (const r of rects) {
      const out = grow(r, reach);
      const win = grow(out, reach);
      const part = fieldFromLevels(
        (k) => levels.grade[(win.row + Math.floor(k / win.cols)) * cols + win.col + (k % win.cols)],
        win.cols,
        win.rows,
        blur,
        wide,
      );
      for (let y = out.row; y < out.row + out.rows; y++) {
        for (let x = out.col; x < out.col + out.cols; x++) {
          const i = y * cols + x;
          const k = (y - win.row) * win.cols + x - win.col;
          f.sharp[i] = part.sharp[k];
          f.soft[i] = part.soft[k];
          for (let ch = 0; ch < 4; ch++) f.bytes[4 * i + ch] = part.bytes[4 * k + ch];
        }
      }
      sent.push(out);
      tileHeightsIn(f.sharp, f.soft, cols, rows, grid, margin, curve, headroom(tune), heights,
        Math.max(0, Math.floor((out.col - margin) / grid.step)), Math.min(grid.cols - 1, Math.floor((out.col + out.cols + margin) / grid.step)),
        Math.max(0, Math.floor((out.row - margin) / grid.step)), Math.min(grid.rows - 1, Math.floor((out.row + out.rows + margin) / grid.step)));
    }
    uploadRects(ctx.renderer, fieldSource, field, sent);
    tileTex.needsUpdate = true;
    seenNow(levels);
  };
  setLayers(tiles.geometry, layers, true);
  refresh();
  ground.grass.onReset(() => {
    tileStep = 0;
    refresh();
  });

  // --- the grass on the piece in hand
  const piece = buildPieceShell(ctx, shared.uniforms, () => layers);

  tune.onChange((path) => {
    if (path.startsWith('grassShell.') || path.startsWith('soil.') || path.startsWith('toon.') || path.startsWith('light.') || path.startsWith('camera.')) {
      shared.apply();
      applyHeld();
      readLayers();
      setLayers(tiles.geometry, layers, true);
      piece.relayer();
      tileStep = 0;
      refresh();
      piece.refresh(true);
    }
  });

  time.onTick((_dt, now) => {
    shared.tick(now);
    piece.attach();
  });
  const a = new Vector3();
  const b = new Vector3();
  const buffer = new Vector2();
  mesh.onBeforeRender = (renderer) => {
    // pixels of the drawing buffer per metre on the ground, across the middle of the picture
    renderer.getDrawingBufferSize(buffer);
    ctx.camera.updateMatrixWorld();
    const z = tune.get('camera.lookZ');
    a.set(-0.5, 0, z).project(ctx.camera);
    b.set(0.5, 0, z).project(ctx.camera);
    shared.fit(((b.x - a.x) / 2) * buffer.x);
    ground.grass.sync();
    // A cut or a paste shows at once; grass creeping out by itself is slow, and the whole field
    // is worked out again for it at most every GROWN_EVERY seconds.
    const lv = ground.grass.levels;
    if (lv.editRevision !== seenEdit || (lv.gradeRevision !== seen && ctx.time.now - grownAt >= GROWN_EVERY)) patch(lv.changed(seen, 'grade'));
    piece.refresh();
  };
}

/** The same grass on the piece in hand, hung on the piece's own pivot so it moves, tilts and swells with it. */
function buildPieceShell(ctx: Ctx, shared: Record<string, { value: unknown }>, layers: () => Float32Array) {
  const { scene, tune } = ctx;
  const field = fieldTexture();
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  setLayers(geometry, layers());
  let mesh: Mesh | null = null;
  let map: DataTexture | null = null;
  let version = -1;
  const need = { value: -1 };
  const glowFrom = { value: 0 };
  const rim = { value: new Vector4() };
  const rimColor = new Color();

  return {
    relayer(): void {
      setLayers(geometry, layers());
    },
    /** Once the cutting tool has built its piece: share its uniforms and hang the grass under it. */
    attach(): void {
      if (mesh) return;
      const sheet = scene.getObjectByName(PIECE_NAME) as (Object3D & { material?: ShaderMaterial }) | undefined;
      const pivot = sheet?.parent;
      const from = sheet?.material?.uniforms;
      if (!pivot || !from) return;
      map = from.uPieceMap.value as DataTexture;
      const material = new ShaderMaterial({
        vertexShader: pieceShellVertex,
        fragmentShader: shellFragment(pieceShellPars, pieceShellFinish),
        uniforms: {
          ...shared,
          uShField: { value: field },
          uShFieldGrid: from.uPieceGrid,
          uShShift: from.uPatternShift,
          uShNeed: need,
          uShGlowFrom: glowFrom,
          uShPieceRim: rim,
          uPieceRect: from.uPieceRect,
          uPieceMiddle: from.uPieceMiddle,
          uPieceAlpha: from.uPieceAlpha,
          uPieceGlow: from.uPieceGlow,
        },
        side: DoubleSide,
        transparent: true,
        // Drawn over everything, as the sheet under it; the layers go up in order, which is
        // also front to back for blades seen from above.
        depthTest: false,
        depthWrite: false,
      });
      mesh = new Mesh(geometry, material);
      mesh.name = 'grass shells on the piece';
      mesh.frustumCulled = false;
      mesh.renderOrder = (sheet.renderOrder ?? 0) + 1;
      pivot.add(mesh);
      // The flat painted sheet under it would show its painted grass round the edge: the
      // layers alone are the piece now (the hole it left and its shadow are on the ground).
      sheet.visible = false;
    },
    /** The piece's map changed (a new piece, or it was laid down): soften it again. */
    refresh(force = false): void {
      glowFrom.value = tune.get('grassShell.pieceGlowFrom');
      rimColor.set(tune.get('grassShell.pieceRim'));
      rim.value.set(rimColor.r, rimColor.g, rimColor.b, tune.get('grassShell.pieceRimTo'));
      if (!map || (!force && map.version === version)) return;
      version = map.version;
      const img = map.image as { data: Uint16Array; width: number; height: number };
      const { width, height, data } = img;
      if (!data || data.length < 2 * width * height) return;
      // r = how much of the top layer came off, g = the layers that lay there: grass where r
      // reaches over a half, of g's level.
      // A piece is small: softened as widely as the meadow, all of it would count as edge. Its
      // middle should look like the grass it came from and its rim like the edge of a hole.
      const blur = (tune.get('grassShell.edgeBlur') * tune.get('grassShell.pieceBlur')) / LEVEL_CELL / 2;
      const f = fieldFromLevels(
        (i) => DataUtils.fromHalfFloat(data[2 * i]) * DataUtils.fromHalfFloat(data[2 * i + 1]),
        width,
        height,
        blur,
      );
      setImage(field, f.bytes, width, height);
      let most = 0;
      for (let i = 0; i < f.soft.length; i++) most = Math.max(most, f.soft[i], f.sharp[i]);
      need.value = grassHeight(readCurve(tune), most) * headroom(tune);
    },
  };
}
