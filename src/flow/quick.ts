// Shortcuts for trying a level quickly, on the small panel C + V + U brings up (src/release/jump-panel.ts,
// and the same row on the plain page of a developer build: src/dev/chord.ts). Each level offers here,
// where it hands its tools to the tests, the very same functions its own panel's buttons call:
// one more sheep of a size, wool or cans on the bank, and everything bought with the "?" left for the
// player to press. A page offers only what it has; a button with nothing behind it is not made.

export type QuickSize = 'small' | 'medium' | 'big';

/** Each size's stage, as the levels' sheep have them (src/level1/api.ts Stage). */
export const STAGE_OF = { small: 'lamb', medium: 'teen', big: 'adult' } as const;

export interface QuickOffer {
  /** One more sheep of this size. */
  sheep?(size: QuickSize): void;
  /** `n` wool onto the bank. */
  wool?(n: number): void;
  /** `n` cans onto the bank. */
  cans?(n: number): void;
  /** Part of "everything bought": cards / upgrades had and the bank enough for the "?". */
  buy?(): void;
  /** True while the page shows no level to try (the title over the first level): no buttons then. */
  held?(): boolean;
  /** After every `buy`: the flock that goes with it. */
  buyThen?(): void;
}

const offered: { held?: QuickOffer['held']; sheep?: QuickOffer['sheep']; wool?: QuickOffer['wool']; cans?: QuickOffer['cans']; buy: (() => void)[]; then: (() => void)[] } = { buy: [], then: [] };

export function offerQuick(o: QuickOffer): void {
  if (o.held) offered.held = o.held;
  if (o.sheep) offered.sheep = o.sheep;
  if (o.wool) offered.wool = o.wool;
  if (o.cans) offered.cans = o.cans;
  if (o.buy) offered.buy.push(o.buy);
  if (o.buyThen) offered.then.push(o.buyThen);
}

/** How much the wool and cans buttons add. */
export const QUICK_AMOUNT = 100;

export interface QuickButton {
  label: string;
  run(): void;
}

/** The buttons this page has now (none on a page that offered nothing: the title, the ending's own page). */
export function quickButtons(): QuickButton[] {
  const out: QuickButton[] = [];
  if (offered.held?.()) return out;
  const sheep = offered.sheep;
  if (sheep) {
    out.push({ label: '+ Small sheep', run: () => sheep('small') });
    out.push({ label: '+ Medium sheep', run: () => sheep('medium') });
    out.push({ label: '+ Big sheep', run: () => sheep('big') });
  }
  const wool = offered.wool;
  if (wool) out.push({ label: `+${QUICK_AMOUNT} wool`, run: () => wool(QUICK_AMOUNT) });
  const cans = offered.cans;
  if (cans) out.push({ label: `+${QUICK_AMOUNT} cans`, run: () => cans(QUICK_AMOUNT) });
  if (offered.buy.length > 0) {
    out.push({
      label: 'Buy all',
      run: () => {
        for (const f of offered.buy) f();
        for (const f of offered.then) f();
      },
    });
  }
  return out;
}

/** (tests: as a fresh page) */
export function resetQuick(): void {
  offered.held = offered.sheep = offered.wool = offered.cans = undefined;
  offered.buy.length = 0;
  offered.then.length = 0;
}

/** What a button is for (data-quick on it, for the tests). */
const KEYS: Record<string, string> = {
  '+ Small sheep': 'small',
  '+ Medium sheep': 'medium',
  '+ Big sheep': 'big',
  [`+${QUICK_AMOUNT} wool`]: 'wool',
  [`+${QUICK_AMOUNT} cans`]: 'cans',
  'Buy all': 'buy',
};

/** The CSS for a row made by fillQuickRow, inside a panel with this id. */
export const quickRowCss = (panel: string): string => `
#${panel}{flex-wrap:wrap;max-width:520px}
#${panel} .quick{flex-basis:100%;display:flex;flex-wrap:wrap;gap:4px}
#${panel} .quick[hidden]{display:none}`;

/** Puts this page's buttons in `row` (again each time the panel is shown: a level offers its tools as it starts). */
export function fillQuickRow(row: HTMLElement): void {
  row.className = 'quick';
  const buttons = quickButtons().map((q) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = q.label;
    b.dataset.quick = KEYS[q.label] ?? '';
    b.addEventListener('click', () => {
      q.run();
      b.blur();
    });
    return b;
  });
  row.replaceChildren(...buttons);
  row.hidden = buttons.length === 0;
}
