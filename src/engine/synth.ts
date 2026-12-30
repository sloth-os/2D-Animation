import { clamp, random, TAU } from './anim.ts';
import type { Pcm } from './types.ts';

/** Sound made from arithmetic: effects and simple score, so a film has sound with no files and no network. */
export const RATE = 48000;
type Rnd = () => number;
type Voice = (t: number, rnd: Rnd) => number;

const env = (t: number, attack: number, decay: number) => (t < 0 ? 0 : t < attack ? t / attack : Math.exp(-(t - attack) / decay));
const sine = (f: number, t: number) => Math.sin(TAU * f * t);
const noise = (rnd: Rnd) => rnd() * 2 - 1;

interface Sfx { label: string; seconds: number; loop?: boolean; make: (rnd: Rnd, seconds: number) => Voice }
/** One-pole low-pass, the workhorse of wind, waves and thumps. */
const lowpass = () => { let y = 0; return (x: number, cutoff: number) => (y += (x - y) * clamp((TAU * cutoff) / RATE, 0, 1)); };
/** A tone whose pitch moves without clicks. */
const glide = () => { let p = 0; return (f: number) => Math.sin((p += (TAU * f) / RATE)); };

/** A voice: a buzz with a changing pitch through the resonances of a throat and mouth, each [frequency, width, loudness]. */
const throat = () => {
  let phase = 0, still = 0; const s = [0, 0, 0].map(() => [0, 0]);
  return (pitch: number, formants: [number, number, number][], breath: number) => {
    phase = (phase + pitch / RATE) % 1; const raw = (phase < 0.4 ? Math.sin((phase / 0.4) * Math.PI) ** 0.5 : -0.35 * Math.sin(((phase - 0.4) / 0.6) * Math.PI)) + breath, x = raw - (still += (raw - still) * 0.02); let out = 0;
    formants.forEach(([f, w, a], i) => { const q = s[i], r = Math.exp((-Math.PI * w) / RATE), y = x * (1 - r) + 2 * r * Math.cos((TAU * f) / RATE) * q[0] - r * r * q[1]; q[1] = q[0]; q[0] = y; out += y * a; });
    return out;
  };
};
const swell = (t: number, from: number, to: number, edge = 0.03) => clamp((t - from) / edge, 0, 1) * clamp((to - t) / edge, 0, 1);

export const SFX: Record<string, Sfx> = {
  footsteps: { label: 'Footsteps', seconds: 2, loop: true, make: () => { const lp = lowpass(); return (t, r) => { const k = t % 0.5, side = Math.floor(t / 0.5) % 2; return lp(noise(r), side ? 520 : 430) * env(k, 0.004, 0.035) * 3 + sine(side ? 88 : 76, k) * env(k, 0.003, 0.03) * 0.5; }; } },
  thud: { label: 'Thud', seconds: 0.4, make: () => { const lp = lowpass(), g = glide(); return (t, r) => (g(95 - 45 * Math.min(1, t / 0.12)) * env(t, 0.003, 0.07) * 1.1 + lp(noise(r), 700) * env(t, 0.002, 0.03) * 1.6) * 0.8; } },
  step: { label: 'One step', seconds: 0.2, make: () => { const lp = lowpass(); return (t, r) => lp(noise(r), 620) * env(t, 0.003, 0.03) * 2.4 + sine(84, t) * env(t, 0.003, 0.025) * 0.5; } },
  whoosh: { label: 'Whoosh', seconds: 0.7, make: () => { const lp = lowpass(); return (t, r) => { const k = Math.sin((t / 0.7) * Math.PI); return lp(noise(r), 300 + k * 2600) * k * k * 1.3; }; } },
  pop: { label: 'Pop', seconds: 0.2, make: () => { const g = glide(); return (t) => g(300 + 900 * Math.min(1, t / 0.05)) * env(t, 0.002, 0.03) * 0.9; } },
  boing: { label: 'Boing', seconds: 0.9, make: () => { const g = glide(); return (t) => g(180 + 90 * Math.sin(t * 46) * Math.exp(-t * 3.5) + 120 * Math.exp(-t * 4)) * env(t, 0.005, 0.28) * 0.8; } },
  jump: { label: 'Jump', seconds: 0.4, make: () => { const g = glide(); return (t) => g(260 + 900 * t) * env(t, 0.01, 0.12) * 0.6; } },
  hit: { label: 'Thump', seconds: 0.4, make: () => { const g = glide(), lp = lowpass(); return (t, r) => g(150 * Math.exp(-t * 14) + 45) * env(t, 0.002, 0.09) + lp(noise(r), 1500) * env(t, 0.001, 0.02) * 1.4; } },
  splash: { label: 'Splash', seconds: 1.2, make: () => { const lp = lowpass(); return (t, r) => lp(noise(r), 3800 * Math.exp(-t * 2.2) + 350) * env(t, 0.01, 0.3) * 1.5; } },
  wind: { label: 'Wind', seconds: 6, loop: true, make: () => { const a = lowpass(), b = lowpass(); return (t, r) => b(a(noise(r), 420 + 260 * Math.sin((t * TAU) / 6) + 120 * Math.sin((t * TAU) / 2)), 900) * (2.6 + Math.sin((t * TAU) / 3)); } },
  rain: { label: 'Rain', seconds: 4, loop: true, make: () => { const lp = lowpass(); let drop = 0; return (_t, r) => { const n = noise(r); if (r() > 0.9994) drop = 1; drop *= 0.985; return (n - lp(n, 1100)) * 0.16 + n * drop * 0.22; }; } },
  thunder: { label: 'Thunder', seconds: 3.5, make: () => { const a = lowpass(), b = lowpass(); return (t, r) => b(a(noise(r), 140 + 900 * Math.exp(-t * 5)), 700) * (env(t, 0.02, 0.7) + 0.5 * env(t - 0.5, 0.1, 0.8)) * 7; } },
  waves: { label: 'Sea waves', seconds: 8, loop: true, make: () => { const lp = lowpass(); return (t, r) => { const k = 0.5 - 0.5 * Math.cos((t * TAU) / 4); return lp(noise(r), 350 + 1500 * k) * (0.18 + 0.75 * k * k); }; } },
  birds: { label: 'Birdsong', seconds: 5, loop: true, make: (rnd, s) => { const g = glide(), notes = Array.from({ length: 13 }, () => ({ at: rnd() * (s - 0.4), f: 2300 + rnd() * 1900, d: 0.06 + rnd() * 0.1, up: rnd() - 0.4 })); return (t) => { let f = 2500, a = 0; for (const n of notes) { const k = t - n.at; if (k >= 0 && k < n.d * 2) { f = n.f * (1 + n.up * k * 3 + 0.05 * Math.sin(k * 190)); a = Math.sin((k / (n.d * 2)) * Math.PI); } } return g(f) * a * 0.22; }; } },
  crickets: { label: 'Crickets', seconds: 3, loop: true, make: () => (t) => sine(4300, t) * Math.max(0, Math.sin(TAU * 27 * t)) * (t % 1 < 0.45 ? 1 : 0) * 0.1 },
  bell: { label: 'Bell', seconds: 2.4, make: () => (t) => [[1, 1, 0.9], [2.01, 0.55, 0.6], [2.98, 0.35, 0.4], [4.2, 0.2, 0.25]].reduce((s, [m, a, d]) => s + sine(660 * m, t) * a * env(t, 0.002, d), 0) * 0.35 },
  chime: { label: 'Magic chime', seconds: 1.8, make: () => (t) => [0, 1, 2, 3, 4, 5].reduce((s, i) => { const k = t - i * 0.07; return s + sine(880 * 2 ** ([0, 4, 7, 12, 16, 19][i] / 12), k) * env(k, 0.003, 0.35); }, 0) * 0.2 },
  sparkle: { label: 'Sparkle', seconds: 1.2, make: (rnd) => { const n = Array.from({ length: 12 }, () => [rnd() * 0.8, 2200 + rnd() * 3600]); return (t) => n.reduce((s, [at, f]) => s + sine(f, t - at) * env(t - at, 0.002, 0.07), 0) * 0.16; } },
  click: { label: 'Click', seconds: 0.08, make: () => (t, r) => noise(r) * env(t, 0.0005, 0.004) * 0.7 + sine(1900, t) * env(t, 0.0005, 0.008) * 0.4 },
  tick: { label: 'Tick', seconds: 0.06, make: () => (t) => sine(2600, t) * env(t, 0.0005, 0.006) * 0.5 },
  keys: { label: 'Typing', seconds: 1.6, loop: true, make: (rnd) => { const at = Array.from({ length: 15 }, (_, i) => [i * 0.105 + rnd() * 0.035, 0.5 + rnd() * 0.5]); return (t, r) => { let v = 0; for (const [a, k] of at) { const x = t - a; if (x > 0 && x < 0.03) v += noise(r) * env(x, 0.0005, 0.004) * 0.5 * k + sine(420, x) * env(x, 0.0005, 0.006) * 0.2 * k; } return v; }; } },
  rise: { label: 'Riser', seconds: 1.8, make: () => { const g = glide(), lp = lowpass(); return (t, r) => (lp(noise(r), 300 + 3800 * (t / 1.8) ** 2) * 0.7 + g(180 + 620 * (t / 1.8) ** 2) * 0.12) * (t / 1.8) ** 2 * Math.min(1, (1.8 - t) * 12); } },
  ding: { label: 'Ding', seconds: 1, make: () => (t) => [[1, 1], [2, 0.35], [3, 0.12]].reduce((s, [m, a]) => s + sine(1175 * m, t) * a, 0) * env(t, 0.002, 0.22) * 0.32 },
  door: { label: 'Door creak and shut', seconds: 1.3, make: () => { const g = glide(), lp = lowpass(); return (t, r) => (t < 0.85 ? Math.sign(g(70 + 45 * Math.sin(t * 5) + 25 * Math.sin(t * 31))) * 0.09 * Math.sin((t / 0.85) * Math.PI) : 0) + lp(noise(r), 480) * env(t - 0.9, 0.002, 0.07) * 4; } },
  heartbeat: { label: 'Heartbeat', seconds: 2, loop: true, make: () => (t) => { const k = t % 1; return (sine(56, k) * env(k, 0.01, 0.055) + sine(48, k - 0.24) * env(k - 0.24, 0.01, 0.06) * 0.8) * 1.1; } },
  engine: { label: 'Engine', seconds: 2, loop: true, make: () => { const lp = lowpass(); return (t, r) => lp((((t * 62) % 1) * 2 - 1) * 0.6 + (((t * 31) % 1) * 2 - 1) * 0.4 + noise(r) * 0.35, 620) * 0.6; } },
  rocket: { label: 'Rocket', seconds: 3, make: () => { const a = lowpass(); return (t, r) => a(noise(r), 260 + 900 * Math.min(1, t)) * Math.min(1, t * 2.5) * Math.min(1, (3 - t) * 1.4) * 2.6; } },
  laser: { label: 'Laser', seconds: 0.35, make: () => { const g = glide(); return (t) => Math.sign(g(1700 * Math.exp(-t * 8) + 120)) * env(t, 0.002, 0.09) * 0.32; } },
  applause: { label: 'Applause', seconds: 4, make: () => { const lp = lowpass(); let clap = 0; return (t, r) => { if (r() < 0.004) clap = 0.5 + r() * 0.5; clap *= 0.992; const n = noise(r); return (n - lp(n, 700)) * clap * 0.5 * Math.min(1, t * 3, (4 - t) * 1.2); }; } },
  donkey: { label: 'Donkey braying', seconds: 2.6, make: () => { const v = throat(); return (t, r) => { const k = t % 0.86, hee = swell(k, 0.02, 0.32, 0.05), haw = swell(k, 0.38, 0.8, 0.06), fade = clamp((2.6 - t) * 2, 0, 1); return v(hee ? 620 + 260 * k : 215 - 70 * (k - 0.38) + 14 * Math.sin(t * 160), hee ? [[1000, 160, 1], [2300, 240, 0.8], [3400, 400, 0.4]] : [[680, 130, 1.1], [1180, 170, 0.9], [2500, 300, 0.4]], noise(r) * (hee ? 0.55 : 0.25)) * (hee * 0.75 + haw) * fade * 7; }; } },
  dog: { label: 'Dog barking', seconds: 1.5, make: () => { const v = throat(); return (t, r) => { const k = t < 0.42 ? t : t < 0.98 ? t - 0.42 : t - 0.98, on = swell(k, 0.005, 0.2, 0.025) * Math.exp(-k * 5); return v(250 + 210 * Math.sin(clamp(k / 0.17, 0, 1) * Math.PI), [[720, 170, 1.2], [1350, 220, 1], [2700, 400, 0.4]], noise(r) * 0.6) * on * 9; }; } },
  cat: { label: 'Cat meowing', seconds: 1.1, make: () => { const v = throat(); return (t, r) => { const k = clamp(t / 1.0, 0, 1), open = Math.sin(k * Math.PI); return v(520 + 230 * Math.sin(k ** 0.7 * Math.PI) + 9 * Math.sin(t * 40), [[420 + 720 * open, 130, 1], [2300 - 900 * k, 180, 0.8], [3300, 300, 0.35]], noise(r) * 0.08) * swell(t, 0, 1.02, 0.12) * 6; }; } },
  hiss: { label: 'Cat hissing', seconds: 0.9, make: () => { const lp = lowpass(); return (t, r) => { const n = noise(r); return (n - lp(n, 2600)) * swell(t, 0, 0.88, 0.09) * (0.75 + 0.25 * Math.sin(t * 90)) * 0.55; }; } },
  rooster: { label: 'Rooster crowing', seconds: 2.5, make: () => { const v = throat(), parts: [number, number, number, number][] = [[0, 0.2, 560, 700], [0.26, 0.48, 760, 860], [0.54, 0.78, 880, 960], [0.84, 2.35, 1050, 560]]; return (t, r) => { const p = parts.find((q) => t >= q[0] && t < q[1]); if (!p) return v(600, [[1100, 200, 0], [2300, 200, 0], [3500, 300, 0]], 0); const k = (t - p[0]) / (p[1] - p[0]); return v(p[2] + (p[3] - p[2]) * k ** 1.8 + 22 * Math.sin(t * 95), [[1250, 180, 1], [2500, 240, 0.9], [3700, 400, 0.45]], noise(r) * 0.3) * swell(t, p[0], p[1], 0.035) * 6; }; } },
  sneeze: { label: 'Sneeze', seconds: 1.8, make: () => { const v = throat(), lp = lowpass(); return (t, r) => { const n = noise(r), high = n - lp(n, 2600), first = swell(t, 0.05, 0.42, 0.07), second = swell(t, 0.55, 1.02, 0.09), tsh = env(t - 1.12, 0.004, 0.06), oo = swell(t, 1.17, 1.62, 0.04) * Math.exp(-(t - 1.17) * 4.5), a = first || second; return v(a ? 300 + 130 * (first ? t : t - 0.3) : 430 - 330 * (t - 1.17), a ? [[760, 140, 1], [1350, 200, 0.6], [2700, 400, 0.2]] : [[360, 110, 1.3], [850, 170, 0.5], [2500, 400, 0.12]], n * (a ? 0.75 : 0.35)) * (first * 1.4 + second * 2.4 + oo * 6) + high * (first * 0.05 + second * 0.08 + tsh * 1.5); }; } },
  giggle: { label: 'Giggle', seconds: 1.7, make: () => { const v = throat(); return (t, r) => { const step = 0.165, i = Math.floor(t / step), k = t - i * step, on = i < 9 ? swell(k, 0.008, 0.115, 0.022) * (1 - i * 0.075) : 0; return v(430 - i * 13 + 60 * Math.sin((k / step) * Math.PI), [[640, 130, 1.1], [1500, 200, 0.7], [2900, 400, 0.25]], noise(r) * (k < 0.035 ? 1.2 : 0.3)) * on * 5; }; } },
  crash: { label: 'Glass and pots crashing', seconds: 1.8, make: (rnd) => { const n = Array.from({ length: 26 }, () => [rnd() ** 2 * 0.9, 700 + rnd() * 4800, 0.02 + rnd() * 0.14, 0.4 + rnd() * 0.6]), lp = lowpass(); return (t, r) => { let v = 0; for (const [at, f, d, a] of n) { const k = t - at; if (k > 0 && k < 1) v += sine(f, k) * env(k, 0.001, d) * a; } const x = noise(r); return v * 0.16 + (x - lp(x, 1400)) * env(t, 0.002, 0.12) * 0.6; }; } },
  punch: { label: 'Heavy punch', seconds: 0.5, make: () => { const g = glide(), a = lowpass(), b = lowpass(); return (t, r) => { const n = noise(r); return Math.tanh(g(190 * Math.exp(-t * 26) + 48) * env(t, 0.001, 0.1) * 1.9) + (n - a(n, 900)) * env(t, 0.0005, 0.012) * 1.3 + b(noise(r), 700) * env(t - 0.012, 0.002, 0.05) * 2.6; }; } },
  swish: { label: 'Fast swing', seconds: 0.32, make: () => { const a = lowpass(), b = lowpass(); return (t, r) => { const k = Math.sin(clamp(t / 0.3, 0, 1) ** 0.6 * Math.PI), n = a(noise(r), 900 + 5200 * k); return (n - b(n, 500 + 900 * k)) * k ** 3 * 2.2; }; } },
  clash: { label: 'Clash of metal', seconds: 1.6, make: (rnd) => { const n = Array.from({ length: 14 }, () => [1100 + rnd() * 6200, 0.08 + rnd() * 0.5, rnd()]), lp = lowpass(); return (t, r) => { const x = noise(r); return n.reduce((s, [f, d, a]) => s + sine(f, t) * a * env(t, 0.0008, d), 0) * 0.13 + (x - lp(x, 2500)) * env(t, 0.0005, 0.02); }; } },
  boom: { label: 'Explosion', seconds: 3.2, make: () => { const g = glide(), a = lowpass(), b = lowpass(); return (t, r) => Math.tanh(g(95 * Math.exp(-t * 5) + 28) * env(t, 0.003, 0.55) * 1.7 + b(a(noise(r), 5200 * Math.exp(-t * 7) + 170), 2600) * (env(t, 0.002, 0.24) * 3 + env(t, 0.06, 0.95) * 2.4)); } },
  rumble: { label: 'Shaking ground', seconds: 5, loop: true, make: () => { const a = lowpass(), b = lowpass(); let k = 0; return (t, r) => { if (r() < 0.00025) k = 1; k *= 0.9994; return b(a(noise(r), 130), 190) * (4.5 + 3 * Math.sin((t * TAU) / 2.5)) + a(noise(r), 130) * k * 2; }; } },
  slow: { label: 'Time slows down', seconds: 1.6, make: () => { const g = glide(), q = glide(), lp = lowpass(); return (t, r) => { const k = t / 1.6, f = 46 + 150 * Math.exp(-t * 2.6); return (g(f) * 0.6 + q(f * 1.51) * 0.16 + lp(noise(r), 180 + 1500 * (1 - k) ** 2) * 0.35) * Math.min(1, t / 0.05) * (1 - k) ** 1.4; }; } },
  charge: { label: 'Power building up', seconds: 3, make: () => { const g = glide(), q = glide(), lp = lowpass(); return (t, r) => { const k = t / 3; return (g(60 + 260 * k * k) * 0.35 + q(121 + 540 * k * k) * 0.18 * (1 + Math.sin(TAU * (8 + 22 * k) * t)) + lp(noise(r), 200 + 4200 * k ** 3) * 0.7) * k ** 1.4 * Math.min(1, (3 - t) * 30); }; } },
  crackle: { label: 'Electric crackle', seconds: 2, loop: true, make: () => { let k = 0; const lp = lowpass(); return (t, r) => { if (r() < 0.0011) k = 0.5 + r() * 0.5; k *= 0.985; const n = noise(r); return (n - lp(n, 1800)) * k * 0.9 + Math.sign(sine(100, t)) * 0.03 * (0.5 + 0.5 * sine(1.5, t)); }; } },
  taiko: { label: 'Taiko drum', seconds: 1.4, make: () => { const g = glide(), lp = lowpass(); return (t, r) => Math.tanh(g(70 + 60 * Math.exp(-t * 30)) * env(t, 0.002, 0.32) * 1.5) + lp(noise(r), 1300) * env(t, 0.001, 0.025) * 1.5; } },
  fire: { label: 'Fire crackle', seconds: 4, loop: true, make: () => { const lp = lowpass(); let c = 0; return (_t, r) => { if (r() < 0.00035) c = 1; c *= 0.94; return noise(r) * c * 0.6 + lp(noise(r), 210) * 0.9; }; } },
};

interface Mood { label: string; bpm: number; root: number; chords: number[][]; scale: number[]; bass: boolean; drums: boolean; pluck: number; pad: number; bright: number }
const MAJOR = [0, 2, 4, 7, 9], MINOR = [0, 3, 5, 7, 10];
export const MOODS: Record<string, Mood> = {
  calm: { label: 'Calm', bpm: 72, root: 57, chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], scale: MAJOR, bass: true, drums: false, pluck: 0.35, pad: 0.6, bright: 0.3 },
  happy: { label: 'Happy', bpm: 118, root: 60, chords: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]], scale: MAJOR, bass: true, drums: true, pluck: 0.75, pad: 0.25, bright: 0.6 },
  adventure: { label: 'Adventure', bpm: 126, root: 57, chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], scale: MINOR, bass: true, drums: true, pluck: 0.55, pad: 0.5, bright: 0.55 },
  mysterious: { label: 'Mysterious', bpm: 80, root: 55, chords: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [8, 11, 15]], scale: [0, 1, 3, 7, 8], bass: true, drums: false, pluck: 0.4, pad: 0.55, bright: 0.2 },
  sad: { label: 'Sad', bpm: 64, root: 57, chords: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 10, 14]], scale: MINOR, bass: true, drums: false, pluck: 0.4, pad: 0.55, bright: 0.2 },
  tense: { label: 'Tense', bpm: 104, root: 50, chords: [[0, 3, 6], [0, 3, 7], [1, 4, 7], [0, 3, 6]], scale: [0, 1, 3, 6, 7], bass: true, drums: true, pluck: 0.15, pad: 0.6, bright: 0.25 },
  lullaby: { label: 'Lullaby', bpm: 66, root: 65, chords: [[0, 4, 7], [5, 9, 12], [0, 4, 7], [7, 11, 14]], scale: MAJOR, bass: false, drums: false, pluck: 0.7, pad: 0.3, bright: 0.45 },
  comic: { label: 'Comic', bpm: 132, root: 60, chords: [[0, 4, 7], [2, 6, 9], [7, 11, 14], [0, 4, 7]], scale: [0, 2, 4, 6, 7, 9, 11], bass: true, drums: true, pluck: 0.8, pad: 0.05, bright: 0.7 },
  tech: { label: 'Technology', bpm: 108, root: 50, chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], scale: MINOR, bass: true, drums: true, pluck: 0.42, pad: 0.38, bright: 0.8 },
  upbeat: { label: 'Upbeat', bpm: 122, root: 55, chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], scale: MAJOR, bass: true, drums: true, pluck: 0.6, pad: 0.35, bright: 0.65 },
  battle: { label: 'Battle', bpm: 164, root: 50, chords: [[0, 7, 12], [8, 12, 15], [10, 14, 17], [7, 11, 14]], scale: MINOR, bass: true, drums: true, pluck: 0.7, pad: 0.45, bright: 0.85 },
  wonder: { label: 'Wonder', bpm: 84, root: 53, chords: [[0, 4, 7], [4, 7, 11], [9, 12, 16], [5, 9, 12]], scale: MAJOR, bass: true, drums: false, pluck: 0.5, pad: 0.6, bright: 0.45 },
};

export function makeSfx(name: string, seed: number): Pcm {
  const sfx = SFX[name];
  if (!sfx) throw new Error(`Unknown sound effect "${name}"`);
  const rnd = random(seed * 101 + 3), voice = sfx.make(rnd, sfx.seconds), n = Math.round(sfx.seconds * RATE), data = new Float32Array(n);
  for (let i = 0; i < n; i++) data[i] = voice(i / RATE, rnd);
  const edge = Math.round(RATE * 0.004);
  if (sfx.loop) {
    // Blend the end into the start so the loop has no seam.
    const x = Math.min(Math.round(RATE * 0.15), n >> 2);
    for (let i = 0; i < x; i++) { const k = i / x; data[i] = data[i] * k + data[n - x + i] * (1 - k); }
    return finish([data.slice(0, n - x)]);
  }
  for (let i = 0; i < edge; i++) data[n - 1 - i] *= i / edge;
  return finish([data]);
}

/** A little score: chords, bass, a wandering melody and light drums, as long as asked. */
export function makeMusic(mood: string, seed: number, seconds: number): Pcm {
  const m = MOODS[mood];
  if (!m) throw new Error(`Unknown music mood "${mood}"`);
  const n = Math.round(seconds * RATE), left = new Float32Array(n), right = new Float32Array(n), rnd = random(seed * 733 + 11);
  const beat = 60 / m.bpm, bar = beat * 4, hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
  const add = (at: number, length: number, pan: number, f: (t: number) => number) => {
    const from = Math.round(at * RATE), to = Math.min(n, from + Math.round(length * RATE)), l = Math.cos((pan + 1) * Math.PI / 4), r = Math.sin((pan + 1) * Math.PI / 4);
    for (let i = Math.max(0, from); i < to; i++) { const v = f((i - from) / RATE); left[i] += v * l; right[i] += v * r; }
  };
  const motif = Array.from({ length: 16 }, () => ({ play: rnd() < 0.62, degree: Math.floor(rnd() * m.scale.length), up: rnd() < 0.3 }));
  for (let b = 0; b * bar < seconds; b++) {
    const chord = m.chords[b % m.chords.length], at = b * bar;
    if (m.pad) chord.forEach((c, i) => { const f = hz(m.root + c); add(at, bar * 1.15, (i - 1) * 0.5, (t) => (sine(f, t) + 0.45 * sine(f * 1.004, t) + m.bright * 0.35 * sine(f * 2, t)) * Math.min(1, t / 0.5, Math.max(0, (bar * 1.15 - t) / 0.6)) * m.pad * 0.075); });
    if (m.bass) for (const q of m.drums ? [0, 2, 3] : [0, 2]) { const f = hz(m.root - 24 + chord[0]); add(at + q * beat, beat * 1.4, 0, (t) => (sine(f, t) + 0.35 * sine(f * 2, t)) * env(t, 0.01, 0.32) * 0.2); }
    for (let s = 0; s < 8; s++) {
      const step = motif[(b % 2) * 8 + s];
      if (!step.play || (b % 4 === 3 && s > 5)) continue;
      const note = m.root + 12 + m.scale[(step.degree + (s % 2 ? 0 : chord[0] % m.scale.length)) % m.scale.length] + (step.up ? 12 : 0), f = hz(note);
      add(at + (s * beat) / 2, 1.3, Math.sin(b + s) * 0.45, (t) => (sine(f, t) + m.bright * 0.5 * sine(f * 2, t) * Math.exp(-t * 6) + 0.2 * sine(f * 3, t) * Math.exp(-t * 10)) * env(t, 0.004, 0.26) * m.pluck * 0.16);
    }
    if (m.drums) for (let q = 0; q < 4; q++) {
      const drum = random(b * 40 + q + seed), g = glide();
      if (q % 2 === 0) add(at + q * beat, 0.3, 0, (t) => g(110 * Math.exp(-t * 20) + 45) * env(t, 0.002, 0.08) * 0.42);
      else { const lp = lowpass(); add(at + q * beat, 0.2, 0.1, (t) => { const x = noise(drum); return (x - lp(x, 1600)) * env(t, 0.001, 0.045) * 0.15; }); }
      add(at + (q + 0.5) * beat, 0.06, -0.3, (t) => { const x = noise(drum); return x * env(t, 0.0005, 0.012) * 0.06; });
    }
  }
  const tail = Math.min(n, Math.round(RATE * 1.2));
  for (let i = 0; i < tail; i++) { const k = i / tail; left[n - 1 - i] *= k; right[n - 1 - i] *= k; }
  return finish([left, right]);
}

function finish(channels: Float32Array[]): Pcm {
  let peak = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > peak) peak = v; }
  if (peak > 0.89) for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= 0.89 / peak;
  return { sampleRate: RATE, channels };
}
