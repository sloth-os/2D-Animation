import { CAPTIONS, type CaptionStyle } from './captions.ts';
import type { Leader } from './leader.ts';
import type { Loud } from './sound.ts';

export type Pictures = 'prores' | 'prores4444' | 'h264';
export type CaptionKind = 'srt' | 'vtt' | 'imsc' | 'scc';
/** What one kind of buyer takes. Each number stands in the delivery documents named in docs/STUDIOS.md. */
export interface Destination {
  name: string; about: string; pictures: Pictures; rate: 'film' | 'ntsc' | 'pal'; loud: Loud; leader: Leader; captions: CaptionKind[]; style: CaptionStyle;
  stems: boolean; textless: boolean; height: number; /** Captions written into the picture as well. */ burnt: boolean; cut: boolean;
}
export const DESTINATIONS = {
  'tv-america': { name: 'Television, America', about: 'ProRes 422 HQ at 23.976, −24 LKFS, stems, a textless copy, SCC captions, bars and slate', pictures: 'prores', rate: 'ntsc', loud: { target: -24, within: 2, peak: -2, measure: 'program' }, leader: 'full', captions: ['scc', 'srt'], style: CAPTIONS.television, stems: true, textless: true, height: 1080, burnt: false, cut: false },
  'tv-europe': { name: 'Television, Europe', about: 'ProRes 422 HQ at 25, −23 LUFS (EBU R128), stems, a textless copy, timed text, slate', pictures: 'prores', rate: 'pal', loud: { target: -23, within: 0.5, peak: -1, measure: 'program' }, leader: 'slate', captions: ['imsc', 'srt'], style: CAPTIONS.streaming, stems: true, textless: true, height: 1080, burnt: false, cut: false },
  streaming: { name: 'Streaming service', about: 'ProRes 422 HQ at 23.976, voices at −27 LUFS, stems, a textless copy, IMSC 1.1 timed text', pictures: 'prores', rate: 'ntsc', loud: { target: -27, within: 2, peak: -2, measure: 'dialogue' }, leader: 'none', captions: ['imsc', 'srt'], style: CAPTIONS.streaming, stems: true, textless: true, height: 1080, burnt: false, cut: false },
  editing: { name: 'Editing room', about: 'ProRes 4444 with see-through paper, stems, and the cut for Premiere, Resolve and Avid', pictures: 'prores4444', rate: 'film', loud: { target: -23, within: 1, peak: -2, measure: 'program' }, leader: 'none', captions: ['srt'], style: CAPTIONS.web, stems: true, textless: false, height: 1080, burnt: false, cut: true },
  social: { name: 'Social and web', about: 'H.264 MP4 at −14 LUFS with the captions in the picture, and subtitles beside it', pictures: 'h264', rate: 'film', loud: { target: -14, within: 1, peak: -1, measure: 'program' }, leader: 'none', captions: ['srt', 'vtt'], style: CAPTIONS.web, stems: false, textless: false, height: 1080, burnt: true, cut: false },
} as const satisfies Record<string, Destination>;
export type DestinationId = keyof typeof DESTINATIONS;
export const destination = (id: string): Destination => { if (!Object.hasOwn(DESTINATIONS, id)) throw new Error(`There is no destination "${id}". There are: ${Object.keys(DESTINATIONS).join(', ')}.`); return DESTINATIONS[id as DestinationId]; };
