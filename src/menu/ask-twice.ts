// A button that asks first (the menu's "back to the title"): the first press puts the question up,
// a second press within `confirmFor()` s does it. Only the time running out or `drop()` (the menu
// opened or shut, a press elsewhere on it) takes the question back; the pointer moving off the
// button does not.
export interface AskTwice {
  /** Is the question up at `now`? */
  on(now: number): boolean;
  /** A press at `now`: 'asked' puts the question up, 'go' is the second press (the question goes). */
  press(now: number): 'asked' | 'go';
  drop(): void;
}

export function askTwice(confirmFor: () => number): AskTwice {
  let askedAt = -Infinity;
  const on = (now: number): boolean => now - askedAt <= confirmFor();
  return {
    on,
    press(now) {
      if (!on(now)) {
        askedAt = now;
        return 'asked';
      }
      askedAt = -Infinity;
      return 'go';
    },
    drop() {
      askedAt = -Infinity;
    },
  };
}
