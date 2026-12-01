// A build with one format of each sound effect: .ogg (Opus; not every Safari plays it). The keys switched
// off in src/audio/catalog.ts are left out (tests/audio-load-plan.test.ts keeps this list the same as those).
export const FOUND_SFX = import.meta.glob<string>(
  ['../assets/sfx/*.ogg', '!../assets/sfx/vac-sneeze.ogg', '!../assets/sfx/end-snore.ogg', '!../assets/sfx/end-rise.ogg', '!../assets/sfx/end-wind*.ogg'],
  { eager: true, query: '?url', import: 'default' },
);
