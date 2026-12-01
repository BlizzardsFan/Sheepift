// The first and second levels' cards as a shelf (a shop that shows every card, Shop.all; the
// default with ?variant=balance=new): one stamped card for each thing, standing where it is all
// level long, as the third level's row does (../level3/hud/stamp-cards.ts). The same stamped
// tickets as ./stamp-strip.ts, the same moves (up from under the window's edge at the start, a pop
// when there is enough, now and then a small beckon, a shake of the head when there is not).
//
// A card shows the next row of its thing in the table (./shelf-layout.ts): its pictures, its price
// on the strip, and at the top left the thing's level dots, the levels it has filled (as the third
// level's cards). Bought, the stamp comes down on it and it stays; as the stamp fades it turns to the
// thing's next row, or, with none left, to its top: every dot filled, the strip hollow with "max".
// A card whose row is not for sale yet stands back (./shade.ts) with its price to read; when its
// turn comes it wakes with a small shake. The last card, the end of the level, stands a little
// apart; bought, the whole shelf goes down under the window's edge.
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
import { accentOf, inkOn, mixHex, mixPlace, nobuyShake, rgba, stateOf, statePlace } from '../stamp/look';
import type { StampState, StatePlace } from '../stamp/look';
import { createNote } from '../stamp/note';
import { makeTicket, setTicket } from '../stamp/ticket';
import type { Ticket } from '../stamp/ticket';
import { maxWord } from '../stamp/words';
import { layStampPictures } from './lay';
import type { LaidPicture } from './lay';
import { onCard } from './layout';
import type { CardSizes } from './layout';
import type { CardState, Market } from './logic';
import type { Row } from './order';
import { stampPicture } from './paper';
import { shadeLook, shadeVariant } from './shade';
import { fitShelfScale, seatRow, seatsOf, shelfPlaces } from './shelf-layout';
import type { Seat, ShelfSizes } from './shelf-layout';
import { buysOf } from './stamp-strip';
import type { MarketStrip, StripLook } from './strip';

const DEG = Math.PI / 180;
/** How the cards lean, as a share of market.lean. */
const LEANS = [-1, 0.7, -0.4, 0.9, -0.6, 0.3];
const ORDER_BASE = 14;
/** The words-and-strip canvas: this many pixels to one card pixel. */
const FINE = 3;
/** The way from standing back to for sale is drawn in so many steps (the strip and the price are a canvas). */
const SHADE_STEPS = 8;

type AnyRow = Row<string, string, string>;
/** For sale and enough for it; for sale, not enough yet; not for sale yet; nothing more to buy of it. */
type Stage = 'ready' | 'short' | 'locked' | 'max';

interface Placed extends LaidPicture {
  part: Part;
}

interface View {
  seat: Seat;
  /** The row drawn now. */
  row: AnyRow;
  base: number;
  group: Group;
  face: Group;
  ticket: Ticket;
  icons: Placed[];
  /** The pictures are laid as a card bought to the top (only the thing). */
  laidMax: boolean;
  info: Part;
  infoCanvas: HTMLCanvasElement;
  infoTexture: CanvasTexture;
  infoKey: string;
  stamp: Part;
  x: number;
  y: number;
  price: number;
  stage: Stage;
  share: number;
  /** 0 .. 1 lit (enough for it), eased; 0 .. 1 standing back (not for sale yet), eased. */
  light: number;
  dark: number;
  /** Seconds it has been coming up (below 0: it waits), since it lit up, woke, shook its head, was paid for, turned to its next row. */
  up: number;
  sinceLit: number;
  sinceWake: number;
  sinceNo: number;
  sincePaid: number;
  sinceTurn: number;
  /** Drawn once already. */
  drawn: boolean;
  side: number;
  look: StampState;
  place: StatePlace;
  hover: boolean;
  pressed: boolean;
  size: number;
  cueAt: number;
  cueTime: number;
  cueTurn: number;
  cueSwell: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function buildShelf(ctx: Ctx, market: Market<string, string>, look: StripLook): MarketStrip {
  const { scene, camera, renderer, tune, time } = ctx;
  const num = (k: string): number => tune.get(`stampui.${k}` as 'stampui.dot') as number;
  const str = (k: string): string => tune.get(`stampui.${k}` as 'stampui.ink') as unknown as string;
  const nobuy = nobuyShake();
  const no = { x: 0, turn: 0 };
  const shade = shadeVariant();
  const level = rulesHere().id;
  const layer = createScreenLayer('market');
  scene.add(layer.root);
  const redraw = (): void => {
    if (time.paused) time.step(0);
  };
  const pictures = createPictures(renderer, redraw);
  const icon = (name: string): Texture => pictures.load(stampFile(name));
  // Every picture is asked for now, so a card that turns to its next row has that row's at once.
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
    for (const v of views) v.infoKey = '';
    redraw();
  });
  tune.onChange((path) => {
    if (atlasDrawn > 0 && (path.startsWith('counter.zero') || path === 'counter.fiveWide')) drawAtlas();
    if (path.startsWith('stampui.') || path.startsWith('market.')) for (const v of views) v.infoKey = '';
  });

  /** The strip's box on the card, card pixels from its top left. */
  const stripBox = (w: number): { x0: number; y0: number; x1: number; y1: number } => ({ x0: num('stripIn'), y0: num('stripTop'), x1: w - num('stripIn'), y1: num('stripFoot') });
  const shelf = (): ShelfSizes => ({ y: num('shelfY'), width: tune.get('market.width'), height: tune.get('market.height'), gap: num('cardGap'), lastGap: num('shelfLastGap') });
  /** A card as a press and the guide look at it: its "tag" is the strip, on the card. */
  const sizes = (): CardSizes => {
    const s = shelf();
    const b = stripBox(s.width);
    return { y: s.y, width: s.width, height: s.height, gap: s.gap, tagX: 0, tagY: (b.y0 + b.y1) / 2 - s.height / 2, tagWidth: b.x1 - b.x0, tagHeight: b.y1 - b.y0 };
  };

  const seats = seatsOf(look.order);
  const isBought = (id: string): boolean => (market.bought as readonly string[]).includes(id);
  const note = createNote(tune, 40);
  layer.root.add(note.group);

  const setRow = (v: View, row: AnyRow, max = false): void => {
    for (const p of v.icons) {
      v.face.remove(p.part);
      p.part.material.dispose();
    }
    v.icons = layStampPictures(row, tune.get('market.width'), num, max).map((p, k) => {
      const part = makePart('market-icon', icon(p.name), v.base + 0.3 + 0.01 * k);
      v.face.add(part);
      return { part, ...p };
    });
    v.row = row;
    v.laidMax = max;
    v.infoKey = '';
  };

  const views: View[] = seats.map((seat, i) => {
    const group = new Group();
    group.name = `market-card-${seat.thing}`;
    const face = new Group();
    group.add(face);
    layer.root.add(group);
    const base = ORDER_BASE + (i % 3) * 1.5;
    const ticket = makeTicket('market-card', base);
    const infoCanvas = document.createElement('canvas');
    const infoTexture = new CanvasTexture(infoCanvas);
    infoTexture.colorSpace = SRGBColorSpace;
    infoTexture.minFilter = LinearMipmapLinearFilter;
    infoTexture.magFilter = LinearFilter;
    infoTexture.generateMipmaps = true;
    const info = makePart('market-card-info', infoTexture, base + 0.2);
    const stamp = makePart('market-stamp', stampMap, base + 1);
    stamp.visible = false;
    face.add(ticket, info, stamp);
    paperUnder(ticket, () => {
      const q = ticket.material.uniforms.uQuad.value as { x: number; y: number };
      return [tune.get('market.width') / q.x, tune.get('market.height') / q.y];
    });
    const v: View = {
      seat,
      row: seat.rows[0],
      base,
      group,
      face,
      ticket,
      icons: [],
      laidMax: false,
      info,
      infoCanvas,
      infoTexture,
      infoKey: '',
      stamp,
      x: 0,
      y: 0,
      price: 0,
      stage: 'locked',
      share: -1,
      light: 0,
      dark: 1,
      // (they come up one after the other, left to right)
      up: -i * num('shelfStagger'),
      sinceLit: Infinity,
      sinceWake: Infinity,
      sinceNo: Infinity,
      sincePaid: Infinity,
      sinceTurn: Infinity,
      drawn: false,
      side: i % 2 ? 1 : -1,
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
    setRow(v, seatRow(seat, isBought).row);
    return v;
  });

  /** The dots, the strip and the price (or "max"), drawn again when any of them changes. `d`: how far it stands back. */
  const writeInfo = (v: View, o: { lit: boolean; max: boolean; have: number; top: number; d: number; flashK: number }): void => {
    const w = tune.get('market.width');
    const h = tune.get('market.height');
    const accent = accentOf(tune, level);
    const short = !o.lit && !o.max;
    const share = short ? Math.round(Math.min(1, v.share) * 48) / 48 : 1;
    const key = `${v.row.id}|${v.price}|${o.lit}|${o.max}|${o.have}|${o.top}|${share}|${o.d}|${o.flashK}|${atlasDrawn}|${accent}|${w}|${h}|${shade}|${o.max ? maxWord() : ''}`;
    if (key === v.infoKey) return;
    const g = v.infoCanvas.getContext('2d');
    if (!g) return;
    v.infoCanvas.width = Math.round(w * FINE);
    v.infoCanvas.height = Math.round(h * FINE);
    g.setTransform(FINE, 0, 0, FINE, 0, 0);
    g.clearRect(0, 0, w, h);
    const ink = str('ink');
    const paper = short ? str('paperShort') : str('paper');
    const back = shadeLook(tune, shade);
    const d = o.d;
    // (the paper's back: hatched, inside its frame)
    if (d > 0 && back.hatch > 0) {
      const inset = num('cardFrame') + 3;
      g.save();
      g.beginPath();
      g.rect(inset, inset, w - 2 * inset, h - 2 * inset);
      g.clip();
      g.strokeStyle = rgba(ink, back.hatch * d);
      g.lineWidth = 1;
      const step = num('shadeHatchStep');
      for (let x = -h; x < w; x += step) {
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x + h, 0);
        g.stroke();
      }
      g.restore();
    }
    drawDots(g, { x: num('cardDotX'), y: num('cardDotY'), have: o.have, top: o.top, size: num('dot'), gap: num('dotGap'), ink, alpha: lerp(short ? num('shortDots') : 1, back.dots, d), centred: false, one: true });
    const box = stripBox(w);
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    let done = atlasDrawn > 0 && masks('wool') !== null;
    // ("+1", "×4" by the thing: in the level's colour, as the arrows and hearts are stamped)
    const word = o.max ? undefined : v.row.picture.more?.word;
    if (word) {
      const color = short ? mixHex(accent, paper, num('shortAccent')) : accent;
      // (on the dark back of a card not up yet, as faint as the stamped pictures there)
      g.save();
      g.globalAlpha = lerp(1, v.seat.last ? back.lastIconOn : back.iconOn, d);
      done = drawWord(g, word, num('moreX'), num('rowY'), num('moreWord'), d > 0 ? mixHex(color, back.icon, d) : color, num('maxWordBold')) && done;
      g.restore();
    }
    if (o.max) {
      drawStrip(g, box, { fill: mixHex(accent, ink, num('maxLineInk')), hollow: true, line: num('maxLine'), wash: { color: ink, alpha: num('maxWash') } });
      done = drawWord(g, maxWord(), cx, cy, num('maxWord'), mixHex(accent, ink, num('maxWordInk')), num('maxWordBold')) && done;
    } else {
      const faded = mixHex(accent, paper, num('shortAccent'));
      g.save();
      g.globalAlpha = 1 - d;
      drawStrip(g, box, short ? { fill: str('stripShort'), share: share * num('shortFill'), shareColor: faded } : { fill: accent });
      g.restore();
      if (d > 0 && back.stripOn > 0) {
        g.save();
        g.globalAlpha = d * back.stripOn;
        drawStrip(g, box, { fill: back.strip });
        g.restore();
      }
      drawFlash(g, box, str('shortInk'), o.flashK * num('nobuyFlash'));
      const own = short ? (o.flashK > 0 ? mixHex(ink, str('shortInk'), o.flashK) : ink) : inkOn(accent, ink, str('paper'), num('inkOnLight'));
      const ownOn = short && o.flashK < 0.5 ? num('shortPrice') : 1;
      if (atlasDrawn > 0)
        drawAmounts(g, atlas, inkShare, scratch, [{ icon: masks('wool'), n: v.price, faint: true }], {
          cx,
          cy,
          digit: num('digit'),
          money: num('money'),
          advance: tune.get('counter.advance'),
          between: 0,
          color: d > 0 ? mixHex(own, back.price, d) : own,
          faint: lerp(ownOn, back.priceOn, d),
          bold: num('moneyBold'),
        });
    }
    v.infoTexture.dispose();
    v.infoTexture.needsUpdate = true;
    v.infoKey = done ? key : '';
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
  /** The rows listed that take no press yet (their card is still under the stamp of the row before). */
  const waiting = new Set<string>();
  /** Where the cards were on the last frame (what the pointer is over is looked up there). */
  const places0: { id: string; x: number; y: number }[] = [];
  let scale = 1;
  const shaken = { turn: 0, scale: 1 };
  const woken = { turn: 0, scale: 1 };
  const wob = { turn: 0, scale: 1 };
  const stampTint = new Color();
  let hidden = false;
  let away = 0;

  const draw = (dt: number): void => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const s = sizes();
    const sh = shelf();
    scale = fitShelfScale(counterScale(viewW, viewH, tune.get('market.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax')), seats, viewW, tune.get('market.edge'), sh);
    // (the end of the level bought: the whole shelf goes down, as when it is put away)
    const ended = seats.some((seat) => seat.last && isBought(seat.rows[0].id));
    const gone = hidden || ended;
    away = Math.max(0, Math.min(1, away + ((gone ? 1 : -1) * dt) / Math.max(tune.get('market.rise'), 1e-3)));
    layer.root.visible = pictures.ready && away < 1;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth'));
    const homes = shelfPlaces(seats, viewW, viewH, scale, sh);
    const cards = market.cards();
    const down = tune.get('market.stampDown');
    const stay = tune.get('market.stampStay');
    const fade = tune.get('level3hud.stampFade');
    const accent = accentOf(tune, level);
    const ink = str('ink');
    const back = shadeLook(tune, shade);
    places.length = 0;
    waiting.clear();
    const overId = gone ? null : (places0.find((p) => onCard(pointerX, pointerY, p.x, p.y, scale, s))?.id ?? null);
    let noteAt: { id: string; x: number; top: number } | null = null;

    views.forEach((v, i) => {
      v.up += dt;
      v.sinceLit += dt;
      v.sinceWake += dt;
      v.sinceNo += dt;
      v.sincePaid += dt;
      v.sinceTurn += dt;
      const t = v.sincePaid;
      // Under its stamp it is still the row that was paid for; as the stamp fades it turns to the next.
      const stamped = t < down + stay;
      const now = seatRow(v.seat, isBought);
      if (!stamped && (now.row.id !== v.row.id || (now.top && v.stage !== 'max'))) {
        if (now.row.id !== v.row.id) setRow(v, now.row);
        if (t < down + stay + fade) v.sinceTurn = 0;
        // (the next row's strip starts at what there is for it now, not at the full strip of the row just paid for)
        v.share = -1;
      }
      const card = stamped ? undefined : cards.find((c) => c.row.id === v.row.id);
      const stage: Stage = stamped ? 'ready' : now.top ? 'max' : !card || card.state === 'locked' ? 'locked' : card.state === 'ready' ? 'ready' : 'short';
      if (card) v.price = card.price;
      const shown = v.up > 0;
      if (stage !== v.stage && shown && v.drawn && v.sinceTurn > 0) {
        // (its turn has come: a small shake; enough for it: the pop)
        if (v.stage === 'locked' && stage === 'short') v.sinceWake = 0;
        if (stage === 'ready') {
          v.sinceLit = 0;
          v.side = -v.side;
        }
      }
      v.stage = stage;
      const lit = stage === 'ready';
      const max = stage === 'max';
      const short = !lit && !max;
      if (max !== v.laidMax) setRow(v, v.row, max);
      // The level dots (how they are counted: buysOf, ./stamp-strip.ts): how many of the thing's cards
      // are bought; the row just paid for counts once its stamp is down.
      const dots = buysOf(look.order, v.row, look.dotsFrom ?? look.start);
      const bought = dots.cards.filter((r) => (market.levels[r.thing] ?? 0) >= r.level).length;
      const have = max ? dots.top : stamped ? (t >= down ? dots.have : dots.have - 1) : Math.min(bought, dots.top);

      v.group.visible = shown;
      const rise = tune.get('market.rise');
      const in01 = backOut(Math.min(1, Math.max(0, v.up) / rise), tune.get('market.riseOver'));
      const under = (sh.y + sh.height) * scale;
      // (eased over time; at once only the first time it is drawn: a frame of no time, as while the clock is stopped, moves nothing)
      const ease = (rate: number): number => (!v.drawn ? 1 : dt > 0 ? 1 - Math.exp(-rate * dt) : 0);
      v.light += ((lit ? 1 : 0) - v.light) * ease(16);
      const darkTo = stage === 'locked' ? 1 : 0;
      v.dark += (darkTo - v.dark) * ease(num('shadeFollow'));
      if (Math.abs(darkTo - v.dark) < 0.02) v.dark = darkTo;
      const d = v.dark;
      const home = homes[i];
      v.x = home.x;
      let y = home.y + (1 - in01 * (1 - away)) * under - tune.get('market.raise') * scale * v.light * (1 - away);
      const lean = tune.get('market.lean') * DEG * LEANS[i % LEANS.length];

      // under the pointer: lifted, bigger, a wobble as it comes (and as it is pressed)
      const hover = !stamped && !max && v.up > rise && overId === v.row.id;
      if (hover && !v.hover && lit) {
        v.cueAt = time.now;
        v.cueTime = tune.get('title.hoverTime');
        v.cueTurn = tune.get('title.hoverTurn') * v.side;
        v.cueSwell = tune.get('title.hoverWobble');
      }
      v.hover = hover;
      v.pressed = held && (v.pressed || (pressId === v.row.id && v.light > 0.5));
      const state = stateOf({ max: max && !v.pressed, ready: lit || v.pressed, hover: (hover && lit) || v.pressed, down: v.pressed });
      if (state !== v.look) {
        if (state === 'down') {
          v.cueAt = time.now;
          v.cueTime = tune.get('title.downTime');
          v.cueTurn = tune.get('title.hoverTurn') * v.side;
          v.cueSwell = tune.get('title.downWobble');
        }
        v.look = state;
      }
      const k = dt > 0 ? 1 - Math.exp(-num('follow') * dt) : 1;
      mixPlace(v.place, statePlace(tune, state), k, v.place);
      const sizeTo = state === 'down' ? tune.get('title.down') : state === 'hover' ? tune.get('title.hover') : 1;
      v.size += (sizeTo - v.size) * k;
      shake(time.now - v.cueAt, v.cueTime, v.cueTurn, v.cueSwell, wob);

      // lighting up, then a small pop now and then; waking: a smaller shake
      shake(v.sinceLit, tune.get('market.popTime'), tune.get('market.popTurn') * v.side, tune.get('market.popSwell'), shaken);
      shake(v.sinceWake, num('wakeTime'), num('wakeTurn') * v.side, num('wakeSwell'), woken);
      let turn = shaken.turn + woken.turn + wob.turn;
      let swell = shaken.scale * woken.scale * wob.scale * v.size;
      const beckon = tune.get('market.beckon');
      if (lit && !stamped && !hover && v.sinceLit > beckon) {
        const bt = (v.sinceLit === Infinity ? time.now : v.sinceLit) % beckon;
        swell *= shake(bt, 0.5, 0, tune.get('market.beckonSwell')).scale;
      }
      let side = 0;
      if (nobuy) {
        // (pressed without enough, or before its turn: it shakes its head, ../hud/juice.ts nope)
        nope(v.sinceNo, num('nobuyTime'), num('nobuySway') * s.width * scale, num('nobuyTurn'), num('nobuyRate'), no);
        side = no.x;
        turn += no.turn;
      } else {
        const denyT = tune.get('market.denyTime');
        if (v.sinceNo < denyT) turn += tune.get('market.denyTurn') * Math.sin(2 * Math.PI * tune.get('market.denyRate') * v.sinceNo) * (1 - v.sinceNo / denyT) ** 2;
      }

      // paid for: the stamp comes down, the card is pressed flat and springs back, the stamp fades
      let sx = 1;
      let sy = 1;
      v.stamp.visible = t < down + stay + fade;
      if (v.stamp.visible) {
        const fall = Math.min(1, t / down);
        const size = tune.get('market.stamp') * (tune.get('market.stampFrom') + (1 - tune.get('market.stampFrom')) * fall * fall);
        v.stamp.scale.set(size, size, 1);
        v.stamp.position.set(-0.02 * s.width, 0.04 * s.height, 0);
        v.stamp.rotation.z = -0.16;
        const out = Math.max(0, Math.min(1, (t - down - stay) / fade));
        v.stamp.material.uniforms.uOpacity.value = (0.25 + 0.67 * fall) * (1 - out);
        (v.stamp.material.uniforms.uTint.value as Color).copy(stampTint.set(accent));
        const hit = t - down;
        if (hit >= 0) {
          const press = tune.get('market.stampSquash') * Math.exp(-9 * hit) * Math.cos(26 * hit);
          sx = 1 + press * 0.7;
          sy = 1 - press;
          y += 9 * scale * Math.exp(-12 * hit) * Math.cos(26 * hit);
          turn += shake(hit, 0.4, 0.045 * v.side, 0).turn;
        }
      }

      const c = layer.at(v.x + side, y);
      v.group.position.set(c.x, c.y, 0);
      v.group.rotation.z = lean + turn;
      v.group.scale.set(scale * swell * sx, scale * swell * sy, 1);
      v.face.position.set(v.place.faceX, -v.place.faceY, 0);
      v.y = y;

      // the ticket: paper; paler while there is not enough; standing back while it is not for sale
      const own = short ? str('paperShort') : str('paper');
      setTicket(v.ticket, {
        width: s.width,
        height: s.height,
        cut: num('cardCut'),
        paper: d > 0 ? mixHex(own, back.paper, d) : own,
        fill: lerp(1, back.fill, d),
        ink,
        frame: { inset: num('cardFrame'), width: num('frameWidth'), alpha: lerp(short ? num('shortFrame') : num('frameAlpha'), back.frame, d), uneven: num('frameUneven') },
        edge: { x: v.place.edgeX, y: v.place.edgeY, color: d > 0 ? mixHex(short ? str('edgeShort') : ink, back.edge, d) : short ? str('edgeShort') : ink, alpha: lerp(1, back.edgeOn, d) },
        shadow: { x: v.place.shadowX, y: v.place.shadowY, blur: v.place.shadowBlur, alpha: v.place.shadow * lerp(1, back.shadow, d), color: str('shadowColor') },
        ring: state === 'hover' || state === 'down' ? { width: num('ring'), alpha: 1, color: accent } : undefined,
      });

      // the pictures: stamped in ink (arrows and hearts in the level's colour), faint while there is
      // not enough; each hops as the card lights up, and a little as it wakes or turns to its next row
      const faded = mixHex(accent, own, num('shortAccent'));
      const backOn = v.seat.last ? back.lastIconOn : back.iconOn;
      v.icons.forEach((p, n) => {
        const tl = v.sinceLit - 0.05 * n;
        const tw = Math.min(v.sinceWake, v.sinceTurn) - 0.04 * n;
        const jump = tl >= 0 && tl < 0.4 ? shake(tl, 0.4, 0.12 * (n % 2 ? 1 : -1), 0.22) : tw >= 0 && tw < 0.35 ? shake(tw, 0.35, 0.07 * (n % 2 ? 1 : -1), num('wakeHop')) : null;
        const k2 = p.size * (jump ? jump.scale : 1);
        p.part.scale.set(k2, k2, 1);
        p.part.position.set(p.x - s.width / 2, s.height / 2 - p.y, 0);
        p.part.rotation.z = jump ? jump.turn : 0;
        const u = p.part.material.uniforms;
        const accented = IN_ACCENT.has(p.name);
        const tint = accented ? (short ? faded : accent) : ink;
        (u.uTint.value as Color).set(d > 0 ? mixHex(tint, back.icon, d) : tint);
        u.uOpacity.value = lerp(short && !accented ? num('shortIcon') : 1, backOn, d);
      });

      // the dots, the strip, the price
      const want = lit || max ? 1 : Math.min(1, card?.share ?? 0);
      v.share = v.share < 0 ? want : v.share + (want - v.share) * ease(tune.get('market.barFollow'));
      if (Math.abs(want - v.share) < 1e-3) v.share = want;
      const flashK = short && nobuy && d < 0.5 ? Math.round(flash(v.sinceNo, num('nobuyTime')) * 12) / 12 : 0;
      writeInfo(v, { lit, max, have, top: dots.top, d: Math.round(d * SHADE_STEPS) / SHADE_STEPS, flashK });
      v.info.scale.set(s.width, s.height, 1);
      v.info.position.set(0, 0, 0);
      v.drawn = true;

      if (!stamped && !max && shown && !gone) {
        places.push({ id: v.row.id, x: v.x, y, tagX: v.x + s.tagX * scale, tagY: y + s.tagY * scale, state: lit ? 'ready' : stage === 'locked' ? 'locked' : 'shadow' });
        if (hover) noteAt = { id: v.row.id, x: c.x, top: c.y + (s.height / 2) * scale };
      } else if (stamped && !now.top && shown && !gone) {
        // (under its stamp: the thing's next row is on show here already, as every row not bought is,
        // but it takes no press until the card has turned to it)
        places.push({ id: now.row.id, x: v.x, y, tagX: v.x + s.tagX * scale, tagY: y + s.tagY * scale, state: 'locked' });
        waiting.add(now.row.id);
      }
    });
    note.step(dt, noteAt, scale);
    // (those for sale first, then those not yet, each left to right: as in a shop that shows only what is for sale,
    // the first of the list is one that can be bought while there is one)
    places.sort((p, q) => Number(p.state === 'locked') - Number(q.state === 'locked'));
    places0.length = 0;
    for (const p of places) if (!waiting.has(p.id)) places0.push(p);
  };

  draw(0);
  time.onTick(draw);

  const find = (id: string): View | undefined => views.find((v) => v.row.id === id && v.sincePaid >= tune.get('market.stampDown') + tune.get('market.stampStay'));
  return {
    hit(px, py) {
      if (hidden) return null;
      const s = sizes();
      for (const p of places) if (!waiting.has(p.id) && onCard(px, py, p.x, p.y, scale, s)) return p.id;
      return null;
    },
    bought(id) {
      const v = find(id);
      if (!v) return;
      v.sincePaid = 0;
      v.sinceLit = Infinity;
      v.side = -v.side;
    },
    denied(id) {
      const v = find(id);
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
