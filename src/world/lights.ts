import { AmbientLight, DirectionalLight, HemisphereLight } from 'three';
import type { Ctx } from '../main';
import { MAP_HEIGHT } from './layout';
import { groundPad, readMapShape } from './params';
import { SUN_NAME } from './shade';

type Vec3 = [number, number, number];

/**
 * Unit vector from the ground towards the sun.
 * `azimuthDeg` is the way shadows fall on the ground: 0 = to the right on screen (+x),
 * 90 = towards the camera (+z, down on screen). `elevationDeg` is the sun's height above the horizon.
 */
export function sunDirection(azimuthDeg: number, elevationDeg: number): Vec3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  return [-Math.cos(az) * Math.cos(el), Math.sin(el), -Math.sin(az) * Math.cos(el)];
}

export interface ShadowBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The tightest shadow camera box around the map: the block from -half to +half on the ground
 * and up to `height`, as seen by a light at `position` that looks at the origin (y up, the way
 * three aims a DirectionalLight's shadow camera).
 */
export function fitShadowBox(position: Vec3, halfW: number, halfD: number, height: number): ShadowBox {
  const back = unit(position);
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  const box: ShadowBox = { left: Infinity, right: -Infinity, top: -Infinity, bottom: Infinity, near: Infinity, far: -Infinity };
  for (const x of [-halfW, halfW]) {
    for (const y of [0, height]) {
      for (const z of [-halfD, halfD]) {
        const rel = sub([x, y, z], position);
        const cx = dot(rel, right);
        const cy = dot(rel, up);
        const depth = -dot(rel, back);
        box.left = Math.min(box.left, cx);
        box.right = Math.max(box.right, cx);
        box.bottom = Math.min(box.bottom, cy);
        box.top = Math.max(box.top, cy);
        box.near = Math.min(box.near, depth);
        box.far = Math.max(box.far, depth);
      }
    }
  }
  box.near = Math.max(0.1, box.near - 0.5);
  box.far += 0.5;
  return box;
}

/** One sun that casts the shadows, plus flat ambient and sky light so that shadows are not black. */
export function buildLights({ scene, tune }: Ctx): void {
  const sun = new DirectionalLight('#ffffff');
  // The ground's shadow layer (shade.ts) finds the sun by this name and reads its shadow map.
  sun.name = SUN_NAME;
  sun.castShadow = true;
  const ambient = new AmbientLight('#ffffff');
  // Sky white, ground black.
  const hemi = new HemisphereLight('#ffffff', '#000000');
  scene.add(sun, sun.target, ambient, hemi);

  const apply = (): void => {
    sun.intensity = tune.get('light.sun');
    ambient.intensity = tune.get('light.ambient');
    hemi.intensity = tune.get('light.hemi');

    const shape = readMapShape(tune);
    const pad = groundPad(tune);
    const halfW = shape.width / 2 + pad;
    const halfD = shape.depth / 2 + pad;
    const dir = sunDirection(tune.get('light.azimuth'), tune.get('light.elevation'));
    // Far enough that the whole block is in front of the light.
    const distance = Math.hypot(halfW, halfD, MAP_HEIGHT) + 5;
    const position: Vec3 = [dir[0] * distance, dir[1] * distance, dir[2] * distance];
    sun.position.set(...position);
    sun.target.position.set(0, 0, 0);

    const box = fitShadowBox(position, halfW, halfD, MAP_HEIGHT);
    Object.assign(sun.shadow.camera, box);
    sun.shadow.camera.updateProjectionMatrix();

    const size = Number(tune.get('shadow.mapSize'));
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      // The depth texture is made once; drop it so three makes one of the new size.
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.shadow.bias = tune.get('shadow.bias');
    sun.shadow.normalBias = tune.get('shadow.normalBias');
    sun.shadow.radius = tune.get('shadow.radius');
  };
  apply();
  tune.onChange(apply);
}
