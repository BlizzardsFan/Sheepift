// The sound files there are, both formats (the dev server and tests; a build takes the one that
// vite.config.ts names, SFX_FORMAT). Switched-off keys stay here: the board (?sfx=board) still plays them.
export const FOUND_SFX = import.meta.glob<string>('../assets/sfx/*.{ogg,mp3}', { eager: true, query: '?url', import: 'default' });
