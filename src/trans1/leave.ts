// The first level's side of the way to the second (./carry.ts): once the level is done, the hand
// lets go and takes nothing more; every sheep still in a thing or in the air comes down (the
// longest wait trans1.waitMost s); then a beat (trans1.glance s), each sheep going on as it was; then the
// flock, the camera and a picture of the world (./picture.ts) are kept, the frame as it is drawn
// is kept over the page change (../render/hold.ts), and the second level's page opens with
// ?from=1, which plays the rest.
import { fadeTicket } from '../menu/ticket-fade';
import type { Ctx } from '../main';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { keepFrame } from '../render/hold';
import { saving } from '../game/saving';
import { carriedSave, keepCarried, trans1Options, trans1Wait } from './carry';
import type { Carried, CarriedStage } from './carry';
import { takePicture, takePictureRaw, takePictureSoon } from './picture';
import { handOver, inFrame, onLastLook } from '../onepage/api';
import { parseVariants } from '../world/variant';
import { cutCloud } from './cloud-carry';
import type { Taken } from './picture';
import { Vector3 } from 'three';

export interface LeaveDeps {
  sheep: SheepHandle;
  grab: GrabHandle;
  wool?: { readonly total: number };
}

export interface Leave {
  /** 'off' before; 'wait' for the sheep to come down; 'look' a beat before the page changes; 'gone' the page is changing. */
  readonly phase: 'off' | 'wait' | 'look' | 'gone';
  start(): void;
}

/** Nothing over the hand while it goes on (over the cloth's own 40). */
const BUSY = 50;

export function installLeave(ctx: Ctx, deps: LeaveDeps, open: (search: string) => void, nextSearch: () => string, stay: () => boolean): Leave {
  const { tune, time, camera, renderer, scene } = ctx;
  const { sheep, grab } = deps;
  let phase: Leave['phase'] = 'off';
  let since = 0;
  ctx.press.register({ priority: BUSY, claim: () => (phase === 'off' ? null : { move() {}, up() {}, cancel() {} }) });

  const down = (): boolean =>
    sheep.sim.sheep.every((s) => {
      if (s.held) return false;
      if (ctx.level1.on && ctx.level1.stations.ownerOf(s.id) !== null) return false;
      const a = sheep.animOf(s.id);
      return !a || (!a.jumping && Math.abs(a.lift) < 0.02);
    });

  /** Each sheep's stage now. */
  const stagesNow = (): Record<number, CarriedStage> => {
    const stages: Record<number, CarriedStage> = {};
    for (const s of sheep.sim.sheep) stages[s.id] = ctx.level1.on ? ctx.level1.life.stageOf(s.id) : 'adult';
    return stages;
  };
  // (the level is done: the saved game is the second level as this flock would begin it, at once, so
  // a reload before the page changes does not lose it; written again with the flock as it goes)
  ctx.bus.on('level1:done', () => {
    saving()?.nextHolds(carriedSave({ flock: sheep.sim.snapshot(), stages: stagesNow(), wool: deps.wool?.total ?? 0 }));
    // (the change begins: the menu's ticket fades away, as over the other two changes; src/menu/ticket-fade.ts)
    fadeTicket(ctx.time, ctx.tune, 0);
  });

  // (?variant=pic1=sync: the world's picture read back and written all at once, the page standing
  // still for it, as it was before)
  const sync = new URLSearchParams(window.location.search).getAll('variant').includes('pic1=sync');
  const keep = (picture: Taken | null): void => {
    const sim = sheep.sim;
    const stages = stagesNow();
    const grown: Record<number, number> = {};
    for (const s of sim.sheep) grown[s.id] = sheep.animOf(s.id)?.grow.x ?? s.scale;
    camera.updateMatrixWorld();
    const dir = camera.getWorldDirection(new Vector3());
    const t = dir.y < -1e-6 ? camera.position.y / -dir.y : 10;
    const target = camera.position.clone().addScaledVector(dir, t);
    const carried: Carried = {
      at: Date.now(),
      flock: sim.snapshot(),
      stages,
      grown,
      camera: { position: camera.position.toArray(), target: target.toArray(), fov: camera.fov, near: camera.near, far: camera.far },
      picture: picture?.info ?? null,
      wool: deps.wool?.total ?? 0,
      sun: tune.get('sun.azimuth'),
    };
    keepCarried(carried, picture?.url ?? null);
    // (in the saved game, on a page that keeps one: the second level as this flock begins it, so a
    // reload or "continue" there has these sheep, this wool and every thing at level 1)
    saving()?.nextHolds(carriedSave(carried));
  };

  // the cloud drifts off out of the picture meanwhile (it is not in the picture taken of the world: it would be smeared over the ground)
  let cloudSince = 0;
  let cloudFrom: Vector3 | null = null;
  // (or, carried over the page change, it goes on to the left as it will over the change, the
  // same time first: ./cloud-carry.ts)
  const carry = (): boolean => tune.get('trans1.cloudCarry');
  const short = trans1Wait(window.location.search) === 'short';
  const cloudGone = (): boolean => cloudSince >= tune.get('trans1.cloudOut');
  const right = new Vector3();
  const goCloud = (dt: number): void => {
    cloudSince += dt;
    const cloud = scene.getObjectByName('clouds');
    if (!cloud || !(dt > 0)) return;
    // (so many CSS px a second on the screen, at the cloud's distance from the camera)
    const view = renderer.domElement.clientHeight || 1;
    const dist = cloud.getWorldPosition(new Vector3()).distanceTo(camera.position);
    const perPx = (2 * dist * Math.tan((camera.fov * Math.PI) / 360)) / view;
    right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    cloud.position.addScaledVector(right, -tune.get('trans1.cloudGo') * window.innerWidth * perPx * dt);
  };
  const driftCloud = (dt: number): void => {
    const cloud = scene.getObjectByName('clouds');
    if (!cloud) {
      cloudSince = Infinity;
      return;
    }
    cloudFrom ??= cloud.position.clone();
    cloudSince += dt;
    const k = Math.min(1, cloudSince / Math.max(1e-3, tune.get('trans1.cloudOut')));
    const far = tune.get('trans1.cloudFar') * k * k;
    cloud.position.set(cloudFrom.x - far, cloudFrom.y + far * 0.35, cloudFrom.z - far * 0.5);
  };

  time.onTick((dt) => {
    if (phase === 'off' || phase === 'gone') return;
    since += dt;
    if (carry()) goCloud(dt);
    else driftCloud(dt);
    if (phase === 'wait') {
      if (grab.held !== null) grab.cancel();
      // (then a beat, the sheep each going on as they were: none of them all at once)
      if ((down() && (cloudGone() || (short && carry()))) || since >= tune.get('trans1.waitMost')) {
        phase = 'look';
        since = 0;
      }
      return;
    }
    if (phase === 'look' && since >= tune.get(short ? 'trans1.glanceShort' : 'trans1.glance') && !stay()) {
      phase = 'gone';
      // (once this frame is drawn: kept, then the page changes)
      queueMicrotask(() => {
        // (the frame is copied at once, before the picture is drawn into a target of its own; then
        // nothing more is drawn, so what shows until the page changes is that frame, and the world's
        // picture is of this same moment. Both are read back and written out without holding the
        // page up: the browser stays free while they are, and the page changes once they are done)
        // (the cloud carried over: ./cloud-carry.ts)
        const cut = carry() ? cutCloud(renderer, scene, camera, scene.getObjectByName('clouds'), tune) : null;
        let kept: Promise<boolean>;
        let cloudKept: Promise<boolean> = Promise.resolve(false);
        // (the cloud is lifted off the frame as it shows now and goes on moving over the page by
        // itself; the frame under it is drawn and kept without it)
        const lifted = cut
          ? cut.lift(() =>
              cut.without(
                () => time.step(0),
                () => keepFrame(renderer.domElement, tune.get('hold.freshMs')),
              ),
            )
          : false;
        if (lifted) {
          cloudKept = lifted.stored;
          kept = lifted.kept;
        } else kept = keepFrame(renderer.domElement, tune.get('hold.freshMs'));
        const wide = tune.get('trans1.wide');
        // (in one page: the pixels handed to the next level's frame as they are, src/onepage/**)
        // (?variant=oppic=jpeg: written out and read back as on two pages, to compare)
        const picture = inFrame() && parseVariants(window.location.search).oppic !== 'jpeg'
          ? takePictureRaw(renderer, scene, camera, wide).then((got): Taken | null => {
              if (!got) return null;
              handOver('picture', got.raw);
              return { url: '', info: got.info };
            })
          : sync
            ? Promise.resolve(takePicture(renderer, scene, camera, wide))
            : takePictureSoon(renderer, scene, camera, wide);
        // (in one page the level goes on being played until the next level's frame is up: its
        // flock as it is then is what the next goes on with, src/onepage/**)
        if (inFrame()) onLastLook(() => ({ flock: sheep.sim.snapshot() }));
        else time.pause();
        void Promise.all([kept, picture, cloudKept]).then(([, taken]) => {
          keep(taken);
          open(nextSearch());
        });
      });
    }
  });

  // (?variant=out1=plain: the last card bought, on at once, without the cloth's wind and wool first)
  const start = (): void => {
    if (phase !== 'off') return;
    phase = 'wait';
    since = 0;
    grab.cancel();
  };
  if (trans1Options(window.location.search).out === 'plain') {
    // (the level is done as the card is bought: the save moves on and the change begins, by level1:done)
    ctx.bus.on('market:buy', ({ thing }) => {
      if (thing === 'cloth' && phase === 'off') ctx.bus.emit('level1:done', {});
    });
  }

  return {
    get phase() {
      return phase;
    },
    start,
  };
}
