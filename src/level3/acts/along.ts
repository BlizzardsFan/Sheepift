// Where along a line's belt (metres, as the rules' sheep have it) the big machines' moments are:
// where the bare sheep is seen again out of the rollers, and the canning machine's door.
import { LAYOUT } from '../layout';

/** Where a bare sheep is seen again on line `line`: `share` of the way from the rollers' tray to the next. */
export function revealAlong(line: number, share: number): number {
  const l = LAYOUT.lines[line];
  // (the trays are as far apart as from the rollers' to the next: half the way to the canning machine's)
  const pitch = (l.machines.canner - l.machines.rollers) / 2;
  return l.machines.rollers + share * pitch;
}

/** The canning machine's door on line `line`: `doorAt` m before the machine's middle (it stands past its own tray). */
export function doorAlong(line: number, doorAt: number): number {
  const l = LAYOUT.lines[line];
  return l.machines.canner + (l.stands?.canner ?? 0) - doorAt;
}
