// The paper parts the shop is made of: the pictures in public/ui/ and what was measured on them.

/** The paper slot a bag stands in: a square picture. */
export const SLOT = { file: 'ui/slot.webp' } as const;

/** A bag of seed of each grade (1 is not on sale yet); width over height of the pictures. */
export const BAG = {
  files: { 1: 'ui/seed-1.webp', 2: 'ui/seed-2.webp', 3: 'ui/seed-3.webp', 4: 'ui/seed-4.webp' } as Record<number, string>,
  aspect: 0.766,
} as const;

/**
 * The price tag: a paper tag on its side, the eyelet and its loop of string at the left end.
 * As a share of the picture's width: the middle of the eyelet, and where the flat paper the
 * price is written on starts and ends.
 */
export const PRICE_TAG = { file: 'ui/price-tag.webp', aspect: 2.3063, eyelet: 0.31, bodyLeft: 0.38, bodyRight: 0.97 } as const;

/** The lump of wool, as on the counter. */
export const WOOL_ICON = { file: 'ui/wool.webp' } as const;
