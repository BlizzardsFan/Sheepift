// A blast of wind over the meadow, from one spot outwards: the grass and the flowers bend away from
// it as its front passes. Only on the first level (the shaders have it behind a define, so without
// it they are the same programs as before; which level has it: src/levels/rules.ts). src/burst/wind.ts sets it.
import { Vector4 } from 'three';
import { rulesHere } from '../levels/rules';

export const blastUniforms = {
  /** The spot (x, z), how far its front is (m; below 0: not yet), how hard (0: none). */
  uBlast: { value: new Vector4(0, 0, -1, 0) },
  /** How long the strong part behind the front is (m), what blows on after it (share), game time, the grass lighter as it bends (most in the front itself). */
  uBlastTail: { value: new Vector4(4, 0.3, 0, 0.4) },
};

/** Are the shaders to have it? */
export const blastDefines = (): Record<string, string> => (rulesHere().blast ? { LEVEL_BLAST: '' } : {});

/** Which way and how far (about 0 .. 1) the grass at a point is bent. GLSL: ASCII only. */
export const blastPars = /* glsl */ `
#ifdef LEVEL_BLAST
uniform vec4 uBlast;      // xy = where it comes from, z = how far its front is (m), w = how hard
uniform vec4 uBlastTail;  // length of the strong part (m), what blows on after it (share), game time, lighter tips
vec2 grassBlast(vec2 root, float own) {
  vec2 d = root - uBlast.xy;
  float r = length(d);
  float behind = uBlast.z - r;
  if (uBlast.w <= 0.0 || behind <= 0.0) return vec2(0.0);
  float k = smoothstep(0.0, 0.7, behind) * (exp(-behind / max(uBlastTail.x, 1e-3))
    + uBlastTail.y * (0.65 + 0.35 * sin(uBlastTail.z * 19.0 - r * 1.1 + own * 4.0)));
  return d / max(r, 1e-3) * uBlast.w * min(k, 1.15);
}
// How bright the front is as it passes (0 .. 1).
float grassCrest(vec2 root) {
  float behind = uBlast.z - length(root - uBlast.xy);
  if (uBlast.w <= 0.0 || behind <= 0.0) return 0.0;
  return smoothstep(0.0, 0.5, behind) * exp(-behind / (0.34 * max(uBlastTail.x, 1e-3)));
}
#endif
`;
