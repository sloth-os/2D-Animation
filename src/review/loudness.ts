import type { Pcm } from '../engine/types.ts';

/** The two filters of ITU-R BS.1770, worked out for any sample rate. */
function weigh(x: Float32Array, rate: number): Float64Array {
  const shelf = () => { const f = 1681.974450955533, g = 3.999843853973347, q = 0.7071752369554196, k = Math.tan((Math.PI * f) / rate), vh = 10 ** (g / 20), vb = vh ** 0.4996667741545416, a = 1 + k / q + k * k; return [(vh + (vb * k) / q + k * k) / a, (2 * (k * k - vh)) / a, (vh - (vb * k) / q + k * k) / a, (2 * (k * k - 1)) / a, (1 - k / q + k * k) / a]; };
  const low = () => { const f = 38.13547087602444, q = 0.5003270373238773, k = Math.tan((Math.PI * f) / rate), a = 1 + k / q + k * k; return [1, -2, 1, (2 * (k * k - 1)) / a, (1 - k / q + k * k) / a]; };
  const out = Float64Array.from(x);
  for (const [b0, b1, b2, a1, a2] of [shelf(), low()]) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < out.length; i++) { const v = out[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; out[i] = y; } }
  return out;
}

/** Loudness of the whole film in LUFS, as streaming services and broadcasters measure it (BS.1770, gated). */
export function loudness(pcm: Pcm): number {
  const step = Math.round(pcm.sampleRate * 0.1), n = Math.floor(pcm.channels[0].length / step), power = new Float64Array(n);
  for (const channel of pcm.channels.slice(0, 2)) { const y = weigh(channel, pcm.sampleRate); for (let b = 0; b < n; b++) { let sum = 0; for (let i = b * step; i < (b + 1) * step; i++) sum += y[i] * y[i]; power[b] += sum / step; } }
  // A mono file is heard from both speakers in most players, but the standard counts it once; so do we.
  const blocks: number[] = []; for (let b = 0; b + 4 <= n; b++) blocks.push((power[b] + power[b + 1] + power[b + 2] + power[b + 3]) / 4);
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p), mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const heard = blocks.filter((p) => p > 0 && lufs(p) > -70); if (!heard.length) return -Infinity;
  const gate = lufs(mean(heard)) - 10; return lufs(mean(heard.filter((p) => lufs(p) > gate)));
}

/** The highest point between the samples too, in decibels: what a player's converter really has to reach. */
export function truePeak(pcm: Pcm): number {
  let top = 0; for (const c of pcm.channels) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > top) top = a; }
  if (!top) return -Infinity;
  const taps = 8, filters = [0.25, 0.5, 0.75].map((d) => Array.from({ length: taps * 2 }, (_, j) => { const x = j - taps + 1 - d, w = 0.5 + 0.5 * Math.cos((Math.PI * x) / taps); return (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; }));
  let peak = top;
  for (const c of pcm.channels) for (let i = taps; i < c.length - taps; i++) if (Math.abs(c[i]) > top * 0.7) for (const f of filters) { let v = 0; for (let j = 0; j < f.length; j++) v += c[i - taps + 1 + j] * f[j]; if (Math.abs(v) > peak) peak = Math.abs(v); }
  return 20 * Math.log10(peak);
}
