// The first and second levels' cards in the stamped look (?variant=ui=stamp, the default; =old:
// ./strip.ts). The same cards, the same order, the same moves as there (up from under the window's
// edge, a pop when there is enough, now and then a small beckon, a shake of the head when there is
// not, the stamp and off the sheet when bought), drawn as stamped paper tickets: one ink, the
// pictures stamped on, the level dots at the top left, the price on a strip of the level's colour
// at the foot. The strip fills with the level's colour as the wool comes in.
//
// Five states (src/stamp/look.ts): ready, under the pointer (lifted, a band of the level's colour
// round it, a wobble, a note saying what it gets), held down (pushed onto its thick edge), not enough
// wool (paler, its pictures faint), and, on the third level only, at its top. A press buys it at once,
// as before (./open.ts).
import { CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { Texture } from 'three';
import { CELL_H, CELL_W, drawDigitAtlas, loadHandFont } from '../hud/digits';
import { paperUnder } from '../hud/held';
import { backOut, flash, nope, shake } from '../hud/juice';
import { counterScale } from '../hud/layout';
import { rulesHere } from '../levels/rules';
import type { Ctx } from '../main';
import { createPictures, makePart } from '../shop/paper';
import type { Part } from '../shop/paper';
import { createScreenLayer } from '../shop/screen';
import { drawAmounts, drawDots, drawFlash, drawStrip, drawWord } from '../stamp/face';
import { createMaskImages, IN_ACCENT, stampFile } from '../stamp/icons';
import { accentOf, inkOn, mixHex, mixPlace, nobuyShake, stateOf, statePlace } from '../stamp/look';
import type { StampState, StatePlace } from '../stamp/look';
import { createNote } from '../stamp/note';
import { makeTicket, setTicket } from '../stamp/ticket';
import type { Ticket } from '../stamp/ticket';
import { layStampPictures } from './lay';
import { cardPlace, fitRowScale, onCard } from './layout';
import type { CardSizes } from './layout';
import type { CardState, Market } from './logic';
import type { Row } from './order';
import { stampPicture } from './paper';
import type { MarketStrip, StripLook } from './strip';

const DEG = Math.PI / 180;
/** How the two cards lean, as a share of market.lean. */
const LEANS = [-1, 0.7];
const ORDER_BASE = 14;
/** The words-and-strip canvas: this many pixels to one card pixel. */
const FINE = 3;

interface Placed {
  part: Part;
  name: string;
  x: number;
  y: number;
  size: number;
}

interface View {
  row: Row<string, string, string>;
  seat: number;
  group: Group;
  face: Group;
  ticket: Ticket;
  icons: Placed[];
  info: Part;
  infoCanvas: HTMLCanvasElement;
  infoTexture: CanvasTexture;
  infoKey: string;
  stamp: Part;
  x: number;
  y: number;
  placed: boolean;
  price: number;
  state: CardState;
  share: number;
  light: number;
  up: number;
  sinceLit: number;
  sinceNo: number;
  sincePaid: number;
  side: number;
  /** The state drawn, and how its numbers are eased towards it. */
  look: StampState;
  place: StatePlace;
  /** Under the pointer, how big for that (eased), and its wobble. */
  hover: boolean;
  /** Pressed while under the pointer and not let go yet (it stays pushed down under its stamp). */
  pressed: boolean;
  size: number;
  cueAt: number;
  cueTime: number;
  cueTurn: number;
  cueSwell: number;
}

/**
 * The level dots of a row: as many as the levels the thing has (those the table sells, and the one
 * it starts at when it is there from the start, `start`: the shop's), the row's own `have` among
 * them. So a table that leaves levels out (?variant=balance=new) has a dot for each card, and a
 * level opened straight has as many as the same level come to from the one before (its shop starts
 * higher and leaves the first cards out).
 */
export function dotsOf(order: readonly Row<string, string, string>[], row: Row<string, string, string>, start?: Readonly<Record<string, number>>): { have: number; top: number } {
  const from = start?.[row.thing] ?? 0;
  const levels = [...new Set([...(from >= 1 ? [from] : []), ...order.filter((r) => r.thing === row.thing).map((r) => r.level)])].sort((a, b) => a - b);
  return { have: levels.indexOf(row.level) + 1, top: levels.length };
}

/**
 * The level dots of a card on the shelf (balance=new): one for each time the thing can be bought,
 * what is there from the start (`from`) not counted ("one more" is a thing bought, not a level);
 * `cards`: those rows, `have`: this row's place among them. None on the last card (the "?").
 */
export function buysOf<R extends Row<string, string, string>>(order: readonly R[], row: R, from?: Readonly<Record<string, number>>): { cards: R[]; have: number; top: number } {
  if (row.picture.into === 'question') return { cards: [], have: 0, top: 0 };
  const start = from?.[row.thing] ?? 0;
  const cards = order.filter((r) => r.thing === row.thing && r.level > start);
  return { cards, have: cards.findIndex((r) => r.id === row.id) + 1, top: cards.length };
}

export function buildStampStrip(ctx: Ctx, market: Market<string, string>, look: StripLook): MarketStrip {
  const { scene, camera, renderer, tune, time } = ctx;
  const num = (k: string): number => tune.get(`stampui.${k}` as 'stampui.dot') as number;
  const str = (k: string): string => tune.get(`stampui.${k}` as 'stampui.ink') as unknown as string;
  // (?variant=nobuy=shake|none: how a card pressed without enough for it says no)
  const nobuy = nobuyShake();
  const no = { x: 0, turn: 0 };
  const level = rulesHere().id;
  const layer = createScreenLayer('market');
  scene.add(layer.root);
  const redraw = (): void => {
    if (time.paused) time.step(0);
  };
  const pictures = createPictures(renderer, redraw);
  const icon = (name: string): Texture => pictures.load(stampFile(name));
  for (const row of look.order) for (const i of [...row.picture.in, row.picture.into, ...row.picture.out, row.picture.mark?.icon, row.picture.more?.icon]) if (i) icon(i);
  icon('arrow');
  const stampMap = stampPicture();
  const masks = createMaskImages(() => {
    for (const v of views) v.infoKey = '';
    redraw();
  });
  masks('wool');
  const scratch = document.createElement('canvas');

  const atlas = document.createElement('canvas');
  atlas.width = CELL_W * 10;
  atlas.height = CELL_H;
  let inkShare = 1;
  let atlasDrawn = 0;
  const drawAtlas = (): void => {
    inkShare = drawDigitAtlas(atlas, { wide: tune.get('counter.zeroWide'), lean: tune.get('counter.zeroLean') * DEG, fiveWide: tune.get('counter.fiveWide') });
    atlasDrawn++;
  };
  void loadHandFont().then(() => {
    drawAtlas();
    redraw();
  });
  tune.onChange((path) => {
    if (atlasDrawn > 0 && (path.startsWith('counter.zero') || path === 'counter.fiveWide')) drawAtlas();
    if (path.startsWith('stampui.') || path.startsWith('market.')) for (const v of views) v.infoKey = '';
  });

  /** The strip's box on the card, card pixels from its top left. */
  const stripBox = (w: number): { x0: number; y0: number; x1: number; y1: number } => ({ x0: num('stripIn'), y0: num('stripTop'), x1: w - num('stripIn'), y1: num('stripFoot') });
  const sizes = (): CardSizes => {
    const w = tune.get('market.width');
    const h = tune.get('market.height');
    const b = stripBox(w);
    // (the price is on the card: its "tag" is the strip, for the tests that press it)
    return { y: tune.get('market.y'), width: w, height: h, gap: num('cardGap'), tagX: 0, tagY: (b.y0 + b.y1) / 2 - h / 2, tagWidth: b.x1 - b.x0, tagHeight: b.y1 - b.y0 };
  };

  const views: View[] = [];
  let made = 0;
  const note = createNote(tune, 40);
  layer.root.add(note.group);

  const build = (row: Row<string, string, string>, seat: number): View => {
    const group = new Group();
    const face = new Group();
    group.add(face);
    layer.root.add(group);
    const base = ORDER_BASE + (made++ % 3) * 1.5;
    const ticket = makeTicket('market-card', base);
    const infoCanvas = document.createElement('canvas');
    const infoTexture = new CanvasTexture(infoCanvas);
    infoTexture.colorSpace = SRGBColorSpace;
    infoTexture.minFilter = LinearMipmapLinearFilter;
    infoTexture.magFilter = LinearFilter;
    infoTexture.generateMipmaps = true;
    const info = makePart('market-card-info', infoTexture, base + 0.2);
    face.add(ticket, info);
    const w = tune.get('market.width');
    const icons = layStampPictures(row, w, num).map((p, k) => {
      const part = makePart('market-icon', icon(p.name), base + 0.3 + 0.01 * k);
      face.add(part);
      return { part, ...p };
    });
    const stamp = makePart('market-stamp', stampMap, base + 1);
    stamp.visible = false;
    face.add(stamp);
    paperUnder(ticket, () => {
      const q = ticket.material.uniforms.uQuad.value as { x: number; y: number };
      return [tune.get('market.width') / q.x, tune.get('market.height') / q.y];
    });
    const v: View = {
      row,
      seat,
      group,
      face,
      ticket,
      icons,
      info,
      infoCanvas,
      infoTexture,
      infoKey: '',
      stamp,
      x: 0,
      y: 0,
      placed: false,
      price: 0,
      state: 'shadow',
      share: 0,
      light: 0,
      up: 0,
      sinceLit: Infinity,
      sinceNo: Infinity,
      sincePaid: Infinity,
      side: 1,
      look: 'short',
      place: statePlace(tune, 'short'),
      hover: false,
      pressed: false,
      size: 1,
      cueAt: -Infinity,
      cueTime: 0,
      cueTurn: 0,
      cueSwell: 0,
    };
    views.push(v);
    return v;
  };

  const drop = (v: View): void => {
    v.group.visible = false;
    layer.root.remove(v.group);
    v.group.traverse((o) => {
      const m = (o as Partial<Part>).material;
      if (m) m.dispose();
    });
    v.infoTexture.dispose();
    views.splice(views.indexOf(v), 1);
  };

  /** The dots, the strip and the price, drawn again when any of them changes. */
  const writeInfo = (v: View, short: boolean, lit = 0): void => {
    const w = tune.get('market.width');
    const h = tune.get('market.height');
    const accent = accentOf(tune, level);
    const share = Math.round(Math.min(1, v.share) * 48) / 48;
    // (the flash of a press without enough, in steps: drawn again a few times, not every frame)
    const flashK = short ? Math.round(lit * 12) / 12 : 0;
    const key = `${v.row.id}|${v.price}|${short}|${share}|${atlasDrawn}|${accent}|${w}|${h}|${flashK}`;
    if (key === v.infoKey) return;
    const g = v.infoCanvas.getContext('2d');
    if (!g) return;
    v.infoCanvas.width = Math.round(w * FINE);
    v.infoCanvas.height = Math.round(h * FINE);
    g.setTransform(FINE, 0, 0, FINE, 0, 0);
    g.clearRect(0, 0, w, h);
    const ink = str('ink');
    const paper = short ? str('paperShort') : str('paper');
    const dots = dotsOf(look.order, v.row, look.start);
    drawDots(g, { x: num('cardDotX'), y: num('cardDotY'), have: dots.have, top: dots.top, size: num('dot'), gap: num('dotGap'), ink, alpha: short ? num('shortDots') : 1, centred: false });
    // ("+1", "×4" by the thing: in the level's colour, as the arrows and hearts are stamped)
    const worded = !v.row.picture.more?.word || drawWord(g, v.row.picture.more.word, num('moreX'), num('rowY'), num('moreWord'), short ? mixHex(accent, paper, num('shortAccent')) : accent, num('maxWordBold'));
    const box = stripBox(w);
    const faded = mixHex(accent, paper, num('shortAccent'));
    drawStrip(g, box, short ? { fill: str('stripShort'), share: share * num('shortFill'), shareColor: faded } : { fill: accent });
    drawFlash(g, box, str('shortInk'), flashK * num('nobuyFlash'));
    const color = short ? (flashK > 0 ? mixHex(ink, str('shortInk'), flashK) : ink) : inkOn(accent, ink, str('paper'), num('inkOnLight'));
    if (atlasDrawn > 0)
      drawAmounts(g, atlas, inkShare, scratch, [{ icon: masks('wool'), n: v.price, faint: short && flashK < 0.5 }], {
        cx: (box.x0 + box.x1) / 2,
        cy: (box.y0 + box.y1) / 2,
        digit: num('digit'),
        money: num('money'),
        advance: tune.get('counter.advance'),
        between: 0,
        color,
        faint: num('shortPrice'),
        bold: num('moneyBold'),
      });
    v.infoTexture.dispose();
    v.infoTexture.needsUpdate = true;
    v.infoKey = atlasDrawn > 0 && masks('wool') && worded ? key : '';
  };

  /** What is up, in views: new cards get a free seat; a card that was bought plays out and goes. */
  const all = look.all === true;
  const follow = (): void => {
    const cards = market.cards();
    // (a card had without a press, as a saved game puts back what was bought: it just goes, and
    // takes no presses meant for the card that comes up in its seat)
    for (const v of [...views]) if (v.sincePaid === Infinity && (market.bought as readonly string[]).includes(v.row.id)) drop(v);
    for (const c of cards) {
      let v = views.find((o) => o.row.id === c.row.id && o.sincePaid === Infinity);
      if (!v) {
        if (c.state === 'hidden') continue;
        const taken = new Set(views.filter((o) => o.sincePaid === Infinity).map((o) => o.seat));
        const going = views.find((o) => o.sincePaid < Infinity);
        let seat = 0;
        while (taken.has(seat)) seat++;
        if (cards.length > 1 && going && !taken.has(going.seat)) seat = going.seat;
        v = build(c.row, cards.length > 1 ? Math.min(seat, look.most - 1) : 0);
        const wait = going ? Math.max(0, tune.get('market.stampDown') + tune.get('market.stampStay') + 0.6 * tune.get('market.leave') - going.sincePaid) : 0;
        v.up = -wait;
        v.light = c.state === 'ready' ? 1 : 0;
        v.share = 0;
      }
      if (c.state === 'ready' && v.state !== 'ready' && v.up > 0) {
        v.sinceLit = 0;
        v.side = -v.side;
      }
      // (a shop that shows every card: each sits where it is in the table, of those not bought)
      if (all) v.seat = cards.indexOf(c);
      v.state = c.state;
      v.price = c.price;
    }
  };

  // ----- the pointer: which card it is over, and whether it is held down
  let pointerX = -1;
  let pointerY = -1;
  let held = false;
  const canvasEl = renderer.domElement;
  const toCanvas = (e: PointerEvent): void => {
    const box = canvasEl.getBoundingClientRect();
    pointerX = e.clientX - box.left;
    pointerY = e.clientY - box.top;
  };
  window.addEventListener('pointermove', toCanvas);
  /** The card the pointer went down on (as placed on the last frame drawn). */
  let pressId: string | null = null;
  window.addEventListener('pointerdown', (e) => {
    toCanvas(e);
    if (e.button !== 0) return;
    held = true;
    const s = sizes();
    pressId = hidden ? null : (places0.find((p) => onCard(pointerX, pointerY, p.x, p.y, scale, s))?.id ?? null);
  });
  window.addEventListener('pointerup', () => (held = false));
  window.addEventListener('pointercancel', () => (held = false));
  canvasEl.addEventListener('pointerleave', () => {
    pointerX = -1;
    pointerY = -1;
  });

  const places: { id: string; x: number; y: number; tagX: number; tagY: number; state: CardState }[] = [];
  let scale = 1;
  const shaken = { turn: 0, scale: 1 };
  const wob = { turn: 0, scale: 1 };
  const stampTint = new Color();
  let hidden = false;
  let away = 0;
  let overId: string | null = null;

  const draw = (dt: number): void => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const s = sizes();
    scale = fitRowScale(counterScale(viewW, viewH, tune.get('market.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax')), look.most, viewW, tune.get('market.edge'), s);
    away = Math.max(0, Math.min(1, away + ((hidden ? 1 : -1) * dt) / Math.max(tune.get('market.rise'), 1e-3)));
    layer.root.visible = pictures.ready && away < 1;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth'));
    follow();
    const count = Math.max(1, market.cards().length);
    const down = tune.get('market.stampDown');
    const stay = tune.get('market.stampStay');
    const leave = tune.get('market.leave');
    const accent = accentOf(tune, level);
    places.length = 0;
    // (the card under the pointer, as placed on the last frame)
    overId = hidden ? null : (places0.find((p) => onCard(pointerX, pointerY, p.x, p.y, scale, s))?.id ?? null);
    let noteAt: { id: string; x: number; top: number } | null = null;

    for (const v of [...views]) {
      const live = v.sincePaid === Infinity;
      v.up += dt;
      v.sinceLit += dt;
      v.sinceNo += dt;
      v.sincePaid += dt;
      if (!live && v.sincePaid > down + stay + leave) {
        drop(v);
        continue;
      }
      const home = cardPlace(Math.min(v.seat, count - 1), count, viewW, viewH, scale, s);
      if (!v.placed) v.x = home.x;
      else if (live) v.x += (home.x - v.x) * (1 - Math.exp(-14 * dt));
      v.placed = true;
      v.group.visible = v.up > 0;

      const rise = tune.get('market.rise');
      const in01 = backOut(Math.min(1, Math.max(0, v.up) / rise), tune.get('market.riseOver'));
      const under = (s.y + s.height) * scale;
      v.light += ((v.state === 'ready' || !live ? 1 : 0) - v.light) * (1 - Math.exp(-16 * dt));
      let y = home.y + (1 - in01 * (1 - away)) * under - tune.get('market.raise') * scale * v.light * (1 - away);
      let lean = tune.get('market.lean') * DEG * LEANS[v.seat % LEANS.length];

      // under the pointer: lifted, bigger, a wobble as it comes (and as it is pressed)
      const hover = live && v.up > rise && overId === v.row.id;
      const ready = v.state === 'ready';
      if (hover && !v.hover && ready) {
        v.cueAt = time.now;
        v.cueTime = tune.get('title.hoverTime');
        v.cueTurn = tune.get('title.hoverTurn') * v.side;
        v.cueSwell = tune.get('title.hoverWobble');
      }
      v.hover = hover;
      v.pressed = held && (v.pressed || (pressId === v.row.id && v.light > 0.5));
      const state = stateOf({ max: false, ready: ready || !live, hover: (hover && ready) || v.pressed, down: v.pressed });
      if (state !== v.look) {
        if (state === 'down') {
          v.cueAt = time.now;
          v.cueTime = tune.get('title.downTime');
          v.cueTurn = tune.get('title.hoverTurn') * v.side;
          v.cueSwell = tune.get('title.downWobble');
        }
        v.look = state;
      }
      const to = statePlace(tune, state);
      const k = dt > 0 ? 1 - Math.exp(-num('follow') * dt) : 1;
      mixPlace(v.place, to, k, v.place);
      const sizeTo = state === 'down' ? tune.get('title.down') : state === 'hover' ? tune.get('title.hover') : 1;
      v.size += (sizeTo - v.size) * k;
      shake(time.now - v.cueAt, v.cueTime, v.cueTurn, v.cueSwell, wob);

      // lighting up, then a small pop now and then
      shake(v.sinceLit, tune.get('market.popTime'), tune.get('market.popTurn') * v.side, tune.get('market.popSwell'), shaken);
      let turn = shaken.turn + wob.turn;
      let swell = shaken.scale * wob.scale * v.size;
      const beckon = tune.get('market.beckon');
      if (live && ready && !hover && v.sinceLit > beckon) {
        const t = (v.sinceLit === Infinity ? time.now : v.sinceLit) % beckon;
        swell *= shake(t, 0.5, 0, tune.get('market.beckonSwell')).scale;
      }
      let side = 0;
      if (nobuy) {
        // (pressed without enough: it shakes its head, ../hud/juice.ts nope)
        nope(v.sinceNo, num('nobuyTime'), num('nobuySway') * s.width * scale, num('nobuyTurn'), num('nobuyRate'), no);
        side = no.x;
        turn += no.turn;
      } else {
        const denyT = tune.get('market.denyTime');
        if (v.sinceNo < denyT) turn += tune.get('market.denyTurn') * Math.sin(2 * Math.PI * tune.get('market.denyRate') * v.sinceNo) * (1 - v.sinceNo / denyT) ** 2;
      }

      // paid for: the stamp, then off the sheet
      let sx = 1;
      let sy = 1;
      v.stamp.visible = !live;
      if (!live) {
        const t = v.sincePaid;
        const fall = Math.min(1, t / down);
        const hit = t - down;
        const size = tune.get('market.stamp') * (tune.get('market.stampFrom') + (1 - tune.get('market.stampFrom')) * fall * fall);
        v.stamp.scale.set(size, size, 1);
        v.stamp.position.set(-0.02 * s.width, 0.04 * s.height, 0);
        v.stamp.rotation.z = -0.16;
        v.stamp.material.uniforms.uOpacity.value = 0.25 + 0.67 * fall;
        (v.stamp.material.uniforms.uTint.value as Color).copy(stampTint.set(accent));
        if (hit >= 0) {
          const press = tune.get('market.stampSquash') * Math.exp(-9 * hit) * Math.cos(26 * hit);
          sx = 1 + press * 0.7;
          sy = 1 - press;
          y += 9 * scale * Math.exp(-12 * hit) * Math.cos(26 * hit);
          turn += shake(hit, 0.4, 0.045 * v.side, 0).turn;
        }
        const go = Math.max(0, (t - down - stay) / leave);
        if (go > 0) {
          y += go * go * under * 1.5 - Math.sin(Math.min(1, go * 2) * Math.PI) * 10 * scale;
          lean += v.side * 0.35 * go * go;
        }
      }

      const c = layer.at(v.x + side, y);
      v.group.position.set(c.x, c.y, 0);
      v.group.rotation.z = lean + turn;
      v.group.scale.set(scale * swell * sx, scale * swell * sy, 1);
      v.face.position.set(v.place.faceX, -v.place.faceY, 0);
      v.y = y;

      // the ticket
      const short = live && !ready;
      const dark = live && v.state === 'locked';
      const ink = str('ink');
      const paper = dark ? mixHex(str('paperShort'), ink, num('lockedDim')) : short ? str('paperShort') : str('paper');
      setTicket(v.ticket, {
        width: s.width,
        height: s.height,
        cut: num('cardCut'),
        paper,
        ink,
        frame: { inset: num('cardFrame'), width: num('frameWidth'), alpha: num('frameAlpha') * (short ? num('shortFrame') / num('frameAlpha') : 1), uneven: num('frameUneven') },
        edge: { x: v.place.edgeX, y: v.place.edgeY, color: short ? str('edgeShort') : ink },
        shadow: { x: v.place.shadowX, y: v.place.shadowY, blur: v.place.shadowBlur, alpha: v.place.shadow, color: str('shadowColor') },
        ring: state === 'hover' || state === 'down' ? { width: num('ring'), alpha: 1, color: accent } : undefined,
      });

      // the pictures: stamped in ink (arrows and hearts in the level's colour), faint while there is not enough
      const faded = mixHex(accent, paper, num('shortAccent'));
      v.icons.forEach((p, i) => {
        const t = v.sinceLit - 0.05 * i;
        const jump = t >= 0 && t < 0.4 ? shake(t, 0.4, 0.12 * (i % 2 ? 1 : -1), 0.22) : null;
        const k2 = p.size * (jump ? jump.scale : 1);
        p.part.scale.set(k2, k2, 1);
        p.part.position.set(p.x - s.width / 2, s.height / 2 - p.y, 0);
        p.part.rotation.z = jump ? jump.turn : 0;
        const u = p.part.material.uniforms;
        const accented = IN_ACCENT.has(p.name);
        (u.uTint.value as Color).set(accented ? (short ? faded : accent) : ink);
        u.uOpacity.value = dark ? num('lockedIcon') : short && !accented ? num('shortIcon') : 1;
      });

      // the dots, the strip, the price
      const want = live ? Math.min(1, market.cards().find((o) => o.row.id === v.row.id)?.share ?? 1) : 1;
      v.share += (want - v.share) * (dt > 0 ? 1 - Math.exp(-tune.get('market.barFollow') * dt) : 0);
      if (Math.abs(want - v.share) < 1e-3) v.share = want;
      writeInfo(v, short, nobuy ? flash(v.sinceNo, num('nobuyTime')) : 0);
      v.info.scale.set(s.width, s.height, 1);
      v.info.position.set(0, 0, 0);

      if (live && v.up > 0 && !hidden) {
        places.push({ id: v.row.id, x: v.x, y, tagX: v.x + s.tagX * scale, tagY: y + s.tagY * scale, state: v.state });
        if (hover) noteAt = { id: v.row.id, x: c.x, top: c.y + (s.height / 2) * scale };
      }
    }
    note.step(dt, noteAt, scale);
    places0.length = 0;
    places0.push(...places);
  };
  /** Where the cards were on the last frame (what the pointer is over is looked up there). */
  const places0: { id: string; x: number; y: number }[] = [];

  draw(0);
  time.onTick(draw);

  return {
    hit(px, py) {
      if (hidden) return null;
      const s = sizes();
      for (const p of places) if (onCard(px, py, p.x, p.y, scale, s)) return p.id;
      return null;
    },
    bought(id) {
      const v = views.find((o) => o.row.id === id && o.sincePaid === Infinity);
      if (!v) return;
      v.sincePaid = 0;
      v.side = -v.side;
    },
    denied(id) {
      const v = views.find((o) => o.row.id === id && o.sincePaid === Infinity);
      if (v) v.sinceNo = 0;
    },
    get places() {
      return places;
    },
    get scale() {
      return scale;
    },
    get ready() {
      return pictures.ready;
    },
    hide(on) {
      hidden = on;
    },
    get hidden() {
      return hidden;
    },
  };
}
