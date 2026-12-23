import { clamp, lerp } from './anim.ts';
import type { MouthCue, Pcm } from './types.ts';

const CUES_PER_SECOND = 15;

export function sampleMouth(cues: MouthCue[], t: number): { open: number; round: number } {
  let lo = 0, hi = cues.length - 1;
  if (t <= cues[0].t) return cues[0];
  if (t >= cues[hi].t) return cues[hi];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cues[mid].t <= t) lo = mid; else hi = mid; }
  const a = cues[lo], b = cues[hi], k = (t - a.t) / (b.t - a.t || 1);
  return { open: lerp(a.open, b.open, k), round: lerp(a.round, b.round, k) };
}

/** Mouth shapes from a recording: loudness opens the mouth, and a dull (low) sound rounds it. */
export function mouthFromAudio(pcm: Pcm): MouthCue[] {
  const data = pcm.channels[0], size = Math.max(1, Math.round(pcm.sampleRate / CUES_PER_SECOND)), raw: { rms: number; zc: number }[] = [];
  for (let i = 0; i < data.length; i += size) {
    let sum = 0, crossings = 0;
    const end = Math.min(i + size, data.length);
    for (let j = i; j < end; j++) { sum += data[j] * data[j]; if (j > i && data[j] >= 0 !== data[j - 1] >= 0) crossings++; }
    raw.push({ rms: Math.sqrt(sum / (end - i)), zc: (crossings * pcm.sampleRate) / (2 * (end - i)) });
  }
  // A loud passage, not the single loudest peak, sets the scale.
  const loud = [...raw].map((r) => r.rms).sort((a, b) => a - b)[Math.floor(raw.length * 0.92)] || 0;
  if (loud < 1e-4) return [{ t: 0, open: 0, round: 0 }];
  const cues = raw.map((r, i) => ({
    t: Math.round((i / CUES_PER_SECOND) * 1000) / 1000,
    open: Math.round(clamp((r.rms / loud - 0.12) * 1.1, 0, 1) * 100) / 100,
    round: Math.round(clamp(1 - (r.zc - 250) / 900, 0, 1) * 100) / 100,
  }));
  cues.push({ t: cues[cues.length - 1].t + 1 / CUES_PER_SECOND, open: 0, round: 0 });
  return cues;
}

const VOWELS: Record<string, [number, number]> = { a: [1, 0.2], e: [0.6, 0.05], i: [0.42, 0], o: [0.85, 1], u: [0.5, 1], y: [0.4, 0.1] };

/** Seconds a line takes to say at an easy pace. */
export function speechSeconds(text: string): number {
  const dense = (text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) ?? []).length;
  const words = text.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ').split(/\s+/).filter(Boolean).length;
  const pauses = (text.match(/[.!?…。！？]/g) ?? []).length * 0.25 + (text.match(/[,;:，、]/g) ?? []).length * 0.12;
  return Math.max(0.8, words / 2.6 + dense / 4.5 + pauses);
}

export interface TimedWord { text: string; start_seconds: number; end_seconds: number }

/** Mouth shapes from the words themselves, for a line with word timings, or with no recording at all. */
export function mouthFromText(text: string, seconds: number, words?: TimedWord[]): MouthCue[] {
  const timed = words?.length ? words : spread(text, seconds), cues: MouthCue[] = [{ t: 0, open: 0, round: 0 }];
  for (const word of timed) {
    const letters = [...word.text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')].filter((c) => /[\p{L}\p{N}]/u.test(c));
    if (!letters.length) continue;
    const length = word.end_seconds - word.start_seconds, step = length / letters.length;
    let last = -1;
    letters.forEach((letter, i) => {
      const t = word.start_seconds + (i + 0.5) * step;
      if (t - last < 0.05) return;
      last = t;
      const v = VOWELS[letter] ?? (/[mbp]/.test(letter) ? [0, 0] : /[a-z]/.test(letter) ? [0.25, letter === 'w' ? 1 : 0.2] : [i % 2 ? 0.75 : 0.45, (letter.charCodeAt(0) % 5) / 5]);
      cues.push({ t: Math.round(t * 1000) / 1000, open: v[0], round: v[1] });
    });
    cues.push({ t: Math.round((word.end_seconds + 0.02) * 1000) / 1000, open: 0.05, round: 0.2 });
  }
  cues.push({ t: Math.max(seconds, cues[cues.length - 1].t + 0.05), open: 0, round: 0 });
  return cues.sort((a, b) => a.t - b.t);
}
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
