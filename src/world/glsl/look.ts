// GLSL for the surface of the ground: what bare soil looks like, and what grass of each level
// looks like. ASCII only in this whole file (tests/glsl-ascii.test.ts).
// Ground is gone over in short strokes, one per grid cell, wide where the brush is set down and
// running out to a point, each lighter or darker than what is under it. Flowers are dots in a
// jittered grid, faded out before a dot is smaller than a pixel.
//
// This file is the whole of "how the surface is painted", and nothing else knows it: the one
// way in is
//   vec3 tfLook(float level, vec2 p, vec2 q, float px)
// level 0 = soil, 1 .. = grass of that level; p = the spot on the ground (metres), q = the same
// moved by the seed (for noise), px = metres per pixel there. Where the sheets of grass end and
// how many lie on a spot is ./turf.ts, which calls tfLook for the two levels that meet at a
// pixel; the piece of grass in hand (src/cut) goes through the same call. To paint the ground
// another way, replace this file (../turf.ts fills in its uniforms from the soil and grass
// groups of tune).
// Nothing reads the time or the camera: every mark is fixed to the ground.

/** Looks are defined for soil (0) and grass levels 1 .. TURF_LOOKS - 1; higher stacks look like the last. */
export const TURF_LOOKS = 5;

/** Goes in front of a fragment shader, after grHash42 / grNoise (./ground.ts noiseGlsl). */
export const lookPars = /* glsl */ `
#define TF_LOOKS ${TURF_LOOKS}
uniform vec3 uTurfBase[TF_LOOKS];   // the flat colour of soil, then of grass levels 1 .. 4
uniform vec4 uTurfLay[TF_LOOKS];    // per look: xy = the way its long strokes lie (unit vector on the ground), z = their strength, w = strength of the short marks
uniform vec4 uTurfStreak;      // grass, long strokes: longest (m), spacing across (m), half width (m), how much each one turns (slope)
uniform vec4 uTurfStreakMix;   // shortest as a share of the longest, share of cells with a stroke, share of those that are light, edge softness (0..1)
uniform vec4 uSoilStreak;      // the same two for the soil
uniform vec4 uSoilStreakMix;
uniform vec4 uTurfTick;        // short marks: cell (m), dark tick length (m), pale dab length (m), how much each one turns (slope)
uniform vec4 uTurfTickMix;     // tick half width (m), dab half width (m), share of marks that are pale dabs, shortest as a share
uniform vec4 uTurfTickShare;   // share of cells with a short mark, for grass levels 1 .. 4
uniform vec3 uTurfTint[4];     // what a mark multiplies the colour under it by: long light, long dark, tick, dab
uniform vec3 uSoilTint[2];     // the same for the soil's strokes: light, dark
uniform vec4 uSoilMottle;      // soil: size of its darker and lighter patches (m), their strength, clod cell (m), share of cells with a clod
uniform vec3 uSoilTone[3];     // soil: darker patches, lighter patches, pale clods (the dark ones take the first)
uniform vec2 uSoilCross;       // soil: the brush changes direction by this much from one set of strokes to the next (radians), size of the areas one set covers (m)
uniform vec4 uFlower;          // level 3 up: cell (m), radius of a dot (m), how much smaller a dot can be (0..1), opacity
uniform vec4 uFlowerMix;       // share of cells in flower at level 3, at level 4, share of white dots, share of pink ones (the rest are yellow)
uniform vec3 uFlowerColor[3];  // yellow, pink, white
uniform vec4 uClover;          // level 4: cell (m), radius of one leaf (m), share of cells with a clover, opacity
uniform vec3 uCloverColor[2];  // leaf, the pale mark in its middle
uniform float uTurfSqueeze;    // depth is squeezed by the tilted camera: dots are stretched along z by 1 / this, so they look round

// Brush strokes adapted from blendi-watercolour (MIT, see THIRD-PARTY-NOTICES.md).
// One layer of brush strokes: one stroke for each grid cell, looked for in the 3 x 3 cells
// around. p is in metres with x along the strokes. Each stroke starts wide and runs out to a
// point (taper 1) or keeps its width and only its ends are rounded off (taper 0).
// len / halfW: x for a dark stroke, y for a light one. mixes: shortest length as a share,
// share of cells with a stroke, share that is light, edge softness.
// Returns how much of this pixel a light stroke covers (x) and a dark one (y).
// A stroke thinner than a pixel is drawn a pixel wide and that much fainter, so it never breaks
// up into dashes.
vec2 tfStrokes(vec2 p, vec2 cell, vec2 len, vec2 halfW, float turn, float taper, vec4 mixes, float px, float salt) {
  vec2 id = floor(p / cell);
  vec2 acc = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(float(i), float(j));
      vec4 h = grHash42(c + salt);
      vec4 k = grHash42(c + salt + 41.5);
      if (k.x >= mixes.y) continue;
      float light = step(k.y, mixes.z);
      vec2 q = p - (c + h.xy) * cell;
      float al = q.x / (mix(len.x, len.y, light) * mix(mixes.x, 1.0, h.z));   // 0 where the brush is set down, 1 at the tip
      if (al <= 0.0 || al >= 1.0) continue;
      float off = abs(q.y - (h.w - 0.5) * turn * q.x);
      float w = mix(halfW.x, halfW.y, light) * smoothstep(0.0, 0.2, al) * mix(1.0 - smoothstep(0.8, 1.0, al), 1.0 - al, taper);
      float cov = (1.0 - smoothstep(w * (1.0 - mixes.w) - 0.5 * px, w + 0.5 * px, off)) * min(1.0, 2.0 * w / px);
      acc = max(acc, vec2(light, 1.0 - light) * cov);
    }
  }
  return acc;
}

// Round dots in a jittered grid, flowers or pebbles: a share of the cells holds one. p in cells
// (z already stretched so a dot looks round), cpp = cells per pixel. Returns cover (0..1) and a
// random number of the dot that covers the pixel.
vec2 tfDots(vec2 p, float cpp, float radius, float smaller, float share, float salt) {
  vec2 id = floor(p);
  vec2 best = vec2(0.0, 0.5);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(float(i), float(j));
      vec4 h = grHash42(c + salt);
      if (h.z >= share) continue;
      vec4 k = grHash42(c + salt + 67.5);
      float r = radius * (1.0 - smaller * k.x);
      float cov = clamp((r - length(p - c - h.xy)) / cpp + 0.5, 0.0, 1.0);
      if (cov > best.x) best = vec2(cov, h.w);
    }
  }
  return best;
}

// Clover: three round leaves about a middle, one plant to a share of the cells. Same units as tfDots.
// Returns cover of the leaves (x) and of the pale mark in the middle (y).
vec2 tfClover(vec2 p, float cpp, float leaf, float share, float salt) {
  vec2 id = floor(p);
  vec2 best = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(float(i), float(j));
      vec4 h = grHash42(c + salt);
      if (h.z >= share) continue;
      vec2 q = p - c - 0.2 - 0.6 * h.xy;
      float turn = 6.2832 * h.w;
      float d = 1e9;
      for (int k = 0; k < 3; k++) {
        float a = turn + 2.0944 * float(k);
        d = min(d, length(q - 0.95 * leaf * vec2(cos(a), sin(a))));
      }
      best.x = max(best.x, clamp((leaf - d) / cpp + 0.5, 0.0, 1.0));
      best.y = max(best.y, clamp((0.45 * leaf - length(q)) / cpp + 0.5, 0.0, 1.0));
    }
  }
  return best;
}

// The picture on one sheet: soil (level 0) or grass of a level. p = where on the ground (m),
// q = the same moved by the seed (for noise), px = metres per pixel.
vec3 tfLook(float level, vec2 p, vec2 q, float px) {
  int lv = int(clamp(level, 0.0, float(TF_LOOKS) - 1.0) + 0.5);
  vec3 col = uTurfBase[lv];
  vec4 lay = uTurfLay[lv];
  vec2 along = vec2(dot(p, lay.xy), dot(p, vec2(-lay.y, lay.x)));
  vec2 flat2 = vec2(q.x, q.y * uTurfSqueeze);
  float flatPx = px;   // metres per pixel across; dots are sized against this
  if (lv == 0) {
    // Soil: slow darker and lighter patches; short strokes of a dry brush in three directions,
    // each set only here and there, so they cross and never line up into boards; clods and
    // crumbs, thick in some places and thin in others.
    float m = 0.6 * grNoise(q / uSoilMottle.x + 11.0) + 0.4 * grNoise(q * 2.7 / uSoilMottle.x + 47.0);
    col = mix(col, uSoilTone[0], uSoilMottle.y * (1.0 - smoothstep(0.15, 0.5, m)));
    col = mix(col, uSoilTone[1], uSoilMottle.y * smoothstep(0.5, 0.85, m));
    float fade = (1.0 - smoothstep(0.35, 0.7, px / uSoilStreak.y)) * lay.z;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float ca = cos(uSoilCross.x * fk);
      float sa = sin(uSoilCross.x * fk);
      vec2 dir = vec2(lay.x * ca - lay.y * sa, lay.x * sa + lay.y * ca);
      vec2 sp = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
      float here = smoothstep(0.38, 0.62, grNoise(q / uSoilCross.y + 19.0 * fk + 3.0));
      if (here <= 0.0) continue;
      vec2 hit = tfStrokes(sp, uSoilStreak.xy, uSoilStreak.xx, uSoilStreak.zz, uSoilStreak.w, 0.6, uSoilStreakMix, px, 3.0 + 31.0 * fk) * fade * here;
      col *= mix(vec3(1.0), uSoilTint[0], hit.x);
      col *= mix(vec3(1.0), uSoilTint[1], hit.y);
    }
    float show = smoothstep(0.6, 1.2, 0.2 * uSoilMottle.z / flatPx);
    float thick = uSoilMottle.w * (0.25 + 1.5 * grNoise(q / (0.6 * uSoilMottle.x) + 83.0));
    vec2 clod = tfDots(flat2 / uSoilMottle.z, flatPx / uSoilMottle.z, 0.2, 0.7, thick, 5.0);
    col = mix(col, mix(uSoilTone[2], uSoilTone[0] * 0.85, step(0.45, clod.y)), clod.x * show * lay.w);
    return col;
  }
  float salt = 17.0 * float(lv);
  vec2 hit = tfStrokes(along, uTurfStreak.xy, uTurfStreak.xx, uTurfStreak.zz, uTurfStreak.w, 1.0, uTurfStreakMix, px, salt)
    * (1.0 - smoothstep(0.35, 0.7, px / uTurfStreak.y)) * lay.z;
  col *= mix(vec3(1.0), uTurfTint[0], hit.x);
  col *= mix(vec3(1.0), uTurfTint[1], hit.y);
  // Short dark ticks and pale dabs, all lying one way; more of them the better the grass.
  vec2 tp = vec2(dot(p, vec2(0.2588, -0.9659)), dot(p, vec2(0.9659, 0.2588)));
  vec2 tk = tfStrokes(tp, uTurfTick.xx, uTurfTick.yz, uTurfTickMix.xy, uTurfTick.w, 0.8,
      vec4(uTurfTickMix.w, uTurfTickShare[lv - 1], uTurfTickMix.z, 0.0), px, 7.0 + salt)
    * (1.0 - smoothstep(0.35, 0.7, px / uTurfTick.x)) * smoothstep(0.6, 1.2, uTurfTick.zy / px) * lay.w;
  col *= mix(vec3(1.0), uTurfTint[3], tk.x);
  col *= mix(vec3(1.0), uTurfTint[2], tk.y);
  if (lv >= 4) {
    float show = uClover.w * smoothstep(0.5, 1.0, uClover.y / flatPx);
    vec2 cl = tfClover(flat2 / uClover.x, flatPx / uClover.x, uClover.y / uClover.x, uClover.z, 29.0);
    col = mix(col, uCloverColor[0], cl.x * show);
    col = mix(col, uCloverColor[1], cl.y * show);
  }
  if (lv >= 3) {
    float show = uFlower.w * smoothstep(0.6, 1.2, 2.0 * uFlower.y / flatPx);
    vec2 fl = tfDots(flat2 / uFlower.x, flatPx / uFlower.x, uFlower.y / uFlower.x, uFlower.z, lv >= 4 ? uFlowerMix.y : uFlowerMix.x, 23.0);
    vec3 petal = fl.y < uFlowerMix.z ? uFlowerColor[2] : (fl.y < uFlowerMix.z + uFlowerMix.w ? uFlowerColor[1] : uFlowerColor[0]);
    col = mix(col, petal, fl.x * show);
  }
  return col;
}
`;
