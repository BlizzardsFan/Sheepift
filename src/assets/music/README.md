Music files are not included in the repository. The game runs without music when they are missing.

Files placed here are picked up at build time: `<name>.ogg` (Opus) and / or `<name>.mp3`, where the
name is the piece's id. Each level's pieces and their order are listed in `src/audio/music-tracks.ts`
(`MUSIC_ORDER`); how loud and how they follow one another is in `src/config/tune.ts` (`music`).
