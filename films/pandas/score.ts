import { when } from './timing.ts';

/**
 * The film's own score, played by arithmetic: taiko, shamisen, koto, shakuhachi, strings, choir, guitars and a piano, laid
 * out on the cuts, so that a drum falls where a blow falls. One theme runs through it: small and warm in the grove, torn
 * apart in the fight, whole again at dawn. It needs no model and no network, and follows the timing in edit.ts.
 */
const RATE = 48000, TAU = Math.PI * 2;
type Buf = Float32Array;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const chance = (seed: number) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** A state-variable filter: low, band and high at once. */
const filter = () => { let lo = 0, ba = 0; return (x: number, cutoff: number, q = 0.8) => { const g = Math.tan(Math.PI * Math.min(cutoff, RATE * 0.45) / RATE), k = 1 / q, a = 1 / (1 + g * (g + k)), v1 = a * (ba + g * (x - lo)), v2 = lo + g * v1; ba = 2 * v1 - ba; lo = 2 * v2 - lo; return [v2, v1, x - k * v1 - v2] as const; }; };
/** A saw without the harsh mirror tones of a plain one. */
const saw = (phase0: number) => { let p = phase0; return (f: number) => { const d = f / RATE; p += d; if (p >= 1) p -= 1; let y = 2 * p - 1; if (p < d) { const t = p / d; y -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; y -= t * t + t + t + 1; } return y; }; };
const fill = (seconds: number, f: (t: number, i: number) => number): Buf => { const b = new Float32Array(Math.ceil(seconds * RATE)); for (let i = 0; i < b.length; i++) b[i] = f(i / RATE, i); return b; };
const hump = (t: number, attack: number, length: number, release: number) => (t < attack ? t / attack : t < length ? 1 : Math.max(0, 1 - (t - length) / release));

/** The players. Each gives one note as a buffer; the same note is only worked out once. */
const PLAY = {
  /** The great drum, and its smaller sisters by pitch. */
  drum(m: number, _len: number, v: number) { const r = chance(m * 7 + 3), f0 = hz(m), n = filter(), body = m < 34 ? 0.75 : m < 44 ? 0.4 : 0.16; let p = 0, q = 0; return fill(body * 4, (t) => { p += (TAU * f0 * (1 + 1.1 * Math.exp(-t / 0.028))) / RATE; q += (TAU * f0 * 1.59 * (1 + 0.5 * Math.exp(-t / 0.02))) / RATE; const [lo, ba] = n(r() * 2 - 1, 900 + 5200 * v * Math.exp(-t / 0.02), 0.9); return Math.tanh(1.5 * (Math.sin(p) * Math.exp(-t / body) + 0.35 * Math.sin(q) * Math.exp(-t / (body * 0.4)) + (lo * 0.8 + ba * 0.6) * Math.exp(-t / 0.035) * (0.5 + v))); }); },
  /** The rim of the drum. */
  rim(_m: number, _l: number, _v: number) { const r = chance(5), n = filter(); return fill(0.12, (t) => (n(r() * 2 - 1, 2300, 5)[1] * 0.8 + Math.sin(TAU * 1130 * t) * 0.5) * Math.exp(-t / 0.018)); },
  shaker(_m: number, _l: number, v: number) { const r = chance(11), n = filter(); return fill(0.09, (t) => n(r() * 2 - 1, 6500, 0.9)[2] * Math.min(1, t / 0.008) * Math.exp(-t / 0.022) * v); },
  cymbal(_m: number, len: number, _v: number) { const r = chance(17), n = filter(), hs = [3170, 4210, 5330, 6470, 7920, 9310]; return fill(len, (t) => (n(r() * 2 - 1, 5200, 0.7)[2] * 0.6 + hs.reduce((a, h, i) => a + Math.sin(TAU * h * t + i) * 0.05, 0)) * Math.exp(-t / (len * 0.24))); },
  /** A breath of metal that grows into the next blow. */
  swell(_m: number, len: number, _v: number) { const r = chance(23), n = filter(); return fill(len, (t) => { const k = t / len; return n(r() * 2 - 1, 700 + 7500 * k * k, 0.8)[1] * k ** 2.6; }); },
  bell(m: number, _l: number, _v: number) { const f = hz(m); return fill(4.5, (t) => [[1, 1, 1.6], [2.76, 0.5, 0.9], [5.4, 0.25, 0.4], [8.93, 0.12, 0.2]].reduce((a, [h, g, d]) => a + Math.sin(TAU * f * h * t) * g * Math.exp(-t / d), 0) * 0.6); },
  /** A plucked string: short and snappy for the shamisen, long for the koto. */
  pluck(m: number, len: number, v: number) { return string(m, len, v, 0.4, 0.55); },
  koto(m: number, len: number, v: number) { return string(m, Math.max(len, 2.6), v * 0.8, 0.5, 0.25); },
  piano(m: number, len: number, v: number) {
    const f = hz(m), B = 0.00035, hold = len + 0.5, parts = Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => n * f < 11000).map((n) => ({ w: TAU * n * f * Math.sqrt(1 + B * n * n), a: (Math.sin(n * Math.PI / 7.4) / n ** (1.25 - 0.4 * v)) * 1.1, d: (2.8 * (220 / f) ** 0.45) / (1 + 0.38 * n) })), r = chance(m), n = filter();
    return fill(hold + 0.5, (t) => { let y = 0; for (const p of parts) y += (Math.sin(p.w * t) + 0.55 * Math.sin(p.w * 1.0009 * t + 0.4)) * p.a * Math.exp(-t / p.d); return (y * 0.5 + n(r() * 2 - 1, 1400, 0.7)[0] * 0.3 * Math.exp(-t / 0.012)) * Math.min(1, t / 0.003) * (t < hold ? 1 : Math.max(0, 1 - (t - hold) / 0.45)); });
  },
  /** A section of bowed strings. */
  strings(m: number, len: number, v: number) { return section(m, len, 0.13, 0.4, 6, 0.09, (y, t, n) => n(y, 700 + hz(m) * 1.4 + 3600 * v * Math.min(1, 0.4 + t), 0.7)[0]); },
  spiccato(m: number, _len: number, v: number) { return section(m, 0.07, 0.008, 0.12, 5, 0.08, (y, t, n) => n(y, 900 + 6000 * v * Math.exp(-t / 0.09), 0.8)[0]); },
  tremolo(m: number, len: number, v: number) { const s = section(m, len, 0.2, 0.3, 5, 0.1, (y, _t, n) => n(y, 900 + 3800 * v, 0.7)[0]); for (let i = 0; i < s.length; i++) s[i] *= 0.62 + 0.38 * Math.sin((TAU * 13.5 * i) / RATE); return s; },
  brass(m: number, len: number, v: number) { return section(m, len, 0.05, 0.22, 4, 0.05, (y, t, n) => Math.tanh(1.3 * n(y, 260 + hz(m) + (900 + 3600 * v) * Math.min(1, t / 0.09) * (0.65 + 0.35 * Math.exp(-t / 0.5)), 0.9)[0])); },
  /** Voices without words. */
  choir(m: number, len: number, _v: number) { const a = filter(), b = filter(), c = filter(); return section(m, len, 0.28, 0.6, 7, 0.13, (y, _t, n) => a(y, 760, 5)[1] * 0.55 + b(y, 1180, 6)[1] * 0.35 + c(y, 2700, 7)[1] * 0.12 + n(y, 420, 0.7)[0] * 0.35); },
  /** Two guitars with a torn speaker: root, fifth and octave. Short notes are damped with the hand. */
  guitar(m: number, len: number, v: number) {
    const os = [0, 7, 12, 0.06, 7.05].map((x, i) => ({ s: saw(i * 0.23), f: hz(m + x) })), hp = filter(), lp = filter(), l2 = filter(), short = len < 0.2; let y = 0;
    return fill(len + 0.12, (t) => { const e = (short ? Math.exp(-t / 0.085) : hump(t, 0.004, len, 0.1)) * Math.min(1, t / 0.002); y = 0; for (const o of os) y += o.s(o.f); const d = Math.tanh((2 + 7 * v) * hp(y * 0.35 * e, 130, 0.7)[2]); return l2(lp(d, short ? 2100 : 3400, 0.9)[0], 4200, 0.7)[0] * (t < len ? 1 : Math.max(0, 1 - (t - len) / 0.1)); });
  },
  bass(m: number, len: number, v: number) { const s = saw(0), n = filter(); let p = 0; return fill(len + 0.08, (t) => { const f = hz(m); p += (TAU * f) / RATE; return Math.tanh(1.6 * (Math.sin(p) + 0.5 * n(s(f), 300 + 900 * v * Math.exp(-t / 0.15), 0.8)[0])) * hump(t, 0.004, len, 0.07); }); },
  /** The bamboo flute: more air than tone at first, bends up into the note, and trembles when it is held. */
  flute(m: number, len: number, v: number) {
    const r = chance(m * 13 + Math.round(len * 100)), n = filter(), f = hz(m); let p = 0;
    return fill(len + 0.3, (t) => { const g = f * 2 ** ((-0.9 * Math.exp(-t / 0.05) + 0.3 * Math.min(1, Math.max(0, t - 0.35) / 0.6) * Math.sin(TAU * 5.1 * t) * 0.9 - 0.7 * Math.max(0, t - len) * 3) / 12); p += (TAU * g) / RATE; const e = hump(t, 0.07, len, 0.28), air = n(r() * 2 - 1, g * 1.02, 3.5)[1]; return (Math.sin(p) + 0.22 * Math.sin(2 * p + 0.3) + 0.13 * Math.sin(3 * p) + air * (0.35 + 0.9 * Math.exp(-t / 0.06)) * (0.7 + 0.5 * v)) * e * 0.4; });
  },
  drone(m: number, len: number, v: number) { return section(m, len, Math.min(1.6, len * 0.3), Math.min(1.8, len * 0.4), 5, 0.07, (y, t, n) => n(y, 140 + 220 * v + 60 * Math.sin(t * 0.7), 1.2)[0]); },
};
type Player = keyof typeof PLAY;

function string(m: number, len: number, v: number, bright: number, click: number): Buf {
  const f = hz(m), r = chance(m * 31), size = RATE / f, whole = Math.floor(size - 1.25), frac = size - 1.25 - whole, line = new Float32Array(whole + 2), lp = filter(), body = filter(), loss = Math.exp((-6.9 / Math.max(0.25, len * 1.3)) / f);
  for (let i = 0; i < line.length; i++) line[i] = lp(r() * 2 - 1, 1500 + 7500 * v, 0.7)[0];
  // Plucked near the bridge: a comb that takes out some overtones.
  const pick = Math.max(1, Math.round(whole * 0.13)), src = line.slice(); for (let i = 0; i < line.length; i++) line[i] = src[i] - 0.8 * src[(i + line.length - pick) % line.length];
  let at = 0, last = 0;
  return fill(len + 0.25, (t) => { const n = line.length, a = line[at], b = line[(at + 1) % n], x = a + (b - a) * (1 - frac), y = loss * ((1 - bright * 0.5) * x + bright * 0.5 * last); last = x; line[at] = y; at = (at + 1) % n; const [, ba] = body(x, 480, 1.4); return Math.tanh(3.2 * x + 1.6 * ba + (r() * 2 - 1) * click * 0.6 * Math.exp(-t / 0.004)) * 0.8 * (t < len ? 1 : Math.max(0, 1 - (t - len) / 0.22)); });
}
/** Several players on one note, none of them quite in tune with the others. */
function section(m: number, len: number, attack: number, release: number, count: number, spread: number, shape: (y: number, t: number, n: ReturnType<typeof filter>) => number): Buf {
  const r = chance(m * 101 + count), n = filter(), who = Array.from({ length: count }, (_, i) => ({ s: saw(r()), f: hz(m + (count > 1 ? (i / (count - 1) - 0.5) * 2 * spread : 0)), w: 4.7 + r() * 1.3, p: r() * TAU }));
  return fill(len + release, (t) => { let y = 0; const vib = Math.min(1, Math.max(0, t - 0.15) / 0.5) * 0.0055; for (const o of who) y += o.s(o.f * (1 + vib * Math.sin(TAU * o.w * t + o.p))); return shape((y / Math.sqrt(count)) * 0.6, t, n) * hump(t, attack, len, release); });
}

/** The desk: a left and a right channel and a hall. */
class Desk {
  l: Buf; r: Buf; hall: Buf; seconds: number; private notes = new Map<string, Buf>();
  constructor(seconds: number) { this.seconds = seconds; const n = Math.ceil((seconds + 0.1) * RATE); this.l = new Float32Array(n); this.r = new Float32Array(n); this.hall = new Float32Array(n); }
  play(who: Player, m: number, at: number, len: number, v: number, o: { pan?: number; hall?: number; until?: number } = {}) {
    if (at < 0 || at >= this.seconds) return; const loud = Math.round(Math.min(1, v) * 8) / 8, long = Math.round(len * 50) / 50, key = `${who} ${m} ${long} ${loud}`; let b = this.notes.get(key); if (!b) { b = PLAY[who](m, long, loud || 0.125); this.notes.set(key, b); }
    const from = Math.round(at * RATE), angle = ((o.pan ?? 0) + 1) * Math.PI / 4, gl = Math.cos(angle) * v * 1.41, gr = Math.sin(angle) * v * 1.41, gh = v * (o.hall ?? 0.25), end = Math.min(b.length, this.l.length - from), stop = o.until != null ? Math.round((o.until - at) * RATE) : Infinity;
    for (let i = 0; i < end; i++) { let x = b[i]; if (i > stop) { const k = 1 - (i - stop) / (0.06 * RATE); if (k <= 0) break; x *= k; } this.l[from + i] += x * gl; this.r[from + i] += x * gr; this.hall[from + i] += x * gh; }
  }
  /** The hall and the last touch: eight echoes that feed each other, a gentle limit, and a fade at the end. */
  finish() {
    const d = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797].map((n) => new Float32Array(Math.round(n * 1.55))), at = d.map(() => 0), damp = d.map(() => 0), out = new Float32Array(8), hp = filter(), hl = filter(), hr = filter(); let peak = 0;
    for (let i = 0; i < this.l.length; i++) {
      const x = hp(this.hall[i], 170, 0.7)[2]; let sum = 0; for (let k = 0; k < 8; k++) { out[k] = d[k][at[k]]; sum += out[k]; } sum *= 0.25;
      for (let k = 0; k < 8; k++) { damp[k] += (out[k] - sum - damp[k]) * 0.42; d[k][at[k]] = x * 0.35 + damp[k] * 0.86; at[k] = (at[k] + 1) % d[k].length; }
      this.l[i] = hl(this.l[i] + (out[0] - out[2] + out[4] - out[6]) * 0.8, 32, 0.7)[2]; this.r[i] = hr(this.r[i] + (out[1] - out[3] + out[5] - out[7]) * 0.8, 32, 0.7)[2];
    }
    // Less weight at the very bottom, where small speakers only rattle, and more air at the top.
    for (const c of [this.l, this.r]) { const lo = filter(), hi = filter(), top = filter(); for (let i = 0; i < c.length; i++) { const x = c[i]; c[i] = x - 0.45 * lo(x, 75, 0.7)[0] + 0.9 * hi(x, 2400, 0.7)[2] + 0.8 * top(x, 6500, 0.7)[2]; } }
    // Loudness that is even over seconds, so that quiet scenes stay quiet but the drums never swallow the rest.
    let e = 0; for (let i = 0; i < this.l.length; i++) { const a = Math.max(Math.abs(this.l[i]), Math.abs(this.r[i])); e += (a - e) * (a > e ? 0.004 : 0.00006); const g = e > 0.8 ? (0.8 / e) ** 0.6 : 1; this.l[i] *= g; this.r[i] *= g; peak = Math.max(peak, Math.abs(this.l[i]), Math.abs(this.r[i])); }
    const drive = 1.7 / peak; for (const c of [this.l, this.r]) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * drive) * 0.95;
  }
}

/** The theme of the two brothers, in [note, beats]; the second half answers the first. */
const THEME: [number, number][] = [[69, 1], [74, 1], [76, 0.5], [77, 1.5], [76, 1], [72, 1], [69, 2], [69, 1], [74, 1], [77, 0.5], [81, 1.5], [79, 1], [77, 0.5], [76, 2.5], [77, 1.5], [76, 0.5], [74, 1], [72, 1], [70, 1], [74, 1], [77, 2], [76, 1.5], [74, 0.5], [73, 2], [74, 4]];
/** One chord to a bar: bass note, then the notes above it. */
const DARK: number[][] = [[38, 62, 65, 69], [33, 60, 64, 69], [38, 62, 65, 69], [36, 60, 64, 67], [41, 60, 65, 69], [34, 62, 65, 70], [33, 61, 64, 69], [38, 62, 65, 69]];
const LIGHT: number[][] = [[38, 62, 66, 69], [33, 61, 64, 69], [38, 62, 66, 69], [33, 61, 64, 67], [35, 62, 66, 71], [31, 62, 66, 71], [33, 61, 64, 69], [38, 62, 66, 69]];
const bright = (m: number) => ({ 5: 1, 0: 1, 10: 1 } as Record<number, number>)[m % 12] ? m + 1 : m;

export function score(at: (shot: string) => number, seconds: number): { left: Buf; right: Buf } {
  const k = new Desk(seconds);
  /** The theme from beat `skip` on, for as long as the scene lasts. */
  const theme = (who: Player, from: number, to: number, beat: number, v: number, o: { up?: number; skip?: number; light?: boolean; pan?: number; hall?: number } = {}) => {
    let b = -(o.skip ?? 0); for (let turn = 0; turn < 4; turn++) for (const [m, n] of THEME) { const t = from + b * beat; b += n; if (t < from - 0.01) continue; if (t >= to - 0.05) return; k.play(who, (o.light ? bright(m) : m) + (o.up ?? 0), t, Math.min(n * beat * 0.96, to - t), v, { pan: o.pan, hall: o.hall ?? 0.4 }); }
  };
  const pads = (who: Player, from: number, to: number, bar: number, v: number, o: { light?: boolean; first?: number; bass?: boolean; hall?: number } = {}) => {
    const c = o.light ? LIGHT : DARK; for (let i = 0, t = from; t < to - 0.1; i++, t += bar) { const [b, ...up] = c[(i + (o.first ?? 0)) % 8], n = Math.min(bar, to - t); up.forEach((m, j) => k.play(who, m, t, n, v, { pan: (j - 1) * 0.5, hall: o.hall ?? 0.4 })); if (o.bass !== false) k.play('strings', b + 12, t, n, v * 0.9, { hall: 0.3 }); }
  };
  /** One great blow of everybody. */
  const blow = (t: number, v = 1, m = 38) => { k.play('drum', 28, t, 1, v, { hall: 0.45 }); k.play('drum', 33, t + 0.012, 1, v * 0.7, { pan: -0.4, hall: 0.4 }); k.play('cymbal', 0, t, 2.4, v * 0.32, { pan: 0.3, hall: 0.4 }); k.play('brass', m, t, 0.5, v * 0.5, { hall: 0.4 }); k.play('brass', m + 7, t, 0.5, v * 0.4, { pan: 0.3, hall: 0.4 }); k.play('guitar', m, t, 0.8, v * 0.35, { hall: 0.2 }); };
  /** The climb to a blow: a roll that gets denser, trembling strings that rise, and breath in the cymbal. */
  const rise = (from: number, to: number, v = 0.8, low = 50) => {
    k.play('swell', 0, from, to - from, v * 0.8, { hall: 0.3, until: to }); const n = to - from; for (let i = 0; i < 4; i++) for (const m of [low, low + 7]) k.play('tremolo', m + i * (i === 3 ? 3.67 : 3) | 0, from + (n * i) / 4, n / 4, v * (0.22 + 0.09 * i), { pan: m === low ? -0.4 : 0.4, hall: 0.4 });
    for (let t = from, i = 0; t < to - 0.03; i++) { const q = (t - from) / n; k.play('drum', i % 2 ? 40 : 43, t, 0.2, v * (0.12 + 0.62 * q * q), { pan: i % 2 ? -0.3 : 0.3, hall: 0.25 }); t += 0.26 - 0.19 * q; }
  };
  /** The fight: a bar of sixteen steps for every player, louder and fuller with `v`. */
  const BEAT = 60 / 168, S = BEAT / 4;
  const drive = (from: number, to: number, v: number, o: { theme?: Player[]; skip?: number; first?: number; riff?: boolean; choir?: boolean; light?: boolean; thin?: boolean; up?: number } = {}) => {
    const big = [1, 0, 0, 0.5, 0, 0, 0.8, 0, 0, 0, 1, 0, 0.6, 0, 0.7, 0.4], mid = [0.4, 0.2, 0.7, 0.2, 0.9, 0.2, 0.4, 0.6, 0.3, 0.7, 0.3, 0.2, 0.9, 0.3, 0.6, 0.6], riff = [0, 0, 12, 0, 10, 0, 7, 8, 0, 0, 12, 0, 15, 12, 10, 7], cut = [1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1], chords = o.light ? LIGHT : DARK;
    for (let i = 0; from + i * S < to - 0.02; i++) {
      const t = from + i * S, s = i % 16, bar = Math.floor(i / 16), [b, ...up] = chords[(bar + (o.first ?? 0)) % 8], last = bar % 4 === 3 && s >= 8, root = b < 36 ? b + 12 : b;
      if (big[s] && !(o.thin && s % 4)) k.play('drum', s % 4 ? 33 : 29, t, 0.5, big[s] * v * 0.75, { hall: 0.22 });
      k.play('drum', last ? 47 - (s >> 1) : 45, t, 0.2, (last ? 0.75 : mid[s] * 0.5) * v, { pan: s % 2 ? 0.45 : -0.45, hall: 0.18 });
      k.play('shaker', 0, t, 0.08, (s % 4 === 2 ? 0.3 : 0.16) * v, { pan: 0.3, hall: 0.05 }); if (s === 4 || s === 12) k.play('rim', 0, t, 0.1, 0.4 * v, { pan: -0.2, hall: 0.35 });
      if (o.riff !== false) k.play('pluck', root + 12 + ((riff[s] + 12) % 24), t, 0.22, (s % 4 === 0 ? 0.6 : 0.42) * v, { pan: 0.25, hall: 0.14 });
      if (!o.thin && cut[s]) k.play('guitar', root, t, s % 8 === 6 ? 0.3 : 0.1, 0.36 * v, { pan: i % 2 ? -0.7 : -0.62, hall: 0.06 }), k.play('guitar', root, t + 0.008, s % 8 === 6 ? 0.3 : 0.1, 0.34 * v, { pan: 0.7, hall: 0.06 });
      if (s % 2 === 0) k.play('bass', root - 12, t, S * 1.6, 0.46 * v, { hall: 0.02 });
      k.play('spiccato', up[[0, 1, 2, 1][s % 4]] + (s % 8 > 3 ? 12 : 0), t, 0.1, (s % 4 === 0 ? 0.36 : 0.22) * v, { pan: -0.35, hall: 0.25 });
      if (s === 0 && bar % 2 === 0) k.play('cymbal', 0, t, 1.8, (bar % 8 === 0 ? 0.3 : 0.13) * v, { pan: 0.4, hall: 0.3 });
      if (o.choir && s === 0) up.forEach((m, j) => k.play('choir', m, t, Math.min(16 * S, to - t), 0.36 * v, { pan: (j - 1) * 0.7, hall: 0.5 }));
    }
    (o.theme ?? []).forEach((who, j) => theme(who, from, to, BEAT * 1, v * (who === 'flute' ? 0.62 : who === 'brass' ? 0.42 : 0.4), { skip: o.skip, up: (o.up ?? 0) + (who === 'brass' ? -12 : who === 'strings' && j ? 12 : 0), light: o.light, pan: j ? 0.3 : -0.1 }));
  };
  /** Held breath: a low tone, a high one, and now and then a string. */
  const wait = (from: number, to: number, v = 0.6, notes: number[] = [62, 63, 69]) => { const n = to - from; if (n < 0.4) return; k.play('drone', 38, from, n, v * 0.7, { hall: 0.4 }); k.play('drone', 45, from, n, v * 0.35, { pan: 0.3, hall: 0.4 }); if (n > 2) k.play('tremolo', 81, from + 0.2, n - 0.4, v * 0.13, { pan: -0.4, hall: 0.6 }); notes.forEach((m, i) => { const t = from + 0.5 + (i * (n - 0.6)) / notes.length; if (t < to - 0.3) k.play('koto', m, t, 2.4, v * 0.5, { pan: i % 2 ? 0.35 : -0.25, hall: 0.55 }); }); };
  const sing = (t0: number, notes: [number, number][], v = 0.6, who: Player = 'flute') => { let t = t0; for (const [m, n] of notes) { if (m) k.play(who, m, t, n * 0.95, v, { pan: -0.1, hall: 0.6 }); t += n; } };

  const boom = at('leaf') + 2.4;
  // Rain: one flute, a low tone, a few strings.
  k.play('drone', 26, 0.4, at('planting') - 0.6, 0.55, { hall: 0.4 }); k.play('drone', 38, 0.8, at('arrive') - 1, 0.5, { hall: 0.4 });
  sing(1.5, [[69, 1.3], [70, 0.35], [69, 1.9], [0, 0.9], [74, 0.9], [75, 0.4], [74, 0.5], [70, 0.7], [69, 2.4]], 0.62);
  for (const [t, m] of [[3.1, 50], [3.35, 57], [3.6, 63], [6.6, 62], [8.9, 50], [9.15, 57], [9.4, 62], [9.65, 69], [12.2, 75]]) k.play('koto', m, t, 3, 0.5, { pan: 0.35, hall: 0.55 });
  rise(at('arrive') - 1.6, at('arrive') + 1.5, 0.5, 45); blow(at('arrive') + 1.5, 0.75, 33); wait(at('arrive') + 2.3, at('wake') + 1.4, 0.55, [50, 51, 57]);
  sing(at('wake') + 1.6, [[62, 0.5], [63, 0.35], [69, 1.8]], 0.5); wait(at('bao_talk'), at('planting') - 0.3, 0.55, [57, 63, 62, 50]);
  // The grove: the theme for the first time, as a small tune.
  { const t = at('planting'), end = at('kuro_side'), beat = Math.min(0.92, (end - t) / 8.2); pads('strings', t, end + 0.3, beat * 4, 0.2, { light: true, bass: false, hall: 0.6 }); theme('koto', t + 0.1, end, beat, 0.62, { light: true, hall: 0.6 }); theme('flute', t + 0.1, end, beat, 0.24, { light: true, hall: 0.7 }); k.play('drone', 38, t, end - t, 0.3, { hall: 0.4 }); }
  wait(at('kuro_side') + 0.2, at('fist'), 0.6, [51, 50, 57]);
  rise(at('fist'), at('bao_eyes'), 0.55, 50); for (const s of ['bao_eyes', 'kuro_eyes']) blow(at(s), 0.6, 33); wait(at('leaf') + 0.1, boom - 0.1, 0.5, [69]); rise(boom - 0.8, boom, 0.5, 57);
  // First exchange, until his foot stands in a face that does not move.
  blow(boom); drive(boom, at('hook'), 0.85); drive(at('hook'), at('heads'), 0.9, { theme: ['flute'] }); blow(at('heads'), 0.9); drive(at('heads') + 0.6, at('smash') + 0.8, 0.7, { thin: true, first: 5 }); blow(at('smash') + 0.8, 1, 33);
  drive(at('smash') + 1.12, at('cheek') + when('cheek', 5), 1, { theme: ['strings', 'brass'], skip: 16, first: 4 }); blow(at('cheek') + when('cheek', 5), 1); wait(at('cheek') + 1, at('grab') + 0.5, 0.65, [51, 50, 45, 50]);
  blow(at('grab') + when('grab', 14), 1, 33); rise(at('draw_fist'), at('struck') + when('struck', 3), 0.95, 50); blow(at('struck') + when('struck', 3), 1, 38); drive(at('struck') + when('struck', 6), at('skid') + 0.4, 1, { theme: ['brass', 'strings'], choir: true }); blow(at('skid') + 0.4, 0.6, 33);
  wait(at('skid') + 1, at('bolt') - 0.1, 0.6, [57, 62, 63]); sing(at('skid') + 2.6, [[69, 0.5], [74, 1]], 0.45);
  // The chase, and the silence in it.
  drive(at('bolt'), at('storm'), 0.62, { thin: true, riff: true }); drive(at('storm'), at('stalk_k'), 0.85, { theme: ['flute'], skip: 16, first: 4 });
  wait(at('stalk_k') + 0.1, at('strike') - 0.1, 0.6, [50, 51, 74, 75]); blow(at('strike'), 1); drive(at('strike') + 0.36, at('climb_b'), 0.7, { thin: true });
  drive(at('climb_b'), at('midair') + when('midair', 5), 0.9, { theme: ['strings'], choir: false, up: 12 }); blow(at('midair') + when('midair', 5), 1); drive(at('midair') + 1.35, at('bend'), 0.8, { thin: true, first: 5 });
  rise(at('bend'), at('loose') - 0.05, 0.9, 52); blow(at('loose'), 0.9); drive(at('loose') + 0.18, at('breach') + 0.6, 1, { theme: ['brass', 'strings'], choir: true, first: 4, skip: 16 }); blow(at('breach') + 0.6, 0.9);
  // Above the clouds nothing weighs anything.
  { const t = at('breach') + 1.4, end = at('dive'), beat = (end - t) / 8; pads('choir', t, end, beat * 4, 0.42, { hall: 0.8, bass: false }); theme('flute', t, end, beat, 0.55, { hall: 0.9 }); k.play('drone', 38, t, end - t, 0.35); for (const [i, m] of [74, 81, 86].entries()) k.play('bell', m, t + 0.4 + i * beat * 2.5, 3, 0.2, { pan: 0.5 - i * 0.5, hall: 0.9 }); }
  drive(at('dive'), at('counter') + when('counter', 5), 0.95, { theme: ['strings'], up: 12, skip: 16, first: 4 }); blow(at('counter') + when('counter', 5), 1); k.play('choir', 74, at('counter') + 0.1, 1.6, 0.5, { hall: 0.8 }); k.play('choir', 69, at('counter') + 0.1, 1.6, 0.4, { hall: 0.8 }); rise(at('comet') - 0.4, at('crash') + 0.5, 1, 50); blow(at('crash') + 0.5, 1, 26);
  k.play('drone', 26, at('quiet') - 0.4, at('flames') - at('quiet'), 0.6, { hall: 0.5 }); wait(at('panting'), at('flames') - 0.1, 0.55, [50, 57, 51, 50, 45]);
  // The fire, and what he did in it.
  { const t = at('flames'), end = at('eye'), beat = (end - t) / 12; pads('strings', t, end, beat * 4, 0.28, { hall: 0.5 }); theme('piano', t, end, beat, 0.55, { hall: 0.55 }); theme('strings', t + beat * 4, end, beat, 0.36, { skip: 4, up: 12, hall: 0.6 }); }
  blow(at('eye') + 0.9, 0.8); rise(at('bao_held'), at('burst'), 0.6, 57); blow(at('burst'), 1); drive(at('burst') + 0.36, at('grin'), 0.95, { theme: ['strings', 'brass'], choir: true }); drive(at('grin'), at('aura_k'), 0.7, { thin: true, first: 5 }); drive(at('aura_k'), at('stopped'), 1, { choir: true, first: 5, theme: ['brass'], skip: 20 });
  k.play('bell', 86, at('stopped') + 0.15, 3, 0.4, { hall: 0.9 }); k.play('bell', 87, at('stopped') + 1.3, 3, 0.25, { pan: 0.5, hall: 0.9 }); k.play('choir', 81, at('stopped') + 0.2, 2, 0.2, { hall: 0.9 }); k.play('swell', 0, at('vanish'), 0.9, 0.7);
  // The beasts of light: everybody plays, and the voices have the theme.
  blow(at('vanish') + 0.9, 1); drive(at('vanish') + 1.26, at('tiger'), 1, { first: 4, theme: ['strings'], up: 12, skip: 16 }); blow(at('tiger'), 0.8, 33); drive(at('tiger') + 0.36, at('beasts'), 0.92, { choir: true, theme: ['brass', 'strings'] }); blow(at('beasts') + 1, 1); drive(at('beasts') + 1, at('shatter'), 1, { choir: true, theme: ['choir', 'strings', 'brass'], first: 4, skip: 16 });
  blow(at('shatter'), 1); pads('strings', at('shatter') + 0.2, at('go'), 4, 0.35, { first: 6 }); rise(at('go'), at('touch'), 1, 52); blow(at('touch'), 1); k.play('tremolo', 86, at('touch') + 0.5, 1.4, 0.25, { hall: 0.8 });
  { const t = at('touch') + 1.9, end = at('ember'); blow(t, 1, 26); pads('choir', t, end, BEAT * 8, 0.55, { hall: 0.7 }); pads('brass', t, end, BEAT * 8, 0.22, {}); theme('strings', t, end, BEAT * 2, 0.5, { up: 12, hall: 0.6 }); theme('choir', t, end, BEAT * 2, 0.5, { hall: 0.7 }); drive(t, at('push'), 0.7, { riff: false }); drive(at('push'), end, 0.95, { riff: false, first: 2 }); }
  // The little stalk burns, and it is quiet between them.
  { const t = at('ember'), end = at('side'), beat = (end - t) / 8; blow(t, 0.5, 33); k.play('drone', 38, t, end - t, 0.5); theme('flute', t + 0.3, end, beat, 0.55, { hall: 0.8 }); theme('piano', t + 0.3, end, beat, 0.35, { hall: 0.6 }); rise(at('look') + 0.4, end, 0.6, 50); }
  // Together, and the tune turns to major.
  { const t = at('side'), end = at('stump') + 0.4, beat = 60 / 126; blow(t, 0.9); pads('strings', t, end, beat * 4, 0.36, { light: true, first: 4 }); pads('choir', t, end, beat * 4, 0.42, { light: true, first: 4, hall: 0.7, bass: false }); theme('brass', t, end, beat, 0.42, { light: true, skip: 16 }); theme('strings', t, end, beat, 0.46, { light: true, skip: 16, up: 12 }); for (let s = t, i = 0; s < end - 2; s += beat, i++) { k.play('drum', i % 4 ? 38 : 29, s, 0.5, i % 4 ? 0.4 : 0.8, { hall: 0.3 }); k.play('drum', 45, s + beat / 2, 0.2, 0.3, { pan: 0.4, hall: 0.2 }); } blow(at('beam') + 1.3, 0.9); }
  // Morning.
  { const t = at('kneel') + 0.4, end = seconds - 0.4, beat = Math.max(0.68, Math.min(0.86, (end - t) / 36)); for (let i = 0, s = t; s < end - 2.5; i++, s += beat * 4) { const [b, ...up] = LIGHT[i % 8]; [b + 12, up[0], up[1], up[2], up[1], up[0]].forEach((m, j) => k.play('piano', m, s + j * beat * 0.66, beat * 2.2, 0.26, { pan: -0.25 + j * 0.1, hall: 0.5 })); if (i > 1) { up.forEach((m, j) => k.play('strings', m, s, beat * 4, 0.17 + Math.min(0.1, i * 0.012), { pan: (j - 1) * 0.5, hall: 0.6 })); k.play('strings', b + 12, s, beat * 4, 0.22, { hall: 0.4 }); } }
    theme('piano', t, end - 2, beat, 0.52, { light: true, hall: 0.55 }); theme('flute', t + beat * 32, end - 1.5, beat, 0.5, { light: true, hall: 0.75 }); for (const [j, m] of [50, 57, 62, 66, 69, 74].entries()) { k.play('koto', m, end - 3.4 + j * 0.13, 3.2, 0.45, { pan: j * 0.12 - 0.3, hall: 0.7 }); } }
  k.finish(); return { left: k.l, right: k.r };
}
