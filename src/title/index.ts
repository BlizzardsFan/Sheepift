// The title (?dev=title): the first level's own page with its camera looking up at the paper
// sky. On the sky: the name, a sheep standing in the middle of it, a few clouds, three buttons.
// The meadow is all there underneath (its barns show at the bottom edge), so the camera only
// has to look down again for the game to begin.
import { Group, Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import type { Ctx } from '../main';
import { HELD_ID, keepFrame } from '../render/hold';
import { blowHeldOff, coverComing, takeTitleCloud } from '../flow/title-cloud';
import { buildCloudCover, COVERED } from '../flow/cloud-cover';
import type { CloudCover } from '../flow/cloud-cover';
import { ARRIVE_KEY } from '../flow/onward';
import type { BlowState } from '../flow/title-cloud';
import { arriveOnPaper, takeTitlePaper } from '../flow/title-paper';
import { levelFit } from '../world/camera';
import { loadSave } from '../game/save';
import { beginNewGame, restoreLevel, saving } from '../game/saving';
import { openMenu } from '../menu/open';
import { buildAgainNote } from './again-note';
import { buildTitleButtons } from './buttons';
import type { TitleButton } from './buttons';
import type { TimeHold } from './hold';
import { createIntro, titleSkipVariant } from './intro';
import { lang, onLangChange } from './lang';
import { buildLangSwitch } from './lang-switch';
import { buildTitleLetters } from './letters';
import { createNudge } from './nudge';
import { waitForTitlePictures } from './wait';
import { buildTitleSheep } from './sheep';
import type { TitlePointer } from './sheep';

/** Things of the level that are drawn over the picture: out of sight while the title is up. */
const HUD_NAMES: ReadonlySet<string> = new Set([
  'wool-counter', 'market', 'market-bits', 'market-bar', 'guide-paper', 'guide-sheep', 'guide line', 'guide band', 'guide piece shadow', 'guide piece', 'guide puff', 'grab-fx',
]);

/** Where each cloud is in the picture (x, y in -1 .. 1), how big, how far it is turned (rad). */
const CLOUD_SPOTS: readonly (readonly [number, number, number, number])[] = [
  [-0.93, 0.8, 1.25, 0.4],
  [0.72, 0.93, 0.7, 2.1],
  [0.93, -0.03, 1.05, 3.6],
  [-0.8, -0.43, 0.75, 5.0],
  [0.96, -0.82, 0.8, 1.2],
  [-0.35, 0.97, 0.6, 4.2],
  [0.3, -0.62, 0.5, 2.9],
  [-0.97, 0.1, 0.65, 0.9],
];

export interface TitleHandle {
  /** 1 while the title is up, 0 once the game has the camera. */
  readonly up: number;
}

export function installTitle(ctx: Ctx, hold: TimeHold): TitleHandle {
  const { scene, camera, renderer, tune } = ctx;
  // (the title runs on the page's own clock; the level's, ctx.time, stands still until the game begins)
  const time = hold.real;
  const q = new URLSearchParams(window.location.search);

  const root = new Group();
  root.name = 'title';
  scene.add(root);
  const sheep = buildTitleSheep(tune);
  root.add(sheep.group);
  const letters = buildTitleLetters(tune);
  root.add(letters.group);
  const sky = new Group();
  sky.name = 'title-clouds';
  root.add(sky);
  // "Continue" is there when there is a saved game (?save=none: as it is without one, for looking at it)
  const saved = q.get('save') === 'none' ? null : loadSave();
  const buttons = buildTitleButtons(tune, { lang: lang(), saved: saved !== null });
  const again = buildAgainNote(tune, buttons.root.querySelector<HTMLElement>('[data-title="new"]')!);
  // The language switch, bottom left: the buttons are written again in the other language at a click.
  const langSwitch = buildLangSwitch(tune);
  onLangChange((l) => buttons.setLang(l));
  let langAt = Infinity;

  // How far the title is up: 1 = the camera looks at the sky, 0 = it is the level's.
  let up = 1;
  // Since "new game" was pressed, seconds (-1: not yet); and once the game has the camera.
  let leaving = -1;
  let over = false;

  // The opening: whole the first time in this tab, from the sheep's coming the next times (?intro=off: none, =short / =full: that one; &rush: hurried from the start, for looking at that).
  const SEEN = 'title-seen';
  let seen = false;
  try {
    seen = sessionStorage.getItem(SEEN) === '1';
    sessionStorage.setItem(SEEN, '1');
  } catch {
    seen = false;
  }
  const asked = q.get('intro');
  const at = new Vector3();
  // (back from the end of the game on its bare paper: the whole opening again, the name written onto that paper, once the paper kept over the page has gone: src/flow/title-paper.ts)
  const paperMark = takeTitlePaper();
  const paper = paperMark ? arriveOnPaper(tune, time, paperMark) : null;
  const intro = createIntro(
    {
      tune,
      bus: ctx.bus,
      letters,
      sheep,
      buttons,
    },
    asked === 'short' || (asked !== 'full' && seen && !paper),
  );
  const nudge = createNudge(tune, letters, sheep);
  langSwitch.hide();
  // (back from the end of the game: the title as it stands once its opening is over, under the ending's cloud, which is blown off it: src/flow/title-cloud.ts)
  const blow: BlowState = takeTitleCloud() ? blowHeldOff(ctx, time) : { phase: 'none', by: 0 };
  if (asked === 'off' || blow.phase !== 'none') intro.skip(0);
  // (the opening begins once the title's pictures are all in; opened cold, the bare paper till then: ./wait.ts)
  const pictures = waitForTitlePictures(tune, renderer.domElement, !paper && blow.phase === 'none' && !document.getElementById(HELD_ID));
  if (q.has('rush')) intro.hurry();
  // (&tuck=N, for looking at it: the head goes in and comes out again every N seconds)
  const tuckEvery = Number(q.get('tuck')) || 0;
  let tuckAt = tuckEvery;
  // (&tools, for looking at it: the sheep, the camera and the values are on the page as __title)
  if (q.has('tools')) (window as unknown as { __title?: unknown }).__title = { sheep, camera, tune, letters };
  // (a click or a key does not hurry the opening, unless ?variant=titleskip=on)
  const pressHurries = titleSkipVariant(window.location.search);
  window.addEventListener('keydown', (e) => {
    if (pressHurries && !intro.done && !paper?.waiting && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) intro.hurry();
  });

  // The level's things drawn over the picture, and its pointer on the page, are out of the way.
  const hidden = new Set<Object3D>();
  const hideHud = (): void => {
    for (const o of scene.children) {
      if (!o.visible || !HUD_NAMES.has(o.name)) continue;
      hidden.add(o);
      o.visible = false;
    }
  };
  const style = document.createElement('style');
  style.textContent = 'body.title-up > #speaker { visibility: hidden !important; }';
  document.head.appendChild(style);
  document.body.classList.add('title-up');
  // A press on the canvas is the title's (the sheep's, or nothing): the meadow underneath gets none.
  const pointer: TitlePointer = { on: false, x: 0, y: 0, still: 99, speed: 0 };
  const was = { x: 0, y: 0 };
  const toPicture = (e: PointerEvent): void => {
    const r = renderer.domElement.getBoundingClientRect();
    const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const y = 1 - ((e.clientY - r.top) / Math.max(1, r.height)) * 2;
    if (Math.abs(x - pointer.x) + Math.abs(y - pointer.y) > 0.002) pointer.still = 0;
    pointer.x = x;
    pointer.y = y;
    pointer.on = Math.abs(x) <= 1 && Math.abs(y) <= 1;
  };
  window.addEventListener('pointermove', toPicture);
  document.addEventListener('pointerleave', () => (pointer.on = false));
  ctx.press.register({
    priority: 1000,
    claim(e) {
      if (over) return null;
      // (a press while the camera is on its way down is nothing: it comes down at its own pace)
      if (leaving >= 0) {
        return { move: () => undefined, up: () => undefined, cancel: () => undefined };
      }
      toPicture(e);
      // (a press during the opening is nothing (with ?variant=titleskip=on it plays the rest of it faster); one before it has begun, while the ending's paper is still over the page, is nothing at all)
      if (paper?.waiting) return { move: () => undefined, up: () => undefined, cancel: () => undefined };
      if (!intro.done) {
        if (pressHurries) intro.hurry();
      }
      else if (!buttons.busy && !langSwitch.busy && sheep.hit(pointer.x, pointer.y, camera)) {
        // On the sheep. Let go soon without having moved: a click (the game's own measure of one: sheepMotion.tapPress, grab.tapMove).
        // Held and dragged: its wool is turned, by how far the pointer goes across.
        const from = { x: e.clientX, y: e.clientY, at: performance.now() };
        let last = e.clientX;
        let far = 0;
        let dragging = false;
        const end = (click: boolean): void => {
          if (dragging) sheep.letGo();
          else if (click && (performance.now() - from.at) / 1000 <= tune.get('sheepMotion.tapPress')) sheep.click(pointer.x, pointer.y, camera);
        };
        return {
          move(ev) {
            toPicture(ev);
            far = Math.max(far, Math.hypot(ev.clientX - from.x, ev.clientY - from.y));
            if (!dragging && far > tune.get('grab.tapMove')) dragging = true;
            if (dragging) sheep.turn((ev.clientX - last) * tune.get('title.spinPerPx') * (900 / Math.max(1, renderer.domElement.clientHeight)));
            last = ev.clientX;
          },
          up: () => end(true),
          cancel: () => end(false),
        };
      }
      return { move: () => undefined, up: () => undefined, cancel: () => undefined };
    },
  });

  const forward = new Vector3();
  const upward = new Vector3();
  const anchor = new Vector3();
  let clouds: Mesh[] = [];
  let cloudsFor = '';

  const place = (now: number): void => {
    const canvas = renderer.domElement;
    const { fit } = levelFit(tune, 'level1', camera.aspect, canvas.clientWidth || 1, canvas.clientHeight || 1);
    const level = Math.atan2(fit.position[1] - fit.target[1], fit.position[2] - fit.target[2]);
    const sky0 = (tune.get('title.pitch') * Math.PI) / 180;
    const pitch = level + (sky0 - level) * up;
    camera.position.set(...fit.position);
    camera.rotation.set(-pitch, 0, 0);
    camera.near = up > 0 ? Math.min(fit.near, 1) : fit.near;
    camera.far = up > 0 ? Math.max(fit.far, 400) : fit.far;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // The name stands in front of the camera as it looks at the sky (not as it looks now: it stays
    // where it is in the world while the camera looks down, and so leaves by the top).
    forward.set(0, -Math.sin(sky0), -Math.cos(sky0));
    upward.set(0, Math.cos(sky0), -Math.sin(sky0));
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    // far enough that the whole name fits across with title.sideFree free on each side
    const need = letters.width / (2 * tan * camera.aspect * (1 - 2 * tune.get('title.sideFree')));
    const far = Math.max(tune.get('title.distance'), need);
    anchor.set(...fit.position).addScaledVector(forward, far).addScaledVector(upward, tune.get('title.baseY') * tan * far);
    // (the gap for the sheep is a little left of the middle of the name)
    anchor.x -= letters.offset;
    sheep.group.position.copy(anchor);
    const back = tune.get('title.back');
    letters.group.position.copy(anchor).addScaledVector(forward, back);
    letters.group.rotation.set(-sky0, 0, 0);
    // (further off by `back`, and bigger by as much, so it is as big in the picture as it was laid out)
    letters.group.scale.setScalar((far + back) / far);

    // Clouds: copies of the meadow's own cloud, at their places in the picture, drifting to the right and round again.
    const source = scene.getObjectByName('clouds')?.children[0] as Mesh | undefined;
    const want = Math.min(CLOUD_SPOTS.length, Math.round(tune.get('title.clouds')));
    const key = `${source?.geometry.uuid ?? ''}:${want}`;
    if (source && key !== cloudsFor) {
      cloudsFor = key;
      sky.clear();
      clouds = CLOUD_SPOTS.slice(0, want).map((spot) => {
        const m = source.clone();
        m.castShadow = false;
        m.rotation.set(0, spot[3], 0);
        sky.add(m);
        return m;
      });
    }
    const cloudFar = tune.get('title.cloudFar');
    const halfH = tan * cloudFar;
    const halfW = halfH * camera.aspect;
    const span = 2 * halfW + 8;
    clouds.forEach((m, i) => {
      const spot = CLOUD_SPOTS[i];
      const drift = (((spot[0] * halfW + now * tune.get('title.cloudSpeed') * (0.7 + 0.1 * i) + span / 2) % span) + span) % span - span / 2;
      at.set(...fit.position).addScaledVector(forward, cloudFar + i * 0.8).addScaledVector(upward, spot[1] * halfH + 0.12 * Math.sin(now * 0.4 + i));
      m.position.set(at.x + drift, at.y, at.z);
      m.scale.setScalar(tune.get('title.cloudSize') * spot[2]);
    });
  };

  let registered = false;
  /** "Continue" to a later level: the saved game's level (its page opens under the title's cloud). */
  let thenOpen: 2 | 3 | null = null;
  /** Seconds since that cloud began to come over the title (-1: not yet); the cloud; the page is changing. */
  let covering = -1;
  let cover: CloudCover | null = null;
  let opening = false;
  // "New game" (over a saved game: asked first, a second click) / "continue": the buttons go, the
  // sheep looks down after the camera, the name fades as it leaves by the top. "Settings": the menu.
  /** A button pressed while it was there but the opening was not over yet: done as the opening ends. */
  let pressedEarly: TitleButton | null = null;
  buttons.onClick((which) => {
    if (leaving >= 0 || covering >= 0) return;
    if (!intro.done) {
      // (the press hurries the opening, src/title/intro.ts; the button is there, so it counts: once the opening is over)
      if (buttons.state().some((b) => b.which === which && b.shown && !b.off)) pressedEarly = which;
      return;
    }
    press(which);
  });
  function press(which: TitleButton): void {
    if (which === 'settings') {
      openMenu();
      return;
    }
    if (which === 'new') {
      if (saved && !again.asking) {
        again.ask(time.now);
        return;
      }
      again.drop();
      beginNewGame();
    } else {
      const save = loadSave();
      if (!save) return;
      if (save.level === 1) restoreLevel(1, save);
      else {
        thenOpen = save.level;
        // (this page is only the way there: it must not write the first level over the save as it goes)
        saving()?.stop();
        // not down over the first level's meadow: the title's cloud comes over it, and that level's page opens under the cloud
        covering = 0;
        cover = buildCloudCover(document.body, { name: 'title-out-cloud', top: true });
        buttons.leave(tune.get('title.fadeTime'));
        langSwitch.leave(tune.get('title.fadeTime'));
        ctx.bus.emit('title:start', {});
        return;
      }
    }
    leaving = 0;
    buttons.leave(tune.get('title.fadeTime'));
    langSwitch.leave(tune.get('title.fadeTime'));
    sheep.busy = true;
    sheep.gaze.y = -0.45;
    ctx.bus.emit('title:start', {});
  }
  const finish = (): void => {
    over = true;
    up = 0;
    root.visible = false;
    buttons.root.remove();
    langSwitch.root.remove();
    document.body.classList.remove('title-up');
    for (const o of hidden) o.visible = true;
    hidden.clear();
    // The camera is the level's again, exactly as installCamera leaves it.
    const canvas = renderer.domElement;
    const { fit, fov } = levelFit(tune, 'level1', camera.aspect, canvas.clientWidth || 1, canvas.clientHeight || 1);
    camera.fov = fov;
    camera.near = fit.near;
    camera.far = fit.far;
    camera.position.set(...fit.position);
    camera.lookAt(...fit.target);
    camera.updateProjectionMatrix();
    hold.release();
    ctx.bus.emit('title:over', {});
  };
  /** "Continue" to a later level, the picture all cloud: that level's page, from this frame (src/render/hold.ts), told to open under the cloud (src/flow/onward.ts installArrival). */
  const openLater = (level: 2 | 3): void => {
    opening = true;
    const next = new URLSearchParams(window.location.search);
    next.set('level', String(level));
    try {
      sessionStorage.setItem(ARRIVE_KEY, String(Date.now()));
    } catch {
      // (it just opens)
    }
    // (once this frame is drawn: the cloud is painted over the kept copy, at its own place)
    queueMicrotask(() => {
      void Promise.resolve(keepFrame(renderer.domElement, tune.get('hold.freshMs'))).then(() => {
        window.location.search = `?${next.toString()}`;
      });
    });
  };

  time.onTick((dt, now) => {
    if (over) return;
    if (covering >= 0 && cover) {
      covering += Math.min(dt, 0.05);
      const at = coverComing(covering, tune.get('handover.coverTime'));
      cover.draw(at);
      if (covering >= tune.get('handover.coverTime') && at <= COVERED + 1e-9 && thenOpen !== null && !opening) openLater(thenOpen);
    }
    if (leaving >= 0) {
      leaving += dt;
      const u = Math.min(1, leaving / Math.max(0.05, tune.get('title.downFor')));
      // (slow off, slow on: the same ease both ways)
      up = 1 - u * u * (3 - 2 * u);
      letters.setShow(1 - Math.min(1, Math.max(0, (leaving - tune.get('title.fadeAt')) / Math.max(0.05, tune.get('title.fadeTime')))));
      if (u >= 1) {
        finish();
        return;
      }
    }
    if (!registered) {
      registered = true;
      window.__game?._register({ state: () => ({ title: { up, now: time.now, held: hold.held, intro: { t: intro.t, beat: intro.beat, done: intro.done, rate: intro.rate }, sheep: sheep.state(), nudge: nudge.state(), buttons: buttons.state(), cloud: { ...blow }, paper: paper?.state() ?? null, pictures: pictures.state() } }) });
    }
    pictures.step(now);
    pointer.still += dt;
    // (how fast the pointer goes, in half picture heights a second, evened out over a few frames)
    const sped = dt > 0 ? Math.hypot((pointer.x - was.x) * camera.aspect, pointer.y - was.y) / dt : 0;
    pointer.speed += (sped - pointer.speed) * Math.min(1, dt * 14);
    was.x = pointer.x;
    was.y = pointer.y;
    // (come to on the ending's paper: the clouds are as far on in their drift as the ending's were, and the carried ones give way to them)
    paper?.take();
    place(now + (paper?.lead ?? 0));
    paper?.step(dt, clouds, camera, renderer.domElement);
    hideHud();
    // (a window resized under the title: installCamera has put the level's camera back this tick; place() has set the title's again)
    // (hurried, the opening and the sheep go faster together: several steps of this tick's length, so the springs stay what they are)
    const steps = Math.max(1, Math.round(intro.rate));
    if (tuckEvery > 0 && intro.done && now >= tuckAt) {
      tuckAt = now + tuckEvery;
      if (sheep.out) sheep.goIn();
      else sheep.comeOut();
    }
    for (let i = 0; i < steps; i++) {
      // (the opening waits while the ending's paper is still over the page, and for its pictures)
      if (!paper?.waiting && !pictures.waiting) intro.step(dt, now);
      sheep.step(dt, camera, pointer);
    }
    // (the opening moves the letters itself; after it they make way for the sheep's head)
    if (intro.done) nudge.step(dt, camera);
    if (intro.done && pressedEarly !== null) {
      const which = pressedEarly;
      pressedEarly = null;
      if (leaving < 0 && covering < 0) press(which);
    }
    buttons.step(now);
    again.step(now);
    // (the language switch comes in a moment after the last button)
    if (langAt === Infinity && buttons.state()[2].shown) langAt = now + 0.12;
    if (now >= langAt) langSwitch.pop(now);
    langSwitch.step(now);
  });

  return {
    get up() {
      return up;
    },
  };
}
