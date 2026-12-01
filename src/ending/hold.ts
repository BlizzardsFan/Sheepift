// The line stopped for the ending: from the moment the ending begins the third level's rules are
// not run any more (src/level3/index.ts asks lineStopped() every tick), so every belt, claw and
// truck stays where it was. Its own little module so the level does not load the ending to ask.
let stopped = false;

export function lineStopped(): boolean {
  return stopped;
}

export function stopLine(on = true): void {
  stopped = on;
}
