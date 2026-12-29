import { mixRaw, type AudioLookup, limiter } from '../engine/mix.ts';
import type { AudioClip, Pcm, Project } from '../engine/types.ts';
import { loudness, truePeak } from '../review/loudness.ts';

/** How loud a destination wants a film. `dialogue` measures the voices alone, as some streamers do. */
export interface Loud { target: number; within: number; peak: number; measure: 'program' | 'dialogue' }
/** What was done to the whole mix, to be done to each stem as well, so that the stems add up to the mix. */
export interface Shape { gain: number; down: Float32Array | null }
export interface Mastered { mix: Pcm; shape: Shape; loudness: number; peak: number; /** What `measure` heard. */ measured: number }

const db = (v: number) => 10 ** (v / 20);
const turned = (pcm: Pcm, s: Shape): Pcm => { for (const c of pcm.channels) for (let i = 0; i < c.length; i++) c[i] *= s.gain * (s.down ? s.down[i] : 1); return pcm; };
const isVoice = (c: AudioClip) => c.track === 'dialogue';

/** The whole mix at the loudness a destination asks for, with its peaks under the mark. */
export function master(p: Project, lookup: AudioLookup, want: Loud | null): Mastered {
  const raw = mixRaw(p, lookup), spoken = want?.measure === 'dialogue' && p.audio.some((c) => isVoice(c) && c.source.type !== 'silent') ? mixRaw(p, lookup, undefined, undefined, isVoice) : null;
  const first = loudness(spoken ?? raw), top = want ? db(want.peak - 0.4) : 0.72; let gain = want && Number.isFinite(first) ? db(want.target - first) : 1, best: Mastered | null = null;
  // Holding the peaks makes a film a little quieter, so it is measured again and turned up by what is missing.
  for (let round = 0; round < 4; round++) {
    const scaled = raw.channels.map((c) => c.map((v) => v * gain)), shape: Shape = { gain, down: limiter(scaled[0], scaled[1], top) };
    const mix = { sampleRate: raw.sampleRate, channels: scaled }; if (shape.down) for (const c of scaled) for (let i = 0; i < c.length; i++) c[i] *= shape.down[i];
    const whole = loudness(mix), measured = spoken ? loudness(turned({ sampleRate: spoken.sampleRate, channels: spoken.channels.map((c) => c.slice()) }, shape)) : whole;
    best = { mix, shape, loudness: whole, peak: truePeak(mix), measured };
    if (!want || !Number.isFinite(measured) || Math.abs(measured - want.target) < 0.1) break;
    gain *= db(Math.max(-6, Math.min(6, want.target - measured)));
  }
  return best!;
}

export interface Stem { id: string; name: string; pick(clip: AudioClip): boolean }
/** The parts a broadcaster asks for: voices, narration, music, effects, music and effects together, and every character alone. */
export function stems(p: Project, each = true): Stem[] {
  const who = p.characters.filter((c) => p.audio.some((a) => isVoice(a) && a.characterId === c.id)), told = p.audio.some((a) => isVoice(a) && !a.characterId), known = new Set(who.map((c) => c.id));
  const has = (f: (c: AudioClip) => boolean) => p.audio.some((c) => c.source.type !== 'silent' && f(c));
  const all: Stem[] = [
    { id: 'dialogue', name: 'Dialogue', pick: (c) => isVoice(c) && known.has(c.characterId ?? '') },
    { id: 'narration', name: 'Narration', pick: (c) => isVoice(c) && !known.has(c.characterId ?? '') },
    { id: 'music', name: 'Music', pick: (c) => c.track === 'music' },
    { id: 'effects', name: 'Effects', pick: (c) => c.track === 'sfx' },
    { id: 'm-and-e', name: 'Music and effects', pick: (c) => !isVoice(c) },
    { id: 'mix-minus-narration', name: 'Mix without narration', pick: (c) => !(isVoice(c) && !known.has(c.characterId ?? '')) },
    ...(each && who.length > 1 ? who.map((x) => ({ id: `voice-${x.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || x.id}`, name: `Voice of ${x.name}`, pick: (c: AudioClip) => isVoice(c) && c.characterId === x.id })) : []),
  ];
  const names = new Set<string>();
  return all.filter((s) => has(s.pick) && (s.id !== 'mix-minus-narration' || (told && known.size > 0))).map((s) => { let id = s.id; for (let i = 2; names.has(id); i++) id = `${s.id}-${i}`; names.add(id); return { ...s, id }; });
}
export const stem = (p: Project, lookup: AudioLookup, s: Stem, shape: Shape): Pcm => turned(mixRaw(p, lookup, undefined, undefined, s.pick), shape);

/** Sound that lasts as long as pictures at another rate: a film slowed to 23.976 has to slow its sound by the same thousandth. */
export function slowed(pcm: Pcm, by: number): Pcm {
  if (Math.abs(by - 1) < 1e-9) return pcm;
  const n = Math.round(pcm.channels[0].length * by), half = 16;
  return { sampleRate: pcm.sampleRate, channels: pcm.channels.map((c) => {
    const out = new Float32Array(n);
    // A windowed sinc, so that high notes stay clean. The steps between samples are looked up from 512 ready-made filters.
    const table = FILTERS ??= Array.from({ length: 513 }, (_, k) => { const d = k / 512, f = Float32Array.from({ length: half * 2 }, (_, j) => { const x = j - half + 1 - d, w = 0.42 + 0.5 * Math.cos((Math.PI * x) / half) + 0.08 * Math.cos((2 * Math.PI * x) / half); return (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; }); const sum = f.reduce((a, b) => a + b, 0); return f.map((v) => v / sum); });
    for (let i = 0; i < n; i++) { const pos = i / by, a = Math.floor(pos), f = table[Math.round((pos - a) * 512)]; let v = 0; for (let j = 0; j < f.length; j++) v += (c[a - half + 1 + j] ?? 0) * f[j]; out[i] = v; }
    return out;
  }) };
}
let FILTERS: Float32Array[] | undefined;

/** Silence before the film and a beep two seconds before it, so that picture and sound can be laid together by eye and ear. */
export function withLeader(pcm: Pcm, leader: { seconds: number; tone: number; pop: number | null }): Pcm {
  const rate = pcm.sampleRate, lead = Math.round(leader.seconds * rate); if (!lead) return pcm;
  return { sampleRate: rate, channels: pcm.channels.map((c) => {
    const out = new Float32Array(lead + c.length); out.set(c, lead);
    // Line-up tone at -20 dBFS, as SMPTE asks beside its bars.
    for (let i = 0; i < Math.min(lead, leader.tone * rate); i++) out[i] = 0.1 * Math.sin((2 * Math.PI * 1000 * i) / rate);
    if (leader.pop !== null) for (let i = 0, at = Math.round(leader.pop * rate), n = Math.round(rate / 24); i < n; i++) out[at + i] = 0.1 * Math.sin((2 * Math.PI * 1000 * i) / rate);
    return out;
  }) };
}

/** A 24-bit Broadcast Wave file. It knows its place on the clock, so a sound program can put it there by itself. */
export function toBroadcastWav(pcm: Pcm, o: { title: string; start: number; when: Date }): Uint8Array<ArrayBuffer> {
  const ch = pcm.channels.length, n = pcm.channels[0].length, bext = 602, data = n * ch * 3, bytes = new Uint8Array(12 + 8 + bext + 8 + 16 + 8 + data + (data & 1)), v = new DataView(bytes.buffer);
  const text = (at: number, s: string, max = s.length) => { for (let i = 0; i < Math.min(max, s.length); i++) bytes[at + i] = s.charCodeAt(i) < 127 ? s.charCodeAt(i) : 63; };
  text(0, 'RIFF'); v.setUint32(4, bytes.length - 8, true); text(8, 'WAVEbext'); v.setUint32(16, bext, true);
  const at = 20, iso = o.when.toISOString(), samples = Math.round(o.start * pcm.sampleRate);
  text(at, o.title, 256); text(at + 256, '2D Animation Studio', 32); text(at + 320, iso.slice(0, 10), 10); text(at + 330, iso.slice(11, 19), 8);
  v.setUint32(at + 338, samples >>> 0, true); v.setUint32(at + 342, Math.floor(samples / 2 ** 32), true); v.setUint16(at + 346, 1, true);
  const f = at + bext; text(f, 'fmt '); v.setUint32(f + 4, 16, true); v.setUint16(f + 8, 1, true); v.setUint16(f + 10, ch, true); v.setUint32(f + 12, pcm.sampleRate, true); v.setUint32(f + 16, pcm.sampleRate * ch * 3, true); v.setUint16(f + 20, ch * 3, true); v.setUint16(f + 22, 24, true);
  text(f + 24, 'data'); v.setUint32(f + 28, data, true);
  for (let i = 0, q = f + 32; i < n; i++) for (let c = 0; c < ch; c++, q += 3) { const x = Math.round(Math.max(-1, Math.min(1, pcm.channels[c][i])) * 8388607); bytes[q] = x; bytes[q + 1] = x >> 8; bytes[q + 2] = x >> 16; }
  return bytes;
}
