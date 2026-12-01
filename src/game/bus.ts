// Typed game events. Systems tell each other what happened through one bus on ctx instead of
// importing each other. No three.js and no DOM in here (tests/game-bus.test.ts).

export interface GameEvents {
  /** A lasso cut lifted a piece of grass. x, z: centre of the piece in world metres; area in square metres. */
  'grass:cut': { x: number; z: number; area: number };
  /** The lifted piece was put down. level: the highest grass level under it after the paste. */
  'grass:paste': { x: number; z: number; level: number };
  /** A lasso or a lifted piece was cancelled; nothing changed. */
  'grass:cancel': Record<string, never>;
  'sheep:grab': { id: number };
  'sheep:drop': { id: number };
  /** A sheep was patted on the head: clicked, not picked up. */
  'sheep:pat': { id: number };
  /** A sheep let go while swung hard enough: it is thrown (it flies or skids off). */
  'sheep:fling': { id: number };
  /** Two sheep became one. id: the sheep that remains; level: its new level. */
  'sheep:merge': { id: number; level: number; x: number; z: number };
  /**
   * Wool came off a sheep. x, y, z: where, in world metres; puffs: how many wool puffs this burst is
   * worth; each: what one lump that flies off is worth (1 when left out: `puffs` small lumps). A
   * merged sheep sheds one big lump worth its mass. Shaken off in the hand, also: vx, vz, the
   * body's fastest speed in the swing that threw it (world m/s), and reach, how far its wool goes
   * out from the middle (m); the wool flies off that way (src/wool/sim.ts). land: where a sheep let
   * go at (x, z) would land (on the paper, clear of things): thrown wool comes to rest there too.
   */
  'sheep:shear': {
    id: number;
    x: number;
    y: number;
    z: number;
    puffs: number;
    each?: number;
    vx?: number;
    vz?: number;
    reach?: number;
    land?: (x: number, z: number) => [number, number];
  };
  /**
   * A puff more is whole on a sheep that grazed it (with the second sheep, tune sheepLook2.on: a
   * cluster pops out). x, y, z: where, in world metres; puffs: whole puffs on it now; full: its
   * fleece is full.
   */
  'sheep:grow': { id: number; x: number; y: number; z: number; puffs: number; full: boolean };
  /** The pointer rests on a sheep and it is pleased (a heart or a note over it); for a sound. */
  'sheep:pleased': { id: number };
  /** A thrown sheep hit the ground (`speed`: how fast it came down, m/s; 0 for a thump as it tumbles); for a sound. */
  'sheep:bounce': { id: number; speed: number };
  /** A sheep took a bite of the grass at (x, z); for a sound. */
  'sheep:chew': { x: number; z: number };
  /** The first level: a sheep is a stage further on. x, y, z: the middle of it, world metres. */
  'sheep:stage': { id: number; stage: string; x: number; y: number; z: number };
  /** The first level: a heart popped up over a sheep (its wool is all off). */
  'sheep:heart': { id: number };
  /** The first level: its wool begins to come off it on the stand (it tickles). */
  'sheep:tickle': { id: number; x: number; z: number };
  /** The first level: let go over a thing that does not take it (its stage, its wool, its heart): it shakes its head and hops off. */
  'sheep:refuse': { id: number; station: string; x: number; z: number };
  /** The first level: a thing that would take the sheep in the hand looks up (once for each sheep picked up, or when it has a place again). */
  'station:cue': { station: string; id: number };
  /** The first level: a lamb popped out; and it has come down on the meadow. */
  'sheep:born': { id: number; x: number; z: number };
  'sheep:first': { id: number; x: number; z: number };
  /**
   * One ball of wool worth `worth` puffs, its radius `size` metres, goes off from (x, y, z) straight
   * to the counter (the stand: src/stations/**).
   */
  'wool:launch': { x: number; y: number; z: number; worth: number; size: number };
  /** The first level's things (src/stations/**): what happened at which of them, where on the map. */
  'station:in': { station: string; x: number; z: number };
  'station:go': { station: string; x: number; z: number };
  'station:tick': { station: string; x: number; z: number };
  'station:blow': { station: string; x: number; z: number };
  'station:pop': { station: string; x: number; z: number };
  'station:fresh': { station: string; x: number; z: number };
  /** A wool puff reached the counter. total: the count after adding amount. */
  'wool:bank': { amount: number; total: number };
  /** Wool was paid out of the total. total: the count after taking amount off. */
  'wool:spend': { amount: number; total: number };
  /** A bag of seed was bought (paid for) and is now in the hand. */
  'shop:buy': { grade: number; price: number };
  /**
   * A click the shop turned away: 'poor' = not enough wool for that bag, 'off' = sowing off the
   * paper. Nothing changed.
   */
  'shop:deny': { grade: number; why: 'poor' | 'off' };
  /** The bag in hand was sown: grass of that grade at (x, z), world metres. */
  'seed:sow': { grade: number; x: number; z: number };
  /** The bag in hand was given back (Escape, the right button, or another bag bought instead); its wool is back too. */
  'seed:refund': { grade: number; price: number };
  /** A level's shop (src/market/**; the second level's, src/level2/shop.ts): a card showed for the first time; it lit up (there is enough wool for it now). */
  'market:show': { id: string };
  'market:ready': { id: string };
  /**
   * Something was bought and paid for: `thing` is at `level` from now on (the first level's 'stand',
   * 'house', 'cake', 'grass', 'cloth'; the second level's 'clone', 'shear', 'trough', 'feed', 'belt').
   */
  'market:buy': { id: string; thing: string; level: number; price: number };
  /** Not enough wool for it: nothing changed. */
  'market:deny': { id: string };
  /** A card that waits for something (the last one, for the bald meadow) is up from now on, whether or not it shows yet. */
  'market:up': { id: string };
  /** The first level is done: the last thing was bought, and all the wool of it is in (right after level1:over). */
  'level1:done': Record<string, never>;
  /**
   * The second level's things, beat by beat, for the sounds: `thing` clone (out: a lamb's way out
   * opens, hop: it is thrown out, land, shake: it shakes itself), milk (sip, pop: grown up, empty,
   * fresh), trough (fed: a sheep has eaten its fill, bite), machine (land: a bought one came down),
   * flock (more / less: the counter), cart (catch: a sheep caught, free: let go bare, suck: `n`
   * sheep are sucked at now). `id` the sheep, `x`, `z` where.
   */
  'level2:beat': { thing: string; what: string; id?: number; x?: number; z?: number; n?: number };
  /** The second level is done: its belt was bought (the third level goes on from it; not made yet). */
  'level2:done': Record<string, never>;
  /**
   * The second level is out: the belt has run in, the sheep are going on it and the camera has
   * drawn back. sheep: the whole flock (all of it goes on the belt); wool: on the counter;
   * carried: those already carried out of the picture.
   */
  /** `pan`: the third level's page is to go on with the camera coming in from the left at this speed (the picture's half widths a second). */
  'level2:out': { sheep: number; wool: number; carried: number; cloud?: boolean; pan?: number };
  /**
   * The second level's way out with the super wool cart (src/level2/out/super-vac.ts), beat by
   * beat, for the sound to come: card, shadow, drive, stop, on, wool, yellow, red, in (a sheep into
   * the funnel: `sheep`), stuck, pop (the last one: `sheep`), quiet, swell, sneeze, cover.
   * (cloud on level2:out: the next page opens under the sneeze's cloud.)
   */
  'level2:outBeat': { beat: string; sheep?: number };
  /**
   * The title's opening (src/title/intro.ts), for the sounds to come: a letter of the name begins to be
   * brushed on (`letter`: 0 .. 4); the cloud under the sheep is gone; the sheep comes down on the letters
   * and parts them; it stands; one of the small letters jumps up over its head (0 .. 2); a button comes in (0 .. 2).
   */
  'title:write': { letter: number };
  'title:wake': Record<string, never>;
  'title:part': Record<string, never>;
  'title:land': Record<string, never>;
  'title:letter': { letter: number };
  'title:button': { button: number };
  /** "New game" was pressed on the title: the camera begins to look down. And: it is down, the level has the page. */
  'title:start': Record<string, never>;
  'title:over': Record<string, never>;
  /**
   * The first level's end (src/burst/**): something under a cloth came up at the paper's edge; it
   * pushes from inside; the cloth is taken hold of, and is off (the wind comes with it).
   */
  'cloth:show': { x: number; z: number };
  'cloth:push': { x: number; z: number };
  'cloth:pull': { x: number; z: number };
  'cloth:fly': { x: number; z: number };
  /** The wind has a sheep and one layer of wool pops out on it; all of its wool is out; everything stops; all of it bursts, off so many sheep. */
  'burst:layer': { id: number };
  'burst:full': { id: number };
  'burst:stop': Record<string, never>;
  'burst:pop': { sheep: number; worth: number };
  /** There is nothing but wool in the picture now (the next level could be put under it here); the wool begins to leave; the last of it is in the counter. */
  'level1:covered': Record<string, never>;
  'level1:open': Record<string, never>;
  'level1:over': Record<string, never>;
  /**
   * From the first level to the second with the flock (src/trans1/**): each beat of it, for the
   * sounds (start, bump: the line passed under a sheep, clone / trough / shear / milk: put down,
   * fence, counter, cards, done), and where on the ground it was.
   */
  'trans1:beat': { what: string; x: number; z: number };
  /**
   * The third level's lines (src/level3/**). `made`: the cloning machine dropped `count` lambs in
   * the trough. `pick`: a line's claw took lamb `id` out of the trough; `put`: and set it on its
   * line. `in`: a machine started on sheep `id`; `out`: it was done with it. `change`: it looks different now (from one
   * form to the next, src/level3/api.ts SheepForm). `item`: a machine made a can or a block of wool.
   * `store`: something went into a store. `load`: a truck took `count` from its store. `bank`: a
   * truck drove out, and what it had on it is counted in (the only moment wool and cans are: there
   * is no money on this level): `pieces` things on it, `big` of them big ones; `wool` / `cans` what
   * that added (one of them 0), `total` what the player has now; `at` where the truck is then (its
   * route's end, off the map), `out` where it drove off the map (on screen). `buy`: an upgrade was
   * bought and paid for with `wool` and `cans`. `earn`: the same moment as `bank`, only what it added
   * (a big one counted as it counts), for whatever keeps a tally across the game. `bankShown`: that
   * truck is SEEN to drive out through the gate (the one drawn may be a little behind the rules'),
   * and the tags go up now (src/level3/shown-bank.ts); `at` where it went off the map. `seen`: false
   * when it was let go because it was held too long without its truck being seen out (the rules run on
   * a long way at once): then nothing is shown flying for it.
   */
  'level3:made': { count: number };
  'level3:pick': { id: number; line: number };
  'level3:put': { id: number; line: number };
  'level3:in': { station: string; id: number; line: number };
  'level3:out': { station: string; id: number };
  'level3:change': { id: number; from: string; to: string; line: number };
  'level3:item': { station: string; kind: 'can' | 'wool'; id: number; line: number; count: number; big: boolean };
  'level3:store': { store: string; count: number };
  'level3:load': { truck: string; count: number; load: number };
  'level3:bank': {
    id: number;
    truck: 'wool' | 'cans';
    pieces: number;
    big: number;
    wool: number;
    cans: number;
    total: { wool: number; cans: number };
    at: { x: number; z: number };
    out: { x: number; z: number };
  };
  'level3:buy': { thing: string; level: number; wool: number; cans: number };
  /** A card of the third level pressed without enough for it (`wool` / `cans`: which there is not enough of; both false: it is at its top): nothing changed. For a sound. */
  'level3:deny': { thing: string; wool: boolean; cans: boolean };
  /** The third level: what came in just now, as the player's own (wool and cans, each how many more). The running counts read it (src/game/stats.ts). */
  'level3:earn': { wool: number; cans: number };
  'level3:bankShown': { id: number; truck: 'wool' | 'cans'; wool: number; cans: number; at: { x: number; z: number }; seen: boolean };
  /**
   * The ending (src/ending/**), beat by beat, for the sound to come: `beat` is its name (the beats
   * of the whole: push, pop, jump, break, rise, tally, wind, once each; for one `sheep`: pop, jump,
   * act, chimney; and thump, can, land for the canning machine bounced on and the cans). `x`, `z`
   * where on the floor; `act` what it does (src/ending/plan.ts EndingAct; for a can `pop` or `kick`,
   * for chimney `out`).
   */
  'ending:beat': { beat: string; sheep?: number; x?: number; z?: number; act?: string };
  /**
   * The level music (src/audio/music.ts): the ending has begun, the third level's music is fading
   * out (`fade` s) and the ending's own piece begins `delay` s from now.
   */
  'music:ending': { fade: number; delay: number };
}

export interface Bus {
  on<K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void): () => void; // returns unsubscribe
  emit<K extends keyof GameEvents>(type: K, e: GameEvents[K]): void;
}

export function createBus(): Bus {
  const listeners = new Map<keyof GameEvents, Set<(e: never) => void>>();
  return {
    on(type, fn) {
      let set = listeners.get(type);
      if (!set) listeners.set(type, (set = new Set()));
      const entry = fn as (e: never) => void;
      set.add(entry);
      return () => {
        set.delete(entry);
      };
    },
    emit(type, e) {
      const set = listeners.get(type);
      if (!set) return;
      // A snapshot: listeners added or removed during this emit take effect from the next one.
      for (const fn of [...set]) (fn as (e: GameEvents[typeof type]) => void)(e);
    },
  };
}
