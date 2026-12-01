// A build with one format of each sound effect: .mp3 (every browser plays it). The keys switched off
// in src/audio/catalog.ts are left out (tests/audio-load-plan.test.ts keeps this list the same as those).
export const FOUND_SFX = import.meta.glob<string>(
  ['../assets/sfx/*.mp3', '!../assets/sfx/vac-sneeze.mp3', '!../assets/sfx/end-snore.mp3', '!../assets/sfx/end-rise.mp3', '!../assets/sfx/end-wind*.mp3'],
  { eager: true, query: '?url', import: 'default' },
);
