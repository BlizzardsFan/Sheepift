// The bigger ground of the factory age (?dev=factory): a band of paving spreads out all round the
// old map, to a wider, deeper rectangle, and a black iron railing goes up round its outer edge.
// For now it is only to look at: things can stand on it, sheep do not go there (their map is
// still the old one).
//
// It is drawn with the map's own ground shader (src/world/ground.ts), on a second, bigger sheet
// of its own: paved all over, its ragged edge further out, with a hole where the old map is while
// the old map is not paved yet (there the map's own ground shows). Once the old map is paved too
// the hole closes and the map's own sheet is left out, so there is no seam. The painted shadows
// only cover the old map: on the new ground there are none (they fade out at the old edge).
import { BoxGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Vector2, Vector3, Vector4 } from 'three';
import type { MeshLambertMaterial, Scene, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { groundPad, readMapShape } from '../world/params';
import { popAt } from './stage';
import { readPop } from './staged';

/** The bigger ground's rectangle on the map: its middle and half size, metres. */
export interface Land {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

/** The ground's rectangle `grown` (0 .. 1) of the way from the old map (half `w`, `d`) to the whole bigger one. */
export function landAt(w: number, d: number, add: { side: number; back: number; front: number }, grown: number): Land {
  const g = Math.max(0, Math.min(1, grown));
  const halfX = w + add.side * g;
  const back = d + add.back * g;
  const front = d + add.front * g;
  return { x: 0, z: (front - back) / 2, halfX, halfZ: (front + back) / 2 };
}

/** Posts round a rectangle (inset by `inset`), about `gap` apart, starting at the middle of its far side and going round both ways: [x, z, order 0 .. 1]. */
export function railPosts(land: Land, inset: number, gap: number): [number, number, number][] {
  const hx = land.halfX - inset;
  const hz = land.halfZ - inset;
  const corners: [number, number][] = [
    [0, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
    [-hx, -hz],
    [0, -hz],
  ];
  const out: [number, number, number][] = [];
  const perimeter = 4 * (hx + hz);
  let along = 0;
  for (let k = 0; k < corners.length - 1; k++) {
    const [ax, az] = corners[k];
    const [bx, bz] = corners[k + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / gap));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const s = along + u * len;
      // round both ways from the far middle: the near middle last
      const order = Math.min(s, perimeter - s) / (perimeter / 2);
      out.push([land.x + ax + (bx - ax) * u, land.z + az + (bz - az) * u, order]);
    }
    along += len;
  }
  return out;
}

export interface Territory {
  /** How far the band has spread (0 .. 1), how far the railing is up (0 .. 1, game seconds from its start), and is the old map paved all over. */
  set(grown: number, railT: number, mapPaved: boolean): void;
  /** The whole bigger ground (all grown). */
  land(): Land;
  /** The feet of the things standing (middle and half size, metres): a soft shadow under each, out where the painted shadows do not reach. */
  feet(list: readonly [number, number, number, number][]): void;
  /** Show everything until the next set (drawn once ahead of need). */
  showAll(): void;
  readonly shown: boolean;
}

/** The most things with a soft shadow on the new ground. */
const BLOBS = 24;
const SHADE_LINE = 'vec4 grShadeAll = texture2D(uShadeMap, grP / uShade.xy + 0.5);';
const EDGE_LINE = 'float grEdge = grRoundBox(grP, uMapHalf, min(uCorner, min(uMapHalf.x, uMapHalf.y)));';
const MAIN_START = 'vec2 grP = vGroundXZ;';
const KERB_LINE = 'float gmOut = grRoundBox(grP, uMapHalf, min(uCorner, min(uMapHalf.x, uMapHalf.y))) + uYardKerb.x;';
const KERB_SIDE = 'vec2 gmSide = abs(grP) - uMapHalf;';

export function buildTerritory(scene: Scene, tune: Tune): Territory {
  const get = tune.get.bind(tune);
  const ground = scene.getObjectByName('ground') as Mesh | undefined;
  if (!ground) throw new Error('territory: no ground');
  const own = ground.material as MeshLambertMaterial;
  const material = own.clone();
  const mid = { value: new Vector2() };
  const half = { value: new Vector2() };
  const hole = { value: new Vector2() };
  const holeOn = { value: 1 };
  const blobs = { value: Array.from({ length: BLOBS }, () => new Vector4()) };
  const blobHow = { value: new Vector3() };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
    own.onBeforeCompile(shader, renderer);
    // the map's own uniforms, but its own size, and paved all over
    shader.uniforms.uMapHalf = half;
    shader.uniforms.uLandMid = mid;
    shader.uniforms.uLandHole = hole;
    shader.uniforms.uLandHoleOn = holeOn;
    shader.uniforms.uLandBlob = blobs;
    shader.uniforms.uLandBlobHow = blobHow;
    shader.uniforms.uTilePadsAll = { value: 1 };
    shader.uniforms.uTilePadsOn = { value: 1 };
    const swap = (from: string, to: string): void => {
      if (!shader.fragmentShader.includes(from)) throw new Error(`territory: ${from} not found in the ground shader`);
      shader.fragmentShader = shader.fragmentShader.replace(from, to);
    };
    shader.fragmentShader = `uniform vec2 uLandMid;\nuniform vec2 uLandHole;\nuniform float uLandHoleOn;\nuniform vec4 uLandBlob[${BLOBS}];\nuniform vec3 uLandBlobHow;\n` + shader.fragmentShader;
    swap(EDGE_LINE, EDGE_LINE.replace('grRoundBox(grP,', 'grRoundBox(grP - uLandMid,'));
    // the kerb round the paving goes round this ground too, not round one of its size at the map's middle
    swap(KERB_LINE, KERB_LINE.replace('grRoundBox(grP,', 'grRoundBox(grP - uLandMid,'));
    swap(KERB_SIDE, KERB_SIDE.replace('abs(grP)', 'abs(grP - uLandMid)'));
    // the old map is the map's own ground until it is paved
    swap(MAIN_START, `${MAIN_START}\nif (uLandHoleOn > 0.5 && grRoundBox(vGroundXZ, uLandHole, min(uCorner, min(uLandHole.x, uLandHole.y))) < 0.0) discard;`);
    // no painted shadow beyond the shadow layers' own ground
    swap(
      SHADE_LINE,
      'vec2 trShadeUv = grP / uShade.xy + 0.5;\nfloat trShadeIn = smoothstep(0.0, 0.02, min(min(trShadeUv.x, trShadeUv.y), min(1.0 - trShadeUv.x, 1.0 - trShadeUv.y)));\nvec4 grShadeAll = texture2D(uShadeMap, trShadeUv) * trShadeIn;\n' +
        // (and under the things standing out there, a soft shadow of the box of their foot)
        `float trBlob = 0.0;\nfor (int i = 0; i < ${BLOBS}; i++) {\n  vec4 b = uLandBlob[i];\n  if (b.z <= 0.0) continue;\n  vec2 d = abs(grP - b.xy - uLandBlobHow.xy) - b.zw;\n  float o = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);\n  trBlob = max(trBlob, 1.0 - smoothstep(-0.6, 1.4, o));\n}\ngrShadeAll.r = max(grShadeAll.r, trBlob * uLandBlobHow.z * (1.0 - trShadeIn));`,
    );
  };
  const key = own.customProgramCacheKey.bind(own);
  material.customProgramCacheKey = () => `${key()}-factory-land`;
  // just above the map's own sheet, where the two lie over each other
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -4;
  const sheet = new Mesh(new PlaneGeometry(1, 1), material);
  sheet.name = 'factory-land';
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.y = 0.004;
  sheet.renderOrder = 1;
  sheet.castShadow = false;
  sheet.receiveShadow = false;
  sheet.visible = false;
  sheet.onBeforeRender = ground.onBeforeRender;
  scene.add(sheet);

  // ----- the railing: black iron posts and two rails between each two
  const iron = createToon(tune, { ...PLAIN_LOOK, light: get('stage.ironLight'), mid: get('stage.ironMid'), dark: get('stage.ironDark') });
  tune.onChange((path) => {
    if (path.startsWith('stage.iron')) iron.set({ light: get('stage.ironLight'), mid: get('stage.ironMid'), dark: get('stage.ironDark') });
  });
  const MAX_POSTS = 220;
  const posts = new InstancedMesh(new BoxGeometry(1, 1, 1), iron.material, MAX_POSTS);
  posts.name = 'factory-rail-posts';
  const rails = new InstancedMesh(new BoxGeometry(1, 1, 1), iron.material, MAX_POSTS * 2);
  rails.name = 'factory-rails';
  for (const m of [posts, rails]) {
    m.count = 0;
    m.frustumCulled = false;
    addToScene(scene, m, { cast: true });
  }
  const m4 = new Matrix4();
  const railSize = new Vector3();

  const whole = (): Land => {
    const shape = readMapShape(tune);
    return landAt(shape.width / 2, shape.depth / 2, { side: get('stage.landSide'), back: get('stage.landBack'), front: get('stage.landFront') }, 1);
  };
  let shown = false;
  let key2 = '';
  return {
    get shown() {
      return shown;
    },
    land: whole,
    feet(list) {
      blobHow.value.set(get('stage.blobShiftX'), get('stage.blobShiftZ'), get('stage.blobStrength'));
      for (let i = 0; i < BLOBS; i++) {
        const f = list[i];
        if (f) blobs.value[i].set(f[0], f[1], f[2], f[3]);
        else blobs.value[i].set(0, 0, 0, 0);
      }
    },
    showAll() {
      sheet.visible = true;
      posts.count = 1;
      rails.count = 1;
      key2 = '';
    },
    set(grown, railT, mapPaved) {
      const shape = readMapShape(tune);
      const on = grown > 0;
      const now = `${grown};${railT};${mapPaved}`;
      if (now === key2) return;
      key2 = now;
      shown = on;
      sheet.visible = on;
      // the map's own sheet is left out once the old map is paved under the whole of this one
      const closed = on && mapPaved && grown >= 1;
      ground.visible = !closed;
      holeOn.value = closed ? 0 : 1;
      if (on) {
        const land = landAt(shape.width / 2, shape.depth / 2, { side: get('stage.landSide'), back: get('stage.landBack'), front: get('stage.landFront') }, grown);
        const pad = groundPad(tune);
        half.value.set(land.halfX, land.halfZ);
        mid.value.set(land.x, land.z);
        hole.value.set(shape.width / 2, shape.depth / 2);
        sheet.scale.set(2 * (land.halfX + pad), 2 * (land.halfZ + pad), 1);
        sheet.position.set(land.x, 0.004, land.z);
      }
      // the railing, post after post round from the far middle
      const pop = readPop(tune);
      const spots = on ? railPosts(whole(), get('stage.railInset'), get('stage.railGap')) : [];
      const h = get('stage.railHeight');
      const w = get('stage.railPost');
      let n = 0;
      let r = 0;
      const up: number[] = [];
      for (let i = 0; i < spots.length && n < MAX_POSTS; i++) {
        const [x, z, order] = spots[i];
        const p = popAt(railT - order * get('stage.railTime') + pop.swapOut, pop);
        const k = p.next ? p.next.y : 0;
        up.push(k);
        if (k <= 0) continue;
        m4.makeScale(w * (p.next?.xz ?? 1), h * k, w * (p.next?.xz ?? 1)).setPosition(x, (h * k) / 2, z);
        posts.setMatrixAt(n++, m4);
      }
      // rails between two posts that are both up
      for (let i = 0; i < spots.length && r < MAX_POSTS * 2 - 1; i++) {
        const j = (i + 1) % spots.length;
        const k = Math.min(up[i] ?? 0, up[j] ?? 0);
        if (k < 0.9) continue;
        const [ax, az] = spots[i];
        const [bx, bz] = spots[j];
        const len = Math.hypot(bx - ax, bz - az);
        if (len > 3 * get('stage.railGap')) continue;
        for (const y of [0.42, 0.85]) {
          m4.makeRotationY(-Math.atan2(bz - az, bx - ax))
            .scale(railSize.set(len, w * 0.45, w * 0.45))
            .setPosition((ax + bx) / 2, h * y * k, (az + bz) / 2);
          rails.setMatrixAt(r++, m4);
        }
      }
      posts.count = n;
      rails.count = r;
      posts.instanceMatrix.needsUpdate = true;
      rails.instanceMatrix.needsUpdate = true;
    },
  };
}
