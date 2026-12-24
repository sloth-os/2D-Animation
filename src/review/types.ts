import type { Pcm } from '../engine/types.ts';

/** One picture on its way to a model or a report. */
export interface Picture { data: string; mimeType: string }
/** What drawing needs, in a browser and in Node alike. */
export interface Kit {
  canvas(width: number, height: number): { canvas: CanvasImageSource; ctx: CanvasRenderingContext2D };
  encode(canvas: CanvasImageSource, quality?: number): Promise<Picture>;
}
/** One moment of the film as the measuring sees it: small and in colour, and now and then finer and grey. */
export interface Glimpse { at: number; small: Uint8ClampedArray; fine?: { grey: Uint8Array; width: number; height: number } }
/** What a finished file says about itself. */
export interface FileFacts { container: string; bytes: number; video: string; pixels?: string; audio: string | null; audioSeconds?: number; channels?: number; /** The index comes first, so it plays before it is all there. */ quickStart?: boolean }
/** Anything that can be reviewed: the open film, or a finished file. */
export interface Source {
  name: string; width: number; height: number; fps: number; seconds: number;
  file: FileFacts | null;
  kit: Kit;
  small: { width: number; height: number };
  watch(o?: { signal?: AbortSignal; from?: number; to?: number }): AsyncIterable<Glimpse>;
  sound(): Promise<Pcm | null>;
  /** The picture at a moment, large. */
  picture(at: number): Promise<{ image: CanvasImageSource; width: number; height: number }>;
  close?(): void;
}

export type Level = 'blocker' | 'issue' | 'note';
export interface Finding {
  id: string; level: Level;
  /** Which check it came from. */
  kind: string;
  /** Seconds, or nothing when it is about the whole film. */
  at?: number; until?: number;
  /** Other moments with the same fault. */
  more?: number[];
  text: string; fix?: string;
  /** Measured by counting, or seen by a model looking at pictures. */
  source: 'measured' | 'seen';
  /** A model's fault that a second, closer look did not confirm. */
  unsure?: boolean;
  /** The person has seen it and is fine with it. */
  dismissed?: boolean;
  picture?: Picture;
}
export interface Review {
  format: '2d-animation-review'; version: 1;
  name: string; when: string; seconds: number; width: number; height: number; fps: number;
  file: FileFacts | null;
  findings: Finding[];
  /** What the film was meant to be, if someone said. */
  brief?: string;
  /** The start of every shot, in seconds. */
  shots: number[];
  sound: { loudness: number; peak: number } | null;
  /** What a model was shown, or why none was asked. */
  looked: { model: string; pictures: number; moments: number; /** Sheets whose answer could not be read. */ lost: number; cost?: number } | null;
  /** Checks that ran, so that "nothing found" says what was looked for. */
  checks: string[];
}
/** The small size every check works at: the long side is 192. */
export const smallSize = (width: number, height: number) => { const k = 192 / Math.max(width, height), even = (n: number) => Math.max(12, Math.round((n * k) / 2) * 2); return { width: even(width), height: even(height) }; };
export const fineSize = (width: number, height: number) => { const k = Math.min(1, 960 / Math.max(width, height)); return { width: Math.round(width * k), height: Math.round(height * k) }; };
/** The finer grey picture is taken this often. */
export const FINE_EVERY = 0.25;
export const clock = (t: number) => { const s = Math.round(Math.max(0, t) * 10) / 10, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
let count = 0;
export const finding = (f: Omit<Finding, 'id'>): Finding => ({ id: `f${(++count).toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...f });
