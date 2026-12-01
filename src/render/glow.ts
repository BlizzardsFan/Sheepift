// A soft light over the whole picture (tune `glow`): the lightest things of the graded picture
// (wool, the tops of clouds), at a quarter of its size, blurred wide and laid back over it as
// light, so they glow out a little over what is beside them; and every edge a touch softer. Off unless glow.on; src/render/post.ts runs it after the grade.
import { HalfFloatType, LinearFilter, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { glowBlurFragment, glowMixFragment, glowVertex } from './glsl/glow';

const target = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false });

export class Glow {
  /** The picture with the light on it: what to show after render(). */
  readonly out = target();
  private readonly a = target();
  private readonly b = target();
  private readonly blur = new ShaderMaterial({
    name: 'soft-light-blur',
    vertexShader: glowVertex,
    fragmentShader: glowBlurFragment,
    uniforms: { tDiffuse: { value: null }, uStep: { value: new Vector2() }, uCut: { value: new Vector2() } },
    depthTest: false,
    depthWrite: false,
  });
  private readonly mix = new ShaderMaterial({
    name: 'soft-light-mix',
    vertexShader: glowVertex,
    fragmentShader: glowMixFragment,
    uniforms: { tDiffuse: { value: null }, tGlow: { value: null }, uAmount: { value: 0 }, uSoften: { value: 0 }, uTexel: { value: new Vector2() } },
    depthTest: false,
    depthWrite: false,
  });
  private readonly quad = new FullScreenQuad(this.blur);
  private width = 1;
  private height = 1;

  /** The size of the picture in device pixels. */
  setSize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.out.setSize(this.width, this.height);
    const w = Math.max(1, Math.round(this.width / 4));
    const h = Math.max(1, Math.round(this.height / 4));
    this.a.setSize(w, h);
    this.b.setSize(w, h);
  }

  /** `radius`: how far the light spreads, device pixels. `from`, `knee`: what gives light (lighter than `from`, all of it from `from` + `knee`). `amount`, `soften`: see ./glsl/glow.ts. */
  render(renderer: WebGLRenderer, input: WebGLRenderTarget, radius: number, from: number, knee: number, amount: number, soften: number): void {
    // (nine taps reach four steps each way: a step of a quarter of the radius, on the small picture)
    const step = Math.max(0.5, radius / 4);
    this.quad.material = this.blur;
    this.blur.uniforms.tDiffuse.value = input.texture;
    (this.blur.uniforms.uStep.value as Vector2).set(step / this.width, 0);
    (this.blur.uniforms.uCut.value as Vector2).set(from, Math.max(1e-3, knee));
    renderer.setRenderTarget(this.a);
    this.quad.render(renderer);
    this.blur.uniforms.tDiffuse.value = this.a.texture;
    (this.blur.uniforms.uStep.value as Vector2).set(0, step / this.height);
    (this.blur.uniforms.uCut.value as Vector2).set(0, 0);
    renderer.setRenderTarget(this.b);
    this.quad.render(renderer);
    this.quad.material = this.mix;
    this.mix.uniforms.tDiffuse.value = input.texture;
    this.mix.uniforms.tGlow.value = this.b.texture;
    this.mix.uniforms.uAmount.value = amount;
    this.mix.uniforms.uSoften.value = soften;
    (this.mix.uniforms.uTexel.value as Vector2).set(1 / this.width, 1 / this.height);
    renderer.setRenderTarget(this.out);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
  }
}
