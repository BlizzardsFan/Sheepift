// The wool gives way under the title sheep's ears. Its head sits in its wool, so an ear that
// lies back along the wool would be in it: round each ear the wool is pressed down, to under
// the ear (a hollow the ear lies in), softly, and it comes up again when the head goes in.
//
// This is a step added to the vertex shader of this one sheep's wool (and of the short fleece
// under it): the meadow's sheep are drawn by other materials and are not touched.
import { Matrix4, Vector3, Vector4 } from 'three';
import type { Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';

// GLSL: ASCII only.
const PARS = /* glsl */ `
uniform mat4 uHollowTo;
uniform mat4 uHollowBack;
uniform vec3 uHollowAt[2];
uniform vec4 uHollowSize;
uniform vec2 uHollowBy;
`;
// (in the head's own space, z out of the wool: within an oval round the ear, seen from in front,
// whatever is higher than the floor under the ear is brought down towards it - all the way at
// the ear, not at all at the rim, with no edge)
const STEP = /* glsl */ `
{
  vec3 hollowQ = (uHollowTo * vec4(transformed, 1.0)).xyz;
  for (int hollowI = 0; hollowI < 2; hollowI++) {
    vec2 hollowD = (hollowQ.xy - uHollowAt[hollowI].xy) / uHollowSize.xy;
    float hollowL = dot(hollowD, hollowD);
    float hollowFloor = uHollowAt[hollowI].z - uHollowSize.z;
    if (hollowL < 1.0 && hollowQ.z > hollowFloor) {
      float hollowW = uHollowBy[hollowI] * (1.0 - hollowL) * (1.0 - hollowL);
      hollowQ.z -= min(1.0, hollowW * uHollowSize.w) * (hollowQ.z - hollowFloor);
    }
  }
  transformed = (uHollowBack * vec4(hollowQ, 1.0)).xyz;
}
`;
const ANCHOR = '#include <project_vertex>';

export interface WoolSocket {
  /**
   * `toHead`: from the wool's own space to the head's (metres at size 1; z out of the wool). The
   * two ears' middles in the head's space; the hollow: half as long and half as wide as this
   * (along the ear, across it), its floor this far under the ear; and how much of it there is
   * for each ear (0 .. 1).
   */
  set(toHead: Matrix4, left: Vector3, right: Vector3, long: number, wide: number, under: number, byLeft: number, byRight: number): void;
}

/** Add the hollows to these materials (the wool's, the short fleece's): before they are first drawn. */
export function makeWoolSocket(materials: readonly Material[]): WoolSocket {
  const uniforms = {
    uHollowTo: { value: new Matrix4() },
    uHollowBack: { value: new Matrix4() },
    uHollowAt: { value: [new Vector3(), new Vector3()] },
    // (w: how soon the middle of the hollow is all the way down: 2 = from half way to the rim on)
    uHollowSize: { value: new Vector4(1, 1, 0, 2) },
    uHollowBy: { value: new Float32Array(2) },
  };
  for (const material of materials) {
    const base = material.onBeforeCompile;
    const key = material.customProgramCacheKey;
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
      base.call(material, shader, renderer);
      if (!shader.vertexShader.includes(ANCHOR)) throw new Error(`title wool: ${ANCHOR} not found in the shader`);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = PARS + shader.vertexShader.replace(ANCHOR, `${STEP}${ANCHOR}`);
    };
    material.customProgramCacheKey = () => `${key.call(material)}-title-hollow`;
    material.needsUpdate = true;
  }
  return {
    set(toHead, left, right, long, wide, under, byLeft, byRight) {
      uniforms.uHollowTo.value.copy(toHead);
      uniforms.uHollowBack.value.copy(toHead).invert();
      uniforms.uHollowAt.value[0].copy(left);
      uniforms.uHollowAt.value[1].copy(right);
      uniforms.uHollowSize.value.set(Math.max(1e-4, long), Math.max(1e-4, wide), under, 2);
      uniforms.uHollowBy.value[0] = byLeft;
      uniforms.uHollowBy.value[1] = byRight;
    },
  };
}
