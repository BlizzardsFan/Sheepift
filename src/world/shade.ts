import {
  BufferGeometry,
  Camera,
  Color,
  Float32BufferAttribute,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { DepthTexture, DirectionalLight, Light, LightShadow, Object3D, Scene, Texture, WebGLRenderer } from 'three';
import type { Tune } from '../config/tune';
import { SHADE_MAX_TAPS, shadeBlurFragment, shadeMaskFragment, shadeVertex } from './glsl/shade';
import { groundFeet, onGroundFeet } from './feet';
import { groundPad, readMapShape } from './params';
import { cloudDrift, cloudLobes, cloudOnThings, CLOUD_LOBES, installSun, lobeVectors, sunOn } from './sun';
import type { CloudShadeSpec } from './sun';

// The shadow on the ground is painted as a layer of its own, not filtered per pixel.
//
// three's PCF takes five samples in a pattern that is turned per pixel, so a wide soft edge
// comes out as stipple. Here the sun's shadow map (three still draws it, for everything that
// casts) is read once per frame on the ground plane and blurred in ground metres:
//   1. mask   what hides the sun at each spot of the ground, and how much of that is low
//   2. blur   along the sun's direction on the ground, then across it (shadow.stretch makes the
//             far end of a shadow softer than its sides). Two widths at once: everything blurred wide (the soft edge
//             of every shadow), the low part blurred only a little (trunks and legs keep a
//             shadow that the wide blur alone would wash out)
//   3. (sun look only, ./sun.ts) the last blur also writes the drifting cloud shadows into alpha
// The ground shader (glsl/ground.ts) reads the result. Shadows that fall on things (a sheep
// under a tree) are still three's own.
//
// When it is drawn: at the start of every render of the scene (scene.onBeforeRender), before
// three has touched the picture. three only draws shadow maps inside a render, so one is done
// first with a camera that sees nothing; the real render then keeps that shadow map
// (shadowMap.autoUpdate is off until scene.onAfterRender). Drawing the layer from the ground's
// own onBeforeRender also works but stops the half-drawn picture and picks it up again, which
// costs about 0.2 ms a frame more on the reference machine.
//
// Only public three API is used: light.shadow.map, light.shadow.matrix, render targets, the
// scene's render hooks. What is assumed about the shadow map is checked in shadowMapOf(), which
// reports once if a three update changes it.

/** Name of the light whose shadow map is read. lights.ts gives the sun this name. */
export const SUN_NAME = 'sun';

/**
 * A layer only the lights are on (besides their usual one): the camera of the first render below
 * sees it alone, so that render collects the lights and draws the shadow maps and nothing else.
 * The sun's shadow camera is given layer 0 and this one, so what casts into its map is still
 * everything on layer 0 (three uses the shadow camera's layers once it has more than layer 0).
 */
export const LIGHTS_LAYER = 31;

/** One texel of the layer, metres. The sun's shadow map at 1024 is about 4.5 cm a texel. */
export const SHADE_TEXEL = 0.05;

/** A tune "edge width" is the distance over which a straight shadow edge goes from full to none: about 4 sigma. */
const sigmaOf = (edgeWidth: number): number => Math.max(0, edgeWidth) / 4;

export interface BlurPlan {
  /** Taps on each side of the middle one. */
  taps: number;
  /** Distance from one tap to the next, metres. */
  step: number;
}

/**
 * How to take a gaussian of `sigma` metres from a texture whose texels are `cell` metres: taps
 * out to 3 sigma and one texel apart, so that nothing between two taps is skipped. With more
 * than `maxTaps` a side they move further apart instead (a very wide blur gets a little coarse).
 */
export function blurPlan(sigma: number, cell: number, maxTaps: number = SHADE_MAX_TAPS): BlurPlan {
  if (!(sigma > 0)) return { taps: 0, step: 0 };
  const taps = Math.min(maxTaps, Math.max(1, Math.ceil((3 * sigma) / cell)));
  return { taps, step: (3 * sigma) / taps };
}

/** Tap i of a blur with taps `step` apart weighs exp(-fall * i * i). A sigma of 0 leaves only the middle tap. */
export function blurFall(step: number, sigma: number): number {
  return sigma > 0 ? 0.5 * (step / sigma) ** 2 : 1e4;
}

/**
 * How much further than the map's pad the ground's shadow layer reaches on each side: as far as
 * the rounds of ground under what stands outside the map reach past it (./feet.ts; the ground
 * itself goes on as far, ./ground.ts), 0 with none or with shadow.coverFeet off.
 */
export function shadePast(tune: Tune): number {
  if (!tune.get('shadow.coverFeet')) return 0;
  const shape = readMapShape(tune);
  return groundFeet(tune).reduce((most, f) => Math.max(most, Math.abs(f.x) + f.radius - shape.width / 2, Math.abs(f.z) + f.radius - shape.depth / 2), 0);
}

/** Texels along one side of a layer that covers `metres` of ground. */
export function shadeSize(metres: number, cell: number = SHADE_TEXEL): number {
  return Math.max(1, Math.ceil(metres / cell));
}

export interface GroundShade {
  /** For the ground material (names as in glsl/shade.ts shadeGroundPars and sunLookGlsl). */
  uniforms: {
    uShadeMap: { value: Texture };
    uShade: { value: Vector3 };
    uShadeHigh: { value: number };
    uSunLook: { value: number };
    uSunLit: { value: Color };
    uSunLitAdd: { value: Color };
    uSunShade: { value: Color };
    uSunShadeAdd: { value: Color };
    uSunSoilLit: { value: Color };
    uSunSoilShade: { value: Color };
    uSunSoilShadeAdd: { value: Color };
    uSunThingAdd: { value: number };
    uSunGrazed: { value: number };
    uSunFlash: { value: number };
    uSunPaper: { value: Color };
    uSunPaperShadow: { value: number };
    uSunTrunk: { value: Vector4 };
    uSunTrunkShade: { value: number };
  };
}

/** Anything with the game clock's time: the cloud shadows move with it. */
export interface ShadeClock {
  readonly now: number;
}

const fullScreen = (): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return geometry;
};

/** Hooks the layer into every render of `scene` and returns the uniforms the ground shader reads. */
export function buildGroundShade(scene: Scene, tune: Tune, clock: ShadeClock = { now: 0 }): GroundShade {
  installSun(tune);
  const target = (): WebGLRenderTarget =>
    new WebGLRenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter });
  const mask = target();
  const half = target();
  const done = target();
  const nowhere = target();

  const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']): ShaderMaterial =>
    new ShaderMaterial({ vertexShader: shadeVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const maskPass = pass(shadeMaskFragment, {
    uMap: { value: null },
    uToMap: { value: new Matrix4() },
    uSize: { value: new Vector2() },
    uTexel: { value: new Vector2() },
    uRay: { value: new Vector3(0, 1, 0) },
    uBias: { value: 0 },
    uContact: { value: 0 },
    uHigh: { value: 1e4 },
    uSpots: { value: 1 },
    uOn: { value: 0 },
  });
  const blurPass = pass(shadeBlurFragment, {
    uSrc: { value: null },
    uStep: { value: new Vector2() },
    uTaps: { value: 0 },
    uFall: { value: new Vector2() },
    uStepB: { value: new Vector2() },
    uTapsB: { value: 0 },
    uFallB: { value: 0 },
    uCloudOn: { value: 0 },
    uCloudSize: { value: new Vector2(1, 1) },
    uCloudLobes: { value: lobeVectors() },
    uCloudShape: { value: new Vector4() },
    uCloudDrift: { value: new Vector2() },
    uCloudAxis: { value: new Vector3(1, 0, 1) },
  });
  const quad = new Mesh(fullScreen(), maskPass);
  quad.frustumCulled = false;
  const quadCamera = new Camera();
  // Far below the map and looking further down, and seeing only the layer the lights are put on:
  // lights are still collected and shadow maps drawn, but nothing of the scene is drawn for this
  // camera. (Looking away alone is not enough: whatever is not frustum culled, such as instanced
  // grass, would still go through its vertex shader for a picture nobody sees.)
  const blind = new PerspectiveCamera(1, 1, 0.1, 1);
  blind.position.set(0, -1e5, 0);
  blind.lookAt(0, -2e5, 0);
  blind.updateMatrixWorld();
  blind.layers.set(LIGHTS_LAYER);

  const uniforms: GroundShade['uniforms'] = {
    uShadeMap: { value: done.texture },
    uShade: { value: new Vector3(1, 1, 1) },
    uShadeHigh: { value: 1 },
    uSunLook: { value: 0 },
    uSunLit: { value: new Color(1, 1, 1) },
    uSunLitAdd: { value: new Color(0, 0, 0) },
    uSunShade: { value: new Color(1, 1, 1) },
    uSunShadeAdd: { value: new Color(0, 0, 0) },
    uSunSoilLit: { value: new Color(1, 1, 1) },
    uSunSoilShade: { value: new Color(1, 1, 1) },
    uSunSoilShadeAdd: { value: new Color(0, 0, 0) },
    uSunThingAdd: { value: 1 },
    uSunGrazed: { value: 1 },
    uSunFlash: { value: 0 },
    uSunPaper: { value: new Color(1, 1, 1) },
    uSunPaperShadow: { value: 0 },
    uSunTrunk: { value: new Vector4(1, 0, 0, 0) },
    uSunTrunkShade: { value: 0 },
  };
  cloudOnThings.uCloudShade.value = done.texture;

  // Everything that follows from tune, worked out again only after a change.
  const size = new Vector2();
  let along: BlurPlan = blurPlan(0, 1);
  let across: BlurPlan = blurPlan(0, 1);
  const fallAlong = new Vector2();
  const fallAcross = new Vector2();
  let high: BlurPlan = blurPlan(0, 1);
  let fallHigh = 0;
  const sunDir = new Vector2(1, 0);
  let stale = true;
  tune.onChange((path) => {
    if (path.startsWith('shadow.') || path.startsWith('world.') || path.startsWith('deckle.') || path.startsWith('sun.') || path.startsWith('light.')) stale = true;
  });
  onGroundFeet(tune, () => {
    stale = true;
  });
  // The cloud shadows (sun look): their layout as plain numbers, worked out again every frame.
  let clouds: CloudShadeSpec | null = null;
  const lobes = new Float32Array(CLOUD_LOBES * 4);
  const lit = (key: Parameters<Tune['get']>[0], gain: number, out: Color): void => {
    out.set(tune.get(key) as string).multiplyScalar(gain);
  };
  const settle = (): void => {
    stale = false;
    const shape = readMapShape(tune);
    // (and as far again as the rounds of ground under what stands outside the map reach past it,
    // as the ground itself does, ./ground.ts: outside this the ground would read the layer's edge
    // drawn out in long streaks; shadow.coverFeet off: the map and its pad only, as before)
    const pad = groundPad(tune) + shadePast(tune);
    size.set(shape.width + 2 * pad, shape.depth + 2 * pad);
    for (const t of [mask, half, done]) t.setSize(shadeSize(size.x), shadeSize(size.y));
    const soft = sigmaOf(tune.get('shadow.soft'));
    const softAlong = soft * tune.get('shadow.stretch');
    const contact = sigmaOf(tune.get('shadow.contactSoft'));
    along = blurPlan(Math.max(softAlong, contact), SHADE_TEXEL);
    across = blurPlan(Math.max(soft, contact), SHADE_TEXEL);
    fallAlong.set(blurFall(along.step, softAlong), blurFall(along.step, contact));
    fallAcross.set(blurFall(across.step, soft), blurFall(across.step, contact));
    maskPass.uniforms.uSize.value.copy(size);
    maskPass.uniforms.uTexel.value.set(size.x / mask.width, size.y / mask.height);
    maskPass.uniforms.uBias.value = tune.get('shadow.bias');
    maskPass.uniforms.uContact.value = tune.get('shadow.contactHeight');
    maskPass.uniforms.uHigh.value = tune.get('shadow.highFrom');
    const softHigh = sigmaOf(tune.get('shadow.highSoft'));
    high = blurPlan(softHigh, SHADE_TEXEL);
    fallHigh = blurFall(high.step, softHigh);
    blurPass.uniforms.uTapsB.value = high.taps;
    blurPass.uniforms.uFallB.value = fallHigh;
    uniforms.uShadeHigh.value = tune.get('shadow.highStrength');
    uniforms.uShade.value.set(size.x, size.y, tune.get('shadow.contact'));

    // the sun look (all 0 / off unless sun.on)
    const on = sunOn(tune);
    uniforms.uSunLook.value = on ? tune.get('sun.grade') : 0;
    lit('sun.litColor', tune.get('sun.litGain'), uniforms.uSunLit.value);
    lit('sun.litAdd', tune.get('sun.litAddStrength'), uniforms.uSunLitAdd.value);
    lit('sun.shadeColor', tune.get('sun.shadeGain'), uniforms.uSunShade.value);
    lit('sun.shadeAdd', tune.get('sun.shadeAddStrength'), uniforms.uSunShadeAdd.value);
    lit('sun.soilLit', tune.get('sun.soilLitGain'), uniforms.uSunSoilLit.value);
    lit('sun.soilShade', tune.get('sun.soilShadeGain'), uniforms.uSunSoilShade.value);
    lit('sun.soilShadeAdd', tune.get('sun.soilShadeAddStrength'), uniforms.uSunSoilShadeAdd.value);
    uniforms.uSunThingAdd.value = tune.get('sun.thingShadeAdd');
    uniforms.uSunGrazed.value = tune.get('sun.grazedShade');
    uniforms.uSunFlash.value = tune.get('sun.flashInShade');
    lit('sun.paperShade', 1, uniforms.uSunPaper.value);
    uniforms.uSunPaperShadow.value = tune.get('sun.paperShadow');
    // The trunk streak: the trunk's height / tan(elevation) long, both per metre of the foot radius
    // the ground is given (deckle.footRadius times the tree's size).
    const footRadius = Math.max(1e-3, tune.get('deckle.footRadius'));
    const fall = 1 / Math.tan((Math.max(5, tune.get('light.elevation')) * Math.PI) / 180);
    uniforms.uSunTrunk.value.z = (tune.get('sun.trunkHeight') * fall) / footRadius;
    uniforms.uSunTrunk.value.w = tune.get('sun.trunkWidth') / 2 / footRadius;
    uniforms.uSunTrunkShade.value = tune.get('sun.trunkShade');
    const count = on ? Math.round(tune.get('sun.clouds')) : 0;
    clouds =
      count > 0 && tune.get('sun.cloudStrength') > 0
        ? {
            count,
            size: tune.get('sun.cloudSize'),
            shrink: tune.get('sun.cloudShrink'),
            stretch: tune.get('sun.cloudStretch'),
            spread: tune.get('sun.cloudSpread'),
            lobe: tune.get('sun.cloudLobe'),
            speed: tune.get('sun.cloudSpeed'),
            heading: tune.get('sun.cloudHeading'),
            seed: tune.get('sun.cloudSeed'),
            halfW: size.x / 2,
            halfD: size.y / 2,
            margin: tune.get('sun.cloudSoft') + 2 * tune.get('sun.cloudWarp'),
          }
        : null;
    blurPass.uniforms.uCloudSize.value.copy(size);
    (blurPass.uniforms.uCloudShape.value as Vector4).set(
      tune.get('sun.cloudSoft'),
      tune.get('sun.cloudWarp'),
      1 / Math.max(1e-3, tune.get('sun.cloudWarpSize')),
      tune.get('sun.cloudStrength'),
    );
    const heading = (tune.get('sun.cloudHeading') * Math.PI) / 180;
    (blurPass.uniforms.uCloudAxis.value as Vector3).set(Math.cos(heading), Math.sin(heading), 1 / Math.max(0.05, tune.get('sun.cloudStretch')));
    cloudOnThings.uCloudShadeAt.value.set(size.x, size.y, clouds ? tune.get('sun.cloudOnThings') : 0, tune.get('shadow.highFrom'));
  };

  let sun: DirectionalLight | null = null;
  let warned = false;
  /** The sun's shadow map, if it is what the mask shader expects: a depth texture compared by its sampler, nearer = smaller. */
  const shadowMapOf = (): DepthTexture | null => {
    if (!sun || sun.parent === null) sun = (scene.getObjectByName(SUN_NAME) as DirectionalLight | undefined) ?? null;
    if (!sun || !sun.castShadow) return null;
    const depth = sun.shadow.map?.depthTexture ?? null;
    if (!depth) return null;
    if (depth.compareFunction !== LessEqualCompare) {
      if (!warned) console.error('ground shade: the sun shadow map is not a LessEqual depth-compare texture (three changed, or shadowMap.type is not PCFShadowMap); the ground gets no shadow');
      warned = true;
      return null;
    }
    return depth;
  };

  const draw = (renderer: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget): void => {
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(quad, quadCamera);
  };

  /** Mask and blur, from the shadow map as it is now. */
  const paint = (renderer: WebGLRenderer): void => {
    if (stale) settle();
    const map = renderer.shadowMap.enabled ? shadowMapOf() : null;
    const u = maskPass.uniforms;
    u.uMap.value = map;
    u.uOn.value = map ? 1 : 0;
    if (map && sun) {
      (u.uToMap.value as Matrix4).copy(sun.shadow.matrix);
      // One metre up along a ray to the sun (the light looks from its position at its target).
      const ray = (u.uRay.value as Vector3).subVectors(sun.position, sun.target.position);
      ray.divideScalar(Math.max(ray.y, 1e-6));
      // The sun's direction on the ground (any direction will do when it stands straight above).
      if (Math.hypot(ray.x, ray.z) > 1e-6) sunDir.set(ray.x, ray.z).normalize();
      // shadows fall away from the sun
      uniforms.uSunTrunk.value.x = -sunDir.x;
      uniforms.uSunTrunk.value.y = -sunDir.y;
      // One spot a texel is enough while the shadow map is no finer than this layer.
      const mapTexel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
      u.uSpots.value = mapTexel < 0.6 * SHADE_TEXEL ? 4 : 1;
    }
    draw(renderer, maskPass, mask);
    const b = blurPass.uniforms;
    b.uSrc.value = mask.texture;
    b.uTaps.value = along.taps;
    (b.uFall.value as Vector2).copy(fallAlong);
    b.uStep.value.set((sunDir.x * along.step) / size.x, (sunDir.y * along.step) / size.y);
    b.uStepB.value.set((sunDir.x * high.step) / size.x, (sunDir.y * high.step) / size.y);
    draw(renderer, blurPass, half);
    b.uSrc.value = half.texture;
    b.uCloudOn.value = clouds ? 1 : 0;
    if (clouds) {
      cloudLobes(clouds, clock.now, lobes);
      (b.uCloudLobes.value as Vector4[]).forEach((v, i) => v.fromArray(lobes, i * 4));
      const [dx, dz] = cloudDrift(clouds.speed, clouds.heading, clock.now);
      (b.uCloudDrift.value as Vector2).set(dx, dz);
    }
    b.uTaps.value = across.taps;
    (b.uFall.value as Vector2).copy(fallAcross);
    b.uStep.value.set((-sunDir.y * across.step) / size.x, (sunDir.x * across.step) / size.y);
    b.uStepB.value.set((-sunDir.y * high.step) / size.x, (sunDir.x * high.step) / size.y);
    draw(renderer, blurPass, done);
    b.uCloudOn.value = 0;
  };

  const onLightsLayer = (o: Object3D): void => {
    if (!(o as Light).isLight) return;
    o.layers.enable(LIGHTS_LAYER);
    const shadow = (o as Light & { shadow?: LightShadow }).shadow;
    if (shadow?.camera) {
      shadow.camera.layers.enable(0);
      shadow.camera.layers.enable(LIGHTS_LAYER);
    }
  };

  // `busy`: we are inside our own renders, which call these hooks again. `holding`: the real
  // render is under way with the shadow map we drew; give autoUpdate back when it ends.
  let busy = false;
  let holding = false;
  let autoUpdateBefore = true;
  const before = scene.onBeforeRender;
  const after = scene.onAfterRender;
  scene.onBeforeRender = function (renderer, ...rest) {
    before.call(this, renderer, ...rest);
    if (busy || holding) return;
    busy = true;
    const targetBefore = renderer.getRenderTarget();
    const xrBefore = renderer.xr.enabled;
    renderer.xr.enabled = false;
    try {
      if (renderer.shadowMap.enabled) {
        // Every light on the blind camera's layer (cheap, and catches a light added later): the
        // same lights in both renders, so three's light setup does not change between them.
        scene.traverse(onLightsLayer);
        // three draws the shadow maps (when autoUpdate or needsUpdate says so, as it would have in the real render) ...
        renderer.setRenderTarget(nowhere);
        renderer.render(scene, blind);
        // ... and they stay as they are for the real render.
        autoUpdateBefore = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        holding = true;
      }
      paint(renderer);
    } finally {
      renderer.xr.enabled = xrBefore;
      renderer.setRenderTarget(targetBefore);
      busy = false;
    }
  };
  scene.onAfterRender = function (renderer, ...rest) {
    if (!busy && holding) {
      holding = false;
      renderer.shadowMap.autoUpdate = autoUpdateBefore;
    }
    after.call(this, renderer, ...rest);
  };

  return { uniforms };
}
