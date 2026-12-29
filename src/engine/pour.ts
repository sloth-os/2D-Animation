import { isLine, lineOf, simplify, strokesBounds, widthOf } from './strokes.ts';
import type { Stroke } from './types.ts';

/**
 * The paint bucket. The lines are laid on a fine grid, paint runs from where it is poured until it meets them, and what it covers becomes
 * a shape again, reaching to the middle of the lines, so that no light shows between line and colour at any size. Everything is worked
 * out here with numbers, so it comes out the same on every machine.
 */
interface Grid { w: number; h: number; /** Cells for a pixel. */ q: number; x: number; y: number; /** Cells that belong to a line. */ ink: Uint8Array; /** Cells in the middle of one, which no paint passes. */ core: Uint8Array; /** How far every cell is from the nearest line, in cells. */ far: Float32Array }
const grids = new WeakMap<Stroke[], Grid | null>();
function gridOf(strokes: Stroke[]): Grid | null {
  const known = grids.get(strokes); if (known !== undefined) return known; const grid = lay(strokes); if (Object.isFrozen(strokes)) grids.set(strokes, grid); return grid;
}
function lay(strokes: Stroke[]): Grid | null {
  const lines = strokes.filter(isLine), b = strokesBounds(lines); if (!b) return null; const pad = 6, q = Math.min(2, 1100 / (Math.max(b.width, b.height) + pad * 2)), w = Math.ceil((b.width + pad * 2) * q) + 2, h = Math.ceil((b.height + pad * 2) * q) + 2, x0 = b.x - pad, y0 = b.y - pad, ink = new Uint8Array(w * h), core = new Uint8Array(w * h);
  for (const s of lines) {
    const { c } = lineOf(s.points), half = (widthOf(s) / 2) * q, n = c.length / 3;
    for (let i = 0; i < Math.max(1, n - 1); i++) {
      const j = Math.min(n - 1, i + 1), ax = (c[i * 3] - x0) * q, ay = (c[i * 3 + 1] - y0) * q, bx = (c[j * 3] - x0) * q, by = (c[j * 3 + 1] - y0) * q, ra = Math.max(0.7, half * c[i * 3 + 2]), rb = Math.max(0.7, half * c[j * 3 + 2]), r = Math.max(ra, rb), dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(h - 1, Math.ceil(Math.max(ay, by) + r)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r)); x++) { const px = x + 0.5 - ax, py = y + 0.5 - ay, t = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0; if (Math.hypot(px - t * dx, py - t * dy) <= ra + (rb - ra) * t) ink[y * w + x] = 1; }
      // Every cell the middle line touches, also by a corner, or paint would slip through between two of them.
      const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 2) + 1; let lx = -1, ly = -1; for (let k = 0; k <= steps; k++) { const x = Math.floor(ax + (dx * k) / steps), y = Math.floor(ay + (dy * k) / steps); if (x < 0 || y < 0 || x >= w || y >= h) continue; if (lx >= 0 && x !== lx && y !== ly) core[ly * w + x] = 1; core[y * w + x] = 1; lx = x; ly = y; }
    }
  }
  for (let i = 0; i < ink.length; i++) if (core[i]) ink[i] = 1;
  return { w, h, q, x: x0, y: y0, ink, core, far: distance(ink, w, h) };
}
/** For every cell the distance to the nearest marked one, exactly (after Felzenszwalb and Huttenlocher). */
function distance(marked: Uint8Array, w: number, h: number): Float32Array {
  const BIG = 1e12, d = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), out = new Float32Array(w * h); for (let i = 0; i < d.length; i++) d[i] = marked[i] ? 0 : BIG;
  const pass = (from: number, step: number, count: number) => { for (let i = 0; i < count; i++) f[i] = d[from + i * step]; let k = 0; v[0] = 0; z[0] = -BIG; z[1] = BIG; for (let i = 1; i < count; i++) { let s = (f[i] + i * i - (f[v[k]] + v[k] * v[k])) / (2 * i - 2 * v[k]); while (s <= z[k]) { k--; s = (f[i] + i * i - (f[v[k]] + v[k] * v[k])) / (2 * i - 2 * v[k]); } k++; v[k] = i; z[k] = s; z[k + 1] = BIG; } k = 0; for (let i = 0; i < count; i++) { while (z[k + 1] < i) k++; d[from + i * step] = (i - v[k]) ** 2 + f[v[k]]; } };
  for (let x = 0; x < w; x++) pass(x, w, h); for (let y = 0; y < h; y++) pass(y * w, 1, w); for (let i = 0; i < d.length; i++) out[i] = Math.sqrt(Math.min(d[i], BIG)); return out;
}
const cell = (g: Grid, x: number, y: number) => { const i = Math.floor((x - g.x) * g.q), j = Math.floor((y - g.y) * g.q); return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i; };
interface Pools { /** Which pool every cell belongs to, or -1 under a line. */ of: Int32Array; pools: { at: number; size: number; open: boolean }[] }
/**
 * Divides the paper into pools, as water would stand between the lines when it sinks: it is deepest where a pool is widest. Two pools are
 * one when the opening between them is wider than `gap` cells, or nearly as wide as the smaller of them; so a sleeve and its opening stay
 * one, and a hand that is open to the sleeve by a hair does not. The pool that reaches the edge of the paper is open.
 */
function poolsOf(g: Grid, gap: number): Pools {
  const seen = memory.get(g) ?? new Map<number, Pools>(), key = Math.round(gap * 10), old = seen.get(key); if (old) return old; memory.set(g, seen);
  const { w, h, far, ink } = g, n = w * h, FINE = 3; let top = 0; for (let i = 0; i < n; i++) if (!ink[i] && far[i] > top) top = far[i]; const levels = Math.ceil(top * FINE) + 2, start = new Int32Array(levels + 1), level = (i: number) => levels - 1 - Math.floor(far[i] * FINE); let open = 0;
  for (let i = 0; i < n; i++) if (!ink[i]) { start[level(i) + 1]++; open++; } for (let i = 0; i < levels; i++) start[i + 1] += start[i]; const order = new Int32Array(open), fill = start.slice(); for (let i = 0; i < n; i++) if (!ink[i]) order[fill[level(i)]++] = i;
  const of = new Int32Array(n).fill(-1), up: number[] = [], peak: number[] = [], spot: number[] = [], root = (a: number) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
  // The way to the four neighbours, with -1 at the edge of the paper.
  const beside = (i: number, k: number) => { if (k === 0) return i % w ? i - 1 : -1; if (k === 1) return (i + 1) % w ? i + 1 : -1; const j = k === 2 ? i - w : i + w; return j < 0 || j >= n ? -1 : j; }, wave = new Int32Array(open + 1); let head = 0, tail = 0;
  for (let l = 0; l < levels; l++) {
    // Cells as deep as each other are given out from the pools that are there already, and only what no pool reaches begins a new one.
    const from = start[l], to = start[l + 1]; head = tail = 0;
    const spread = () => { while (head < tail) { const i = wave[head++]; for (let k = 0; k < 4; k++) { const j = beside(i, k); if (j >= 0 && of[j] === -1 && !ink[j] && level(j) === l) { of[j] = of[i]; wave[tail++] = j; } } } };
    for (let q = from; q < to; q++) { const i = order[q]; for (let k = 0; k < 4; k++) { const j = beside(i, k); if (j >= 0 && of[j] >= 0 && level(j) < l) { of[i] = -2 - of[j]; break; } } } for (let q = from; q < to; q++) { const i = order[q]; if (of[i] < -1) { of[i] = -2 - of[i]; wave[tail++] = i; } }
    spread(); for (let q = from; q < to; q++) { const i = order[q]; if (of[i] === -1) { of[i] = up.length; up.push(up.length); peak.push(far[i]); spot.push(i); head = tail = 0; wave[tail++] = i; spread(); } }
    for (let q = from; q < to; q++) { const i = order[q]; for (let k = 0; k < 4; k++) { const j = beside(i, k); if (j < 0 || of[j] < 0 || of[j] === of[i]) continue; const a = root(of[i]), b = root(of[j]); if (a === b) continue; const wide = Math.min(far[i], far[j]), low = Math.min(peak[a], peak[b]); if (wide * 2 > gap || wide > low * 0.62 || low < 1.2) { const [big, small] = peak[a] >= peak[b] ? [a, b] : [b, a]; up[small] = big; } } }
  }
  const ids = new Map<number, number>(), pools: Pools['pools'] = []; for (let i = 0; i < n; i++) { if (of[i] < 0) { of[i] = -1; continue; } const r = root(of[i]); let id = ids.get(r); if (id === undefined) { ids.set(r, id = pools.length); pools.push({ at: spot[r], size: 0, open: false }); } of[i] = id; pools[id].size++; const x = i % w; if (!x || x === w - 1 || i < w || i >= n - w) pools[id].open = true; }
  const out = { of, pools }; seen.set(key, out); return out;
}
const memory = new WeakMap<Grid, Map<number, Pools>>();

/** From the cells that paint covered to a shape: back over the strip that was kept free beside the lines, and under the lines to their middle. */
function shape(g: Grid, cells: number[]): { points: number[]; cuts: number[]; area: number } | null {
  const { w, h, ink, core } = g, on = new Uint8Array(w * h); let edge: number[] = []; for (const i of cells) on[i] = 1; for (const i of cells) if (!on[i - 1] || !on[i + 1] || !on[i - w] || !on[i + w]) edge.push(i);
  const free = 2, deep = 400;
  for (let step = 0; step < free + deep && edge.length; step++) {
    const next: number[] = [], wide = step % 2 === 1; for (const i of edge) { if (core[i]) continue; const x = i % w, y = (i - x) / w; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if ((!a && !b) || (a && b && !wide)) continue; if (x + a < 0 || y + b < 0 || x + a >= w || y + b >= h) continue; const j = i + b * w + a; if (on[j] || (!ink[j] && step >= free) || (ink[i] && !ink[j])) continue; if (a && b && core[i + a] && core[i + b * w]) continue; on[j] = 1; next.push(j); } } edge = next;
  }
  const rings = outline(on, w, h).filter((r) => Math.abs(size(r)) > 10).sort((a, b) => Math.abs(size(b)) - Math.abs(size(a))); if (!rings.length) return null;
  const points: number[] = [], cuts: number[] = []; for (const r of rings) { const line = ease(r).flatMap(([x, y]) => [x / g.q + g.x, y / g.q + g.y, 1]), neat = simplify([...line, line[0], line[1], 1], 0.55 / g.q).slice(0, -3); if (neat.length < 9) continue; if (points.length) cuts.push(points.length / 3); points.push(...neat); }
  return points.length ? { points, cuts, area: cells.length / (g.q * g.q) } : null;
}
type Ring = [number, number][];
const size = (r: Ring) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
/** Every edge between covered and bare cells, put together into rings. */
function outline(on: Uint8Array, w: number, h: number): Ring[] {
  const next = new Map<number, number[]>(), W = w + 1, add = (a: number, b: number) => { const q = next.get(a); if (q) q.push(b); else next.set(a, [b]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!on[y * w + x]) continue; const a = y * W + x; if (!y || !on[(y - 1) * w + x]) add(a, a + 1); if (x === w - 1 || !on[y * w + x + 1]) add(a + 1, a + 1 + W); if (y === h - 1 || !on[(y + 1) * w + x]) add(a + 1 + W, a + W); if (!x || !on[y * w + x - 1]) add(a + W, a); }
  const rings: Ring[] = [];
  for (const [start] of next) { while (next.get(start)?.length) { const ring: Ring = []; let at = start, from = -1; for (;;) { const ways = next.get(at)!; let k = 0; if (ways.length > 1 && from >= 0) { const d = at - from, right = d === 1 ? W : d === W ? -1 : d === -1 ? -W : 1; k = Math.max(0, ways.indexOf(at + right)); } const to = ways.splice(k, 1)[0]; if (!ways.length) next.delete(at); ring.push([at % W, Math.floor(at / W)]); from = at; at = to; if (at === start) break; } rings.push(ring); } }
  return rings;
}
/** Takes the steps of the grid out of an outline. */
function ease(r: Ring): Ring { let q: Ring = r.map((p, i) => { const n = r[(i + 1) % r.length]; return [(p[0] + n[0]) / 2, (p[1] + n[1]) / 2]; }); for (let k = 0; k < 2; k++) { const m = q.length; if (m < 6) break; q = q.map((p, i) => { const a = q[(i - 1 + m) % m], b = q[(i + 1) % m]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; }); } return q; }

export type Poured = { points: number[]; cuts: number[]; area: number };
/** What paint poured at a point covers. It stops at lines, and at gaps between them of up to `gap` pixels. */
export function pour(strokes: Stroke[], x: number, y: number, gap: number): Poured | 'open' | 'line' {
  const g = gridOf(strokes); if (!g) return 'open'; const from = cell(g, x, y); if (from < 0) return 'open'; if (g.ink[from]) return 'line'; const { of, pools } = poolsOf(g, gap * g.q), id = of[from]; if (pools[id].open) return 'open';
  const cells: number[] = []; for (let i = 0; i < of.length; i++) if (of[i] === id) cells.push(i); return shape(g, cells) ?? 'open';
}
export interface Area { x: number; y: number; area: number }
/** All areas that the lines of a drawing close in, each with a place in its middle to pour paint at. */
export function areasOf(strokes: Stroke[], gap: number, least = 20): { areas: Area[]; at: (x: number, y: number) => number } {
  const g = gridOf(strokes); if (!g) return { areas: [], at: () => -1 }; const { of, pools } = poolsOf(g, gap * g.q), { q, w } = g, areas: Area[] = [], id = pools.map((p) => { if (p.open || p.size < least * q * q) return -1; areas.push({ x: ((p.at % w) + 0.5) / q + g.x, y: (Math.floor(p.at / w) + 0.5) / q + g.y, area: p.size / (q * q) }); return areas.length - 1; });
  return { areas, at: (x, y) => { const c = cell(g, x, y); return c < 0 || of[c] < 0 ? -1 : id[of[c]]; } };
}
/** Paint goes under the lines, and over the paint that is there. */
/** Black spots of a scan, such as a nose or a boot. They lie above the lines, so paint goes under them. */
export const spotsOf = (strokes: Stroke[]): Stroke[] => { const line = strokes.findIndex(isLine); return line < 0 ? [] : strokes.filter((s, i) => i > line && s.tool === 'fill' && !s.seed); };
export function under(strokes: Stroke[], paint: Stroke): Stroke[] { let i = 0; strokes.forEach((s, k) => { if (s.tool === 'fill') i = k + 1; }); const line = strokes.findIndex(isLine); if (line >= 0 && line < i) i = line; return [...strokes.slice(0, i), paint, ...strokes.slice(i)]; }
/** After the lines have changed, what was poured is poured again from the same place. What no longer holds paint keeps the shape it had. */
export function poured(strokes: Stroke[]): Stroke[] {
  if (!strokes.some((s) => s.seed)) return strokes; const lines = Object.freeze(strokes.filter(isLine)) as Stroke[];
  return strokes.map((s) => { if (!s.seed) return s; const p = pour(lines, s.seed[0], s.seed[1], s.gap ?? 8); if (typeof p === 'string') return s; const { cuts: _, ...rest } = s; return { ...rest, points: p.points, ...(p.cuts.length && { cuts: p.cuts }) }; });
}
