import { toWav } from '../../src/engine/mix.ts';
import { makeSfx } from '../../src/engine/synth.ts';
import { Desk, RATE } from '../players.ts';

/**
 * Music and noises for the trial, played by arithmetic and hung on the cuts. The tunes are older than any right to them:
 * "Silent Night" (Gruber, 1818) on a music box, and "Deck the Halls" (Welsh, 16th century) on plucked strings.
 */
const SILENT: [number, number][] = [[67, 1.5], [69, 0.5], [67, 1], [64, 3], [67, 1.5], [69, 0.5], [67, 1], [64, 3], [74, 2], [74, 1], [71, 3], [72, 2], [72, 1], [67, 3], [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1], [67, 1.5], [69, 0.5], [67, 1], [64, 3]];
/** One chord for each bar of three. */
const UNDER: number[][] = [[48, 55, 64], [48, 55, 64], [48, 55, 64], [48, 55, 64], [43, 55, 62], [43, 53, 59], [48, 55, 64], [48, 52, 60], [41, 57, 60], [41, 57, 60], [48, 55, 64], [48, 55, 64]];
const DECK: [number, number][] = [[79, 1.5], [77, 0.5], [76, 1], [74, 1], [72, 1], [74, 1], [76, 1], [72, 1], [74, 0.5], [76, 0.5], [77, 0.5], [74, 0.5], [76, 1.5], [74, 0.5], [72, 1], [71, 1], [72, 2]];

export function sound(at: Record<string, number>, seconds: number): Uint8Array {
  const k = new Desk(seconds), noise = (name: string, t: number, v: number, o: { pan?: number; from?: number; long?: number; swell?: number } = {}) => {
    const pcm = makeSfx(name, Math.round(t * 10) + 3), l = pcm.channels[0], r = pcm.channels[1] ?? pcm.channels[0], all = o.long ?? l.length / RATE, start = Math.round(t * RATE), a = Math.cos(((o.pan ?? 0) + 1) * Math.PI / 4) * 1.41 * v, b = Math.sin(((o.pan ?? 0) + 1) * Math.PI / 4) * 1.41 * v;
    for (let i = 0; i < all * RATE && start + i < noises.l.length; i++) { const s = i / RATE, e = o.long ? Math.min(1, s / (o.swell ?? 0.5), (all - s) / 0.6) : 1, q = (i + Math.round((o.from ?? 0) * RATE)) % l.length; if (start + i < 0) continue; noises.l[start + i] += l[q] * a * e; noises.r[start + i] += r[q] * b * e; }
  }, noises = { l: new Float32Array(k.l.length), r: new Float32Array(k.l.length) };
  const tune = (who: 'box' | 'strings' | 'pluck' | 'flute' | 'piano' | 'choir', notes: [number, number][], t: number, beat: number, v: number, o: { up?: number; to?: number; pan?: number; hall?: number } = {}) => { for (const [m, n] of notes) { if (t > (o.to ?? 1e9)) break; k.play(who, m + (o.up ?? 0), t, n * beat * 0.96, v, { pan: o.pan ?? 0, hall: o.hall ?? 0.5 }); t += n * beat; } };

  // The valley: wind far away, and a music box that somebody has wound up.
  { const t = at.valley + 0.7, b = 0.46; tune('box', SILENT, t, b, 0.6, { up: 12, to: at.tree - 0.5, hall: 0.6 }); for (let i = 0; i < 4; i++) UNDER[i].forEach((m, j) => k.play('strings', m, t + i * 3 * b, 3 * b, 0.13, { pan: j * 0.4 - 0.4, hall: 0.7 })); for (let i = 0; i < 4; i++) k.play('box', 60 + [0, 7, 4, 7][i], t + (i * 3 + 1.5) * b, 1, 0.25, { pan: -0.3, hall: 0.6 }); noise('wind', 0, 0.16, { long: at.tree + 0.3 }); }
  // The tree: plucked, in a hurry, and out of breath where they are.
  { const t = at.tree, b = 0.27, low = [48, 55, 52, 55]; tune('pluck', DECK, t + 0.1, b, 0.5, { up: -12, to: t + 3.9, pan: 0.2, hall: 0.25 }); tune('box', DECK, t + 0.1, b, 0.22, { up: 12, to: t + 2.7, hall: 0.4 });
    for (let i = 0; i < 14; i++) k.play('pluck', low[i % 4] - (i % 8 > 5 ? 5 : 0), t + 0.1 + i * b, 0.25, 0.42, { pan: -0.3, hall: 0.2 });
    [71, 72, 74, 76, 77, 79, 81, 83].forEach((m, i) => k.play('spiccato', m, t + 5.4 + i * 0.135, 0.1, 0.25 + i * 0.05, { pan: 0.2, hall: 0.3 })); k.play('box', 91, t + 4.2, 1, 0.5, { hall: 0.6 }); k.play('box', 96, t + 4.35, 1, 0.5, { hall: 0.6 });
    for (const m of [48, 55, 64, 72, 76, 79]) k.play('pluck', m, t + 7.75, 1.4, 0.45, { pan: (m - 62) / 40, hall: 0.4 }); for (let i = 0; i < 5; i++) k.play('sleigh', 0, t + 7.75 + i * 0.17, 0.3, 0.5, { pan: 0.3, hall: 0.3 });
    noise('fire', t, 0.5, { long: 9, pan: -0.6 }); noise('footsteps', t + 5.45, 0.7, { long: 1, pan: -0.4, swell: 0.02 }); noise('swish', t + 6.5, 0.7); noise('hit', t + 6.95, 1.1); noise('boing', t + 6.6, 0.22); noise('hit', t + 7.12, 0.5, { pan: 0.4 }); noise('swish', t + 0.95, 0.25, { pan: -0.4 }); noise('swish', t + 1.75, 0.25, { pan: -0.4 }); }
  // The gift: nearly nothing, until the light.
  { const t = at.gift, on = t + 4.6, b = 0.56; noise('wind', t, 0.13, { long: 11.8 }); k.play('drone', 45, t + 0.3, 4, 0.16, { hall: 0.6 }); [[69, 0.8], [72, 1.7], [71, 2.7], [67, 3.5]].forEach(([m, s]) => k.play('piano', m, t + s, 1.6, 0.3, { hall: 0.6 }));
    noise('chime', on - 0.05, 0.16); tune('box', SILENT, on + 0.2, b, 0.62, { up: 12, to: at.thread - 0.5, hall: 0.65 });
    for (let i = 0; i < 4; i++) UNDER[i + (i > 2 ? 1 : 0)].forEach((m, j) => { k.play('strings', m, on + 0.2 + i * 3 * b, 3 * b + 0.2, 0.2 + i * 0.05, { pan: j * 0.5 - 0.5, hall: 0.7 }); if (i > 1) k.play('choir', m + 12, on + 0.2 + i * 3 * b, 3 * b + 0.2, 0.2, { pan: 0.4 - j * 0.4, hall: 0.8 }); }); }
  // The storm: the same tune, low and in the minor, against the wind.
  { const t = at.thread, end = seconds, b = 0.5, minor = SILENT.map(([m, n]): [number, number] => [m % 12 === 4 || m % 12 === 9 || m % 12 === 11 ? m - 1 : m, n]); noise('wind', t - 0.2, 0.62, { long: end - t, swell: 0.6, pan: -0.3 }); noise('wind', t, 0.42, { long: end - t, from: 2.6, swell: 1, pan: 0.5 });
    k.play('drone', 36, t, end - t, 0.5, { hall: 0.4 }); tune('strings', minor, t + 0.5, b, 0.42, { up: -12, to: end - 0.8, pan: -0.2 }); tune('strings', minor, t + 0.5, b, 0.3, { up: 0, to: end - 0.8, pan: 0.3 }); for (let i = 0; i < 6; i++) { k.play('drum', 31, t + 0.5 + i * 3 * b * 0.8, 1, 0.3, { hall: 0.4 }); } k.play('box', 91, t + 5.1, 2, 0.3, { hall: 0.8 }); k.play('box', 88, t + 5.6, 2, 0.25, { hall: 0.8 });
    for (let s = 0; s < 11; s++) noise('footsteps', t + s * 0.667, 0.5, { long: 0.3, swell: 0.02, pan: -0.2 }); }
  k.finish();
  // The desk makes its music as loud as it goes. The quiet of this film comes back here, with the noises on top.
  const loud = (t: number) => 0.3 + 0.12 * Math.max(0, 1 - Math.abs(t - at.gift - 9.5) / 3) + (t > at.thread ? 0.08 : 0), left = new Float32Array(k.l.length), right = new Float32Array(k.l.length);
  for (let i = 0; i < left.length; i++) { const t = i / RATE, g = loud(t) * Math.min(1, t / 0.6, Math.max(0, (seconds - t) / 0.9)), q = Math.min(1, t / 0.6, Math.max(0, (seconds - t) / 0.9)) * 0.55; left[i] = Math.tanh((k.l[i] * g + noises.l[i] * q) * 1.3); right[i] = Math.tanh((k.r[i] * g + noises.r[i] * q) * 1.3); }
  return toWav({ sampleRate: RATE, channels: [left, right] });
}
