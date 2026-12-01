// Was this page opened as a level by its developer name (?dev=level1 / level2 / level3), rather than
// as the game itself goes (no ?dev=, ?level=2 / 3; src/levels/rules.ts)? Only such a page has the
// level's own panel for trying it.
import { parseParams } from '../dev/params';

export function levelByDevName(search = window.location.search): boolean {
  const dev = parseParams(search).dev;
  return dev.has('level1') || dev.has('level2') || dev.has('level3');
}
