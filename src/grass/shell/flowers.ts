// Flowers on the layered grass: layers can only draw blades, so the daisies of level 3 and the
// golden clover heads and ears of level 4 are small round things of their own. One InstancedMesh
// of a ball, one instance for each cell of a jittered grid over the whole map; the vertex shader
// reads the same field as the blades and shrinks an instance to nothing where its spot is not
// high enough a level. A cut or a paste changes the field only.
import { Color, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector2, Vector4 } from 'three';
import type { Texture } from 'three';
import type { Ctx } from '../../main';
import { mulberry32 } from '../../world/layout';
import type { Ground } from '../../world/ground';
import { groundShellFinish, groundShellPars, shellPars } from './glsl';

const flowerVertex = /* glsl */ `
attribute vec2 aRoot;      // where the flower may stand (m)
attribute vec4 aRand;      // x picks the kind, y its height, z its size, w its turn
uniform vec4 uFlShare;     // daisies at level 3, at level 4; clover heads, ears at level 4
uniform vec4 uFlSize;      // radius of a daisy, a clover head, an ear (m); how much taller than wide an ear is
uniform float uFlRise;     // share of the grass's height they sit at
uniform float uShLift;
varying vec3 vFlLocal;     // position on the unit ball
varying vec3 vFlNormal;
varying vec2 vFlRoot;
varying float vFlKind;     // 0 daisy, 1 clover, 2 ear

void main() {
  vec3 f = shField(aRoot);
  float g = f.y;
  float daisy = f.x < 0.5 ? 0.0 : mix(0.0, uFlShare.x, smoothstep(2.4, 3.0, g)) + (uFlShare.y - uFlShare.x) * smoothstep(3.4, 4.0, g);
  float clover = f.x < 0.5 ? 0.0 : uFlShare.z * smoothstep(3.4, 4.0, g);
  float ear = f.x < 0.5 ? 0.0 : uFlShare.w * smoothstep(3.4, 4.0, g);
  float r = aRand.x;
  vFlKind = r < daisy ? 0.0 : r < daisy + clover ? 1.0 : r < daisy + clover + ear ? 2.0 : -1.0;
  vFlLocal = position;
  vFlRoot = aRoot;
  if (vFlKind < 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vFlNormal = vec3(0.0, 1.0, 0.0);
    return;
  }
  vec3 scale = vFlKind < 0.5 ? vec3(1.0, 0.42, 1.0) * uFlSize.x
    : vFlKind < 1.5 ? vec3(1.0, 1.05, 1.0) * uFlSize.y
    : vec3(1.0, uFlSize.w, 1.0) * uFlSize.z;
  scale *= 0.8 + 0.4 * aRand.z;
  float top = shHeight(shHeightLevel(f)) * (uFlRise + 0.2 * (aRand.y - 0.5)) + (vFlKind > 1.5 ? 0.6 * scale.y : 0.4 * scale.y);
  vec3 at = vec3(aRoot.x, top + uShLift, aRoot.y);
  at.xz += shBend(aRoot, top);
  float c = cos(6.2832 * aRand.w);
  float s = sin(6.2832 * aRand.w);
  vec3 p = position * scale;
  p.xz = mat2(c, s, -s, c) * p.xz;
  vec3 n = normal / scale;
  n.xz = mat2(c, s, -s, c) * n.xz;
  vFlNormal = normalize(n);
  gl_Position = projectionMatrix * viewMatrix * vec4(at + p, 1.0);
}
`;

const flowerFragment = /* glsl */ `
uniform vec3 uFlColor[4];   // daisy, its heart, clover head, ear
varying vec3 vFlLocal;
varying vec3 vFlNormal;
varying vec2 vFlRoot;
varying float vFlKind;

void main() {
  if (vFlKind < 0.0) discard;
  vec3 base = vFlKind < 0.5 ? uFlColor[0] : vFlKind < 1.5 ? uFlColor[2] : uFlColor[3];
  if (vFlKind < 0.5 && vFlLocal.y > 0.2 && length(vFlLocal.xz) < 0.42) base = uFlColor[1];
  // a clover head is a ball of little florets, an ear a stack of grains
  if (vFlKind > 0.5 && vFlKind < 1.5) base *= 0.9 + 0.12 * step(0.5, fract(3.0 * (vFlLocal.x + vFlLocal.y * 0.7 + vFlLocal.z * 1.3)));
  if (vFlKind > 1.5) base *= 0.88 + 0.14 * step(0.5, fract(vFlLocal.y * 3.5 + 0.25 * sign(vFlLocal.x)));
  float sun = shSunAt(vFlRoot, 0.3);
  float ndl = dot(normalize(vFlNormal), uShSun);
  float rt = clamp(ndl * uShWrap.x + uShWrap.y, 0.0, 1.0) * mix(uShRamp.w, 1.0, sun);
  vec3 light = mix(base, uShSunTint, 0.25);
  vec3 dark = base * uShShadeTint;
  float a = smoothstep(uShRamp.x - uShRamp.z, uShRamp.x + uShRamp.z, rt);
  float b = smoothstep(uShRamp.y - uShRamp.z, uShRamp.y + uShRamp.z, rt);
  vec3 col = mix(mix(dark, base, a), light, b);
  vec2 p = vFlRoot;
  ${groundShellFinish}
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface ShellFlowers {
  /** The map changed size: lay the candidate spots out again. */
  refresh(): void;
}

export function buildShellFlowers(
  ctx: Ctx,
  ground: Ground,
  shared: Record<string, { value: unknown }>,
  field: { value: Texture },
  fieldGrid: { value: Vector4 },
): ShellFlowers {
  const { scene, tune } = ctx;
  const uniforms = {
    ...shared,
    ...ground.shade,
    uHeldSoft: ground.overlay.uHeldSoft,
    uHeldAt: ground.overlay.uHeldAt,
    uHeldShade: ground.overlay.uHeldShade,
    uLoopMask: ground.overlay.uLoopMask,
    uLoopGrid: ground.overlay.uLoopGrid,
    uLoopTint: ground.overlay.uLoopTint,
    uFlashMask: ground.overlay.uFlashMask,
    uFlashGrid: ground.overlay.uFlashGrid,
    uFlash: ground.overlay.uFlash,
    uShField: field,
    uShFieldGrid: fieldGrid,
    uShShift: { value: new Vector2() },
    uFlShare: { value: new Vector4() },
    uFlSize: { value: new Vector4() },
    uFlRise: { value: 0 },
    uFlColor: { value: [new Color(), new Color(), new Color(), new Color()] },
  };
  const material = new ShaderMaterial({
    vertexShader: shellPars + flowerVertex,
    fragmentShader: shellPars + groundShellPars + flowerFragment,
    uniforms,
  });
  const ball = new IcosahedronGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', ball.getAttribute('position'));
  geometry.setAttribute('normal', ball.getAttribute('normal'));
  if (ball.index) geometry.setIndex(ball.index);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'grass flowers';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  scene.add(mesh);
  let laidFor = '';

  const apply = (): void => {
    uniforms.uFlShare.value.set(tune.get('grassShell.daisies3'), tune.get('grassShell.daisies4'), tune.get('grassShell.clover4'), tune.get('grassShell.ears4'));
    uniforms.uFlSize.value.set(tune.get('grassShell.daisySize'), tune.get('grassShell.cloverSize'), tune.get('grassShell.earSize'), tune.get('grassShell.earLength'));
    uniforms.uFlRise.value = tune.get('grassShell.flowerRise');
    (['grassShell.daisy', 'grassShell.daisyHeart', 'grassShell.clover', 'grassShell.ear'] as const).forEach((key, i) =>
      uniforms.uFlColor.value[i].set(tune.get(key)),
    );
  };
  apply();
  tune.onChange((path) => {
    if (path.startsWith('grassShell.')) apply();
  });

  /** Spots on a jittered grid over the level grid, fixed for a seed. */
  const layOut = (): void => {
    const levels = ground.grass.levels;
    const cell = tune.get('grassShell.flowerCell');
    const key = `${levels.x0},${levels.z0},${levels.cols},${levels.rows},${cell},${tune.get('world.seed')}`;
    if (key === laidFor) return;
    laidFor = key;
    const cols = Math.ceil((levels.cols * levels.cell) / cell);
    const rows = Math.ceil((levels.rows * levels.cell) / cell);
    const n = cols * rows;
    const roots = new Float32Array(2 * n);
    const rand = new Float32Array(4 * n);
    const rnd = mulberry32((Math.round(tune.get('world.seed')) ^ 0xf10e7) >>> 0);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        roots[2 * i] = levels.x0 + (c + 0.15 + 0.7 * rnd()) * cell;
        roots[2 * i + 1] = levels.z0 + (r + 0.15 + 0.7 * rnd()) * cell;
        for (let k = 0; k < 4; k++) rand[4 * i + k] = rnd();
      }
    }
    geometry.setAttribute('aRoot', new InstancedBufferAttribute(roots, 2));
    geometry.setAttribute('aRand', new InstancedBufferAttribute(rand, 4));
    geometry.instanceCount = n;
  };
  layOut();

  return { refresh: layOut };
}
