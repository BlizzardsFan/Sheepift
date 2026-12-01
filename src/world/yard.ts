// Straw and boards laid over the ground (tune `straw`; a trial): the same idea as the paving in
// tiles.ts, swept over the old map from the right. Where it lies there is no grass and no flower:
// every shader that asks what grows at a spot (glsl/turf.ts levelsPars) is told "none" there, and
// the ground paints the straw and the boards over it (glsl/straw.ts). With nothing laid the
// meadow is as it was, pixel for pixel. The rules know nothing of it.
import { Color, Vector4 } from 'three';
import type { Tune } from '../config/tune';

export interface Yard {
  /**
   * How much of the old map the straw covers, 0..1 (0 = all grass, 1 = all straw and boards),
   * swept over from one side like the paving. `whole`: it covers all the ground (the grass and
   * the flowers need not be drawn at all).
   */
  lay(laid: number, whole?: boolean): void;
  /** For every shader that reads the grass (names as in glsl/turf.ts levelsPars). */
  readonly field: {
    uStraw: { value: Vector4 };
  };
  /** For the ground, which paints it (names as in glsl/straw.ts). */
  readonly look: {
    uStrawColor: { value: Vector4 };
    uStrawLight: { value: Vector4 };
    uStrawDark: { value: Vector4 };
    uStrawLie: { value: Vector4 };
    uStrawFrame: { value: Vector4 };
    uStrawCross: { value: Vector4 };
    uStrawBoard: { value: Vector4 };
    uStrawGap: { value: Vector4 };
    uStrawBits: { value: number };
    uStrawShade: { value: Color };
    uStrawShadeAdd: { value: Color };
    uStrawEdge: { value: Vector4 };
    uStrawBlown: { value: Vector4 };
  };
  /** Read the tune values again. */
  apply(): void;
}

/**
 * Where the straw's front is, map metres along x, for a share laid (0..1): it starts `edge`
 * metres right of the middle and ends as far left of it (the shader's uStraw.y).
 */
export function strawFront(laid: number, edge: number): number {
  return edge - 2 * edge * Math.max(0, Math.min(1, laid));
}

const made = new WeakMap<object, Yard>();

/** The straw of this tune store: one for everyone who draws the ground. */
export function yardOf(tune: Tune): Yard {
  const have = made.get(tune);
  if (have) return have;
  const field = { uStraw: { value: new Vector4() } };
  const look = {
    uStrawColor: { value: new Vector4() },
    uStrawLight: { value: new Vector4() },
    uStrawDark: { value: new Vector4() },
    uStrawLie: { value: new Vector4() },
    uStrawFrame: { value: new Vector4() },
    uStrawCross: { value: new Vector4() },
    uStrawBoard: { value: new Vector4() },
    uStrawGap: { value: new Vector4() },
    uStrawBits: { value: 0 },
    uStrawShade: { value: new Color() },
    uStrawShadeAdd: { value: new Color() },
    uStrawEdge: { value: new Vector4() },
    uStrawBlown: { value: new Vector4(1, 1, 1, 1) },
  };
  // what the stages asked for; the tune's own slider is for looking at it by hand
  let asked = 0;
  let askedWhole = false;
  const colour = new Color();
  const rgb = (to: Vector4, path: 'straw.color' | 'straw.light' | 'straw.dark' | 'straw.boardColor' | 'straw.gapColor', a: number): void => {
    colour.set(tune.get(path));
    to.set(colour.r, colour.g, colour.b, a);
  };
  const front = (): void => {
    const byHand = tune.get('straw.laid') / 100;
    const laid = Math.max(0, Math.min(1, Math.max(asked, byHand)));
    const edge = tune.get('world.width') / 2 + tune.get('stage.paveMargin');
    const whole = laid >= 1 && (askedWhole || byHand >= 1);
    field.uStraw.value.set(laid > 0 ? 1 : 0, strawFront(laid, edge), whole ? 1 : 0, tune.get('straw.front'));
  };
  const yard: Yard = {
    field,
    look,
    lay(laid, whole = false) {
      asked = laid;
      askedWhole = whole;
      front();
    },
    apply() {
      rgb(look.uStrawColor.value, 'straw.color', tune.get('straw.tones'));
      rgb(look.uStrawLight.value, 'straw.light', tune.get('straw.strandLength'));
      rgb(look.uStrawDark.value, 'straw.dark', tune.get('straw.strandWidth'));
      look.uStrawLie.value.set(tune.get('straw.armful'), tune.get('straw.armfulTone'), tune.get('straw.trod'), tune.get('straw.trodReach'));
      look.uStrawFrame.value.set(tune.get('straw.frameInset'), tune.get('straw.frameWidth'), tune.get('straw.walkWidth') / 2, tune.get('straw.boardPitch'));
      look.uStrawCross.value.set(tune.get('straw.crossX'), tune.get('straw.crossZ'), tune.get('straw.boardGap'), tune.get('straw.boardTone'));
      rgb(look.uStrawBoard.value, 'straw.boardColor', tune.get('straw.boardStroke'));
      rgb(look.uStrawGap.value, 'straw.gapColor', tune.get('straw.drift'));
      look.uStrawBits.value = tune.get('straw.bits');
      look.uStrawShade.value.set(tune.get('straw.shade')).multiplyScalar(tune.get('straw.shadeGain'));
      look.uStrawShadeAdd.value.set(tune.get('straw.shadeAdd')).multiplyScalar(tune.get('straw.shadeAddStrength'));
      look.uStrawEdge.value.set(tune.get('straw.boardRim'), tune.get('straw.boardRimWidth'), tune.get('straw.boardShadow'), tune.get('straw.boardShadowReach'));
      look.uStrawBlown.value.set(tune.get('straw.blownLeft'), tune.get('straw.blownRight'), tune.get('straw.blownBack'), tune.get('straw.blownFront'));
      front();
    },
  };
  yard.apply();
  tune.onChange((path) => {
    if (path.startsWith('straw.') || path.startsWith('world.') || path === 'stage.paveMargin') yard.apply();
  });
  made.set(tune, yard);
  return yard;
}
