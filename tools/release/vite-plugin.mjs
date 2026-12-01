// The two builds made for putting the game out (vite.config.ts adds this plugin; it does nothing in
// any other build, in the dev server or in tests):
//
//   vite build --mode release   (npm run build:release)  the build players get, into dist-release/
//   vite build --mode testkit   (npm run build:testkit)  the same, but with window.__game and the
//                                                        ?dev= / ?test= tools, into dist-testkit/;
//                                                        for automated tests only, never put out
//
// Both: no console.* calls, no source maps, file names that are only a hash (no source file names),
// and the sound files without their tags (the encoder's name: only the tag is taken off, not a byte
// of the sound), and THIRD-PARTY-NOTICES.txt beside index.html (./THIRD-PARTY-NOTICES.txt: the
// copyright lines and licence of the code from others that is in the game, and nothing else).
// The models' content label (asset.extras.AIGC in the GLB files) stays in: GLB_LABEL=strip is the
// switch for taking it off, but that way is not written yet (the build stops if asked for it).
// The release build besides: the developer tools are not in it at all (not hidden): src/dev/index.ts
// and the levels' panels are replaced by modules that do only what the game needs, window.__game is
// the constant undefined (so the code that fills it falls away), and src/boot.ts takes every developer
// parameter off the address before the game reads it (src/release/player-url.ts).
//
// This plugin only takes things away: it never rewrites a string of the game's code or data.
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, sep } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(dirname(HERE));
const posix = (p) => p.split('?')[0].split(sep).join('/');
const SRC = `${posix(ROOT)}/src/`;

/** Modules the release build takes in place of these (path under src/ -> the stand-in's code). */
export const STAND_INS = {
  'dev/index.ts': `export { installDev } from ${JSON.stringify(`${SRC}release/game-only.ts`)};`,
  'level1/panel.ts': 'export function installLevel1Panel() {}',
  'level1/log.ts': 'export function installLevel1Log() {}',
  'level2/panel.ts': 'export function installLevel2Panel() {}',
  'level3/panel.ts': 'export function installLevel3Panel() { return { step() {} }; }',
  'level3/acts/page.ts': 'export function installLevel3Acts() {}',
  // (the first level's play record in words, for the developer tools: none in the build players get)
  'dev/level-log-words.ts': "export function logWords() { return ''; }",
};

/** Where each build goes. */
export const OUT_DIRS = { release: 'dist-release', testkit: 'dist-testkit' };

export function releaseBuild() {
  let mode = '';
  let outDir = '';
  return {
    name: 'release-build',
    apply: 'build',
    config(_config, env) {
      mode = env.mode;
      if (!(mode in OUT_DIRS)) return;
      const label = process.env.GLB_LABEL || 'keep';
      if (label !== 'keep') throw new Error(`GLB_LABEL=${label}: only keep is written so far (taking the label off the models is not)`);
      return {
        define: mode === 'release' ? { 'window.__game': 'undefined' } : {},
        build: {
          // (RELEASE_OUT=<folder>: another folder, so a build being played from the usual one is left alone)
          outDir: process.env.RELEASE_OUT || OUT_DIRS[mode],
          emptyOutDir: true,
          sourcemap: false,
          rolldownOptions: {
            output: {
              minify: { compress: { dropConsole: true } },
              entryFileNames: 'assets/[hash].js',
              chunkFileNames: 'assets/[hash].js',
              assetFileNames: 'assets/[hash][extname]',
            },
          },
        },
      };
    },
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      if (!(mode in OUT_DIRS)) return;
      copyFileSync(join(HERE, 'THIRD-PARTY-NOTICES.txt'), join(outDir, 'THIRD-PARTY-NOTICES.txt'));
      let n = 0;
      for (const f of filesUnder(outDir)) {
        if (!f.endsWith('.mp3')) continue;
        const b = readFileSync(f);
        const bare = mp3WithoutTags(b);
        if (bare.length !== b.length) {
          writeFileSync(f, bare);
          n++;
        }
      }
      this.info?.(`sound tags taken off ${n} mp3 files`);
    },
    load(id) {
      if (mode !== 'release') return;
      const file = posix(id);
      if (!file.startsWith(SRC)) return;
      const code = STAND_INS[file.slice(SRC.length)];
      return code === undefined ? undefined : { code, moduleType: 'js' };
    },
  };
}


function filesUnder(dir) {
  const out = [];
  (function rec(d) {
    for (const ent of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, ent.name);
      if (ent.isDirectory()) rec(p);
      else out.push(p);
    }
  })(dir);
  return out;
}

/** An mp3 without its ID3v2 tag at the start and ID3v1 tag at the end (the frames as they were). */
export function mp3WithoutTags(b) {
  let start = 0;
  if (b.length >= 10 && b.toString('latin1', 0, 3) === 'ID3') {
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    start = 10 + size + (b[5] & 0x10 ? 10 : 0);
  }
  let end = b.length;
  if (end - start > 128 && b.toString('latin1', end - 128, end - 125) === 'TAG') end -= 128;
  return start === 0 && end === b.length ? b : b.subarray(start, end);
}
