import { clamp, lerp } from './anim.ts';
import { even, isLine, lineOf, ringsOf, simplify, smooth, spline, widthOf } from './strokes.ts';
import type { Stroke } from './types.ts';

/** Changing lines that are already drawn: finding, moving, pulling, thickening, cutting, joining and drawing them again. Nothing here changes what it is given. */
export type Line = Pick<Stroke, 'points'>;
export interface Place { /** Which stroke. */ index: number; /** How far along its points, as 2.4 between the third and the fourth. */ at: number; x: number; y: number; far: number }

const near = (ax: number, ay: number, bx: number, by: number, x: number, y: number) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0; return { t, x: ax + dx * t, y: ay + dy * t, far: Math.hypot(x - ax - dx * t, y - ay - dy * t) }; };
/** The place on a line that lies nearest to a point. */
export function nearestOn(points: number[], x: number, y: number): Omit<Place, 'index'> {
  const { c, at } = lineOf(points), n = c.length / 3; let best = { at: 0, x: c[0], y: c[1], far: Math.hypot(x - c[0], y - c[1]) };
  for (let i = 0; i < n - 1; i++) { const q = near(c[i * 3], c[i * 3 + 1], c[i * 3 + 3], c[i * 3 + 4], x, y); if (q.far < best.far) best = { at: lerp(at[i], at[i + 1], q.t), x: q.x, y: q.y, far: q.far }; }
  return best;
}
export function within(s: Stroke, x: number, y: number) { let odd = false; for (const r of ringsOf(s)) for (let i = 0, j = r.length - 3; i < r.length; j = i, i += 3) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd; return odd; }
/** The stroke under a point: a line within reach before a painted area, and what lies on top before what lies below. */
export function strokeAt(strokes: Stroke[], x: number, y: number, reach: number): Place | null {
  let best: Place | null = null, score = Infinity;
  strokes.forEach((s, index) => { if (!isLine(s)) return; const q = nearestOn(s.points, x, y), over = Math.max(0, q.far - widthOf(s) / 2); if (over <= reach && over <= score + 0.5) { score = over; best = { index, ...q }; } });
  if (best) return best;
  for (let i = strokes.length - 1; i >= 0; i--) if (strokes[i].tool === 'fill' && within(strokes[i], x, y)) return { index: i, at: 0, x, y, far: 0 };
  return null;
}
/** Every stroke that lies wholly inside a frame, or, with `touch`, that reaches into it. */
export function strokesIn(strokes: Stroke[], x0: number, y0: number, x1: number, y1: number, touch = true): number[] {
  const [a, b, c, d] = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], out: number[] = [];
  strokes.forEach((s, i) => { if (s.tool === 'eraser') return; const p = s.tool === 'fill' ? s.points : lineOf(s.points).c; let any = false, all = p.length > 0; for (let k = 0; k < p.length; k += 3) { const inside = p[k] >= a && p[k] <= c && p[k + 1] >= b && p[k + 1] <= d; any ||= inside; all &&= inside; } if (touch && s.tool !== 'fill' ? any : all) out.push(i); });
  return out;
}

const round = (points: number[]) => points.map((v, i) => (i % 3 === 2 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10));
const make = (s: Stroke, points: number[]): Stroke => ({ ...s, points: round(points) });
export function moved(s: Stroke, m: [number, number, number, number, number, number], thicker = false): Stroke {
  const p = s.points.slice(); for (let i = 0; i < p.length; i += 3) { const [x, y] = [p[i], p[i + 1]]; p[i] = m[0] * x + m[2] * y + m[4]; p[i + 1] = m[1] * x + m[3] * y + m[5]; }
  const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  return { ...make(s, p), ...(thicker && { size: Math.round(s.size * k * 100) / 100 }), ...(s.seed && { seed: [m[0] * s.seed[0] + m[2] * s.seed[1] + m[4], m[1] * s.seed[0] + m[3] * s.seed[1] + m[5]] as [number, number] }) };
}
const lengths = (p: number[]) => { const out = [0]; for (let i = 3; i < p.length; i += 3) out.push(out[out.length - 1] + Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2])); return out; };
const isClosed = (p: number[], size: number) => p.length > 12 && Math.hypot(p[0] - p[p.length - 3], p[1] - p[p.length - 2]) < Math.max(2, size * 0.5);

/**
 * Takes hold of a line at a place and pulls it: what is near goes along wholly, what is farther less, and what lies beyond `reach`
 * (measured along the line) stays. So a line is bent as a wire is.
 */
export function pulled(s: Stroke, at: number, dx: number, dy: number, reach: number): Stroke {
  if (!dx && !dy) return s; const seen: number[] = [], line = spline(s.points, s.tool === 'fill', seen), step = Math.max(2, reach / 14), n = line.length / 3;
  // More points where it is pulled, or it would only bend at the few it has.
  const far = lengths(line), here = far[seen.findIndex((v, i) => v <= at && (seen[i + 1] ?? Infinity) >= at)] ?? 0, whole = far[n - 1], loop = s.tool === 'fill' || isClosed(s.points, s.size), dense: number[] = [];
  for (let i = 0; i < n; i++) { dense.push(line[i * 3], line[i * 3 + 1], line[i * 3 + 2]); if (i < n - 1) { const gap = far[i + 1] - far[i], k = Math.min(200, Math.floor(gap / step)); if (Math.min(Math.abs(far[i] - here), Math.abs(far[i + 1] - here)) < reach + gap) for (let j = 1; j <= k; j++) { const t = j / (k + 1); dense.push(lerp(line[i * 3], line[i * 3 + 3], t), lerp(line[i * 3 + 1], line[i * 3 + 4], t), lerp(line[i * 3 + 2], line[i * 3 + 5], t)); } } }
  const way = lengths(dense); for (let i = 0; i < way.length; i++) { let d = Math.abs(way[i] - here); if (loop) d = Math.min(d, whole - d); const t = clamp(1 - d / reach, 0, 1), k = t * t * (3 - 2 * t); dense[i * 3] += dx * k; dense[i * 3 + 1] += dy * k; }
  return { ...s, points: simplify(dense, 0.35) };
}
/** Makes a line thicker or thinner around a place. */
export function widened(s: Stroke, at: number, k: number, reach: number): Stroke {
  const seen: number[] = [], line = even(spline(s.points), Math.max(1.5, reach / 14)), from = spline(s.points, false, seen), far = lengths(from), i = Math.max(0, seen.findIndex((v, q) => v <= at && (seen[q + 1] ?? Infinity) >= at)), here = far[i], way = lengths(line); let most = 0;
  for (let q = 0; q < way.length; q++) { const t = clamp(1 - Math.abs(way[q] - here) / reach, 0, 1); line[q * 3 + 2] = clamp(line[q * 3 + 2] * (1 + (k - 1) * t * t * (3 - 2 * t)), 0.03, 8); most = Math.max(most, line[q * 3 + 2]); }
  // A pen can not be pressed harder than full: when it should be, the pen itself becomes thicker.
  if (most > 1) { for (let q = 2; q < line.length; q += 3) line[q] /= most; return { ...s, size: Math.round(s.size * most * 100) / 100, points: simplify(line, 0.25) }; }
  return { ...s, points: simplify(line, 0.25) };
}
/** A piece of a line between two places on it. */
export function piece(points: number[], from: number, to: number): number[] {
  const seen: number[] = [], c = spline(points, false, seen), out: number[] = [], n = points.length / 3, spot = (at: number) => { let i = 0; while (i < seen.length - 2 && seen[i + 1] < at) i++; const t = clamp((at - seen[i]) / (seen[i + 1] - seen[i] || 1), 0, 1); return [0, 1, 2].map((q) => lerp(c[i * 3 + q], c[(i + 1) * 3 + q], t)); };
  if (seen.length < 2) return points.slice(); out.push(...spot(from)); for (let i = 0; i < n; i++) if (i > from + 0.02 && i < to - 0.02) out.push(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]); out.push(...spot(to));
  // A long bend between two of its points would become a straight line when it is cut there.
  if (out.length < 12) { const more: number[] = []; for (let k = 0; k <= 8; k++) more.push(...spot(lerp(from, to, k / 8))); return simplify(more, 0.2); }
  return out;
}
/** Where two lines cross, as places on the first. */
function crossings(a: number[], b: number[], self = false): number[] {
  const { c: p, at: sa } = lineOf(a), { c: q } = lineOf(b), out: number[] = [];
  for (let i = 0; i + 5 < p.length; i += 3) { const ax = p[i], ay = p[i + 1], ux = p[i + 3] - ax, uy = p[i + 4] - ay, x0 = Math.min(ax, p[i + 3]), x1 = Math.max(ax, p[i + 3]), y0 = Math.min(ay, p[i + 4]), y1 = Math.max(ay, p[i + 4]); for (let j = 0; j + 5 < q.length; j += 3) {
    if (self && Math.abs(i - j) < 9) continue; const bx = q[j], by = q[j + 1], cx = q[j + 3], cy = q[j + 4]; if (Math.max(bx, cx) < x0 || Math.min(bx, cx) > x1 || Math.max(by, cy) < y0 || Math.min(by, cy) > y1) continue;
    const vx = cx - bx, vy = cy - by, d = ux * vy - uy * vx; if (Math.abs(d) < 1e-9) continue; const t = ((bx - ax) * vy - (by - ay) * vx) / d, k = ((bx - ax) * uy - (by - ay) * ux) / d; if (t >= 0 && t <= 1 && k >= 0 && k <= 1) out.push(lerp(sa[i / 3], sa[i / 3 + 1], t));
  } }
  return out.sort((x, y) => x - y);
}
/** Takes away the piece of a line between the two crossings around a place: the end that sticks out over another line, or a line inside another shape. */
export function trimmed(strokes: Stroke[], index: number, at: number): Stroke[] {
  const s = strokes[index], n = s.points.length / 3 - 1, cuts = [...strokes.flatMap((o, i) => (isLine(o) ? crossings(s.points, o.points, i === index) : []))].sort((a, b) => a - b), from = [...cuts].reverse().find((c) => c < at) ?? 0, to = cuts.find((c) => c > at) ?? n, rest: Stroke[] = [];
  if (from > 0.01) rest.push(make(s, piece(s.points, 0, from))); if (to < n - 0.01) rest.push(make(s, piece(s.points, to, n)));
  return [...strokes.slice(0, index), ...rest, ...strokes.slice(index + 1)];
}
export function split(strokes: Stroke[], index: number, at: number): Stroke[] {
  const s = strokes[index], n = s.points.length / 3 - 1; if (at < 0.02 || at > n - 0.02) return strokes;
  return [...strokes.slice(0, index), make(s, piece(s.points, 0, at)), make(s, piece(s.points, at, n)), ...strokes.slice(index + 1)];
}
/** Joins lines whose ends meet within `reach` into one line, in the place of the first of them. */
export function joined(strokes: Stroke[], which: number[], reach: number): Stroke[] {
  const left = which.filter((i) => strokes[i] && isLine(strokes[i])).sort((a, b) => a - b); if (left.length < 2) return strokes;
  const first = left[0], base = strokes[first], gone = new Set<number>(); let line = strokes[first].points.slice();
  const back = (p: number[]) => { const out: number[] = []; for (let i = p.length - 3; i >= 0; i -= 3) out.push(p[i], p[i + 1], p[i + 2]); return out; }, scaled = (s: Stroke) => { const k = widthOf(s) / widthOf(base); return k === 1 ? s.points : s.points.map((v, i) => (i % 3 === 2 ? Math.min(4, v * k) : v)); };
  for (let going = true; going;) {
    going = false; let best = { far: reach, i: -1, way: 0 }; const n = line.length;
    for (const i of left.slice(1)) { if (gone.has(i)) continue; const p = strokes[i].points, m = p.length, ends: [number, number, number][] = [[Math.hypot(line[n - 3] - p[0], line[n - 2] - p[1]), i, 0], [Math.hypot(line[n - 3] - p[m - 3], line[n - 2] - p[m - 2]), i, 1], [Math.hypot(line[0] - p[m - 3], line[1] - p[m - 2]), i, 2], [Math.hypot(line[0] - p[0], line[1] - p[1]), i, 3]]; for (const [far, k, way] of ends) if (far <= best.far) best = { far, i: k, way }; }
    if (best.i < 0) break; const p = scaled(strokes[best.i]), next = best.way === 1 || best.way === 3 ? back(p) : p; gone.add(best.i); going = true;
    const [a, b] = best.way < 2 ? [line, next] : [next, line], tight = best.far < 1.5; line = [...a, ...(tight ? b.slice(3) : b)];
  }
  if (!gone.size) return strokes; return strokes.flatMap((s, i) => (i === first ? [{ ...make(s, line) }] : gone.has(i) ? [] : [s]));
}
/** Cuts out of every line what lies within `half` of a path, as an eraser does. Painted areas stay as they are; the answer says whether it went over one. */
export function erased(strokes: Stroke[], path: number[], half: number): { strokes: Stroke[]; paint: boolean; cut: boolean } {
  const way = even(spline(path), Math.max(1, half / 3)), box = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < way.length; i += 3) { box[0] = Math.min(box[0], way[i] - half); box[1] = Math.min(box[1], way[i + 1] - half); box[2] = Math.max(box[2], way[i] + half); box[3] = Math.max(box[3], way[i + 1] + half); }
  const hit = (x: number, y: number) => { if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) return false; if (way.length === 3) return Math.hypot(x - way[0], y - way[1]) < half; for (let i = 0; i + 5 < way.length; i += 3) if (near(way[i], way[i + 1], way[i + 3], way[i + 4], x, y).far < half) return true; return false; };
  let paint = false, cut = false; const out: Stroke[] = [];
  for (const s of strokes) {
    if (s.tool === 'fill') { if (!paint) { for (let i = 0; i < way.length && !paint; i += 3) paint = within(s, way[i], way[i + 1]); for (let i = 0; i < s.points.length && !paint; i += 3) paint = hit(s.points[i], s.points[i + 1]); } out.push(s); continue; }
    if (!isLine(s)) { out.push(s); continue; }
    if (s.points.length === 3) { if (hit(s.points[0], s.points[1])) cut = true; else out.push(s); continue; }
    const line = even(spline(s.points), Math.max(0.8, Math.min(3, half / 3))), n = line.length / 3, gone = Array.from({ length: n }, (_, i) => hit(line[i * 3], line[i * 3 + 1])); if (!gone.includes(true)) { out.push(s); continue; }
    cut = true; let from = -1; for (let i = 0; i <= n; i++) if (i < n && !gone[i]) { if (from < 0) from = i; } else if (from >= 0) { if (i - from > 1) out.push({ ...s, points: simplify(line.slice(from * 3, i * 3), 0.3) }); from = -1; }
  }
  return { strokes: out, paint, cut };
}
/**
 * Draws a part of a line again: the pen follows the line, and what it draws takes the place of the piece it went along. Null when it
 * goes along no line.
 */
export function redrawn(strokes: Stroke[], path: number[], reach: number, only?: number[]): { strokes: Stroke[]; index: number } | null {
  const n = path.length / 3; if (n < 2) return null; const seen = even(path, Math.max(2, reach / 4)), m = seen.length / 3; let best: { i: number; from: number; to: number; far: number } | null = null;
  strokes.forEach((s, i) => { if (!isLine(s) || (only?.length && !only.includes(i))) return; const a = nearestOn(s.points, seen[0], seen[1]), b = nearestOn(s.points, seen[m * 3 - 3], seen[m * 3 - 2]); if (a.far > reach || b.far > reach) return; let sum = 0; for (let k = 0; k < m; k++) sum += nearestOn(s.points, seen[k * 3], seen[k * 3 + 1]).far; if (!best || sum / m < best.far) best = { i, from: a.at, to: b.at, far: sum / m }; });
  const found = best as { i: number; from: number; to: number; far: number } | null; if (!found || Math.abs(found.from - found.to) < 1e-3) return null;
  const s = strokes[found.i], old = s.points, end = old.length / 3 - 1, ahead = found.from < found.to; let fresh = path.slice(); if (!ahead) { fresh = []; for (let i = n - 1; i >= 0; i--) fresh.push(path[i * 3], path[i * 3 + 1], path[i * 3 + 2]); }
  const lo = Math.min(found.from, found.to), hi = Math.max(found.from, found.to), mid = nearestOn(old, seen[Math.floor(m / 2) * 3], seen[Math.floor(m / 2) * 3 + 1]).at, loop = isClosed(old, s.size);
  // Pressure goes on from what is there, unless a pen gave its own.
  if (fresh.every((v, i) => i % 3 !== 2 || v === 1)) for (let i = 0; i < n; i++) { const at = lerp(lo, hi, i / (n - 1)), q = Math.floor(at); fresh[i * 3 + 2] = lerp(old[q * 3 + 2], old[Math.min(end, q + 1) * 3 + 2], at - q); }
  // On a closed line the pen may have gone the other way round, over the place where it begins.
  const line = loop && (mid < lo || mid > hi) ? [...piece(old, lo, hi), ...(ahead ? path : path).slice()] : [...(lo > 0.05 ? piece(old, 0, lo).slice(0, -3) : []), ...fresh, ...(hi < end - 0.05 ? piece(old, hi, end).slice(3) : [])];
  const points = simplify(ease(line, lo > 0.05 ? piece(old, 0, lo).length / 3 - 1 : -1, fresh.length / 3, reach), 0.35);
  return { strokes: strokes.map((q, i) => (i === found.i ? { ...q, points } : q)), index: found.i };
}
/** Softens the two places where a new piece meets the old line. */
function ease(line: number[], from: number, count: number, reach: number): number[] {
  const soft = smooth(line, reach * 0.9), far = lengths(line), out = line.slice();
  for (const j of from >= 0 ? [from, from + count - 1] : [count - 1]) { if (j <= 0 || j >= far.length - 1) continue; for (let i = 0; i < far.length; i++) { const k = clamp(1 - Math.abs(far[i] - far[j]) / (reach * 1.2), 0, 1); if (k > 0) for (let q = 0; q < 2; q++) out[i * 3 + q] = lerp(out[i * 3 + q], soft[i * 3 + q], k); } }
  return out;
}
