import { createCanvas } from '@napi-rs/canvas';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { anim, bezier, sample, setKey } from '../src/engine/anim.ts';
import { grouped, hang, leave, reached } from '../src/engine/belong.ts';
import { bentStroke, drawnAt, spineAt } from '../src/engine/bend.ts';
import { carried, tween, twin } from '../src/engine/between/lines.ts';
import { betweened, cleared, cut, cycled, freed, held, laid, named, paced, paintedLike, reversed, shows, taken, widened as widenedSheet, without } from '../src/engine/cels.ts';
import { newEffect, newLayer, newProject } from '../src/engine/defaults.ts';
import { erased, joined, moved, nearestOn, pulled, redrawn, split, strokeAt, strokesIn, trimmed, widened } from '../src/engine/lines.ts';
import { areasOf, pour, poured, under } from '../src/engine/pour.ts';
import { apply, layerMatrix, renderScene } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { drawStroke, simplify, smooth, strokesBounds, strokesOf, taper } from '../src/engine/strokes.ts';
import type { Cel, Layer, Project, Stroke } from '../src/engine/types.ts';
import { paint as colorOf, mixer } from '../src/engine/motion/theme.ts';
import { readXdts, sheetPage, sheetTable, timedAs, toXdts } from '../src/export/times.ts';
import { fitted, traced } from '../src/engine/trace.ts';
import { otherSide, stanceOf, strike } from '../src/engine/stances.ts';
import { pieceOf, putPiece, putScenes, scenesOf } from '../src/engine/pieces.ts';
import { context, host } from './help.ts';

const ink = (points: number[], size = 4, color = '#000000'): Stroke => ({ tool: 'ink', color, size, points });
const straight = (x0: number, y0: number, x1: number, y1: number, n = 10) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 1]).flat();
const ring = (cx: number, cy: number, r: number, from = 0, to = Math.PI * 2, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1]; }).flat();
const box = (x: number, y: number, w: number, h: number) => [ink(straight(x, y, x + w, y)), ink(straight(x + w, y, x + w, y + h)), ink(straight(x + w, y + h, x, y + h)), ink(straight(x, y + h, x, y))];
const cel = (id: string, frame: number, strokes: Stroke[] = [ink([0, 0, 1, 10, 10, 1])], more: Partial<Cel> = {}): Cel => ({ id, frame, strokes, ...more });
const res = { createCanvas: (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never }; }, image: () => null, video: () => null };
/** A film of 320 by 180 with these layers on white paper. */
const film = (...layers: Layer[]): Project => { const p = newProject(); return produce(p, (d) => { d.width = 320; d.height = 180; d.scenes[0].background = '#ffffff'; d.scenes[0].camera.x = anim(160); d.scenes[0].camera.y = anim(90); d.scenes[0].layers = layers as never; }) as Project; };
const square = (name: string, x: number, y: number, size: number, fill: string, over: Partial<Layer> = {}) => newLayer(name, { type: 'shape', kind: 'rect', width: size, height: size, fill, stroke: '', strokeWidth: 0, radius: 0 } as never, x, y, over);
const look = (p: Project, frame = 0, options: object = {}) => { const c = context(); renderScene(c, p, 0, frame, res, options); return (x: number, y: number) => '#' + [...c.getImageData(x, y, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
const at = (l: Layer, p: Project, x = 0, y = 0, frame = 0) => apply(layerMatrix(p, p.scenes[0], p.scenes[0].layers.find((q) => q.id === l.id)!, frame), x, y);

describe('drawn lines', () => {
  it('are found where they lie, and areas by their inside', () => {
    const set = [ink(straight(0, 0, 100, 0)), { ...ink(ring(50, 60, 20)), tool: 'fill' as const, color: '#ff0000' }]; expect(strokeAt(set, 40, 5, 8)?.index).toBe(0); expect(strokeAt(set, 50, 60, 4)?.index).toBe(1); expect(strokeAt(set, 200, 200, 8)).toBeNull();
    expect(nearestOn(set[0].points, 55, 9)).toMatchObject({ far: expect.closeTo(9, 0) }); expect(strokesIn(set, 20, 30, 90, 90)).toEqual([1]); expect(strokesIn(set, -5, -5, 120, 90)).toEqual([0, 1]);
  });
  it('are pulled where the hand is, thickened there, and stay elsewhere', () => {
    const s = ink(straight(0, 0, 200, 0, 20)), p = pulled(s, 10, 0, 30, 50); expect(nearestOn(p.points, 100, 30).far).toBeLessThan(3); expect(p.points.slice(0, 3)).toEqual([0, 0, 1]); expect(p.points.slice(-3)).toEqual([200, 0, 1]);
    const w = widened(s, 10, 2, 40); expect(w.size * Math.max(...w.points.filter((_, i) => i % 3 === 2))).toBeCloseTo(8, 0); expect(w.size * w.points[2]).toBeCloseTo(4, 0); const m = moved(s, [2, 0, 0, 2, 10, 5], true); expect(strokesBounds([m])!.width).toBeGreaterThan(395); expect(m.size).toBeGreaterThan(s.size * 1.5);
  });
  it('are cut at a crossing, split, joined, rubbed out in part and drawn over', () => {
    const cross = [ink(straight(0, 0, 100, 0, 20)), ink(straight(50, -50, 50, 50, 20))], short = trimmed(cross, 0, 18); expect(short).toHaveLength(2); expect(strokesBounds([short.find((s) => Math.abs(s.points[1]) < 1 && Math.abs(s.points[4]) < 1)!])!.width).toBeLessThan(60);
    const two = split(cross, 0, 10); expect(two).toHaveLength(3); const one = joined([ink(straight(0, 0, 40, 0)), ink(straight(44, 0, 90, 0))], [0, 1], 10); expect(one).toHaveLength(1); expect(strokesBounds(one)!.width).toBeGreaterThan(88);
    const hole = erased([ink(straight(0, 0, 100, 0, 20))], [50, -20, 1, 50, 20, 1], 8); expect(hole.strokes).toHaveLength(2); expect(hole.cut).toBe(true);
    const over = redrawn([ink(straight(0, 0, 100, 0, 20))], [30, 1, 1, 50, 14, 1, 70, 1, 1], 12)!; expect(over.strokes).toHaveLength(1); expect(nearestOn(over.strokes[0].points, 50, 14).far).toBeLessThan(4); expect(over.strokes[0].points.slice(-3)[0]).toBeCloseTo(100, 0);
  });
  it('are steadied without losing their ends, and run thin at them', () => {
    const shaky = straight(0, 0, 200, 0, 60).map((v, i) => (i % 3 === 1 ? v + ((i % 2) * 2 - 1) * 3 : v)), rough = (p: number[]) => { let s = 0; for (let i = 4; i < p.length - 3; i += 3) s += Math.abs(p[i] - p[i - 3 < 0 ? i : i - 3]); return s; }, calm = smooth(shaky, 20); expect(rough(calm)).toBeLessThan(rough(shaky) / 3); expect(calm.slice(-3)[0]).toBeCloseTo(200, 0);
    const thin = taper(straight(0, 0, 200, 0, 60), 0.3, 0.3); expect(thin[2]).toBeLessThan(0.2); expect(Math.max(...thin.filter((_, i) => i % 3 === 2))).toBeCloseTo(1); expect(simplify(straight(0, 0, 200, 0, 60)).length).toBeLessThan(20);
  });
  it('leave the grain of their brush, the same every time', () => {
    const ink_ = (grain?: Stroke['grain']) => { const c = context(); c.fillStyle = '#fff'; c.fillRect(0, 0, 320, 180); drawStroke(c, { ...ink(straight(20, 90, 300, 90), 40), ...(grain && { grain }) }, undefined, undefined, res.createCanvas as never); const d = c.getImageData(0, 0, 320, 180).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += 255 - d[i]; return n; }, plain = ink_(); expect(plain).toBeGreaterThan(1e6);
    for (const g of ['chalk', 'charcoal', 'dry'] as const) { const n = ink_(g); expect(n, g).toBeLessThan(plain * 0.97); expect(n, g).toBeGreaterThan(plain * 0.2); expect(ink_(g), g).toBe(n); }
  });
});

describe('the paint bucket', () => {
  it('fills up to the lines, closes gaps, and says when nothing holds the paint', () => {
    const room = box(0, 0, 100, 80), got = pour(room, 50, 40, 6); expect(typeof got).toBe('object'); if (typeof got === 'string') return; expect(got.area).toBeGreaterThan(7000); expect(got.area).toBeLessThan(8500);
    const open = [ink(straight(0, 0, 100, 0)), ink(straight(100, 0, 100, 80)), ink(straight(100, 80, 0, 80)), ink(straight(0, 80, 0, 12))]; expect(pour(open, 50, 40, 4)).toBe('open'); expect(typeof pour(open, 50, 40, 20)).toBe('object'); expect(pour(room, 300, 300, 6)).toBe('open');
  });
  it('leaves out what lies inside by itself, and finds every area', () => { const eye = [ink(ring(0, 0, 80)), ink(ring(0, 0, 30))], out = pour(eye, 55, 0, 6); expect(typeof out).toBe('object'); if (typeof out === 'string') return; expect(out.cuts.length).toBe(1); expect(areasOf(eye, 6).areas).toHaveLength(2); });
  it('follows the lines when they change', () => {
    const room = box(0, 0, 100, 80), got = pour(room, 50, 40, 6) as { points: number[]; cuts: number[] }, painted = under(room, { tool: 'fill', color: '#ff0000', size: 1, points: got.points, seed: [50, 40], gap: 6 }); expect(painted[0].tool).toBe('fill');
    const wider = painted.map((s, i) => (i === 2 ? moved(s, [1, 0, 0, 1, 60, 0]) : s)).map((s, i) => (i === 1 || i === 3 ? { ...s, points: s.points.map((v, k) => (k % 3 === 0 && v > 50 ? 50 + (v - 50) * 2.2 : v)) } : s)), now = poured(wider); expect(strokesBounds([now[0]])!.width).toBeGreaterThan(150);
  });
});

describe('drawings on paper', () => {
  it('become the lines they are, without the paper, its shadows and its dust', () => {
    const W = 600, H = 400, c = createCanvas(W, H), x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#f6f0dc'); g.addColorStop(1, '#a89e88'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.lineWidth = 6; x.strokeStyle = '#403c3a'; x.beginPath(); x.arc(200, 200, 90, 0, 7); x.stroke(); x.strokeStyle = '#8a8478'; x.lineWidth = 4; x.beginPath(); x.moveTo(350, 60); x.lineTo(540, 330); x.stroke(); x.strokeStyle = '#2050d0'; x.beginPath(); x.moveTo(350, 330); x.lineTo(540, 60); x.stroke(); for (let i = 0; i < 60; i++) { x.fillStyle = '#777'; x.fillRect((i * 97) % W, (i * 53) % H, 1, 1); }
    const lines = traced(x.getImageData(0, 0, W, H)); expect(lines).toHaveLength(3); const by = (n: number) => lines.map((s) => strokesBounds([s])!).filter((b) => Math.abs(b.width - n) < 14).length; expect(by(186)).toBeGreaterThan(0); expect(lines.filter((s) => s.color !== '#222222')).toHaveLength(1); const round = lines.find((s) => { const b = strokesBounds([s])!; return b.x < -150; })!, n = round.points.length; expect(Math.hypot(round.points[n - 3] - round.points[0], round.points[n - 2] - round.points[1])).toBeLessThan(8); expect(round.size).toBeGreaterThan(4); expect(round.size).toBeLessThan(9); for (let i = 0; i < n; i += 3) expect(Math.abs(Math.hypot(round.points[i] + 100, round.points[i + 1]) - 90)).toBeLessThan(3);
    x.fillStyle = '#282422'; x.beginPath(); x.ellipse(200, 200, 40, 30, 0, 0, 7); x.fill(); const dark = traced(x.getImageData(0, 0, W, H)); expect(dark).toHaveLength(4); expect(dark[3]).toMatchObject({ tool: 'fill', color: '#222222' }); expect(strokesBounds([dark[3]])!.width).toBeCloseTo(80, -0.9); x.fillStyle = '#e0d8c4'; x.beginPath(); x.ellipse(200, 200, 42, 32, 0, 0, 7); x.fill();
    const big = createCanvas(2400, 1600), y = big.getContext('2d'); y.drawImage(c, 0, 0, 2400, 1600); const f = fitted(y.getImageData(0, 0, 2400, 1600), 600); expect(f).toHaveLength(3); expect(strokesBounds(f)!.width).toBeCloseTo(strokesBounds(lines)!.width, -1.1);
  });
  it('keep an eye or a nose that is too small for a line, and paint goes under it', () => {
    const page = (dx: number) => { const c = createCanvas(500, 400), x = c.getContext('2d'); x.fillStyle = '#f4eede'; x.fillRect(0, 0, 500, 400); x.lineWidth = 5; x.strokeStyle = x.fillStyle = '#33302e'; x.beginPath(); x.arc(230 + dx, 200, 100, 0, 7); x.stroke(); x.beginPath(); x.ellipse(230 + dx, 200, 9, 6, 0, 0, 7); x.fill(); for (let i = 0; i < 40; i++) x.fillRect((i * 97) % 500, (i * 53) % 400, 2, 2); return traced(x.getImageData(0, 0, 500, 400)); };
    const A = page(0), B = page(40); expect(A.map((s) => s.tool)).toEqual(['ink', 'fill']); expect(strokesBounds([A[1]])!.width).toBeGreaterThan(13); const q = pour(A, -20, 50, 8); if (typeof q === 'string') throw new Error(q); const red = under(A, { tool: 'fill', color: '#cc2222', size: 1, seed: [-20, 50], gap: 8, points: q.points }); expect(red.map((s) => s.color)).toEqual(['#cc2222', '#222222', '#222222']);
    const next = carried(red, B, 8); expect(next.strokes.map((s) => s.tool)).toEqual(['fill', 'ink', 'fill']); expect(next.strokes[0].color).toBe('#cc2222'); const half = tween(red, next.strokes, 0.5); expect(half.map((s) => s.tool)).toEqual(['fill', 'ink', 'fill']); const b = strokesBounds([half[2]])!; expect(b.x + b.width / 2).toBeCloseTo(0, -0.5);
  });
});

describe('the drawings between', () => {
  it('keep a pointed ear pointed, wherever the pen began', () => {
    const ear = (turn: number, first: number): Stroke => { const pts = [[-40, 40], [-46, -10], [-20, -90], [10, -12], [40, 40]], c = Math.cos(turn), s = Math.sin(turn), out: number[] = []; const all = [...pts.slice(first), ...pts.slice(0, first), pts[first]]; for (let i = 0; i < all.length - 1; i++) for (let k = 0; k < 12; k++) { const x = all[i][0] + ((all[i + 1][0] - all[i][0]) * k) / 12, y = all[i][1] + ((all[i + 1][1] - all[i][1]) * k) / 12; out.push(x * c - y * s, x * s + y * c, 1); } out.push(out[0], out[1], 1); return { tool: 'ink', color: '#222222', size: 5, points: out }; };
    for (const first of [0, 1, 3]) for (const t of [0.2, 0.5, 0.8]) { const [mid] = tween([ear(0, 0)], [ear(0.5, first)], t), a = -t * 0.5, tip = Math.min(...Array.from({ length: mid.points.length / 3 }, (_, i) => mid.points[i * 3] * Math.sin(a) + mid.points[i * 3 + 1] * Math.cos(a))); expect(tip).toBeLessThan(-88); expect(tip).toBeGreaterThan(-93); }
  });
  const face = (dx: number, turn: number, order = false): Stroke[] => { const c = Math.cos(turn), s = Math.sin(turn), go = (p: number[]) => p.map((_, i) => (i % 3 === 0 ? dx + p[i] * c - p[i + 1] * s : i % 3 === 1 ? p[i - 1] * s + p[i] * c : p[i])), all = [ink(go(ring(0, 0, 50))), ink(go(ring(-18, -10, 6))), ink(go(ring(18, -10, 6))), ink(go(straight(-15, 22, 15, 22)))]; return order ? all.reverse() : all; };
  it('know which line became which, also when they were drawn in another order', () => { const A = face(0, 0), t = twin(A, face(40, 0.4, true)); expect(t.pairs.map((p) => [p.a[0], p.b[0]]).sort()).toEqual([[0, 3], [1, 2], [2, 1], [3, 0]]); expect(t.gone).toEqual([]); expect(t.come).toEqual([]); });
  it('go the way between, and end exactly at the two', () => { const A = face(0, 0), B = face(80, 0), half = tween(A, B, 0.5), b = strokesBounds(half)!; expect(half).toHaveLength(4); expect(b.x + b.width / 2).toBeCloseTo(40, -0.5); expect(strokesBounds(tween(A, B, 0))!.x).toBeCloseTo(strokesBounds(A)!.x, 0); expect(strokesBounds(tween(A, B, 1))!.x).toBeCloseTo(strokesBounds(B)!.x, 0); });
  it('turn instead of shrinking', () => { const A = [ink(straight(0, 0, 100, 0, 20))], B = [ink(straight(0, 0, 0, 100, 20))], half = tween(A, B, 0.5)[0].points, n = half.length; expect(Math.hypot(half[n - 3] - half[0], half[n - 2] - half[1])).toBeGreaterThan(93); });
  it('carry the paint to the next drawing', () => {
    let A = face(0, 0); for (const [x, y, color] of [[0, 40, '#ffcc99'], [-18, -10, '#0000ff'], [18, -10, '#00ff00']] as const) { const got = pour(A, x, y, 5) as { points: number[]; cuts: number[] }; A = under(A, { tool: 'fill', color, size: 1, points: got.points, cuts: got.cuts, seed: [x, y], gap: 5 }); }
    const r = carried(A, face(60, 0.3, true), 5), fill = (color: string) => strokesBounds(r.strokes.filter((s) => s.color === color))!; expect(r.painted).toBe(3); expect(fill('#0000ff').x).toBeLessThan(fill('#00ff00').x); expect(fill('#ffcc99').width).toBeGreaterThan(90);
    const cels = betweened([cel('a', 0, A), cel('b', 12, r.strokes)], 'a', 'b', { every: 2 }); expect(cels.map((c) => c.frame)).toEqual([0, 2, 4, 6, 8, 10, 12]); expect(cels[3].role).toBe('between'); expect(cels[3].strokes.filter((s) => s.tool === 'fill')).toHaveLength(3); expect(betweened(cels, 'a', 'b', { every: 4 }).map((c) => c.frame)).toEqual([0, 4, 8, 12]);
    expect(paintedLike([cel('a', 0, A), cel('b', 12, face(60, 0.3))], 'a', ['b'], 5).painted).toBe(3);
  });
});

describe('the timing sheet', () => {
  const three = [cel('a', 0), cel('b', 2), cel('c', 4)], frames = (c: Cel[]) => c.map((q) => [q.like ?? q.id, q.frame]);
  it('holds, paces, turns round and takes away', () => { expect(frames(held(three, 1, 3, 6))).toEqual([['a', 0], ['b', 5], ['c', 7]]); expect(frames(held(three, 3, -5, 6))).toEqual([['a', 0], ['b', 2], ['c', 3]]); expect(frames(paced(three, 0, 6, 1, 6))).toEqual([['a', 0], ['b', 1], ['c', 2]]); expect(frames(reversed(three, 0, 6, 6))).toEqual([['c', 0], ['b', 2], ['a', 4]]); expect(frames(without(three, ['b']))).toEqual([['a', 0], ['c', 4]]); });
  it('shows a stretch again without copying it, there and back too', () => {
    const c = cycled(three, 0, 6, 2, 6); expect(frames(c)).toEqual([['a', 0], ['b', 2], ['c', 4], ['a', 6], ['b', 8], ['c', 10], ['a', 12], ['b', 14], ['c', 16]]); expect(strokesOf(c, c[4])).toBe(three[1].strokes); expect([...named(c).values()].slice(0, 6)).toEqual(expect.arrayContaining(['1', '2', '3'])); expect(frames(cycled(three, 0, 6, 1, 6, true)).slice(3)).toEqual([['b', 6]]);
    const own = freed(c, c[4].id); expect(own[4].like).toBeUndefined(); expect(own[4].strokes).toBe(three[1].strokes);
  });
  it('repeats a round at its own pace when its last drawing stays until the end', () => { expect(cycled(three, 0, 100, 2, 100).map((q) => q.frame)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16]); });
  it('gives the lines on when the first showing is deleted', () => { const c = cycled(three, 0, 6, 2, 6), left = without(c, ['b']), next = left.find((q) => q.frame === 8)!; expect(next.like).toBeUndefined(); expect(next.strokes).toBe(three[1].strokes); expect(left.find((q) => q.frame === 14)!.like).toBe(next.id); });
  it('cuts, empties and puts down stretches', () => { expect(frames(cut(three, 2, 4, 6))).toEqual([['a', 0], ['c', 2]]); const gap = cleared(three, 1, 3, 6), on = shows(gap, 6); expect(on.find((q) => q.from === 1)!.cel.strokes).toEqual([]); expect(gap.find((q) => q.frame === 3)!.id).toBe('b'); const put = laid(three, 6, taken(three, 0, 2, 6), 6); expect(put.at(-1)).toMatchObject({ frame: 6, like: 'a' }); const copy = laid(three, 6, taken(three, 0, 2, 6), 6, { copy: true }); expect(copy.at(-1)!.like).toBeUndefined(); });
});

describe('timing sheets that travel', () => {
  const p = produce(film(newLayer('A', { type: 'drawing', cels: [cel('a', 0, undefined, { role: 'key' }), cel('b', 3), cel('c', 6, [], { like: 'a' }), cel('e', 9, [])] }, 0, 0), newLayer('=B', { type: 'drawing', cels: [cel('x', 0, undefined, { name: 'B1' })] }, 0, 0, { start: 2, end: 10 })), (d) => { d.scenes[0].duration = 12; }) as Project;
  it('are written as other programs read them', () => { const t = toXdts(p, 0); expect(t.split('\n')).toHaveLength(2); expect(t.startsWith('exchangeDigitalTimeSheet Save Data\n{')).toBe(true); const o = JSON.parse(t.split('\n')[1]), f = o.timeTables[0].fields[0]; expect(o.version).toBe(5); expect(o.timeTables[0]).toMatchObject({ duration: 12, timeTableHeaders: [{ fieldId: 0, names: ['A', '=B'] }] }); expect(f.fieldId).toBe(0); expect(f.tracks[0].frames.map((q: any) => [q.frame, q.data[0].id, q.data[0].values[0]])).toEqual([[0, 0, '1'], [3, 0, '2'], [6, 0, '1'], [9, 0, 'SYMBOL_NULL_CELL']]); expect(f.tracks[1].frames.map((q: any) => [q.frame, q.data[0].values[0]])).toEqual([[0, 'SYMBOL_NULL_CELL'], [2, 'B1'], [10, 'SYMBOL_NULL_CELL']]); });
  it('come back as they went, and leave places for drawings that are missing', () => {
    let r: any; const same = produce(p, (d) => { r = timedAs(d, d.scenes[0].id, readXdts(toXdts(p, 0))[0]); }) as Project; expect(r).toMatchObject({ timed: ['A', '=B'], fresh: [], toDraw: 0, unused: [] }); expect(toXdts(same, 0)).toBe(toXdts(p, 0)); expect(strokesOf((same.scenes[0].layers[0].content as any).cels, (same.scenes[0].layers[0].content as any).cels[2])).toHaveLength(1);
    const other = 'exchangeDigitalTimeSheet Save Data\n' + JSON.stringify({ version: 10, header: {}, timeTables: [{ name: 'x', duration: 20, timeTableHeaders: [{ fieldId: 0, names: ['A', 'New'] }], fields: [{ fieldId: 0, tracks: [{ trackNo: 0, frames: [{ frame: 0, data: [{ id: 0, values: ['2'] }] }, { frame: 4, data: [{ id: 0, values: ['SYMBOL_HYPHEN'] }] }] }, { trackNo: 1, frames: [{ frame: 1, data: [{ id: 0, values: ['7'] }] }] }] }] }] }), q = produce(p, (d) => { r = timedAs(d, d.scenes[0].id, readXdts(other)[0]); }) as Project; expect(r).toEqual({ timed: ['A'], fresh: ['New'], toDraw: 1, unused: ['A 1'] }); expect(q.scenes[0].duration).toBe(20); expect(() => readXdts('{}')).toThrow(/XDTS/); expect(() => readXdts('exchangeDigitalTimeSheet Save Data\n{')).toThrow(/damaged/);
  });
  it('lie on paper and in a table', () => { const t = sheetTable(p, 0).split('\r\n'); expect(t[0]).toMatch(/^.?Frame,A,'=B$/); expect(t[4]).toBe('4,2,'); expect(t).toHaveLength(14); const page = sheetPage(p, 0); expect(page).toContain('class="key"'); expect(page.match(/<section>/g)).toHaveLength(1); });
});

describe('any edits in any order', () => {
  it('never lose, change or misplace a drawing on the sheet', () => {
    let seed = 11; const R = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    for (let run = 0; run < 800; run++) {
      let c: Cel[] = Array.from({ length: 1 + R(6) }, (_, i) => cel(`c${run}_${i}`, i * 2 + R(2), [ink([i, i, 1, 9, 9, 1], 1, `#00000${i}`)])); const log: string[] = [];
      for (let k = 0; k < 8; k++) {
        const a = R(28), b = a + 1 + R(10), op = R(9), had = new Set(shows(c, 30).map((q) => JSON.stringify(strokesOf(c, q.cel)))); log.push(`${op}:${a}-${b}`);
        c = [() => held(c, a, R(9) - 4, 30), () => paced(c, a, b, 1 + R(3), 30), () => cleared(c, a, b, 30), () => cut(c, a, b, 30), () => widenedSheet(c, a, 1 + R(5)), () => laid(c, R(30), taken(c, a, b, 30), 30, { insert: !R(2), copy: !R(3) }), () => cycled(c, a, b, 1 + R(3), 30, !R(2)), () => reversed(c, a, b, 30), () => without(c, c.length ? [c[R(c.length)].id] : [])][op]();
        const say = log.join(' '); expect(c.every((x, i) => x.frame >= 0 && (!i || x.frame > c[i - 1].frame)), say).toBe(true); expect(new Set(c.map((x) => x.id)).size, say).toBe(c.length); expect(c.every((x) => !x.like || c.some((y) => y.id === x.like && !y.like)), say).toBe(true); expect(shows(c, 30).every((q) => { const t = JSON.stringify(strokesOf(c, q.cel)); return t === '[]' || had.has(t); }), say).toBe(true);
      }
    }
  });
});

describe('layers that belong together', () => {
  it('stay in place when they are hung on another, and then go along', () => {
    const arm = square('Arm', 100, 90, 20, '#ff0000'), hand = square('Hand', 150, 90, 10, '#0000ff'); arm.transform.rotation.value = 30; let p = film(arm, hand); const before = at(hand, p); p = produce(p, (d) => { hang(p, p.scenes[0], d.scenes[0], hand.id, arm.id, 0); }); expect(at(hand, p)[0]).toBeCloseTo(before[0], 1); expect(at(hand, p)[1]).toBeCloseTo(before[1], 1);
    const turned = produce(p, (d) => { d.scenes[0].layers[0].transform.rotation.value = 120; }), now = at(hand, turned); expect(now[0]).toBeCloseTo(100, 0); expect(now[1]).toBeCloseTo(140, 0); expect(hang(p, p.scenes[0], structuredClone(p.scenes[0]) as never, arm.id, hand.id, 0)).toMatch(/Hand|along/);
    const gone = produce(p, (d) => { leave(p, p.scenes[0], d.scenes[0], arm.id, 0); }); expect(gone.scenes[0].layers).toHaveLength(1); expect(at(hand, gone)[0]).toBeCloseTo(before[0], 1);
  });
  it('move, fade and vanish as a group', () => {
    const a = square('A', 100, 90, 40, '#ff0000'), b = square('B', 110, 90, 40, '#ff0000'); let p = film(a, b), id = ''; p = produce(p, (d) => { id = grouped(p, p.scenes[0], d.scenes[0], [a.id, b.id], 'Pair', 0)!; }); expect(look(p)(105, 90)).toBe('#ff0000');
    const change = (fn: (l: any) => void) => produce(p, (d) => { fn(d.scenes[0].layers.find((l) => l.id === id)); }); const half = look(change((g) => { g.transform.opacity.value = 0.5; })); expect(half(105, 90)).toBe(half(84, 90)); expect(half(105, 90)).toMatch(/^#ff(7e|7f|80)/); expect(look(change((g) => { g.transform.x.value += 100; }))(205, 90)).toBe('#ff0000'); expect(look(change((g) => { g.visible = false; }))(105, 90)).toBe('#ffffff');
    expect(produce(p, (d) => { leave(p, p.scenes[0], d.scenes[0], id, 0); }).scenes[0].layers).toHaveLength(0);
  });
  it('show inside or outside another layer', () => { const pane = square('Window', 100, 90, 60, '#00ff00'), sky = square('Sky', 130, 90, 60, '#0000ff'); const inside = look(film(pane, { ...sky, mask: { by: pane.id, way: 'in' } })), outside = look(film(pane, { ...sky, mask: { by: pane.id, way: 'out' } })); expect(inside(120, 90)).toBe('#0000ff'); expect(inside(150, 90)).toBe('#ffffff'); expect(outside(120, 90)).toBe('#00ff00'); expect(outside(150, 90)).toBe('#0000ff'); });
  it('reach for a place without changing their lengths', () => {
    const upper = { ...square('Upper', 100, 90, 10, '#111111'), pivot: [0, 0] as [number, number] }, lower = { ...square('Lower', 50, 0, 10, '#222222'), pivot: [0, 0] as [number, number], parent: upper.id }; const p = film(upper, lower), turns = reached(p, p.scenes[0], lower, [40, 0], [140, 140], 0, 2); const q = produce(p, (d) => { for (const l of d.scenes[0].layers) if (turns.has(l.id)) l.transform.rotation.value = turns.get(l.id)!; }), tip = at(lower, q, 40, 0); expect(Math.hypot(tip[0] - 140, tip[1] - 140)).toBeLessThan(1.5);
  });
  it('take their effects as they look, and only then', () => {
    const l = square('Lamp', 160, 90, 40, '#ff0000'), one = (kind: Parameters<typeof newEffect>[0], fn: (e: any) => void = () => {}) => { const e = newEffect(kind); fn(e); return look(film({ ...l, effects: [e] })); };
    expect(one('outline', (e) => { e.size = anim(6); e.color = '#0000ff'; e.amount = anim(1); })(160, 66)).toBe('#0000ff'); expect(one('glow', (e) => { e.size = anim(30); e.color = '#ff0000'; e.amount = anim(1); })(160, 62)).not.toBe('#ffffff'); expect(one('blur', (e) => { e.size = anim(12); })(160, 71)).not.toBe('#ff0000'); expect(one('tint', (e) => { e.color = '#0000ff'; e.amount = anim(1); })(160, 90)).not.toBe('#ff0000'); expect(look(film({ ...l, effects: [{ ...newEffect('blur'), off: true }] }))(160, 90)).toBe('#ff0000');
  });
});

describe('movement and drawings that bend', () => {
  it('follows a curve of one’s own, and a bent way', () => {
    expect(bezier([0.25, 0.25, 0.75, 0.75], 0.3)).toBeCloseTo(0.3, 2); const a = anim(0); setKey(a, 0, 0, 'curve'); setKey(a, 10, 100); a.keys[0].curve = [0.9, 0, 1, 0.1]; expect(sample(a, 5)).toBeLessThan(20); a.keys[0].curve = [0, 0.9, 0.1, 1]; expect(sample(a, 5)).toBeGreaterThan(80);
    const y = anim(0); setKey(y, 0, 0, 'linear'); setKey(y, 10, 0); y.keys[0].out = -100; y.keys[1].in = -100; expect(sample(y, 5)).toBeLessThan(-50); expect(sample(y, 10)).toBe(0);
  });
  it('bends a drawing along its spine and keeps its root', () => { const l = newLayer('Tail', { type: 'drawing', cels: [cel('a', 0, [ink(straight(0, 0, 0, 100, 20))])], bend: { rest: [0, 0, 0, 50, 0, 100], keys: [{ frame: 0, ease: 'linear', to: [0, 0, 0, 50, 0, 100] }, { frame: 10, ease: 'linear', to: [0, 0, 30, 40, 80, 50] }] } }, 0, 0), end = drawnAt(l, 10)[0].points, still = drawnAt(l, 0)[0].points; expect(still.slice(-3)[1]).toBeCloseTo(100, 0); expect(Math.hypot(end.slice(-3)[0] - 80, end.slice(-3)[1] - 50)).toBeLessThan(4); expect(Math.hypot(end[0], end[1])).toBeLessThan(4); const b = (l.content as any).bend, at = [40, 41, 1, 50, 44, 1], back = bentStroke(ink(at), spineAt(b, 10), b.rest), again = bentStroke(back, b.rest, spineAt(b, 10)).points; expect(Math.hypot(again[0] - 40, again[1] - 41)).toBeLessThan(3); });
});

describe('poses of a rig', () => {
  const rig = (x: number) => { const body = { ...square('Body', x, 90, 40, '#111111'), pivot: [0, 0] as [number, number] }, l = { ...square('Left arm', -30, 0, 10, '#222222'), parent: body.id, pivot: [0, 0] as [number, number] }, r = { ...square('Right arm', 30, 0, 10, '#333333'), parent: body.id, pivot: [0, 0] as [number, number] }; return [body, l, r]; }, get = (p: Project, k: number, f = 0) => sample(p.scenes[0].layers[k].transform.rotation, f);
  it('are kept, taken on in part and in a mirror, by another figure too', () => {
    const a = rig(100), b = rig(220); let p = film(...a, ...b); p = produce(p, (d) => { d.scenes[0].layers[1].transform.rotation.value = 60; d.scenes[0].layers[0].transform.rotation.value = 10; }); const pose = stanceOf(p.scenes[0], p.scenes[0].layers[0], 0, 'Wave'); expect(pose.parts.map((q) => q.layer)).toEqual(['Body', 'Left arm', 'Right arm']); expect(otherSide('Left arm')).toBe('right arm'); expect(otherSide('arm_L')).toBe('arm_r'); expect(otherSide('Body')).toBe('Body');
    const on = (o: object, f = 0) => produce(p, (d) => { const r = strike(p.scenes[0], d.scenes[0], p.scenes[0].layers[3], pose, f, o); expect(r).toEqual({ set: 3, missing: [] }); }) as Project; const whole = on({}); expect(get(whole, 4)).toBe(60); expect(sample(whole.scenes[0].layers[3].transform.x, 0)).toBe(220); expect(get(on({ amount: 0.5 }), 4)).toBe(30); const m = on({ mirror: true }); expect(get(m, 5)).toBe(-60); expect(get(m, 4)).toBeCloseTo(0); expect(get(m, 3)).toBe(-10); expect(sample(m.scenes[0].layers[5].transform.x, 0)).toBe(30);
    const two = produce(whole, (d) => { strike(whole.scenes[0], d.scenes[0], whole.scenes[0].layers[3], { ...pose, parts: pose.parts.map((q) => ({ ...q, rotation: 0 })) }, 10); }); expect(get(two, 4, 0)).toBe(60); expect(get(two, 4, 10)).toBe(0); expect(sanitize(JSON.parse(JSON.stringify({ ...p, stances: [pose] }))).stances).toEqual([pose]);
  });
  it('are there for the agents', async () => { const { ok, run, store } = host(film(...rig(100), ...rig(220).map((l) => (l.parent ? l : { ...l, name: 'Twin' })))); await ok('rig_poses', { scene: 1, layer: 'Body', keep: { name: 'Rest' } }); await ok('animate', { scene: 1, layer: store.project.scenes[0].layers[1].id, keys: [{ at: 0, rotation: 45 }] }); await ok('rig_poses', { scene: 1, layer: 'Body', keep: { name: 'Up' } }); const r = await ok('rig_poses', { scene: 1, layer: 'Twin', take: [{ pose: 'rest', at: 0 }, { pose: 'Up', at: 1, amount: 1.2 }] }); expect(r.poses).toEqual(['Rest', 'Up']); expect(get(store.project, 4, 0)).toBe(0); expect(get(store.project, 4, 24)).toBe(54); expect((await run('rig_poses', { scene: 1, layer: 'Twin', take: [{ pose: 'Jump', at: 0 }] })).text).toMatch(/no pose "Jump"/); });
});

describe('pieces for other films', () => {
  it('come with all that hangs on them, with their colours and cast, and move in time as a whole', () => {
    const body = square('Body', 160, 90, 40, '#111111', { start: 10 }), arm = { ...square('Arm', 30, 0, 10, '#222222', { start: 10 }), parent: body.id }, ink_ = newLayer('Ink', { type: 'drawing', cels: [cel('cel_i', 0, [{ ...ink([0, 0, 1, 9, 9, 1]), color: '@pot_a' }])] }, 0, 0, { start: 12 }), other = square('Other', 0, 0, 9, '#333333'); setKey(body.transform.x, 20, 200); let p = film(body, { ...arm, mask: { by: ink_.id, way: 'in' } }, ink_, other); p = { ...p, pots: [{ id: 'pot_a', name: 'Skin', color: '#ffccaa' }, { id: 'pot_b', name: 'Hat', color: '#00ff00' }] };
    const piece = pieceOf(p, p.scenes[0], [body.id], 'Doll'); expect(piece.scenes[0].layers.map((l) => l.name)).toEqual(['Body', 'Arm', 'Ink']); expect(piece.pots).toEqual([p.pots![0]]); expect(piece.scenes[0].layers[0].start).toBe(0); expect(piece.scenes[0].layers[0].transform.x.keys[0].frame).toBe(10); expect(sanitize(JSON.parse(JSON.stringify(piece))).scenes[0].layers).toHaveLength(3);
    let into = produce(film(square('Ground', 0, 0, 9, '#444444')), (d) => { d.width = 640; d.height = 360; d.pots = [{ id: 'pot_z', name: 'skin', color: '#FFCCAA' }]; }) as Project, top: string[] = []; into = produce(into, (d) => { top = putPiece(d, piece, d.scenes[0].id, 5); }); const [, b, a, i] = into.scenes[0].layers; expect(top).toEqual([b.id, i.id]); expect(b.id).not.toBe(body.id); expect(a.parent).toBe(b.id); expect(a.mask!.by).toBe(i.id); expect(b.start).toBe(5); expect(b.transform.x.keys[0]).toMatchObject({ frame: 15, value: 400 }); expect(b.transform.scaleX.value).toBe(2); expect((i.content as any).cels[0].strokes[0].color).toBe('@pot_z'); expect(into.pots).toHaveLength(1);
    const two = scenesOf(p, [p.scenes[0].id]); let made: string[] = []; into = produce(into, (d) => { made = putScenes(d, two, 0); }); expect(into.scenes.map((s) => s.id)).toEqual([into.scenes[0].id, made[0]]); expect(into.scenes[1].layers).toHaveLength(4); expect(into.scenes[1].layers[1].parent).toBe(into.scenes[1].layers[0].id);
  });
});

describe('the new parts of a film', () => {
  it('are kept when it is opened again, and broken ties are dropped', () => {
    const a = square('A', 10, 10, 10, '#ffffff'), b = square('B', 10, 10, 10, '#ffffff'), l = newLayer('Ink', { type: 'drawing', cels: [cel('cel_a', 0, [{ ...ink([0, 0, 1, 9, 9, 1]), color: '@pot_skin', grain: 'chalk' }], { name: 'A1', role: 'key' }), cel('cel_b', 4, [], { like: 'cel_a' }), cel('cel_c', 8, [], { like: 'cel_gone' })] }, 0, 0); let p = film({ ...a, parent: b.id, mask: { by: l.id, way: 'out' }, effects: [newEffect('glow')], boil: { by: 2, hold: 3 }, pivot: [3, 4] }, { ...b, parent: a.id }, { ...l, parent: 'lay_nowhere' });
    p = produce(p, (d) => { d.pots = [{ id: 'pot_skin', name: 'Skin', color: '#ffccaa' }]; d.scenes[0].light = { pot_skin: '#334455', pot_none: '#000000' }; }); const q = sanitize(JSON.parse(JSON.stringify(p))), [x, y, z] = q.scenes[0].layers; expect(!!x.parent && !!y.parent).toBe(false); expect(x).toMatchObject({ mask: { by: l.id, way: 'out' }, boil: { by: 2, hold: 3 }, pivot: [3, 4] }); expect(x.effects![0].kind).toBe('glow'); expect(z.parent).toBeUndefined(); const cels = (z.content as { cels: Cel[] }).cels; expect(cels[0]).toMatchObject({ name: 'A1', role: 'key' }); expect(cels[0].strokes[0]).toMatchObject({ color: '@pot_skin', grain: 'chalk' }); expect(cels[1].like).toBe('cel_a'); expect(cels[2]?.like).toBeUndefined();
    expect(mixer(q)('@pot_skin')).toBe('#ffccaa'); expect(mixer(q, q.scenes[0])('@pot_skin')).toBe('#334455'); expect(colorOf(q.theme, '#123456')).toBe('#123456'); expect(q.scenes[0].light!.pot_skin).toBe('#334455');
  });
  it('are there for the agents: draw, paint, go between, time, group and bend', async () => {
    const { ok, run, store } = host(), circle = (x: number) => ring(x, 0, 60, 0, Math.PI * 2, 24).reduce<number[][]>((o, v, i, a) => (i % 3 ? o : [...o, [v, a[i + 1], 1]]), []); await ok('add_layer', { scene: 1, type: 'drawing', name: 'Ball', x: 400, y: 400 }).catch(() => null); const have = store.project.scenes[0].layers.find((l) => l.name === 'Ball'); if (!have) store.update('Ball', (d) => { d.scenes[0].layers.push(newLayer('Ball', { type: 'drawing', cels: [] }, 400, 400) as never); });
    const pots = await ok('set_palette', { pots: [{ name: 'Red', color: '#ff0000' }] }), red = pots.pots[0].color; for (const [t, x] of [[0, 0], [0.5, 200]]) await ok('draw', { scene: 1, layer: 'Ball', drawings: [{ at: t, strokes: [{ tool: 'ink', color: '#111111', size: 5, points: circle(x) }] }] }); const info = await ok('get_drawing', { scene: 1, layer: 'Ball', drawing: '1' }); expect(info.areas).toHaveLength(1);
    expect(await ok('paint_drawing', { scene: 1, layer: 'Ball', drawing: '1', pour: [{ x: info.areas[0].inside[0], y: info.areas[0].inside[1], color: red }], like_this: true })).toMatchObject({ poured: 1, areas_painted_on_others: 1 }); const made = await ok('make_inbetweens', { scene: 1, layer: 'Ball', from: 1, every: 2, spacing: 'near_last' }); expect(made.made[0].made).toBe(5); await ok('time_drawings', { scene: 1, layer: 'Ball', do: 'on', frames: 1 }); await ok('time_drawings', { scene: 1, layer: 'Ball', do: 'there_and_back' });
    const cels = () => (store.project.scenes[0].layers.find((l) => l.name === 'Ball')!.content as { cels: Cel[] }).cels; expect(cels().length).toBeGreaterThan(10); expect(cels()[2].strokes.some((s) => s.color === red)).toBe(true); await ok('change_lines', { scene: 1, layer: 'Ball', drawing: '1', dx: 10 }); await ok('set_palette', { scene: 1, pots: [{ name: 'Red', color: '#550000' }] }); expect(Object.values(store.project.scenes[0].light!)).toEqual(['#550000']);
    await ok('bend_drawing', { scene: 1, layer: 'Ball', rest: [[0, -60], [0, 0], [0, 60]], poses: [{ at: 0, points: [[0, -60], [0, 0], [0, 60]] }, { at: 1, points: [[0, -60], [20, 0], [60, 40]] }] }); await ok('set_effects', { scene: 1, layer: 'Ball', effects: [{ kind: 'glow', keys: [{ at: 0, amount: 0 }, { at: 1, amount: 1 }] }], living_lines: 2 }); await ok('link_layers', { scene: 1, group: { layers: ['Ball'], name: 'Toy' } }); const g = store.project.scenes[0].layers.find((l) => l.name === 'Toy')!; expect(store.project.scenes[0].layers.find((l) => l.name === 'Ball')!.parent).toBe(g.id); expect((await run('paint_drawing', { scene: 1, layer: 'Ball', drawing: '1', pour: [{ x: 900, y: 900, color: '#000000' }] })).text).toMatch(/nothing holds the paint/i);
    await ok('duplicate_scene', { scene: 1 }); const copy = store.project.scenes[1], cg = copy.layers.find((l) => l.name === 'Toy')!; expect(cg.id).not.toBe(g.id); expect(copy.layers.find((l) => l.name === 'Ball')!.parent).toBe(cg.id); await ok('remove_layer', { scene: 1, layer: 'Toy' }).catch(() => ok('delete_layer', { scene: 1, layer: 'Toy' })); expect(store.project.scenes[0].layers.some((l) => l.name === 'Ball')).toBe(false);
  });
});
