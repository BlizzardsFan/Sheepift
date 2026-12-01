// The third level's upgrade cards in the stamped look (?variant=ui=stamp, the default; =old:
// ./cards.ts). The same cards in the same groups and the same moves (a pop when there is enough of
// both, a shake of the head when not, the stamp coming down when bought), drawn as stamped paper
// tickets: the picture stamped in ink, the level dots at the top, and at the foot a strip with the
// price in two rows, wool over cans. The strip is the level's colour when there is enough of both;
// when not, it is grey and the one there is not enough of is written faint, the other in full ink.
//
// At the top level (?variant=maxcard=max, the default): every dot lit, the strip hollow with "max"
// in it; ?variant=maxcard=stamp: as before, the stamp of the last purchase stays on the card.
// Under the pointer a card that can be paid for lifts, with a band of the level's colour round it,
// and a note says what it gets (every card has a note).
// Once every card is at its top a last one comes in at the end of the row, in a group of its own:
// the stamped "?" (../ask.ts), its price on its strip as on the others, no dots; never turned over.
import { CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { CELL_H, CELL_W, drawDigitAtlas, loadHandFont } from '../../hud/digits';
import { paperUnder } from '../../hud/held';
import { flash, nope, shake } from '../../hud/juice';
import { counterScale } from '../../hud/layout';
import type { Ctx } from '../../main';
import { stampPicture } from '../../market/paper';
import { createPictures, makePart } from '../../shop/paper';
import type { Part } from '../../shop/paper';
import { createScreenLayer } from '../../shop/screen';
import { amountWide, drawAmounts, drawDots, drawFlash, drawStrip, drawWord } from '../../stamp/face';
import type { Amount } from '../../stamp/face';
import { createMaskImages, stampFile } from '../../stamp/icons';
import { accentOf, inkOn, maxCard, mixHex, mixPlace, nobuyShake, stateOf, statePlace } from '../../stamp/look';
import type { StampState, StatePlace } from '../../stamp/look';
import { createNote } from '../../stamp/note';
import { maxWord } from '../../stamp/words';
import { makeTicket, setTicket } from '../../stamp/ticket';
import type { Ticket } from '../../stamp/ticket';
import type { Level3Price, Level3State } from '../api';
import { ASK } from '../ask';
import { parseVariants } from '../../world/variant';
import { balanceVariant } from '../../world/variant-balance';
import type { CardName, CardRow } from './cards';
import { CARD_GROUPS, CARD_ORDER, askStep, cardAt, cardPlaces, fitRowScale, shopVariant, shownCards, shownGroups } from './layout';
import type { CardPlace, CardSizes } from './layout';
import { priceSides, shortOf } from './price-row';

const GROUP_SIZES = CARD_GROUPS.map((g) => g.length);
const DEG = Math.PI / 180;
const LEANS = [-0.8, 0.5, -0.3, 0.9, -0.6, 0.2];
/** The words-and-strip canvas: this many pixels to one card pixel. */
const FINE = 3;

interface View {
  name: CardName;
  group: Group;
  face: Group;
  ticket: Ticket;
  icon: Part;
  info: Part;
  infoCanvas: HTMLCanvasElement;
  infoTexture: CanvasTexture;
  infoKey: string;
  stamp: Part;
  light: number;
  full: number;
  sinceLit: number;
  sinceNo: number;
  sincePaid: number;
  side: number;
  wasReady: boolean;
  wasShown: boolean;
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

export function buildStampCardRow(ctx: Ctx, state: () => Level3State, bank: { readonly wool: number; readonly cans: number }, ask: { up(): boolean; price(): Level3Price | null } = { up: () => false, price: () => null }): CardRow {
  const { scene, camera, renderer, tune, time } = ctx;
  const hud = (k: string): number => tune.get(`level3hud.${k}` as 'level3hud.y') as number;
  const num = (k: string): number => tune.get(`stampui.${k}` as 'stampui.dot') as number;
  /** balance=new: the dots count the times a thing is bought (its first level is there from the start), one dot too. */
  const buys = balanceVariant(window.location.search) === 'new';
  const linesAt = (level: number): number => Math.round(tune.get(`level3.linesCount${Math.max(1, Math.min(3, level))}` as 'level3.linesCount1'));
  const str = (k: string): string => tune.get(`stampui.${k}` as 'stampui.ink') as unknown as string;
  // (?variant=nobuy=shake|none: how a card pressed without enough for it says no, as on the other levels)
  const nobuy = nobuyShake();
  const no = { x: 0, turn: 0 };
  const atTop = maxCard();
  /** ?variant=l3short=faint: the side there is not enough of only faint, as the icon sheet has it; =red (the default): in the short ink. */
  const shortLook = parseVariants(window.location.search).l3short === 'faint' ? 'faint' : 'red';
  const layer = createScreenLayer('level3-cards');
  scene.add(layer.root);
  const redraw = (): void => {
    if (time.paused) time.step(0);
  };
  const pictures = createPictures(renderer, redraw);
  const stampMap = stampPicture();
  const masks = createMaskImages(() => {
    for (const v of views) v.infoKey = '';
    redraw();
  });
  masks('wool');
  masks('can');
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
    if (path.startsWith('stampui.') || path.startsWith('level3hud.')) for (const v of views) v.infoKey = '';
  });

  const note = createNote(tune, 40);
  layer.root.add(note.group);

  const views: View[] = [...CARD_ORDER, ASK as CardName].map((name, i) => {
    const group = new Group();
    group.name = `level3-card-${name}`;
    const face = new Group();
    group.add(face);
    layer.root.add(group);
    const base = 14 + (i % 2) * 1.5;
    const ticket = makeTicket('level3-card', base);
    // (the "?": the stamped "?" the first two levels' last cards have)
    const icon = makePart('level3-card-icon', pictures.load(stampFile(name === ASK ? 'question' : name)), base + 0.3);
    const infoCanvas = document.createElement('canvas');
    const infoTexture = new CanvasTexture(infoCanvas);
    infoTexture.colorSpace = SRGBColorSpace;
    infoTexture.minFilter = LinearMipmapLinearFilter;
    infoTexture.magFilter = LinearFilter;
    infoTexture.generateMipmaps = true;
    const info = makePart('level3-card-info', infoTexture, base + 0.2);
    const stamp = makePart('level3-stamp', stampMap, base + 1);
    stamp.visible = false;
    face.add(ticket, info, icon, stamp);
    paperUnder(ticket, () => {
      const q = ticket.material.uniforms.uQuad.value as { x: number; y: number };
      return [hud('width') / q.x, num('l3Height') / q.y];
    });
    return {
      name,
      group,
      face,
      ticket,
      icon,
      info,
      infoCanvas,
      infoTexture,
      infoKey: '',
      stamp,
      light: 0,
      full: 0,
      sinceLit: Infinity,
      sinceNo: Infinity,
      sincePaid: Infinity,
      side: i % 2 ? 1 : -1,
      wasReady: false,
      wasShown: true,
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
  });

  /** The dots, the strip, the price (or "max"), drawn again when any of them changes. */
  const writeInfo = (v: View, have: number, top: number, price: Level3Price | null, short: { wool: boolean; cans: boolean }, look: 'ready' | 'short' | 'max', lit = 0, word = ''): void => {
    const w = hud('width');
    const h = num('l3Height');
    const accent = accentOf(tune, 'level3');
    // (the flash of a press without enough, in steps: drawn again a few times, not every frame)
    const flashK = look === 'short' ? Math.round(lit * 12) / 12 : 0;
    const key = `${shortLook}|${word}|${have}|${top}|${price ? `${price.wool}|${price.cans}` : '-'}|${short.wool}${short.cans}|${look}|${atlasDrawn}|${accent}|${w}|${h}|${atTop}|${maxWord()}|${flashK}`;
    if (key === v.infoKey) return;
    const g = v.infoCanvas.getContext('2d');
    if (!g) return;
    v.infoCanvas.width = Math.round(w * FINE);
    v.infoCanvas.height = Math.round(h * FINE);
    g.setTransform(FINE, 0, 0, FINE, 0, 0);
    g.clearRect(0, 0, w, h);
    const ink = str('ink');
    const isShort = look === 'short';
    const paper = isShort ? str('paperShort') : str('paper');
    // (no dots on the "?": one thing, bought once)
    if (v.name !== ASK) drawDots(g, { x: w / 2, y: num('l3DotY'), have: look === 'max' ? top : have, top, size: num('dot'), gap: num('dotGap'), ink, alpha: isShort ? num('shortDots') : 1, centred: true, one: buys });
    // ("+1", "+2" by the picture of one more line: in ink, as the picture)
    g.save();
    g.globalAlpha = isShort ? num('shortIcon') : 1;
    const worded = !word || drawWord(g, word, w / 2 + num('l3MoreX'), num('l3IconY'), num('l3MoreWord'), ink, num('maxWordBold'));
    g.restore();
    const box = { x0: num('l3StripIn'), y0: num('l3StripTop'), x1: w - num('l3StripIn'), y1: num('l3StripFoot') };
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    let done = atlasDrawn > 0 && masks('wool') !== null && masks('can') !== null;
    if (look === 'max') {
      if (atTop === 'max') {
        drawStrip(g, box, { fill: mixHex(accent, ink, num('maxLineInk')), hollow: true, line: num('maxLine'), wash: { color: ink, alpha: num('maxWash') } });
        done = drawWord(g, maxWord(), cx, cy, num('maxWord'), mixHex(accent, ink, num('maxWordInk')), num('maxWordBold'));
      } else done = true;
    } else if (v.name === ASK && price && price.wool === 0 && price.cans === 0) {
      // (the "?" up again for nothing, ../ask.ts: no price strip, only its picture)
      done = true;
    } else if (price) {
      drawStrip(g, box, { fill: isShort ? str('stripShort') : accent });
      const color = isShort ? ink : inkOn(accent, ink, paper, num('inkOnLight'));
      const look2 = { digit: num('l3Digit'), money: num('l3Money'), advance: tune.get('counter.advance') };
      // (a price of one kind only, the stores' and the trucks': that row alone, in the middle)
      const all = { wool: { icon: masks('wool'), n: price.wool, faint: short.wool }, cans: { icon: masks('can'), n: price.cans, faint: short.cans } };
      const rows: Amount[] = priceSides(price).map((k) => all[k]);
      const rowAt = (i: number): number => (rows.length > 1 ? i - 0.5 : 0) * num('l3RowGap');
      if (atlasDrawn > 0) {
        // (two rows, their pictures one over the other, the whole centred on the strip)
        const wide = Math.max(...rows.map((r) => amountWide(r.n, atlas, inkShare, look2)));
        rows.forEach((r, i) => {
          const rw = amountWide(r.n, atlas, inkShare, look2);
          // (pressed without enough: a flash behind the one there is not enough of, its half of the strip)
          if (r.faint && flashK > 0) {
            const mid = cy + rowAt(i);
            const half = num('l3RowGap') / 2;
            drawFlash(g, { x0: box.x0, y0: Math.max(box.y0, mid - half), x1: box.x1, y1: Math.min(box.y1, mid + half) }, str('shortInk'), flashK * num('nobuyFlash'));
          }
          // (the one there is not enough of: in the short ink, or with l3short=faint the ink faint)
          const red = r.faint && (shortLook === 'red' || flashK >= 0.5);
          drawAmounts(g, atlas, inkShare, scratch, [{ ...r, faint: r.faint && !red }], {
            ...look2,
            cx: cx - wide / 2 + rw / 2,
            cy: cy + rowAt(i),
            between: 0,
            color: red ? str('shortInk') : color,
            faint: num('shortPrice'),
            bold: num('moneyBold') * 0.35,
          });
        });
      }
    }
    v.infoTexture.dispose();
    v.infoTexture.needsUpdate = true;
    v.infoKey = done && worded ? key : '';
  };

  const sizes = (): CardSizes => ({ y: num('l3Y'), width: hud('width'), height: num('l3Height'), gap: hud('gap'), groupGap: hud('groupGap') });
  let places: CardPlace[] = [];
  let onShow: CardName[] = [...CARD_ORDER];
  const shopMode = shopVariant(window.location.search) ?? 'all';
  const shown: { name: CardName; x: number; y: number; ready: boolean; top: boolean }[] = [];
  let scale = 1;
  /** How far the row has made room for the "?", 0 .. 1. */
  let askIn = 0;
  const shaken = { turn: 0, scale: 1 };
  const wob = { turn: 0, scale: 1 };
  const tint = new Color();

  // ----- the pointer: which card it is over, and whether it is held down on one
  let pointerX = -1;
  let pointerY = -1;
  let held = false;
  let pressName: CardName | null = null;
  const canvasEl = renderer.domElement;
  const toCanvas = (e: PointerEvent): void => {
    const box = canvasEl.getBoundingClientRect();
    pointerX = e.clientX - box.left;
    pointerY = e.clientY - box.top;
  };
  const under = (): CardName | null => {
    const i = cardAt(pointerX, pointerY, places, scale, sizes());
    return i >= 0 ? onShow[i] : null;
  };
  window.addEventListener('pointermove', toCanvas);
  window.addEventListener('pointerdown', (e) => {
    toCanvas(e);
    if (e.button !== 0) return;
    held = true;
    pressName = under();
  });
  window.addEventListener('pointerup', () => (held = false));
  window.addEventListener('pointercancel', () => (held = false));
  canvasEl.addEventListener('pointerleave', () => {
    pointerX = -1;
    pointerY = -1;
  });

  const draw = (dt: number): void => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const sz = sizes();
    const s = state();
    const overName = under();
    const showing = shownCards(s.upgrades, shopMode);
    const stampTime = hud('stampDown') + hud('stampStay') + hud('stampFade');
    const paidLately = (u: CardName): boolean => (views.find((v) => v.name === u)?.sincePaid ?? Infinity) < stampTime;
    const upgrades = CARD_ORDER.filter((u) => showing.includes(u) || paidLately(u));
    // (the "?" last, in a group of its own; as it comes in the row slides over to make room for it, never jumps)
    const askShown = ask.up() || paidLately(ASK);
    onShow = askShown ? [...upgrades, ASK] : upgrades;
    const want = askShown ? 1 : 0;
    const slide = tune.get('level3ask.slide');
    askIn = askStep(askIn, want, dt, slide);
    const kIn = askIn * askIn * (3 - 2 * askIn);
    const base = counterScale(viewW, viewH, hud('size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
    const scaleWithout = fitRowScale(base, GROUP_SIZES, viewW, hud('edge'), sz);
    scale = scaleWithout + (fitRowScale(base, [...GROUP_SIZES, 1], viewW, hud('edge'), sz) - scaleWithout) * kIn;
    const without = cardPlaces(shownGroups(upgrades), viewW, viewH, scale, sz);
    const withAsk = cardPlaces([...shownGroups(upgrades), 1], viewW, viewH, scale, sz);
    places = without.map((p, i) => ({ x: p.x + (withAsk[i].x - p.x) * kIn, y: p.y }));
    if (askShown) places.push(withAsk[withAsk.length - 1]);
    layer.root.visible = pictures.ready;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth'));
    const down = hud('stampDown');
    const stay = hud('stampStay');
    const fadeOut = hud('stampFade');
    const accent = accentOf(tune, 'level3');
    const ink = str('ink');
    shown.length = 0;
    let noteAt: { id: string; x: number; top: number } | null = null;

    views.forEach((v, i) => {
      const at = onShow.indexOf(v.name);
      v.group.visible = at >= 0;
      if (at < 0) {
        v.wasShown = false;
        return;
      }
      if (!v.wasShown && dt > 0) {
        v.sinceLit = 0;
        v.side = -v.side;
      }
      v.wasShown = true;
      // (the "?": one level to buy, at its price, until it is bought)
      const up = v.name === ASK ? { level: 0, top: 1, price: ask.price() } : s.upgrades[v.name];
      const top = up.price === null;
      const short = up.price ? shortOf(up.price, bank) : { wool: true, cans: true };
      const ready = !top && !short.wool && !short.cans;
      v.sinceLit += dt;
      v.sinceNo += dt;
      v.sincePaid += dt;
      if (ready && !v.wasReady && v.sincePaid > down + stay) {
        v.sinceLit = 0;
        v.side = -v.side;
      }
      v.wasReady = ready;
      v.light += ((ready ? 1 : 0) - v.light) * (1 - Math.exp(-14 * dt));
      if (dt === 0) v.light = ready ? 1 : v.light;
      const fullNow = top && v.sincePaid >= down ? 1 : 0;
      v.full += (fullNow - v.full) * (1 - Math.exp(-10 * dt));
      if (dt === 0) v.full = fullNow;

      // under the pointer, pressed: as on the other levels (src/market/stamp-strip.ts)
      const hover = overName === v.name;
      if (hover && !v.hover && ready) {
        v.cueAt = time.now;
        v.cueTime = tune.get('title.hoverTime');
        v.cueTurn = tune.get('title.hoverTurn') * v.side;
        v.cueSwell = tune.get('title.hoverWobble');
      }
      v.hover = hover;
      // (pressed on one that could be paid for: it stays pushed down while held, bought or not)
      if (held && !v.pressed && pressName === v.name && (ready || v.sincePaid < 0.2)) v.pressed = true;
      if (!held) v.pressed = false;
      const isMax = top && v.sincePaid >= down;
      const look = stateOf({ max: isMax && !v.pressed, ready: ready || v.pressed, hover: (hover && ready) || v.pressed, down: v.pressed });
      if (look !== v.look && look === 'down') {
        v.cueAt = time.now;
        v.cueTime = tune.get('title.downTime');
        v.cueTurn = tune.get('title.hoverTurn') * v.side;
        v.cueSwell = tune.get('title.downWobble');
      }
      v.look = look;
      const k = dt > 0 ? 1 - Math.exp(-num('follow') * dt) : 1;
      mixPlace(v.place, statePlace(tune, look), k, v.place);
      const sizeTo = look === 'down' ? tune.get('title.down') : look === 'hover' ? tune.get('title.hover') : 1;
      v.size += (sizeTo - v.size) * k;
      shake(time.now - v.cueAt, v.cueTime, v.cueTurn, v.cueSwell, wob);

      const p = places[at];
      let y = p.y - hud('raise') * scale * (ready ? v.light : 0);
      const lean = hud('lean') * DEG * LEANS[i % LEANS.length];
      shake(v.sinceLit, hud('popTime'), hud('popTurn') * v.side, hud('popSwell'), shaken);
      let turn = shaken.turn + wob.turn;
      const swell = shaken.scale * wob.scale * v.size;
      let side = 0;
      if (nobuy) {
        // (pressed without enough: it shakes its head, ../../hud/juice.ts nope)
        nope(v.sinceNo, num('nobuyTime'), num('nobuySway') * sz.width * scale, num('nobuyTurn'), num('nobuyRate'), no);
        side = no.x;
        turn += no.turn;
      } else {
        const denyT = hud('denyTime');
        if (v.sinceNo < denyT) turn += hud('denyTurn') * Math.sin(2 * Math.PI * hud('denyRate') * v.sinceNo) * (1 - v.sinceNo / denyT) ** 2;
      }

      // paid for: the stamp comes down, the card is pressed flat and springs back, the stamp fades
      // (at the top level with maxcard=stamp it stays on, smaller, at the lower right)
      let sx = 1;
      let sy = 1;
      const t = v.sincePaid;
      const keep = top && atTop === 'stamp';
      v.stamp.visible = t < down + stay + fadeOut || keep;
      (v.stamp.material.uniforms.uTint.value as Color).copy(tint.set(accent));
      if (keep && t >= down) {
        const kk = Math.min(1, (t - down) / Math.max(0.01, stay + fadeOut));
        const size = hud('stamp') + (hud('topStamp') - hud('stamp')) * kk;
        v.stamp.scale.set(size, size, 1);
        v.stamp.position.set(hud('topStampX') * kk, (0.06 + (hud('topStampY') - 0.06) * kk) * sz.height, 0);
        v.stamp.rotation.z = -0.2 * v.side;
        v.stamp.material.uniforms.uOpacity.value = 0.92 + (hud('topStampOn') - 0.92) * kk;
      } else if (v.stamp.visible) {
        const fall = Math.min(1, t / down);
        const size = hud('stamp') * (hud('stampFrom') + (1 - hud('stampFrom')) * fall * fall);
        v.stamp.scale.set(size, size, 1);
        v.stamp.position.set(0, 0.06 * sz.height, 0);
        v.stamp.rotation.z = -0.2 * v.side;
        const gone = Math.max(0, Math.min(1, (t - down - stay) / fadeOut));
        v.stamp.material.uniforms.uOpacity.value = (0.25 + 0.67 * fall) * (1 - gone);
      }
      const hit = t - down;
      if (hit >= 0 && hit < down + stay + fadeOut) {
        const press = hud('stampSquash') * Math.exp(-9 * hit) * Math.cos(26 * hit);
        sx = 1 + press * 0.7;
        sy = 1 - press;
        y += 6 * scale * Math.exp(-12 * hit) * Math.cos(26 * hit);
      }

      const c = layer.at(p.x + side, y);
      v.group.position.set(c.x, c.y, 0);
      v.group.rotation.z = lean + turn;
      v.group.scale.set(scale * swell * sx, scale * swell * sy, 1);
      v.face.position.set(v.place.faceX, -v.place.faceY, 0);

      // the ticket, the picture, the dots and the price
      const isShort = look === 'short';
      // (with maxcard=stamp the top card stays as it was: paper, its stamp on it)
      const drawnAs: 'ready' | 'short' | 'max' = look === 'max' ? (atTop === 'max' ? 'max' : 'ready') : isShort ? 'short' : 'ready';
      const paper = isShort ? str('paperShort') : str('paper');
      setTicket(v.ticket, {
        width: sz.width,
        height: sz.height,
        cut: num('l3Cut'),
        paper,
        ink,
        frame: { inset: num('l3Frame'), width: num('frameWidth'), alpha: isShort ? num('shortFrame') : num('frameAlpha'), uneven: num('frameUneven') },
        edge: { x: v.place.edgeX, y: v.place.edgeY, color: isShort ? str('edgeShort') : ink },
        shadow: { x: v.place.shadowX, y: v.place.shadowY, blur: v.place.shadowBlur, alpha: v.place.shadow, color: str('shadowColor') },
        ring: look === 'hover' || look === 'down' ? { width: num('ring'), alpha: 1, color: accent } : undefined,
      });
      const jumpT = t - down;
      const jump = jumpT >= 0 && jumpT < 0.45 ? shake(jumpT, 0.45, 0.14 * v.side, 0.3) : null;
      // (balance=new: the dots count what is bought, the first level not; one more line says how many more)
      const word = buys && v.name === 'lines' && look !== 'max' ? `+${linesAt(up.level + 1) - linesAt(up.level)}` : '';
      const ki = num('l3Icon') * (word ? num('l3MoreIcon') : 1) * (jump ? jump.scale : 1);
      v.icon.scale.set(ki, ki, 1);
      v.icon.position.set(word ? -num('l3MoreShift') : 0, sz.height / 2 - num('l3IconY'), 0);
      v.icon.rotation.z = jump ? jump.turn : 0;
      (v.icon.material.uniforms.uTint.value as Color).set(ink);
      v.icon.material.uniforms.uOpacity.value = isShort ? num('shortIcon') : 1;
      writeInfo(v, buys ? up.level - 1 : up.level, buys ? up.top - 1 : up.top, up.price, short, drawnAs, nobuy ? flash(v.sinceNo, num('nobuyTime')) : 0, word);
      v.info.scale.set(sz.width, sz.height, 1);

      shown.push({ name: v.name, x: p.x, y, ready, top });
      if (hover) noteAt = { id: v.name, x: c.x, top: c.y + (sz.height / 2) * scale };
    });
    note.step(dt, noteAt, scale);
  };

  draw(0);
  time.onTick(draw);

  const find = (name: CardName): View | undefined => views.find((v) => v.name === name);
  return {
    hit(px, py) {
      const i = cardAt(px, py, places, scale, sizes());
      return i >= 0 ? onShow[i] : null;
    },
    bought(name) {
      const v = find(name);
      if (!v) return;
      v.sincePaid = 0;
      v.sinceLit = Infinity;
      v.side = -v.side;
    },
    denied(name) {
      const v = find(name);
      if (v) v.sinceNo = 0;
    },
    get places() {
      return shown;
    },
    get scale() {
      return scale;
    },
    get ready() {
      return pictures.ready;
    },
  };
}
