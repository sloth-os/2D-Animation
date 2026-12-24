/** An orchestra played by arithmetic: every note is worked out here, with no model, no samples and no network. */
export const RATE = 48000, TAU = Math.PI * 2;
export type Buf = Float32Array;
export const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
export const chance = (seed: number) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** A state-variable filter: low, band and high at once. */
export const filter = () => { let lo = 0, ba = 0; return (x: number, cutoff: number, q = 0.8) => { const g = Math.tan(Math.PI * Math.min(cutoff, RATE * 0.45) / RATE), k = 1 / q, a = 1 / (1 + g * (g + k)), v1 = a * (ba + g * (x - lo)), v2 = lo + g * v1; ba = 2 * v1 - ba; lo = 2 * v2 - lo; return [v2, v1, x - k * v1 - v2] as const; }; };
/** A saw without the harsh mirror tones of a plain one. */
export const saw = (phase0: number) => { let p = phase0; return (f: number) => { const d = f / RATE; p += d; if (p >= 1) p -= 1; let y = 2 * p - 1; if (p < d) { const t = p / d; y -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; y -= t * t + t + t + 1; } return y; }; };
export const fill = (seconds: number, f: (t: number, i: number) => number): Buf => { const b = new Float32Array(Math.ceil(seconds * RATE)); for (let i = 0; i < b.length; i++) b[i] = f(i / RATE, i); return b; };
export const hump = (t: number, attack: number, length: number, release: number) => (t < attack ? t / attack : t < length ? 1 : Math.max(0, 1 - (t - length) / release));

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
  /** A music box: a steel tongue that is plucked, bright and short, with a little of its wooden box. */
  box(m: number, _l: number, v: number) { const f = hz(m), r = chance(m), n = filter(); return fill(2.6, (t) => ([[1, 1, 0.75], [2.005, 0.16, 0.4], [5.93, 0.3 * v, 0.13], [11.6, 0.12 * v, 0.05]].reduce((a, [h, g, d]) => a + Math.sin(TAU * f * h * t) * g * Math.exp(-t / d), 0) + n(r() * 2 - 1, 2600, 2)[1] * 0.5 * Math.exp(-t / 0.006)) * 0.55); },
  /** Sleigh bells: many small ones, shaken once. */
  sleigh(_m: number, _l: number, v: number) { const r = chance(29), hs = Array.from({ length: 14 }, () => [2600 + r() * 4200, r() * TAU, 0.05 + r() * 0.12, r() * 0.03]); return fill(0.4, (t) => hs.reduce((a, [h, p, d, s]) => a + (t > s ? Math.sin(TAU * h * t + p) * Math.exp(-(t - s) / d) : 0), 0) * 0.1 * v); },
  drone(m: number, len: number, v: number) { return section(m, len, Math.min(1.6, len * 0.3), Math.min(1.8, len * 0.4), 5, 0.07, (y, t, n) => n(y, 140 + 220 * v + 60 * Math.sin(t * 0.7), 1.2)[0]); },
};
export type Player = keyof typeof PLAY;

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
export class Desk {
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
