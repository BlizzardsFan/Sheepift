// Things that stand in the grass (the first level's cushion and plates): no blade and no flower
// stands up through them. The blades and the flowers give their materials here; whoever puts a
// thing down says where (keepClear). Until somebody does, the materials are compiled without it.
import { Vector4 } from 'three';
import type { ShaderMaterial } from 'three';

/** A round thing on the map, metres. `soft`: the grass gets short over this much of its rim, inwards. */
export interface UnderSpot {
  x: number;
  z: number;
  r: number;
  soft: number;
}

/** As many spots as the shaders can hold (GRASS_UNDER_MOST there). */
export const UNDER_MOST = 8;

const spots = { value: Array.from({ length: UNDER_MOST }, () => new Vector4()) };
const materials: ShaderMaterial[] = [];
let on = false;

const define = (material: ShaderMaterial): void => {
  material.defines = { ...material.defines, GRASS_UNDER: '' };
  material.needsUpdate = true;
};

/** This material's shader knows the spots (its vertex shader has the GRASS_UNDER lines). */
export function growsRound(material: ShaderMaterial): void {
  material.uniforms.uGrassUnder = spots;
  materials.push(material);
  if (on) define(material);
}

/** Where things stand now (at most UNDER_MOST of them). */
export function keepClear(things: readonly UnderSpot[]): void {
  if (!on && things.length === 0) return;
  if (!on) {
    on = true;
    materials.forEach(define);
  }
  spots.value.forEach((v, i) => {
    const t = things[i];
    if (t) v.set(t.x, t.z, t.r, t.soft);
    else v.set(0, 0, 0, 1);
  });
}

// ASCII only (tests/glsl-ascii.test.ts).
export const underPars = /* glsl */ `
#ifdef GRASS_UNDER
uniform vec4 uGrassUnder[${UNDER_MOST}];   // things standing in the grass: xy = the middle (m), z = radius (m; 0 = none), w = its soft rim (m)
float grUnder(vec2 p) {
  float k = 1.0;
  for (int i = 0; i < ${UNDER_MOST}; i++) {
    vec4 t = uGrassUnder[i];
    if (t.z > 0.0) k *= smoothstep(t.z - t.w, t.z, distance(p, t.xy));
  }
  return k;
}
#endif
`;
