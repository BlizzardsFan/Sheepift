// How loud the player wants it, and how that is kept in the browser. No DOM (tests/ui-volume.test.ts).

export interface Volume {
  /** 0..1 */
  level: number;
  muted: boolean;
}

export const VOLUME_KEY = 'paper-pasture.sound.v1';
export const FULL: Volume = { level: 1, muted: false };
/** Below this there is nothing to hear. */
const NOTHING = 0.005;
/** A click on a loudspeaker dragged down to nothing brings it back to this. */
const BACK = 0.6;

const clamp = (v: number): number => Math.min(1, Math.max(0, v));

export const loudness = (v: Volume): number => (v.muted ? 0 : v.level);
export const silent = (v: Volume): boolean => loudness(v) < NOTHING;

/** A click: sound off, or on again. */
export function toggled(v: Volume): Volume {
  if (!silent(v)) return { ...v, muted: true };
  return { level: v.level < NOTHING ? BACK : v.level, muted: false };
}

/** Dragged: `from` when the hand went down, `up` the pixels it went up since, `length` those from nothing to full. */
export function dragged(from: Volume, up: number, length: number): Volume {
  const level = clamp((from.muted ? 0 : from.level) + up / Math.max(1, length));
  return level < NOTHING ? { level: from.level, muted: true } : { level: Math.round(level * 100) / 100, muted: false };
}

/** How many of the three arcs in front of the horn are there. */
export const arcs = (v: Volume): number => (silent(v) ? 0 : Math.min(3, 1 + Math.floor(loudness(v) * 2.999)));

export function readVolume(text: string | null): Volume {
  try {
    const v = JSON.parse(text ?? '') as Partial<Volume> | null;
    if (v && typeof v.level === 'number' && Number.isFinite(v.level)) return { level: clamp(v.level), muted: v.muted === true };
  } catch {
    // Nothing kept, or not by us.
  }
  return { ...FULL };
}

export const writeVolume = (v: Volume): string => JSON.stringify({ level: v.level, muted: v.muted });
