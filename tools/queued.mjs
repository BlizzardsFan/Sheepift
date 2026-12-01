// Runs the project's own tools for package.json's scripts:
//   node tools/queued.mjs <kind> <tool> [arguments] [then <tool> [arguments]] ...
// one after another, up to the first that fails. Where the machine has a queue for such jobs (a
// command named `heavy`) they wait their turn in it, as one job of that kind; anywhere else they
// just run. No shell in between: the same on every system.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const own = fileURLToPath(import.meta.url);
const root = dirname(dirname(own));
/** The package each tool is of. */
const PACKAGES = { tsc: 'typescript', vite: 'vite', vitest: 'vitest', playwright: '@playwright/test' };

/** The script behind a tool's command. */
function script(tool) {
  const name = PACKAGES[tool];
  if (!name) throw new Error(`queued.mjs: no tool named ${tool}`);
  const dir = join(root, 'node_modules', name);
  let bin;
  try {
    ({ bin } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')));
  } catch {
    throw new Error(`${name} is not installed: run pnpm install first`);
  }
  return join(dir, typeof bin === 'string' ? bin : bin[tool]);
}

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    const pass = (signal) => child.kill(signal);
    // (Ctrl-C reaches the tool by itself: wait for it to end)
    const wait = () => {};
    process.on('SIGINT', wait);
    process.on('SIGTERM', pass);
    process.on('SIGHUP', pass);
    const end = (code) => {
      process.off('SIGINT', wait);
      process.off('SIGTERM', pass);
      process.off('SIGHUP', pass);
      resolve(code);
    };
    child.on('error', (e) => {
      console.error(e.message);
      end(127);
    });
    child.on('exit', (code) => end(code ?? 1));
  });
}

/** Does the machine have the queue (and not something else of that name)? */
function hasQueue() {
  const r = spawnSync('heavy', ['help'], { encoding: 'utf8', timeout: 5000 });
  return !r.error && /heavy run </.test(r.stdout ?? '');
}

async function runAll(words) {
  const jobs = [[]];
  for (const w of words) {
    if (w === 'then') jobs.push([]);
    else jobs[jobs.length - 1].push(w);
  }
  for (const [tool, ...args] of jobs) {
    const code = await run(process.execPath, [script(tool), ...args]);
    if (code !== 0) return code;
  }
  return 0;
}

const [kind, ...words] = process.argv.slice(2);
if (words.length === 0) {
  console.error('node tools/queued.mjs <kind> <tool> [arguments] [then <tool> [arguments]] ...');
  process.exit(2);
}
try {
  const queue = kind !== 'now' && hasQueue();
  process.exitCode = queue ? await run('heavy', ['run', kind, '--', process.execPath, own, 'now', ...words]) : await runAll(words);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
