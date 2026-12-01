// The third level's picture: the old factory trial's last framing (its stage slider at 100). That
// one framed the first level's small map as the fixed camera does (src/world/camera.ts) and then
// drew back along its line of sight and aimed further towards the back, over a ground that had
// grown more to the back than to the front. Here the floor is the map itself, with its middle at
// the origin, so the same camera stands that much further to the front.
import type { PerspectiveCamera } from 'three';
import type { Tune } from '../../config/tune';
import { counterScale } from '../../hud/layout';
import { TAG } from '../../hud/parts';
import { stripScale } from '../../shop/fit';
import { fitCamera, fitCameraInBand, mixFits, narrowShare } from '../../world/camera';
import type { CameraFit, CameraFitInput } from '../../world/camera';
import { MAP_HEIGHT } from '../../world/layout';
import { groundPad } from '../../world/params';

export interface Level3Pose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  near: number;
  far: number;
}

/** How the fixed camera frames a map of the small size (level3scene.fitWidth x fitDepth) in a window of this shape: as src/world/camera.ts does it. */
function smallFit(tune: Tune, aspect: number, viewW: number, viewH: number): { fit: CameraFit; fov: number } {
  const lens = tune.get('lens.on');
  const input: CameraFitInput = {
    halfW: tune.get('level3scene.fitWidth') / 2,
    halfD: tune.get('level3scene.fitDepth') / 2,
    pad: groundPad(tune),
    height: MAP_HEIGHT,
    pitchDeg: lens ? tune.get('lens.pitch') : tune.get('camera.pitch'),
    fovDeg: lens ? tune.get('lens.fov') : tune.get('camera.fov'),
    aspect,
    marginX: lens ? tune.get('lens.marginX') : tune.get('camera.marginX'),
    marginY: tune.get('camera.marginY'),
    lookZ: tune.get('camera.lookZ'),
  };
  const stripTop = (): number => viewH - (tune.get('shop.y') + tune.get('shop.slot') / 2) * stripScale(viewW, viewH, tune);
  let fit = fitCamera(input);
  if (lens) {
    const bottom = stripTop() - tune.get('lens.stripGap');
    const band = { top: 1 - 2 * tune.get('lens.farTop'), bottom: 1 - (2 * bottom) / viewH };
    if (band.top > band.bottom) fit = fitCameraInBand(input, band);
  }
  const share = narrowShare(aspect, tune.get('camera.wideFrom'), tune.get('camera.narrowTo'));
  if (share > 0) {
    const counter = counterScale(viewW, viewH, tune.get('counter.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
    const top = (tune.get('counter.y') + tune.get('counter.height') / TAG.bodyHeight / 2) * counter + tune.get('camera.narrowGap');
    const bottom = stripTop() - tune.get('camera.narrowGap');
    const band = { top: 1 - (2 * top) / viewH, bottom: 1 - (2 * bottom) / viewH };
    const narrowMarginX = lens ? tune.get('lens.narrowMarginX') : tune.get('camera.narrowMarginX');
    if (band.top > band.bottom) fit = mixFits(fit, fitCameraInBand({ ...input, marginX: narrowMarginX }, band), share);
  }
  return { fit, fov: input.fovDeg };
}

/** Where the third level's camera stands for a window of this shape. */
export function level3Pose(tune: Tune, aspect: number, viewW: number, viewH: number): Level3Pose {
  const { fit, fov } = smallFit(tune, aspect, viewW, viewH);
  // further off by pullBack; levelCam.level3 stands it further back still (the level switch's slider; 1 = not)
  const grow = (1 + tune.get('level3scene.pullBack')) * tune.get('levelCam.level3');
  const shift = tune.get('level3scene.camShift');
  // further off along its line of sight, its aim moved towards the back
  const target: [number, number, number] = [fit.target[0], fit.target[1], fit.target[2] + tune.get('level3scene.pullAim')];
  const position: [number, number, number] = [
    (fit.position[0] - fit.target[0]) * grow + target[0],
    (fit.position[1] - fit.target[1]) * grow + target[1],
    (fit.position[2] - fit.target[2]) * grow + target[2] + shift,
  ];
  target[2] += shift;
  return { position, target, fov, near: fit.near, far: fit.far * grow + tune.get('level3scene.pullFar') };
}

/** Coming in from the second level (src/flow/onward.ts): the camera this many m to the side of where it stands, looking the same way (0: where it stands). */
let aside = 0;
let reapply: (() => void) | null = null;

/** Move the held camera `x` m to the side (to the right above 0), looking the same way; 0 puts it back. */
export function setLevel3Aside(x: number): void {
  if (x === aside) return;
  aside = x;
  reapply?.();
}

/** Keep the camera there: now, after every change of a value, and whenever something else has moved it (the fixed camera's own fit, on a new window size). */
export function holdLevel3Camera(tune: Tune, camera: PerspectiveCamera, canvas: HTMLCanvasElement): () => void {
  let key = '';
  const apply = (): void => {
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const pose = level3Pose(tune, camera.aspect, viewW, viewH);
    camera.fov = pose.fov;
    camera.near = pose.near;
    camera.far = pose.far;
    camera.position.set(pose.position[0] + aside, pose.position[1], pose.position[2]);
    camera.lookAt(pose.target[0] + aside, pose.target[1], pose.target[2]);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    key = `${camera.aspect};${viewW};${viewH};${camera.position.toArray().join()}`;
  };
  apply();
  reapply = apply;
  tune.onChange(apply);
  return () => {
    const now = `${camera.aspect};${canvas.clientWidth || 1};${canvas.clientHeight || 1};${camera.position.toArray().join()}`;
    if (now !== key) apply();
  };
}
