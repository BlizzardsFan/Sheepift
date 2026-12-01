// GLSL for the shared toon shading of trees, sheep and clouds. ASCII only in this whole file
// (tests/glsl-ascii.test.ts).

/** Goes in front of the vertex shader. */
export const toonVertexPars = /* glsl */ `
attribute float puffCrease;   // 0 in the open .. 1 in the valley between two clumps
attribute vec3 puffUnit;      // position in a lump of half size 1 (both are 0 when the geometry is not a puff)
uniform vec4 uToonRound;      // xyz = stretch of the whole lump's normal, w = how much of it is mixed in
uniform vec4 uToonDeep;       // darker: in valleys (strength), deep inside the lump (strength, from and to in lump radii)
uniform vec3 uToonUnder;      // darker: low on the lump (strength, from and to in lump heights, -1 = bottom, 1 = top)
varying float vToonShade;     // how far down the ramp this point is pushed
#ifdef TN_SUN
varying vec3 vToonWorld;      // where this point is in the world (for the cloud shadows)
#endif
`;

/**
 * Goes after project_vertex: the point in the world, from where it ended up in view space
 * (whatever moved it before). Only with the sun look (TN_SUN); without it the program is the
 * one from before the sun look, to the letter.
 */
export const toonVertexWorld = /* glsl */ `
#ifdef TN_SUN
vToonWorld = (inverse(viewMatrix) * vec4(mvPosition.xyz, 1.0)).xyz;
#endif
`;

/**
 * Goes after beginnormal_vertex. Mixes the normal of the single clump with the normal of the
 * whole lump (the direction from its middle): high = one mass, low = a bag of balls. And adds
 * up the shade that does not come from the sun: valleys, pockets and the underside are darker.
 */
export const toonVertexNormal = /* glsl */ `
float tnReach = length(puffUnit);
vToonShade = puffCrease * uToonDeep.x
  + (1.0 - smoothstep(uToonDeep.z, uToonDeep.w, tnReach)) * uToonDeep.y
  + (1.0 - smoothstep(uToonUnder.y, uToonUnder.z, puffUnit.y)) * uToonUnder.x;
if (uToonRound.w > 0.0 && tnReach > 1e-5) {
  objectNormal = normalize(mix(objectNormal, normalize(puffUnit * uToonRound.xyz), uToonRound.w));
}
`;

/** Goes in front of the fragment shader. */
export const toonFragmentPars = /* glsl */ `
uniform vec3 uToonLight;   // the three colours, from the sunny side to the shade
uniform vec3 uToonMid;
uniform vec3 uToonDark;
uniform vec4 uToonRamp;    // dark|mid border, mid|light border, softness of both, light left in a cast shadow
uniform vec3 uToonWrap;    // half-lambert scale and offset, width of the fade-in of cast shadow past the terminator
uniform vec2 uToonOwn;     // this material's own ramp: softness times the shared one, shift of the ramp position
varying float vToonShade;
// The drifting cloud shadows of the sun look (src/world/sun.ts cloudOnThings): the ground shadow
// layer (a = cloud), the ground rectangle it covers, strength (0 = off) and the height above
// which nothing is shaded (the clouds themselves, things in the hand near the camera). Only
// compiled in with the sun look on (TN_SUN).
#ifdef TN_SUN
uniform sampler2D uCloudShade;
uniform vec4 uCloudShadeAt;
varying vec3 vToonWorld;
#endif
`;

/**
 * Replaces #include <opaque_fragment>. `normal`, `reflectedLight` and `diffuseColor` are three's.
 * three has already worked out the sun and its shadow for a Lambert surface; all that is taken
 * from it is how much of the sun gets through (1 = open, 0 = in a cast shadow). The colour is
 * one of our three, picked by the angle to the sun, so the light strengths in tune do not
 * change it and the sunny side shows its hex exactly.
 */
export const toonFragmentMain = /* glsl */ `
float tnNdl = 1.0;
float tnSun = 1.0;
#if NUM_DIR_LIGHTS > 0
  tnNdl = dot(normal, directionalLights[0].direction);
  vec3 tnOpen = max(tnNdl, 0.0) * directionalLights[0].color * RECIPROCAL_PI * diffuseColor.rgb;
  float tnOpenSum = dot(tnOpen, vec3(1.0));
  if (tnOpenSum > 1e-4) tnSun = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / tnOpenSum, 0.0, 1.0);
  // Facing away from the sun three reports no light at all, shadow or not; fade the cast shadow
  // in over a short stretch so the terminator shows no seam.
  tnSun = mix(1.0, tnSun, smoothstep(0.0, max(uToonWrap.z, 1e-4), tnNdl));
#endif
#ifdef TN_SUN
if (uCloudShadeAt.z > 0.0) {
  float tnCloud = texture2D(uCloudShade, vToonWorld.xz / uCloudShadeAt.xy + 0.5).a;
  tnSun *= 1.0 - uCloudShadeAt.z * tnCloud * (1.0 - smoothstep(uCloudShadeAt.w - 1.0, uCloudShadeAt.w, vToonWorld.y));
}
#endif
// Half-lambert three-colour ramp, adapted from hoshi-no-tani (MIT, see THIRD-PARTY-NOTICES.md):
// the cast shadow scales the light before the ramp, so shade changes colour instead of going black.
float tnT = clamp(tnNdl * uToonWrap.x + uToonWrap.y, 0.0, 1.0);
tnT *= mix(uToonRamp.w, 1.0, tnSun);
tnT -= vToonShade;
tnT += uToonOwn.y;
float tnSoft = uToonRamp.z * uToonOwn.x;
float tnA = smoothstep(uToonRamp.x - tnSoft, uToonRamp.x + tnSoft, tnT);
float tnB = smoothstep(uToonRamp.y - tnSoft, uToonRamp.y + tnSoft, tnT);
gl_FragColor = vec4(mix(mix(uToonDark, uToonMid, tnA), uToonLight, tnB), 1.0);
// A material that asks for it (define TN_TINT) and has instance colours: each instance's colour
// multiplies the three. (three defines USE_INSTANCING_COLOR for the vertex shader only; here it is
// USE_COLOR, and vColor is the instance's colour.)
#if defined( TN_TINT ) && defined( USE_COLOR )
gl_FragColor.rgb *= vColor.rgb;
#endif
`;
