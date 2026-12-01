// The last full-screen pass: RenderPass -> grade (./glsl/post.ts) -> OutputPass.
// The scene is drawn into a linear half-float target, graded there, and OutputPass does the
// renderer's tone mapping (none) and sRGB encoding on the way to the canvas. post.enabled off
// draws straight to the canvas as before, for comparing and for finding faults.
//
// The renderer's own antialias (MSAA on the canvas) does not reach an off-screen target, so the
// composer's targets get their own samples (post.samples, WebGL2 multisampling).
import { Color, HalfFloatType, LinearFilter, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { Tune } from '../config/tune';
import { postFragment, postVertex } from './glsl/post';
import { Glow } from './glow';
import { Lens } from './lens';

export interface Post {
  /** Draw one frame: through the composer, or straight to the canvas when post.enabled is off. */
  render(): void;
  /** Call after renderer.setPixelRatio / setSize, with the same CSS size. */
  setSize(width: number, height: number): void;
  /**
   * Start compiling the scene's shaders as they will be drawn (into a target, as the frame is), side
   * by side where the browser can (KHR_parallel_shader_compile), so the first frames wait less for them.
   */
  warm(): Promise<void>;
}

export function createPost(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, tune: Tune): Post {
  // The composer's own targets: linear half float. (8-bit sRGB targets were tried: no faster here.)
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // The lens look (lens.on) draws the scene in place of the RenderPass (./lens.ts), into a target
  // of its own; the grade and OutputPass below are then run on that by hand.
  const lens = new Lens(scene, camera, tune);
  // The soft light (tune glow.on, ./glow.ts) comes after the grade, on this same road.
  const glow = new Glow();
  const lensOut = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false });
  const material = new ShaderMaterial({
    name: 'paper-pasture-grade',
    vertexShader: postVertex,
    fragmentShader: postFragment,
    uniforms: {
      tDiffuse: { value: null },
      uRes: { value: new Vector2(1, 1) },
      uDpr: { value: 1 },
      uShadow: { value: 0 },
      uHigh: { value: 0 },
      uLift: { value: 0 },
      uLiftColor: { value: new Color() },
      uCurve: { value: 0 },
      uSat: { value: 0 },
      uGrain: { value: 0 },
      uVignette: { value: 0 },
      uVigColor: { value: new Color(1, 1, 1) },
      uVigShape: { value: new Vector3(0.5, 1, 1) },
      uDither: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const grade = new ShaderPass(material);
  composer.addPass(grade);
  const output = new OutputPass();
  composer.addPass(output);
  const u = grade.uniforms;

  const paper = new Color();
  const corner = new Color();
  const apply = (): void => {
    u.uShadow.value = tune.get('post.shadow');
    u.uHigh.value = tune.get('post.highlight');
    u.uLift.value = tune.get('post.lift');
    (u.uLiftColor.value as Color).set(tune.get('post.liftColor'));
    u.uCurve.value = tune.get('post.curve');
    u.uSat.value = tune.get('post.saturation');
    u.uGrain.value = tune.get('post.grain');
    u.uVignette.value = tune.get('post.vignette');
    // The vignette multiplies by corner paper / paper, in linear light (the paper colour itself
    // stays the one measured in the middle).
    paper.set(tune.get('paper.color'));
    corner.set(tune.get('post.vignetteColor'));
    (u.uVigColor.value as Color).setRGB(
      corner.r / Math.max(1e-6, paper.r),
      corner.g / Math.max(1e-6, paper.g),
      corner.b / Math.max(1e-6, paper.b),
    );
    (u.uVigShape.value as Vector3).set(
      tune.get('post.vignetteInner'),
      tune.get('post.vignetteOuter'),
      tune.get('post.vignettePower'),
    );
    u.uDither.value = tune.get('post.dither');
  };
  let dirty = true;
  tune.onChange((path) => {
    if (path.startsWith('post.') || path === 'paper.color') dirty = true;
  });

  // Only the target the scene is drawn into needs samples: RenderPass draws into the read buffer,
  // and with two swapping passes after it (grade, output) that is the same target every frame.
  // The grade pass writes into the other one, which stays single-sampled.
  const setSamples = (target: WebGLRenderTarget, n: number): void => {
    if (target.samples === n) return;
    target.samples = n;
    // three sets up a target's buffers on first use; dispose so the new count takes effect.
    target.dispose();
  };

  let width = 1;
  let height = 1;
  return {
    render() {
      if (!tune.get('post.enabled')) {
        renderer.render(scene, camera);
        return;
      }
      if (dirty) {
        apply();
        dirty = false;
      }
      setSamples(composer.readBuffer, Number(tune.get('post.samples')));
      setSamples(composer.writeBuffer, 0);
      if (tune.get('lens.on') === true) {
        lens.setSamples(Number(tune.get('post.samples')));
        lens.draw(renderer, lensOut);
        grade.renderToScreen = false;
        grade.render(renderer, composer.writeBuffer, lensOut, 0, false);
        let graded = composer.writeBuffer;
        if (tune.get('glow.on') === true) {
          glow.render(renderer, graded, tune.get('glow.radius') * renderer.getPixelRatio(), tune.get('glow.from'), tune.get('glow.knee'), tune.get('glow.amount'), tune.get('glow.soften'));
          graded = glow.out;
        }
        output.renderToScreen = true;
        output.render(renderer, null as unknown as WebGLRenderTarget, graded, 0, false);
        return;
      }
      // A delta of 0: the passes here do not use it, and the composer's own timer stays unused.
      composer.render(0);
    },
    warm() {
      const was = renderer.getRenderTarget();
      // (the programs are the same for any target: only drawn to the canvas or not matters)
      const probe = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
      try {
        if (tune.get('post.enabled')) renderer.setRenderTarget(probe);
        return renderer.compileAsync(scene, camera).then(
          () => undefined,
          () => undefined,
        );
      } catch {
        return Promise.resolve();
      } finally {
        renderer.setRenderTarget(was);
        probe.dispose();
      }
    },
    setSize(w, h) {
      width = w;
      height = h;
      const ratio = renderer.getPixelRatio();
      composer.setPixelRatio(ratio);
      lens.setPixelRatio(ratio);
      composer.setSize(width, height);
      const buffer = renderer.getDrawingBufferSize(new Vector2());
      lens.setSize(buffer.x, buffer.y);
      lensOut.setSize(buffer.x, buffer.y);
      glow.setSize(buffer.x, buffer.y);
      (u.uRes.value as Vector2).copy(buffer);
      u.uDpr.value = ratio;
    },
  };
}
