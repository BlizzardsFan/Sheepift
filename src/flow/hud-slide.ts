// The tags and cards on the screen moved off it and back on over a change of level, without their
// own code knowing: each frame, as the scene is drawn, the scene's top-level things of the names
// given are moved up or down on the screen by so many pixels (along their own up, as they all
// face the camera), and put back once it is drawn, so whatever places them every frame goes on as
// before. Nothing is moved while `by` gives 0.
import type { Object3D, Scene } from 'three';
import { Vector3 } from 'three';

export interface HudSlide {
  /** Stop moving them (they are drawn where their own code puts them from then on). */
  off(): void;
}

/**
 * Move the scene's top-level things named in `names` `by(name)` px up the screen (down below 0)
 * each frame as it is drawn. A thing whose root is scaled to its pixels (as the screen layers and
 * the counters are) moves that many of its own pixels.
 */
export function slideHud(scene: Scene, names: readonly string[], by: (name: string) => number): HudSlide {
  let on = true;
  const moved: { o: Object3D; at: Vector3 }[] = [];
  const before = scene.onBeforeRender;
  const after = scene.onAfterRender;
  scene.onBeforeRender = function (...a) {
    before.apply(this, a);
    if (!on) return;
    for (const o of scene.children) {
      if (!names.includes(o.name)) continue;
      const px = by(o.name);
      if (px === 0) continue;
      moved.push({ o, at: o.position.clone() });
      o.translateY(px * o.scale.y);
      o.updateMatrixWorld(true);
    }
  };
  scene.onAfterRender = function (...a) {
    after.apply(this, a);
    for (const { o, at } of moved.splice(0)) {
      o.position.copy(at);
      o.updateMatrixWorld(true);
    }
  };
  return {
    off() {
      on = false;
    },
  };
}
