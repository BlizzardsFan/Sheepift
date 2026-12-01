import { parseParams } from '../dev/params';

/**
 * Is this page the title? The game opened as a player opens it (no level named, no developer
 * tool, not a test page) begins on the title; ?dev=title asks for it on any page. The ways
 * straight into a level stay as they were: ?dev=level1 / 2 / 3 (or any other ?dev= tool),
 * ?level=2 / 3, ?test=1, ?step.
 */
export function titleWanted(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  const p = parseParams(search);
  if (p.dev.has('title')) return true;
  if (p.dev.size > 0 || p.test || p.step) return false;
  return !new URLSearchParams(search).has('level');
}
