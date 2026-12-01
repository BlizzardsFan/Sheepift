// The lambs queued in the trough as drawn, and where a lamb lies for its claw. The rules take a
// lamb out of the trough the moment a claw is to have it, and the lambs behind it come on at once;
// in the picture the claw comes for it a little later (../acts/claw-cycle.ts), and it lies where it
// is taken until then. So the queue is drawn on its own (troughQueue): only ever on, a lamb's room
// apart, behind that one until it is lifted out, starting and stopping gently.
//
// Plain numbers, no three.js.

/** A lamb drawn in the trough's queue: how far along it is drawn and how fast it goes, metres and metres a second. */
export interface QueueLamb {
  at: number;
  v: number;
}

/** How the drawn queue goes: no quicker than `most` m/s, speeding up and slowing down by no more than `accel` m/s/s, and keeping `room` m from the one in front. */
export interface QueueNumbers {
  room: number;
  most: number;
  accel: number;
}

/**
 * The trough's queue as drawn, `dt` s on. The rules move a lamb from standing to the floor's speed
 * in a frame, take one out of the queue a little before the claw's hand is on it in the picture,
 * and close the queue up behind it at once; drawn, each lamb goes towards where the rules want it
 * (`want`, metres along the trough, its own spot near a pick already in it), but:
 * - only ever on along the trough, never back;
 * - never nearer than `room` behind the one drawn in front of it, nor behind any lamb still lying
 *   where it is drawn though the rules have taken it (`stays`: where those are drawn), until the
 *   claw lifts it out;
 * - speeding up and slowing down gently, so that it can always stop short of the one in front.
 * `lambs` are by id: those drawn last frame (`was`) go on from there; one just come is drawn where
 * it is wanted, kept back from the one in front. Returns each one's new place and speed.
 */
export function troughQueue(
  lambs: readonly { id: number; want: number; was: QueueLamb | null }[],
  stays: readonly number[],
  dt: number,
  n: QueueNumbers,
): Map<number, QueueLamb> {
  // (front first: by where each was drawn; one just come is at the back, behind all of them: the
  // rules drop them in behind the last, and that one may be drawn a little behind where they have it)
  const order = [
    ...lambs.filter((l) => l.was).sort((a, b) => (b.was?.at ?? 0) - (a.was?.at ?? 0)),
    ...lambs.filter((l) => !l.was).sort((a, b) => b.want - a.want),
  ];
  const out = new Map<number, QueueLamb>();
  let front = Infinity;
  for (const l of order) {
    const from = l.was?.at ?? l.want;
    // the nearest in front of it: the one drawn in front, or a taken lamb still lying further on
    let limit = front - n.room;
    for (const s of stays) if (s > from - 1e-6) limit = Math.min(limit, s - n.room);
    if (!l.was) {
      const at = Math.min(l.want, limit);
      out.set(l.id, { at, v: 0 });
      front = at;
      continue;
    }
    const goal = Math.min(l.want, limit);
    const gap = Math.max(0, goal - from);
    // as fast as lets it stop at the goal slowing by `accel` a frame from the next (v^2 / 2a + v dt / 2
    // of the way), no faster than `most`; no quicker a change than `accel`
    const dv = n.accel * dt;
    const could = Math.min(n.most, n.accel * (-dt / 2 + Math.sqrt((dt * dt) / 4 + (2 * gap) / n.accel)));
    const v = could > l.was.v ? Math.min(could, l.was.v + dv) : Math.max(could, l.was.v - dv, 0);
    // (never up to the one in front, never back: held where it is if it is too near already)
    const at = Math.max(from, Math.min(from + v * dt, limit));
    out.set(l.id, { at, v: dt > 0 ? (at - from) / dt : 0 });
    front = at;
  }
  return out;
}

/** Where a lamb that is to be taken lies off the rules' pick (tune level3actClaw.rest*). */
export interface RestNumbers {
  alongMin: number;
  alongMax: number;
  acrossMin: number;
  acrossMax: number;
  turn: number;
  /** Eased in over this many metres before it gets there. */
  within: number;
}

/** A number 0 .. 1 of its own for lamb `id` (one for each `salt`). */
function own(id: number, salt: number): number {
  return (((Math.imul(id + 1, 2654435761) ^ Math.imul(salt, 2246822519)) >>> 0) % 100003) / 100003;
}

/**
 * Where lamb `id` lies when it is at the rules' pick: `along` metres further along the trough
 * (less: short of it), `across` metres across it (positive: towards the claw's post), turned `turn`
 * radians. Each lamb its own (by its id), so the claw goes for each somewhere else. The picture
 * only: the rules have it at the pick.
 */
export function restSpot(id: number, n: RestNumbers): { along: number; across: number; turn: number } {
  return {
    along: n.alongMin + (n.alongMax - n.alongMin) * own(id, 1),
    across: n.acrossMin + (n.acrossMax - n.acrossMin) * own(id, 2),
    turn: n.turn * (2 * own(id, 3) - 1),
  };
}

/** How much of its rest spot a lamb at `s` (metres along the trough) has on its way to the pick at `pick`: 0 further back than `within`, 1 there and past it (smoothstep). */
export function restIn(s: number, pick: number, within: number): number {
  const k = Math.max(0, Math.min(1, 1 - (pick - s) / Math.max(1e-3, within)));
  return k * k * (3 - 2 * k);
}
