// Every word the player reads, in English. The same keys as ./zh.ts (the shape is checked there).
// Code reads them with T() where it draws them (src/i18n/index.ts).
export const en = {
  title: {
    newAgain: 'Start over? Click again',
    langLabel: 'Language: English. Switch to Chinese',
    /** Under the title while its pictures are still coming in (on a slow line only). */
    loading: 'loading…',
  },
  menu: {
    /** The ticket at the top right that opens the menu (read out, not shown). */
    open: 'Menu',
    heading: 'Menu',
    close: 'Close',
    resume: 'Resume',
    sound: 'Sound Effects',
    music: 'Music',
    /** Read out on the speaker icon beside a slider. */
    mute: 'Mute',
    unmute: 'Unmute',
    language: 'Language',
    /** The picture's quality: how much it asks of the computer. */
    quality: 'Quality',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
    fullscreen: 'Full screen',
    windowed: 'Exit full screen',
    /** On the full screen button while the page around the game (its itch.io page) has it full screen. */
    escToExit: 'Press Esc to exit',
    home: 'Back to title',
    homeAgain: 'Click again',
  },
  /**
   * The note over an upgrade card under the pointer: what buying it gets (src/stamp/note.ts), by
   * the card's id (src/stamp/words.ts). Every "?" card (the first level's cloth, the second's belt,
   * the third's last card) has the one note: it does not tell what it is.
   */
  note: {
    // first level
    stand1: "Barber stand: cuts a sheep's wool for you",
    stand2: 'Barber stand: two sheep at a time',
    stand3: 'Barber stand: four sheep at a time',
    house1: 'Love house: give two sheep a little privacy',
    house2: 'Love house: lambs come sooner',
    house3: 'Love house: why are they in such a hurry?',
    cake1: 'Cake: throw a lamb a birthday party',
    cake2: 'Cake: two lambs at a time',
    cake3: 'Cake: a party for four lambs at a time',
    grass2: 'Fresher grass: your sheep will thank you',
    grass3: 'Flowers in the grass: even more wool',
    qmark: 'Something new...',
    // second level
    shear1: 'Wool cart: sucks wool off sheep it passes',
    shear2: 'A second wool cart',
    shear3: 'A third wool cart',
    clone1: 'Cloning machine: one sheep in, two out',
    clone2: 'A second cloning machine',
    clone3: 'A third cloning machine',
    milk1: 'Milk bar: lambs grow up, two at a time',
    milk2: 'Milk bar: four at a time',
    milk3: 'Milk bar: six at a time',
    trough2: 'A second trough: more food, less waiting',
    trough3: 'A third trough: even more food',
    // third level
    lines: 'More lines',
    clone: 'Faster cloning',
    speed: 'The whole line runs faster',
    needleDose: 'Bigger dose: no sheep should be this big',
    sprayThick: 'Thicker spray: more wool than sheep now',
    rollersDense: 'Denser roller brushes',
    cannerCans: 'More cans from each sheep',
    woolStore: 'Bigger wool storage',
    canStore: 'Bigger can storage',
    truckEvery: 'Trucks come more often',
    truckSize: 'Bigger trucks',
    // (the same card when a bigger truck also comes more often: ?variant=balance=new, src/level3/upgrades.ts truckEveryBySize)
    truckSizeMore: 'Bigger trucks that come more often',
  },
  /** The first level's first steps (src/guide/first.ts): one word on a slip of paper, only when showing it was not enough. */
  guide: {
    hold: 'hold',
    shake: 'shake',
  },
  card: {
    /** On a card at its top level, in the strip where the price was. */
    max: 'max',
  },
  plot: {
    unbought: 'not bought yet',
  },
  /**
   * The paper tickets in the sky at the end (src/ending/tally.ts): under the two big numbers, and
   * the five little ones. On a little one `{n}` is where its number goes; the `none` line is the
   * whole ticket instead when that number is 0.
   */
  ending: {
    wool: 'wool',
    cans: 'cans',
    flings: 'sheep flung {n}',
    flingsNone: '0 flung—how kind!',
    pats: 'head pats {n}',
    patsNone: '0 pats—how could you?',
    shaken: 'wool shaken off {n}',
    shakenNone: 'no wool shaken off',
    grabs: 'sheep picked up {n}',
    grabsNone: 'no sheep picked up',
    upgrades: 'upgrades bought {n}',
    upgradesNone: 'not one upgrade',
    line1: 'You only meant to look after a few sheep.',
    line2: 'Are you still looking for another way?',
  },
};
