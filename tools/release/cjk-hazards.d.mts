export interface CjkHazard { file?: string; kind: string; text: string; line: number; ctx: string }
export function scanCode(src: string, file?: string): Promise<CjkHazard[]>;
export function scanSrc(root: string): Promise<CjkHazard[]>;
