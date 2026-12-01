// Counts every error and warning the page produces from the moment this module loads:
// window 'error', 'unhandledrejection', console.error and console.warn. Tests read it as
// __game.errors and expect 0 / 0. Installed by early.ts, before the scene is built.

export type ProblemKind = 'error' | 'rejection' | 'console.error' | 'console.warn';

export interface Problem {
  kind: ProblemKind;
  text: string;
}

export interface ErrorLog {
  /** errors + warnings */
  readonly count: number;
  /** window errors, unhandled rejections and console.error */
  readonly errors: number;
  /** console.warn */
  readonly warnings: number;
  /** Everything, in order (each text cut to 2000 characters). */
  readonly items: readonly Problem[];
}

const items: Problem[] = [];
let installed = false;

function text(args: unknown[]): string {
  return args
    .map((a) => {
      if (a instanceof Error) return a.stack ?? `${a.name}: ${a.message}`;
      if (typeof a === 'string') return a;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ')
    .slice(0, 2000);
}

export const errorLog: ErrorLog = {
  get count() {
    return items.length;
  },
  get errors() {
    return items.filter((p) => p.kind !== 'console.warn').length;
  },
  get warnings() {
    return items.filter((p) => p.kind === 'console.warn').length;
  },
  get items() {
    return items.slice();
  },
};

export function installErrorLog(): void {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (e) => {
    items.push({ kind: 'error', text: text([e.error ?? e.message]) });
  });
  window.addEventListener('unhandledrejection', (e) => {
    items.push({ kind: 'rejection', text: text([e.reason]) });
  });
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = (...args: unknown[]) => {
    items.push({ kind: 'console.error', text: text(args) });
    origError(...args);
  };
  console.warn = (...args: unknown[]) => {
    items.push({ kind: 'console.warn', text: text(args) });
    origWarn(...args);
  };
}
