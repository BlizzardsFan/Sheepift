import type { Server } from 'node:http';

export const SUB: string;
export function serveGame(root: string, port: number): Promise<{ server: Server; log: string[]; url: string }>;
export function serveMock(port: number, gameUrl: string): Promise<{ server: Server; url: string }>;
