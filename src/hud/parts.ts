// The paper parts the interface is made of: the pictures in public/ui/ and what was measured
// on them. Plain numbers (tests/hud-meter.test.ts).

/**
 * The tag the wool count is written on: a paper tag lying on its side, its square end on the
 * left, the eyelet and the string on the right. Everything as a share of the picture's width
 * (or height): where the paper starts and ends, how much of the height the paper takes, where
 * the middle of the eyelet is, and the two ends that keep their shape when the tag is made
 * longer (the right one holds the eyelet and the string).
 */
export const TAG = {
  file: 'ui/tag.webp',
  aspect: 2.3516,
  bodyLeft: 0.0085,
  bodyRight: 0.8346,
  bodyHeight: 0.9601,
  eyelet: 0.7413,
  capLeft: 0.0615,
  capRight: 0.3298,
} as const;

/** The lump of wool: a square picture; the lump is this share of it across. */
export const WOOL = { file: 'ui/wool.webp', fill: 0.9793 } as const;

/** A short piece of paper tape, torn at both ends. */
export const TAPE = { file: 'ui/tape.webp', aspect: 2.3036 } as const;

export interface TagBox {
  /** The picture as drawn, from the middle of the icon: its left and right end and its height. */
  left: number;
  right: number;
  height: number;
  /** The two ends that are not stretched, and the picture's own width, at this height. */
  capLeft: number;
  capRight: number;
  own: number;
}

/**
 * The tag picture laid so that its paper runs from `left` to `right` and is `paper` high: the
 * picture itself is a little bigger all round, and its string reaches out past `right`.
 */
export function tagBox(left: number, right: number, paper: number, tag: typeof TAG = TAG): TagBox {
  const height = paper / tag.bodyHeight;
  const own = height * tag.aspect;
  return {
    left: left - own * tag.bodyLeft,
    right: right + own * (1 - tag.bodyRight),
    height,
    capLeft: own * tag.capLeft,
    capRight: own * tag.capRight,
    own,
  };
}

/**
 * The middle of the eyelet along the tag, from the middle of the icon. `span`: the tag's paper;
 * the eyelet is near its end at the window's side (the right end when the icon is on the left).
 */
export function eyeletOf(span: { left: number; right: number }, iconLeft: boolean, box: TagBox, tag: typeof TAG = TAG): number {
  const inset = box.own * (tag.bodyRight - tag.eyelet);
  return iconLeft ? span.right - inset : span.left + inset;
}
