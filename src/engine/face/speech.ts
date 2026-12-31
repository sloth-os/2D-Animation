import { tongueOf } from './tongues.ts';
import { clamp, lerp } from '../anim.ts';
import type { MouthCue, Pcm } from '../types.ts';
import { fit, type Look } from './look.ts';
import { isVowel, SOUNDS, soundsOf, type Said, type Sound } from './sounds.ts';

/** What speech does to a mouth. All of it is 0 for a mouth at rest. */
export interface Mouth { open: number; round: number; wide: number; press: number; bite: number; teeth: number; tongue: number; upper: number; lower: number }
export const QUIET: Mouth = { open: 0, round: 0, wide: 0, press: 0, bite: 0, teeth: 0, tongue: 0, upper: 0, lower: 0 };
const KEYS = Object.keys(QUIET) as (keyof Mouth)[];
/** Two sliders for a way of speaking: how much the jaw moves, and how much the lips do. 1 is usual. Mumbling is 0.4 and 0.4, a shout is 1.6 and 1.2. */
export interface Manner { jaw: number; lips: number }

const SHAPE: Record<Sound, Partial<Mouth>> = {
  rest: {}, M: { press: 1 }, F: { bite: 1, open: 0.16, upper: 0.25 }, TH: { open: 0.24, teeth: 0.25, tongue: 0.9, wide: 0.1 }, D: { open: 0.22, teeth: 0.45, tongue: 0.5, wide: 0.1 }, L: { open: 0.34, tongue: 0.62, wide: 0.05 }, S: { open: 0.2, teeth: 1, wide: 0.4, lower: 0.15 }, SH: { open: 0.26, teeth: 0.95, round: 0.6, wide: -0.35, upper: 0.2, lower: 0.25 },
  R: { open: 0.24, round: 0.45, wide: -0.3, teeth: 0.2 }, K: { open: 0.3 }, A: { open: 0.92, wide: 0.05, lower: 0.15 }, E: { open: 0.56, wide: 0.45, upper: 0.15 }, I: { open: 0.3, wide: 0.9, teeth: 0.4, upper: 0.15, lower: 0.1 }, O: { open: 0.66, round: 0.75, wide: -0.45 }, U: { open: 0.26, round: 1, wide: -0.85 }, W: { open: 0.12, round: 1, wide: -1 },
};
/** How much a sound asks for each side of the mouth. Sounds that the tongue makes leave the lips to their neighbours. */
const ASK: Record<Sound, { jaw: number; lips: number }> = { rest: { jaw: 0.8, lips: 0.5 }, M: { jaw: 0.6, lips: 0.35 }, F: { jaw: 0.7, lips: 0.3 }, TH: { jaw: 0.6, lips: 0.15 }, D: { jaw: 0.35, lips: 0.06 }, L: { jaw: 0.35, lips: 0.06 }, S: { jaw: 1.1, lips: 0.3 }, SH: { jaw: 1, lips: 1 }, R: { jaw: 0.4, lips: 0.5 }, K: { jaw: 0.25, lips: 0.05 }, A: { jaw: 1.2, lips: 0.6 }, E: { jaw: 1, lips: 0.8 }, I: { jaw: 1, lips: 1 }, O: { jaw: 1.1, lips: 1.3 }, U: { jaw: 1, lips: 1.6 }, W: { jaw: 0.9, lips: 1.7 } };
const LIPS = new Set<keyof Mouth>(['round', 'wide']), HARD = new Set<keyof Mouth>(['press', 'bite', 'tongue']);

/**
 * The mouth at a moment of a line, made from its sounds. Sounds run into one another as they do when people speak: lips go round before the
 * round sound comes, a T or a K keeps the lips of the vowel next to it, and quick vowels are never finished. But the lips always meet for
 * M, B and P and the lower lip always touches the teeth for F and V, for at least a whole picture, because that is what gives a bad dub away.
 */
export function mouthOf(cues: readonly MouthCue[], t: number, manner: Manner = { jaw: 1, lips: 1 }, fps = 24): Mouth {
  if (!cues.length) return QUIET; const n = cues.length; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cues[m].t <= t) lo = m; else hi = m - 1; }
  const sum = { ...QUIET }, all = { ...QUIET }; let meet = 0, teethOn = 0, hiss = 0; const least = Math.max(0.028, 0.62 / fps);
  for (let i = Math.max(0, lo - 5); i < Math.min(n, lo + 7); i++) {
    const c = cues[i], s = (c.s ?? 'rest') as Sound, a = c.t, b = i + 1 < n ? cues[i + 1].t : a + 0.08, away = t < a ? a - t : t > b ? t - b : 0; if (away > 0.45) continue; const shape = SHAPE[s], ask = ASK[s], k = c.k ?? 1, early = t < a, quick = isVowel(s) ? clamp((b - a) / 0.11, 0.45, 1) : 1;
    for (const q of KEYS) {
      const lips = LIPS.has(q), slow = lips && (shape.round ?? 0) > 0.5 ? (early ? 0.15 : 0.08) : lips ? 0.07 : 0.05, w = (HARD.has(q) ? 0.6 : lips ? ask.lips : ask.jaw) * Math.exp(-((away / slow) ** 1.5)); if (w < 1e-4) continue;
      const v = (shape[q] ?? 0) * (q === 'open' && isVowel(s) ? (0.45 + 0.55 * k) * (0.6 + 0.4 * quick) : 1); sum[q] += v * w; all[q] += w;
    }
    if (s === 'M' || s === 'F' || s === 'S') { const mid = (a + b) / 2, half = Math.max(least, (b - a) * 0.32), on = 1 - clamp((Math.abs(t - mid) - half) / 0.05, 0, 1), e = on * on * (3 - 2 * on); if (s === 'M') meet = Math.max(meet, e); else if (s === 'F') teethOn = Math.max(teethOn, e); else hiss = Math.max(hiss, e); }
  }
  const out = {} as Mouth; for (const q of KEYS) out[q] = all[q] > 1e-4 ? sum[q] / Math.max(all[q], q === 'open' ? 0.35 : 0.2) : 0;
  out.open = clamp(out.open * 1.14 * manner.jaw, 0, 1); for (const q of ['round', 'wide', 'upper', 'lower'] as const) out[q] = clamp(out[q] * manner.lips, -1, 1);
  if (hiss) { out.open = lerp(out.open, Math.min(out.open, 0.24), hiss); out.teeth = lerp(out.teeth, 1, hiss); } if (teethOn) { out.open = lerp(out.open, 0.14, teethOn); out.bite = Math.max(out.bite, teethOn); out.press *= 1 - teethOn; } if (meet) { out.open *= 1 - meet; out.press = Math.max(out.press, meet); out.bite *= 1 - meet; } out.press = meet; if (out.bite < 0.3) out.bite *= teethOn; return out;
}

/** A face that speaks keeps its feeling: a glad mouth stays glad, an angry one shows its teeth, and only the lips and jaw follow the words. */
export function spoken(l: Look, m: Mouth, much = 1): Look {
  if (!much) return l; const shut = clamp(m.press + m.bite * 0.8, 0, 1), gone = 1 - 0.5 * m.round * much - 0.25 * Math.max(0, -m.wide) * much, wild = clamp(l.open, 0, 1), hot = clamp(l.teeth * 0.5 + l.upper * 0.6, 0, 1);
  return fit({ ...l, open: lerp(l.open, clamp(m.open * (0.92 + 0.5 * wild + 0.15 * hot) + wild * 0.22 * (1 - shut) * Math.min(1, m.open * 3 + 0.2), 0, 1), much), jaw: l.jaw * (1 - 0.7 * shut) - 0, smile: l.smile * gone, smileBy: l.smileBy * gone, wide: clamp(l.wide * (1 - 0.6 * m.round) + m.wide * (l.smile > 0.3 && m.wide > 0 ? 0.6 : 0.9) * much, -1, 1), round: Math.max(l.round * (1 - much * 0.7), m.round * much), press: Math.max(l.press * (1 - Math.min(1, m.open * 5)), m.press * much), bite: Math.max(l.bite * (1 - much), m.bite * much), teeth: clamp(Math.max(m.teeth * much, l.teeth * (1 - Math.min(1, m.open * 1.6)) * (1 - shut)), 0, 1), tongue: Math.max(m.tongue * much, l.tongue * (1 - much)), upper: clamp(l.upper * (1 - shut) * 0.85 + m.upper * much, 0, 1), lower: clamp(l.lower * (1 - shut) * 0.8 + m.lower * much, -1, 1) });
}

const round3 = (v: number) => Math.round(v * 1000) / 1000, OLD = { open: (s: Sound, k = 1) => (s === 'M' || s === 'rest' ? 0 : round3((SHAPE[s].open ?? 0) * (isVowel(s) ? k : 1))), round: (s: Sound) => round3(SHAPE[s].round ?? 0) };
/** One sound of a line as it is kept in a film. `open` and `round` say the same to whatever knows no sounds. */
export const cueOf = (t: number, s: Sound, k = 1): MouthCue => ({ t: round3(t), open: OLD.open(s, k), round: OLD.round(s), s, ...(k !== 1 && { k: round3(k) }) });

export interface TimedWord { text: string; start_seconds: number; end_seconds: number }
/** Mouth shapes from the words, for a line with word timings, or with no recording at all. */
export function saySounds(timed: TimedWord[], seconds: number, lang?: string): MouthCue[] {
  const tongue = tongueOf(timed.map((w) => w.text).join(' '), lang);
  const cues: MouthCue[] = [cueOf(0, 'rest')]; const put = (c: MouthCue) => { const l = cues[cues.length - 1]; if (c.t <= l.t + 1e-4) cues[cues.length - 1] = { ...c, t: l.t }; else if (!(l.s === 'rest' && c.s === 'rest')) cues.push(c); };
  timed.forEach((w, i) => {
    const said = soundsOf(w.text, tongue); if (!said.length) return; const loud = /[!！]/.test(w.text) || (/^[^a-z]{3,}$/.test(w.text) && /[A-Z]{3}/.test(w.text)) ? 1.3 : 1, from = Math.max(w.start_seconds, 0), end = Math.max(from + 0.05, w.end_seconds), whole = said.reduce((a, q) => a + q.long, 0); let at = from;
    // The first and last sound of a word stand out, and more sounds than anyone could see are left out.
    const room = Math.max(2, Math.floor((end - from) / 0.045)), kept = said.length <= room ? said : said.filter((q, j) => q.s === 'M' || q.s === 'F' || j % Math.ceil(said.length / room) === 0); const all = kept === said ? whole : kept.reduce((a, q) => a + q.long, 0);
    for (const q of kept) { put(cueOf(at, q.s, q.k * loud)); at += (q.long / all) * (end - from); } const next = timed[i + 1]?.start_seconds ?? Infinity; if (next - end > 0.09) put(cueOf(end, 'rest'));
  });
  put(cueOf(Math.max(seconds, cues[cues.length - 1].t + 0.04), 'rest')); return cues;
}

/** One hundredth of a second of a recording. */
interface Slice { /** 0 to 1 of a loud passage. */ loud: number; /** Hiss against voice, 0 to 1. */ hiss: number; /** The two lowest tones of the mouth, or 0. */ f1: number; f2: number }
const HOP = 0.01;
/** Listens to a voice: how loud it is, how much it hisses, and the tones that tell how far the mouth is open and where the tongue is. */
export function hear(pcm: Pcm): Slice[] {
  const src = pcm.channels[0], rate = pcm.sampleRate, step = Math.max(1, Math.round(rate / 10500)), low = rate / step, n = Math.floor(src.length / step), d = new Float32Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let j = 0; j < step; j++) v += src[i * step + j]; d[i] = v / step; }
  const hop = rate * HOP, count = Math.max(1, Math.floor(src.length / hop)), out: Slice[] = [], win = Math.round(low * 0.026), P = 11, ham = Float32Array.from({ length: win }, (_, i) => 0.54 - 0.46 * Math.cos((i / (win - 1)) * Math.PI * 2)), x = new Float32Array(win), N = 72, cos = Array.from({ length: N }, (_, q) => { const w = ((150 + q * 50) / low) * Math.PI * 2; return Array.from({ length: P + 1 }, (_, i) => [Math.cos(w * i), Math.sin(w * i)] as const); });
  for (let f = 0; f < count; f++) {
    const a = Math.floor(f * hop), b = Math.min(src.length, Math.floor(a + hop * 1.6)); let sum = 0, sharp = 0; for (let i = a + 1; i < b; i++) { sum += src[i] * src[i]; const q = src[i] - src[i - 1]; sharp += q * q; } const rms = Math.sqrt(sum / Math.max(1, b - a)), hiss = sum > 0 ? Math.sqrt(sharp / sum) * (rate / 24000) : 0; let f1 = 0, f2 = 0;
    const mid = Math.floor(((f + 0.5) * hop) / step) - (win >> 1); if (rms > 1e-3 && hiss < 0.75) {
      for (let i = 0; i < win; i++) { const j = mid + i; x[i] = ((d[j] ?? 0) - 0.94 * (d[j - 1] ?? 0)) * ham[i]; } const r = new Float64Array(P + 1); for (let k = 0; k <= P; k++) { let v = 0; for (let i = k; i < win; i++) v += x[i] * x[i - k]; r[k] = v; }
      if (r[0] > 1e-9) { const c = new Float64Array(P + 1), was = new Float64Array(P + 1); c[0] = 1; let e = r[0] * 1.0001; for (let k = 1; k <= P; k++) { let g = r[k]; for (let j = 1; j < k; j++) g += c[j] * r[k - j]; const m = -g / e; was.set(c); for (let j = 1; j < k; j++) c[j] = was[j] + m * was[k - j]; c[k] = m; e *= 1 - m * m; if (e <= 0) break; }
        const s = cos.map((w) => { let re = 0, im = 0; for (let i = 0; i <= P; i++) { re += c[i] * w[i][0]; im += c[i] * w[i][1]; } return 1 / (re * re + im * im); }), peaks: number[] = []; for (let q = 1; q < N - 1; q++) if (s[q] > s[q - 1] && s[q] >= s[q + 1]) peaks.push(150 + q * 50 + 25 * ((s[q + 1] - s[q - 1]) / (2 * s[q] - s[q - 1] - s[q + 1] || 1))); f1 = peaks.find((p) => p > 200 && p < 1100) ?? 0; f2 = peaks.find((p) => p > Math.max(f1 + 180, 600) && p < 3200) ?? 0; } }
    out.push({ loud: rms, hiss: clamp((hiss - 0.35) / 0.65, 0, 1), f1, f2 });
  }
  const sorted = out.map((s) => s.loud).sort((p, q) => p - q), top = sorted[Math.floor(sorted.length * 0.93)] || 0; for (const s of out) { s.loud = top > 1e-4 ? clamp(s.loud / top, 0, 1.6) : 0; if (s.loud < 0.035) s.hiss = 0; }
  // Single wrong readings are dropped.
  const fix = (k: 'f1' | 'f2') => { const v = out.map((s) => s[k]); for (let i = 1; i + 1 < v.length; i++) out[i][k] = [v[i - 1], v[i], v[i + 1]].sort((p, q) => p - q)[1]; }; fix('f1'); fix('f2'); return out;
}
interface Voice { f1: [number, number]; f2: [number, number] }
/** The range of a voice. A child's tones lie higher than a giant's, so nothing is measured against fixed numbers. */
function rangeOf(all: Slice[]): Voice { const of = (k: 'f1' | 'f2', a: number, b: number): [number, number] => { const v = all.filter((s) => s.loud > 0.25 && s.f1 && s.f2).map((s) => s[k]).sort((p, q) => p - q); if (v.length < 12) return [a, b]; const lo = v[Math.floor(v.length * 0.08)], hi = v[Math.floor(v.length * 0.92)], half = Math.max((hi - lo) / 2, (b - a) * 0.36), m = (lo + hi) / 2; return [m - half, m + half]; }; return { f1: of('f1', 320, 780), f2: of('f2', 850, 2250) }; }
/** Where each vowel lies in that range: mouth open, and tongue forward. */
const PLACE: Partial<Record<Sound, [number, number]>> = { A: [0.95, 0.4], E: [0.6, 0.72], I: [0.1, 0.98], O: [0.5, 0.12], U: [0.1, 0.1], W: [0.08, 0.05], R: [0.35, 0.3], L: [0.25, 0.4] };
const spot = (s: Slice, v: Voice): [number, number] => [clamp((s.f1 - v.f1[0]) / (v.f1[1] - v.f1[0]), 0, 1), clamp((s.f2 - v.f2[0]) / (v.f2[1] - v.f2[0]), 0, 1)];

/** Mouth shapes from a recording alone, in any language: shut lips, hisses, and which vowel it is by its tones. */
export function heardSounds(pcm: Pcm): MouthCue[] {
  const all = hear(pcm), v = rangeOf(all); if (!all.some((s) => s.loud > 0)) return [cueOf(0, 'rest')]; const names = all.map((s, i): Sound => {
    if (s.loud < 0.07) return 'rest'; if (s.hiss > 0.55) return s.loud > 0.2 ? 'S' : 'F'; if (s.loud < 0.24) { let a = i, b = i; while (a > 0 && all[a].loud < 0.24) a--; while (b < all.length - 1 && all[b].loud < 0.24) b++; if (b - a > 16 || all[a].loud < 0.24 || all[b].loud < 0.24) return s.loud < 0.12 ? 'rest' : 'E'; const w = all.slice(b, b + 8).filter((q) => q.f2); return w.length > 4 && w[0].f2 < w[w.length - 1].f2 - 60 ? 'M' : 'D'; }
    if (!s.f1 || !s.f2) return 'E'; const [x, y] = spot(s, v); let best: Sound = 'A', far = 9; for (const q of ['A', 'E', 'I', 'O', 'U'] as Sound[]) { const [px, py] = PLACE[q]!, d = Math.hypot(x - px, (y - py) * 0.9); if (d < far) { far = d; best = q; } } return best;
  });
  // A dip between two loud places is lips or tongue that shut. Short bits join their longer neighbour.
  for (let i = 0; i < names.length; i++) if (names[i] === 'rest') { let j = i; while (j < names.length && names[j] === 'rest') j++; if (i > 0 && j < names.length && j - i <= 13) { const w = all.slice(j, j + 8).filter((q) => q.f2), lips = w.length > 4 && w[0].f2 < w[w.length - 1].f2 - 60; for (let q = i; q < j; q++) names[q] = lips ? 'M' : 'D'; } i = j; }
  const runs: { s: Sound; a: number; b: number }[] = []; names.forEach((s, i) => { const l = runs.at(-1); if (l && l.s === s) l.b = i + 1; else runs.push({ s, a: i, b: i + 1 }); }); for (let go = true; go; ) { go = false; for (let i = 0; i < runs.length; i++) { const r = runs[i]; if (r.b - r.a >= (r.s === 'M' ? 3 : 5) || runs.length < 2) continue; const p = runs[i - 1], q = runs[i + 1]; if (p && (!q || p.b - p.a >= q.b - q.a)) p.b = r.b; else q.a = r.a; runs.splice(i, 1); if (p && runs[i] && runs[i].s === p.s) { p.b = runs[i].b; runs.splice(i, 1); } go = true; break; } }
  const cues = runs.map((r) => { let k = 0; for (let i = r.a; i < r.b; i++) k = Math.max(k, all[i].loud); return cueOf(r.a * HOP, r.s, isVowel(r.s) ? clamp(0.35 + k * 0.7, 0.4, 1.35) : 1); }); if (cues[0].t > 0) cues.unshift(cueOf(0, 'rest')); if (cues.at(-1)!.s !== 'rest') cues.push(cueOf(all.length * HOP, 'rest')); return cues;
}

/** How badly a sound fits what is heard at a moment. */
function misfit(q: Sound, s: Slice, v: Voice): number {
  if (q === 'rest') return s.loud < 0.06 ? 0 : 0.35 + s.loud * 2.2; if (q === 'S' || q === 'SH') return 0.15 + (1 - s.hiss) * 1.3 + (s.loud < 0.04 ? 0.5 : 0); if (q === 'F' || q === 'TH') return 0.3 + (1 - s.hiss) * 0.35 + Math.max(0, s.loud - 0.45) * 1.1; if (q === 'M' || q === 'D' || q === 'K') return 0.18 + Math.max(0, s.loud - 0.2) * 1.3 + s.hiss * (q === 'M' ? 0.7 : 0.25);
  const quiet = Math.max(0, 0.35 - s.loud) * 2.4 + s.hiss * 1.5; if (!s.f1 || !s.f2) return quiet + 0.5; const [x, y] = spot(s, v), [px, py] = PLACE[q] ?? [0.4, 0.4]; return quiet + Math.hypot(x - px, y - py) * (isVowel(q) ? 0.75 : 0.45);
}
/** Puts the sounds of known words where they are heard in the recording. Words give the shapes, the voice gives the time. */
export function matchSounds(pcm: Pcm, text: string, lang?: string): MouthCue[] | null {
  const tongue = tongueOf(text, lang), words = split(text), said: Said[] = [{ s: 'rest', long: 1, k: 1 }]; for (const w of words) { const read = soundsOf(w, tongue), s: Said[] = read.length && read.every((q) => q.any) ? [{ s: 'A', long: 2.6, k: 1, any: true }] : read; if (s.length) said.push(...s, { s: 'rest', long: 1, k: 1 }); } if (said.length < 3) return null; const all = hear(pcm), v = rangeOf(all), N = all.length, S = said.length; if (N < S * 1.3 || N * S > 4e7 || !all.some((s) => s.loud > 0)) return null;
  // The cheapest way through: each picture of the sound either stays with a sound or goes on to the next, and rests may be skipped.
  let now = new Float32Array(S).fill(1e9); const from = new Uint8Array(N * S), voiced = all.filter((s) => s.loud > 0.06).length, usual = Math.max(3, voiced / said.reduce((a, q) => a + (q.s === 'rest' ? 0 : q.long), 0)); let long = new Float32Array(S);
  const guess = said.some((q) => q.any) ? all.map((s) => 0.12 + Math.min(...(['A', 'I', 'U', 'E', 'O', 'S', 'D'] as const).map((q) => misfit(q, s, v)))) : [], heard = guess.length ? heardSounds(pcm) : [];
  now[0] = 0; for (let i = 0; i < N; i++) { const next = new Float32Array(S).fill(1e9), l2 = new Float32Array(S), slice = all[i]; for (let j = 0; j < S; j++) { if (j > i * 2 + 2) break; const q = said[j], cost = q.any ? guess[i] : misfit(q.s, slice, v), over = q.s === 'rest' ? 0 : long[j] > usual * q.long * 2.2 ? 0.25 : long[j] > usual * q.long * 1.4 ? 0.08 : 0; let best = now[j] + over, how = 0; const leave = (z: number) => now[z] + (said[z].s !== 'rest' && long[z] < Math.max(2, usual * said[z].long * 0.45) ? 0.7 : 0.02); if (j > 0) { const c = leave(j - 1); if (c < best) { best = c; how = 1; } } if (j > 1 && said[j - 1].s === 'rest') { const c = leave(j - 2); if (c < best) { best = c; how = 2; } } next[j] = best + cost; l2[j] = how ? 1 : long[j] + 1; from[i * S + j] = how; } now = next; long = l2; }
  let j = now[S - 1] <= now[S - 2] ? S - 1 : S - 2; const start = new Int32Array(S).fill(-1), loud = new Float32Array(S); for (let i = N - 1; i >= 0; i--) { start[j] = i; loud[j] = Math.max(loud[j], all[i].loud); j -= from[i * S + j]; } const cues: MouthCue[] = []; said.forEach((q, i) => { if (start[i] < 0) return; if (q.any) { const from = start[i] * HOP, next = start.find((z, k) => k > i && z >= 0), to = next === undefined ? N * HOP : next * HOP, first = heard.filter((c) => c.t <= from && c.s !== 'rest').at(-1); if (first && !heard.some((c) => c.t > from && c.t < from + 0.05)) cues.push({ ...first, t: Math.round(from * 1000) / 1000 }); for (const c of heard) if (c.t > from && c.t < to - 0.03 && c.t > (cues.at(-1)?.t ?? -1)) cues.push(c); return; } const c = cueOf(start[i] * HOP, q.s, isVowel(q.s) ? clamp((0.45 + loud[i] * 0.6) * (q.k < 1 ? 0.75 : 1), 0.35, 1.35) : 1), l = cues.at(-1); if (l && l.s === 'rest' && c.s === 'rest') return; if (l && c.t <= l.t) return; cues.push(c); }); if (cues[0]?.t !== 0) cues.unshift(cueOf(0, 'rest')); if (cues.at(-1)!.s !== 'rest') cues.push(cueOf(N * HOP, 'rest')); return cues;
}
const split = (text: string) => text.match(/[\u3040-\u30ff]+|[\u3400-\u9fff]|[\uac00-\ud7af]+|[^\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g) ?? [];
export const isSound = (s: unknown): s is Sound => SOUNDS.includes(s as Sound);
