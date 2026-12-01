// The third level's upgrade cards along the window's bottom edge: one paper card for each upgrade,
// always there, in three groups (the line, the machines, the stores and the trucks). On each a
// picture of what it does, a row of dots for its levels and a price tag clipped under it: so many
// blocks of wool and so many cans (there is no money on this level; both are paid at once,
// ./price-row.ts), the one there is not enough of written in another ink. Made of the first level's
// shop paper (src/market/paper.ts, src/shop/**) on a layer in front of the camera. A card that
// cannot be paid for yet is greyed; when there is enough of both it lights up with a pop; clicked
// without enough it shakes its head; bought, a stamp smacks down on it, it pops, and its picture and
// dots move on to the next level. At the top level its tag is gone and all its dots are lit.
// Once every card is at its top a last one comes in at the end of the row, in a group of its own:
// a "?" (../ask.ts), its price on its tag as on the others, no dots; it is never turned over.
import { CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Vector2, Vector4 } from 'three';
import { CELL_H, CELL_W, drawDigitAtlas, loadHandFont } from '../../hud/digits';
import { paperUnder } from '../../hud/held';
import { shake } from '../../hud/juice';
import { counterScale } from '../../hud/layout';
import type { Ctx } from '../../main';
import { cardPaper, stampPicture } from '../../market/paper';
import { createPictures, makePart, shadeUnder } from '../../shop/paper';
import type { Part } from '../../shop/paper';
import { PRICE_TAG, SLOT, WOOL_ICON } from '../../shop/parts';
import { createScreenLayer } from '../../shop/screen';
import type { Level3Price, Level3State, UpgradeName } from '../api';
import { ASK } from '../ask';
import { lookLevel } from '../upgrades';
import { drawSmileCanIcon, drawUpgradeIcon } from './icons';
import type { IconLook } from './icons';
import { CARD_GROUPS, CARD_ORDER, askStep, cardAt, cardPlaces, fitRowScale, priceFit, shopVariant, shownCards, shownGroups } from './layout';
import type { CardPlace, CardSizes } from './layout';
import { drawPrice, priceKey, shortOf } from './price-row';

const GROUP_SIZES = CARD_GROUPS.map((g) => g.length);

/** A card in the row: an upgrade's, or the last "?" (../ask.ts). */
export type CardName = UpgradeName | typeof ASK;
/** The "?" card's picture (the second level's own "?", src/level2/shop-icons.ts). */
const ASK_PICTURE = 'ui/shop/question.webp';

const LABEL_W = 256;
const LABEL_H = 160;
const DEG = Math.PI / 180;
/** How the cards lean, as a share of level3hud.lean, in turn. */
const LEANS = [-0.8, 0.5, -0.3, 0.9, -0.6, 0.2];
/** How much of the dots' canvas one dot is across (drawPips: a dot's radius is 0.32 of its height). */
const PIP_DOT = (2 * 0.32 * 48) / 256;

export interface CardRow {
  /** The card under a point in CSS pixels (its tag included), or null. */
  hit(px: number, py: number): CardName | null;
  bought(name: CardName): void;
  denied(name: CardName): void;
  /** Every card as drawn on the last frame: where (CSS px), and whether it can be paid for now. */
  readonly places: readonly { name: CardName; x: number; y: number; ready: boolean; top: boolean }[];
  readonly scale: number;
  readonly ready: boolean;
}

interface View {
  name: CardName;
  group: Group;
  card: Part;
  cardShade: Part;
  paper: ReturnType<typeof cardPaper>;
  icon: Part;
  iconTexture: CanvasTexture;
  /** The level its picture and dots were drawn for (-1: not yet). */
  drawnFor: number;
  pips: Part;
  pipsCanvas: HTMLCanvasElement;
  pipsTexture: CanvasTexture;
  tag: Group;
  tagPaper: Part;
  tagShade: Part;
  money: Part;
  label: Part;
  labelCanvas: HTMLCanvasElement;
  labelTexture: CanvasTexture;
  written: string;
  writtenWith: number;
  /** How much of the label's canvas the price takes, across and down (canvas pixels). */
  textWide: number;
  textHigh: number;
  stamp: Part;
  /** 0 greyed .. 1 lit; eased. */
  light: number;
  /** 0 .. 1 at its top level (nothing more to buy: dark, its stamp left on it); eased. */
  full: number;
  /** Seconds since it lit up, since it shook its head, since it was paid for. */
  sinceLit: number;
  sinceNo: number;
  sincePaid: number;
  side: number;
  wasReady: boolean;
  /** Drawn on the last frame. */
  wasShown: boolean;
}

const smooth = (canvas: HTMLCanvasElement): CanvasTexture => {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  return t;
};

/** The dots for an upgrade's levels: `have` of `top` lit. */
function drawPips(canvas: HTMLCanvasElement, have: number, top: number, lit: string, off: string): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width;
  const H = canvas.height;
  g.clearRect(0, 0, W, H);
  const r = H * 0.32;
  const step = Math.min(H * 0.95, (W - 2 * r) / Math.max(1, top - 1));
  const x0 = W / 2 - ((top - 1) * step) / 2;
  g.lineWidth = H * 0.1;
  g.strokeStyle = '#3a2a33';
  for (let i = 0; i < top; i++) {
    g.beginPath();
    g.arc(x0 + i * step, H / 2, r, 0, Math.PI * 2);
    g.fillStyle = i < have ? lit : off;
    g.fill();
    g.stroke();
  }
}

export function buildCardRow(ctx: Ctx, state: () => Level3State, bank: { readonly wool: number; readonly cans: number }, ask: { up(): boolean; price(): Level3Price | null } = { up: () => false, price: () => null }): CardRow {
  const { scene, camera, renderer, tune, time } = ctx;
  const num = (k: string): number => tune.get(`level3hud.${k}` as 'level3hud.y') as number;
  const str = (k: string): string => tune.get(`level3hud.${k}` as 'level3hud.ink') as unknown as string;
  const layer = createScreenLayer('level3-cards');
  scene.add(layer.root);
  const redraw = (): void => {
    if (time.paused) time.step(0);
  };
  const pictures = createPictures(renderer, redraw);
  const slotMap = pictures.load(SLOT.file);
  const tagMap = pictures.load(PRICE_TAG.file);
  const woolMap = pictures.load(WOOL_ICON.file);
  /** What the pictures take from the settings: the first level's shorn sheep's colour. */
  const look = (): IconLook => ({ bare: tune.get('sheepLook2.bodyMid') });
  const stampMap = stampPicture();
  // (the price is written on a canvas with its pictures: the lump of wool as on the counter, the can as on its tag)
  const canIcon = drawSmileCanIcon(128);
  let woolIcon: HTMLImageElement | null = null;
  {
    const img = new Image();
    img.onload = () => {
      woolIcon = img;
      for (const v of views) v.written = '';
      redraw();
    };
    img.src = `${import.meta.env.BASE_URL}${WOOL_ICON.file}`;
  }
  const scratch = document.createElement('canvas');
  // (the "?" card's picture, drawn on its card once it has come in)
  let askIcon: HTMLImageElement | null = null;
  {
    const img = new Image();
    img.onload = () => {
      askIcon = img;
      for (const v of views) if (v.name === ASK) v.drawnFor = -1;
      redraw();
    };
    img.src = `${import.meta.env.BASE_URL}${ASK_PICTURE}`;
  }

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

  const views: View[] = [...CARD_ORDER, ASK as CardName].map((name, i) => {
    const group = new Group();
    group.name = `level3-card-${name}`;
    layer.root.add(group);
    const base = 14 + (i % 2) * 1.5;
    const paper = cardPaper(slotMap, num('width'), num('height'));
    const cardShade = makePart('level3-card-shade', paper.texture, base, true);
    const card = makePart('level3-card', paper.texture, base + 0.1);
    const iconCanvas = document.createElement('canvas');
    iconCanvas.width = iconCanvas.height = 256;
    const iconTexture = smooth(iconCanvas);
    const icon = makePart('level3-card-icon', iconTexture, base + 0.2);
    const pipsCanvas = document.createElement('canvas');
    pipsCanvas.width = 256;
    pipsCanvas.height = 48;
    const pipsTexture = smooth(pipsCanvas);
    const pips = makePart('level3-card-pips', pipsTexture, base + 0.3);
    const tag = new Group();
    const tagShade = makePart('level3-tag-shade', tagMap, base + 0.6, true);
    const tagPaper = makePart('level3-tag', tagMap, base + 0.7);
    // (the price's pictures are on the label now: this one stays hidden)
    const money = makePart('level3-tag-money', woolMap, base + 0.8);
    money.visible = false;
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = LABEL_W;
    labelCanvas.height = LABEL_H;
    const labelTexture = new CanvasTexture(labelCanvas);
    labelTexture.colorSpace = SRGBColorSpace;
    labelTexture.minFilter = LinearMipmapLinearFilter;
    labelTexture.magFilter = LinearFilter;
    labelTexture.generateMipmaps = true;
    const label = makePart('level3-tag-price', labelTexture, base + 0.9);
    tag.add(tagShade, tagPaper, money, label);
    const stamp = makePart('level3-stamp', stampMap, base + 1);
    stamp.visible = false;
    group.add(cardShade, card, icon, pips, tag, stamp);
    paperUnder(card, () => [0.98, 0.96]);
    paperUnder(tagPaper, () => [0.95, 0.9]);
    return {
      name,
      group,
      card,
      cardShade,
      paper,
      icon,
      iconTexture,
      drawnFor: -1,
      pips,
      pipsCanvas,
      pipsTexture,
      tag,
      tagPaper,
      tagShade,
      money,
      label,
      labelCanvas,
      labelTexture,
      written: '',
      writtenWith: -1,
      textWide: 1,
      textHigh: 1,
      stamp,
      light: 0,
      full: 0,
      sinceLit: Infinity,
      sinceNo: Infinity,
      sincePaid: Infinity,
      side: i % 2 ? 1 : -1,
      wasReady: false,
      wasShown: true,
    };
  });

  tune.onChange((path) => {
    if (atlasDrawn > 0 && (path.startsWith('counter.zero') || path === 'counter.fiveWide')) drawAtlas();
    if (path === 'level3hud.width' || path === 'level3hud.height')
      for (const v of views) {
        v.paper.texture.dispose();
        v.paper = cardPaper(slotMap, num('width'), num('height'));
        v.card.material.uniforms.uMap.value = v.paper.texture;
        v.cardShade.material.uniforms.uMap.value = v.paper.texture;
      }
    if (path === 'level3hud.pipLit' || path === 'level3hud.pipOff' || path === 'sheepLook2.bodyMid') for (const v of views) v.drawnFor = -1;
    if (path.startsWith('level3hud.price') || path === 'level3hud.ink' || path === 'level3hud.short') for (const v of views) v.written = '';
  });

  /** The picture and the dots, drawn again when the level changes. */
  const face = (v: View, s: Level3State): void => {
    if (v.name === ASK) {
      // (the "?": its picture once it has loaded, no dots)
      const want = askIcon ? 1 : 0;
      if (v.drawnFor === want) return;
      v.drawnFor = want;
      const g = (v.iconTexture.image as HTMLCanvasElement).getContext('2d');
      if (g) {
        g.clearRect(0, 0, 256, 256);
        if (askIcon) g.drawImage(askIcon, 0, 0, 256, 256);
      }
      v.iconTexture.needsUpdate = true;
      v.pips.visible = false;
      return;
    }
    const up = s.upgrades[v.name];
    if (v.drawnFor === up.level) return;
    v.drawnFor = up.level;
    const next = Math.min(up.top, up.level + 1);
    // (the lines' picture shows how many there would be; at the top, how many there are)
    const count = v.name === 'lines' ? Math.round(tune.get(`level3.linesCount${next}` as 'level3.linesCount1')) : 0;
    // (the cloning machine's picture has as many vats as the machine on the floor will have: with
    // balance=new its three levels look as the old first, third and fifth, ../upgrades.ts lookLevel)
    const picture = drawUpgradeIcon(v.name, v.name === 'clone' ? lookLevel('clone', next) : next, count, look());
    const g = (v.iconTexture.image as HTMLCanvasElement).getContext('2d');
    if (g) {
      g.clearRect(0, 0, 256, 256);
      g.drawImage(picture, 0, 0, 256, 256);
    }
    v.iconTexture.needsUpdate = true;
    drawPips(v.pipsCanvas, up.level, up.top, str('pipLit'), str('pipOff'));
    v.pipsTexture.needsUpdate = true;
  };

  const write = (v: View, price: Level3Price, short: { wool: boolean; cans: boolean }): void => {
    const rows = num('priceRows') > 0.5;
    const key = priceKey(price, short, `${rows}`);
    if (v.written === key && v.writtenWith === atlasDrawn) return;
    const g = v.labelCanvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, LABEL_W, LABEL_H);
    if (atlasDrawn === 0) return;
    // (in canvas pixels: a row is half the canvas high, side by side one row in the middle)
    const cell = (rows ? LABEL_H / 2 : LABEL_H) * 0.92;
    const drawn = drawPrice(
      g,
      atlas,
      inkShare,
      scratch,
      price,
      short,
      { wool: woolIcon, can: canIcon },
      { cell, icon: cell * num('priceIcon'), gap: cell * 0.08, advance: tune.get('counter.advance'), rows, between: cell * 0.3 },
      { ink: str('ink'), short: str('short'), shortIcon: num('shortIcon') },
      LABEL_W / 2,
      LABEL_H / 2,
    );
    v.textWide = Math.min(LABEL_W, drawn.wide);
    v.textHigh = Math.min(LABEL_H, drawn.high);
    v.labelTexture.needsUpdate = true;
    v.written = woolIcon ? key : '';
    v.writtenWith = atlasDrawn;
  };

  const sizes = (): CardSizes => ({ y: num('y'), width: num('width'), height: num('height'), gap: num('gap'), groupGap: num('groupGap') });
  let places: CardPlace[] = [];
  /** The cards drawn, in the row's order (places[i] is onShow[i]'s). */
  let onShow: CardName[] = [...CARD_ORDER];
  const shopMode = shopVariant(window.location.search) ?? 'all';
  const shown: { name: CardName; x: number; y: number; ready: boolean; top: boolean }[] = [];
  let scale = 1;
  /** How far the row has made room for the "?", 0 .. 1. */
  let askIn = 0;
  const shaken = { turn: 0, scale: 1 };
  const veil = new Color();
  const litVeil = new Color();
  const tint = new Color();
  const ink = new Color();
  const shadow = new Color();
  const paperColor = new Color();
  const white = new Color(1, 1, 1);
  const dark = new Color(1, 1, 1);
  const topVeil = new Color();

  const draw = (dt: number): void => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const sz = sizes();
    const s = state();
    // the cards drawn now (./layout.ts shownCards), and one just paid for till its stamp has faded
    // (it may not be one of them any more), the row centred on them; the "?" last, in a group of its own
    const showing = shownCards(s.upgrades, shopMode);
    const stampTime = num('stampDown') + num('stampStay') + num('stampFade');
    const paidLately = (u: CardName): boolean => (views.find((v) => v.name === u)?.sincePaid ?? Infinity) < stampTime;
    const upgrades = CARD_ORDER.filter((u) => showing.includes(u) || paidLately(u));
    const askShown = ask.up() || paidLately(ASK);
    onShow = askShown ? [...upgrades, ASK] : upgrades;
    // (the cards as big as the whole row would make them, however many are drawn now; with the "?", one more:
    // as it comes in the row slides over to make room for it, never jumps)
    const want = askShown ? 1 : 0;
    const slide = tune.get('level3ask.slide');
    askIn = askStep(askIn, want, dt, slide);
    const k = askIn * askIn * (3 - 2 * askIn);
    const base = counterScale(viewW, viewH, num('size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
    const scaleWithout = fitRowScale(base, GROUP_SIZES, viewW, num('edge'), sz);
    scale = scaleWithout + (fitRowScale(base, [...GROUP_SIZES, 1], viewW, num('edge'), sz) - scaleWithout) * k;
    const without = cardPlaces(shownGroups(upgrades), viewW, viewH, scale, sz);
    const withAsk = cardPlaces([...shownGroups(upgrades), 1], viewW, viewH, scale, sz);
    places = without.map((p, i) => ({ x: p.x + (withAsk[i].x - p.x) * k, y: p.y }));
    if (askShown) places.push(withAsk[withAsk.length - 1]);
    layer.root.visible = pictures.ready;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth'));

    veil.set(str('veil'));
    litVeil.set(str('litVeil'));
    tint.set(str('lit')).multiplyScalar(num('litGain'));
    ink.set(str('ink'));
    shadow.set(tune.get('counter.shadowColor'));
    paperColor.set(tune.get('paper.color'));
    const down = num('stampDown');
    const stay = num('stampStay');
    const fadeOut = num('stampFade');
    shown.length = 0;

    views.forEach((v, i) => {
      const at = onShow.indexOf(v.name);
      v.group.visible = at >= 0;
      if (at < 0) {
        v.wasShown = false;
        return;
      }
      // (one that comes into the shop pops as it shows)
      if (!v.wasShown && dt > 0) {
        v.sinceLit = 0;
        v.side = -v.side;
      }
      v.wasShown = true;
      // (the "?": one level to buy, at its price, until it is bought)
      const up = v.name === ASK ? { price: ask.price() } : s.upgrades[v.name];
      const top = up.price === null;
      // (what the tags show: a truck's load once it is seen to drive out, ../shown-bank.ts)
      const short = up.price ? shortOf(up.price, bank) : { wool: true, cans: true };
      const ready = !top && !short.wool && !short.cans;
      face(v, s);
      v.sinceLit += dt;
      v.sinceNo += dt;
      v.sincePaid += dt;
      // lit up: a pop (not while its stamp is still on it)
      if (ready && !v.wasReady && v.sincePaid > down + stay) {
        v.sinceLit = 0;
        v.side = -v.side;
      }
      v.wasReady = ready;
      v.light += ((ready ? 1 : 0) - v.light) * (1 - Math.exp(-14 * dt));
      if (dt === 0) v.light = ready ? 1 : v.light;
      // (at the top it darkens only once the stamp of the last purchase is down)
      const fullNow = top && v.sincePaid >= down ? 1 : 0;
      v.full += (fullNow - v.full) * (1 - Math.exp(-10 * dt));
      if (dt === 0) v.full = fullNow;

      const p = places[at];
      let y = p.y - num('raise') * scale * (ready ? v.light : 0);
      const lean = num('lean') * DEG * LEANS[i % LEANS.length];
      shake(v.sinceLit, num('popTime'), num('popTurn') * v.side, num('popSwell'), shaken);
      let turn = shaken.turn;
      const swell = shaken.scale;
      const denyT = num('denyTime');
      if (v.sinceNo < denyT) turn += num('denyTurn') * Math.sin(2 * Math.PI * num('denyRate') * v.sinceNo) * (1 - v.sinceNo / denyT) ** 2;

      // paid for: the stamp comes down, the card is pressed flat and springs back, the stamp fades
      let sx = 1;
      let sy = 1;
      const t = v.sincePaid;
      v.stamp.visible = t < down + stay + fadeOut || top;
      if (top && t >= down) {
        // at the top level the stamp stays on, a little smaller, eased from where it came down
        const k = Math.min(1, (t - down) / Math.max(0.01, stay + fadeOut));
        const size = num('stamp') + (num('topStamp') - num('stamp')) * k;
        v.stamp.scale.set(size, size, 1);
        // (moved down to the card's lower right corner, so the picture still shows what it was)
        v.stamp.position.set(num('topStampX') * k, (0.06 + (num('topStampY') - 0.06) * k) * sz.height, 0);
        v.stamp.rotation.z = -0.2 * v.side;
        v.stamp.material.uniforms.uOpacity.value = 0.92 + (num('topStampOn') - 0.92) * k;
        (v.stamp.material.uniforms.uTint.value as Color).set(str('stampColor'));
      }
      if (v.stamp.visible && !(top && t >= down)) {
        const fall = Math.min(1, t / down);
        const size = num('stamp') * (num('stampFrom') + (1 - num('stampFrom')) * fall * fall);
        v.stamp.scale.set(size, size, 1);
        v.stamp.position.set(0, 0.06 * sz.height, 0);
        v.stamp.rotation.z = -0.2 * v.side;
        const gone = Math.max(0, Math.min(1, (t - down - stay) / fadeOut));
        v.stamp.material.uniforms.uOpacity.value = (0.25 + 0.67 * fall) * (1 - gone);
        (v.stamp.material.uniforms.uTint.value as Color).set(str('stampColor'));
      }
      // (the card pressed flat under the stamp and springing back)
      const hit = t - down;
      if (hit >= 0 && hit < down + stay + fadeOut) {
        const press = num('stampSquash') * Math.exp(-9 * hit) * Math.cos(26 * hit);
        sx = 1 + press * 0.7;
        sy = 1 - press;
        y += 6 * scale * Math.exp(-12 * hit) * Math.cos(26 * hit);
      }

      const c = layer.at(p.x, y);
      v.group.position.set(c.x, c.y, 0);
      v.group.rotation.z = lean + turn;
      v.group.scale.set(scale * swell * sx, scale * swell * sy, 1);

      v.paper.draw();
      const offX = num('shadowX') * (1 + 0.6 * v.light);
      const offY = -num('shadowY') * (1 + 0.6 * v.light);
      v.card.scale.set(sz.width, sz.height, 1);
      shadeUnder(v.cardShade, v.card, offX, offY);

      // the picture (a pop of its own just after the stamp, when it changed), the dots over it
      const iconSize = num('icon');
      const jumpT = t - down;
      const jump = jumpT >= 0 && jumpT < 0.45 ? shake(jumpT, 0.45, 0.14 * v.side, 0.3) : null;
      const k = iconSize * (jump ? jump.scale : 1) * (0.94 + 0.06 * v.light);
      v.icon.scale.set(k, k, 1);
      v.icon.position.set(0, num('iconUp'), 0);
      v.icon.rotation.z = jump ? jump.turn : 0;
      // (every card's dots pipSize across; the row's width sets their size)
      const pw = num('pipSize') / PIP_DOT;
      v.pips.scale.set(pw, (pw * 48) / 256, 1);
      v.pips.position.set(0, sz.height / 2 - num('pipDown'), 0);

      // the price tag, clipped on under the card
      // (the "?" up again for nothing, ../ask.ts: no tag)
      const free = v.name === ASK && up.price !== null && up.price.wool === 0 && up.price.cans === 0;
      v.tag.visible = !top && !free;
      if (!top && !free) {
        const tw = num('tagWidth');
        const th = tw / PRICE_TAG.aspect;
        v.tag.position.set(num('tagX'), -sz.height / 2 - num('tagY'), 0);
        v.tag.rotation.z = num('tagTurn') * DEG - lean * 0.5;
        v.tagPaper.scale.set(tw, th, 1);
        shadeUnder(v.tagShade, v.tagPaper, offX * 0.7, offY * 0.7);
        if (up.price) write(v, up.price, short);
        // (the label's canvas priceHigh pixels high on screen, the price in its middle; a price too
        // wide for the tag's body is written smaller, so both pictures and all their digits stay on it)
        const room = tw * (PRICE_TAG.bodyRight - PRICE_TAG.bodyLeft) - num('tagRoom');
        const high = Math.min(num('priceHigh'), th * 0.96);
        const k = Math.min(high / LABEL_H, priceFit(room, 0, (high / LABEL_H) * v.textWide, 1) * (high / LABEL_H));
        const mid = tw * ((PRICE_TAG.bodyLeft + PRICE_TAG.bodyRight) / 2 - 0.5);
        v.label.scale.set(LABEL_W * k, LABEL_H * k, 1);
        v.label.position.set(mid, 0, 0);
        // (the inks are on the canvas already)
        (v.label.material.uniforms.uTint.value as Color).copy(white);
      }

      // looks: greyed, a thin warm veil over it while it cannot be paid for; lit when it can; at the
      // top level greyer still and darker, its picture faded under the stamp left on it
      const f = v.full;
      const grey = num('dimGrey') * (1 - v.light) * (1 - f) + num('topGrey') * f;
      const pale = num('dimPale') * (1 - v.light) * (1 - f);
      dark.setScalar(1 + (num('topDark') - 1) * f);
      topVeil.set(str('topVeil'));
      const cu = v.card.material.uniforms;
      (cu.uTint.value as Color).copy(white).lerp(tint, ready ? v.light : 0).multiply(dark);
      (cu.uDim.value as Vector2).set(grey, pale);
      (cu.uVeil.value as Color).copy(veil).lerp(litVeil, v.light).lerp(topVeil, f);
      (cu.uPaper.value as Color).copy(paperColor);
      for (const part of [v.icon, v.pips, v.tagPaper, v.money, v.label]) {
        const u = part.material.uniforms;
        // (the price greyed less than the rest: which of the two there is not enough of has to show)
        (u.uDim.value as Vector2).set(grey * (part === v.label ? num('priceGrey') : 1), pale * (part === v.tagPaper ? 0.5 : 1));
        (u.uPaper.value as Color).copy(paperColor);
        (u.uVeil.value as Color).copy(veil).lerp(topVeil, f);
        if (part !== v.tagPaper && part !== v.money && part !== v.label) (u.uTint.value as Color).copy(dark);
      }
      v.icon.material.uniforms.uOpacity.value = (1 - num('dimIcon') * (1 - v.light) * (1 - f)) * (1 - (1 - num('topIcon')) * f);
      v.label.material.uniforms.uOpacity.value = 1 - num('dimPrice') * (1 - v.light);
      for (const sh of [v.cardShade, v.tagShade]) {
        const u = sh.material.uniforms;
        (u.uFlat.value as Vector4).set(shadow.r, shadow.g, shadow.b, 1);
        u.uBlur.value = num('shadowSoft');
        u.uOpacity.value = num('shadow');
      }
      shown.push({ name: v.name, x: p.x, y, ready, top });
    });
  };

  draw(0);
  time.onTick(draw);

  const find = (name: CardName): View | undefined => views.find((v) => v.name === name);
  return {
    hit(px, py) {
      const sz = sizes();
      let i = cardAt(px, py, places, scale, sz);
      if (i < 0) {
        // the tag hangs under the card
        const tags = places.map((p) => ({ x: p.x + num('tagX') * scale, y: p.y + (sz.height / 2 + num('tagY')) * scale }));
        const th = num('tagWidth') / PRICE_TAG.aspect;
        i = cardAt(px, py, tags, scale, { ...sz, width: num('tagWidth'), height: th });
      }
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
