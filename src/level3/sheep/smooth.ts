/** Smoothstep: 0 below 0, 1 above 1, easing in and out between. */
export const smooth = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
