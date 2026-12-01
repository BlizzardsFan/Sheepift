// GLSL for the wool counter: the paper tag it is written on, the cut-out parts on and around it
// (the wool, the tape, their shade) and the hand-written digits.
// ASCII only in this whole file (tests/glsl-ascii.test.ts).

/** The tag and the digits: a flat quad, `vP` = the place on it in counter pixels from its middle. */
export const counterVertex = /* glsl */ `
uniform vec2 uQuad;   // size of the quad, counter pixels
varying vec2 vUv;
varying vec2 vP;
void main() {
  vUv = uv;
  vP = (uv - 0.5) * uQuad;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * The tag: a picture of a paper tag whose two ends keep their shape while the plain paper
 * between them is as long as the number needs, and under it a soft coloured shadow on the sheet.
 */
export const tagFragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uSize;         // the tag as drawn: width (string and all), height
uniform vec3 uCaps;         // left end, right end, and the whole picture's own width, all at this height
uniform vec3 uTint;
uniform vec3 uShadowColor;
uniform vec4 uShadow;       // offset x, y (up), softness, strength
varying vec2 vP;

// Where a place on the drawn tag is in the picture.
vec2 tgUv(vec2 p) {
  float x = p.x + uSize.x * 0.5;
  float mid = max(uSize.x - uCaps.x - uCaps.y, 1e-3);
  float own = uCaps.z - uCaps.x - uCaps.y;
  float u = x < uCaps.x ? x : (x > uSize.x - uCaps.y ? uCaps.z - (uSize.x - x) : uCaps.x + (x - uCaps.x) * own / mid);
  return vec2(u / uCaps.z, p.y / uSize.y + 0.5);
}
float tgInside(vec2 uv) {
  return step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
}
float tgCover(vec2 p, float bias) {
  vec2 uv = tgUv(p);
  return texture2D(uMap, uv, bias).a * tgInside(uv);
}

void main() {
  vec2 uv = tgUv(vP);
  vec4 paper = texture2D(uMap, uv);
  float cover = paper.a * tgInside(uv);

  // The shadow: the tag's own outline, moved and blurred (a ring of taps and the middle).
  float shade = tgCover(vP - uShadow.xy, 2.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    shade += tgCover(vP - uShadow.xy + vec2(cos(a), sin(a)) * uShadow.z * 0.75, 1.5);
  }
  shade = shade / 9.0 * uShadow.w;

  float alpha = cover + shade * (1.0 - cover);
  vec3 rgb = (paper.rgb * uTint * cover + uShadowColor * shade * (1.0 - cover)) / max(alpha, 1e-4);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(rgb, alpha);
  #include <colorspace_fragment>
}
`;

/** A cut-out picture on a quad. Also drawn many at a time (the wisps), so it knows about instances. */
export const partVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

/**
 * The picture as it is, tinted; or, with uFlat.a = 1, only its outline filled with one colour and
 * blurred by uBlur mip levels: the shade it throws on what is under it.
 */
export const partFragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uTint;
uniform vec4 uFlat;       // colour, and how much of it (0 = the picture, 1 = a flat shape)
uniform float uBlur;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(uMap, vUv, uBlur);
  float a = t.a * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(t.rgb * uTint, uFlat.rgb, uFlat.a), a);
  #include <colorspace_fragment>
}
`;

/**
 * One wheel of the number. The atlas holds the ten digits side by side; the wheel shows `from`
 * pushed up and out by `to` coming from below.
 */
export const wheelFragment = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uInk;
uniform vec3 uWheel;   // from, to (0..9, below 0 = blank), roll 0..1
varying vec2 vUv;

float whFace(float index, vec2 uv) {
  float inside = step(0.0, index) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec2 at = vec2((max(index, 0.0) + clamp(uv.x, 0.02, 0.98)) / 10.0, clamp(uv.y, 0.0, 1.0));
  return texture2D(uAtlas, at).a * inside;
}

void main() {
  // A step is a short slide with a change-over, not a whole cell's travel: the digit leaving
  // goes up and thins out, the one coming rises into place, and neither leaves the cell.
  float roll = uWheel.z;
  float travel = 0.5;
  float come = smoothstep(0.1, 0.75, roll);
  float a = whFace(uWheel.x, vec2(vUv.x, vUv.y - roll * travel)) * (1.0 - come)
          + whFace(uWheel.y, vec2(vUv.x, vUv.y + (1.0 - roll) * travel)) * come;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uInk, min(a, 1.0));
  #include <colorspace_fragment>
}
`;
