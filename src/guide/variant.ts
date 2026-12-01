// Which hints, from the address bar. Plain parsing (tests/guide-logic.test.ts).
//   ?variant=guide=a   a paper hand shows how (also =b, =c; =off for none)
// Pages for tests (?test=1) start without hints unless the address names one, so the hints
// never get in the way of a test that does not ask for them.

export type GuideKind = 'off' | 'a' | 'b' | 'c';
const KINDS: readonly GuideKind[] = ['off', 'a', 'b', 'c'];

/** The kind ?variant=guide= names, or null. */
export function guideVariant(search: string): GuideKind | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'guide' && (KINDS as readonly string[]).includes(setting)) return setting as GuideKind;
    }
  }
  return null;
}

/** The kind the address asks for, 'off' for a test page that names none, or null: keep the tune value. */
export function guideKindFrom(search: string): GuideKind | null {
  const named = guideVariant(search);
  if (named) return named;
  const q = new URLSearchParams(search);
  if (q.has('test')) {
    const v = (q.get('test') ?? '').trim().toLowerCase();
    if (v === '' || v === '1' || v === 'true' || v === 'yes' || v === 'on') return 'off';
  }
  return null;
}

// The first level's first steps (./first.ts):
//   ?variant=tut=a   a ring to fill and a hand that shows how; a word only when that was not enough
//   ?variant=tut=b   the same, never a word
//   ?variant=tut=c   the same, with its words from the first
//   ?variant=tut=off none
// They come with a new game from the title only; ?tut=on asks for them on any first-level page
// (?dev=level1&tut=on).

export type TutKind = 'off' | 'a' | 'b' | 'c';

/**
 * ?variant=guidescale=px: the hints drawn in fixed CSS pixels, as they were before they followed
 * the window (the size they have in the 1280 x 720 frame, whatever the window).
 */
export function guidePxVariant(search: string): boolean {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'guidescale' && setting === 'px') return true;
    }
  }
  return false;
}

/** The kind ?variant=tut= names, or null. */
export function tutVariant(search: string): TutKind | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'tut' && (KINDS as readonly string[]).includes(setting)) return setting as TutKind;
    }
  }
  return null;
}

/** ?tut=on (or ?tut, ?tut=1): the first steps on this page whatever it is. */
export function tutAsked(search: string): boolean {
  const q = new URLSearchParams(search);
  if (!q.has('tut')) return false;
  const v = (q.get('tut') ?? '').trim().toLowerCase();
  return v === '' || v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

/**
 * How many times their size at 1280 x 720 the hints are drawn in a window this big (CSS px): the
 * same rule as the HUD's (src/hud/layout.ts counterScale), the window over the itch frame, the
 * smaller of across and up, with no least or most. On any 16:9 window that is height / 720; on a
 * squarer one the meadow is fitted across, and so are they; exactly 1 at 1280 x 720.
 */
export function guideUnit(width: number, height: number): number {
  return Math.min(width / 1280, height / 720);
}
