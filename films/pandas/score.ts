import { Desk, type Buf, type Player } from '../players.ts';
import { when } from './timing.ts';

/**
 * The film's own score, played by arithmetic: taiko, shamisen, koto, shakuhachi, strings, choir, guitars and a piano, laid
 * out on the cuts, so that a drum falls where a blow falls. One theme runs through it: small and warm in the grove, torn
 * apart in the fight, whole again at dawn. It needs no model and no network, and follows the timing in edit.ts.
 */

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
