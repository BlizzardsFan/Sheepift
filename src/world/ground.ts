import { Color, DataTexture, Matrix3, Mesh, MeshLambertMaterial, PlaneGeometry, RedFormat, Vector2, Vector3, Vector4 } from 'three';
import type { Texture } from 'three';
import type { PieceView } from '../cut/piece';
import { onTreeStand, shownTrees, treeStand } from '../props/trees';
import type { Ctx } from '../main';
import { FEET, groundFragmentMainWith, groundFragmentPars, groundVertexMain, groundVertexPars, sheetSurface } from './glsl/ground';
import { buildGrass } from './grass';
import type { Grass } from './grass';
import type { Terrain } from './layout';
import { groundFeet, onGroundFeet } from './feet';
import { buildGroundShade } from './shade';
import { groundPad, readMapShape, readTerrain } from './params';
import { yardOf } from './grime';
import { tilesOf } from './tiles';
import { turfUniforms } from './turf';
import { yardOf as strawOf } from './yard';
import { installPalette } from './palette';
import { applyVariants } from './variant';

export interface Ground {
  mesh: Mesh;
  /** The grass that lies on the soil: how many layers where. */
  readonly grass: Grass;
  /** The map outline as a distance function, for the current settings. */
  readonly terrain: Terrain;
  /** What the cutting tool draws on the ground (src/cut sets these; names as in glsl/ground.ts). */
  readonly overlay: GroundOverlay;
  /** The looks of soil and grass and of the sheets' edges, for another material that draws them (glsl/turf.ts). */
  readonly turf: Record<string, { value: unknown }>;
  /** Moves every noise lookup, so each seed has its own picture. */
  readonly seedShift: { value: Vector2 };
  /** The painted shadow on the ground (glsl/shade.ts uShadeMap, uShade, uShadeHigh), for something else that stands on it. */
  readonly shade: Record<string, { value: unknown }>;
  /** Set by a grass that grows on the ground (src/grass): called once with the piece in hand when the cutting tool builds it. */
  dressPiece?: (view: PieceView) => void;
  /** 1 = the ground paints the grass; 0 = it paints soil everywhere, and grass is drawn over it by something else (src/grass). */
  readonly paintGrass: { value: number };
  /** Set by the blade grass: where grass is seen (its state texture: b = how far inside, edge value / 2) and where on the ground that lies. */
  grassSeen?: { uBladeState: { value: Texture }; uBladeStateGrid: { value: Vector4 } };
  /** Under grass grazed short the ground goes towards rgb, by a at stubble (0 = not at all; set by a grass drawn over the ground). */
  readonly grazedGround: { value: Vector4 };
  /**
   * Paint the grass another way (src/grass): `pars` goes in front of the fragment shader, `main`
   * sets tfCol and tfTop from grP, grQ, grPx in place of the painted sheets (glsl/ground.ts
   * groundFragmentMainWith). Call before the first frame; `key` names the look for three's
   * program cache.
   */
  useSurface(pars: string, main: string, uniforms: Record<string, { value: unknown }>, key: string): void;
}

export interface GroundOverlay {
  uLoopMask: { value: Texture };
  uLoopGrid: { value: Vector4 };
  uLoopTint: { value: Vector4 };
  uHeldSoft: { value: Texture };
  uHeldAt: { value: Matrix3 };
  uHeldShade: { value: number };
  uFlashMask: { value: Texture };
  uFlashGrid: { value: Vector4 };
  uFlash: { value: Vector4 };
}

/** A one-texel texture that reads 0: what an overlay samples until the cutting tool gives it a real one. */
export function emptyMask(): DataTexture {
  const t = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  t.needsUpdate = true;
  return t;
}

/**
 * The ground: one flat plane a little larger than the map. Everything on it is drawn by the
 * fragment shader in ./glsl/ground.ts: the ragged paper edge, the painted soil and the sheets of
 * grass stacked on it (./glsl/turf.ts). The material is three's MeshLambertMaterial with the final
 * colour replaced by ours; the shadow on the ground comes from the layers of ./shade.ts (drawn
 * from three's shadow map), not from three's lighting.
 */
export function buildGround(ctx: Ctx): Ground {
  const { scene, tune } = ctx;
  if (typeof location !== 'undefined') applyVariants(tune, location.search);
  installPalette(tune);
  const shade = buildGroundShade(scene, tune, ctx.time);
  const grass = buildGrass(ctx);
  const turf = turfUniforms(tune);
  const none = emptyMask();
  const overlay: GroundOverlay = {
    uLoopMask: { value: none },
    uLoopGrid: { value: new Vector4(0, 0, 1, 1) },
    uLoopTint: { value: new Vector4(1, 1, 1, 0) },
    uHeldSoft: { value: none },
    uHeldAt: { value: new Matrix3() },
    uHeldShade: { value: 0 },
    uFlashMask: { value: none },
    uFlashGrid: { value: new Vector4(0, 0, 1, 1) },
    uFlash: { value: new Vector4(1, 1, 1, 0) },
  };
  const uniforms = {
    ...shade.uniforms,
    ...grass.uniforms,
    ...turf.uniforms,
    ...overlay,
    ...tilesOf(tune).look,
    ...yardOf(tune).uniforms,
    ...strawOf(tune).look,
    uMapHalf: { value: new Vector2() },
    uCorner: { value: 0 },
    uSeedShift: { value: new Vector2() },
    uFrontFreq: { value: new Vector3() },
    uFrontAmp: { value: new Vector3() },
    uBand: { value: new Vector4() },
    uGrain: { value: new Vector4() },
    uSpeck: { value: new Vector4() },
    uClump: { value: new Vector2() },
    uPaper: { value: new Color() },
    uRim: { value: new Vector2() },
    uPoreShade: { value: 1 },
    uFeet: { value: Array.from({ length: FEET }, () => new Vector4()) },
    uSoilShade: { value: new Vector4() },
    uShadowColor: { value: new Vector4() },
    uPaintGrass: { value: 1 },
    uGrazedGround: { value: new Vector4(0, 0, 0, 0) },
  };

  const surface = { pars: '', main: sheetSurface, key: '' };
  const material = new MeshLambertMaterial({ color: '#ffffff' });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const at = (source: string, token: string, replacement: string): string => {
      // three renames or reorders its chunks without an error; fail loudly instead.
      if (!source.includes(token)) throw new Error(`ground material: ${token} not found in the three.js shader`);
      return source.replace(token, replacement);
    };
    shader.vertexShader =
      groundVertexPars + at(shader.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>\n${groundVertexMain}`);
    shader.fragmentShader =
      groundFragmentPars + surface.pars + at(shader.fragmentShader, '#include <opaque_fragment>', groundFragmentMainWith(surface.main));
  };
  material.customProgramCacheKey = () => `paper-pasture-ground-16${surface.key}`;

  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.name = 'ground';
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = false;
  // The ground takes its shadow from the shade layers, so three need not sample its map here.
  mesh.receiveShadow = false;
  // Whatever changed the grass this tick is in the texture before the ground is drawn.
  mesh.onBeforeRender = () => grass.sync();
  scene.add(mesh);

  let terrain!: Terrain;
  const color = new Color();

  // The plane reaches past the map by the pad, and by as much more as the rounds of ground under
  // what was told to stand outside the map reach past it (./feet.ts; nothing told, nothing more).
  const applySize = (): void => {
    const shape = readMapShape(tune);
    const past = groundFeet(tune).reduce((most, f) => Math.max(most, Math.abs(f.x) + f.radius - shape.width / 2, Math.abs(f.z) + f.radius - shape.depth / 2), 0);
    const pad = groundPad(tune) + past;
    mesh.scale.set(shape.width + 2 * pad, shape.depth + 2 * pad, 1);
  };

  // The edge is pushed out round the trees' feet (radius and push times the tree's size; and
  // times how much of the tree stands, which is all of it unless it is being taken away). The
  // places the trees leave free go to what else was told to stand outside the map (./feet.ts):
  // its radius is handed over negative, which says "no tree, a round of ground under it".
  const applyFeet = (): void => {
    const trees = shownTrees(tune);
    const stand = treeStand(tune);
    const more = groundFeet(tune);
    uniforms.uFeet.value.forEach((v, i) => {
      const t = trees[i];
      const f = t ? undefined : more[i - trees.length];
      if (f) {
        v.set(f.x, f.z, -f.radius, 0);
        return;
      }
      const size = t ? t.size * tune.get('tree.scale') * stand[i] : 0;
      v.set(t?.x ?? 0, t?.z ?? 0, tune.get('deckle.footRadius') * size, tune.get('deckle.footPush') * size);
    });
  };

  const apply = (): void => {
    applySize();
    const shape = readMapShape(tune);
    uniforms.uMapHalf.value.set(shape.width / 2, shape.depth / 2);
    uniforms.uCorner.value = shape.corner;
    // A different stretch of noise for each seed. Kept within 100 m: the hash loses precision far from the origin.
    const seed = Math.round(tune.get('world.seed'));
    uniforms.uSeedShift.value.set(((seed * 0.6180339887) % 1) * 100, ((seed * 0.7548776662) % 1) * 100);

    uniforms.uFrontFreq.value.set(
      tune.get('deckle.front1Freq'),
      tune.get('deckle.front2Freq'),
      tune.get('deckle.front3Freq'),
    );
    uniforms.uFrontAmp.value.set(
      tune.get('deckle.front1Amp'),
      tune.get('deckle.front2Amp'),
      tune.get('deckle.front3Amp'),
    );
    uniforms.uBand.value.set(
      tune.get('deckle.inner'),
      tune.get('deckle.outer'),
      tune.get('deckle.washWidth'),
      tune.get('deckle.wash'),
    );
    // Seen from the tilted camera, depth is squeezed by sin(pitch); stretch the specks by the same.
    const squeeze = Math.sin(((tune.get('lens.on') ? tune.get('lens.pitch') : tune.get('camera.pitch')) * Math.PI) / 180);
    uniforms.uGrain.value.set(
      tune.get('deckle.grain'),
      tune.get('deckle.grainMinPx'),
      squeeze,
      tune.get('deckle.washJitter'),
    );
    uniforms.uSpeck.value.set(
      tune.get('deckle.speckSize'),
      tune.get('deckle.speckSizeJitter'),
      tune.get('deckle.speckSpread'),
      tune.get('deckle.speckSoftPx'),
    );
    uniforms.uClump.value.set(tune.get('deckle.clumpFreq'), tune.get('deckle.clump'));
    uniforms.uPaper.value.set(tune.get('paper.color'));
    uniforms.uRim.value.set(tune.get('deckle.rimWidth'), tune.get('deckle.rim'));
    uniforms.uPoreShade.value = tune.get('deckle.poreShade');
    applyFeet();
    color.set(tune.get('shadow.color'));
    uniforms.uShadowColor.value.set(color.r, color.g, color.b, tune.get('shadow.strength'));
    color.set(tune.get('shadow.soilColor'));
    uniforms.uSoilShade.value.set(color.r, color.g, color.b, tune.get('shadow.soilGlaze'));

    turf.apply();
    terrain = readTerrain(tune);
  };

  apply();
  tune.onChange(apply);
  onTreeStand(tune, applyFeet);
  onGroundFeet(tune, () => {
    applySize();
    applyFeet();
  });

  return {
    mesh,
    grass,
    get terrain() {
      return terrain;
    },
    overlay,
    turf: turf.uniforms,
    seedShift: uniforms.uSeedShift,
    shade: shade.uniforms,
    paintGrass: uniforms.uPaintGrass,
    grazedGround: uniforms.uGrazedGround,
    useSurface(pars, main, more, key) {
      Object.assign(uniforms, more);
      surface.pars = pars;
      surface.main = main;
      surface.key = `-${key}`;
      material.needsUpdate = true;
    },
  };
}
