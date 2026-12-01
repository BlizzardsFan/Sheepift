// Who takes this press? Systems that react to a press on the canvas (sheep, the ground) register
// a claimer. On a primary-button press the claimers are asked from the highest priority down; the
// first that returns a session gets the pointer captured and every move and the release of that
// pointer, until the press ends. One press at a time.
//
// A mouse press, once taken, ends only with its release - the pointerup, or failing that the
// first move with the button no longer held - or is called off by Escape or the right button.
// Nothing else ends it: a middle or side button, a lost capture, a pointercancel (the browser
// starting a drag of its own) are noted and the press goes on. Touch and pen keep the stricter
// rules: a second finger, another button, a pointercancel or a lost capture call it off.
//
// When the page loses the pointer altogether (the window loses focus, the tab is hidden, the page
// is left), the press ends there as a release at the last place the pointer was: the button may
// well be let go somewhere this page never hears of, and moves that come in afterwards cannot be
// trusted to say it is still held.
//
// The routing itself touches no DOM (createPressRouter, tests/input-press.test.ts); installPress
// is the thin layer that feeds it the pointer events and the Escape key.

/** What called a press off, or what would have and no longer does (see PressSession.note). */
export interface PressEnd {
  /** ('away': the page lost the pointer - a blur, the tab hidden, the page left; the press ends as a release.) */
  by: 'escape' | 'down' | 'button' | 'pointercancel' | 'lostcapture' | 'away';
  /** The event it came with ('keydown' for Escape), its button and buttons. */
  type: string;
  button: number;
  buttons: number;
  /** Milliseconds since the press went down. */
  ms: number;
}

export interface PressSession {
  move(e: PointerEvent): void;
  /** The release: the pointerup, or the first move of a mouse with the button no longer held. */
  up(e: PointerEvent): void;
  /** The press was called off without a release: Escape, the right button; for touch and pen also a second finger, another button, pointercancel, lost capture. */
  cancel(why?: PressEnd): void;
  /** Optional: something happened that used to call a press off and no longer does (it goes on to its release). */
  note?(what: PressEnd): void;
}

export interface PressClaimer {
  /** Higher asks first. Sheep use 10, the ground uses 0. */
  priority: number;
  /** Return a session to take this press, or null to let the next claimer have it. */
  claim(e: PointerEvent): PressSession | null;
}

export interface PressRouter {
  register(c: PressClaimer): () => void; // returns unregister
  /** True while a press is being handled. */
  readonly busy: boolean;
}

/** The router plus the inputs the DOM layer feeds it. */
export interface PressCore extends PressRouter {
  /** pointerdown. Returns true if a claimer took the press. */
  down(e: PointerEvent): boolean;
  /** pointermove. */
  move(e: PointerEvent): void;
  /** pointerup. */
  up(e: PointerEvent): void;
  /** pointercancel or lostpointercapture of this pointer. */
  lost(e: PointerEvent): void;
  /** Call the current press off without a release (Escape). Does nothing when idle. */
  cancel(e?: { type: string; timeStamp: number }): void;
  /**
   * The page lost the pointer (blur, hidden, pagehide): the current press ends as a release at
   * the last pointer event it had. Does nothing when idle.
   */
  away(e: { type: string; timeStamp: number }): void;
}

export interface PressHooks {
  /** Called with the pointer id once a press is claimed (and once more if the capture is lost while the button is held). */
  capture?(pointerId: number): void;
}

/** The right button (2 in PointerEvent.buttons). */
const RIGHT = 2;

export function createPressRouter(hooks: PressHooks = {}): PressCore {
  // Kept in the order asked: priority high to low, then the order of registration.
  const claimers: PressClaimer[] = [];
  /** `last`: the latest pointer event of this press (the down, then each move), for a release the page never saw. */
  let active: { pointerId: number; session: PressSession; mouse: boolean; t0: number; recaptured: boolean; last: PointerEvent } | null = null;

  const end = (): PressSession | null => {
    const session = active?.session ?? null;
    active = null;
    return session;
  };
  const why = (by: PressEnd['by'], e: { type: string; button?: number; buttons?: number; timeStamp: number }): PressEnd => ({
    by,
    type: e.type,
    button: e.button ?? -1,
    buttons: e.buttons ?? 0,
    ms: active ? Math.round((e.timeStamp - active.t0) * 10) / 10 : 0,
  });
  const cancel = (by: PressEnd['by'], e: { type: string; button?: number; buttons?: number; timeStamp: number }): void => {
    const w = why(by, e);
    // Cleared before the call, so a cancel from inside the session's cancel does nothing.
    end()?.cancel(w);
  };
  const note = (by: PressEnd['by'], e: PointerEvent): void => {
    if (active) active.session.note?.(why(by, e));
  };
  const capture = (id: number): void => {
    try {
      hooks.capture?.(id);
    } catch {
      // The pointer may already be gone; the press still runs without capture.
    }
  };
  const mine = (e: PointerEvent): boolean => active !== null && e.pointerId === active.pointerId;

  return {
    get busy() {
      return active !== null;
    },
    register(c) {
      let i = claimers.length;
      while (i > 0 && claimers[i - 1].priority < c.priority) i -= 1;
      claimers.splice(i, 0, c);
      return () => {
        const at = claimers.indexOf(c);
        if (at >= 0) claimers.splice(at, 1);
      };
    },
    down(e) {
      if (active) {
        if (active.mouse && e.pointerId === active.pointerId) {
          if (e.button !== 0) {
            // another button of the same mouse
            if (e.button === RIGHT) {
              cancel('button', e);
              return false;
            }
            note('button', e);
            return false;
          }
          // The primary button going down again: its release never came. The press before ends
          // as if let go here, and this one starts.
          note('down', e);
          end()!.up(e);
        } else {
          // Another finger, or another button of a touch or pen: the press is off.
          cancel('down', e);
          return false;
        }
      }
      if (e.button !== 0 || !e.isPrimary) return false;
      for (const c of [...claimers]) {
        const session = c.claim(e);
        if (!session) continue;
        active = { pointerId: e.pointerId, session, mouse: e.pointerType === 'mouse', t0: e.timeStamp, recaptured: false, last: e };
        capture(e.pointerId);
        return true;
      }
      return false;
    },
    move(e) {
      if (!mine(e)) return;
      active!.last = e;
      if (active!.mouse) {
        // the right button: never mind
        if ((e.buttons & RIGHT) !== 0) {
          cancel('button', e);
          return;
        }
        // the primary button is no longer held: the release (its pointerup went missing)
        if ((e.buttons & 1) === 0) {
          end()!.up(e);
          return;
        }
        // a middle or side button going down or up on the way: goes on
        if (e.button > 0) note('button', e);
        active!.session.move(e);
        return;
      }
      // A pointermove with a button other than -1 (no change) or 0 is a second button going down
      // or up while the primary one is held.
      if (e.button > 0) {
        cancel('button', e);
        return;
      }
      active!.session.move(e);
    },
    up(e) {
      if (!mine(e)) return;
      // Cleared first: the lostpointercapture that follows a release finds nothing to cancel.
      end()!.up(e);
    },
    lost(e) {
      if (!mine(e)) return;
      const by = e.type === 'pointercancel' ? 'pointercancel' : 'lostcapture';
      if (!active!.mouse) {
        cancel(by, e);
        return;
      }
      // A mouse press goes on: moves and the release still come to the window. Capture it again
      // (once) so they keep coming to the canvas wherever the pointer goes.
      note(by, e);
      if (by === 'lostcapture' && !active!.recaptured) {
        active!.recaptured = true;
        capture(e.pointerId);
      }
    },
    cancel(e) {
      if (active) cancel('escape', e ?? { type: 'keydown', timeStamp: active.t0 });
    },
    away(e) {
      if (!active) return;
      const { session, last } = active;
      session.note?.(why('away', e));
      // Cleared first, as with a pointerup: whatever the release sets off finds the router idle.
      end();
      session.up(last);
    },
  };
}

export function installPress(canvas: HTMLCanvasElement): PressRouter {
  const core = createPressRouter({ capture: (id) => canvas.setPointerCapture(id) });
  canvas.addEventListener('pointerdown', (e) => core.down(e));
  // Moves and the release on the window: with the pointer captured they come to the canvas (and
  // on up to here) wherever it is; if the capture is lost they still come from over anything else.
  window.addEventListener('pointermove', (e) => core.move(e));
  window.addEventListener('pointerup', (e) => core.up(e));
  window.addEventListener('pointercancel', (e) => core.lost(e));
  canvas.addEventListener('lostpointercapture', (e) => core.lost(e));
  // While a press runs the page does not start a drag or a text selection of its own (either
  // would take the pointer away from the press).
  const hold = (e: Event): void => {
    if (core.busy) e.preventDefault();
  };
  window.addEventListener('dragstart', hold, true);
  window.addEventListener('selectstart', hold, true);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') core.cancel(e);
  });
  // The page losing the pointer: another window or tab in front, the page left.
  window.addEventListener('blur', (e) => core.away(e));
  window.addEventListener('pagehide', (e) => core.away(e));
  document.addEventListener('visibilitychange', (e) => {
    if (document.visibilityState === 'hidden') core.away(e);
  });
  return {
    register: (c) => core.register(c),
    get busy() {
      return core.busy;
    },
  };
}
