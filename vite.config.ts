import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
// (the builds for putting the game out: --mode release / testkit; nothing in any other)
import { releaseBuild } from './tools/release/vite-plugin.mjs';

// Ports: pass `--port <n>` on the command line, or set PORT (dev) / PREVIEW_PORT (preview).
// strictPort is on so a taken port fails loudly instead of moving to the next free one.
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', '');
  // Which sound-effect files a build takes (src/audio/found-sfx.ts): one format of each, mp3 by
  // default, so the build stays well under itch's 1000 files; SFX_FORMAT=ogg or both to change it.
  // The dev server and tests have both.
  const sfxFormat = command === 'build' ? (env.SFX_FORMAT || 'mp3') : 'both';
  if (!['mp3', 'ogg', 'both'].includes(sfxFormat)) throw new Error(`SFX_FORMAT must be mp3, ogg or both, not ${sfxFormat}`);
  const port = (name: string): number | undefined => {
    const n = Number(env[name]);
    return Number.isInteger(n) && n > 0 ? n : undefined;
  };
  return {
    base: './',
    plugins: [releaseBuild()],
    resolve: { alias: [{ find: /^\.\/found-sfx$/, replacement: decodeURIComponent(new URL(`./src/audio/found-sfx-${sfxFormat}.ts`, import.meta.url).pathname) }] },
    server: { port: port('PORT'), strictPort: true },
    preview: { port: port('PREVIEW_PORT'), strictPort: true },
    build: {
      // The game itself is about 1 MB minified (a third of it shader text), over Vite's 500 kB
      // warning line, and is all needed at the start: raise the line.
      chunkSizeWarningLimit: 1500,
      // three (about 620 kB) is a file of its own: it stays in the browser's cache when the game changes.
      rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/].*three[\\/]build/ }] } } },
      // Sounds stay files (both formats of each would be 200 kB of text in the script).
      assetsInlineLimit: (file) => (/\.(ogg|mp3)$/.test(file) ? false : undefined),
    },
    test: {
      include: ['tests/**/*.test.ts'],
      maxWorkers: 4,
    },
  };
});
