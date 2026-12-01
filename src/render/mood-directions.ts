// The ways the meadow can turn, as plain numbers: one entry of MOOD_DIRECTIONS per way. Each
// says, for the things it changes, where on the slider (0..1) the thing starts to turn, where it
// is done, and what it is at the end (and, if wanted, halfway). src/render/mood.ts reads these and
// writes the tune values; nothing in here knows about the scene. A direction may be written in
// stages instead (MoodDirection.stages): then the same numbers run 0..3.
//
// A new way = one more entry here. The sheep's colours are in none of the sets and must stay out
// of them: the flock is as white at the end of every way as at its start.

export interface MoodTrack<T> {
  /** Where on the slider it starts to change and where it is done. Default 0 and 1. */
  from?: number;
  to?: number;
  /** What it is halfway between those two (optional), and at the end. */
  mid?: T;
  end: T;
  /**
   * A second turn laid over the first (optional): from its own `from` to its own `to` the value
   * goes on from wherever the first has brought it to this `end`. Before its `from` nothing changes.
   */
  then?: { from: number; to: number; end: T };
}

export interface MoodColour extends MoodTrack<string> {
  /**
   * For a set of colours: `end` is what the set's first colour becomes, and every other colour
   * keeps this much of its own difference from the first (1 = all of it, the default; 0 = the
   * whole set ends as one flat colour).
   */
  keep?: number;
}

export interface MoodDirection {
  /**
   * true: its tracks are written in stages, not in shares of the slider: 0..1 is the meadow, 1..2
   * the yard (straw and boards), 2..3 the factory (bricks). Where the yard and the factory begin
   * on the slider is tune `stage.yardAt` and `stage.factoryAt` (src/render/mood.ts stageOf).
   */
  stages?: boolean;
  /** By set (MOOD_SETS) or by one tune path. */
  colours: Record<string, MoodColour>;
  /** Numbers, by tune path. */
  values: Record<string, MoodTrack<number>>;
}

const keys = (group: string, names: string): string[] => names.split(' ').map((k) => `${group}.${k}`);

/** Colours that turn together. The first of each set is the one a direction's colour is given for. */
export const MOOD_SETS: Record<string, readonly string[]> = {
  paper: ['paper.color'],
  soil: [
    ...keys('soil', 'color dark light strokeLight strokeDark pebble'),
    ...keys('look', 'soilColor soilDark soilLight soilStrokeLight soilStrokeDark edgeLift'),
    'green.soilCool',
    'cut.edgeSoil',
  ],
  grass: [
    ...keys('grass', 'level1 level2 level3 level4 strokeBase strokeLight strokeDark tickColor dabColor cloverColor'),
    ...keys('grassTufts', 'tip0 tip1 tip2 tip3 tip4 root0 root1 root2 root3 root4 warmColor under1 under2 under3 under4 stubTip stemColor grazedGround'),
    ...keys('grassShell', 'color1 color2 color3 color4 root tipColor baseTone'),
    ...keys('grassCards', 'base1 base2 base3 base4 warmColor stubbleColor'),
    ...keys('grassBlades', 'base1 base2 base3 base4 tipColor earColor'),
    ...keys('look', 'grassBase2 grassBase3 grassBase4'),
    ...keys('rocks', 'capMid capLight capDark'),
  ],
  leaves: [...keys('tree', 'leafMid leafLight leafDark'), ...keys('rocks', 'bushMid bushLight bushDark')],
  wood: [...keys('rocks', 'wood woodShade'), ...keys('tree', 'trunk trunkShade')],
  stone: keys('rocks', 'stoneMid stoneLight stoneDark'),
  cloud: keys('cloud', 'mid light dark'),
  hay: keys('scene', 'hayMid hayLight hayDark'),
};

/** Fewer flowers: the four densities to this share of what they are. */
const flowers = (share: number, from: number, to: number): Record<string, MoodTrack<number>> => ({
  'flowers.density1': { from, to, end: 2.6 * share },
  'flowers.density2': { from, to, end: 7 * share },
  'flowers.density3': { from, to, end: 14 * share },
  'flowers.density4': { from, to, end: 24 * share },
});

// Red as it is printed on a tin: tomato on the things (paint, brick, a label), the paper a cream
// gone a little dirty, iron and smoke for the dark. Never a red light, a red sky or a red haze.
// The farm things (barn, shed, fences, barrels, haystacks) keep their own colours all the way:
// the red is only in the paving and on the new machines.
//
// It is written in stages (0..1 the meadow, 1..2 the yard, 2..3 the factory):
// - the meadow stays the meadow. One small thing near its end: a few of the flowers come up red.
// - the yard: straw and boards have covered the grass (src/world/yard.ts); nothing here dirties
//   the straw. What is left of the meadow round it goes dusty: the bare ground to a grey earth,
//   the paper a first shade towards cream, the leaves and the moss on the rocks dull, the cloud
//   from white to a pale grey late on, the shade a little heavier.
// - the factory: the bricks go down new and grow old (soot, burnt bricks, oil, warning paint,
//   drains, ruts), the paper ends a dirty cream, the cloud spreads into a bank of black smoke.
const red: MoodDirection = {
  stages: true,
  colours: {
    // (what the paving will cover is done turning by the time it goes down)
    soil: { from: 1.2, to: 2.1, mid: '#94847a', end: '#6a625d', keep: 0.9 },
    paper: { from: 1.2, to: 2.9, mid: '#f1e6c9', end: '#e5d2aa' },
    // what grass is left (the moss on the rocks; the meadow itself if no straw is laid) does not
    // dry to straw: it goes dull and grey, as under a film of dust
    grass: { from: 1.2, to: 2.2, mid: '#8fae5e', end: '#7e8c62', keep: 0.6 },
    leaves: { from: 1.4, to: 2.4, end: '#76794f', keep: 0.8 },
    stone: { from: 2, to: 3, end: '#857a78', keep: 0.6 },
    // (each tone of the cloud by itself: its cream light would stay yellow on the grey of smoke)
    // (and over the last stretch it goes as black as the smoke of the late machines and chimneys)
    'cloud.light': { from: 1.3, to: 3, mid: '#b9b2b6', end: '#7b7480', then: { from: 2.5, to: 2.84, end: '#4c4449' } },
    'cloud.mid': { from: 1.3, to: 3, mid: '#9a9197', end: '#514a55', then: { from: 2.5, to: 2.84, end: '#3f373c' } },
    'cloud.dark': { from: 1.3, to: 3, mid: '#7d7488', end: '#2f2a33', then: { from: 2.5, to: 2.84, end: '#2c2529' } },
    'flowers.yellow': { from: 1.6, to: 2.6, end: '#d4a843' },
    'flowers.white': { from: 1.6, to: 2.6, end: '#fbf3e3' },
    // the sun on the grass turns from a fresh yellow green to a flat pale light
    'sun.litColor': { from: 1.2, to: 2.2, end: '#f3f0d2' },
    'sun.litAdd': { from: 1.2, to: 2.2, end: '#4c5326' },
    // the shade leaves blue green for a heavier, dirtier grey: the shadow of smoke, not of a cloud
    'sun.shadeColor': { from: 1.2, to: 2.2, end: '#6d8280' },
    'sun.shadeAdd': { from: 1.2, to: 2.2, end: '#2a3a30' },
    'sun.soilShade': { from: 1.2, to: 2.2, end: '#a59c98' },
    'sun.soilShadeAdd': { from: 1.2, to: 2.2, end: '#2a2523' },
    'shadow.color': { from: 1.4, to: 2.8, end: '#c9b0b4' },
    // the paving: baked clay, a new tomato brick when it goes down, then an old dark one
    'mood.tileColor': { from: 1.2, to: 3, mid: '#bf6248', end: '#a84030' },
    'mood.tileJointColor': { from: 1.2, to: 3, end: '#3a2a27' },
  },
  values: {
    // the paving grows old once it is down: soot first (most round the machines), then burnt
    // bricks and oil, the warning paint, a drain, the ruts of the carts
    'mood.yardSoot': { from: 2, to: 3, end: 0.7 },
    'mood.yardSootNear': { from: 2, to: 2.8, end: 0.85 },
    'mood.yardOdd': { from: 2, to: 2.8, end: 1 },
    'mood.yardOil': { from: 2.2, to: 2.9, end: 1 },
    'mood.yardHazard': { from: 2.1, to: 2.36, end: 1 },
    'mood.yardDrain': { from: 2.2, to: 2.5, end: 1 },
    'mood.yardRut': { from: 2.3, to: 3, end: 0.85 },
    // (and a cloud's shadow lies lighter on it than on the grass)
    'mood.yardCloudShade': { from: 2, to: 2.3, end: 0.4 },
    // the one thing in the meadow: red among the white and yellow flowers, late on
    'flowers.red1': { from: 0.6, to: 1, end: 0.6 },
    'flowers.white1': { from: 0.6, to: 1, end: 0.3 },
    'flowers.yellow1': { from: 0.6, to: 1, end: 0.1 },
    'flowers.red2': { from: 0.6, to: 1, end: 0.6 },
    'flowers.white2': { from: 0.6, to: 1, end: 0.25 },
    'flowers.yellow2': { from: 0.6, to: 1, end: 0.15 },
    'flowers.blue2': { from: 0.6, to: 1, end: 0 },
    'flowers.red3': { from: 0.6, to: 1, end: 0.7 },
    'flowers.blue3': { from: 0.6, to: 1, end: 0 },
    'flowers.pink3': { from: 0.6, to: 1, end: 0.1 },
    'flowers.blue4': { from: 0.6, to: 1, end: 0 },
    // (under the straw there are none to see; this is for a meadow left bare of it)
    ...flowers(0.15, 1.2, 2),
    // the straw is trodden flatter as the yard is used
    'straw.trod': { from: 1.1, to: 2, end: 0.6 },
    // the cloud over the far edge spreads out and sinks into a bank of smoke, and its shadow is heavier
    'cloud.wide': { from: 1.6, to: 3, end: 1.8 },
    'cloud.tall': { from: 1.6, to: 3, end: 0.8 },
    'sun.highStrength': { from: 1.4, to: 2.6, end: 0.8 },
  },
};

// The same, and the paper itself ends tomato red: the whole sheet is the label.
const redFull: MoodDirection = {
  stages: true,
  colours: {
    ...red.colours,
    paper: { from: 1.6, to: 2.9, mid: '#f0cfa8', end: '#d8472f' },
    soil: { from: 1.4, to: 2.6, mid: '#c27a52', end: '#a83a26', keep: 0.9 },
  },
  values: { ...red.values },
};

// Cold and grey: the colour drains out, the paper turns to a cool grey card.
const cold: MoodDirection = {
  colours: {
    'scene.tint': { from: 0.1, to: 0.7, end: '#8a8f98' },
    soil: { from: 0.1, to: 0.8, end: '#8b888c', keep: 0.8 },
    paper: { from: 0.2, to: 1, mid: '#d5d6d8', end: '#aeb3bd' },
    grass: { from: 0.05, to: 1, mid: '#9aab78', end: '#7f8b7d', keep: 0.7 },
    leaves: { from: 0.2, to: 1, end: '#6d7872', keep: 0.7 },
    wood: { from: 0.4, to: 1, end: '#484a54', keep: 0.6 },
    stone: { from: 0.4, to: 1, end: '#7b7f8a', keep: 0.8 },
    cloud: { from: 0.2, to: 1, end: '#8e939e', keep: 0.8 },
    hay: { from: 0.2, to: 0.9, end: '#a9a48f' },
    'mood.tileColor': { from: 0.1, to: 0.9, end: '#9aa0aa' },
    'mood.tileJointColor': { from: 0.1, to: 0.9, end: '#5d626d' },
  },
  values: {
    ...flowers(0.1, 0.15, 0.8),
    'scene.tintMix': { from: 0.1, to: 0.7, end: 0.7 },
    'scene.desat': { from: 0.1, to: 0.7, end: 0.85 },
  },
};

// Dark: the shed at night. Everything but the flock sinks.
const dark: MoodDirection = {
  colours: {
    'scene.tint': { from: 0.1, to: 0.8, end: '#3b3542' },
    soil: { from: 0.1, to: 0.9, mid: '#6d5a58', end: '#352c35', keep: 0.6 },
    paper: { from: 0.15, to: 1, mid: '#8e8791', end: '#211e28' },
    grass: { from: 0.1, to: 1, mid: '#5e8552', end: '#263b33', keep: 0.6 },
    leaves: { from: 0.2, to: 1, end: '#22332d', keep: 0.6 },
    wood: { from: 0.3, to: 1, end: '#17141c', keep: 0.5 },
    stone: { from: 0.3, to: 1, end: '#2e2b36', keep: 0.6 },
    cloud: { from: 0.2, to: 1, end: '#2c2833', keep: 0.6 },
    hay: { from: 0.2, to: 0.9, end: '#5a4a3a', keep: 0.6 },
    'mood.tileColor': { from: 0.1, to: 0.9, end: '#3c3644' },
    'mood.tileJointColor': { from: 0.1, to: 0.9, end: '#19161f' },
  },
  values: {
    ...flowers(0.3, 0.2, 0.9),
    'scene.tintMix': { from: 0.1, to: 0.8, end: 0.8 },
    'scene.bright': { from: 0.1, to: 0.9, end: 0.45 },
  },
};

// Sugar: the pink light of a meat counter and an icing over everything. The worse it gets the
// sweeter it looks: nothing goes dark, the grass turns to a mint plastic lawn, the soil to pink
// icing, and there are more flowers, not fewer.
const pink: MoodDirection = {
  colours: {
    'flowers.pink': { from: 0.02, to: 0.3, end: '#ff5c8a' },
    'scene.tint': { from: 0.1, to: 0.6, end: '#ff8fb1' },
    soil: { from: 0.15, to: 0.85, mid: '#f4b6c2', end: '#ff9dba', keep: 0.6 },
    paper: { from: 0.2, to: 0.95, mid: '#f7e4e0', end: '#ffe3ea' },
    grass: { from: 0.1, to: 1, mid: '#a8e0a8', end: '#7fe0c4', keep: 0.6 },
    leaves: { from: 0.25, to: 1, mid: '#9fd8a8', end: '#6fd6bb', keep: 0.7 },
    wood: { from: 0.4, to: 1, end: '#ff5c8a', keep: 0.6 },
    stone: { from: 0.4, to: 1, end: '#f1c9d8', keep: 0.8 },
    cloud: { from: 0.2, to: 1, end: '#ffc4d6', keep: 0.9 },
    hay: { from: 0.2, to: 0.8, end: '#ffe3a3' },
    'flowers.white': { from: 0.2, to: 0.8, end: '#fff6fa' },
    'flowers.yellow': { from: 0.2, to: 0.8, end: '#ffe3a3' },
    'flowers.blue': { from: 0.2, to: 0.8, end: '#7fe0c4' },
    'flowers.red': { from: 0.2, to: 0.8, end: '#ff5c8a' },
    // the light itself goes pink: the sun on the grass, and the shade a mauve
    'sun.litColor': { from: 0.2, to: 1, end: '#fff0f4' },
    'sun.litAdd': { from: 0.2, to: 1, end: '#6a3a50' },
    'sun.shadeColor': { from: 0.2, to: 0.9, end: '#b58fb8' },
    'sun.shadeAdd': { from: 0.2, to: 0.9, end: '#5a2c66' },
    'sun.soilShade': { from: 0.2, to: 0.9, end: '#d9a6d2' },
    'sun.soilShadeAdd': { from: 0.2, to: 0.9, end: '#6a2c6c' },
    'mood.tileColor': { from: 0.1, to: 0.9, end: '#ffb3c8' },
    'mood.tileJointColor': { from: 0.1, to: 0.9, end: '#fff6fa' },
  },
  values: {
    // the seed: pink among the white and yellow flowers; then more of every kind
    'flowers.pink1': { from: 0.02, to: 0.3, end: 0.6 },
    'flowers.pink2': { from: 0.02, to: 0.3, end: 0.6 },
    'flowers.density1': { from: 0.3, to: 1, end: 9 },
    'flowers.density2': { from: 0.3, to: 1, end: 14 },
    'scene.tintMix': { from: 0.1, to: 0.6, end: 0.85 },
    'scene.desat': { from: 0.1, to: 0.6, end: 0.7 },
    'scene.bright': { from: 0.1, to: 0.6, end: 1.05 },
  },
};

// A screen print: every colour goes flat and loud, a few inks only, the paper pure white. Red
// soil, yellow grass, blue trees, black lines; what was painted is now printed.
const pop: MoodDirection = {
  colours: {
    'scene.tint': { from: 0.1, to: 0.6, mid: '#e23b2e', end: '#e6007e' },
    soil: { from: 0.1, to: 0.9, mid: '#e23b2e', end: '#e6007e', keep: 0.25 },
    paper: { from: 0.1, to: 0.9, mid: '#faf5ea', end: '#ffffff' },
    grass: { from: 0.05, to: 1, mid: '#f4c430', end: '#ffe500', keep: 0.25 },
    leaves: { from: 0.15, to: 1, mid: '#7c8ce0', end: '#00a3e0', keep: 0.3 },
    wood: { from: 0.2, to: 0.9, end: '#111111', keep: 0.2 },
    stone: { from: 0.2, to: 0.9, mid: '#7c8ce0', end: '#00a3e0', keep: 0.3 },
    cloud: { from: 0.2, to: 1, mid: '#b9c2f0', end: '#7fd4f2', keep: 0.4 },
    hay: { from: 0.2, to: 0.8, end: '#ffe500', keep: 0.3 },
    'sun.litColor': { from: 0.1, to: 1, end: '#ffffff' },
    'sun.litAdd': { from: 0.1, to: 1, end: '#000000' },
    'sun.shadeColor': { from: 0.1, to: 0.9, end: '#b0b0c8' },
    'sun.shadeAdd': { from: 0.1, to: 0.9, end: '#1a1a40' },
    'sun.soilShade': { from: 0.1, to: 0.9, end: '#c0b0d0' },
    'sun.soilShadeAdd': { from: 0.1, to: 0.9, end: '#30104a' },
    'mood.tileColor': { from: 0.1, to: 0.9, mid: '#e23b2e', end: '#e6007e' },
    'mood.tileJointColor': { from: 0.1, to: 0.9, end: '#111111' },
  },
  values: {
    ...flowers(0, 0.2, 0.8),
    'scene.tintMix': { from: 0.1, to: 0.6, end: 1 },
    'scene.desat': { from: 0.1, to: 0.6, end: 1 },
    // flat ink: no brush strokes on the soil, no patches in the grass, one tone of tile
    'soil.strokeStrength': { from: 0.2, to: 1, end: 0 },
    'look.soilStrokeStrength': { from: 0.2, to: 1, end: 0 },
    'soil.patchStrength': { from: 0.2, to: 1, end: 0 },
    'look.soilPatchStrength': { from: 0.2, to: 1, end: 0 },
    'flowers.tintWarm': { from: 0.2, to: 1, end: 0 },
    'flowers.tintCool': { from: 0.2, to: 1, end: 0 },
    'mood.tileTone': { from: 0.2, to: 1, end: 0 },
    'mood.tileStroke': { from: 0.2, to: 1, end: 0 },
  },
};

export const MOOD_DIRECTIONS = { red, redFull, pink, pop, cold, dark } satisfies Record<string, MoodDirection>;
export type MoodName = keyof typeof MOOD_DIRECTIONS;
export const MOOD_NAMES = Object.keys(MOOD_DIRECTIONS) as MoodName[];
