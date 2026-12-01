// GLSL for paving that has been worked on for years (tune `mood`, the yard* values; ../grime.ts
// has the uniforms). ASCII only in this whole file (tests/glsl-ascii.test.ts).
//
// The tiles stay as they were laid, in straight rows; the dirt lies over them: soot in big
// blotches, more of it round the machines and under the belts, a brick here and there burnt or
// pale, stains of oil, a line of warning stripes round the ground the machines stand on, a drain
// with an iron grate, the ruts of carts. And the paving ends at a kerb a little inside the map,
// so what runs out into the paper is the bed it lies on, not chips of brick.
// With uYardOn 0 none of it is run and the paving is as new.

/** Goes in front of the ground's fragment shader, after levelsPars (the pads) and the noise. */
export const grimePars = /* glsl */ `
uniform float uYardOn;      // 0 = new paving: nothing below is run
uniform vec4 uYardSoot;     // x = soot in blotches (0..1), y = a blotch (m), z = soot round the things (0..1), w = how far round them it reaches (m)
uniform vec4 uYardBrick;    // x = how far the odd bricks have gone (0..1), y = share of bricks burnt dark, z = share gone pale
uniform vec4 uYardOil;      // x = stains of oil (0..1), y = share of the places that have one, z = a place (m)
uniform vec3 uYardSootColor;
uniform vec3 uYardOilColor;
uniform vec4 uYardKerb;     // x = the paving ends this far inside the map's edge (m; 0 = it runs out with the ragged edge), y = the kerb's width (m), z = a kerb stone's length (m), w = how much of the dirt lies on the kerb
uniform vec3 uYardKerbColor;
uniform vec4 uYardHazard;   // x = the warning stripes round the things (0..1), y = the band's width (m), z = one yellow and one black stripe (m), w = how much of the paint is worn off
uniform vec3 uYardHazardColor;
uniform vec4 uYardDrain[2]; // a drain along x: from x, to x, at z, half its width (m; 0 = none)
uniform vec4 uYardIron;     // x = the drains (0..1), y = a slot and a bar of the grate (m), z = a length of grate (m), w = the wet round it (0..1)
uniform vec3 uYardIronColor;
uniform vec4 uYardRut;      // the ruts of a cart: from (x, z) to (x, z)
uniform float uYardCloud;    // how much of a cloud's shadow the paving takes (1 = all of it)
uniform vec4 uYardRutLook;  // x = how dark (0..1), y = between the two wheels (m), z = a rut's width (m), w = how far it wanders (m)

// How far inside the ground laid under a thing a spot is, metres (< 0 outside; -1000 with none):
// the pads that grow from their middle (those swept across are blocks of the map).
float grThingIn(vec2 xz) {
  float best = -1000.0;
  if (uTilePadsOn <= 0.0) return best;
  for (int i = 0; i < GR_PADS; i++) {
    vec4 pad = uTilePad[i];
    vec4 how = uTilePadHow[i];
    if (how.x <= 0.0 || pad.z <= 0.0 || pad.w <= 0.0 || dot(how.yz, how.yz) > 0.0) continue;
    vec2 grownTo = pad.zw * how.x;
    vec2 d = abs(xz - pad.xy);
    best = max(best, min(grownTo.x - d.x, grownTo.y - d.y));
  }
  return best;
}
`;

/**
 * Inside the paving block of the ground, before a tile and its joint are mixed. Reads grP, grQ,
 * grPx, grTile; changes grTileCol, grTileCov and grJoint. `soil` is a GLSL expression for the
 * bare ground at this spot (what shows beyond the kerb). Leaves gmOn (1 on paving, 0 beyond the
 * kerb) and gmKerb (1 on the kerb) for grimeOver.
 */
export const grimeUnder = (soil: string): string => /* glsl */ `
float gmOn = 1.0;
float gmKerb = 0.0;
if (uYardOn > 0.0) {
  // a brick here and there burnt dark, another gone pale
  float gmOdd = grHash42(grTile.xy * 5.3 + 7.0).z;
  grTileCol *= 1.0 - 0.42 * uYardBrick.x * step(gmOdd, uYardBrick.y);
  grTileCol = mix(grTileCol, grTileCol * 0.72 + vec3(0.17, 0.14, 0.12), uYardBrick.x * step(1.0 - uYardBrick.z, gmOdd));
  if (uYardKerb.x > 0.0) {
    // metres beyond the paving's own edge: a rounded rectangle inside the map's
    float gmOut = grRoundBox(grP, uMapHalf, min(uCorner, min(uMapHalf.x, uMapHalf.y))) + uYardKerb.x;
    float gmGone = clamp(gmOut / grPx + 0.5, 0.0, 1.0);
    gmKerb = clamp((gmOut + uYardKerb.y) / grPx + 0.5, 0.0, 1.0) - gmGone;
    gmOn = 1.0 - gmGone;
    // the kerb: stones end to end, a pale top, a dark line where the next begins and along its foot
    vec2 gmSide = abs(grP) - uMapHalf;
    float gmAlong = gmSide.x > gmSide.y ? grP.y : grP.x;
    float gmStone = abs(fract(gmAlong / uYardKerb.z) - 0.5) * uYardKerb.z;
    vec3 gmKerbCol = uYardKerbColor * (0.94 + 0.12 * grHash42(vec2(floor(gmAlong / uYardKerb.z), step(gmSide.y, gmSide.x) * 7.0 + step(0.0, grP.x + grP.y) * 3.0)).x);
    gmKerbCol *= 1.0 - 0.3 * (1.0 - clamp((0.5 * uYardKerb.z - gmStone) / grPx - 0.5, 0.0, 1.0));
    gmKerbCol *= 1.0 - 0.28 * clamp((gmOut + 0.3 * uYardKerb.y) / grPx + 0.5, 0.0, 1.0);
    grTileCol = mix(grTileCol, gmKerbCol, gmKerb);
    grTileCov = mix(grTileCov, 1.0, gmKerb) * gmOn;
    if (gmGone > 0.0) grJoint = mix(grJoint, ${soil}, gmGone);
  }
}
`;

/** After a tile and its joint are mixed into tfCol: the dirt that lies over both. */
export const grimeOver = /* glsl */ `
if (uYardOn > 0.0) {
  float gmDirt = gmOn * (1.0 - gmKerb * (1.0 - uYardKerb.w));
  float gmA = grNoise(grQ / uYardSoot.y);
  float gmB = grNoise(grQ * 2.3 / uYardSoot.y + 17.0);
  float gmC = grNoise(grQ * 6.1 / uYardSoot.y + 43.0);
  float gmFine = grNoise(grQ * vec2(9.0, 13.0) + 5.0);
  // soot: big soft blotches with a finer mottle in them, and a thin film everywhere
  float gmSoot = uYardSoot.x * (0.1 + 0.9 * smoothstep(0.5, 0.8, 0.55 * gmA + 0.3 * gmB + 0.15 * gmC));
  // ... thick under the things and round them, running out unevenly
  float gmThing = grThingIn(grP);
  float gmNear = 1.0 - smoothstep(-0.2, uYardSoot.w, -gmThing + (gmB - 0.5) * uYardSoot.w);
  gmSoot = max(gmSoot, uYardSoot.z * gmNear * (0.7 + 0.3 * gmC));

  // the drains: an iron grate in the paving, the bricks round it dark with wet
  float gmWet = 0.0;
  float gmGrate = 0.0;
  float gmBar = 0.0;
  if (uYardIron.x > 0.0) {
    for (int i = 0; i < 2; i++) {
      vec4 dr = uYardDrain[i];
      if (dr.w <= 0.0) continue;
      float across = abs(grP.y - dr.z);
      float along = min(grP.x - dr.x, dr.y - grP.x);
      float inside = min(dr.w - across, along);
      float cov = clamp(inside / grPx + 0.5, 0.0, 1.0);
      if (cov > gmGrate) {
        gmGrate = cov;
        // slots across it, a frame all round, and a join every length of grate
        float slot = abs(fract(grP.x / uYardIron.y) - 0.5) * uYardIron.y;
        float open = clamp((0.2 * uYardIron.y - slot) / grPx + 0.5, 0.0, 1.0) * step(across, 0.62 * dr.w);
        float joinAt = abs(fract(grP.x / uYardIron.z) - 0.5) * uYardIron.z;
        open *= clamp((0.5 * uYardIron.z - joinAt - 0.07) / grPx, 0.0, 1.0);
        gmBar = 1.0 - open;
      }
      gmWet = max(gmWet, (1.0 - smoothstep(0.0, 5.0 * dr.w, -inside + (gmC - 0.5) * 3.0 * dr.w)));
    }
    gmSoot = max(gmSoot, uYardIron.w * uYardIron.x * gmWet * (0.55 + 0.45 * gmB));
  }

  // the ruts of a cart: two dark lines pressed into the paving
  float gmRut = 0.0;
  if (uYardRutLook.x > 0.0) {
    vec2 ab = uYardRut.zw - uYardRut.xy;
    float len = max(length(ab), 1e-3);
    vec2 dir = ab / len;
    vec2 rel = grP - uYardRut.xy;
    float t = dot(rel, dir);
    float off = dot(rel, vec2(-dir.y, dir.x)) + (grNoise(vec2(t * 0.22, 3.0) + uSeedShift) - 0.5) * 2.0 * uYardRutLook.w;
    float wheel = abs(abs(off) - 0.5 * uYardRutLook.y);
    float ends = smoothstep(0.0, 2.5, t) * smoothstep(0.0, 2.5, len - t);
    gmRut = (1.0 - smoothstep(0.35 * uYardRutLook.z, uYardRutLook.z, wheel)) * ends * (0.55 + 0.45 * grNoise(vec2(t * 0.9, off * 2.0) + 23.0));
    // (the way the carts take is dirtier than the yard either side of it)
    gmSoot = max(gmSoot, uYardRutLook.x * uYardSoot.x * ends * (1.0 - smoothstep(0.3 * uYardRutLook.y, 1.3 * uYardRutLook.y, abs(off) + (gmB - 0.5) * uYardRutLook.y)) * (0.5 + 0.5 * gmC));
  }

  // stains of oil: one to a place, if any, its edge uneven and a little darker than its middle
  float gmOil = 0.0;
  if (uYardOil.x > 0.0) {
    vec2 cell = floor(grQ / uYardOil.z);
    vec4 h = grHash42(cell + 91.0);
    if (h.x < uYardOil.y) {
      vec2 mid = (cell + 0.3 + 0.4 * h.yz) * uYardOil.z;
      float r = uYardOil.z * (0.1 + 0.16 * h.w);
      float d = length((grQ - mid) * vec2(1.0, 1.35)) + (gmC - 0.5) * 1.1 * r + (gmFine - 0.5) * 0.3 * r;
      gmOil = (1.0 - smoothstep(0.8 * r, r, d)) * (0.72 + 0.28 * smoothstep(0.45 * r, 0.9 * r, d));
    }
  }

  // warning stripes along the edge of the ground the things stand on, the paint worn off in patches
  float gmHazard = 0.0;
  float gmYellow = 0.0;
  if (uYardHazard.x > 0.0 && gmThing > -1.0) {
    float band = clamp(gmThing / grPx + 0.5, 0.0, 1.0) * (1.0 - clamp((gmThing - uYardHazard.y) / grPx + 0.5, 0.0, 1.0));
    float stripe = abs(fract((grP.x + grP.y) / uYardHazard.z) - 0.5) * uYardHazard.z;
    gmYellow = clamp((stripe - 0.25 * uYardHazard.z) / grPx + 0.5, 0.0, 1.0);
    float worn = smoothstep(uYardHazard.w - 0.25, uYardHazard.w + 0.25, 0.6 * gmFine + 0.4 * gmB + 0.25 * (grTileCov - 0.5));
    gmHazard = uYardHazard.x * band * worn;
  }

  vec3 gmCol = tfCol;
  gmCol = mix(gmCol, mix(uYardSootColor, uYardHazardColor, gmYellow), gmHazard * gmDirt);
  // (soot dulls what it lies on and keeps a little of its light and dark, so the rows still show)
  float gmLum = dot(gmCol, vec3(0.3, 0.5, 0.2));
  gmCol = mix(gmCol, uYardSootColor * (0.55 + 1.5 * gmLum), clamp(gmSoot, 0.0, 1.0) * gmDirt);
  gmCol *= 1.0 - uYardRutLook.x * gmRut * gmDirt;
  gmCol = mix(gmCol, uYardOilColor * (0.7 + 1.0 * gmLum), 0.85 * uYardOil.x * gmOil * gmDirt);
  vec3 gmIron = uYardIronColor * mix(0.35, 1.0, gmBar) * (0.9 + 0.2 * gmFine);
  gmCol = mix(gmCol, gmIron, uYardIron.x * gmGrate * gmOn * (1.0 - gmKerb));
  tfCol = gmCol;
}
`;

/**
 * After the ground's shadow is read (glsl/shade.ts shadeGroundMain): old paving takes less of a
 * cloud's shadow. Things and sheep take theirs as before; only what the ground shows is less.
 */
export const grimeShade = /* glsl */ `
if (uYardOn > 0.0 && uYardCloud < 1.0 && grPavedAt(grP) > 0.5) {
  grShadeAll.a *= uYardCloud;
  grSun = (1.0 - grShade.r) * (1.0 - uShade.z * grShade.g) * (1.0 - uShadeHigh * grShade.b) * (1.0 - grShadeAll.a);
}
`;
