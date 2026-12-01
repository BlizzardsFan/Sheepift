import type { Plugin } from 'vite';

export const STAND_INS: Readonly<Record<string, string>>;
export const OUT_DIRS: Readonly<Record<'release' | 'testkit', string>>;
export function releaseBuild(): Plugin;
export function mp3WithoutTags(b: Buffer): Buffer;
