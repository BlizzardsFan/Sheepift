// How loud the player wants the sounds and the music: one setting for the whole game, kept in this
// browser. The first level's loudspeaker (src/ui/speaker.ts) and the menu's sliders (src/menu/**)
// both set it; the player (src/audio/index.ts) and, once there is music, the music read it.
import { loudness, readVolume, VOLUME_KEY, writeVolume } from '../ui/volume';
import type { Volume } from '../ui/volume';

/** Where the music's volume is kept. */
export const MUSIC_KEY = 'sheepift.music';
/** The music's volume until the player sets one (first value, nobody has set it: as loud as the sounds are by default). */
export const MUSIC_START = 1;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, text: string): void => {
  try {
    localStorage.setItem(key, text);
  } catch {
    // (a browser that keeps nothing: as it starts, next time)
  }
};

const keptMusic = (): number => {
  const n = Number(read(MUSIC_KEY));
  return read(MUSIC_KEY) !== null && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : MUSIC_START;
};
let sfx: Volume = readVolume(read(VOLUME_KEY));
let music = keptMusic();
const sfxFns = new Set<(v: Volume) => void>();
const musicFns = new Set<(n: number) => void>();

/** The sounds' volume (level and whether it is off). */
export function sfxVolume(): Volume {
  return sfx;
}
/** 0..1, 0 while it is off. */
export function sfxLoud(): number {
  return loudness(sfx);
}
/** Set it (`keep`: also into the browser; a drag keeps it once, when let go). */
export function setSfxVolume(v: Volume, keep = true): void {
  sfx = { level: Math.min(1, Math.max(0, v.level)), muted: v.muted };
  if (keep) write(VOLUME_KEY, writeVolume(sfx));
  for (const fn of [...sfxFns]) fn(sfx);
}
export function onSfxVolume(fn: (v: Volume) => void): () => void {
  sfxFns.add(fn);
  return () => void sfxFns.delete(fn);
}

/** The music's volume, 0..1: the master the music is to go through. */
export function musicVolume(): number {
  return music;
}
export function setMusicVolume(n: number, keep = true): void {
  music = Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
  if (keep) write(MUSIC_KEY, String(music));
  for (const fn of [...musicFns]) fn(music);
}
/** Read both kept volumes again (a level built ahead in one page, now shown: the player may have set them meanwhile on the level before). */
export function rereadVolumes(): void {
  const v = readVolume(read(VOLUME_KEY));
  if (v.level !== sfx.level || v.muted !== sfx.muted) setSfxVolume(v, false);
  const m = keptMusic();
  if (m !== music) setMusicVolume(m, false);
}
export function onMusicVolume(fn: (n: number) => void): () => void {
  musicFns.add(fn);
  return () => void musicFns.delete(fn);
}
