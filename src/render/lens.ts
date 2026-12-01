// The lens look (tune `lens`, ?variant=lens=on): a slight tilt-shift blur along the top and the
// bottom of the picture, as if the meadow were a model on a table, and a little vignette. It
// takes the place of the composer's RenderPass while it is on (src/render/post.ts draws it into
// a target of its own and runs the same grade and OutputPass on that), so the grade stays as it is.
//
// The counter, the shop strip and whatever is held or flies over them must stay sharp, and must
// not smear into the blur either. They are the things drawn on top of the picture: everything
// with a renderOrder of OVERLAY_FROM or more (counter 10-13, strip 14, flying wool 15, held sheep
// 18-19, piece and seed bag in hand 20+, guide 21-31, the loop being drawn 22), all of them in
// three's see-through queue. So the frame is:
//   1. the whole scene in one go, as without the lens, into a multisampled target of its own;
//      just before the overlay (renderOrder OVERLAY_FROM - 0.001) a quad over the whole picture
//      sets alpha to 0 and leaves the colour, so afterwards alpha says where the overlay is
//   2. that, at half size, blurred across and then down, more the nearer to the top / bottom
//      edge, leaving out whatever alpha marks as overlay
//   3. the sharp picture and the blurred one mixed by height, times the vignette, and the sharp
//      overlay over that where alpha says, into the target given
// One multisampled pass only: drawing into a multisampled target a second time (or into a second
// one) cost 5 ms a frame at 1188 x 716 and 25 ms at twice that, more than all the rest.
import {
  BufferGeometry,
  Color,
  CustomBlending,
  Float32BufferAttribute,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OneFactor,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
} from 'three';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Tune } from '../config/tune';
import { lensBlurFragment, lensClearAlphaFragment, lensClipVertex, lensMixFragment, lensVertex } from './glsl/lens';

/** Things drawn at this renderOrder or later are the overlay (see above). */
export const OVERLAY_FROM = 10;

/**
 * How much blur at height y of the picture (0 = bottom, 1 = top): 0 in the clear middle, 1 at the
 * very top / bottom edge. Plain numbers, the same as the shader's lensAmount.
 */
export function lensAmount(y: number, topClear: number, bottomClear: number, curve: number): number {
  const top = topClear > 0 ? Math.min(1, Math.max(0, (y - (1 - topClear)) / topClear)) : 0;
  const bottom = bottomClear > 0 ? Math.min(1, Math.max(0, (bottomClear - y) / bottomClear)) : 0;
  return Math.pow(Math.max(top, bottom), curve);
}

export class Lens {
  private readonly world: WebGLRenderTarget;
  private readonly halfA: WebGLRenderTarget;
  private readonly halfB: WebGLRenderTarget;
  private readonly blur: ShaderMaterial;
  private readonly mix: ShaderMaterial;
  private readonly quad: FullScreenQuad;
  /** The quad that marks where the overlay starts (step 1); in the scene, seen only during a lens frame. */
  private readonly marker: Mesh;
  private readonly vig = new Color();
  private dpr = 1;

  constructor(
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly tune: Tune,
  ) {
    const target = (): WebGLRenderTarget =>
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false });
    // Only its colour is read afterwards: its depth is not resolved.
    this.world = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, resolveDepthBuffer: false, resolveStencilBuffer: false });
    this.halfA = target();
    this.halfB = target();
    const shape = {
      uShape: { value: new Vector4() },
    };
    this.blur = new ShaderMaterial({
      name: 'lens-blur',
      vertexShader: lensVertex,
      fragmentShader: lensBlurFragment,
      uniforms: { ...shape, tSrc: { value: null }, uStep: { value: new Vector2() }, uRadius: { value: 0 } },
      depthTest: false,
      depthWrite: false,
    });
    this.mix = new ShaderMaterial({
      name: 'lens-mix',
      vertexShader: lensVertex,
      fragmentShader: lensMixFragment,
      uniforms: {
        ...shape,
        tSharp: { value: null },
        tBlur: { value: null },
        uRes: { value: new Vector2(1, 1) },
        uVig: { value: new Vector4() },
        uVigColor: { value: new Color() },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.blur);

    const clip = new BufferGeometry();
    clip.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.marker = new Mesh(
      clip,
      new ShaderMaterial({
        name: 'lens-overlay-marker',
        vertexShader: lensClipVertex,
        fragmentShader: lensClearAlphaFragment,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        // the colour stays, alpha becomes 0
        blending: CustomBlending,
        blendSrc: ZeroFactor,
        blendDst: OneFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: ZeroFactor,
      }),
    );
    this.marker.name = 'lens overlay marker';
    this.marker.frustumCulled = false;
    this.marker.renderOrder = OVERLAY_FROM - 0.001;
    this.marker.visible = false;
    scene.add(this.marker);
  }

  /** Device pixels. */
  setSize(width: number, height: number): void {
    this.world.setSize(width, height);
    const hw = Math.max(1, Math.round(width / 2));
    const hh = Math.max(1, Math.round(height / 2));
    this.halfA.setSize(hw, hh);
    this.halfB.setSize(hw, hh);
    (this.mix.uniforms.uRes.value as Vector2).set(width, height);
  }

  setPixelRatio(dpr: number): void {
    this.dpr = dpr;
  }

  /** Samples of the target the scene is drawn into (as the composer's read buffer). */
  setSamples(n: number): void {
    if (this.world.samples === n) return;
    this.world.samples = n;
    this.world.dispose();
  }

  /** Draw the frame into `out` (as big as setSize said). */
  draw(renderer: WebGLRenderer, out: WebGLRenderTarget): void {
    const t = this.tune;
    const shape = this.blur.uniforms.uShape.value as Vector4;
    shape.set(t.get('lens.topClear'), t.get('lens.bottomClear'), t.get('lens.curve'), 0);
    const autoClear = renderer.autoClear;
    try {
      // 1. everything, the overlay marked in alpha
      this.marker.visible = true;
      renderer.setRenderTarget(this.world);
      renderer.autoClear = true;
      renderer.render(this.scene, this.camera);
    } finally {
      this.marker.visible = false;
      renderer.autoClear = autoClear;
    }

    // 2. half size, blurred across then down (the overlay left out); the radius in half-size texels
    const radius = (t.get('lens.blur') * this.dpr) / 2;
    const blurred = radius > 0.01;
    if (blurred) {
      const u = this.blur.uniforms;
      this.quad.material = this.blur;
      u.uRadius.value = radius;
      u.tSrc.value = this.world.texture;
      (u.uStep.value as Vector2).set(1 / this.halfA.width, 0);
      renderer.setRenderTarget(this.halfA);
      this.quad.render(renderer);
      u.tSrc.value = this.halfA.texture;
      (u.uStep.value as Vector2).set(0, 1 / this.halfA.height);
      renderer.setRenderTarget(this.halfB);
      this.quad.render(renderer);
    }

    // 3. sharp and blurred mixed by height, times the vignette; the overlay over it
    const m = this.mix.uniforms;
    m.tSharp.value = this.world.texture;
    m.tBlur.value = blurred ? this.halfB.texture : this.world.texture;
    (m.uShape.value as Vector4).copy(shape);
    (m.uVig.value as Vector4).set(t.get('lens.vignette'), t.get('lens.vignetteInner'), Math.max(t.get('lens.vignetteInner') + 1e-3, t.get('lens.vignetteOuter')), t.get('lens.vignettePower'));
    (m.uVigColor.value as Color).copy(this.vig.set(t.get('lens.vignetteColor')));
    this.quad.material = this.mix;
    renderer.setRenderTarget(out);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.scene.remove(this.marker);
    this.marker.geometry.dispose();
    (this.marker.material as ShaderMaterial).dispose();
    this.world.dispose();
    this.halfA.dispose();
    this.halfB.dispose();
    this.blur.dispose();
    this.mix.dispose();
    this.quad.dispose();
  }
}
