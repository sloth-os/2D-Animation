import { spawnSync } from 'node:child_process';
import { Desk } from '../players.ts';

/**
 * Music for The Letter, played by arithmetic. It keeps out of the way of the words: single piano notes while they wait, almost nothing while she reads,
 * everything at once when she understands, plucked strings for the onions, and the whole tune only for the last picture, which has no words.
 */
const TUNE: [number, number][] = [[64, 1.5], [67, 0.5], [72, 2], [71, 1], [67, 1], [69, 3], [67, 1], [65, 1.5], [69, 0.5], [74, 2], [72, 1], [69, 1], [67, 4], [64, 1.5], [67, 0.5], [76, 2], [74, 1], [72, 1], [72, 1.5], [71, 0.5], [72, 4]];
const CHORDS: number[][] = [[48, 60, 64], [48, 59, 64], [45, 60, 64], [45, 60, 67], [41, 57, 60], [50, 57, 65], [43, 59, 65], [43, 59, 62], [48, 60, 64], [45, 60, 64], [41, 57, 65], [48, 60, 64]];
export function score(from: Record<string, number>, seconds: number): Uint8Array {
  const k = new Desk(seconds), at = (n: string) => from[n] ?? 0, soft = (list: [number, number][], t0: number, v = 0.3) => list.forEach(([m, t]) => k.play('piano', m, t0 + t, 2.8, v, { pan: -0.12, hall: 0.65 }));
  // The kitchen: the first notes of the tune, which stop before they are answered.
  soft([[60, 0.5], [64, 1.0], [67, 1.5], [72, 2.4]], 0, 0.36); k.play('strings', 48, 0.3, 3.6, 0.1, { hall: 0.7 }); soft([[69, 0], [65, 0.8]], at('n1') - 0.9, 0.24); soft([[64, 0.1], [62, 1.0], [57, 2.0]], at('n2') - 0.2, 0.2);
  // Two people who know each other: light steps on plucked strings under his answer and her laugh.
  const steps = (t0: number, t1: number, v: number, beat = 0.42) => { const low = [48, 55, 45, 52, 41, 48, 43, 50], up = [[64, 67], [60, 64], [57, 60], [59, 65]]; for (let i = 0; t0 + i * beat < t1; i++) { const t = t0 + i * beat; if (i % 2 === 0) k.play('koto', low[(i / 2) % 8], t, 0.8, v, { pan: -0.25, hall: 0.35 }); else for (const m of up[Math.floor(i / 4) % 4]) k.play('pluck', m, t, 0.3, v * 0.62, { pan: 0.25, hall: 0.35 }); } };
  steps(at('o2') + 0.3, at('o3') + 2.9, 0.2); [72, 67, 64].forEach((m, i) => k.play('pluck', m + 12, at('o3') + 3.5 + i * 0.13, 0.3, 0.2, { pan: 0.2, hall: 0.5 }));
  // She reads. One high note is held, and the piano counts the lines.
  const page = at('The page'), sad = at('n4'), wow = at('n6'), burst = wow + 3.05; k.play('strings', 76, page + 0.3, sad - page - 0.5, 0.07, { hall: 0.8 }); soft([[64, 0.6], [67, 1.8], [71, 3.0]], page, 0.2); k.play('strings', 45, sad - 0.7, 3.4, 0.13, { hall: 0.7 }); soft([[60, 0], [57, 0.9]], sad - 0.4, 0.26); soft([[57, 0], [56, 1.3], [52, 2.6]], at('n5') + 0.2, 0.2);
  // She reads on, and it dawns on her: the notes climb faster than she can say it.
  const dawn = at('n6') - 1.4; k.play('tremolo', 67, dawn, burst - dawn, 0.09, { hall: 0.6 }); k.play('tremolo', 74, dawn + 1.2, burst - dawn - 1.2, 0.1, { hall: 0.6 }); [55, 59, 62, 65, 67, 71, 74, 77].forEach((m, i) => k.play('piano', m, dawn + 0.5 + i * ((burst - dawn - 0.55) / 8), 1.2, 0.2 + i * 0.022, { pan: -0.2 + i * 0.05, hall: 0.55 }));
  for (const [i, m] of [48, 60, 64, 67, 72, 76, 79].entries()) { k.play('piano', m, burst + i * 0.03, 2.6, 0.36, { hall: 0.6 }); k.play('strings', m, burst, 2.6, 0.12, { hall: 0.6 }); } [84, 88, 91, 96].forEach((m, i) => k.play('box', m, burst + 0.15 + i * 0.09, 1.8, 0.2, { pan: 0.3, hall: 0.6 }));
  { let t = burst + 0.55; for (const [m, b] of [[76, 1], [74, 0.5], [72, 0.5], [79, 1], [77, 0.5], [76, 0.5], [74, 1.5], [72, 1.5]] as [number, number][]) { if (t < at('Onions') - 0.2) { k.play('flute', m + 12, t, b * 0.4, 0.2, { pan: 0.25, hall: 0.6 }); k.play('pluck', m, t, 0.3, 0.24, { pan: -0.2, hall: 0.4 }); } t += b * 0.42; } }
  // Onions, and soup from a can.
  steps(at('n7') + 1.9, at('o7') + 1.2, 0.17, 0.46);
  // The last picture: the whole tune, once, on a violin, as she might have played it.
  const heart = at('n9') - 0.2, beat = 0.58; let t = heart + 0.5; for (const [m, b] of TUNE) { if (t < seconds - 0.8) { k.play('strings', m + 12, t, Math.min(b * beat + 0.12, seconds - t), 0.2, { pan: 0.12, hall: 0.7 }); k.play('flute', m + 12, t, b * beat, 0.05, { pan: 0.2, hall: 0.7 }); } t += b * beat; }
  CHORDS.forEach((c, i) => c.forEach((m, j) => { const s = heart + 0.5 + i * 4 * beat + j * 0.09; if (s < seconds - 1) k.play('piano', m, s, 2.6, 0.24, { pan: -0.2 + j * 0.1, hall: 0.6 }); }));
  k.finish(); const raw = new Float32Array(k.l.length * 2); for (let i = 0; i < k.l.length; i++) { raw[2 * i] = k.l[i]; raw[2 * i + 1] = k.r[i]; }
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0', '-b:a', '224k', '-f', 'mp3', 'pipe:1'], { input: Buffer.from(raw.buffer), maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(`The music could not be written: ${r.stderr}`); return new Uint8Array(r.stdout);
}
