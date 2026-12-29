import { clamp, ease, lerp, random } from './anim.ts';
import { celAt, even, ringsOf, smooth, spline, strokesOf } from './strokes.ts';
import type { Bender, Layer, Stroke } from './types.ts';

/** Where the spine of a drawing is at a frame of the scene. */
export function spineAt(b: Bender, frame: number): number[] {
  const k = b.keys; if (!k.length) return b.rest; if (frame <= k[0].frame) return k[0].to; const last = k[k.length - 1]; if (frame >= last.frame) return last.to;
  let i = 0; while (k[i + 1].frame <= frame) i++; return between(k[i].to, k[i + 1].to, ease(k[i].ease, (frame - k[i].frame) / (k[i + 1].frame - k[i].frame)));
}
/** From one bend to another as a joint moves: every piece turns the shorter way round and changes its length, instead of cutting straight across. */
export function between(a: number[], b: number[], t: number): number[] {
  const out = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; let was = 0;
  for (let i = 2; i < a.length; i += 2) {
    const ax = a[i] - a[i - 2], ay = a[i + 1] - a[i - 1], bx = b[i] - b[i - 2], by = b[i + 1] - b[i - 1], ta = Math.atan2(ay, ax); let d = Math.atan2(by, bx) - ta; d = ((((d + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    // A piece goes round the same way as the one before it.
    if (i > 2) { while (d - was > Math.PI) d -= 2 * Math.PI; while (d - was < -Math.PI) d += 2 * Math.PI; } was = d; const l = lerp(Math.hypot(ax, ay), Math.hypot(bx, by), t), w = ta + d * t; out.push(out[i - 2] + Math.cos(w) * l, out[i - 1] + Math.sin(w) * l);
  }
  return out;
}
interface Track { x: Float64Array; y: Float64Array; nx: Float64Array; ny: Float64Array; far: Float64Array; n: number }
const STEPS = 24;
/** The spine as a smooth curve with, everywhere on it, the way across. The same count of steps between two of its points, however long, so that two curves match. */
function track(points: number[]): Track {
  const n = points.length / 2, p: number[] = []; for (let i = 0; i < n; i++) p.push(points[i * 2], points[i * 2 + 1], 1);
  const count = (n - 1) * STEPS + 1, x = new Float64Array(count), y = new Float64Array(count), nx = new Float64Array(count), ny = new Float64Array(count), far = new Float64Array(count), at: number[] = [], c = spline(p, false, at, false);
  let j = 0; for (let i = 0; i < count; i++) { const u = i / STEPS; while (j < at.length - 2 && at[j + 1] < u) j++; const t = clamp((u - at[j]) / (at[j + 1] - at[j] || 1), 0, 1); x[i] = lerp(c[j * 3], c[j * 3 + 3], t); y[i] = lerp(c[j * 3 + 1], c[j * 3 + 4], t); if (i) far[i] = far[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]); }
  for (let i = 0; i < count; i++) { let dx = 0, dy = 0; for (let r = 1; r <= 5; r++) { dx += x[Math.min(count - 1, i + r)] - x[Math.max(0, i - r)]; dy += y[Math.min(count - 1, i + r)] - y[Math.max(0, i - r)]; } const l = Math.hypot(dx, dy) || 1; nx[i] = -dy / l; ny[i] = dx / l; }
  return { x, y, nx, ny, far, n: count };
}
interface Hold { i: number; along: number; off: number }
const holds = new WeakMap<Stroke, WeakMap<number[], Hold[]>>(), tracks = new WeakMap<number[], Track>();
const trackOf = (points: number[]) => { let t = tracks.get(points); if (!t) { t = track(points); if (Object.isFrozen(points)) tracks.set(points, t); } return t; };
/** Which place of the spine every point of a stroke hangs on, how far beside it, and how far beyond its ends. */
function hold(s: Stroke, rest: number[]): Hold[] {
  const known = holds.get(s)?.get(rest); if (known) return known; const t = trackOf(rest), out: Hold[] = [];
  for (let q = 0; q < s.points.length; q += 3) {
    const px = s.points[q], py = s.points[q + 1]; let best = 0, least = Infinity; for (let i = 0; i < t.n; i++) { const d = (px - t.x[i]) ** 2 + (py - t.y[i]) ** 2; if (d < least) { least = d; best = i; } }
    const dx = px - t.x[best], dy = py - t.y[best], tx = t.ny[best], ty = -t.nx[best]; out.push({ i: best, along: dx * tx + dy * ty, off: dx * t.nx[best] + dy * t.ny[best] });
  }
  if (Object.isFrozen(s) && Object.isFrozen(rest)) { const m = holds.get(s) ?? new WeakMap(); m.set(rest, out); holds.set(s, m); }
  return out;
}
const fine = new WeakMap<Stroke, Stroke>();
/** The same stroke with points close enough together to be bent. */
function dense(s: Stroke): Stroke {
  const known = fine.get(s); if (known) return known; const out: number[] = [], cuts: number[] = [];
  if (s.tool === 'fill') for (const r of ringsOf(s)) { if (out.length) cuts.push(out.length / 3); const line = s.seed ? r : spline(r, true); out.push(...even([...line, line[0], line[1], line[2]], 7).slice(0, -3)); } else out.push(...even(spline(s.points), 7));
  const d = Object.freeze({ ...s, points: out, ...(cuts.length && { cuts }) }); if (Object.isFrozen(s)) fine.set(s, d); return d;
}
/** A stroke, bent along with the spine of its drawing. */
export function bentStroke(was: Stroke, rest: number[], now: number[]): Stroke {
  const s = dense(was), h = hold(s, rest), t = trackOf(now), r = trackOf(rest), k = t.far[t.n - 1] / (r.far[r.n - 1] || 1), points = s.points.slice();
  h.forEach((q, i) => { const tx = t.ny[q.i], ty = -t.nx[q.i], a = q.along * (q.i === 0 || q.i === t.n - 1 ? 1 : k); points[i * 3] = t.x[q.i] + tx * a + t.nx[q.i] * q.off; points[i * 3 + 1] = t.y[q.i] + ty * a + t.ny[q.i] * q.off; });
  // Inside a tight elbow the line would fold over itself: there it is drawn smooth again.
  const n = h.length, folds: number[] = []; for (let i = 1; i < n; i++) { const g = h[i], b = h[i - 1], way = Math.sign(g.i + g.along - b.i - b.along); if (!way || Math.abs(g.i - b.i) > STEPS) continue; const dx = points[i * 3] - points[i * 3 - 3], dy = points[i * 3 + 1] - points[i * 3 - 2]; if ((dx * t.ny[g.i] - dy * t.nx[g.i]) * way < 0) folds.push(i); }
  if (folds.length && s.tool !== 'fill') { const soft = smooth(points, 26); for (const f of folds) for (let i = Math.max(1, f - 5); i < Math.min(n - 1, f + 5); i++) { points[i * 3] = soft[i * 3]; points[i * 3 + 1] = soft[i * 3 + 1]; } }
  return { ...s, points };
}
/** A stroke with the small shake of a hand that has drawn it once more. */
function shaken(s: Stroke, by: number, turn: number, index: number): Stroke {
  if (s.tool === 'eraser') return s; const n = s.points.length / 3, r = random(turn * 7919 + index * 104729 + 17), points = s.points.slice(), waves = [0, 1, 2].map((i) => [r() * 6.28, 0.018 * (i + 1) * (0.7 + r() * 0.6), r() * 6.28, 1 / (i + 1.4)]); let far = r() * 400;
  // Neighbours move together, or the line would crumble. What is poured under the lines moves as the lines around it do.
  for (let i = 0; i < n; i++) { const x = s.points[i * 3], y = s.points[i * 3 + 1]; if (s.tool === 'fill') far = 0; else if (i) far += Math.hypot(x - s.points[i * 3 - 3], y - s.points[i * 3 - 2]); let dx = 0, dy = 0; for (const [a, f, b, k] of waves) { const u = s.tool === 'fill' ? x * f * 0.8 + y * f * 0.6 : far * f; dx += Math.sin(u + a) * k; dy += Math.cos(u * 1.13 + b) * k; } const w = s.tool === 'fill' ? 0.35 : 1; points[i * 3] += dx * by * w * 0.6; points[i * 3 + 1] += dy * by * w * 0.6; }
  return { ...s, points };
}
const seen = new WeakMap<object, { key: string; out: Stroke[] }[]>();
/** The strokes of a drawing layer as they are seen at a frame of the scene: the drawing that is up, bent by its spine, with lines that live. */
export function drawnAt(layer: Layer, frame: number, still = false): Stroke[] {
  const c = layer.content; if (c.type !== 'drawing') return []; const own = frame - layer.start, strokes = strokesOf(c.cels, celAt(c.cels, own)), boil = still ? undefined : layer.boil; if (!c.bend && !boil) return strokes;
  const now = c.bend ? spineAt(c.bend, frame) : null, turn = boil ? Math.floor(own / boil.hold) : 0, key = `${now ? now.map((v) => Math.round(v * 20)).join() : ''}|${boil ? `${boil.by} ${turn}` : ''}`, known = seen.get(strokes)?.find((x) => x.key === key); if (known) return known.out;
  let out = strokes; if (c.bend && now !== c.bend.rest) out = out.map((s) => bentStroke(s, c.bend!.rest, now!)); if (boil) out = out.map((s, i) => shaken(s, boil.by, turn, i));
  out = out.map((s) => Object.freeze(s)); if (Object.isFrozen(strokes)) seen.set(strokes, [...(seen.get(strokes) ?? []).slice(-48), { key, out }]); return out;
}
