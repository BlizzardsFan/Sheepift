#!/usr/bin/env node
// Serves an unpacked game zip the way itch.io serves an HTML game: from a sub-folder
// (/html/1000001/), with names matched letter for letter (as on a Linux server, also on a Mac whose
// disk does not tell case apart), a folder's own address refused (403), nothing cached.
//
//   node tools/release/serve.mjs <folder> [--port 4277] [--mock-port 5297]
//
// With --mock-port, tools/itch-mock/index.html is served on that port too, the game in its frame
// (another port, so another origin, as on itch.io): http://127.0.0.1:<mock-port>/
import { createServer } from 'node:http';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUB = '/html/1000001/';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm',
};

/** Is `rel` (a/b/c.png) there under `root` with every name in exactly this case? */
function exactCase(root, rel) {
  let dir = root;
  for (const part of rel.split('/')) {
    if (!readdirSync(dir).includes(part)) return false;
    dir = join(dir, part);
  }
  return true;
}

export function serveGame(root, port) {
  root = resolve(root);
  const log = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    let path = decodeURIComponent(url.pathname);
    if (path === '/favicon.ico') return res.writeHead(204).end();
    if (!path.startsWith(SUB)) return res.writeHead(404).end();
    let rel = path.slice(SUB.length);
    if (rel === '') rel = 'index.html';
    const file = join(root, rel);
    let code = 200;
    if (rel.split('/').includes('..') || !exactCase(root, rel.replace(/\/$/, ''))) code = 404;
    else if (statSync(file).isDirectory()) code = 403;
    log.push(`${code} ${path}`);
    if (code !== 200) return res.writeHead(code).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ server, log, url: `http://127.0.0.1:${port}${SUB}` })));
}

export function serveMock(port, gameUrl) {
  const page = fileURLToPath(new URL('../itch-mock/index.html', import.meta.url));
  const server = createServer((req, res) => {
    if (req.url === '/favicon.ico') return res.writeHead(204).end();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(readFileSync(page, 'utf8').replace('GAME_URL', gameUrl));
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${port}/` })));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n, d) => {
    const i = args.indexOf(n);
    return i >= 0 ? Number(args[i + 1]) : d;
  };
  if (!args[0]) {
    console.error('node tools/release/serve.mjs <folder> [--port 4277] [--mock-port 5297]');
    process.exit(2);
  }
  const game = await serveGame(args[0], opt('--port', 4277));
  console.log(`game: ${game.url}`);
  if (args.includes('--mock-port')) console.log(`itch page: ${(await serveMock(opt('--mock-port', 5297), game.url)).url}`);
}
