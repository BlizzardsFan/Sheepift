// URL parameters for developer tools and tests. Pure parsing only: no DOM, no tune, so it is
// easy to unit test. early.ts applies the result before the scene is built.
//
//   ?tune            open the tune panel on load
//   ?dev=orbit       OrbitControls, to look at things from the side (several: ?dev=orbit,bald)
//   ?dev=piece       start with a cut piece of grass in hand
//   ?dev=stack       start with one spot where pieces of grass were laid on each other (and the holes they came from)
//   ?dev=grades      start with a patch of grade 3 and one of grade 4 grass beside the grade-2 one
//   ?dev=held        start with a sheep in the hand (?sheep=N picks which, default the first)
//   ?dev=bald        start with a shorn sheep (?sheep=N as above)
//   ?dev=big         start with a sheep that has had three others merged into it
//   ?dev=wool        a burst of wool puffs in the middle of the picture on load, and the W key
//   ?dev=rich        start with a lot of wool (shop.devRich), to try the seed shop
//   ?dev=idle        one sheep that only stands, and a column of buttons at the top left: each has it do one
//                    of its idle moments once (the second sheep, the default; src/dev/idle-panel.ts)
//   ?dev=mood        a panel at the top left: a slider that turns the meadow little by little into something
//                    else, a button for each direction, a play button (src/dev/mood-panel.ts)
//   ?dev=can         the little cannery on the meadow: a machine that makes sheep into cans, a can counter,
//                    a pen and a feeding rack (src/factory/index.ts)
//   ?dev=factory     the cannery with its own models, coming in stage by stage, and a panel at the top left
//                    with one slider for the stage and a play button (src/factory/slice.ts, src/dev/factory-panel.ts)
//   ?dev=older       the older game (cutting grass, the seed shop); any of the tools above without a level is on it too
//   ?dev=level1      the first level's rules: sheep grow up, have lambs and go to the things on the meadow (src/level1/**)
//   ?dev=level2      the second level: the bigger map, the fence and its gates, the cloning machine (src/level2/**)
//   ?dev=level3      the third level: the line in the factory, its machines, stores and trucks (src/level3/**)
//   ?dev=ending     the third level with every upgrade at its top, and its ending begins by itself a moment later (src/ending/**)
//   ?dev=title      the title: the sky over the first level, the name written on it, a sheep in the middle of it (src/title/**)
//   ?dev=music      with a level (?dev=level2,music): a box at the bottom left with the level music, what plays
//                    and buttons to hear its end, the next piece, the level left (src/dev/music-panel.ts)
//   ?seed=N          fixed seed (integer)
//   ?step            the page does not run by itself; tests drive it with __game.time.step(dt)
//   ?dpr=N           cap on devicePixelRatio (writes render.dprMax)
//   ?test=1          for @smoke: fixed seed, no saved tune values, no automatic panel
//   (?level=2 / 3 is not a developer tool: it is how the game itself goes on to the next level, src/levels/rules.ts)
//   (?variant=reward=stay|seek|rich|both picks how better grass shows in the wool: read in src/sheep/index.ts)

export type DevMode =
  'orbit' | 'piece' | 'stack' | 'held' | 'bald' | 'big' | 'wool' | 'grades' | 'rich' | 'idle' | 'mood' | 'can' | 'factory' | 'older' | 'level1' | 'level2' | 'level3' | 'title' | 'ending' | 'music';

export interface DevParams {
  tune: boolean;
  dev: ReadonlySet<DevMode>;
  /** Sheep index for ?dev=held / bald, or null. */
  sheep: number | null;
  seed: number | null;
  step: boolean;
  dpr: number | null;
  test: boolean;
  /** Parameters that were given but could not be read, e.g. "seed=abc". Shown in the panel, never thrown. */
  ignored: string[];
}

const DEV_MODES: readonly DevMode[] = [
  'orbit', 'piece', 'stack', 'held', 'bald', 'big', 'wool', 'grades', 'rich', 'idle', 'mood', 'can', 'factory', 'older', 'level1', 'level2', 'level3', 'title', 'ending', 'music',
];

/** A flag is on when present without a value (?step) or with 1 / true / yes / on. */
function flag(q: URLSearchParams, name: string): boolean {
  if (!q.has(name)) return false;
  const v = (q.get(name) ?? '').trim().toLowerCase();
  return v === '' || v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

function int(q: URLSearchParams, name: string, ignored: string[]): number | null {
  if (!q.has(name)) return null;
  const raw = (q.get(name) ?? '').trim();
  if (/^-?\d+$/.test(raw)) {
    const n = Number(raw);
    if (Number.isSafeInteger(n)) return n;
  }
  ignored.push(`${name}=${raw}`);
  return null;
}

export function parseParams(search: string): DevParams {
  const q = new URLSearchParams(search);
  const ignored: string[] = [];

  const dev = new Set<DevMode>();
  for (const value of q.getAll('dev')) {
    for (const part of value.split(',')) {
      const name = part.trim().toLowerCase();
      if (!name) continue;
      if ((DEV_MODES as readonly string[]).includes(name)) dev.add(name as DevMode);
      else ignored.push(`dev=${name}`);
    }
  }

  let sheep = int(q, 'sheep', ignored);
  if (sheep !== null && sheep < 0) {
    ignored.push(`sheep=${sheep}`);
    sheep = null;
  }

  let dpr: number | null = null;
  if (q.has('dpr')) {
    const raw = (q.get('dpr') ?? '').trim();
    const n = Number(raw);
    if (raw !== '' && Number.isFinite(n) && n > 0) dpr = n;
    else ignored.push(`dpr=${raw}`);
  }

  return {
    tune: flag(q, 'tune'),
    dev,
    sheep,
    seed: int(q, 'seed', ignored),
    step: flag(q, 'step'),
    dpr,
    test: flag(q, 'test'),
    ignored,
  };
}
