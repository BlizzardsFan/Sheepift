// Two things a toon material (./toon.ts) can be given on top: a light of its own (a thing lights up
// when a sheep in the hand could go there), and soft painted shadows of what stands on it or over it
// (a sheep on a cushion, a cake on its plate). Those are worked out from capsules, not read from the
// shadow map: its stipple would be a texture on surfaces that have none.
import { Vector4 } from 'three';
import type { Material, WebGLProgramParametersWithUniforms } from 'three';

/** Something that throws a shadow: a capsule from a to b (metres, on the map), `r` round. */
export interface Caster {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  r: number;
}

/** As many as fall on one thing. */
export const MOST_CASTERS = 6;

// ASCII only (tests/glsl-ascii.test.ts).
const VERTEX_PARS = /* glsl */ `
varying vec3 vCastWorld;
`;
const VERTEX_MAIN = /* glsl */ `
#include <begin_vertex>
vCastWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;
const FRAGMENT_PARS = /* glsl */ `
varying vec3 vCastWorld;
uniform vec4 uCastA[${MOST_CASTERS}];   // capsules between this thing and the sun: one end (m), w = radius (0 = none)
uniform vec4 uCastB[${MOST_CASTERS}];   // the other end, w = how soft the edge of its shadow is (m)
// How much of the sun the capsules take away at p: their shadow with a soft edge, as if painted.
float tnCast(vec3 p, vec3 sun) {
  float k = 1.0;
  for (int i = 0; i < ${MOST_CASTERS}; i++) {
    float r = uCastA[i].w;
    if (r <= 0.0) continue;
    // the nearest points of the ray to the sun and of the capsule's middle line
    vec3 d = uCastB[i].xyz - uCastA[i].xyz;
    vec3 w = p - uCastA[i].xyz;
    float b = dot(sun, d);
    float c = max(dot(d, d), 1e-5);
    float e = dot(sun, w);
    float f = dot(d, w);
    float den = max(c - b * b, 1e-5);
    float u = clamp((f - b * e) / den, 0.0, 1.0);
    float t = max(b * u - e, 0.0);
    vec3 gap = w + sun * t - d * u;
    k *= smoothstep(r - uCastB[i].w, r + uCastB[i].w, length(gap));
  }
  return 1.0 - k;
}
`;
const RAMP_LINE = 'float tnT = clamp(tnNdl';
const CAST_MAIN = /* glsl */ `
tnSun *= 1.0 - tnCast(vCastWorld, normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz)) * smoothstep(0.0, max(uToonWrap.z, 1e-4), tnNdl);
float tnT = clamp(tnNdl`;
const LIT_PARS = /* glsl */ `
uniform float uLit;
`;
const LIT_LINE = '#include <tonemapping_fragment>';

const swap = (source: string, from: string, to: string): string => {
  if (!source.includes(from)) throw new Error(`toon extras: ${from} not found in the shader`);
  return source.replace(from, to);
};

/** Wraps what a material's onBeforeCompile does, and its program's key. */
function wrap(material: Material, key: string, change: (shader: WebGLProgramParametersWithUniforms) => void): void {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    change(shader);
  };
  const was = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${was()}-${key}`;
}

/** A light of its own: `colour` is added (linear), times `value` (0 .. 1). */
export function withLit(material: Material, colour: string): { value: number } {
  const lit = { value: 0 };
  wrap(material, `lit ${colour}`, (shader) => {
    shader.uniforms.uLit = lit;
    shader.fragmentShader = LIT_PARS + swap(shader.fragmentShader, LIT_LINE, `gl_FragColor.rgb += uLit * ${colour} * (0.35 + gl_FragColor.rgb);\n${LIT_LINE}`);
  });
  return lit;
}

/** Shadows of things on it: set them with the function that comes back. `soft`: how soft their edge is (m). */
export function withCasters(material: Material, soft: () => number): (casters: readonly Caster[]) => void {
  const a = { value: Array.from({ length: MOST_CASTERS }, () => new Vector4()) };
  const b = { value: Array.from({ length: MOST_CASTERS }, () => new Vector4()) };
  wrap(material, 'casters', (shader) => {
    shader.uniforms.uCastA = a;
    shader.uniforms.uCastB = b;
    shader.vertexShader = VERTEX_PARS + swap(shader.vertexShader, '#include <begin_vertex>', VERTEX_MAIN);
    shader.fragmentShader = FRAGMENT_PARS + swap(shader.fragmentShader, RAMP_LINE, CAST_MAIN);
  });
  return (casters) => {
    a.value.forEach((v, i) => {
      const c = casters[i];
      v.set(c?.ax ?? 0, c?.ay ?? 0, c?.az ?? 0, c?.r ?? 0);
      b.value[i].set(c?.bx ?? 0, c?.by ?? 0, c?.bz ?? 0, soft());
    });
  };
}
