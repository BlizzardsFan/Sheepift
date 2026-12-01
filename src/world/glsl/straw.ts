// GLSL for the straw and the boards laid over the ground (tune `straw`; ../yard.ts has the
// uniforms). ASCII only in this whole file (tests/glsl-ascii.test.ts).
//
// Straw lies on the ground in armfuls, each thrown down its own way: three lays of long thin
// strokes, and soft noise says which is on top where. It is cut paper like everything else: a
// flat gold, pale strands and dark gaps as two more tones, no gloss. Where feet go (along the
// boards, and in a few patches) it is pressed darker and flatter.
// The boards are a frame all round, a little inside the map's edge, and two walks that cross:
// short boards side by side across each, a gap between them, two nails at each end, each cut by
// hand a little short and askew. Beyond the frame the bare ground runs out into the ragged edge
// as before, a little straw blown over it.
// Where the straw has got to is grStrawIn (./turf.ts levelsPars), which every shader that reads
// the grass knows too: nothing grows under it.

/** Goes in front of the ground's fragment shader, after levelsPars and the noise. */
export const strawPars = /* glsl */ `
uniform vec4 uStrawColor;   // rgb = the straw, a = how far pale strands and dark gaps are taken (0..1)
uniform vec4 uStrawLight;   // rgb = its pale strands, a = a strand's length (m)
uniform vec4 uStrawDark;    // rgb = the gaps between strands, and straw trodden flat; a = a strand's thickness (m)
uniform vec4 uStrawLie;     // x = an armful (m), y = tone from one to the next (share), z = how dark where it is trodden (0..1), w = how far from the boards that reaches (m)
uniform vec4 uStrawFrame;   // x = the frame's outer edge is this far inside the map's edge (m), y = its width (m), z = half a walk's width (m), w = a board and its gap (m)
uniform vec4 uStrawCross;   // xy = where the two walks cross (m), z = the gap either side of a board (m), w = tone from board to board (share)
uniform vec4 uStrawBoard;   // rgb = a board, a = the dry brush along it (share)
uniform vec4 uStrawGap;     // rgb = between the boards and the nails, a = how much of the straw has drifted over the boards and the ground outside (0..1)
uniform float uStrawBits;   // loose straws lying on top (0..1)
uniform vec3 uStrawShade;   // in a shadow the straw and the boards are multiplied by this ...
uniform vec3 uStrawShadeAdd;   // ... and this is added (linear)
uniform vec4 uStrawBlown;   // how much of the straw blown over the bare ground outside the frame there is on each side: x = left, y = right, z = back, w = front (1 = all, 0 = bare soil)
uniform vec4 uStrawEdge;    // x = the pale line along a board's far edge (0..1), y = its width (m), z = a board's shadow on the straw (0..1), w = how far it falls (m)

// One lay of straw: strands along "dir", 0..1 (low = a gap, high = a pale strand).
float swLay(vec2 q, vec2 dir, float salt, float px, float bend) {
  vec2 r = vec2(dot(q, dir), dot(q, vec2(-dir.y, dir.x)) + bend);
  vec2 f = vec2(1.0 / uStrawLight.a, 1.0 / uStrawDark.a);
  float v = grNoise(r * f + salt);
  // (finer strands among them, left out where they would be smaller than a pixel)
  float fine = 1.0 - smoothstep(0.2, 0.45, px * f.y * 2.3);
  return mix(v, 0.55 * v + 0.45 * grNoise(r * f * vec2(1.7, 2.3) + salt * 3.0 + 9.0), fine);
}

// Loose straws lying on top: one to a cell of a grid, each somewhere in its cell, turned any way.
// Returns how much of the pixel one covers.
float swBit(vec2 q, float cell, float salt, float px) {
  vec2 g = q / cell;
  vec2 c = floor(g);
  vec4 h = grHash42(c + salt);
  vec2 d = (g - c - 0.3 - 0.4 * h.xy) * cell;
  float a = h.z * 3.1416;
  vec2 dir = vec2(cos(a), sin(a));
  float halfLen = cell * (0.12 + 0.16 * h.w);
  float t = clamp(dot(d, dir), -halfLen, halfLen);
  return clamp((0.014 - length(d - dir * t)) / px + 0.5, 0.0, 1.0);
}

// The straw's colour at a spot (q = the spot moved by the seed); trod = how flat it is trodden, 0..1.
vec3 swStraw(vec2 q, float px, float trod) {
  vec2 a = q / uStrawLie.x;
  float pickA = grNoise(a + 3.0);
  float pickB = grNoise(a * 0.73 + 59.0);
  float onA = smoothstep(0.47, 0.53, pickA);
  float onB = smoothstep(0.55, 0.61, pickB);
  // (no strand is quite straight)
  float bend = (grNoise(a * 1.7 + 91.0) - 0.5) * 0.08 * uStrawLie.x;
  float s = 0.0;
  if ((1.0 - onA) * (1.0 - onB) > 0.0) s += (1.0 - onA) * (1.0 - onB) * swLay(q, vec2(0.978, 0.208), 0.0, px, bend);
  if (onA * (1.0 - onB) > 0.0) s += onA * (1.0 - onB) * swLay(q, vec2(0.469, 0.883), 31.0, px, bend);
  if (onB > 0.0) s += onB * swLay(q, vec2(0.788, -0.616), 67.0, px, bend);
  // three tones of paper: the flat gold, pale strands on it, dark gaps in it
  float pale = smoothstep(0.6, 0.68, s);
  float gap = 1.0 - smoothstep(0.3, 0.38, s);
  float much = uStrawColor.a * (1.0 - 0.6 * trod);
  vec3 col = uStrawColor.rgb * (1.0 + uStrawLie.y * (grNoise(a * 0.55 + 23.0) + 0.5 * (pickA + pickB) - 1.0));
  col = mix(col, uStrawLight.rgb, pale * much);
  col = mix(col, uStrawDark.rgb, gap * much * 0.75);
  return mix(col, uStrawDark.rgb, uStrawLie.z * trod);
}

// How deep a spot is inside the board it lies on, metres: negative in the gap round it, -1000
// off the boards. h = that board's random numbers; at = where on the board (x = along the walk
// from the board's middle, y = along the board from its middle, z = half the board's length, w = how far the board is down, 0..1).
// "front": the straw has got to x = front, and a board goes down as it passes.
float swBoardIn(vec2 p, float front, out vec4 h, out vec4 at) {
  h = vec4(0.5);
  at = vec4(0.0);
  vec2 outer = uMapHalf - uStrawFrame.x;
  vec2 m = outer - abs(p);                 // metres inside the frame's outer edge, each way
  float near = min(m.x, m.y);
  if (near < 0.0) return -1000.0;
  float wide = uStrawFrame.y;
  float pitch = uStrawFrame.w;
  vec2 c = p - uStrawCross.xy;
  float along;
  float across;
  float halfW;
  float salt;
  float cut;
  float sideX = 0.0;                       // a board that lies along x at one place: where
  if (near < wide) {
    // the frame: mitred at the corners
    bool side = m.x < m.y;
    along = side ? p.y : p.x;
    across = near - 0.5 * wide;
    halfW = 0.5 * wide;
    salt = side ? (p.x > 0.0 ? 3.0 : 5.0) : (p.y > 0.0 ? 7.0 : 11.0);
    cut = abs(m.x - m.y) * 0.7071 - uStrawCross.z;
    sideX = side ? sign(p.x) * (outer.x - halfW) : 0.0;
  } else if (abs(c.y) < uStrawFrame.z) {
    // the walk along x, from one side of the frame to the other
    along = p.x;
    across = c.y;
    halfW = uStrawFrame.z;
    salt = 13.0;
    cut = near - wide - uStrawCross.z;
  } else if (abs(c.x) < uStrawFrame.z) {
    // the walk along z: it stops at the other one
    along = p.y;
    across = c.x;
    halfW = uStrawFrame.z;
    salt = 17.0;
    cut = min(near - wide, abs(c.y) - uStrawFrame.z) - uStrawCross.z;
    sideX = uStrawCross.x;
  } else {
    return -1000.0;
  }
  float i = floor(along / pitch);
  h = grHash42(vec2(i, salt));
  float u = along - (i + 0.5) * pitch;
  // a board goes down as the front passes its middle, each a little out of turn, growing from its middle
  float midX = salt == 13.0 || salt == 7.0 || salt == 11.0 ? (i + 0.5) * pitch : sideX;
  float down = clamp((midX - front) / 1.4 - 0.5 * h.w, 0.0, 1.0);
  float grown = down * down * (3.0 - 2.0 * down);
  // cut by hand: a little short, one end more than the other, and not quite square to the walk
  float halfLen = halfW - 0.02 - 0.07 * h.y;
  float shift = (h.z - 0.5) * 0.07;
  float uu = u + (across - shift) * (h.x - 0.5) * 0.05;
  float inside = min(0.5 * pitch * grown - uStrawCross.z * (0.6 + 0.8 * h.w) - abs(uu), halfLen * grown - abs(across - shift));
  at = vec4(uu, across - shift, halfLen, grown);
  return min(inside, cut);
}
`;

/**
 * In the ground's fragment shader after the surface (tfCol, tfTop, tfShort) and before the
 * paving, which lies over it. Reads grP, grQ, grPx.
 */
export const strawMain = /* glsl */ `
float swLies = 0.0;   // how much of this pixel is straw or a board (for the shade it takes)
if (uStraw.x > 0.0 && uTilePadsAll < 0.5) {
  float swIn = grStrawIn(grP);
  if (swIn > -0.2) {
    // the front is ragged: straw thrown down ahead of itself
    float swCov = uStraw.z > 0.5 ? 1.0 : clamp((swIn - 0.1 - 0.5 * grNoise(grQ * vec2(1.3, 2.7) + 7.0) - 0.25 * grNoise(grQ * vec2(4.0, 9.0) + 19.0)) / grPx + 0.5, 0.0, 1.0);
    if (swCov > 0.0) {
      float swFront = uStraw.z > 0.5 ? -1000.0 : uStraw.y;
      vec2 swM = uMapHalf - uStrawFrame.x - abs(grP);
      float swEdge = min(swM.x, swM.y);                         // metres inside the frame's outer edge
      vec2 swC = abs(grP - uStrawCross.xy) - uStrawFrame.z;
      float swOff = min(min(swC.x, swC.y), swEdge - uStrawFrame.y);   // metres from the nearest board, on the straw
      float swDrift = grNoise(grQ * 0.9 + 41.0);
      float swBlot = grNoise(grQ * 0.33 + 77.0);
      // beyond the frame: the bare ground, a little straw blown over it near the boards
      vec3 swCol = tfLook(0.0, grP, grQ, grPx);
      float swOut = 1.0 - clamp(swEdge / grPx + 0.5, 0.0, 1.0);
      if (swOut > 0.0) {
        float swBlown = uStrawGap.a * smoothstep(0.42, 0.6, swDrift + 0.25 * (1.0 + swEdge / max(uStrawFrame.x, 1e-3)) - 0.2);
        // (on that side: the nearer edge of the frame says which)
        swBlown *= swM.x < swM.y ? (grP.x < 0.0 ? uStrawBlown.x : uStrawBlown.y) : (grP.y < 0.0 ? uStrawBlown.z : uStrawBlown.w);
        if (swBlown > 0.0) swCol = mix(swCol, swStraw(grQ, grPx, 0.3), swBlown);
      }
      if (swOut < 1.0) {
        // the straw: trodden along the boards and in a few patches
        float swTrod = max((1.0 - smoothstep(0.0, uStrawLie.w, swOff + (swDrift - 0.5) * uStrawLie.w)) * 0.8, smoothstep(0.62, 0.8, swBlot) * 0.7);
        vec3 swIs = swStraw(grQ, grPx, clamp(swTrod, 0.0, 1.0));
        // (loose straws on top, fewer where it is trodden)
        float swBits = max(swBit(grQ, 0.55, 0.0, grPx), swBit(grQ + 3.7, 0.83, 40.0, grPx));
        swIs = mix(swIs, uStrawLight.rgb, uStrawBits * swBits * (1.0 - 0.5 * swTrod));
        // ... and the boards on it
        vec4 swH;
        vec4 swAt;
        float swBoard = swBoardIn(grP, swFront, swH, swAt);
        vec4 swH2;
        vec4 swAt2;
        vec2 swFall = uStrawEdge.w * vec2(0.5, 1.0);
        float swShade = clamp(swBoardIn(grP - swFall, swFront, swH2, swAt2) / grPx + 0.5, 0.0, 1.0);
        swIs *= 1.0 - uStrawEdge.z * swShade;
        if (swBoard > -1.0) {
          float swOn = clamp(swBoard / grPx + 0.5, 0.0, 1.0);
          vec3 swWood = uStrawBoard.rgb * (1.0 + uStrawCross.w * (swH.x - 0.5) * 2.0);
          // (dry brush along the board, and a darker end here and there)
          float swGrainFine = 1.0 - smoothstep(0.2, 0.45, grPx * 30.0);
          swWood *= 1.0 + uStrawBoard.a * (grNoise(vec2(swAt.y * 1.9 + swH.y * 50.0, swAt.x * 13.0 + swH.z * 50.0)) + swGrainFine * (grNoise(vec2(swAt.y * 4.3 + swH.z * 50.0, swAt.x * 30.0 + swH.y * 50.0)) - 0.5) - 0.5);
          // (two nails at each end)
          float swNail = length(vec2(abs(swAt.x) - 0.09, abs(swAt.y) - (swAt.z - 0.13)));
          swWood = mix(swWood, uStrawGap.rgb, 0.8 * (1.0 - clamp((swNail - 0.028) / grPx + 0.5, 0.0, 1.0)));
          // (the pale core of the paper along the edge away from the camera and to the left)
          float swFar = clamp(swBoardIn(grP + uStrawEdge.y * vec2(-0.6, -1.0), swFront, swH2, swAt2) / grPx + 0.5, 0.0, 1.0);
          swWood = mix(swWood, swWood * 0.3 + vec3(0.7), uStrawEdge.x * (1.0 - swFar));
          // (straw drifted over the boards from their edges)
          float swNearEdge = 1.0 - smoothstep(0.0, 0.5, min(-swOff, swEdge));
          float swOver = step(1e-3, uStrawGap.a) * smoothstep(0.5, 0.53, swDrift + 0.42 * swNearEdge - 0.6 + 0.4 * uStrawGap.a + 0.12 * (grNoise(grQ * vec2(2.1, 6.0) + 63.0) - 0.5));
          swWood = mix(swWood, uStrawLight.rgb, uStrawGap.a * uStrawBits * swBits * smoothstep(0.3, 0.5, swDrift + 0.35 * swNearEdge - 0.1));
          // between the boards the gap is dark; where a board is not down yet the straw shows
          vec3 swUnder = mix(swIs, uStrawGap.rgb, 0.75 * swAt.w * (1.0 - swOver));
          swIs = mix(swUnder, mix(swWood, swIs, swOver), swOn);
        }
        swCol = mix(swIs, swCol, swOut);
      }
      tfCol = mix(tfCol, swCol, swCov);
      swLies = swCov * (1.0 - swOut);
      if (swCov > 0.5) {
        tfTop = 0.0;
        tfShort = 0.0;
      }
    }
  }
}
`;
