import { lerp } from './anim.ts';
import { heardSounds, matchSounds, saySounds, type TimedWord } from './face/speech.ts';
import type { MouthCue, Pcm } from './types.ts';

export function sampleMouth(cues: MouthCue[], t: number): { open: number; round: number } {
  let lo = 0, hi = cues.length - 1;
  if (t <= cues[0].t) return cues[0];
  if (t >= cues[hi].t) return cues[hi];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cues[mid].t <= t) lo = mid; else hi = mid; }
  const a = cues[lo], b = cues[hi], k = (t - a.t) / (b.t - a.t || 1);
  return { open: lerp(a.open, b.open, k), round: lerp(a.round, b.round, k) };
}

/** Mouth shapes from a recording. With the words of it, each sound is put where it is heard. */
export function mouthFromAudio(pcm: Pcm, text?: string, lang?: string): MouthCue[] { return (text?.trim() && matchSounds(pcm, text, lang)) || heardSounds(pcm); }

/** Seconds a line takes to say at an easy pace. */
export function speechSeconds(text: string): number {
  const dense = (text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) ?? []).length;
  const words = text.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ').split(/\s+/).filter(Boolean).length;
  const pauses = (text.match(/[.!?…。！？]/g) ?? []).length * 0.25 + (text.match(/[,;:，、]/g) ?? []).length * 0.12;
  return Math.max(0.8, words / 2.6 + dense / 4.5 + pauses);
}

export type { TimedWord };
/** Mouth shapes from the words themselves, for a line with word timings, or with no recording at all. */
export const mouthFromText = (text: string, seconds: number, words?: TimedWord[], lang?: string): MouthCue[] => saySounds(words?.length ? words : spread(text, seconds), seconds, lang);
function spread(text: string, seconds: number): TimedWord[] {
  const words = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]|[^\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g) ?? [];
  const weight = words.map((w) => w.length + 1.5 + (/[.!?…。！？]$/.test(w) ? 5 : /[,;:]$/.test(w) ? 2.5 : 0));
  const total = weight.reduce((a, b) => a + b, 0) || 1;
  let at = 0;
  return words.map((w, i) => {
    const start = at, share = (weight[i] / total) * seconds;
    at += share;
    return { text: w, start_seconds: start, end_seconds: start + share * ((w.length + 0.5) / weight[i]) };
  });
}
