// Flowers in the grass (tune `flowers`, ?variant=flowers=on): small dots of colour, more and more
// colourful the better the grass, so a better meadow shows across the whole map. They grow only
// where the grass is full enough: grazed or cut away they are gone, and they come back as the
// grass grows back. The piece of grass in hand carries the flowers that stood on it.
//
// All flowers that could show are planted once (./plant.ts) and drawn in one call; the vertex
// shader reads the grass at each foot from the ground's own texture of grades (sent block by
// block as it changes), so grazing, cutting and growing cost nothing here.
import { Color, DataTexture, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, LinearFilter, Mesh, RedFormat, ShaderMaterial, UnsignedByteType, Vector2, Vector4 } from 'three';
import { blastDefines, blastUniforms } from '../blast';
import type { Ctx } from '../../main';
import type { Piece } from '../../world/levels';
import type { Ground } from '../../world/ground';
import type { PieceView } from '../../cut/piece';
import { standsOnBank } from '../bank';
import { wearsThrough } from '../earth';
import { growsRound } from '../under';
import { flowerFragment, flowerVertex } from './glsl';
import { colourTable, FLOWER_COLOURS, flowerDensities, flowerMix, plantFlowers } from './plant';
import type { FlowerPlanting } from './plant';

export interface FlowerStats {
  /** Flowers planted on the paper (the most that can ever show at once). */
  planted: number;
  /** Planted per square metre. */
  perSquareMetre: number;
}

export function installFlowers(ctx: Ctx, ground: Ground): FlowerStats {
  const { scene, tune, time } = ctx;
  const f = (key: string): number => tune.get(`flowers.${key}` as never) as number;
  const blades = tune.get('grass.kind') === 'blades';
  const stats: FlowerStats = { planted: 0, perSquareMetre: 0 };

  const common = {
    uFlowerDensity: { value: [0, 0, 0, 0, 0] },
    uFlowerShare: { value: new Array<number>(20).fill(1) },
    uFlowerColor: { value: FLOWER_COLOURS.map(() => new Color()) },
    uFlowerRule: { value: new Vector4() },
    uFlowerClump: { value: new Vector4(1, 1, 1, 0) },
    uFlowerDrift: { value: new Vector4(1, 0, 1, 0.1) },
    uFlowerView: { value: new Vector4(716, 1, 0, 0) },
    uFlowerShade: { value: new Vector2() },
    uFlowerSize: { value: new Vector4() },
    uFlowerSweep: { value: new Vector4(0, 1, 0, 0) },
    uFlowerLift: { value: new Vector4() },
    uFlowerWind: { value: new Vector4() },
    uFlowerEye: { value: new Color() },
    uShadowColor: { value: new Vector4(1, 1, 1, 0) },
    uSeedShift: ground.seedShift,
  };
  const uniforms = { ...common, ...ground.grass.uniforms, ...ground.shade, ...ground.overlay, ...blastUniforms };
  const pieceFull = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat, UnsignedByteType);
  pieceFull.minFilter = LinearFilter;
  pieceFull.magFilter = LinearFilter;
  pieceFull.needsUpdate = true;
  const pieceUniforms = {
    ...common,
    uPieceMap: { value: pieceFull as DataTexture },
    uPieceGrid: { value: new Vector4(0, 0, 1, 1) },
    uPieceMiddle: { value: new Vector2() },
    uPieceFull: { value: pieceFull },
  };

  const material = (piece: boolean): ShaderMaterial =>
    new ShaderMaterial({
      vertexShader: flowerVertex,
      fragmentShader: flowerFragment,
      uniforms: piece ? pieceUniforms : uniforms,
      defines: piece ? { FLOWER_PIECE: '' } : blastDefines(),
      alphaToCoverage: true,
      transparent: piece,
    });

  const quad = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
  const geometry = (spots: Float32Array, looks: Float32Array, count: number): InstancedBufferGeometry => {
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(quad, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('aFlower', new InstancedBufferAttribute(spots, 4));
    geo.setAttribute('aFlowerLook', new InstancedBufferAttribute(looks, 4));
    geo.instanceCount = count;
    return geo;
  };

  const flowers = new Mesh(geometry(new Float32Array(4), new Float32Array(4), 0), material(false));
  if (ground.grassSeen) {
    Object.assign(flowers.material.uniforms, ground.grassSeen);
    standsOnBank(flowers.material);
  }
  growsRound(flowers.material);
  wearsThrough(flowers.material);
  flowers.name = 'flowers';
  flowers.frustumCulled = false;
  scene.add(flowers);
  const pieceFlowers = new Mesh(geometry(new Float32Array(4), new Float32Array(4), 0), material(true));
  pieceFlowers.name = 'flowers in hand';
  pieceFlowers.frustumCulled = false;
  pieceFlowers.renderOrder = 21;
  pieceFlowers.visible = false;

  let planting: FlowerPlanting = { count: 0, spots: new Float32Array(0), looks: new Float32Array(0), perSquareMetre: 0 };
  let pieceSpots = new Float32Array(4);
  let pieceLooks = new Float32Array(4);

  /** The most any grade asks for: what is planted. */
  const most = (): number => flowerMix(tune).most ?? Math.max(...flowerDensities(tune));

  const plantAll = (): void => {
    const levels = ground.grass.levels;
    const onPaper = (x: number, z: number): boolean => {
      const col = Math.floor((x - levels.x0) / levels.cell);
      const row = Math.floor((z - levels.z0) / levels.cell);
      return col >= 0 && row >= 0 && col < levels.cols && row < levels.rows && levels.inside[row * levels.cols + col] === 1;
    };
    const area = { x0: levels.x0, z0: levels.z0, width: levels.cols * levels.cell, depth: levels.rows * levels.cell };
    planting = plantFlowers(area, tune.get('flowers.on') ? most() : 0, 5113 + Math.round(tune.get('world.seed')), onPaper, flowerMix(tune).apart);
    stats.planted = planting.count;
    stats.perSquareMetre = planting.perSquareMetre;
    flowers.geometry.dispose();
    flowers.geometry = geometry(planting.spots, planting.looks, planting.count);
    pieceSpots = new Float32Array(Math.max(4, planting.spots.length));
    pieceLooks = new Float32Array(Math.max(4, planting.looks.length));
    pieceFlowers.geometry.dispose();
    pieceFlowers.geometry = geometry(pieceSpots, pieceLooks, 0);
  };

  const applyTune = (): void => {
    const on = tune.get('flowers.on');
    flowers.visible = on;
    const top = Math.max(1e-6, planting.perSquareMetre);
    common.uFlowerDensity.value = flowerDensities(tune).map((d) => d / top);
    common.uFlowerShare.value = colourTable(tune);
    FLOWER_COLOURS.forEach((c, i) => common.uFlowerColor.value[i].set(tune.get(`flowers.${c}` as never) as string));
    common.uFlowerRule.value.set(f('fullFrom'), f('fullTo'), f('band'), 0);
    const mix = flowerMix(tune);
    common.uFlowerClump.value.set(mix.size, mix.gain, mix.gap, f('clumpShare'));
    const turn = (f('clumpAngle') * Math.PI) / 180;
    common.uFlowerDrift.value.set(Math.cos(turn), Math.sin(turn), mix.stretch, mix.soft);
    common.uFlowerView.value.z = f('minPx') * mix.big;
    common.uFlowerView.value.w = f('ahead');
    common.uFlowerShade.value.set(f('shadeLow'), f('shadeHigh'));
    common.uFlowerSize.value.set(f('size') * mix.big, f('sizeJitter'), f('sizeGrade'), f('petals'));
    common.uFlowerLift.value.set(f('lift'), f('liftGrade'), f('wind'), f('eye'));
    if (blades) {
      // over the blade grass: at the tips of its blades
      const tall1 = tune.get('grassBlades.tall1');
      common.uFlowerLift.value.x = tall1 * tune.get('grassBlades.flowerLift');
      common.uFlowerLift.value.y = tune.get('grassBlades.tall4') / Math.max(tall1, 1e-3);
    }
    common.uFlowerEye.value.set(tune.get('flowers.eyeColor'));
    const shadow = new Color(tune.get('shadow.color'));
    common.uShadowColor.value.set(shadow.r, shadow.g, shadow.b, tune.get('shadow.strength'));
  };

  plantAll();
  applyTune();
  let replant = false;
  ground.grass.onReset(() => {
    replant = true;
  });
  tune.onChange((path) => {
    if (path === 'flowers.on' || /^flowers\.(mix|\w*(Apart|Most))$/.test(path) || /^flowers\.density\d$/.test(path) || path === 'world.seed') replant = true;
    if (path.startsWith('flowers.') || path.startsWith('shadow.') || (blades && path.startsWith('grassBlades.'))) applyTune();
  });
  const buffer = new Vector2();
  time.onTick((_dt, now) => {
    ctx.renderer.getDrawingBufferSize(buffer);
    common.uFlowerView.value.x = buffer.y;
    common.uFlowerView.value.y = ctx.renderer.getPixelRatio();
    const swept = ctx.grass.swept();
    common.uFlowerSweep.value.set(swept?.x ?? 0, Math.max(0.1, tune.get('market.sweepWave')), swept ? tune.get('market.sweepPop') : 0, 0);
    if (replant) {
      replant = false;
      plantAll();
      applyTune();
    }
    if (blades) {
      // the blades sway wind x their height at the tip; the flowers go with the tips round them
      const h = common.uFlowerLift.value.x * 0.5 * (1 + common.uFlowerLift.value.y);
      common.uFlowerWind.value.set(tune.get('grassBlades.wind') * h, tune.get('grassBlades.windWaves'), tune.get('grassBlades.windSpeed'), now);
    } else common.uFlowerWind.value.set(tune.get('grassCards.wind'), tune.get('grassCards.windWaves'), tune.get('grassCards.windSpeed'), now);
  });

  // ------------------------------------------------------------------------------------------
  // The piece in hand carries the flowers that stood on it

  const dress = (view: PieceView, piece: Piece): void => {
    const r = view.rect;
    pieceUniforms.uPieceMap.value = view.map;
    pieceUniforms.uPieceGrid.value.set(r.x, r.y, 1 / r.z, 1 / r.w);
    pieceUniforms.uPieceMiddle.value.set(piece.x, piece.z);
    const bytes = new Uint8Array(piece.cols * piece.rows);
    for (let i = 0; i < bytes.length; i++) bytes[i] = piece.grade[i] > 0 ? Math.round(255 * piece.full[i]) : 0;
    pieceFull.dispose();
    pieceFull.image = { data: bytes, width: piece.cols, height: piece.rows };
    pieceFull.unpackAlignment = 1;
    pieceFull.needsUpdate = true;
    let n = 0;
    for (let i = 0; i < planting.count; i++) {
      const x = planting.spots[4 * i];
      const z = planting.spots[4 * i + 1];
      if (x < r.x || z < r.y || x >= r.x + r.z || z >= r.y + r.w) continue;
      pieceSpots.set(planting.spots.subarray(4 * i, 4 * i + 4), 4 * n);
      pieceLooks.set(planting.looks.subarray(4 * i, 4 * i + 4), 4 * n);
      n += 1;
    }
    const geo = pieceFlowers.geometry as InstancedBufferGeometry;
    geo.instanceCount = n;
    (geo.getAttribute('aFlower') as InstancedBufferAttribute).needsUpdate = true;
    (geo.getAttribute('aFlowerLook') as InstancedBufferAttribute).needsUpdate = true;
  };

  const before = ground.dressPiece;
  ground.dressPiece = (view) => {
    before?.(view);
    view.pivot.add(pieceFlowers);
    const { show, relook } = view;
    view.show = (piece, levels) => {
      show(piece, levels);
      dress(view, piece);
      pieceFlowers.visible = tune.get('flowers.on');
    };
    view.relook = (piece, levels, dcol, drow) => {
      relook(piece, levels, dcol, drow);
      pieceFlowers.visible = false;
    };
  };

  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({ state: () => ({ flowers: { on: tune.get('flowers.on'), ...stats } }) });
  });

  return stats;
}
