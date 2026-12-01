// Draws the puffs of src/wool/sim.ts: the same bumpy lumps and three-colour shading as the wool
// on the sheep, a few shapes, each one InstancedMesh. Puffs popping out and lying on the grass
// throw a shadow and take shade; puffs on their way to the counter are in a second set that does
// neither (they are up in front of the picture by then, and their shadow would wander over the map).
//
// The puffs in the air are drawn after the counter and the shop strip (renderOrder above all of
// their parts, which write no depth), so one landing on the counter is in front of the tag and the paper wool all
// the way in; and on the last stretch each takes on the colour of the paper wool it lands in.
import { Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon } from '../props/toon';
import { woolLook, woolPuffGeometry } from './look';
import type { Puff } from './sim';

/** How many different lumps there are. */
export const PUFF_VARIANTS = 3;
/** Room per mesh: the upper end of the wool.max slider. */
const CAPACITY = 600;
/** Above every part of the counter (src/hud/counter.ts: 10 .. 13) and of the shop strip (src/shop/strip.ts: 14 .. 14.9). */
const AIR_ORDER = 15;

/**
 * The colour of a puff in the air goes this share of the way to uArrive; the share comes in
 * through the instance colour (blue = 1 - share; three multiplies it into the Lambert light,
 * which the toon shading divides out again, so it changes nothing else).
 */
const ARRIVE_PARS = /* glsl */ `
uniform vec3 uArrive;
uniform float uArriveKeep;
`;
const ARRIVE_MIX = /* glsl */ `
#ifdef USE_COLOR
// keep some of the shading (the paper wool has its own), in the paper wool's colour
vec3 arShaded = uArrive * pow(clamp(gl_FragColor.rgb / max(uToonLight, vec3(1e-3)), 0.0, 1.5), vec3(uArriveKeep));
gl_FragColor.rgb = mix(gl_FragColor.rgb, arShaded, clamp(1.0 - vColor.b, 0.0, 1.0));
#endif
#include <tonemapping_fragment>`;

export interface PuffMeshes {
  /** Write this frame's puffs. */
  draw(puffs: readonly Puff[]): void;
  /** Read colours and shading from tune again. */
  applyLook(): void;
  /** Build the lumps from tune again. */
  rebuild(): void;
}

export function buildPuffMeshes(parent: Object3D, tune: Tune): PuffMeshes {
  const group = new Group();
  group.name = 'wool-puffs';
  parent.add(group);
  const toon = createToon(tune, woolLook(tune));
  // The same shading for the puffs in the air, drawn with the transparent things (after the
  // counter), with the arrive colour mixed in at the end.
  const airToon = createToon(tune, woolLook(tune));
  const arriveColor = { value: new Color() };
  const arriveKeep = { value: 0.5 };
  const toonCompile = airToon.material.onBeforeCompile;
  airToon.material.onBeforeCompile = (shader, renderer) => {
    toonCompile.call(airToon.material, shader, renderer);
    if (!shader.fragmentShader.includes('#include <tonemapping_fragment>')) throw new Error('wool puffs: #include <tonemapping_fragment> not found in the three.js shader');
    shader.uniforms.uArrive = arriveColor;
    shader.uniforms.uArriveKeep = arriveKeep;
    shader.fragmentShader = ARRIVE_PARS + shader.fragmentShader.replace('#include <tonemapping_fragment>', ARRIVE_MIX);
  };
  airToon.material.customProgramCacheKey = () => 'paper-pasture-toon-2-arrive';
  airToon.material.transparent = true;
  const applyArrive = (): void => {
    arriveColor.value.set(tune.get('wool.arriveColor'));
    arriveKeep.value = tune.get('wool.arriveShade');
  };
  applyArrive();

  let geometries: BufferGeometry[] = [];
  /** [variant] -> on the grass, in the air. */
  let ground: InstancedMesh[] = [];
  let air: InstancedMesh[] = [];

  const instanced = (geometry: BufferGeometry, cast: boolean): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, cast ? toon.material : airToon.material, CAPACITY);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (!cast) {
      // From the first frame, so the program is built with instance colours.
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(CAPACITY * 3).fill(1), 3);
      mesh.instanceColor.setUsage(DynamicDrawUsage);
      mesh.renderOrder = AIR_ORDER;
    }
    mesh.count = 0;
    // They move every frame; skip the culling test rather than keep a bounding sphere up to date.
    mesh.frustumCulled = false;
    addToScene(group, mesh, { cast, receive: cast });
    return mesh;
  };

  const build = (): void => {
    group.clear();
    for (const mesh of [...ground, ...air]) mesh.dispose();
    geometries.splice(0).forEach((geometry) => geometry.dispose());
    ground = [];
    air = [];
    for (let v = 0; v < PUFF_VARIANTS; v++) {
      const geometry = woolPuffGeometry(tune, v);
      geometries.push(geometry);
      ground.push(instanced(geometry, true));
      air.push(instanced(geometry, false));
    }
  };
  build();

  const matrix = new Matrix4();
  const squash = new Matrix4();
  const stretch = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const q = new Quaternion();
  const tint = new Color();

  return {
    draw(puffs) {
      for (const mesh of ground) mesh.count = 0;
      for (const mesh of air) mesh.count = 0;
      for (const p of puffs) {
        if (p.age <= 0) continue;
        const set = p.grounded ? ground : air;
        const mesh = set[Math.min(PUFF_VARIANTS - 1, Math.floor(p.look * PUFF_VARIANTS))];
        if (mesh.count >= CAPACITY) continue;
        // Pressed flat it gets wider; on the ground its foot stays where it is.
        const wide = 1 + p.press * 0.5;
        const tall = 1 - p.press;
        const onGround = p.grounded && p.y <= p.size * 1.02;
        position.set(p.x, p.y - (onGround ? p.drawn * p.press : 0), p.z);
        matrix.compose(position, q.set(p.qx, p.qy, p.qz, p.qw), scale.setScalar(p.drawn));
        matrix.premultiply(squash.makeScale(wide, tall, wide).setPosition(position.x * (1 - wide), position.y * (1 - tall), position.z * (1 - wide)));
        if (p.thrown && p.phase === 'pop' && !onGround) {
          // Thrown and in the air: longer along its way, thinner across, the same volume.
          const speed = Math.hypot(p.vx, p.vy, p.vz);
          // ... and round again by the time it comes down: none of it within one puff height of the grass.
          const high = Math.min(1, Math.max(0, (p.y - p.size) / (2 * p.size)));
          const long = 1 + (Math.min(tune.get('wool.shakeStretchMax'), 1 + tune.get('wool.shakeStretch') * speed) - 1) * high * high * (3 - 2 * high);
          if (long > 1.001) {
            const [ux, uy, uz] = [p.vx / speed, p.vy / speed, p.vz / speed];
            const a = 1 / Math.sqrt(long);
            const b = long - a;
            // a I + b u u^T, about the puff's middle
            stretch.set(
              a + b * ux * ux, b * ux * uy, b * ux * uz, 0,
              b * uy * ux, a + b * uy * uy, b * uy * uz, 0,
              b * uz * ux, b * uz * uy, a + b * uz * uz, 0,
              0, 0, 0, 1,
            );
            const [cx, cy, cz] = [position.x, position.y, position.z];
            stretch.setPosition(cx - (stretch.elements[0] * cx + stretch.elements[4] * cy + stretch.elements[8] * cz), cy - (stretch.elements[1] * cx + stretch.elements[5] * cy + stretch.elements[9] * cz), cz - (stretch.elements[2] * cx + stretch.elements[6] * cy + stretch.elements[10] * cz));
            matrix.premultiply(stretch);
          }
        }
        if (!p.grounded) {
          const from = tune.get('wool.arriveFrom');
          const u = Math.min(1, Math.max(0, (p.travelled - from) / Math.max(1e-3, 1 - from)));
          mesh.setColorAt(mesh.count, tint.setRGB(1, 1, 1 - tune.get('wool.arriveBlend') * u * u * (3 - 2 * u)));
        }
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      for (const mesh of [...ground, ...air]) mesh.instanceMatrix.needsUpdate = true;
      for (const mesh of air) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    applyLook() {
      toon.set(woolLook(tune));
      airToon.set(woolLook(tune));
      applyArrive();
    },
    rebuild: build,
  };
}
