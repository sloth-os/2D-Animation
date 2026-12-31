import { clamp } from './anim.ts';
import { clipStart, filmLength, spans } from './film.ts';
import { makeHits } from './physics/hits.ts';
import { makeMusic, makeSfx, RATE } from './synth.ts';
import type { AudioClip, Pcm, Project } from './types.ts';

/** Decoded recordings by asset id. A clip whose recording is absent stays silent. */
export type AudioLookup = (assetId: string) => Pcm | null;

const cache = new Map<string, Pcm>(), struck = new WeakMap<object, Pcm>();
/** The sound behind a clip. Synthesised sound is cached: it depends only on its name, seed and length. */
export function clipPcm(clip: AudioClip, fps: number, lookup: AudioLookup): Pcm | null {
  const s = clip.source;
  if (s.type === 'silent') return null;
  if (s.type === 'asset') return lookup(s.assetId);
  if (s.type === 'hits') { let pcm = struck.get(s); if (!pcm) { pcm = makeHits(s, clip.duration / fps + clip.offset + 0.1); struck.set(s, pcm); } return pcm; }
  const seconds = Math.ceil(clip.duration / fps + clip.offset), key = s.type === 'sfx' ? `s:${s.name}:${s.seed}` : `m:${s.mood}:${s.seed}:${seconds}`;
  let pcm = cache.get(key);
  if (!pcm) {
    pcm = s.type === 'sfx' ? makeSfx(s.name, s.seed) : makeMusic(s.mood, s.seed, seconds);
    if (cache.size > 40) cache.delete(cache.keys().next().value!);
    cache.set(key, pcm);
  }
  return pcm;
}

/**
 * Holds the loudest moments just under the top, so that a film can be loud without crackling. It looks 5 ms ahead,
 * turns both sides down together before a peak arrives, and lets go again within a tenth of a second. The answer is how
 * much every sample is turned down, or null when nothing has to be: stems are turned down by the same, so they still add up.
 */
export function limiter(left: Float32Array, right: Float32Array, top: number): Float32Array | null {
  const n = left.length, ahead = Math.round(RATE * 0.005), free = 1 - Math.exp(-1 / (RATE * 0.06));
  let loud = false; for (let i = 0; i < n && !loud; i++) loud = Math.abs(left[i]) > top || Math.abs(right[i]) > top; if (!loud) return null;
  // The smallest gain that any sample of the next 5 ms needs, and the average of the last 5 ms of that: it is down in time, and moves smoothly.
  // A loudspeaker draws a curve through the samples, which can rise above them: the middle between two is looked at too.
  const high = (c: Float32Array, i: number) => Math.max(Math.abs(c[i]), i > 0 && i + 2 < n ? Math.abs(9 * (c[i] + c[i + 1]) - c[i - 1] - c[i + 2]) / 16 : 0);
  const need = (i: number) => (i < n ? Math.min(1, top / Math.max(1e-9, high(left, i), high(right, i))) : 1), size = ahead + 1, out = new Float32Array(n);
  const queue = new Int32Array(size + 1), values = new Float32Array(size + 1), last = new Float32Array(size).fill(1); let head = 0, tail = 0, sum = size, held = 1;
  const push = (i: number) => { const v = need(i); while (tail !== head && values[(tail + size) % (size + 1)] >= v) tail = (tail + size) % (size + 1); queue[tail] = i; values[tail] = v; tail = (tail + 1) % (size + 1); };
  for (let i = 0; i < ahead; i++) push(i);
  for (let i = 0; i < n; i++) {
    push(i + ahead); while (queue[head] < i) head = (head + 1) % (size + 1);
    const least = values[head]; held = least < held ? least : held + (least - held) * free;
    const at = i % size; sum += held - last[at]; last[at] = held; out[i] = Math.min(1, sum / size);
  }
  return out;
}
/** Mix a stretch of the film (frames) to 48 kHz stereo. Music steps back while someone speaks. */
export function mixdown(project: Project, lookup: AudioLookup, from = 0, to = filmLength(project)): Pcm {
  const pcm = mixRaw(project, lookup, from, to), [left, right] = pcm.channels, down = limiter(left, right, 0.72), hold = (v: number) => Math.max(-0.84, Math.min(0.84, v));
  if (down) for (let i = 0; i < left.length; i++) { left[i] = hold(left[i] * down[i]); right[i] = hold(right[i] * down[i]); }
  return pcm;
}
/** The same before its peaks are held, of all clips or of some: a stem steps back where the whole mix does. */
export function mixRaw(project: Project, lookup: AudioLookup, from = 0, to = filmLength(project), pick?: (clip: AudioClip) => boolean): Pcm {
  const fps = project.fps, n = Math.max(1, Math.round(((to - from) / fps) * RATE)), left = new Float32Array(n), right = new Float32Array(n);
  const all = spans(project);
  const placed = project.audio.flatMap((clip) => { const at = clipStart(project, clip, all); return at === null ? [] : [{ clip, at }]; });
  const speech = placed.filter((p) => p.clip.track === 'dialogue' && p.clip.source.type !== 'silent').map((p) => [p.at / fps, (p.at + p.clip.duration) / fps]);
  // Music, and noises that go on such as rain, give way while somebody speaks.
  const duck = (t: number) => {
    let k = 0;
    for (const [a, b] of speech) k = Math.max(k, clamp(Math.min((t - a + 0.25) / 0.25, (b + 0.4 - t) / 0.4), 0, 1));
    return 1 - 0.6 * k;
  };
  for (const { clip, at } of placed) {
    if (pick && !pick(clip)) continue;
    const pcm = clipPcm(clip, fps, lookup);
    if (!pcm || !pcm.channels[0]?.length) continue;
    const start = Math.round(((at - from) / fps) * RATE), length = Math.round((clip.duration / fps) * RATE);
    const l = pcm.channels[0], r = pcm.channels[1] ?? l, ratio = pcm.sampleRate / RATE, skip = clip.offset * pcm.sampleRate;
    const fadeIn = (clip.fadeIn / fps) * RATE, fadeOut = (clip.fadeOut / fps) * RATE, under = speech.length > 0 && (clip.track === 'music' || (clip.loop && clip.track !== 'dialogue'));
    let gain = 1;
    for (let i = Math.max(0, -start); i < length && start + i < n; i++) {
      let pos = skip + i * ratio;
      if (clip.loop) pos %= l.length; else if (pos >= l.length - 1) break;
      const a = Math.floor(pos), k = pos - a, b = a + 1 < l.length ? a + 1 : clip.loop ? 0 : a;
      if (under && (i & 255) === 0 || i === Math.max(0, -start)) gain = clip.volume * (under ? duck(from / fps + (start + i) / RATE) : 1);
      let v = gain;
      if (i < fadeIn) v *= i / fadeIn;
      if (length - i < fadeOut) v *= (length - i) / fadeOut;
      left[start + i] += (l[a] + (l[b] - l[a]) * k) * v;
      right[start + i] += (r[a] + (r[b] - r[a]) * k) * v;
    }
  }
  return { sampleRate: RATE, channels: [left, right] };
}

/**
 * How much to turn a voice up or down, so that every voice in a film is about as loud: recordings and speech models differ
 * by ten decibels and more. Only the loud half of the words counts, not the pauses.
 */
export function voiceLevel(pcm: Pcm): number {
  const x = pcm.channels[0], size = Math.round(pcm.sampleRate * 0.05), power: number[] = [];
  for (let i = 0; i + size <= x.length; i += size) { let sum = 0; for (let j = i; j < i + size; j++) sum += x[j] * x[j]; power.push(sum / size); }
  const loudest = power.reduce((a, b) => Math.max(a, b), 0), words = power.filter((v) => v > loudest / 100);
  if (loudest < 1e-7) return 1;
  return Math.round(clamp(0.11 / Math.sqrt(words.reduce((a, b) => a + b, 0) / words.length), 0.3, 4) * 100) / 100;
}

export function toWav(pcm: Pcm): Uint8Array<ArrayBuffer> {
  const ch = pcm.channels.length, n = pcm.channels[0].length, bytes = new Uint8Array(44 + n * ch * 2), v = new DataView(bytes.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, ch, true); v.setUint32(24, pcm.sampleRate, true); v.setUint32(28, pcm.sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, n * ch * 2, true);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) v.setInt16(o, Math.round(clamp(pcm.channels[c][i], -1, 1) * 32767), true);
  return bytes;
}
/** Read 16-bit PCM WAV: enough for our own files in Node, where there is no audio decoder. */
export function fromWav(bytes: Uint8Array): Pcm | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let rate = 0, ch = 0, bits = 0, format = 0;
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = v.getUint32(at + 4, true), body = at + 8;
    if (tag(at) === 'fmt ') { format = v.getUint16(body, true); ch = v.getUint16(body + 2, true); rate = v.getUint32(body + 4, true); bits = v.getUint16(body + 14, true); }
    if (tag(at) === 'data') {
      if (bits !== 16 || (format !== 1 && format !== 0xfffe) || !ch) return null;
      const n = Math.floor(Math.min(size, bytes.length - body) / (2 * ch)), channels = Array.from({ length: ch }, () => new Float32Array(n));
      for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) channels[c][i] = v.getInt16(body + (i * ch + c) * 2, true) / 32768;
      return { sampleRate: rate, channels };
    }
    at = body + size + (size & 1);
  }
  return null;
}
