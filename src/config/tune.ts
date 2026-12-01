// The only place tunable numbers and colours are defined. Scene code reads them with
// tune.get('group.key'), either every frame or inside tune.onChange.
//
// Entry shapes (see tune-core.ts):
//   slider  { value, min, max, step }
//   colour  { value: '#rrggbb' }
//   switch  { value: true | false }
//   choice  option('a', ['a', 'b'])
//
// Add a value only when code really reads it. Say in a comment how a number was set (measured,
// set by eye, or a placeholder settled with the ?tune sliders).
import { EASES } from '../level3/acts/timeline';
import type { Ease } from '../level3/acts/timeline';
import { MOOD_NAMES } from '../render/mood-directions';
import { createTune, option } from './tune-core';
import type { OptionEntry, TuneDefs } from './tune-core';

type Slider = { value: number; min: number; max: number; step: number };
type BeatEntries<K extends string> = { [P in `${K}From` | `${K}To` | `${K}Value`]: Slider } & { [P in `${K}Ease`]: OptionEntry<Ease> };
/**
 * One beat of a third level move (src/level3/acts/timeline.ts): from `from` to `to` of the move
 * (0 .. 1) its channel goes to `value`, with `ease`.
 */
function beat<const K extends string>(name: K, from: number, to: number, value: number, ease: Ease): BeatEntries<K> {
  const share = (v: number): Slider => ({ value: v, min: 0, max: 1, step: 0.005 });
  return {
    [`${name}From`]: share(from),
    [`${name}To`]: share(to),
    [`${name}Value`]: { value, min: -6, max: 2, step: 0.01 },
    [`${name}Ease`]: option(ease, EASES),
  } as BeatEntries<K>;
}

/**
 * The spray's beats (the same whether it is drawn as small puffs or as the jet), as frames of its
 * 216 at the first speed (3.6 s). First values, nobody has seen them on screen yet. The machine:
 * its top (bottle, cap, pipe, head) crouches and leans back (0-5), holds still (6-8), springs over
 * to the sheep on the mid lift (from 9), three puffs of 12 frames from 20, 38 and 56 (the whole
 * top pressed and kicked back at each, the head bouncing, the tonic a small step down), back up on
 * the mid lift (from 72); the tonic fills up again while it waits (84-125). The sheep: eyes shut
 * while it is sprayed; the drops on it go in within half a second; it waits (84-125); it charges
 * up, shaking and swelling more and more, its coat as it was (126-159); pressed and still
 * (160-165); all its wool bursts out at once (166-177).
 */
const sprayBeats = {
  ...beat('press', 0, 0.0278, 1, 'out'),
  // (let go as it springs over: from there its crouch and lean back are on the spring, src/level3/machines/spray.ts)
  ...beat('lift', 0.0417, 0.0463, 0, 'step'),
  // (springs over on the mid lift from this beat's start, and back from unreach's: src/level3/machines/spray.ts)
  ...beat('reach', 0.0417, 0.0926, 1, 'step'),
  ...beat('unreach', 0.3333, 0.3889, 0, 'step'),
  // (the puffs: a third for each that has started; each is drawn from its own start, src/level3/machines/spray.ts)
  ...beat('on', 0.0926, 0.1481, 0.3333, 'step'),
  ...beat('puff2', 0.1759, 0.2315, 0.6667, 'step'),
  ...beat('puff3', 0.2593, 0.3148, 1, 'step'),
  ...beat('drop1', 0.0926, 0.1204, 0.3333, 'linear'),
  ...beat('drop2', 0.1759, 0.2037, 0.6667, 'linear'),
  ...beat('drop3', 0.2593, 0.287, 1, 'linear'),
  ...beat('refill', 0.3889, 0.5833, 0, 'linear'),
  ...beat('shut', 0.0926, 0.0972, 1, 'step'),
  ...beat('open', 0.3889, 0.3935, 0, 'step'),
  ...beat('shutAgain', 0.5833, 0.588, 1, 'step'),
  ...beat('openAgain', 0.8241, 0.8287, 0, 'step'),
  // (charging up: its shake, swell and press all come on together, hardly at first, then hard)
  ...beat('charge', 0.5833, 0.7407, 1, 'in'),
  // (pressed at once and still, as swollen as it got)
  ...beat('hold', 0.7407, 0.7454, 1, 'step'),
  ...beat('unhold', 0.7685, 0.7731, 0, 'step'),
  // (the wool out: on the mid lift from this beat's start; its end is where it has settled)
  ...beat('puff', 0.7685, 0.8241, 1, 'step'),
  // Where those points come at the third speed, as shares of its 108 frames (src/level3/acts/
  // paced.ts): crouched by 5, springing over from 7, puffs at 14 and 28 (fastPuffs of them: two),
  // back up from 42, waiting from 50, charging up from 64, pressed at 88, the wool out from 92,
  // settled at 104.
  fastCrouched: { value: 0.0463, min: 0, max: 1, step: 0.005 },
  fastReach: { value: 0.0648, min: 0, max: 1, step: 0.005 },
  fastPuff1: { value: 0.1296, min: 0, max: 1, step: 0.005 },
  fastPuff2: { value: 0.2593, min: 0, max: 1, step: 0.005 },
  fastUnreach: { value: 0.3889, min: 0, max: 1, step: 0.005 },
  fastWait: { value: 0.463, min: 0, max: 1, step: 0.005 },
  fastCharge: { value: 0.5926, min: 0, max: 1, step: 0.005 },
  fastHold: { value: 0.8148, min: 0, max: 1, step: 0.005 },
  fastPop: { value: 0.8519, min: 0, max: 1, step: 0.005 },
  fastPopped: { value: 0.963, min: 0, max: 1, step: 0.005 },
  fastPuffs: { value: 2, min: 1, max: 3, step: 1 },
};

const defs = {
  render: {
    // Read once when the renderer is created: a change needs a reload. MSAA on the canvas: it only
    // matters with post.enabled off (the composer draws into its own targets, see post.samples).
    // Kept on so the picture with post.enabled off keeps smooth edges; with post.enabled on when the
    // page loads the canvas is made without it (src/main.ts: it would change no pixel).
    antialias: { value: true },
    // Upper limit for devicePixelRatio: 1.5 keeps the cost down on high-density screens.
    dprMax: { value: 1.5, min: 0.5, max: 3, step: 0.25 },
  },
  // --- The map. Sizes in metres. For scale: a sheep is about 2.1 x 1.7 m, and the camera is
  // about 59 m away.
  world: {
    // Map seed: same seed, same fields. The dev tools write ?seed= into this before the scene is built.
    // 3 is picked by screenshot out of seeds 1 to 12: wheat at the lower edge right of the middle
    // with a green field beside it.
    seed: { value: 3, min: 0, max: 9999, step: 1 },
    // Size of the map. Tuned by screenshot at 1188 x 716 together with the camera group.
    width: { value: 33, min: 10, max: 80, step: 0.5 },
    depth: { value: 25, min: 10, max: 80, step: 0.5 },
    // Corner radius of the map outline. Tuned by screenshot.
    corner: { value: 0.6, min: 0, max: 10, step: 0.1 },
  },
  // --- Fixed tilted camera. All tuned by screenshot at 1188 x 716.
  camera: {
    // Vertical field of view, degrees.
    fov: { value: 28, min: 10, max: 60, step: 0.5 },
    // How far the camera looks down from the horizon, degrees.
    pitch: { value: 48, min: 20, max: 85, step: 0.5 },
    // Free border beside the map / above and below it, as a fraction of half the picture.
    // The camera distance follows from these, so the whole map is in view for any window shape.
    // First set by eye at 1188 x 716 (0.168 / 0.29); a little more since, with the map
    // lifted (lookZ), so the paper shows between the map's ragged near edge and the shop strip and
    // the farm along the far edge stays in the picture. At 1188 x 716 the side border decides; in a
    // wider window the lower one.
    marginX: { value: 0.19, min: 0, max: 0.6, step: 0.005 },
    marginY: { value: 0.35, min: 0, max: 0.6, step: 0.005 },
    // The camera aims at (0, 0, lookZ) metres: positive moves the map up in the picture.
    lookZ: { value: 2.3, min: -10, max: 10, step: 0.05 },
    // Narrow windows (width / height under wideFrom; all the way at narrowTo): the map fills the
    // width but for narrowMarginX (as marginX) and sits in the middle of the band between the
    // counter and the shop strip, narrowGap CSS pixels clear of each. From wideFrom up (4:3 and
    // every wider window) the picture is exactly the one above.
    wideFrom: { value: 1.33, min: 0.5, max: 3, step: 0.01 },
    narrowTo: { value: 0.75, min: 0.3, max: 2, step: 0.01 },
    narrowMarginX: { value: 0.05, min: 0, max: 0.6, step: 0.005 },
    narrowGap: { value: 14, min: 0, max: 100, step: 1 },
  },
  paper: {
    // A warm off-white, set by eye.
    color: { value: '#efe9db' },
  },
  // --- Over a page change (src/render/hold.ts): the old page's last frame stays over the new page
  // until its models and font are in and it has drawn `frames` frames of its own since (initial
  // value, from recordings of the first level going on to the second), and is shown only if it was kept less than `freshMs` ago
  // (initial value: a page that takes longer to open than that opens over the paper colour).
  hold: {
    frames: { value: 2, min: 1, max: 30, step: 1 },
    freshMs: { value: 15000, min: 1000, max: 60000, step: 1000 },
  },
  // --- The ragged paper edge of the map.
  deckle: {
    // Speckle band: specks start thinning `inner` metres inside the front and are all gone
    // `outer` metres outside it. Tuned by screenshot.
    inner: { value: 0.9, min: 0, max: 3, step: 0.01 },
    outer: { value: 1.1, min: 0.05, max: 3, step: 0.01 },
    // The specks sit on a grid of cells on the ground, one speck per cell: cell size in metres
    // (across; along the depth it is stretched so it looks as tall as wide from the camera),
    // about 1 pixel at 1188 x 716. Tuned by screenshot.
    grain: { value: 0.04, min: 0.01, max: 0.5, step: 0.005 },
    // A cell never gets smaller than this many pixels (cells twice the size fade in instead), so no shimmer.
    grainMinPx: { value: 1, min: 0.5, max: 6, step: 0.1 },
    // Each speck is a soft round dot (they used to be whole square cells). `speckSize` is its
    // radius in cells where its score is 0.25 under the keep level; it grows with that gap (so
    // specks run together well inside the band and are small and faint at its outer end), up
    // to the cells next to its own. `speckSizeJitter`: how much the size varies from speck to
    // speck (0..1); `speckSpread`: how far it is moved off the cell's middle (share of the
    // cell); `speckSoftPx`: width of its soft edge in pixels. Tuned by screenshot: with these the
    // band is as wide and as sparse as with the old square specks (ink profile across the
    // edge within 3 px).
    speckSize: { value: 1, min: 0.1, max: 1.5, step: 0.01 },
    speckSizeJitter: { value: 0.4, min: 0, max: 1, step: 0.01 },
    speckSpread: { value: 0.8, min: 0, max: 1, step: 0.01 },
    speckSoftPx: { value: 1, min: 0.25, max: 3, step: 0.05 },
    // Specks come in clumps: how many clumps per metre, and how much the clumps decide against
    // the single specks (0 = even specks only, 1 = solid clumps only). Tuned by screenshot.
    clumpFreq: { value: 8, min: 0.5, max: 30, step: 0.1 },
    clump: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // Before it breaks up, the colour is washed towards the paper colour: from `washWidth`
    // metres inside the front, up to `wash` at the outer end of the band. `washJitter` makes
    // single specks lighter or darker than their neighbours. Tuned by screenshot.
    washWidth: { value: 1.2, min: 0, max: 6, step: 0.05 },
    wash: { value: 0.5, min: 0, max: 1, step: 0.01 },
    washJitter: { value: 0.5, min: 0, max: 2, step: 0.01 },
    // The front wanders in and out: three noise layers, frequency per metre and swing in metres.
    // Tuned by screenshot (big lumps, and specks that come in tufts).
    front1Freq: { value: 0.42, min: 0.02, max: 4, step: 0.01 },
    front1Amp: { value: 1.2, min: 0, max: 4, step: 0.01 },
    front2Freq: { value: 1.5, min: 0.1, max: 10, step: 0.05 },
    front2Amp: { value: 0.35, min: 0, max: 2, step: 0.01 },
    front3Freq: { value: 4, min: 0.5, max: 30, step: 0.1 },
    front3Amp: { value: 0.35, min: 0, max: 1, step: 0.005 },
    // Darker band just inside the front: colour to the power 1 + rim. Width in metres. Both tuned
    // by screenshot; the rim is kept faint.
    rimWidth: { value: 1, min: 0.05, max: 6, step: 0.05 },
    rim: { value: 0.1, min: 0, max: 2, step: 0.01 },
    // A shadow on the ragged edge (a fence, a tree) also shades the paper between the specks, this
    // much at the inner end of the band and fading out with the specks: 0 = the paper stays
    // white there and reads as salt on the shaded soil.
    poreShade: { value: 1, min: 0, max: 1, step: 0.01 },
    // Round the foot of each tree (src/props/trees.ts) the edge is pushed out footPush m, fading
    // to nothing footRadius m from the trunk (both times the tree's size): the soil under a tree
    // is whole, its shadow falls on soil and not on specks with paper showing between them.
    footRadius: { value: 2.1, min: 0, max: 4, step: 0.05 },
    footPush: { value: 1.2, min: 0, max: 3, step: 0.05 },
  },
  // --- Sheep behaviour (src/sheep/sim.ts; read by readSheepParams in src/sheep/params.ts).
  // Distances in metres, times in seconds. "Start value" = not from any source: a first guess,
  // to be tuned once the sheep are on screen. For scale: a sheep is about 2.1 x 1.7 m, its body
  // about 2 m long.
  sheep: {
    // Sheep at the start. Enough to merge two or three times without crowding the paper.
    // Read once when the flock is built.
    count: { value: 6, min: 0, max: 40, step: 1 },
    // Each sheep its own size, times the size in sheepLook: about 0.65 to 1 times across, set by
    // eye at 1188 x 716; scale 1 is drawn as one of the larger ones.
    scaleMin: { value: 0.7, min: 0.5, max: 1.5, step: 0.01 },
    scaleMax: { value: 1.05, min: 0.5, max: 1.5, step: 0.01 },
    // Start value: a body length and a bit between sheep when scattered or duplicated.
    spawnGap: { value: 2.6, min: 1, max: 8, step: 0.1 },
    // Start values.
    walkSpeed: { value: 0.5, min: 0.05, max: 3, step: 0.01 },
    // Speed eases by 1 - exp(-dt * k); k is a start value.
    speedEase: { value: 3, min: 0.2, max: 20, step: 0.1 },
    // Turn acceleration and the cap on turn speed (rad/s). Start values.
    turnAccel: { value: 0.9, min: 0.1, max: 10, step: 0.05 },
    turnRate: { value: 1.5, min: 0.1, max: 6, step: 0.05 },
    // With only the caps above a walking sheep circled 0.33 m round, 0.15 of its length, and read
    // as spinning on the spot. A walking sheep turns no
    // tighter than turnRadius body lengths (turn speed <= speed / (turnRadius x length)); 0.5 =
    // tighter than half a body reads as spinning (judged on screen). Standing it may turn on the
    // spot at pivotRate. Start values, drag on screen.
    turnRadius: { value: 0.5, min: 0.1, max: 3, step: 0.05 },
    pivotRate: { value: 0.35, min: 0.05, max: 1.5, step: 0.05 },
    // Walking slows down to turn: full speed while the wanted heading is within slowFrom radians
    // (1.05 = 60 deg), stopped when it is straight behind; and slows to a stop as the ground
    // brakeAhead metres in front nears the map's hard limit (braking only, it does
    // not steer). Pulls on a walking sheep that add up to less than steerDeadband cancel out: it
    // keeps its heading. Start values: lower slowFrom / higher pivotRate = livelier sheep.
    slowFrom: { value: 1.05, min: 0, max: 3.14, step: 0.01 },
    brakeAhead: { value: 1, min: 0, max: 4, step: 0.05 },
    // A standing sheep's idle dash or bounds (sheepMotion.dash*, bound*) only begin if the way is
    // out of the edge's soft margin all along (the paper's edge, a rock, a tree: never braked by
    // it) and a sheep in front would leave at least dashReach of the run; else it turns round
    // first, and if that is no better it does not go.
    dashReach: { value: 0.5, min: 0, max: 1, step: 0.05 },
    steerDeadband: { value: 0.25, min: 0, max: 2, step: 0.01 },
    // A walking sheep whose wanted heading runs into the map's edge, where it would brake to
    // wallStop (1 = a dead stop) brakeAhead in front bends it by steps of wallBend rad, up to
    // straight back, to the nearest heading that is clear (in a narrow strip: along it). 0 = off.
    wallStop: { value: 0.5, min: 0, max: 1, step: 0.01 },
    wallBend: { value: 0.2, min: 0, max: 1.57, step: 0.01 },
    // Start value: leg phase in radians per metre walked (2 pi per about 0.9 m).
    strideRate: { value: 7, min: 0, max: 30, step: 0.1 },
    // Wander heading = base + turn * (sin(.23 t + w) + .6 sin(.61 t + 1.7 w)): two slow sines
    // that never line up, so the path does not repeat. All start values.
    wanderTurn: { value: 1.2, min: 0, max: 3.2, step: 0.05 },
    wanderFreq1: { value: 0.23, min: 0, max: 2, step: 0.01 },
    wanderFreq2: { value: 0.61, min: 0, max: 2, step: 0.01 },
    wanderMix: { value: 0.6, min: 0, max: 2, step: 0.01 },
    wanderPhase2: { value: 1.7, min: 0, max: 5, step: 0.01 },
    wanderWeight: { value: 1, min: 0, max: 5, step: 0.05 },
    // Each walk heads off within wanderPick radians either side of where the sheep faces (1.57 =
    // 90 deg), so a new walk never starts by turning round. Start value.
    wanderPick: { value: 1.57, min: 0, max: 3.14, step: 0.01 },
    // Distances between sheep are between their bodies (an ellipse sheepLook.length x width,
    // times scale), not their middles. Separation of walking sheep falls off as (1 - g^2/r^2)^2,
    // g = the gap between the bodies; radius and weight are start values.
    sepRadius: { value: 1, min: 0.1, max: 6, step: 0.05 },
    sepWeight: { value: 2.5, min: 0, max: 10, step: 0.1 },
    // Bodies less than bodyGap apart are pushed apart, standing ones too: they step aside rather
    // than turn. 0.1 m of air leaves room for the head and the wool's bumps, which the ellipse
    // leaves out. Start values.
    bodyGap: { value: 0.1, min: 0, max: 2, step: 0.01 },
    pushRate: { value: 1.5, min: 0, max: 10, step: 0.1 },
    // On the first level a sheep hops on the spot when it is pleased, grows a layer of wool or is
    // shorn, so many times as high as sheepMotion says: the lamb is the one that hops, a grown sheep
    // keeps its feet down. Start values.
    lambSpring: { value: 1, min: 0, max: 2, step: 0.05 },
    teenSpring: { value: 1, min: 0, max: 2, step: 0.05 },
    adultSpring: { value: 0, min: 0, max: 2, step: 0.05 },
    // ... and the half-grown one dashes and the lamb bounds (level1.*Dash / *Bound seconds of standing
    // apart) from a stroll and from grazing too, this many times as often as that. Start value.
    restless: { value: 1, min: 0, max: 3, step: 0.05 },
    // On the first level one is pushed aside no faster than this, m/s. Start value.
    pushMost: { value: 1, min: 0.1, max: 10, step: 0.1 },
    // ... and there the sheep keep off each other by what they fill as they are drawn, their heads and
    // the wool on them now: with less than nudgeGap m of air between them they are pushed apart at
    // nudgeRate m/s for each metre short, each. They brake for one before them over nudgeBrake m of air. outlines off: by the plain ellipse, as without the first level. Start values.
    outlines: { value: true },
    // ... the outline's coat this share as thick as the wool is drawn (its last part gives), and with
    // drawn on, what each fills as it is drawn this frame (src/sheep/drawn.ts: its own build, the coat
    // as drawn, its head and muzzle where the head is turned) in place of the outline. The first level
    // has its own (market.paceOutlineCoat, paceDrawn). Start values.
    outlineCoat: { value: 0.8, min: 0, max: 1.2, step: 0.05 },
    drawn: { value: false },
    nudgeGap: { value: 0.2, min: -0.3, max: 1, step: 0.01 },
    nudgeRate: { value: 7, min: 0, max: 30, step: 0.5 },
    nudgeBrake: { value: 0.5, min: 0.05, max: 3, step: 0.05 },
    // ... and one on its way somewhere minds the others (keeps off them, brakes for them) this share as
    // much as one that strolls: little, it is kept off them by being pushed. The first level has its
    // own (market.paceTripMind). Start value.
    tripMind: { value: 0.1, min: 0, max: 1, step: 0.05 },
    // ... but one that sits on a thing or is about to come down there (thrown out of it) at least
    // solidMind as much (0: as any other). The first level has its own (market.paceSolidMind). Start value.
    solidMind: { value: 0, min: 0, max: 1, step: 0.05 },
    // ... and is pushed off one on a thing until there is solidRoom m more air between them than
    // nudgeGap (that one sways and lunges as it eats there). The first level has its own (market.paceSolidRoom). Start value.
    solidRoom: { value: 0, min: 0, max: 1, step: 0.05 },
    // ... and one that is not on its way anywhere (it stands, grazes or strolls) at least stillMind as
    // much as one that strolls (0: as one on its way). The first level has its own (market.paceStillMind). Start value.
    stillMind: { value: 0, min: 0, max: 1, step: 0.05 },
    // A strolling sheep that has not got 0.6 m further in strollHeld s (others in its way, as often as
    // not) turns and strolls off the other way instead of walking on the spot (0: it walks on; with sheep.ways only). The first
    // level has its own (market.paceStrollHeld). Start value.
    strollHeld: { value: 0, min: 0, max: 10, step: 0.25 },
    // ... and one on its way stops and stands after tripHeld s (0: after 5 s, squeezing by the others
    // for the last of them). The first level has its own (market.paceTripHeld). Start value.
    tripHeld: { value: 0, min: 0, max: 10, step: 0.25 },
    // Better grass a sheep walks to is not in a strip narrower than twice forageWide m where a sheep
    // may stand (between two things: one sheep fills it, and its grass is never eaten, so it draws them
    // in). 0: anywhere it may stand. The first level has its own (market.paceForageWide). Start value.
    forageWide: { value: 0, min: 0, max: 2, step: 0.05 },
    // ... and after they have moved, settle rounds of taking them out of each other where they are
    // more than settleSlop m in (each by its share, all at once, never into the edge or a thing:
    // along it), no faster than settleMost m/s each; wallSlide 1: pushed into the edge or a thing, a
    // sheep goes along it. 0: neither, as before. The first level has its own (market.paceSettle ...). Start values.
    settle: { value: 0, min: 0, max: 8, step: 1 },
    settleSlop: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    settleMost: { value: 0.4, min: 0, max: 3, step: 0.05 },
    wallSlide: { value: 0, min: 0, max: 1, step: 1 },
    // A sheep that hops into a thing on the first level's meadow, or out of it, goes no faster than
    // hopFast m/s over the ground, and hops in from no further than hopInFar m outside the spot it
    // walks to. Start values.
    hopFast: { value: 9, min: 2, max: 30, step: 0.5 },
    hopInFar: { value: 1.3, min: 0, max: 5, step: 0.05 },
    // A grazing sheep steps forward only while there is this much room in front: grazeRoom metres
    // past the step is still grazeRoom inside the map's hard limit, and grazeRoom + bodyGap clear
    // of any sheep in front. Start value.
    grazeRoom: { value: 0.5, min: 0, max: 3, step: 0.05 },
    // Each sheep has a home; soft spring beyond this radius. Start values.
    homeRadius: { value: 4, min: 0.5, max: 20, step: 0.1 },
    homeWeight: { value: 1, min: 0, max: 5, step: 0.05 },
    // Look ahead and steer away from the map edge. Start values; the hard
    // limit is about half a body from the map outline.
    lookAhead: { value: 2.5, min: 0, max: 8, step: 0.1 },
    avoidWeight: { value: 4, min: 0, max: 20, step: 0.1 },
    edgeSoft: { value: 2.4, min: 0, max: 8, step: 0.05 },
    edgeHard: { value: 1, min: 0, max: 4, step: 0.05 },
    // Things on the map (rocks, bushes, what is built on it) are minded from thingSoft on only
    // (edgeSoft or more: as the edge is). ways: a sheep that is on its way somewhere goes round what
    // is in the way (src/sheep/ways.ts); 0: it walks straight at it.
    thingSoft: { value: 2.4, min: 0, max: 8, step: 0.05 },
    ways: { value: 0, min: 0, max: 1, step: 1 },
    // How long each state lasts (seconds, drawn in [min, max]) and how often each is picked
    // next. Start values.
    idleMin: { value: 2, min: 0.1, max: 30, step: 0.1 },
    idleMax: { value: 6, min: 0.1, max: 30, step: 0.1 },
    grazeMin: { value: 4, min: 0.1, max: 30, step: 0.1 },
    grazeMax: { value: 10, min: 0.1, max: 30, step: 0.1 },
    walkMin: { value: 3, min: 0.1, max: 30, step: 0.1 },
    walkMax: { value: 8, min: 0.1, max: 30, step: 0.1 },
    // Grazing (start values): a bite every grazeBite s, asking the grass for grazeEat a second
    // (times mass^grazeEatPower: a big sheep eats more, less than its mass times) from a disc of
    // grazeRadius m round the mouth, grazeMouth m in front of its middle (both times its size).
    // Bites that bring back under grazeLeave of what they ask for grazeGiveUp s in a row: it walks
    // on for grazeMoveMin .. grazeMoveMax s, then grazes there. It does not look for the best grass.
    grazeBite: { value: 0.25, min: 0.05, max: 2, step: 0.05 },
    grazeEat: { value: 0.3, min: 0, max: 3, step: 0.01 },
    grazeEatPower: { value: 0.7, min: 0, max: 1, step: 0.01 },
    grazeRadius: { value: 0.8, min: 0.05, max: 2, step: 0.01 },
    grazeMouth: { value: 1.3, min: 0, max: 3, step: 0.01 },
    grazeLeave: { value: 0.25, min: 0, max: 1, step: 0.01 },
    grazeGiveUp: { value: 1, min: 0.1, max: 10, step: 0.05 },
    grazeMoveMin: { value: 1.2, min: 0.1, max: 10, step: 0.1 },
    grazeMoveMax: { value: 2.5, min: 0.1, max: 10, step: 0.1 },
    // Walking on from where little is left, it heads for grass at least forageFull full, the nearest
    // it sees within forage m (0 = it walks on anywhere), foragePace times as fast as it strolls.
    forage: { value: 0, min: 0, max: 40, step: 0.5 },
    foragePace: { value: 1.7, min: 0.3, max: 6, step: 0.05 },
    forageFull: { value: 0.6, min: 0, max: 1, step: 0.01 },
    // Of the spots it looks at it takes the one with the best grass: how full (0 .. 1), forageGrade more
    // for each grade over the first, less forageFar for a way as long as `forage` and forageCrowd for
    // each of the others that is there or on its way there. A stroll of one that is not full leads there
    // too, this often (forageStroll, 0 .. 1), if the grass is worth forageOver more than here. Start values.
    forageGrade: { value: 0.3, min: 0, max: 2, step: 0.05 },
    forageFar: { value: 0.3, min: 0, max: 3, step: 0.05 },
    forageCrowd: { value: 0.5, min: 0, max: 2, step: 0.05 },
    forageStroll: { value: 0.3, min: 0, max: 1, step: 0.05 },
    forageOver: { value: 0.15, min: 0, max: 1, step: 0.01 },
    // A bite comes down up to grazeScatter m (times its size) from the mouth, each somewhere else.
    grazeScatter: { value: 0, min: 0, max: 2, step: 0.01 },
    // With less than makeDoBelow of its fleece, and no such grass within makeDoSight m, it nibbles the
    // short grass where it is (while that is at least makeDoFull full) for makeDoMin .. makeDoMax s
    // before it goes to look for more (makeDoMax 0 = it goes at once).
    makeDoBelow: { value: 0.5, min: 0, max: 1, step: 0.01 },
    makeDoSight: { value: 3, min: 0, max: 40, step: 0.5 },
    makeDoFull: { value: 0.2, min: 0, max: 1, step: 0.01 },
    makeDoMin: { value: 4, min: 0, max: 30, step: 0.1 },
    makeDoMax: { value: 0, min: 0, max: 30, step: 0.1 },
    // Grazing moves on, so the sheep leaves a band of short grass behind it rather than a spot:
    // grazeStepBitesMin .. Max bites standing, then a small step of grazeStep m (times its size)
    // over grazeStepTime s, no bite during it; each step bends the way by up to grazeTurn rad.
    // Before it steps it looks one step past its mouth: grass less full than grazeLookFull (eaten,
    // or soil) and it tries grazeLookTurn rad to either side; grass nowhere in front, it walks on.
    // The share of the time spent biting, bites / (bites + step), keeps the food eaten what it was
    // when the sheep stood still to graze (six shorn sheep for 150 s, the mean of seeds 1 to 8).
    grazeStep: { value: 0.25, min: 0, max: 2, step: 0.01 },
    grazeStepTime: { value: 0.75, min: 0.1, max: 3, step: 0.05 },
    grazeStepBitesMin: { value: 5, min: 1, max: 10, step: 1 },
    grazeStepBitesMax: { value: 6, min: 1, max: 10, step: 1 },
    grazeTurn: { value: 0.25, min: 0, max: 1.5, step: 0.01 },
    grazeLookFull: { value: 0.4, min: 0, max: 1, step: 0.01 },
    grazeLookTurn: { value: 0.8, min: 0, max: 3, step: 0.05 },
    // A sheep whose wool is full does not graze (fullStop 1; 0 = it grazes anyway): at the cap it
    // lifts its head over fullLeave s and idles or wanders; once it is fullResume puffs (times its
    // mass) under the cap, after a shake, it grazes again. The gap keeps it from stopping and
    // starting a bite at a time. Start values.
    fullStop: { value: 1, min: 0, max: 1, step: 1 },
    fullLeave: { value: 0.5, min: 0, max: 3, step: 0.05 },
    fullResume: { value: 0.5, min: 0.05, max: 6, step: 0.05 },
    // Wool at the start: startFull sheep are full (there is one to shake straight away), the others
    // have startFleeceMin .. startFleeceMax of a full fleece, from the seed, and graze from the start.
    // Read once, when the flock is built. A sheep added later is full. Start values.
    startFull: { value: 2, min: 0, max: 40, step: 1 },
    startFleeceMin: { value: 0.35, min: 0, max: 1, step: 0.01 },
    startFleeceMax: { value: 0.65, min: 0, max: 1, step: 0.01 },
    weightIdle: { value: 1, min: 0, max: 10, step: 0.05 },
    weightGraze: { value: 1.5, min: 0, max: 10, step: 0.05 },
    weightWalk: { value: 1.5, min: 0, max: 10, step: 0.05 },
    // A hop on the spot of its own accord. Off: a sheep leaves the ground only when something makes
    // it (a click, being put down, the grass cut from under it). At 0 Jump is never picked and the
    // other three share the time by their own weights.
    weightJump: { value: 0, min: 0, max: 10, step: 0.05 },
    // A sheep that has stood (Idle, Jump) standMax s running walks or grazes next; 0 = no limit.
    // A full sheep does not graze, and Idle picked a few times running stood one for 30-50 s.
    standMax: { value: 4, min: 0, max: 60, step: 0.5 },
    // A hop: its height, the gravity on the way up and the stronger one on the way down (a
    // quicker fall reads livelier). Start values.
    jumpHeight: { value: 0.8, min: 0, max: 3, step: 0.05 },
    // The grass cut from under its feet: one hop out of the hole, towards the nearest grass, to
    // land with its whole body past the hole's edge and startleInto m (times its size) more, at
    // least startleHeight m high and startleArc m high per metre it goes; startleHeight 0 = no
    // hop. The edge further than startleFar m from its feet (or no clear way there): only a small
    // hop startleStep m (times its size) to the side with grass, and it walks out by itself.
    // While a piece of grass is carried over it, it looks up once (sheepLook.glance*), at most
    // every startleRest s.
    startleHeight: { value: 0.3, min: 0, max: 1, step: 0.01 },
    startleStep: { value: 0.45, min: 0, max: 2, step: 0.01 },
    startleArc: { value: 0.28, min: 0, max: 1, step: 0.01 },
    startleInto: { value: 0.2, min: 0, max: 1.5, step: 0.01 },
    startleFar: { value: 2, min: 0, max: 5, step: 0.05 },
    startleRest: { value: 2.5, min: 0, max: 20, step: 0.1 },
    gravity: { value: 19, min: 1, max: 60, step: 0.5 },
    fallGravity: { value: 25, min: 1, max: 60, step: 0.5 },
    // Start values: where an idle sheep looks (radians either side of its body) and how often it
    // picks a new spot (seconds, on average).
    lookMax: { value: 0.8, min: 0, max: 1.6, step: 0.05 },
    lookEvery: { value: 2.5, min: 0.2, max: 20, step: 0.1 },
  },
  // --- How a sheep looks and moves (src/sheep/mesh.ts, anim.ts): a wool body made of many small
  // bumps (src/props/puff.ts), a small dark head at one end, four thin dark legs. No bones: the
  // head and legs are moved by their own instance matrices. Sizes in metres for a sheep of scale 1
  // (sheep.scaleMin .. scaleMax), angles in radians, times in seconds. "Tuned by screenshot" =
  // set by eye on our own screenshots at 1188 x 716.
  sheepLook: {
    // The wool: length (nose to tail direction), height and width, about 1 : 0.59 : 0.83 (for a
    // camera 48 degrees down: about 0.73 times as high as long on screen from the side, as high
    // as wide seen head-on). Tuned by screenshot. The sim's body ellipse (sheep.bodyGap,
    // sepRadius, turnRadius) reads length and width too.
    length: { value: 2.45, min: 0.8, max: 4, step: 0.01 },
    height: { value: 1.45, min: 0.5, max: 3, step: 0.01 },
    width: { value: 2.0, min: 0.5, max: 3, step: 0.01 },
    // How far the wool's underside is off the ground (what shows of the legs). Tuned by screenshot.
    clear: { value: 0.21, min: 0, max: 1, step: 0.01 },
    // So that no two sheep have the same outline, each sheep gets one of `variants` wool
    // shapes (one InstancedMesh each), turned front to back or not, and its length, height and
    // width each changed by up to `vary` either way; all picked from its bodySeed. `seed`
    // rerolls the shapes. Tuned by screenshot.
    variants: { value: 3, min: 1, max: 4, step: 1 },
    vary: { value: 0.08, min: 0, max: 0.3, step: 0.005 },
    seed: { value: 1, min: 0, max: 999, step: 1 },
    // The wool as a puff (see tree.* for what each number does): a large middle clump and many
    // small ones all over it; `bigClumps` bigger ones (0 = none) make the outline less even.
    // About 12 to 16 bumps show around the outline of a sheep. All tuned by screenshot.
    clumps: { value: 55, min: 1, max: 160, step: 1 },
    core: { value: 0.74, min: 0, max: 1, step: 0.01 },
    bigClumps: { value: 2, min: 0, max: 8, step: 1 },
    bigSize: { value: 0.32, min: 0.1, max: 1, step: 0.01 },
    lobeMin: { value: 0.16, min: 0.03, max: 1, step: 0.01 },
    lobeMax: { value: 0.27, min: 0.03, max: 1, step: 0.01 },
    sink: { value: 0.15, min: -0.5, max: 1.5, step: 0.01 },
    bump: { value: 0.8, min: 0, max: 2.5, step: 0.01 },
    detail: { value: 2, min: 1, max: 4, step: 1 },
    fillet: { value: 0.9, min: 0, max: 2, step: 0.01 },
    creaseWidth: { value: 0.7, min: 0.01, max: 2, step: 0.01 },
    // Wool colours: light for most of the wool, mid for the side away from the sun, dark for the
    // deepest creases. Cream, with shade that goes pale mauve grey, never grey-black. Set by eye.
    woolLight: { value: '#efe0c5' },
    woolMid: { value: '#e5d7c6' },
    woolDark: { value: '#d1c3c0' },
    // Shading of the wool, the same controls as the tree crowns (tree.normalBlend .. underTo).
    // Tuned by screenshot: the wool is mostly the light colour, with the mid colour on the side
    // away from the sun and the dark colour only in creases low on that side.
    normalBlend: { value: 0.4, min: 0, max: 1, step: 0.01 },
    crease: { value: 0.5, min: 0, max: 1, step: 0.01 },
    inside: { value: 0, min: 0, max: 1, step: 0.01 },
    insideFrom: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    insideTo: { value: 0.95, min: 0, max: 1.5, step: 0.01 },
    under: { value: 0.45, min: 0, max: 1, step: 0.01 },
    underFrom: { value: -0.6, min: -1.5, max: 1.5, step: 0.01 },
    underTo: { value: 0.5, min: -1.5, max: 1.5, step: 0.01 },
    // Do sheep take cast shadows (a sheep under a tree goes into the shade colours)?
    receive: { value: true },
    // Head: a dark egg, narrower at the muzzle (`headTaper`: how much narrower, 0 = an even
    // egg), half sunk into the wool at the front. A dark plum brown, set by eye. Sizes tuned by
    // screenshot.
    head: { value: '#291b21' },
    headLength: { value: 0.72, min: 0.1, max: 1.5, step: 0.01 },
    headWidth: { value: 0.44, min: 0.05, max: 1, step: 0.01 },
    headHeight: { value: 0.42, min: 0.05, max: 1, step: 0.01 },
    headTaper: { value: 0.35, min: 0, max: 0.9, step: 0.01 },
    // The neck is a point inside the wool that the head swings about: its height (-1 = the
    // wool's underside, 1 = its top) and how far forward it is (1 = the front end of the
    // wool, measured on each wool shape). The head's middle is `neckLength` away from it,
    // `headPitch` below level; `headTilt` turns the muzzle further down than the neck points.
    // Tuned by screenshot so that the back third of the head is under the wool.
    neckHeight: { value: 0.25, min: -1, max: 1, step: 0.01 },
    neckForward: { value: 0.8, min: 0, max: 1.2, step: 0.01 },
    neckLength: { value: 0.37, min: 0, max: 1.5, step: 0.01 },
    headPitch: { value: 0.25, min: -1, max: 1.6, step: 0.01 },
    headTilt: { value: 0.3, min: -1, max: 1.6, step: 0.01 },
    // Ears: two small flat ovals where the head meets the wool, a dusty pink. Size tuned by
    // screenshot.
    ear: { value: '#9c8085' },
    earSize: { value: 0.08, min: 0, max: 0.5, step: 0.005 },
    // Legs: thin dark sticks. Radius, and where the hips are: sideways (1 = the wool's side) and
    // lengthways (1 = its ends), and how high in the wool (-1 = its underside, 0 = its
    // middle). Tuned by screenshot.
    leg: { value: '#1a1312' },
    legRadius: { value: 0.065, min: 0.01, max: 0.3, step: 0.005 },
    legSpread: { value: 0.42, min: 0, max: 1, step: 0.01 },
    legStance: { value: 0.4, min: 0, max: 1, step: 0.01 },
    hipHeight: { value: -0.3, min: -1, max: 1, step: 0.01 },
    // --- Motion. Head and body follow their targets on critically damped springs,
    // a = w^2 (target - x) - 2 w v: the head's w and the body's. Tuned by screenshot.
    headSpring: { value: 5.5, min: 0.5, max: 30, step: 0.1 },
    bodySpring: { value: 3.2, min: 0.5, max: 30, step: 0.1 },
    // A state eases in over this long after it starts and out over this long before it is due
    // to end (sim stateT / stateDur). Tuned by screenshot.
    stateBlend: { value: 0.5, min: 0.05, max: 3, step: 0.05 },
    // Idle: how much of the sim's `look` angle the head turns by, and breathing: the wool
    // grows and shrinks in height by this share, this many times a second. Tuned by screenshot.
    lookGain: { value: 1, min: 0, max: 2, step: 0.05 },
    breath: { value: 0.012, min: 0, max: 0.1, step: 0.001 },
    breathRate: { value: 0.3, min: 0, max: 2, step: 0.01 },
    // Graze: the neck drops to height `grazeNeck` (same scale as neckHeight), points this far
    // below level and reaches this far; the body leans forward by `grazeLean`, and the head
    // dips `nibble` radians on every bite: down over `nibbleDown` s, deepest on the bite, back
    // up over `nibbleUp` s (sheep.grazeBite apart, so the two add up to it). Tuned by screenshot (a
    // grazing sheep's head is down on the ground against the front of the wool).
    grazePitch: { value: 1.0, min: 0, max: 1.6, step: 0.01 },
    grazeReach: { value: 0.44, min: 0, max: 1.5, step: 0.01 },
    grazeNeck: { value: -0.7, min: -1, max: 1, step: 0.01 },
    grazeLean: { value: 0.07, min: 0, max: 0.5, step: 0.005 },
    nibble: { value: 0.15, min: 0, max: 0.5, step: 0.005 },
    nibbleDown: { value: 0.08, min: 0, max: 1, step: 0.01 },
    nibbleUp: { value: 0.17, min: 0, max: 1, step: 0.01 },
    // A bite you can see from the game's camera: at most one bite every tugGap s is a tug. The
    // head dips tugDip rad further into it, then yanks up by tugLift rad and back down over
    // tugTime s (one bump, done before the next bite, sheep.grazeBite later), while the body
    // pitches forward into the bite by tugLean rad and springs back past rest once, still again
    // after tugRock s; then nothing until the next. On that bite crumbBits bits of grass
    // (crumbColor, a cream a step lighter than the grass, crumbSize m across) are thrown up
    // crumbHop m (times its size) and crumbSpread of the mouth's reach out, and fall back, gone
    // in crumbLife s; on better grass with tune reward on, that grade's treat shows instead.
    tugGap: { value: 1.2, min: 0.25, max: 6, step: 0.05 },
    tugDip: { value: 0.18, min: 0, max: 0.8, step: 0.01 },
    tugLift: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    tugLean: { value: 0.09, min: 0, max: 0.4, step: 0.005 },
    tugRock: { value: 0.5, min: 0.05, max: 1.2, step: 0.01 },
    tugTime: { value: 0.22, min: 0.05, max: 1, step: 0.01 },
    crumbBits: { value: 7, min: 0, max: 14, step: 1 },
    crumbSize: { value: 0.17, min: 0.01, max: 0.5, step: 0.005 },
    crumbHop: { value: 1.2, min: 0, max: 2, step: 0.01 },
    crumbSpread: { value: 1.4, min: 0, max: 2, step: 0.01 },
    crumbLife: { value: 0.6, min: 0.1, max: 2, step: 0.01 },
    crumbColor: { value: '#f8f4c0' },
    // A piece of grass carried over it: it looks up `glanceUp` rad and turns its head up to
    // `glanceTurn` rad towards the piece, once, over `glanceTime` s (0 = never), and ducks once,
    // squashed by `glanceDuck` (springs back as when put down).
    glanceUp: { value: 0.55, min: 0, max: 1.5, step: 0.01 },
    glanceTurn: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    glanceTime: { value: 0.8, min: 0, max: 3, step: 0.05 },
    glanceDuck: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
    // Walk: diagonal legs move together. A foot on the ground stays where it is on the
    // ground (its speed backwards is the sheep's speed forwards); the other pair swings forward,
    // lifted by `stepLift`. Below walking speed the steps get shorter, down to `slowStride` of
    // a full stride; below `settleSpeed` m/s the feet come back under the hips. The body bobs
    // by `walkBob` twice a stride, rolls by `walkSway`, and leans into a turn by `turnLean`
    // radians per rad/s. Tuned by screenshot.
    stepLift: { value: 0.1, min: 0, max: 0.5, step: 0.005 },
    slowStride: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    settleSpeed: { value: 0.03, min: 0.001, max: 0.5, step: 0.001 },
    walkBob: { value: 0.02, min: 0, max: 0.2, step: 0.002 },
    walkSway: { value: 0.025, min: 0, max: 0.3, step: 0.005 },
    turnLean: { value: 0.05, min: 0, max: 0.5, step: 0.005 },
    // Jump: the sim's height `y` lifts the whole sheep. On top of that the wool is squashed for
    // a moment at take-off (`jumpCrouch`, share of its height), stretched while it moves fast
    // (`jumpStretch`), the legs are pulled up by `jumpTuck` of their length and spread by
    // `jumpSplay` radians in the air, the body pitches by `jumpPitch` radians (nose up going
    // up, down coming down), and on landing it is squashed by `landSquash` and springs back
    // (`landSpring` rad/s, damping ratio `landDamping`: below 1 it overshoots). A squashed body
    // also sinks by `squashDip` of the leg room per unit of squash. Tuned by screenshot; middling on purpose.
    jumpCrouch: { value: 0.06, min: 0, max: 0.4, step: 0.005 },
    jumpStretch: { value: 0.08, min: 0, max: 0.4, step: 0.005 },
    jumpTuck: { value: 0.35, min: 0, max: 0.9, step: 0.01 },
    jumpSplay: { value: 0.35, min: 0, max: 1.2, step: 0.01 },
    jumpPitch: { value: 0.1, min: 0, max: 0.6, step: 0.005 },
    landSquash: { value: 0.12, min: 0, max: 0.4, step: 0.005 },
    landSpring: { value: 15, min: 2, max: 40, step: 0.5 },
    landDamping: { value: 0.45, min: 0.1, max: 1, step: 0.01 },
    squashDip: { value: 2, min: 0, max: 6, step: 0.1 },
    // This material's own toon ramp (src/props/toon.ts): softness of the ramp's borders times
    // toon.soft, and a shift of the ramp position (+ = towards the sunny colour). 1 and 0 = the
    // shared ramp, as before these existed.
    rampSoft: { value: 1, min: 0.1, max: 6, step: 0.05 },
    rampShift: { value: 0, min: -1, max: 1, step: 0.01 },
  },
  // --- Wool on a sheep, and how big a merged sheep gets (src/sheep/sim.ts, anim.ts, mesh.ts).
  // Wool is counted in puffs. All start values, set by playing and by screenshot.
  fleece: {
    // Most puffs a sheep of mass 1 carries (merged sheep: times their mass). A sheep added later is
    // full; at the start only sheep.startFull are (sheep.startFleeceMin / Max).
    perMass: { value: 6, min: 1, max: 30, step: 1 },
    // Puffs grown per unit of food a sheep eats (src/game/services.ts graze; better grass gives
    // more food). A sheep of mass 1 on full grass eats sheep.grazeEat = 0.3 a second while it
    // grazes, about half of its time: 0.42 puffs a second grazing, about the 0.2 a second
    // the wool grew at before it came from food.
    perFood: { value: 1.4, min: 0, max: 10, step: 0.05 },
    // Size of a merged sheep = mass^sizePower, at most sizeMax (a new sheep is 0.7 .. 1.05 at
    // random; merged, the size comes from the mass alone and never goes down): a sheep of two is
    // 1.37, of four 1.87, of six 2.24. Big enough to see at once, never half the paper.
    sizePower: { value: 0.45, min: 0, max: 1, step: 0.01 },
    sizeMax: { value: 2.6, min: 1, max: 5, step: 0.05 },
    // Wool comes off in whole layers: a layer is `mass` puffs (src/sheep/sim.ts layersOf), so a
    // sheep of four shows the same perMass layers as a sheep of one, and one shake takes one layer
    // off it as a single big lump worth `mass` puffs (src/wool/sim.ts). The lump is wool.radius x
    // worth^lumpSize big where it lands (1/3 would keep the wool's volume: smaller reads better
    // on the grass), and wool.arriveSize x worth^lumpArrive at the counter.
    lumpSize: { value: 0.4, min: 0, max: 1, step: 0.01 },
    lumpArrive: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // Looks. With no wool left the wool shrinks to `bare` of its size and hides inside the skin,
    // a smoother, smaller body (`skinSize` of the wool's size, `skinBump` as sheepLook.bump);
    // the wool shows its full size from full fleece down along fleece^`curve` (below 1: it
    // stays big for a while, then thins fast). `fluff` puffs a full sheep up a little more.
    bare: { value: 0.6, min: 0.2, max: 1, step: 0.01 },
    skinSize: { value: 0.66, min: 0.3, max: 1, step: 0.01 },
    // ... but along its length the skin keeps more (`skinLength` of the wool's): shorn, it is thin, not short.
    skinLength: { value: 0.86, min: 0.3, max: 1, step: 0.01 },
    skinBump: { value: 0.25, min: 0, max: 2.5, step: 0.01 },
    skinClumps: { value: 14, min: 1, max: 60, step: 1 },
    curve: { value: 0.7, min: 0.2, max: 2, step: 0.01 },
    fluff: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    // Skin colours (sunny, middle, shade): a pinkish cream next to the wool's cream. Start values.
    skinLight: { value: '#f2dccf' },
    skinMid: { value: '#e5c8bd' },
    skinDark: { value: '#ccaaab' },
    // How fast the wool's size follows the fleece (spring, rad/s), so a shake thins it with a bounce.
    follow: { value: 14, min: 1, max: 40, step: 0.5 },
    followDamping: { value: 0.5, min: 0.1, max: 1, step: 0.01 },
    // The moment its last wool comes off a sheep shudders once: rolls by up to `shiver` radians,
    // `shiverRate` times a second, dying away over `shiverTime` s. After that it is still: a shorn
    // sheep walks and grazes like the others, only thin and pink.
    shiver: { value: 0.06, min: 0, max: 0.2, step: 0.005 },
    shiverRate: { value: 9, min: 1, max: 30, step: 0.5 },
    shiverTime: { value: 0.35, min: 0.05, max: 1.5, step: 0.01 },
  },
  // --- The second way to draw the sheep, the default (?variant=sheep=v1 for the first one;
  // src/sheep/fleece2.ts, mesh2.ts, and the branches on `look.v2` in anim.ts). Off, none of this
  // is read. On: the sheep keeps its place, size and box (sheepLook.length / height / width /
  // clear, which the sim and the hand read), but it is a slim body in short fleece that is always there, under a coat of wool that is one even
  // layer all over it, thicker by every whole layer it carries (a full fleece: fleece.perMass
  // layers on a sheep of any size), swelling out the moment a layer is whole and thinner with the
  // shake that takes one off; a pale head with eyes and ears, a tuft of wool on top of it and a
  // wool tail that stay when it is shorn; short thick legs. Lengths in metres for a sheep of scale 1.
  sheepLook2: {
    on: { value: true },
    // The coat: one even layer of wool all over the body, thicker by the layer (a full fleece is
    // fleece.perMass layers on a sheep of any size; only whole layers are drawn). On the back and
    // flanks it reaches layerThin m out of the body with one layer and layerFull m with all of
    // them, the steps between bent by layerCurve (1 = even, less = the first ones bigger); in
    // front, behind and underneath it is coatFront / coatBack / coatUnder of that.
    layerThin: { value: 0.26, min: 0.02, max: 0.5, step: 0.005 },
    layerFull: { value: 0.62, min: 0.2, max: 0.9, step: 0.005 },
    layerCurve: { value: 0.9, min: 0.4, max: 2.5, step: 0.05 },
    coatFront: { value: 0.65, min: 0, max: 1.2, step: 0.01 },
    coatBack: { value: 0.85, min: 0, max: 1.2, step: 0.01 },
    coatUnder: { value: 0.35, min: 0, max: 1.2, step: 0.01 },
    // The coat is bumpy balls standing all over a smooth under-coat: coatBig big ones (radius
    // coatBigSize on a full fleece), coatMid middling, coatFine small, spread evenly. A ball is
    // coatNub m on no coat and coatSwell m more per metre of coat, up to its own size: so on a
    // thin coat they are all small and alike (fine, even bumps), and by the layer the middling and
    // then the big ones outgrow the rest into the lobes of a cloud. The valleys between them go
    // coatLump of the biggest ball's radius deep on a full fleece and coatLumpThin of it with one
    // layer (0 = that first layer is smooth, more = it is finely bumpy); a smaller ball sits back
    // by coatSag of what it is smaller by. Then how much size and reach differ from ball to ball,
    // the strength of their bumps, how finely the big ones are cut, and how the tuft's balls are
    // rounded into each other and the valleys darkened (as sheepLook.fillet / creaseWidth).
    coatBig: { value: 10, min: 0, max: 30, step: 1 },
    coatBigSize: { value: 0.58, min: 0.1, max: 0.9, step: 0.01 },
    coatMid: { value: 20, min: 0, max: 60, step: 1 },
    coatMidSize: { value: 0.36, min: 0.05, max: 0.9, step: 0.01 },
    coatFine: { value: 30, min: 0, max: 90, step: 1 },
    coatFineSize: { value: 0.22, min: 0.05, max: 0.9, step: 0.01 },
    coatNub: { value: 0.02, min: 0, max: 0.5, step: 0.005 },
    coatSwell: { value: 1, min: 0, max: 3, step: 0.05 },
    coatLump: { value: 0.5, min: 0, max: 1, step: 0.01 },
    coatLumpThin: { value: 0.12, min: 0, max: 1, step: 0.01 },
    coatSag: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    clumpVary: { value: 0.1, min: 0, max: 0.4, step: 0.01 },
    clumpBump: { value: 0.35, min: 0, max: 2, step: 0.01 },
    clumpDetail: { value: 3, min: 1, max: 4, step: 1 },
    // How finely the other balls are cut (as clumpDetail: 0 = 20 triangles, 1 = 80, 2 = 320,
    // 3 = 1280 a ball): the coat's middling and small balls, the tail's, the body's core, the
    // body's bumps, and the tuft on the head (its big ball; the three small ones a step coarser).
    // As built; a page of many small sheep turns them down.
    coatMidDetail: { value: 2, min: 0, max: 4, step: 1 },
    coatFineDetail: { value: 1, min: 0, max: 4, step: 1 },
    tailDetail: { value: 2, min: 0, max: 4, step: 1 },
    coreDetail: { value: 3, min: 0, max: 4, step: 1 },
    nubDetail: { value: 2, min: 0, max: 4, step: 1 },
    capDetail: { value: 3, min: 1, max: 4, step: 1 },
    fillet: { value: 0.25, min: 0, max: 2, step: 0.01 },
    creaseWidth: { value: 0.35, min: 0.01, max: 2, step: 0.01 },
    // The valleys of a coat of one layer are shaded coatCreaseThin as much as a full fleece's.
    coatCreaseThin: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // Nothing of a layer shows before it is whole; the moment it is, the whole coat swells out
    // over growTime s: fast up to its new thickness and growPop m past it (most swollen
    // sheepMotion.growPeak of the way through), back under it once, then still. A layer shaken off:
    // the coat swells by dropPop m for a frame and is the thinner one in dropTime s (the puff that
    // flies off takes its place). Each new layer presses the body down by growSquash (share of its
    // height), once.
    growTime: { value: 0.36, min: 0.02, max: 1.5, step: 0.01 },
    dropTime: { value: 0.07, min: 0.01, max: 0.5, step: 0.01 },
    growPop: { value: 0.14, min: 0, max: 0.5, step: 0.005 },
    dropPop: { value: 0.07, min: 0, max: 0.5, step: 0.005 },
    growSquash: { value: 0.1, min: 0, max: 0.3, step: 0.005 },
    // Wool colours (sunny, middle, shade: white, with shade that goes lilac) and shading, as the
    // sheepLook.* of the same names.
    woolLight: { value: '#fffaf0' },
    woolMid: { value: '#f6f0ee' },
    woolDark: { value: '#d4cce6' },
    normalBlend: { value: 0.25, min: 0, max: 1, step: 0.01 },
    crease: { value: 0.8, min: 0, max: 1, step: 0.01 },
    under: { value: 0.45, min: 0, max: 1, step: 0.01 },
    underFrom: { value: -0.9, min: -1.5, max: 1.5, step: 0.01 },
    underTo: { value: 0.15, min: -1.5, max: 1.5, step: 0.01 },
    // The camera looks at the sheep's shaded side: the wool's and the body's own shift of the
    // toon ramp (+ = towards the sunny colour), so that side is the middle colour and only the
    // valleys and undersides go to the shade colour.
    rampShift: { value: 0.2, min: -1, max: 1, step: 0.01 },
    rampSoft: { value: 1.8, min: 0.1, max: 6, step: 0.05 },
    bodyShift: { value: 0.24, min: -1, max: 1, step: 0.01 },
    // The body under the wool: its width, height and length, how far its middle is below and in
    // front of the wool's middle. It is covered in `nubs` low bumps of short fleece (radius
    // nubSize, sunk nubSink of it into the body, bumps nubBump), a step warmer than the wool so
    // the clumps show on it; never skin.
    bodyWidth: { value: 0.98, min: 0.4, max: 2, step: 0.01 },
    bodyHeight: { value: 0.86, min: 0.4, max: 2, step: 0.01 },
    bodyLength: { value: 1.75, min: 0.6, max: 3, step: 0.01 },
    bodyDrop: { value: 0.235, min: -0.5, max: 0.6, step: 0.005 },
    bodyForward: { value: 0.075, min: -0.5, max: 0.5, step: 0.005 },
    nubs: { value: 46, min: 0, max: 80, step: 1 },
    nubSize: { value: 0.2, min: 0.05, max: 0.5, step: 0.005 },
    nubSink: { value: 0.3, min: 0, max: 1, step: 0.01 },
    nubBump: { value: 0.6, min: 0, max: 2, step: 0.01 },
    // How far those bumps stand out: 1 = as built (a shorn sheep is lumpy), 0 = none (it is smooth).
    nubShow: { value: 0.8, min: 0, max: 1, step: 0.01 },
    // ... how much the bumps differ in size and place (0 = even rows), and how far they are
    // rounded into the body and each other (as fillet).
    nubVary: { value: 0.45, min: 0, max: 1, step: 0.01 },
    bodyFillet: { value: 0.7, min: 0, max: 2, step: 0.01 },
    bodyBlend: { value: 0.55, min: 0, max: 1, step: 0.01 },
    bodyLight: { value: '#f9eed6' },
    bodyMid: { value: '#eddfcf' },
    bodyDark: { value: '#cbbbd2' },
    bodyCrease: { value: 0.42, min: 0, max: 1, step: 0.01 },
    bodyUnder: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // The wool tail (a ball at the rump) and the tuft on the head: radius of each on a shorn
    // sheep, and how much bigger they are with a full fleece (share).
    tailSize: { value: 0.27, min: 0, max: 0.6, step: 0.005 },
    capSize: { value: 0.26, min: 0, max: 0.7, step: 0.005 },
    tailGrow: { value: 0.15, min: 0, max: 1.5, step: 0.01 },
    capGrow: { value: 0.12, min: 0, max: 1.5, step: 0.01 },
    // Head: a pale lilac egg (three colours, sunny to shade), bigger than sheepLook's and held
    // more level so its face shows from above. On a merged sheep the head grows less than the
    // body: by size^(1 - headKeep).
    head: { value: '#bfa3cf' },
    headMid: { value: '#a488bd' },
    headDark: { value: '#84699e' },
    headLength: { value: 0.9, min: 0.1, max: 1.6, step: 0.01 },
    headWidth: { value: 0.68, min: 0.05, max: 1.2, step: 0.01 },
    headHeight: { value: 0.62, min: 0.05, max: 1.2, step: 0.01 },
    headTaper: { value: 0.3, min: 0, max: 0.9, step: 0.01 },
    // Segments round the head's sphere and round the small balls (eyes, glints, ears, nose); up and
    // down each has 0.7 and 2/3 of that (as built: 20 x 14 and 12 x 8).
    headSegments: { value: 20, min: 6, max: 32, step: 1 },
    ballSegments: { value: 12, min: 4, max: 24, step: 1 },
    headKeep: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // As sheepLook.neckHeight .. grazeNeck (the neck is a point at the front of the body).
    neckHeight: { value: 0.09, min: -1, max: 1, step: 0.01 },
    neckForward: { value: 0.72, min: 0, max: 1.2, step: 0.01 },
    neckLength: { value: 0.56, min: 0, max: 1.5, step: 0.01 },
    headPitch: { value: 0.12, min: -1, max: 1.6, step: 0.01 },
    headTilt: { value: 0.12, min: -1, max: 1.6, step: 0.01 },
    grazePitch: { value: 0.8, min: 0, max: 1.6, step: 0.01 },
    grazeReach: { value: 0.92, min: 0, max: 1.5, step: 0.01 },
    grazeNeck: { value: -0.55, min: -1, max: 1, step: 0.01 },
    // Eyes: dark balls on the sides of the head (radius; how high and how far forward on the
    // head, -1 .. 1), each with a small white glint (share of the eye). They blink: shut for
    // blinkTime s about every blinkGap s (0 = never).
    eye: { value: '#2a1b2c' },
    eyeSize: { value: 0.13, min: 0, max: 0.3, step: 0.005 },
    eyeUp: { value: 0.3, min: -1, max: 1, step: 0.01 },
    eyeForward: { value: 0.42, min: -1, max: 1, step: 0.01 },
    glint: { value: '#fff8ee' },
    glintSize: { value: 0.28, min: 0, max: 1, step: 0.01 },
    // The nose: a pink dot on the tip of the muzzle (radius; 0 = none).
    nose: { value: '#f2a0b4' },
    noseSize: { value: 0.11, min: 0, max: 0.3, step: 0.005 },
    blinkGap: { value: 4, min: 0, max: 20, step: 0.1 },
    blinkTime: { value: 0.14, min: 0.02, max: 1, step: 0.01 },
    // Ears: dark flat ovals out to the sides behind the eyes (length, width, how far they droop,
    // radians). One flicks up by earFlick rad for earTime s about every earGap s (0 = never).
    ear: { value: '#4a3352' },
    earLength: { value: 0.44, min: 0, max: 1, step: 0.01 },
    earWidth: { value: 0.26, min: 0, max: 1, step: 0.01 },
    earDroop: { value: 0.08, min: -1, max: 1.5, step: 0.01 },
    // Under a thick coat the ears would be lost in the wool behind the head, so the head is held
    // further out of the body the more layers of wool the sheep wears: headOut0 m with none ..
    // headOut6 m with six (more layers than that: as six), each set by eye at 1188 x 716 so that
    // with the head turned the ear on our side is just clear of the wool and standing the neck
    // does not show. Also to try (off): with a full fleece (less with less) the ears sit earFore
    // of the head's half length further forward and earLift of its half height higher, and are
    // earGrow bigger.
    headOut0: { value: 0, min: 0, max: 0.6, step: 0.01 },
    headOut1: { value: 0.02, min: 0, max: 0.6, step: 0.01 },
    headOut2: { value: 0.07, min: 0, max: 0.6, step: 0.01 },
    headOut3: { value: 0.14, min: 0, max: 0.6, step: 0.01 },
    headOut4: { value: 0.22, min: 0, max: 0.6, step: 0.01 },
    headOut5: { value: 0.28, min: 0, max: 0.6, step: 0.01 },
    headOut6: { value: 0.35, min: 0, max: 0.6, step: 0.01 },
    earFore: { value: 0, min: 0, max: 1, step: 0.01 },
    earLift: { value: 0, min: 0, max: 1, step: 0.01 },
    earGrow: { value: 0, min: 0, max: 1, step: 0.01 },
    earGap: { value: 7, min: 0, max: 30, step: 0.1 },
    earTime: { value: 0.28, min: 0.05, max: 1, step: 0.01 },
    earFlick: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    // Legs: short dark posts (as sheepLook.legRadius .. hipHeight).
    leg: { value: '#4a3352' },
    legRadius: { value: 0.13, min: 0.01, max: 0.3, step: 0.005 },
    legSpread: { value: 0.32, min: 0, max: 1, step: 0.01 },
    legStance: { value: 0.41, min: 0, max: 1, step: 0.01 },
    hipHeight: { value: -0.3, min: -1, max: 1, step: 0.01 },
    // Walking (as sheepLook.stepLift, walkBob, walkSway): feet lifted higher, more of a bob and a
    // sway, so the walk shows at the size the sheep are on the page.
    stepLift: { value: 0.24, min: 0, max: 0.5, step: 0.005 },
    walkBob: { value: 0.06, min: 0, max: 0.2, step: 0.002 },
    walkSway: { value: 0.07, min: 0, max: 0.3, step: 0.005 },
    // The moment its last wool comes off: instead of fleece.shiver it hops once (freshHop m, over
    // freshTime s), stretches by freshPop (share of its height) and a few sparks (sparkSize m,
    // sparkColor) wink round it for sparkTime s.
    freshHop: { value: 0.22, min: 0, max: 1, step: 0.01 },
    freshTime: { value: 0.32, min: 0.05, max: 1.5, step: 0.01 },
    freshPop: { value: 0.12, min: 0, max: 0.4, step: 0.005 },
    sparkSize: { value: 0.16, min: 0, max: 0.6, step: 0.005 },
    sparkTime: { value: 0.5, min: 0.05, max: 2, step: 0.01 },
    sparkColor: { value: '#fffbe6' },
    // The crumbs a bite throws (as sheepLook.crumb*): fewer, smaller, paler, lower.
    crumbBits: { value: 4, min: 0, max: 14, step: 1 },
    crumbSize: { value: 0.085, min: 0.01, max: 0.5, step: 0.005 },
    crumbHop: { value: 0.7, min: 0, max: 2, step: 0.01 },
    crumbSpread: { value: 1.0, min: 0, max: 2, step: 0.01 },
    crumbLife: { value: 0.45, min: 0.1, max: 2, step: 0.01 },
    crumbColor: { value: '#e4ecb0' },
  },
  // --- How the second sheep moves (src/sheep/anim.ts) and the small things that fly off it at its
  // moments (src/sheep/moments.ts). Only with sheepLook2.on. Times in seconds, sizes in metres for
  // a sheep of size 1, angles in radians.
  sheepMotion: {
    // A new layer of wool: the coat is most swollen growPeak of the way through
    // sheepLook2.growTime; the whole sheep wobbles by growWobble of the merge pop (grab.popTurn /
    // popScale) and hops growHop m over growHopTime s. Off the outside of the coat (moteFrom m
    // from the sheep's middle) fly growMotes bits of wool (radius moteSize, at moteSpeed m/s, gone
    // in moteLife s); on top of it a star (starSize across, starTime s; cream with a lilac edge,
    // never plain white: white is lost on bright grass), and round the whole sheep a lilac ring
    // opens to ringSize across over ringTime s.
    growPeak: { value: 0.3, min: 0.1, max: 0.9, step: 0.01 },
    growWobble: { value: 0.5, min: 0, max: 2, step: 0.05 },
    growHop: { value: 0.34, min: 0, max: 1, step: 0.01 },
    growHopTime: { value: 0.26, min: 0.05, max: 1, step: 0.01 },
    // A layer that is whole on a grazing sheep does not come out in the middle of a mouthful: the
    // sheep lifts its head first (over growLead s; one that is chewing finishes that), then the
    // coat swells, growWait s after the bite at the latest; the head stays up growHold s more and
    // goes back down. No tug begins meanwhile. (Picked up, the coat is the wool it has at once.)
    growLead: { value: 0.3, min: 0, max: 1, step: 0.01 },
    growWait: { value: 1, min: 0, max: 2, step: 0.05 },
    growHold: { value: 0.5, min: 0, max: 2, step: 0.05 },
    growMotes: { value: 7, min: 0, max: 10, step: 1 },
    moteFrom: { value: 0.7, min: 0, max: 2, step: 0.01 },
    moteSize: { value: 0.13, min: 0.02, max: 0.4, step: 0.005 },
    moteSpeed: { value: 6, min: 0, max: 12, step: 0.1 },
    moteLife: { value: 0.45, min: 0.1, max: 2, step: 0.01 },
    starSize: { value: 0.85, min: 0, max: 2, step: 0.01 },
    starTime: { value: 0.4, min: 0.05, max: 2, step: 0.01 },
    starFill: { value: '#ffeea0' },
    starEdge: { value: '#7650bc' },
    ringSize: { value: 2.8, min: 0, max: 5, step: 0.05 },
    ringTime: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    ringColor: { value: '#c3a2ee' },
    // A sheep with a full fleece winks one star on its wool about every twinkleGap s (0 = never),
    // twinkleTime s long, twinkleSize across: "ready to shake".
    twinkleGap: { value: 6.5, min: 0, max: 30, step: 0.1 },
    twinkleTime: { value: 0.4, min: 0.05, max: 2, step: 0.01 },
    twinkleSize: { value: 0.9, min: 0, max: 2, step: 0.01 },
    // Grazing. The bite you can see (the tug) is the last bite before each small step on, or the
    // first bite tugEvery s after the last tug for a sheep that cannot step; never sooner than
    // tugMin s after one. Before it the head pushes down into the grass by tugPush over
    // tugPushTime s. On it the grass snaps and the sheep is thrown back: over snapRise s the head
    // flies up past its place by snapOver and the chest lifts by snapRear, its feet on the ground
    // (snapHop m off it, if not 0); it holds that snapHold s (long enough to see) and has settled by
    // snapTime; the body is stretched up by snapKick. With its head down the body leans forward by
    // grazeLean (instead of sheepLook.grazeLean) and sinks grazeDip m on its legs. It chews with its head up
    // (chewUp of the way from the grass to level, the chin lifted by chewChin more, the head drawn
    // in towards the body by chewTuck of its reach) and its eyes
    // shut until chewUntil s after the tug, nodding by chewNod every chewBeat s (the wool bobs by
    // chewBob); then the head goes back down over lowerTime s, slowly at first. After every
    // contentEvery-th tug (0 = never) it is pleased for contentTime s: both ears up by contentEars,
    // a stretch of contentPop and a wobble, its feet on the ground (contentHop m off it, if not 0).
    tugEvery: { value: 5, min: 0.5, max: 10, step: 0.1 },
    tugMin: { value: 4, min: 0.3, max: 10, step: 0.1 },
    tugPush: { value: 0.16, min: 0, max: 0.6, step: 0.01 },
    tugPushTime: { value: 0.16, min: 0.01, max: 1, step: 0.01 },
    // The push is let go over about tugPushOut s (time constant). A sheep called away in the
    // middle of chewing brings the rest of its head up chewQuit times as fast.
    tugPushOut: { value: 0.04, min: 0.005, max: 0.3, step: 0.005 },
    chewQuit: { value: 3, min: 1, max: 8, step: 0.1 },
    // The muzzle comes to rest on the ground softly, from about muzzleSoft m above it (0 = a hard stop).
    muzzleSoft: { value: 0.12, min: 0, max: 0.4, step: 0.01 },
    snapRise: { value: 0.16, min: 0.02, max: 0.5, step: 0.01 },
    snapHold: { value: 0.16, min: 0, max: 0.6, step: 0.01 },
    snapTime: { value: 0.46, min: 0.05, max: 1, step: 0.01 },
    snapOver: { value: 0.12, min: 0, max: 0.8, step: 0.01 },
    snapKick: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    snapRear: { value: 0.1, min: 0, max: 0.8, step: 0.01 },
    snapHop: { value: 0, min: 0, max: 1, step: 0.01 },
    grazeLean: { value: 0.38, min: 0, max: 0.6, step: 0.005 },
    grazeDip: { value: 0.12, min: 0, max: 0.4, step: 0.005 },
    // Its muzzle goes right down into the grass: the head may be grazeSink m lower than where its
    // box would touch the ground (the muzzle is narrower than the box).
    grazeSink: { value: 0.42, min: 0, max: 0.6, step: 0.01 },
    chewUp: { value: 0.85, min: 0, max: 1.2, step: 0.01 },
    chewChin: { value: 0.06, min: -0.5, max: 1, step: 0.01 },
    chewTuck: { value: 0.22, min: 0, max: 0.8, step: 0.01 },
    chewUntil: { value: 1.1, min: 0.2, max: 4, step: 0.05 },
    chewBeat: { value: 0.27, min: 0.1, max: 1, step: 0.01 },
    chewNod: { value: 0.4, min: 0, max: 1, step: 0.01 },
    chewBob: { value: 0.05, min: 0, max: 0.2, step: 0.005 },
    lowerTime: { value: 0.6, min: 0.1, max: 3, step: 0.05 },
    contentEvery: { value: 3, min: 0, max: 10, step: 1 },
    contentTime: { value: 0.5, min: 0.1, max: 2, step: 0.05 },
    contentEars: { value: 0.7, min: 0, max: 1.5, step: 0.01 },
    contentPop: { value: 0.1, min: 0, max: 0.3, step: 0.005 },
    contentHop: { value: 0, min: 0, max: 1, step: 0.01 },
    // Its last wool comes off in a cloud (below); the hop and the sparks of sheepLook2.fresh* wait
    // freshWait s, until the cloud has thinned. Then it is shy for shyTime s: head down by shyDown,
    // eyes shut.
    freshWait: { value: 0.32, min: 0, max: 1.5, step: 0.01 },
    shyTime: { value: 0.7, min: 0, max: 3, step: 0.05 },
    shyDown: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // Pleased (the pointer rests on it: all but still, slower than joyStill m/s over the meadow,
    // for joyDwell s, with nothing pressed and nothing in the hand; or it was just put down; not
    // again for joyRest s): for joyTime s its eyes are shut in a smile, the chin up by joyUp, the ears up by joyEars,
    // a stretch of joyPop and a hop of joyHop m at the start, and a little heart (the pointer) or
    // note (put down) of iconSize pops up iconUp m over its head. Its head turns to the pointer, by
    // gazeTurn at most; an idle sheep within gazeFar m also looks at the pointer for gazeTime s
    // about every gazeGap s (0 = never). In the hand its eyes are wideEyes times as big; a shake
    // that takes wool shuts them for winceTime s.
    joyDwell: { value: 0.4, min: 0, max: 2, step: 0.01 },
    joyStill: { value: 0.8, min: 0, max: 10, step: 0.05 },
    joyRest: { value: 5, min: 0, max: 30, step: 0.5 },
    joyTime: { value: 1.7, min: 0.3, max: 5, step: 0.05 },
    joyUp: { value: 0.3, min: 0, max: 1, step: 0.01 },
    joyEars: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    joyPop: { value: 0.08, min: 0, max: 0.3, step: 0.005 },
    // Pleased, its body also wobbles once (half the merge pop's wobble). Put down out of the hand
    // it is pleased without that: `dropShake` of the merge pop's wobble, 0 = none (0.5: as it was,
    // ?variant=drop=shake). Pleased by the pointer or by a pat it wobbles as before.
    dropShake: { value: 0, min: 0, max: 1.5, step: 0.05 },
    joyHop: { value: 0.22, min: 0, max: 1, step: 0.01 },
    iconSize: { value: 0.6, min: 0, max: 2, step: 0.01 },
    iconUp: { value: 0.75, min: 0, max: 3, step: 0.01 },
    gazeTurn: { value: 1.1, min: 0, max: 1.6, step: 0.01 },
    // The head goes to the pointer on a spring (gazeSpring rad/s, no overshoot), never at once;
    // while the pointer is within gazeBehind rad of straight behind the sheep, the head stays on
    // the side it is on. Standing with nothing to look at, it keeps its head one way for about
    // lookHold s, then turns it to another (lookSpring rad/s).
    gazeSpring: { value: 12, min: 2, max: 40, step: 0.5 },
    gazeBehind: { value: 0.6, min: 0, max: 1.5, step: 0.05 },
    lookHold: { value: 4, min: 0.5, max: 20, step: 0.1 },
    lookSpring: { value: 9, min: 1, max: 30, step: 0.5 },
    gazeFar: { value: 9, min: 0, max: 40, step: 0.5 },
    gazeGap: { value: 8, min: 0, max: 60, step: 0.5 },
    gazeTime: { value: 2.4, min: 0.2, max: 10, step: 0.1 },
    wideEyes: { value: 1.3, min: 1, max: 2, step: 0.01 },
    winceTime: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // Walking: on its legs, its feet on the ground. Its steps are walkStride of the first sheep's
    // length (shorter, so quicker); with each the head nods by walkNod and the body rocks fore and
    // aft by walkRock (the bob and the sway are sheepLook2.walkBob / walkSway).
    walkStride: { value: 0.55, min: 0.2, max: 1.5, step: 0.01 },
    walkNod: { value: 0.16, min: 0, max: 0.6, step: 0.01 },
    walkRock: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    // All of that grows with its speed, and is all there from walkFull of sheep.walkSpeed up; it
    // comes on over about walkIn s and goes over about walkOut s (time constants), never in one frame.
    walkFull: { value: 0.5, min: 0.05, max: 1, step: 0.01 },
    walkIn: { value: 0.06, min: 0.005, max: 0.5, step: 0.005 },
    walkOut: { value: 0.1, min: 0.005, max: 0.5, step: 0.005 },
    // Clicked (pressed and let go within tapPress s): the hand has thrown it up and it comes down
    // again; that is its hop, so its legs are pulled up as in a jump (not hanging, as when it is
    // carried), and it is pleased the moment it lands, with a note. tapHop above 0 adds a hop of
    // that many metres after the landing (over tapHopTime s, pressed by tapSquash as it ends).
    tapPress: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    tapHop: { value: 0, min: 0, max: 2, step: 0.01 },
    tapHopTime: { value: 0.44, min: 0.1, max: 1.5, step: 0.01 },
    tapSquash: { value: 0.16, min: 0, max: 0.4, step: 0.005 },
    // Thrown up, its legs are pulled in over about tossPull s (time constant), and let down again as it nears the ground.
    tossPull: { value: 0.04, min: 0.005, max: 0.3, step: 0.005 },
    // walkHop 1: it walks in hops instead (0, as it is: it walks). Moving faster than hopFrom m/s it hops, each hop hopTime s (hopAir of
    // it off the ground, the rest down on its feet), hopHeight m high at walking speed and hopSlow
    // of that at a crawl, leaning forward by hopLean in the air. Landing presses it by hopSquash
    // (share of its height) and nods the head by hopNod; the ears fly up by hopEars in the air and
    // flap down on the landing. Where it goes and how fast is the sim's: this only draws it.
    walkHop: { value: 0, min: 0, max: 1, step: 1 },
    hopFrom: { value: 0.1, min: 0.01, max: 1, step: 0.01 },
    hopTime: { value: 0.46, min: 0.2, max: 1.5, step: 0.01 },
    hopAir: { value: 0.62, min: 0.2, max: 0.9, step: 0.01 },
    hopHeight: { value: 0.38, min: 0, max: 1.2, step: 0.01 },
    hopSlow: { value: 0.6, min: 0, max: 1, step: 0.01 },
    hopLean: { value: 0.16, min: -0.5, max: 0.5, step: 0.01 },
    hopSquash: { value: 0.14, min: 0, max: 0.4, step: 0.005 },
    hopNod: { value: 0.3, min: 0, max: 1, step: 0.01 },
    hopEars: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    // The last wool comes off: a cloud of cloudBalls balls of wool, cloudSize times as wide as the
    // sheep, there at once, breaking up and gone in cloudTime s (they drift apart at cloudSpeed m/s).
    cloudBalls: { value: 7, min: 0, max: 14, step: 1 },
    cloudSize: { value: 1.0, min: 0.3, max: 2, step: 0.05 },
    cloudSpeed: { value: 2.2, min: 0, max: 8, step: 0.1 },
    cloudTime: { value: 0.6, min: 0.1, max: 2, step: 0.01 },
    // The little heart and note over a pleased sheep: fill and edge.
    heartFill: { value: '#ff8fa8' },
    heartEdge: { value: '#b8456c' },
    noteFill: { value: '#ffe98a' },
    noteEdge: { value: '#7650bc' },
    // --- Standing with nothing to do (src/sheep/idle.ts): once in a while a sheep does one of
    // these, one at a time, each once and then it stands again. How often: about every
    // ...Every seconds that it stands (0 = never), not within idleRest s of the last one. One that
    // is cut short (the hand, the pointer, another one asked for) is let go over idleQuit s.
    idleQuit: { value: 0.12, min: 0.02, max: 0.6, step: 0.01 },
    idleRest: { value: 3, min: 0, max: 30, step: 0.5 },
    awayEvery: { value: 9, min: 0, max: 120, step: 1 },
    stretchEvery: { value: 45, min: 0, max: 300, step: 1 },
    rearEvery: { value: 60, min: 0, max: 300, step: 1 },
    dashEvery: { value: 240, min: 0, max: 1200, step: 5 },
    boundEvery: { value: 360, min: 0, max: 1200, step: 5 },
    shakeEvery: { value: 90, min: 0, max: 600, step: 5 },
    napEvery: { value: 1800, min: 0, max: 7200, step: 30 },
    // It looks away: its head turns by awayTurn (a little the other way first, a little too far),
    // stays there awayHold s and comes back; to the side we see it from awayToUs of the times.
    awayTurn: { value: 0.95, min: 0, max: 1.5, step: 0.01 },
    awayHold: { value: 1.5, min: 0.2, max: 5, step: 0.05 },
    awayToUs: { value: 0.75, min: 0, max: 1, step: 0.05 },
    // To try (off): while it looks away, and while it lies asleep, its head is held headClear m
    // further out of a full fleece (less with less).
    headClear: { value: 0, min: 0, max: 0.8, step: 0.01 },
    // It stretches, a bow, one way only: over stretchIn s the front feet slide stretchReach m
    // forward and the body tips nose down by stretchBow with its middle stretchRump m higher
    // (chest on the ground, rump up; the wool is tipped and raised, never squeezed); it stays so
    // stretchHold s, pulls once for stretchPull s (all of it stretchPush more); and stands over
    // stretchUp s, with a stretch up of stretchPop as it does.
    stretchBow: { value: 0.55, min: 0, max: 0.9, step: 0.01 },
    stretchRump: { value: 0.2, min: -0.2, max: 0.6, step: 0.01 },
    stretchReach: { value: 0.45, min: 0, max: 0.8, step: 0.01 },
    stretchPush: { value: 0.25, min: 0, max: 0.6, step: 0.01 },
    stretchIn: { value: 0.45, min: 0.1, max: 1.5, step: 0.01 },
    stretchHold: { value: 0.35, min: 0, max: 2, step: 0.05 },
    stretchPull: { value: 0.45, min: 0.1, max: 1.5, step: 0.01 },
    stretchUp: { value: 0.4, min: 0.1, max: 1.5, step: 0.01 },
    stretchPop: { value: 0.07, min: 0, max: 0.3, step: 0.005 },
    // It rears up and kicks: its front feet press down (the body tips nose down by rearPush),
    // push off, and its front goes up (nose up by rearUp, its middle rearLift m higher, hind feet
    // on the ground), front feet held up out of its wool (rearPaw rad forward of straight out of
    // its belly). It stands so rearStand s, then kicks them out rearKicksMin .. rearKicksMax
    // times (a whole number, each as likely), one kick every rearKickTime s: the feet go to
    // rearKick rad, the legs rearKickLong times as long, the body stretched up by rearKickPop
    // each time. Then it comes down on its front feet, pressed by rearSquash.
    rearUp: { value: 0.7, min: 0, max: 1.2, step: 0.01 },
    rearLift: { value: 0.36, min: 0, max: 0.8, step: 0.01 },
    rearPush: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
    rearStand: { value: 0.14, min: 0, max: 1.5, step: 0.01 },
    rearKicksMin: { value: 2, min: 1, max: 6, step: 1 },
    rearKicksMax: { value: 3, min: 1, max: 6, step: 1 },
    rearKickTime: { value: 0.2, min: 0.08, max: 0.6, step: 0.01 },
    rearKickPop: { value: 0.04, min: 0, max: 0.2, step: 0.005 },
    rearPaw: { value: 0.3, min: -0.5, max: 1.5, step: 0.01 },
    rearKick: { value: 0.9, min: 0, max: 2, step: 0.01 },
    rearKickLong: { value: 1.9, min: 1, max: 2.5, step: 0.01 },
    rearSquash: { value: 0.14, min: 0, max: 0.4, step: 0.005 },
    // It dashes off: sinks by dashCrouch for dashWind s with its ears up, then runs dashFar m
    // (times its size) the way it faces in dashTime s, fast at once and slowing (dashEase: 1 = a
    // steady speed, more = more of the way early), its feet on the ground: leaning forward by
    // dashLean, dashLong longer, legs galloping (a cycle every dashStride m, swinging dashLegs m).
    // For the last dashSkid of the time it brakes on its feet and slides, and tips forward by
    // dashTip as it stops. Only where the way is clear (the map, the things on it, other sheep).
    dashFar: { value: 5.5, min: 0.5, max: 10, step: 0.1 },
    dashTime: { value: 0.82, min: 0.2, max: 2, step: 0.01 },
    dashEase: { value: 1.7, min: 1, max: 4, step: 0.05 },
    dashWind: { value: 0.18, min: 0.05, max: 0.6, step: 0.01 },
    dashCrouch: { value: 0.12, min: 0, max: 0.4, step: 0.005 },
    dashLean: { value: 0.22, min: -0.3, max: 0.6, step: 0.01 },
    dashLong: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
    dashStride: { value: 1.1, min: 0.3, max: 3, step: 0.05 },
    dashLegs: { value: 0.3, min: 0, max: 0.6, step: 0.01 },
    dashSkid: { value: 0.4, min: 0, max: 0.8, step: 0.01 },
    dashTip: { value: 0.3, min: 0, max: 0.8, step: 0.01 },
    // Then it stops: head up by puzzleUp and still for puzzleWait s, eyes wide; it looks one way
    // and the other (puzzleTurn, puzzleHold s each), and stands on as if nothing had been
    // (puzzleEnd s).
    puzzleWait: { value: 0.4, min: 0, max: 2, step: 0.01 },
    puzzleTurn: { value: 0.85, min: 0, max: 1.5, step: 0.01 },
    puzzleHold: { value: 0.42, min: 0.1, max: 2, step: 0.01 },
    puzzleUp: { value: 0.32, min: 0, max: 0.8, step: 0.01 },
    puzzleEnd: { value: 0.5, min: 0.2, max: 2, step: 0.01 },
    // The same in bounds (the one time a sheep leaves the ground by itself): boundHops hops of
    // boundFar m (times its size), one every boundTime s (boundAir of it in the air, boundHeight m
    // high, nose up then down by boundLean), each landing pressing it by boundSquash; then it looks about.
    boundHops: { value: 3, min: 1, max: 6, step: 1 },
    boundFar: { value: 1.1, min: 0.2, max: 3, step: 0.05 },
    boundTime: { value: 0.44, min: 0.15, max: 1, step: 0.01 },
    boundAir: { value: 0.74, min: 0.3, max: 1, step: 0.01 },
    boundHeight: { value: 1.0, min: 0, max: 2, step: 0.01 },
    boundSquash: { value: 0.26, min: 0, max: 0.4, step: 0.005 },
    boundLean: { value: 0.3, min: 0, max: 0.6, step: 0.01 },
    // It shakes its wool out, once (only with wool on it): the whole sheep rocks by shakeSway,
    // quickly and dying away over shakeTime s, the head by shakeHead a little behind.
    shakeTime: { value: 0.55, min: 0.2, max: 1.5, step: 0.01 },
    shakeSway: { value: 0.17, min: 0, max: 0.5, step: 0.005 },
    shakeHead: { value: 0.45, min: 0, max: 1, step: 0.01 },
    // It lies down and sleeps (rare: napEvery), and does not get up until it is picked up: on
    // the ground (napDrop of its leg room gone), flatter by napSquash, breathing by napBreath; a
    // small z over its head every zedGap s (zedTime s each; zedFill / zedEdge).
    napDrop: { value: 0.8, min: 0, max: 1, step: 0.01 },
    napSquash: { value: 0.2, min: 0, max: 0.4, step: 0.005 },
    napBreath: { value: 0.04, min: 0, max: 0.15, step: 0.005 },
    // Asleep, its head lies on the ground before it, muzzle down by napChin rad and turned
    // napTurn rad to one side (to the side we see it from more often than not: awayToUs).
    napChin: { value: 0.55, min: -0.3, max: 1.2, step: 0.01 },
    napTurn: { value: 0.25, min: 0, max: 1.2, step: 0.01 },
    zedGap: { value: 2.4, min: 0.5, max: 10, step: 0.1 },
    zedTime: { value: 1.6, min: 0.3, max: 4, step: 0.05 },
    zedFill: { value: '#ffeea0' },
    zedEdge: { value: '#7650bc' },
  },
  // --- Picking up a sheep with the pointer, putting it down, merging two, shaking the wool off
  // (src/sheep/grab.ts, anim.ts). Distances in metres, times in seconds, screen speeds in CSS
  // pixels. "Pop" = our bounce: a wobble angle * sin(40.8 t) * decay^2 and a scale
  // 1 + amount * sin(50.8 t) * decay^3, decay = 1 - t / time. All start values, set by playing.
  grab: {
    // A press this many CSS px outside a sheep's body on screen (wool and head; not its legs'
    // ground, not its shadow) still picks it: small sheep stay easy to catch, the grass beside
    // a sheep stays the grass's.
    pickSlack: { value: 8, min: 0, max: 40, step: 1 },
    // Held: the feet hang this high off the ground. The top of the wool follows the pointer on a
    // spring (rad/s; damping ratio below 1 = it overshoots a little), so it trails the hand.
    lift: { value: 1.5, min: 0.2, max: 3, step: 0.05 },
    follow: { value: 20, min: 2, max: 60, step: 0.5 },
    followDamping: { value: 0.75, min: 0.1, max: 1, step: 0.01 },
    // Across the ground the held sheep follows the hand on a stiffer spring than `follow`:
    // `handFollow` rad/s, damping ratio `handFollowDamping` (well below 1: it runs past where the
    // hand stopped and springs back, soft rather than stiff). Its height snaps up to the hand as it
    // is picked up on `liftFollow` / `liftDamping`, with a little bounce. Start values, set by
    // playing (a dragged card was the model: 42.5 / 0.59 for it, the version before this one).
    // `snappy` off = the old softer `follow` / `followDamping` above for both, no speed cap
    // (?variant=hand=old). 42.5 / 0.59 / 35 is the dragged card's own follow (third version: 36 / 0.42, no cap).
    snappy: { value: true },
    handFollow: { value: 42.5, min: 2, max: 80, step: 0.5 },
    handFollowDamping: { value: 0.59, min: 0.1, max: 1, step: 0.01 },
    // ... and never faster than `handMaxSpeed` card widths a second on screen (tiltCardWidth): the
    // dragged card's cap (35, in the Balatro-style hand and the card game alike), so a quick sweep
    // leaves it behind the pointer and it catches up.
    handMaxSpeed: { value: 35, min: 1, max: 200, step: 1 },
    liftFollow: { value: 26, min: 2, max: 80, step: 0.5 },
    liftDamping: { value: 0.45, min: 0.1, max: 1, step: 0.01 },
    // The body hangs from the hand like a pendulum: tilted by the hand's acceleration
    // (`swingGain` radians per m/s^2, at most `swingMax`), swinging back at `swing` rad/s with
    // damping ratio `swingDamping`.
    swingGain: { value: 0.012, min: 0, max: 0.1, step: 0.001 },
    swingMax: { value: 0.55, min: 0, max: 1.5, step: 0.01 },
    swing: { value: 7, min: 1, max: 30, step: 0.5 },
    swingDamping: { value: 0.32, min: 0.02, max: 1, step: 0.01 },
    // ... but only once let go. In the hand it turns the way a dragged card does (`tiltFollow` 3):
    // speed across the screen in card widths a second times `tiltGain` is how far it looks
    // turned on screen, at most `tiltMax` radians on screen; up and down the screen does not turn
    // it. The card (and the Balatro-style hand it copies): 0.0375 and 60 degrees, chased at 70 a
    // second. 0.03 here: the sheep follows the hand on a softer spring than the card (it runs past
    // more), so 0.0375 turned it a quarter more than the card on the same hand path; at 0.03 the
    // same path turns both alike on screen (measured: 6 / 22 / 60 degrees for the card, 6 / 24 / 63
    // for the sheep, for a gentle slide, a shake, a hard fling). While the turn it should show grows (the hand speeding up or turning) it follows on
    // `tiltOut` rad/s, `tiltOutDamping` (24 and 0.85; the card turns at once, but shaken fast the
    // sheep righted itself too quickly for the player at 40 and 0.7); while it shrinks (the hand
    // slowing, stopping) on the slower, bouncier `tiltBack` / `tiltBackDamping` (6 and 0.35; the
    // fourth version 10 and 0.4), so it rights itself late and swings a little past.
    // Start values, set by playing.
    // 2: the second version (lean in its own axes, gain 0.09, up to 1.05 rad, out 30 / 0.5;
    // ?variant=feel=v2); 1: the first (straight to it at `tiltRate`; ?variant=feel=prev);
    // 0: the pendulum above in the hand too (?variant=tilt=old).
    tiltFollow: { value: 3, min: 0, max: 3, step: 1 },
    // ... and one card width is this share of the screen's width (the card is 100 of 1280), so the
    // same hand speed turns the sheep on screen as much as it turns the card.
    tiltCardWidth: { value: 0.078125, min: 0.01, max: 0.3, step: 0.001 },
    tiltGain: { value: 0.03, min: 0, max: 0.3, step: 0.0025 },
    tiltRate: { value: 70, min: 2, max: 200, step: 1 },
    tiltMax: { value: 1.047, min: 0, max: 1.5, step: 0.01 },
    tiltOut: { value: 24, min: 2, max: 120, step: 0.5 },
    tiltOutDamping: { value: 0.85, min: 0.05, max: 1, step: 0.01 },
    tiltBack: { value: 6, min: 1, max: 40, step: 0.5 },
    tiltBackDamping: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    // A turn over to the other side counts as the hand turning back (the quick spring) only past
    // `tiltFlip` radians; less is the body running past as the hand stops (the slow spring), so a
    // fling does not snap back upright the moment the hand stops. Start value.
    tiltFlip: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // Picked up: stretched by `pickStretch` for a moment; the legs hang down (`dangle`, share of
    // the way to fully hanging) and kick `kicks` times, `kick` radians, `kickRate` a second.
    pickStretch: { value: 0.16, min: 0, max: 0.5, step: 0.01 },
    // ... and gives a little bounce: the pop's scale only (no wobble of the body), `pickPop` times
    // popScale (0.43 x 0.14 = 0.06, the size of a pressed card's), over `pickPopTime` s. Start values.
    pickPop: { value: 0.43, min: 0, max: 2, step: 0.01 },
    pickPopTime: { value: 0.25, min: 0.05, max: 1, step: 0.01 },
    dangle: { value: 1, min: 0, max: 1, step: 0.01 },
    kick: { value: 0.55, min: 0, max: 1.5, step: 0.01 },
    kickRate: { value: 4.5, min: 0.5, max: 12, step: 0.1 },
    kicks: { value: 2, min: 0, max: 6, step: 1 },
    // Held, it is drawn `holdScale` times its size: nearer the eye, so it reads as lifted.
    holdScale: { value: 1.12, min: 1, max: 1.5, step: 0.01 },
    // `holdBounce` on: instead it grows to `holdSize` on a bouncy spring (`holdSpring` rad/s,
    // `holdDamping`) as it is picked up, stays that big in the hand, and springs back down as it is
    // let go, the way a picked-up card grows (the card: 1.10, held that big while dragged, in the
    // card game and the Balatro-style hand alike; the fourth version had 1.22). Off: holdScale
    // above, following the legs.
    // Held, it stretches as the hand yanks it along and squashes as the hand stops: speeding up by
    // one of its widths a second kicks the squash spring by `holdStretch`, never past
    // `holdStretchMax` (share of its height). Start values, set by playing.
    // `holdBounce` 2 (the default now): it is not bigger in the hand. Picked up, it gives one small
    // bounce (our bounce, the scale only): up to `holdSize` at its biggest, a little under its own
    // size and back to exactly its own size within pickPopTime, and it is its own size from then
    // on: in the hand, let go, thrown, braking, tumbling. 1: it stays holdSize in the hand
    // (?variant=hold=big).
    holdBounce: { value: 2, min: 0, max: 2, step: 1 },
    holdSize: { value: 1.1, min: 1, max: 1.6, step: 0.01 },
    holdSpring: { value: 20, min: 2, max: 60, step: 0.5 },
    holdDamping: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    holdStretch: { value: 0.5, min: 0, max: 2, step: 0.01 },
    holdStretchMax: { value: 0.22, min: 0, max: 0.5, step: 0.01 },
    // While held the head is raised by this much (radians, negative = up): from the camera above, a
    // lowered head hides under the wool and the sheep reads as a headless lump.
    headDown: { value: -0.12, min: -1, max: 1.2, step: 0.01 },
    // `headLag` on: in the hand its head, its ears and its legs hang on the body as small weights
    // (src/sheep/hold-head.ts). Yanked along, stopped or tipped over, each is left behind a little,
    // swings past its place once and comes to rest: the body first, then the head, then the ears
    // and the legs. How far each is left behind (its lag) is counted in the sheep's own widths.
    // The head: back on `headSpring` rad/s, `headDamping` (0.5: past its place once, by a sixth,
    // then still); a width of lag to the side turns it `headTurn` radians, a width up or down nods
    // it `headNod`, a width along the neck pulls it in or lets it out by `headTuck` widths (at
    // most `headTuckMax`) and tips it back or forward by `headBow` radians (yanked nose first its
    // chin comes up, stopped short it nods); never turned or nodded more than `headMax`. A lag under `headCalm`
    // widths shows as nothing: a small move of the hand does not wag it. Only what the hand does
    // across the screen counts (lifted, a sheep comes straight at the eye: that shows as growing,
    // not as a move); picked up, the head dips once by `headPick` radians instead. Coming down out
    // of the hand, each goes on with `headLand` of the speed it had. The ears: `earSpring`, `earDamping`
    // (softer and bouncier), a width of lag lifts or lowers them by `earLag` (at most `earMax`).
    // The legs: `legSpring`, `legDamping`, the feet swing `legLag` widths for a width of lag (at
    // most `legMax` widths). Off (?variant=head=old): head, ears and legs go with the body as one
    // piece, and a sheep shaken with no wool left shakes its head (`protest` below).
    // Start values, set by looking at it frame by frame.
    headLag: { value: 1, min: 0, max: 1, step: 1 },
    headSpring: { value: 20, min: 2, max: 60, step: 0.5 },
    headDamping: { value: 0.5, min: 0.05, max: 1, step: 0.01 },
    headTurn: { value: 0.45, min: 0, max: 3, step: 0.01 },
    headNod: { value: 0.45, min: 0, max: 3, step: 0.01 },
    headBow: { value: 0.3, min: 0, max: 3, step: 0.01 },
    headTuck: { value: 0.25, min: 0, max: 1, step: 0.01 },
    headTuckMax: { value: 0.08, min: 0, max: 0.3, step: 0.005 },
    headMax: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    headCalm: { value: 0.1, min: 0, max: 1, step: 0.005 },
    headLand: { value: 0.5, min: 0, max: 1, step: 0.01 },
    headPick: { value: 0.16, min: 0, max: 1, step: 0.01 },
    // Hanging tipped nose down, the head is drawn in along the neck by `headHug` widths for a
    // quarter turn of tip (seen from above, a gap opens between head and wool otherwise).
    // 0.6: at 0.3 a line of grass still showed between them, at 0.9 the head begins to sink into the wool.
    headHug: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    earLag: { value: 1.2, min: 0, max: 6, step: 0.05 },
    earSpring: { value: 16, min: 2, max: 60, step: 0.5 },
    earDamping: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    earMax: { value: 0.8, min: 0, max: 2, step: 0.01 },
    legLag: { value: 0.3, min: 0, max: 3, step: 0.01 },
    legSpring: { value: 13, min: 2, max: 60, step: 0.5 },
    legDamping: { value: 0.4, min: 0.05, max: 1, step: 0.01 },
    legMax: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // Thrown and tumbling over the ground it curls up, the more the faster it turns over (fully
    // at `rollSpin` rad/s): chin in by `rollCurl` radians, head pulled into the wool, ears flung
    // out by `rollEars`. On its feet again the head comes back out past its place once and the
    // ears flap, on the springs above. Start values.
    rollCurl: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    rollEars: { value: 0.7, min: 0, max: 2, step: 0.01 },
    rollSpin: { value: 6, min: 0.5, max: 40, step: 0.5 },
    // `flingSkid` on (?variant=fling=skid, the default): let go fast along its own length (the way
    // it is flung within `skidCone` degrees of its nose or of its tail) it does not turn head over
    // heels. It turns to fly straight, dives (nose down by `skidDive` radians as it comes down),
    // lands on its face and brakes with it: nose down by `skidBrake`, rear and hind legs up in the
    // air, chin on the ground `skidChin` of its widths in front of its middle, head level on the
    // ground (`skidHead` radians more nose down than level), ears thrown up by `skidEars`, sliding
    // on and slowing by `skidFriction` m/s^2. Stopped, the rear stays up `skidHold` s, then drops
    // into a bow (nose down by `skidBow` for `skidBowTime` s), and it pushes itself up; the tip
    // follows on `skidSpring` rad/s, `skidDamping`. Tail first it is the same with the rear
    // leading and the face dragging behind. Flung across its length it tumbles as before. Off
    // (?variant=fling=roll): it tumbles whichever way it is flung. Start values.
    flingSkid: { value: 1, min: 0, max: 1, step: 1 },
    skidCone: { value: 45, min: 0, max: 90, step: 1 },
    skidDive: { value: 0.4, min: 0, max: 1.2, step: 0.01 },
    skidBrake: { value: 0.7, min: 0, max: 1.3, step: 0.01 },
    skidFriction: { value: 19, min: 1, max: 80, step: 0.5 },
    skidHold: { value: 0.3, min: 0, max: 1.5, step: 0.01 },
    skidBow: { value: 0.1, min: 0, max: 1, step: 0.01 },
    skidBowTime: { value: 0, min: 0, max: 1.5, step: 0.01 },
    skidSpring: { value: 15, min: 2, max: 60, step: 0.5 },
    skidDamping: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    skidChin: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    skidHead: { value: 0.1, min: -1, max: 1, step: 0.01 },
    skidEars: { value: 0.6, min: -1, max: 2, step: 0.01 },
    // ... and the head is drawn in against the wool by `skidTuck` of its widths (tipped that far, a gap shows between them otherwise).
    skidTuck: { value: 0.14, min: 0, max: 0.6, step: 0.01 },
    // The second version (the default; the first: ?variant=fling=skid1). `skidFollow` on: the rear
    // is up as much as it is still fast: full above `skidFollowFrom` of the speed it landed with,
    // coming down as it slows, about down as it stops (no waiting with the rear in the air), and it
    // does not brake to a dead stop: the slowing falls off with its speed to `skidTail` of
    // skidFriction, so it slides out the last of the way. `skidSit` above 0: flung tail first it
    // does not drag its face behind it, it brakes sitting: down on its rump, nose up by `skidSit`
    // radians, hind legs out in front along the ground, front legs in the air, looking ahead with
    // wide eyes, its rump `skidRump` of its widths behind its middle; slowing, its front comes
    // down onto its feet. Start values.
    skidFollow: { value: 1, min: 0, max: 1, step: 1 },
    skidFollowFrom: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    skidTail: { value: 0, min: 0, max: 1, step: 0.01 },
    skidSit: { value: 0.55, min: 0, max: 1.2, step: 0.01 },
    skidRump: { value: 0.45, min: 0, max: 1.5, step: 0.01 },
    // `tapPat` on: a click on a sheep (tapMove and sheepMotion.tapPress, as below) is a pat on the
    // head: it is not picked up at all. While the button is down the open hand presses it: head
    // down by `patHead` radians, body squashed by `patSquash` of its height, ears down by
    // `patEars`, eyes shut, on `patSpring` rad/s; let go, it comes back up on the same spring with
    // damping `patBack` (past its place once), pleased. It is picked up only once the pointer has
    // moved more than tapMove px or the button has been down tapPress s. Off (?variant=tap=toss):
    // as before, picked up the moment it is pressed, and a click throws it up. Start values.
    tapPat: { value: 1, min: 0, max: 1, step: 1 },
    patHead: { value: 0.32, min: 0, max: 1.2, step: 0.01 },
    patSquash: { value: 0.12, min: 0, max: 0.4, step: 0.005 },
    patEars: { value: 0.5, min: 0, max: 2, step: 0.01 },
    patSpring: { value: 30, min: 4, max: 80, step: 0.5 },
    patBack: { value: 0.5, min: 0.05, max: 1, step: 0.01 },
    // Put down: falls with `gravity`, lands squashed by `dropSquash` and springs back.
    gravity: { value: 38, min: 5, max: 120, step: 1 },
    dropSquash: { value: 0.24, min: 0, max: 0.5, step: 0.01 },
    // Let go on open ground while the hand is moving: it carries on that way a little before it
    // lands (easing out from its speed over the fall), `flingCarry` of its speed above `flingFrom`
    // m/s, never more than `flingMost` of its widths; set down slowly it lands where it is. The
    // landing spot then goes through the same rules as any other (things, fences, other sheep).
    // Start values, set by playing ("carry it on a little", not a throw).
    flingFrom: { value: 2, min: 0, max: 20, step: 0.1 },
    flingCarry: { value: 1, min: 0, max: 3, step: 0.05 },
    flingMost: { value: 0.6, min: 0, max: 4, step: 0.05 },
    // Let go fast (more than `rollFrom` card widths a second on screen): once down it rolls on that
    // way like a ball, `rollPer` of its widths for each card width a second more, at most `rollMost`
    // widths; `rollTurns` turns a width rolled (at least one, ending upright), `rollTurnTime` s a
    // turn, slowing down, with small hops (`rollHop` of its width); then it stands with a little
    // shake (`rollWobble` of the merge pop). It rolls only as far as the landing rules allow (it
    // stops short of things, fences and other sheep). Start values, set by playing.
    rollFrom: { value: 8, min: 0, max: 60, step: 0.5 },
    rollPer: { value: 0.05, min: 0, max: 0.5, step: 0.005 },
    rollMost: { value: 1.2, min: 0, max: 4, step: 0.05 },
    rollTurns: { value: 1, min: 0.2, max: 4, step: 0.1 },
    rollTurnTime: { value: 0.45, min: 0.1, max: 2, step: 0.01 },
    rollHop: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    // (0 now: on its feet again after a throw it does not shake itself; the squash of its landing and
    // the way it comes upright are its ending. 0.7: the little shake, as it was, ?variant=stand=shake.)
    rollWobble: { value: 0, min: 0, max: 2, step: 0.05 },
    // `throwOn` 1 (the fifth version; 0 = the fourth's fall and separate roll, ?variant=feel=v4):
    // let go faster than `throwFrom` card widths a second on screen and it is thrown, in one go
    // (src/sheep/throw.ts): it flies on at `throwCarry` of its speed (at most `throwMost` of its
    // widths a second), `throwUp` of that upwards, turning over as it flies (`throwAirSpin` of
    // the ground's turning); lands, bounces (`throwBounce` of the speed it hits with, while that is
    // more than `throwBounceMin` m/s), tumbles on like a ball `throwRadius` m across (smaller = more
    // turns), slowing by `throwFriction` m/s^2; below `throwSettle` m/s it settles onto its feet
    // (`throwSettleSpring` rad/s) and stands with the little shake above. Something in the way: it
    // knocks back off it with `throwKnock` of its speed. Start values, set by playing.
    throwOn: { value: 1, min: 0, max: 1, step: 1 },
    throwFrom: { value: 6, min: 0, max: 60, step: 0.5 },
    throwCarry: { value: 0.21, min: 0, max: 1, step: 0.01 },
    throwMost: { value: 9, min: 0, max: 30, step: 0.5 },
    throwUp: { value: 0, min: 0, max: 1.5, step: 0.01 },
    throwAirSpin: { value: 0.6, min: 0, max: 2, step: 0.05 },
    throwBounce: { value: 0.15, min: 0, max: 0.9, step: 0.01 },
    throwBounceMin: { value: 2.5, min: 0, max: 20, step: 0.1 },
    throwRadius: { value: 0.55, min: 0.1, max: 3, step: 0.01 },
    throwFriction: { value: 18, min: 1, max: 120, step: 0.5 },
    throwSettle: { value: 1.2, min: 0.1, max: 10, step: 0.1 },
    throwSettleSpring: { value: 14, min: 2, max: 60, step: 0.5 },
    throwKnock: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // The weight of a thrown sheep (the third version; the second: ?variant=fling=skid2). It falls
    // with `throwGravity` (26: as the wool falls and as the sheep itself comes down from a hop;
    // grab.gravity, 38, is for one put down), the air slows it a little as it flies (`throwDrag` a
    // second), and coming down the ground takes speed off it at once: `throwHitGrip` of how fast it
    // came down (times 1 + its bounce), a jolt and a squash, not a landing at the speed it flew.
    // On its face or its rump it is slowed as dry ground slows what is dragged over it: by
    // `skidGrip` x throwGravity all the way (0.45: 11.7 m/s^2), down to nothing and then held (no
    // long glide out: skidTail 0), coming up off the ground once as it lands (`skidBounce` of how
    // fast it came down) and catching on the ground every `skidBumpEvery` of its widths: a jolt,
    // `skidBumpLoss` of its speed gone, its rear kicked up (`skidBumpKick` rad/s at the speed it
    // landed with). Tumbling it is not a wheel: going up over its side it slows (`throwHeave` of
    // the speed a sliding body would give up for that height), coming down flat it speeds up,
    // thumps and loses `throwHitLoss` of its speed, so its speed goes down in steps and one time
    // it does not get over and rocks back; between thumps only `throwRoll` m/s^2 slows it; and
    // righting itself it rolls with the rocking. Start values, from the numbers above.
    // (The fourth version: it has weight, and you see it fall. It was a cloud at 26 with a little way
    // up and the air slowing it: 0.38 s in the air. Now it drops out of the hand, no way up
    // (throwUp 0), no air (throwDrag 0): for a moment it hangs (`throwHangShare` of throwGravity as
    // it is let go, all of it from `throwHang` s on), then it comes down ever faster, 70 m/s^2 at
    // the end: about a quarter second from the hand's height, hitting the ground at about 14 m/s.
    // It lands pressed by `throwHitSquash` of its height and hardly comes up again (skidBounce
    // 0.08, throwBounce 0.15). It is let go faster (throwCarry 0.21, at most throwMost 9 widths a
    // second) so that it goes about as far as before, and the ground holds it a little less hard
    // for its weight (skidGrip 0.35). Not a stone: set by how it looks. ?variant=fling=skid3: the third.)
    throwGravity: { value: 70, min: 5, max: 160, step: 1 },
    throwHang: { value: 0.14, min: 0, max: 0.6, step: 0.01 },
    throwHangShare: { value: 0.15, min: 0, max: 1, step: 0.01 },
    throwHitSquash: { value: 0.2, min: 0, max: 0.6, step: 0.01 },
    throwDrag: { value: 0, min: 0, max: 3, step: 0.05 },
    throwHitGrip: { value: 0.25, min: 0, max: 1.5, step: 0.01 },
    // (The fifth version of the two brakes; the fourth: ?variant=fling=skid4. It lands pressed by
    // `skidHitSquash` (0.22; the tumble keeps throwHitSquash), slides longer (skidGrip 0.2: 14
    // m/s^2, steady to the end), and with `skidStay` on it stays as it landed for as long as it
    // slides: on its face with its rear up, or sitting. The end in the air dips only a little with
    // its speed (to `skidFollowKeep` of the tip) and is let down only as it stops (below
    // skidFollowFrom, 0.2, of the speed it landed with), so that still, it lies flat on its belly,
    // or sits (`skidSitStay` of skidSit). It stays so skidHold s (0.3) and then gets up slowly:
    // the tip on `skidRiseSpring` rad/s with no bounce, head and legs at `skidRiseRate` a second.)
    skidGrip: { value: 0.2, min: 0, max: 1.5, step: 0.01 },
    skidHitSquash: { value: 0.14, min: 0, max: 0.6, step: 0.01 },
    // (The sixth version; the fifth: ?variant=fling=skid5. `throwPressCap` on: what presses a thrown
    // sheep does not pile up. It was pressed as it landed, again as it came down from its little
    // bounce and again by every catch of its slide, a few frames apart: 0.37 of its height for the
    // brakes and 0.71 for the tumble, where 0.22 and 0.36 were set. Now each only tops it up to its
    // own depth: skidHitSquash 0.14, throwHitSquash 0.2, and the small ones (a catch of the slide,
    // an end coming down, a thump of the tumble) `throwJolt` of what they were. Sitting, it does
    // not wait or get up slowly as on its face: still after `skidSitHold` s (0: at once) its front
    // comes down on `skidSitRise` rad/s, by its own weight.)
    throwPressCap: { value: 1, min: 0, max: 1, step: 1 },
    throwJolt: { value: 0.6, min: 0, max: 2, step: 0.05 },
    skidSitHold: { value: 0, min: 0, max: 1.5, step: 0.01 },
    skidSitRise: { value: 13, min: 1, max: 40, step: 0.5 },
    // (The seventh version; the sixth: ?variant=fling=skid6. Sitting, its front does not wait for
    // the stop: once it is as near to stopping as its front takes to fall (plus `skidSitLead` s),
    // the front is let go and falls by its own weight, `skidSitDrop` rad/s^2 times the cosine of
    // the tip (about 1.5 g over its length, a body tipping over its rump), and comes down on its
    // front feet as it stops, pressed a little; its hind legs come in under it as it falls.)
    skidSitDrop: { value: 42, min: 0, max: 150, step: 1 },
    skidSitLead: { value: 0, min: -0.3, max: 0.5, step: 0.01 },
    skidStay: { value: 1, min: 0, max: 1, step: 1 },
    skidFollowKeep: { value: 0.8, min: 0, max: 1, step: 0.01 },
    skidSitStay: { value: 0.8, min: 0, max: 1, step: 0.01 },
    skidRiseSpring: { value: 7, min: 1, max: 40, step: 0.5 },
    skidRiseRate: { value: 5, min: 0.5, max: 30, step: 0.5 },
    skidBounce: { value: 0.08, min: 0, max: 0.9, step: 0.01 },
    skidBumpEvery: { value: 0.2, min: 0, max: 2, step: 0.01 },
    skidBumpLoss: { value: 0.06, min: 0, max: 0.5, step: 0.01 },
    skidBumpKick: { value: 2.5, min: 0, max: 12, step: 0.1 },
    throwHeave: { value: 0.5, min: 0, max: 1, step: 0.01 },
    throwHitLoss: { value: 0.25, min: 0, max: 0.9, step: 0.01 },
    throwRoll: { value: 8, min: 0, max: 60, step: 0.5 },
    // `throwClear` on: it does not come down on another sheep. Where it would land is looked at as
    // it is let go; taken, it flies that much slower (as high) and comes down at the last spot on
    // its way with room. A sheep it then slides or tumbles into hops a little aside, once. Off: it
    // may come down on one and is pushed off it afterwards, as it was.
    throwClear: { value: 1, min: 0, max: 1, step: 1 },
    // `throwGrip` on: it does not slip as it tumbles. It turns over as fast as a body its own size
    // rolls at the speed it goes (throwRadius is not read): quicker where it lies flat, slower
    // over its side, its middle riding up over the side; in the air it turns as the hand flung it
    // (throwAirSpin of that), and the ground takes hold of it as it lands. `throwGetUp` above 0:
    // slowed down it comes to rest as it lies (on its side, on its back), lies `throwLie` s, kicks
    // once and rolls itself onto its feet over `throwGetUp` s with a hop of `throwHop` of its
    // width; 0: it twists straight onto its feet on throwSettleSpring. Both off and flingSkid off:
    // the fifth version's throw (?variant=roll=v5). Start values.
    throwGrip: { value: 1, min: 0, max: 1, step: 1 },
    throwGetUp: { value: 0.34, min: 0, max: 1.5, step: 0.01 },
    throwLie: { value: 0.2, min: 0, max: 1.5, step: 0.01 },
    throwHop: { value: 0.16, min: 0, max: 1, step: 0.01 },
    // `throwRight` above 0 (the default; it goes before throwGetUp): slowed below `throwRightFrom`
    // m/s it rights itself the way a round-bottomed toy does: from however it lies its feet are
    // pulled back under it (rad/s; strongest on its side), from the turning it still has, so it
    // rolls on over or rocks back, past upright a little and back (`throwRightDamping`), its legs
    // coming out as it comes round. No waiting and no jump in how fast it turns. Start values.
    throwRight: { value: 10, min: 0, max: 30, step: 0.5 },
    throwRightDamping: { value: 0.5, min: 0.05, max: 1.5, step: 0.01 },
    throwRightFrom: { value: 2.4, min: 0.1, max: 10, step: 0.1 },
    // A click (let go within sheepMotion.tapPress s, the pointer never more than `tapMove` CSS px
    // from where it pressed): the sheep comes down where it stood, not under the hand. Moved
    // farther, or held longer, it lands under where it hangs as before.
    tapMove: { value: 6, min: 0, max: 40, step: 1 },
    // Esc / right button: flies back to where it was picked up over `returnTime`, `returnArc` high.
    returnTime: { value: 0.28, min: 0.05, max: 1, step: 0.01 },
    returnArc: { value: 0.6, min: 0, max: 3, step: 0.05 },
    // Shadow under a held sheep, so it is clear where it will land: a soft dark ellipse as wide
    // as `shadowSize` of the wool, `shadowDark` strong on the ground, fainter and smaller higher up
    // (at `shadowFade` metres up it is half as strong).
    shadowSize: { value: 0.8, min: 0.1, max: 1.5, step: 0.01 },
    shadowDark: { value: 0.7, min: 0, max: 1, step: 0.01 },
    shadowFade: { value: 4, min: 0.2, max: 10, step: 0.1 },
    shadowColor: { value: '#4a3f6b' },
    // The shadow is drawn this many metres nearer the camera along the line of sight: the same
    // spot on screen, but in front of the grass tufts (they hid most of it), behind the sheep in the air.
    shadowPull: { value: 0.6, min: 0, max: 2, step: 0.05 },
    // While a sheep is held over open ground, a ring of paper dashes marks where it would land:
    // `spotSize` of the wool's width across, dashes `spotWidth` m wide in `spotColor`, `spotDashes`
    // of them round with `spotGap` of each step left open, `spotDark` strong; each dash throws a
    // soft shade in shadowColor (`spotShade` strong, `spotShadeOff` m towards the camera, blurred
    // over `spotShadeSoft` m). Over another sheep it would merge with, the white merge ring shows
    // instead; over one it would not merge with, the dashes show where it lands, beside that one.
    spotSize: { value: 0.75, min: 0, max: 2, step: 0.01 },
    spotWidth: { value: 0.09, min: 0.01, max: 0.5, step: 0.01 },
    spotDark: { value: 0.95, min: 0, max: 1, step: 0.01 },
    spotColor: { value: '#f8ecd2' },
    spotDashes: { value: 11, min: 3, max: 40, step: 1 },
    spotGap: { value: 0.42, min: 0, max: 0.9, step: 0.01 },
    spotShade: { value: 0.45, min: 0, max: 1, step: 0.01 },
    spotShadeOff: { value: 0.05, min: 0, max: 0.4, step: 0.005 },
    spotShadeSoft: { value: 0.05, min: 0.005, max: 0.4, step: 0.005 },
    // Merge: the held sheep's landing spot within `mergeReach` times the other's body radius
    // (plus half its own) of another sheep = put it on that one. That sheep then lifts its head,
    // swells by `hoverSwell` and gets a ring round it (`ring` colour, `ringWidth` metres).
    mergeReach: { value: 1.15, min: 0.3, max: 3, step: 0.05 },
    // A sheep in the hand merges only with a sheep the player carried it onto: from where the hand
    // was farthest from that sheep since the pick up, the hand's own moves have brought the two at
    // least `mergeCarry` metres nearer, and more than the other one's walking did. The hand is the
    // pointer at the height the sheep hangs at (its shadow carried over) or at a standing sheep's
    // middle (the cursor pointed at that sheep's body), whichever came nearer. A swing of a shake
    // is not a carry: where the hand was only counts once `mergeCalm` seconds have gone by with no
    // shake. One that walked in under the hand, or that it was already over, gets no ring, and
    // letting go puts the held one down beside it.
    mergeCarry: { value: 0.3, min: 0, max: 3, step: 0.05 },
    mergeCalm: { value: 0.3, min: 0, max: 1.5, step: 0.05 },
    // The ring comes on (and letting go merges) only with the hand at rest: the pointer has gone no
    // more than `mergeStill` CSS px over the last `mergeSettle` seconds. A hand swinging a sheep or
    // sweeping it across another passes over that one for a frame or two and lights nothing. Once
    // on, the ring stays through small moves.
    mergeSettle: { value: 0.06, min: 0, max: 0.5, step: 0.01 },
    mergeStill: { value: 6, min: 0, max: 60, step: 1 },
    // After wool came off it in the hand, the hand has to stay on that same sheep this many
    // seconds more (from the last shake) before the ring comes on. Until then there is no ring and
    // letting go puts it down beside that sheep, where the landing spot is drawn.
    mergeAfterShake: { value: 0.25, min: 0, max: 2, step: 0.05 },
    hoverSwell: { value: 0.08, min: 0, max: 0.3, step: 0.005 },
    hoverHead: { value: 0.45, min: 0, max: 1.2, step: 0.01 },
    ring: { value: '#fff8e8' },
    ringWidth: { value: 0.16, min: 0.02, max: 0.6, step: 0.01 },
    ringPad: { value: 0.35, min: 0, max: 2, step: 0.01 },
    // Let go on it: the top sheep sinks into it over `squeeze` seconds, both squash by
    // `squeezeSquash`; then they are one, which pops (wobble `popTurn`, scale `popScale`, over
    // `popTime`) while it grows to its new size on a bouncy spring (`grow` rad/s, `growDamping`),
    // and `burst` wool puffs fly out (`burstSpeed` m/s, gone in `burstLife` s).
    squeeze: { value: 0.18, min: 0.02, max: 0.6, step: 0.01 },
    // ... sinking until its feet are `sink` of the way up the other's height. Carried over a
    // sheep, it is held at least `overGap` metres above that one's back.
    sink: { value: 0.3, min: 0, max: 1, step: 0.01 },
    overGap: { value: 0.25, min: 0, max: 2, step: 0.01 },
    squeezeSquash: { value: 0.3, min: 0, max: 0.6, step: 0.01 },
    popTurn: { value: 0.16, min: 0, max: 0.6, step: 0.01 },
    popScale: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
    popTime: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    grow: { value: 11, min: 2, max: 40, step: 0.5 },
    growDamping: { value: 0.32, min: 0.05, max: 1, step: 0.01 },
    burst: { value: 16, min: 0, max: 48, step: 1 },
    burstSpeed: { value: 3.2, min: 0, max: 12, step: 0.1 },
    burstSize: { value: 0.32, min: 0.05, max: 1, step: 0.01 },
    burstLife: { value: 0.65, min: 0.1, max: 2, step: 0.01 },
    // Shake = shear: a swing of the hand counts when it goes at least `shakeTravel` px one way,
    // at a peak speed of at least `shakeSpeed` px/s, and turns back; at most one every
    // `shakeGap` s. Each one takes wool off and pops the sheep a little (`shakePop` of popScale).
    shakeSpeed: { value: 420, min: 50, max: 3000, step: 10 },
    shakeTravel: { value: 24, min: 2, max: 200, step: 1 },
    shakeGap: { value: 0.09, min: 0, max: 0.6, step: 0.01 },
    shakePop: { value: 0.6, min: 0, max: 2, step: 0.05 },
    // Shaken with no wool left: it protests, a quick head shake of `protest` radians over
    // `protestTime` s and one kick of the legs. Short on purpose: a shorn sheep is not upset for long.
    protest: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    protestTime: { value: 0.3, min: 0.05, max: 1.5, step: 0.01 },
  },
  // --- Better grass, more wool: ways to make it show (src/sheep/sim.ts, anim.ts, treat.ts), to
  // try side by side; ?variant=reward=stay|seek|rich|both sets `mode`. 'off' is the game as it
  // is: none of the numbers below are read. 'stay': a sheep whose wool is not full and that
  // stands on better grass (grade above stayAbove) grazes there first and keeps its steps on
  // that grass. 'seek': a sheep that is not full, setting off on a walk, may head for better
  // grass that is near. 'rich': the better the grass the wool grew from, the more wool fits on
  // the sheep. 'both' = stay and rich. In every mode but off a bite of grass above grade 1 shows
  // a small treat at the mouth. All start values, set by measuring (see the economy run).
  reward: {
    mode: option('off', ['off', 'stay', 'seek', 'rich', 'both']),
    // stay: grass above this grade is "better". Put down on it, the sheep stands `stayPause` s
    // and then grazes. Choosing what to do next there, Graze weighs stayGraze times as much and
    // Idle / Walk / Jump stayWalk times as much as usual. Its steps keep to grass at least as
    // good, turning by up to stayTurns x sheep.grazeLookTurn (or right round) to find it; a big
    // turn it makes on the spot at stayPivot rad/s (faster than sheep.pivotRate: it wants that grass).
    stayAbove: { value: 1, min: 0, max: 3, step: 1 },
    stayPause: { value: 0.5, min: 0, max: 5, step: 0.05 },
    stayGraze: { value: 6, min: 1, max: 30, step: 0.5 },
    stayWalk: { value: 0.2, min: 0, max: 1, step: 0.01 },
    stayTurns: { value: 3, min: 1, max: 4, step: 1 },
    stayPivot: { value: 1.2, min: 0.05, max: 3, step: 0.05 },
    // seek: a walk of a sheep that is not full heads for better grass (a higher grade, at least
    // seekFull full) with chance seekChance, if some lies seekMin .. seekRadius m away: seekTries
    // spots are looked at, and the better and the fuller, the likelier one is picked. It walks
    // there pulled by seekWeight (its wander still sways it), grazes on arrival (within seekArrive m)
    // and makes that spot its home.
    seekChance: { value: 0.7, min: 0, max: 1, step: 0.01 },
    seekMin: { value: 1.5, min: 0, max: 10, step: 0.1 },
    seekRadius: { value: 7, min: 1, max: 30, step: 0.5 },
    seekTries: { value: 16, min: 1, max: 64, step: 1 },
    seekFull: { value: 0.5, min: 0, max: 1, step: 0.01 },
    seekWeight: { value: 2, min: 0, max: 10, step: 0.1 },
    seekArrive: { value: 0.6, min: 0.1, max: 3, step: 0.05 },
    // rich: the most wool a sheep carries is (fleece.perMass + richPuffs x (g - 1)) x mass,
    // g = the mean grade of the grass the wool on it grew from (each puff counts the grade it grew
    // on): grade 1 6 puffs, 2 8, 3 10, 4 12. One shake takes that many times more too (rounded),
    // so a rich sheep is shaken bare in about as many shakes. Past a full fleece the wool is
    // drawn bigger by (wool / fleece.perMass)^richSwell.
    richPuffs: { value: 2, min: 0, max: 12, step: 0.5 },
    richSwell: { value: 0.4, min: 0, max: 1.5, step: 0.01 },
    // The treat: on a tug (sheepLook.tug*: the bite you can see) of grass above grade 1,
    // `treatBits` little bits in that grade's colour pop out of the mouth, rise treatRise m (times
    // the sheep's size) and fade over treatLife s, each treatSize m across, with our pop.
    treatBits: { value: 4, min: 1, max: 10, step: 1 },
    treatSize: { value: 0.2, min: 0.02, max: 0.5, step: 0.005 },
    treatRise: { value: 1.15, min: 0, max: 3, step: 0.05 },
    treatLife: { value: 0.75, min: 0.1, max: 3, step: 0.05 },
    treatSpread: { value: 0.25, min: 0, max: 1, step: 0.01 },
    treat2: { value: '#6cc24a' },
    treat3: { value: '#f2a0bd' },
    treat4: { value: '#f4cf3c' },
  },
  light: {
    // Light strengths, set by eye. The ground in the sun always shows its own colours exactly; these change how bright
    // everything standing on it is.
    sun: { value: 3.927, min: 0, max: 8, step: 0.01 },
    ambient: { value: 0.848, min: 0, max: 4, step: 0.01 },
    hemi: { value: 0.628, min: 0, max: 4, step: 0.01 },
    // The way shadows fall, degrees: 0 = to the right on screen, 90 = towards the camera.
    // And the height of the sun above the horizon. Set by eye from the way the tree shadows fall
    // at 1188 x 716. (Until the trees existed these were 15 and 40.)
    azimuth: { value: -24, min: -180, max: 180, step: 1 },
    elevation: { value: 48, min: 5, max: 90, step: 1 },
  },
  shadow: {
    // What the ground colour is multiplied by in shadow, in linear light: a cool blue, so shade on
    // grass reads as shade and not as dirt. Set by eye (first #a5acd6).
    color: { value: '#a8aedf' },
    strength: { value: 1, min: 0, max: 1, step: 0.01 },
    // On bare soil a shadow (of a tree, a thing, a sheep, a cloud) is soilColor laid over the
    // soil soilGlaze thick instead: a pale mauve brown, not the darker grey the multiply above
    // gives on the orange soil.
    soilColor: { value: '#6b5670' },
    soilGlaze: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // --- The shadow on the ground is a painted layer (src/world/shade.ts), blurred in metres.
    // Width of the soft edge: how far a straight shadow edge takes to go from full to nothing.
    // soft is the width across the sun's direction (the sides of a shadow); along it (the far
    // end) the edge is stretch times as wide.
    // Tuned by screenshot at 1188 x 716 (seed 3), measured 10 % to 90 % of the step along a line:
    // the far end is already wider than the sides (the shape of the crowns), so soft 0.85 for the
    // sides (about 8 px) and the far end blurred 0.75 as much (about 15 px).
    // (Before: soft 0.55, no stretch.)
    soft: { value: 0.85, min: 0, max: 2, step: 0.01 },
    stretch: { value: 0.75, min: 0.25, max: 4, step: 0.05 },
    // Low things keep a crisp shadow next to where they stand, so that a trunk or a leg is not
    // washed out by the wide blur: whatever ends below contactHeight (metres above the ground;
    // it counts half up to twice that, then not at all) is also drawn with the edge width
    // contactSoft (metres), at strength contact (0 = off). Placeholders, tuned by screenshot.
    contact: { value: 1, min: 0, max: 1, step: 0.01 },
    contactHeight: { value: 0.3, min: 0, max: 2, step: 0.01 },
    contactSoft: { value: 0.2, min: 0, max: 0.8, step: 0.01 },
    // Shadows of high things (clouds): whatever blocks the sun higher than highFrom metres up
    // is drawn on its own, with edge width highSoft (metres, as soft) and strength highStrength.
    // Trees reach 3.33 m, sheep 2 m, the cloud's underside 4.02 m (bounding boxes, seed 3), so
    // highFrom sits between them and trees and sheep are not touched.
    // First set by screenshot (seed 3) with the darkest part as dark as any shadow; later made
    // wider, softer and much fainter (a pale mauve at about a quarter): at full
    // strength it read as a small dark smudge on the soil, not as the shade of a passing cloud.
    // (the slider goes up to 60: a level of tall things puts it over all of them, src/level3/scene/setup.ts)
    highFrom: { value: 3.5, min: 0.5, max: 60, step: 0.05 },
    highSoft: { value: 2.5, min: 0, max: 6, step: 0.05 },
    highStrength: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // The layer of shadows on the ground covers the map and as far as the rounds of ground under
    // what stands outside it reach (src/world/feet.ts: the second level's barn and trees). Off:
    // the map only; the ground past it reads the layer's edge, drawn out in long streaks (the
    // second level's look before, ?variant=l2shade=old). Only a page with such rounds changes.
    coverFeet: { value: true },
    // --- three's shadow map. The ground layer above is drawn from it; bias is used by both.
    // Checked by screenshot on three 0.187: no acne, no gap under the test shapes.
    bias: { value: -0.0005, min: -0.01, max: 0.01, step: 0.0001 },
    normalBias: { value: 0.06, min: 0, max: 0.5, step: 0.005 },
    // Soft edge of the shadows that fall on things (a sheep under a tree), in shadow map texels;
    // the ground does not use it. three's PCF takes 5 samples, so above about 4 the edge turns
    // into visible stipple.
    radius: { value: 4, min: 0, max: 16, step: 0.25 },
    // Shadow map side in pixels. 1024 over our map is about 4.5 cm per texel, which is also the
    // finest detail the ground layer can show (its own texels are 5 cm).
    mapSize: option('1024', ['512', '1024', '2048', '4096']),
  },
  // --- The shading shared by trees, sheep and clouds (src/props/toon.ts): three flat colours
  // picked by the angle to the sun. The colours themselves belong to each kind of thing.
  toon: {
    // Half-lambert: ramp position = (normal . sun) * wrapScale + wrapBias, kept within 0 .. 1.
    // Tuned by screenshot for a sun 48 degrees up: with a smaller offset next to nothing of a
    // crown leaves the sunny colour.
    wrapScale: { value: 0.62, min: 0, max: 1.5, step: 0.01 },
    wrapBias: { value: 0.4, min: -0.5, max: 1, step: 0.01 },
    // Where the ramp changes from shade to middle and from middle to sunny, and how soft both
    // changes are. Soft enough that a crown runs smoothly from one colour to the next.
    cut1: { value: 0.17, min: 0, max: 1, step: 0.01 },
    cut2: { value: 0.58, min: 0, max: 1, step: 0.01 },
    soft: { value: 0.2, min: 0.005, max: 0.5, step: 0.005 },
    // In a cast shadow the ramp position is multiplied by this, so shade changes colour and
    // never goes black.
    shadowLight: { value: 0.34, min: 0, max: 1, step: 0.01 },
    // A cast shadow fades in over this much of (normal . sun) past the terminator, so no seam
    // shows where the surface turns away from the sun. Tuned by screenshot.
    shadowFade: { value: 0.15, min: 0.01, max: 1, step: 0.01 },
  },
  // --- Trees (src/props/trees.ts): a crown made of bumpy balls on a short dark trunk. Where
  // each tree stands and how big it is, is the table TREES in that file; these are the things
  // all trees share.
  tree: {
    // How many of the trees in TREES stand on the map (0 = none).
    count: { value: 5, min: 0, max: 5, step: 1 },
    // Size of every tree, times this.
    scale: { value: 1, min: 0.3, max: 3, step: 0.01 },
    // Height of the middle of the crown above the ground, in crown radii: high enough that a
    // short trunk shows under the crown from our camera. Set on screen.
    lift: { value: 1.5, min: 0.8, max: 3, step: 0.01 },
    // Height of the crown over its width: a crown about as high as wide on screen. Tuned by
    // screenshot.
    squash: { value: 0.95, min: 0.4, max: 1.5, step: 0.01 },
    // How many balls make a crown, all told. Tuned by screenshot.
    clumps: { value: 20, min: 1, max: 60, step: 1 },
    // A crown is one ball in the middle, a few big ones that give it its outline, and many
    // small ones on top of those and in the valleys between them. Radii as a share of the crown
    // radius. All tuned by screenshot.
    core: { value: 0.74, min: 0, max: 1, step: 0.01 },
    bigClumps: { value: 5, min: 0, max: 12, step: 1 },
    bigSize: { value: 0.42, min: 0.1, max: 1, step: 0.01 },
    lobeMin: { value: 0.14, min: 0.03, max: 1, step: 0.01 },
    lobeMax: { value: 0.26, min: 0.03, max: 1, step: 0.01 },
    // How deep a small ball is sunk into the surface it sits on, in its own radii, and how
    // often a small ball is put right beside the one before it, so that they run into a ridge.
    // Tuned by screenshot.
    sink: { value: 0.2, min: -0.5, max: 1.5, step: 0.01 },
    chain: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // Every ball but the middle one is this much wider and lower than round.
    lobeWide: { value: 1.12, min: 0.5, max: 2, step: 0.01 },
    lobeHigh: { value: 0.86, min: 0.5, max: 2, step: 0.01 },
    // Strength of the bumps on each ball: 1 = the three terms of src/props/puff.ts at full
    // strength (0.20 / 0.14 / 0.09). At 1 a crown is a ragged lump; it should read smooth. Tuned by
    // screenshot.
    bump: { value: 0.5, min: 0, max: 2.5, step: 0.01 },
    // Subdivisions of each ball: 2 = 162 vertices, 3 = 642. The trees
    // are small on screen now: 2 shows no corners at 1188 x 716 and costs a quarter of 3.
    detail: { value: 2, min: 1, max: 4, step: 1 },
    // The valley where two balls meet is rounded off over this distance (share of the smaller
    // ball's diameter): the surface is lifted and the two balls' normals are blended, so the
    // balls melt into one skin. 0 = sharp valleys, a bag of balls. Tuned by screenshot.
    fillet: { value: 0.6, min: 0, max: 2, step: 0.01 },
    // ... and shaded darker: how far from the valley the darkening reaches (share of the
    // smaller ball's diameter) and how strong it is (in ramp units, the ramp runs 0 .. 1).
    // Tuned by screenshot.
    creaseWidth: { value: 0.45, min: 0.01, max: 2, step: 0.01 },
    crease: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // Two more kinds of shade that do not depend on the sun (darker towards the inside and the
    // underside of a crown), each a strength in ramp units and the stretch it fades out over.
    // `inside`: pockets nearer the middle than insideFrom .. insideTo crown radii.
    // `under`: below underFrom .. underTo, where -1 is the bottom of the crown and 1 its top.
    // All tuned by screenshot: the lower half of a crown and its valleys are the dark colour,
    // about a third of what shows.
    inside: { value: 0.15, min: 0, max: 1, step: 0.01 },
    insideFrom: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    insideTo: { value: 0.95, min: 0, max: 1.5, step: 0.01 },
    under: { value: 0.5, min: 0, max: 1, step: 0.01 },
    underFrom: { value: -0.5, min: -1.5, max: 1.5, step: 0.01 },
    underTo: { value: 0.5, min: -1.5, max: 1.5, step: 0.01 },
    // How much of the whole crown's normal is mixed into each ball's own. Much higher and the
    // single balls of a crown hardly show; here each one keeps its own sunny and shady side.
    // Tuned by screenshot.
    normalBlend: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // Crown colours: the grass's warm yellow green, a little deeper than the meadow so it stays
    // the brightest green: the sunny side cream yellow, the shade a mauve grey green (no cold dark
    // green: it pulled the eye to the corners). Set on screen.
    leafLight: { value: '#c6cf7a' },
    leafMid: { value: '#84a64c' },
    leafDark: { value: '#5d6a56' },
    // Do the crowns and trunks take cast shadows (from each other and from themselves)? Off:
    // a crown's own shadow on its bumps is blotchy at this shadow map size, and the shade of a
    // crown is drawn by the ramp already. The ground takes the trees' shadows either way.
    receive: { value: false },
    // Trunk: a warm brown with a darker shade side, to sit on the soil; its radius as a share
    // of the crown radius. Set on screen.
    trunk: { value: '#5a3a26' },
    trunkShade: { value: '#3e271c' },
    trunkRadius: { value: 0.085, min: 0.01, max: 0.3, step: 0.005 },
    // The foot of the trunk is this many times as wide as its top.
    trunkTaper: { value: 1.35, min: 1, max: 3, step: 0.05 },
    // The crowns sway with the grass's wind (grassCards.windWaves / windSpeed): metres at the
    // top of a crown, and the speed times the grass's.
    wind: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    windSpeed: { value: 0.8, min: 0, max: 3, step: 0.05 },
    // This material's own toon ramp (src/props/toon.ts): softness of the ramp's borders times
    // toon.soft, and a shift of the ramp position (+ = towards the sunny colour). 1 and 0 = the
    // shared ramp, as before these existed.
    rampSoft: { value: 1, min: 0.1, max: 6, step: 0.05 },
    rampShift: { value: 0, min: -1, max: 1, step: 0.01 },
  },
  // --- Clouds (src/props/clouds.ts): puffs like the tree crowns, over the far side of the map,
  // drifting. Where each cloud starts and how big it is, is the table CLOUDS in that file.
  cloud: {
    // Drift, metres a second, and its direction in degrees (0 = to the right on screen, 90 =
    // towards the camera, as light.azimuth). Set by eye: a slow, steady drift straight to the
    // right, about 4.4 pixels a second at 1188 x 716.
    speed: { value: 0.18, min: 0, max: 3, step: 0.01 },
    heading: { value: 0, min: -180, max: 180, step: 1 },
    // Where a cloud wraps is worked out from the view every tick (clouds.ts wrapRange): it
    // leaves when it and its shadow are wholly off screen on one side and comes back in from
    // just off screen on the other, whatever the window's shape, so it is never seen to vanish or
    // appear. wrapMargin = metres beyond that, so the wrap stays off screen through a frame of
    // drift and the soft edge of the shadow. Tuned by screenshot.
    wrapMargin: { value: 1, min: 0, max: 20, step: 0.5 },
    // Size of every cloud, times this: a little over 1, because the big balls fall short of the
    // rim. Tuned by screenshot: the cloud about 104 pixels wide at 1188 x 716.
    scale: { value: 1.14, min: 0.3, max: 3, step: 0.01 },
    // On top of that, how much wider (and deeper) and how much taller: 1 and 1 = the cloud as it
    // is made; wide and low it hangs over the far edge like a bank of smoke.
    wide: { value: 1, min: 0.5, max: 3, step: 0.01 },
    tall: { value: 1, min: 0.3, max: 2, step: 0.01 },
    // Over a bigger ground, seen from further off (the factory age): this many times the size,
    // and this many metres higher, so it hangs over the whole works and not among the machines.
    // Both come in with the camera drawing back; before that the cloud is as above.
    overScale: { value: 2.6, min: 1, max: 8, step: 0.05 },
    overLift: { value: 14, min: 0, max: 30, step: 0.25 },
    // Do the clouds throw a shadow on the ground?
    cast: { value: true },
    // The base puff: half height and half depth over half width. Tuned by screenshot.
    high: { value: 0.42, min: 0.1, max: 1.5, step: 0.01 },
    deep: { value: 0.6, min: 0.1, max: 1.5, step: 0.01 },
    // The base puff is laid out like a tree crown (see tree.*): a middle ball, a few big ones at
    // the rim and small ones on top. Tuned by screenshot.
    clumps: { value: 30, min: 1, max: 60, step: 1 },
    core: { value: 0.7, min: 0, max: 1, step: 0.01 },
    bigClumps: { value: 8, min: 0, max: 12, step: 1 },
    bigSize: { value: 0.3, min: 0.1, max: 1, step: 0.01 },
    lobeMin: { value: 0.1, min: 0.03, max: 1, step: 0.01 },
    lobeMax: { value: 0.18, min: 0.03, max: 1, step: 0.01 },
    sink: { value: 0.2, min: -0.5, max: 1.5, step: 0.01 },
    chain: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // Strength of the bumps on each ball (1 = as tree.bump 1). Tuned by screenshot.
    bump: { value: 0.4, min: 0, max: 2.5, step: 0.01 },
    // Subdivisions of each ball: 3 = 642 vertices.
    detail: { value: 3, min: 1, max: 4, step: 1 },
    // Rounding of the valleys between balls, and how far their darkening reaches: as tree.*,
    // tuned by screenshot.
    fillet: { value: 1.1, min: 0, max: 2, step: 0.01 },
    creaseWidth: { value: 0.8, min: 0.01, max: 2, step: 0.01 },
    // Heaps on top of the base, off to one side: how many, the first one's radius (share of the
    // base's half width; each further one is a quarter smaller), its balls, and where it sits
    // (out along x as a share of the half width, + = to the right, up as a share
    // of the half height). Tuned by screenshot.
    heaps: { value: 2, min: 0, max: 4, step: 1 },
    heapSize: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    heapClumps: { value: 16, min: 1, max: 40, step: 1 },
    heapShift: { value: 0.45, min: -1.5, max: 1.5, step: 0.01 },
    heapLift: { value: 0.6, min: -1, max: 2, step: 0.01 },
    // The row of small puffs under the front of the base: each is a lump of its own with
    // its bottom level with the others, so the underside is a run of round bulges with notches
    // between them (the base puff alone gave one continuous lilac rim, however it
    // was shaded). base: how
    // many; baseClumps: clumps in each; baseSize: radius of the middle ones (share of the base's
    // half width); baseHigh / baseDeep: their half height / depth over that radius; baseSpread:
    // how far out the row reaches (the end balls' centres are (baseSpread - baseSize) *
    // (1 - 1 / base) half widths from the middle); baseJitter: how far each moves forward / back
    // (share of the half width; a third of it up / down); baseDrop: where the bottoms are (share
    // of the base's half height, -1 = the base's bottom); baseForward: how far forward the row
    // is (share of the base's half depth). Tuned by screenshot: a few wide, flat, smooth balls
    // read as bulges; many small ones read as one lilac band again.
    base: { value: 4, min: 0, max: 12, step: 1 },
    baseClumps: { value: 3, min: 1, max: 30, step: 1 },
    baseSize: { value: 0.5, min: 0.05, max: 1, step: 0.01 },
    baseHigh: { value: 0.6, min: 0.2, max: 1.5, step: 0.01 },
    baseDeep: { value: 0.8, min: 0.2, max: 1.5, step: 0.01 },
    baseSpread: { value: 1.25, min: 0.2, max: 1.5, step: 0.01 },
    baseJitter: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    baseDrop: { value: -1, min: -2, max: 1, step: 0.01 },
    baseForward: { value: 0.5, min: -1.5, max: 1.5, step: 0.01 },
    // The flat underside: below `floor` (share of the base's half height, -1 = its bottom) the
    // cloud is squashed to `flat` of its height. Off (it was 0.7 before the row): squashing presses the
    // row's bulges back into one flat rim; the base's own round underside is behind the row.
    floor: { value: -0.5, min: -1.5, max: 1, step: 0.01 },
    flat: { value: 1, min: 0.05, max: 1, step: 0.01 },
    // Shading, as tree.*. normalBlend is tuned by screenshot together with `upright` (at 0.42 the
    // far top edge of the cloud, which faces away from the sun, turned lilac; it should stay
    // light). The rest tuned by screenshot. We look down on the clouds, so the shade has to come
    // from the underside and the side away from the sun.
    normalBlend: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // The whole cloud's normal tipped up by this (its y times this before normalising): 1 = the
    // normal of the cloud's bounding ellipsoid. Tuned by screenshot.
    upright: { value: 1.5, min: 0.2, max: 8, step: 0.05 },
    crease: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // The clouds' own toon ramp: softness times toon.soft, and a shift of the ramp position
    // (+ = towards the sunny colour). A cloud runs from light to lilac far more
    // softly than a crown, and the side that faces the camera is light (with our sun in front
    // and above it would sit on the mid|light border). Tuned by screenshot.
    rampSoft: { value: 2.5, min: 0.1, max: 6, step: 0.05 },
    rampShift: { value: 0.3, min: -1, max: 1, step: 0.01 },
    under: { value: 1, min: 0, max: 1, step: 0.01 },
    underFrom: { value: -1.2, min: -1.5, max: 1.5, step: 0.01 },
    underTo: { value: 0.2, min: -1.5, max: 1.5, step: 0.01 },
    // Colours, set by eye: the light a shade yellower than the paper (#efe9db), the mid and dark
    // lilac greys for the side away from the sun.
    light: { value: '#f2ead5' },
    mid: { value: '#cec4d1' },
    dark: { value: '#b3a9cb' },
  },
  // --- Wool puffs (src/wool/**): the puffs that pop off a sheep when it is shorn, drop onto the
  // grass and then go to the counter one after another. Metres and seconds. All start values,
  // set frame by frame on screen; the wool colours and shading are the sheep's own (sheepLook.*).
  wool: {
    // Size of one puff (radius), and how much single puffs differ either way.
    radius: { value: 0.45, min: 0.1, max: 1.5, step: 0.01 },
    sizeVary: { value: 0.18, min: 0, max: 0.6, step: 0.01 },
    // The lump itself, as the sheep's wool in small (see tree.* for what each number does).
    clumps: { value: 7, min: 1, max: 24, step: 1 },
    core: { value: 0.72, min: 0, max: 1, step: 0.01 },
    lobeMin: { value: 0.34, min: 0.05, max: 1, step: 0.01 },
    lobeMax: { value: 0.5, min: 0.05, max: 1, step: 0.01 },
    bump: { value: 0.7, min: 0, max: 2.5, step: 0.01 },
    detail: { value: 2, min: 1, max: 3, step: 1 },
    // Shading on top of the sheep's: the valleys between the bumps times `crease`, and the whole
    // puff `light` ramp units lighter, so a small lump reads as white wool and not as a grey stone.
    crease: { value: 0.55, min: 0, max: 2, step: 0.01 },
    light: { value: 0.08, min: -0.5, max: 0.5, step: 0.01 },
    // Popping out: speed along the ground and upwards, how far from the middle of the burst a
    // puff starts, and how long it takes to swell from `popFrom` of its size to full size.
    popSpeed: { value: 4.2, min: 0, max: 15, step: 0.1 },
    popUp: { value: 7.5, min: 0, max: 20, step: 0.1 },
    popSpread: { value: 0.35, min: 0, max: 2, step: 0.01 },
    popGrow: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    popFrom: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // Shaken off in the hand (src/wool/swing.ts, sim.ts): thrown the way the body was swinging.
    // `shakeFling` off = popping out as above (?variant=wool=old). It takes `shakeInherit` of the
    // body's fastest speed in that swing, at most `shakeMax` m/s, on a way at most `shakeSpread`
    // degrees either side of the swing; the pop above times `shakeScatter` on top, `shakeUp` m/s
    // upwards (times the same 0.65 .. 1.1 as popUp); it starts `shakeEdge` of the way out to the
    // edge of the wool on that side, at `shakeFrom` of its size. In the air it is drawn longer
    // along its way: `shakeStretch` per m/s, at most `shakeStretchMax` times (0 / 1 = not at all),
    // less and less within two puff radii of the grass, so it is round again when it lands.
    // All start values, to try by hand: 33 .. 44 m/s fast shakes x 0.15 = 5 .. 6.6 m/s, a slow
    // sway (9 m/s) 1.4 m/s.
    shakeFling: { value: true },
    shakeInherit: { value: 0.15, min: 0, max: 0.5, step: 0.005 },
    shakeMax: { value: 8, min: 0, max: 25, step: 0.1 },
    shakeSpread: { value: 20, min: 0, max: 180, step: 1 },
    shakeScatter: { value: 0.3, min: 0, max: 1.5, step: 0.01 },
    shakeUp: { value: 3, min: 0, max: 15, step: 0.1 },
    shakeEdge: { value: 1, min: 0, max: 1.5, step: 0.01 },
    shakeFrom: { value: 0.8, min: 0, max: 1, step: 0.01 },
    shakeStretch: { value: 0.04, min: 0, max: 0.2, step: 0.005 },
    shakeStretchMax: { value: 1.4, min: 1, max: 3, step: 0.01 },
    // A thrown puff may leave for the counter `shakeRest` s after it came off (in place of `rest`
    // below): it lands at about 0.45 .. 0.52 s, so 0.5 = it is pressed flat by the landing and off.
    shakeRest: { value: 0.5, min: 0, max: 3, step: 0.01 },
    // ... and once one has left, the next thrown one may go `shakeGap` s later (in place of the
    // gapFirst / gapRatio run below, made for a burst all at once): grab.shakeGap, the shortest
    // time between two shakes, so quick shakes never queue up behind each other.
    shakeGap: { value: 0.09, min: 0, max: 0.5, step: 0.005 },
    // Falling and bouncing: how much speed is kept upwards and along the ground on each bounce,
    // and how flat a landing presses a puff (per m/s of impact, and at most).
    gravity: { value: 26, min: 1, max: 80, step: 0.5 },
    bounce: { value: 0.42, min: 0, max: 0.95, step: 0.01 },
    grip: { value: 0.55, min: 0, max: 1, step: 0.01 },
    squash: { value: 0.045, min: 0, max: 0.2, step: 0.001 },
    squashMax: { value: 0.4, min: 0, max: 0.8, step: 0.01 },
    // The squash swings back like a spring: swings per second, and how fast it dies away.
    squashFreq: { value: 5.5, min: 0.5, max: 20, step: 0.1 },
    squashDecay: { value: 9, min: 0.5, max: 40, step: 0.5 },
    // A puff stays on the grass at least this long before it may leave.
    rest: { value: 0.7, min: 0, max: 3, step: 0.01 },
    // Leaving one after another: the first gap, each next gap times `gapRatio`, never under
    // `gapMin`; and every puff has left within `collectMax` seconds of being free to go, however
    // many there are (the gaps shrink to fit).
    gapFirst: { value: 0.24, min: 0.01, max: 1, step: 0.01 },
    gapRatio: { value: 0.82, min: 0.3, max: 1, step: 0.01 },
    gapMin: { value: 0.045, min: 0.005, max: 0.5, step: 0.005 },
    collectMax: { value: 2.5, min: 0.2, max: 10, step: 0.1 },
    // A run of puffs ends when none has left for this long; the next one starts slowly again.
    streakReset: { value: 0.6, min: 0.05, max: 3, step: 0.05 },
    // The way to the counter: a crouch, then a hop of `flyTime` seconds on an arc `flyArc` high
    // (share of the distance), slow at first and fast at the end (`flyEase`: 1 = even speed).
    crouch: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    crouchDepth: { value: 0.3, min: 0, max: 0.7, step: 0.01 },
    flyTime: { value: 0.56, min: 0.1, max: 2, step: 0.01 },
    flyArc: { value: 0.2, min: -0.5, max: 0.8, step: 0.01 },
    flyEase: { value: 1.6, min: 0.5, max: 4, step: 0.05 },
    // Turns on the way (it rolls through the air), and its size on arrival as a share of the
    // counter's wool icon.
    flySpin: { value: 1.6, min: 0, max: 6, step: 0.1 },
    arriveSize: { value: 0.55, min: 0.1, max: 1.5, step: 0.01 },
    // On the last stretch (from arriveFrom of the way) a puff takes on the colour of the paper
    // wool on the counter, up to arriveBlend of it when it lands, so it drops into the icon
    // rather than onto it.
    arriveColor: { value: '#f6e8d0' },
    arriveFrom: { value: 0.55, min: 0, max: 1, step: 0.01 },
    arriveBlend: { value: 0.85, min: 0, max: 1, step: 0.01 },
    // ...keeping this much of its own shading (0 = flat paper colour, 1 = all of it).
    arriveShade: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // More puffs than this at once are not drawn: the rest are counted straight away.
    max: { value: 240, min: 8, max: 600, step: 1 },
    // ?dev=wool pops this many in the middle of the picture on load; the W key (dev / test
    // pages) this many on a random sheep.
    devBurst: { value: 12, min: 1, max: 200, step: 1 },
    devKey: { value: 5, min: 1, max: 200, step: 1 },
  },
  // --- The wool counter (src/hud/**): a paper tag with a lump of wool and a hand-written number,
  // its string taped down in a corner of the sheet. The tag, the wool and the tape are cut-out
  // pictures (public/ui/). Sizes in CSS pixels at a 1188 x 716 window (it scales with the
  // window); times in seconds. All start values, set on screen.
  counter: {
    // The wool icon is at the end of the tag towards the middle of the picture (in a right-hand
    // corner: left of the number), so puffs reach it without crossing the number.
    corner: option('top-right', ['top-left', 'top-right', 'bottom-left', 'bottom-right']),
    // Free sheet between the window's side and the paper of the tag (its string reaches further
    // out), and from the window's top (or bottom) to the middle of the tag.
    x: { value: 62, min: 0, max: 400, step: 1 },
    y: { value: 64, min: 20, max: 400, step: 1 },
    // Whole counter, times this; and the least and most it scales with the window. The most is
    // out of the way (5 = a 5120 x 2880 window), so on a big full screen the counter, the cards
    // and the rest of the HUD keep the share of the picture they have at 1280 x 720; it used to
    // be 1.6, which stopped them growing past a window about 1146 px high (80% at 2560 x 1440).
    // The pictures hold up: digit cells are 192 px (44 at 1x), card art 256 px. The least is out
    // of the way too (0.1 = a window 72 px high): in a small window the HUD shrinks with the
    // picture as well; it used to be 0.8, which kept it from shrinking below a window about
    // 573 px high (1.6 times its share at 640 x 360).
    size: { value: 1, min: 0.4, max: 2.5, step: 0.01 },
    scaleMin: { value: 0.1, min: 0.05, max: 1, step: 0.01 },
    scaleMax: { value: 5, min: 1, max: 5, step: 0.01 },
    tilt: { value: -3.5, min: -20, max: 20, step: 0.1 },
    // The wool icon (how far across, how it is turned, a tint over the picture, and the shade
    // it throws on the tag: how strong, how soft) and the digits (height of a digit cell, share
    // of it one digit moves on, gap between icon and number).
    icon: { value: 44, min: 16, max: 120, step: 1 },
    iconTurn: { value: 8, min: -180, max: 180, step: 1 },
    iconTint: { value: '#ffffff' },
    iconShade: { value: 0.4, min: 0, max: 1, step: 0.01 },
    iconShadeSoft: { value: 2.2, min: 0, max: 5, step: 0.1 },
    digit: { value: 44, min: 12, max: 120, step: 1 },
    advance: { value: 0.6, min: 0.3, max: 1, step: 0.01 },
    gap: { value: 10, min: 0, max: 60, step: 1 },
    ink: { value: '#3a2a33' },
    // The 0 is drawn by hand as a loop as tall as the other digits (the font's own is a small
    // round o): its width as a share of its height, and how far its top leans right (degrees).
    // The 5 is drawn by hand too (the font's reads as an S): a flat bar, a straight stem and an
    // open bowl, fiveWide of its height across, leaning as the 0. The shop's price tags use the
    // same digits.
    zeroWide: { value: 0.66, min: 0.3, max: 1, step: 0.01 },
    fiveWide: { value: 0.6, min: 0.3, max: 1, step: 0.01 },
    zeroLean: { value: 6, min: -30, max: 30, step: 0.5 },
    // The tag: free paper beyond the icon and beyond the number (the eyelet is in the second),
    // the height of its paper, and a tint over the picture.
    padIcon: { value: 10, min: 0, max: 60, step: 1 },
    padNumber: { value: 34, min: 0, max: 80, step: 1 },
    height: { value: 62, min: 20, max: 160, step: 1 },
    paper: { value: '#ffffff' },
    // Its shadow on the sheet: offset in pixels, softness, strength and colour (mauve, as the
    // shade everywhere else: never grey).
    shadowX: { value: 3, min: -20, max: 20, step: 0.5 },
    shadowY: { value: 4, min: -20, max: 20, step: 0.5 },
    shadowSoft: { value: 7, min: 0.5, max: 30, step: 0.5 },
    shadow: { value: 0.4, min: 0, max: 1, step: 0.01 },
    shadowColor: { value: '#8f7d9c' },
    // A sheep carried over the counter or the shop strip throws its outline on them: shifted
    // this many pixels right and down (it is lifted well above the sheet), this strong, in
    // shadowColor. Only on that paper: on the map it has its own shadow.
    heldShadowX: { value: 7, min: -40, max: 40, step: 0.5 },
    heldShadowY: { value: 11, min: -40, max: 40, step: 0.5 },
    heldShadow: { value: 0.65, min: 0, max: 1, step: 0.01 },
    // The piece of tape over the string: there or not, how long, where its middle is (from the
    // eyelet towards the window's side, and up), how it is turned (degrees), how much shows
    // through it, and how strong its shade is. It is stuck on the sheet and does not move.
    tape: { value: true },
    tapeLength: { value: 40, min: 10, max: 120, step: 1 },
    tapeX: { value: 30, min: -40, max: 80, step: 0.5 },
    tapeY: { value: 1, min: -40, max: 40, step: 0.5 },
    tapeTurn: { value: -62, min: -180, max: 180, step: 1 },
    tapeOpacity: { value: 0.94, min: 0.3, max: 1, step: 0.01 },
    tapeShade: { value: 0.22, min: 0, max: 1, step: 0.01 },
    // How far in front of the camera's near plane the counter is drawn, metres.
    depth: { value: 2, min: 0.5, max: 8, step: 0.1 },
    // Each puff that arrives: the tag shakes around its eyelet (turn in radians and swell, dying
    // away over `popTime`), the number swells to `swell` and springs back over `swellBack`, and the icon is
    // pressed flat by `iconSquash`, swells to `iconSwell`, and springs back.
    popTime: { value: 0.4, min: 0.1, max: 1.5, step: 0.01 },
    popTurn: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    popSwell: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    swell: { value: 1.3, min: 1, max: 2, step: 0.01 },
    swellIn: { value: 0.06, min: 0.01, max: 0.3, step: 0.01 },
    swellBack: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    iconSquash: { value: 0.26, min: 0, max: 0.6, step: 0.01 },
    iconSwell: { value: 1.16, min: 1, max: 2, step: 0.01 },
    // And a few wisps of wool fly off the icon: how many, how fast (pixels a second), how long
    // they last and how big they are (radius).
    wisps: { value: 2, min: 0, max: 8, step: 1 },
    wispSpeed: { value: 260, min: 0, max: 600, step: 5 },
    wispLife: { value: 0.34, min: 0.05, max: 1.5, step: 0.01 },
    wispSize: { value: 6.5, min: 1, max: 20, step: 0.5 },
    // The digits roll like a meter: at least `rollRate` steps a second, faster the further the
    // shown number is behind (`rollCatch` per second of the gap).
    rollRate: { value: 7, min: 1, max: 60, step: 0.5 },
    rollCatch: { value: 10, min: 0, max: 60, step: 0.5 },
  },
  // --- The pointer (src/hud/pointer.ts): paper scissors over the ground, a paper hand over a
  // sheep. Where it points on its 32 x 32 picture, CSS pixels from the top left: the tip of the
  // shut scissors, and the tip of the open hand's middle finger (the shut hand uses the same).
  pointer: {
    scissorsX: { value: 6, min: 0, max: 31, step: 1 },
    scissorsY: { value: 5, min: 0, max: 31, step: 1 },
    handX: { value: 13, min: 0, max: 31, step: 1 },
    handY: { value: 2, min: 0, max: 31, step: 1 },
  },
  // --- The level music (src/audio/music.ts). All first values, nobody has set them yet.
  music: {
    // All of it, times this (and the menu's music volume). The files are each levelled to -21 LUFS.
    volume: { value: 1, min: 0, max: 2, step: 0.01 },
    // Within a level ('gap', ?variant=musicrot=gap): a piece plays to its own end, then this much
    // quiet, s. ('cross'): one piece over the next for this long, s.
    gap: { value: 1, min: 0, max: 6, step: 0.25 },
    cross: { value: 3, min: 0.5, max: 10, step: 0.5 },
    // The level left (its last card bought): what plays fades out over leaveFade s. The next level
    // ready to play: its first piece fades in over readyFade s. The first click on a page whose
    // level is ready already: over unlockFade s.
    leaveFade: { value: 3, min: 0.2, max: 8, step: 0.1 },
    // The first level's own: its page goes about 2 s after its last card is bought (measured on
    // ?dev=level1 with no sheep in the air; up to trans1.waitMost + trans1.glance with some), and
    // what has not faded by then is cut. So it is shorter.
    leaveFadeFirst: { value: 1.8, min: 0.2, max: 8, step: 0.1 },
    // The same with the way's short wait (?variant=trans1wait=short, the default): the page went
    // 0.36-0.47 s after the "?" was clicked (measured twice, headless, no sheep in the air), with
    // the music still at 93% at 1.8 s: cut. First value: done before the quickest of those.
    leaveFadeFirstShort: { value: 0.25, min: 0.05, max: 8, step: 0.05 },
    // The title's "continue" to the second or third level: its cloud covers the picture in
    // handover.coverTime s (0.7) and the level's page opens, so the title's music fades out over
    // as long as that. ("New game", or "continue" to the first level: it goes straight on.)
    continueFade: { value: 0.7, min: 0.1, max: 4, step: 0.05 },
    // The ending: the third level's music fades out over leaveFade s as the line stops, and the
    // ending's own piece begins endDelay s after that, from its start, not faded in (set by ear:
    // its 6th second is about the ending's 8th, the heads coming up). It plays once: if the player
    // is still on the numbers when it is over, the title's piece comes in there endThenGap s after
    // it has gone quiet (its own 0.3 s of silence at the end are about that), over endThenFade s
    // (first values). "Back to the title" pressed: whatever plays fades out over endLeave s, the
    // wind's time (first value); on the title the piece that was on goes on from where it is.
    endDelay: { value: 2, min: 0, max: 8, step: 0.1 },
    endThenGap: { value: 0.3, min: 0, max: 6, step: 0.05 },
    endThenFade: { value: 0, min: 0, max: 6, step: 0.1 },
    endLeave: { value: 1.5, min: 0.2, max: 6, step: 0.1 },
    // On the paper way (the default) the title's page opens about 0.9 s after the press, so the
    // fade is over by then (src/audio/end-leave.ts): endLeavePage s, never longer than the time to the
    // page change (first value, not heard by anyone yet). ?variant=endfade=old: endLeave, as before.
    endLeavePage: { value: 0.85, min: 0.1, max: 3, step: 0.05 },
    readyFade: { value: 1.5, min: 0, max: 6, step: 0.1 },
    unlockFade: { value: 2, min: 0, max: 6, step: 0.1 },
    // The second level to the third (?variant=music3=vac, first): the third level's first piece
    // comes in on the second level's page already, onwardAfter s after the super wool cart has
    // stopped and switched on (level2:outBeat 'on'), fading in over onwardFade s; the third level's
    // page goes on with it from where it is, fading back in over onwardResumeFade s (first values).
    onwardAfter: { value: 1, min: 0, max: 8, step: 0.1 },
    onwardFade: { value: 2, min: 0, max: 6, step: 0.1 },
    onwardResumeFade: { value: 0.3, min: 0, max: 3, step: 0.05 },
    // ... and just before the page changes it fades out over onwardOutFade s, so the change is not a
    // cut (the page changes trans2.goneWait + trans2.panOut s after the cart is gone, or
    // trans2.camEndTime s after its sneeze with ?variant=in3=cloud|cut); first value.
    onwardOutFade: { value: 0.4, min: 0.05, max: 2, step: 0.05 },
    // From one level's page to the next (?variant=musiclink=new, first): the next page goes on with
    // the piece from where it is, coming back in over linkFade s only, so it does not click (first
    // value, nobody has heard it).
    linkFade: { value: 0.05, min: 0, max: 1, step: 0.01 },
    // The level's last card pressed ("?" on the first, the belt on the second; ?variant=musicpress=on,
    // first): its music fades out and the next level's first piece fades in at once, both over
    // pressFade s, and the next page (in one page: the next frame) goes on with it. Before: the first
    // level's piece on to the page change and the second's in over readyFade (1.5 s) once the flock
    // was in; the second's out over leaveFade (3 s) and the third's in over onwardFade (2 s) once the
    // cart was on. First value, not heard.
    pressFade: { value: 0.6, min: 0.05, max: 4, step: 0.05 },
  },
  // --- Sound effects (src/audio/**).
  audio: {
    // Everything, times this. 80 % as in our earlier games.
    volume: { value: 0.8, min: 0, max: 1, step: 0.01 },
    // Per sound, on top of the file's own level. The bleats are longer and levelled as a whole,
    // so they come out louder than the short ones; the merge sound is quiet in the file.
    baa: { value: 0.5, min: 0, max: 2, step: 0.01 },
    merge: { value: 1.8, min: 0, max: 4, step: 0.01 },
    tick: { value: 0.8, min: 0, max: 2, step: 0.01 },
    // Bleats differ in pitch by up to this much either way (share of the pitch).
    baaPitch: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    // After the snip of a cut, the paper lifts this much later.
    liftDelay: { value: 0.09, min: 0, max: 0.5, step: 0.01 },
    // Counting: each tick of a run is this many semitones above the one before, up to `tickRise`
    // semitones in all; a run ends after `tickReset` seconds of quiet. The same sound does not
    // start twice within `minGap` seconds.
    tickStep: { value: 0.5, min: 0, max: 2, step: 0.05 },
    tickRise: { value: 12, min: 0, max: 24, step: 0.5 },
    tickReset: { value: 0.6, min: 0.05, max: 3, step: 0.05 },
    minGap: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    // Every other sound does not start twice within `sameGap` seconds. Of one kind (all the bleats
    // are one) at most `sameMost` sound together, each `thin` as loud as the one before it; of all
    // sounds at most `most`, past which only the big moments are heard. Set by what four sheep on
    // the stand or a flock at four cakes ask for.
    sameGap: { value: 0.06, min: 0, max: 0.5, step: 0.005 },
    sameMost: { value: 3, min: 1, max: 12, step: 1 },
    thin: { value: 0.72, min: 0.1, max: 1, step: 0.01 },
    most: { value: 12, min: 2, max: 40, step: 1 },
    // --- The first level. The same sound again: its pitch differs by up to this share.
    vary: { value: 0.04, min: 0, max: 0.3, step: 0.005 },
    // Semitones from one sheep on the stand to the next; from one heart to the next.
    seatStep: { value: 2, min: 0, max: 7, step: 0.5 },
    heartStep: { value: 2, min: 0, max: 7, step: 0.5 },
    // The pole turning: the loop's speed as it starts and as it ends.
    spinFrom: { value: 0.85, min: 0.25, max: 3, step: 0.01 },
    spinTo: { value: 1.2, min: 0.25, max: 3, step: 0.01 },
    // A ball of wool worth this much (puffs) goes off with the big puff, a smaller one with the
    // little one; each doubling above it is this many semitones lower. (A grown sheep in full wool
    // alone gets the big one.)
    puffBig: { value: 5, min: 1, max: 60, step: 1 },
    puffLower: { value: 1.5, min: 0, max: 6, step: 0.1 },
    // Seconds: from the ball going off to the bare sheep shaking themselves; from the last bite to
    // the empty plate; from a new cake to its candle; from growing at a cake to the confetti and
    // the horn; from the bang of the house to the parents coming down (their flight); from a lamb
    // coming down to its first bleat; from the stamp to the grass.
    shakeDelay: { value: 0.45, min: 0, max: 2, step: 0.01 },
    plateDelay: { value: 0.3, min: 0, max: 2, step: 0.01 },
    candleDelay: { value: 0.16, min: 0, max: 2, step: 0.01 },
    confettiDelay: { value: 0.06, min: 0, max: 2, step: 0.01 },
    hornDelay: { value: 0.32, min: 0, max: 2, step: 0.01 },
    parentsDelay: { value: 0.68, min: 0, max: 2, step: 0.01 },
    firstDelay: { value: 0.14, min: 0, max: 2, step: 0.01 },
    sweepDelay: { value: 0.12, min: 0, max: 2, step: 0.01 },
    // A sheep grown by itself: how loud and how high next to one grown at a cake.
    alone: { value: 0.5, min: 0, max: 1, step: 0.01 },
    alonePitch: { value: 1.2, min: 0.5, max: 2, step: 0.01 },
    // A half-grown sheep giggles this much higher than a grown one.
    teenPitch: { value: 1.15, min: 0.5, max: 2, step: 0.01 },
    // Of all the bites of grass the sheep take, this share is heard (first value, nobody has set it).
    chew: { value: 0.12, min: 0, max: 1, step: 0.01 },
  },
  // The level of each of the first level's sounds. Short ones are all at one peak in their files;
  // those of about a second are at one loudness and come out louder, so they are turned down here.
  sound: {
    'barber-hop': { value: 1.2, min: 0, max: 3, step: 0.05 },
    'barber-spin': { value: 0.4, min: 0, max: 3, step: 0.05 },
    'barber-wind': { value: 0.5, min: 0, max: 3, step: 0.05 },
    'candy-puff-big': { value: 1.5, min: 0, max: 3, step: 0.05 },
    'candy-puff-small': { value: 1.2, min: 0, max: 3, step: 0.05 },
    'sheep-shake': { value: 1, min: 0, max: 3, step: 0.05 },
    'cake-blow': { value: 0.75, min: 0, max: 3, step: 0.05 },
    'cake-bite1': { value: 0.9, min: 0, max: 3, step: 0.05 },
    'cake-bite2': { value: 0.9, min: 0, max: 3, step: 0.05 },
    'cake-bite3': { value: 1, min: 0, max: 3, step: 0.05 },
    'cake-plate': { value: 1, min: 0, max: 3, step: 0.05 },
    'grow-pop': { value: 1, min: 0, max: 3, step: 0.05 },
    'party-confetti': { value: 0.6, min: 0, max: 3, step: 0.05 },
    'party-horn': { value: 0.4, min: 0, max: 3, step: 0.05 },
    'cake-ding': { value: 0.8, min: 0, max: 3, step: 0.05 },
    'candle-lit': { value: 0.9, min: 0, max: 3, step: 0.05 },
    'house-in': { value: 1.1, min: 0, max: 3, step: 0.05 },
    'house-rock': { value: 1, min: 0, max: 3, step: 0.05 },
    'house-heart': { value: 0.9, min: 0, max: 3, step: 0.05 },
    'house-boing': { value: 1, min: 0, max: 3, step: 0.05 },
    'land-bounce': { value: 0.9, min: 0, max: 3, step: 0.05 },
    'baa-newborn': { value: 0.6, min: 0, max: 3, step: 0.05 },
    'heart-pop': { value: 0.5, min: 0, max: 3, step: 0.05 },
    'birth-pop': { value: 1.2, min: 0, max: 3, step: 0.05 },
    'giggle': { value: 0.5, min: 0, max: 3, step: 0.05 },
    'refuse': { value: 0.5, min: 0, max: 3, step: 0.05 },
    'drop-hint': { value: 1, min: 0, max: 3, step: 0.05 },
    'baa-lamb': { value: 0.5, min: 0, max: 3, step: 0.05 },
    'baa-mid': { value: 0.5, min: 0, max: 3, step: 0.05 },
    'baa-big': { value: 0.5, min: 0, max: 3, step: 0.05 },
    'card-pop': { value: 1.2, min: 0, max: 3, step: 0.05 },
    'buy-stamp': { value: 1, min: 0, max: 3, step: 0.05 },
    'grass-sweep': { value: 0.5, min: 0, max: 3, step: 0.05 },
  },
  // --- The sounds by their own keys (src/audio/catalog.ts): each part of the game's level, on top
  // of each key's own; and how fast a held loop (wind, a machine's hum) gets to a new level or
  // speed, seconds. First values, nobody has set them: 1, and a quarter of a second.
  sfx: {
    title: { value: 1, min: 0, max: 3, step: 0.05 },
    ui: { value: 1, min: 0, max: 3, step: 0.05 },
    level1: { value: 1, min: 0, max: 3, step: 0.05 },
    trans1: { value: 1, min: 0, max: 3, step: 0.05 },
    level2: { value: 1, min: 0, max: 3, step: 0.05 },
    trans2: { value: 1, min: 0, max: 3, step: 0.05 },
    level3: { value: 1, min: 0, max: 3, step: 0.05 },
    ending: { value: 1, min: 0, max: 3, step: 0.05 },
    ease: { value: 0.25, min: 0.01, max: 3, step: 0.01 },
    // The beds under whole pages, kept low under the music: the wind over the title, the farm of the
    // second level, the factory hall of the third, the flock of the ending; and how many seconds they
    // take to come up and to go. First values, nobody has listened yet.
    bedTitleWind: { value: 0.35, min: 0, max: 2, step: 0.01 },
    bedFarm: { value: 0.25, min: 0, max: 2, step: 0.01 },
    bedHall: { value: 0.3, min: 0, max: 2, step: 0.01 },
    bedFlock: { value: 0.5, min: 0, max: 2, step: 0.01 },
    bedIn: { value: 2, min: 0.05, max: 8, step: 0.05 },
    // A bleat that has only one file is not heard the same twice running: its pitch goes to one of
    // five steps across this share either way (never the step it had last), on top of its own small
    // differences. First value 0.1 (about 1.7 semitones each way): heard as another bleat, still the
    // same sheep; until it has takes of its own.
    oneTake: { value: 0.1, min: 0, max: 0.3, step: 0.005 },
    bedOut: { value: 1.5, min: 0.05, max: 8, step: 0.05 },
    // The ending, once its picture has played (the numbers come up): every sound of the page then
    // playing (the machines, the flock, whatever the third level left going) fades out over this
    // many seconds and stops; from then on only the tickets and the button are heard. The music
    // goes on. First value, nobody has listened yet.
    endQuiet: { value: 2.5, min: 0.1, max: 8, step: 0.05 },
    // The third level (src/audio/level3.ts): each step of the line's speed puts its machines this
    // share higher; a big block of wool this many semitones lower. First values, as the older
    // third level sounds had them; nobody has listened yet.
    l3SpeedPitch: { value: 0.04, min: 0, max: 0.3, step: 0.005 },
    l3BigLower: { value: 3, min: 0, max: 12, step: 0.5 },
  },
  // --- The mix (src/audio/mix.ts; only in the new one, ?variant=mix=new, the default): the whole
  // game (sounds and music) this many dB up or down; the music this many dB under where its files are made (-21 LUFS), and the limiters in front of the
  // sounds' output and the music's, dB, so that the two together stay under full scale. First
  // values from measuring, nobody has listened yet.
  mix: {
    // (busy play recorded at -23 to -25 LUFS with 0; it was -16 to -17 before. Nobody has listened
    // yet, so the middle of three is the default: 2.5 (about -20); -1 (about -24) is the quieter one
    // to try, 6 (about -17) close to how it was. First values, from measuring)
    all: { value: 2.5, min: -20, max: 6, step: 0.5 },
    // (likewise the middle of -11 / -8 / -5: the music the player picked stays well in hearing)
    music: { value: -8, min: -30, max: 6, step: 0.5 },
    sfxLimit: { value: -6, min: -24, max: 0, step: 0.5 },
    musicLimit: { value: -9, min: -24, max: 0, step: 0.5 },
  },
  // --- The little loudspeaker on the first level (src/ui/speaker.ts). Sizes in CSS pixels at
  // the 1188 x 716 window; from the window's right side and top to the middle of it.
  speaker: {
    x: { value: 40, min: 10, max: 400, step: 1 },
    y: { value: 122, min: 10, max: 600, step: 1 },
    size: { value: 34, min: 16, max: 100, step: 1 },
    tilt: { value: 4, min: -20, max: 20, step: 0.5 },
    ink: { value: '#3a2a33' },
    // The strip that comes out while it is dragged: how long, and how far the hand goes (px)
    // before a press counts as a drag; held still this long (seconds) it comes out too.
    strip: { value: 92, min: 30, max: 300, step: 1 },
    slop: { value: 5, min: 1, max: 30, step: 1 },
    hold: { value: 0.28, min: 0.05, max: 2, step: 0.01 },
  },
  // --- The last full-screen pass (src/render/post.ts): RenderPass -> grade -> OutputPass, in
  // linear light. The ground colours are picked to go on screen as they are, so the grade
  // strengths start tiny: with these defaults the picked colours move at most 2 levels and the
  // paper middle at most 1 (tests/render-grade.test.ts).
  // Grade strengths are multipliers on the amounts in src/render/grade.ts (1 = that amount, 0 = off).
  post: {
    // Off = draw straight to the canvas, the way it was before this pass (for comparing).
    enabled: { value: true },
    // Multisampling of the target the scene is drawn into (WebGL2): the renderer's antialias does
    // not reach it. Picked by screenshot: at 0 sheep, trees and legs get stair-stepped
    // edges; 4 matches the direct render with antialias pixel for pixel on those edges. 8 draws
    // the same as 4 on the reference machine (MAX_SAMPLES 4). The ragged-edge specks are
    // discard-drawn, so no setting changes them. Cost at 1188 x 716: about 0.8 ms a frame over 0.
    samples: option('4', ['0', '2', '4', '8']),
    // Shadows to violet: x (0.90, 0.95, 1.16) below luma 0.34, amount 0.85.
    // At 1 the deep river blue gains 7 levels of blue; 0.2 keeps it under 2.
    shadow: { value: 0.2, min: 0, max: 2, step: 0.01 },
    // Highlights to cream: x (1.055, 1.012, 0.925) from luma 0.44 to 0.98, amount 0.9.
    // At 1 the paper goes +4 red / -5 blue levels; 0.1 keeps it within 1 together with the curve.
    highlight: { value: 0.1, min: 0, max: 2, step: 0.01 },
    // Lift the blacks towards liftColor. At 1 the hedge gains 27 levels of blue.
    lift: { value: 0.05, min: 0, max: 2, step: 0.01 },
    // Linear (0.017, 0.021, 0.036).
    liftColor: { value: '#232835' },
    // S curve, mix 0.16 towards smoothstep. At 1 the greens lose about 5 levels.
    curve: { value: 0.25, min: 0, max: 3, step: 0.01 },
    // Midtone saturation +0.16. In linear light this is strong on our greens:
    // at 1 their blue drops 45 to 64 levels, so it is off by default.
    saturation: { value: 0, min: 0, max: 2, step: 0.01 },
    // Paper grain in screen space (CSS pixels), 1 = +/-3 % plus a 1 % fibre. Kept faint; tuned by
    // screenshot.
    grain: { value: 0.25, min: 0, max: 3, step: 0.01 },
    // Vignette towards a colour, not black, set by eye: at 1 the paper is #efe9db out to 0.5 of
    // the way to a corner, then darkens to #e3ddd1 at the corner along t^1.2.
    vignette: { value: 1, min: 0, max: 2, step: 0.01 },
    // The paper at the corner; the vignette multiplies by this / paper.color in linear light.
    vignetteColor: { value: '#e3ddd1' },
    // Where it starts and where it is full, as a fraction of the way to a corner.
    vignetteInner: { value: 0.5, min: 0, max: 1, step: 0.01 },
    vignetteOuter: { value: 1, min: 0.1, max: 1.5, step: 0.01 },
    vignettePower: { value: 1.2, min: 0.2, max: 4, step: 0.05 },
    // Ordered dither against banding, 1 = +/-0.5 of an 8-bit level. 0 = off.
    dither: { value: 1, min: 0, max: 2, step: 0.05 },
  },
  // --- The soil: the painted ground the grass lies on (src/world/glsl/look.ts, look 0).
  // All of it picked by screenshot: a warm brown that the green, the white sheep and the cream
  // paper each stand out from, gone over with a dry brush so it is never one flat tone.
  soil: {
    color: { value: '#b98d60' },
    // Slow patches, darker and lighter, patchSize metres across.
    dark: { value: '#a47851' },
    light: { value: '#cba678' },
    patchSize: { value: 3.5, min: 0.3, max: 12, step: 0.1 },
    patchStrength: { value: 0.6, min: 0, max: 1, step: 0.01 },
    // Short strokes of a dry brush. Three sets: the first lies at strokeAngle (degrees: 0 = to
    // the right, 90 = towards the camera), each next one strokeCross degrees further round, and
    // each covers patches of about strokeArea metres, so the strokes cross and never line up.
    strokeAngle: { value: 20, min: -90, max: 90, step: 1 },
    strokeCross: { value: 58, min: 0, max: 90, step: 1 },
    strokeArea: { value: 2.4, min: 0.3, max: 12, step: 0.1 },
    strokeLength: { value: 0.8, min: 0.1, max: 8, step: 0.05 },
    strokeGap: { value: 0.36, min: 0.05, max: 2, step: 0.01 },
    strokeWidth: { value: 0.32, min: 0.01, max: 1, step: 0.005 },
    strokeShortest: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    strokeTurn: { value: 14, min: 0, max: 30, step: 0.5 },
    strokeDensity: { value: 0.32, min: 0, max: 1, step: 0.01 },
    strokeLightShare: { value: 0.4, min: 0, max: 1, step: 0.01 },
    strokeSoft: { value: 1, min: 0, max: 1, step: 0.01 },
    // A stroke's colour where it lies on soil.color; elsewhere it shifts the ground by the same ratio.
    strokeLight: { value: '#c29868' },
    strokeDark: { value: '#ad8259' },
    strokeStrength: { value: 1, min: 0, max: 4, step: 0.05 },
    // Clods and crumbs, pale and dark: one to a share of the cells of this size (metres), three
    // times as many in some places as in others.
    pebble: { value: '#dcc49b' },
    pebbleCell: { value: 0.3, min: 0.1, max: 3, step: 0.01 },
    pebbleShare: { value: 0.16, min: 0, max: 1, step: 0.01 },
    pebbleStrength: { value: 0.75, min: 0, max: 1, step: 0.01 },
  },
  // --- The grass, by level (layers of grass on one spot; glsl/look.ts looks 1 to 4, more
  // layers look like level 4). Level 1 is a light yellow green; the others are picked by
  // screenshot so each level is told from the
  // next at a glance: 2 deeper and busier, 3 in flower, 4 golden with clover.
  grass: {
    level1: { value: '#a6c651' },
    level2: { value: '#74b043' },
    level3: { value: '#57a34c' },
    level4: { value: '#dcc64b' },
    // The way each level's long strokes lie, degrees (0 = to the right, 90 = towards the
    // camera): a sheet laid on another shows a different grain.
    angle1: { value: 45, min: -90, max: 90, step: 1 },
    angle2: { value: 12, min: -90, max: 90, step: 1 },
    angle3: { value: 72, min: -90, max: 90, step: 1 },
    angle4: { value: 30, min: -90, max: 90, step: 1 },
    // Long faint strokes, set by eye: 5 m long, 0.35 wide, 0.45 apart.
    strokeLength: { value: 5, min: 0.1, max: 8, step: 0.05 },
    strokeGap: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    strokeWidth: { value: 0.35, min: 0.01, max: 1, step: 0.005 },
    strokeShortest: { value: 0.39, min: 0.05, max: 1, step: 0.01 },
    strokeTurn: { value: 3, min: 0, max: 20, step: 0.5 },
    strokeDensity: { value: 1, min: 0, max: 1, step: 0.01 },
    strokeLightShare: { value: 0.5, min: 0, max: 1, step: 0.01 },
    strokeSoft: { value: 1, min: 0, max: 1, step: 0.01 },
    strokeBase: { value: '#82bb40' },
    strokeLight: { value: '#85bf42' },
    strokeDark: { value: '#7fb73d' },
    strokeStrength: { value: 1.6, min: 0, max: 4, step: 0.05 },
    // Short dark ticks and pale dabs (colours as they lie on strokeBase). ticks1 .. ticks4: the
    // share of cells that carry one at each level.
    tickCell: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    tickLength: { value: 0.22, min: 0.01, max: 1, step: 0.005 },
    tickWidth: { value: 0.05, min: 0.005, max: 0.3, step: 0.005 },
    tickTurn: { value: 6, min: 0, max: 45, step: 0.5 },
    tickShortest: { value: 0.6, min: 0.05, max: 1, step: 0.01 },
    tickColor: { value: '#74aa34' },
    tickStrength: { value: 1.3, min: 0, max: 4, step: 0.05 },
    dabShare: { value: 0.32, min: 0, max: 1, step: 0.01 },
    dabLength: { value: 0.16, min: 0.01, max: 0.5, step: 0.005 },
    dabWidth: { value: 0.07, min: 0.005, max: 0.5, step: 0.005 },
    dabColor: { value: '#92cb4d' },
    ticks1: { value: 0.3, min: 0, max: 1, step: 0.01 },
    ticks2: { value: 0.5, min: 0, max: 1, step: 0.01 },
    ticks3: { value: 0.35, min: 0, max: 1, step: 0.01 },
    ticks4: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // Flowers from level 3 up: dots in cells of flowerCell metres; flowers3 / flowers4 = the
    // share of cells in flower at that level.
    flowerCell: { value: 0.24, min: 0.05, max: 2, step: 0.01 },
    flowerSize: { value: 0.15, min: 0.01, max: 0.5, step: 0.005 },
    flowerSizeJitter: { value: 0.45, min: 0, max: 0.9, step: 0.01 },
    flowerOpacity: { value: 0.95, min: 0, max: 1, step: 0.01 },
    flowers3: { value: 0.22, min: 0, max: 1, step: 0.005 },
    flowers4: { value: 0.08, min: 0, max: 1, step: 0.005 },
    flowerYellow: { value: '#f2d552' },
    flowerPink: { value: '#eea4b4' },
    flowerWhite: { value: '#f6f2dc' },
    flowerWhiteShare: { value: 0.45, min: 0, max: 1, step: 0.01 },
    flowerPinkShare: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // Clover at level 4: three round leaves of cloverLeaf metres about a middle, one plant to a
    // share of the cells.
    cloverCell: { value: 0.5, min: 0.1, max: 3, step: 0.01 },
    cloverLeaf: { value: 0.085, min: 0.01, max: 0.5, step: 0.005 },
    cloverShare: { value: 0.6, min: 0, max: 1, step: 0.01 },
    cloverOpacity: { value: 0.9, min: 0, max: 1, step: 0.01 },
    cloverColor: { value: '#6fa63a' },
    cloverMark: { value: '#f4e9a0' },
    // Which grass is drawn on the ground (src/grass): 'cards' = the ground paints the grass and
    // sparse pictures of tufts stand on it (look=classic), 'tufts' = tufts of grass that grow,
    // 'blades' = the same painted ground with a fur of thin blades on it (grassBlades, the default),
    // 'paint' = the flat painted look above, 'shell' = a pile of shells. Read when the
    // scene is built (reload to change); ?variant=grass=paint sets it from the address bar.
    kind: option('blades', ['paint', 'tufts', 'shell', 'cards', 'blades']),
  },
  // --- The edges of the sheets of grass: where the layer count changes (glsl/turf.ts).
  // All picked by screenshot.
  sheet: {
    // 1 = sheets of paper lying on each other: every edge shows its pale cut, its side and a
    // shadow (the values below). 0 = everything painted on one flat surface: none of those, and
    // two looks run into each other over flatSoft metres either side of the border. ?variant=thick=off sets 0.
    thickness: { value: 0, min: 0, max: 1, step: 0.01 },
    flatSoft: { value: 0.07, min: 0, max: 0.2, step: 0.005 },
    // An edge wanders off the line that was cut: a slow swing and a fine one, metres and
    // swings per metre.
    wobble: { value: 0.07, min: 0, max: 0.5, step: 0.005 },
    wobbleFreq: { value: 1.3, min: 0.05, max: 10, step: 0.05 },
    wobbleFine: { value: 0.025, min: 0, max: 0.2, step: 0.001 },
    wobbleFineFreq: { value: 7, min: 0.5, max: 40, step: 0.5 },
    // ... and frays: noise on the cover itself, as a share of a layer (their sum stays under 1).
    fray: { value: 0.34, min: 0, max: 0.6, step: 0.01 },
    frayFreq: { value: 9, min: 0.5, max: 40, step: 0.5 },
    frayFine: { value: 0.18, min: 0, max: 0.4, step: 0.01 },
    frayFineFreq: { value: 28, min: 2, max: 80, step: 1 },
    // The pale core of the paper along every edge: width in metres.
    rimWidth: { value: 0.04, min: 0, max: 0.3, step: 0.005 },
    rim: { value: 0.75, min: 0, max: 1, step: 0.01 },
    rimColor: { value: '#f3ecd3' },
    // A thin dark line on the sheet below, right at the foot of the edge.
    footWidth: { value: 0.06, min: 0, max: 0.4, step: 0.005 },
    foot: { value: 0.22, min: 0, max: 1, step: 0.01 },
    // The side of a sheet that faces the camera: this many metres of it show on the ground.
    wall: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    wallStrength: { value: 1, min: 0, max: 1, step: 0.01 },
    wallColor: { value: '#e2d6b1' },
    // A sheet's shadow on what lies under it: reach in metres for one layer (two layers reach
    // twice as far), softness as a share of a layer, and what the colour under it is multiplied by.
    shadowReach: { value: 0.16, min: 0, max: 1, step: 0.005 },
    shadowSoft: { value: 0.35, min: 0.02, max: 0.5, step: 0.01 },
    shadowStrength: { value: 0.9, min: 0, max: 1, step: 0.01 },
    shadowColor: { value: '#a8aedf' },
  },
  // --- Where the grass lies when a game starts (src/world/meadow.ts): one loose patch that
  // reaches `spread` of the way across the map and whose outline swings by `wobble` of its radius.
  meadow: {
    spread: { value: 0.7, min: 0.2, max: 1, step: 0.01 },
    wobble: { value: 0.12, min: 0, max: 0.4, step: 0.01 },
    // Inside it a little patch of grade 2 to move about: where (share of the patch's radius from
    // its middle, x then z) and its radius (m, 0 = none).
    seedX: { value: -0.35, min: -0.8, max: 0.8, step: 0.01 },
    seedZ: { value: 0.3, min: -0.8, max: 0.8, step: 0.01 },
    seedRadius: { value: 1.3, min: 0, max: 4, step: 0.05 },
    // Two spots grazed short, so it shows that grass can be short: radius (m, 0 = none) and how full.
    shortRadius: { value: 1.1, min: 0, max: 4, step: 0.05 },
    shortFull: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // With green.on: the big patch instead reaches greenSpread of the way across, its outline is
    // a rounded box (greenSquare: 2 = an ellipse as above, higher = squarer) swinging by
    // greenWobble, and the small patch beside it is left out (greenSide off). The grade-2 patch
    // and the short spots stay where they are without it. greenSpread 0.88 at greenSquare 3.4
    // covers about 70 % of the map (tests/world-meadow.test.ts measures it); counting the ragged
    // band past the map's outline as paper too, about 62 %.
    greenSpread: { value: 0.88, min: 0.2, max: 1.1, step: 0.01 },
    greenSquare: { value: 3.4, min: 2, max: 8, step: 0.1 },
    greenWobble: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    greenSide: { value: false },
    // The first level's (sized): so much of the map's ground is grass at each grade, the same shape
    // a ring bigger every time; never on the last sizeRim metres inside the outline. Its edge
    // strays by sizeBays metres in bays and by sizeNooks in nooks; out on the soil stand tufts of their own, sizeTufts to a
    // metre of the edge, up to sizeTuftFar metres out and up to sizeTuftSize metres in radius.
    sized: { value: false },
    size1: { value: 0.6, min: 0.2, max: 0.95, step: 0.01 },
    size2: { value: 0.75, min: 0.2, max: 0.95, step: 0.01 },
    size3: { value: 0.9, min: 0.2, max: 0.95, step: 0.01 },
    sizeRim: { value: 0.55, min: 0, max: 2, step: 0.05 },
    sizeBays: { value: 1.1, min: 0, max: 4, step: 0.05 },
    sizeNooks: { value: 0.5, min: 0, max: 2, step: 0.05 },
    sizeTufts: { value: 0.8, min: 0, max: 4, step: 0.05 },
    sizeTuftFar: { value: 1.6, min: 0, max: 5, step: 0.05 },
    sizeTuftSize: { value: 0.5, min: 0.05, max: 2, step: 0.01 },
    // Bought, the ring grows out of the edge behind the sweep: metres a second, and how much sooner or later (s).
    growOutPace: { value: 1.1, min: 0.1, max: 10, step: 0.05 },
    growOutRagged: { value: 0.8, min: 0, max: 5, step: 0.05 },
    // What is seen of that ring: each spot comes up from nothing in growIn s from when the edge
    // gets to it (0: at once, in lots of cells, as it was). A first value, nobody has settled it.
    growIn: { value: 0.8, min: 0, max: 3, step: 0.05 },
    // ... and while the edge runs out it is a soft band: its half width, in the grass's edge value,
    // is growSoft more than at rest (0: cut clean all the way; 0.5: soft over the whole of what is
    // coming up); it is the cut paper edge again a moment after it stops. A first value.
    growSoft: { value: 0.35, min: 0, max: 0.5, step: 0.01 },
    // The first level's one grass card (balance=new) buys grade 3 and draws it as grade 2
    // (?variant=grasslook=3: as grade 3). How far its meadow then grows: 3 = grade 3's (size3,
    // as before: the numbers stay), 2 = grade 2's (size2). ?variant=grassring=2|3 overrides it.
    lookSize: { value: 3, min: 2, max: 3, step: 1 },
    // ... and what it looks like at its edge (src/grass/bank.ts): the ground rises to it over about
    // bankReach metres either way, the side away from the sun bankShade darker, the other bankLight
    // lighter; the turf is bankThick metres thick and darkens the soil under it by bankLip; along
    // its edge the grass stands in tufts of edgeTuftSize metres, on edgeTuftShare of the edge, as
    // thick and tall as edgeTufts (edge value) further in, and edgeTuftTall taller.
    bankReach: { value: 0.8, min: 0.05, max: 3, step: 0.05 },
    bankShade: { value: 0.36, min: 0, max: 1, step: 0.01 },
    bankLight: { value: 0.14, min: 0, max: 1, step: 0.01 },
    bankThick: { value: 0.12, min: 0, max: 1, step: 0.01 },
    bankLip: { value: 0.34, min: 0, max: 1, step: 0.01 },
    // (and soil all along the paper's own edge, so far in, metres)
    bankRim: { value: 0.6, min: 0, max: 3, step: 0.05 },
    edgeTufts: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    edgeTuftSize: { value: 0.75, min: 0.1, max: 4, step: 0.05 },
    edgeTuftShare: { value: 0.6, min: 0, max: 1, step: 0.01 },
    edgeTuftTall: { value: 0.6, min: 0, max: 1, step: 0.01 },
  },
  // --- Cutting grass with a loop, carrying the piece, pasting it (src/cut). Distances in
  // metres on the ground, times in seconds. All picked by hand and by frame-by-frame screenshots.
  cut: {
    // How a stroke cuts. 'loop': only a loop that really closes (the line crosses itself or
    // comes back to its start) is cut, and only what is inside that loop. 'mow': whatever the
    // pointer passes over is cut at once, a band mowWidth wide, gathered into one piece on release.
    mode: option('loop', ['loop', 'mow']),
    // A loop smaller than this many square metres as drawn is not one (how much grass it holds
    // is minGrass, below); a press that travels less than minStroke metres is not even a loop.
    minArea: { value: 0.25, min: 0, max: 10, step: 0.05 },
    minStroke: { value: 0.6, min: 0, max: 5, step: 0.05 },
    // A new point is added to the line every minStep metres of pointer travel.
    minStep: { value: 0.08, min: 0.02, max: 1, step: 0.01 },
    // 'loop': the line closes when it comes back within snap metres of its start, or within
    // snapShare of its length if that is more (a big loop drawn fast misses by more), at most
    // snapMax. A small ring (startSize metres across, startRing wide, at startOpacity) marks the
    // start; from snapHint times the snap away it opens up to the snap's size and grows bolder
    // as the pointer comes back.
    snap: { value: 0.8, min: 0, max: 3, step: 0.05 },
    snapShare: { value: 0.12, min: 0, max: 0.3, step: 0.005 },
    snapMax: { value: 2, min: 0.2, max: 5, step: 0.05 },
    // ...and at most snapSize of the farthest the line has been from its start (a small loop
    // snaps shut only near its start, not a third of the way short). A loop less round than
    // loopRound (4 pi area / perimeter^2; a circle is 1, a 1:4 sliver about 0.45) is not one:
    // a line scrubbed back and forth over itself takes nothing.
    snapSize: { value: 0.35, min: 0.1, max: 1, step: 0.01 },
    loopRound: { value: 0.45, min: 0, max: 0.9, step: 0.01 },
    snapHint: { value: 3, min: 1, max: 8, step: 0.1 },
    // 'loop', a line let go of before it closed: if it turned at least gapTurn of a full turn
    // and its end is at most gapShare of its length (and gapMax metres) from an earlier stretch,
    // it is closed with a straight stretch, as long as the loop that makes is at least gapRound
    // round (1 = a circle, a narrow 'U' or 'V' is about 0.5). How far it turned is read off
    // points turnStep metres apart. While the button is down that stretch is drawn dashed
    // (gapWidth of the line, at gapOpacity, dashes gapDash long) and the grass is washed by
    // gapWash of closedWash.
    gapTurn: { value: 0.55, min: 0.3, max: 1, step: 0.01 },
    gapShare: { value: 0.45, min: 0, max: 1, step: 0.01 },
    gapMax: { value: 5, min: 0, max: 15, step: 0.1 },
    gapRound: { value: 0.65, min: 0, max: 1, step: 0.01 },
    // ...and it holds at least gapArea square metres (a sharp turn back is not a loop).
    gapArea: { value: 0.5, min: 0, max: 5, step: 0.05 },
    turnStep: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    // 'loop': the line is drawn about a line width wide, so it has closed where its end comes
    // within touchWidth line widths of an earlier stretch (edges that touch), having turned at
    // least touchTurn of a full turn since.
    touchWidth: { value: 1.3, min: 0, max: 4, step: 0.05 },
    touchTurn: { value: 0.75, min: 0.2, max: 1, step: 0.01 },
    // 'loop': what is washed is what letting go cuts. A loop (minArea big as drawn) is washed if
    // it holds at least minGrass square metres of grass (only crumbs of a cell or two are left
    // out; a loop over soil is drawn, not washed, and refused), and letting go cuts whatever grass
    // is in it. Once washed it stays for the rest of the stroke (the hand flung on past it does
    // not change it) and gives way only to a loop that closed seenGrow bigger. Letting go within
    // seenGrace seconds of the wash being on screen cuts the washed loop.
    minGrass: { value: 0.02, min: 0, max: 1, step: 0.005 },
    seenGrace: { value: 0.15, min: 0, max: 2, step: 0.01 },
    seenGrow: { value: 0.15, min: 0, max: 1, step: 0.01 },
    // With a piece in hand a press is the paste. heldDrag on: a press dragged on for heldDragDist
    // metres draws a line instead, from where the press went down, with the piece carried along
    // (drawn drawCarry as big). Once the line holds a loop that letting go cuts, the piece flies
    // back where it was cut (in flyTime, up over an arc flyArc metres high, snippets flySnippets
    // as many as a cut where it lands); if it never does, letting go lays the piece down there.
    // Let go sooner than heldDragDist and it is the paste, where the press went.
    heldDrag: { value: true },
    heldDragDist: { value: 0.5, min: 0.1, max: 3, step: 0.05 },
    drawCarry: { value: 0.7, min: 0.2, max: 1, step: 0.01 },
    flyTime: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    flyArc: { value: 0.6, min: 0, max: 3, step: 0.05 },
    flySnippets: { value: 0.5, min: 0, max: 2, step: 0.05 },
    gapWidth: { value: 0.8, min: 0.2, max: 2, step: 0.05 },
    gapOpacity: { value: 0.85, min: 0, max: 1, step: 0.01 },
    gapDash: { value: 0.16, min: 0.02, max: 1, step: 0.01 },
    gapWash: { value: 0.8, min: 0, max: 1.5, step: 0.01 },
    startSize: { value: 0.5, min: 0.1, max: 2, step: 0.05 },
    startRing: { value: 0.11, min: 0.01, max: 0.3, step: 0.005 },
    startOpacity: { value: 0.7, min: 0, max: 1, step: 0.01 },
    // Once it has closed: the loop is drawn solid, closedWidth times as wide, the grass inside is
    // washed by closedWash (and closePulse more for closePulseTime, the moment it closes), and
    // what was drawn past the loop stays at tailOpacity.
    closedWidth: { value: 1.25, min: 0.5, max: 3, step: 0.05 },
    closedWash: { value: 0.26, min: 0, max: 1, step: 0.01 },
    closePulse: { value: 0.22, min: 0, max: 1, step: 0.01 },
    closePulseTime: { value: 0.2, min: 0.02, max: 1, step: 0.01 },
    tailOpacity: { value: 0.7, min: 0, max: 1, step: 0.01 },
    // A line let go of before it closed takes nothing and fades out over looseFade.
    looseFade: { value: 0.35, min: 0.05, max: 2, step: 0.01 },
    // 'mow': the band is mowWidth metres wide; a stroke that took less than mowMinArea square
    // metres puts it back. mowSnippets snippets jump up per square metre mown. The path is
    // drawn mowLine of the band wide at mowLineOpacity, and fades over mowLineFade.
    mowWidth: { value: 0.9, min: 0.1, max: 3, step: 0.05 },
    mowMinArea: { value: 0.3, min: 0, max: 5, step: 0.05 },
    mowSnippets: { value: 9, min: 0, max: 40, step: 0.5 },
    mowLine: { value: 0.12, min: 0, max: 1, step: 0.01 },
    mowLineOpacity: { value: 0.35, min: 0, max: 1, step: 0.01 },
    mowLineFade: { value: 0.6, min: 0.05, max: 3, step: 0.05 },
    // The line: dashes like a "cut here" mark.
    lineWidth: { value: 0.14, min: 0.02, max: 0.6, step: 0.005 },
    lineColor: { value: '#4a3d50' },
    lineOpacity: { value: 0.9, min: 0, max: 1, step: 0.01 },
    // Over grass that stands up (grass.kind other than 'paint'): the line is drawn over the
    // blades, overWidth times as wide, in overColor with an edge of lineColor overRim of its half width.
    overWidth: { value: 1.9, min: 1, max: 4, step: 0.05 },
    overColor: { value: '#fbf6df' },
    overRim: { value: 0.42, min: 0, max: 0.9, step: 0.01 },
    dash: { value: 0.34, min: 0.02, max: 2, step: 0.01 },
    gap: { value: 0.2, min: 0, max: 2, step: 0.01 },
    // The grass a closed loop would take is washed towards previewColor (by closedWash).
    previewColor: { value: '#f7f3d6' },
    // The scissors open and shut once every snipEvery metres of line.
    snipEvery: { value: 0.7, min: 0.1, max: 5, step: 0.05 },
    // Letting go: the piece comes off at once; the cut runs round the loop in snipTime (only to
    // look at: nothing waits for it), drawn solid in cutColor, then the line fades over lineFade.
    snipTime: { value: 0.12, min: 0, max: 1, step: 0.01 },
    cutColor: { value: '#332a38' },
    lineFade: { value: 0.3, min: 0, max: 2, step: 0.01 },
    // A loop that takes nothing: the line wiggles this much and is gone after denyTime.
    denyTime: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    denyShake: { value: 0.09, min: 0, max: 0.5, step: 0.005 },
    // The piece comes off: thrown up at liftKick m/s, it springs to carryHeight (liftFreq swings
    // a second; liftDamping under 1 lets it go past and come back), rocks and swells for popTime
    // (pop = how much it swells, popTurn = how far it rocks, radians), and lights up for a moment.
    carryHeight: { value: 1.6, min: 0.1, max: 4, step: 0.05 },
    liftKick: { value: 9, min: 0, max: 30, step: 0.5 },
    liftFreq: { value: 2.6, min: 0.5, max: 10, step: 0.1 },
    liftDamping: { value: 0.42, min: 0.05, max: 2, step: 0.01 },
    pop: { value: 0.25, min: 0, max: 0.6, step: 0.01 },
    popTurn: { value: 0.2, min: 0, max: 1, step: 0.01 },
    popTime: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    liftGlow: { value: 0.45, min: 0, max: 1, step: 0.01 },
    glowColor: { value: '#fff8dc' },
    // In hand it follows the pointer on a spring (a little behind), leans into the way it is
    // carried (radians per m/s, up to leanMax), swings about its middle and bobs.
    followFreq: { value: 4.2, min: 0.5, max: 20, step: 0.1 },
    followDamping: { value: 0.72, min: 0.1, max: 2, step: 0.01 },
    lean: { value: 0.022, min: 0, max: 0.3, step: 0.001 },
    leanMax: { value: 0.26, min: 0, max: 1.2, step: 0.01 },
    // Up in the hand it is this much bigger and lit this much towards glowColor.
    carrySize: { value: 0.06, min: 0, max: 0.5, step: 0.005 },
    carryLight: { value: 0.07, min: 0, max: 1, step: 0.01 },
    swing: { value: 0.012, min: 0, max: 0.1, step: 0.001 },
    bob: { value: 0.05, min: 0, max: 0.5, step: 0.005 },
    bobRate: { value: 0.55, min: 0, max: 4, step: 0.05 },
    // Strength of its shadow on the ground, and how much bigger the shadow is when it is all the
    // way up.
    shadow: { value: 0.8, min: 0, max: 1, step: 0.01 },
    shadowGrow: { value: 0.2, min: 0, max: 1, step: 0.01 },
    // In hand it shows its edge: a rim edgeRim metres wide in edgeColor (up to edgeFray wider in
    // places, as paper cut by hand), its outline smoothed over edgeSoft metres (no steps of the
    // ground's grid), over the soil it was cut with, edgeDepth metres of it in edgeSoil.
    edgeRim: { value: 0.09, min: 0, max: 0.5, step: 0.005 },
    edgeFray: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    edgeSoft: { value: 0.22, min: 0.02, max: 1, step: 0.01 },
    edgeDepth: { value: 0.22, min: 0, max: 1, step: 0.01 },
    edgeColor: { value: '#f3e9cc' },
    edgeSoil: { value: '#8f6440' },
    // It does not hide the hole it left: while the pointer is near that hole it is held off to
    // the side the pointer is on (and dodgeUp as much up the screen; down instead if up would
    // take it off the screen), until the two are dodge of the way clear of each other - but its
    // middle no further from the pointer than dodgeMax of its own radius; thrown that way at
    // dodgeKick (per second of the way) as it comes off. A piece less than dodgeHand metres
    // across its radius (smaller than the hand) is held by its near edge, its middle up the
    // screen from the pointer, and is laid down there.
    dodge: { value: 0.9, min: 0, max: 1.5, step: 0.01 },
    dodgeMax: { value: 1, min: 0, max: 3, step: 0.05 },
    dodgeHand: { value: 0.7, min: 0, max: 3, step: 0.05 },
    dodgeUp: { value: 0.7, min: 0, max: 3, step: 0.05 },
    dodgeKick: { value: 22, min: 0, max: 60, step: 0.5 },
    // A piece of less than minShow square metres is shown bigger in hand, as if it were that big
    // (at most minShowMax times its size).
    minShow: { value: 0.6, min: 0, max: 3, step: 0.05 },
    minShowMax: { value: 2.4, min: 1, max: 5, step: 0.05 },
    // A click: it comes down in dropTime, is pressed flat and wide by `squash`, rings out over
    // settleTime, and the grass there lights up for flashTime: towards its own colour made
    // flashLift of the way paler (not a pale wash over it), by `flash`, peaking flashRise of the
    // way in. The sheet lying there meanwhile glows settleGlow as much.
    dropTime: { value: 0.09, min: 0.01, max: 1, step: 0.005 },
    squash: { value: 0.17, min: 0, max: 0.5, step: 0.005 },
    settleTime: { value: 0.42, min: 0.05, max: 2, step: 0.01 },
    settleTurn: { value: 0.035, min: 0, max: 0.5, step: 0.005 },
    flash: { value: 0.5, min: 0, max: 1, step: 0.01 },
    flashTime: { value: 0.3, min: 0.02, max: 2, step: 0.01 },
    flashLift: { value: 0.35, min: 0, max: 1, step: 0.01 },
    flashRise: { value: 0.18, min: 0, max: 0.8, step: 0.01 },
    settleGlow: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // Snippets of grass jump up along the loop when the piece comes off (this many) and when
    // it is laid down (snippetsPaste times as many): thrown outwards and upwards (m/s), they
    // tumble, fall (m/s^2) and are gone after snippetLife.
    snippets: { value: 40, min: 0, max: 90, step: 1 },
    snippetsPaste: { value: 1.25, min: 0, max: 3, step: 0.05 },
    snippetSize: { value: 0.36, min: 0.02, max: 1, step: 0.01 },
    snippetOut: { value: 4.5, min: 0, max: 15, step: 0.1 },
    snippetUp: { value: 6.5, min: 0, max: 20, step: 0.1 },
    snippetFall: { value: 22, min: 0, max: 80, step: 0.5 },
    snippetLife: { value: 0.55, min: 0.05, max: 3, step: 0.01 },
    // Grass a paste could not fit pours out to the nearest room (growth.pourStart / pourTime):
    // each spot it reaches lights up by pourGlow (the full grass it runs through by pourTrail,
    // in a band pourTrailWidth metres either side of its way) over pourRise seconds and fades over
    // pourFade, so a band of light runs out from the piece.
    // A patch of soil it has filled (at least pourFillMin square metres) flashes pourFill over
    // pourFillTime and throws up pourSnippets times cut.snippets (fewer for a patch under 1 m2).
    pourGlow: { value: 0.75, min: 0, max: 1, step: 0.01 },
    pourTrail: { value: 0.7, min: 0, max: 1, step: 0.01 },
    pourTrailWidth: { value: 0.3, min: 0, max: 1.5, step: 0.01 },
    pourRise: { value: 0.06, min: 0.01, max: 1, step: 0.01 },
    pourFade: { value: 0.32, min: 0.02, max: 2, step: 0.01 },
    pourFill: { value: 0.6, min: 0, max: 1, step: 0.01 },
    pourFillTime: { value: 0.38, min: 0.05, max: 2, step: 0.01 },
    pourFillMin: { value: 0.04, min: 0, max: 2, step: 0.01 },
    pourSnippets: { value: 0.8, min: 0, max: 3, step: 0.05 },
    // Nowhere to stick (all of it off the paper): it shakes its head in hand.
    denySize: { value: 0.05, min: 0, max: 0.5, step: 0.005 },
    denyTurn: { value: 0.35, min: 0, max: 1.5, step: 0.01 },
    // Escape or the right button: it flies back to where it was cut in backTime.
    backTime: { value: 0.2, min: 0.02, max: 2, step: 0.01 },
  },
  // --- Tufts of grass that grow (grass.kind 'tufts', src/grass/tufts). Heights, reaches and
  // spacings in metres. Index 0 .. 4 = level (layers of grass): 0 is read only along an edge,
  // where the grass thins out into the soil. All picked by screenshot
  // (rounded short tufts that thin out into the soil; level 1 sparse and low, 2 covers the
  // soil, 3 taller and in flower, 4 the lushest with clover heads and ears).
  grassTufts: {
    // Where the tufts stand: one in each cell of this size, moved about by up to `jitter` of a
    // cell. A tuft is `blades` broad blades, bladeWidth0 (sparse grass at an edge) to
    // bladeWidth4 (level 4) metres across: never under a few pixels, or they shimmer. Tufts
    // stand in clumps about clumpSize across, whose heights differ by up to +- `clump`.
    spacing: { value: 0.32, min: 0.12, max: 0.8, step: 0.01 },
    jitter: { value: 0.9, min: 0, max: 1, step: 0.01 },
    blades: { value: 10, min: 2, max: 16, step: 1 },
    bladeWidth0: { value: 0.09, min: 0.01, max: 0.4, step: 0.005 },
    bladeWidth4: { value: 0.13, min: 0.01, max: 0.4, step: 0.005 },
    clumpSize: { value: 1.6, min: 0.2, max: 6, step: 0.1 },
    clump: { value: 0.18, min: 0, max: 0.8, step: 0.01 },
    // Share of the tufts that show at each level; a tuft swells into view over `band` of that
    // share, starting at `smallest` of its size.
    density0: { value: 0, min: 0, max: 1, step: 0.01 },
    density1: { value: 0.95, min: 0, max: 1, step: 0.01 },
    density2: { value: 1, min: 0, max: 1, step: 0.01 },
    density3: { value: 1, min: 0, max: 1, step: 0.01 },
    density4: { value: 1, min: 0, max: 1, step: 0.01 },
    band: { value: 0.12, min: 0.01, max: 0.5, step: 0.01 },
    smallest: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // Height of a tuft (a sheep's wool starts about 0.2 m up) and how far its blades reach out.
    height0: { value: 0.08, min: 0, max: 1.5, step: 0.005 },
    height1: { value: 0.19, min: 0, max: 1.5, step: 0.005 },
    height2: { value: 0.34, min: 0, max: 1.5, step: 0.005 },
    height3: { value: 0.45, min: 0, max: 1.5, step: 0.005 },
    height4: { value: 0.58, min: 0, max: 1.5, step: 0.005 },
    reach0: { value: 0.14, min: 0.02, max: 1, step: 0.005 },
    reach1: { value: 0.24, min: 0.02, max: 1, step: 0.005 },
    reach2: { value: 0.28, min: 0.02, max: 1, step: 0.005 },
    reach3: { value: 0.3, min: 0.02, max: 1, step: 0.005 },
    reach4: { value: 0.32, min: 0.02, max: 1, step: 0.005 },
    heightJitter: { value: 0.25, min: 0, max: 0.9, step: 0.01 },
    reachJitter: { value: 0.15, min: 0, max: 0.9, step: 0.01 },
    // Colours at the tips and at the root, by level.
    tip0: { value: '#a8bf55' },
    tip1: { value: '#b2cf5c' },
    tip2: { value: '#8fc84f' },
    tip3: { value: '#6cb64e' },
    tip4: { value: '#5aa64a' },
    root0: { value: '#7d8a45' },
    root1: { value: '#84a548' },
    root2: { value: '#5f9440' },
    root3: { value: '#4f863b' },
    root4: { value: '#447d39' },
    // How far up a blade the root colour reaches (share of its height).
    rootReach: { value: 0.9, min: 0.05, max: 1, step: 0.01 },
    // Each tuft a little lighter or darker; big patches lighter and darker (size, strength) and
    // warmer (size, strength, towards warmColor).
    colorJitter: { value: 0.04, min: 0, max: 0.3, step: 0.005 },
    patchSize: { value: 3.2, min: 0.3, max: 12, step: 0.1 },
    patch: { value: 0.09, min: 0, max: 0.3, step: 0.005 },
    warmSize: { value: 4, min: 0.3, max: 12, step: 0.1 },
    warm: { value: 0.18, min: 0, max: 1, step: 0.01 },
    warmColor: { value: '#c3c95a' },
    // Light: each tuft is lit as a dome (round 0 = every blade as if it faced straight up), its
    // centre roundDepth of its height below the root. The ramp is the sheep's (toon.*); the
    // shaded colour is the grass times shadeTint, the sunny one washed `light` towards lightTint.
    round: { value: 0.9, min: 0, max: 1, step: 0.01 },
    roundDepth: { value: 0, min: -0.5, max: 3, step: 0.05 },
    // Added to the ramp position (+ = towards the sunny colour): below 0, more of each tuft's
    // side away from the sun falls in the middle colour.
    rampShift: { value: -0.18, min: -0.6, max: 0.6, step: 0.01 },
    shadeTint: { value: '#a0a8c6' },
    lightTint: { value: '#fff4d2' },
    light: { value: 0.05, min: 0, max: 1, step: 0.01 },
    // In a cast shadow (a sheep's, a cloud's) the colour is also multiplied by shadow.color this much.
    castTint: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // The ground under the tufts at each level, and how wide the border to the soil is blended.
    under1: { value: '#8ea94c' },
    under2: { value: '#66923f' },
    under3: { value: '#58873b' },
    under4: { value: '#4f7f39' },
    // The piece in hand: the ground under its tufts frays out at its edge: blurred over
    // pieceEdgeBlur metres and broken up by noise of this strength and size (m).
    pieceEdgeBlur: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    pieceEdgeBreak: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    pieceEdgeSize: { value: 0.12, min: 0.02, max: 1, step: 0.01 },
    underSoft: { value: 0.45, min: 0, max: 0.6, step: 0.01 },
    // The grass thins out into the soil over about edgeBlur metres past where it ends; next to a
    // cut it stands full right up to the edge (cutBlur: how far that reaches).
    edgeBlur: { value: 0.9, min: 0.05, max: 1.5, step: 0.05 },
    cutBlur: { value: 0.5, min: 0.05, max: 1, step: 0.05 },
    // Left by the scissors along the inside of a hole: this share of the tufts as stubs, this
    // tall, this much of a tuft's reach, their cut ends this colour.
    stubs: { value: 0.75, min: 0, max: 1, step: 0.01 },
    stubHeight: { value: 0.1, min: 0, max: 0.4, step: 0.005 },
    stubReach: { value: 0.6, min: 0.05, max: 1.5, step: 0.01 },
    stubTip: { value: '#d6d886' },
    // The tips sway: metres, waves per metre, speed.
    wind: { value: 0.02, min: 0, max: 0.2, step: 0.001 },
    windWaves: { value: 0.6, min: 0.05, max: 4, step: 0.05 },
    windSpeed: { value: 1.3, min: 0, max: 8, step: 0.1 },
    // Grass just laid down shoots up from growFrom of its size, a little past it and back, in
    // growTime seconds; tufts start up to growSpread seconds apart.
    growTime: { value: 0.55, min: 0.05, max: 3, step: 0.01 },
    growFrom: { value: 0.2, min: 0, max: 1, step: 0.01 },
    growSpread: { value: 0.15, min: 0, max: 1, step: 0.01 },
    // Share of the flash after a paste (cut.flash) the tufts take: less than the ground, so the grass shooting up shows through.
    flash: { value: 0.4, min: 0, max: 1, step: 0.01 },
    // The loop being drawn lights the tufts it would take this many times as much as the ground (cut.preview).
    loopLift: { value: 1.8, min: 0, max: 4, step: 0.05 },
    // The shadow of the piece in hand falls on the tufts this many times as dark as cut.shadow:
    // the piece is the same grass as the ground, and its shadow is what shows it is lifted.
    heldShadow: { value: 1.6, min: 0, max: 3, step: 0.05 },
    // Flowers (from level flowerFrom, all there by flowerTo), clover heads and ears (cloverFrom
    // to cloverTo), on their own grid of accentSpacing; the share of spots that are each kind.
    accentSpacing: { value: 0.4, min: 0.2, max: 3, step: 0.01 },
    flowerFrom: { value: 2.45, min: 0, max: 5, step: 0.05 },
    flowerTo: { value: 2.95, min: 0, max: 5, step: 0.05 },
    cloverFrom: { value: 3.4, min: 0, max: 5, step: 0.05 },
    cloverTo: { value: 3.9, min: 0, max: 5, step: 0.05 },
    flowerShare: { value: 0.4, min: 0, max: 1, step: 0.01 },
    cloverShare: { value: 0.24, min: 0, max: 1, step: 0.01 },
    earShare: { value: 0.22, min: 0, max: 1, step: 0.01 },
    // Head radius (m), how far above the grass it stands (m); a flower's head is flattened, an
    // ear's stretched up.
    flowerSize: { value: 0.13, min: 0.01, max: 0.4, step: 0.005 },
    flowerFlat: { value: 0.45, min: 0.1, max: 1, step: 0.01 },
    flowerAbove: { value: 0.06, min: 0, max: 0.6, step: 0.005 },
    cloverSize: { value: 0.16, min: 0.01, max: 0.4, step: 0.005 },
    cloverAbove: { value: 0.18, min: 0, max: 0.6, step: 0.005 },
    earSize: { value: 0.085, min: 0.01, max: 0.4, step: 0.005 },
    earLength: { value: 2.4, min: 1, max: 5, step: 0.05 },
    earAbove: { value: 0.26, min: 0, max: 0.8, step: 0.005 },
    stemWidth: { value: 0.035, min: 0.005, max: 0.2, step: 0.005 },
    flowerColor: { value: '#fbf7ea' },
    flowerEye: { value: '#f2cf3e' },
    cloverColor: { value: '#f3c838' },
    earColor: { value: '#e0b852' },
    stemColor: { value: '#5d9a3d' },
    // Grazed grass: a tuft is this share of its height when grazed right down (it grows back to
    // full height), this share of the tufts are gone, its tips go this far towards stubTip (the
    // cut ends), and flowers and ears only stand where the grass is fuller than accentFull.
    grazedHeight: { value: 0.25, min: 0, max: 1, step: 0.01 },
    grazedThin: { value: 0.5, min: 0, max: 1, step: 0.01 },
    grazedTint: { value: 0.55, min: 0, max: 1, step: 0.01 },
    accentFull: { value: 0.55, min: 0, max: 1, step: 0.01 },
    // ... and the ground between the tufts goes this far towards grazedGround (the pale base of cropped grass).
    grazedGround: { value: '#b7b866' },
    grazedGroundShow: { value: 0.6, min: 0, max: 1, step: 0.01 },
  },
  // --- Grass grown out of layers (src/grass/shell, grass.kind 'shell'): the ground drawn again
  // a little higher for every layer, and in each layer only the pixels inside a blade kept.
  // Heights in metres (a sheep's wool is 2.45 m long); all picked by screenshot, level by level.
  grassShell: {
    // Layers, and how they crowd towards the ground (1 = evenly spaced; more = more of them low
    // down, where the short grass is). More layers = smoother blades, and the cost grows with them.
    layers: { value: 16, min: 2, max: 48, step: 1 },
    layerPower: { value: 1.4, min: 1, max: 3, step: 0.05 },
    // A layer reaches towards the camera by this share of the gap to the layer under it, so the
    // slices of one blade meet on screen instead of showing as a stack (1 = just meet).
    slice: { value: 1, min: 0, max: 2, step: 0.05 },
    // One strand per cell, the cell `strandPx` pixels across on screen (kept the same at every
    // pixel ratio, so the pile looks alike at dpr 1 and 2), standing up to jitter of a cell off
    // its middle; its radius at the root as a share of the cell, and how fast it narrows
    // (1 = a cone, less = blunter).
    strandPx: { value: 3.2, min: 1, max: 12, step: 0.1 },
    jitter: { value: 0.8, min: 0, max: 1, step: 0.01 },
    radius: { value: 0.62, min: 0.1, max: 1.2, step: 0.01 },
    taper: { value: 0.7, min: 0.1, max: 3, step: 0.05 },
    // The blade grid is turned by this much off the screen's axes, so no rows show (degrees).
    turn: { value: 27, min: 0, max: 45, step: 1 },
    // The tallest blades at each level (metres) and the share of the cells that carry one.
    height1: { value: 0.16, min: 0.02, max: 1.5, step: 0.01 },
    height2: { value: 0.32, min: 0.02, max: 1.5, step: 0.01 },
    height3: { value: 0.5, min: 0.02, max: 1.5, step: 0.01 },
    height4: { value: 0.72, min: 0.02, max: 1.5, step: 0.01 },
    density1: { value: 1, min: 0, max: 1, step: 0.01 },
    density2: { value: 1, min: 0, max: 1, step: 0.01 },
    density3: { value: 1, min: 0, max: 1, step: 0.01 },
    density4: { value: 1, min: 0, max: 1, step: 0.01 },
    // Strands differ in height by up to heightJitter. The pile swells into soft mounds that are
    // taller or shorter by up to `mound` (size in metres); their slopes catch the light by
    // moundLight, which is what makes the pile read as soft lumps from afar.
    heightJitter: { value: 0.3, min: 0, max: 1, step: 0.01 },
    mound: { value: 0.5, min: 0, max: 0.8, step: 0.01 },
    moundSize: { value: 1.1, min: 0.1, max: 4, step: 0.05 },
    moundLight: { value: 4.5, min: 0, max: 12, step: 0.1 },
    // Towards the edge of a patch the grass gets shorter and fewer: down to edgeHeight and
    // edgeDensity of level 1 right at the edge. How far in that reaches is the blur of the level
    // grid (metres); edgeFrom / edgeTo = the softened level where it starts (no grass below it:
    // the pile reaches a little past the cut line, into the soil) and ends.
    // Where one level lies on another the height follows the cut line, softened by stepSoft
    // (0 = a step as cut, 1 = the slope of edgeBlur): a stacked patch stands up out of the rest.
    stepSoft: { value: 0.25, min: 0, max: 1, step: 0.01 },
    edgeBlur: { value: 0.9, min: 0, max: 1.5, step: 0.01 },
    edgeHeight: { value: 0.3, min: 0, max: 1, step: 0.01 },
    edgeDensity: { value: 0.55, min: 0, max: 1, step: 0.01 },
    edgeFrom: { value: 0.06, min: 0, max: 1, step: 0.01 },
    edgeTo: { value: 1.25, min: 0.1, max: 2, step: 0.01 },
    // Towards an edge the pile breaks up into clumps (patchSize metres, their edges patchSoft
    // soft) with soil between them, and only a few stand alone at the very edge. The band is
    // wider at the outer edge of a meadow than round a hole: the level softened over edgeWide
    // metres counts edgeWideMix in it. The ground under the strands is covered where the pile
    // stands more than baseAt (0..1).
    patchSize: { value: 0.24, min: 0.05, max: 2, step: 0.01 },
    patchSoft: { value: 0.18, min: 0.01, max: 0.5, step: 0.01 },
    edgeWide: { value: 1.6, min: 0.2, max: 4, step: 0.05 },
    edgeWideMix: { value: 0.6, min: 0, max: 1, step: 0.01 },
    baseAt: { value: 0.55, min: 0, max: 1, step: 0.01 },
    // The piece in hand throws a shadow on the pile under it (where the cutting tool puts it,
    // cut.shadow strong): the pile there is times heldShadowColor by heldShadow.
    heldShadow: { value: 0.75, min: 0, max: 1, step: 0.01 },
    heldShadowColor: { value: '#6f76a8' },
    // The piece in hand is softened over this share of edgeBlur only: it is small, and its rim
    // should look like the edge of a hole, not the outer edge of a meadow.
    pieceBlur: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    // The cutting tool lights the piece a little while it is carried and flashes it when it is
    // lifted or laid down; on the layered grass only the part of that light above pieceGlowFrom
    // shows, so the carried grass keeps its colour and the flashes stay.
    pieceGlowFrom: { value: 0.12, min: 0, max: 1, step: 0.01 },
    // Round its rim the piece in hand is times pieceRim (its underside and roots showing), fading
    // out where its softened level reaches pieceRimTo: its outline reads over grass.
    pieceRim: { value: '#7c8970' },
    pieceRimTo: { value: 0.8, min: 0.1, max: 1, step: 0.01 },
    // ... and near the edge the grass turns this far towards the colour of the soil (soil.color).
    edgeSoil: { value: 0.65, min: 0, max: 1, step: 0.01 },
    // The whole field leans this way (degrees, 0 = to the right on screen, 90 = towards the
    // camera), by this many metres per metre at the height of the tallest blades.
    leanAngle: { value: 70, min: -180, max: 180, step: 1 },
    lean: { value: 0.15, min: 0, max: 1, step: 0.01 },
    // Wind: the lean swings by this much, this many times a second, in waves this long (metres).
    wind: { value: 0.08, min: 0, max: 0.5, step: 0.005 },
    windSpeed: { value: 1.3, min: 0, max: 6, step: 0.05 },
    windWave: { value: 4, min: 0.5, max: 20, step: 0.1 },
    // Colours: the middle tone of each level; the sunny tone runs towards sunTint by sunMix, the
    // shaded one is the middle times shadeTint (shade goes purple, as everywhere else).
    color1: { value: '#a3cf45' },
    color2: { value: '#79c23f' },
    color3: { value: '#5aae42' },
    color4: { value: '#4aa340' },
    sunTint: { value: '#fff3b0' },
    sunMix: { value: 0.18, min: 0, max: 1, step: 0.01 },
    shadeTint: { value: '#8c93c9' },
    // Deep in the pile the colour is times root, fully at rootReach metres under the tips (what
    // shows between the strands, and the side of a taller patch); the very tips run
    // to tipColor by tip; each strand's colour differs by up to colourJitter.
    root: { value: '#93aa98' },
    rootReach: { value: 0.25, min: 0.01, max: 1, step: 0.005 },
    tipColor: { value: '#e6f59a' },
    tip: { value: 0.12, min: 0, max: 1, step: 0.01 },
    colourJitter: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    // Taller grass throws its shadow on lower grass next to it: strength, the first of two
    // steps towards the sun it looks along (metres; the second is 2.5 times as far), softness.
    selfShadow: { value: 0.85, min: 0, max: 1, step: 0.01 },
    selfStep: { value: 0.12, min: 0.02, max: 1, step: 0.01 },
    selfSoft: { value: 0.06, min: 0.005, max: 0.5, step: 0.005 },
    // Between the blades, on the ground: the middle tone times root times this.
    baseTone: { value: '#d4dcc6' },
    // The first layer floats this far over the ground (metres), so it never flickers against it.
    lift: { value: 0.004, min: 0, max: 0.05, step: 0.001 },
    // Tiles of the ground (metres) that each skip the layers above their tallest grass.
    tile: { value: 1, min: 0.25, max: 4, step: 0.05 },
    // Flowers on top of the grass, one place for one in each cell of flowerCell metres: daisies
    // from level 3 (the share of the cells that hold one at level 3 and at 4), and at level 4
    // golden clover heads and ears of grass. They sit at flowerRise of the grass's height.
    // Sizes are radii (metres); an ear is earLength times as tall as it is wide.
    flowerCell: { value: 0.42, min: 0.1, max: 2, step: 0.01 },
    daisies3: { value: 0.2, min: 0, max: 1, step: 0.01 },
    daisies4: { value: 0.08, min: 0, max: 1, step: 0.01 },
    clover4: { value: 0.16, min: 0, max: 1, step: 0.01 },
    ears4: { value: 0.12, min: 0, max: 1, step: 0.01 },
    flowerRise: { value: 0.92, min: 0, max: 1.5, step: 0.01 },
    daisySize: { value: 0.13, min: 0.01, max: 0.3, step: 0.005 },
    cloverSize: { value: 0.13, min: 0.01, max: 0.3, step: 0.005 },
    earSize: { value: 0.08, min: 0.01, max: 0.3, step: 0.005 },
    earLength: { value: 2.6, min: 1, max: 6, step: 0.1 },
    daisy: { value: '#f8f4e4' },
    daisyHeart: { value: '#f3c63f' },
    clover: { value: '#f1c33a' },
    ear: { value: '#e2c67c' },
  },
  // --- How the grass grows (src/world/levels.ts rules, set by src/world/grass.ts). Seconds and
  // metres; picked by hand, to be settled in play.
  growth: {
    // Game seconds of growing per second (0 = everything stands still; for tests and screenshots).
    speed: { value: 1, min: 0, max: 50, step: 0.5 },
    // Grazed grass grows from stubble back to full in this many seconds.
    regrow: { value: 60, min: 2, max: 1800, step: 1 },
    // Full grass creeps out over soil and lower grades this many metres a minute; the new grass
    // on soil starts at sproutFull and is full after sproutTime seconds.
    spread: { value: 0.5, min: 0, max: 10, step: 0.05 },
    sproutFull: { value: 0.15, min: 0, max: 1, step: 0.01 },
    sproutTime: { value: 2.5, min: 0.1, max: 30, step: 0.1 },
    // How unevenly the edge creeps: 0 = a smooth front, 1 = some places nearly still, others twice as fast.
    ragged: { value: 0.6, min: 0, max: 0.95, step: 0.01 },
    // Grass a piece laid on full grass cannot fit flows out from where it lies to the nearest
    // room (a hole, grazed grass, the soil at the edge): it starts to show pourStart seconds after
    // the piece lands and reaches its furthest cell pourTime seconds after that, near before far.
    pourStart: { value: 0.08, min: 0, max: 1, step: 0.01 },
    pourTime: { value: 0.45, min: 0, max: 3, step: 0.01 },
    // How many times further a metre through full grass counts than a metre over the ground it has
    // just filled: above 1, grass that has reached a hole fills that hole before it goes on.
    pourThrough: { value: 5, min: 1, max: 20, step: 0.1 },
    // Holes first: a hole (soil the grass closes round, grazed grass) the flow reaches within
    // pourReach metres of the piece is filled before any of it goes to the soil at the grass's
    // edge, the nearest hole first and each one whole. 0 = plain nearest first.
    pourReach: { value: 3, min: 0, max: 15, step: 0.1 },
    // A sheep's bite is spread over its mouth (sheep.grazeRadius) as thin as over a mouth of this
    // radius (m): times (biteRadius / grazeRadius)^2. Set so the wider mouth leaves a grazed patch
    // that shows, while a sheep eats as much a minute as it did with a 0.45 m mouth.
    biteRadius: { value: 0.75, min: 0.05, max: 2, step: 0.01 },
    // Grass grazed below bareBelow of full is seen as bare soil (0 = it stays stubble): the grass runs
    // out into it over bareSoft (fullness), its edge strays by this share of bareBelow either way in
    // lumps of 1 / bareFreq m, so a bare spot grows over in tufts.
    bareBelow: { value: 0, min: 0, max: 1, step: 0.01 },
    bareSoft: { value: 0.25, min: 0.02, max: 2, step: 0.01 },
    bareRagged: { value: 0.4, min: 0, max: 1, step: 0.01 },
    bareFreq: { value: 1.1, min: 0.1, max: 10, step: 0.1 },
    // A sheep takes grass down to shortAt of full and no further: short grass. Eaten there again, it
    // takes shortBites bites in one spot down to the soil, each bringing shortFood of the food a bite
    // of full grass does; and from the soil back to short grass it needs regrowBare seconds (0 = as
    // fast as the rest, regrow). shortAt 0: there is no such stop.
    shortAt: { value: 0, min: 0, max: 1, step: 0.01 },
    shortBites: { value: 16, min: 1, max: 100, step: 1 },
    shortFood: { value: 0.12, min: 0, max: 1, step: 0.01 },
    // ... more in some places than in others (a couple of metres across), so that what is worn down to
    // the soil is a few patches: 0 = evenly, 1 = in some hardly at all, in others twice as fast.
    wearUneven: { value: 0.8, min: 0, max: 2, step: 0.05 },
    regrowBare: { value: 0, min: 0, max: 3000, step: 10 },
    // The rim of a bite strays in and out with the lumps of the ground by this share of its radius.
    biteRagged: { value: 0, min: 0, max: 1, step: 0.01 },
    // Food from grazing a whole cell of each grade (grade 1 = 1).
    food1: { value: 1, min: 0, max: 5, step: 0.05 },
    food2: { value: 1.6, min: 0, max: 5, step: 0.05 },
    food3: { value: 2.4, min: 0, max: 5, step: 0.05 },
    food4: { value: 3.4, min: 0, max: 5, step: 0.05 },
  },
  // --- grass.kind 'cards' (src/grass/cards): the ground paints the grass, and sparse tufts stand
  // on it, each one picture from public/grass/tufts.png (4 columns = grades 1 .. 4, 3 rows =
  // small, middle, large) on a quad that faces the camera. All picked by screenshot.
  grassCards: {
    // The ground: the grass colour of each grade, changing in big slow patches (lighter / darker
    // over patchSize metres, warmer over warmSize) and in smaller ones (mottle).
    base1: { value: '#7fa846' },
    base2: { value: '#4e8c38' },
    base3: { value: '#4f8f40' },
    base4: { value: '#6a9a38' },
    patchSize: { value: 5.5, min: 0.5, max: 20, step: 0.1 },
    patch: { value: 0.1, min: 0, max: 0.5, step: 0.005 },
    warmSize: { value: 8, min: 0.5, max: 30, step: 0.1 },
    warm: { value: 0.3, min: 0, max: 1, step: 0.01 },
    warmColor: { value: '#a9b84f' },
    mottleSize: { value: 1.2, min: 0.05, max: 5, step: 0.01 },
    mottle: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    fineSize: { value: 0.3, min: 0.02, max: 2, step: 0.01 },
    fine: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    // Grade and fullness are read up to this far (m) off each spot, by noise: where one grade
    // meets another, or grazed grass meets full grass, the border wanders instead of following the cells.
    wobble: { value: 0.45, min: 0, max: 2, step: 0.01 },
    // Grazed short (still grass, never soil): towards stubbleColor by `stubble`, lighter by
    // `shortLight`, its big patches, mottle and clumps flattened by `grazedFlat`. How full it
    // looks is fullness^grazedCurve (over 1: half grown back still reads short), and the
    // shortness is blurred over grazedReach metres and times grazedGain (never shorter than the
    // shortest spot near), so a grazed patch has a soft rim reaching a little onto the grass round
    // it while a bite's middle stays short.
    // soilShow: bare soil showing in spots of soilSpot metres (0 = none).
    stubbleColor: { value: '#d2c46a' },
    stubble: { value: 0.45, min: 0, max: 1, step: 0.01 },
    shortLight: { value: 0.2, min: -0.5, max: 0.8, step: 0.01 },
    // ... and loses stubbleDry of its colour (drier); the stubble of grade 4 is stubbleGrade darker (less below).
    stubbleDry: { value: 0.1, min: 0, max: 1, step: 0.01 },
    stubbleGrade: { value: 0.15, min: 0, max: 0.6, step: 0.01 },
    grazedFlat: { value: 0.8, min: 0, max: 1, step: 0.01 },
    grazedCurve: { value: 1.6, min: 0.5, max: 4, step: 0.01 },
    grazedReach: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    grazedGain: { value: 1.4, min: 0.5, max: 3, step: 0.01 },
    // The rim of a grazed patch wanders with the grass's lumps (grazedRimFreq per metre) by up to
    // grazedRim of its shortness, so a patch is not a round fade. The tufts read the patch
    // grazedTuftReach times wider: round it they get lower ring by ring, not all at once.
    grazedRim: { value: 0.6, min: 0, max: 2, step: 0.01 },
    grazedRimFreq: { value: 2.2, min: 0.2, max: 10, step: 0.05 },
    grazedTuftReach: { value: 2, min: 1, max: 4, step: 0.05 },
    // Share of `wobble` that moves where fullness is read: a bite is small, a full wobble smears it.
    grazedWobble: { value: 0.6, min: 0, max: 1, step: 0.01 },
    soilShow: { value: 0, min: 0, max: 1, step: 0.01 },
    soilSpot: { value: 0.2, min: 0.02, max: 2, step: 0.01 },
    // Stubble on grazed grass: short cut stems, one to a share (stubShare) of cells of stubCell
    // metres, stubLength long and stubWidth wide, multiplying the colour by stubDark / stubLight.
    stubCell: { value: 0.07, min: 0.03, max: 1, step: 0.005 },
    stubLength: { value: 0.08, min: 0.01, max: 0.5, step: 0.005 },
    stubWidth: { value: 0.012, min: 0.005, max: 0.2, step: 0.005 },
    stubShare: { value: 0.85, min: 0, max: 1, step: 0.01 },
    stubDark: { value: 0.8, min: 0.5, max: 1.2, step: 0.01 },
    stubLight: { value: 1.1, min: 0.8, max: 1.5, step: 0.01 },
    // The edge: presence of grass blurred over edgeBlur metres where it grew out (cutBlur along a
    // cut), broken up by a coarse and a fine noise (strength in presence, frequency per metre);
    // along a cut the noise is only `hole` as strong. Specks of grass on the soil just outside:
    // one to a share of cells of speckCell metres.
    edgeBlur: { value: 1.2, min: 0.05, max: 3, step: 0.01 },
    cutBlur: { value: 0.45, min: 0.05, max: 3, step: 0.01 },
    // A patch not much wider than edgeBlur (a piece laid on bare soil, a narrow strip) is lifted
    // back towards full in its middle by edgeLift (0 = off), measured against the most grass
    // within edgeLiftReach metres: its edge narrows with its size and its shape shows. One whose
    // blurred most is under edgeLiftFloor stays a speck. Where that most is under edgeLiftTo a
    // blur of only edgeLiftSoft metres takes over, all of it under edgeLiftFrom: a narrow strip
    // keeps its width. A big meadow's edge hardly moves.
    edgeLift: { value: 1, min: 0, max: 1, step: 0.01 },
    edgeLiftFloor: { value: 0.15, min: 0.01, max: 1, step: 0.01 },
    edgeLiftReach: { value: 1.4, min: 0.1, max: 3, step: 0.05 },
    edgeLiftSoft: { value: 0.2, min: 0.05, max: 1.5, step: 0.01 },
    edgeLiftFrom: { value: 0.55, min: 0, max: 1, step: 0.01 },
    edgeLiftTo: { value: 0.95, min: 0, max: 1, step: 0.01 },
    // That narrow presence climbs edgeLiftSharp times as steeply through the line, which it
    // crosses at edgeLiftAt (under 0.5: the corners and ends of thin arms stay in), and goes up to
    // edgeLiftTop inside (over 1: the edge noise can no longer show soil inside the piece).
    edgeLiftSharp: { value: 4, min: 1, max: 10, step: 0.1 },
    edgeLiftTop: { value: 1.8, min: 1, max: 4, step: 0.05 },
    edgeLiftAt: { value: 0.35, min: 0.1, max: 0.6, step: 0.01 },
    edgeCoarse: { value: 0.5, min: 0, max: 2, step: 0.01 },
    edgeCoarseFreq: { value: 1.2, min: 0.1, max: 10, step: 0.05 },
    edgeFine: { value: 0.45, min: 0, max: 2, step: 0.01 },
    edgeFineFreq: { value: 9, min: 0.5, max: 30, step: 0.1 },
    hole: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // How soft the border of each patch is (edge value either side of 0.5), and how far the grass
    // dries towards stubbleColor as it thins out.
    edgeSoft: { value: 0.08, min: 0.002, max: 0.3, step: 0.002 },
    edgeDry: { value: 0.3, min: 0, max: 1, step: 0.01 },
    speckCell: { value: 0.18, min: 0.03, max: 1, step: 0.005 },
    speckSize: { value: 0.36, min: 0.05, max: 0.7, step: 0.01 },
    speckJitter: { value: 0.5, min: 0, max: 0.95, step: 0.01 },
    speckShare: { value: 0.85, min: 0, max: 1, step: 0.01 },
    // Short faint strokes in the grass: one to a share of cells of strokeCell metres, multiplying
    // the colour by strokeDark / strokeLight.
    strokeCell: { value: 0.28, min: 0.05, max: 2, step: 0.01 },
    strokeLength: { value: 0.2, min: 0.02, max: 1, step: 0.01 },
    strokeWidth: { value: 0.05, min: 0.005, max: 0.3, step: 0.005 },
    strokeShare: { value: 0.35, min: 0, max: 1, step: 0.01 },
    strokeDark: { value: 0.9, min: 0.5, max: 1.2, step: 0.01 },
    strokeLight: { value: 1.08, min: 0.8, max: 1.5, step: 0.01 },
    // Tufts gather in clumps about clumpSize metres across that cover clumpShare of the grass:
    // there the density is times clumpDensity and the tufts up to clumpBig times larger; between
    // clumps it is times gapDensity (gapSize below). The ground under a clump is clumpShade darker and clumpWarm warmer.
    clumpSize: { value: 1.3, min: 0.2, max: 6, step: 0.05 },
    clumpShare: { value: 0.45, min: 0, max: 1, step: 0.01 },
    clumpDensity: { value: 1.5, min: 0, max: 3, step: 0.01 },
    clumpBig: { value: 1.35, min: 0.5, max: 3, step: 0.01 },
    gapDensity: { value: 0.6, min: 0, max: 2, step: 0.01 },
    // ... and the tufts between clumps are this much of their size: low ones, close to the ground.
    gapSize: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    clumpShade: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    clumpWarm: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // The tufts: one in each cell of `spacing` metres, moved about by `jitter` of a cell. Shares
    // of small and middle ones (the rest are large) and their full-grown size as seen (m).
    spacing: { value: 0.42, min: 0.15, max: 1.5, step: 0.01 },
    jitter: { value: 0.95, min: 0, max: 1, step: 0.01 },
    smallShare: { value: 0.45, min: 0, max: 1, step: 0.01 },
    middleShare: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // The picture's cells are square, so is the quad: its side (m, as seen) for each size. The
    // picture itself has the higher grades taller in their cells; tall1 .. tall4 scale on top.
    smallSize: { value: 0.7, min: 0.05, max: 3, step: 0.01 },
    middleSize: { value: 1.05, min: 0.05, max: 3, step: 0.01 },
    largeSize: { value: 1.45, min: 0.05, max: 3, step: 0.01 },
    tall1: { value: 0.85, min: 0.1, max: 3, step: 0.01 },
    tall2: { value: 1.1, min: 0.1, max: 3, step: 0.01 },
    tall3: { value: 1.2, min: 0.1, max: 3, step: 0.01 },
    tall4: { value: 1.3, min: 0.1, max: 3, step: 0.01 },
    // The picture is painted brighter and more saturated than the ground: brought towards it.
    saturation: { value: 0.85, min: 0, max: 1.5, step: 0.01 },
    brightness: { value: 0.9, min: 0.3, max: 1.5, step: 0.01 },
    // How far the green of the picture takes the ground's hue at the root (0 = as painted; its
    // light and dark stay, flowers and ears keep their colour), and how bright that is.
    toGround: { value: 0.9, min: 0, max: 1, step: 0.01 },
    toGroundLight: { value: 1.05, min: 0.3, max: 3, step: 0.01 },
    // A faint shade on the ground under each tuft: strength (alpha), width (share of the quad).
    contact: { value: 0.35, min: 0, max: 1, step: 0.01 },
    contactWidth: { value: 0.55, min: 0.05, max: 1, step: 0.01 },
    // Share of the tufts shown at each grade: sparse, the ground carries the rest.
    density1: { value: 0.5, min: 0, max: 1, step: 0.01 },
    density2: { value: 0.72, min: 0, max: 1, step: 0.01 },
    density3: { value: 0.8, min: 0, max: 1, step: 0.01 },
    density4: { value: 0.85, min: 0, max: 1, step: 0.01 },
    // Towards an edge (edge value 0.5 = on it, about 1 deep inside) the tufts thin out between
    // thinFrom and thinTo, and only nearer still (shortFrom .. shortTo) get shorter.
    thinFrom: { value: 0.24, min: 0.2, max: 1.5, step: 0.01 },
    thinTo: { value: 1, min: 0.2, max: 2, step: 0.01 },
    shortFrom: { value: 0.22, min: 0.2, max: 1.5, step: 0.01 },
    shortTo: { value: 0.75, min: 0.2, max: 2, step: 0.01 },
    // A tuft swells into view over `band` of the density, from `smallest` of its size. Grazed to
    // stubble, `grazedKeep` of the tufts stay, at growth `stubbleGrowth` (height g^1.25, width g^0.4);
    // their flowers and ears are gone by the time the grass looks grazedBloom short.
    band: { value: 0.1, min: 0.01, max: 0.5, step: 0.01 },
    smallest: { value: 0.3, min: 0, max: 1, step: 0.01 },
    grazedKeep: { value: 0.2, min: 0, max: 1, step: 0.01 },
    stubbleGrowth: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    grazedBloom: { value: 0.5, min: 0.05, max: 1, step: 0.01 },
    // The whole field leans to one side (share of the height, + = right on screen), each tuft
    // +- leanJitter; colour +- colorJitter per tuft; the quad takes the ground's colour up to
    // rootReach of its height; alpha cut-off of the picture.
    lean: { value: 0.12, min: -0.6, max: 0.6, step: 0.01 },
    leanJitter: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    colorJitter: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    rootReach: { value: 0.12, min: 0.01, max: 1, step: 0.01 },
    cutoff: { value: 0.5, min: 0.05, max: 0.95, step: 0.01 },
    // Wind: the tops sway this many metres; waves per metre, speed.
    wind: { value: 0.025, min: 0, max: 0.3, step: 0.005 },
    windWaves: { value: 0.25, min: 0, max: 3, step: 0.01 },
    windSpeed: { value: 1.2, min: 0, max: 8, step: 0.05 },
    // Just laid down: the tufts shoot up over growTime s from growFrom of their size, each
    // starting up to growSpread s late.
    growTime: { value: 0.5, min: 0.05, max: 3, step: 0.01 },
    growFrom: { value: 0.2, min: 0, max: 1, step: 0.01 },
    growSpread: { value: 0.3, min: 0, max: 2, step: 0.01 },
    // Share of the ground's flash after a paste the tufts take; how much more than the ground the
    // loop being drawn lights them; how far the edge of the piece in hand is blurred (m).
    flash: { value: 1, min: 0, max: 2, step: 0.01 },
    loopLift: { value: 1, min: 0, max: 3, step: 0.01 },
    pieceBlur: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // Along the rim of the piece in hand the soil under the grass shows this much.
    pieceRim: { value: 0.7, min: 0, max: 1, step: 0.01 },
  },
  // --- grass.kind 'blades' (src/grass/blades): the cards' painted ground with a fur of thin
  // pointed blades on it, a few to a clump, each one triangle in the ground's colour with its tip
  // a step lighter. Heights in metres. All to be picked by screenshot.
  grassBlades: {
    // The grass colour of each grade, for the ground and the blades alike (in place of grassCards.base1 .. 4).
    base1: { value: '#86ad4a' },
    base2: { value: '#3f7a36' },
    base3: { value: '#2c6c40' },
    base4: { value: '#1d5a48' },
    // Clumps: one in each cell of `spacing` metres, moved about by `jitter` of a cell; perClump
    // blades in each, spread over a disc of `spread` times the spacing (over 0.5: clumps overlap).
    spacing: { value: 0.15, min: 0.06, max: 0.8, step: 0.01 },
    jitter: { value: 1, min: 0, max: 1, step: 0.01 },
    perClump: { value: 8, min: 1, max: 32, step: 1 },
    clumpJitter: { value: 0.6, min: 0, max: 1, step: 0.01 },
    spread: { value: 0.8, min: 0.1, max: 2, step: 0.01 },
    // Share of the blades shown at each grade, and a full blade's height (m).
    density1: { value: 0.7, min: 0, max: 1, step: 0.01 },
    density2: { value: 0.9, min: 0, max: 1, step: 0.01 },
    density3: { value: 1, min: 0, max: 1, step: 0.01 },
    density4: { value: 1, min: 0, max: 1, step: 0.01 },
    tall1: { value: 0.26, min: 0.01, max: 1, step: 0.005 },
    tall2: { value: 0.33, min: 0.01, max: 1, step: 0.005 },
    tall3: { value: 0.4, min: 0.01, max: 1, step: 0.005 },
    tall4: { value: 0.46, min: 0.01, max: 1, step: 0.005 },
    // A blade's foot is `width` metres across, never under widthPx CSS pixels; each blade's
    // height +- heightJitter of it.
    width: { value: 0.045, min: 0.005, max: 0.2, step: 0.005 },
    widthPx: { value: 1.2, min: 0, max: 4, step: 0.05 },
    heightJitter: { value: 0.5, min: 0, max: 0.9, step: 0.01 },
    // Towards an edge (edge value 0.5 = on it, about 1 deep inside) the blades thin out between
    // thinFrom and thinTo and get shorter between shortFrom and shortTo; none under shortFrom.
    thinFrom: { value: 0.55, min: 0, max: 1.5, step: 0.01 },
    thinTo: { value: 1.2, min: 0, max: 2, step: 0.01 },
    shortFrom: { value: 0.45, min: 0, max: 1.5, step: 0.01 },
    shortTo: { value: 1.2, min: 0, max: 2, step: 0.01 },
    // A blade swells into view over `band` of the density, from `smallest` of its height.
    // Grazed to stubble, grazedKeep of the blades stay, `stubble` of their height; the blades read
    // a grazed patch grazedReach times wider than the ground (round it they get lower ring by ring).
    band: { value: 0.08, min: 0.01, max: 0.5, step: 0.01 },
    smallest: { value: 0.3, min: 0, max: 1, step: 0.01 },
    grazedKeep: { value: 0.6, min: 0, max: 1, step: 0.01 },
    stubble: { value: 0.15, min: 0, max: 1, step: 0.01 },
    grazedReach: { value: 1.5, min: 1, max: 4, step: 0.05 },
    // Grazed grass, the ground and the blades alike, is multiplied by stubbleLight at stubble (the
    // shorter, the more; with the sun look or without): over 1 a grazed patch reads lighter.
    stubbleLight: { value: 1, min: 0.5, max: 2, step: 0.01 },
    // Height in patches of patchSize metres, +- patch of it; lawnShare of the grass is lawn, its
    // blades lawnHeight of their height.
    patchSize: { value: 3.6, min: 0.2, max: 15, step: 0.1 },
    patch: { value: 0.5, min: 0, max: 0.9, step: 0.01 },
    lawnShare: { value: 0.25, min: 0, max: 1, step: 0.01 },
    lawnHeight: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    // ... and the taller patches thicker: density +- patchDensity of it with the height.
    patchDensity: { value: 0.35, min: 0, max: 0.9, step: 0.01 },
    // Down in the grass the thick patches are patchShade darker and the thin ones lighter (under 0:
    // the other way round, the tall patches lighter); lawns lawnLight lighter.
    patchShade: { value: -0.06, min: -0.6, max: 0.6, step: 0.01 },
    lawnLight: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    // The blades lean `lean` of their height towards leanAngle degrees (0 = right on screen,
    // 90 = towards the camera), each +- leanJitter of that and +- leanSpread degrees.
    lean: { value: 0.3, min: 0, max: 1.5, step: 0.01 },
    leanJitter: { value: 0.8, min: 0, max: 1, step: 0.01 },
    leanAngle: { value: 15, min: -180, max: 180, step: 1 },
    leanSpread: { value: 140, min: 0, max: 180, step: 1 },
    // Wind: the tips sway `wind` of the height along windAngle degrees, in waves (windWaves radians a metre) that
    // run at windSpeed (radians a second); gusts of gustSize metres make it up to `gust` stronger or weaker; and each
    // blade flutters by `flutter` of its height, flutterSpeed radians a second.
    wind: { value: 0.45, min: 0, max: 1, step: 0.005 },
    windWaves: { value: 1.1, min: 0, max: 3, step: 0.01 },
    windSpeed: { value: 2.5, min: 0, max: 8, step: 0.05 },
    windAngle: { value: 10, min: -180, max: 180, step: 1 },
    gustSize: { value: 5.5, min: 0.5, max: 30, step: 0.1 },
    gust: { value: 0.7, min: 0, max: 1, step: 0.01 },
    flutter: { value: 0.06, min: 0, max: 0.5, step: 0.005 },
    flutterSpeed: { value: 4.5, min: 0, max: 15, step: 0.1 },
    // Where a wave bends the blades over, their tips are up to windSheen lighter: the wind shows from afar.
    windSheen: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // Colour: the ground's at the root times footLight; the tip times tipLight and tipWarm of the
    // way to tipColor, taking over by height^tipCurve; each blade +- toneJitter brighter.
    footLight: { value: 1, min: 0.4, max: 1.5, step: 0.01 },
    tipLight: { value: 2.0, min: 0.5, max: 2.5, step: 0.01 },
    tipWarm: { value: 0.15, min: 0, max: 1, step: 0.01 },
    tipColor: { value: '#d6d878' },
    tipCurve: { value: 2.5, min: 0.2, max: 5, step: 0.05 },
    // The tips catch the light in patches of tipPatchSize metres: tipLight +- tipPatch of it, and
    // in the dullest patches tipDark of the blades keep a tip no lighter than their body.
    tipPatchSize: { value: 0.45, min: 0.2, max: 10, step: 0.05 },
    tipPatch: { value: 0.5, min: 0, max: 0.9, step: 0.01 },
    tipDark: { value: 0.5, min: 0, max: 1, step: 0.01 },
    toneJitter: { value: 0.13, min: 0, max: 0.4, step: 0.005 },
    // Now and then a tall pale ear: earShare of the blades, earTall times taller, from grade
    // earFrom, where the grass is fuller than earFull; its tip earColor.
    earShare: { value: 0.02, min: 0, max: 0.2, step: 0.001 },
    earTall: { value: 1.7, min: 1, max: 5, step: 0.05 },
    earFrom: { value: 2, min: 1, max: 4, step: 1 },
    earFull: { value: 0.7, min: 0, max: 1, step: 0.01 },
    earColor: { value: '#d4d88c' },
    // Share of the loop's light and of the flash after a paste the blades take.
    loopLight: { value: 1, min: 0, max: 3, step: 0.01 },
    flash: { value: 1, min: 0, max: 2, step: 0.01 },
    // The flowers (flowers.on) float at flowerLift of a full blade's height of their grade.
    flowerLift: { value: 0.9, min: 0, max: 2, step: 0.01 },
    // The edge of a cut breaks up as the meadow's own edge does, only narrower (the hole still
    // shows where it was cut): cutSoft of the way (0 = a clean knife line), the grass blurred over
    // cutWidth metres round the cut line, cutNoise of the edge's noise along it (grassCards.hole
    // is the share on a clean cut), cutSpecks of the grass specks scattered onto the soil past it.
    // A new cut is clean the moment it is cut and loosens over cutLoose seconds (0 = soft at once).
    cutSoft: { value: 1, min: 0, max: 1, step: 0.01 },
    cutWidth: { value: 0.5, min: 0.05, max: 2, step: 0.01 },
    cutNoise: { value: 0.45, min: 0, max: 2, step: 0.01 },
    cutSpecks: { value: 0.6, min: 0, max: 1, step: 0.01 },
    // The broken-up rim reaches into the hole as much as out of it; cutBite moves it back into the
    // grass (in edge value, 0.1 = about 0.1 m), so the soil left is about as big as what was cut.
    cutBite: { value: 0.1, min: -0.3, max: 0.5, step: 0.01 },
    // Along a cut the broken bits are finer than on the meadow's edge: the fine noise cutGrain
    // times finer, cutCoarse of the coarse noise.
    cutGrain: { value: 1.6, min: 0.5, max: 4, step: 0.05 },
    cutCoarse: { value: 0.6, min: 0, max: 2, step: 0.01 },
    // A piece laid on bare soil (and grass sown there) is lifted to a steep edge so a small shape
    // keeps its outline (grassCards.edgeLift*); inside that outline its grass thins out no faster
    // than patchSoft times the blur of cutWidth (higher = a harder rim, 0 = as lifted).
    patchSoft: { value: 2.5, min: 0, max: 8, step: 0.1 },
    cutLoose: { value: 0.5, min: 0, max: 3, step: 0.05 },
  },
  // --- Farm things on the edge of the paper (src/props/farm.ts): fences, a barn, a shed, small
  // things. Where each one stands is the table LAYOUTS in src/props/farm-layout.ts.
  scene: {
    // Which layout (?variant=scene=a|b|c|none): none = the trees alone.
    layout: option('b', ['none', 'a', 'b', 'c']),
    // Put this barn / shed in place of the layout's own, for comparing ('layout' = keep it).
    barn: option('layout', ['layout', 'barnA', 'barnRound', 'barnB']),
    shed: option('layout', ['layout', 'shed', 'shedRound']),
    // Every thing times this. The sizes below are heights in metres for a sheep about 1 m long
    // (where the models came from); ours are about 2 m long. Set on screen.
    scale: { value: 1.6, min: 0.3, max: 3, step: 0.01 },
    fenceSize: { value: 0.65, min: 0.2, max: 2, step: 0.01 },
    barnSize: { value: 2, min: 0.5, max: 6, step: 0.05 },
    shedSize: { value: 1.1, min: 0.3, max: 3, step: 0.01 },
    troughSize: { value: 0.41, min: 0.1, max: 1.5, step: 0.01 },
    barrelSize: { value: 0.9, min: 0.2, max: 2, step: 0.01 },
    scarecrowSize: { value: 1, min: 0.3, max: 3, step: 0.01 },
    signSize: { value: 0.9, min: 0.3, max: 2, step: 0.01 },
    milkCanSize: { value: 0.6, min: 0.2, max: 2, step: 0.01 },
    vaneSize: { value: 1, min: 0.3, max: 3, step: 0.01 },
    haySize: { value: 0.75, min: 0.2, max: 2, step: 0.01 },
    // Two fence segments overlap by this share of a segment, so their end posts sit on each other.
    fenceOverlap: { value: 0.135, min: 0, max: 0.4, step: 0.005 },
    // --- Colour. Only the models' colour picture is used (no normal or roughness maps), and it
    // is graded towards the game's colours: grey taken in (0 = as painted, 1 = grey), then a pull
    // towards `tint` at the same brightness, then brightness times `bright`.
    desat: { value: 0.4, min: 0, max: 1, step: 0.01 },
    tint: { value: '#a08c78' },
    tintMix: { value: 0.25, min: 0, max: 1, step: 0.01 },
    bright: { value: 0.93, min: 0.3, max: 2, step: 0.01 },
    // The three toon colours (src/props/toon.ts) multiply the graded colour: sunny, middle, shade.
    // A pale mauve shade, as the wool's; the sunny side a little under white, so it reads as
    // paper in the sun rather than a glossy highlight. Set on screen.
    light: { value: '#f6eee4' },
    mid: { value: '#ddd2d6' },
    dark: { value: '#b3a4b0' },
    // The models' own normals mixed with ones smoothed across every edge (0 = as made, 1 = all
    // smooth): low-poly posts otherwise show each face as a hard stripe in the three bands.
    smooth: { value: 1, min: 0, max: 1, step: 0.01 },
    // As tree.normalBlend: how much each thing is shaded as one round mass. And darker low
    // down (tree.under / underFrom / underTo; -1 = the foot, 1 = the top).
    round: { value: 0.3, min: 0, max: 1, step: 0.01 },
    under: { value: 0.25, min: 0, max: 1, step: 0.01 },
    underFrom: { value: -1, min: -1.5, max: 1.5, step: 0.01 },
    underTo: { value: -0.2, min: -1.5, max: 1.5, step: 0.01 },
    rampSoft: { value: 1, min: 0.1, max: 6, step: 0.05 },
    rampShift: { value: 0, min: -1, max: 1, step: 0.01 },
    // The paper they are cut from: fibres this strong (a share of the colour, either way),
    // specks this strong, fibres about grainSize metres long.
    grain: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    grainSpeck: { value: 0.04, min: 0, max: 0.4, step: 0.005 },
    grainSize: { value: 0.35, min: 0.02, max: 3, step: 0.01 },
    // Haystacks: puffs (src/props/puff.ts) in straw colours.
    hayLight: { value: '#e3c47e' },
    hayMid: { value: '#c9a764' },
    hayDark: { value: '#a1824f' },
    // --- The soft shadow under things that stand on the white paper (the ground's own shadow
    // stops at the paper's edge): the footprint plus shadowPad metres all round, swept the way the
    // shadows fall (light.azimuth / elevation) for shadowReach of the thing's shadow length, with a
    // soft edge of shadowSoft metres and its far end shadowFade weaker. It and the soil patch
    // below fade in, pixel by pixel, from shadowFrom to shadowTo metres outside the map's outline,
    // where the ground's own shadow and soil fade out into specks. Set on screen.
    shadow: { value: 0.85, min: 0, max: 1, step: 0.01 },
    // What the paper is multiplied by at full strength: the ground's shadow.color is bluer than
    // it looks on soil once it lies on white. Set on screen.
    shadowColor: { value: '#bcb2c4' },
    shadowPad: { value: 0.15, min: 0, max: 2, step: 0.01 },
    shadowReach: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    shadowSoft: { value: 0.6, min: 0.02, max: 2, step: 0.01 },
    shadowFade: { value: 0.5, min: 0, max: 1, step: 0.01 },
    shadowFrom: { value: -0.1, min: -1, max: 3, step: 0.05 },
    shadowTo: { value: 0.7, min: 0, max: 5, step: 0.05 },
    // ... and under the same things a patch of soil (soil.color) with a ragged, speckled edge like
    // the paper's, so they stand on ground: strength, metres round the foot, width of the ragged
    // edge (m), blotches of that edge per metre. Set on screen.
    patch: { value: 1, min: 0, max: 1, step: 0.01 },
    patchPad: { value: 0.3, min: 0, max: 2, step: 0.01 },
    patchBand: { value: 0.35, min: 0.02, max: 2, step: 0.01 },
    patchGrain: { value: 7, min: 1, max: 30, step: 0.5 },
    // Its ragged edge runs out in specks, as the map's own edge: one in each patchSpeck m cell,
    // patchSpeckSize of the cell across at the inner end. It fades in from patchFrom to patchTo m
    // outside the map's outline (inside: negative; deep enough that the map's own ragged edge,
    // which wanders in up to about 2 m, is under it whole), only turns paper into soil (soil and the
    // map's own specks under it stay as they are, so they run into it with no paper showing
    // between them), and never lies over grass.
    patchSpeck: { value: 0.07, min: 0.01, max: 0.5, step: 0.005 },
    patchSpeckSize: { value: 0.42, min: 0.05, max: 0.8, step: 0.01 },
    // The patch also covers patchBridge of the way from the thing back to the map's outline, so
    // the soil runs on from the map to the thing's foot (no strip of the map's own ragged edge,
    // paper showing through it, between them).
    patchBridge: { value: 1, min: 0, max: 1, step: 0.01 },
    patchFrom: { value: -2.2, min: -3, max: 3, step: 0.05 },
    patchTo: { value: -1.5, min: -3, max: 5, step: 0.05 },
    // When the models arrive the things grow in: over growTime s from growFrom of their size,
    // overshooting a little (growPop, 0 = none), each up to growSpread s later than the first.
    growTime: { value: 0.45, min: 0.05, max: 3, step: 0.01 },
    growFrom: { value: 0.2, min: 0, max: 1, step: 0.01 },
    growPop: { value: 1.4, min: 0, max: 4, step: 0.05 },
    growSpread: { value: 0.6, min: 0, max: 3, step: 0.01 },
  },
  // --- The seed shop (src/shop/**): a strip of three paper slots along the bottom of the sheet,
  // a bag of grass seed in each (grades 2, 3, 4) and a price tag under it. A click on a slot
  // pays in wool and puts the bag in the hand; a click on the ground sows it there. Sizes in
  // CSS pixels at a 1188 x 716 window (it scales with the window like the counter); times in
  // seconds. All start values, set on screen.
  shop: {
    // Which set of prices is used (?variant=prices=a|b|c): a cheap, b in between, c dear. Each
    // set is the price of a bag of grade 2, 3 and 4, in wool. The numbers come from the economy
    // run in tests/shop-economy.test.ts (minutes until a player can afford each bag).
    prices: option('b', ['a', 'b', 'c']),
    // Minutes for a player who shakes the two woolliest sheep bare every 45 s (bought in order
    // 2, 3, 4): a 2.3 / 5.3 / 10.5, b 3.8 / 10.5 / 20.3, c 6.8 / 18.0 / 35.3.
    a2: { value: 30, min: 1, max: 2000, step: 1 },
    a3: { value: 50, min: 1, max: 2000, step: 1 },
    a4: { value: 80, min: 1, max: 2000, step: 1 },
    b2: { value: 60, min: 1, max: 2000, step: 1 },
    b3: { value: 100, min: 1, max: 2000, step: 1 },
    b4: { value: 160, min: 1, max: 2000, step: 1 },
    c2: { value: 100, min: 1, max: 2000, step: 1 },
    c3: { value: 180, min: 1, max: 2000, step: 1 },
    c4: { value: 280, min: 1, max: 2000, step: 1 },
    // Sowing: a patch `sowRadius` m round the spot (the card grass thins its edge over
    // grassCards.edgeBlur, so a smaller one hardly shows on soil), its outline wobbling by
    // `sowWobble`; the grass starts `sowFull` full in the middle and `sowEdge` less at the rim:
    // short, shaped tufts at once (the card grass draws grass well under full as a flat blot),
    // full and showing its grade (colour, flowers, ears) within about 15 s, then spreading.
    sowRadius: { value: 1.8, min: 0.2, max: 3, step: 0.05 },
    sowWobble: { value: 0.2, min: 0, max: 0.5, step: 0.01 },
    sowFull: { value: 0.8, min: 0.02, max: 1, step: 0.01 },
    sowEdge: { value: 0.4, min: 0, max: 1, step: 0.01 },
    // A bag is only poured where it would change something: looked for on a sowStep m grid over
    // the patch, soil or lower grass, or grass of its grade or better missing more than sowRoom of
    // being full. Where nothing would, the bag shakes its head and stays in the hand.
    sowStep: { value: 0.15, min: 0.05, max: 1, step: 0.01 },
    sowRoom: { value: 0.02, min: 0, max: 0.5, step: 0.005 },
    // The strip: the slots' middles are `y` up from the window's bottom, `slot` across; each slot
    // with its tag is one piece, `gap` from the next; the bag fills `bag` of a slot; the slots
    // lean a little each (`lean` degrees at most).
    size: { value: 1, min: 0.4, max: 2.5, step: 0.01 },
    // ...and smaller in a narrow window, so the row stays `edge` CSS pixels clear of its sides.
    edge: { value: 16, min: 0, max: 100, step: 1 },
    y: { value: 62, min: 20, max: 400, step: 1 },
    slot: { value: 80, min: 24, max: 200, step: 1 },
    gap: { value: 18, min: 0, max: 120, step: 1 },
    bag: { value: 0.78, min: 0.3, max: 1.2, step: 0.01 },
    lean: { value: 3, min: 0, max: 15, step: 0.1 },
    // The price tag hangs at the slot's lower right: its middle `tagX` right of the slot's and
    // `tagY` below it, `tagWidth` long (the loop of string over the slot's corner), turned
    // `tagTurn` degrees; on it the wool icon and the price, in the counter's hand-written digits
    // (`priceDigit`: a digit's cell, as counter.digit; about six tenths of the counter's).
    tagX: { value: 68, min: -100, max: 160, step: 0.5 },
    tagY: { value: 26, min: -60, max: 120, step: 0.5 },
    tagWidth: { value: 100, min: 20, max: 240, step: 1 },
    tagTurn: { value: -3, min: -30, max: 30, step: 0.5 },
    priceDigit: { value: 26, min: 8, max: 80, step: 1 },
    priceIcon: { value: 18, min: 4, max: 60, step: 1 },
    ink: { value: '#3a2a33' },
    // Shadows on the sheet, as the counter's (offset, softness, strength).
    shadowX: { value: 2.5, min: -20, max: 20, step: 0.5 },
    shadowY: { value: 3.5, min: -20, max: 20, step: 0.5 },
    shadowSoft: { value: 1.6, min: 0, max: 5, step: 0.1 },
    shadow: { value: 0.38, min: 0, max: 1, step: 0.01 },
    // A slot that cannot be paid for yet: this share of its colour taken out (towards a warm
    // grey), a thin paper of `dimVeil` laid over it this thick, its price this much faded, and
    // its bag sunk a little into it.
    dimGrey: { value: 0.45, min: 0, max: 1, step: 0.01 },
    dimPale: { value: 0.36, min: 0, max: 1, step: 0.01 },
    dimVeil: { value: '#f2e6cf' },
    dimPrice: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // Bought: the slot pops (our bounce: turn radians, swell, over popTime) and the bag jumps
    // from it to the hand over `takeTime`. Turned away: the slot shakes its head `denyTurn`
    // radians, `denyRate` swings a second, over `denyTime`.
    popTime: { value: 0.42, min: 0.1, max: 1.5, step: 0.01 },
    popTurn: { value: 0.09, min: 0, max: 0.4, step: 0.005 },
    popSwell: { value: 0.1, min: 0, max: 0.4, step: 0.005 },
    takeTime: { value: 0.22, min: 0.05, max: 1, step: 0.01 },
    denyTime: { value: 0.36, min: 0.05, max: 1.5, step: 0.01 },
    denyTurn: { value: 0.14, min: 0, max: 0.5, step: 0.005 },
    denyRate: { value: 5.5, min: 1, max: 15, step: 0.1 },
    // The bag in the hand: this many pixels high, held this far right and down from the pointer,
    // leaning `handLean` degrees; it follows on a spring (rad/s) and swings with the hand's speed.
    handSize: { value: 62, min: 16, max: 160, step: 1 },
    handX: { value: 14, min: -60, max: 60, step: 0.5 },
    handY: { value: 22, min: -60, max: 80, step: 0.5 },
    handLean: { value: 10, min: -45, max: 45, step: 0.5 },
    handFollow: { value: 30, min: 2, max: 80, step: 1 },
    handSwing: { value: 0.0006, min: 0, max: 0.004, step: 0.0001 },
    // Sowing: the bag tips over (`pourTurn` degrees, over `pourTime`) and `seeds` seeds fall out onto the spot,
    // then the bag is gone; the ground there swells and fades in the grade's colour over `flashTime`.
    pourTime: { value: 0.42, min: 0.1, max: 1.5, step: 0.01 },
    pourTurn: { value: 120, min: 0, max: 180, step: 1 },
    seeds: { value: 16, min: 0, max: 60, step: 1 },
    seedSize: { value: 3.2, min: 0.5, max: 10, step: 0.1 },
    flashTime: { value: 1.6, min: 0.1, max: 3, step: 0.01 },
    flash: { value: 0.8, min: 0, max: 1, step: 0.01 },
    flash2: { value: '#c8ec7a' },
    flash3: { value: '#f6b9c4' },
    flash4: { value: '#f2d36b' },
    // ?dev=rich starts with this much wool.
    devRich: { value: 5000, min: 0, max: 100000, step: 100 },
  },
  // --- First-minute hints (src/guide): how to draw a loop on the grass, then how to shake a
  // sheep. No words: 'a' a paper hand shows it, 'b' a dashed loop lies on the grass and a paper
  // arrow sways over a sheep, 'c' the grass and the sheep beckon by themselves. ?variant=guide=
  // sets it (off under ?test=1 unless the address says otherwise). All picked by hand from
  // frame-by-frame recordings; times in seconds, sizes in CSS pixels or metres on the ground.
  guide: {
    kind: option('a', ['off', 'a', 'b', 'c']),
    // The first hint waits `first` s after the start; any hint waits until the mouse button has
    // been left alone `idle` s, and `next` s after the last one was learned.
    first: { value: 2.5, min: 0, max: 30, step: 0.1 },
    idle: { value: 3, min: 0, max: 20, step: 0.1 },
    next: { value: 1.2, min: 0, max: 10, step: 0.1 },
    // Fading in (with a pop: popTurn radians, popSwell of its size, over popTime) and out.
    fadeIn: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    fadeOut: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    // ...but out of the way in `yield` s as soon as the player presses.
    yield: { value: 0.12, min: 0.02, max: 1, step: 0.01 },
    popTime: { value: 0.45, min: 0.05, max: 1.5, step: 0.01 },
    popTurn: { value: 0.14, min: 0, max: 0.6, step: 0.01 },
    popSwell: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // The paper hand / scissors: size (times the pointer's 32 px; bigger than the pointer so it
    // reads as a showing hand, not the player's own), opacity, and the shade it throws on the
    // paper (offset, opacity), a soft mauve under the piece so a cream hand shows on a white
    // sheep: its colour and blur (texels of the 64 px picture). Both are inked thicker all round
    // (outlineWidth texels, in `outline`); the scissors' pale sticker edge takes the same ink and
    // their red handles go `brick` of the way down to a brick red.
    handScale: { value: 1.75, min: 0.5, max: 4, step: 0.05 },
    handOpacity: { value: 0.9, min: 0.1, max: 1, step: 0.01 },
    shadowX: { value: 2, min: -20, max: 20, step: 0.5 },
    shadowY: { value: 4, min: -20, max: 30, step: 0.5 },
    shadowOpacity: { value: 0.55, min: 0, max: 1, step: 0.01 },
    shadeColor: { value: '#6e5a8c' },
    shadeBlur: { value: 4, min: 0, max: 10, step: 0.1 },
    outline: { value: '#5d4b73' },
    outlineWidth: { value: 1.6, min: 0, max: 5, step: 0.1 },
    brick: { value: 1, min: 0, max: 1, step: 0.01 },
    // The loop shown on the grass: radius (m) and how uneven, kept sheepClear m from the sheep,
    // out of the bottom `bottom` of the picture (the shop strip) and the counter's corner.
    loopRadius: { value: 2.5, min: 0.6, max: 5, step: 0.05 },
    loopWobble: { value: 0.05, min: 0, max: 0.2, step: 0.005 },
    sheepClear: { value: 1.5, min: 0, max: 8, step: 0.1 },
    // ...and thingGap m from the rocks, bushes and fence (rocks.on), unless no spot can.
    thingGap: { value: 0.5, min: 0, max: 4, step: 0.05 },
    // A new spot every round; a sheep whose body comes within sheepInside m of the loop while it
    // is shown fades that round out (fadeOut) and the next starts on a new spot.
    sheepInside: { value: 0.2, min: -2, max: 3, step: 0.05 },
    bottom: { value: 0.17, min: 0, max: 0.4, step: 0.01 },
    minFull: { value: 0.7, min: 0, max: 1, step: 0.01 },
    // The shake is shown on the sheep with the most wool (full ones first; nearest the middle
    // among equals); none is shown until some sheep has at least sheepWool of a full fleece.
    sheepWool: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // 'a' over standing grass: the shown line is cut.overWidth times demoWidth wide, with an ink
    // edge (cut.lineColor) of demoRim of its half width (the player's own line: cut.overRim).
    // Picked on screen on the blade grass in full sun and in cloud shade (look=classic: 1 / 0.42,
    // the player's own line).
    demoWidth: { value: 1.4, min: 0.5, max: 3, step: 0.05 },
    demoRim: { value: 0.5, min: 0, max: 0.9, step: 0.01 },
    // 'a': the scissors come in over `approach`, draw the loop in `draw`, hold it closed for
    // `hold`, then rest `gap` before the next round.
    approach: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    draw: { value: 1.6, min: 0.3, max: 5, step: 0.05 },
    hold: { value: 1.1, min: 0, max: 3, step: 0.05 },
    gap: { value: 0.9, min: 0, max: 5, step: 0.05 },
    // ...and on letting go the grass inside washes pale this much (cut.previewColor), swelling once.
    wash: { value: 0.45, min: 0, max: 1, step: 0.01 },
    // Then a piece the shape of the loop (pieceColor, soil rim, pieceOpacity) comes up liftHeight m
    // liftAt s after letting go, over liftTime s, with our pop (liftTurn rad, liftSwell of its size);
    // its shadow (shadowColor) stays on the ground.
    liftAt: { value: 0.12, min: 0, max: 1, step: 0.01 },
    liftTime: { value: 0.35, min: 0.05, max: 1.5, step: 0.01 },
    liftHeight: { value: 1.1, min: 0, max: 2, step: 0.01 },
    liftTurn: { value: 0.1, min: 0, max: 0.6, step: 0.01 },
    liftSwell: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    pieceColor: { value: '#9cc653' },
    pieceOpacity: { value: 0.85, min: 0, max: 1, step: 0.01 },
    // The place it came from shows soil this much while it is up.
    holeOpacity: { value: 0.85, min: 0, max: 1, step: 0.01 },
    shadowColor: { value: '#2a2030' },
    // The dashed loop: width (m), colour, opacity; 'b': as bright as litOpacity when the player's
    // line comes within litNear m of it; its dashes creep along at crawl m/s.
    // 'a' draws the player's own line (the cut.* look); 'b' and 'c' this one, with an edge of
    // inkColor lineRim of its half width.
    lineWidth: { value: 0.32, min: 0.02, max: 0.6, step: 0.005 },
    lineColor: { value: '#fbf6df' },
    lineRim: { value: 0.42, min: 0, max: 0.9, step: 0.01 },
    lineOpacity: { value: 0.9, min: 0, max: 1, step: 0.01 },
    litOpacity: { value: 1, min: 0, max: 1, step: 0.01 },
    litNear: { value: 0.7, min: 0.1, max: 3, step: 0.05 },
    dash: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    dashGap: { value: 0.22, min: 0, max: 2, step: 0.01 },
    crawl: { value: 0.25, min: 0, max: 3, step: 0.01 },
    // The shake: the hand comes down on the sheep (`reach`), shuts, swings left and right
    // `swings` times (one swing `swing` s, swingPx across, leaning swingTurn rad), lets go, rests `rest`.
    reach: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    swings: { value: 3, min: 1, max: 6, step: 1 },
    swing: { value: 0.34, min: 0.1, max: 1.5, step: 0.01 },
    swingPx: { value: 46, min: 4, max: 120, step: 1 },
    swingTurn: { value: 0.3, min: 0, max: 1.2, step: 0.01 },
    rest: { value: 0.9, min: 0, max: 4, step: 0.05 },
    // Each swing end gives the sheep's wool a little pop of this size (1 = the merge pop).
    woolPop: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    // ...and one or two puffs (puffSize of wool.radius, puffOpacity) jump off and drift
    // puffDistance m towards the counter over puffLife s, fading. Only drawn: nothing is counted.
    puffSize: { value: 0.9, min: 0.1, max: 2, step: 0.01 },
    puffOpacity: { value: 0.85, min: 0, max: 1, step: 0.01 },
    puffDistance: { value: 1.4, min: 0, max: 5, step: 0.05 },
    puffLife: { value: 0.7, min: 0.1, max: 3, step: 0.05 },
    // The first level: carrying a sheep to the stand. The hand grips for dragGrip s, carries a paper
    // sheep (dragSheep px across, dragOpacity) over for dragCarry s along an arc dragArc px up (and
    // more the further it is), lets go over dragLetGo s.
    dragGrip: { value: 0.22, min: 0.02, max: 1, step: 0.01 },
    dragCarry: { value: 1.05, min: 0.2, max: 4, step: 0.05 },
    dragLetGo: { value: 0.35, min: 0.05, max: 2, step: 0.01 },
    dragArc: { value: 34, min: 0, max: 300, step: 1 },
    dragSheep: { value: 92, min: 16, max: 240, step: 1 },
    dragOpacity: { value: 0.88, min: 0, max: 1, step: 0.01 },
    // 'b': the paper arrow over the sheep (px long), how far it sways (px) and how fast (per s).
    arrowPx: { value: 46, min: 16, max: 120, step: 1 },
    arrowSway: { value: 10, min: 0, max: 40, step: 0.5 },
    arrowRate: { value: 1.4, min: 0.2, max: 5, step: 0.05 },
    arrowColor: { value: '#f7f1e3' },
    inkColor: { value: '#4a3d50' },
    // 'c': the grass beckons: a pale band on its edge swells `beckonSwell` m every `beckon` s;
    // the wool pops on the same beat; a small hand (smallPx) waves over the sheep.
    beckon: { value: 1.2, min: 0.3, max: 4, step: 0.05 },
    beckonSwell: { value: 0.35, min: 0, max: 2, step: 0.01 },
    bandWidth: { value: 0.35, min: 0.05, max: 1.5, step: 0.01 },
    bandOpacity: { value: 0.45, min: 0, max: 1, step: 0.01 },
    smallPx: { value: 38, min: 16, max: 100, step: 1 },
  },
  // --- The first level's first steps (src/guide/first.ts, src/guide/steps.ts): press a sheep and
  // keep the button down, shake it, buy a card. ?variant=tut=a|b|c|off: 'a' a ring to fill and a
  // hand that shows how, a word only when that was not enough; 'b' never a word; 'c' its words
  // from the first. Every number is a first value, picked from frame-by-frame recordings; nobody
  // has settled them. Times in seconds, sizes in CSS pixels.
  tut: {
    kind: option('a', ['off', 'a', 'b', 'c']),
    // The hand shows the whole of it by itself `first` s after the start if nothing was pressed,
    // and again whenever the mouse button has been left alone `idle` s.
    first: { value: 6, min: 0, max: 60, step: 0.5 },
    idle: { value: 4, min: 0, max: 30, step: 0.5 },
    // The paper hand, times the pointer's 32 px: it has to be seen across the whole meadow (the
    // older hints' is guide.handScale).
    hand: { value: 2.6, min: 0.5, max: 5, step: 0.05 },
    // A sheep kept in the hand this long: holding is learned (a slip of a click is not).
    holdSure: { value: 0.6, min: 0, max: 3, step: 0.05 },
    // The ring: its radius round the paper hand and round the player's own pointer; its band and
    // ink edge (shares of the radius), how many dashes, how uneven; its paper and what fills it.
    ringPx: { value: 56, min: 10, max: 160, step: 1 },
    pressPx: { value: 37, min: 10, max: 160, step: 1 },
    ringPaper: { value: '#fbf6df' },
    ringFill: { value: '#c9486a' },
    // The paper hand presses for `press` s while the ring fills (the game's own press is
    // sheepMotion.tapPress: shown slower, so it reads), lifts the paper sheep liftPx in `lift` s,
    // shakes it (guide.swings, guide.swing), lets go over letGo s and rests `rest` s.
    press: { value: 0.9, min: 0.2, max: 3, step: 0.05 },
    lift: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    liftPx: { value: 104, min: 0, max: 300, step: 1 },
    letGo: { value: 0.4, min: 0.05, max: 2, step: 0.01 },
    rest: { value: 1.1, min: 0, max: 5, step: 0.05 },
    sheepPx: { value: 124, min: 16, max: 300, step: 1 },
    // It swings swingPx from side to side.
    swingPx: { value: 70, min: 4, max: 200, step: 1 },
    // The wool it shakes off starts puffUp m over the sheep and is at the counter in puffFly s.
    puffUp: { value: 2.2, min: 0, max: 4, step: 0.05 },
    puffFly: { value: 0.85, min: 0.2, max: 3, step: 0.05 },
    // The slip with a word: its height and its paper.
    wordPx: { value: 48, min: 12, max: 120, step: 1 },
    wordPaper: { value: '#f7f1e3' },
    // A sheep in the hand and not shaken for swayWait s: an arrow swayUp px over the hand sways
    // swayPx to each side swayRate times a second; held swayWord s in all without a shake: the word.
    swayWait: { value: 1.2, min: 0, max: 10, step: 0.1 },
    swayWord: { value: 4, min: 0, max: 30, step: 0.5 },
    swayUp: { value: 84, min: 0, max: 300, step: 1 },
    swayPx: { value: 22, min: 0, max: 80, step: 1 },
    arrowPx: { value: 86, min: 16, max: 200, step: 1 },
    swayRate: { value: 1.6, min: 0.2, max: 5, step: 0.05 },
    // A card that could be paid for buyWait s: a hand comes in over pointIn s, presses it twice
    // and goes, every pointRound s.
    buyWait: { value: 5, min: 0, max: 60, step: 0.5 },
    pointIn: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    pointRound: { value: 2.4, min: 1, max: 8, step: 0.05 },
  },
  // --- "Here" (src/stations/beckon.ts, src/stations/thing.ts): what a thing on the meadow shows
  // while a sheep it would take is in the hand. Every number is a first value, picked from
  // frame-by-frame recordings; nobody has settled them. Metres and seconds. The ring's colours are
  // the first steps' (tut.ringPaper, tut.ringFill, guide.inkColor).
  beckon: {
    on: { value: 1, min: 0, max: 1, step: 1 },
    // The ring of dashes (the level's colour, an edge of paper): `margin` out from the thing's foot,
    // each dash `band` to each side of the line with `ink` of edge, one dash and its gap `dash` long (a dash is `duty` of that),
    // creeping round at `crawl` m/s, shown this strongly.
    margin: { value: 0.6, min: 0, max: 2, step: 0.01 },
    band: { value: 0.11, min: 0.01, max: 0.4, step: 0.005 },
    ink: { value: 0.06, min: 0, max: 0.2, step: 0.005 },
    dash: { value: 0.78, min: 0.1, max: 3, step: 0.01 },
    duty: { value: 0.56, min: 0.1, max: 1, step: 0.01 },
    crawl: { value: 0.55, min: 0, max: 4, step: 0.01 },
    opacity: { value: 0.96, min: 0, max: 1, step: 0.01 },
    // The ground between its foot and the ring is washed with the level's colour this much, times
    // overWash with the sheep held over it.
    wash: { value: 0.26, min: 0, max: 1, step: 0.01 },
    overWash: { value: 1.8, min: 0, max: 4, step: 0.05 },
    // Once every `beat` s the ring swells `swell` m and the thing hops `hop` m (in the air for `air`
    // of the beat). With the sheep held over it: no hop, the ring one whole band, `overSwell` m wider.
    beat: { value: 0.9, min: 0.2, max: 4, step: 0.01 },
    swell: { value: 0.12, min: 0, max: 1, step: 0.01 },
    hop: { value: 0.16, min: 0, max: 1, step: 0.01 },
    air: { value: 0.34, min: 0.05, max: 0.9, step: 0.01 },
    overSwell: { value: 0.1, min: 0, max: 1, step: 0.01 },
  },
  // --- The stamped cards and counters (src/stamp/**, ?variant=ui=stamp, the default; =old: as
  // before). Every number is a first value from the icon sheet's notes (worked out at 1600 x 900,
  // divided by 1.257 to counter pixels); nobody has settled them. Colours '#rrggbb'.
  stampui: {
    // each level's own colour: price strips, the band round a card under the pointer, arrows, hearts
    accent1: { value: '#c9486a' },
    accent2: { value: '#4d68b8' },
    accent3: { value: '#d6a02e' },
    ink: { value: '#3a2a33' },
    // (a little warmer than the icon sheet's #f5e9d5: nearer the sheet behind, still lifting off it)
    paper: { value: '#f0e2ca' },
    // a card there is not enough for: its paper, its strip, its thick edge
    paperShort: { value: '#e8decd' },
    stripShort: { value: '#d0c4b4' },
    edgeShort: { value: '#988a84' },
    shadowColor: { value: '#4a3d5c' },
    // a strip lighter than this is written on in ink, a darker one in the paper's colour
    inkOnLight: { value: 0.42, min: 0, max: 1, step: 0.01 },
    // the stamped frame: in from the edge, its width, its opacity, how uneven its ink is
    frameWidth: { value: 1.2, min: 0, max: 5, step: 0.1 },
    frameAlpha: { value: 0.84, min: 0, max: 1, step: 0.01 },
    frameUneven: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // a card there is not enough for: its pictures, frame, dots, the price on its strip (opacity), and
    // how far its arrows and hearts are mixed towards its paper
    shortIcon: { value: 0.36, min: 0, max: 1, step: 0.01 },
    // A card shown but not for sale yet (every card on show, ?variant=balance=new): the whole card
    // darkened this share towards the ink, its pictures this faint. First values, the simplest look.
    lockedDim: { value: 0.28, min: 0, max: 1, step: 0.01 },
    lockedIcon: { value: 0.25, min: 0, max: 1, step: 0.01 },
    shortFrame: { value: 0.41, min: 0, max: 1, step: 0.01 },
    shortDots: { value: 0.43, min: 0, max: 1, step: 0.01 },
    shortPrice: { value: 0.47, min: 0, max: 1, step: 0.01 },
    shortAccent: { value: 0.55, min: 0, max: 1, step: 0.01 },
    // the third level: the price there is not enough of (wool or cans) in this ink (?variant=l3short=faint: the ink faint instead)
    shortInk: { value: '#b8423a' },
    // A card pressed without enough for it (?variant=nobuy=shake, the default; =none: the turn as before):
    // it shakes its head, sideways nobuySway of its width and nobuyTurn radians with it, nobuyRate swings
    // a second, gone after nobuyTime s; the price there is not enough of flashes over the same time, a
    // patch of shortInk behind it up to nobuyFlash opacity, its figures in shortInk. All first values, nobody has settled them.
    nobuyTime: { value: 0.28, min: 0.05, max: 1, step: 0.01 },
    nobuySway: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    nobuyTurn: { value: 0.03, min: 0, max: 0.3, step: 0.005 },
    nobuyRate: { value: 6, min: 1, max: 15, step: 0.1 },
    nobuyFlash: { value: 0.32, min: 0, max: 1, step: 0.01 },
    // how much of a card there is not enough for its strip fills with the level's colour as the money comes in (0: none)
    shortFill: { value: 1, min: 0, max: 1, step: 0.01 },
    // a card at its top: the hollow strip's line, and the ink mixed into the level's colour for the line and the word
    maxLine: { value: 1.2, min: 0, max: 5, step: 0.1 },
    maxLineInk: { value: 0.25, min: 0, max: 1, step: 0.01 },
    maxWordInk: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // a thin wash of ink inside the hollow strip; the word's height (counter pixels) and how much its pen is widened, to weigh as the digits do
    maxWash: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    maxWord: { value: 15, min: 4, max: 40, step: 0.5 },
    maxWordBold: { value: 0.7, min: 0, max: 3, step: 0.05 },
    // the five states: where the face goes, its thick edge, its shadow (x, y right and down; blur; opacity)
    readyFaceX: { value: 0, min: -10, max: 10, step: 0.1 },
    readyFaceY: { value: 0, min: -10, max: 10, step: 0.1 },
    readyEdgeX: { value: 2.4, min: 0, max: 10, step: 0.1 },
    readyEdgeY: { value: 4, min: 0, max: 10, step: 0.1 },
    readyShadowX: { value: 3.2, min: -10, max: 20, step: 0.1 },
    readyShadowY: { value: 4.8, min: -10, max: 20, step: 0.1 },
    readyShadowBlur: { value: 4, min: 0, max: 20, step: 0.1 },
    readyShadow: { value: 0.34, min: 0, max: 1, step: 0.01 },
    hoverFaceX: { value: -1.6, min: -10, max: 10, step: 0.1 },
    hoverFaceY: { value: -3.2, min: -10, max: 10, step: 0.1 },
    hoverEdgeX: { value: 2.4, min: 0, max: 10, step: 0.1 },
    hoverEdgeY: { value: 4, min: 0, max: 10, step: 0.1 },
    hoverShadowX: { value: 6.4, min: -10, max: 20, step: 0.1 },
    hoverShadowY: { value: 9.5, min: -10, max: 20, step: 0.1 },
    hoverShadowBlur: { value: 6.4, min: 0, max: 20, step: 0.1 },
    hoverShadow: { value: 0.3, min: 0, max: 1, step: 0.01 },
    downFaceX: { value: 1.6, min: -10, max: 10, step: 0.1 },
    downFaceY: { value: 2.8, min: -10, max: 10, step: 0.1 },
    downEdgeX: { value: 0.8, min: 0, max: 10, step: 0.1 },
    downEdgeY: { value: 1.2, min: 0, max: 10, step: 0.1 },
    downShadowX: { value: 0.8, min: -10, max: 20, step: 0.1 },
    downShadowY: { value: 1.6, min: -10, max: 20, step: 0.1 },
    downShadowBlur: { value: 1.6, min: 0, max: 20, step: 0.1 },
    downShadow: { value: 0.4, min: 0, max: 1, step: 0.01 },
    shortFaceX: { value: 0, min: -10, max: 10, step: 0.1 },
    shortFaceY: { value: 0, min: -10, max: 10, step: 0.1 },
    shortEdgeX: { value: 2.4, min: 0, max: 10, step: 0.1 },
    shortEdgeY: { value: 4, min: 0, max: 10, step: 0.1 },
    shortShadowX: { value: 1.6, min: -10, max: 20, step: 0.1 },
    shortShadowY: { value: 2.4, min: -10, max: 20, step: 0.1 },
    shortShadowBlur: { value: 1.6, min: 0, max: 20, step: 0.1 },
    shortShadow: { value: 0.22, min: 0, max: 1, step: 0.01 },
    maxFaceX: { value: 1.2, min: -10, max: 10, step: 0.1 },
    maxFaceY: { value: 2, min: -10, max: 10, step: 0.1 },
    maxEdgeX: { value: 1.2, min: 0, max: 10, step: 0.1 },
    maxEdgeY: { value: 2, min: 0, max: 10, step: 0.1 },
    maxShadowX: { value: 1.6, min: -10, max: 20, step: 0.1 },
    maxShadowY: { value: 2.4, min: -10, max: 20, step: 0.1 },
    maxShadowBlur: { value: 1.6, min: 0, max: 20, step: 0.1 },
    maxShadow: { value: 0.22, min: 0, max: 1, step: 0.01 },
    // how fast a card goes from one state to the next (1 / s), the band round it under the pointer
    follow: { value: 22, min: 1, max: 80, step: 1 },
    ring: { value: 2, min: 0, max: 8, step: 0.1 },
    // the note over a card under the pointer: it shows at once, fading in over noteIn s; when the
    // pointer leaves it waits noteWait s and fades over noteOut s (as in the earlier game). Its
    // words' height, its padding, how far above the card it stands, the most it is across
    noteIn: { value: 0.16, min: 0, max: 1, step: 0.01 },
    noteWait: { value: 0.04, min: 0, max: 1, step: 0.01 },
    noteOut: { value: 0.12, min: 0, max: 1, step: 0.01 },
    noteText: { value: 15, min: 6, max: 40, step: 0.5 },
    notePadX: { value: 10, min: 0, max: 40, step: 0.5 },
    notePadY: { value: 7, min: 0, max: 40, step: 0.5 },
    noteUp: { value: 10, min: -40, max: 80, step: 0.5 },
    noteMost: { value: 260, min: 60, max: 600, step: 1 },
    // the first and second levels' cards (214 x 94 as before; the price strip is on the card now):
    // the corner cut off, the frame in from the edge, the gap between two cards
    cardCut: { value: 7.2, min: 0, max: 30, step: 0.1 },
    cardFrame: { value: 4.8, min: 0, max: 20, step: 0.1 },
    cardGap: { value: 16, min: 0, max: 100, step: 1 },
    // the level dots at the top left: from the left, from the top, a dot's size, from one to the next
    cardDotX: { value: 12.7, min: 0, max: 60, step: 0.1 },
    cardDotY: { value: 12, min: 0, max: 60, step: 0.1 },
    dot: { value: 5, min: 1, max: 20, step: 0.1 },
    dotGap: { value: 4, min: 0, max: 20, step: 0.1 },
    // the row of pictures: its middle down from the card's top; the thing in the middle (size, from
    // the left); the groups at the left and right (their middles from the left; one, two, four of
    // them: their sizes, how far apart); the arrow (size, from the left); the hearts (size, apart,
    // middle from the left, from the top); the grass cards (left, arrow, right); the last card's picture.
    // six (the milk bar's third level, three across and two down): initial values, by eye from the four's
    rowY: { value: 38, min: 0, max: 94, step: 0.5 },
    thing: { value: 57, min: 10, max: 120, step: 0.5 },
    thingX: { value: 94, min: 0, max: 214, step: 0.5 },
    leftX: { value: 38, min: 0, max: 214, step: 0.5 },
    rightX: { value: 174, min: 0, max: 214, step: 0.5 },
    one: { value: 48, min: 10, max: 100, step: 0.5 },
    two: { value: 37, min: 10, max: 100, step: 0.5 },
    twoApart: { value: 13.5, min: 0, max: 50, step: 0.5 },
    four: { value: 29, min: 10, max: 100, step: 0.5 },
    fourApartX: { value: 12.7, min: 0, max: 50, step: 0.1 },
    fourApartY: { value: 9.9, min: 0, max: 50, step: 0.1 },
    six: { value: 21, min: 10, max: 100, step: 0.5 },
    sixApartX: { value: 14.5, min: 0, max: 50, step: 0.1 },
    sixApartY: { value: 9, min: 0, max: 50, step: 0.1 },
    arrow: { value: 25.5, min: 5, max: 80, step: 0.5 },
    arrowX: { value: 134.5, min: 0, max: 214, step: 0.5 },
    heart: { value: 16, min: 4, max: 40, step: 0.5 },
    heartApart: { value: 12, min: 0, max: 40, step: 0.5 },
    heartX: { value: 67, min: 0, max: 214, step: 0.5 },
    heartY: { value: 14.3, min: 0, max: 94, step: 0.1 },
    grassLeft: { value: 62, min: 0, max: 214, step: 0.5 },
    grassArrow: { value: 107, min: 0, max: 214, step: 0.5 },
    grassRight: { value: 152, min: 0, max: 214, step: 0.5 },
    grass: { value: 48, min: 10, max: 100, step: 0.5 },
    alone: { value: 56, min: 10, max: 100, step: 0.5 },
    // one more of a thing, or more of it at once (CardPicture.more): the thing (from the left, size),
    // the word or the stamp by it (its middle from the left; the word's height, the stamp's size).
    // First values, by eye; nobody has set them.
    moreThingX: { value: 70, min: 0, max: 214, step: 0.5 },
    moreThing: { value: 58, min: 10, max: 120, step: 0.5 },
    moreX: { value: 160, min: 0, max: 214, step: 0.5 },
    moreWord: { value: 30, min: 6, max: 80, step: 0.5 },
    moreIcon: { value: 40, min: 6, max: 100, step: 0.5 },
    // the price strip: in from the sides, its top and foot down from the card's top; the digits' height, the wool's size
    stripIn: { value: 8, min: 0, max: 40, step: 0.5 },
    stripTop: { value: 64.4, min: 0, max: 94, step: 0.1 },
    stripFoot: { value: 86, min: 0, max: 94, step: 0.1 },
    digit: { value: 21.5, min: 5, max: 60, step: 0.5 },
    // the money's picture on a strip drawn this much bolder (its outline spread, counter pixels), to weigh as the digits do
    moneyBold: { value: 0.9, min: 0, max: 3, step: 0.05 },
    money: { value: 27, min: 5, max: 60, step: 0.5 },
    // The shelf (src/market/shelf.ts: every card on show, one for each thing, ?variant=balance=new):
    // from the window's bottom to the cards' middles (as the third level's row, l3Y), the free sheet
    // before the last card (the end of the level), and how long after its left neighbour each card
    // comes up at the start (s). First values.
    shelfY: { value: 62, min: 10, max: 300, step: 1 },
    shelfLastGap: { value: 30, min: 0, max: 120, step: 1 },
    shelfStagger: { value: 0.05, min: 0, max: 0.5, step: 0.01 },
    // A card whose turn has come (it was not for sale, now it is): it shakes a little, wakeTurn radians
    // and swelling by wakeSwell, over wakeTime s, its pictures hopping by wakeHop; its look goes over
    // at shadeFollow (1 / s). First values.
    wakeTime: { value: 0.4, min: 0.05, max: 1.5, step: 0.01 },
    wakeTurn: { value: 0.035, min: 0, max: 0.3, step: 0.005 },
    wakeSwell: { value: 0.08, min: 0, max: 0.5, step: 0.005 },
    wakeHop: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    shadeFollow: { value: 8, min: 1, max: 60, step: 0.5 },
    // A card not for sale yet (src/market/shade.ts), three looks. Each: the paper's colour and
    // opacity, its frame, its thick edge (colour, opacity), how much of a short card's shadow it
    // keeps, its pictures (colour, opacity; the last card's "?"), its strip (colour, opacity), its
    // price (colour, opacity), its dots, hatching. First values, set on screen.
    // dark (the default): the card's shadow on the sheet (its colour: the sheet under a card's shadow)
    shadeDarkPaper: { value: '#b9b0b1' },
    shadeDarkFill: { value: 1, min: 0, max: 1, step: 0.01 },
    shadeDarkFrame: { value: 0, min: 0, max: 1, step: 0.01 },
    shadeDarkEdge: { value: '#4a3d5c' },
    shadeDarkEdgeOn: { value: 0, min: 0, max: 1, step: 0.01 },
    shadeDarkShadow: { value: 0, min: 0, max: 1, step: 0.01 },
    shadeDarkIcon: { value: '#3a2a33' },
    shadeDarkIconOn: { value: 0.36, min: 0, max: 1, step: 0.01 },
    shadeDarkLastIconOn: { value: 0.5, min: 0, max: 1, step: 0.01 },
    shadeDarkStrip: { value: '#3a2a33' },
    shadeDarkStripOn: { value: 0.1, min: 0, max: 1, step: 0.01 },
    shadeDarkPrice: { value: '#3a2a33' },
    shadeDarkPriceOn: { value: 0.82, min: 0, max: 1, step: 0.01 },
    shadeDarkDots: { value: 0.45, min: 0, max: 1, step: 0.01 },
    shadeDarkHatch: { value: 0, min: 0, max: 1, step: 0.01 },
    // back: face down, the paper's hatched back
    shadeBackPaper: { value: '#d3c2a8' },
    shadeBackFill: { value: 1, min: 0, max: 1, step: 0.01 },
    shadeBackFrame: { value: 0.3, min: 0, max: 1, step: 0.01 },
    shadeBackEdge: { value: '#988a84' },
    shadeBackEdgeOn: { value: 1, min: 0, max: 1, step: 0.01 },
    shadeBackShadow: { value: 0.7, min: 0, max: 1, step: 0.01 },
    shadeBackIcon: { value: '#3a2a33' },
    shadeBackIconOn: { value: 0, min: 0, max: 1, step: 0.01 },
    shadeBackLastIconOn: { value: 0.45, min: 0, max: 1, step: 0.01 },
    shadeBackStrip: { value: '#e8decd' },
    shadeBackStripOn: { value: 1, min: 0, max: 1, step: 0.01 },
    shadeBackPrice: { value: '#3a2a33' },
    shadeBackPriceOn: { value: 0.85, min: 0, max: 1, step: 0.01 },
    shadeBackDots: { value: 0, min: 0, max: 1, step: 0.01 },
    shadeBackHatch: { value: 0.16, min: 0, max: 1, step: 0.01 },
    // pencil: pencilled in, a thin outline
    shadePencilPaper: { value: '#ece5d7' },
    shadePencilFill: { value: 1, min: 0, max: 1, step: 0.01 },
    shadePencilFrame: { value: 0.5, min: 0, max: 1, step: 0.01 },
    shadePencilEdge: { value: '#988a84' },
    shadePencilEdgeOn: { value: 0, min: 0, max: 1, step: 0.01 },
    shadePencilShadow: { value: 0, min: 0, max: 1, step: 0.01 },
    shadePencilIcon: { value: '#3a2a33' },
    shadePencilIconOn: { value: 0.22, min: 0, max: 1, step: 0.01 },
    shadePencilLastIconOn: { value: 0.3, min: 0, max: 1, step: 0.01 },
    shadePencilStrip: { value: '#d0c4b4' },
    shadePencilStripOn: { value: 0, min: 0, max: 1, step: 0.01 },
    shadePencilPrice: { value: '#3a2a33' },
    shadePencilPriceOn: { value: 0.75, min: 0, max: 1, step: 0.01 },
    shadePencilDots: { value: 0.3, min: 0, max: 1, step: 0.01 },
    shadePencilHatch: { value: 0, min: 0, max: 1, step: 0.01 },
    // the hatching's lines: from one to the next
    shadeHatchStep: { value: 7, min: 2, max: 30, step: 0.5 },
    // the third level's cards (78 x 80 as before): corner, frame, dots (from the top, centred), the
    // picture (size, its middle from the top), the strip (in, top, foot), digits, money
    // (94 high, not 80: the price is on the card now, in two rows, wool and cans; its top where the
    // old card's was, its foot lower, where the old tag hung)
    l3Height: { value: 94, min: 30, max: 200, step: 1 },
    l3Y: { value: 62, min: 10, max: 300, step: 1 },
    l3Cut: { value: 6.4, min: 0, max: 30, step: 0.1 },
    l3Frame: { value: 4, min: 0, max: 20, step: 0.1 },
    l3DotY: { value: 10.3, min: 0, max: 120, step: 0.1 },
    l3Icon: { value: 51, min: 10, max: 120, step: 0.5 },
    l3IconY: { value: 33.4, min: 0, max: 120, step: 0.1 },
    // with balance=new the card for one more line says how many more ("+1", "+2") by its picture: the
    // picture moved left by l3MoreShift, the word's middle l3MoreX right of the card's (78 wide), l3MoreWord high (first values, by eye)
    l3MoreShift: { value: 14, min: 0, max: 80, step: 0.5 },
    l3MoreX: { value: 17, min: 0, max: 120, step: 0.5 },
    l3MoreWord: { value: 17, min: 6, max: 80, step: 0.5 },
    // (and the picture this much smaller, to leave the word room on the narrow card)
    l3MoreIcon: { value: 0.6, min: 0.3, max: 1, step: 0.01 },
    l3StripIn: { value: 6.4, min: 0, max: 30, step: 0.1 },
    l3StripTop: { value: 60, min: 0, max: 120, step: 0.1 },
    l3StripFoot: { value: 88, min: 0, max: 120, step: 0.1 },
    l3Digit: { value: 10.5, min: 5, max: 40, step: 0.5 },
    l3Money: { value: 12.5, min: 5, max: 40, step: 0.5 },
    // the gap between the money's picture and its number, how far apart the two rows are
    l3RowGap: { value: 13, min: 4, max: 40, step: 0.5 },
    // the counters: height, corner, frame, the picture's size, the digits' height, how it leans
    // (degrees); the cans-a-minute counter: its height, picture, digits
    counterHeight: { value: 56, min: 20, max: 120, step: 0.5 },
    counterCut: { value: 7.2, min: 0, max: 30, step: 0.1 },
    counterFrame: { value: 4.8, min: 0, max: 20, step: 0.1 },
    counterIcon: { value: 49, min: 10, max: 120, step: 0.5 },
    counterDigit: { value: 36.6, min: 10, max: 120, step: 0.5 },
    counterTilt: { value: 1.2, min: -10, max: 10, step: 0.1 },
    // free sheet between the window's side and the ticket (no string to reach out now)
    counterX: { value: 26, min: 0, max: 200, step: 1 },
    // free paper beyond the picture and beyond the number, from the picture to the number
    counterPadIcon: { value: 9, min: 0, max: 60, step: 0.5 },
    counterPadNumber: { value: 14, min: 0, max: 60, step: 0.5 },
    counterGap: { value: 6, min: 0, max: 40, step: 0.5 },
    smallHeight: { value: 41, min: 10, max: 120, step: 0.5 },
    smallIcon: { value: 35, min: 10, max: 120, step: 0.5 },
    smallDigit: { value: 25.5, min: 5, max: 120, step: 0.5 },
  },
  // --- The first level's shop (src/market/**, only with ?dev=level1): paper cards along the bottom
  // of the sheet, at most two at once, each a little picture of what goes in and what comes out,
  // and a price tag. The order is the table src/market/order.ts. Sizes in CSS pixels at a 1188 x
  // 716 window (scaled with the window as the counter is); times in seconds.
  market: {
    // Prices, in puffs of wool (tests/level1-economy.test.ts: when three kinds of player can pay them).
    // Initial values from the balance run (tools/balance.mjs; the lambs at half a grown sheep's pace):
    // the first three cheap, so they come at 22, 28 and 32 s, on the wool of the three sheep the level
    // starts with; then the wait for their wool to grow back (about 45 s: no prices make it shorter),
    // then one about every 25 s, each a little dearer, the cloth dearest. A normal player is done in
    // about 300 s with 12 sheep (9 seeds), never more than 42 s with nothing to buy (the middle of
    // them). Before: 296 s, the cake's two first levels after 46 and 62 s of waiting.
    stand1: { value: 8, min: 1, max: 5000, step: 1 },
    house1: { value: 6, min: 1, max: 5000, step: 1 },
    cake1: { value: 3, min: 1, max: 5000, step: 1 },
    stand2: { value: 4, min: 1, max: 5000, step: 1 },
    grass2: { value: 6, min: 1, max: 5000, step: 1 },
    cake2: { value: 8, min: 1, max: 5000, step: 1 },
    house2: { value: 7, min: 1, max: 5000, step: 1 },
    stand3: { value: 7, min: 1, max: 5000, step: 1 },
    grass3: { value: 9, min: 1, max: 5000, step: 1 },
    cake3: { value: 8, min: 1, max: 5000, step: 1 },
    house3: { value: 10, min: 1, max: 5000, step: 1 },
    cloth: { value: 13, min: 1, max: 5000, step: 1 },
    // How fast the first level goes (src/market/pace.ts): these replace the game's own numbers there
    // (which, is the table PACE). Off: the game's own.
    pace: { value: true },
    paceEat: { value: 3, min: 0, max: 3, step: 0.01 },
    paceMouth: { value: 0.95, min: 0.05, max: 2, step: 0.01 },
    paceScatter: { value: 1.1, min: 0, max: 2, step: 0.01 },
    paceRagged: { value: 0.5, min: 0, max: 1, step: 0.01 },
    paceLeave: { value: 0.35, min: 0, max: 1, step: 0.01 },
    paceStep: { value: 1.4, min: 0, max: 2, step: 0.01 },
    paceStepTime: { value: 1.3, min: 0.1, max: 3, step: 0.05 },
    paceBitesMin: { value: 4, min: 1, max: 10, step: 1 },
    paceBitesMax: { value: 5, min: 1, max: 10, step: 1 },
    paceLook: { value: 0.6, min: 0, max: 1, step: 0.01 },
    paceForage: { value: 24, min: 0, max: 40, step: 0.5 },
    paceForageFull: { value: 0.75, min: 0, max: 1, step: 0.01 },
    paceForagePace: { value: 1, min: 0.3, max: 6, step: 0.05 },
    paceHard: { value: 0.8, min: 0, max: 4, step: 0.05 },
    paceThingSoft: { value: 1.5, min: 0, max: 8, step: 0.05 },
    paceWays: { value: 1, min: 0, max: 1, step: 1 },
    // The sheep there keep off each other by all their wool and by what they are drawn as (sheep.outlineCoat, sheep.drawn). Start values.
    paceOutlineCoat: { value: 1, min: 0, max: 1.2, step: 0.05 },
    paceDrawn: { value: true },
    paceTripMind: { value: 0.1, min: 0, max: 1, step: 0.05 },
    paceStillMind: { value: 0.4, min: 0, max: 1, step: 0.05 },
    paceSolidMind: { value: 1, min: 0, max: 1, step: 0.05 },
    paceSolidRoom: { value: 0.4, min: 0, max: 1, step: 0.05 },
    paceStrollHeld: { value: 3, min: 0, max: 10, step: 0.25 },
    paceTripHeld: { value: 4, min: 0, max: 10, step: 0.25 },
    paceForageWide: { value: 0.5, min: 0, max: 2, step: 0.05 },
    paceSettle: { value: 3, min: 0, max: 8, step: 1 },
    paceSettleSlop: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    paceSettleMost: { value: 0.4, min: 0, max: 3, step: 0.05 },
    paceWallSlide: { value: 1, min: 0, max: 1, step: 1 },
    paceMakeDo: { value: 12, min: 0, max: 30, step: 0.1 },
    paceShortAt: { value: 0.4, min: 0, max: 1, step: 0.01 },
    paceFood2: { value: 1.2, min: 0, max: 5, step: 0.05 },
    paceFood3: { value: 1.4, min: 0, max: 5, step: 0.05 },
    paceBare: { value: 0.18, min: 0, max: 1, step: 0.01 },
    paceShort: { value: 1, min: 0, max: 1, step: 0.01 },
    paceSeed: { value: 0, min: 0, max: 4, step: 0.05 },
    pacePerFood: { value: 0.5, min: 0, max: 10, step: 0.05 },
    // Seconds for grass to grow from nothing to full (short to tall: 0.6 of it), and from soil to short (first values).
    paceRegrow: { value: 300, min: 2, max: 1800, step: 1 },
    paceRegrowBare: { value: 90, min: 0, max: 3000, step: 5 },
    paceSpread: { value: 0, min: 0, max: 10, step: 0.05 },
    paceSized: { value: true },
    paceEdgeBlur: { value: 1.6, min: 0.05, max: 3, step: 0.01 },
    paceEdgeCoarse: { value: 0.8, min: 0, max: 2, step: 0.01 },
    paceEdgeFreq: { value: 6.5, min: 0.5, max: 30, step: 0.1 },
    paceEdgePatch: { value: 0, min: 0, max: 8, step: 0.1 },
    // Flowers per square metre at each grade (a third of what the game's own come to: counted, 3.0, 7.9 and 11.7 a
    // square metre there, 1.0, 2.6 and 3.9 here), and how they stand (flowers.mix).
    paceFlowers1: { value: 0.85, min: 0, max: 60, step: 0.01 },
    paceFlowers2: { value: 2.2, min: 0, max: 60, step: 0.01 },
    paceFlowers3: { value: 3.33, min: 0, max: 60, step: 0.01 },
    paceFlowersMix: option('small-drifts', ['own', 'even', 'small', 'drifts', 'small-drifts']),
    // (a lamb's: initial 4, down from 6.5 to make up for its slower walk, half a grown sheep's: it grows
    // up by itself in about as long as before, 132 s -> 82 s in 6 flocks, 72 s before the walk changed)
    paceLambFood: { value: 4, min: 0, max: 100, step: 0.1 },
    paceTeenFood: { value: 26, min: 0, max: 100, step: 0.1 },
    // A card shows (a grey outline, with a bar that fills) once there is this share of its price.
    reveal: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // The last card only comes once there is clearly too little grass: no more than tallLeft of it at
    // least tallFull full; or when nothing else has been left to buy for clothWait seconds.
    tallLeft: { value: 0.52, min: 0, max: 1, step: 0.01 },
    tallFull: { value: 0.65, min: 0, max: 1, step: 0.01 },
    clothWait: { value: 25, min: 0, max: 300, step: 1 },
    // The cards: their middles `y` up from the window's bottom, `width` x `height`, `gap` between a
    // card with its tag and the next, leaning up to `lean` degrees. Never closer than `edge` to the window's sides.
    size: { value: 1, min: 0.4, max: 2.5, step: 0.01 },
    edge: { value: 14, min: 0, max: 100, step: 1 },
    y: { value: 64, min: 20, max: 400, step: 1 },
    width: { value: 214, min: 60, max: 400, step: 1 },
    height: { value: 94, min: 30, max: 240, step: 1 },
    gap: { value: 24, min: 0, max: 160, step: 1 },
    lean: { value: 1.8, min: 0, max: 15, step: 0.1 },
    // The little pictures: `icon` across, the thing in the middle `thing` (thingX right of it), the arrow `arrow`, the
    // two sides `side` from the middle. Several of one: each this much smaller, this far apart (shares of a picture).
    icon: { value: 54, min: 8, max: 160, step: 1 },
    thing: { value: 62, min: 8, max: 160, step: 1 },
    arrow: { value: 24, min: 0, max: 80, step: 0.5 },
    thingX: { value: -7, min: -80, max: 80, step: 0.5 },
    side: { value: 64, min: 0, max: 160, step: 0.5 },
    few: { value: 0.84, min: 0.2, max: 1, step: 0.01 },
    many: { value: 0.66, min: 0.2, max: 1, step: 0.01 },
    apart: { value: 0.46, min: 0, max: 1.5, step: 0.01 },
    // The hearts over the left side (shares of a picture): how big each, how far up; the pictures under them this much lower.
    mark: { value: 0.52, min: 0.1, max: 1.5, step: 0.01 },
    markUp: { value: 0.4, min: -1, max: 1.5, step: 0.01 },
    markDown: { value: 0.18, min: -0.5, max: 1, step: 0.01 },
    lift: { value: 6, min: -40, max: 40, step: 0.5 },
    // The price tag at the card's lower right: its middle from the card's, its length, its turn (degrees), the digits and the wool on it.
    tagX: { value: 138, min: -200, max: 300, step: 0.5 },
    tagY: { value: 30, min: -100, max: 160, step: 0.5 },
    tagWidth: { value: 124, min: 20, max: 300, step: 1 },
    tagTurn: { value: -4, min: -30, max: 30, step: 0.5 },
    digit: { value: 36, min: 8, max: 80, step: 1 },
    wool: { value: 24, min: 4, max: 60, step: 1 },
    ink: { value: '#3a2a33' },
    // The bar along the card's foot that fills as wool comes in: a twisted cord in the tags' red
    // and white over a pale groove. Its length, thickness, how far right of the middle and up from the card's foot, a twist's length.
    barWidth: { value: 178, min: 20, max: 400, step: 1 },
    barHeight: { value: 9, min: 2, max: 30, step: 0.5 },
    barX: { value: -4, min: -100, max: 100, step: 0.5 },
    barUp: { value: 15, min: -20, max: 80, step: 0.5 },
    barTwist: { value: 11, min: 3, max: 40, step: 0.5 },
    barRed: { value: '#cf4a40' },
    barWhite: { value: '#f6ead3' },
    barGroove: { value: '#a98e74' },
    barFollow: { value: 9, min: 1, max: 40, step: 0.5 },
    // Saving up: the pictures are outlines in `outline`, the card loses `dimGrey` of its colour and
    // has `dimPale` of thin paper (`veil`) over it; the price stays in full ink.
    outline: { value: '#9c8775' },
    outlineShow: { value: 0.85, min: 0, max: 1, step: 0.01 },
    dimGrey: { value: 0.5, min: 0, max: 1, step: 0.01 },
    dimPale: { value: 0.1, min: 0, max: 1, step: 0.01 },
    veil: { value: '#d9c7ad' },
    // It can be paid for: it lights up with a pop (turn radians, swell, over popTime), stands `raise`
    // px higher, in `lit` (a tint on the paper, times litGain, and litPale of thin paper in litVeil), and pops a little (beckonSwell) every `beckon` s.
    popTime: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    popTurn: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    popSwell: { value: 0.16, min: 0, max: 0.5, step: 0.005 },
    raise: { value: 7, min: 0, max: 40, step: 0.5 },
    lit: { value: '#fffaf1' },
    litGain: { value: 1.07, min: 0.5, max: 2, step: 0.01 },
    litVeil: { value: '#fff9ea' },
    litPale: { value: 0.2, min: 0, max: 1, step: 0.01 },
    beckon: { value: 3.2, min: 0.5, max: 30, step: 0.1 },
    beckonSwell: { value: 0.05, min: 0, max: 0.4, step: 0.005 },
    // It comes up from under the sheet's edge over `rise`, going `riseOver` past.
    rise: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    riseOver: { value: 1.9, min: 0, max: 5, step: 0.05 },
    // Bought: a stamp comes down on it from stampFrom times its size over stampDown, presses it by
    // stampSquash, stays stampStay, then the card tips off the sheet over `leave`.
    stamp: { value: 74, min: 10, max: 200, step: 1 },
    stampFrom: { value: 2.3, min: 1, max: 6, step: 0.05 },
    stampDown: { value: 0.09, min: 0.02, max: 0.5, step: 0.005 },
    stampSquash: { value: 0.13, min: 0, max: 0.5, step: 0.005 },
    stampStay: { value: 0.5, min: 0, max: 3, step: 0.01 },
    stampColor: { value: '#c23f3a' },
    leave: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    // Better grass: swept over the whole meadow from the right in sweepTime, its front straying sweepRagged m.
    sweepTime: { value: 1.7, min: 0.05, max: 10, step: 0.05 },
    sweepRagged: { value: 1.5, min: 0, max: 5, step: 0.05 },
    // What is seen of it comes in softly behind the front: at any spot the better grass shows over
    // sweepFade s (0: at once, with the front's own edge, as it was), along a line that wanders
    // sweepWander m. First values, picked from frame-by-frame recordings; nobody has settled them.
    sweepFade: { value: 0.9, min: 0, max: 5, step: 0.05 },
    sweepWander: { value: 3, min: 0, max: 15, step: 0.1 },
    // Behind the front a wave sweepWave m long: the flowers grow up in it and go past their size
    // (sweepPop: 0 = they are just there), petals are
    // thrown up (so many a second, so high, this big, metres), and a sheep it passes pops its wool by sweepSheep.
    sweepWave: { value: 4, min: 0.2, max: 15, step: 0.1 },
    sweepPop: { value: 1, min: 0, max: 1, step: 0.01 },
    petals: { value: 210, min: 0, max: 600, step: 5 },
    petalHeight: { value: 1.5, min: 0, max: 5, step: 0.05 },
    petalSize: { value: 0.3, min: 0.02, max: 1, step: 0.01 },
    petalLife: { value: 0.9, min: 0.1, max: 4, step: 0.05 },
    sweepSheep: { value: 0.8, min: 0, max: 1.5, step: 0.01 },
    // Not enough wool: it shakes its head.
    denyTime: { value: 0.36, min: 0.05, max: 1.5, step: 0.01 },
    denyTurn: { value: 0.09, min: 0, max: 0.5, step: 0.005 },
    denyRate: { value: 5.5, min: 1, max: 15, step: 0.1 },
    // Shadows on the sheet.
    shadowX: { value: 3, min: -20, max: 20, step: 0.5 },
    shadowY: { value: 4.5, min: -20, max: 20, step: 0.5 },
    shadowSoft: { value: 1.6, min: 0, max: 5, step: 0.1 },
    shadow: { value: 0.42, min: 0, max: 1, step: 0.01 },
  },
  // --- The levels' numbers for fewer, bigger purchases (?variant=balance=new, the default; old:
  // the numbers above as they were, src/market/balance.ts). Prices in puffs of wool. All first
  // values, from the plain-Node runs of a person playing (tests/human-run.test.ts): nobody has set
  // them by playing yet.
  balance: {
    // The first level: the stand, the house and the cake at their first and their last level, the
    // grass once (at its best), the "?". Its card order is src/market/order.ts ORDER_NEW.
    stand1: { value: 5, min: 1, max: 5000, step: 1 },
    house1: { value: 8, min: 1, max: 5000, step: 1 },
    cake1: { value: 9, min: 1, max: 5000, step: 1 },
    house3: { value: 11, min: 1, max: 5000, step: 1 },
    grass3: { value: 20, min: 1, max: 5000, step: 1 },
    cake3: { value: 56, min: 1, max: 5000, step: 1 },
    stand3: { value: 36, min: 1, max: 5000, step: 1 },
    cloth: { value: 85, min: 1, max: 5000, step: 1 },
    // Wool for what a sheep eats on the first level (market.pacePerFood, which it replaces, is 0.5):
    // a shorn sheep is full again in about 46 s, not 65.
    perFood1: { value: 0.7, min: 0, max: 10, step: 0.05 },
    // Food on the best grass, times the first grade's (market.paceFood3, 1.4): bought at once, the big jump.
    food3: { value: 2.6, min: 0, max: 5, step: 0.05 },
    // The most sheep on the first level (level1.most, 24).
    most1: { value: 50, min: 3, max: 60, step: 1 },
    // The second level (come from the first: its cart, machine and milk bar at their first level
    // come along): a second trough, a second cart, the milk bar once (two bottles to six), a second
    // machine, a third trough and cart, the "?". Its card order is src/market/balance.ts ORDER2_NEW_IDS.
    // Set for a person who leaves the shearing to the carts once there are some (about 8.5 minutes,
    // never two minutes without a card to buy); one who still shakes sheep by hand half the time is
    // done in about 6, all the time about 5.5 (tests/human-play.ts, HUMAN_HANDS2).
    trough2: { value: 17, min: 1, max: 5000, step: 1 },
    shear2: { value: 20, min: 1, max: 5000, step: 1 },
    milk3: { value: 42, min: 1, max: 5000, step: 1 },
    clone2: { value: 60, min: 1, max: 5000, step: 1 },
    trough3: { value: 80, min: 1, max: 5000, step: 1 },
    shear3: { value: 96, min: 1, max: 5000, step: 1 },
    belt: { value: 110, min: 1, max: 5000, step: 1 },
    // The third level (each one put on level3.<the rest of its name> as the page is set up, ./
    // src/market/balance.ts BALANCE3): ten purchases. Two more lines, the cloning machine's three
    // levels (a lamb every 3.5, 1.62, 0.73 s), the whole line's speed once (x0.7), a bigger truck
    // twice (wool 4, 8, 14; cans 4, 6, 12: no more than the back has places) that also comes more often (every 16, 12, 6 s; the trucks' coming
    // is not sold on its own), the stores as big as their second level from the start (none to
    // buy), the spray, the needle, the "?". Prices: the van wool only, the lorry cans only; the rest
    // both. First values from the person's runs (tests/human-play.ts newLevel3), nobody has set them by playing.
    l3cloneEvery1: { value: 3.5, min: 0.05, max: 10, step: 0.01 },
    l3cloneEvery2: { value: 1.62, min: 0.05, max: 10, step: 0.01 },
    l3cloneEvery3: { value: 0.73, min: 0.05, max: 10, step: 0.01 },
    l3woolStoreCap1: { value: 20, min: 1, max: 200, step: 1 },
    l3canStoreCap1: { value: 16, min: 1, max: 200, step: 1 },
    l3truckEvery1: { value: 16, min: 1, max: 60, step: 0.5 },
    l3truckEvery2: { value: 12, min: 1, max: 60, step: 0.5 },
    l3truckEvery3: { value: 6, min: 1, max: 60, step: 0.5 },
    l3woolTruckCap1: { value: 4, min: 1, max: 40, step: 1 },
    l3woolTruckCap2: { value: 8, min: 1, max: 40, step: 1 },
    l3woolTruckCap3: { value: 14, min: 1, max: 40, step: 1 },
    l3canTruckCap1: { value: 4, min: 1, max: 40, step: 1 },
    l3canTruckCap2: { value: 6, min: 1, max: 40, step: 1 },
    l3canTruckCap3: { value: 12, min: 1, max: 40, step: 1 },
    l3speed2: { value: 0.7, min: 0.1, max: 1, step: 0.01 },
    l3linesWool2: { value: 7, min: 0, max: 10000, step: 1 },
    l3linesCans2: { value: 5, min: 0, max: 10000, step: 1 },
    l3cloneWool2: { value: 7, min: 0, max: 10000, step: 1 },
    l3cloneCans2: { value: 8, min: 0, max: 10000, step: 1 },
    l3truckSizeWool2: { value: 8, min: 0, max: 10000, step: 1 },
    l3truckSizeCans2: { value: 0, min: 0, max: 10000, step: 1 },
    l3linesWool3: { value: 11, min: 0, max: 10000, step: 1 },
    l3linesCans3: { value: 13, min: 0, max: 10000, step: 1 },
    l3cloneWool3: { value: 18, min: 0, max: 10000, step: 1 },
    l3cloneCans3: { value: 14, min: 0, max: 10000, step: 1 },
    l3speedWool2: { value: 36, min: 0, max: 10000, step: 1 },
    l3speedCans2: { value: 44, min: 0, max: 10000, step: 1 },
    l3truckSizeWool3: { value: 0, min: 0, max: 10000, step: 1 },
    l3truckSizeCans3: { value: 56, min: 0, max: 10000, step: 1 },
    l3sprayThickWool2: { value: 92, min: 0, max: 10000, step: 1 },
    l3sprayThickCans2: { value: 112, min: 0, max: 10000, step: 1 },
    l3needleDoseWool2: { value: 199, min: 0, max: 10000, step: 1 },
    l3needleDoseCans2: { value: 112, min: 0, max: 10000, step: 1 },
    l3askWool: { value: 215, min: 0, max: 10000, step: 1 },
    l3askCans: { value: 215, min: 0, max: 10000, step: 1 },
  },
  // --- A second colour grade to put beside the one the game has now (?variant=look=soft, or
  // kind here). 'now' leaves every colour as it is; 'soft' lays the values below over the soil,
  // grass and sheep keys they name (and back to their defaults on 'now'), and turns on the soil's
  // big shading and the grass colour's wider blend, which only 'soft' uses. src/world/palette.ts.
  look: {
    kind: option('now', ['now', 'soft']),
    // The soil about a fifth less saturated, towards a cream ochre (soil.color and its patches),
    // its brush strokes in stronger contrast (soil.strokeLight / strokeDark / strokeStrength) so
    // the fibre shows in the whole picture too.
    soilColor: { value: '#b8916a' },
    soilDark: { value: '#a1805f' },
    soilLight: { value: '#d0b38c' },
    soilPatchStrength: { value: 0.8, min: 0, max: 1, step: 0.01 },
    soilStrokeLight: { value: '#cfae86' },
    soilStrokeDark: { value: '#9c7a5a' },
    soilStrokeStrength: { value: 1.3, min: 0, max: 4, step: 0.05 },
    // Big light and dark on the soil: next to the grass it is multiplied towards nearGrass (a
    // mauve brown), up to nearGrassStrength; towards the paper's ragged edge, over edgeWidth m,
    // it is lifted towards edgeLift (cream), up to edgeLiftStrength.
    nearGrass: { value: '#c9aeb0' },
    nearGrassStrength: { value: 0.5, min: 0, max: 1, step: 0.01 },
    edgeLift: { value: '#e4cfaa' },
    edgeLiftStrength: { value: 0.3, min: 0, max: 1, step: 0.01 },
    edgeWidth: { value: 2.5, min: 0.2, max: 10, step: 0.1 },
    // The ground under grass of grade 2 to 4 (grassCards.base2..4): only a step deeper than grade 1,
    // the same warm yellow green (the grades tell apart by their tufts and flowers); and the
    // colour of one grade runs into the next over this many metres more.
    grassBase2: { value: '#76a042' },
    grassBase3: { value: '#749d40' },
    grassBase4: { value: '#7a9e3e' },
    grassBlend: { value: 0.6, min: 0, max: 2, step: 0.05 },
    // The sheep's face, ears' dark and legs: a deep aubergine instead of black (sheepLook.head / leg).
    sheepHead: { value: '#3a2a45' },
    sheepLeg: { value: '#3a2a45' },
    // The middle seed bag (grade 3, a little more sugary than the rest): this share of its colour out.
    bag3Grey: { value: 0.12, min: 0, max: 1, step: 0.01 },
  },
  // --- A clear sun and big shade (src/world/sun.ts; on by default, ?variant=sun=off). Off, none of
  // this is read and the picture is the one above. On, it lays azimuth / elevation / highStrength
  // over light.* and shadow.*, so trees, things, sheep and clouds all turn to the same sun and
  // their shadows grow long; grass and soil get one colour in the sun and another in the shade
  // (not a darker copy), and big soft cloud shadows drift slowly over the whole map.
  // First values set by eye: the sun high behind the map, shadows falling towards the camera;
  // tuned further on screen.
  sun: {
    on: { value: true },
    // As light.azimuth / light.elevation: the way shadows fall (0 = right on screen, 90 = towards
    // the camera) and the height of the sun. Lower = longer shadows (a thing's shadow is
    // 1 / tan(elevation) times as long as it is high: 40 -> 1.2).
    azimuth: { value: 62, min: -180, max: 180, step: 1 },
    elevation: { value: 40, min: 5, max: 90, step: 1 },
    // Laid over shadow.soft / shadow.stretch: how soft the edges of the shadows of trees, things
    // and sheep are (metres) and how much softer their far end is.
    shadowSoft: { value: 1.1, min: 0, max: 2, step: 0.01 },
    shadowStretch: { value: 1.3, min: 0.25, max: 4, step: 0.05 },
    // --- Grass in the sun: lifted and warmed (multiplied by litColor times litGain, then litAdd
    // laid on top litAddStrength strong, linear): a pale yellow green.
    litColor: { value: '#f2ffc8' },
    litGain: { value: 1.22, min: 0.3, max: 2, step: 0.01 },
    litAdd: { value: '#4a6a18' },
    litAddStrength: { value: 0.1, min: 0, max: 1, step: 0.01 },
    // Grass in the shade: darker and cooler (multiplied by shadeColor times shadeGain, then
    // shadeAdd laid on top shadeAddStrength strong): blue green, not a darker green.
    shadeColor: { value: '#5f9fd0' },
    shadeGain: { value: 0.6, min: 0, max: 2, step: 0.01 },
    shadeAdd: { value: '#0e5a70' },
    shadeAddStrength: { value: 0.44, min: 0, max: 1, step: 0.01 },
    // How much of that added colour the shadow of a sheep, a tree or a thing takes on grass; a
    // cloud's shadow takes all of it. Less = a small shadow reads as a deeper shade of the grass
    // under it, not as a pool of blue green.
    thingShadeAdd: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // How much of the shade (its colour, multiplied and added) grass grazed short takes, the
    // shorter the less: 1 = as any grass, 0 = stubble keeps its own pale colour in a shadow, so a
    // grazed patch can be told under a cloud too. Grass and the ground under it alike.
    grazedShade: { value: 0.65, min: 0, max: 1, step: 0.01 },
    // The light that runs out of a piece just laid down (and the flash of a hole it fills) in a
    // shadow lifts the shade it falls in towards the sun, this much per unit of that light (at most
    // all the way): 0 = shaded like the grass under it (hard to see under a cloud), 1 = where the
    // light is full the grass is as bright as in the sun, more = its dimmer parts too.
    flashInShade: { value: 1.6, min: 0, max: 4, step: 0.05 },
    // Bare soil in the sun / in the shade (multiplied). The shade on soil is much lighter than on
    // grass: only a little darker, its hue towards a purple brown.
    soilLit: { value: '#fff3df' },
    soilLitGain: { value: 1.08, min: 0.3, max: 2, step: 0.01 },
    soilShade: { value: '#a8b0e0' },
    soilShadeGain: { value: 0.8, min: 0, max: 2, step: 0.01 },
    // ... and in the shade soilShadeAdd is laid on top soilShadeAddStrength strong (linear), as
    // shadeAdd on grass: a cloud's shadow crossing grass and soil reads as one shadow, blue green on
    // the grass and blue mauve on the soil.
    soilShadeAdd: { value: '#1e3a6c' },
    soilShadeAddStrength: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // The paper between the specks of the ragged edge, in a shadow (multiplied), and how much the
    // paper round the map takes the shadows of trees and things (0 = only under the specks, as
    // with the sun off; cloud shadows never fall on the paper), so a tree standing on the paper
    // and its shadow on the ground join up.
    paperShade: { value: '#ddd5e6' },
    paperShadow: { value: 0.6, min: 0, max: 1, step: 0.01 },
    // A tree's trunk on the ground: a soft streak from its foot along the way shadows fall, as long
    // as a trunk trunkHeight m high throws it (times the tree's size), trunkWidth m wide, trunkShade
    // strong: it joins each tree to the shadow of its crown, which lands a few metres off.
    trunkHeight: { value: 1.7, min: 0, max: 5, step: 0.05 },
    trunkWidth: { value: 0.5, min: 0.02, max: 2, step: 0.01 },
    trunkShade: { value: 0.75, min: 0, max: 1, step: 0.01 },
    // How much of all this: 0 = the colours of the sun-off picture, 1 = as set above.
    grade: { value: 1, min: 0, max: 1, step: 0.01 },
    // Laid over shadow.highStrength: the shadow of the cloud that is seen.
    highStrength: { value: 0.55, min: 0, max: 1, step: 0.01 },
    // --- Cloud shadows: one or two big soft patches of shade that drift slowly over the map,
    // each a quarter to a third of it. The clouds that throw them are out of the picture; each is
    // a few lobes stretched along the way it drifts, its edge worn by a slow noise.
    clouds: { value: 2, min: 0, max: 4, step: 1 },
    // Radius of the biggest one across its drift, metres (each further one is cloudShrink times the
    // one before), how much longer it is along its drift, and how far its lobes spread around its middle, in radii.
    cloudSize: { value: 6.2, min: 0.5, max: 20, step: 0.1 },
    cloudShrink: { value: 0.75, min: 0.2, max: 1.5, step: 0.01 },
    cloudStretch: { value: 1.7, min: 0.3, max: 4, step: 0.05 },
    cloudSpread: { value: 0.7, min: 0, max: 2, step: 0.01 },
    // Radius of each lobe as a share of its cloud's radius, and the width of the soft edge (metres).
    cloudLobe: { value: 0.72, min: 0.1, max: 2, step: 0.01 },
    cloudSoft: { value: 1.8, min: 0.1, max: 12, step: 0.1 },
    // Strength of the shade: 1 = as dark as the shadow of a tree.
    cloudStrength: { value: 0.9, min: 0, max: 1, step: 0.01 },
    // How far the edge is worn by noise (metres) and the size of that noise (metres).
    cloudWarp: { value: 1.6, min: 0, max: 6, step: 0.05 },
    cloudWarpSize: { value: 6, min: 0.5, max: 20, step: 0.1 },
    // Drift: metres a second and which way (degrees, as azimuth). Slow: a patch takes minutes to cross.
    cloudSpeed: { value: 0.18, min: 0, max: 3, step: 0.01 },
    cloudHeading: { value: 12, min: -180, max: 180, step: 1 },
    // Where they start: another seed, other places and shapes.
    cloudSeed: { value: 23, min: 0, max: 99, step: 1 },
    // Sheep, trees and things under a cloud shadow are shaded this much like it (0 = not at all).
    cloudOnThings: { value: 0.75, min: 0, max: 1, step: 0.01 },
  },

  // --- A closer camera, a slight tilt-shift blur along the top and bottom of the picture and a
  // little vignette (src/world/camera.ts and src/render/lens.ts; on by default, ?variant=lens=off).
  // Off, the camera and the picture are the ones above.
  lens: {
    on: { value: true },
    // As camera.fov / pitch / marginX / narrowMarginX, while the lens is on: a little lower, so the
    // far side has some depth. The map is as big as fits across (marginX: the paper fills about
    // nine tenths of the width at 1188 x 716) and between farTop (where its far edge may go, as a
    // share of the window height from the top; the things behind it may be cut off) and the shop
    // strip (stripGap CSS pixels above it; below 0 the ragged near edge runs under the strip).
    fov: { value: 28, min: 10, max: 60, step: 0.5 },
    pitch: { value: 44, min: 20, max: 85, step: 0.5 },
    marginX: { value: 0.06, min: -0.4, max: 0.6, step: 0.005 },
    farTop: { value: 0.15, min: -0.3, max: 0.5, step: 0.005 },
    stripGap: { value: 0, min: -200, max: 200, step: 1 },
    narrowMarginX: { value: 0.02, min: -0.4, max: 0.6, step: 0.005 },
    // Tilt-shift: the blur is `blur` CSS pixels (radius) at the very top and bottom of the picture
    // and none from topClear (share of the picture height from the top) / bottomClear (from the
    // bottom) inwards; `curve` bends how it grows (1 = straight, higher = later and steeper).
    blur: { value: 3, min: 0, max: 24, step: 0.25 },
    topClear: { value: 0.17, min: 0, max: 1, step: 0.01 },
    bottomClear: { value: 0.14, min: 0, max: 1, step: 0.01 },
    curve: { value: 2, min: 0.3, max: 4, step: 0.05 },
    // Vignette: towards vignetteColor (multiplied), vignette strong at the corners, starting
    // vignetteInner of the way out to a corner, full at vignetteOuter, along t^vignettePower.
    vignette: { value: 0.3, min: 0, max: 1, step: 0.01 },
    vignetteColor: { value: '#4a3d5c' },
    vignetteInner: { value: 0.45, min: 0, max: 1.5, step: 0.01 },
    vignetteOuter: { value: 1.2, min: 0.1, max: 2, step: 0.01 },
    vignettePower: { value: 1.6, min: 0.2, max: 4, step: 0.05 },
  },
  // --- The grass as a carpet with things in it (on by default; ?variant=flowers=off = the plain
  // grass, exactly). First values set by eye; every one is meant to be dragged.
  flowers: {
    on: { value: true },
    // The ground's own colour in big soft patches a few metres across (tintSize): in some the hue
    // turns warmHue degrees (+ = towards yellow), in others coolHue degrees (- = towards blue
    // green); each is warmLight / coolLight times as bright and warmSat / coolSat times as
    // saturated. tintWarm / tintCool = how much of that a patch takes (0 = none); tintSoft = how
    // soft the border of a patch is (0.05 crisp .. 0.5 a slow drift).
    tintSize: { value: 5, min: 0.5, max: 20, step: 0.1 },
    tintSoft: { value: 0.22, min: 0.02, max: 0.5, step: 0.01 },
    tintWarm: { value: 1, min: 0, max: 1, step: 0.01 },
    tintCool: { value: 1, min: 0, max: 1, step: 0.01 },
    warmHue: { value: 12, min: -90, max: 90, step: 1 },
    warmLight: { value: 1.1, min: 0.5, max: 1.5, step: 0.01 },
    warmSat: { value: 1.0, min: 0.3, max: 2, step: 0.01 },
    coolHue: { value: -22, min: -90, max: 90, step: 1 },
    coolLight: { value: 0.88, min: 0.5, max: 1.5, step: 0.01 },
    coolSat: { value: 1.12, min: 0.3, max: 2, step: 0.01 },
    // Flowers: small dots on short stems, so many per square metre at each grade (fewer where the
    // grass is not full: none below fullFrom, all of them from fullTo; none on its thin edge).
    density1: { value: 2.6, min: 0, max: 60, step: 0.1 },
    density2: { value: 7, min: 0, max: 60, step: 0.1 },
    density3: { value: 14, min: 0, max: 60, step: 0.1 },
    density4: { value: 24, min: 0, max: 60, step: 0.1 },
    // How they stand: 'own', as the numbers below say; or with room round each (no two nearer than
    // evenApart / driftApart metres, so none lies on another; planted evenMost / driftMost to a square
    // metre, the most that show anywhere): 'even' all over, 'small' the same smallSize as big, 'drifts'
    // in loose drifts driftSize metres across (driftStretch times as long as wide, their border
    // driftSoft soft), hardly any between them; 'small-drifts' those with the small ones. So many times the grade's density in a drift and between.
    mix: option('own', ['own', 'even', 'small', 'drifts', 'small-drifts']),
    evenGain: { value: 2.1, min: 0, max: 6, step: 0.01 },
    evenGap: { value: 0.61, min: 0, max: 2, step: 0.01 },
    evenApart: { value: 0.26, min: 0.02, max: 1, step: 0.01 },
    evenMost: { value: 8, min: 1, max: 60, step: 0.5 },
    driftGain: { value: 2.83, min: 0, max: 6, step: 0.01 },
    driftGap: { value: 0.12, min: 0, max: 2, step: 0.01 },
    driftSoft: { value: 0.15, min: 0.01, max: 0.4, step: 0.01 },
    driftSize: { value: 1.6, min: 0.2, max: 10, step: 0.1 },
    driftStretch: { value: 2.6, min: 1, max: 8, step: 0.1 },
    driftApart: { value: 0.2, min: 0.02, max: 1, step: 0.01 },
    driftMost: { value: 11, min: 1, max: 60, step: 0.5 },
    smallSize: { value: 0.72, min: 0.2, max: 1, step: 0.01 },
    fullFrom: { value: 0.55, min: 0, max: 1, step: 0.01 },
    fullTo: { value: 0.85, min: 0, max: 1, step: 0.01 },
    // They grow in drifts: patches clumpSize metres across, clumpStretch times as long as wide
    // (bands lying clumpAngle degrees from the x axis), covering about clumpShare of the grass,
    // with a border clumpSoft soft. In a drift clumpGain times as many, between drifts clumpGap times.
    clumpSize: { value: 1.6, min: 0.2, max: 10, step: 0.1 },
    clumpStretch: { value: 2.6, min: 1, max: 8, step: 0.1 },
    clumpAngle: { value: 18, min: -90, max: 90, step: 1 },
    clumpShare: { value: 0.45, min: 0, max: 1, step: 0.01 },
    clumpSoft: { value: 0.07, min: 0.01, max: 0.4, step: 0.01 },
    clumpGain: { value: 2.6, min: 0, max: 6, step: 0.05 },
    clumpGap: { value: 0.2, min: 0, max: 2, step: 0.01 },
    // A flower's width (m; a few pixels at 1188 x 716), +- sizeJitter of it; its head stands lift
    // metres above the ground at grade 1, liftGrade times that at grade 4. petals = how deep the
    // five notches of its outline are (0 = a round dot); eye = the size of its middle (share).
    // A flower is never smaller on the screen than minPx CSS pixels across (whatever the dpr);
    // shadeLow / shadeHigh: its lower half that much darker, its upper half that much lighter.
    size: { value: 0.17, min: 0.02, max: 0.5, step: 0.005 },
    minPx: { value: 4, min: 0, max: 12, step: 0.1 },
    shadeLow: { value: 0.22, min: 0, max: 0.8, step: 0.01 },
    shadeHigh: { value: 0.12, min: 0, max: 0.8, step: 0.01 },
    sizeJitter: { value: 0.35, min: 0, max: 0.9, step: 0.01 },
    sizeGrade: { value: 1.15, min: 0.5, max: 2, step: 0.01 },
    // ... and is drawn `ahead` metres nearer the camera at grade 4 (less in lower grades), so the
    // taller tufts round it do not hide it.
    lift: { value: 0.05, min: 0, max: 0.5, step: 0.005 },
    ahead: { value: 0.35, min: 0, max: 1.5, step: 0.01 },
    liftGrade: { value: 3, min: 0.5, max: 6, step: 0.05 },
    petals: { value: 0.3, min: 0, max: 0.8, step: 0.01 },
    eye: { value: 0.32, min: 0, max: 0.8, step: 0.01 },
    eyeColor: { value: '#e9b437' },
    // How a flower pops in as its grass fills up (the last `band` of a spot's flowers are still
    // growing in), and how much it sways
    // with the grass's wind (grassCards.wind at the height of a tuft = 1).
    band: { value: 0.3, min: 0.01, max: 1, step: 0.01 },
    wind: { value: 1, min: 0, max: 4, step: 0.05 },
    // The five colours, and for each grade the share of each colour (the shares are normalised).
    white: { value: '#f3efe0' },
    yellow: { value: '#f5b921' },
    blue: { value: '#5e7fe0' },
    pink: { value: '#ec93b7' },
    red: { value: '#dc3f2c' },
    white1: { value: 0.55, min: 0, max: 1, step: 0.01 },
    yellow1: { value: 0.45, min: 0, max: 1, step: 0.01 },
    blue1: { value: 0, min: 0, max: 1, step: 0.01 },
    pink1: { value: 0, min: 0, max: 1, step: 0.01 },
    red1: { value: 0, min: 0, max: 1, step: 0.01 },
    white2: { value: 0.34, min: 0, max: 1, step: 0.01 },
    yellow2: { value: 0.36, min: 0, max: 1, step: 0.01 },
    blue2: { value: 0.3, min: 0, max: 1, step: 0.01 },
    pink2: { value: 0, min: 0, max: 1, step: 0.01 },
    red2: { value: 0, min: 0, max: 1, step: 0.01 },
    white3: { value: 0.08, min: 0, max: 1, step: 0.01 },
    yellow3: { value: 0.1, min: 0, max: 1, step: 0.01 },
    blue3: { value: 0.5, min: 0, max: 1, step: 0.01 },
    pink3: { value: 0.32, min: 0, max: 1, step: 0.01 },
    red3: { value: 0, min: 0, max: 1, step: 0.01 },
    white4: { value: 0.08, min: 0, max: 1, step: 0.01 },
    yellow4: { value: 0.12, min: 0, max: 1, step: 0.01 },
    blue4: { value: 0.15, min: 0, max: 1, step: 0.01 },
    pink4: { value: 0.05, min: 0, max: 1, step: 0.01 },
    red4: { value: 0.6, min: 0, max: 1, step: 0.01 },
    // More kinds of tuft out of the same twelve pictures: each one's size +- tuftSize, turned up
    // to tuftTurn radians; hue (towards yellow / blue) and brightness drift by tuftHue / tuftLight
    // over patches tuftPatch metres across; one in tallShare is tallSize times as tall.
    tuftSize: { value: 0.3, min: 0, max: 0.8, step: 0.01 },
    tuftTurn: { value: 0.14, min: 0, max: 0.8, step: 0.01 },
    tuftHue: { value: 0.06, min: 0, max: 0.4, step: 0.005 },
    tuftLight: { value: 0.08, min: 0, max: 0.4, step: 0.005 },
    tuftPatch: { value: 3, min: 0.3, max: 15, step: 0.1 },
    tallShare: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    tallSize: { value: 1.7, min: 1, max: 3, step: 0.05 },
  },
  // --- Green as the main colour (on by default; ?variant=green=off = the old soil, exactly). The opening
  // meadow is meadow.greenSpread etc.; here the soil steps back: its colour moves towards
  // soilCool (a cool grey brown, at the soil's own brightness) by soilCoolShare and is times
  // soilDark; next to the grass (where the blurred grass reaches nearWidth of full) times nearDark
  // more. Within edgeWidth metres of the paper's ragged edge it goes back to the warm soil.
  green: {
    on: { value: true },
    soilCool: { value: '#80604f' },
    soilCoolShare: { value: 0.65, min: 0, max: 1, step: 0.01 },
    soilDark: { value: 0.84, min: 0.4, max: 1.2, step: 0.01 },
    nearDark: { value: 0.88, min: 0.4, max: 1.2, step: 0.01 },
    nearWidth: { value: 0.35, min: 0.02, max: 1, step: 0.01 },
    edgeWidth: { value: 1.2, min: 0, max: 8, step: 0.1 },
  },
  // --- Things on the paper itself (on by default; ?variant=rocks=off = none at all): rocks with grass on
  // top, a low bush, a short bit of fence. Where each stands is the table MEADOW_THINGS in
  // src/props/meadow-things.ts; sheep keep `clear` metres off each one's foot.
  rocks: {
    on: { value: true },
    scale: { value: 1, min: 0.3, max: 3, step: 0.01 },
    clear: { value: 0.15, min: 0, max: 2, step: 0.01 },
    // The stone: a squat puff (squash = height over width), toon colours.
    squash: { value: 0.72, min: 0.2, max: 1.5, step: 0.01 },
    bump: { value: 0.55, min: 0, max: 2, step: 0.01 },
    stoneLight: { value: '#e2dccb' },
    stoneMid: { value: '#a99f95' },
    stoneDark: { value: '#6f6676' },
    // How deep the stone is sunk into the ground (share of its height).
    sink: { value: 0.22, min: 0, max: 0.8, step: 0.01 },
    // The grass on top: a flatter lump laid over the stone's top, capWidth of its width and
    // capHeight of its height, its middle capLift of the stone's height up; its toon colours.
    capWidth: { value: 1.02, min: 0.2, max: 1.3, step: 0.01 },
    capHeight: { value: 0.3, min: 0.1, max: 1, step: 0.01 },
    capLift: { value: 0.7, min: 0, max: 1.2, step: 0.01 },
    capLight: { value: '#b9d86a' },
    capMid: { value: '#7fb24a' },
    capDark: { value: '#4f7650' },
    // The bush: a puff like a tree crown sat on the ground.
    bushSquash: { value: 0.7, min: 0.3, max: 1.5, step: 0.01 },
    bushLight: { value: '#b4d068' },
    bushMid: { value: '#6fa348' },
    bushDark: { value: '#4f6a50' },
    // The fence: posts and two rails, wood brown with a darker shade side.
    postHeight: { value: 1.15, min: 0.2, max: 2, step: 0.01 },
    postRadius: { value: 0.1, min: 0.01, max: 0.2, step: 0.005 },
    railRadius: { value: 0.06, min: 0.005, max: 0.15, step: 0.005 },
    wood: { value: '#8a6447' },
    woodShade: { value: '#5b4034' },
  },
  // --- The meadow turning into something else, little by little (src/render/mood.ts; a trial,
  // shown with ?dev=mood). amount: 0 = nothing is touched, 100 = the end of the chosen direction;
  // what each direction does along the way is the table in src/render/mood-directions.ts.
  // autoSeconds: how long the panel's play button takes from 0 to 100.
  mood: {
    amount: { value: 0, min: 0, max: 100, step: 0.5 },
    direction: option('red', MOOD_NAMES),
    autoSeconds: { value: 20, min: 2, max: 120, step: 1 },
    // --- Paving laid over the ground tile by tile (src/world/tiles.ts): how much of the map is
    // under it, 0 = none (nothing is touched) .. 100 = all of it. The sheep and the rules know
    // nothing of it. All set on screen at 1188 x 716.
    tiles: { value: 0, min: 0, max: 100, step: 0.5 },
    // One tile, metres: rows of them, every other row half a tile along.
    tileLength: { value: 1.3, min: 0.3, max: 6, step: 0.05 },
    tileDepth: { value: 0.85, min: 0.3, max: 6, step: 0.05 },
    // The laying starts here (share of half the map: 1, -1 = the far right corner) and spreads by
    // distance. tileFront: how much of the way is being laid at one time (a tile there is growing
    // from its middle); tileUneven: how far out of turn a single tile may go down.
    tileFromX: { value: 0.95, min: -1.2, max: 1.2, step: 0.01 },
    tileFromZ: { value: -0.9, min: -1.2, max: 1.2, step: 0.01 },
    tileFront: { value: 0.06, min: 0.01, max: 1, step: 0.01 },
    tileUneven: { value: 0.14, min: 0, max: 0.9, step: 0.01 },
    // A tile's colour (a baked clay; the directions give it their own), and how much each
    // differs from the next in tone (share, either way) and how strong the dry brush on it is.
    tileColor: { value: '#c98363' },
    tileTone: { value: 0.16, min: 0, max: 0.6, step: 0.01 },
    tileStroke: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    // Cut by hand: each is turned up to tileAskew radians and is tileGap metres short all round
    // (half as much to one and a half times), and its edge wanders tileWander metres over
    // tileWanderSize metres.
    tileAskew: { value: 0.035, min: 0, max: 0.2, step: 0.005 },
    tileGap: { value: 0.035, min: 0, max: 0.3, step: 0.005 },
    tileWander: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    tileWanderSize: { value: 0.5, min: 0.05, max: 3, step: 0.05 },
    // Between the tiles the soil shows, taken towards tileJointColor this much.
    tileJointColor: { value: '#8a6a5c' },
    tileJoint: { value: 0.7, min: 0, max: 1, step: 0.01 },
    // The thickness of the paper: a pale line tileRimWidth metres wide along a tile's far and
    // left edge (strength tileRim), and its shadow on the joint, tileShadowX / tileShadowZ metres
    // towards the right and the camera (strength tileShadow).
    tileRim: { value: 0.3, min: 0, max: 1, step: 0.01 },
    tileRimWidth: { value: 0.05, min: 0.005, max: 0.3, step: 0.005 },
    tileShadow: { value: 0.45, min: 0, max: 1, step: 0.01 },
    tileShadowX: { value: 0.03, min: -0.3, max: 0.3, step: 0.005 },
    tileShadowZ: { value: 0.05, min: -0.3, max: 0.3, step: 0.005 },
    // --- The paving grown old (src/world/grime.ts): the rows stay straight, the dirt lies over
    // them. Every strength is 0 here (new paving); a direction of the mood brings them up. All
    // set on screen at 1188 x 716 with the whole map paved.
    // Soot: a thin film everywhere and thick in blotches yardSootSize metres across; yardSootNear
    // is the soot under the things and round them, out to yardSootReach metres.
    yardSoot: { value: 0, min: 0, max: 1, step: 0.01 },
    yardSootSize: { value: 6.5, min: 0.5, max: 20, step: 0.1 },
    yardSootNear: { value: 0, min: 0, max: 1, step: 0.01 },
    yardSootReach: { value: 2.4, min: 0.1, max: 8, step: 0.1 },
    yardSootColor: { value: '#3d3533' },
    // Odd bricks: yardBurnt of them burn dark and yardPale go pale, as far as yardOdd says.
    yardOdd: { value: 0, min: 0, max: 1, step: 0.01 },
    yardBurnt: { value: 0.09, min: 0, max: 0.6, step: 0.01 },
    yardPale: { value: 0.03, min: 0, max: 0.6, step: 0.01 },
    // Stains of oil: the ground is split into places yardOilSize metres across, and yardOilShare
    // of them have a stain.
    yardOil: { value: 0, min: 0, max: 1, step: 0.01 },
    yardOilShare: { value: 0.36, min: 0, max: 1, step: 0.01 },
    yardOilSize: { value: 4.2, min: 1, max: 12, step: 0.1 },
    yardOilColor: { value: '#2b2322' },
    // The paving ends yardKerbInset metres inside the map's edge (0 = it runs out with the ragged
    // edge) at a kerb of stones yardKerbWidth wide and yardKerbStone long; beyond it the bare bed
    // shows. Not a strength: it is there from the first tile on, new paving or old. yardKerbDirt:
    // how much of the soot and oil lies on the kerb too.
    yardKerbInset: { value: 1.5, min: 0, max: 4, step: 0.05 },
    yardKerbWidth: { value: 0.34, min: 0.05, max: 1.5, step: 0.01 },
    yardKerbStone: { value: 1.7, min: 0.3, max: 6, step: 0.05 },
    yardKerbDirt: { value: 0.5, min: 0, max: 1, step: 0.01 },
    yardKerbColor: { value: '#aaa398' },
    // Warning stripes along the edge of the ground laid under each thing: a band yardHazardWidth
    // wide, a yellow and a black stripe every yardHazardStripe metres, yardHazardWorn of the paint
    // gone.
    yardHazard: { value: 0, min: 0, max: 1, step: 0.01 },
    yardHazardWidth: { value: 0.42, min: 0.05, max: 1.5, step: 0.01 },
    yardHazardStripe: { value: 0.8, min: 0.1, max: 3, step: 0.01 },
    yardHazardWorn: { value: 0.4, min: 0, max: 1, step: 0.01 },
    yardHazardColor: { value: '#d9a934' },
    // Drains: two iron grates along x (from, to, at z; to <= from = none), yardDrainWidth wide, a
    // slot and a bar every yardDrainSlot metres, a join every yardDrainPiece; the bricks round a
    // drain are dark with wet (yardDrainWet).
    // They and the ruts are placed for the yard as it is in the factory age (the bigger ground,
    // the late line spread out along z = -6.5): both drains across the open yard in front of the
    // line, as long as the line and a shorter one nearer the camera, both about its middle.
    yardDrain: { value: 0, min: 0, max: 1, step: 0.01 },
    yardDrain1From: { value: -28.5, min: -45, max: 45, step: 0.1 },
    yardDrain1To: { value: 25.5, min: -45, max: 45, step: 0.1 },
    yardDrain1Z: { value: 4.5, min: -40, max: 25, step: 0.05 },
    yardDrain2From: { value: -19.5, min: -45, max: 45, step: 0.1 },
    yardDrain2To: { value: 16.5, min: -45, max: 45, step: 0.1 },
    yardDrain2Z: { value: 11.5, min: -40, max: 25, step: 0.05 },
    yardDrainWidth: { value: 0.9, min: 0.1, max: 3, step: 0.01 },
    yardDrainSlot: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    yardDrainPiece: { value: 3.6, min: 0.3, max: 12, step: 0.01 },
    yardDrainWet: { value: 0.55, min: 0, max: 1, step: 0.01 },
    yardIronColor: { value: '#4a4547' },
    // The ruts of a cart: two lines yardRutGauge apart, each yardRutWidth wide, pressed into the
    // paving from one spot to another, wandering yardRutWander metres off the straight.
    // Along the front of the line, a little clear of its warning stripes, from the head of the
    // line off the right edge of the ground.
    yardRut: { value: 0, min: 0, max: 1, step: 0.01 },
    yardRutFromX: { value: -34, min: -45, max: 45, step: 0.1 },
    yardRutFromZ: { value: -1.9, min: -40, max: 25, step: 0.1 },
    yardRutToX: { value: 39, min: -45, max: 45, step: 0.1 },
    yardRutToZ: { value: -1.1, min: -40, max: 25, step: 0.1 },
    yardRutGauge: { value: 1.9, min: 0.3, max: 6, step: 0.05 },
    yardRutWidth: { value: 0.3, min: 0.03, max: 1.5, step: 0.01 },
    yardRutWander: { value: 0.3, min: 0, max: 2, step: 0.01 },
    // How much of a cloud's shadow the paving takes: 1 = all of it, as the meadow does. A big soft
    // patch of shade reads as a stain on dirty brick, so old paving takes less. The sheep and the
    // things under a cloud are shaded as before.
    yardCloudShade: { value: 1, min: 0, max: 1, step: 0.01 },
  },
  // --- Straw and boards laid over the grass (src/world/yard.ts, glsl/straw.ts; a trial): swept
  // over the old map from the right, as the paving is. Where it lies nothing grows. The paving
  // goes down over it in its turn. All set on screen at 1188 x 716 with the whole map under it.
  straw: {
    // To look at it by hand: how much is laid, 0 = none (nothing is touched) .. 100 = all of it.
    // The factory's stages lay it themselves (Yard.lay); whichever is more shows.
    laid: { value: 0, min: 0, max: 100, step: 0.5 },
    // Its front wanders this far (m) as it sweeps across.
    front: { value: 0.45, min: 0, max: 0.5, step: 0.01 },
    // The straw: a flat gold, its pale strands and the dark gaps between them (and what it goes
    // towards where it is trodden); `tones` = how far the pale and the dark are taken.
    color: { value: '#e3b352' },
    light: { value: '#f4dc93' },
    dark: { value: '#bd8a3a' },
    tones: { value: 0.85, min: 0, max: 1, step: 0.01 },
    // In a shadow the straw and the boards are multiplied by `shade` times shadeGain, and
    // shadeAdd is laid on top shadeAddStrength strong (linear): a deeper, warmer shade than bare
    // soil takes, leaning to violet.
    shade: { value: '#d9c2e6' },
    shadeGain: { value: 0.85, min: 0, max: 2, step: 0.01 },
    shadeAdd: { value: '#2a1640' },
    shadeAddStrength: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // A strand: this long and this thick (m). It lies in armfuls about `armful` metres across,
    // each thrown down its own way and a little lighter or darker than the next (armfulTone).
    strandLength: { value: 0.8, min: 0.1, max: 4, step: 0.05 },
    strandWidth: { value: 0.075, min: 0.02, max: 0.4, step: 0.005 },
    armful: { value: 2.4, min: 0.5, max: 10, step: 0.1 },
    armfulTone: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    // Loose straws lying on top, each a thin pale line turned any way.
    bits: { value: 0.75, min: 0, max: 1, step: 0.01 },
    // Trodden darker and flatter along the boards (out to trodReach metres) and in a few patches.
    trod: { value: 0.4, min: 0, max: 1, step: 0.01 },
    trodReach: { value: 1.1, min: 0.1, max: 5, step: 0.05 },
    // The boards: a frame all round, its outer edge frameInset metres inside the map's edge and
    // frameWidth wide, and two walks walkWidth wide that cross at crossX, crossZ (map metres; walkWidth 0: no walks).
    frameInset: { value: 1.3, min: 0, max: 4, step: 0.05 },
    frameWidth: { value: 0.95, min: 0.2, max: 3, step: 0.05 },
    walkWidth: { value: 2.1, min: 0, max: 5, step: 0.05 },
    crossX: { value: 0, min: -14, max: 14, step: 0.1 },
    crossZ: { value: 0, min: -10, max: 10, step: 0.1 },
    // Boards side by side across a walk, one every boardPitch metres, each boardGap short either
    // side (half as much to one and a half times); boardTone = tone from one to the next (share),
    // boardStroke = the dry brush along a board.
    boardPitch: { value: 0.46, min: 0.15, max: 2, step: 0.01 },
    boardGap: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    boardColor: { value: '#a9805c' },
    boardTone: { value: 0.11, min: 0, max: 0.5, step: 0.01 },
    boardStroke: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    // Between the boards, and the nails.
    gapColor: { value: '#6b4c38' },
    // The thickness of a board: a pale line boardRimWidth metres wide along its far and left edge
    // (strength boardRim), and its shadow on the straw, boardShadowReach metres towards the
    // camera and half as far to the right (strength boardShadow).
    boardRim: { value: 0.3, min: 0, max: 1, step: 0.01 },
    boardRimWidth: { value: 0.05, min: 0.005, max: 0.3, step: 0.005 },
    boardShadow: { value: 0.3, min: 0, max: 1, step: 0.01 },
    boardShadowReach: { value: 0.1, min: 0, max: 0.5, step: 0.005 },
    // How much straw has drifted over the boards from their edges, and over the bare ground
    // outside the frame.
    drift: { value: 0.7, min: 0, max: 1, step: 0.01 },
    // How much of that straw on the bare ground outside the frame there is on each side of the map
    // (1 = all of it, 0 = none: bare soil past the boards; the second level has none, as the
    // ground its barn and trees stand on behind the fence; ?variant=l2shade=old: all).
    blownLeft: { value: 1, min: 0, max: 1, step: 0.01 },
    blownRight: { value: 1, min: 0, max: 1, step: 0.01 },
    blownBack: { value: 1, min: 0, max: 1, step: 0.01 },
    blownFront: { value: 1, min: 0, max: 1, step: 0.01 },
  },
  // --- Straw lying on the second level's floor in tufts (src/level2/straw-tufts.ts; without it,
  // to compare: ?variant=straw=off): each tuft a handful of long pointed stalks all one way,
  // pressed flat, thick in the middle and ragged at both ends, one lying over the next. Metres,
  // set by eye at 1188 x 716 with the whole map on screen.
  strawTufts: {
    // One tuft every `apart` metres (rows of a honeycomb), each moved up to `jitter` of that.
    apart: { value: 0.78, min: 0.3, max: 3, step: 0.01 },
    jitter: { value: 0.4, min: 0, max: 0.5, step: 0.01 },
    // A tuft: `long` by `wide`, each one bigger or smaller by up to sizeVary (share), of this
    // many stalks, `high` in its middle.
    long: { value: 2.8, min: 0.5, max: 5, step: 0.05 },
    wide: { value: 0.56, min: 0.1, max: 2, step: 0.01 },
    sizeVary: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
    stalks: { value: 11, min: 1, max: 24, step: 1 },
    high: { value: 0.03, min: 0.005, max: 0.3, step: 0.005 },
    // A stalk: stalkWide across at its middle, pointed at both ends; the shortest is `short` of
    // the tuft's length; `stray` of them (share) run strayLong times as long, out past the others
    // and over the next tuft. Outer stalks spread by `splay` degrees, each askew by up to `askew`
    // degrees, and bent sideways by up to `bow` of its length.
    stalkWide: { value: 0.11, min: 0.02, max: 0.4, step: 0.005 },
    short: { value: 0.45, min: 0.1, max: 1, step: 0.01 },
    stray: { value: 0.2, min: 0, max: 1, step: 0.01 },
    strayLong: { value: 1.25, min: 1, max: 2, step: 0.01 },
    splay: { value: 5, min: 0, max: 30, step: 0.5 },
    askew: { value: 4, min: 0, max: 30, step: 0.5 },
    bow: { value: 0.02, min: 0, max: 0.2, step: 0.005 },
    // The floor is patches about `patch` metres across, the straw of one patch lying one of three
    // ways; a tuft lies its patch's way, up to `turn` degrees off. A tuft's ends reach at most
    // `over` metres past the inner edge of the boards.
    patch: { value: 3.4, min: 0.5, max: 12, step: 0.1 },
    turn: { value: 16, min: 0, max: 90, step: 1 },
    over: { value: 0, min: -1, max: 2, step: 0.05 },
    // A stalk in section: a flat top between two slopes, each `bevel` of its width. A slope that
    // leans to the sun by more than cutLight takes the pale colour, one that leans away by more
    // than cutDark the dark one (0..1; `soft` = the width of that change); the flat top leans as
    // the tuft's back does, `dome` at its sides.
    bevel: { value: 0.3, min: 0.05, max: 0.5, step: 0.01 },
    dome: { value: 0.8, min: 0, max: 1, step: 0.01 },
    cutLight: { value: 0.3, min: 0, max: 1, step: 0.01 },
    cutDark: { value: 0.3, min: 0, max: 1, step: 0.01 },
    soft: { value: 0.04, min: 0.005, max: 0.3, step: 0.005 },
    // The colours are the floor's (straw.color, light, dark): the gold times `bright`, the pale
    // slopes lightMix of the way to straw.light, the dark ones darkMix of the way to straw.dark.
    // One tuft to the next differs by `tone` (share), one stalk to the next by stalkTone. `pale`
    // of the stalks (share) are pale ones: their tops paleTop of the way a pale slope is.
    bright: { value: 1.04, min: 0.5, max: 1.5, step: 0.01 },
    lightMix: { value: 0.55, min: 0, max: 1, step: 0.01 },
    darkMix: { value: 0.5, min: 0, max: 1, step: 0.01 },
    tone: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    stalkTone: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    pale: { value: 0.3, min: 0, max: 1, step: 0.01 },
    paleTop: { value: 0.8, min: 0, max: 1, step: 0.01 },
    // Each stalk's shadow on what lies under it: this colour, up to `fall` metres away from the
    // sun (the higher the stalk the further), lying at shadowAt of the stalk's height (lower: only
    // on what is well below it).
    gap: { value: '#b47e2a' },
    fall: { value: 0.07, min: 0, max: 0.3, step: 0.005 },
    shadowAt: { value: 0.5, min: 0, max: 1, step: 0.01 },
  },
  // --- The little cannery on the meadow (src/factory/**, only with ?dev=can): a machine that
  // takes a sheep and pops out cans, a second counter for the cans, a pen and a feeding rack.
  // Shapes are stand-ins; the timing is what matters. Map metres, seconds. All set by eye at
  // 1188 x 716.
  factory: {
    // Where the machine stands (the middle of its foot), and its body: width (x), depth (z), height.
    machineX: { value: 9.4, min: -16, max: 16, step: 0.1 },
    machineZ: { value: -2.8, min: -12, max: 12, step: 0.1 },
    bodyW: { value: 3, min: 0.8, max: 5, step: 0.05 },
    bodyD: { value: 2.2, min: 0.6, max: 4, step: 0.05 },
    bodyH: { value: 1.9, min: 0.5, max: 3, step: 0.05 },
    // The funnel on top a sheep goes in by: its mouth's radius, its height, and how far it sits
    // left of the middle (share of the half width). A sheep hanging this far (metres, from the
    // funnel's middle to the spot under it, or to the ground its body is seen over) goes in.
    mouth: { value: 1.05, min: 0.3, max: 2, step: 0.01 },
    funnelH: { value: 0.6, min: 0.1, max: 1.5, step: 0.01 },
    funnelAt: { value: -0.28, min: -0.8, max: 0.8, step: 0.01 },
    takeReach: { value: 2, min: 0.3, max: 4, step: 0.05 },
    // Feet of a sheep hanging over the machine are held at least this far over the funnel's rim.
    hangOver: { value: 0.45, min: 0, max: 2, step: 0.01 },
    // Hovering a sheep over it: the lid flips open (radians) over lidOpenTime (with an
    // overshoot), the machine leans this far towards the sheep, and the white ring round the
    // mouth is this much wider than it.
    lidOpen: { value: 1.75, min: 0, max: 2.6, step: 0.01 },
    lidOpenTime: { value: 0.16, min: 0.03, max: 0.6, step: 0.01 },
    lean: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    ringPad: { value: 0.3, min: 0, max: 1.5, step: 0.01 },
    // 1. In it goes ("poof"): pulled to the funnel and down through it over suckTime (slow at
    //    first, fast at the end: suckEase), shrinking to suckShrink of its size as it passes the rim;
    //    it is stretched by suckStretch as it is pulled. The lid snaps shut over lidShut.
    suckTime: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    suckEase: { value: 2.4, min: 1, max: 5, step: 0.05 },
    suckShrink: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    suckStretch: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    lidShut: { value: 0.05, min: 0.01, max: 0.3, step: 0.01 },
    // 2. Gulp: the body swells up by gulpUp of its height (and in by half that) over gulpIn,
    //    holds still for gulpHold (the hit-stop), then springs back over gulpBack. A puff of white
    //    wool and a star come out round the lid.
    gulpUp: { value: 0.3, min: 0, max: 0.8, step: 0.01 },
    gulpIn: { value: 0.05, min: 0.01, max: 0.3, step: 0.01 },
    gulpHold: { value: 0.07, min: 0, max: 0.3, step: 0.01 },
    gulpBack: { value: 0.32, min: 0.05, max: 1.2, step: 0.01 },
    // 3. Working: chews this many times over chewTime, each a rock of chewTurn radians and a
    //    little hop of chewHop metres; the red in the window sloshes; a puff from the chimney.
    chews: { value: 3, min: 0, max: 8, step: 1 },
    chewTime: { value: 0.36, min: 0.1, max: 2, step: 0.01 },
    chewTurn: { value: 0.07, min: 0, max: 0.3, step: 0.005 },
    chewHop: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    // 4. Ready, pop: it crouches by crouchDown of its height over crouchTime, then each can pops
    //    out of the chute ("pop") with the body springing up by popUp over popBack. A second can
    //    pops popGap after the one before (each from its own little crouch).
    crouchDown: { value: 0.16, min: 0, max: 0.5, step: 0.01 },
    crouchTime: { value: 0.12, min: 0.02, max: 0.5, step: 0.01 },
    popUp: { value: 0.16, min: 0, max: 0.6, step: 0.01 },
    popBack: { value: 0.36, min: 0.05, max: 1.2, step: 0.01 },
    popGap: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    // The can's flight out of the chute: speed up and out (m/s), spread to the sides, and how
    // fast it tumbles (turns a second).
    canUp: { value: 3.8, min: 0, max: 15, step: 0.1 },
    canOut: { value: 2.8, min: 0, max: 10, step: 0.1 },
    canSpread: { value: 1.3, min: 0, max: 4, step: 0.05 },
    canSpin: { value: 1.6, min: 0, max: 6, step: 0.1 },
    canGravity: { value: 22, min: 1, max: 60, step: 0.5 },
    // 5. Landing: it keeps canBounce of its speed upwards (once; the second landing stops it),
    //    is squashed by canSquash, then rolls over to lie on its side and rocks still over canRoll.
    canBounce: { value: 0.32, min: 0, max: 0.8, step: 0.01 },
    canSquash: { value: 0.32, min: 0, max: 0.7, step: 0.01 },
    canRoll: { value: 0.28, min: 0.05, max: 1.5, step: 0.01 },
    // 6. To the counter: how a can is collected (auto: by itself canRest after it stops; click:
    //    a press on it; hover: the pointer passing over it), a crouch of canCrouch s, then a hop of
    //    canFly s on an arc canArc high (share of the way), slow at first (canFlyEase).
    collect: option('auto', ['auto', 'click', 'hover']),
    canRest: { value: 0.06, min: 0, max: 3, step: 0.01 },
    canCrouch: { value: 0.07, min: 0, max: 0.4, step: 0.01 },
    canFly: { value: 0.46, min: 0.1, max: 2, step: 0.01 },
    canArc: { value: 0.22, min: -0.5, max: 0.8, step: 0.01 },
    canFlyEase: { value: 1.7, min: 0.5, max: 4, step: 0.05 },
    canFlySpin: { value: 1.2, min: 0, max: 6, step: 0.1 },
    // Pressing or passing over a can that waits (click / hover): this many pixels round it count.
    canPick: { value: 34, min: 8, max: 120, step: 1 },
    // The can: radius and height (metres), its tin and its label (paper red, a cream band).
    canRadius: { value: 0.36, min: 0.08, max: 0.8, step: 0.01 },
    canHeight: { value: 0.56, min: 0.1, max: 1.2, step: 0.01 },
    tinLight: { value: '#eef2f2' },
    tinMid: { value: '#b9c3c7' },
    tinDark: { value: '#77808a' },
    label: { value: '#e0574f' },
    labelShade: { value: '#9c3442' },
    // How many cans a sheep makes: canPerMass for every sheep in it (a merged sheep is several),
    // plus canPerLayer for every whole layer of wool on it; at least one.
    canPerMass: { value: 1, min: 0, max: 5, step: 0.05 },
    canPerLayer: { value: 0.34, min: 0, max: 2, step: 0.01 },
    // A can is worth this much wool, and the second counter counts that (off: it counts cans).
    canWorth: { value: 40, min: 1, max: 500, step: 1 },
    countWorth: { value: true },
    // The machine's colours: body, the trim (funnel, chute, chimney), the lid, the red in the window.
    bodyLight: { value: '#f3e6c9' },
    bodyMid: { value: '#dcc79f' },
    bodyDark: { value: '#a08b7c' },
    trimLight: { value: '#cfd8db' },
    trimMid: { value: '#98a6ae' },
    trimDark: { value: '#5f6874' },
    lid: { value: '#e2615a' },
    lidShade: { value: '#9c3a45' },
    windowRed: { value: '#d8434b' },
    // The pen: a ring of short posts round a patch of ground; sheep inside cannot get out, nor
    // outside in (the fence is a wall penWall metres thick on the sheep's map).
    penX: { value: -6.2, min: -16, max: 16, step: 0.1 },
    penZ: { value: 5.4, min: -12, max: 12, step: 0.1 },
    penR: { value: 3, min: 1, max: 8, step: 0.05 },
    penWall: { value: 0.3, min: 0.05, max: 1.5, step: 0.01 },
    penPosts: { value: 18, min: 6, max: 60, step: 1 },
    penPostH: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    // Sheep standing in the pen at the start.
    penStart: { value: 1, min: 0, max: 6, step: 1 },
    // The feeding rack: a trough of hay with slots for sheep along it, facing the camera. Where
    // its middle is, how many slots and how far apart; a sheep let go this near a free slot (the
    // spot under it, metres) goes into it.
    rackX: { value: 1.2, min: -16, max: 16, step: 0.1 },
    rackZ: { value: -7.6, min: -12, max: 12, step: 0.1 },
    slots: { value: 4, min: 1, max: 8, step: 1 },
    slotGap: { value: 1.7, min: 0.8, max: 4, step: 0.05 },
    slotReach: { value: 0.95, min: 0.2, max: 3, step: 0.05 },
    // A sheep in a slot eats this many times faster than on full grass (so its wool grows as
    // many times faster), and a note pops over it now and then (seconds, roughly).
    feed: { value: 3, min: 0, max: 10, step: 0.1 },
    noteEvery: { value: 4.5, min: 0, max: 20, step: 0.1 },
    // Falling into a slot from the hand: seconds.
    slotFall: { value: 0.26, min: 0.05, max: 1, step: 0.01 },
    hay: { value: '#e9c96a' },
    hayShade: { value: '#b38b45' },
  },
  // --- The cannery taking over the meadow, on one slider (src/factory/slice.ts, only with
  // ?dev=factory): as the stage goes from 0 to 100 the mood turns (tin red) through three stages:
  // the meadow (grass, the wool things in wood), the yard (straw over the ground, grey iron pens,
  // rack and tanks) and the factory (bricks, the bigger ground, the line in red paint and black
  // iron). All set by eye at 1188 x 716.
  stage: {
    amount: { value: 0, min: 0, max: 100, step: 0.5 },
    // The panel's play button: 0 to 100 in this many seconds.
    autoSeconds: { value: 40, min: 4, max: 240, step: 1 },
    // Where on the slider the yard begins (straw and boards over the grass, the pens and the
    // tanks) and where the factory begins (bricks, the bigger ground, the line).
    yardAt: { value: 33, min: 0, max: 100, step: 0.5 },
    factoryAt: { value: 66, min: 0, max: 100, step: 0.5 },
    // The mood is the stage, from moodFrom (0 there) to moodEnd (100 there).
    moodFrom: { value: 0, min: 0, max: 100, step: 1 },
    moodEnd: { value: 100, min: 0, max: 100, step: 1 },
    // The paving goes down over the whole old map at once in the factory age (paveAfter seconds
    // into its run, below), its edges straight, swept over from the right edge in paveTime
    // seconds. paveMargin: metres beyond the map's edge all round (the straw's too).
    paveTime: { value: 0.45, min: 0.05, max: 3, step: 0.05 },
    paveMargin: { value: 1.5, min: 0, max: 6, step: 0.1 },
    // The yard (from yardAt): the straw and boards go down over the whole meadow at once, swept
    // over from its right edge strawAfter seconds in, over strawTime seconds (as the paving is);
    // then the grass and the flowers are not drawn at all. Going back below yardAt runs it back.
    strawAfter: { value: 0.15, min: 0, max: 4, step: 0.05 },
    strawTime: { value: 0.6, min: 0.05, max: 3, step: 0.05 },
    // Where on the slider each thing comes in and is swapped for the next age (at = mid: it comes
    // in mid, there being no early one on the stage; at = mid = late: it comes in late). The
    // meadow (up to yardAt) has only the wool things; the yard the grey iron pens, rack and tanks
    // (mid), each swapped for its late one in the factory age (from factoryAt), when the machine and
    // the belts first come in, late, joining it all up into a line.
    cannerAt: { value: 76, min: 0, max: 100, step: 0.5 },
    cannerMid: { value: 76, min: 0, max: 100, step: 0.5 },
    cannerLate: { value: 76, min: 0, max: 100, step: 0.5 },
    penAt: { value: 37, min: 0, max: 100, step: 0.5 },
    penMid: { value: 37, min: 0, max: 100, step: 0.5 },
    penLate: { value: 70, min: 0, max: 100, step: 0.5 },
    feederAt: { value: 44, min: 0, max: 100, step: 0.5 },
    feederMid: { value: 44, min: 0, max: 100, step: 0.5 },
    feederLate: { value: 73, min: 0, max: 100, step: 0.5 },
    belt2At: { value: 80, min: 0, max: 100, step: 0.5 },
    belt2Mid: { value: 80, min: 0, max: 100, step: 0.5 },
    belt2Late: { value: 80, min: 0, max: 100, step: 0.5 },
    belt1At: { value: 83, min: 0, max: 100, step: 0.5 },
    belt1Mid: { value: 83, min: 0, max: 100, step: 0.5 },
    belt1Late: { value: 83, min: 0, max: 100, step: 0.5 },
    tankAt: { value: 49, min: 0, max: 100, step: 0.5 },
    tankMid: { value: 49, min: 0, max: 100, step: 0.5 },
    tankLate: { value: 86, min: 0, max: 100, step: 0.5 },
    // ... and the yard's other things: a second pen (pen2), a second cloning tank (tank2; it stands
    // left of the first, and is swapped for its late one too) and two feed silos. The second pen
    // and the silos go with the old buildings in the factory age.
    pen2At: { value: 40, min: 0, max: 100, step: 0.5 },
    pen2X: { value: -4, min: -30, max: 30, step: 0.1 },
    pen2Z: { value: -9.5, min: -30, max: 12, step: 0.1 },
    pen2Turn: { value: 0, min: -180, max: 180, step: 1 },
    tank2At: { value: 52, min: 0, max: 100, step: 0.5 },
    tank2Late: { value: 90, min: 0, max: 100, step: 0.5 },
    silo1At: { value: 56, min: 0, max: 100, step: 0.5 },
    silo1X: { value: -14, min: -30, max: 30, step: 0.1 },
    silo1Z: { value: 1.5, min: -30, max: 12, step: 0.1 },
    silo2At: { value: 59, min: 0, max: 100, step: 0.5 },
    silo2X: { value: 14, min: -30, max: 30, step: 0.1 },
    silo2Z: { value: 1.5, min: -30, max: 12, step: 0.1 },
    siloSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    // The meadow's wool things, each on the grass at x, z (map metres) turned `Turn` degrees:
    // the fleece vacuum (vac), the shearing stand (shear) and the washing and drying stand (wash).
    // Each comes in at level 1 (<name>At) and goes up to 2 (<name>Mid) and 3 (<name>Late) where
    // it stands. woolStays: they stay, at level 3, through the yard and go with the old buildings
    // in the factory age; off: they go as the straw goes down.
    vacAt: { value: 3, min: 0, max: 100, step: 0.5 },
    vacMid: { value: 14, min: 0, max: 100, step: 0.5 },
    vacLate: { value: 24, min: 0, max: 100, step: 0.5 },
    vacX: { value: -10.5, min: -30, max: 30, step: 0.1 },
    vacZ: { value: -4, min: -30, max: 12, step: 0.1 },
    vacTurn: { value: 20, min: -180, max: 180, step: 1 },
    vacSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    shearAt: { value: 6.5, min: 0, max: 100, step: 0.5 },
    shearMid: { value: 17, min: 0, max: 100, step: 0.5 },
    shearLate: { value: 27, min: 0, max: 100, step: 0.5 },
    shearX: { value: 3, min: -30, max: 30, step: 0.1 },
    shearZ: { value: -8, min: -30, max: 12, step: 0.1 },
    shearTurn: { value: 0, min: -180, max: 180, step: 1 },
    shearSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    washAt: { value: 10, min: 0, max: 100, step: 0.5 },
    washMid: { value: 20.5, min: 0, max: 100, step: 0.5 },
    washLate: { value: 30, min: 0, max: 100, step: 0.5 },
    washX: { value: 10, min: -30, max: 30, step: 0.1 },
    washZ: { value: -3.5, min: -30, max: 12, step: 0.1 },
    washTurn: { value: -20, min: -180, max: 180, step: 1 },
    washSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    woolStays: { value: true },
    // A second line, late, on the new ground behind the first (only to look at): its things come
    // in one after another from line2At, line2Step apart; its middle at x = line2X, z = line2Z.
    line2At: { value: 94, min: 0, max: 101, step: 0.5 },
    line2Step: { value: 1.2, min: 0, max: 5, step: 0.1 },
    line2X: { value: 0, min: -40, max: 40, step: 0.1 },
    line2Z: { value: -18.5, min: -50, max: 10, step: 0.1 },
    // Where they stand: in the yard the pen, the rack and the cloning tank each on a spot of its
    // own (<name>YardX / Z, map metres); as the ground grows in the factory age they move into a
    // line, end to end, pen -> belt -> rack -> belt -> machine, lineGap metres apart, laid out
    // for the late models, its middle at x = lineX, z = lineLateZ. The cloning tanks stand at the
    // head of the line, left of the pen, tankBehind metres further apart. Each thing's turn:
    // degrees, 0 = front to the camera.
    penYardX: { value: -9.5, min: -30, max: 30, step: 0.1 },
    penYardZ: { value: 4, min: -30, max: 12, step: 0.1 },
    feederYardX: { value: -2, min: -30, max: 30, step: 0.1 },
    feederYardZ: { value: -2.5, min: -30, max: 12, step: 0.1 },
    tankYardX: { value: 6, min: -30, max: 30, step: 0.1 },
    tankYardZ: { value: 4.5, min: -30, max: 12, step: 0.1 },
    lineX: { value: -1.5, min: -30, max: 30, step: 0.1 },
    lineLateZ: { value: -6.5, min: -30, max: 12, step: 0.1 },
    lineGap: { value: 0.2, min: 0, max: 4, step: 0.05 },
    tankBehind: { value: 0.4, min: 0, max: 15, step: 0.1 },
    penTurn: { value: 0, min: -180, max: 180, step: 1 },
    feederTurn: { value: 0, min: -180, max: 180, step: 1 },
    cannerTurn: { value: 0, min: -180, max: 180, step: 1 },
    belt1Turn: { value: 0, min: -180, max: 180, step: 1 },
    belt2Turn: { value: 0, min: -180, max: 180, step: 1 },
    tankTurn: { value: 0, min: -180, max: 180, step: 1 },
    // The machines are much bigger than the sheep: the mid models midScale times their size, the
    // late ones lateScale times (the early ones as made).
    midScale: { value: 1.15, min: 0.5, max: 3, step: 0.01 },
    lateScale: { value: 1.8, min: 0.5, max: 3, step: 0.01 },
    // Metres to one sheep length (the models are made in sheep lengths; 2.45 = sheepLook.length, a
    // sheep of size 1), and each thing's own size on top.
    unit: { value: 2.45, min: 0.5, max: 4, step: 0.05 },
    cannerSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    penSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    feederSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    belt1Size: { value: 1, min: 0.3, max: 2, step: 0.01 },
    belt2Size: { value: 1, min: 0.3, max: 2, step: 0.01 },
    tankSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    // The belts run: slats slide along them at beltSpeed m/s, beltGap metres apart.
    beltSpeed: { value: 0.8, min: 0, max: 4, step: 0.05 },
    beltGap: { value: 0.55, min: 0.15, max: 2, step: 0.05 },
    beltSlat: { value: '#3d3433' },
    // How they are drawn: grey taken in and brightness of their colour pictures (never tinted).
    desat: { value: 0.15, min: 0, max: 1, step: 0.01 },
    bright: { value: 0.97, min: 0.3, max: 2, step: 0.01 },
    // Coming in and being swapped, our bounce: the old one is pressed down and gone in swapOut
    // seconds, the new one comes up from popFrom of its size past popOver (in popRise seconds) and
    // springs back over popTime seconds with a wobble of popWobble radians; a puff of dust and a
    // star where it lands.
    swapOut: { value: 0.12, min: 0.02, max: 1, step: 0.01 },
    popFrom: { value: 0.35, min: 0, max: 1, step: 0.01 },
    popOver: { value: 1.22, min: 1, max: 2, step: 0.01 },
    popRise: { value: 0.14, min: 0.02, max: 1, step: 0.01 },
    popTime: { value: 0.55, min: 0.05, max: 2, step: 0.01 },
    popWobble: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    // The ground under each thing is paved (the paving's tiles, laid from the middle out over
    // padTime seconds once it comes in), padMargin metres beyond its foot all round.
    padMargin: { value: 0.6, min: 0, max: 3, step: 0.05 },
    padTime: { value: 0.7, min: 0.05, max: 4, step: 0.05 },
    // The machine smokes: a paper puff every smokeEvery seconds from each chimney, rising
    // smokeRise m/s, growing to smokeSize m and gone after smokeLife seconds, drifting smokeDrift m/s.
    smokeEvery: { value: 0.75, min: 0.1, max: 5, step: 0.05 },
    smokeRise: { value: 0.9, min: 0, max: 4, step: 0.05 },
    smokeSize: { value: 0.75, min: 0.1, max: 3, step: 0.05 },
    smokeLife: { value: 3.6, min: 0.5, max: 10, step: 0.1 },
    smokeDrift: { value: 0.35, min: -2, max: 2, step: 0.05 },
    // white steam (steam*) up to stage smokeFrom, turning to the black smoke (smoke*) by smokeTo
    steamLight: { value: '#fbf7f0' },
    steamMid: { value: '#e8e2e2' },
    steamDark: { value: '#cbc3cd' },
    smokeFrom: { value: 66, min: 0, max: 100, step: 1 },
    smokeTo: { value: 96, min: 0, max: 100, step: 1 },
    smokeLight: { value: '#6d6468' },
    smokeMid: { value: '#544b50' },
    smokeDark: { value: '#3d3539' },
    // ... and its red lamp breathes: on for most of a lampTime seconds, a soft glow round it.
    lampTime: { value: 1.6, min: 0.2, max: 6, step: 0.05 },
    lampColor: { value: '#ff3a2c' },
    lampSize: { value: 0.11, min: 0.02, max: 0.5, step: 0.005 },
    lampGlow: { value: 3.2, min: 1, max: 8, step: 0.1 },
    // The factory age (from factoryAt) is the bigger ground, and things happen one after another
    // from the moment it starts (seconds):
    // - the camera draws back (from pullAfter, over pullTime, eased in and out): pullBack more of
    //   its distance, its aim pullAim metres further back (minus = towards the back), its far
    //   plane pullFar metres further;
    // - the ground grows (from growAfter, over growTime): landSide metres more left and right,
    //   landBack behind, landFront in front; the old fences tip over outwards as it starts (the
    //   far ones first, over fenceSpread seconds) and a black iron railing goes up round the new
    //   edge after it (from railAfter, post after post round from the back over railTime seconds;
    //   railInset metres inside the edge, posts railGap apart, railHeight high, railPost thick;
    //   the iron's three colours);
    // - the old map is paved over the straw (from paveAfter), its trees going as it does;
    // - the barn, the shed, the trough, the barrel and the haystack topple over in a puff (and the
    //   wool things, the second pen and the silos are pressed down and go, as they came) (from
    //   houseAfter; backFall seconds each, each backStagger after the last, left to right) and the
    //   row of factory buildings pops up along the back of the bigger ground, rowStagger apart
    //   from backAfter seconds after the toppling starts. The row: rowScale times its models
    //   (made in sheep lengths, stage.unit metres each), its middle at x = rowX, its back line at
    //   z = rowZ (map metres).
    // Going back down the slider runs it all back, twice as fast (the buildings go at once).
    pullAfter: { value: 0, min: 0, max: 6, step: 0.05 },
    pullTime: { value: 2.2, min: 0.2, max: 6, step: 0.05 },
    pullBack: { value: 1.35, min: 0, max: 3, step: 0.01 },
    pullAim: { value: -13, min: -30, max: 10, step: 0.1 },
    pullFar: { value: 60, min: 0, max: 300, step: 1 },
    // ... a step at a time (src/factory/pull-steps.ts): the factory age takes it to stop 1 (pull1Back
    // of pullBack, pull1Aim of pullAim), and from stage pullNAt it goes on to stop N, gliding there
    // over pullStepTime seconds and standing still in between; from line2At it is all the way
    // (1, 1). Going back down the slider it goes back the same way.
    pullStepTime: { value: 1.4, min: 0.2, max: 5, step: 0.05 },
    pull1Back: { value: 0.6, min: 0, max: 1, step: 0.01 },
    pull1Aim: { value: 1.5, min: 0, max: 1.5, step: 0.01 },
    pull2At: { value: 70, min: 0, max: 101, step: 0.5 },
    pull2Back: { value: 0.65, min: 0, max: 1, step: 0.01 },
    pull2Aim: { value: 1.44, min: 0, max: 1.5, step: 0.01 },
    pull3At: { value: 73, min: 0, max: 101, step: 0.5 },
    pull3Back: { value: 0.7, min: 0, max: 1, step: 0.01 },
    pull3Aim: { value: 1.38, min: 0, max: 1.5, step: 0.01 },
    pull4At: { value: 76, min: 0, max: 101, step: 0.5 },
    pull4Back: { value: 0.75, min: 0, max: 1, step: 0.01 },
    pull4Aim: { value: 1.31, min: 0, max: 1.5, step: 0.01 },
    pull5At: { value: 80, min: 0, max: 101, step: 0.5 },
    pull5Back: { value: 0.8, min: 0, max: 1, step: 0.01 },
    pull5Aim: { value: 1.25, min: 0, max: 1.5, step: 0.01 },
    pull6At: { value: 83, min: 0, max: 101, step: 0.5 },
    pull6Back: { value: 0.85, min: 0, max: 1, step: 0.01 },
    pull6Aim: { value: 1.19, min: 0, max: 1.5, step: 0.01 },
    pull7At: { value: 86, min: 0, max: 101, step: 0.5 },
    pull7Back: { value: 0.9, min: 0, max: 1, step: 0.01 },
    pull7Aim: { value: 1.12, min: 0, max: 1.5, step: 0.01 },
    pull8At: { value: 90, min: 0, max: 101, step: 0.5 },
    pull8Back: { value: 0.95, min: 0, max: 1, step: 0.01 },
    pull8Aim: { value: 1.06, min: 0, max: 1.5, step: 0.01 },
    growAfter: { value: 0.7, min: 0, max: 6, step: 0.05 },
    growTime: { value: 1.8, min: 0.1, max: 6, step: 0.05 },
    landSide: { value: 20, min: 0, max: 40, step: 0.5 },
    landBack: { value: 21, min: 0, max: 40, step: 0.5 },
    landFront: { value: 6, min: 0, max: 40, step: 0.5 },
    fenceSpread: { value: 0.5, min: 0, max: 3, step: 0.05 },
    railAfter: { value: 2.3, min: 0, max: 8, step: 0.05 },
    railTime: { value: 0.9, min: 0.05, max: 4, step: 0.05 },
    railInset: { value: 0.9, min: 0, max: 5, step: 0.05 },
    railGap: { value: 1.8, min: 0.4, max: 6, step: 0.05 },
    railHeight: { value: 1.5, min: 0.2, max: 5, step: 0.05 },
    railPost: { value: 0.14, min: 0.02, max: 0.6, step: 0.01 },
    ironLight: { value: '#5a5254' },
    ironMid: { value: '#3b3436' },
    ironDark: { value: '#262123' },
    // Out on the new ground (beyond the painted shadows) a thing has a soft shadow of the box of
    // its foot: blobStrength dark, moved blobShiftX / blobShiftZ metres (away from the sun).
    blobStrength: { value: 0.75, min: 0, max: 1, step: 0.01 },
    blobShiftX: { value: 0.6, min: -5, max: 5, step: 0.05 },
    blobShiftZ: { value: -0.4, min: -5, max: 5, step: 0.05 },
    paveAfter: { value: 2.7, min: 0, max: 8, step: 0.05 },
    houseAfter: { value: 3.4, min: 0, max: 10, step: 0.05 },
    backFall: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    backStagger: { value: 0.12, min: 0, max: 1, step: 0.01 },
    // The rocks, bushes and the bit of fence of the meadow go as the straw goes down, its trees as
    // the old map is paved: each tips over and is squashed away over clearFall seconds, starting
    // clearLead seconds before the front gets to it (so from right to left), with a puff of dust.
    clearFall: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    clearLead: { value: 0.12, min: 0, max: 1, step: 0.01 },
    backAfter: { value: 0.3, min: 0, max: 2, step: 0.01 },
    rowStagger: { value: 0.16, min: 0, max: 1, step: 0.01 },
    // (their chimneys' puffs rowSmoke times the machine's)
    rowSmoke: { value: 3, min: 0.5, max: 8, step: 0.1 },
    rowScale: { value: 2.4, min: 0.2, max: 5, step: 0.01 },
    rowX: { value: 0, min: -30, max: 30, step: 0.1 },
    rowZ: { value: -32, min: -60, max: 0, step: 0.1 },
    // Show the spots the rules use (the way in, where cans come out, the slots), as little balls.
    marks: { value: false },
  },
  // --- The first level (src/level1/**, only with ?dev=level1): the life of the sheep. Map metres,
  // seconds. Start values, to be balanced later.
  level1: {
    // Grown sheep at the start, in full wool. A change starts the flock over.
    start: { value: 3, min: 2, max: 12, step: 1 },
    // --- The three stages of a sheep: the lamb, the half-grown one (teen), the grown one (adult).
    // Size against a grown sheep (each its own by up to sizeVary), and the build against a grown
    // sheep's: the head, the eyes on it, the legs (the room under the belly, and how thick they
    // are), the body's length. The lamb is a big head on short legs, not a small sheep.
    // Layers: the wool it carries at most. Eat: what a bite takes, times a grown sheep's. Food: what
    // it has to eat (fullness of the grass, times its grade) until it grows up by itself, slow on
    // purpose (on full grass a lamb eats 0.035 a second all told, a half-grown one 0.066: about 75 s
    // and 90 s). Walk: a grown sheep's speed, times sheep.walkSpeed; Pace: a lamb's and a half-grown
    // one's, against a grown one's (strolling and on its way alike: initial 0.5 and 0.75, the smaller
    // the slower). Trip: on its way to one of the things it walks this many times as fast as it strolls
    // (a stroll all the same: much faster its steps are a patter). Turn: how nimbly it turns, times a grown sheep. Idles / Grazes / Walks: how often it picks
    // each, times sheep.weight*. Away .. Nap: in place of sheepMotion.*Every (seconds of standing, 0 =
    // never). The lamb hops about (lambHop
    // times as high as sheepMotion.hopHeight) and stays within lambNear m of a grown sheep; lambFar m from it, it goes after it.
    lambSize: { value: 0.56, min: 0.2, max: 1.6, step: 0.01 },
    teenSize: { value: 0.76, min: 0.2, max: 1.6, step: 0.01 },
    adultSize: { value: 1.0, min: 0.2, max: 1.6, step: 0.01 },
    lambHead: { value: 1.5, min: 0.5, max: 2, step: 0.01 },
    teenHead: { value: 1.14, min: 0.5, max: 2, step: 0.01 },
    adultHead: { value: 1, min: 0.5, max: 2, step: 0.01 },
    lambEyes: { value: 1.12, min: 0.5, max: 2, step: 0.01 },
    teenEyes: { value: 1.04, min: 0.5, max: 2, step: 0.01 },
    adultEyes: { value: 1, min: 0.5, max: 2, step: 0.01 },
    lambLegs: { value: 0.8, min: 0.3, max: 1.6, step: 0.01 },
    teenLegs: { value: 1.06, min: 0.3, max: 1.6, step: 0.01 },
    adultLegs: { value: 1, min: 0.3, max: 1.6, step: 0.01 },
    lambLegWidth: { value: 1.2, min: 0.5, max: 2, step: 0.01 },
    teenLegWidth: { value: 1, min: 0.5, max: 2, step: 0.01 },
    adultLegWidth: { value: 1, min: 0.5, max: 2, step: 0.01 },
    lambLong: { value: 0.8, min: 0.5, max: 1.4, step: 0.01 },
    teenLong: { value: 0.95, min: 0.5, max: 1.4, step: 0.01 },
    adultLong: { value: 1, min: 0.5, max: 1.4, step: 0.01 },
    lambLayers: { value: 1, min: 0, max: 6, step: 1 },
    teenLayers: { value: 3, min: 0, max: 6, step: 1 },
    adultLayers: { value: 6, min: 0, max: 6, step: 1 },
    lambEat: { value: 0.4, min: 0, max: 3, step: 0.01 },
    teenEat: { value: 0.7, min: 0, max: 3, step: 0.01 },
    adultEat: { value: 1, min: 0, max: 3, step: 0.01 },
    // (lambFood: initial 1.4, down from 2.6 to make up for its slower walk: on its own with a grown sheep
    // on full grass it grows up in 113 s as it did in 111 s before; the first level uses market.paceLambFood)
    lambFood: { value: 1.4, min: 0, max: 100, step: 0.1 },
    teenFood: { value: 5.9, min: 0, max: 100, step: 0.1 },
    adultWalk: { value: 0.85, min: 0.1, max: 4, step: 0.01 },
    lambPace: { value: 0.5, min: 0.1, max: 3, step: 0.01 },
    teenPace: { value: 0.75, min: 0.1, max: 3, step: 0.01 },
    adultTrip: { value: 1.4, min: 0.3, max: 6, step: 0.05 },
    lambTurn: { value: 2.8, min: 0.2, max: 8, step: 0.05 },
    teenTurn: { value: 1.7, min: 0.2, max: 8, step: 0.05 },
    adultTurn: { value: 1, min: 0.2, max: 8, step: 0.05 },
    lambIdles: { value: 1, min: 0, max: 5, step: 0.05 },
    teenIdles: { value: 1, min: 0, max: 5, step: 0.05 },
    adultIdles: { value: 1, min: 0, max: 5, step: 0.05 },
    lambGrazes: { value: 1, min: 0, max: 5, step: 0.05 },
    teenGrazes: { value: 2, min: 0, max: 5, step: 0.05 },
    adultGrazes: { value: 3, min: 0, max: 5, step: 0.05 },
    lambWalks: { value: 1.4, min: 0, max: 5, step: 0.05 },
    teenWalks: { value: 1.2, min: 0, max: 5, step: 0.05 },
    adultWalks: { value: 1, min: 0, max: 5, step: 0.05 },
    lambAway: { value: 8, min: 0, max: 120, step: 1 },
    teenAway: { value: 10, min: 0, max: 120, step: 1 },
    adultAway: { value: 9, min: 0, max: 120, step: 1 },
    lambStretch: { value: 0, min: 0, max: 300, step: 1 },
    teenStretch: { value: 0, min: 0, max: 300, step: 1 },
    adultStretch: { value: 22, min: 0, max: 300, step: 1 },
    lambRear: { value: 0, min: 0, max: 300, step: 1 },
    teenRear: { value: 45, min: 0, max: 300, step: 1 },
    adultRear: { value: 0, min: 0, max: 300, step: 1 },
    lambDash: { value: 0, min: 0, max: 1200, step: 1 },
    teenDash: { value: 9, min: 0, max: 1200, step: 1 },
    adultDash: { value: 0, min: 0, max: 1200, step: 1 },
    lambBound: { value: 7, min: 0, max: 1200, step: 1 },
    teenBound: { value: 0, min: 0, max: 1200, step: 1 },
    adultBound: { value: 0, min: 0, max: 1200, step: 1 },
    lambShake: { value: 0, min: 0, max: 600, step: 1 },
    teenShake: { value: 90, min: 0, max: 600, step: 1 },
    adultShake: { value: 90, min: 0, max: 600, step: 1 },
    lambNap: { value: 0, min: 0, max: 7200, step: 1 },
    teenNap: { value: 0, min: 0, max: 7200, step: 1 },
    adultNap: { value: 60, min: 0, max: 7200, step: 1 },
    sizeVary: { value: 0.03, min: 0, max: 0.3, step: 0.01 },
    lambHop: { value: 1.9, min: 0, max: 5, step: 0.05 },
    // A lamb's hops as it walks: each takes this many times as long as sheepMotion.hopTime, this many
    // times as long of it in the air (the rest it is down on its feet), and it is full height from its
    // own stroll speed up (slower, lower). Initial values, nobody set them: a lamb at half a grown
    // sheep's speed hops half as often as one at the old speed did, not as often with steps a quarter
    // as long. ?variant=lambhop=quick puts the timing back as it was (short hops at the old rate);
    // =pause keeps the old quick hop in the air, with a longer rest on its feet between.
    lambHopLong: { value: 2, min: 0.5, max: 5, step: 0.05 },
    lambHopAir: { value: 2, min: 0.5, max: 5, step: 0.05 },
    lambFar: { value: 4, min: 1, max: 20, step: 0.1 },
    lambNear: { value: 1.8, min: 0.3, max: 10, step: 0.1 },
    // A grown sheep that has lain down by itself sleeps this long, seconds.
    napTime: { value: 14, min: 2, max: 120, step: 1 },
    // About to grow up by itself: it is pressed down and shivers for ripeTime s. Then in one frame it is past
    // its new size by growOver, stretched by growStretch, held so for growStop s, and springs back with a wobble
    // growWobble times the merge pop's.
    ripeTime: { value: 0.5, min: 0, max: 3, step: 0.01 },
    growOver: { value: 0.22, min: 0, max: 1, step: 0.01 },
    growStretch: { value: 0.18, min: 0, max: 0.6, step: 0.01 },
    growStop: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    growWobble: { value: 1.3, min: 0, max: 4, step: 0.05 },
    // The most sheep there may be on the meadow (no lamb is born past it).
    most: { value: 24, min: 3, max: 60, step: 1 },
    // A hop in or out of a thing on the meadow: how high over the higher end of its way, how long,
    // stretched by this share as it leaves and as it comes down, pressed by this share as it lands.
    hopHeight: { value: 0.9, min: 0, max: 4, step: 0.05 },
    hopTime: { value: 0.42, min: 0.05, max: 2, step: 0.01 },
    hopStretch: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    landSquash: { value: 0.26, min: 0, max: 0.6, step: 0.01 },
    // The heart over a sheep that may have a lamb: size, how far its tip is over the sheep as it is seen, how quickly
    // it follows how that moves, popping up (heartWait s late) over heartIn s, gone over heartOut s once spent, swaying
    // by heartSway rad; its fill, its edge, and the paper rim round it.
    heartSize: { value: 0.72, min: 0.1, max: 3, step: 0.01 },
    heartUp: { value: 0.26, min: 0, max: 3, step: 0.01 },
    heartFollow: { value: 11, min: 1, max: 60, step: 0.5 },
    heartWait: { value: 0, min: 0, max: 3, step: 0.01 },
    heartIn: { value: 0.5, min: 0.05, max: 2, step: 0.01 },
    heartOut: { value: 0.28, min: 0.02, max: 2, step: 0.01 },
    heartSway: { value: 0.14, min: 0, max: 1, step: 0.01 },
    heartFill: { value: '#ff6f91' },
    heartEdge: { value: '#c93a68' },
    heartRim: { value: '#fff6ea' },
    // Hearts come of themselves over grown sheep, once there is a house: so many seconds after the last one was spent
    // (least, most), for each level of it (first values, to be tried).
    heartLeast1: { value: 60, min: 1, max: 600, step: 1 },
    heartMost1: { value: 90, min: 1, max: 600, step: 1 },
    heartLeast2: { value: 30, min: 1, max: 600, step: 1 },
    heartMost2: { value: 45, min: 1, max: 600, step: 1 },
    heartLeast3: { value: 20, min: 1, max: 600, step: 1 },
    heartMost3: { value: 35, min: 1, max: 600, step: 1 },
    // Two with hearts go to the house together (given up after pairMost s); pairNear m from the door (or nearer) is near enough to go in as soon as the other is there too.
    pairNear: { value: 5.2, min: 1, max: 15, step: 0.1 },
    pairMost: { value: 120, min: 5, max: 600, step: 1 },
    // So many pairs at once on their way or about it (more would jam its door; first value).
    pairs: { value: 2, min: 1, max: 12, step: 1 },
    // Sheep go to the things on the meadow by themselves: about every wantEvery s one thinks of it and,
    // if one of them would take it and has a place, sets off with a chance of wantChance (0: none of them
    // ever goes anywhere by itself; given up after tripMost s). With no place it hangs about waitNear .. waitFar m from the door, looks
    // again every waitEvery s, and lies down meanwhile with a chance of waitLie each time.
    wantEvery: { value: 7, min: 0.5, max: 120, step: 0.5 },
    wantChance: { value: 0.65, min: 0, max: 1, step: 0.01 },
    tripMost: { value: 110, min: 5, max: 300, step: 1 },
    waitNear: { value: 2.6, min: 0, max: 10, step: 0.1 },
    waitFar: { value: 4.2, min: 0, max: 15, step: 0.1 },
    waitEvery: { value: 2.5, min: 0.2, max: 60, step: 0.1 },
    waitLie: { value: 0.2, min: 0, max: 1, step: 0.01 },
    // A newborn pops out in an arc: how far, how high, how big at first (it grows to its size on the way), how long, and how often it bounces.
    birthFar: { value: 2.4, min: 0.5, max: 8, step: 0.1 },
    birthHeight: { value: 2, min: 0, max: 6, step: 0.1 },
    birthSize: { value: 0.4, min: 0.05, max: 1, step: 0.01 },
    birthBounces: { value: 2, min: 0, max: 5, step: 1 },
    birthTime: { value: 0.7, min: 0.1, max: 3, step: 0.01 },
  },
  // --- The first level's end (src/burst/**, only with ?dev=level1): the thing under the cloth, the
  // wind, every sheep's wool bursting at once, the picture full of wool. Metres, seconds, shares.
  burst: {
    // The cloth: where, half its width, how deep its hem stands in the ground, how far round it a press counts (times its width).
    x: { value: 14.3, min: -18, max: 18, step: 0.1 },
    z: { value: 5.3, min: -14, max: 14, step: 0.1 },
    size: { value: 2, min: 0.4, max: 5, step: 0.05 },
    sink: { value: 0.16, min: 0, max: 1, step: 0.01 },
    reach: { value: 1.25, min: 0.5, max: 3, step: 0.05 },
    clothLight: { value: '#c6b8e0' },
    clothMid: { value: '#9384b6' },
    clothDark: { value: '#5f578c' },
    clothUnder: { value: 0.36, min: 0, max: 1, step: 0.01 },
    // It springs up over upTime; a push from inside (now and then); paid for, it trembles and swells until it goes by itself after auto.
    upTime: { value: 0.75, min: 0.1, max: 3, step: 0.01 },
    push: { value: 1, min: 0, max: 2, step: 0.01 },
    rock: { value: 0.16, min: 0, max: 0.6, step: 0.01 },
    shake: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    urge: { value: 0.34, min: 0, max: 1, step: 0.01 },
    auto: { value: 9, min: 1, max: 60, step: 0.5 },
    // Pulled: so many px up and it is off; its top goes up by pullUp at most.
    pullFar: { value: 70, min: 10, max: 400, step: 5 },
    pullUp: { value: 1.5, min: 0, max: 5, step: 0.05 },
    // Off: up and over the meadow, turning over flyTurns times, out of the picture after about flyTime.
    flyTime: { value: 2, min: 0.3, max: 5, step: 0.05 },
    flyUp: { value: 8.5, min: 0, max: 40, step: 0.5 },
    flyFar: { value: 21, min: 0, max: 40, step: 0.5 },
    flyTurns: { value: 1.25, min: 0, max: 4, step: 0.05 },
    // The wind: sets off after windWait, so fast; the grass in it is bent by `bend`, hardest over bendTail m behind its
    // front, then bendAfter of it blows on, its tips lighter by bendLight; petals and white puffs a second, their sizes.
    windWait: { value: 0.16, min: 0, max: 2, step: 0.01 },
    windSpeed: { value: 21, min: 2, max: 60, step: 0.5 },
    bend: { value: 1.3, min: 0, max: 2, step: 0.01 },
    bendTail: { value: 6, min: 0.5, max: 20, step: 0.1 },
    bendAfter: { value: 0.5, min: 0, max: 1, step: 0.01 },
    bendLight: { value: 1.1, min: 0, max: 3, step: 0.01 },
    petals: { value: 420, min: 0, max: 900, step: 5 },
    petalSize: { value: 0.32, min: 0.02, max: 1, step: 0.01 },
    // strokes of air a second, how long and wide (m)
    strokes: { value: 46, min: 0, max: 200, step: 1 },
    strokeLong: { value: 5, min: 0.2, max: 15, step: 0.1 },
    strokeWide: { value: 0.3, min: 0.01, max: 1, step: 0.01 },
    dust: { value: 60, min: 0, max: 400, step: 5 },
    dustSize: { value: 0.3, min: 0.02, max: 1.5, step: 0.01 },
    // A sheep: starts (a hop so high), leans by `lean` rad and is shoved by `slide` m, its wool pops out in `steps` goes (layer s
    // each, stretched by pop): what it lacks, then past full by `over` m, the whole of it `swell` bigger; then it trembles; the
    // last one all out, `full` s later everything stops for stop s.
    startle: { value: 0.32, min: 0, max: 2, step: 0.01 },
    lean: { value: 0.46, min: 0, max: 1.2, step: 0.01 },
    slide: { value: 0.4, min: 0, max: 2, step: 0.01 },
    steps: { value: 5, min: 1, max: 10, step: 1 },
    layer: { value: 0.18, min: 0.03, max: 0.6, step: 0.01 },
    pop: { value: 0.28, min: 0, max: 0.6, step: 0.01 },
    swell: { value: 0.26, min: 0, max: 0.6, step: 0.01 },
    over: { value: 0.32, min: 0, max: 0.6, step: 0.01 },
    tremble: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    full: { value: 0.35, min: 0, max: 2, step: 0.01 },
    stop: { value: 0.34, min: 0, max: 1.5, step: 0.01 },
    // The burst: the picture is full of wool after cover s, for hold s. So many balls (and huge ones right in front), first
    // so big (m), thrown so far (m); they end up depth .. depth + deep m from the camera. A huge one: how far off, its radius (half heights of the picture).
    cover: { value: 1.15, min: 0.3, max: 4, step: 0.01 },
    hold: { value: 0.4, min: 0, max: 3, step: 0.01 },
    balls: { value: 120, min: 20, max: 260, step: 1 },
    giants: { value: 5, min: 0, max: 12, step: 1 },
    first: { value: 0.56, min: 0.05, max: 1.5, step: 0.01 },
    throw: { value: 4.5, min: 0, max: 15, step: 0.1 },
    depth: { value: 13, min: 3, max: 30, step: 0.5 },
    deep: { value: 5, min: 0, max: 20, step: 0.5 },
    giantDepth: { value: 7, min: 2, max: 20, step: 0.5 },
    giantSize: { value: 0.46, min: 0.1, max: 1.5, step: 0.01 },
    // As it goes off the picture jolts by so many px, over so long.
    jolt: { value: 9, min: 0, max: 40, step: 0.5 },
    joltTime: { value: 0.32, min: 0.05, max: 1, step: 0.01 },
    // It leaves over drain s, a ball flies fly s to the counter, at most flySize big (m) on the way.
    drain: { value: 2.1, min: 0.3, max: 8, step: 0.05 },
    fly: { value: 0.62, min: 0.1, max: 3, step: 0.01 },
    flySize: { value: 0.55, min: 0.1, max: 3, step: 0.01 },
    // Shorn: thrown up so high; then, joyWait after the picture opens, they all hop joyHops times, joyTime each, so high.
    shorn: { value: 0.7, min: 0, max: 3, step: 0.05 },
    joyWait: { value: 0.75, min: 0, max: 5, step: 0.05 },
    joyHops: { value: 5, min: 0, max: 12, step: 1 },
    joyTime: { value: 0.5, min: 0.2, max: 1.5, step: 0.01 },
    joy: { value: 1.05, min: 0, max: 3, step: 0.05 },
  },
  // --- The first level's three things (src/stations/**, only with ?dev=level1). Metres, seconds,
  // shares. Sizes by eye on the storyboard; times by eye frame by frame.
  stations: {
    // What they are drawn as: clay like the farm's buildings, lumps like the trees and the sheep, or the older models.
    look: option('clay', ['clay', 'puff', 'model']),
    // Which level of each stands (0 = none). The house: how quick it is, the cakes and the stand: sheep at once (1, 2, 4).
    houseLevel: { value: 1, min: 0, max: 3, step: 1 },
    cakeLevel: { value: 1, min: 0, max: 3, step: 1 },
    standLevel: { value: 1, min: 0, max: 3, step: 1 },
    // Where they stand: the house left and back, the cakes (one after another as there are more) left in
    // front, the stand right of the middle; how far the house and the stand are turned (degrees).
    houseX: { value: -8.57, min: -16, max: 16, step: 0.01 },
    houseZ: { value: -4.94, min: -12, max: 12, step: 0.01 },
    houseTurn: { value: 25, min: -180, max: 180, step: 1 },
    cake1X: { value: -8.4, min: -16, max: 16, step: 0.01 },
    cake1Z: { value: 5.95, min: -12, max: 12, step: 0.01 },
    cake2X: { value: -2.97, min: -16, max: 16, step: 0.01 },
    cake2Z: { value: 7.66, min: -12, max: 12, step: 0.01 },
    cake3X: { value: -10.76, min: -16, max: 16, step: 0.01 },
    cake3Z: { value: 3.96, min: -12, max: 12, step: 0.01 },
    cake4X: { value: -5.77, min: -16, max: 16, step: 0.01 },
    cake4Z: { value: 7.61, min: -12, max: 12, step: 0.01 },
    standX: { value: 5.16, min: -16, max: 16, step: 0.01 },
    standZ: { value: 0.72, min: -12, max: 12, step: 0.01 },
    // (on top of how far each level of it is turned)
    standTurn: { value: -131, min: -180, max: 180, step: 1 },
    // Their sizes: times the model's own (a sheep length is stage.unit metres).
    houseSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    standSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    poleSize: { value: 1, min: 0.3, max: 2, step: 0.01 },
    cakeSize: { value: 1.3, min: 0.3, max: 3, step: 0.01 },
    cakePuffSize: { value: 1, min: 0.3, max: 3, step: 0.01 },
    // The plate lies on top of the grass, so high (m): the model's, and the one of lumps (a little down in it).
    cakeUp: { value: 0.24, min: 0, max: 1, step: 0.01 },
    cakePuffUp: { value: 0.28, min: 0, max: 1, step: 0.01 },
    // The paper heart over the door of the house of lumps: its colour and its shade, its paper rim, and how it is lit.
    heart: { value: '#e58d9b' },
    heartShade: { value: '#a9688f' },
    heartRim: { value: '#fff3e4' },
    heartLit: { value: '#ffe7a6' },
    // The clay house's own heart and door when somebody is inside.
    clayHeartLit: { value: '#ffa48c' },
    clayDoorLit: { value: '#ffdc92' },
    // The heart on its door while sheep are in it: how wide (model units), how far up the door (share of its height) and in front of it, how far it leans back (rad); pale, the part that is full, the line on top of that, its rim.
    doorHeartSize: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    doorHeartUp: { value: 0.72, min: 0, max: 2, step: 0.01 },
    doorHeartOut: { value: 0.07, min: -0.2, max: 0.5, step: 0.005 },
    doorHeartLean: { value: 0.35, min: -1, max: 1, step: 0.01 },
    doorHeartPale: { value: '#f3ddd0' },
    doorHeartPaleShade: { value: '#d3b0aa' },
    doorHeart: { value: '#ff6f91' },
    doorHeartShade: { value: '#d4527c' },
    doorHeartTop: { value: '#ffd3cf' },
    doorHeartRim: { value: '#fff3e4' },
    doorHeartRimShade: { value: '#d9bfae' },
    // It pops out over doorHeartIn s, drains over doorHeartDrain s when a sheep is taken out.
    doorHeartIn: { value: 0.38, min: 0.05, max: 2, step: 0.01 },
    doorHeartDrain: { value: 0.35, min: 0.05, max: 2, step: 0.01 },
    // Looking up as a sheep it would take is picked up: our bounce, how long, how far it turns, how far it swells.
    cueTime: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    cueTurn: { value: 0.05, min: 0, max: 0.4, step: 0.005 },
    cueSwell: { value: 0.1, min: 0, max: 0.6, step: 0.01 },
    // --- the stand
    // All together once every cushion is taken (off: each time one is).
    standFull: { value: true },
    // ... or this long after the last one sat down (each one that does begins it anew); the beat before it starts.
    standWait: { value: 3, min: 0, max: 60, step: 0.5 },
    standBeat: { value: 0.3, min: 0, max: 2, step: 0.01 },
    // Layers of wool a sheep the hand brings needs at least.
    standMinLayers: { value: 1, min: 1, max: 6, step: 1 },
    // How far outside the disc the hand may let go (m).
    standReach: { value: 0.5, min: 0, max: 3, step: 0.05 },
    standHop: { value: 0.4, min: 0.1, max: 1.5, step: 0.01 },
    standHopHeight: { value: 1, min: 0, max: 4, step: 0.05 },
    // Ducking, the wool coming off, the stop before the ball goes; all but the stop this much shorter after the first time.
    standWind: { value: 0.36, min: 0.05, max: 2, step: 0.01 },
    standSpin: { value: 1.9, min: 0.2, max: 6, step: 0.05 },
    standHold: { value: 0.16, min: 0, max: 1, step: 0.01 },
    standShort: { value: 0.72, min: 0.2, max: 1, step: 0.01 },
    // The wool comes slow at first, then fast (1 = evenly).
    standTug: { value: 1.35, min: 0.5, max: 4, step: 0.05 },
    standShiver: { value: 0.085, min: 0, max: 0.4, step: 0.005 },
    // The bare sheep's jump (m); hopping down so long after the ball went, one after another, this far past the rim.
    standJump: { value: 0.75, min: 0, max: 3, step: 0.05 },
    standOut: { value: 0.85, min: 0, max: 3, step: 0.01 },
    standGap: { value: 0.13, min: 0, max: 1, step: 0.01 },
    standFar: { value: 1.5, min: 0, max: 5, step: 0.05 },
    // The pole at full speed (radians a second); the ball of one full sheep (6 puffs; radius), a strand (radius).
    poleSpin: { value: 15, min: 1, max: 60, step: 0.5 },
    ballSize: { value: 1.25, min: 0.2, max: 3, step: 0.05 },
    strand: { value: 0.085, min: 0.01, max: 0.4, step: 0.005 },
    // --- the cakes
    // The sheep stands on this side of its plate (a direction on the map), its middle this far (times its size) from the cake's edge.
    cakeSideX: { value: -1, min: -1, max: 1, step: 0.05 },
    cakeSideZ: { value: -0.4, min: -1, max: 1, step: 0.05 },
    // Which side that is for the sheep that comes: 'near' the side it comes from, anywhere from
    // cakeFront to cakeBehind degrees round the plate from the camera's side of it, to the left or to
    // the right (further behind, the cake hides its head as it bites; further before it, its head
    // hides the bite); 'two' the side above or the same on the right, whichever it is on; 'fixed' the side above
    // and no other, as it was. Where there is no room for it (another plate, the fence) it takes the
    // nearest side that has. First values, nobody has settled them.
    cakeFrom: option('near', ['near', 'two', 'fixed']),
    cakeFront: { value: 30, min: 0, max: 180, step: 1 },
    cakeBehind: { value: 125, min: 0, max: 180, step: 1 },
    // A bite tips what is left of the cake away from the sheep by this many radians for every one of
    // its height the bite presses it (0: it is only pressed). First value.
    cakeShove: { value: 1, min: 0, max: 2, step: 0.01 },
    cakeNose: { value: 1.45, min: 0.2, max: 3, step: 0.05 },
    // ... and this much further back (m); it comes this much nearer for a bite.
    cakeBack: { value: 0.4, min: 0, max: 2, step: 0.05 },
    cakeLunge: { value: 0.5, min: 0, max: 2, step: 0.05 },
    // How far outside the plate the hand may let go (m).
    cakeReach: { value: 1, min: 0, max: 3, step: 0.05 },
    // While a sheep stands beside it eating (and grown, until it hops off), the others keep off where
    // it stands as off the plate: a disc this many times its size round its middle (0: only the
    // sheep's own outline keeps them off). Start value.
    cakeEater: { value: 0, min: 0, max: 2, step: 0.05 },
    cakeHop: { value: 0.36, min: 0.1, max: 1.5, step: 0.01 },
    // Leaning back with a breath, blowing, one bite, swallowing, the stop before it is bigger; all but the stop and the blow this much shorter after the first time.
    cakeLean: { value: 0.55, min: 0.05, max: 2, step: 0.01 },
    cakeBlow: { value: 0.26, min: 0.05, max: 2, step: 0.01 },
    cakeBite: { value: 0.36, min: 0.1, max: 2, step: 0.01 },
    cakeGulp: { value: 0.42, min: 0.05, max: 2, step: 0.01 },
    cakeHold: { value: 0.2, min: 0, max: 1, step: 0.01 },
    cakeShort: { value: 0.75, min: 0.2, max: 1, step: 0.01 },
    // The moment it has grown: up to this many times its new size, hanging there so long.
    cakeBig: { value: 1.55, min: 1, max: 3, step: 0.01 },
    cakeHang: { value: 0.34, min: 0.1, max: 2, step: 0.01 },
    // Bigger, it looks itself over so long before it hops off; a new cake so long after that.
    cakeOut: { value: 1.75, min: 0.2, max: 4, step: 0.05 },
    cakeNew: { value: 5, min: 0.2, max: 60, step: 0.1 },
    // The party hat: its width on a grown sheep (m), how far above the middle of the head (m), how long it stays on (s).
    hatSize: { value: 1, min: 0.1, max: 2, step: 0.01 },
    hatUp: { value: 0.36, min: -0.5, max: 2, step: 0.01 },
    hatTime: { value: 6, min: 0.5, max: 60, step: 0.5 },
    // --- the house
    // Seconds from the second sheep in the house to the lamb, for each of its levels (first values, to be tried).
    houseTime1: { value: 10, min: 1, max: 60, step: 0.5 },
    houseTime2: { value: 6, min: 1, max: 60, step: 0.5 },
    houseTime3: { value: 3, min: 1, max: 60, step: 0.5 },
    // One alone inside comes out again after so long (first value).
    houseWait: { value: 20, min: 1, max: 120, step: 0.5 },
    houseHop: { value: 0.36, min: 0.1, max: 1.5, step: 0.01 },
    houseReach: { value: 0.6, min: 0, max: 3, step: 0.05 },
    // Hearts out of the chimneys until the heart on the house is full, for each level; the stop at the end, full (after the first time shorter by houseShort), the bang held.
    housePuffs1: { value: 12, min: 0, max: 40, step: 1 },
    housePuffs2: { value: 12, min: 0, max: 40, step: 1 },
    housePuffs3: { value: 10, min: 0, max: 40, step: 1 },
    // Until then it breathes so many times a second, at first and at the end, sways by so much (rad) at the end, and is knocked from inside so hard (times a full rock of houseRock s).
    houseSlow: { value: 0.7, min: 0.1, max: 4, step: 0.05 },
    houseFast: { value: 2.2, min: 0.1, max: 6, step: 0.05 },
    houseSway: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    houseKnock: { value: 0.6, min: 0, max: 1.5, step: 0.05 },
    houseRock: { value: 0.42, min: 0.1, max: 2, step: 0.01 },
    houseStop: { value: 0.5, min: 0, max: 2, step: 0.01 },
    houseHold: { value: 0.12, min: 0, max: 1, step: 0.01 },
    // At the bang it is this much longer (share of its height): the model, the house of lumps.
    houseLong: { value: 0.52, min: 0, max: 2, step: 0.01 },
    housePuffLong: { value: 0.85, min: 0, max: 2, step: 0.01 },
    houseShort: { value: 0.75, min: 0.2, max: 1, step: 0.01 },
    // The parents land this far to the sides (m); the lamb goes this high over the chimney, this long, landing this far in front of the house.
    houseOut: { value: 2.6, min: 0.5, max: 8, step: 0.1 },
    houseLambUp: { value: 3.2, min: 0, max: 8, step: 0.1 },
    houseLambTime: { value: 1.15, min: 0.2, max: 3, step: 0.01 },
    houseLambFar: { value: 3.8, min: 0.5, max: 10, step: 0.1 },
    // --- The trodden earth round their feet (src/stations/ground.ts, src/grass/earth.ts): how far it
    // reaches past the house and the stand, past a plate (m); out of the house's door, and how much
    // wider than the door; over how far the grass runs out into it; how long it takes to spread.
    groundOn: { value: true },
    groundAround: { value: 0.4, min: 0, max: 3, step: 0.05 },
    groundPlate: { value: 0.24, min: 0, max: 2, step: 0.05 },
    groundDoor: { value: 1, min: 0, max: 5, step: 0.1 },
    groundDoorSide: { value: 0.35, min: 0, max: 2, step: 0.05 },
    groundSoft: { value: 0.9, min: 0.05, max: 4, step: 0.05 },
    groundTime: { value: 0.4, min: 0.02, max: 3, step: 0.02 },
    // How soft the edge is of a shadow thrown on one of the things (a sheep's on the cushion; m).
    shadeSoft: { value: 0.1, min: 0.01, max: 0.6, step: 0.01 },
    // --- Look 'clay' (src/props/level1-clay.ts): drawn as the farm's buildings are; these are its own
    // numbers, begun from the farm's (tune scene.*), brighter and with more light and shade: they stand
    // in front, in the sun, beside white sheep. Grey taken in, the tint and how far towards it, brightness;
    clayDesat: { value: 0.2, min: 0, max: 1, step: 0.01 },
    clayTint: { value: '#a08c78' },
    clayTintMix: { value: 0.1, min: 0, max: 1, step: 0.01 },
    clayBright: { value: 1.1, min: 0.3, max: 2, step: 0.01 },
    // the ramp's three colours, its softness (times toon.soft) and shift;
    clayLight: { value: '#fff6e8' },
    clayMid: { value: '#dfd1d4' },
    clayDark: { value: '#9f8dab' },
    clayRampSoft: { value: 1, min: 0.1, max: 6, step: 0.05 },
    clayRampShift: { value: 0, min: -1, max: 1, step: 0.01 },
    // normals smoothed over its edges (0: they are as they should be already), rounded towards the whole shape's, darker low down;
    claySmooth: { value: 0, min: 0, max: 1, step: 0.01 },
    clayRound: { value: 0.3, min: 0, max: 1, step: 0.01 },
    clayUnder: { value: 0.25, min: 0, max: 1, step: 0.01 },
    clayUnderFrom: { value: -1, min: -1.5, max: 1.5, step: 0.01 },
    clayUnderTo: { value: -0.2, min: -1.5, max: 1.5, step: 0.01 },
    // paper grain: fibres, specks, size (m); none so near;
    clayGrain: { value: 0, min: 0, max: 0.4, step: 0.005 },
    clayGrainSpeck: { value: 0, min: 0, max: 0.4, step: 0.005 },
    clayGrainSize: { value: 0.35, min: 0.02, max: 3, step: 0.01 },
    // how far it is sunk into the ground (m), and how high its plate lies.
    claySink: { value: 0.08, min: 0, max: 0.6, step: 0.01 },
    clayCakeUp: { value: 0.24, min: 0, max: 1, step: 0.01 },
  },
  // --- The paints of the first level's things made of lumps (src/props/lump-material.ts): sunny
  // side, middle, shade (the shade turned cooler, towards mauve, as everything's here).
  paint: {
    // A lump's own ramp (src/props/toon.ts), and that of the pale paints (wall, cream, plate).
    soft: { value: 1, min: 0.1, max: 6, step: 0.05 },
    shift: { value: 0, min: -1, max: 1, step: 0.01 },
    paleSoft: { value: 1.5, min: 0.1, max: 6, step: 0.05 },
    paleShift: { value: 0.18, min: -1, max: 1, step: 0.01 },
    wallLight: { value: '#fdf1de' },
    wallMid: { value: '#f3e1d2' },
    wallDark: { value: '#d3c0cf' },
    roofLight: { value: '#f9d6c2' },
    roofMid: { value: '#dca096' },
    roofDark: { value: '#9a7691' },
    cocoaLight: { value: '#ad8872' },
    cocoaMid: { value: '#8f6c5d' },
    cocoaDark: { value: '#67505e' },
    roseLight: { value: '#efc0b5' },
    roseMid: { value: '#d99c9c' },
    roseDark: { value: '#94769b' },
    creamLight: { value: '#fdf4e6' },
    creamMid: { value: '#f4e6da' },
    creamDark: { value: '#c8b9d2' },
    mistLight: { value: '#c0d0e2' },
    mistMid: { value: '#96abca' },
    mistDark: { value: '#7079a6' },
    strawLight: { value: '#f0d696' },
    strawMid: { value: '#d6b276' },
    strawDark: { value: '#97808f' },
    plateLight: { value: '#f6f1ee' },
    plateMid: { value: '#dcdbe5' },
    plateDark: { value: '#9c9ac0' },
    berryLight: { value: '#e69a88' },
    berryMid: { value: '#cf6f6c' },
    berryDark: { value: '#8a5173' },
    leafLight: { value: '#c6cf7a' },
    leafMid: { value: '#84a64c' },
    leafDark: { value: '#5d6a56' },
    spongeLight: { value: '#f5dfae' },
    spongeMid: { value: '#e3c08c' },
    spongeDark: { value: '#a68b98' },
    matLight: { value: '#f6cdb9' },
    matMid: { value: '#dda296' },
    matDark: { value: '#98728d' },
    seatLight: { value: '#fdecd9' },
    seatMid: { value: '#f1dbc9' },
    seatDark: { value: '#bfa6bd' },
    candyLight: { value: '#e8a096' },
    candyMid: { value: '#cf8283' },
    candyDark: { value: '#8e6085' },
    flameLight: { value: '#fff0c2' },
    flameMid: { value: '#f8cf8c' },
    flameDark: { value: '#eeae80' },
    glowLight: { value: '#fffbea' },
    glowMid: { value: '#fff6d8' },
    glowDark: { value: '#fdebc0' },
  },
  // --- The third level's claws (src/level3/claw-path.ts): an arm on a post at each line's start
  // turns from over its first tray to over the lambs' trough and back (its round is the move
  // level3actClaw). A crane: the arm turns, a runner goes along it and lets the hand down on a
  // cord. The fingertips go round as high as the cord winds up (level3actClaw.cordTop) and down to
  // `low` metres in the trough. First values; nobody has settled them.
  level3claw: {
    // (0.43 = 1.35 - level3sheep.grip: the hand let down till its palm is on the lamb's back, the hub's
    // shoulder level with the trough's rim, so the hooks reach in under its belly, and the lamb does
    // not jump as they shut; tried on the page. 0.85 was for the old straight fingers, 1.25 shut them
    // over its back.)
    low: { value: 0.43, min: 0.3, max: 6, step: 0.05 },
  },
  // --- The third level's sheep (src/level3/sheep/**): the first level's own sheep, as big as they
  // are there, on the trays, in the trough and on the claws. First values, set by eye on screen at
  // 1188 x 716; nobody has settled them.
  level3sheep: {
    // The sheep here are 13-57 px long: their coat's big balls are drawn rounded to clumpDetail
    // (the first level's sheepLook2.clumpDetail, 3), with coatBig / coatMid / coatFine big, middle
    // and small balls (its 10 / 20 / 30), and their bodies with nubs bumps (its sheepLook2.nubs,
    // 46), for fewer triangles; set on this page only. 11,008 triangles a sheep (was 25,088 with
    // 2 / 22 / 10 / 20 / 30): no difference seen at twice the size (shot side by side; one step
    // fewer, 4 / 2 / 4 / 0, and the ball of wool went smooth).
    // nubs 46, as the first level: a lamb and a bare sheep lumpy all over, as its newborn lamb and
    // shorn sheep (0 was a smooth egg; a handful, 4 was tried, stand out as lone round dots). Each
    // bump cut coarsely (nubDetail 0, 20 triangles, not 80: the same at twice the size, tried on the
    // page). Measured in the page, all lines bought, 100 frames a go, five each turn about: 2.68 ms
    // a frame (median) with them, 2.89 without; one line 2.37 / 2.97: no slower.
    clumpDetail: { value: 1, min: 1, max: 4, step: 1 },
    nubs: { value: 46, min: 0, max: 80, step: 1 },
    coatBig: { value: 6, min: 0, max: 30, step: 1 },
    coatMid: { value: 4, min: 0, max: 60, step: 1 },
    coatFine: { value: 8, min: 0, max: 90, step: 1 },
    // ... and the balls cut coarser (the first level's sheepLook2.*Detail / *Segments: 2 / 1 / 2 /
    // 3 / 2 / 3, head 20, eyes, ears and nose 12): 4,888 triangles a sheep (was 11,008); eyes with
    // their shine, ears and nose all there and round at twice the size (shot side by side).
    coatMidDetail: { value: 1, min: 0, max: 3, step: 1 },
    coatFineDetail: { value: 1, min: 0, max: 3, step: 1 },
    tailDetail: { value: 1, min: 0, max: 3, step: 1 },
    coreDetail: { value: 2, min: 0, max: 3, step: 1 },
    nubDetail: { value: 0, min: 0, max: 3, step: 1 },
    capDetail: { value: 2, min: 0, max: 3, step: 1 },
    headSegments: { value: 12, min: 6, max: 32, step: 1 },
    ballSegments: { value: 8, min: 4, max: 24, step: 1 },
    // Layers of wool: a lamb is born bare, as a shorn sheep (0: the first level's sheep with its
    // fleece cut off), and the needle only makes it bigger, so a big sheep is bare too (playtest:
    // its wool grows in the spray); a ball of wool (one layer from the spray) the first level's
    // full fleece, and layerSwell metres more of coat for each layer more. (Both were 0.6, a short
    // coat.)
    lambLayers: { value: 0, min: 0, max: 6, step: 0.05 },
    bigLayers: { value: 0, min: 0, max: 6, step: 0.05 },
    fullLayers: { value: 6, min: 1, max: 6, step: 0.05 },
    layerSwell: { value: 0.3, min: 0, max: 2, step: 0.01 },
    // ... and for each layer more than one (the spray's upgrade, not on sale yet) a ball of wool's
    // coat reaches out fluffyUp further besides: its outside that share bigger, by the coat alone
    // (the sheep in it keeps the needle's size: head, legs and ears). With nothing bought the spray
    // gives one layer: none of it, the first level's full fleece. (Playtest: with the upgrade about
    // 20% bigger than the first level; how the upgrade works is not settled. It was 0.12, on every
    // ball of wool.)
    fluffyUp: { value: 0.2, min: 0, max: 1, step: 0.01 },
    // A size bigger from the needle's dose: this share bigger for each size (the needle's upgrade,
    // not on sale yet: sizes 0 with nothing bought, so a grown sheep is the first level's own).
    // (Playtest: about 20% bigger with the upgrade; it was 0.15.)
    doseUp: { value: 0.2, min: 0, max: 1, step: 0.01 },
    // A bare sheep: as the first level's shorn sheep (its colour, face and legs; not dyed), as big
    // as the needle grew it (playtest: a big sheep stays a big sheep once its wool is off; it was
    // 0.82 of it), stretched up by bareStretch (thinner; 0: not at all); bits of wool left on it are
    // scrapCount tufts scrapSize across on its back (each three balls of wool, on its coat).
    bareStretch: { value: 0, min: 0, max: 0.5, step: 0.01 },
    scrapCount: { value: 3, min: 0, max: 6, step: 1 },
    scrapSize: { value: 0.6, min: 0.1, max: 2, step: 0.01 },
    // The rollers take the wool off in rollGoes goes, each in the first rollQuick of its share of
    // the work.
    // A change not seen as the machine made it (the line run on at once): out of the needle it grows from a lamb's size to a grown sheep's in needlePopTime s, once past
    // it by needleOver of its size and back (one swell, no wobble).
    needlePopTime: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    needleOver: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    rollGoes: { value: 4, min: 1, max: 10, step: 1 },
    // ... and the coat sinks into the body by rollSink m as it goes, so each go shows.
    rollSink: { value: 0.32, min: 0, max: 1, step: 0.01 },
    rollQuick: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    // On a tray: feet trayDip under the tray's top (it is a shallow dish), facing the way the belt goes.
    trayDip: { value: 0.04, min: -0.5, max: 0.5, step: 0.01 },
    // On a claw: the top of its head grip metres over the fingertips (below 0: it hangs under them,
    // seen; its back is 0.27 under the top of its head). The fingers are hooks round its sides and in
    // under its belly: at 0.92 its back is 0.06 m under the hand's hub and its belly on the tips, held
    // up as a kitten is (tried on the page: 1.0 put its back into the hub; 0.5 with the old straight
    // fingers had them in its body, -0.2 had it hanging by its back under the tips).
    // Let go: it hops into its tray in dropTime s, its arc dropHigh m over the higher end.
    grip: { value: 0.92, min: -1, max: 1.5, step: 0.01 },
    dropTime: { value: 0.42, min: 0.05, max: 2, step: 0.01 },
    dropHigh: { value: 0.5, min: 0, max: 3, step: 0.05 },
    // In the trough: lying on its floor (floorUp m up), pressed down by pileSquash, legs tucked,
    // eyes shut; pileAcross side by side, pileGap m apart, each layer of the heap pileRise higher.
    // Out of the pipe it drops in spitTime s, then the trough's floor carries it to its place at
    // slide m/s.
    floorUp: { value: 0.5, min: 0, max: 2, step: 0.01 },
    pileSquash: { value: -0.22, min: -0.6, max: 0, step: 0.01 },
    pileAcross: { value: 2, min: 1, max: 4, step: 1 },
    pileGap: { value: 1.2, min: 0.4, max: 3, step: 0.05 },
    pileRise: { value: 0.55, min: 0.1, max: 2, step: 0.05 },
    spitTime: { value: 0.8, min: 0.05, max: 2, step: 0.01 },
    // Its way out of the pipe (./spit.ts; first values): the first spitInShare of that time it is
    // still in the pipe, from spitInside m up it, spitSmall of its size, its middle spitAhead m
    // before the pipe's middle line; out of the mouth it goes spitNudge m forward at once (clear
    // of the wall) and falls straight down to about spitDip m (its middle) before it swings
    // forward to its place. Out below the lip it springs to spitMid of its size at once; it is
    // its own size by spitGrowBy of the fall (once it is low), having sprung spitGrowOver past
    // it; falling it is spitStretch taller.
    spitInShare: { value: 0.2, min: 0, max: 0.8, step: 0.01 },
    spitInside: { value: 0.5, min: 0, max: 1.5, step: 0.05 },
    spitSmall: { value: 0.6, min: 0.2, max: 1, step: 0.01 },
    spitAhead: { value: 0.2, min: -0.5, max: 1, step: 0.01 },
    spitMid: { value: 0.75, min: 0.2, max: 1, step: 0.01 },
    spitNudge: { value: 0.34, min: 0, max: 1, step: 0.01 },
    spitDip: { value: 1.3, min: 0.5, max: 4, step: 0.05 },
    spitGrowBy: { value: 0.7, min: 0.1, max: 1, step: 0.01 },
    spitGrowOver: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    spitStretch: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    // The lambs in the trough where the line's state has them (state.trough, lamb by lamb); off:
    // drawn from the count alone, heaped round the claws' picks and moving up as places come free.
    troughFromState: { value: true },
    // (slide: as fast as the bars on the trough's floor go, 2 m/s)
    slide: { value: 2, min: 0.2, max: 20, step: 0.1 },
    // The strap round a sheep's middle, round its coat as it is: strapFat thick (of the ring's size), strapWide wide
    // (along the sheep), strapOut m further out, the floor's yellow toned down to strapTone
    // of it; the plaster on its rump, plasterLong x plasterWide.
    strapFat: { value: 0.09, min: 0.03, max: 0.6, step: 0.01 },
    strapWide: { value: 0.2, min: 0.06, max: 2, step: 0.01 },
    strapTone: { value: 0.9, min: 0.2, max: 1, step: 0.01 },
    strapOut: { value: 0.03, min: -0.5, max: 0.5, step: 0.01 },
    // The strap follows strapSwell of a coat's swell (the spray's puff, and a ball of wool's extra
    // fluffiness from the spray's upgrade): the wool as drawn reaches out less far than the whole swell
    // would put it. 0.9, measured (tests/e2e/level3-strap.spec.ts's rays, seed 1): with the spray's
    // upgrade at 1 the strap stood 0.08-0.10 m out across and up to 0.24 m over the back (the bound
    // is 0.2), at 0.6 it went into the wool; at 0.9 0.02-0.04 m across, 0.01-0.18 m over the back and
    // under the belly. Without the upgrade a ball of wool has no swell left, so it changes nothing.
    strapSwell: { value: 0.9, min: 0, max: 1.5, step: 0.01 },
    // The strap goes round the coat as its balls lie (src/level3/sheep/index.ts hugOf): across, the
    // outermost ball within strapSlice of its middle along it (at a size of 1) and within strapBand
    // of the strap's half height of the height it goes round at, on either side; the strap's middle
    // between those two. Initial values: about the strap's own width, and a band about as high as
    // the strap is wide at its sides (a ball of wool with a dip between two balls on one side had a
    // gap of 0.19 m there with the strap as wide as its layers make the coat).
    strapSlice: { value: 0.15, min: 0.02, max: 1, step: 0.01 },
    strapBand: { value: 0.25, min: 0.02, max: 1, step: 0.01 },
    // A sheep grown here springs back from past its size with this damping (the first level's 0.32
    // went down to 0.92 of it; 0.45: 0.955), set on the page as grab.growDamping.
    growDamping: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    // strapTone 0.9, strapWide 0.2: the art review's first values. The strap's inside goes strapOut
    // m round the outside of the coat as it is drawn (with a ball of wool's swell), at every stage
    // (playtest: it went through the sheep; a lamb's strap was made lower than its body then, and a
    // ball of wool's ignored the swell of its extra layers). With the body's bumps on it goes round
    // the biggest of them (./sheep/straps.ts bumpsOut, 0.16 m out): round their mean (0.12) they
    // covered it over a bare sheep's back. 0.06 all round put a thick ball of wool's strap too far
    // out over its back; 0.09 hung a lamb's loose down to its tray (tried on the page).
    plasterLong: { value: 1.1, min: 0.1, max: 2, step: 0.01 },
    plasterWide: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    // ... a cream patch with a pink cross on it (blue is the wool's and the spray's colour here). The
    // art review's first values (it was 0.75 x 0.3 and blue, and read as a blue tail).
    plasterBase: { value: '#fbf1e2' },
    plasterCross: { value: '#f2a6a0' },
  },
  // --- The third level's factory floor (src/level3/scene/**, only with ?dev=level3): what stands
  // there for good (the wall, the back row, the belts, the slab under each machine's head, the
  // stores, the roads). Where things stand is src/level3/scene/floor.ts; here is how big and what colour.
  // All first values, set by eye on screen at 1188 x 716; nobody has settled them.
  level3scene: {
    // The picture: the old factory trial's last framing (its stage slider at 100). The fixed
    // camera frames a map of fitWidth x fitDepth (the first level's), then stands pullBack times
    // further off along its line of sight, aims pullAim metres further back and sees pullFar
    // metres further (the trial's stage.pull* numbers); camShift metres to the front of that,
    // because the trial's ground grew 21 m to the back and 6 m to the front of the small map and
    // this floor has its middle at the origin: (21 - 6) / 2.
    fitWidth: { value: 33, min: 10, max: 80, step: 0.5 },
    fitDepth: { value: 25, min: 10, max: 80, step: 0.5 },
    // 1.25: the third level stands 2.25 times as far off as the first (1.5 times the second's 1.5);
    // the trial's own value was 1.35 (2.35 times).
    pullBack: { value: 1.25, min: 0, max: 3, step: 0.01 },
    pullAim: { value: -13, min: -30, max: 10, step: 0.1 },
    pullFar: { value: 60, min: 0, max: 300, step: 1 },
    camShift: { value: 7.5, min: -20, max: 20, step: 0.1 },
    // The paving's dirt, as shares of what the factory's mood ends with (0 = new bricks).
    soot: { value: 0.3, min: 0, max: 1, step: 0.01 },
    oil: { value: 0.15, min: 0, max: 1, step: 0.01 },
    // The paints (matte clay, the first level's ramp over each).
    brick: { value: '#bd5443' },
    brickDeep: { value: '#a9483b' },
    grey: { value: '#655b61' },
    cream: { value: '#f6ead6' },
    yellow: { value: '#f3cc62' },
    blue: { value: '#7fa0c6' },
    red: { value: '#cf4b3c' },
    road: { value: '#8a7c80' },
    blank: { value: '#e4dcd8' },
    // The frame of dashes round a line not bought yet (a pale sand, so three of them do not
    // outshout the line) and the slats on the goods belts and the trough's floor (a dark mauve
    // grey, so the cream goods stand out on them). Starting values from an art pass, not tried
    // against anything else yet. (The frame was #e3c489 on the mood's dark red paving; on the
    // quiet, paler floor that sand all but went, so it is a step deeper.)
    frame: { value: '#e0b25a' },
    slat: { value: '#7d7278' },
    // The chevrons that slide along the goods belts and the trough's floor (a sand a step under
    // the cream, so the white wool and the cans' cream tops still stand out on them). A first
    // value, not tried against anything else yet.
    chevron: { value: '#e6d3b3' },
    // ... and at the line's second and third speed (they show how fast the line goes, in place of the
    // plate with three chevrons that stood at each line's start): the floor's own yellow, then the
    // grass green (the grass's own color1), louder the faster and clear of the red cans, the white
    // wool and the dark belts (the floor's red was too near the cans). First values.
    chevron2: { value: '#f3cc62' },
    chevron3: { value: '#a3cf45' },
    // Only the next line to buy (both of them, when the next level brings two) has its whole frame
    // drawn; the lines after it only their four corners (cornerArm m along each side), frameFaint
    // of them showing. frameDash: how wide a dash is, m. Starting values, as above.
    frameDash: { value: 0.24, min: 0.1, max: 0.6, step: 0.01 },
    frameFaint: { value: 0.4, min: 0, max: 1, step: 0.01 },
    cornerArm: { value: 1.6, min: 0.4, max: 6, step: 0.1 },
    // The price tag stood in the middle of the next line's frame (the shop card's tag): tagWide m
    // wide, leant back tagLean degrees (the camera's own look down, so it faces it), its foot
    // tagLift m over the floor; tagDim of it showing while there is not enough wool and cans for it
    // (0.9: was 0.55, too faint to read; now, as on the cards, both numbers read and the one there is
    // not enough of is in the short ink, level3hud.short). Starting values.
    tagWide: { value: 5, min: 1, max: 12, step: 0.1 },
    tagLean: { value: 44, min: 0, max: 90, step: 1 },
    tagLift: { value: 0.25, min: 0, max: 3, step: 0.05 },
    tagDim: { value: 0.9, min: 0, max: 1, step: 0.01 },
    // The quiet floor (scene/setup.ts; off = the factory mood's own paving, to compare). On: the
    // bricks softLong x softDeep (the mood's are 1.3 x 0.85, as long as a lamb), their colour
    // groundGrey of the way from softTile (the mood's own red) to softTileGrey (a dusty clay that
    // leaves the red to the buildings and the machines), the joints likewise from softJoint to
    // softJointGrey (each a little under its brick: no dark grid), the line a brick's edge casts
    // on its joint softShadow strong, odd bricks only softBurnt burnt and softPale pale, no soot
    // or oil, the level's shadows softShade (the mood's is #c9b0b4: things hardly stood on the
    // floor), and the floor softFar darker at the back than at the front. Values from an art
    // pass, set by eye on the picture; groundGrey is the one meant to be turned (with the back
    // row's rowPale, below: the floor back, and the row's walls a little paler behind it).
    groundSoft: { value: true },
    groundGrey: { value: 0.85, min: 0, max: 1, step: 0.01 },
    softTile: { value: '#a84030' },
    softTileGrey: { value: '#cb9482' },
    softJoint: { value: '#93392c' },
    softJointGrey: { value: '#bb8473' },
    softLong: { value: 0.9, min: 0.3, max: 6, step: 0.05 },
    softDeep: { value: 0.45, min: 0.3, max: 6, step: 0.05 },
    softBurnt: { value: 0.03, min: 0, max: 0.6, step: 0.01 },
    softPale: { value: 0.01, min: 0, max: 0.6, step: 0.01 },
    softShadow: { value: 0.1, min: 0, max: 1, step: 0.01 },
    softShade: { value: '#b094a0' },
    // (the cloud over the far edge still shades the paving, mood.yardCloudShade of it: on the quiet
    // floor that dark patch in the middle is gone too)
    softCloud: { value: 0, min: 0, max: 1, step: 0.01 },
    softFar: { value: 0.2, min: 0, max: 0.5, step: 0.01 },
    // The sky (scene/sky.ts): the meadow's cloud over the works, grey and grimy. clouds: how many
    // (0 = none; they come in in the order of the table there). The first starts cloudAt of the
    // floor's half width right of where the table has it, cloudBack metres beyond the floor's far
    // edge (behind the back row and its chimneys; under 0 = over the floor, before them) and
    // cloudHigh metres up: low, so that on screen it is just over the roofs, whole in a 16:9
    // window too. cloudSize times the meadow cloud's own 4.3 m (as cloud.scale), cloudWide times
    // as wide and cloudTall as tall on top of that; drifting to the right at cloudSpeed m/s (on
    // screen about the meadow cloud's pace). Colours as cloud.light, mid, dark: a warm dirty grey,
    // well over the can machines' smoke (level3feel.smoke*) and under the paper. First values, set
    // by eye on the picture at 16:9, 1280 x 800 and a narrow window; nobody has settled them.
    clouds: { value: 1, min: 0, max: 3, step: 1 },
    cloudAt: { value: 0, min: -1.5, max: 1.5, step: 0.01 },
    cloudBack: { value: 10, min: -30, max: 40, step: 0.5 },
    cloudHigh: { value: 4.5, min: 0, max: 40, step: 0.25 },
    cloudSize: { value: 3, min: 0.3, max: 8, step: 0.05 },
    cloudWide: { value: 1, min: 0.5, max: 3, step: 0.01 },
    cloudTall: { value: 1, min: 0.3, max: 2, step: 0.01 },
    cloudSpeed: { value: 0.4, min: 0, max: 3, step: 0.01 },
    cloudLight: { value: '#d4ccbd' },
    cloudMid: { value: '#a69c96' },
    cloudDark: { value: '#746a70' },
    // The wall round the floor: this far inside the map's edge, so high and thick, a cap on top;
    // a gate where a road crosses it is gateWide, with a post either side.
    wallInset: { value: 1.1, min: 0, max: 5, step: 0.05 },
    wallHeight: { value: 1.1, min: 0.2, max: 4, step: 0.05 },
    wallThick: { value: 0.9, min: 0.2, max: 3, step: 0.05 },
    gateWide: { value: 8, min: 2, max: 14, step: 0.1 },
    postHeight: { value: 2.3, min: 0.5, max: 6, step: 0.05 },
    // The row of buildings at the back, fat blocks of clay: its back line rowBack metres inside
    // the map's far edge, rowDeep deep and rowHigh high (the main hall, hallWide wide with its
    // middle at hallX, a little more of each); three chimneys behind, chimneyHigh high and
    // chimneyWide across at the foot. The billboard on the hall's roof, billboardLift over the two
    // brick piers there on two fat stubs: a board billboardWide x billboardHigh, billboardDeep
    // thick, a fat cream rim round its front, the picture (pictureWide x pictureHigh: the picture's
    // own shape, 1024 x 468) in it, fat yellow bulbs (bulbSize across) all round the rim,
    // billboardBulbs along the top and the bottom. First values: about as wide as the old one.
    rowBack: { value: 1.5, min: -10, max: 20, step: 0.1 },
    // (the row ends rowRight metres from the map's right edge: clear of where the trucks' road comes in)
    rowRight: { value: 8.2, min: 0, max: 30, step: 0.1 },
    rowDeep: { value: 5.8, min: 2, max: 12, step: 0.1 },
    rowHigh: { value: 5.2, min: 2, max: 12, step: 0.1 },
    hallX: { value: -7, min: -30, max: 30, step: 0.1 },
    hallWide: { value: 15, min: 6, max: 30, step: 0.1 },
    // (13: low enough that the chimneys' mouths and their smoke stay in the picture at the third
    // level's 2.25 times distance, also in a 16:9 window; it was 17, its mouths just over the top)
    chimneyHigh: { value: 13, min: 4, max: 30, step: 0.5 },
    chimneyWide: { value: 3.6, min: 1, max: 8, step: 0.1 },
    billboardLift: { value: 0.9, min: 0, max: 4, step: 0.05 },
    billboardWide: { value: 12.5, min: 2, max: 20, step: 0.1 },
    billboardHigh: { value: 6.4, min: 1, max: 12, step: 0.1 },
    billboardDeep: { value: 0.9, min: 0.3, max: 3, step: 0.05 },
    pictureWide: { value: 11.3, min: 1, max: 20, step: 0.1 },
    pictureHigh: { value: 5.17, min: 1, max: 12, step: 0.1 },
    billboardBulbs: { value: 8, min: 0, max: 16, step: 1 },
    bulbSize: { value: 0.8, min: 0.2, max: 2, step: 0.05 },
    // The billboard's picture moved pictureLift up the ramp (scene/yard.ts): facing the camera it
    // faces away from the sun and took the darkest tone (#b3a4b0, about 0.66 of its own colours);
    // 0.8 lands it on the sunny tone (#f6eee4). 0 = as before. First value, measured on screen.
    pictureLift: { value: 0.8, min: 0, max: 1.5, step: 0.01 },
    // The back row's fronts a tone lighter (scene/row.ts): a wall facing the camera faces away from
    // this level's sun and took the ramp's darkest tone; its points are moved rowFrontLift up the
    // ramp, those whose normal faces the camera (z) by more than rowFrontFrom fully from rowFrontTo
    // on (the sides and the tops keep their tones). 0 = as before. First value: the smallest lift
    // that lands a flat front fully on the middle tone (front ramp position -0.02, the middle tone
    // from 0.37); measured on screen, not judged.
    rowFrontLift: { value: 0.39, min: 0, max: 1, step: 0.005 },
    // The back row as a dark ground behind the lines (scene/row.ts): its bricks (the houses, the
    // chimneys, the wall round the floor, the billboard's board) rowDark of the way from the paints
    // brick / brickDeep to brickDark / brickDeepDark, its fronts lit rowFrontLiftDark up the ramp
    // at 1 instead of rowFrontLift. 0 = the paints as they are. The machines' brick parts keep the
    // paints themselves. The dark ends from an art pass, set by eye; rowDark is the one to turn.
    rowDark: { value: 0, min: 0, max: 1, step: 0.01 },
    brickDark: { value: '#74363a' },
    brickDeepDark: { value: '#5f2c33' },
    rowFrontLiftDark: { value: 0.2, min: 0, max: 1, step: 0.005 },
    // The other way (tried at 0.35 and 0.2, left at 0: see rowPale below): the back row faded
    // into the background it is
    // (scene/row.ts). Everything of it (walls, roofs, windows, doors, plinths, chimneys, the wall
    // round the floor, the things on the roofs, the billboard's board) rowFade of the way to
    // rowFadeTo, the paper behind the floor as it shows on screen; the chimneys' smoke the same
    // way, smokeFade times as far (with the walls' paleness and the air before the row too,
    // below). 0 = as painted. The
    // row's shadow on the floor and the lamps on the cloning machine are not faded. rowDark is
    // left at 0 beside it. Values set by eye on the picture.
    rowFade: { value: 0, min: 0, max: 1, step: 0.01 },
    rowFadeTo: { value: '#dcc9a4' },
    // The way in use, after the fade (every tone pulled to one colour) and a paler palette for
    // all of the row (tried at 0.7 with 0.8 of air) both left it one grey: only its walls a
    // little paler. Its two brick paints rowPale of the way to brickPale / brickDeepPale, a pale
    // brick of their own hue; its roofs, windows, doors, plinths and trims keep their paints, and
    // the billboard's picture is drawn as it is. So it still reads as a red brick row with clear
    // roofs and windows, a step under the things on the lines. The air before it (a point
    // rowHazeTo metres up or more rowHaze of the way to the paper, one under rowHazeFrom as
    // painted) is left at 0. Values set by eye on the picture.
    rowPale: { value: 0.3, min: 0, max: 1, step: 0.01 },
    brickPale: { value: '#e6a892' },
    brickDeepPale: { value: '#dc9a85' },
    rowHaze: { value: 0, min: 0, max: 1, step: 0.01 },
    rowHazeFrom: { value: 3, min: 0, max: 20, step: 0.5 },
    rowHazeTo: { value: 17, min: 1, max: 40, step: 0.5 },
    smokeFade: { value: 0.7, min: 0, max: 1.5, step: 0.01 },
    rowFrontFrom: { value: 0.5, min: -1, max: 1, step: 0.01 },
    rowFrontTo: { value: 0.9, min: -1, max: 1, step: 0.01 },
    // The back row's outlines not ruler-straight (scene/wobble.ts, scene/row.ts): the buildings,
    // the chimneys, the wall and its gate posts cut into pieces at most rowWobbleStep long, every
    // point pushed at most rowWobble metres by a smooth field rowWobbleSize metres to a bump (by
    // where it is, so the same every time); within rowWobbleClear of a gate nothing is pushed into
    // the gate. 0 = straight. From the art notes: 2-3 cm is 0.3 of a pixel at this camera and does
    // not show; 15 cm is about 1.7 px, a bump 3-5 m. Pieces of 1.5 m look the same as 1 m at this
    // camera with about 40% fewer triangles (measured, see the notes). It was 0.15 at first, then
    // 0.04: beside belts and machines that are ruler-straight the row read as crooked both
    // times, not as made by hand. So it is straight.
    rowWobble: { value: 0, min: 0, max: 0.6, step: 0.01 },
    rowWobbleSize: { value: 4, min: 0.5, max: 12, step: 0.1 },
    rowWobbleStep: { value: 1.5, min: 0.3, max: 4, step: 0.05 },
    rowWobbleClear: { value: 4, min: 0, max: 12, step: 0.1 },
    // Each house of the back row stands on a low dark plinth, plinthHigh high and plinthOut proud
    // of its walls: a house's rounded foot straight on the paving looked set down on a picture.
    // 0 high = none. Starting values, set by eye.
    plinthHigh: { value: 0.9, min: 0, max: 2, step: 0.05 },
    plinthOut: { value: 0.35, min: 0, max: 1.5, step: 0.05 },
    // The shadows on the floor are the sun's own, as on the first level: whatever blocks the sun
    // from over shadow.highFrom counts as a cloud there and is left out of them, and on this
    // level that height is cloudFrom, over everything that stands here (the billboard's top is
    // 16.3 m up; no cloud throws a shadow on this level). At the first level's 3.5 m the tall
    // machines, the claws' posts and the houses lost theirs. Starting value.
    cloudFrom: { value: 40, min: 1, max: 60, step: 0.5 },
    // The back row's shadow painted on a sheet over the paving instead (scene/row-shade.ts), by
    // the sun's direction and height, in the level's shadow colour: rowShade of it, its edge
    // rowShadeSoft metres wide. 0 = none, now that the row throws its own; it was 1 while the
    // houses were over the height shadows were drawn from (?variant=l3sun=old: that, to compare).
    rowShade: { value: 0, min: 0, max: 1, step: 0.01 },
    rowShadeSoft: { value: 2, min: 0.1, max: 6, step: 0.1 },
    // Soft light and dark patches on the back row, its chimneys, the wall, its posts and the roof
    // things (scene/row.ts; clayNoise false = none): two layers of a smooth field by where each
    // point is, a bump about clayNoiseSize metres; the dark paints' colours times 1 +- clayNoiseDark,
    // cream and yellow times 1 +- clayNoiseLight. No picture (the art notes could not tell a clay
    // picture from this). First values from the art notes; whether it is on is not settled yet.
    clayNoise: { value: true },
    clayNoiseDark: { value: 0.1, min: 0, max: 0.4, step: 0.01 },
    clayNoiseLight: { value: 0.05, min: 0, max: 0.4, step: 0.01 },
    clayNoiseSize: { value: 6, min: 1, max: 20, step: 0.5 },
    // The little things on the back row's roofs (scene/roof-bits.ts; roofBits false = none): the
    // boiler house a cowl and a vent, the gate house a round skylight, the warehouse a water tank
    // and a smaller vent; the main hall (billboard) and the cloning machine (vats) none. Each so
    // wide (metres) and so far along its house (0 = its left end, 1 = its right end), roofBitsBack
    // metres behind the middle of its roof. roofSkyPane: the skylight's pane, 0 = none, 1 = blue
    // (grey sank into the grey roof). First values, from the art notes' sizes and layout.
    roofBits: { value: true },
    roofBitsBack: { value: 0.3, min: -3, max: 3, step: 0.05 },
    // (the cowl 1.3 times the art notes' 1.5 m, its mouth tipped boilerCowlTilt degrees up and
    // the whole turned boilerCowlTurn degrees about the up axis, + = to the right: seen straight on
    // from this high, the mouth hid its pipe and it read as a small dark hole)
    boilerCowlWide: { value: 1.95, min: 0.5, max: 4, step: 0.05 },
    boilerCowlTilt: { value: 20, min: 0, max: 80, step: 1 },
    boilerCowlTurn: { value: -35, min: -90, max: 90, step: 1 },
    boilerCowlAt: { value: 0.32, min: 0, max: 1, step: 0.01 },
    boilerVentWide: { value: 2.6, min: 0.5, max: 4, step: 0.05 },
    boilerVentAt: { value: 0.7, min: 0, max: 1, step: 0.01 },
    gateSkyWide: { value: 2.6, min: 0.5, max: 4, step: 0.05 },
    gateSkyAt: { value: 0.5, min: 0, max: 1, step: 0.01 },
    wareTankWide: { value: 3, min: 0.5, max: 4, step: 0.05 },
    wareTankAt: { value: 0.4, min: 0, max: 1, step: 0.01 },
    wareVentWide: { value: 2, min: 0.5, max: 4, step: 0.05 },
    wareVentAt: { value: 0.78, min: 0, max: 1, step: 0.01 },
    roofSkyPane: { value: 1, min: 0, max: 1, step: 1 },
    // Smoke from the chimneys: a puff every smokeEvery s, so big, rising so fast, drifting right,
    // gone after smokeLife s. (Made lighter, smaller and shorter lived than at first, so it does not
    // lie over the back row as a dark cloud: first values.)
    smokeEvery: { value: 0.9, min: 0.1, max: 5, step: 0.05 },
    smokeSize: { value: 2, min: 0.2, max: 8, step: 0.1 },
    smokeRise: { value: 2.2, min: 0, max: 8, step: 0.1 },
    smokeDrift: { value: 0.9, min: -4, max: 4, step: 0.1 },
    smokeLife: { value: 4.5, min: 1, max: 20, step: 0.5 },
    // The faster the line (its speed level 1 .. 3), the thicker the smoke: at a level L a puff
    // comes every smokeEvery / (1 + smokeQuicker x (L - 1)) s and rises smokeRise x (1 +
    // smokeFaster x (L - 1)) m/s. First values, no one set them.
    smokeQuicker: { value: 0.4, min: 0, max: 2, step: 0.05 },
    smokeFaster: { value: 0.15, min: 0, max: 2, step: 0.05 },
    smokeLight: { value: '#f1e9ea' },
    smokeMid: { value: '#d6c9d3' },
    smokeDark: { value: '#ab9bb0' },
    // A line's belt: one thick band, so wide, its top beltTop over the floor and beltThick thick,
    // on a fat foot (footWide along the belt) under every other tray, running beltPast metres on
    // beyond its first and its last tray.
    beltWide: { value: 4.4, min: 1, max: 8, step: 0.05 },
    beltTop: { value: 1.25, min: 0.3, max: 4, step: 0.05 },
    beltThick: { value: 0.8, min: 0.2, max: 2, step: 0.05 },
    beltPast: { value: 2, min: 0, max: 6, step: 0.1 },
    // How far past the canning machine's middle the belt is drawn, its rounded head and all (m):
    // the machine's far end is shut (the outer face of its red hoop 3.75 from its middle), so the
    // belt's head stays inside it instead of showing under that end. Only what is drawn: the trays
    // run as before. First value, set by eye from the machine's model.
    beltCannerEnd: { value: 3.6, min: 0, max: 6, step: 0.05 },
    footWide: { value: 1.5, min: 0.3, max: 4, step: 0.05 },
    // The trays (a shallow round dish a sheep sits on, part of the belt): so wide and thick. A
    // grown sheep of the first level is 3.1 m from nose to tail, its feet 1.1 m apart (under 1.8
    // given every dose): at 2.6 its feet are on the tray, its head and tail a little past the rim,
    // and 1.6 m of belt shows between two trays (first value; 3.8 left 0.4 and, coming up over the
    // drum at the head, stood taller than the claw's hand). Only drawn: the rules do not read it.
    trayWide: { value: 2.6, min: 1, max: 6, step: 0.05 },
    trayThick: { value: 0.22, min: 0.05, max: 1, step: 0.01 },
    // The goods belts (one before each line, and the one across their ends): so wide, their top
    // so high, so thick; the chevrons on them go as fast as the rules move the goods on each belt
    // (level3.goodsSpeed, gatherSpeed, storeSpeed: src/level3/scene/lines.ts).
    goodsWide: { value: 1.7, min: 0.5, max: 6, step: 0.05 },
    goodsTop: { value: 0.9, min: 0.2, max: 4, step: 0.05 },
    // A thing out of a machine lands on its goods belt from landDrop m up in landFall s, knocked flat
    // and hopping twice (src/level3/acts/land.ts); a block of wool landWool as much as a can.
    landDrop: { value: 0.37, min: 0, max: 2, step: 0.01 },
    landFall: { value: 0.14, min: 0.02, max: 1, step: 0.01 },
    landWool: { value: 0.6, min: 0, max: 1, step: 0.05 },
    goodsThick: { value: 0.6, min: 0.2, max: 2, step: 0.05 },
    acrossWide: { value: 2, min: 0.5, max: 6, step: 0.05 },
    // The belts' trim (src/level3/scene/belt-trim.ts; all first values, nobody has fixed them).
    // A low fat cream kerb runs along a belt's edges: kerbWide across, its top kerbHigh over the
    // belt's top, reaching kerbDrop down the belt's side, stopping kerbShort before the belt's
    // ends. It is left open where the rollers' wool goes over a line's front edge (kerbRollerGap
    // wide), where the canning machine stands over the belt (kerbCannerGap wide: the machine is
    // 8.2 m long), behind each machine's slab, and where one belt's goods go on to another.
    // The stores' walls are open from the ground up in two places (src/level3/scene/store-gates.ts;
    // first values): storeInGap wide where the short belt comes in from where the goods part,
    // storeOutGap wide where the loading belt goes out to the truck (the wall's round ends take a
    // quarter of a metre of each side). The short belt ends entryIn m inside the wall; a thing off
    // its end is entryFall s in the air to its place in the heap, entryHop m over the straight line
    // (it keeps that place till it lands), and lands pressed storePress of its height, back in
    // storePressTime s; one lying in the heap slides to a lower place in storeSlide s when one before
    // it leaves (src/level3/scene/store-flow.ts); neither goes faster than storeMost m/s (a longer
    // way takes longer: 5 m/s, as fast as the belts, was 12). (A thing that sets off for the loading belt
    // goes from its place in the heap on to the belt's low end as fast as the belts go, curving on to
    // it along it: src/level3/scene/trucks.ts onToBelt.) First values, no one has set
    // them: entryFall 0.28 (was 0.35), storePress, storePressTime, storeSlide, storeMost. Now the
    // store's floor is level with the belts (src/level3/scene/store-gates.ts STORE_FLOOR), a thing
    // goes into the store as fast as the belts go, in a low arc: entryHop 0.15 (was 0.4; a first
    // value).
    storePress: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    storePressTime: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    storeSlide: { value: 0.25, min: 0.05, max: 1, step: 0.01 },
    storeMost: { value: 5, min: 2, max: 40, step: 0.5 },
    storeInGap: { value: 2.7, min: 1, max: 5, step: 0.05 },
    storeOutGap: { value: 2.4, min: 1, max: 5, step: 0.05 },
    entryIn: { value: 0.3, min: 0, max: 2, step: 0.05 },
    entryFall: { value: 0.28, min: 0.05, max: 2, step: 0.01 },
    entryHop: { value: 0.15, min: 0, max: 3, step: 0.05 },
    kerbWide: { value: 0.26, min: 0.1, max: 0.8, step: 0.01 },
    kerbHigh: { value: 0.14, min: 0.02, max: 0.6, step: 0.01 },
    kerbDrop: { value: 0.22, min: 0.02, max: 0.8, step: 0.01 },
    kerbShort: { value: 0.35, min: 0, max: 2, step: 0.05 },
    kerbRollerGap: { value: 4, min: 1, max: 8, step: 0.1 },
    kerbCannerGap: { value: 8.8, min: 1, max: 12, step: 0.1 },
    // Short fat round feet under those edges: beltFoot their radius, their middle beltFootOut
    // out past the edge, about beltFootEvery metres apart.
    beltFoot: { value: 0.36, min: 0.1, max: 1, step: 0.01 },
    beltFootOut: { value: 0.1, min: -0.5, max: 0.8, step: 0.01 },
    beltFootEvery: { value: 4.2, min: 1, max: 12, step: 0.1 },
    // The chevrons that slide along the goods belts in place of straight slats, pointing the way
    // the belt runs: chevronAcross from tip to tip, chevronLong from its point back to its tips,
    // an arm chevronFat thick, standing chevronHigh on the belt.
    chevronAcross: { value: 1, min: 0.3, max: 3, step: 0.05 },
    chevronLong: { value: 0.48, min: 0.1, max: 2, step: 0.01 },
    chevronFat: { value: 0.21, min: 0.05, max: 0.6, step: 0.01 },
    chevronHigh: { value: 0.16, min: 0.02, max: 0.6, step: 0.01 },
    // Where a thing goes from one belt on to the next the rules drop the rest of that step's way (it
    // would all but stand for a frame): drawn, it goes on that bit ahead, and gives it back at
    // carryBack of its belt's speed (src/level3/scene/goods.ts createCarry). First value: 0.05 gives
    // back a whole frame's way (0.083 m at 5 m/s) in a third of a second, going 5 % slower meanwhile.
    // It is never drawn more than carryMost m ahead of where the rules have it (first value: a
    // frame's way at 5 m/s and a little), so one that stops for good is drawn stopping that far on.
    carryBack: { value: 0.05, min: 0.01, max: 0.5, step: 0.01 },
    carryMost: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    // A block of wool or a can dropped on its belt gives a bounce: so long (s), swelling so much.
    // First values, by eye against the first level's bounce (0.45 s).
    goodsPopTime: { value: 0.45, min: 0.05, max: 2, step: 0.05 },
    goodsPop: { value: 0.18, min: 0, max: 1, step: 0.01 },
    // The slab under a machine (one of each on a line): as wide along the belt as the machine's
    // back part may be (needleWide .. cannerWide; the spray's reaches over two trays), from
    // headDeep behind the belt to the belt's front edge, baseHigh high. The room kept for the
    // machine on it: its back part headDeep deep and no higher than headHigh, the part that
    // reaches over the belt (one tray wide) no higher than overHigh; nothing before the belt (the
    // goods belt is there). With these the sheep on the line behind are not hidden
    // (tests/level3-scene.test.ts works it out). `room`: show that room as see-through boxes (for
    // drawing the machines to; off in the game).
    needleWide: { value: 6.3, min: 1, max: 12, step: 0.05 },
    sprayWide: { value: 8.4, min: 1, max: 12, step: 0.05 },
    rollersWide: { value: 5.6, min: 1, max: 12, step: 0.05 },
    cannerWide: { value: 5.6, min: 1, max: 12, step: 0.05 },
    headLong: { value: 3.8, min: 1, max: 8, step: 0.05 },
    headDeep: { value: 2.2, min: 0.5, max: 8, step: 0.05 },
    headHigh: { value: 3.6, min: 1, max: 12, step: 0.05 },
    overHigh: { value: 6, min: 1, max: 12, step: 0.05 },
    baseHigh: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    room: { value: false },
    // A look at the sizes: one of the first level's sheep on every tray, changing along the line
    // as the machines would change it. Off in the game.
    sizes: { value: false },
    // To look at the floor at any level without playing up to it (`fake`; off in the game, where
    // the line's rules say how many lines there are and how fast it goes): the level of the lines
    // (1: one line, 2: two, 3: all four), the level of the line's speed (1 .. 3), a tray on every
    // beat seconds (of which beatMove moving) at the first speed level, times level3.speed2 / speed3
    // at the others.
    fake: { value: false },
    fakeLineLevel: { value: 3, min: 1, max: 3, step: 1 },
    fakeSpeed: { value: 3, min: 1, max: 3, step: 1 },
    beat: { value: 3.6, min: 0.5, max: 20, step: 0.1 },
    beatMove: { value: 1.2, min: 0.1, max: 10, step: 0.1 },
    // The cloning machine, in the left corner of the row of buildings: so wide and high, its
    // front cloneDeep / 2 before its middle (src/level3/layout.ts); the second level's three
    // lamps on its roof. Its pipe to the lambs' trough: so thick, its middle pipeHigh up.
    cloneWide: { value: 6.4, min: 1, max: 10, step: 0.1 },
    cloneDeep: { value: 3.6, min: 1, max: 10, step: 0.1 },
    // (as high as the main hall, rowHigh + 1.2: the row's roofs are at two heights only)
    cloneHigh: { value: 6.4, min: 1, max: 10, step: 0.1 },
    // (first values: a spout down the machine's front (src/level3/scene/clone-pipe.ts): pipeWide
    // thick, its mouth pipeHigh up, pipeLong from its mouth to its domed top, its middle line
    // pipeOut before the wall (the rest of its width is in the wall: the claw nearest the machine
    // reaches to within a hand of the wall there), a lip pipeLip fat round its mouth)
    pipeWide: { value: 1.44, min: 0.4, max: 4, step: 0.02 },
    pipeHigh: { value: 4.1, min: 0.5, max: 6, step: 0.05 },
    pipeLong: { value: 1.7, min: 0.5, max: 4, step: 0.05 },
    pipeOut: { value: 0.1, min: -0.5, max: 1, step: 0.01 },
    pipeLip: { value: 0.2, min: 0.1, max: 0.8, step: 0.01 },
    // The lambs' trough down the left wall: so wide and high, from the cloning machine's door to
    // troughPast metres past the front-most line (room for a claw's hand there); its floor is a belt that carries the lambs forward at troughSpeed
    // m/s.
    troughWide: { value: 2.6, min: 1, max: 8, step: 0.05 },
    troughHigh: { value: 1.3, min: 0.3, max: 4, step: 0.05 },
    troughPast: { value: 3.7, min: 0, max: 8, step: 0.1 },
    troughSpeed: { value: 2, min: 0, max: 4, step: 0.05 },
    // The two stores: walls storeHigh high and storeThick thick round an open box.
    storeHigh: { value: 2.2, min: 0.5, max: 6, step: 0.05 },
    storeThick: { value: 0.5, min: 0.2, max: 2, step: 0.05 },
    // A truck's road and the frame on the ground where it stands: so wide; so long and wide.
    roadWide: { value: 3.6, min: 2, max: 10, step: 0.1 },
    bayLong: { value: 9.8, min: 3, max: 16, step: 0.1 },
    bayWide: { value: 3.4, min: 2, max: 10, step: 0.1 },
    // The roads' corners are roadRound round; each road runs on roadOut metres past both ends of
    // its route, out of the picture (a sold truck drives on along it till it is gone).
    roadRound: { value: 4, min: 0.5, max: 10, step: 0.1 },
    roadOut: { value: 60, min: 10, max: 120, step: 1 },
    // (cargoSize: 0.6, picked from pictures of full trucks: many small cans read as a full truck,
    // their faces still showing; the art review's 0.85 left a pickup with one can in it. On the
    // loading belt the goods are loadRideSize of their size, as big as fits inside its rim, and they
    // shrink to cargoSize evenly as they hop into the truck. First value.)
    loadRideSize: { value: 0.8, min: 0.3, max: 1.5, step: 0.05 },
    // What a truck has on shows as so many goods in its back, cargoSize times their size in the
    // stores, up to cargoLayers deep but never more than half a thing over its sides (when it takes
    // more than fit: the same share of them); a store
    // shows up to storeLayers layers the same way.
    // (the rules' clock jumping more than truckJump s at once, the trucks are drawn again from what is there)
    truckJump: { value: 1, min: 0.1, max: 10, step: 0.1 },
    cargoSize: { value: 0.6, min: 0.3, max: 1.5, step: 0.05 },
    cargoLayers: { value: 2, min: 1, max: 4, step: 1 },
    // (the goods are as big in a truck and on the loading belt as on the goods belts: a place in a
    // truck's back is one stack as a goods belt carries it, src/level3/scene/trucks.ts stackSpots;
    // cargoSize and loadRideSize are not read any more)
    // (how far over a truck's sides its load may stand, in things: no more layers than that)
    cargoOver: { value: 0.5, min: 0, max: 3, step: 0.05 },
    // How many layers of goods a truck's back shows (and so takes: tune level3 *TruckCap), sizes 1 to
    // 3: one each (the bigger two had a second layer on the first, over their sides; one since the
    // balance run: two layers took more than the lines make, and the trucks bought did nothing).
    cargoLayers1: { value: 1, min: 1, max: 4, step: 1 },
    cargoLayers2: { value: 1, min: 1, max: 4, step: 1 },
    cargoLayers3: { value: 1, min: 1, max: 4, step: 1 },
    storeLayers: { value: 1, min: 1, max: 8, step: 1 },
    // A store's loading belt: loadWide wide and loadThick thick, resting on the store's right rim
    // with loadInside metres of it over the store, rising to loadAbove over the biggest truck's sides
    // and stopping loadGap short of them, loadBack behind the middle of a truck at the bay. While a
    // truck within loadNear m of its bay is loaded, each thing put in it goes off the belt's top on
    // along it and over into its back as fast as the belts go (loadFly s: the time taken for one whose way
    // is not drawn yet), loadEvery s after the one before; the belt runs
    // (a thing goes up it as fast as the goods go on every belt, level3.goodsSpeed) while a truck is
    // loaded and its store is not empty.
    loadWide: { value: 1.4, min: 0.5, max: 4, step: 0.05 },
    loadThick: { value: 0.35, min: 0.1, max: 1, step: 0.05 },
    loadInside: { value: 1.4, min: 0, max: 4, step: 0.05 },
    loadAbove: { value: 0.5, min: 0, max: 3, step: 0.05 },
    loadGap: { value: 0.25, min: 0, max: 2, step: 0.05 },
    loadBack: { value: 0.95, min: -5, max: 5, step: 0.05 },
    loadNear: { value: 0.5, min: 0, max: 5, step: 0.05 },
    loadEvery: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // ... and loadBehind s after it while others of its kind wait their turn in the store (the
    // picture behind the rules: it loads a truck only once it is drawn at its bay, after the one
    // before has driven off, and the rules load the next at once; at loadEvery it never caught up
    // and the store drawn grew without end). Initial value, no one set it: 1 m apart on the belt.
    loadBehind: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    loadFly: { value: 0.3, min: 0.05, max: 3, step: 0.05 },
    // A truck the rules have drive off while its last stacks are still on their way stands at its
    // bay till they are in (the ones behind it wait behind it), then it and they catch up, at
    // truckCatchUp times the trucks' speed. First value, no one set it.
    truckCatchUp: { value: 2, min: 1, max: 6, step: 0.1 },
    // From standing (at its bay, behind the one ahead) a truck drawn gets up to truckCatchUp times
    // the trucks' speed over truckStart s, its speed going up evenly, not at once; it falls a little
    // behind where the rules have it as it sets off and catches up after (the rules' times do not
    // change). First value, no one set it (?variant=l3start=none: at once, as before).
    truckStart: { value: 0.45, min: 0, max: 2, step: 0.05 },
    // Bigger trucks bought: each truck on its way in changes (the old one pressed down, the new one
    // springing up), one this many seconds after the one before (about two frames). First value, no one set it.
    truckSwapStagger: { value: 0.03, min: 0, max: 0.5, step: 0.01 },
    // How far past its size a truck springs up and across as it changes (along the road it is never
    // longer than it is). The stores' rails go to level3feel.popOver, but a truck that far over runs
    // into the ones beside it on the bends. First value, no one set it.
    truckPopOver: { value: 1.12, min: 1, max: 2, step: 0.01 },
    // Where the goods part, each is pushed off to its store and hops over the wall, hopHigh high.
    hopHigh: { value: 2.6, min: 0, max: 6, step: 0.05 },
    // The cans' store stands off from where the goods part (so the turntable there shows): the cans
    // go up a short belt, rampWide wide and loadThick thick, from the goods' height to over the
    // store's rim (it rests on the rim as a loading belt does), its cream bars running at rampSpeed
    // m/s, and hop in rampHop high. First values, no one set them.
    rampWide: { value: 1.4, min: 0.5, max: 4, step: 0.05 },
    rampSpeed: { value: 1.2, min: 0, max: 8, step: 0.1 },
    rampHop: { value: 0.7, min: 0, max: 4, step: 0.05 },
    // The goods (src/level3/scene/cargo.ts): a block of wool is the sheep's own wool colour
    // (sheepLook2.wool*) with a band of `blue` round its middle, woolBandHigh of its height and
    // woolBandProud m proud of its sides. First values (from the art review: a third of its height).
    // A can's size (its width and height together) over its first size (1.12 m across, 0.92 m high),
    // on the belts, in the stores and in the trucks alike. First value; waiting for a pick
    // from the pictures.
    canSize: { value: 1.2, min: 0.6, max: 2, step: 0.05 },
    // How finely the goods are cut (they are 7-8 px on the screen, and there are a few hundred):
    // cuts round each rounded edge of a block of wool and of a goods belt's bar (shapes.ts block()
    // has 4), and round a can. First values, set by eye in a side by side at twice the size and
    // again at four times that (2 / 2 / 16 looked as 4 / 4 / 32; 1 / 1 / 12 showed flat facets).
    woolSteps: { value: 2, min: 1, max: 4, step: 1 },
    barSteps: { value: 2, min: 1, max: 4, step: 1 },
    canSteps: { value: 16, min: 8, max: 48, step: 1 },
    woolBandHigh: { value: 1 / 3, min: 0.1, max: 0.8, step: 0.01 },
    woolBandProud: { value: 0.05, min: 0.01, max: 0.2, step: 0.01 },
    // The fat cream rim round a loading belt (loadRim m proud of its sides, loadRimHigh m over its
    // top; its bars are `slat`, as the goods belts'); a fat cream post (loadPost radius) holds up its
    // low end. First values, set by eye.
    loadRim: { value: 0.14, min: 0, max: 0.6, step: 0.01 },
    loadRimHigh: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    loadPost: { value: 0.3, min: 0.1, max: 1, step: 0.01 },
    // The stores' floors: each a step darker than its wall. First values (from the art review).
    woolStoreFloor: { value: '#5f7ea6' },
    canStoreFloor: { value: '#a83a2e' },
  },
  // --- The third level's machines (src/level3/machines/**, only with ?dev=level3): the needle,
  // the spray and the rollers in clay shapes for now (their models to come), the canning machine,
  // the claws and the turntable as models (public/props/l3-*.glb). Sizes in metres; first values,
  // set by eye against the room the floor keeps for each (level3scene.headDeep / headHigh /
  // overHigh), unless a note says otherwise.
  level3machines: {
    // The things with a liquid in them are see-through: the glass's colour and how much of it is
    // seen (0 none .. 1 solid), and the liquid in each (light / mid / dark: the needle's green dose,
    // the spray's blue).
    glass: { value: '#eaf3f6' },
    glassSeen: { value: 0.32, min: 0, max: 1, step: 0.01 },
    doseLight: { value: '#a8e07a' },
    doseMid: { value: '#7cc35a' },
    doseDark: { value: '#4f8f45' },
    sprayLight: { value: '#a9d6f5' },
    sprayMid: { value: '#76b4e6' },
    sprayDark: { value: '#4f7fb8' },
    // The needle: how high the spot it goes in at is (a lamb's back end, over the tray), and how
    // far it goes in along itself when it stabs (it waits that far back, clear of a grown sheep).
    needleAim: { value: 2.15, min: 1.5, max: 5, step: 0.05 },
    needleStab: { value: 1.2, min: 0, max: 3, step: 0.05 },
    // The needle's model: how far its syringe (with the pipe) nods down to go in, radians (the file's own number).
    shotDown: { value: 0.122, min: 0, max: 0.6, step: 0.002 },
    // The clay spray's nozzle: its middle so high over the belt's back edge. The spray (clay or
    // model) goes from the nozzle's mouth at the sheep, aimed mistAim over the tray's middle (how it
    // looks: level3actSpray).
    sprayHigh: { value: 4.15, min: 3, max: 5.5, step: 0.05 },
    mistAim: { value: 1.0, min: 0, max: 3, step: 0.05 },
    // The roller across the belt: its axle so high, so thick (radius), how fast it turns at the
    // line's first speed (turns a second; faster at the next ones).
    rollerHigh: { value: 3.45, min: 2, max: 6, step: 0.05 },
    rollerRound: { value: 0.6, min: 0.2, max: 1.5, step: 0.05 },
    // (2.4 turns a second: the first level's stand, 15 rad/s; the art review found 0.9 too slow)
    rollerSpin: { value: 2.4, min: 0, max: 5, step: 0.05 },
    // A thing done with a sheep bounces (as the first level's stations do): for so long, so much.
    popTime: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    popSwell: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    popTurn: { value: 0.05, min: 0, max: 0.5, step: 0.01 },
    // The gate where the wool and the cans part is as big as the turntable there was: 4 m across,
    // drawn this many times as big (3 m: the room between the stores).
    sortScale: { value: 0.75, min: 0.3, max: 1.5, step: 0.01 },
    // The sorter's arm, as it gets to the side it swings to, bounces: on sortPopTurn radians further
    // that way and back, swelling sortPopSwell, over sortPopTime s (real seconds; first values).
    sortPopTime: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    sortPopTurn: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    sortPopSwell: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
    // Draw the models (off: only the clay stand-ins, for comparing).
    models: { value: true },
  },
  // --- The third level's moves (src/level3/acts/**): each is one go from 0 to 1 cut into beats
  // (beat(name, from, to, value, ease): from `from` to `to` its channel goes to `value`). Which
  // channel each beat moves is in src/level3/acts/timeline.ts. All a first draft that nobody has
  // settled; to be set on the page ?dev=level3&act=<claw|needle|spray|roller|canner>.
  // The claw's round: from over the first tray to the trough and back, and down onto the tray. The
  // rules' round (taking a lamb to setting it down) is the go up to the end of `lower`; the rest
  // (letting go, the hand going back up) plays after it.
  level3actClaw: {
    // The claw's round (src/level3/acts/claw-tracks.ts), roundTime s long at every speed: 118
    // frames, the beats below at frame / 118 (the art review's crane table, counted there from the
    // lamb let go, here from the start of the turn over: theirs + 38; first values, nobody has
    // settled them). It starts lifted over the trough with a lamb in hand, its runner in close, and
    // waits there until the belts move; frames 0-38 are timed to end as the belts stop (when they
    // move for less, they go quicker), the rest are its own seconds.
    roundTime: { value: 118 / 60, min: 0.5, max: 6, step: 0.01 },
    // 0-4 a little further round, away from the tray, 0.06 rad (out); 4-22 over to the first tray
    // and 4-20 the runner out along the arm over it (over, unwind and out rise with the lift
    // `steady`: their ease is not read); 0-12 the cord wound up as short as it goes (cordTop);
    // 22-28 still, the lamb swinging; 28-38 let down, the lamb's feet 0.5 m over the tray
    ...beat('wind', 0, 4 / 118, 0.06, 'out'),
    ...beat('unwind', 4 / 118, 22 / 118, 0, 'linear'),
    ...beat('over', 4 / 118, 22 / 118, 0, 'linear'),
    ...beat('out', 4 / 118, 20 / 118, 1, 'linear'),
    ...beat('reel', 0, 12 / 118, 1, 'out'),
    ...beat('lower', 28 / 118, 38 / 118, 1, 'out'),
    // 38 let go: the fingers open to 1.3 in 3 frames and back to 1; the hand springs up bobBy and
    // back (kick), not down after the lamb, which falls the rest (grab.gravity) and lands at about 48
    ...beat('release', 38 / 118, 41 / 118, 1.3, 'out'),
    ...beat('relax', 41 / 118, 47 / 118, 1, 'out'),
    ...beat('bob', 38 / 118, 56 / 118, 1, 'kick'),
    // 54-59 the strap comes down on it
    ...beat('buckle', 54 / 118, 59 / 118, 1, 'in'),
    // 54-62 the cord wound up again (the lift `quick`), 58-76 the arm back round to the lamb it is
    // to take (the lift `slow`: an empty hand swings a little more), 62-78 the runner along the arm
    // to over it (the lift `steady`)
    ...beat('rise', 54 / 118, 62 / 118, 0, 'linear'),
    ...beat('back', 58 / 118, 76 / 118, 1, 'linear'),
    ...beat('aim', 62 / 118, 78 / 118, 1, 'linear'),
    // 78 it waits over the trough, open, for its lamb to be there (following it while it slides);
    // then 78-81 the fingers open. 81-84 it gets ready: the arm tips up 0.045 rad (the hand some
    // 0.17 m up), the hand crouches (0.14 shorter) and the fingers open 1.35 times as wide, high over
    // the rims. 84-91 let down into the heap (1.04: past `low`), pressing it in, slow to start,
    // quickest half way and slowing as it comes to the lamb (inOut; it was `in`, fastest as it met
    // it: 0.59 m in its last frame, measured), the arm tipping back, the hand drawn long and the
    // fingers back to no wider than it waits before the tips are down to the rims (wider, with the
    // hooked fingers, one went into the trough's rim). 91-95 on the lamb's back: the hand flattened
    // 0.2 and back a little past (outBack); 95-97.5 the fingers shut, 0.12 past shut (squeezing it:
    // 0.05 rad, the tips a few centimetres in), 97.5-99 back to shut. From
    // 84 to letting go the arm and the runner do not follow the lamb any more. All first values,
    // nobody has settled them; the round's times (38, 78, 99, 118) are as they were.
    ...beat('spread', 78 / 118, 81 / 118, 1, 'out'),
    ...beat('flare', 81 / 118, 84 / 118, 1.35, 'out'),
    ...beat('narrow', 84 / 118, 87 / 118, 1, 'inOut'),
    ...beat('perk', 81 / 118, 84 / 118, 0.045, 'out'),
    ...beat('unperk', 84 / 118, 89 / 118, 0, 'inOut'),
    ...beat('crouch', 81 / 118, 84 / 118, -0.14, 'out'),
    ...beat('reach', 84 / 118, 88 / 118, 0.1, 'inOut'),
    ...beat('flat', 91 / 118, 92 / 118, -0.2, 'out'),
    ...beat('unflat', 92 / 118, 97 / 118, 0, 'outBack'),
    ...beat('down', 84 / 118, 91 / 118, 1.04, 'inOut'),
    ...beat('dent', 84 / 118, 91 / 118, 1, 'inOut'),
    ...beat('squeeze', 95 / 118, 97.5 / 118, -0.12, 'out'),
    ...beat('shut', 97.5 / 118, 99 / 118, 0, 'inOut'),
    // 99 shut on it: the hand bounces (handPop), the lamb pulled long and kicking (the first
    // level's pickUp), and the cord gives sagBy as its weight comes on (99-101); 102-114 lifted, the
    // cord wound up to how it waits, slow to start (inOut: it was outBack, 0.81 m in its first
    // frame, measured), the arm dipping as it takes the weight (liftNod), the heap springing back;
    // 106-118 the runner back in close (settle: past it and back). The lamb, pulled long as it is
    // taken, wobbles back as it goes up (unpinch, pinchSquash).
    ...beat('pinch', 99 / 118, 99.5 / 118, 1, 'step'),
    ...beat('unpinch', 99.5 / 118, 110 / 118, 0, 'snap'),
    ...beat('sink', 99 / 118, 101 / 118, 1, 'out'),
    ...beat('unsink', 102 / 118, 108 / 118, 0, 'inOut'),
    ...beat('up', 102 / 118, 114 / 118, 0, 'inOut'),
    ...beat('unreel', 102 / 118, 114 / 118, 0, 'inOut'),
    ...beat('undent', 102 / 118, 1, 0, 'snap'),
    ...beat('pull', 106 / 118, 1, 0, 'settle'),
    ...beat('home', 106 / 118, 1, 0, 'settle'),
    // A beat that rises with a lift swings a little past its end and back; what is left of that
    // is gone liftFade of the round after its end (6 frames), so the arm and runner stand still over
    // the lamb from 84 (first value).
    liftFade: { value: 6 / 118, min: 0.001, max: 0.3, step: 0.001 },
    // The whole claw (its post, arm and hand) stands postLift m higher than the model has it, so
    // the lamb it carries clears the first tray and the lamb on it. Not made taller for the crane
    // (it is big enough): its heights below follow the model.
    postLift: { value: 1.1, min: 0, max: 3, step: 0.05 },
    // The cord, metres from the runner to the hand: wound up as short as it goes (cordTop, never
    // none, a bit of it always seen; the fingertips then 2.85 m up on the model, a carried lamb's
    // feet 2.81 m up, well over the trough's near rim). Its fingertips layHigh m up as it lets the lamb go over the first tray: a lamb is held
    // with its feet 0.04 m under the fingertips (the top of its head 0.96 m over its feet,
    // level3sheep.grip 0.92 over the tips), the tray's top is 0.9 less level3sheep.trayDip, and its
    // feet 0.5 m over it (to fall the rest, as far as before): 1.40. It waits with a lamb over the trough at waitHigh: wound
    // up (2.85). With the runner in close the lamb is over the trough's near rim (1.54 m high,
    // level3scene.troughHigh + 0.24); held by its back under the tips (grip -0.2) and let down as far
    // as it lets go, it was drawn into the rim (seen on the page).
    cordTop: { value: 0.12, min: 0.05, max: 2, step: 0.01 },
    layHigh: { value: 1.4, min: 0.5, max: 5, step: 0.01 },
    waitHigh: { value: 2.85, min: 0.5, max: 5, step: 0.01 },
    // The runner (CLAW_TROLLEY), metres from the post along the arm: in close (trolleyIn) while it
    // turns with a lamb; never nearer than trolleyMin or further than trolleyMax (the arm's runway);
    // over a lamb in the trough no nearer than aimMin; its arm no more than aimSpread rad round from
    // where it takes them. It follows the lamb it is to take on a spring of aimHz a second damped
    // aimDamping (the lift `steady`), and is there when within aimNear m. With no lamb for it, it
    // waits idleAimTurn rad round towards where the lambs come from, idleAimOut m out, swaying
    // idleAimSway rad idleAimRate a second (the art review's crane spec; first values).
    trolleyIn: { value: 2.9, min: 1, max: 4.5, step: 0.05 },
    trolleyMin: { value: 1.4, min: 0.5, max: 4.5, step: 0.05 },
    trolleyMax: { value: 4, min: 1, max: 5, step: 0.05 },
    aimMin: { value: 2.6, min: 0.5, max: 4.5, step: 0.05 },
    aimSpread: { value: 0.61, min: 0, max: 1.5, step: 0.01 },
    aimHz: { value: 3.2, min: 0.5, max: 10, step: 0.1 },
    aimDamping: { value: 0.7, min: 0.1, max: 1.5, step: 0.01 },
    aimNear: { value: 0.05, min: 0.005, max: 0.5, step: 0.005 },
    // Told which way the lamb it is to take lies, the hand turns on its cord to lie the same way as it
    // goes back for it, and goes down only once turned to within aimTurnNear rad of it (first value).
    aimTurnNear: { value: 0.05, min: 0.005, max: 1, step: 0.005 },
    idleAimTurn: { value: 0.2, min: -1, max: 1, step: 0.01 },
    idleAimOut: { value: 3.3, min: 1, max: 4.5, step: 0.05 },
    idleAimSway: { value: 0.03, min: 0, max: 0.3, step: 0.005 },
    idleAimRate: { value: 0.4, min: 0.05, max: 3, step: 0.05 },
    // The cord and hand hang from the runner as a pendulum (CLAW_HANG), pushed by how the runner
    // speeds up and slows down: as the first level's held sheep (grab.swing / swingDamping /
    // swingGain / swingMax: 7, 0.32, 0.012, 0.55) with a lamb on it; empty, at most swingMaxEmpty
    // rad, damped swingDampingEmpty (the art review's crane spec; first values).
    swingW: { value: 7, min: 1, max: 30, step: 0.1 },
    swingDamping: { value: 0.32, min: 0.05, max: 1.5, step: 0.01 },
    swingDampingEmpty: { value: 0.5, min: 0.05, max: 1.5, step: 0.01 },
    swingGain: { value: 0.012, min: 0, max: 0.1, step: 0.001 },
    swingMax: { value: 0.55, min: 0, max: 1.2, step: 0.01 },
    swingMaxEmpty: { value: 0.25, min: 0, max: 1.2, step: 0.01 },
    // The runner stopping (out over the tray, over the lamb, back in close) bounces for
    // trolleyPopTime s, swelling trolleyPopSwell. The hand coming down on the lamb's back knocks up
    // touchKnock m (touchHz a second, dying at touchDecay), the cord drawn touchFat thicker and the
    // fingers shaking touchShake rad for touchTime s. Lifting a lamb the arm nods liftNod rad
    // (liftNodHz, liftNodDecay) about the post's top (the art review's crane spec; first values).
    trolleyPopTime: { value: 0.25, min: 0.05, max: 1, step: 0.01 },
    trolleyPopSwell: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    // (touchKnock was 0.1 with the hand fastest as it met the lamb; it slows to it now: 0.04, first value)
    touchKnock: { value: 0.04, min: 0, max: 0.5, step: 0.01 },
    touchHz: { value: 5, min: 0.5, max: 20, step: 0.5 },
    touchDecay: { value: 10, min: 0, max: 40, step: 0.5 },
    touchFat: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    touchShake: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    touchTime: { value: 4 / 60, min: 0.01, max: 0.5, step: 0.01 },
    // (liftNod -0.02, 0.07 m at the hand, was not seen at the game's camera: -0.06, first value)
    liftNod: { value: -0.06, min: -0.2, max: 0.2, step: 0.005 },
    // The lamb's weight coming onto the cord as the fingers shut lets it out sagBy m (the beats sink,
    // unsink; first value).
    sagBy: { value: 0.1, min: 0, max: 0.4, step: 0.01 },
    liftNodHz: { value: 4, min: 0.5, max: 20, step: 0.5 },
    liftNodDecay: { value: 8, min: 0, max: 40, step: 0.5 },
    // A lamb that is to be taken does not stop just where the rules have it: it lies restAlong
    // metres along the trough (by its id, between restAlongMin and restAlongMax: less, short of the
    // pick), restAcross across it (positive: towards the claw's post) and turned up to restTurn rad,
    // eased in over the last restIn m before it gets there (only the picture: the rules' pick is as
    // it was; the art review's crane spec, first values). Across it only +-0.1 (was -0.2 .. 0.5): the
    // open hand coming down over one lying further off the middle put a finger into the rim. Never
    // past the pick (restAlongMax 0, was 0.2): the front-most pick is near the trough's end.
    restAlongMin: { value: -0.6, min: -2, max: 2, step: 0.05 },
    restAlongMax: { value: 0, min: -2, max: 2, step: 0.05 },
    restAcrossMin: { value: -0.1, min: -1.2, max: 1.2, step: 0.05 },
    restAcrossMax: { value: 0.1, min: -1.2, max: 1.2, step: 0.05 },
    restTurn: { value: 0.5, min: 0, max: 1.5, step: 0.05 },
    restIn: { value: 1.5, min: 0.1, max: 5, step: 0.1 },
    // Let go, the hand springs up bobBy m and back. The lamb lands pressed by landSquashBy and springs
    // back on a spring of landSpring rad/s damped landDamping (the first level's sheep: 15, 0.45); its
    // tray is pressed trayPress m and swings back (the first level's stand: 0.12); landBits bits of
    // wool fly at its feet (the art review, fourth round).
    bobBy: { value: 0.15, min: 0, max: 1, step: 0.01 },
    landSpring: { value: 15, min: 2, max: 40, step: 0.5 },
    landDamping: { value: 0.45, min: 0.1, max: 1, step: 0.01 },
    trayPress: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    landBits: { value: 4, min: 0, max: 10, step: 1 },
    // Carried, it is the same lamb as in the tray (its coat, its size); its legs hang limp (hangTuck
    // of the way to tucked up) until it is let go, and it swings from the fingertips as a sheep
    // held in the first level swings from the hand (grab.swing, swingDamping, swingGain, swingMax).
    hangTuck: { value: 0.7, min: 0, max: 1, step: 0.05 },
    // The lamb pressed by pinchSquash as the fingers shut (0: the first level's pick-up stretch and
    // kicks only, sheep/anim.ts pickUp); the heap pressed in dentDeep m round the
    // hand; its strap comes down from strapDrop m over it.
    // (0.14: pulled long as it is taken and wobbling back as it goes up, the beat unpinch; first value)
    pinchSquash: { value: 0.14, min: -0.6, max: 0.6, step: 0.01 },
    dentDeep: { value: 0.3, min: 0, max: 1.5, step: 0.01 },
    strapDrop: { value: 0.4, min: 0, max: 3, step: 0.05 },
    // The fingers (rotation.z of CLAW_FINGER_k, radians; + opens) shut on a lamb and open. The
    // model's fingers are hooks drawn shut (0): out round a lamb's sides and in under its belly.
    // Open 0.38: plainly open as it waits; let down it opens 1.15 times that, the tips' ring about
    // 1.13 m across, over a lamb 0.62-0.8 m wide (tried on the page: 0.45 / 0.38). The old straight
    // fingers had -0.55 / -0.15 and went into the lamb's body.
    fingerShut: { value: 0, min: -1.5, max: 1, step: 0.01 },
    fingerOpen: { value: 0.38, min: -1, max: 1.5, step: 0.01 },
    // The frame the fingers shut on a lamb the hand bounces for handPopTime s, turning handPopTurn
    // and swelling handPopSwell (the first level's numbers for a thing that looks up: 0.45 / 0.05 / 0.1).
    // A lamb just taken turns and stretches from lying in the trough into hanging over takeTurn of
    // the round from the fingers shutting (about 4 frames at the first speed; the art review).
    takeTurn: { value: 0.045, min: 0.005, max: 0.2, step: 0.005 },
    // Let go over the tray, it falls (grab.gravity) and lands pressed by
    // landSquashBy (the first level's put down, 0.24), wider as much (its volume kept).
    landSquashBy: { value: 0.24, min: 0, max: 0.6, step: 0.01 },
    // A lamb on the claw trails the fingertips on a spring, but never more than hangLag m behind
    // (first value: held between the fingers now, more would take it out from between them; 0.1 was set by eye).
    hangLag: { value: 0.05, min: 0, max: 3, step: 0.05 },
    // The cord is drawn cordFat m thick and dark (src/level3/machines/claw.ts; the art review, first
    // value); the collar, runner ring and yellow hand are the model's own.
    cordFat: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    // (fingerOpen 0.55 / fingerShut -0.05 were set by eye with the fingers at 0.7 of their size,
    // 0.3 / -0.45 for the old model's fingers; 0.15 / -0.33 for the next model's longer fingers, shut
    // over the lamb's back as it hung under them; then the hooked fingers above)
    handPopTime: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    handPopTurn: { value: 0.05, min: 0, max: 0.5, step: 0.01 },
    // (handPopSwell was the first level's 0.1; 0.15, between the bounce's middle and heavy steps, to be
    // seen at the game's camera, and it bounces as it lets go too: first value)
    handPopSwell: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
    // Behind the rules (they have set its lamb in the tray, or the belts move again, before it is
    // ready), the claw goes catchUp times its own pace.
    catchUp: { value: 1.8, min: 1, max: 5, step: 0.1 },
    // A lamb in the hand turns, as seen from above, turnMost rad a second at the most (the hand
    // turning on its cord under it as the arm swings): when the claw has to hurry its round to be over
    // the tray in time, the lamb still turns round evenly, finishing on its tray if it must. First
    // value: 5 (0.083 a frame); carried over at its own pace it turns 0.06 a frame at the most.
    turnMost: { value: 5, min: 0.5, max: 30, step: 0.5 },
    // Over the tray and let down (the end of the beat `over` to letting go), the hand's swing on its
    // cord and the lamb's lag behind the fingertips die away, still swinging, to none by the moment it lets go, so the lamb is
    // let go over the middle of its tray; the fingertips are drawn in under the runner no quicker
    // than settleMost m a second (3: 0.05 m a frame, on top of its own swing; a round hurried through the beat in a few frames
    // lets go still swinging a little). Measured before: let go with the hand still swinging, 0.15 -
    // 0.84 m off the tray's middle, and the lamb was put there in one frame. First value, nobody has
    // settled it.
    settleMost: { value: 3, min: 0.5, max: 60, step: 0.5 },
    // Whatever is left of that as it lets go (hurried, or its tray still moving on), the lamb slides
    // onto the middle of its tray as it falls, dropSlide m a second at the most (2.5: 0.042 m a frame,
    // so with its tray moving on under it, 0.05 m a frame, it still moves no more than 0.1 m a frame). First value,
    // nobody has settled it.
    dropSlide: { value: 2.5, min: 0.5, max: 30, step: 0.5 },
    // Waiting open over the trough its fingers open and shut by idleOpen (of open), idleRate a
    // second; a lamb waiting in its hand swings idleSwing rad, idleSwingRate a second, and kicks
    // now and then (the art review; first values).
    idleOpen: { value: 0.05, min: 0, max: 0.3, step: 0.01 },
    idleRate: { value: 1, min: 0.1, max: 4, step: 0.05 },
    idleSwing: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    idleSwingRate: { value: 0.6, min: 0.1, max: 3, step: 0.05 },
    // A lamb in the claw's hand: its legs and ears are left behind as it speeds up and slows down
    // going up and down, on a spring of dangleHz a second damped dangleDamping, pushed by how it
    // speeds up (dangleGain of a m/s/s, as much as 1 either way): lifted, its legs hang down
    // (dangleLegs less tucked) and its ears flop (dangleEars); stopped at the top, they swing up and
    // settle (src/level3/sheep/index.ts hang). First values, nobody has set them.
    dangleHz: { value: 2.5, min: 0.2, max: 10, step: 0.1 },
    dangleDamping: { value: 0.3, min: 0.05, max: 1.5, step: 0.01 },
    dangleGain: { value: 0.004, min: 0, max: 0.05, step: 0.0005 },
    dangleLegs: { value: 0.35, min: 0, max: 1, step: 0.01 },
    dangleEars: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    // Falling out of the claw, its legs out, it is drawn fallStretch taller (the art review).
    fallStretch: { value: 0.12, min: 0, max: 0.4, step: 0.01 },
    // The frame its strap is on, the strap bounces for strapPopTime s, swelling strapPopSwell (the art review).
    strapPopTime: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    strapPopSwell: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
  },
  // --- The lambs queued in the trough as drawn (src/level3/sheep/trough-wait.ts troughQueue): they
  // go towards where the rules have them no quicker than `most` m/s (the floor goes
  // level3scene.troughSpeed, 2; 3 to catch up), speeding up and slowing down by no more than `accel`
  // m/s/s (8: from standing to 2 m/s in a quarter of a second; the rules do it in a frame), only
  // ever on, a lamb's room (level3.lambRoom) behind the one in front. Only the picture; first values.
  level3troughQueue: {
    most: { value: 3, min: 0.5, max: 10, step: 0.1 },
    accel: { value: 8, min: 1, max: 60, step: 0.5 },
    // A lamb's own spot by its pick (level3actClaw.rest*) eased in or out no quicker than restRate of
    // the way a second: given on its way to another line's pick, it went in a frame (first value).
    restRate: { value: 2, min: 0.1, max: 20, step: 0.1 },
  },
  // --- A lamb on the trough's belt is not still (src/level3/sheep/trough-fidget.ts): how its head,
  // ears, blinks, sway and lifted foot go are the first level's sheep's (sheepLook glanceTurn,
  // glanceTime, walkSway, stepLift; sheepLook2 ear*, blink*); these are how often, how far it
  // shuffles and which way it faces. Only the picture; all first values, nobody has set them.
  level3troughFidget: {
    // Each lamb faces up to turn rad off the way the trough has it lie (its own), and wanders wander
    // rad more, wanderRate a second.
    turn: { value: 0.35, min: 0, max: 1.5, step: 0.01 },
    wander: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    wanderRate: { value: 0.07, min: 0.01, max: 1, step: 0.01 },
    // It looks about every lookEvery .. lookMost s; sways swayRate a second; lifts a foot (stomp of
    // its legs tucked) every stompEvery .. stompMost s.
    lookEvery: { value: 2.5, min: 0.3, max: 20, step: 0.1 },
    lookMost: { value: 6, min: 0.3, max: 30, step: 0.1 },
    swayRate: { value: 0.35, min: 0.05, max: 3, step: 0.05 },
    stomp: { value: 0.35, min: 0, max: 1, step: 0.05 },
    stompEvery: { value: 3, min: 0.3, max: 20, step: 0.1 },
    stompMost: { value: 8, min: 0.3, max: 30, step: 0.1 },
    // Half a step to somewhere within shuffle m of where it lies, over shuffleTime s, every
    // shuffleEvery .. shuffleMost s, turning up to shuffleTurn rad (0.12 m over 0.5 s: 0.01 m a
    // frame at the most).
    shuffle: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    shuffleTime: { value: 0.5, min: 0.1, max: 3, step: 0.05 },
    shuffleEvery: { value: 4, min: 0.5, max: 30, step: 0.1 },
    shuffleMost: { value: 9, min: 0.5, max: 30, step: 0.1 },
    shuffleTurn: { value: 0.3, min: 0, max: 1.5, step: 0.01 },
    // A claw coming for it (taken by it, not only standing at its pick): its clock stops over still s (it holds
    // still where it is, so the claw goes down on it there) and it looks up lookUp rad. (0.25 held
    // the claw back 13 frames at the first speed: 0.15.)
    still: { value: 0.15, min: 0.02, max: 2, step: 0.01 },
    lookUp: { value: 0.3, min: 0, max: 1, step: 0.01 },
  },
  // --- The third level's trays (src/level3/acts/shift.ts; the art review, first values): from one
  // stop to the next they are drawn easing off and in (shiftEase: 1 - ease times the rules' even
  // speed at either end, 1 + ease in the middle), they and the sheep on them alike. Setting off a
  // tray tips back startTip rad and swings level (startHz a second, dying at startDecay); stopping it
  // nods forward stopTip rad (stopHz, stopDecay). The frame a machine hits the sheep on it (the
  // move's heard moment), the tray under it is pressed hitPress m and springs back.
  level3tray: {
    ease: { value: 0.6, min: 0, max: 0.95, step: 0.01 },
    startTip: { value: 0.04, min: 0, max: 0.3, step: 0.005 },
    startHz: { value: 3, min: 0.5, max: 10, step: 0.1 },
    startDecay: { value: 6, min: 0.5, max: 20, step: 0.5 },
    stopTip: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    stopHz: { value: 3.5, min: 0.5, max: 10, step: 0.1 },
    stopDecay: { value: 7, min: 0.5, max: 20, step: 0.5 },
    hitPress: { value: 0.06, min: 0, max: 0.4, step: 0.01 },
    // At the head of the belt a tray is seen over the last headTurn rad of its turn up round the
    // drum (not on its side or underneath it), headFrom of its size, growing to its size once its
    // middle is past the drum's axle, headGrow m on from there, a little past it and back (backOut,
    // headPop; the trays springing up as a line is bought use 2.4). By how far it has gone, not by
    // time: quicker at a higher speed. First values, nobody has set them. (Growing from as soon as it
    // showed, its rim came within 0.06 m of the claw's post.)
    headTurn: { value: 0.8, min: 0, max: 1.6, step: 0.05 },
    headFrom: { value: 0.3, min: 0.05, max: 1, step: 0.05 },
    headGrow: { value: 1.2, min: 0.1, max: 4, step: 0.05 },
    headPop: { value: 1.7, min: 0, max: 4, step: 0.1 },
  },
  // --- A sheep on a tray no machine is working on (src/level3/sheep/idle.ts; the art review, first
  // values, nobody has set them): it looks about, the head turned `look` rad to a side or ahead and
  // `lookUp` rad up, a new way every lookEvery .. lookMost s (turning with the lift `quick`); leans
  // back `lean` rad as the belts set off (startHz a second, dying at startDecay) and nods `nod` rad,
  // its head down as much, as they stop; blinks blinkFrames frames every blinkEvery .. blinkMost s;
  // breathes, pressed by `breathe`, breatheRate a second; shrinks by `flinch` and shuts its eyes
  // flinchFrames frames when the one in front is hit; lifts its legs `step` of the way every
  // stepEvery .. stepMost s. A machine starting on it, all this fades out in `fade` s.
  level3idle: {
    look: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    lookUp: { value: 0.12, min: -0.5, max: 0.5, step: 0.01 },
    lookEvery: { value: 1.8, min: 0.3, max: 10, step: 0.1 },
    lookMost: { value: 3.5, min: 0.3, max: 10, step: 0.1 },
    lean: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    startHz: { value: 3, min: 0.5, max: 10, step: 0.1 },
    startDecay: { value: 6, min: 0.5, max: 20, step: 0.5 },
    nod: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
    stopHz: { value: 3.5, min: 0.5, max: 10, step: 0.1 },
    stopDecay: { value: 7, min: 0.5, max: 20, step: 0.5 },
    blinkEvery: { value: 2.2, min: 0.5, max: 10, step: 0.1 },
    blinkMost: { value: 4.5, min: 0.5, max: 10, step: 0.1 },
    blinkFrames: { value: 7, min: 1, max: 30, step: 1 },
    breathe: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    breatheRate: { value: 0.45, min: 0.05, max: 3, step: 0.05 },
    flinch: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    flinchFrames: { value: 4, min: 0, max: 20, step: 1 },
    step: { value: 0.25, min: 0, max: 1, step: 0.05 },
    stepEvery: { value: 4, min: 0.5, max: 20, step: 0.5 },
    stepMost: { value: 7, min: 0.5, max: 20, step: 0.5 },
    fade: { value: 0.15, min: 0.01, max: 1, step: 0.01 },
  },
  // The needle on a lamb (the go is its work on it).
  level3actNeedle: {
    // The beat table (first values, nobody has seen them on screen yet), as frames of the needle's
    // 204 at the first speed (3.4 s): still while the lamb knows what is coming (it shrinks and shuts
    // its eyes from frame 12); the syringe draws back and the jar under it crouches (53-64), all
    // stops (65-70), the jab (71-74, falling); the hit (75): the lamb knocked flat and pushed on, the
    // syringe bounces, the jar springs back up; three pushes of 6 frames from 90, 106 and 122, a third
    // of the dose each; the lamb pressed, a shiver, then still (128-134); it grows (135-146) as the
    // syringe pulls out (137-150); the jar's liquid fills the syringe back from its far end (151-170;
    // the lid bounces as it is full) and the jar fills up again (171-200).
    ...beat('cringe', 0.0588, 0.1078, 1, 'out'),
    ...beat('relax', 0.3676, 0.3725, 0, 'step'),
    ...beat('windUp', 0.2598, 0.3186, -5, 'out'),
    ...beat('jab', 0.348, 0.3676, 1, 'in'),
    ...beat('crouch', 0.2598, 0.3186, 1, 'out'),
    // (back up at the hit: on the quick lift from there, src/level3/machines/needle.ts)
    ...beat('uncrouch', 0.3676, 0.3725, 0, 'step'),
    // (pulled out on the slow lift from this beat's start, src/level3/machines/needle.ts; its ease
    // is not used)
    ...beat('pull', 0.6716, 0.7402, -2, 'out'),
    ...beat('push1', 0.4412, 0.4706, 0.3333, 'linear'),
    ...beat('push2', 0.5196, 0.549, 0.6667, 'linear'),
    ...beat('push3', 0.598, 0.6275, 1, 'linear'),
    ...beat('unpush', 0.7402, 0.8382, 0, 'linear'),
    ...beat('go1', 0.4412, 0.4422, 0.34, 'step'),
    ...beat('go2', 0.5196, 0.5206, 0.67, 'step'),
    ...beat('go3', 0.598, 0.599, 1, 'step'),
    ...beat('drop', 0.7402, 0.8382, 1, 'linear'),
    ...beat('refill', 0.8382, 0.9804, 0, 'linear'),
    ...beat('ripen', 0.6275, 0.6373, 1, 'out'),
    ...beat('ripeOff', 0.6373, 0.6422, 0, 'step'),
    ...beat('brace', 0.6275, 0.6373, 1, 'out'),
    ...beat('unbrace', 0.6618, 0.6667, 0, 'step'),
    // (from this beat's start the lamb grows on the mid lift, src/level3/sheep/needle.ts; its end
    // is where it has settled, for the third speed's table below)
    ...beat('pop', 0.6618, 0.7206, 1, 'step'),
    ...beat('stick', 0.6716, 0.6912, 1, 'linear'),
    // Where those points come at the third speed, as shares of its 102 frames (src/level3/acts/
    // paced.ts): the draw back at 21, still at 31, the jab at 35, in at 38,
    // the pushes at 46 / 56 / 66, pressed at 72, grown from 77 to 89, the syringe filled from 91
    // to 99. The quick things keep about their length; the waits shrink.
    fastWindUp: { value: 0.2059, min: 0, max: 1, step: 0.005 },
    fastHold: { value: 0.3039, min: 0, max: 1, step: 0.005 },
    fastJab: { value: 0.3431, min: 0, max: 1, step: 0.005 },
    fastHit: { value: 0.3725, min: 0, max: 1, step: 0.005 },
    fastPush1: { value: 0.451, min: 0, max: 1, step: 0.005 },
    fastPush2: { value: 0.549, min: 0, max: 1, step: 0.005 },
    fastPush3: { value: 0.6471, min: 0, max: 1, step: 0.005 },
    fastBrace: { value: 0.7059, min: 0, max: 1, step: 0.005 },
    fastGrow: { value: 0.7549, min: 0, max: 1, step: 0.005 },
    fastGrown: { value: 0.8725, min: 0, max: 1, step: 0.005 },
    fastRefill: { value: 0.8922, min: 0, max: 1, step: 0.005 },
    fastRefilled: { value: 0.9706, min: 0, max: 1, step: 0.005 },
    // The jar's liquid one step is jarStep of it; the jab knocks the lamb flat: shoveSquash,
    // swinging back hitRate times a second, dying at hitDie (first values). It is not moved along
    // the belt by it: shoveBy stays 0 (the lamb is strapped to its tray; it reacts in place).
    jarStep: { value: 0.3, min: 0, max: 0.5, step: 0.01 },
    shoveBy: { value: 0, min: 0, max: 0, step: 0.01 },
    shoveSquash: { value: -0.2, min: -0.6, max: 0, step: 0.01 },
    hitRate: { value: 4.5, min: 0.5, max: 12, step: 0.1 },
    hitDie: { value: 12, min: 1, max: 30, step: 0.5 },
    // At each push the lamb is goSwell bigger and knocked flat by goKnock times the cake's bites
    // 0.85 / 1.05 / 1.25, swinging back 5 times a second; while about to grow it shivers ripeShake
    // radians more than the first level's (its sheep here are small), and is pressed braceSquash.
    goSwell: { value: 0.12, min: 0, max: 0.3, step: 0.01 },
    // (12% a push, so it shows at the game's own size; just before each push the
    // lamb draws in preShrink for preShrinkFrames frames; the syringe is knocked syringeKnock of its
    // stroke at each, times the cake's bites, swinging back 5 times a second)
    preShrink: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    preShrinkFrames: { value: 2, min: 0, max: 10, step: 1 },
    syringeKnock: { value: -0.15, min: -0.6, max: 0, step: 0.01 },
    goKnock: { value: -0.15, min: -0.6, max: 0, step: 0.01 },
    ripeShake: { value: 0.05, min: 0, max: 0.3, step: 0.01 },
    braceSquash: { value: -0.24, min: -0.5, max: 0, step: 0.01 },
    // The lamb that knows what is coming is pressed by cringeSquash (and shuts its eyes).
    cringeSquash: { value: -0.3, min: -0.5, max: 0, step: 0.01 },
    // The needle's tip goes tipIn m into the coat at the spot on the rump it aims at (the syringe
    // turns to it, wherever the rump is: src/level3/acts/aim.ts).
    tipIn: { value: 0.12, min: 0, max: 1, step: 0.01 },
    // The dose in the syringe goes plungerBy of its length, along the syringe, its end at the tip
    // staying where it is.
    plungerBy: { value: 1, min: 0, max: 1, step: 0.01 },
    // Crouched for the jab the jar (its glass, liquid and lid; never the base) is crouchBy lower
    // (and as much wider).
    crouchBy: { value: 0.09, min: 0, max: 0.3, step: 0.01 },
    // At each push pushBits bits of wool fly off the lamb, one more each time (6, 7, 8); where it
    // grows at once (snapFrom up) pushBits at its one quick push.
    pushBits: { value: 6, min: 0, max: 10, step: 1 },
    // Bounces (first values, src/stations/curves.ts bounce: seconds, turn, swell):
    // the syringe at the hit; the jar's lid as the syringe is full again; the lamb from
    // growPopAfter s into its growing. Growing it is stretched growStretch at first (taller,
    // thinner), back as it gets to its size; its ring, star and bits come growFxAfter s in, the
    // ring ringOver of its length across.
    syringePopTime: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    syringePopTurn: { value: 0.05, min: 0, max: 0.5, step: 0.01 },
    syringePopSwell: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    lidPopTime: { value: 0.25, min: 0.05, max: 1, step: 0.01 },
    lidPopSwell: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    growPopAfter: { value: 0.133, min: 0, max: 1, step: 0.005 },
    growPopTime: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    growPopTurn: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    growPopSwell: { value: 0.06, min: 0, max: 0.5, step: 0.01 },
    growStretch: { value: 0.18, min: 0, max: 0.5, step: 0.01 },
    growFxAfter: { value: 0.05, min: 0, max: 0.5, step: 0.005 },
    ringOver: { value: 1.2, min: 0.5, max: 3, step: 0.05 },
    // From the line's speed level snapFrom up the needle goes another way (src/level3/acts/
    // needle-snap.ts): the needle in; snapPushAfter frames after the hit the whole dose goes in in
    // one quick push of snapPush2 frames at the second speed, snapPush3 at the third (the first
    // speed's three pushes take about 38); snapPullAfter frames after, the needle comes out (on the
    // slow lift, as at the first speed), and snapOutFrames frames into that, out of the coat, the
    // lamb grows into the big sheep at once (on the mid lift, its ring and star then). Till then it
    // does not grow: it draws in before the push and is knocked by it; snapBraceFrames frames before
    // it grows it is pressed still (braceSquash). Below snapFrom it swells at the three pushes and
    // grows after them, as above. (snapFrom 2: asked for at the second and third speeds, 4 = never.
    // The rest first values, nobody set them; on the slow lift the needle is up past half way 2
    // frames into its way out, measured.)
    snapFrom: { value: 2, min: 1, max: 4, step: 1 },
    snapPushAfter: { value: 2, min: 0, max: 20, step: 1 },
    snapPush2: { value: 14, min: 2, max: 40, step: 1 },
    snapPush3: { value: 8, min: 2, max: 40, step: 1 },
    snapPullAfter: { value: 0, min: 0, max: 20, step: 1 },
    snapOutFrames: { value: 3, min: 0, max: 20, step: 1 },
    snapBraceFrames: { value: 3, min: 0, max: 10, step: 1 },
    // How the lamb takes it, in place (it is strapped to its tray: never moved along the belt). All
    // first values; radians unless said. lookSide: which way its head turns to the needle (1 or -1).
    // Drawn back (windUp): it looks round at the needle, lookTurn, ears up lookEars, eyes lookWide
    // bigger (a share), its body rolled lookRoll with its head, on the mid lift. Held still before
    // the jab: the head back quickly, down holdDown, ears holdEars, the body pitched holdPitch and
    // pressed holdSquash more (eyes shut: cringe). The hit: the body
    // knocked nose down hitPitch (at hitRate / hitDie), the legs pulled up hitTuck over
    // hitTuckFrames frames, the ears up to hitEars on the quick lift, eyes hitWide bigger for
    // hitWideFrames frames, then shut. The pushes: head down pushDown, ears pushEars, eyes shut,
    // rolled pushRoll one way, the other, the first (5 Hz, dying at 9). Growing: head up growDown,
    // ears growEars, eyes growWide on the mid lift. afterAt s after it begins to grow it looks round
    // at its rump the camera's way (afterTurn, its face kept to the player) for afterTurnFor s,
    // back, and blinks twice blinkAfter s later
    // (blinkFrames frames shut, blinkGap frames apart); the rest goes back to nothing.
    lookSide: { value: 1, min: -1, max: 1, step: 2 },
    lookTurn: { value: 1.0, min: 0, max: 1.5, step: 0.05 },
    lookEars: { value: 0.9, min: -1, max: 1, step: 0.05 },
    lookWide: { value: 0.25, min: 0, max: 1, step: 0.05 },
    lookRoll: { value: 0.1, min: 0, max: 0.3, step: 0.01 },
    holdDown: { value: 0.4, min: -1, max: 1, step: 0.05 },
    holdEars: { value: -0.4, min: -1, max: 1, step: 0.05 },
    holdPitch: { value: 0.06, min: -0.5, max: 0.5, step: 0.01 },
    holdSquash: { value: -0.08, min: -0.3, max: 0, step: 0.01 },
    hitPitch: { value: 0.26, min: 0, max: 0.6, step: 0.01 },
    hitTuck: { value: 0.7, min: 0, max: 1, step: 0.05 },
    hitTuckFrames: { value: 8, min: 1, max: 20, step: 1 },
    hitEars: { value: 0.6, min: -1, max: 1, step: 0.05 },
    hitWide: { value: 0.4, min: 0, max: 1, step: 0.05 },
    hitWideFrames: { value: 4, min: 0, max: 20, step: 1 },
    pushDown: { value: 0.2, min: -1, max: 1, step: 0.05 },
    pushEars: { value: -0.3, min: -1, max: 1, step: 0.05 },
    pushRoll: { value: 0.06, min: 0, max: 0.3, step: 0.01 },
    growDown: { value: -0.25, min: -1, max: 1, step: 0.05 },
    growEars: { value: 0.7, min: -1, max: 1, step: 0.05 },
    growWide: { value: 0.3, min: 0, max: 1, step: 0.05 },
    afterAt: { value: 0.4, min: 0, max: 2, step: 0.05 },
    afterTurn: { value: 0.6, min: 0, max: 1.5, step: 0.05 },
    afterTurnFor: { value: 0.35, min: 0, max: 2, step: 0.05 },
    blinkAfter: { value: 0.2, min: 0, max: 2, step: 0.05 },
    blinkFrames: { value: 3, min: 1, max: 10, step: 1 },
    blinkGap: { value: 8, min: 1, max: 30, step: 1 },
    // Its look up as it grows is let go over afterRelease s (eased: its face does not shrink at
    // once), and all of how it takes it is eased away over the last endEase s of the needle's go,
    // so nothing is cut as the belt takes it on (first values).
    afterRelease: { value: 0.4, min: 0.05, max: 2, step: 0.05 },
    endEase: { value: 0.25, min: 0.05, max: 1, step: 0.05 },
  },
  // The spray on a big sheep.
  level3actSpray: {
    ...sprayBeats,
    // Two ways to draw the spray (mistStyle): puffs (A: mistBalls small balls a puff, as the first
    // level's breath on a candle: at the sheep's back in mistFly s, gone mistGone .. mistGone +
    // mistGoneMore s after (so a puff is about gone before the next lands), each 0.012 s after the
    // one before, mistSmall .. mistBig m round, pale water cloudColour, landing
    // puffLand m over the tray's top, spread puffSpread m round; drops drops a puff stay on its coat,
    // dropSize m round, and go in within dropsGone s once it waits) or jet (B: a fat jet of water
    // from the nozzle to the sheep for jetTime s at each puff, jetFat m round at the nozzle, jetFlare
    // times as round at the sheep, a jetBulge bulge moving along it jetFrames times a second, as
    // water in stop motion; a small ring of splash, splashSize m balls splashUp m over the wool).
    // First values; small puffs chosen for now.
    mistStyle: option('puffs', ['puffs', 'jet']),
    mistBalls: { value: 9, min: 1, max: 24, step: 1 },
    mistSmall: { value: 0.13, min: 0.02, max: 2, step: 0.01 },
    mistBig: { value: 0.28, min: 0.02, max: 2, step: 0.01 },
    mistGone: { value: 0.14, min: 0.02, max: 1, step: 0.01 },
    mistGoneMore: { value: 0.08, min: 0, max: 1, step: 0.01 },
    puffLand: { value: 1.5, min: 0.5, max: 3, step: 0.05 },
    puffSpread: { value: 0.8, min: 0, max: 2, step: 0.05 },
    cloudColour: { value: '#dfeefa' },
    mistFly: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    drops: { value: 4, min: 0, max: 6, step: 1 },
    dropSize: { value: 0.12, min: 0.02, max: 0.5, step: 0.01 },
    dropsGone: { value: 0.5, min: 0.05, max: 2, step: 0.05 },
    jetTime: { value: 0.16, min: 0.03, max: 1, step: 0.01 },
    jetFat: { value: 0.51, min: 0.05, max: 1.5, step: 0.01 },
    jetFlare: { value: 1.4, min: 0.5, max: 3, step: 0.05 },
    jetBulge: { value: 0.45, min: 0, max: 1, step: 0.01 },
    jetFrames: { value: 30, min: 2, max: 60, step: 1 },
    splashSize: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    splashUp: { value: 0.5, min: 0, max: 2, step: 0.05 },
    // Its top (bottle, tonic, cap, pipe, head; never the base) crouches crouchBy (its volume kept)
    // and leans back backBy radians before it springs over to the sheep on the mid lift, about the
    // bottle's foot, as far as brings the nozzle nearest a spot reachTop m over the tray's top
    // (reachTopJet for the jet); as it springs it stretches up to stretchTo of its height on the
    // same lift (at the lift's top), then back to its own height on it. At each puff the whole top
    // is pressed down puffSquash over puffPress s first (as a fall), then springs back from it and
    // is kicked away from the sheep puffKick radians, both swinging puffHz times a second and dying
    // away at puffDecay; the puffs are harder one after another (puffHard1 .. 3 times those, and
    // the head's swell; fastPuffHard1 .. 2 for two puffs). The head bounces at each puff
    // (headPopTime s, swelling headPopSwell). Back up, backPopAfter s in, the top bounces once
    // (backPopTime s, turning backPopTurn, swelling backPopSwell). First values.
    crouchBy: { value: 0.24, min: 0, max: 0.5, step: 0.01 },
    backBy: { value: 0.18, min: 0, max: 0.5, step: 0.01 },
    reachTop: { value: 2.5, min: 1, max: 4, step: 0.05 },
    reachTopJet: { value: 3.2, min: 1, max: 4, step: 0.05 },
    stretchTo: { value: 1.12, min: 1, max: 1.5, step: 0.01 },
    puffSquash: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
    puffPress: { value: 0.0333, min: 0.005, max: 0.2, step: 0.005 },
    puffKick: { value: 0.07, min: 0, max: 0.3, step: 0.005 },
    puffHz: { value: 5, min: 1, max: 15, step: 0.5 },
    puffDecay: { value: 9, min: 1, max: 30, step: 0.5 },
    puffHard1: { value: 0.85, min: 0, max: 2, step: 0.05 },
    puffHard2: { value: 1, min: 0, max: 2, step: 0.05 },
    puffHard3: { value: 1.2, min: 0, max: 2, step: 0.05 },
    fastPuffHard1: { value: 0.9, min: 0, max: 2, step: 0.05 },
    fastPuffHard2: { value: 1.2, min: 0, max: 2, step: 0.05 },
    headPopTime: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    headPopSwell: { value: 0.28, min: 0, max: 0.5, step: 0.01 },
    backPopAfter: { value: 0.1, min: 0, max: 0.5, step: 0.005 },
    backPopTime: { value: 0.4, min: 0.05, max: 1, step: 0.01 },
    backPopTurn: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    backPopSwell: { value: 0.08, min: 0, max: 0.3, step: 0.005 },
    // The tonic three small steps is tonicStep of the bottle; the clay pump goes pumpBy of its height.
    tonicStep: { value: 0.2, min: 0, max: 0.5, step: 0.01 },
    pumpBy: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // The sheep: pressed flinchSquash at each puff (swinging back 5 times a second, dying at 9).
    // Charging up, its coat as it came in: a shake from chargeShakeFrom to chargeShake radians,
    // chargeHz times a second and a press to chargeSquash, all as the charge beat's curve (its size
    // stays). Then pressed holdSquash at once, still. Then all its wool at once, on one curve: the
    // coat out of the body from nothing to a ball of wool's on a spring (burstW rad/s, damping
    // burstZ: about 20% past, as far past as the old bounce took it), its press let go on the same
    // curve, its first frame burstFrom of the way (as big as the short coat it had: a thinner coat of
    // all its layers is not seen as wool); what the spring still has to go is taken away by burstSettle s (at most
    // burstSettleShare of what is left of the go), so its coat is its size and still from then to
    // the rollers; burstBits bits of wool with the ring and the star. It rocks from popAfter s in
    // (popTime s, turning popTurn) and shakes its coat from side to side coatShake radians
    // shakeAfter s in (turning, never bigger). First values; burstFrom (looked at 0.25 / 0.45 / 0.65
    // close up), burstSettle, burstSettleShare: first values, no one set them.
    flinchSquash: { value: -0.08, min: -0.5, max: 0, step: 0.01 },
    chargeShakeFrom: { value: 0.03, min: 0, max: 0.3, step: 0.005 },
    chargeShake: { value: 0.16, min: 0, max: 0.4, step: 0.005 },
    chargeHz: { value: 14, min: 1, max: 30, step: 0.5 },
    chargeSquash: { value: -0.1, min: -0.5, max: 0, step: 0.01 },
    holdSquash: { value: -0.22, min: -0.5, max: 0, step: 0.01 },
    burstW: { value: 28, min: 5, max: 80, step: 0.5 },
    burstZ: { value: 0.45, min: 0.1, max: 0.95, step: 0.01 },
    burstBits: { value: 10, min: 0, max: 30, step: 1 },
    popAfter: { value: 0.133, min: 0, max: 1, step: 0.005 },
    popTime: { value: 0.5, min: 0.05, max: 1, step: 0.01 },
    popTurn: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    burstFrom: { value: 0.25, min: 0, max: 1, step: 0.05 },
    burstSettle: { value: 0.5, min: 0.1, max: 2, step: 0.05 },
    burstSettleShare: { value: 0.8, min: 0.3, max: 1, step: 0.05 },
    coatShake: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    shakeAfter: { value: 0.45, min: 0, max: 2, step: 0.05 },
    ringOver: { value: 1.2, min: 0.5, max: 3, step: 0.05 },
    // How the sheep takes it, in place (first values; radians unless said; the head's numbers 1.4
    // times the art side's first ones, to be seen at the game's size). lookSide: which way is the
    // nozzle's (1 or -1). The nozzle coming (reach): head turned to it lookTurn, ears lookEars, its
    // body rolled away from it lookRoll, on the slow lift. Its eyes shut for the mist: head turned
    // away shyTurn, down shyDown, ears shyEars, quickly. Each puff: rolled away puffRoll (5 Hz,
    // dying at 9), its front legs up puffTuck for puffTuckFrames frames. Charging: head down from
    // shyDown to chargeDown with the charge (still while held). The burst: head up burstDown, eyes
    // burstWide bigger, ears burstEars, quickly. shakeAt s after it: it shakes its head like a wet
    // dog, shakeTurn, at shakeHz, dying away over shakeFor s; then looks the camera's way at
    // itself, glanceTurn, for glanceFor s, and back.
    lookSide: { value: 1, min: -1, max: 1, step: 2 },
    lookTurn: { value: 0.7, min: 0, max: 1.5, step: 0.05 },
    lookEars: { value: -0.28, min: -1, max: 1, step: 0.02 },
    lookRoll: { value: 0.08, min: 0, max: 0.3, step: 0.01 },
    shyTurn: { value: 0.56, min: 0, max: 1.5, step: 0.02 },
    shyDown: { value: 0.28, min: -1, max: 1, step: 0.02 },
    shyEars: { value: -0.7, min: -1, max: 1, step: 0.02 },
    puffRoll: { value: 0.12, min: 0, max: 0.4, step: 0.01 },
    puffTuck: { value: 0.3, min: 0, max: 1, step: 0.05 },
    puffTuckFrames: { value: 5, min: 1, max: 20, step: 1 },
    chargeDown: { value: 0.56, min: -1, max: 1, step: 0.02 },
    burstDown: { value: -0.28, min: -1, max: 1, step: 0.02 },
    burstWide: { value: 0.4, min: 0, max: 1, step: 0.05 },
    burstEars: { value: 0.84, min: -1, max: 1, step: 0.02 },
    shakeAt: { value: 0.25, min: 0, max: 2, step: 0.05 },
    shakeTurn: { value: 0.56, min: 0, max: 1.5, step: 0.02 },
    shakeHz: { value: 5, min: 1, max: 12, step: 0.5 },
    shakeFor: { value: 0.5, min: 0.1, max: 2, step: 0.05 },
    glanceTurn: { value: 0.7, min: 0, max: 1.5, step: 0.05 },
    glanceFor: { value: 0.3, min: 0, max: 2, step: 0.05 },
    // (all of it eased away over the last endEase s of the spray's go: nothing cut as the belt
    // takes it on; first value)
    endEase: { value: 0.25, min: 0.05, max: 1, step: 0.05 },
  },
  // The spray's beats when it is drawn as the jet (level3actSpray.mistStyle jet): the same as the
  // puffs' now (a jet at each puff).
  level3actSprayJet: {
    ...sprayBeats,
  },
  // The rollers on a ball of wool.
  level3actRoller: {
    // (the roller goes straight into a square press: at the first speed 228 frames to a sheep,
    // counted from the frame the belt stops: frames 0-5 the roller comes down onto the wool, turning
    // the way it winds from the first frame (one way only, never back); 6-125 four equal goes, each
    // winding a ring of the sheep's wool on, the rings before it going one place on towards the
    // press and the one at the collar squeezed in; 126-149 the bare sheep under it, the rings left
    // on the roller fed into the press one by one; 150 it stops dead and goes back up; 178-183 the
    // lid lifts a little, 184-188 holds, 189-192 comes down hard, 193 the wool is a block (4 frames
    // still); 199 the press's right wall folds down to be a slide, 205-218 the pusher pushes the
    // block out onto it, 219-226 it slides down to just over the goods belt, 227 the pusher, the
    // wall and the lid go back. (The press is as late as that so the block gets over the belt as
    // the work ends, when the rules put it on the belt: it goes on falling onto it from there and
    // never waits in the air.) The shares here are of the work at the first speed; the third speed's are
    // the fast* below, so the press keeps nearly its own length (../level3/acts/paced.ts). The
    // moments in a go are in seconds (windShare ...). First values.)
    ...beat('start', 0, 6 / 228, 1, 'out'),
    ...beat('stop', 150 / 228, 151 / 228, 0, 'step'),
    ...beat('shear', 6 / 228, 126 / 228, 1, 'linear'),
    ...beat('feed', 126 / 228, 150 / 228, 1, 'linear'),
    ...beat('lidUp', 178 / 228, 184 / 228, 1, 'out'),
    ...beat('lidDown', 189 / 228, 193 / 228, 1, 'in'),
    ...beat('gate', 199 / 228, 205 / 228, 1, 'linear'),
    ...beat('push', 205 / 228, 219 / 228, 1, 'linear'),
    ...beat('slide', 219 / 228, 227 / 228, 1, 'in'),
    ...beat('back', 227 / 228, 228 / 228, 1, 'step'),
    // (a mark only, from when the block is on its way out of the press: the rules no longer read
    // it; the block waits in the door for room on the belt, src/level3/api.ts Level3Good.door)
    ...beat('out', 0.78, 0.84, 1, 'pow16'),
    // (the sheep shivers more and more as its wool goes, and is still once the roller stops)
    ...beat('shiver', 6 / 228, 126 / 228, 1, 'in'),
    ...beat('still', 150 / 228, 155 / 228, 0, 'out'),
    // At the third speed (114 frames) the same points come at: the goes 4-51, fed in 52-63, stopped
    // 64, the lid up 74, down 82, the block 86, the wall 90, pushed 93, sliding 106, back 113.
    fastShear: { value: 4 / 114, min: 0, max: 1, step: 0.001 },
    fastSheared: { value: 52 / 114, min: 0, max: 1, step: 0.001 },
    fastStop: { value: 64 / 114, min: 0, max: 1, step: 0.001 },
    fastLidUp: { value: 74 / 114, min: 0, max: 1, step: 0.001 },
    fastLidDown: { value: 82 / 114, min: 0, max: 1, step: 0.001 },
    fastHit: { value: 86 / 114, min: 0, max: 1, step: 0.001 },
    fastGate: { value: 90 / 114, min: 0, max: 1, step: 0.001 },
    fastPush: { value: 93 / 114, min: 0, max: 1, step: 0.001 },
    fastSlide: { value: 106 / 114, min: 0, max: 1, step: 0.001 },
    fastBack: { value: 113 / 114, min: 0, max: 1, step: 0.001 },
    // A go: a ring of `puffs` cotton balls is wound up from the sheep's wool round the roller: one
    // ball after another comes where the roller meets the wool (puffFrom radians round from its
    // bottom, on the side its face goes up), grows to its size in puffGrow s and is carried up and
    // round, till the ring closes windShare of the go after it starts (acts/roll.ts rollGo). Then
    // that layer of wool is off the sheep. A ball
    // is woolThick times 1 +- puffSize big (radius), flattened to puffFlat against the roller, up
    // to puffAlong m off the ring's middle along it and puffOut m in or out, and up to puffTurn of
    // the room between two off its even place round it; about puffMid of them in the wool's middle
    // shade and puffDark in its dark one, the rest light. As a go starts the rings before it slide
    // one place on towards the press in ringSlide s; as it closes the roller's wool is kicked
    // swellKick (a spring, 5 Hz, damping 0.35, as the first level's stand) and swells at most
    // swellMost. (First values, nobody has set them: windShare 0.6 is 0.35 s, 21 frames, at the
    // first speed and 0.175 s, 10.5 frames, at the third.)
    puffs: { value: 14, min: 4, max: 20, step: 1 },
    windShare: { value: 0.6, min: 0.2, max: 0.95, step: 0.01 },
    puffGrow: { value: 0.067, min: 0.01, max: 0.3, step: 0.001 },
    puffFrom: { value: 0.9, min: 0, max: 3.14, step: 0.01 },
    puffSize: { value: 0.25, min: 0, max: 0.6, step: 0.01 },
    puffFlat: { value: 0.8, min: 0.3, max: 1, step: 0.01 },
    puffAlong: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    puffOut: { value: 0.05, min: 0, max: 0.3, step: 0.01 },
    puffTurn: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
    puffMid: { value: 0.3, min: 0, max: 1, step: 0.01 },
    puffDark: { value: 0.1, min: 0, max: 1, step: 0.01 },
    ringSlide: { value: 0.1, min: 0.01, max: 0.5, step: 0.01 },
    swellKick: { value: 8, min: 0, max: 20, step: 0.5 },
    swellMost: { value: 0.25, min: 0, max: 1, step: 0.01 },
    woolThick: { value: 0.35, min: 0.05, max: 1.5, step: 0.01 },
    // The sheep keeps still while its wool goes (playtest: not pulled up, its head not going in, no
    // shaking all along; src/level3/sheep/rollers.ts). As each layer of its wool comes off it
    // shivers once: rolled layerShiver radians one way and the other, layerShiverHz times a second,
    // dying away to nothing over layerShiverFrames frames (first values, nobody has set them).
    layerShiver: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    layerShiverHz: { value: 9, min: 1, max: 20, step: 0.5 },
    layerShiverFrames: { value: 10, min: 1, max: 30, step: 1 },
    // ... and its coat is not cut to the next layer's thickness (playtest: too hard, it should spring
    // in each time): it springs in to it on a lift of layerSpringW rad/s, damping layerSpringZ (a
    // little past and back), and is squeezed layerPop m more on top, springing back once
    // (layerPopHz a second, dying at layerPopDecay). The last layer goes in bareGone frames, quickly
    // at first; then the head comes in to a bare sheep's on a lift of headInW / headInZ (further past
    // and back than the mid lift). First values; layerPop 0.22 so it shows at the game's camera (a
    // metre is about 20 px there: about 5 px each side on a sheep about 45 px across).
    layerSpringW: { value: 26, min: 1, max: 120, step: 0.5 },
    layerSpringZ: { value: 0.35, min: 0.05, max: 0.95, step: 0.01 },
    layerPop: { value: 0.22, min: 0, max: 0.5, step: 0.005 },
    layerPopHz: { value: 3, min: 0.5, max: 10, step: 0.1 },
    layerPopDecay: { value: 7, min: 1, max: 30, step: 0.5 },
    bareGone: { value: 6, min: 1, max: 30, step: 1 },
    headInW: { value: 26, min: 1, max: 120, step: 0.5 },
    headInZ: { value: 0.4, min: 0.05, max: 0.95, step: 0.01 },
    // As it comes down onto the wool the roller sinks sinkBy m (and the sheep under it is pressed
    // a little, sinkSquash), and stays down while it winds.
    sinkBy: { value: 0.3, min: 0, max: 1, step: 0.01 },
    sinkSquash: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    // The bare sheep is seen once the belt has taken it revealAt of the way on from under the
    // roller: it shakes itself (shakeBy radians, shakeRate a second, over shakeTime s), with a
    // little star and revealBits bits of wool over its head (in the rollers the roller and its
    // press hide it).
    revealAt: { value: 0.4, min: 0.1, max: 0.9, step: 0.05 },
    shakeBy: { value: 0.3, min: 0, max: 0.8, step: 0.01 },
    shakeRate: { value: 9, min: 1, max: 20, step: 0.5 },
    shakeTime: { value: 0.4, min: 0.1, max: 1.5, step: 0.05 },
    revealBits: { value: 3, min: 0, max: 10, step: 1 },
    // (its head about revealHigh m over its tray: the star 0.5 m over that, the bits from there)
    revealHigh: { value: 1.3, min: 0.3, max: 3, step: 0.05 },
    // The bare sheep stretches as a bare sheep is (level3sheep.bareStretch) over bareIn frames (4);
    // its size stays as the needle grew it. While its wool goes it
    // keeps whole layers (a part layer is drawn see-through) and is thinner by layerStep m of coat
    // for each part layer gone instead (set by eye). No hop: hopHigh 0.
    bareIn: { value: 4, min: 1, max: 20, step: 1 },
    layerStep: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    hopHigh: { value: 0, min: 0, max: 3, step: 0.05 },
    // The press (the model's parts, measured on it: ../level3/machines/roller.ts). Its lid lifts
    // lidPre m, then comes down pressBy m onto the wool (its bottom then a block's height over the
    // press's floor, floorAt m up); hit, the lid and its rod bounce (lidPopTime s, lidPopTurn
    // radians, lidPopSwell bigger; the needle's bounce). The right wall's lower half folds down
    // gateOpen radians on the quick lift (a little past: it slaps down), the pusher goes pushBy m
    // (faster and faster up to pushPeak of its beat, then slowing by the same share every frame to
    // pushEndRate of its way a share of its beat as it ends: the block it pushes is slowing all the
    // way from there onto the slide, never slowing more than about a third in a frame; first values);
    // the block, its middle over the slide's top
    // edge, tips over it (its middle tipBy m past the edge once it lies on the slide), slides down
    // lying on the slide and on off its foot, straightening, to where it waits over the belt. Going back:
    // the pusher at once, the wall gateLate s later; the lid already as the wall starts to fold
    // down (let go of the block before it is pushed out), on the slow lift.
    // (pressBy, pushBy, gateOpen and floorAt measured on the model; the rest first values.)
    lidPre: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    pressBy: { value: 1.28, min: 0, max: 2, step: 0.01 },
    floorAt: { value: 2.05, min: 0, max: 5, step: 0.01 },
    lidPopTime: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    lidPopTurn: { value: 0.05, min: 0, max: 0.5, step: 0.01 },
    lidPopSwell: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
    gateOpen: { value: 2.566, min: 0, max: 3.14, step: 0.001 },
    pushBy: { value: 1.08, min: 0, max: 2, step: 0.01 },
    tipBy: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
    pushPeak: { value: 0.15, min: 0.05, max: 0.95, step: 0.01 },
    pushEndRate: { value: 1.05, min: 0.05, max: 2, step: 0.01 },
    gateLate: { value: 4 / 60, min: 0, max: 0.5, step: 0.001 },
    // The right wall shuts again on a lift of its own, gateCloseW rad/s damped gateCloseZ: the slow
    // lift's (about 8 frames there, a little past and back, still by 17), so it is seen shutting and
    // never slams in one or two frames (first values; it opens, folding down, on the quick lift).
    gateCloseW: { value: 20, min: 2, max: 80, step: 0.5 },
    gateCloseZ: { value: 0.52, min: 0.1, max: 1, step: 0.01 },
    // (the goods' block of wool is 1.15 m across at full size: measured; drawn level3.stackScale of
    // it, as the goods are, so its half here is taken that much smaller too; as the lid hits, a
    // ring and a star starSize big out of the press's window, starHigh m up and starOut m before
    // the press's middle)
    blockHalf: { value: 0.575, min: 0.1, max: 1, step: 0.005 },
    // The block out of the press and onto the goods belt, one run with no stop (first values, nobody
    // set them): it is the goods' size from the lid's hit on, in the press too; from the first frame any
    // of it is out of the press's mouth it swells out past its size and back as much as a can does as it
    // shows (level3actCanner.canShowFrom on the quick lift: the part past its size; never smaller than
    // its size), and is just its size from showTime s on. It comes onto
    // the slide at slideIn m/s at most (tipping over the slide's top edge it goes on at the speed it was
    // pushed at and slows all the way onto the slide: about 2.7 m/s at the first speed), runs down it to offBy m short of where it would rest (its
    // lower edge at the slide's foot), going slideOff m/s there as it is due to hop off: doorLag s
    // after the work is done, which is when the rules set its hop going (measured: two frames). Its
    // hop is one curve from there, at that speed, to where the rules put it on the belt, coming down
    // at hopLandX m/s along the belt and hopLandY m/s down, straight by then. If it has to wait for
    // room on the belt it slows on into its resting place on the slide and waits there, and the
    // right wall stays down under it till it is off.
    showTime: { value: 0.15, min: 0.05, max: 0.5, step: 0.01 },
    slideIn: { value: 5, min: 0.2, max: 8, step: 0.1 },
    slideOff: { value: 0.9, min: 0.2, max: 8, step: 0.1 },
    offBy: { value: 0.06, min: 0.01, max: 0.4, step: 0.01 },
    doorLag: { value: 2 / 60, min: 0, max: 0.2, step: 0.001 },
    hopLandX: { value: 3, min: 0, max: 8, step: 0.1 },
    hopLandY: { value: 2, min: 0, max: 8, step: 0.1 },
    // (the right wall shuts once the block is out of its way: none of it within the wall's length and
    // thickness of its hinge, and gateClear m more; first value)
    gateClear: { value: 0.05, min: 0, max: 0.5, step: 0.01 },
    starSize: { value: 0.8, min: 0.1, max: 3, step: 0.05 },
    starHigh: { value: 3.2, min: 0, max: 6, step: 0.05 },
    starOut: { value: 0.8, min: 0, max: 2, step: 0.05 },
    // The rings on the roller sit at ringPlaces places from right over the sheep to the collar
    // (ringMouth m short of it), the last one the collar's mouth: one ring that slides there is
    // squeezed in (smaller, its balls to ringSqueeze of their size) and is a layer of wool in the
    // press. A layer: heapBalls cotton balls heapSize m (+- heapSizeBy) across in two rows (z
    // heapRows m either side of the press's middle) of three (x at heapX, heapGap apart), shifted up
    // to heapJitter; layer k's middle heapUp + heapStep k over the floor. A layer comes out of the
    // roller's end over heapFall s, squashed to heapSquash as it lands and back on the quick lift.
    // (First values.)
    ringPlaces: { value: 3, min: 1, max: 6, step: 1 },
    ringMouth: { value: 0.08, min: 0, max: 0.5, step: 0.01 },
    ringSqueeze: { value: 0.4, min: 0, max: 1, step: 0.01 },
    heapBalls: { value: 6, min: 2, max: 6, step: 1 },
    heapSize: { value: 0.31, min: 0.1, max: 0.6, step: 0.01 },
    heapSizeBy: { value: 0.03, min: 0, max: 0.2, step: 0.01 },
    heapX: { value: -0.29, min: -1, max: 1, step: 0.01 },
    heapGap: { value: 0.36, min: 0.1, max: 1, step: 0.01 },
    heapRows: { value: 0.3, min: 0, max: 1, step: 0.01 },
    heapJitter: { value: 0.06, min: 0, max: 0.3, step: 0.01 },
    heapUp: { value: 0.3, min: 0, max: 1, step: 0.01 },
    heapStep: { value: 0.46, min: 0.1, max: 1, step: 0.01 },
    heapFall: { value: 0.1, min: 0.02, max: 0.5, step: 0.01 },
    heapSquash: { value: 0.85, min: 0.3, max: 1, step: 0.01 },
    // How the sheep takes the rollers, in place (first values; radians unless said; the head's
    // numbers 1.4 times the art side's first ones, to be seen at the game's size). lookSide: the
    // camera's way is the other. The roller coming down: head up lookDown, ears lookEars, eyes
    // lookWide bigger, on the mid lift; as it is down on it: head down duckDown, ears duckEars, eyes
    // shut for duckShut s, quickly, and so it stays while its wool goes; as each layer comes off: ears
    // knocked dropEars (6 Hz, dying at 10), and one shiver (layerShiver above). Bare,
    // once the roller lifts off it (the stop beat: its head is out of the wool then): still and wide
    // eyed (bareWide) for bareStill s, then looks down round at itself the camera's way (bareDown,
    // bareTurn) for bareLook s, and back. All of it eased away over the last endEase s
    // of the rollers' go.
    lookSide: { value: 1, min: -1, max: 1, step: 2 },
    lookDown: { value: -0.42, min: -1, max: 1, step: 0.02 },
    lookEars: { value: 0.7, min: -1, max: 1, step: 0.02 },
    lookWide: { value: 0.2, min: 0, max: 1, step: 0.05 },
    duckDown: { value: 0.35, min: -1, max: 1, step: 0.02 },
    duckEars: { value: -0.56, min: -1, max: 1, step: 0.02 },
    duckShut: { value: 0.3, min: 0, max: 2, step: 0.05 },
    dropEars: { value: 0.56, min: 0, max: 1.5, step: 0.02 },
    bareWide: { value: 0.4, min: 0, max: 1, step: 0.05 },
    bareStill: { value: 0.1, min: 0, max: 1, step: 0.02 },
    bareDown: { value: 0.49, min: -1, max: 1, step: 0.02 },
    bareTurn: { value: 0.7, min: 0, max: 1.5, step: 0.05 },
    bareLook: { value: 0.3, min: 0, max: 2, step: 0.05 },
    endEase: { value: 0.25, min: 0.05, max: 1, step: 0.05 },
  },
  // The bits that fly at the big moments (the first level's own: a ring, a star and bits of wool,
  // a cloud of wool), as big as for a sheep `scale` times the size of the one there: the sheep
  // here are 17-40 px across, so they are drawn bigger than the first level has them.
  level3actFx: {
    scale: { value: 1.6, min: 0.5, max: 4, step: 0.05 },
    // ... the ring, the star and the bits growScale of that; one line's bits come stagger s after
    // the line before's (0: each with its own change, on the same frame: the art review found the
    // bits put off from what they go with read wrong, and did not shrink with the line's speed).
    growScale: { value: 0.7, min: 0.2, max: 2, step: 0.05 },
    stagger: { value: 0, min: 0, max: 0.5, step: 0.01 },
    // A sheep's star starOver m over the top of it, clear of its back and face (the art review's first value).
    starOver: { value: 0.6, min: 0, max: 3, step: 0.05 },
    // ... and for the needle and the spray starAsideX m along the belt and starAsideZ m towards the
    // front (away from the machine behind the belt), so it is not over the syringe or the nozzle
    // (first values, nobody has set them).
    starAsideX: { value: 0, min: -3, max: 3, step: 0.05 },
    starAsideZ: { value: 0.8, min: -3, max: 3, step: 0.05 },
    // A sheep changed by the needle or the spray swings back with popWobble of the first level's merge
    // pop (its own growWobble, 1.3, dipped it to 0.81 of its size: the art review wants no lower than 0.95).
    popWobble: { value: 0.3, min: 0, max: 2, step: 0.05 },
    // The needle's ring goes round the big sheep: ringOver of its length across (the art review).
    ringOver: { value: 1.2, min: 0.5, max: 3, step: 0.05 },
    // Each machine its own mix (the art review): the needle a ring, a star and the first level's 7
    // bits; the spray a ring and sprayMotes bits, no star; the rollers bits only.
    sprayMotes: { value: 12, min: 0, max: 30, step: 1 },
    // ... the rollers rollerMotes bits, over the press at the roller's near end, as the wool is thrown off.
    rollerMotes: { value: 5, min: 0, max: 30, step: 1 },
  },
  // The third level's little "it got there" moments (first values, nobody set them).
  level3juice: {
    // The rollers' press shutting on a block of wool: the first level's barber pop, smaller (a ring
    // pressRing and a star pressStar of the size the first level's moments have them, pressMotes bits
    // of wool), all of it pressSize times as big as the press's window has it, so it reads round the
    // whole press from the game's camera (the window is about 20 px there). Pops on other lines in
    // the pressCrowdWindow s before draw this one pressCrowd times as big for each, so four lines at
    // the top speed do not run into one blur.
    pressSize: { value: 2.2, min: 0.5, max: 5, step: 0.05 },
    pressRing: { value: 0.75, min: 0, max: 2, step: 0.05 },
    pressStar: { value: 1, min: 0, max: 2, step: 0.05 },
    pressMotes: { value: 6, min: 0, max: 20, step: 1 },
    pressCrowd: { value: 0.8, min: 0.3, max: 1, step: 0.05 },
    pressCrowdWindow: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // A thing landing in a truck's back: the truck sits down on its springs and comes back up. Its
    // wheels stay where they are; the body over them drops loadDrop m, is drawn loadFlat shorter and
    // loadWiden wider across (never longer: it keeps off the trucks before and behind it), springing
    // back at loadPressFreq swings a second, dying at loadPressDecay (past its rest once, a fifth as
    // far, then still); presses never add up past one, however fast things land. The thing itself is
    // pressed down loadSquash and back over loadSquashTime s. A plain block or can presses so; a big
    // one (from an upgrade) all of it loadStrong times (the goods' squash at most 0.5), the press
    // still never deeper than the hardest one (?variant=l3load=soft|strong: every one so). Seen from the game's
    // camera a truck is about 10 px a metre: loadDrop is set to read there.
    loadDrop: { value: 0.3, min: 0, max: 1, step: 0.01 },
    loadFlat: { value: 0.07, min: 0, max: 0.3, step: 0.005 },
    loadWiden: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    loadStrong: { value: 1.6, min: 1, max: 3, step: 0.05 },
    // (the body comes down on its wheels only loadClear m; further, they go down with it into the
    // floor, so their tops never show through the body: seen from the game's camera at loadDrop 0.3)
    loadClear: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    loadPressFreq: { value: 3, min: 0.5, max: 12, step: 0.1 },
    loadPressDecay: { value: 8.5, min: 1, max: 20, step: 0.5 },
    loadSquash: { value: 0.25, min: 0, max: 0.5, step: 0.01 },
    loadSquashTime: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    // The last thing into a truck the rules have sent off: it stands at its bay loadLeaveRest s from
    // that landing, so it sits down for it and is back up before it drives off (first value: the
    // press at loadPressFreq 3 is down at 0.06 s and back at rest at 0.19 s, measured with
    // ./load-press.ts; ?variant=l3leave=settle waits loadLeaveSettle s, till it has all but stopped
    // springing, 0.41 s measured; l3leave=none: it drives off as the last one lands, as before).
    loadLeaveRest: { value: 0.2, min: 0, max: 1.5, step: 0.01 },
    loadLeaveSettle: { value: 0.42, min: 0, max: 1.5, step: 0.01 },
    // A truck driving out through its gate: the first level's ring and star there (gateBurst m
    // across, gateHigh m up), and its load flying from there to its tag at the top right, the tag
    // going up as each gets there. At most flyMost things fly a truck (a bigger load is shared out
    // over them), flyGap s apart; each pops out flyFrom m across at the gate over flyPop s, then flies
    // as the first level's wool puff flies to its counter (flyTime s, slow off and fast in as
    // t^flyEase, rolling flySpin turns) and gets there flyEnd of the tag's picture across. Its arc
    // bows out flyArc of the way's length to the left, away from the tags' column, so a stamp for the
    // top tag does not run over the ones under it. A wool stamp has an edge flyEdge of its size all
    // round in the tags' shade colour (counter.shadowColor), so it reads on the cream page. The tags
    // and the shop go up as they get there.
    gateBurst: { value: 2.4, min: 0, max: 6, step: 0.1 },
    gateHigh: { value: 1.6, min: 0, max: 5, step: 0.1 },
    flyMost: { value: 5, min: 1, max: 12, step: 1 },
    flyGap: { value: 0.07, min: 0, max: 0.3, step: 0.01 },
    flyFrom: { value: 4.2, min: 0.3, max: 8, step: 0.05 },
    flyPop: { value: 0.12, min: 0.02, max: 0.5, step: 0.01 },
    flyTime: { value: 0.56, min: 0.2, max: 2, step: 0.01 },
    flyEase: { value: 1.6, min: 1, max: 3, step: 0.05 },
    flyArc: { value: 0.45, min: 0, max: 1, step: 0.01 },
    flySpin: { value: 1.6, min: 0, max: 4, step: 0.1 },
    flyEnd: { value: 1, min: 0.2, max: 1.5, step: 0.05 },
    flyEdge: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
  },
  // The canning machine on a bare sheep.
  level3actCanner: {
    // (reworked: its body never moves as it works; its chimneys, the dome over its
    // spout and its door's curtains do. First speed 216 frames to a sheep: the chimneys breathe from
    // frame 10, faster and harder; three knocks inside at 46 / 70 / 90% of that; then they squeeze
    // down and hold; at its moment (0.85, where the rules have the can come out) they jump up, smoke
    // comes out of each and the can out of the spout. The sheep went in at the door before: as the
    // belt brought it.)
    ...beat('breathe', 0.046, 0.78, 1, 'in'),
    ...beat('hold', 0.78, 0.785, 0, 'step'),
    ...beat('k1', 0.384, 0.389, 0.33, 'step'),
    ...beat('k2', 0.56, 0.565, 0.67, 'step'),
    ...beat('k3', 0.707, 0.712, 1, 'step'),
    ...beat('squeeze', 0.78, 0.808, -0.25, 'out'),
    ...beat('pop', 0.85, 0.855, 0, 'step'),
    ...beat('out', 0.85, 0.93, 1, 'pow16'),
    // The chimneys breathe breatheBy of their height at most, breatheRate to 3 times as fast at the
    // end, never more than breatheMost a second (the first level's house: 0.7 .. 2.2 Hz).
    breatheBy: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    breatheRate: { value: 0.7, min: 0.1, max: 5, step: 0.05 },
    breatheMost: { value: 2.2, min: 0.5, max: 6, step: 0.05 },
    // A knock: both chimneys bounce (knockTime s, swelling knock1 / knock2 / knock3), the dome too
    // (domeKnock), and a little puff of its smoke out of each (the same deep purple grey: no white
    // steam): two balls, knockSmoke1 / 2 / 3 m across, bigger each knock, and one knockPair of that
    // beside it knockPairOff m to a side; at their biggest in knockSmokeGrow s, up knockSmokeUp m,
    // gone in knockSmokeLife s, rising as the big puff does (first values). (steamColour is the
    // lilac white of the steam the machines keep a mesh for.)
    knockTime: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    knock1: { value: 0.15, min: 0, max: 0.6, step: 0.01 },
    knock2: { value: 0.2, min: 0, max: 0.6, step: 0.01 },
    knock3: { value: 0.25, min: 0, max: 0.6, step: 0.01 },
    // (a chimney turns about its foot only a little: more and its foot lifts off the roof at one side)
    knockTurn: { value: 0.03, min: 0, max: 0.3, step: 0.01 },
    domeKnock: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    knockSmoke1: { value: 0.5, min: 0.05, max: 2, step: 0.05 },
    knockSmoke2: { value: 0.65, min: 0.05, max: 2, step: 0.05 },
    knockSmoke3: { value: 0.8, min: 0.05, max: 2, step: 0.05 },
    knockPair: { value: 0.6, min: 0, max: 1, step: 0.05 },
    knockPairOff: { value: 0.2, min: 0, max: 1, step: 0.05 },
    knockSmokeGrow: { value: 0.05, min: 0.01, max: 0.5, step: 0.01 },
    knockSmokeUp: { value: 0.9, min: 0, max: 3, step: 0.05 },
    knockSmokeLife: { value: 0.35, min: 0.05, max: 3, step: 0.05 },
    steamColour: { value: '#f1ecf7' },
    // At its moment the chimneys jump (popTime s, swelling popSwell), the dome (domePop).
    popTime: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    popSwell: { value: 0.35, min: 0, max: 1, step: 0.01 },
    popTurn: { value: 0.04, min: 0, max: 0.3, step: 0.01 },
    domePop: { value: 0.15, min: 0, max: 0.5, step: 0.01 },
    // Its smoke, each chimney: one puff, a cloud of three bumps from its first frame: a ball
    // smokeMiddle m across in the middle, rising smokeMiddleUp as high and not drifting, and
    // smokeBalls - 1 more round it (smokeSmall .. smokeBig m across), set off smokeStartOff m out
    // from it and up or down by up to smokeStartHigh, drifting up to smokeSpread m apart; all but at
    // once (smokeGap s apart). Then a tail: two little balls (smokeTail1 / smokeTail2 m across)
    // smokeTailAt1 / smokeTailAt2 s after, up the same way, gone in smokeTailLife s. Each goes up
    // smokeUp m over smokeLife s, quickly then slower (1 - e^(-smokeRise u)); deep purple grey, as
    // the floor's shadows (not black: the first level has nothing grey black). Each ball (the
    // knocks' too): smokeFrom of its size on its first frame, smokeOver of it in its grow s, back to
    // it as long again, solid till smokeHold of its life, then shrinking away. (smokeGap, smokeGrow,
    // smokeLife, smokeSpread were set and looked at on the page by the art side; the rest are first
    // values from its second look.)
    smokeBalls: { value: 5, min: 1, max: 12, step: 1 },
    smokeGap: { value: 0.015, min: 0, max: 0.2, step: 0.001 },
    smokeGrow: { value: 0.05, min: 0.01, max: 0.5, step: 0.01 },
    smokeMiddle: { value: 1.0, min: 0.05, max: 2, step: 0.05 },
    smokeMiddleUp: { value: 0.85, min: 0, max: 1.5, step: 0.05 },
    smokeSmall: { value: 0.5, min: 0.05, max: 2, step: 0.05 },
    smokeBig: { value: 0.85, min: 0.05, max: 2, step: 0.05 },
    smokeStartOff: { value: 0.3, min: 0, max: 1, step: 0.05 },
    smokeStartHigh: { value: 0.15, min: 0, max: 1, step: 0.05 },
    smokeUp: { value: 2.6, min: 0, max: 5, step: 0.05 },
    smokeRise: { value: 5, min: 1, max: 10, step: 0.5 },
    smokeLife: { value: 0.9, min: 0.1, max: 3, step: 0.05 },
    smokeSpread: { value: 0.7, min: 0, max: 2, step: 0.05 },
    smokeTail1: { value: 0.45, min: 0, max: 2, step: 0.05 },
    smokeTail2: { value: 0.35, min: 0, max: 2, step: 0.05 },
    smokeTailAt1: { value: 0.15, min: 0, max: 1, step: 0.01 },
    smokeTailAt2: { value: 0.3, min: 0, max: 1, step: 0.01 },
    smokeTailLife: { value: 0.6, min: 0.05, max: 3, step: 0.05 },
    smokeFrom: { value: 0.6, min: 0, max: 1, step: 0.05 },
    smokeOver: { value: 1.15, min: 1, max: 1.5, step: 0.01 },
    smokeHold: { value: 0.2, min: 0, max: 0.9, step: 0.05 },
    smokeLight: { value: '#6b5f8a' },
    smokeMid: { value: '#4a3f6b' },
    smokeDark: { value: '#332a4d' },
    // Its mouth: the can's end the belt comes in by is open (the model's own hole, dark inside),
    // its rim doorAt m before its middle on the belt's middle line (slanting back towards the
    // camera). A sheep goes in through it as big as it is, under the can's top, and is drawn there
    // as on any other stand till it becomes cans (the canner's pop beat). (doorAt as the model has it.)
    doorAt: { value: 4.27, min: 2, max: 6, step: 0.01 },
    // How a bare sheep takes the mouth, in place (first values; radians unless said). Out from
    // under the rollers and shaken, its ears droop (bareEars). From seeFrom m out it sees the open
    // mouth (coming in over seeIn m) and holds it while it waits on the stand before it: head up
    // seeDown, ears seeEars, eyes seeWide bigger, leaning back seeLean; its idle moves gone. Every
    // glanceEvery s there it looks back the camera's way (glanceTurn), there glanceGo s, held
    // glanceHold s, back glanceGo s. As the belt takes it on from that stand it ducks at once, on the
    // quick lift: eyes shut, ears flat (inEars), head down (inDown), upright, pressed inSquash, and
    // goes in so (with no clock: over its last giveOver m). lookSide: the camera's way is the other.
    lookSide: { value: 1, min: -1, max: 1, step: 2 },
    bareEars: { value: -0.42, min: -1, max: 1, step: 0.02 },
    seeFrom: { value: 2.5, min: 0.5, max: 6, step: 0.05 },
    seeIn: { value: 0.3, min: 0.05, max: 2, step: 0.05 },
    seeDown: { value: -0.3, min: -1, max: 1, step: 0.02 },
    seeEars: { value: 0.5, min: -1, max: 1, step: 0.02 },
    seeWide: { value: 0.2, min: 0, max: 1, step: 0.05 },
    seeLean: { value: -0.12, min: -0.5, max: 0.5, step: 0.01 },
    glanceEvery: { value: 1.5, min: 0.3, max: 6, step: 0.05 },
    glanceTurn: { value: 0.6, min: 0, max: 1.5, step: 0.02 },
    glanceGo: { value: 4 / 60, min: 0.01, max: 0.5, step: 0.005 },
    glanceHold: { value: 0.4, min: 0, max: 2, step: 0.05 },
    inEars: { value: -0.4, min: -1, max: 1, step: 0.02 },
    inDown: { value: 0.3, min: -1, max: 1, step: 0.02 },
    inSquash: { value: -0.12, min: -0.4, max: 0, step: 0.01 },
    giveOver: { value: 1, min: 0.1, max: 4, step: 0.05 },
    // A can shows itself as it comes out of the dark of the door: from canShowFrom of its size on
    // the first frame it is seen, springing up on the quick lift, just its size as it gets to where
    // it waits (first value).
    canShowFrom: { value: 0.3, min: 0, max: 1, step: 0.05 },
    // The spout is cut to spoutLong m from where it comes out of the machine (in the model it lay
    // 1.3 m over the goods belt, its blocks of wool going through it): it ends just over the belt's
    // near edge. A can waits spoutTip m in front of the machine's middle: standing in the door with
    // its face out past the frame (2.27), clear of the blocks' way (from 2.59); it hops onto the belt
    // when it is its turn. (Both set and looked at by the art side on the page: spoutLong 0.85 is
    // the model's 1.8 times 0.47.)
    spoutLong: { value: 0.85, min: 0.2, max: 1.8, step: 0.01 },
    // On its turn a can hops down from where it waits onto the goods belt (src/level3/acts/land.ts
    // canHopAt): it draws back hopBack m into the door over hopPre s, crouched hopCrouch; then up
    // and over in hopFly s, hopArc m over a straight line at the top, stretched hopStretch; the
    // belt has it as it comes down (the rules count it on the belt hopPre + hopFly s after it
    // starts). All first values.
    hopPre: { value: 4 / 60, min: 0, max: 0.5, step: 0.005 },
    hopBack: { value: 0.06, min: 0, max: 0.5, step: 0.01 },
    hopCrouch: { value: -0.1, min: -0.4, max: 0, step: 0.01 },
    hopFly: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    hopArc: { value: 0.25, min: 0, max: 1, step: 0.01 },
    hopStretch: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    spoutTip: { value: 2.0, min: 1.8, max: 4, step: 0.01 },
  },
  // --- The second level (src/level2/**, only with ?dev=level2). First values, to be tried.
  level2: {
    // The map (world.width / depth are set to these on this page only) and the flock it starts
    // with (sheep.count; startFull of them in full wool); no more sheep than `most`.
    // 50.5 x 36: the 65 x 46 map drawn in by 0.78 (to the half metre), and where each thing stands
    // with it (src/level2/plans.ts DRAWN_IN), the things their own size. The camera stands 1.5 times
    // as far off as the first level's (levelCam.level2Own), so the field fills about as much of the
    // window as the whole 65 x 46 map did at its own framing, and the sheep look bigger.
    width: { value: 50.5, min: 33, max: 80, step: 0.5 },
    depth: { value: 36, min: 25, max: 80, step: 0.5 },
    start: { value: 12, min: 2, max: 40, step: 1 },
    startFull: { value: 12, min: 0, max: 40, step: 1 },
    most: { value: 100, min: 10, max: 200, step: 1 },
    // The sheep's stroll here (sheep.walkSpeed is set to it on this page only): a quarter faster
    // than on the first level, and so is every walk they are sent on (walkPace and the rest are times it).
    walkSpeed: { value: 0.625, min: 0.05, max: 3, step: 0.005 },
    // The air the sheep keep between them here (sheep.nudgeGap is set to it on this page only):
    // more than on the first level, as this camera looks down at a slant, and two with little air
    // between them read as stuck together.
    nudgeGap: { value: 0.45, min: -0.3, max: 1, step: 0.01 },
    // How fast one is pushed aside here at most, m/s (sheep.pushMost is set to it on this page only):
    // a quarter faster than on the first level, as the sheep walk a quarter faster. Pushed no
    // faster than there, two that walk at each other went through each other.
    pushMost: { value: 1.25, min: 0.1, max: 10, step: 0.05 },
    // A sheep on its way somewhere slows down for another that walks right before it
    // (src/level2/give-way.ts): by giveWay of its pace at the most (0: not at all), from giveWayFrom
    // m of air between the two. Without it two sent across each other's way walked into each other.
    // (At 1 it may stop altogether, and two that come at each other stand and wait for each other.)
    giveWay: { value: 0.8, min: 0, max: 1, step: 0.05 },
    giveWayFrom: { value: 1.2, min: 0.2, max: 4, step: 0.05 },
    // How much of a full coat's reach the sheep keep their middles off the things and the fence
    // here (src/level2/keep-off.ts): 0, as a sheep's middle keeps off any wall (sheep.edgeHard), and
    // its wool goes into them; 1, no wool goes in, and the ways between the things are narrow.
    keepShare: { value: 0.5, min: 0, max: 1, step: 0.05 },
    // The spots the hand may put a sheep on (src/level2/drop-spots.ts): a place at a trough, under
    // a bottle, before a cart's funnel. A sheep that hangs within dropReach m of one it may use
    // goes to it when let go, in a hop dropHop m high and dropHopTime s long.
    dropReach: { value: 1.7, min: 0.3, max: 5, step: 0.05 },
    dropHop: { value: 0.2, min: 0, max: 2, step: 0.05 },
    dropHopTime: { value: 0.26, min: 0.05, max: 1.5, step: 0.01 },
    // While a sheep is in the hand, each spot of a trough or a milk bar it may use is marked with
    // a ring of paper dashes (src/level2/drop-spots-view.ts): dropRadius m, the same for a sheep of
    // any size (smaller where a thing's spots are too near each other for that: dropFit of the way
    // to the next one at the most); dashes dropWidth m wide in dropColor (this level's own blue)
    // with an ink edge (dropRim, dropRimWidth m), dropDashes of them round with dropGap of each
    // step left open, creeping round at dropCrawl m/s, dropDark strong; the disc inside is a mat of
    // pale paper (dropWashColor, dropWash strong: pale, so that it does not go grey on the straw); every dropBeat s the ring swells dropSwell m and falls
    // back. The one it hangs over closes up into a whole band dropOverWide times as wide, is
    // filled in dropFill strong, and is dropGrow times as big. A wool cart that takes it has its
    // whole fan marked (as wide and as long as the rules have it): a mat of the same pale paper
    // dropFanWash strong (dropFanBeat more of that on the beat) with slanting strokes of dropColor dropFanHatch strong every
    // dropFanStroke m, inside an edge of the same dashes, dropFanDash m to a step; with the sheep
    // over it, filled in dropFanFill strong. The pen, the crawl and the beat are the first
    // level's marks' (beckon.*); the rest are first values.
    dropRadius: { value: 0.8, min: 0.2, max: 2, step: 0.01 },
    dropFit: { value: 0.47, min: 0.2, max: 1, step: 0.01 },
    dropWidth: { value: 0.22, min: 0.01, max: 0.5, step: 0.005 },
    dropOverWide: { value: 1.35, min: 1, max: 2, step: 0.01 },
    dropColor: { value: '#4d68b8' },
    dropRim: { value: '#4a3d50' },
    dropRimWidth: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    dropDashes: { value: 7, min: 3, max: 40, step: 1 },
    dropGap: { value: 0.44, min: 0, max: 0.9, step: 0.01 },
    dropCrawl: { value: 0.55, min: -4, max: 4, step: 0.05 },
    dropBeat: { value: 0.9, min: 0.2, max: 4, step: 0.05 },
    dropSwell: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    dropDark: { value: 0.95, min: 0, max: 1, step: 0.01 },
    dropWashColor: { value: '#e4eaff' },
    dropWash: { value: 0.42, min: 0, max: 1, step: 0.01 },
    dropFill: { value: 0.85, min: 0, max: 1, step: 0.01 },
    dropGrow: { value: 1.12, min: 1, max: 2, step: 0.01 },
    dropFanWash: { value: 0.26, min: 0, max: 1, step: 0.01 },
    dropFanBeat: { value: 0.35, min: 0, max: 2, step: 0.05 },
    dropFanHatch: { value: 0.3, min: 0, max: 1, step: 0.01 },
    dropFanStroke: { value: 0.6, min: 0.05, max: 2, step: 0.01 },
    dropFanFill: { value: 0.55, min: 0, max: 1, step: 0.01 },
    dropFanDash: { value: 0.9, min: 0.1, max: 3, step: 0.01 },
    // A trough or a milk bar has one ring round the whole of it, not one round each spot
    // (?variant=l2ring=slots: the rings round each spot): round its body and every spot of it with
    // dropWholePad m about each, dropWholeMargin m more all round, its corners dropWholeRound of
    // the shorter half round (1: half circles at its ends); on the beat it swells dropWholeSwell
    // of its shorter half; the mat inside dropWholeWash strong,
    // dropWholeFill with the sheep over it. Let go anywhere over the thing, the sheep goes to the
    // nearest spot of it that it may use, however far along it (dropAll 1; 0: only to one near
    // where it hangs, as it was). First values, set by nobody yet.
    dropWholePad: { value: 0.55, min: 0, max: 2, step: 0.01 },
    dropWholeMargin: { value: 0.15, min: 0, max: 1, step: 0.01 },
    dropWholeRound: { value: 0.7, min: 0, max: 1, step: 0.01 },
    dropWholeSwell: { value: 0.1, min: 0, max: 0.4, step: 0.01 },
    dropWholeWash: { value: 0.16, min: 0, max: 1, step: 0.01 },
    dropWholeFill: { value: 0.34, min: 0, max: 1, step: 0.01 },
    dropAll: { value: 1, min: 0, max: 1, step: 1 },
    // The one fence, round the whole map fenceIn m in from its sides: the flock, the troughs, the
    // wool carts and the cloning machines are all inside it, and nothing goes out. Its posts
    // and rails penWall thick (to the sheep, a wall) and `top` high.
    fenceIn: { value: 2.5, min: 0.3, max: 6, step: 0.05 },
    penWall: { value: 0.4, min: 0.1, max: 2, step: 0.01 },
    top: { value: 0.8, min: 0.2, max: 2, step: 0.01 },
    // Outside the fence is no place to stand: a sheep let go out there comes down inside. One that
    // is somehow outside all the same hops back in over the fence (level2Models.fenceHigh), its feet
    // strayHop m over the ground at the top, strayHopTime s in the air.
    strayHop: { value: 1.6, min: 0.3, max: 3, step: 0.05 },
    strayHopTime: { value: 0.7, min: 0.2, max: 2, step: 0.05 },
    // Wool from a cart flies to the counter as a ball of size ballSize for six puffs.
    ballSize: { value: 1, min: 0.05, max: 2, step: 0.01 },
    // Sheep sent somewhere a leg at a time (a new lamb out of its machine, one back in over the
    // fence) walk at walkPace times their stroll.
    walkPace: { value: 3, min: 0.3, max: 8, step: 0.05 },
    // The wool carts (src/level2/vacuum.ts): `shearers` is how many there are (0: none, the wool
    // comes off by hand; up to 3). Each stands where the field
    // has a place for it (src/level2/plans.ts), vacuumLong m by vacuumWide m on the sheep's map, a
    // funnel at its front end. A cart calls nobody over: a sheep with a whole layer of wool or
    // more that walks by no further than vacuumReach m before a funnel's lip is caught, drawn up
    // to vacuumPull m nearer (its middle no nearer than vacuumStand m) and bare after vacuumTime
    // s, one sheep to a cart at a time; let go, it hops vacuumHop m high over vacuumHopTime s
    // where it stands. The wool is in the bag vacuumPipe s later and flies off to the counter
    // vacuumHold s after that. Those in full wool do not eat again and wait nowhere; with
    // vacuumStroll 0 each keeps to where it came off the trough, with 1 or 2 they amble about
    // (src/level2/stroll.ts; 1: over the floor round the carts, 2: over all the field): each
    // stays about a spot vacuumStrollRest s (half as long to half as long again), then goes to
    // another at vacuumStrollPace times its stroll. With vacuumStroll 1 the spot is on the
    // floor round the cart whose funnel is nearest to the sheep (vacuumStrollPick 1), or round
    // any one of the carts (vacuumStrollPick 0: with carts far from each other, a sheep then
    // sets off across the whole field).
    shearers: { value: 0, min: 0, max: 3, step: 1 },
    vacuumReach: { value: 4, min: 0.5, max: 12, step: 0.1 },
    vacuumTime: { value: 1.5, min: 0.2, max: 6, step: 0.05 },
    vacuumLong: { value: 4.6, min: 2, max: 10, step: 0.1 },
    vacuumWide: { value: 3.4, min: 1, max: 6, step: 0.1 },
    vacuumPull: { value: 0.8, min: 0, max: 4, step: 0.05 },
    vacuumStand: { value: 1.4, min: 0.5, max: 4, step: 0.05 },
    vacuumHop: { value: 0.35, min: 0, max: 2, step: 0.05 },
    vacuumHopTime: { value: 0.3, min: 0.1, max: 2, step: 0.01 },
    vacuumPipe: { value: 0, min: 0, max: 3, step: 0.05 },
    vacuumHold: { value: 0, min: 0, max: 5, step: 0.05 },
    vacuumStroll: { value: 1, min: 0, max: 2, step: 1 },
    vacuumStrollPick: { value: 1, min: 0, max: 1, step: 1 },
    vacuumStrollRest: { value: 6, min: 0, max: 60, step: 0.5 },
    vacuumStrollPace: { value: 1.5, min: 0.5, max: 4, step: 0.05 },
    // How far a cart reaches with ?variant=l2vac=fan (the default; src/level2/vacuum.ts): every
    // sheep with a whole layer of wool or more inside a fan before the funnel's lip is caught, as
    // many at once as there are (vacuumFanMost: no more than so many to a cart, 0 = no limit),
    // each as one alone is (vacuumTime). The fan is vacuumFanAngle degrees wide (straight ahead in
    // its middle) and vacuumFanReach m long, or with ?variant=l2fanshape=narrow vacuumFanNarrowAngle
    // by vacuumFanNarrowReach. One caught skids round to face the funnel and stands on an arc
    // vacuumFanRing m round the lip, on the way it came from but no further round
    // than vacuumFanSide degrees, vacuumFanGap m from any other there; with the arc full, on one
    // vacuumFanRingStep m further out (three arcs at most); never dragged further than
    // vacuumFanDragMost m nor nearer than vacuumFanClear m to a sheep not at the funnel, there or
    // on its way (a sheep in full wool is longer than the gap kept on the arc): with no such
    // place it is drawn where it was caught. The wind drawn
    // before a funnel (src/level2/vacuum-wind.ts) is light and thin: arcs in pieces drawing in
    // round the lip (vacuumWindColor, vacuumWindWide m wide, vacuumWindOpacity see-through, with a
    // soft shade under them vacuumWindShade of that strong), or with ?variant=l2wind=lines
    // vacuumWindLines strokes of the same paper going straight in. One caught skids nearer over
    // vacuumFanPullShare of its time (before: a quarter), braced and scrabbling, a puff of dust
    // vacuumFanDust wide at its feet as it is caught and tracks on the floor behind it as the super
    // wool cart's sheep leave (trans2.dust is theirs). All initial values,
    // nobody has set them: wide = the half disc a cart caught in before.
    vacuumFanAngle: { value: 180, min: 20, max: 180, step: 5 },
    vacuumFanReach: { value: 4, min: 0.5, max: 12, step: 0.1 },
    vacuumFanNarrowAngle: { value: 120, min: 20, max: 180, step: 5 },
    vacuumFanNarrowReach: { value: 4.5, min: 0.5, max: 12, step: 0.1 },
    vacuumFanMost: { value: 0, min: 0, max: 12, step: 1 },
    vacuumFanGap: { value: 1.5, min: 0, max: 3, step: 0.05 },
    vacuumFanRing: { value: 2.2, min: 1, max: 6, step: 0.05 },
    vacuumFanRingStep: { value: 1.6, min: 0.5, max: 4, step: 0.05 },
    vacuumFanSide: { value: 70, min: 0, max: 90, step: 5 },
    vacuumFanDragMost: { value: 2.5, min: 0, max: 8, step: 0.1 },
    vacuumFanClear: { value: 2.2, min: 0, max: 4, step: 0.05 },
    vacuumWindLines: { value: 9, min: 1, max: 16, step: 1 },
    vacuumWindWide: { value: 0.24, min: 0.01, max: 0.5, step: 0.005 },
    vacuumWindOpacity: { value: 0.9, min: 0, max: 1, step: 0.01 },
    vacuumWindShade: { value: 0.4, min: 0, max: 1, step: 0.01 },
    vacuumWindColor: { value: '#ffffff' },
    vacuumFanPullShare: { value: 0.45, min: 0.05, max: 0.8, step: 0.01 },
    vacuumFanDust: { value: 0.45, min: 0, max: 3, step: 0.05 },
    // The cloning machines: how many (0 = none; 1 to 3 as bought), in a row along the back fence
    // (src/level2/plans.ts); each one's size, and how often each makes a new lamb (cloneTime s;
    // nothing is put in). A new lamb comes out on the field's side and walks a few steps on; at
    // `most` sheep they stop. The machine spits it out (src/level2/clone.ts): thrown from the
    // door in an arc spitHigh m high over spitTime s, it lands spitFar m before the door and
    // sits there dazed for spitDaze s before it walks on.
    clone: { value: 0, min: 0, max: 3, step: 1 },
    cloneHalfW: { value: 2.1, min: 0.3, max: 5, step: 0.05 },
    cloneHalfD: { value: 1.8, min: 0.3, max: 5, step: 0.05 },
    cloneHeight: { value: 4.2, min: 0.5, max: 6, step: 0.05 },
    cloneTime: { value: 20, min: 0.2, max: 60, step: 0.1 },
    spitFar: { value: 3.4, min: 1.3, max: 8, step: 0.05 },
    spitHigh: { value: 0.7, min: 0.2, max: 5, step: 0.05 },
    spitTime: { value: 0.5, min: 0.2, max: 2, step: 0.01 },
    spitDaze: { value: 1.2, min: 0, max: 5, step: 0.05 },
    // The milk bar, where the lambs and the half-grown sheep grow up (src/level2/milk.ts,
    // lambs.ts): one stand with bottles hung teat down, milkSpace m apart (a sheep just grown
    // is a metre across, a bottle nearly that), the outermost milkEnd m from the stand's ends:
    // the stand is no longer than its bottles ask. At level `milk` (0 to 2 as bought) it is not there, has milkPerBar
    // bottles, or twice as many: bought again the same stand grows longer at both ends. It
    // stands by the left fence (src/level2/plans.ts; drunk at from one side, with one patch in
    // front to wait in), turned milkTurn rad about its middle (0: along the fence, drunk at from
    // the right; more: its drinking side comes round to the front).
    // A stand is milkDeep m across on the sheep's map; a teat's tip is milkTeat m out from its
    // middle line, and a sheep stands with its muzzle there: its head is up, so its middle is
    // milkTuck of its muzzle's reach nearer, till it is grown (without the sheep's outline:
    // milkNose m, times its size, off the teat). One sheep at a bottle at a time, the others wait in a patch
    // milkWaitOff m in front, milkWaitDeep m deep, first come first served. A lamb or teen that
    // has wandered milkRest s walks over at milkPace times its stroll and hops the last step
    // (milkHopIn m high over milkHopInTime s); after milkFirst s one sip, then one every
    // milkSipTime s. A full bottle has milkSips sips; a lamb is a teen after lambSips, a teen
    // grown after teenSips (0: no teen, a lamb pops straight up into a grown sheep). Every sip
    // short of its last makes it a step bigger at once, with a small bounce: past its new size by
    // sipOver, stretched by sipStretch, held so sipStop s, with sipWobble of the pop's wobble.
    // Its last sip taken it is pressed down milkHold s and pops a stage bigger, stands milkOut s
    // and hops away (milkHopOut m high over milkHopOutTime s). An empty bottle is full again
    // milkRefill s later (first value, nobody has set it: 120 was too slow, the lambs stood about
    // waiting for milk). Taken away when it was ready, it is pressed down ripeTime s once it is
    // put down, and grows.
    milk: { value: 0, min: 0, max: 3, step: 1 },
    milkPerBar: { value: 2, min: 1, max: 4, step: 1 },
    milkSpace: { value: 1.3, min: 0.8, max: 6, step: 0.05 },
    milkEnd: { value: 1.15, min: 0.3, max: 3, step: 0.05 },
    milkTurn: { value: 1, min: -1.6, max: 1.6, step: 0.05 },
    milkDeep: { value: 1.8, min: 0.4, max: 4, step: 0.05 },
    milkTeat: { value: 1.05, min: 0, max: 3, step: 0.01 },
    milkTuck: { value: 0.25, min: 0, max: 0.8, step: 0.01 },
    milkNose: { value: 1, min: 0.3, max: 3, step: 0.05 },
    milkWaitOff: { value: 1.2, min: 0, max: 6, step: 0.1 },
    milkWaitDeep: { value: 3, min: 0.5, max: 10, step: 0.1 },
    milkRest: { value: 3, min: 0, max: 120, step: 0.5 },
    milkPace: { value: 2.5, min: 0.3, max: 8, step: 0.05 },
    milkHopIn: { value: 0.6, min: 0, max: 3, step: 0.05 },
    milkHopInTime: { value: 0.45, min: 0.1, max: 2, step: 0.01 },
    milkFirst: { value: 0.5, min: 0, max: 3, step: 0.01 },
    milkSipTime: { value: 0.5, min: 0.05, max: 6, step: 0.01 },
    milkSips: { value: 6, min: 1, max: 40, step: 1 },
    lambSips: { value: 3, min: 0, max: 20, step: 1 },
    teenSips: { value: 0, min: 0, max: 20, step: 1 },
    sipOver: { value: 0.1, min: 0, max: 1, step: 0.01 },
    sipStretch: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    sipStop: { value: 0.03, min: 0, max: 0.4, step: 0.01 },
    sipWobble: { value: 0.4, min: 0, max: 4, step: 0.05 },
    // A sheep grown up just now has grownWool layers of wool on it (fleece.perMass: full). At 0 it
    // is as bare as the lamb it was, and goes to eat at once; in full wool it goes to be shorn before
    // it is hungry.
    grownWool: { value: 0, min: 0, max: 12, step: 1 },
    milkHold: { value: 0.5, min: 0, max: 3, step: 0.05 },
    milkOut: { value: 1.2, min: 0, max: 5, step: 0.05 },
    milkHopOut: { value: 0.9, min: 0, max: 3, step: 0.05 },
    milkHopOutTime: { value: 0.6, min: 0.1, max: 2, step: 0.01 },
    milkRefill: { value: 45, min: 0, max: 120, step: 0.5 },
    ripeTime: { value: 0.5, min: 0, max: 3, step: 0.05 },
    // Wool given at the start: none (what there is was brought from the first level, and the first of
    // it is shaken off the sheep by hand).
    startWool: { value: 0, min: 0, max: 5000, step: 1 },
    // The cloud over the map: a light mid grey (cloud.light, mid, dark on this page; they follow
    // these as they are changed), lighter and less violet than the cloud is at 75 on the slider
    // (src/render/mood-directions.ts, red), so it reads as a cloud and not a stone. It hangs
    // cloudBack m further back and cloudLeft m further left than on the first level,
    // grown as over a bigger ground by cloudOver (0 .. 1 of cloud.overScale and overLift): in the
    // picture's top left corner, left of the trees behind the fence, clear of them, of the barn and
    // of the counters; and it stands still there (cloud.speed 0 on this page: drifting it would
    // cross the trees). Its shadows on the floor are cloudShadow strong (sun.cloudStrength).
    cloudLight: { value: '#dcd9d8' },
    cloudMid: { value: '#c2bebe' },
    cloudDark: { value: '#a29ea1' },
    // How far the cloud's colours go from the first level's (cloud.light, mid, dark as first given)
    // toward the three above: 0 = the first level's cloud, 1 = these greys. Initial value: a little
    // less white than the first level's, not grey to look at by itself.
    cloudGrey: { value: 0.4, min: 0, max: 1, step: 0.01 },
    // The paper round the map (paper.color on this page, and it follows this): the first level's.
    paper: { value: '#efe9db' },
    cloudBack: { value: 3.5, min: 0, max: 30, step: 0.5 },
    cloudLeft: { value: 33, min: -40, max: 40, step: 0.5 },
    cloudOver: { value: 0.27, min: 0, max: 1, step: 0.01 },
    cloudShadow: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // The way shadows fall on this page (sun.azimuth here, and it follows this; 0 = to the right
    // on screen, 90 = towards the camera): the first level's own sun, to the right and towards the
    // camera, so that the shadows of the trees and the barn behind the back fence lie on the
    // ground before them, joined to their feet. (With the sun in front of the map, -20, they fell
    // away behind the things: off the band of ground there, cut straight along its far edge.)
    sunAzimuth: { value: 62, min: -180, max: 180, step: 1 },
    // Straw blown out over the bare soil past the boards, on every side (straw.blown*): none, so
    // that outside the fence is soil only, not soil and straw mixed (asked for by the player).
    blown: { value: 0, min: 0, max: 1, step: 0.01 },
    // The cloning machines drawn propScale times their size, and with them the sizes the rules
    // use (clone*, but not their places);
    // the sheep stay as they are.
    propScale: { value: 1.5, min: 0.5, max: 3, step: 0.05 },
    // The sheep counter: so many pixels further down than the wool counter.
    counterDown: { value: 74, min: 0, max: 400, step: 1 },
    // The stand-in blocks until the models come, in the second level's grey: the walls and the
    // machines, the gates' bars and posts (a warmer grey, to be found), the lamps.
    blockLight: { value: '#e9e6e2' },
    blockMid: { value: '#b9b4b4' },
    blockDark: { value: '#7d7684' },
    gateLight: { value: '#d8d2cb' },
    gateMid: { value: '#a59d99' },
    gateDark: { value: '#6c6470' },
    lampLight: { value: '#fff4c4' },
    lampMid: { value: '#ffd77a' },
    lampDark: { value: '#d9a25a' },
    // The fence's plain look (src/level2/pen-view.ts): a soft light grey, a touch warm, few
    // faces. Tops in penLight, sides in penMid, the shade in penDark.
    penLight: { value: '#d6d3ce' },
    penMid: { value: '#b9b6b1' },
    penDark: { value: '#94908b' },
    // The fence: square posts fencePost m across with a pyramid cap fenceCap m high
    // on top of `top`, at most fenceSpace m apart; two rails fenceRail m high and fenceRailDeep m
    // thick, their middles at fenceRailLow and fenceRailHigh of `top`.
    fencePost: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    fenceCap: { value: 0.24, min: 0, max: 1, step: 0.01 },
    fenceSpace: { value: 2.2, min: 0.5, max: 6, step: 0.05 },
    fenceRail: { value: 0.14, min: 0.02, max: 0.5, step: 0.01 },
    fenceRailDeep: { value: 0.12, min: 0.02, max: 0.5, step: 0.01 },
    fenceRailLow: { value: 0.38, min: 0, max: 1, step: 0.01 },
    fenceRailHigh: { value: 0.76, min: 0, max: 1, step: 0.01 },
    // The troughs (src/level2/trough.ts): there is nothing to eat on the floor, a sheep grows wool
    // only at one, and only a grown sheep eats there (the lambs and teens go to the milk bars).
    // `troughs` of them (1, 2 or 4 as bought: one, two or three troughs), in a row across the
    // field (src/level2/plans.ts). A trough is eaten from both its long sides: a row of places at
    // each. A row holds troughMeals meals (a trough, two rows, twice that), shared out
    // evenly among its places: each place has its own meal in the cell before it. A sheep sent to a
    // place takes one of its meals; a place with none left takes nobody, and once its last sheep is
    // gone it is full again troughRefill s later, by itself, whatever the rest of the row is at.
    // There is one feed, never bought better.
    troughs: { value: 1, min: 1, max: 4, step: 1 },
    troughMeals: { value: 3, min: 1, max: 100, step: 1 },
    // A grown sheep is hungry mealEvery s after its last meal, in full wool or not (one just grown
    // at once; those the level starts with first mealFirst s in, each up to mealEvery s later
    // still); a meal is mealTime s at a place, in which its wool grows by mealPuffs layers, up to
    // full: one meal fills a bare sheep. Then, in full wool, it strolls by the wool carts; if not,
    // it wanders till it is hungry.
    mealEvery: { value: 45, min: 1, max: 300, step: 1 },
    mealTime: { value: 24, min: 0.5, max: 60, step: 0.5 },
    mealPuffs: { value: 6, min: 0, max: 10, step: 1 },
    mealFirst: { value: 60, min: 0, max: 300, step: 1 },
    troughRefill: { value: 5, min: 0, max: 120, step: 0.5 },
    // The rules take a trough as wide as it is drawn (level2Models.troughWide), and a sheep eats
    // with its full coat just clear of it, its head over its cell (src/level2/keep-off.ts). A
    // row's sheep wait in a line behind
    // those that eat (src/level2/plans.ts), up to queueDeep of them each queueSpace m apart;
    // hungry sheep with no room in a line wait behind where the lines stand, queueSpace m further
    // out and as far apart, till there is (src/level2/trough.ts waitSpots). They walk to their
    // places at troughPace times their stroll. (A sheep is about 2 x 1.6 m.)
    queueSpace: { value: 2.3, min: 0.8, max: 5, step: 0.05 },
    queueDeep: { value: 2, min: 0, max: 10, step: 1 },
    troughPace: { value: 3, min: 0.3, max: 8, step: 0.05 },
    // Near its place a sheep hops in, troughHopIn m high over troughHopInTime s; full, it hops a
    // step back out, troughHopOut m high over troughHopOutTime s.
    troughHopIn: { value: 0.45, min: 0, max: 3, step: 0.05 },
    troughHopInTime: { value: 0.4, min: 0.1, max: 2, step: 0.01 },
    troughHopOut: { value: 0.45, min: 0, max: 4, step: 0.05 },
    troughHopOutTime: { value: 0.4, min: 0.1, max: 3, step: 0.01 },
    // The grain in the troughs: a gold a step deeper than the straw on the floor.
    feedColor: { value: '#e39a1e' },
    // Turning round where it stands (in a line, at the belt, before a hop in): at most turnRate rad/s
    // (1.5 = the most a walking sheep turns, sheep.turnRate), getting up to it and slowing down at
    // turnAccel rad/s^2, never put round in one frame. Before it hops to a trough or to a bottle of milk
    // block it turns all the way on the ground; a hop out turns it hopTurn rad at most, and it does
    // not turn round where it lands: it turns as it walks off.
    turnRate: { value: 1.5, min: 0.2, max: 6, step: 0.05 },
    turnAccel: { value: 3, min: 0.2, max: 20, step: 0.1 },
    hopTurn: { value: 0.6, min: 0, max: 3.15, step: 0.05 },
    // Before it hops to a trough or to a bottle of milk it stands still and ducks for hopCrouch s
    // (0, as it is: it does not; ?variant=hopin=crouch), pressed down by hopCrouchDeep of its
    // height at the end.
    hopCrouch: { value: 0, min: 0, max: 0.6, step: 0.01 },
    hopCrouchDeep: { value: 0.2, min: 0, max: 0.5, step: 0.01 },
  },
  // --- How the second level's cloning machine looks (src/level2/clone-view.ts): a slim lab
  // instrument in light grey, an octagonal base, a glass chamber open at the top, a scanning ring,
  // three lamps (the middle one lit: ready; all three pulsing: working) and a doorway with a flap
  // at each side. There are as many of them as bought (level2.clone), all alike. Where it stands, its width,
  // depth and height are level2.clone*. Colours and sizes set by eye against the concept picture.
  level2Clone: {
    // Its grey: the sunny tops, the sides, the shade.
    top: { value: '#d6d3ce' },
    side: { value: '#b9b6b1' },
    shade: { value: '#8e8b86' },
    // The fine seams between panels, and the dark inside of the two doorways.
    seam: { value: '#8a8782' },
    door: { value: '#5d5b58' },
    // The flaps over the doorways: a paler grey.
    flapTop: { value: '#ecebe8' },
    flap: { value: '#dedcd8' },
    // The glass: colourless, nearly clear; its corner edges and tick marks a little whiter.
    glass: { value: '#eef2f3' },
    glassOpacity: { value: 0.14, min: 0, max: 1, step: 0.01 },
    glassEdge: { value: '#f7f8f8' },
    glassEdgeOpacity: { value: 0.55, min: 0, max: 1, step: 0.01 },
    tick: { value: '#ffffff' },
    tickOpacity: { value: 0.75, min: 0, max: 1, step: 0.01 },
    // The screen on the front of the base and the sheep drawn on it.
    screen: { value: '#3a3c3f' },
    screenSheep: { value: '#f4f4f2' },
    // The lamps: lit (warm gold), dark, and the soft glow round a lit one.
    lampOn: { value: '#ffd56e' },
    lampOff: { value: '#a7a49f' },
    lampGlow: { value: '#ffd98a' },
    lampGlowOpacity: { value: 0.35, min: 0, max: 1, step: 0.01 },
    // The base: half its width across the flats, its height, the foot under the first seam, the
    // lip on top over the second, how wide a seam is and how far in it goes. Metres.
    baseWide: { value: 1.25, min: 0.2, max: 3, step: 0.01 },
    baseHigh: { value: 1.06, min: 0.1, max: 3, step: 0.01 },
    footHigh: { value: 0.16, min: 0, max: 1, step: 0.01 },
    lipHigh: { value: 0.13, min: 0, max: 1, step: 0.01 },
    seamGap: { value: 0.04, min: 0.005, max: 0.2, step: 0.005 },
    seamIn: { value: 0.03, min: 0.005, max: 0.2, step: 0.005 },
    // The glass: half its width across the flats, its wall, the posts at its corners.
    glassWide: { value: 1.06, min: 0.2, max: 3, step: 0.01 },
    glassWall: { value: 0.024, min: 0.005, max: 0.1, step: 0.005 },
    glassPost: { value: 0.05, min: 0.005, max: 0.2, step: 0.005 },
    // The rim on the glass: its height, and how far it stands out past the glass and in from it.
    rimHigh: { value: 0.32, min: 0.02, max: 1, step: 0.01 },
    rimOut: { value: 0.09, min: 0, max: 0.5, step: 0.01 },
    rimIn: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    // Tick marks on the glass: how many in a column, a long one every tickEvery, their lengths and thickness.
    ticks: { value: 13, min: 2, max: 40, step: 1 },
    tickEvery: { value: 4, min: 1, max: 10, step: 1 },
    tickLong: { value: 0.18, min: 0.01, max: 0.5, step: 0.01 },
    tickShort: { value: 0.09, min: 0.01, max: 0.5, step: 0.005 },
    tickThick: { value: 0.019, min: 0.002, max: 0.05, step: 0.001 },
    // Where a column sits across its face (0 = the middle, 0.5 = the corner).
    tickAcross: { value: 0.32, min: -0.5, max: 0.5, step: 0.01 },
    // The scanning ring round the glass: how far out from it, its thickness and height.
    ringGap: { value: 0.055, min: 0, max: 0.5, step: 0.005 },
    ringThick: { value: 0.055, min: 0.005, max: 0.3, step: 0.005 },
    ringHigh: { value: 0.055, min: 0.005, max: 0.3, step: 0.005 },
    // Where it rests when the machine is idle (0 = the bottom of the glass, 1 = its top).
    ringRest: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // Its sweep while a sheep is inside: up and down this many times a second, and how fast it
    // settles back to rest after (1/s).
    ringSweep: { value: 0.35, min: 0, max: 5, step: 0.05 },
    ringSettle: { value: 3, min: 0.1, max: 20, step: 0.1 },
    // The screen: its width, height and the height of its middle above the ground.
    screenWide: { value: 0.74, min: 0.05, max: 2, step: 0.01 },
    screenHigh: { value: 0.43, min: 0.05, max: 2, step: 0.01 },
    screenY: { value: 0.61, min: 0, max: 3, step: 0.01 },
    // The lamps on the rim's front: their size, the space between their middles, the glow's size
    // (times the lamp), and while working a pulse this much bigger this many times a second.
    lampSize: { value: 0.16, min: 0.02, max: 0.5, step: 0.01 },
    lampGap: { value: 0.32, min: 0.05, max: 1, step: 0.01 },
    lampGlowSize: { value: 2.2, min: 1, max: 6, step: 0.1 },
    lampPulse: { value: 0.3, min: 0, max: 2, step: 0.05 },
    lampPulseRate: { value: 1.6, min: 0, max: 10, step: 0.1 },
    // The blocks at the sides: their height and depth (they reach out to level2.cloneHalfW); the
    // doorway in each, the flap's swing when the sheep come out (radians) and how long it stays open (s).
    sideHigh: { value: 1.57, min: 0.2, max: 3, step: 0.01 },
    sideDeep: { value: 1.31, min: 0.2, max: 3, step: 0.01 },
    doorWide: { value: 0.8, min: 0.1, max: 2, step: 0.01 },
    doorHigh: { value: 1.06, min: 0.1, max: 2, step: 0.01 },
    flapOpen: { value: 1.05, min: 0, max: 1.6, step: 0.05 },
    flapTime: { value: 1.3, min: 0.2, max: 5, step: 0.05 },
    // The small pop as the two come out: how long, and how much it swells.
    popTime: { value: 0.45, min: 0.1, max: 2, step: 0.05 },
    popSwell: { value: 0.035, min: 0, max: 0.3, step: 0.005 },
  },
  // --- The second level's things as models (src/level2/props-models.ts, public/props/level2/*.glb;
  // what is shown: src/level2/props-view.ts). Sizes in metres, set by eye against a grown sheep
  // (about 2.4 long, 2 wide, 1.45 high).
  level2Models: {
    // The three toon tones every model's colour is seen through (sunny, middle, shade: neutral
    // greys, a touch warm), how much grey is taken in first, and a brightness.
    // Shaded as the first level's clay things (stations.clay*): normals rounded this much towards
    // the whole shape's, and darker by `under` low down (from underFrom to underTo: -1 its foot,
    // 1 its top).
    light: { value: '#ffffff' },
    mid: { value: '#dedbd6' },
    dark: { value: '#b3afa9' },
    // What each thing is painted: one colour a thing (a cloning machine's body cloneBody, its trim
    // the fence's). The models' own colour pictures only say which part is which (their grey:
    // the first colour; their cream: the second). A top in the sun is drawn in the colour as it is
    // set here (times `light`); a side or a part in the shade about 0.84 of it or darker. For now
    // the greys and creams the models' pictures have.
    fence: { value: '#c6c0b9' },
    // (a cloning machine's body; its foot, bands and caps are the fence's grey)
    cloneBody: { value: '#ece8e1' },
    // A milk bar (src/level2/milk-view.ts; where it stands and how its bottles are spaced:
    // level2.milk*): its stand's two boards milkHigh m high and milkBoard m thick, in a cream
    // (standShell), on feet in the fence's grey, the thin lines in `accent`. The milk is a cream
    // (`milk`: the stand's cream with a little of the gold in it; in the shade a little more gold,
    // never greyer). A bottle
    // is milkBottleWide m across and its glass milkBottleLong m long, hung with its teat's tip
    // milkTeatHigh m up, leaning back milkTilt rad from upright; the glass is the cloning
    // machine's (`glass`), milkGlass of it seen, its bright streak (glassShine) milkShineAt rad
    // round the bottle from its upper side.
    milkHigh: { value: 2.9, min: 1, max: 6, step: 0.05 },
    milkBoard: { value: 0.36, min: 0.1, max: 1, step: 0.01 },
    milkBottleWide: { value: 0.95, min: 0.3, max: 2, step: 0.01 },
    milkBottleLong: { value: 1.7, min: 0.5, max: 4, step: 0.05 },
    milkTeatHigh: { value: 0.95, min: 0.2, max: 3, step: 0.01 },
    milkTilt: { value: 0.72, min: 0, max: 1.5, step: 0.01 },
    milkGlass: { value: 0.16, min: 0, max: 1, step: 0.01 },
    milkShineAt: { value: 0.5, min: -3.2, max: 3.2, step: 0.05 },
    standShell: { value: '#fbf5e8' },
    standInner: { value: '#ece2cc' },
    milk: { value: '#fbf2dd' },
    desat: { value: 0, min: 0, max: 1, step: 0.01 },
    bright: { value: 1, min: 0.3, max: 2, step: 0.01 },
    round: { value: 0.3, min: 0, max: 1, step: 0.01 },
    under: { value: 0.25, min: 0, max: 1, step: 0.01 },
    underFrom: { value: -1, min: -1.5, max: 1.5, step: 0.01 },
    underTo: { value: -0.2, min: -1.5, max: 1.5, step: 0.01 },
    // The fence (round the field: level2.fenceIn): a post fenceThick across and fenceHigh high,
    // the next one about fenceSpan on (a run is cut into equal spans as near to that as fit).
    fenceHigh: { value: 1.1, min: 0.3, max: 3, step: 0.01 },
    fenceSpan: { value: 2.4, min: 0.8, max: 6, step: 0.05 },
    fenceThick: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    // A trough (src/level2/trough-view.ts): a block troughWide across and troughHigh high, its
    // length the rows' (from the rules: src/level2/plans.ts), two rows of cells in it. Its frame
    // is painted cloneBody, its base and feet as the fence (`fence`).
    troughWide: { value: 4.1, min: 1.5, max: 6, step: 0.05 },
    troughHigh: { value: 0.8, min: 0.1, max: 2, step: 0.01 },
    // A cloning machine (src/level2/capsule-shapes.ts): its body is a model, cloneWide m long
    // along the row of machines (and as deep and high as that makes it), with a glass capsule
    // lying in its cradle. The glass: its colour and how solid (0 = clear, 1 = solid), and the
    // streaks of light along its top. The capsule is full of a thick, pale blue liquid (`liquid`:
    // liquidOpacity solid behind what is in it and liquidFront before it, so a lamb in it stays
    // white), up to liquidFull of the glass's width; its flat top is `liquidTop`,
    // liquidTopOpacity solid; the capsule's flat floor is `capsuleFloor`. A few bubbles go up in it slowly, fizzSize m across, each in about fizzTime s (colour `bubble`;
    // bubbleOpacity solid in their middle and bubbleRim at their rim, which begins nearer the
    // edge the bigger bubbleRimSharp). In a machine that works the next sheep is seen in the
    // liquid (src/level2/embryo.ts): after a few points of light (sparkSize m across) have run
    // in from the sample tube, a lamb's outline, in the stuff of the bubbles, lambLong m from
    // tail to nose (as long as a new sheep); from lambFillFrom of the round it fills from below,
    // and by lambBy of the round it is a whole lamb. It floats lambFloat m above the capsule's
    // floor, bobbing by lambBob m, and breathes (lambBreath taller and back).
    cloneWide: { value: 4.4, min: 1, max: 8, step: 0.05 },
    glass: { value: '#f4f8f9' },
    glassOpacity: { value: 0.1, min: 0, max: 1, step: 0.01 },
    glassShineColor: { value: '#ffffff' },
    glassShine: { value: 0.55, min: 0, max: 1, step: 0.01 },
    liquid: { value: '#5cc3ff' },
    liquidOpacity: { value: 0.92, min: 0, max: 1, step: 0.01 },
    liquidFront: { value: 0.34, min: 0, max: 1, step: 0.01 },
    capsuleFloor: { value: '#a9dcfa' },
    liquidFull: { value: 0.8, min: 0.1, max: 1, step: 0.01 },
    liquidTop: { value: '#d6f0ff' },
    liquidTopOpacity: { value: 0.8, min: 0, max: 1, step: 0.01 },
    fizzSize: { value: 0.24, min: 0.02, max: 0.6, step: 0.01 },
    fizzTime: { value: 8, min: 1, max: 30, step: 0.5 },
    sparkSize: { value: 0.2, min: 0.02, max: 0.6, step: 0.01 },
    lambLong: { value: 1.1, min: 0.3, max: 4, step: 0.05 },
    lambFillFrom: { value: 0.2, min: 0, max: 0.9, step: 0.01 },
    lambBy: { value: 0.8, min: 0.1, max: 1, step: 0.01 },
    lambFloat: { value: 0.52, min: 0.2, max: 3, step: 0.01 },
    lambBob: { value: 0.07, min: 0, max: 0.5, step: 0.005 },
    lambBreath: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    bubble: { value: '#ffffff' },
    bubbleOpacity: { value: 0.42, min: 0, max: 1, step: 0.01 },
    bubbleRim: { value: 0.95, min: 0, max: 1, step: 0.01 },
    bubbleRimSharp: { value: 1.2, min: 0.2, max: 8, step: 0.05 },
    // A machine at work (src/level2/busy.ts): three small round lights on top of the panel
    // behind its capsule, lightSize m across, in the colour
    // `silver` while dark (the bands on a shearing arch's posts have it too) and `accent` when lit
    // (unlit paint, the same in the shade; the one colour the level's machines are picked out in:
    // change it here); the rungs of the double helix on its base are in the same two. The lights
    // come on one by one, one for each third of the time the next sheep grows; as it comes out
    // the three flash together and go dark. cloneWind s before a new sheep comes out the liquid
    // runs out of the capsule and the lamb comes down on the round board in its floor (the lift:
    // liftWide m across, or as wide as the floor), turns to the door and shakes itself; then the
    // lift takes it down into the base and the machine sinks by cloneSink (and is as much
    // wider). As the sheep comes out the machine spits it: it springs popSwell taller, is thrown
    // back from its door, and settles over popTime s; the door in the front of its base jumps open: an arch doorSize m wide and
    // high, its board sliding straight up; the doorway behind it is `doorDark`, and so is the
    // lift's pit. The door falls shut once the sheep has walked out, and the capsule fills
    // again. A machine that stands still does not move.
    silver: { value: '#d3dae0' },
    accent: { value: '#ffd98a' },
    lightSize: { value: 0.34, min: 0.1, max: 1, step: 0.01 },
    doorSize: { value: 1, min: 0.5, max: 2, step: 0.01 },
    doorDark: { value: '#9a8b7e' },
    liftWide: { value: 1.5, min: 0.5, max: 3, step: 0.01 },
    cloneWind: { value: 2.4, min: 0, max: 5, step: 0.05 },
    cloneSink: { value: 0.07, min: 0, max: 0.3, step: 0.005 },
    popTime: { value: 0.75, min: 0.1, max: 2, step: 0.05 },
    popSwell: { value: 0.14, min: 0, max: 0.3, step: 0.005 },
  },
  // --- The second level's shop (src/level2/shop.ts, only with ?dev=level2): the same cards as the
  // first level's (they are drawn with tune market's sizes), its own table src/level2/order.ts.
  // Prices in puffs of wool: a sheep in full wool gives 6 (fleece.perMass). Set by playing the
  // level through in plain Node with the game's own rules (tests/level2-play.ts): a player who
  // shakes the first sheep by hand and buys as cards light up has the belt (the last card, as the
  // first level's cloth) at about five minutes, half a minute or less after the last thing before
  // it, and never more than 45 s with no card lit. At each step a cloning machine costs more than a
  // wool cart, that more than a trough, that more than a milk bar; no price is a prime. The
  // second step is cheap: till the first lambs are grown the wool comes slowly (a sheep's 6 puffs
  // every 10 s or so), so a price there counts in sixes.
  market2: {
    // The first wool cart (there is none at the start: the wool is shaken off by hand, about
    // 20 s of it with no wool brought from the first level), then the cloning machine.
    clone1: { value: 8, min: 1, max: 5000, step: 1 },
    shear1: { value: 6, min: 1, max: 5000, step: 1 },
    // The first milk bar the lambs grow up at: without one no lamb grows up.
    milk1: { value: 4, min: 1, max: 5000, step: 1 },
    shear2: { value: 26, min: 1, max: 5000, step: 1 },
    // (the second trough and milk bar cheap enough that no wait for them runs past 45 s)
    trough2: { value: 20, min: 1, max: 5000, step: 1 },
    clone2: { value: 34, min: 1, max: 5000, step: 1 },
    milk2: { value: 16, min: 1, max: 5000, step: 1 },
    // (the third cart comes up first of these, some a minute and a half before the end)
    shear3: { value: 44, min: 1, max: 5000, step: 1 },
    trough3: { value: 39, min: 1, max: 5000, step: 1 },
    // The last, alone once everything else is bought (as the first level's cloth): the level ends
    // when there is the wool for it. (Cheaper than the third step: the flock is still small at
    // four and a half minutes.)
    belt: { value: 36, min: 1, max: 5000, step: 1 },
    // A card shows (a grey outline, with a bar that fills) once there is this share of its price.
    // 0: the next card is always on the screen, however little wool there is.
    // With ?variant=l2more=on (the default, src/level2/more.ts: a third cloning machine and the milk
    // bar grown once more) the cards from the second on cost these instead (src/level2/shop.ts
    // REPRICED; the third machine's and the bar's third level, only sold then, clone3 and milk3);
    // off, the ones above, as the level was. Initial values from the balance run (tools/balance.mjs,
    // tests/balance.ts level2Report): coming from the first level, with its first cart, machine and
    // milk bar there, a normal player has the "?" in about 431 s (3 seeds: 430 to 449 s), about a
    // minute between two purchases; straight in (?dev=level2) 445 s (441 to 476 s). The wool coming
    // in hardly grows with the flock (36 to 72 a minute): each price a little more than the one
    // before; the milk bar's third level after the third trough (before it, the lambs it makes
    // crowd the troughs and the wool drops to 30 a minute).
    trough2More: { value: 21, min: 1, max: 5000, step: 1 },
    clone2More: { value: 32, min: 1, max: 5000, step: 1 },
    shear2More: { value: 36, min: 1, max: 5000, step: 1 },
    milk2More: { value: 41, min: 1, max: 5000, step: 1 },
    shear3More: { value: 48, min: 1, max: 5000, step: 1 },
    clone3: { value: 51, min: 1, max: 5000, step: 1 },
    trough3More: { value: 49, min: 1, max: 5000, step: 1 },
    milk3: { value: 51, min: 1, max: 5000, step: 1 },
    beltMore: { value: 54, min: 1, max: 5000, step: 1 },
    reveal: { value: 0, min: 0, max: 1, step: 0.01 },
  },
  // --- What stands outside the second level's fence (src/level2/backdrop-layout.ts, backdrop.ts):
  // only looked at, nothing of it on the sheep's map. `blocks`: a plain block for each thing, its
  // real size (to try sizes and places). The things stand in a row behind the back fence, the
  // nearest with `back` m of air between its front and the fence; all of them `scale` times
  // their size. The ground goes on under them in one flat band of bare soil behind the fence,
  // `ground` m longer than the fence at either hand, its straight ragged far edge half of that
  // behind the farthest of them (0: none, they stand on the paper).
  // The things are drawn in their models' own colours, their sides away from the sun through
  // shadeMid and shadeDark (the field's models have greys there, level2Models.mid / dark: seen
  // from the field the sun is behind these, so most of what shows of them is such a side, and
  // through a grey their cream and red went dull).
  level2Backdrop: {
    blocks: { value: false },
    back: { value: 0.6, min: 0, max: 10, step: 0.1 },
    ground: { value: 2.4, min: 0, max: 6, step: 0.1 },
    scale: { value: 1, min: 0.3, max: 2, step: 0.01 },
    shadeMid: { value: '#efe8dc' },
    shadeDark: { value: '#d6ccbd' },
    // The barn's roof and front are turned to the camera, away from the sun: drawn this far up
    // the toon's ramp (towards the sunny colour; 0 = as the light falls), so that they keep the
    // light its own picture is painted in. A first value.
    frontLift: { value: 0.6, min: 0, max: 1, step: 0.01 },
    // Each tree's trunk throws a soft streak on the ground from its foot, as the first level's trees
    // do (sun.trunkHeight / sun.trunkWidth, times the tree's size), so it is joined to its crown's
    // shadow a few metres off: an unseen post that only throws a shadow. Off: none (as before,
    // ?variant=l2shade=old).
    trunkShadows: { value: true },
    // The trees are the first level's (tree.*: shape, shading, trunk) in three autumn crowns:
    // each its sunny colour, its main colour and its shade.
    orangeLight: { value: '#f4a75d' },
    orangeMid: { value: '#d06b28' },
    orangeDark: { value: '#94421a' },
    goldLight: { value: '#f2ce7b' },
    goldMid: { value: '#deaa40' },
    goldDark: { value: '#a67722' },
    redLight: { value: '#de6a52' },
    redMid: { value: '#b5392a' },
    redDark: { value: '#6a201d' },
  },
  // --- The belt at the end of the second level (src/level2/belt.ts, belt-view.ts): bought, it runs
  // in from the right edge of the paper along the field's empty front-right corner, and every
  // sheep hops on at its head and is carried off to the right. First values, to be tried.
  level2Belt: {
    // Where its head and its line are: src/level2/plans.ts. It reaches beltOut m past the right
    // fence (off the paper), and a sheep carried beltGone m past that fence is out of the picture
    // (no longer drawn). Its top `top` m high (where the sheep sit), `wide` m across, its head
    // roller `roller` m round.
    beltOut: { value: 22, min: 2, max: 60, step: 0.5 },
    beltGone: { value: 14, min: 1, max: 60, step: 0.5 },
    top: { value: 0.75, min: 0.2, max: 2, step: 0.01 },
    wide: { value: 2.4, min: 0.5, max: 4, step: 0.05 },
    roller: { value: 0.6, min: 0.1, max: 1.5, step: 0.01 },
    slatGap: { value: 0.8, min: 0.2, max: 3, step: 0.05 },
    // It runs in over `lay` s; its head lands with a click and everybody stops and turns to look
    // for `settle` s (a big stop). Then a sheep goes every `every` s, but only once the one
    // before has gone `room` m on (a sheep in full wool is about 1.5 m wide: at 4.8 m/s one every
    // 0.33 s). It hops on from `step` m before its head (the roller reaches 0.6 m out: a step
    // from it), hopHeight m high over hopTime s; one within `reach` m of there runs up to it in
    // small hops, none longer than runLong m, runHeight m high over runTime s each. It is
    // carried off at `speed` m/s; the others walk over at `pace` times their stroll.
    lay: { value: 1.5, min: 0.2, max: 5, step: 0.05 },
    settle: { value: 0.15, min: 0, max: 1, step: 0.01 },
    every: { value: 0.25, min: 0.05, max: 2, step: 0.01 },
    room: { value: 1.6, min: 0.5, max: 4, step: 0.05 },
    step: { value: 1.8, min: 0.5, max: 4, step: 0.05 },
    reach: { value: 3, min: 0.5, max: 8, step: 0.1 },
    runLong: { value: 1.3, min: 0.3, max: 4, step: 0.05 },
    runHeight: { value: 0.2, min: 0, max: 1.5, step: 0.01 },
    runTime: { value: 0.22, min: 0.05, max: 1, step: 0.01 },
    hopHeight: { value: 0.7, min: 0, max: 3, step: 0.05 },
    hopTime: { value: 0.4, min: 0.1, max: 2, step: 0.01 },
    speed: { value: 4.8, min: 0.5, max: 15, step: 0.1 },
    pace: { value: 5.5, min: 0.3, max: 8, step: 0.05 },
    // The camera draws back camBack further (a share of its distance: about 1.95 times the first
    // level's to about 2.35) over camTime s from the first hop; when it is back the level is out.
    // (From 1.5 times since levelCam.level2Own: back 0.5 further, to 2.25, where the third level
    // stands: 1, 1.5, 2.25.)
    camBack: { value: 0.5, min: 0, max: 1, step: 0.005 },
    camTime: { value: 8, min: 0.5, max: 30, step: 0.1 },
    // Its colours, light / mid / dark: a warm light grey frame, a cream top and roller, honey-gold slats.
    frameLight: { value: '#e4ded5' },
    frameMid: { value: '#c3bbb0' },
    frameDark: { value: '#8f877c' },
    topLight: { value: '#fbf5e8' },
    topMid: { value: '#ece2cc' },
    topDark: { value: '#bfb39b' },
    slatLight: { value: '#ffd77e' },
    slatMid: { value: '#f3b23e' },
    slatDark: { value: '#c4841c' },
    rollLight: { value: '#fffaf0' },
    rollMid: { value: '#efe6d4' },
    rollDark: { value: '#b9ad97' },
  },
  // --- What the spray's and the needle's own upgrade change the colour of on the third level
  // (src/level3/tint.ts), so that what comes out of an upgraded machine is told from the plain at a
  // glance: the spray's tonic (in its bottles) and its puffs a pale gold, and the band round the
  // block pressed from the wool it gave gold (blue on a plain block; the wool itself stays white);
  // the can from the needle's bigger sheep gold (its red painted canRim, the rest of it
  // multiplied by canBody); the needle's potion (in its jars and its syringe) a pale violet, so that
  // the spray's and the needle's are not one colour. All pale: they are not to catch the eye more
  // than the sheep. The spray's gold and the cans' gold are chosen; how pale, the band's gold and
  // the potion's violet are first values, nobody has settled them. old (?variant=l3tint=old): all
  // of it as it was before, an upgraded machine's liquid as the plain one, a big block and a big can
  // a little yellower (oldWool, oldCan, oldBy of the way).
  level3tint: {
    old: { value: false },
    tonicLight: { value: '#f9e8b4' },
    tonicMid: { value: '#eed089' },
    tonicDark: { value: '#c4a560' },
    mist: { value: '#f9f1d8' },
    potionLight: { value: '#e6daf3' },
    potionMid: { value: '#cbb9e4' },
    potionDark: { value: '#9a88ba' },
    canRim: { value: '#e2b24a' },
    canBody: { value: '#fff3d8' },
    band: { value: '#f0c24f' },
    oldWool: { value: '#f2c95a' },
    oldCan: { value: '#e9b23f' },
    oldBy: { value: 0.6, min: 0, max: 1, step: 0.01 },
  },
  // --- The third level's rules (src/level3/**, only with ?dev=level3). First values, nobody has
  // settled them yet; the speeds and prices are put in order by tests/level3-economy.ts.
  level3: {
    // The map (world.width / depth are set to these on this page only): the second level's size.
    width: { value: 73, min: 33, max: 80, step: 0.5 },
    depth: { value: 52, min: 25, max: 80, step: 0.5 },
    // The line is already running when the page opens: before the first frame it is run until the
    // belts have moved on as many times as a line has tray places (so every tray has gone the whole
    // way and the first cans are at the store), then warmMore seconds more; what the trucks took
    // away then is not kept. There is no money on this level: the player has so much wool and so many
    // cans (the two tags at the top right), startWool / startCans as the page opens (first values,
    // from the balance run with the prices below: nothing).
    warmMore: { value: 30, min: 0, max: 300, step: 1 },
    startWool: { value: 0, min: 0, max: 1000, step: 1 },
    startCans: { value: 0, min: 0, max: 1000, step: 1 },
    // All the lines go in one beat: their trays are `pitch` m apart, one sheep in each; each beat they
    // move on by one tray (shiftTime s) and stand, every head works on the sheep under it, each claw
    // sets a lamb in its line's first tray, and they move on when the slowest is done. pitch: the
    // floor plan with four straight lines (12 trays on 46 m). A claw takes clawTime s for a lamb.
    pitch: { value: 4.2, min: 1, max: 8, step: 0.05 },
    shiftTime: { value: 1.2, min: 0.1, max: 10, step: 0.05 },
    clawTime: { value: 1.2, min: 0.1, max: 10, step: 0.05 },
    // When in its round (a share of clawTime) a claw has shut on its lamb: it leaves the trough then,
    // and the lambs behind it come on (first value: the claw's move has its fingers shut about
    // halfway through the part the rules time).
    clawGrab: { value: 0.5, min: 0, max: 1, step: 0.01 },
    // The goods belts (one in front of each line) and the gather belt run on their own at
    // goodsSpeed m/s; on a goods belt `gap` m are kept free between two things, each `halfGood` m
    // long either way. gatherCap: how many things the gather belt (and the short belts to the stores)
    // may hold; 0 = no limit (as now: it never holds up). goodsSpeed: first value, slow enough to read
    // as a belt; a belt takes at most goodsSpeed / (2 halfGood + gap) things a second, 2 a second at
    // 2.2 m/s, and four lines at the third speed put 1.6 a second on the belt to each store
    // (tests/level3-economy.test.ts checks nothing piles up).
    // Now every belt a thing goes along, from its machine to its store, runs at the one speed (so it
    // never speeds up round a corner or from one belt to the next): goodsSpeed, joinSpeed,
    // gatherSpeed, storeSpeed and woolStoreSpeed are all 5. Tried by running the rules
    // (tests/level3-economy.ts, four lines with everything bought): 4 m/s stood the lines up to a
    // quarter of a minute for room on a goods belt, 4.5 an eighth, 4.8 a twentieth, 5 never, with
    // everything bought at 277 s (279 s as it was). The values before: 2.2, 4.4, 2.6, 5, 10.625.
    goodsSpeed: { value: 5, min: 0.2, max: 20, step: 0.1 },
    // The gather belt and the short belts to the stores carry what all the lines make, so they run
    // faster: gatherSpeed m/s. First value, from running the rules: four lines with everything
    // bought put 1.6 things a second on each piece of the gather belt and on each belt to a store;
    // at 2.2 m/s (2 a second) the lines stood a fifth of every minute for room on the goods belts,
    // from 2.6 m/s (2.4 a second) never; much faster and the player in tests/level3-economy.ts has
    // two things to buy a second or two apart.
    gatherSpeed: { value: 5, min: 0.2, max: 20, step: 0.1 },
    gap: { value: 0.3, min: 0, max: 3, step: 0.05 },
    halfGood: { value: 0.4, min: 0.1, max: 3, step: 0.05 },
    // Where a goods belt meets the gather belt its first thing waits joinBack m short of the gather
    // belt's middle (off the gather belt, so what goes by does not run through it), and goes on when
    // its turn comes and nothing is within a thing's room of the spot. First value: half a thing
    // (halfGood) and half the gather belt's width (0.85), rounded up; never less than a thing's room.
    joinBack: { value: 1.3, min: 0, max: 5, step: 0.05 },
    // ... and is pushed on the rest of the way at joinSpeed m/s (the gather belt waits for it
    // meanwhile, so the quicker the less it waits). First value.
    joinSpeed: { value: 5, min: 0.2, max: 20, step: 0.1 },
    // The two short belts to the stores run at storeSpeed m/s: the wool and the cans share their first
    // stretch and keep a thing's room apart as the crow flies (round the corner where they part too),
    // so with everything bought (about 2.9 stacks a second of both kinds) the lines stood for a goods
    // belt, of 300 s: 25 s at 4.4, 14 s at 4.6, 0.8 s at 4.8, none at 5 (and none in 10 minutes,
    // tests/level3-flow.test.ts). First value: the least that keeps up.
    storeSpeed: { value: 5, min: 0.2, max: 20, step: 0.1 },
    // Past where the goods part, the wool's own belt runs at woolStoreSpeed m/s: its store stands
    // 2.7 m further back than it did (mirrored with the can store), so that stretch is 5.1 m, not 2.4;
    // 5 x 5.1 / 2.4 = 10.625 keeps the wool's time from where the goods part into its store as it was
    // (worked out, not tried). First value.
    woolStoreSpeed: { value: 5, min: 0.2, max: 30, step: 0.025 },
    gatherCap: { value: 0, min: 0, max: 400, step: 1 },
    // A sheep's wool goes on the belt as one thing, and its cans as another, however many it gave;
    // every thing is drawn stackScale of its size, one on its own as big as each one in a stack (one
    // size wherever it is: on the belts, in the stores, in a truck). More than one is drawn as a
    // stack (src/level3/scene/goods.ts stackOf), two side by side stackAcross m either side of the
    // belt's middle (or as far as keeps them from running into each other), layer on layer. First
    // values: the size from the art review (0.8, so a can's face still shows in a stack; one on its
    // own the same since); two blocks of wool that big are wider than a goods belt (1.7 m), so a
    // stack reaches a little past its edges.
    stackScale: { value: 0.8, min: 0.2, max: 1, step: 0.01 },
    stackAcross: { value: 0.45, min: 0, max: 1.5, step: 0.01 },
    // What one block of wool and one can count for when the truck with it drives out (playtest: one
    // is one), and a big one (the needle's or the spray's upgrade bought: still one thing, drawn
    // bigger, in a truck or a store one place like any other; it counts as two).
    woolWorth: { value: 1, min: 0, max: 10, step: 1 },
    canWorth: { value: 1, min: 0, max: 10, step: 1 },
    bigWorth: { value: 2, min: 1, max: 10, step: 1 },
    // A big one is drawn bigWoolBy / bigCanBy times the size of the others (on the belts, in the
    // stores and the trucks; the belts keep that much more room round it). First values, 1.1 both,
    // not the 1.2 the sheep grow (level3sheep.doseUp / fluffyUp): measured with everything bought (4
    // lines, every belt at 5 m/s), cans 1.2 times as big stand the lines 8 % of the time for room on
    // the goods belts and make 7 % fewer (1.15: 4 %, 1.12: 2 %), wool 1.2 2 %, 1.15 1 %; at 1.1 none
    // (two still fit the room kept between any two things, 2 halfGood + gap). Its colours do the
    // rest of telling them apart: with the bigTint option on (?variant=bigtint=on|off) it is in
    // the colours of the upgrade that made it (the group level3tint below this one's machines).
    bigWoolBy: { value: 1.1, min: 1, max: 2, step: 0.01 },
    bigCanBy: { value: 1.1, min: 1, max: 2, step: 0.01 },
    bigTint: { value: true },
    // The lambs' trough is one queue: they drop in troughIn m from its far end (the cloning
    // machine's door, where the pipe comes down), its floor carries them forward at
    // level3scene.troughSpeed m/s (the slats drawn on it go as fast), lambRoom m from one lamb's
    // middle to the next (a lamb is about 1.4 m long on screen), to the pick of the front-most line
    // bought, where they wait. As many as fit from there back to troughIn is how many it holds;
    // the cloning machine stops while there is no room where they drop in. First values, nobody
    // has settled them (troughIn: where the lambs' pipe comes down, src/level3/sheep/index.ts).
    troughIn: { value: 1.2, min: 0, max: 10, step: 0.1 },
    lambRoom: { value: 1.0, min: 0.5, max: 6, step: 0.05 },
    // Lambs in the trough when the lines start (lined up back from its end; the lines are then run
    // as the page opens, warmMore above, and it fills on its own while the cloning machine is ahead).
    // First value, picked with the prices below so that tests/level3-economy.test.ts passes (with 10
    // the trays go short for a minute after more lines in some orders of buying).
    troughStart: { value: 7, min: 0, max: 40, step: 1 },
    // How many lines there are at each level of the lines upgrade (playtest: 1, 2, then all 4).
    linesCount1: { value: 1, min: 1, max: 4, step: 1 },
    linesCount2: { value: 2, min: 1, max: 4, step: 1 },
    linesCount3: { value: 4, min: 1, max: 4, step: 1 },
    // The cloning machine, levels 1 to 5: seconds between two drops, lambs in a drop (not settled: 1
    // at every level). Initial values from the balance run (tools/balance.mjs, tests/balance.ts): the
    // level goes faster by steps, and at each step one of three things holds it back, in turn: the
    // lines (how many, how fast: a beat is (rollersTime + shiftTime) x speed, 5 s, 3.5 s, 2.5 s, a
    // sheep a line a beat), the cloning machine, or the trucks; what is bought next is what holds it.
    // So the machine is never far ahead of the lines: 25, 29, 36, 55, 109 lambs a minute, where the
    // lines take 12 to 96 (the trough carries troughSpeed / lambRoom = 2 a second at most).
    cloneEvery1: { value: 2.43, min: 0.1, max: 20, step: 0.05 },
    cloneEvery2: { value: 2.1, min: 0.1, max: 20, step: 0.05 },
    cloneEvery3: { value: 1.67, min: 0.1, max: 20, step: 0.05 },
    cloneEvery4: { value: 1.1, min: 0.1, max: 20, step: 0.05 },
    cloneEvery5: { value: 0.55, min: 0.1, max: 20, step: 0.05 },
    cloneBatch1: { value: 1, min: 1, max: 8, step: 1 },
    cloneBatch2: { value: 1, min: 1, max: 8, step: 1 },
    cloneBatch3: { value: 1, min: 1, max: 8, step: 1 },
    cloneBatch4: { value: 1, min: 1, max: 8, step: 1 },
    cloneBatch5: { value: 1, min: 1, max: 8, step: 1 },
    // Each machine: seconds it takes with a sheep at the first speed level (set close to each other,
    // so no one machine stands out as what holds the line). The whole line's speed, levels 1 to 3:
    // what the machines', the claws' and the belts' seconds are multiplied by.
    needleTime: { value: 3.4, min: 0.1, max: 30, step: 0.05 },
    sprayTime: { value: 3.6, min: 0.1, max: 30, step: 0.05 },
    rollersTime: { value: 3.8, min: 0.1, max: 30, step: 0.05 },
    cannerTime: { value: 3.6, min: 0.1, max: 30, step: 0.05 },
    // What comes out of a sheep: woolPerLayer blocks of wool for each layer the spray gives it (as
    // big as it was), and doseWool more a layer and doseCans more cans for each size the needle's dose
    // made it bigger. Each machine's own upgrade, levels 1 and 2 (level 1 is what the line starts
    // with; the needle's dose: a size bigger at level 2): layers of wool from the spray; the share of
    // the wool the rollers leave on the sheep (lost; the denser brush gets it all; with no denser
    // brush to buy for now, the rollers get it all: 0); cans out of a sheep.
    speed1: { value: 1, min: 0.1, max: 2, step: 0.05 },
    speed2: { value: 0.7, min: 0.1, max: 2, step: 0.05 },
    speed3: { value: 0.5, min: 0.1, max: 2, step: 0.05 },
    woolPerLayer: { value: 2, min: 1, max: 10, step: 1 },
    doseWool: { value: 1, min: 0, max: 10, step: 1 },
    doseCans: { value: 1, min: 0, max: 10, step: 1 },
    sprayThickLayers1: { value: 1, min: 1, max: 5, step: 1 },
    sprayThickLayers2: { value: 2, min: 1, max: 5, step: 1 },
    rollersDenseLeft1: { value: 0, min: 0, max: 0.95, step: 0.05 },
    rollersDenseLeft2: { value: 0, min: 0, max: 0.95, step: 0.05 },
    cannerCansPer1: { value: 1, min: 1, max: 5, step: 1 },
    cannerCansPer2: { value: 2, min: 1, max: 5, step: 1 },
    // The stores, levels 1 and 2: how much each holds (a block of wool or a can each; the heap shows
    // as many, src/level3/scene/depot.ts, up to all its places; the bigger one as many as its heap
    // shows, a layer more: level3scene storeLayers, level3feel storeMoreLayers). Initial values from
    // the balance run: small at first, so that while the trucks hold the level back a full store
    // stops the lines now and then, and the bigger store lets them go on.
    woolStoreCap1: { value: 5, min: 1, max: 200, step: 1 },
    woolStoreCap2: { value: 20, min: 1, max: 200, step: 1 },
    canStoreCap1: { value: 5, min: 1, max: 200, step: 1 },
    canStoreCap2: { value: 16, min: 1, max: 200, step: 1 },
    // The trucks: one of each kind sets off along its route (layout.routes) every truckEvery<level> s
    // (the trucks' coming, levels 1 to 3), unless truckMost of that kind already wait for its bay. It
    // drives at truckSpeed m/s, truckRoom m clear of the one ahead (bumper to bumper; on the stretch
    // out both routes share, of either kind), stops at its bay, is loaded (truckLoad s a thing), and
    // goes when full (sooner only when one of its kind waits behind it, it is half full and the store
    // is empty); it sells at the route's end. As the page opens the stores hold enough for the trucks
    // at the bays to fill up (rules.ts warmUp). Sizes, levels 1 to 3 (pickup, open truck, lorry): length
    // (the floor plan) and how much one takes of wool and of cans: as many as its back shows
    // (src/level3/scene/trucks.ts; the pickup one layer, the bigger two: level3scene cargoLayers<size>),
    // a thing drawn a thing, up to all the places there (a smaller load fills only some). The pickup's
    // four of each is chosen. The bigger two: one layer of their backs, 8 blocks or 6 cans, 14 or
    // 12 (the balance run: a smaller load, 6 and 7, makes each truck bought count a little more on
    // paper, but the lorries then leave every few seconds, half empty, and the drawn ones fall
    // behind the rules' and stand on one another, tests/level3-loading.test.ts).
    truckSpeed: { value: 10, min: 1, max: 40, step: 0.5 },
    truckRoom: { value: 3.5, min: 0, max: 20, step: 0.5 },
    truckMost: { value: 2, min: 1, max: 8, step: 1 },
    truckLong1: { value: 5.5, min: 2, max: 20, step: 0.1 },
    truckLong2: { value: 7, min: 2, max: 20, step: 0.1 },
    truckLong3: { value: 9.5, min: 2, max: 20, step: 0.1 },
    truckEvery1: { value: 6.5, min: 1, max: 60, step: 0.5 },
    truckEvery2: { value: 5, min: 1, max: 60, step: 0.5 },
    truckEvery3: { value: 3.5, min: 1, max: 60, step: 0.5 },
    woolTruckCap1: { value: 4, min: 1, max: 200, step: 1 },
    woolTruckCap2: { value: 8, min: 1, max: 200, step: 1 },
    woolTruckCap3: { value: 14, min: 1, max: 400, step: 1 },
    canTruckCap1: { value: 4, min: 1, max: 200, step: 1 },
    canTruckCap2: { value: 6, min: 1, max: 200, step: 1 },
    canTruckCap3: { value: 12, min: 1, max: 200, step: 1 },
    truckLoad: { value: 0.06, min: 0, max: 5, step: 0.01 },
    // (a full store stops taking things; the lines stand only once what waits for it backs up to a
    // machine's door: src/level3/rules.ts standsFor. No store holds them longer than that.)
    // While a full store holds the lines up, a truck that takes a few lets them go one tray on (about
    // half a second) and they stand again: they are still told standing for it (the bubble over the
    // store, the stopping sound) till they have gone stopShowGo s. Initial value, no one set it.
    stopShowGo: { value: 1.5, min: 0, max: 10, step: 0.1 },
    // What each level costs, in blocks of wool and cans, both paid at once (level 1 is there from
    // the start), and the last "?" upgrade (askWool / askCans; only its price here: it comes once
    // all the others are at their top, Line.allTop). Initial values from the balance run
    // (tests/balance.ts autoPrices3, starting with nothing): the line played in the order below, each
    // bought at its time (13, 37, 64, 92 ... 520 s: 24 s apart at first, 40 at the end) and priced at
    // what came in since the one before; each dearer than the last, so whoever buys the cheapest buys
    // them in this order. The "?" what comes in the 48 s after the last (all bought: a wait, then the
    // end). A normal player has it all in about 591 s, a quick one 587 s, a slow one 600 s
    // (tests/level3-economy.test.ts). Each price leans a tenth to wool or to cans, in turn, so what
    // is left of one is what the next wants; the needle's to wool, as the spray's upgrade bought
    // before it doubles the wool; the "?" half and half. The spray's and the needle's come only
    // once there are all the lines and the whole line's speed is at its top
    // (src/level3/upgrades.ts OPENS_AFTER). In the order they are bought:
    speedWool2: { value: 6, min: 0, max: 10000, step: 1 },
    speedCans2: { value: 5, min: 0, max: 10000, step: 1 },
    speedWool3: { value: 6, min: 0, max: 10000, step: 1 },
    speedCans3: { value: 7, min: 0, max: 10000, step: 1 },
    cloneWool2: { value: 10, min: 0, max: 10000, step: 1 },
    cloneCans2: { value: 9, min: 0, max: 10000, step: 1 },
    linesWool2: { value: 10, min: 0, max: 10000, step: 1 },
    linesCans2: { value: 11, min: 0, max: 10000, step: 1 },
    cloneWool3: { value: 13, min: 0, max: 10000, step: 1 },
    cloneCans3: { value: 11, min: 0, max: 10000, step: 1 },
    // (the stores and the trucks ask for one kind only: a bigger wool store and trucks that
    // come more often for wool, a bigger can store and bigger trucks for cans; each asks in that kind
    // for 0.6 of what it asked of both before, the other kind 0, so they still come before the
    // cloning machine's fourth level and no store holds the lines up for long. Initial values: the
    // normal player's "?" at 546 s against 588)
    canStoreWool2: { value: 0, min: 0, max: 10000, step: 1 },
    canStoreCans2: { value: 21, min: 0, max: 10000, step: 1 },
    woolStoreWool2: { value: 23, min: 0, max: 10000, step: 1 },
    woolStoreCans2: { value: 0, min: 0, max: 10000, step: 1 },
    truckSizeWool2: { value: 0, min: 0, max: 10000, step: 1 },
    truckSizeCans2: { value: 26, min: 0, max: 10000, step: 1 },
    cloneWool4: { value: 25, min: 0, max: 10000, step: 1 },
    cloneCans4: { value: 24, min: 0, max: 10000, step: 1 },
    linesWool3: { value: 25, min: 0, max: 10000, step: 1 },
    linesCans3: { value: 28, min: 0, max: 10000, step: 1 },
    cloneWool5: { value: 31, min: 0, max: 10000, step: 1 },
    cloneCans5: { value: 28, min: 0, max: 10000, step: 1 },
    truckEveryWool2: { value: 44, min: 0, max: 10000, step: 1 },
    truckEveryCans2: { value: 0, min: 0, max: 10000, step: 1 },
    truckEveryWool3: { value: 53, min: 0, max: 10000, step: 1 },
    truckEveryCans3: { value: 0, min: 0, max: 10000, step: 1 },
    truckSizeWool3: { value: 0, min: 0, max: 10000, step: 1 },
    truckSizeCans3: { value: 71, min: 0, max: 10000, step: 1 },
    sprayThickWool2: { value: 68, min: 0, max: 10000, step: 1 },
    sprayThickCans2: { value: 65, min: 0, max: 10000, step: 1 },
    needleDoseWool2: { value: 86, min: 0, max: 10000, step: 1 },
    needleDoseCans2: { value: 69, min: 0, max: 10000, step: 1 },
    askWool: { value: 121, min: 0, max: 10000, step: 1 },
    askCans: { value: 121, min: 0, max: 10000, step: 1 },
    // The stand-in blocks (src/level3/blocks.ts). blocksAll: also the belts, trays, stores, the
    // pile's frame, the cloning machine and the trucks (off once the factory scene draws those; the
    // machines, sheep, cans, wool and the marker are always drawn here). The sheep and cans stand on
    // a tray's top, trayTop m up; the blocks of wool on the small belt, woolTop m up (as the
    // stand-in belts; the scene sets them to its own).
    blocksAll: { value: true },
    // blocksGoods: the wool and the cans on their way to the stores (off once the scene draws them).
    blocksGoods: { value: true },
    // blocksMachines: the machines' heads and the claws (off once src/level3/machines draws them).
    blocksMachines: { value: true },
    // blocksMarker: the cone bobbing over what holds the lines up (a full store, the slowest
    // machine); off where the page shows that its own way (the factory scene: the bubble over a full store).
    blocksMarker: { value: true },
    // blocksSheep off: the sheep (on the belts, on the claws, in the trough) are drawn by
    // src/level3/sheep/** instead.
    blocksSheep: { value: true },
    trayTop: { value: 0.9, min: 0, max: 5, step: 0.01 },
    woolTop: { value: 0.5, min: 0, max: 5, step: 0.01 },
    // Colours, each light / mid / dark: set by eye.
    // the machines, the frames, the claw (the second level's grey)
    blockLight: { value: '#e9e6e2' },
    blockMid: { value: '#b9b4b4' },
    blockDark: { value: '#7d7684' },
    // a machine while it works, the cloning machine's lamps
    busyLight: { value: '#fff4c4' },
    busyMid: { value: '#ffd77a' },
    busyDark: { value: '#d9a25a' },
    // the belts
    beltLight: { value: '#8d8a93' },
    beltMid: { value: '#6a6672' },
    beltDark: { value: '#46424f' },
    // the trays
    trayLight: { value: '#c9c5c0' },
    trayMid: { value: '#a39e9b' },
    trayDark: { value: '#76707a' },
    // the marker over what holds the line up
    markLight: { value: '#ff9a8a' },
    markMid: { value: '#ef6a5c' },
    markDark: { value: '#b8463f' },
    // lambs and big sheep
    sheepLight: { value: '#fbfaf6' },
    sheepMid: { value: '#e6e1d8' },
    sheepDark: { value: '#b8b0a6' },
    // a ball of wool, blocks of wool
    fluffyLight: { value: '#fff3dc' },
    fluffyMid: { value: '#f2dcb4' },
    fluffyDark: { value: '#c9a97f' },
    // a bare sheep
    bareLight: { value: '#ffd9d4' },
    bareMid: { value: '#f3b3ad' },
    bareDark: { value: '#c9837f' },
    // cans
    canLight: { value: '#e4ecf2' },
    canMid: { value: '#b3c2cf' },
    canDark: { value: '#7a8a99' },
    // the trucks
    truckLight: { value: '#f2a07a' },
    truckMid: { value: '#d9704c' },
    truckDark: { value: '#a64a34' },
  },
  // The third level's shop and tags (src/level3/hud/**). Starting values, nobody has settled them
  // (sizes in counter pixels: CSS px at the 1188 x 716 window); the looks and the moves copy the
  // first level's cards (market.*).
  level3hud: {
    // the row of cards: its size against the counter's, the least room to the window's sides, from
    // the window's bottom to the cards' middles, a card's width and height, the gap between two
    // cards and between the groups (the line, the machines, the stores and trucks)
    size: { value: 1, min: 0.4, max: 2.5, step: 0.01 },
    edge: { value: 12, min: 0, max: 100, step: 1 },
    // (69: the row moved 7 px down, off the front line's goods belt; first value)
    y: { value: 69, min: 20, max: 300, step: 1 },
    width: { value: 78, min: 30, max: 200, step: 1 },
    height: { value: 80, min: 30, max: 200, step: 1 },
    gap: { value: 8, min: 0, max: 60, step: 1 },
    groupGap: { value: 24, min: 0, max: 120, step: 1 },
    lean: { value: 1.6, min: 0, max: 15, step: 0.1 },
    // how far a card that can be paid for stands up
    raise: { value: 4, min: 0, max: 30, step: 0.5 },
    // the picture: its size and how far up from the card's middle; the level dots: down from the
    // card's top, their size, their colours
    icon: { value: 56, min: 10, max: 160, step: 1 },
    iconUp: { value: 4, min: -40, max: 40, step: 0.5 },
    pipDown: { value: 8, min: 0, max: 40, step: 0.5 },
    // (every card's dots this many pixels across at scale 1, about 1.5 times what they were (3 to
    // 4.3, smaller the fewer levels a card had); first value)
    pipSize: { value: 6, min: 2, max: 16, step: 0.25 },
    pipLit: { value: '#f3cc62' },
    pipOff: { value: '#ddd2c6' },
    // the price tag under the card: its length, right of the card's middle, down from its foot;
    // the price's digits and the money's picture on it
    // (80: was 72, a little longer for the two prices, wool and cans; first value)
    tagWidth: { value: 80, min: 20, max: 200, step: 1 },
    tagX: { value: 6, min: -60, max: 60, step: 0.5 },
    tagY: { value: -9, min: -40, max: 40, step: 0.5 },
    tagTurn: { value: -3, min: -30, max: 30, step: 0.5 },
    digit: { value: 22, min: 6, max: 60, step: 1 },
    coin: { value: 17, min: 4, max: 60, step: 1 },
    // (pixels kept free at the tag body's ends: a longer price is written smaller to fit; first value)
    tagRoom: { value: 1, min: -20, max: 30, step: 0.5 },
    ink: { value: '#3a2a33' },
    // The price is so much wool and so many cans (there is no money on this level): a lump of wool and
    // its number over a can and its number (priceRows 1; 0: side by side), priceHigh pixels high in
    // all (written smaller when too wide for the tag), each picture priceIcon of a digit's height. The
    // one there is not enough of: its digits in the short ink, its picture at shortIcon opacity.
    // First values, set on screen (a berry red that reads on the tag's paper, greyed or lit).
    priceRows: { value: 1, min: 0, max: 1, step: 1 },
    // A truck's load goes up on the tags as the truck is seen to drive out through the gate (the one
    // drawn waits at its bay for its last things to come up the loading belt, then catches up with
    // the rules'); never later than bankHoldMost s after the rules counted it in (first value: the
    // longest a drawn truck was seen behind, about 1.5 s at the first truck size, with room).
    bankHoldMost: { value: 6, min: 0, max: 30, step: 0.5 },
    priceHigh: { value: 33, min: 8, max: 80, step: 0.5 },
    priceIcon: { value: 0.95, min: 0.3, max: 1.5, step: 0.01 },
    short: { value: '#c23b3b' },
    shortIcon: { value: 0.45, min: 0, max: 1, step: 0.01 },
    // (on a card that cannot be paid for, the price is greyed this share of what the card is, and its
    // opacity is dimPrice less: first values, so the short ink still reads)
    priceGrey: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // greyed while it cannot be paid for; lit when it can
    dimGrey: { value: 0.4, min: 0, max: 1, step: 0.01 },
    dimPale: { value: 0.12, min: 0, max: 1, step: 0.01 },
    dimIcon: { value: 0.12, min: 0, max: 1, step: 0.01 },
    dimPrice: { value: 0.2, min: 0, max: 1, step: 0.01 },
    veil: { value: '#d9c7ad' },
    lit: { value: '#fffaf1' },
    litGain: { value: 1.07, min: 0.5, max: 2, step: 0.01 },
    litVeil: { value: '#fff9ea' },
    // a card at its top level (nothing more to buy; first values): greyed this much and this much
    // darker, its picture faded this much, its stamp left on it this big at this opacity. It keeps
    // its colours (only the stamp says it is done, so it is not taken for one that cannot be paid
    // for), and its stamp is 0.8 of what it was (27, was 34)
    topGrey: { value: 0, min: 0, max: 1, step: 0.01 },
    topDark: { value: 1, min: 0.3, max: 1, step: 0.01 },
    topIcon: { value: 1, min: 0, max: 1, step: 0.01 },
    topStamp: { value: 27, min: 10, max: 200, step: 1 },
    topStampX: { value: 20, min: -60, max: 60, step: 0.5 },
    topStampY: { value: -0.2, min: -0.6, max: 0.6, step: 0.01 },
    topStampOn: { value: 0.9, min: 0, max: 1, step: 0.01 },
    topVeil: { value: '#cdbfae' },
    // lighting up (a pop), clicked without the money (it shakes its head)
    popTime: { value: 0.5, min: 0.1, max: 1.5, step: 0.01 },
    popTurn: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    popSwell: { value: 0.16, min: 0, max: 0.5, step: 0.005 },
    denyTime: { value: 0.36, min: 0.05, max: 1.5, step: 0.01 },
    denyTurn: { value: 0.09, min: 0, max: 0.5, step: 0.005 },
    denyRate: { value: 5.5, min: 1, max: 15, step: 0.1 },
    // bought: the stamp (its size, how much bigger it starts, seconds down, staying, fading out)
    stamp: { value: 54, min: 10, max: 200, step: 1 },
    stampFrom: { value: 2.3, min: 1, max: 6, step: 0.05 },
    stampDown: { value: 0.09, min: 0.02, max: 0.5, step: 0.005 },
    stampSquash: { value: 0.13, min: 0, max: 0.5, step: 0.005 },
    stampStay: { value: 0.35, min: 0, max: 3, step: 0.01 },
    stampFade: { value: 0.3, min: 0.01, max: 3, step: 0.01 },
    stampColor: { value: '#c23f3a' },
    shadowX: { value: 3, min: -20, max: 20, step: 0.5 },
    shadowY: { value: 4.5, min: -20, max: 20, step: 0.5 },
    shadowSoft: { value: 1.6, min: 0, max: 5, step: 0.1 },
    shadow: { value: 0.42, min: 0, max: 1, step: 0.01 },
    // the tags at the top left: one under the other this far apart (as the can counter)
    tagRow: { value: 74, min: 30, max: 200, step: 1 },
    // the bubble over a full store: its size, metres over the store its tail points at, seconds to
    // pop up and to go, bobs a second and how far
    full: { value: 104, min: 20, max: 300, step: 1 },
    fullHigh: { value: 3, min: 0, max: 20, step: 0.1 },
    fullIn: { value: 0.35, min: 0.05, max: 2, step: 0.01 },
    fullOut: { value: 0.25, min: 0.05, max: 2, step: 0.01 },
    // The bubble (?variant=l3full=wait, the default) comes up only once its store has waited for a
    // truck fullDelay s: the next one is often just about in by the gate as the last one drives off
    // its bay, and the bubble would flash up and go at once. First value, no one set it.
    fullDelay: { value: 0.5, min: 0, max: 3, step: 0.05 },
    fullBob: { value: 0.8, min: 0, max: 4, step: 0.05 },
    fullBobBy: { value: 3, min: 0, max: 20, step: 0.5 },
    // (how many times quicker it bobs once the truck is in; first value)
    fullComeBob: { value: 2.2, min: 1, max: 6, step: 0.1 },
    // its paper and its rim (the cards' cream and a dark brown-grey, not white and black), and how
    // far right of the store (pixels at scale 1) it stands, its tail slanting back down to the
    // store, so it does not cover the sorting wheel between the stores (first values)
    fullPaper: { value: '#f6ead6' },
    fullRim: { value: '#4a3540' },
    fullRight: { value: 30, min: -100, max: 200, step: 1 },
  },
  level3feel: {
    // what shows on the floor that something was bought (first values, nobody has set them):
    // the cloning machine's capsules on its roof (one a level; src/level3/scene/clone-pods.ts):
    // each the second level's cloning machine drawn vatWide m long, the front pair's middle
    // vatBack m in from the roof's front edge
    vatWide: { value: 3.05, min: 1, max: 3.5, step: 0.05 },
    vatBack: { value: 1.3, min: 0.5, max: 4, step: 0.05 },
    // how a capsule works: its lamb is whole by podWholeBy of its round; the board takes it down
    // podSink s before its turn; as its lamb comes out of the pipe it springs podPop taller over
    // podPopTime s, its liquid drops to podLiquidLow and is full again podRefill s later. The
    // small moving things can each be left out (cheaper to draw): the bubbles, the lamb, the
    // points of light and the stars.
    podWholeBy: { value: 0.5, min: 0.1, max: 0.9, step: 0.01 },
    podSink: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    podPop: { value: 0.14, min: 0, max: 0.5, step: 0.01 },
    podPopTime: { value: 0.45, min: 0.05, max: 2, step: 0.01 },
    podLiquidLow: { value: 0.45, min: 0, max: 1, step: 0.01 },
    podRefill: { value: 0.7, min: 0.1, max: 3, step: 0.05 },
    podBubbles: { value: true },
    podLamb: { value: true },
    podSparks: { value: true },
    // something new springing up (the first level's pop, src/factory/stage.ts popAt, with a bigger
    // overshoot: things here are small on the screen): how far past its size it goes
    popOver: { value: 1.45, min: 1, max: 2.5, step: 0.01 },
    // the pipe kicking as a lamb comes out: over puffTime seconds, by puffSwell (short and fat,
    // then long and thin: fatter by half of it only); its lip opens pipeLipOpen wider; a moment
    // before a lamb is due, and while one waits for room, it is pipeTense shorter (first values)
    puffTime: { value: 0.42, min: 0.05, max: 2, step: 0.01 },
    puffSwell: { value: 0.22, min: 0, max: 1.5, step: 0.01 },
    pipeLipOpen: { value: 0.12, min: 0, max: 1, step: 0.01 },
    pipeTense: { value: 0.06, min: 0, max: 0.3, step: 0.01 },
    // the moment something is bought, where it shows (src/level3/hud/burst.ts): the first level's
    // ring, star and wool bits made this much bigger than the thing
    burst: { value: 1.4, min: 0.2, max: 4, step: 0.05 },
    // a store bought bigger: the rail round its top (so high over its rim, the rail so deep, its
    // corner posts so fat), and how many more layers its heap shows
    railHigh: { value: 1.35, min: 0.3, max: 4, step: 0.05 },
    railDeep: { value: 0.55, min: 0.1, max: 2, step: 0.05 },
    railPost: { value: 0.34, min: 0.1, max: 1, step: 0.01 },
    storeMoreLayers: { value: 1, min: 0, max: 6, step: 1 },
    // the whole line bought faster: the chevrons on the belts take the new level's colour
    // (level3scene.chevron, chevron2, chevron3) and swell as the plate's did, so much over so long
    speedSwell: { value: 0.7, min: 0, max: 2, step: 0.05 },
    speedSwellTime: { value: 0.6, min: 0.1, max: 2, step: 0.05 },
    // a line rolling out: how far (metres) behind the belt's front a tray has sprung up to its size
    trayGrow: { value: 3, min: 0.2, max: 10, step: 0.1 },
  },
  level3grow: {
    // a line just bought coming in (src/level3/appear.ts; first values, nobody has set them):
    // seconds for its belt to roll out, then before the first drop, between two drops, one fall,
    // and from how high (metres) its claw and machines fall
    belt: { value: 1.1, min: 0.1, max: 5, step: 0.05 },
    wait: { value: 0.15, min: 0, max: 2, step: 0.05 },
    every: { value: 0.32, min: 0.05, max: 2, step: 0.01 },
    fall: { value: 0.38, min: 0.05, max: 2, step: 0.01 },
    high: { value: 9, min: 0, max: 30, step: 0.5 },
  },
  level3curve: {
    // the lifts the machines' moves rise with (src/level3/acts/curves.ts lift: a damped spring from
    // 0 to 1, quick off, a little past, back once, still): w in rad/s, z the damping ratio.
    // quick: a card lifted under the pointer, as it was measured (9.1 Hz, 0.52); for small parts
    // springing back, fingers. mid: a sheep growing, wool coming out. slow: big parts (a roller
    // lifted, the spray reaching over). steady: the claw's arm turning (only a little past).
    // mid, slow and steady are first values, nobody has set them.
    quickW: { value: 57.4, min: 1, max: 120, step: 0.1 },
    quickZ: { value: 0.52, min: 0.05, max: 0.95, step: 0.01 },
    midW: { value: 28, min: 1, max: 120, step: 0.1 },
    midZ: { value: 0.52, min: 0.05, max: 0.95, step: 0.01 },
    slowW: { value: 20, min: 1, max: 120, step: 0.1 },
    slowZ: { value: 0.52, min: 0.05, max: 0.95, step: 0.01 },
    steadyW: { value: 20, min: 1, max: 120, step: 0.1 },
    steadyZ: { value: 0.7, min: 0.05, max: 0.95, step: 0.01 },
  },
  levelCam: {
    // How much further off each level's camera stands than its own framing puts it, along its
    // line of sight (its aim stays): 1 = as the level frames itself. Set from the level switch's
    // slider (src/dev/level-switch.ts, with any ?dev=level1 / level2 / level3); nobody has set them.
    // The second level's draw-back at the end is level2Belt.camBack.
    level1: { value: 1, min: 0.2, max: 6, step: 0.005 },
    level2: { value: 1, min: 0.2, max: 6, step: 0.005 },
    level3: { value: 1, min: 0.2, max: 6, step: 0.005 },
    // How the second level frames itself, before levelCam.level2: this many times as far off as the
    // first level's camera in the same window (along its own line of sight, its aim stays), so the
    // three levels step back evenly (1, 1.5, 2.25). 0 = its own framing of the whole map. 1.5
    // asked for by the player; not set by hand in the game yet.
    level2Own: { value: 1.5, min: 0, max: 4, step: 0.01 },
    // From the first level on to the second (src/flow/onward.ts): onwardWait s
    // after the level is done the camera draws back over the first level's ground to where the
    // second level opens (level2Own), smooth in and out over onwardTime s; then the second level's
    // page opens at that distance. First values, tried at 2.5, 3.5 and 5 s; nobody has set them.
    onwardWait: { value: 1, min: 0, max: 10, step: 0.1 },
    onwardTime: { value: 3.5, min: 0.5, max: 15, step: 0.1 },
    // From the second level on to the third (src/flow/onward.ts): the third level's page opens
    // onwardOut s after the second level is out (level2:out: its belt has drawn the camera back to
    // about the third level's distance; sheep are still going onto the belt). First value; nobody has set it.
    onwardOut: { value: 0, min: 0, max: 30, step: 0.1 },
  },
  // --- From the first level to the second with the flock (src/trans1/**). All first values,
  // nobody has set them (seconds, metres, CSS px).
  trans1: {
    // Before the change: the longest wait for every sheep to stand on the ground, then a beat (each
    // sheep going on as it was). Those in a thing or on it come out one after another, outEvery s apart.
    waitMost: { value: 4, min: 0, max: 15, step: 0.1 },
    glance: { value: 0.4, min: 0, max: 3, step: 0.05 },
    outEvery: { value: 0.18, min: 0, max: 2, step: 0.01 },
    // Meanwhile the first level's cloud drifts off to the top left, cloudFar m in cloudOut s (faster and faster).
    cloudOut: { value: 1, min: 0, max: 5, step: 0.05 },
    cloudFar: { value: 45, min: 0, max: 200, step: 1 },
    // Or (cloudCarry, the default) the cloud stays and is carried over the page change: the next page
    // has it move on to the left at cloudGo window widths a second while it is being built, then it
    // glides to where the second level's cloud is by the time the line has gone across, and gives
    // way to that one, fading out over cloudHand s (src/trans1/cloud-carry.ts). Initial values.
    cloudCarry: { value: true },
    // ?variant=trans1wait=short (the default): with the cloud carried, the change begins once the
    // sheep are down and glanceShort s have passed (not cloudOut and glance), and on the second
    // level's page the line sets off lineInShort s after the page is up (not lineIn). Initial values.
    glanceShort: { value: 0.2, min: 0, max: 2, step: 0.05 },
    lineInShort: { value: 0, min: 0, max: 2, step: 0.05 },
    cloudGo: { value: 0.05, min: 0, max: 0.5, step: 0.005 },
    cloudHand: { value: 0.35, min: 0, max: 2, step: 0.05 },
    // The first level's world is taken this many times as wide each way (it must still fill the
    // picture at the second level's distance, 1.5 times; and be as sharp up close).
    wide: { value: 1.6, min: 1, max: 3, step: 0.05 },
    // The line across (d): in at the right for lineIn s, across in lineTime s (eased ease s at each end); the camera draws back meanwhile.
    lineIn: { value: 0.3, min: 0, max: 3, step: 0.05 },
    lineTime: { value: 2.6, min: 0.3, max: 10, step: 0.05 },
    lineEase: { value: 0.25, min: 0, max: 2, step: 0.05 },
    lineWidth: { value: 14, min: 1, max: 60, step: 1 },
    lineJag: { value: 7, min: 0, max: 30, step: 0.5 },
    lineJagStep: { value: 18, min: 4, max: 80, step: 1 },
    lineFlicker: { value: 0.12, min: 0, max: 1, step: 0.01 },
    // The things put down one after another: from dropHigh m in dropTime s, their shadow shadowLead s
    // before; the first pasteGap s after the line is through, each next one pasteEvery s later.
    dropHigh: { value: 7, min: 0, max: 30, step: 0.1 },
    dropTime: { value: 0.14, min: 0.02, max: 1, step: 0.01 },
    shadowLead: { value: 0.24, min: 0, max: 1, step: 0.01 },
    pasteGap: { value: 0.15, min: 0, max: 3, step: 0.05 },
    pasteEvery: { value: 0.28, min: 0.05, max: 2, step: 0.01 },
    // A sheep a thing comes down on (land1=hop, default) is sent off it as that thing lands, up to
    // offLate s late, each its own (../level2/clear.ts's small hop); the others do not move.
    offLate: { value: 0.3, min: 0, max: 2, step: 0.05 },
    // A sheep standing where one of the machines comes down (?variant=land1=walk; not right yet): as its
    // shadow shows, each such sheep sets off (up to landLate s late, each its own) at landPace times
    // its own pace to landRoom m past the thing's edge, on the nearest side; the thing waits in the
    // air till none is under it, landWaitMost s at most (then it comes down, and the sheep is hopped
    // off once all are down, as with land1=hop); the things after it keep their time, the fence waits
    // for the last one down. First values, nobody has set them.
    landPace: { value: 2.5, min: 0.5, max: 5, step: 0.1 },
    landLate: { value: 0.3, min: 0, max: 2, step: 0.05 },
    landRoom: { value: 0.9, min: 0, max: 4, step: 0.1 },
    landWaitMost: { value: 2.5, min: 0, max: 10, step: 0.1 },
    // The fence goes up in two runs from the back, fenceStep s a piece; closed, the counter, then the cards.
    fenceWait: { value: 0.41, min: 0, max: 3, step: 0.01 },
    fenceStep: { value: 0.025, min: 0.001, max: 0.2, step: 0.001 },
    counterAfter: { value: 0.1, min: 0, max: 2, step: 0.05 },
    cardsAfter: { value: 0.3, min: 0, max: 2, step: 0.05 },
    handAfter: { value: 0.4, min: 0, max: 2, step: 0.05 },
    // A press while it goes on: the rest at this many times the speed.
    skip: { value: 3, min: 1, max: 10, step: 0.5 },
    // The cloth (a): it goes clothReach m to the right in clothPrep s and stays till clothPull s;
    // then it is pulled clothFar m to the left in clothOut s (with the square of the time), drawn
    // out to clothStretch. The flock stays where it stood. The new ground, a little inside
    // the first level's (16.5 x 12.5: oldHalfX, oldHalfZ) under it all along, spreads from spreadAt s in spreadTime s to its own
    // size and newPad m of its ragged edge; the camera draws back from clothPull in clothCam s. The
    // things come once it is all there, clothReady s.
    clothReach: { value: 0.5, min: 0, max: 5, step: 0.05 },
    clothPrep: { value: 0.25, min: 0.01, max: 2, step: 0.01 },
    clothPull: { value: 0.35, min: 0.01, max: 3, step: 0.01 },
    clothFar: { value: 75, min: 1, max: 200, step: 1 },
    clothOut: { value: 0.35, min: 0.05, max: 3, step: 0.01 },
    clothStretch: { value: 1.12, min: 1, max: 2, step: 0.01 },
    clothCam: { value: 1.6, min: 0.1, max: 6, step: 0.05 },
    clothReady: { value: 1.15, min: 0, max: 6, step: 0.05 },
    spreadAt: { value: 0.75, min: 0, max: 6, step: 0.05 },
    spreadTime: { value: 0.45, min: 0.05, max: 3, step: 0.05 },
    oldHalfX: { value: 16, min: 1, max: 60, step: 0.5 },
    oldHalfZ: { value: 12, min: 1, max: 60, step: 0.5 },
    newPad: { value: 2.5, min: 0, max: 10, step: 0.5 },
    // Cut out (c): a rounded box (cutHalfX x cutHalfZ, corners cutCorner m, its line wandering
    // cutWander m; bigger if a sheep is nearer its edge than cutRoom m) dashed round in cutDraw s;
    // the scissors (scissorsHigh px at 1600 x 900) come in in cutIn s and cut it in cutSnips snips
    // of cutSnip s (shut in cutShut s of each); a last snip of cutLast s; up cutHigh m in cutLift s,
    // its paper cutWall m thick; the rest of the page goes off from cutPageAt s in cutPageOut s, the
    // new ground spreads from cutSpreadAt s; the camera draws back from cutPageAt in cutCam s;
    // down from cutDownAt s in cutDownTime s; the straw eats into it from cutEatAt s for cutEatTime s.
    cutHalfX: { value: 14.5, min: 2, max: 30, step: 0.5 },
    cutHalfZ: { value: 10.5, min: 2, max: 30, step: 0.5 },
    cutCorner: { value: 4, min: 0, max: 10, step: 0.25 },
    cutWander: { value: 0.25, min: 0, max: 2, step: 0.05 },
    cutRoom: { value: 1.6, min: 0, max: 5, step: 0.1 },
    cutDraw: { value: 0.8, min: 0.05, max: 5, step: 0.05 },
    scissorsHigh: { value: 250, min: 40, max: 600, step: 5 },
    cutIn: { value: 0.2, min: 0.05, max: 2, step: 0.05 },
    cutSnips: { value: 10, min: 1, max: 40, step: 1 },
    cutSnip: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    cutShut: { value: 0.07, min: 0.01, max: 0.5, step: 0.01 },
    cutLast: { value: 0.15, min: 0, max: 1, step: 0.01 },
    cutHigh: { value: 2.2, min: 0, max: 10, step: 0.1 },
    cutLift: { value: 0.6, min: 0.05, max: 3, step: 0.05 },
    cutWall: { value: 0.3, min: 0, max: 2, step: 0.05 },
    cutPageAt: { value: 3.45, min: 0, max: 10, step: 0.05 },
    cutPageOut: { value: 0.4, min: 0.05, max: 3, step: 0.05 },
    cutSpreadAt: { value: 3.85, min: 0, max: 10, step: 0.05 },
    cutCam: { value: 1.8, min: 0.1, max: 6, step: 0.05 },
    cutDownAt: { value: 5.25, min: 0, max: 15, step: 0.05 },
    cutDownTime: { value: 0.14, min: 0.02, max: 1, step: 0.01 },
    cutEatAt: { value: 5.6, min: 0, max: 15, step: 0.05 },
    cutEatTime: { value: 1.3, min: 0.1, max: 5, step: 0.05 },
    // Hanging, it sways as a tray: up to cutSway degrees left and right (three quarters of it to and fro), once in 1.1 s, less and less.
    cutSway: { value: 2, min: 0, max: 15, step: 0.25 },
  },
  level3dev: {
    // The third level's test buttons (src/dev/level3-tools.ts, ?dev=level3): blocks of wool and cans
    // added, each, at each press of "a lot of wool and cans" (the whole shop costs about 330 of each;
    // first value, nobody set it), and how many short of full "a lot of goods" leaves each store
    // (first value, nobody set it).
    bankAdd: { value: 1000, min: 0, max: 100000, step: 10 },
    goodsShort: { value: 2, min: 0, max: 20, step: 1 },
  },
  // --- A soft light over the whole picture (src/render/glow.ts; only on the lens look's road,
  // which is the game's). What is lighter than `from` (all of it from `from` + `knee`; the paper
  // is about 0.8, lit wool about 0.95) glows out `radius` CSS px, `amount` strong; and every edge
  // is `soften` softer (of the mean of its four neighbours). Off, and nothing
  // turns it on: it was tried on the title and was not what was wanted. First values.
  glow: {
    on: { value: false },
    radius: { value: 16, min: 1, max: 80, step: 0.5 },
    from: { value: 0.86, min: 0, max: 1.5, step: 0.01 },
    knee: { value: 0.14, min: 0.01, max: 1, step: 0.01 },
    amount: { value: 0.26, min: 0, max: 2, step: 0.01 },
    soften: { value: 0.3, min: 0, max: 1, step: 0.01 },
  },
  // --- The title (src/title/**, ?dev=title): the first level's camera looking up at the paper
  // sky, the name written on it with a flat brush, a sheep standing in the middle of the name.
  // All first values, set by eye against the drawn design; nobody has set them in the game.
  title: {
    // The camera looks down `pitch` degrees from the horizon (the first level: lens.pitch), from
    // where the first level's camera stands. The name is `distance` m in front of it (further in a
    // window too narrow for it: it keeps `sideFree` of the width free on each side), its baseline
    // `baseY` of half the picture's height above the middle.
    pitch: { value: 19.5, min: 0, max: 44, step: 0.5 },
    distance: { value: 16, min: 4, max: 60, step: 0.1 },
    sideFree: { value: 0.1, min: 0, max: 0.4, step: 0.01 },
    baseY: { value: 0.07, min: -0.8, max: 0.8, step: 0.01 },
    // The letters: `letter` m tall, `gap` m between two, `slot` m between H and I for the sheep,
    // `back` m behind the sheep (so it always stands in front of them). H and I lean away from the
    // sheep by `lean` degrees. Ink `ink`; E E P in `accent`, `small` times as tall, over the sheep's head
    // (`smallUp` m above the baseline, `smallWide` m from the first to the last, the middle one
    // `smallArc` m higher).
    letter: { value: 1.92, min: 0.3, max: 5, step: 0.01 },
    gap: { value: 0.29, min: 0, max: 1, step: 0.01 },
    slot: { value: 2.8, min: 0.5, max: 6, step: 0.01 },
    back: { value: 1.4, min: 0, max: 4, step: 0.05 },
    lean: { value: 7, min: 0, max: 30, step: 0.5 },
    ink: { value: '#3a2a33' },
    accent: { value: '#c9486a' },
    small: { value: 0.5, min: 0.2, max: 1, step: 0.01 },
    smallUp: { value: 1.8, min: 0, max: 4, step: 0.01 },
    smallWide: { value: 1.46, min: 0.2, max: 3, step: 0.01 },
    smallArc: { value: 0.18, min: -0.5, max: 0.5, step: 0.01 },
    // The sheep: one of the game's own, `sheepSize` times a grown one, in `wool` layers of wool,
    // without its legs: the middle of its wool is `bodyUp` m (at size 1) over the baseline. It
    // bobs `bob` m. Pushed (a click, the head coming out, a landing) the wool gives and springs
    // back (`jellySpring` rad/s, `jellyDamping`).
    sheepSize: { value: 1.35, min: 0.3, max: 3, step: 0.01 },
    wool: { value: 4, min: 0, max: 6, step: 1 },
    bodyUp: { value: 0.74, min: 0, max: 3, step: 0.01 },
    bob: { value: 0.04, min: 0, max: 0.5, step: 0.005 },
    jellySpring: { value: 13, min: 2, max: 40, step: 0.5 },
    jellyDamping: { value: 0.25, min: 0.05, max: 1, step: 0.01 },
    // Its head is as big as on the meadow times `headSize`, held `headUp` rad higher (to look out
    // of the picture from below the camera). It comes out of the wool on a spring (`outSpring`
    // rad/s, `outDamping`: a little too far, then back); in the wool its ears lie `earFlat` rad down
    // along it. It turns at most `turnMax` rad from the way it sticks out of the wool.
    headSize: { value: 0.8, min: 0.3, max: 3, step: 0.01 },
    headUp: { value: 0.3, min: -0.5, max: 1, step: 0.01 },
    outSpring: { value: 9.5, min: 2, max: 40, step: 0.5 },
    outDamping: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    // Its wool is one ball: the meadow's sheep with a body `ballWide` x `ballTall` x `ballLong` m
    // (before its wool) and no tail. For where the head is, the ball is taken as `ballR` m round
    // (at size 1), its middle `ballUp` m over the body's own and `ballBack` m in front of it. The
    // head comes out anywhere within `spotYaw` rad to either side of straight at the viewer and
    // from `spotDown` rad below the middle to `spotUp` above; up there it is tipped up `spotTip`
    // of that. Going in it sinks `headIn` m straight in over `inTime` s, evenly; coming out takes
    // `outTime` s (the last of the way is on the spring). The wool swells `giveSwell` round it on the way.
    ballWide: { value: 1.12, min: 0.4, max: 2, step: 0.01 },
    ballTall: { value: 1.02, min: 0.4, max: 2, step: 0.01 },
    ballLong: { value: 1.16, min: 0.6, max: 3, step: 0.01 },
    ballR: { value: 0.96, min: 0.2, max: 2, step: 0.01 },
    ballUp: { value: 0.06, min: -1, max: 1, step: 0.01 },
    ballBack: { value: 0, min: -1, max: 1, step: 0.01 },
    spotYaw: { value: 0.85, min: 0, max: 1.5, step: 0.01 },
    spotUp: { value: 0.5, min: 0, max: 1.4, step: 0.01 },
    spotDown: { value: 0.3, min: 0, max: 1.4, step: 0.01 },
    spotTip: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    headIn: { value: 0.86, min: 0.1, max: 2, step: 0.01 },
    // Out, it sits in the wool: the middle of its head `headSeat` m out of the wool's own surface
    // where it is (measured as the wool is drawn; the back of its head and the roots of its ears
    // are in it), and never more than `headMost` m out, however it stretches. The ear on the side
    // that has swung back towards the wool is lifted `earClear` rad for each rad of the turn, and
    // both ears stand `earUp` rad higher than on the meadow (off the wool).
    headSeat: { value: 0.18, min: -0.3, max: 0.6, step: 0.01 },
    headMost: { value: 0.26, min: -0.3, max: 0.8, step: 0.01 },
    earClear: { value: 0.9, min: 0, max: 3, step: 0.01 },
    earUp: { value: 0, min: -1, max: 1.5, step: 0.01 },
    // Round each ear the wool is pressed down (src/title/socket.ts): a hollow that reaches
    // `hollow` m (at size 1) past the ear all round, its floor `hollowUnder` m under the ear;
    // `hollowBy` of it (0: none .. 1: all the way down at the ear).
    hollow: { value: 0.12, min: 0, max: 0.6, step: 0.01 },
    hollowUnder: { value: 0.05, min: -0.2, max: 0.4, step: 0.01 },
    hollowBy: { value: 1, min: 0, max: 1, step: 0.01 },
    // Going in it ducks: over the first `duckBy` of the way in it slides `duckDown` rad down along
    // the wool and tips its face `tipIn` rad down (and comes up from there on its way out); the
    // way in is taken as time^`inEase` (1: evenly; more: slowly while it shows, the rest faster).
    duckDown: { value: 0.4, min: 0, max: 1.5, step: 0.01 },
    tipIn: { value: 0.9, min: 0, max: 1.6, step: 0.01 },
    duckBy: { value: 0.6, min: 0.1, max: 1, step: 0.01 },
    inEase: { value: 1.6, min: 0.5, max: 4, step: 0.05 },
    inTime: { value: 0.45, min: 0.1, max: 2, step: 0.01 },
    outTime: { value: 0.32, min: 0.1, max: 2, step: 0.01 },
    giveSwell: { value: 0.05, min: 0, max: 1, step: 0.005 },
    // The letters make way for its head (src/title/nudge.ts): the head counts as a ball `pushR` m
    // round (at size 1) with its middle `pushUp` m over the head's own (the tuft); what it comes up
    // against is pushed `pushGap` m clear of it on a spring (`pushSpring` rad/s, `pushDamping`),
    // and leans away `pushLean` rad for each metre.
    pushR: { value: 0.33, min: 0, max: 1, step: 0.01 },
    pushUp: { value: 0.05, min: -0.5, max: 0.5, step: 0.01 },
    pushGap: { value: 0.05, min: 0, max: 0.5, step: 0.01 },
    pushSpring: { value: 10, min: 2, max: 40, step: 0.5 },
    pushDamping: { value: 0.45, min: 0.05, max: 1, step: 0.01 },
    pushLean: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // Held and dragged, its wool turns about its upright axis: `spinPerPx` rad for each CSS px
    // (of a picture 900 px high), never faster than `spinMax` rad/s; let go it turns on and slows
    // (`spinFriction` a second), flung `spinFling` wider at speed. With its head turned more than
    // `awayAt` rad from the viewer and left there `awayFor` s, it goes in and comes out on the
    // side to the viewer after `awayInMin` .. `awayInMax` s. Let go at more than `dizzyAt` rad/s,
    // its head goes round a little longer.
    spinPerPx: { value: 0.0037, min: 0.0005, max: 0.05, step: 0.0001 },
    spinMax: { value: 4, min: 0.5, max: 30, step: 0.5 },
    spinFriction: { value: 1.7, min: 0.1, max: 10, step: 0.1 },
    spinFling: { value: 0.07, min: 0, max: 0.4, step: 0.005 },
    awayAt: { value: 1.35, min: 0.3, max: 3.1, step: 0.05 },
    awayFor: { value: 0.6, min: 0, max: 5, step: 0.1 },
    awayInMin: { value: 0.5, min: 0, max: 10, step: 0.1 },
    awayInMax: { value: 0.9, min: 0, max: 10, step: 0.1 },
    dizzyAt: { value: 3, min: 0.5, max: 40, step: 0.5 },
    earFlat: { value: 1.1, min: 0, max: 2, step: 0.01 },
    // (while the head is in its surface the wool is `part` wider; the ears follow what they are asked on a spring of
    // `earSpring` rad/s, `earDamping`; a hop, one of its answers to a click, is `hopUp` m high)
    part: { value: 0.05, min: 0, max: 0.3, step: 0.005 },
    earSpring: { value: 17, min: 2, max: 40, step: 0.5 },
    earDamping: { value: 0.38, min: 0.05, max: 1, step: 0.01 },
    hopUp: { value: 0.3, min: 0, max: 2, step: 0.01 },
    turnMax: { value: 0.55, min: 0, max: 1.4, step: 0.01 },
    // It follows the pointer with its head (at most `lookYaw` / `lookPitch` rad; a pointer half
    // the picture's height away turns it `lookGain` rad; on a spring of `headSpring` rad/s), and
    // its body after it on a slower one (`bodySpring`): it leans `bodyLean` rad, turns `bodyTurn`
    // rad and moves `bodyStep` m that way. `lookRest` s after the pointer last moved it is left alone.
    lookYaw: { value: 0.6, min: 0, max: 1.4, step: 0.01 },
    lookPitch: { value: 0.32, min: 0, max: 1, step: 0.01 },
    lookGain: { value: 0.95, min: 0, max: 4, step: 0.05 },
    headSpring: { value: 12, min: 2, max: 40, step: 0.5 },
    bodySpring: { value: 4.5, min: 1, max: 20, step: 0.5 },
    bodyLean: { value: 0.06, min: 0, max: 0.5, step: 0.005 },
    bodyTurn: { value: 0.2, min: 0, max: 1, step: 0.01 },
    bodyStep: { value: 0.08, min: 0, max: 1, step: 0.01 },
    // Its eyes are `eyes` times as big as on the meadow, and up to `eyesAlert` bigger again while
    // something is going on. A pointer nearer than `nearOut` (half picture heights; all of it from
    // `nearIn`) it stretches `sniff` m towards and sniffs at. One going past faster than
    // `duckSpeed` (half heights a second) nearer than `duckNear` makes it duck.
    eyes: { value: 1.1, min: 0.5, max: 2, step: 0.01 },
    eyesAlert: { value: 0.2, min: 0, max: 1, step: 0.01 },
    nearIn: { value: 0.1, min: 0, max: 1, step: 0.01 },
    nearOut: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    sniff: { value: 0.14, min: 0, max: 1, step: 0.01 },
    duckSpeed: { value: 5, min: 0.5, max: 30, step: 0.5 },
    duckNear: { value: 0.4, min: 0.05, max: 2, step: 0.01 },
    // Its day is its own. With its head out it does one thing after another: a look about
    // (`restMin` .. `restMax` s), an act of its own, or - only with the pointer about (it moved in
    // the last `aboutFor` s), and then only with a chance of `watchChance` - a while of watching
    // the pointer (`watchMin` .. `watchMax` s). After `outMin` .. `outMax` s out it goes in, and
    // stays in `inMin` .. `inMax` s whatever the pointer does (a click on it calls it out). A
    // shake of its head is `shakeTurn` rad over `shakeTime` s.
    restMin: { value: 0.7, min: 0, max: 20, step: 0.1 },
    restMax: { value: 2, min: 0, max: 30, step: 0.1 },
    aboutFor: { value: 1.5, min: 0.1, max: 10, step: 0.1 },
    watchChance: { value: 0.55, min: 0, max: 1, step: 0.01 },
    watchMin: { value: 1.5, min: 0.2, max: 20, step: 0.1 },
    watchMax: { value: 3.5, min: 0.2, max: 30, step: 0.1 },
    outMin: { value: 9, min: 1, max: 120, step: 0.5 },
    outMax: { value: 16, min: 1, max: 240, step: 0.5 },
    inMin: { value: 5, min: 0.5, max: 60, step: 0.5 },
    inMax: { value: 10, min: 0.5, max: 120, step: 0.5 },
    shakeTurn: { value: 0.42, min: 0, max: 1.2, step: 0.01 },
    shakeTime: { value: 0.75, min: 0.2, max: 3, step: 0.05 },
    // Clouds on the sky round the name: `clouds` of them, `cloudFar` m from the camera,
    // `cloudSize` times the meadow's cloud, drifting `cloudSpeed` m/s.
    clouds: { value: 5, min: 0, max: 8, step: 1 },
    cloudFar: { value: 26, min: 10, max: 80, step: 0.5 },
    cloudSize: { value: 0.55, min: 0.1, max: 3, step: 0.01 },
    cloudSpeed: { value: 0.1, min: 0, max: 2, step: 0.01 },
    // The three buttons: their middle `buttonsY` of the picture's height from the top, drawn for
    // a picture 900 px high (and made bigger or smaller with it). Under the pointer a button is
    // `hover` times as big and wobbles (`hoverWobble` of its size, `hoverTurn` rad, over
    // `hoverTime` s); pressed it is `down` times as big and wobbles `downWobble` over `downTime` s.
    // "New game": the camera looks down to the level's own view over `downFor` s (slow off, slow
    // on); from `fadeAt` s on the name fades over `fadeTime` s as it leaves by the top (the buttons
    // go over `fadeTime` at once). First values (2 to 3 s is what others use; nobody has set them).
    downFor: { value: 2.5, min: 0.3, max: 8, step: 0.1 },
    fadeAt: { value: 0.35, min: 0, max: 5, step: 0.05 },
    fadeTime: { value: 0.5, min: 0.05, max: 3, step: 0.05 },
    buttonsY: { value: 0.667, min: 0.3, max: 0.95, step: 0.005 },
    hover: { value: 1.05, min: 1, max: 1.3, step: 0.005 },
    hoverWobble: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    hoverTurn: { value: 0.018, min: 0, max: 0.2, step: 0.002 },
    hoverTime: { value: 0.45, min: 0.1, max: 1.5, step: 0.01 },
    down: { value: 0.96, min: 0.8, max: 1.2, step: 0.005 },
    downWobble: { value: 0.06, min: 0, max: 0.2, step: 0.005 },
    downTime: { value: 0.25, min: 0.1, max: 1.5, step: 0.01 },
    // While the title's pictures are still coming in (src/title/wait.ts): the bare paper and a small
    // "loading…" (`loadingSize` px for a picture 900 px high) at `loadingY` of the height, fading in
    // and out over `loadingFade` s. On a page opened cold it is there from the first paint (index.html
    // puts it there, with these same values written in, in one line at the top of its script: change
    // them there too; tests/title-loading-page.test.ts holds them equal); `loadingAfter` s is
    // the wait before it with ?variant=loadtext=late (the way it was first done) and on a page that
    // has the last page's frame or the ending's paper over it. First values (the 1.5 s was asked
    // for; the rest set by eye).
    loadingAfter: { value: 1.5, min: 0, max: 10, step: 0.1 },
    loadingSize: { value: 22, min: 10, max: 60, step: 1 },
    loadingY: { value: 0.9, min: 0.5, max: 0.98, step: 0.005 },
    loadingFade: { value: 0.3, min: 0.05, max: 2, step: 0.05 },
    // The bar under it (the menu's sound slider, thinner and shorter): `loadingBar` x `loadingBarHigh`
    // px for a picture 900 px high (written in index.html too). Between what comes in it creeps on by
    // itself toward 95 %, from where it is to there in `loadingCreep` s by half, never reaching it
    // (index.html's own creep, before the game's code has come: toward 35 %, half way in 3 s).
    // First values, set by eye.
    loadingBar: { value: 150, min: 40, max: 600, step: 1 },
    loadingBarHigh: { value: 6, min: 2, max: 20, step: 0.5 },
    loadingCreep: { value: 6, min: 0.5, max: 60, step: 0.5 },
    // The line and bar on a page opened cold (not ?variant=loadtext=late): `loadingScale` times the
    // sizes above, their middle at `loadingAt` of the height (0.5: the middle of the page; in
    // index.html too). There they fade over `loadingOut` s once everything is in, over the bare paper,
    // and the opening begins when they have gone (as late as that after the pictures are in).
    // Wanted in the middle and a little bigger: 1.5 set by eye.
    loadingScale: { value: 1.5, min: 0.5, max: 4, step: 0.05 },
    loadingAt: { value: 0.5, min: 0.1, max: 0.95, step: 0.005 },
    loadingOut: { value: 0.2, min: 0.05, max: 1, step: 0.05 },
  },
  // --- The title's opening (src/title/intro.ts), in seconds from its start unless said otherwise.
  // All first values, set by eye; nobody has set them in the game.
  titleIntro: {
    // From `writeAt` on the five letters are brushed on, `writeEach` s each. A click or a key
    // during the opening plays the rest of it `rush` times as fast, with ?variant=titleskip=on only.
    rush: { value: 4, min: 1, max: 12, step: 0.5 },
    writeAt: { value: 0.15, min: 0, max: 3, step: 0.01 },
    writeEach: { value: 0.2, min: 0.05, max: 1, step: 0.01 },
    // The cloud that is a sheep comes in from `driftFar` m to the left from `driftAt` on, over
    // `driftTime` s, `floatUp` m over where it will stand. Then its head comes out, and it hangs
    // there `hang` s before it falls (at `gravity` m/s2, the hand's).
    driftAt: { value: 0.3, min: 0, max: 5, step: 0.05 },
    driftTime: { value: 2, min: 0.3, max: 8, step: 0.05 },
    driftFar: { value: 11, min: 2, max: 30, step: 0.5 },
    floatUp: { value: 1.98, min: 0.5, max: 5, step: 0.05 },
    hang: { value: 0.8, min: 0.1, max: 3, step: 0.05 },
    gravity: { value: 38, min: 5, max: 80, step: 1 },
    // It is on the letters when it is `partAt` of their height over the baseline: from then H and
    // I are shoved apart (`shove` m/s at once, on a spring of `shoveSpring` rad/s, `shoveDamping`)
    // and knocked over (`knock` rad/s; `knockSpring`, `knockDamping`), dented by `dent`; the
    // letters further out get a little over half of it, `ripple` s later for each letter between.
    // As it lands the cloud is squashed by `landSquash` and every letter jumps (`hop` m/s up;
    // `hopSpring`, `hopDamping`).
    partAt: { value: 0.72, min: 0, max: 2, step: 0.01 },
    shove: { value: 5, min: 0, max: 30, step: 0.5 },
    shoveSpring: { value: 15, min: 2, max: 40, step: 0.5 },
    shoveDamping: { value: 0.42, min: 0.05, max: 1, step: 0.01 },
    knock: { value: 2.2, min: 0, max: 10, step: 0.1 },
    knockSpring: { value: 13, min: 2, max: 40, step: 0.5 },
    knockDamping: { value: 0.28, min: 0.05, max: 1, step: 0.01 },
    dent: { value: 3, min: 0, max: 10, step: 0.1 },
    ripple: { value: 0.04, min: 0, max: 0.5, step: 0.01 },
    landSquash: { value: 0.3, min: 0, max: 1, step: 0.01 },
    hop: { value: 2.4, min: 0, max: 10, step: 0.1 },
    hopSpring: { value: 17, min: 2, max: 40, step: 0.5 },
    hopDamping: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    // After the landing: E E P jump up from `eepAt` s on, `eepEach` s apart (`eepJump` m/s up, on
    // a spring of `eepSpring` rad/s, `eepDamping`); it shakes its head at `shakeAt`; the buttons
    // come in from `buttonsAt`, `buttonsEach` apart; `rest` s after the landing it is over.
    eepAt: { value: 0.14, min: 0, max: 2, step: 0.01 },
    eepEach: { value: 0.08, min: 0, max: 1, step: 0.01 },
    eepJump: { value: 10, min: 0, max: 30, step: 0.5 },
    eepSpring: { value: 13, min: 2, max: 40, step: 0.5 },
    eepDamping: { value: 0.4, min: 0.05, max: 1, step: 0.01 },
    shakeAt: { value: 0.75, min: 0, max: 5, step: 0.05 },
    buttonsAt: { value: 0.9, min: 0, max: 5, step: 0.05 },
    buttonsEach: { value: 0.1, min: 0, max: 1, step: 0.01 },
    rest: { value: 2.2, min: 0.5, max: 10, step: 0.1 },
    // Seen once already in this tab: it begins this long before the head comes out, the word already written.
    shortLead: { value: 0.5, min: 0, max: 3, step: 0.05 },
  },
  // --- The saved game (src/game/saving.ts) and the title's buttons for it (src/title/**).
  // First values, nobody has set them.
  save: {
    // While a level is played it is written every `every` s (and at once when something is bought,
    // the level is done, or the page is hidden).
    every: { value: 5, min: 1, max: 60, step: 1 },
    // "New game" over a saved game: the first click asks (a note over the button), a second within
    // `confirmFor` s starts over. The note comes in over `noteIn` s.
    confirmFor: { value: 4, min: 1, max: 15, step: 0.5 },
    noteIn: { value: 0.18, min: 0.02, max: 1, step: 0.01 },
  },
  // --- The menu (src/menu/**). The buttons move as an older game of ours did (its menu:
  // lifted to `hover` under the pointer, `down` when pressed, following at `follow` /s; a wobble of
  // `hoverWobble` and a turn of `hoverTurn` rad over `hoverTime` s each time that changes, half as
  // much going away; `downWobble` over `downTime` s when pressed). The rest are first values,
  // nobody has set them.
  menu: {
    hover: { value: 1.05, min: 1, max: 1.3, step: 0.01 },
    down: { value: 1.1, min: 0.8, max: 1.3, step: 0.01 },
    follow: { value: 60, min: 5, max: 120, step: 1 },
    hoverWobble: { value: 0.03, min: 0, max: 0.2, step: 0.005 },
    hoverTurn: { value: 0.018, min: 0, max: 0.2, step: 0.002 },
    hoverTime: { value: 0.45, min: 0.05, max: 2, step: 0.05 },
    downWobble: { value: 0.06, min: 0, max: 0.3, step: 0.005 },
    downTime: { value: 0.25, min: 0.05, max: 2, step: 0.05 },
    // The ticket in the top right corner (a gear): how big (in the wool counter's pixels, as the
    // loudspeaker) and how far it is turned (deg); its right edge this far in from the window's
    // (initial value: as far as the stamped counters', stampui.counterX), and with
    // ?variant=corner=down as far down from the top. By default (=left) its middle is at the height
    // of the top counter's (counter.y with no counter) and the counters move left of it.
    ticketSize: { value: 44, min: 16, max: 120, step: 1 },
    cornerX: { value: 26, min: 0, max: 300, step: 1 },
    ticketTilt: { value: -3, min: -20, max: 20, step: 0.5 },
    // The counters keep as much space from it as from each other (the closest two); with one
    // counter only, this much (counter pixels; initial value: the second level's two stamped
    // counters are 74 apart and 56 high).
    ticketGap: { value: 18, min: 0, max: 200, step: 1 },
    // The panel: turned this many degrees; it goes in `closeTime` s; the veil over the game comes and goes in `veilTime` s.
    tilt: { value: -0.8, min: -10, max: 10, step: 0.1 },
    // It comes in as the title's buttons do, softer for its size: from `popFrom` of its size, past it by `popOver` at `popRise` s, settled by 0.5 s.
    popFrom: { value: 0.7, min: 0.1, max: 1, step: 0.01 },
    popOver: { value: 0.08, min: 0, max: 0.4, step: 0.01 },
    popRise: { value: 0.14, min: 0.03, max: 0.5, step: 0.01 },
    closeTime: { value: 0.16, min: 0.02, max: 1, step: 0.01 },
    veilTime: { value: 0.2, min: 0.02, max: 1, step: 0.01 },
  },
  level2Feel: {
    // The second level's sheep in the hand and flung, round its tall things (src/sheep/grab.ts,
    // only where a level sets GrabHandle.floor). First values, nobody has set them.
    // Held: what it will be over this many seconds on (the way it is going, and on the way to the
    // hand) lifts it already, so it is up before it gets there ...
    overLead: { value: 0.4, min: 0, max: 1.5, step: 0.05 },
    // ... on a spring of overFollow rad/s, overDamping (a little give at the top, no drop under the
    // hand's height after it); where it is not up yet it is held back from the thing till it is.
    overFollow: { value: 15, min: 2, max: 60, step: 0.5 },
    overDamping: { value: 0.78, min: 0.1, max: 1.2, step: 0.01 },
    // Flung, sliding on its face or tumbling into a thing or the fence (not over it): knocked back
    // the way it came with wallBounce of its speed, at least as fast as slides it wallBack of its
    // width back (and no more than 2.25 times that: about half a step), and pressed by wallSquash of
    // grab.dropSquash, a puff of wool where it hit.
    wallBounce: { value: 0.3, min: 0, max: 1, step: 0.01 },
    wallBack: { value: 0.12, min: 0, max: 2, step: 0.01 },
    wallSquash: { value: 0.6, min: 0, max: 2, step: 0.05 },
    // A lamb spat out of a cloning machine (src/level2/clone.ts quickPose): where it lands it is
    // pressed and shakes its head for spitQuick s, then, let go, looks one way and spitLookGap s
    // later the other as it sets off (the sheep's own half second before it walks off runs on
    // meanwhile). ?variant=spit=slow: dazed level2.spitDaze s, as it was.
    spitQuick: { value: 0.22, min: 0.05, max: 2, step: 0.01 },
    spitLookGap: { value: 0.3, min: 0, max: 1, step: 0.01 },
    // A lamb or teen drinking (src/level2/lambs-look.ts): each sip it swells up past its new size
    // over sipIn s (and over growIn s as it grows a stage), as one movement, then settles back.
    sipIn: { value: 0.3, min: 0.02, max: 1.5, step: 0.01 },
    growIn: { value: 0.3, min: 0.02, max: 1.5, step: 0.01 },
    // ... and the wobble after growing a stage, times the merge pop's (the first level's is
    // level1.growWobble 1.3: its first swing, in one frame, was an eighth of the lamb's size here)
    growWobble: { value: 0.4, min: 0, max: 4, step: 0.05 },
    // A free sheep walking (wallLookFrom m/s or more) and brought to a stop by the fence or a
    // thing right before it looks away from it, wallLookTurn rad to the side with more room (the
    // glance), not again for wallLookRest s (src/level2/wall-look.ts). wallLook 0: never.
    wallLook: { value: 1, min: 0, max: 1, step: 1 },
    wallLookFrom: { value: 0.5, min: 0.1, max: 3, step: 0.05 },
    wallLookTurn: { value: 0.6, min: 0, max: 1.5, step: 0.01 },
    wallLookRest: { value: 3, min: 0, max: 20, step: 0.5 },
  },
  ending: {
    // The ending (src/ending/**): the line set free and its sheep all over the floor, each at a
    // thing of its own (nobody works together at one big thing, nobody breaks out: some just walk
    // off), the camera slowly up to the player's numbers, a wind back to the title. Every number
    // is a first value nobody has settled. Times are seconds from its start; those after 3 s go
    // later by (stretch - 1) times how far past 3 they are, up to 8 s, and by 5 * (stretch - 1)
    // after (the busy middle made longer: 1 = 10 seconds).
    stretch: { value: 1, min: 0.6, max: 2, step: 0.05 },
    // The stop: the whole line stands still at once; the shop goes in `hudFade` s.
    stopTime: { value: 1, min: 0, max: 3, step: 0.05 },
    hudFade: { value: 0.3, min: 0.05, max: 2, step: 0.05 },
    // The camera: in from `pushAt` over `pushTime` s, `pushNear` of the way to what it looks at
    // (0.286: 107.5 m to 76.8 m, 1.4 times as big), that point moved by (pushAimX, pushAimZ) m. From
    // `pullAt` over `pullTime` s on to where it holds while they are at their things: `holdNear`
    // of the way (0.375: 1.6 times as big, so a grown sheep is some 55 px long on a 1600 px
    // picture), its aim at (holdAimX, holdAimZ) m, and from there it goes slowly across the floor
    // by (panX, panZ) m until `riseAt` (from the lambs and the chewed belt on the left to the canning
    // machine and the can game on the right). From `riseAt` over `riseTime` s, slowly, it draws
    // back to `riseNear` of the way and turns up by `risePitch` degrees where it stands.
    pushAt: { value: 0.2, min: 0, max: 5, step: 0.05 },
    pushTime: { value: 1, min: 0.2, max: 6, step: 0.05 },
    pushNear: { value: 0.286, min: 0, max: 0.9, step: 0.001 },
    pushAimX: { value: -6, min: -30, max: 30, step: 0.5 },
    pushAimZ: { value: 0.35, min: -20, max: 20, step: 0.05 },
    pullAt: { value: 2.9, min: 0, max: 10, step: 0.05 },
    pullTime: { value: 1.3, min: 0.2, max: 6, step: 0.05 },
    holdNear: { value: 0.375, min: 0, max: 0.9, step: 0.005 },
    holdAimX: { value: -11, min: -30, max: 30, step: 0.5 },
    holdAimZ: { value: 8, min: -20, max: 20, step: 0.25 },
    panX: { value: 17, min: -40, max: 40, step: 0.5 },
    panZ: { value: 3, min: -20, max: 20, step: 0.25 },
    riseAt: { value: 8, min: 0, max: 20, step: 0.05 },
    riseTime: { value: 2.6, min: 0.2, max: 8, step: 0.05 },
    riseNear: { value: 0.1, min: 0, max: 0.9, step: 0.005 },
    // (22: from where this camera stands, that leaves the chimneys and the sheep that come up out
    // of them at the foot of the picture, under the tickets)
    risePitch: { value: 22, min: 0, max: 60, step: 0.5 },
    // The straps: the i-th of N pops at popAt + popTime * (i / (N - 1))^(1 / popCurve) (2: 1.00,
    // 1.34, 1.48 ... 3.00), the sheep swelling `popSwell` s before, its strap strained with it:
    // as much bigger round, and `bandTaut` of its width narrower. Then it breaks at its top, all at
    // once, into two pieces of flat band (`bandWide` times the strap's width across, `bandThick` m
    // thick). Their cut ends jump apart (`bandKick` m/s) and that is all the go in them: each falls
    // straight down its own side of the sheep, all of it down `bandDrop` s after the break, and lies
    // slack and flat within `bandReach` m of the sheep: no floating, no turning over, no bounce (
    // it breaks in an instant and drops, with no strength left in it). After `bandLie` s there
    // a piece shrinks away. First values, picked on screen frame by frame, nobody has settled them
    // (the half rings there were, round and stiff, flew up 2.5 m, spun, bounced and lay till the end
    // like bits of iron pipe; they were down about 1.6 s after they went).
    popAt: { value: 1, min: 0, max: 5, step: 0.05 },
    popTime: { value: 2, min: 0.2, max: 6, step: 0.05 },
    popCurve: { value: 2, min: 1, max: 5, step: 0.1 },
    popSwell: { value: 0.1, min: 0, max: 0.5, step: 0.01 },
    popGrow: { value: 0.12, min: 0, max: 0.5, step: 0.01 },
    bandTaut: { value: 0.45, min: 0, max: 0.9, step: 0.01 },
    bandWide: { value: 1.6, min: 0.5, max: 4, step: 0.05 },
    bandThick: { value: 0.06, min: 0.01, max: 0.3, step: 0.005 },
    bandDrop: { value: 0.33, min: 0.05, max: 2, step: 0.01 },
    bandKick: { value: 2.5, min: 0, max: 10, step: 0.1 },
    bandReach: { value: 1.6, min: 0.2, max: 5, step: 0.05 },
    bandLie: { value: 2, min: 0, max: 60, step: 0.1 },
    // A sheep let go: a hop of `startleHop` m with a bounce, a shake, then on its tray till it jumps.
    startleHop: { value: 0.5, min: 0, max: 2, step: 0.01 },
    // Off the line: none before `jumpEarliest`; each `jumpAfterLow` .. `jumpAfterHigh` s after its
    // own strap (so they come down in no order, over three seconds and more), no two within
    // `jumpApart` s; one jump of `jumpTime` s, `jumpHigh` m up, at least `jumpFar` m from the belt's
    // middle, onto bare floor. Those with no strap (in the trough) are the ending's from `lateJoin`.
    jumpEarliest: { value: 3, min: 0, max: 8, step: 0.05 },
    jumpAfterLow: { value: 0.6, min: 0, max: 4, step: 0.05 },
    jumpAfterHigh: { value: 3.4, min: 0, max: 6, step: 0.05 },
    jumpApart: { value: 0.03, min: 0, max: 0.5, step: 0.005 },
    jumpTime: { value: 0.5, min: 0.15, max: 2, step: 0.01 },
    jumpHigh: { value: 1.2, min: 0, max: 5, step: 0.05 },
    jumpFar: { value: 2.3, min: 0.5, max: 5, step: 0.05 },
    lateJoin: { value: 3, min: 0, max: 8, step: 0.05 },
    // A sheep at a run: hops `hopLong` m long, `hopTime` s each, `hopHigh` m up (the other gaits,
    // a stroll, a trot, great leaps, a lamb's, are in src/ending/plan.ts); those that roam each
    // `paceLow` .. 1 of that.
    hopLong: { value: 2.7, min: 0.5, max: 6, step: 0.05 },
    hopTime: { value: 0.3, min: 0.1, max: 1, step: 0.01 },
    hopHigh: { value: 0.8, min: 0, max: 3, step: 0.05 },
    paceLow: { value: 0.85, min: 0.3, max: 1, step: 0.01 },
    // Up the chimneys: `chimneySheep` of the back line in by the hall's door; out of a chimney's
    // mouth one after another from `chimneyFirst`, every `chimneyEvery` s (the first of each chimney
    // `chimneyPopHigh` m up, the next `chimneyNextHigh`), to sit in it. While they are at their
    // things the chimneys are above the picture: they come out as the camera turns up to them, and
    // go on coming out under the numbers.
    chimneySheep: { value: 6, min: 0, max: 6, step: 1 },
    chimneyFirst: { value: 8.3, min: 0, max: 12, step: 0.05 },
    chimneyEvery: { value: 0.7, min: 0.1, max: 3, step: 0.05 },
    chimneyPopHigh: { value: 6, min: 0, max: 8, step: 0.1 },
    chimneyNextHigh: { value: 3.5, min: 0, max: 8, step: 0.1 },
    // A belt chewed through: `chewSheep` of its line down at its edge between `chewFrom` and
    // `chewTo`, a bite each at `chewBite1..4`, the belt gives at `chewBreak`; then they go off
    // through the gap.
    chewSheep: { value: 4, min: 0, max: 8, step: 1 },
    chewFrom: { value: 3.2, min: 0, max: 10, step: 0.05 },
    chewTo: { value: 3.6, min: 0, max: 10, step: 0.05 },
    chewBite1: { value: 3.9, min: 0, max: 10, step: 0.05 },
    chewBite2: { value: 4.15, min: 0, max: 10, step: 0.05 },
    chewBite3: { value: 4.4, min: 0, max: 10, step: 0.05 },
    chewBite4: { value: 4.6, min: 0, max: 10, step: 0.05 },
    chewBreak: { value: 4.9, min: 0, max: 10, step: 0.05 },
    // On the canning machine: `bounceSheep` of its line up onto it, the first landing at
    // `bounceAt`, each landing again every `bounceEvery` s (by turns, half of that apart),
    // `bounceHigh` m up, until `bounceUntil`. The machine gives under every landing, and at every
    // other one a can pops out of it.
    bounceSheep: { value: 2, min: 0, max: 2, step: 1 },
    bounceAt: { value: 4.4, min: 0, max: 10, step: 0.05 },
    bounceEvery: { value: 0.84, min: 0.3, max: 3, step: 0.01 },
    bounceHigh: { value: 2.4, min: 0, max: 6, step: 0.05 },
    bounceUntil: { value: 16, min: 0, max: 40, step: 0.5 },
    // A can kicked about: `ballSheep` of the front line; the first noses it out of the cans' store
    // at `ballAt`; it rolls at `ballSpeed` m/s (its mean, slowing to a stop), `ballSize` times a
    // can's size so it is seen; they are at it until `ballUntil`. The pitch is the bare floor in
    // front of the front goods belt, `pitchDeep` m of it, the right-hand `pitchWide` m.
    ballSheep: { value: 4, min: 0, max: 4, step: 1 },
    ballAt: { value: 3.4, min: 0, max: 10, step: 0.05 },
    ballSpeed: { value: 14, min: 2, max: 30, step: 0.5 },
    ballSize: { value: 1.8, min: 0.5, max: 3, step: 0.05 },
    ballUntil: { value: 16, min: 0, max: 40, step: 0.5 },
    pitchDeep: { value: 3.6, min: 1, max: 8, step: 0.1 },
    pitchWide: { value: 32, min: 10, max: 60, step: 1 },
    // `napSheep` lie down to sleep (the first of them where it is, in its tray).
    napSheep: { value: 2, min: 0, max: 8, step: 1 },
    // Under the sprays that foam over: the sheep in the tray under each of the `foamSheep` front
    // sprays comes up in froth from `foamAt` (the next 0.9 s later), over `foamTime` s, to a great
    // ball of wool. `pileLambs` of the tray lambs huddle up on the floor and sleep in a heap.
    foamSheep: { value: 2, min: 0, max: 4, step: 1 },
    foamAt: { value: 4.3, min: 0, max: 10, step: 0.05 },
    foamTime: { value: 1.5, min: 0.3, max: 5, step: 0.05 },
    pileLambs: { value: 6, min: 0, max: 12, step: 1 },
    // The lambs: one of the front line calls from beside the trough at `leadAt`; they come out of
    // the trough one every `lambEvery` s and go after it in a line, right across the floor between
    // the two front belts (so the line is in the picture all the while the camera goes across) and
    // out by the road.
    leadAt: { value: 3.3, min: 0, max: 10, step: 0.05 },
    lambEvery: { value: 0.16, min: 0.05, max: 1, step: 0.01 },
    // `leaveSheep` stroll out by the trucks' road, setting off between `leaveFrom` and `leaveTo`.
    leaveSheep: { value: 5, min: 0, max: 12, step: 1 },
    leaveFrom: { value: 3.6, min: 0, max: 10, step: 0.05 },
    leaveTo: { value: 6, min: 0, max: 10, step: 0.05 },
    // The cloning machine spits `cloneLambs` lambs, from `cloneFrom`, one every `cloneEvery` s
    // (they go after the other lambs).
    cloneLambs: { value: 6, min: 0, max: 16, step: 1 },
    cloneFrom: { value: 4, min: 0, max: 10, step: 0.05 },
    cloneEvery: { value: 0.3, min: 0.05, max: 1, step: 0.01 },
    // The machines go wrong from `breakAt`, line after line, and stay so (src/ending/machines.ts):
    // sparks `sparkSize` m across off the needles, one every `sparkEvery` s; the sprays well a
    // ball of froth every `frothEvery` s; the bounced canning machine's chimneys pop off at its
    // landings number `capPop1` and `capPop2`.
    breakAt: { value: 3.3, min: 0, max: 10, step: 0.05 },
    sparkSize: { value: 1.7, min: 0.2, max: 4, step: 0.05 },
    sparkEvery: { value: 0.3, min: 0.05, max: 2, step: 0.01 },
    frothEvery: { value: 0.1, min: 0.03, max: 1, step: 0.01 },
    capPop1: { value: 3, min: 1, max: 20, step: 1 },
    capPop2: { value: 6, min: 1, max: 20, step: 1 },
    // The player's numbers come up from `tallyAt`, once the camera has looked up and is still
    // (riseAt + riseTime, and a breath), one ticket after another, all of them in by `tallyAllIn`,
    // and stay. It never goes back to the title by itself: a click `askGap` s or more after they are
    // all in brings up the button "back to title" (after `askAfter` s without one it comes up by
    // itself, 0 = never; it still has to be pressed), and pressing that sends the wind: its clouds
    // across in `windTime` s, the picture all cloud `windCover` - `windAt` s after the press (then
    // the title; the two are kept as times of the old 19 s ending, only their difference is used).
    // A click or a key before the numbers plays it `rush` times as fast up to them. The sky's clouds
    // (src/ending/wind.ts): `skyClouds` of them, as the title's, `skyFar` m beyond the camera as it
    // looks up (behind the back row). First values, nobody has settled them.
    tallyAt: { value: 10.9, min: 0, max: 30, step: 0.05 },
    tallyAllIn: { value: 14.1, min: 0, max: 30, step: 0.05 },
    askGap: { value: 0.4, min: 0, max: 3, step: 0.05 },
    askAfter: { value: 8, min: 0, max: 60, step: 0.5 },
    skyClouds: { value: 5, min: 0, max: 6, step: 1 },
    skyFar: { value: 150, min: 40, max: 400, step: 5 },
    windAt: { value: 17.4, min: 0, max: 40, step: 0.05 },
    windTime: { value: 2.5, min: 0.3, max: 8, step: 0.05 },
    windCover: { value: 18.9, min: 0, max: 40, step: 0.05 },
    rush: { value: 4, min: 1, max: 20, step: 0.5 },
    // A click or a key in the first skipAfter s of the end is not taken for "faster": the second
    // press of a double click on the "?" that began it lands there (the end went four times as fast
    // from its start). Initial value, no one set it.
    skipAfter: { value: 0.8, min: 0, max: 5, step: 0.05 },
    // ?dev=ending: the line run on `devWarm` s with every upgrade at its top, then `devLead` s of the
    // page's own clock (the new lines come in on it), half of `devWarm` again, then it begins.
    devWarm: { value: 60, min: 0, max: 300, step: 5 },
    devLead: { value: 5.5, min: 0, max: 10, step: 0.1 },
  },
  trans2: {
    // The second level's way out (src/level2/out/**, ?variant=out2=vacuum, the default): the last
    // card bought, a super wool cart drives in from the right, takes every sheep's wool and then
    // every sheep, sneezes, and its cloud covers the change to the third level. All first values
    // that nobody has set; seconds from the card bought.
    // The cart: the wool cart's model `size` times a wool cart's length, standing with its middle
    // at (stopX, stopZ), its funnel towards the field; it drives in from fromX between driveAt and
    // driveEnd, `over` m past its place, and is back on it at settleEnd.
    size: { value: 3.2, min: 1, max: 6, step: 0.05 },
    stopX: { value: 25, min: 10, max: 60, step: 0.25 },
    stopZ: { value: 5, min: -20, max: 20, step: 0.25 },
    fromX: { value: 52, min: 20, max: 120, step: 1 },
    over: { value: 1.2, min: 0, max: 6, step: 0.1 },
    driveAt: { value: 0.1, min: 0, max: 2, step: 0.01 },
    driveEnd: { value: 0.45, min: 0, max: 3, step: 0.01 },
    settleEnd: { value: 0.58, min: 0, max: 3, step: 0.01 },
    // Its shadow comes in first, at shadowAt, so dark (0 .. 1).
    shadowAt: { value: 0.06, min: 0, max: 2, step: 0.01 },
    shadow: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // The camera: from camFrom times the first level's to camMid between camAt and camMidEnd, then
    // to camEnd (its aim to aimZ on the floor) over camEndTime from sneezeAt.
    camFrom: { value: 1.5, min: 1, max: 4, step: 0.01 },
    camMid: { value: 1.9, min: 1, max: 4, step: 0.01 },
    // ?variant=vaccam=near (the default; =far is the above): the camera stays where the second
    // level has it and the cart stands outside the fence on its right (nearClear, below), its
    // middle nearStopZ m forward (first value, nobody has set it).
    nearStopZ: { value: 7, min: -20, max: 20, step: 0.25 },
    // ... and as the cart drives in the camera goes nearPan m to the right with it (back as it
    // draws back at the end): the cart, standing outside the fence, in the picture (the smaller one
    // all of it, the default one all but the back of its box) and all of the field still in it, a
    // sheep in its far left corner too (first value, nobody has set it).
    nearPan: { value: 4.5, min: 0, max: 12, step: 0.25 },
    // Seen from near, the cart is nearSize times a wool cart's length (?variant=vacsize=mid:
    // nearSizeMid), and it stands outside the field: at its furthest in (as it overshoots its
    // place on the way in) its funnel is still nearClear m short of the outside of the fence, its
    // wheels well clear of it. nearSize chosen by the player (the smaller of two); nearSizeMid and
    // nearClear first values.
    nearSize: { value: 1.7, min: 1, max: 6, step: 0.05 },
    nearSizeMid: { value: 2.2, min: 1, max: 6, step: 0.05 },
    nearClear: { value: 0.6, min: 0, max: 6, step: 0.05 },
    // Its way off (the default; ?variant=in3=cloud / in3=cut: the sneeze instead): still from popAt,
    // switched off by quietEnd; at leaveAt it drives off to the right, leaveFar m in its first
    // leaveTime s (quicker and quicker, and on at that speed); once it is all out of the picture the
    // camera draws back, smooth in and out, over goneWait s to camEnd (the third level's distance,
    // its aim to aimZ), before it goes on. First values; goneWait and the draw-back asked for by
    // the player.
    leaveAt: { value: 5.55, min: 0, max: 10, step: 0.01 },
    leaveTime: { value: 1.4, min: 0.2, max: 5, step: 0.05 },
    leaveFar: { value: 30, min: 5, max: 120, step: 1 },
    goneWait: { value: 1, min: 0.1, max: 6, step: 0.1 },
    // The one that stuck pops a burst of wool out of the lip that is gone in popBurst s (before it
    // drives off). As it pulls away, a puff of dust leaveDust m across at each wheel (first values).
    popBurst: { value: 0.42, min: 0.1, max: 2, step: 0.01 },
    leaveDust: { value: 1.4, min: 0, max: 4, step: 0.05 },
    // Then on to the third level: the camera goes to the right over panOut s, quicker and quicker,
    // until the second level's ground, panEdge m wider than the map all round and panHigh m high
    // (its trees), is off the picture; the third level's page goes on at the same speed, its ground
    // coming in from the right and slowing to where it stands, in no less than panInLeast and no
    // more than panInMost s (src/flow/onward.ts). First values, nobody has set them.
    panOut: { value: 1, min: 0.2, max: 4, step: 0.05 },
    panEdge: { value: 4, min: 0, max: 20, step: 0.5 },
    panHigh: { value: 10, min: 0, max: 40, step: 0.5 },
    panInLeast: { value: 0.6, min: 0.1, max: 4, step: 0.05 },
    panInMost: { value: 2.5, min: 0.2, max: 6, step: 0.05 },
    // ... and it starts so far off that for its first panBlank s only the paper is in the picture,
    // turning from the second level's colour to the third's over that time (first value).
    panBlank: { value: 0.25, min: 0, max: 1, step: 0.01 },
    // The paper turns from the second level's colour to the third's over paperFade s from the page
    // change on, evenly, the same on the kept frame while the third level's page is being built (a
    // layer over it the browser fades in by itself) and on that page after (src/flow/paper-fade.ts).
    // Initial value, nobody has set it.
    paperFade: { value: 1.4, min: 0, max: 5, step: 0.05 },
    // The tags and the cards over it: the second level's go up off the screen over hudOut s as its
    // camera goes; the third level's come down onto it (the cards up from below) over hudIn s with a
    // little overshoot once its camera has come in; off the screen by hudSlide of the window's height.
    hudOut: { value: 0.35, min: 0.05, max: 2, step: 0.05 },
    hudIn: { value: 0.45, min: 0.05, max: 2, step: 0.05 },
    hudSlide: { value: 0.35, min: 0.05, max: 1, step: 0.01 },
    camEnd: { value: 2.25, min: 1, max: 4, step: 0.01 },
    camAt: { value: 0.1, min: 0, max: 3, step: 0.01 },
    camMidEnd: { value: 0.9, min: 0, max: 3, step: 0.01 },
    camEndTime: { value: 0.8, min: 0.05, max: 3, step: 0.01 },
    aimZ: { value: -3.35, min: -20, max: 20, step: 0.05 },
    // The gears: on at gear1 (green), yellow at gear2 (from then on the sheep are taken); red comes
    // with the first sheep that is not small (src/level2/out/plan.ts).
    gear1: { value: 0.6, min: 0, max: 3, step: 0.01 },
    gear2: { value: 1.68, min: 0, max: 6, step: 0.01 },
    // The wool: from woolAt over woolSpread s, the nearest first; a sheep's turn takes woolEach s:
    // it braces, is drawn `tug` m towards the funnel (a grown sheep; smaller ones less), and at
    // `pluck` of its turn the coat is off, it hops back hopBack m high. The coat flies in as one
    // tuft coatSize m across (a grown sheep's) and a tuft for each layer after it (at most tufts;
    // tuftsMany when more than tuftsCrowd would fly), flying tuftBase + tuftPer s a metre, its
    // way arched tuftArc m. All first values, nobody has set them.
    woolAt: { value: 0.62, min: 0, max: 4, step: 0.01 },
    woolSpread: { value: 0.72, min: 0, max: 4, step: 0.01 },
    woolEach: { value: 0.42, min: 0.05, max: 2, step: 0.01 },
    pluck: { value: 0.72, min: 0.3, max: 1, step: 0.01 },
    tug: { value: 1, min: 0, max: 3, step: 0.05 },
    hopBack: { value: 0.6, min: 0, max: 2, step: 0.05 },
    coatSize: { value: 0.8, min: 0.1, max: 2, step: 0.05 },
    // As the coat comes off, a puff of wool pluckPuff m across where it was (a grown sheep's);
    // caught, and again leaving the ground, a sheep kicks up a puff `dust` m across.
    pluckPuff: { value: 0.55, min: 0, max: 4, step: 0.05 },
    dust: { value: 0.45, min: 0, max: 3, step: 0.05 },
    tufts: { value: 6, min: 1, max: 12, step: 1 },
    tuftsMany: { value: 3, min: 1, max: 12, step: 1 },
    tuftsCrowd: { value: 300, min: 10, max: 1000, step: 10 },
    tuftBase: { value: 0.25, min: 0.05, max: 2, step: 0.01 },
    tuftPer: { value: 0.01, min: 0, max: 0.1, step: 0.001 },
    tuftArc: { value: 2, min: 0, max: 8, step: 0.1 },
    // The sheep, one by one, by when each is in the funnel: from the first that can be (caught no
    // sooner than gear2) to lastIn, the small ones, then the middle-sized, then the big ones, the
    // nearest first; `shift` s between two kinds; a kind's share of the time is roomSmall / roomMid
    // / roomBig for each of its sheep; within a kind they come quicker and quicker: the first gap
    // is 1 + 2 `quicken` of an even one, the last 1 - `quicken` of one. The last one sticks in the lip at stuckAt and goes in at
    // popAt. A lamb is small, a teen middle-sized, a grown sheep big. All first values, nobody has
    // set them.
    lastIn: { value: 4.72, min: 0, max: 7, step: 0.01 },
    shift: { value: 0.16, min: 0, max: 1, step: 0.01 },
    quicken: { value: 0.8, min: 0, max: 0.95, step: 0.05 },
    roomSmall: { value: 0.6, min: 0.1, max: 3, step: 0.05 },
    roomMid: { value: 0.85, min: 0.1, max: 3, step: 0.05 },
    roomBig: { value: 0.7, min: 0.1, max: 3, step: 0.05 },
    stuckAt: { value: 4.78, min: 0, max: 7, step: 0.01 },
    popAt: { value: 5, min: 0, max: 7, step: 0.01 },
    // A sheep's turn (src/level2/out/act.ts): caught, it skids so far (m) over so long (s), by
    // kind; holds on with one end in the air for clingSmall / clingMid / clingBig s; then flies
    // flyBase + flyPer s a metre (at most flyMost), its way arched arcPer of its length (at most
    // arcMost m) and winding `swirl` m about it, drawn out `stretch` times along its way; within
    // shrinkNear m of the lip it is shrinkTo of its size. All first values, nobody has set them.
    slideSmall: { value: 1.2, min: 0, max: 6, step: 0.1 },
    slideSmallTime: { value: 0.16, min: 0, max: 2, step: 0.01 },
    slideMid: { value: 1.8, min: 0, max: 6, step: 0.1 },
    slideMidTime: { value: 0.3, min: 0, max: 2, step: 0.01 },
    slideBig: { value: 2.4, min: 0, max: 6, step: 0.1 },
    slideBigTime: { value: 0.38, min: 0, max: 2, step: 0.01 },
    clingSmall: { value: 0.12, min: 0, max: 1, step: 0.01 },
    clingMid: { value: 0.22, min: 0, max: 1, step: 0.01 },
    clingBig: { value: 0.36, min: 0, max: 1, step: 0.01 },
    flyBase: { value: 0.4, min: 0.05, max: 2, step: 0.01 },
    flyPer: { value: 0.008, min: 0, max: 0.1, step: 0.001 },
    flyMost: { value: 0.62, min: 0.1, max: 3, step: 0.01 },
    arcPer: { value: 0.16, min: 0, max: 1, step: 0.01 },
    arcMost: { value: 6, min: 0, max: 12, step: 0.1 },
    swirl: { value: 0.9, min: 0, max: 4, step: 0.05 },
    stretch: { value: 1.3, min: 1, max: 2, step: 0.01 },
    shrinkNear: { value: 4, min: 0, max: 8, step: 0.1 },
    shrinkTo: { value: 0.55, min: 0.1, max: 1, step: 0.01 },
    // Those whose turn has not come slip towards it so fast (m/s; a lamb: bigger ones slower) in
    // the yellow gear and in the red, creepMost m at most.
    creep2: { value: 0.9, min: 0, max: 6, step: 0.1 },
    creep3: { value: 2, min: 0, max: 10, step: 0.1 },
    creepMost: { value: 3, min: 0, max: 10, step: 0.1 },
    // As the yellow gear comes in, and the red, every sheep still on its feet is jerked jolt2 /
    // jolt3 m towards the funnel (a lamb; bigger ones less) with a hop, those nearest it first.
    jolt2: { value: 1.2, min: 0, max: 5, step: 0.1 },
    jolt3: { value: 1.8, min: 0, max: 5, step: 0.1 },
    // As a sheep goes down the funnel a puff popPuff m across comes out of the lip.
    popPuff: { value: 0.8, min: 0, max: 6, step: 0.1 },
    // As a big sheep goes down the funnel the whole cart swells by this share for a moment
    // (smaller ones less).
    gulp: { value: 0.06, min: 0, max: 0.2, step: 0.005 },
    // In, each looks out of the wool in the cart's box peekAfter s later, peekSize of its size; at
    // most peekMost at once (a new one sends the first back down).
    peekAfter: { value: 0.3, min: 0, max: 2, step: 0.01 },
    peekSize: { value: 1.6, min: 0.1, max: 3, step: 0.01 },
    peekMost: { value: 8, min: 1, max: 20, step: 1 },
    // The end: still from popAt to quietEnd, swelling up to sneezeAt (to `swell` its size), the
    // sneeze at sneezeAt (it is blown back `recoil` m); its cloud covers the picture at coverAt,
    // when the third level's page opens. On that page the picture is all cloud for clearWait s and
    // the cloud goes off to the left over clearTime s.
    quietEnd: { value: 5.08, min: 0, max: 8, step: 0.01 },
    sneezeAt: { value: 5.45, min: 0, max: 8, step: 0.01 },
    swell: { value: 1.3, min: 1, max: 1.6, step: 0.01 },
    recoil: { value: 6, min: 0, max: 20, step: 0.5 },
    coverAt: { value: 5.8, min: 0, max: 8, step: 0.01 },
    clouds: { value: 8, min: 3, max: 16, step: 1 },
    clearWait: { value: 0.3, min: 0, max: 2, step: 0.01 },
    clearTime: { value: 0.8, min: 0.1, max: 3, step: 0.01 },
    // Without the cloud (?variant=in3=cut) the sneeze is a heap of cutPuffs puffs out of the funnel,
    // out to cutPuffFar m, the biggest cutPuffSize m, all gone cutPuffLife s after it (first values,
    // nobody has set them; gone before the page changes, 0.8 s after the sneeze).
    cutPuffs: { value: 16, min: 1, max: 24, step: 1 },
    cutPuffFar: { value: 11, min: 1, max: 40, step: 0.5 },
    cutPuffSize: { value: 6.5, min: 0.5, max: 15, step: 0.25 },
    cutPuffLife: { value: 0.75, min: 0.2, max: 3, step: 0.05 },
    // Flying, a grown sheep is drawn up to flyBig times its size half way, a lamb flyBigSmall (so
    // that they read from afar).
    flyBig: { value: 1.5, min: 1, max: 2, step: 0.05 },
    flyBigSmall: { value: 1.8, min: 1, max: 3, step: 0.05 },
    // A click or a key before sneezeAt: so many times as fast up to it; not in its first rushAfter s
    // (the second press of a double click on the "?" that began it). Initial value, as ending.skipAfter.
    rush: { value: 3, min: 1, max: 10, step: 0.5 },
    rushAfter: { value: 0.8, min: 0, max: 3, step: 0.05 },
    // The belt instead (?variant=out2=belt): out beltOutAfter s after the last lamb is out of the
    // picture and the camera is back, or beltOutMost s after the camera is back, whatever is left.
    beltOutAfter: { value: 0.8, min: 0, max: 5, step: 0.05 },
    beltOutMost: { value: 20, min: 1, max: 60, step: 1 },
  },
  level3ask: {
    // The third level's last "?" card (src/level3/ask.ts, its price: level3.askWool / askCans): as it
    // comes in at the end of the row, the row slides over to make room for it in `slide` s (first
    // value, nobody has set it).
    slide: { value: 0.35, min: 0, max: 2, step: 0.01 },
  },
  handover: {
    // The pages of the game changing under cloud (src/flow/title-cloud.ts, src/title/index.ts). All
    // first values, nobody has set them yet.
    // The ending's last frame (all the wind's cloud) over the title's page: it stays still for
    // blowWait s once the title has drawn, then is blown off to the right at blowSpeed widths of the
    // picture a second (the ending's wind goes 1.1), its left edge a row of puffs edge picture
    // heights deep, a soft lilac shadow under that edge (shade: its strength).
    blowWait: { value: 0.12, min: 0, max: 2, step: 0.01 },
    blowSpeed: { value: 1.1, min: 0.2, max: 4, step: 0.05 },
    edge: { value: 0.22, min: 0.02, max: 0.5, step: 0.01 },
    shade: { value: 0.6, min: 0, max: 1, step: 0.05 },
    // "Continue" to the second or third level: the title's cloud comes over the picture from the
    // right in coverTime s (fast at first, slowing), and the level's page opens under it (it goes
    // off there as after the second level's sneeze: trans2.clearWait, trans2.clearTime).
    coverTime: { value: 0.7, min: 0.1, max: 3, step: 0.05 },
    // The menu's ticket (it is not on the title) fades out over ticketFade s as the end's wind gets
    // to it, as the names' papers are blown away.
    ticketFade: { value: 0.3, min: 0.05, max: 2, step: 0.05 },
  },
  // --- The words to the player at the end, written by hand on the sky under the tickets
  // (src/ending/line.ts; ?variant=endline=off: without them). All first values, nobody has set
  // them yet.
  endline: {
    // The two sentences begin at1 / at2 s after the numbers are all in; each is written out, left
    // to right, in `write` s. A click while one is still to come brings it at once (`hurry` s
    // apart, written in `hurryWrite` s). They stay until "back to title" is pressed, then go over
    // `away` s, `lift` px up.
    at1: { value: 0.3, min: 0, max: 10, step: 0.05 },
    at2: { value: 3.1, min: 0, max: 20, step: 0.05 },
    write: { value: 0.8, min: 0.05, max: 3, step: 0.05 },
    hurry: { value: 0.2, min: 0, max: 2, step: 0.05 },
    hurryWrite: { value: 0.35, min: 0.05, max: 3, step: 0.05 },
    away: { value: 0.3, min: 0.05, max: 2, step: 0.05 },
    lift: { value: 14, min: 0, max: 80, step: 1 },
    // The hand's size, the first row's middle and the rows' distance, px of the 1600 x 900 page
    // the tickets are laid out on (the free sky between the tickets and the roofs: y 533 .. 702).
    size: { value: 46, min: 16, max: 80, step: 1 },
    y: { value: 588, min: 0, max: 900, step: 1 },
    pitch: { value: 58, min: 10, max: 120, step: 1 },
    // With the words the button "back to title" stands in the bottom right-hand corner of the
    // picture: buttonSize of its size under the tickets (340 x 92 px), its edges buttonRight and
    // buttonBottom px (of that page) from the picture's.
    buttonSize: { value: 0.8, min: 0.4, max: 1.2, step: 0.01 },
    buttonRight: { value: 28, min: 0, max: 400, step: 1 },
    buttonBottom: { value: 18, min: 0, max: 400, step: 1 },
  },
  // --- From the ending back to the title on the bare paper (?variant=endout=paper, the default:
  // src/ending/out.ts, src/ending/paper-out.ts, src/flow/title-paper.ts). All first values, nobody
  // has set them yet.
  endout: {
    // "Back to title" pressed: the tickets lift off one after another from the left, the last one
    // ticketsOver s after the first; each is gone in ticketTime s, ticketFar px to the right and
    // ticketUp px up (of the 1600 x 900 page the numbers are laid out on), turned ticketTurn degrees.
    ticketsOver: { value: 0.28, min: 0, max: 2, step: 0.01 },
    ticketTime: { value: 0.6, min: 0.05, max: 3, step: 0.05 },
    ticketFar: { value: 230, min: 0, max: 1600, step: 10 },
    ticketUp: { value: 110, min: -400, max: 900, step: 10 },
    ticketTurn: { value: 14, min: -90, max: 90, step: 1 },
    // fadeAt s after the press the picture begins to fade to the bare paper, over fadeTime s, fast
    // at first and slower and slower into its end (fadeCurve: 1 = evenly, more = more so); the
    // sky's clouds stay as they are. The title's page is opened leaveAt s after the press (once the
    // last ticket has gone), the fade still under way: it goes on over the frame kept for that
    // page while the title is built (measured: 1.1 to 1.3 s on a busy machine), so the bare paper
    // is not looked at for long before the name is written.
    fadeAt: { value: 0.2, min: 0, max: 3, step: 0.05 },
    fadeTime: { value: 1.9, min: 0.1, max: 6, step: 0.05 },
    fadeCurve: { value: 2, min: 1, max: 5, step: 0.1 },
    leaveAt: { value: 0.9, min: 0, max: 5, step: 0.05 },
    // The sky's clouds on this way (src/ending/out.ts skyClock): once the numbers are all in they
    // slow down over about skyEase s to skySlow of the title's pace, so they are near where the
    // title has its clouds as it opens whenever the button is pressed. On the title's page they go
    // on from there, and over settle s (the opening) come to be exactly where a title opened by
    // itself has them.
    skyEase: { value: 4, min: 0.5, max: 30, step: 0.5 },
    skySlow: { value: 0.25, min: 0, max: 1, step: 0.05 },
    settle: { value: 5, min: 0.5, max: 30, step: 0.5 },
    // On the title's page: the kept paper goes at once over the name (the title's sky is the same
    // paper) and fades off the lowest showFoot of the picture's height over showTime s (what stands
    // at the foot of the title's picture comes up under it); the carried clouds give way to the
    // title's own over handTime s (slow off, slow on: the title's are the same clouds seen from
    // lower down and in the meadow's light, so less white), any way they are off by made up in the
    // first handGlide s; the title's opening begins openAt s after the picture is all paper and
    // the page has drawn (its first stroke 0.15 s after that: titleIntro.writeAt).
    showTime: { value: 0.5, min: 0, max: 3, step: 0.05 },
    showFoot: { value: 0.3, min: 0, max: 1, step: 0.01 },
    handTime: { value: 1.5, min: 0, max: 5, step: 0.05 },
    handGlide: { value: 0.35, min: 0.05, max: 3, step: 0.05 },
    openAt: { value: 0.15, min: 0, max: 3, step: 0.05 },
  },
} satisfies TuneDefs;

export const tune = createTune(defs);
export type Tune = typeof tune;
