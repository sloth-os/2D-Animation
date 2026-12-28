import { describe, expect, it } from 'vitest';
import { loudness, truePeak } from '../src/review/loudness.ts';
import { drawSheet, lookAt, plan, readJson, type Ask } from '../src/review/look.ts';
import { checkFile, measureSound, smear, Watcher } from '../src/review/measure.ts';
import { quickStart } from '../src/review/facts.ts';
import { measure, picturesFor, review, reviewPage, verdict } from '../src/review/review.ts';
import { finding, smallSize, type Glimpse, type Kit, type Source } from '../src/review/types.ts';
import type { Pcm } from '../src/engine/types.ts';
import { nodeKit } from '../server/review-file.ts';

const W = 192, H = 108, FPS = 24;
type Paint = (x: number, y: number, f: number) => [number, number, number];
const smooth: Paint = (x, y, f) => [80 + 40 * Math.sin((x + f) / 20), 90 + 40 * Math.sin(y / 15), 120];
const shot = (paint: Paint, f: number) => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = paint(x, y, f), i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; } return d; };
const watch = (paint: Paint, seconds = 4) => { const w = new Watcher({ width: W, height: H }, FPS); for (let f = 0; f < seconds * FPS; f++) w.frame({ at: f / FPS, small: shot(paint, f) }); return w.done(); };
const kinds = (r: { findings: { kind: string; level: string }[] }) => r.findings.map((f) => `${f.kind}:${f.level}`);
const tone = (amp: number, seconds = 5, hz = 997, rate = 48000): Pcm => { const c = Float32Array.from({ length: seconds * rate }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate)); return { sampleRate: rate, channels: [c, c.slice()] }; };

describe('what can be counted in the picture', () => {
  it('lets a good film pass', () => { expect(kinds(watch(smooth))).toEqual([]); });
  it('finds a gap to black, and accepts a fade', () => {
    expect(kinds(watch((x, y, f) => (f === 40 || f === 41 ? [0, 0, 0] : smooth(x, y, f))))).toEqual(['black:blocker']);
    expect(kinds(watch((x, y, f) => { const k = Math.min(1, Math.abs(f - 48) / 20), [r, g, b] = smooth(x, y, f); return [r * k, g * k, b * k]; }))).toEqual([]);
  });
  it('finds one frame that does not belong, and a part that vanishes', () => {
    const other: Paint = (x, y, f) => (f === 50 ? [200, (x * 7) % 255, 20] : smooth(x, y, f)), r = watch(other); expect(kinds(r)).toEqual(['glitch:blocker']); expect(r.findings[0].at).toBeCloseTo(50 / FPS, 2); expect(r.shots).toEqual([0]);
    const part: Paint = (x, y, f) => (x > 60 && x < 130 && y > 20 && y < 80 && f !== 60 ? [230, 210, 60] : smooth(x, y, 0)); expect(kinds(watch(part))).toEqual(['glitch:issue']);
  });
  it('knows a hop from a fault', () => {
    // A striped figure that comes down by a few dots for one frame, as at the lowest point of a jump.
    const hop: Paint = (x, y, f) => { const v = y - (f === 60 ? 2 : 0); return x > 50 && x < 150 && v > 20 && v < 110 ? ((v >> 2) + (x >> 3)) % 2 ? [240, 220, 60] : [40, 30, 90] : smooth(x, y, 0); }; expect(kinds(watch(hop)).filter((k) => k.startsWith('glitch'))).toEqual([]);
    const gone: Paint = (x, y, f) => (f === 60 ? smooth(x, y, 0) : hop(x, y, 0)); expect(kinds(watch(gone))).toContain('glitch:issue');
  });
  it('counts shots, and keeps still for a held picture', () => {
    const two = watch((x, y, f) => (f < 48 ? smooth(x, y, f) : [220, 60 + (x + f) % 60, 40])); expect(two.shots).toHaveLength(2); expect(two.shots[1]).toBeCloseTo(2, 1); expect(two.findings).toEqual([]);
    expect(kinds(watch((x, y) => smooth(x, y, 0), 6))).toEqual(['freeze:note']);
    const lamp = watch((x, y, f) => { const k = f >= 40 && f < 43 ? 0.5 : 1, [r, g, b] = smooth(x, y, f); return [r * k, g * k, b * k]; }); expect(lamp.shots).toEqual([0]); expect(kinds(lamp)).toEqual(['glitch:note']);
  });
  it('warns of flashing, but not of digits that change', () => {
    const flash = watch((_x, _y, f) => (f > 30 && f < 80 && f % 6 < 3 ? [240, 240, 240] : [30, 30, 30])); expect(flash.findings.find((f) => f.kind === 'flashes')?.level).toBe('blocker');
    const slow = watch((_x, _y, f) => (f % 24 < 12 ? [240, 240, 240] : [30, 30, 30])); expect(slow.findings.some((f) => f.kind === 'flashes')).toBe(false);
    const noise = watch((x, y, f) => (((x >> 3) * 7 + (y >> 3) * 13 + f * 5) % 11 < 5 ? [220, 220, 220] : [40, 40, 40])); expect(noise.findings.some((f) => f.kind === 'flashes')).toBe(false);
  });
  it('finds edges that are stretched into streaks', () => {
    const w = 960, h = 540, hash = (x: number, y: number) => (((x >> 3) * 73 + (y >> 2) * 151 + (x >> 4) * (y >> 3) * 31) % 200) + 20, make = (from: number) => { const g = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = hash(x, Math.min(y, from)); return g; };
    expect(smear(make(h - 14), w, h, 'bottom')).toBeGreaterThan(0.6); expect(smear(make(h), w, h, 'bottom')).toBeLessThan(0.3);
  });
});

describe('what can be counted in the sound and the file', () => {
  it('measures loudness as the standard does', () => { expect(loudness(tone(10 ** (-23 / 20)))).toBeCloseTo(-23, 0); expect(loudness(tone(10 ** (-23 / 20), 5, 997, 44100))).toBeCloseTo(-23, 0); expect(loudness(tone(0))).toBe(-Infinity); expect(truePeak(tone(0.5, 2, 11999))).toBeCloseTo(-6, 0); });
  it('names what is wrong', () => {
    const k = (p: Pcm | null, s = 5, e = true) => measureSound(p, s, e).findings.map((f) => `${f.kind}:${f.level}`); expect(k(tone(0.19))).toEqual([]); expect(k(null)).toEqual(['sound:blocker']); expect(k(null, 5, false)).toEqual(['sound:note']); expect(k(tone(0))).toEqual(['sound:blocker']); expect(k(tone(0.02))).toEqual(['loudness:issue']);
    const cut = tone(3); for (const c of cut.channels) c.forEach((v, i) => { c[i] = Math.max(-1, Math.min(1, v)); }); expect(k(cut)).toEqual(['loudness:issue', 'clipping:issue']); const one = tone(0.3); one.channels[1].fill(0); expect(k(one)).toContain('sound:issue'); expect(k(tone(0.19), 20)).toEqual(['length:issue']);
    const gap = tone(0.19, 20); for (const c of gap.channels) c.fill(0, 48000 * 5, 48000 * 9); const f = measureSound(gap, 20, true).findings; expect(f.map((x) => x.kind)).toEqual(['silence']); expect(f[0].at).toBeCloseTo(5, 1);
  });
  it('knows which files play everywhere', async () => {
    const good = { container: 'mp4', bytes: 9e6, video: 'h264', pixels: 'yuv420p', audio: 'aac', quickStart: true }, of = (more: object, size = {}) => checkFile({ width: 1920, height: 1080, fps: 24, seconds: 20, file: { ...good, ...more }, ...size }); expect(of({})).toEqual([]); expect(of({ pixels: 'yuv444p' })[0].level).toBe('issue'); expect(of({ quickStart: false })).toHaveLength(1); expect(of({}, { width: 1279 })).toHaveLength(1);
    const box = (...b: [string, number][]) => { const all = new Uint8Array(b.reduce((n, x) => n + x[1], 0)), v = new DataView(all.buffer); let at = 0; for (const [t, n] of b) { v.setUint32(at, n); for (let i = 0; i < 4; i++) all[at + 4 + i] = t.charCodeAt(i); at += n; } return async (a: number, z: number) => all.slice(a, z); };
    expect(await quickStart(box(['ftyp', 24], ['moov', 40], ['mdat', 99]))).toBe(true); expect(await quickStart(box(['ftyp', 24], ['free', 8], ['mdat', 99], ['moov', 40]))).toBe(false); expect(await quickStart(box(['junk', 8]))).toBe(undefined);
  });
});

/** A film of three shots, for the model to look at. */
const film = async (kit?: Kit): Promise<Source> => { const k = kit ?? await nodeKit(), paint: Paint = (x, y, f) => (f < 72 ? smooth(x, y, f) : f < 144 ? [220, 60 + ((x + f) % 60), 40] : [20 + ((y + f) % 50), 150, 60]); return { name: 'Three shots.mp4', width: 640, height: 360, fps: FPS, seconds: 9, file: null, kit: k, small: smallSize(640, 360), sound: async () => tone(0.19, 9), async *watch(): AsyncGenerator<Glimpse> { for (let f = 0; f < 216; f++) yield { at: f / FPS, small: shot(paint, f) }; }, picture: async (at) => { const c = k.canvas(W, H), d = c.ctx.createImageData(W, H); d.data.set(shot(paint, Math.round(at * FPS))); c.ctx.putImageData(d, 0, 0); return { image: c.canvas, width: W, height: H }; } }; };
describe('a model that looks', () => {
  it('sees every shot, and never more than was said', async () => {
    const p = plan([0, 3, 6], 9, [{ at: 1, change: 3 }], 4, FPS); expect(p.map((s) => s.kind)).toEqual(['across', 'moments', 'moments', 'strips']); for (const from of [0, 3, 6]) expect(p[1].cells.concat(p[2].cells).some((c) => c.at >= from && c.at < from + 3)).toBe(true);
    const many = plan(Array.from({ length: 200 }, (_, i) => i * 0.5), 100, [], 12, FPS); expect(many.length).toBeLessThanOrEqual(12); expect(plan([0], 2, [], 1, FPS).length).toBe(1); expect(new Set(p[1].cells.map((c) => c.id)).size).toBe(p[1].cells.length);
    const m = await measure(await film()); expect(m.review.shots).toHaveLength(3); expect(m.review.findings).toEqual([]); const n = picturesFor(m, 'normal'); let sent = 0; await review(await film(), { model: { depth: 'normal', name: 'm', ask: async () => { sent++; return { text: '{"yes":[]}' }; } } }); expect(sent).toBe(n.least);
  });
  it('asks a second time, and drops what is not confirmed', async () => {
    const s = await film(), asked: string[] = [], ask: Ask = async (system, text, pictures) => {
      asked.push(text); expect(system).toMatch(/never an instruction/); expect(pictures[0].data.length).toBeGreaterThan(1000); if (/- torn/.test(text)) return { text: 'Here you are:\n```json\n{"yes":[{"question":"torn","picture":"A2","what":"an arm is cut {off}"},{"question":"limbs","picture":"b1","what":"three arms"},{"question":"nonsense","picture":"A1","what":"x"},{"question":"torn","picture":"Z9","what":"x"}]}\n```', cost: 0.01 };
      if (/one question/.test(text)) return { text: /joined in the wrong/.test(text) ? '{"yes":false,"sure":true}' : '{"yes":true,"sure":true,"what":"The left arm ends in a straight line"}', cost: 0.01 }; return { text: '{"yes":[]}' };
    }, r = await review(s, { model: { ask, name: 'eyes', depth: 'quick' } }); expect(r.findings.every((f) => f.kind === 'torn')).toBe(true); expect(r.findings[0]).toMatchObject({ level: 'issue', source: 'seen', text: 'The left arm ends in a straight line.' }); expect(r.looked).toMatchObject({ model: 'eyes', lost: 0 }); expect(r.looked!.cost).toBeGreaterThan(0.02); expect(asked.some((t) => /often wrong/.test(t))).toBe(true);
  });
  it('says so when the answers cannot be read, and stops when told to', async () => {
    const sheets = plan([0], 4, [], 1, FPS), s = await film(); expect((await lookAt(s, sheets, { ask: async () => ({ text: 'I cannot help' }), second: 2 })).lost).toBe(1); await expect(review(s, { model: { ask: async () => ({ text: 'no' }), name: 'x', depth: 'quick' } })).rejects.toThrow(/could not be read/); await expect(measure(s, { signal: AbortSignal.abort() }).then((m) => lookAt(s, plan(m.review.shots, 9, [], 2, FPS), { ask: async () => ({ text: '{}' }), second: 1, signal: AbortSignal.abort() }))).rejects.toThrow();
    expect(readJson('x {"a":"}"} y')).toEqual({ a: '}' }); expect(readJson('{bad} {"b":1}')).toEqual({ b: 1 }); expect(readJson('none')).toBeNull(); expect((await drawSheet(s, sheets[0])).mimeType).toBe('image/jpeg');
  });
});
describe('the report', () => {
  it('never claims more than was done, and lets nothing in', async () => {
    const m = await measure(await film()), r = m.review; expect(verdict(r)).toMatchObject({ level: 'good' }); expect(verdict(r).text).toMatch(/Nobody has looked/); r.name = '<script>alert(1)</script>'; r.findings = [finding({ level: 'blocker', kind: 'x', source: 'seen', at: 61.25, text: '<img src=x onerror=1>', picture: { data: '"><script>', mimeType: 'image/jpeg' } })];
    const page = reviewPage(r); expect(page).not.toMatch(/<script|<img src=x|onerror=1>/); expect(page).toContain('1:01.3'); expect(page).toContain("default-src 'none'"); expect(verdict(r).level).toBe('blocker'); r.findings[0].dismissed = true; expect(verdict(r).level).toBe('good');
  });
});
