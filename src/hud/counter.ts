// The wool counter: a paper tag in a corner of the sheet, its string taped down, a lump of wool
// on it and a hand-written number beside it. The tag, the wool and the tape are cut-out pictures
// (public/ui/). It is drawn in the scene (so it gets the same grain, colour grade and darker
// corners as everything else), just in front of the camera's near plane and facing it, so
// nothing on the map can cover it.
//
// It only listens: every `wool:bank` makes it shake, the number swell and the digits roll on.
import {
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  Object3D,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { Texture } from 'three';
import type { Ctx } from '../main';
import { mulberry32 } from '../world/layout';
import type { FlyTarget } from '../wool/sim';
import { counterVertex, partFragment, partVertex, tagFragment, wheelFragment } from './glsl/counter';
import { paperUnder } from './held';
import { createPress, createSwell, shake } from './juice';
import { cornerRoom, setCornerBox } from './corner';
import { counterScale, counterSpan, iconCentre, iconOnLeft, wheelOffset } from './layout';
import type { Corner, CounterSizes } from './layout';
import { createMeter, rollBackEase, rollEase, wheelAt, wheelCount } from './meter';
import { TAG, TAPE, WOOL, eyeletOf, tagBox } from './parts';
import { CELL_ASPECT, CELL_H, CELL_W, DROP, LEAN, drawDigitAtlas, loadHandFont } from './digits';
import { stampFile } from '../stamp/icons';
import { stampOn, statePlace } from '../stamp/look';
import { makeTicket, setTicket } from '../stamp/ticket';
import type { ZeroShape } from './digits';

export interface Counter {
  /** Where a puff of wool should go to land on the counter (as placed on the last frame drawn). */
  target(out: FlyTarget): FlyTarget;
  /**
   * Start following the clock. Call it after whatever sends `wool:bank` has registered its own
   * tick: the counter then moves in the same frame in which a puff arrives, not one later.
   */
  start(): void;
  /** The whole number the digits show right now (it runs a little behind the wool total while they roll). */
  readonly shown: number;
  /** True once it can be drawn as meant (the font and the pictures are in). */
  readonly ready: boolean;
}

/** A counter other than the wool one (the defaults are the wool counter's). */
export interface CounterOptions {
  /** Name of its root in the scene. */
  name?: string;
  /** Its icon instead of the wool: a square picture that is ready to draw, the thing `fill` of it across. */
  icon?: { map: Texture; fill: number };
  /** Further down the sheet than tune counter.y puts it, pixels (as counter.y). */
  down?: number;
  /**
   * What it counts: called once with the two things to call with each new total (`hit`: it went
   * up, the tag shakes and the number swells; `paid`: it went down). Without it, the wool total
   * (`wool:bank`, `wool:spend`).
   */
  listen?: (hit: (total: number) => void, paid: (total: number) => void) => void;
  /** Its key in __game.state(). */
  stateKey?: string;
  /** In the stamped look (?variant=ui=stamp): its stamped picture (public/ui/stamp/, the wool's when left out), and whether it is the small ticket. */
  stampIcon?: string;
  small?: boolean;
}

/** Wheels that exist: up to 9 999 999. */
const PLACES = 7;
/** Most wisps of wool in the air around the icon at once. */
const WISPS = 48;

/** A wisp of wool thrown off the icon when a puff lands on it. Counter pixels, from the middle of the icon; turns in the plane of the tag. */
interface Wisp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  turn: number;
  spin: number;
}

export function buildCounter(ctx: Ctx, opts: CounterOptions = {}): Counter {
  const { scene, camera, renderer, tune, time, bus } = ctx;

  // root: placed in front of the camera every tick, one unit = one counter pixel. Its middle is
  //   the tag's eyelet, which is where the tag is held (the string through it is taped down).
  // swing: turns and swells around the eyelet when the counter shakes.
  // body: everything on the tag, laid out from the middle of the icon.
  // The tape is on the sheet, not on the tag: it stays still.
  const root = new Group();
  root.name = opts.name ?? 'wool-counter';
  const swing = new Group();
  const body = new Group();
  root.add(swing);
  swing.add(body);
  scene.add(root);

  const unit = new PlaneGeometry(1, 1);

  // The pictures. Until they are in, nothing of the counter is drawn.
  let pictures = 0;
  const loader = new TextureLoader();
  const picture = (file: string): Texture => {
    const done = (): void => {
      pictures++;
      // A paused page only draws when asked to.
      if (time.paused) time.step(0);
    };
    // A picture that fails to load leaves its part out; the counter still counts.
    const texture = loader.load(`${import.meta.env.BASE_URL}${file}`, done, undefined, done);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return texture;
  };
  const PICTURES = 3;
  const tagMap = picture(TAG.file);
  // (the stamped look: a stamped ticket instead of the tag, its picture stamped in ink, no tape)
  const stamp = stampOn();
  const woolMap = stamp ? picture(stampFile(opts.stampIcon ?? 'wool')) : opts.icon ? opts.icon.map : picture(WOOL.file);
  if (opts.icon && !stamp) pictures++;
  const iconFill = stamp ? 1 : opts.icon ? opts.icon.fill : WOOL.fill;
  const tapeMap = picture(TAPE.file);

  const tagMaterial = new ShaderMaterial({
    name: 'wool-counter-tag',
    vertexShader: counterVertex,
    fragmentShader: tagFragment,
    uniforms: {
      uQuad: { value: new Vector2(1, 1) },
      uMap: { value: tagMap },
      uSize: { value: new Vector2(1, 1) },
      uCaps: { value: new Vector3() },
      uTint: { value: new Color() },
      uShadowColor: { value: new Color() },
      uShadow: { value: new Vector4() },
    },
    transparent: true,
    depthWrite: false,
  });
  const tag = new Mesh(unit, tagMaterial);
  tag.renderOrder = 10;
  tag.frustumCulled = false;
  body.add(tag);
  // A carried sheep throws its shadow on the tag's paper (the quad has room for the tag's own
  // shadow around it).
  const tagPaper: [number, number] = [1, 1];
  paperUnder(tag, () => tagPaper);
  const ticket = stamp ? makeTicket(`${opts.name ?? 'wool-counter'}-ticket`, 10) : null;
  if (ticket) {
    body.add(ticket);
    tag.visible = false;
    paperUnder(ticket, () => tagPaper);
  }
  /** Read a stamped-look number (of the small ticket where `small` has its own). */
  const sn = (k: string): number => tune.get(`stampui.${opts.small ? k.replace('counter', 'small') : k}` as 'stampui.counterIcon') as number;

  /** A cut-out picture on the unit quad. `flat`: only its outline, in the shadow colour (set in applyLook). */
  const shadowColor = new Color();
  const part = (name: string, map: Texture, order: number, flat = false, on: Group = body): Mesh<PlaneGeometry, ShaderMaterial> => {
    const material = new ShaderMaterial({
      name,
      vertexShader: partVertex,
      fragmentShader: partFragment,
      uniforms: {
        uMap: { value: map },
        uTint: { value: new Color(1, 1, 1) },
        uFlat: { value: new Vector4(0, 0, 0, flat ? 1 : 0) },
        uBlur: { value: 0 },
        uOpacity: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
    });
    const mesh = new Mesh(unit, material);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    on.add(mesh);
    return mesh;
  };

  // The icon: a lump of wool lying on the tag, and the shade it throws on the paper.
  const iconShade = part('wool-counter-icon-shade', woolMap, 10.5, true);
  const icon = part('wool-counter-icon', woolMap, 12);
  // Where a puff should go: over the icon, off the paper by the icon's radius.
  const aim = new Object3D();
  body.add(aim);

  // The tape that holds the string down, and its faint shade.
  const tapeShade = part('wool-counter-tape-shade', tapeMap, 12.4, true, root);
  const tape = part('wool-counter-tape', tapeMap, 12.5, false, root);

  // Wisps: tiny bits of wool that fly off the icon when wool lands on it.
  const wispMesh = new InstancedMesh(unit, icon.material, WISPS);
  wispMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  wispMesh.count = 0;
  wispMesh.frustumCulled = false;
  wispMesh.renderOrder = 13;
  body.add(wispMesh);
  const wisps: Wisp[] = [];
  const rand = mulberry32(4711);

  // The number: its own group, so it can swell from its end next to the icon.
  const number = new Group();
  body.add(number);
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = CELL_W * 10;
  atlasCanvas.height = CELL_H;
  const atlas = new CanvasTexture(atlasCanvas);
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.generateMipmaps = true;
  const ink = new Color();
  const wheels = Array.from({ length: PLACES }, () => {
    const material = new ShaderMaterial({
      name: 'wool-counter-digit',
      vertexShader: counterVertex,
      fragmentShader: wheelFragment,
      uniforms: {
        uQuad: { value: new Vector2(1, 1) },
        uAtlas: { value: atlas },
        uInk: { value: ink },
        uWheel: { value: new Vector3(-1, -1, 0) },
      },
      transparent: true,
      depthWrite: false,
    });
    const mesh = new Mesh(unit, material);
    mesh.renderOrder = 11;
    mesh.frustumCulled = false;
    mesh.visible = false;
    number.add(mesh);
    return mesh;
  });

  let ready = false;
  const zero = (): ZeroShape => ({ wide: tune.get('counter.zeroWide'), lean: tune.get('counter.zeroLean') * (Math.PI / 180), fiveWide: tune.get('counter.fiveWide') });
  const drawAtlas = (): void => {
    drawDigitAtlas(atlasCanvas, zero());
    atlas.needsUpdate = true;
  };
  // Without the font file the digits are written in whatever the browser has; the counter still counts.
  void loadHandFont().then(() => {
    drawAtlas();
    ready = true;
    // A paused page only draws when asked to.
    if (time.paused) time.step(0);
  });

  let meter = createMeter(0);
  /**
   * Before its first frame: what it is told is what the page opens with (wool carried over from
   * the level before, or from a saved game), shown at once, not rolled up to from 0.
   */
  let opening = true;
  const swell = createSwell();
  const gulp = createSwell();
  const press = createPress();
  /** Seconds since the last puff arrived, and which way that shake started. */
  let sinceHit = Infinity;
  let side = 1;
  /** The number of digits the tag is laid out for; follows the real count smoothly. */
  let digits = 1;

  const hit = (total: number): void => {
    if (opening) {
      meter = createMeter(total);
      return;
    }
    meter.set(total);
    swell.hit();
    gulp.hit();
    press.hit(tune.get('counter.iconSquash'));
    sinceHit = 0;
    side = -side;
    // A few wisps fly off, mostly up and away from the number.
    const away = iconOnLeft(tune.get('counter.corner') as Corner) ? Math.PI : 0;
    const radius = tune.get('counter.icon') / 2;
    for (let i = Math.round(tune.get('counter.wisps')); i > 0 && wisps.length < WISPS; i--) {
      const angle = away + (away === 0 ? 1 : -1) * (1.2 * (rand() * 2 - 1) + 0.8);
      const speed = tune.get('counter.wispSpeed') * (0.6 + 0.6 * rand());
      wisps.push({
        x: Math.cos(angle) * radius * 0.7,
        y: Math.sin(angle) * radius * 0.7,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: tune.get('counter.wispLife') * (0.7 + 0.6 * rand()),
        size: tune.get('counter.wispSize') * (0.7 + 0.6 * rand()),
        turn: rand() * 6.28,
        spin: (rand() * 2 - 1) * 9,
      });
    }
  };

  // Wool paid out: the tag shakes once and the digits roll back down to the new total.
  const paid = (total: number): void => {
    if (opening) {
      meter = createMeter(total);
      return;
    }
    meter.set(total);
    sinceHit = 0;
    side = -side;
  };
  if (opts.listen) opts.listen(hit, paid);
  else {
    bus.on('wool:bank', ({ total }) => hit(total));
    bus.on('wool:spend', ({ total }) => paid(total));
  }

  const applyLook = (): void => {
    const u = tagMaterial.uniforms;
    (u.uTint.value as Color).set(tune.get('counter.paper'));
    shadowColor.set(tune.get('counter.shadowColor'));
    (u.uShadowColor.value as Color).copy(shadowColor);
    // Screen y runs down, the quad's up.
    (u.uShadow.value as Vector4).set(tune.get('counter.shadowX'), -tune.get('counter.shadowY'), tune.get('counter.shadowSoft'), tune.get('counter.shadow'));
    ink.set(tune.get('counter.ink'));
    (icon.material.uniforms.uTint.value as Color).set(stamp ? tune.get('stampui.ink') : tune.get('counter.iconTint'));
    for (const shade of [iconShade, tapeShade]) {
      const flat = shade.material.uniforms.uFlat.value as Vector4;
      flat.set(shadowColor.r, shadowColor.g, shadowColor.b, 1);
    }
    iconShade.material.uniforms.uOpacity.value = tune.get('counter.iconShade');
    iconShade.material.uniforms.uBlur.value = tune.get('counter.iconShadeSoft');
    tape.material.uniforms.uOpacity.value = tune.get('counter.tapeOpacity');
    tapeShade.material.uniforms.uOpacity.value = tune.get('counter.tapeShade');
    tapeShade.material.uniforms.uBlur.value = 1.5;
  };
  applyLook();
  let lookDirty = false;
  tune.onChange((path) => {
    if (path.startsWith('counter.') || path.startsWith('stampui.')) lookDirty = true;
    if (ready && (path.startsWith('counter.zero') || path === 'counter.fiveWide')) drawAtlas();
  });

  // This frame's placement, kept for target().
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const iconWorld = new Vector3();
  let metresPerPixel = 1;
  const shaken = { turn: 0, scale: 1 };
  const wispMatrix = new Matrix4();
  const wispAt = new Vector3();
  const wispTurn = new Quaternion();
  const wispEuler = new Euler();
  const wispScale = new Vector3();
  const degrees = Math.PI / 180;
  const wheel = { from: 0, to: 0, roll: 0 };

  const place = (dt: number): void => {
    if (lookDirty) {
      applyLook();
      lookDirty = false;
    }
    root.visible = pictures >= PICTURES;

    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const scale = counterScale(viewW, viewH, tune.get('counter.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
    // (stamped: a digit's cell is its ink's height over 0.78, as src/hud/digits.ts draws them)
    const cell = stamp ? sn('counterDigit') / 0.78 : tune.get('counter.digit');
    const sizes: CounterSizes = stamp
      ? { icon: sn('counterIcon'), gap: tune.get('stampui.counterGap'), advance: cell * tune.get('counter.advance'), padIcon: tune.get('stampui.counterPadIcon'), padNumber: tune.get('stampui.counterPadNumber') }
      : {
          icon: tune.get('counter.icon'),
          gap: tune.get('counter.gap'),
          advance: tune.get('counter.digit') * tune.get('counter.advance'),
          padIcon: tune.get('counter.padIcon'),
          padNumber: tune.get('counter.padNumber'),
        };
    const corner = tune.get('counter.corner') as Corner;
    const iconLeft = iconOnLeft(corner);

    // The digits roll on, and the tag makes room for a new digit a moment before it is needed.
    meter.step(dt, tune.get('counter.rollRate'), tune.get('counter.rollCatch'));
    const wanted = wheelCount(meter.shown);
    digits = dt > 0 ? wanted + (digits - wanted) * Math.exp(-40 * dt) : digits;
    if (Math.abs(digits - wanted) < 1e-3) digits = wanted;
    // The tag at rest decides where the counter sits; swollen, the number needs a longer tag.
    const big = swell.step(dt, tune.get('counter.swell'), tune.get('counter.swellIn'), tune.get('counter.swellBack'));
    const rest = counterSpan(sizes, digits, iconLeft);
    const span = counterSpan(sizes, digits, iconLeft, big);

    // In front of the camera: far enough behind the near plane that a puff landing on the icon,
    // which is off the paper by the icon's radius, stays inside the view.
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(right, up, back);
    const perPixelAtOne = (2 * Math.tan((camera.fov * Math.PI) / 360)) / viewH;
    const depth = (camera.near + tune.get('counter.depth')) / Math.max(0.5, 1 - sizes.icon * scale * perPixelAtOne * 1.2);
    metresPerPixel = depth * perPixelAtOne;
    // The tag: its paper runs from one end of the span to the other, the string goes on past
    // the end at the window's side. It hangs by its eyelet, and the eyelet stays where it is:
    // a number that swells pushes the icon's end out, towards the middle of the picture.
    const out = iconLeft ? 1 : -1;
    const box = iconLeft ? tagBox(span.left, span.right, tune.get('counter.height')) : tagBox(-span.right, -span.left, tune.get('counter.height'));
    // (stamped: it is held at its end at the window's side, and grows towards the middle)
    const hangAtRest = stamp ? (iconLeft ? rest.right : rest.left) : eyeletOf(rest, iconLeft, box);
    const hang = stamp ? (iconLeft ? span.right : span.left) : eyeletOf(span, iconLeft, box);
    let [restX, cy] = iconCentre(corner, stamp ? tune.get('stampui.counterX') : tune.get('counter.x'), tune.get('counter.y') + (opts.down ?? 0), viewW, viewH, scale, rest);
    // Where its paper is at rest, for the menu's ticket in the corner (./corner.ts), which it then
    // makes room for. (drawn: it and everything it hangs from are shown; the third level hides the meadow's from above)
    let drawn = true;
    for (let o: Object3D | null = root; o; o = o.parent) drawn &&= o.visible;
    if (corner === 'top-right' && drawn) {
      const restBox = stamp ? { left: rest.left, right: rest.right } : tagBox(rest.left, rest.right, tune.get('counter.height'));
      const half = ((stamp ? sn('counterHeight') : tune.get('counter.height')) * scale) / 2;
      setCornerBox(root.name, { left: restX + restBox.left * scale, right: restX + restBox.right * scale, top: cy - half, bottom: cy + half });
    } else setCornerBox(root.name, null);
    if (corner === 'top-right') {
      const room = cornerRoom();
      restX -= room.left;
      cy += room.down;
    }
    const hangX = restX + hangAtRest * scale;
    root.position
      .copy(camera.position)
      .addScaledVector(back, -depth)
      .addScaledVector(right, (hangX - viewW / 2) * metresPerPixel)
      .addScaledVector(up, (viewH / 2 - cy) * metresPerPixel);
    root.quaternion.copy(camera.quaternion);
    root.scale.setScalar(metresPerPixel * scale);

    // The shake of the whole tag, around its eyelet.
    sinceHit += dt;
    shake(sinceHit, tune.get('counter.popTime'), tune.get('counter.popTurn') * side, tune.get('counter.popSwell'), shaken);
    swing.rotation.z = (stamp ? tune.get('stampui.counterTilt') : tune.get('counter.tilt')) * degrees * out + shaken.turn;
    swing.scale.setScalar(shaken.scale);
    body.position.set(-hang, 0, 0);

    // The quad has room around the tag for its shadow. In a left-hand corner the picture is
    // mirrored (the string to the left), and its shadow's offset with it.
    const width = box.right - box.left;
    const margin = Math.abs(tune.get('counter.shadowX')) + Math.abs(tune.get('counter.shadowY')) + tune.get('counter.shadowSoft') + 2;
    const u = tagMaterial.uniforms;
    (u.uQuad.value as Vector2).set(width + 2 * margin, box.height + 2 * margin);
    (u.uSize.value as Vector2).set(width, box.height);
    (u.uCaps.value as Vector3).set(box.capLeft, box.capRight, box.own);
    (u.uShadow.value as Vector4).x = tune.get('counter.shadowX') * out;
    tag.position.set((out * (box.left + box.right)) / 2, 0, 0);
    tag.scale.set(out * (width + 2 * margin), box.height + 2 * margin, 1);
    tagPaper[0] = width / (width + 2 * margin);
    tagPaper[1] = box.height / (box.height + 2 * margin);
    if (ticket) {
      const at = statePlace(tune, 'ready');
      const w = span.right - span.left;
      const h = sn('counterHeight');
      setTicket(ticket, {
        width: w,
        height: h,
        cut: tune.get('stampui.counterCut'),
        paper: tune.get('stampui.paper'),
        ink: tune.get('stampui.ink'),
        frame: { inset: tune.get('stampui.counterFrame'), width: tune.get('stampui.frameWidth'), alpha: tune.get('stampui.frameAlpha'), uneven: tune.get('stampui.frameUneven') },
        edge: { x: at.edgeX, y: at.edgeY, color: tune.get('stampui.ink') },
        shadow: { x: at.shadowX, y: at.shadowY, blur: at.shadowBlur, alpha: at.shadow, color: tune.get('stampui.shadowColor') },
      });
      ticket.position.set((span.left + span.right) / 2, 0, 0);
      const q = ticket.material.uniforms.uQuad.value as Vector2;
      tagPaper[0] = w / q.x;
      tagPaper[1] = h / q.y;
    }

    // The tape lies over the string, half on the sheet.
    const taped = tune.get('counter.tape') && !stamp;
    tape.visible = tapeShade.visible = taped;
    if (taped) {
      const long = tune.get('counter.tapeLength');
      tape.position.set(out * tune.get('counter.tapeX'), tune.get('counter.tapeY'), 0.3);
      tape.rotation.z = out * tune.get('counter.tapeTurn') * degrees;
      tape.scale.set(long, long / TAPE.aspect, 1);
      tapeShade.position.set(tape.position.x + 1, tape.position.y - 1.5, 0.2);
      tapeShade.rotation.z = tape.rotation.z;
      tapeShade.scale.copy(tape.scale);
    }

    // The icon lies on the tag: pressed flat when a puff lands on it, then springs back. Its
    // foot stays where it is while it is flat.
    const radius = sizes.icon / 2;
    const pressed = press.step(dt, 6.5, 9);
    const fat = (sizes.icon / iconFill) * gulp.step(dt, tune.get('counter.iconSwell'), tune.get('counter.swellIn'), tune.get('counter.swellBack'));
    icon.position.set(0, -radius * pressed * 0.8, 0.5);
    icon.rotation.z = stamp ? 0 : tune.get('counter.iconTurn') * degrees;
    icon.scale.set(fat * (1 + pressed * 0.5), fat * (1 - pressed), 1);
    iconShade.position.set(icon.position.x + tune.get('counter.shadowX') * 0.8, icon.position.y - tune.get('counter.shadowY') * 0.8, 0.1);
    iconShade.rotation.z = icon.rotation.z;
    iconShade.scale.copy(icon.scale);
    iconShade.visible = !stamp;
    // Puffs land over the middle of the icon, off the paper by its radius: towards the eye
    // rather than straight out of the picture, since this far from the middle of the view the
    // two differ by several pixels on screen.
    const cos = Math.cos(swing.rotation.z);
    const sin = Math.sin(swing.rotation.z);
    const iconX = hangX - hang * shaken.scale * cos * scale;
    const iconY = cy + hang * shaken.scale * sin * scale;
    const eyeX = -(iconX - viewW / 2) / scale;
    const eyeY = -(viewH / 2 - iconY) / scale;
    const eyeZ = depth / (metresPerPixel * scale);
    const lift = radius / eyeZ;
    aim.position.set((eyeX * cos + eyeY * sin) * lift, (-eyeX * sin + eyeY * cos) * lift, radius);

    // Wisps: out fast, slowing down, sinking a little, shrinking to nothing.
    wispMesh.count = 0;
    for (let i = wisps.length - 1; i >= 0; i--) {
      const w = wisps[i];
      w.age += dt;
      if (w.age >= w.life) {
        wisps.splice(i, 1);
        continue;
      }
      const slow = Math.exp(-4.5 * dt);
      w.vx *= slow;
      w.vy = w.vy * slow - 160 * dt;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.turn += w.spin * dt;
      const left = 1 - w.age / w.life;
      const size = w.size * Math.min(1, w.age / 0.04 + 0.4) * left ** 0.6;
      wispMatrix.compose(wispAt.set(w.x, w.y, 0.8), wispTurn.setFromEuler(wispEuler.set(0, 0, w.turn)), wispScale.set(2 * size, 2 * size, 1));
      wispMesh.setMatrixAt(wispMesh.count++, wispMatrix);
    }
    wispMesh.instanceMatrix.needsUpdate = true;

    // The number swells from its end next to the icon.
    number.position.set(span.numberStart, 0, 1);
    number.scale.setScalar(big);
    for (let p = 0; p < PLACES; p++) {
      const mesh = wheels[p];
      mesh.visible = ready && p < Math.max(wanted, Math.ceil(digits));
      if (!mesh.visible) continue;
      wheelAt(meter.shown, p, wheel);
      const w = mesh.material.uniforms;
      (w.uWheel.value as Vector3).set(wheel.from, wheel.to, meter.falling ? rollBackEase(wheel.roll) : rollEase(wheel.roll));
      (w.uQuad.value as Vector2).set(cell * CELL_ASPECT, cell);
      mesh.position.set(span.numberDir * wheelOffset(sizes.advance, digits, p, iconLeft), cell * DROP[p], 0);
      mesh.rotation.z = LEAN[p];
      mesh.scale.set(cell * CELL_ASPECT, cell, 1);
    }

    root.updateMatrixWorld(true);
    aim.getWorldPosition(iconWorld);
  };

  // Placed once now, so target() is right before the first frame.
  place(0);

  let registered = false;
  const tick = (dt: number): void => {
    opening = false;
    if (!registered) {
      registered = true;
      window.__game?._register({ state: () => ({ [opts.stateKey ?? 'counter']: { shown: Math.floor(meter.shown + 1e-9), settled: meter.settled, ready: ready && pictures >= PICTURES } }) });
    }
    place(dt);
  };
  let started = false;

  return {
    start() {
      if (started) return;
      started = true;
      time.onTick(tick);
    },
    target(out) {
      out.x = iconWorld.x;
      out.y = iconWorld.y;
      out.z = iconWorld.z;
      out.upX = up.x;
      out.upY = up.y;
      out.upZ = up.z;
      out.size = (tune.get('counter.icon') / 2) * tune.get('wool.arriveSize') * root.scale.x;
      return out;
    },
    get shown() {
      return Math.floor(meter.shown + 1e-9);
    },
    get ready() {
      return ready && pictures >= PICTURES;
    },
  };
}
