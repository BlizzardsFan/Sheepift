Sound files are not included in the repository. The game runs silent without them.

Files placed here are picked up at build time: `<name>.ogg` (Opus) and / or `<name>.mp3`,
where the name is the sound's id (`snip`, `lift`, `paste`, `cancel`, `land`, `merge`, `shear`,
`tick`, and `baa1`, `baa2` ... for sounds with several takes). The first level's sounds are listed in
`src/audio/files.ts` (`LEVEL1_SOUNDS`), their levels in `src/config/tune.ts` (`sound`).
