// A frame let go (./api.ts FrameHooks.release): its loop stopped and its GPU context lost at once,
// rather than whenever the old frame is collected. Its sounds are let go by their own parts
// (src/audio/music.ts, player.ts), registered before this.
//
// Nothing here goes through the scene to dispose its geometries, materials and textures one by one:
// losing the context frees everything the GPU holds for it in one go, and this runs on the same
// thread as the level just shown, in its first frames (tools/onepage-memory.mjs reads that the GPU's
// memory comes back). What is left (the frame's scripts and objects) goes when the shell takes the
// frame out; nothing of it is kept on the shell, or the whole frame would stay.
import type { Ctx } from '../main';
import { MEASURING, onRelease, onStill } from './api';

export function installRelease(ctx: Ctx): void {
  // (under the next level's frame: it stops drawing at once)
  onStill(() => ctx.renderer.setAnimationLoop(null));
  onRelease(() => {
    const t = performance.now();
    ctx.renderer.setAnimationLoop(null);
    ctx.renderer.dispose();
    ctx.renderer.forceContextLoss();
    // (how long it took, for tools/onepage-memory.mjs: a string on the shell's page, nothing of this frame's)
    if (MEASURING)
      try {
        window.parent.document.documentElement.dataset.onepageRelease = (performance.now() - t).toFixed(1);
      } catch {
        // (no shell)
      }
  });
}
