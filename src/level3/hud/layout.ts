// Where the third level's upgrade cards sit on the window and what a click hits; how many cans a
// minute the line makes. Plain numbers, no three.js and no DOM (tests/level3-hud.test.ts). Sizes
// are "counter pixels" as in src/hud/layout.ts: CSS pixels at the 1188 x 716 window, times `scale`.
import type { UpgradeName } from '../api';
import { LEVELS } from '../upgrades';

/**
 * The cards in their groups, left to right: the line, the stores and the trucks, then the machines'
 * own (in the line's order: late in the shop). Only the upgrades there is something to buy of (more
 * than one level: the needle's and the spray's; the rollers' and the canning machine's have one).
 */
export const CARD_GROUPS: readonly (readonly UpgradeName[])[] = (
  [
    ['lines', 'clone', 'speed'],
    ['woolStore', 'canStore', 'truckEvery', 'truckSize'],
    // (the machines' own, last: the needle's and the spray's come late in the shop)
    ['needleDose', 'sprayThick', 'rollersDense', 'cannerCans'],
  ] as const
).map((g) => g.filter((u) => LEVELS[u] > 1));
export const CARD_ORDER: readonly UpgradeName[] = CARD_GROUPS.flat();

/**
 * How many cards the shop shows: every one there is (`all`, the default; one not in the shop yet,
 * Level3Upgrade.open, is not drawn), or, as on the first two levels (?variant=l3shop=two), the
 * next one of SHOP_STEPS for the first three purchases, then the next two.
 */
export type ShopMode = 'all' | 'two';

/** The order the upgrades' levels come in with l3shop=two (the order the balance run bought them in, cheapest first). */
export const SHOP_STEPS: readonly (readonly [UpgradeName, number])[] = [
  ['speed', 2],
  ['speed', 3],
  ['clone', 2],
  ['lines', 2],
  ['clone', 3],
  ['canStore', 2],
  ['woolStore', 2],
  ['truckSize', 2],
  ['clone', 4],
  ['lines', 3],
  ['clone', 5],
  ['truckEvery', 2],
  ['truckEvery', 3],
  ['truckSize', 3],
  ['sprayThick', 2],
  ['needleDose', 2],
];

/** The cards to draw now, in the row's order. */
export function shownCards(ups: Readonly<Record<UpgradeName, { level: number; open: boolean }>>, mode: ShopMode): UpgradeName[] {
  if (mode === 'all') return CARD_ORDER.filter((u) => ups[u].open);
  const bought = CARD_ORDER.reduce((n, u) => n + ups[u].level - 1, 0);
  const next = SHOP_STEPS.filter(([u, level]) => ups[u].level < level).slice(0, bought < 3 ? 1 : 2);
  return CARD_ORDER.filter((u) => ups[u].open && next.some(([n]) => n === u));
}

/** The groups' sizes with only these cards in them (empty groups left out). */
export function shownGroups(shown: readonly UpgradeName[]): number[] {
  return CARD_GROUPS.map((g) => g.filter((u) => shown.includes(u)).length).filter((n) => n > 0);
}

/** What ?variant=l3shop=all|two asks for, or null. */
export function shopVariant(search: string): ShopMode | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'l3shop' && (setting === 'all' || setting === 'two')) return setting;
    }
  }
  return null;
}

export interface CardSizes {
  /** From the window's bottom to the cards' middles. */
  y: number;
  /** A card's width and height, and the free sheet between two cards. */
  width: number;
  height: number;
  gap: number;
  /** Extra sheet between the groups of cards (the line, the machines, the stores and trucks). */
  groupGap: number;
}

export interface CardPlace {
  /** Middle of the card, CSS pixels from the window's top left. */
  x: number;
  y: number;
}

/** The row's width at scale 1: `groups` are the sizes of the groups, left to right. */
export function rowWidth(groups: readonly number[], s: CardSizes): number {
  const count = groups.reduce((a, b) => a + b, 0);
  const groupGaps = Math.max(0, groups.filter((n) => n > 0).length - 1);
  // (between two groups the group gap instead of the gap)
  return count * s.width + Math.max(0, count - 1 - groupGaps) * s.gap + groupGaps * s.groupGap;
}

/** The scale, made smaller where the whole row would run closer than `edge` px to the window's sides. */
export function fitRowScale(scale: number, groups: readonly number[], viewW: number, edge: number, s: CardSizes): number {
  const w = rowWidth(groups, s);
  return w > 0 ? Math.min(scale, Math.max(0, viewW - 2 * edge) / w) : scale;
}

/** Every card's middle, left to right, the whole row centred along the window's bottom edge. */
export function cardPlaces(groups: readonly number[], viewW: number, viewH: number, scale: number, s: CardSizes): CardPlace[] {
  const width = rowWidth(groups, s) * scale;
  const y = viewH - s.y * scale;
  let x = viewW / 2 - width / 2 + (s.width / 2) * scale;
  const out: CardPlace[] = [];
  groups.forEach((n, g) => {
    if (n <= 0) return;
    if (out.length > 0 && g > 0) x += (s.groupGap - s.gap) * scale;
    for (let i = 0; i < n; i++) {
      out.push({ x, y });
      x += (s.width + s.gap) * scale;
    }
  });
  return out;
}

/** How far around a card a click still counts, counter pixels (less than half a gap: never two cards). */
export const HIT_SLACK = 3;

/** The card (index) under a point in CSS pixels, or -1. */
export function cardAt(px: number, py: number, places: readonly CardPlace[], scale: number, s: CardSizes): number {
  const hw = (s.width / 2 + HIT_SLACK) * scale;
  const hh = (s.height / 2 + HIT_SLACK) * scale;
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    if (Math.abs(px - p.x) <= hw && Math.abs(py - p.y) <= hh) return i;
  }
  return -1;
}

/**
 * How much smaller to write a price so that its coin, a 2 px gap and its digits (`digits` digit
 * heights wide) fit in `room` (all at full size `coin` and `digit` high): 1 when they fit as they are.
 */
export function priceFit(room: number, coin: number, digit: number, digits: number): number {
  const need = coin + 2 + digit * digits;
  return need <= room ? 1 : Math.max(0.3, room / need);
}

/**
 * How far the row has made room for the "?" after `dt` s more, going toward `want` (0 or 1) over
 * `slide` s. Once there it stays put (taking a step off and back each frame shook the row).
 */
export function askStep(askIn: number, want: number, dt: number, slide: number): number {
  if (dt === 0 || slide <= 0) return want;
  if (want > askIn) return Math.min(want, askIn + dt / slide);
  if (want < askIn) return Math.max(want, askIn - dt / slide);
  return askIn;
}
