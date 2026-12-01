// How big the goods are drawn, for the rules too (no three.js here): the belts keep two things at
// least as far apart as they are long, so none is ever drawn in another (./scene/cargo.ts draws
// them, ./scene/goods.ts stacks them).

/** A can's size at full scale: its radius and height (m), before the can's own size (level3scene.canSize). */
export const CAN = { radius: 0.56, high: 0.92 };
/** A block of wool at full scale: its width (and depth), height and the rounding of its edges (m). */
export const WOOL = { wide: 1.15, high: 1, round: 0.3 };

/**
 * Half of how long one thing is along its belt as drawn: each thing, on its own or in a stack (two
 * side by side across the belt, layers up: one long along it), is `stackScale` of its full size;
 * `_count` (how many in it) does not change it.
 */
export function goodHalf(kind: 'wool' | 'cans', _count: number, canSize: number, stackScale: number): number {
  const wide = kind === 'wool' ? WOOL.wide : 2 * CAN.radius * canSize;
  return (wide * stackScale) / 2;
}
