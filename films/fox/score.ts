import { spawnSync } from 'node:child_process';
import { Desk, type Player } from '../players.ts';

/**
 * A waltz for a fox, played by arithmetic: piano, music box, plucked strings, a flute and a few bowed ones, laid out on the scenes.
 * One small tune goes through it. It is alone on white paper, learns to dance with the first colour, is alone again in the evening,
 * and is answered by a second voice when the friend says hello.
 */
/** The tune, in [note, beats]: three beats to a bar, sixteen bars. */
const TUNE: [number, number][] = [[67, 2], [72, 1], [76, 2], [74, 1], [72, 1], [74, 1], [76, 1], [69, 3], [65, 2], [69, 1], [74, 2], [72, 1], [71, 1], [72, 1], [74, 1], [67, 3], [67, 2], [72, 1], [76, 2], [79, 1], [77, 1], [76, 1], [74, 1], [81, 3], [79, 1], [77, 1], [76, 1], [74, 2], [71, 1], [72, 3], [0, 3]];
/** A chord for every bar: the bass, then two or three notes for the other hand. */
const BARS: number[][] = [[48, 64, 67], [48, 64, 67], [45, 60, 64], [45, 60, 64], [41, 57, 60], [50, 57, 65], [43, 59, 65], [43, 59, 65], [48, 64, 67], [48, 64, 67], [41, 60, 65], [41, 60, 65], [43, 60, 64], [43, 59, 65], [48, 64, 67], [48, 60, 64]];

export function score(from: Record<string, number>, seconds: number): Uint8Array {
  const k = new Desk(seconds), at = (n: string) => from[n] ?? 0;
  const tune = (who: Player, t0: number, t1: number, beat: number, v: number, o: { up?: number; skip?: number; pan?: number; hall?: number } = {}) => { let b = -(o.skip ?? 0); for (let round = 0; round < 6; round++) for (const [m, n] of TUNE) { const t = t0 + b * beat; b += n; if (t < t0 - 0.01) continue; if (t >= t1 - 0.05) return; if (m) k.play(who, m + (o.up ?? 0), t, Math.min(n * beat * 0.97, t1 - t), v, { pan: o.pan ?? 0, hall: o.hall ?? 0.45 }); } };
  /** Oom-pah-pah: the bass on one, the plucked strings on two and three. */
  const dance = (t0: number, t1: number, beat: number, v: number, o: { first?: number; low?: Player; high?: Player; bow?: number } = {}) => { for (let i = 0; t0 + i * beat < t1 - 0.05; i++) { const t = t0 + i * beat, [b, ...up] = BARS[(Math.floor(i / 3) + (o.first ?? 0)) % 16]; if (i % 3 === 0) { k.play(o.low ?? 'koto', b, t, beat * 1.6, v, { pan: -0.2, hall: 0.3 }); if (o.bow) up.forEach((m, j) => k.play('strings', m, t, Math.min(beat * 3, t1 - t), o.bow!, { pan: j * 0.6 - 0.3, hall: 0.5 })); } else up.forEach((m, j) => k.play(o.high ?? 'pluck', m, t + j * 0.008, beat * 0.5, v * (i % 3 === 1 ? 0.72 : 0.6), { pan: 0.25 + j * 0.1, hall: 0.3 })); } };
  const paper = at('A sheet of paper'), hill = at('A hill to walk on'), world = at('A sea, a tree and a sun'), dusk = at('Evening'), friend = at('One thing more'), night = at('Somebody to pass the paint'), B = 0.42;
  // The title: a few steps on the music box.
  [[67, 0.35], [72, 0.8], [76, 1.25], [74, 1.9], [72, 2.4]].forEach(([m, t]) => k.play('box', m + 12, t, 2, 0.4, { pan: 0.15, hall: 0.6 }));
  // White paper: single notes with much room between them.
  const lone: [number, number][] = [[67, 0.6], [72, 1.9], [76, 2.7], [74, 4.6], [72, 5.5], [69, 6.9]], drop = at('drop'); for (const [m, t] of lone) if (paper + t < drop - 0.3) k.play('piano', m, paper + t, 2.4, 0.34, { pan: -0.1, hall: 0.65 }); for (const [m, t] of [[48, 0.6], [45, 4.6]]) k.play('piano', m, paper + t, 3.5, 0.24, { pan: -0.3, hall: 0.6 });
  // The first colour: the dance looks for its feet, then has them.
  [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => k.play('box', m + 12, drop + 0.1 + i * 0.075, 2, 0.34, { pan: i * 0.1 - 0.3, hall: 0.6 })); dance(drop + 1.3, hill, B * 1.1, 0.34, { first: 0 }); tune('flute', drop + 1.3 + B * 1.1 * 6, hill, B * 1.1, 0.34, { skip: 6, up: 0, pan: -0.15 });
  // A walk, and then the whole world.
  dance(hill, world, B, 0.46, { first: 0, low: 'koto' }); tune('piano', hill, world, B, 0.5, { pan: -0.1 }); tune('flute', hill + B * 9, world, B, 0.26, { skip: 9, up: 12, pan: 0.3 });
  dance(world, dusk - 0.3, B, 0.46, { first: 8, bow: 0.13 }); tune('piano', world, dusk - 0.3, B, 0.4, { skip: 24, pan: -0.15 }); tune('strings', world, dusk - 0.3, B, 0.18, { skip: 24, up: 12, pan: 0.2, hall: 0.6 }); tune('box', world + B * 12, dusk - 0.3, B, 0.24, { skip: 36, up: 12, pan: 0.4 });
  // Evening: the tune alone, slow, and it does not finish.
  k.play('drone', 45, dusk, friend - dusk + 1.5, 0.3, { hall: 0.5 }); for (const [m, t] of [[76, 0.6], [74, 1.7], [72, 2.8], [69, 4], [67, 5.6]]) if (dusk + t < friend + 0.6) k.play('piano', m - 12, dusk + t, 2.6, 0.38, { pan: -0.1, hall: 0.7 }); tune('flute', dusk + 2.4, friend, 0.62, 0.2, { up: 0, hall: 0.8, pan: 0.3 });
  // One thing more: small quick notes while the brush goes, held breath, and an answer.
  const hello = at('hello'), idea = friend + 1.1, brush = at('brush'); [72, 76, 79].forEach((m, i) => k.play('box', m + 12, idea + i * 0.09, 2, 0.32, { hall: 0.6 })); dance(idea + 0.8, brush, B * 1.15, 0.26, { first: 4 });
  for (let i = 0, t = brush; t < hello - 2; i++, t += B / 2) { const c = BARS[Math.floor(i / 6) % 4 === 3 ? 6 : [0, 2, 4, 6][Math.floor(i / 6) % 4]]; k.play('pluck', [c[1], c[2], c[1] + 12, c[2], c[1] + 12, c[2] + 12][i % 6], t, 0.3, 0.3, { pan: i % 2 ? 0.35 : -0.1, hall: 0.35 }); if (i % 6 === 0) k.play('koto', c[0], t, 1.4, 0.34, { pan: -0.3, hall: 0.35 }); }
  k.play('tremolo', 79, hello - 1.9, 1.7, 0.14, { hall: 0.6 }); k.play('strings', 67, hello - 1.9, 1.7, 0.16, { hall: 0.6 });
  const full = hello + 0.75, end = seconds - 2.8; dance(full, end, B, 0.46, { first: 0, bow: 0.14 }); tune('piano', full, end, B, 0.42, { pan: -0.2 }); tune('flute', full, end, B, 0.3, { up: 12, pan: 0.3, hall: 0.6 }); tune('strings', night, end, B, 0.15, { skip: Math.round((night - full) / B), up: 0, pan: 0.1, hall: 0.6 });
  // The last chord, put down one note after another.
  [48, 55, 60, 64, 67, 72, 76, 84].forEach((m, i) => { k.play('piano', m, end + 0.05 + i * 0.09, 2.6, 0.42, { pan: i * 0.09 - 0.3, hall: 0.65 }); if (i > 3) k.play('box', m + 12, end + 0.1 + i * 0.09, 2.4, 0.22, { pan: 0.3, hall: 0.6 }); });
  k.finish(); const raw = new Float32Array(k.l.length * 2); for (let i = 0; i < k.l.length; i++) { raw[2 * i] = k.l[i]; raw[2 * i + 1] = k.r[i]; }
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0', '-b:a', '224k', '-f', 'mp3', 'pipe:1'], { input: Buffer.from(raw.buffer), maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(`The music could not be written: ${r.stderr}`); return new Uint8Array(r.stdout);
}
