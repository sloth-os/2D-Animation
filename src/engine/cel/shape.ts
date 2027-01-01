import { crescent, type Sun } from './light.ts';
import type { Mark } from '../space/paint.ts';
import { shown, type Eye, type V2, type V3 } from '../space/vec.ts';

/**
 * Shapes of a drawing that is made from round things in depth. A ball, an egg or a ring of a limb is a round disc in the picture, and
 * a limb is the skin round a row of such discs. So an outline is one smooth line from every side, as somebody with a pen would draw it.
 */
export interface Disc { x: number; y: number; /** Its half widths as a small matrix: how far it reaches towards `n` is the root of n S n. */ xx: number; xy: number; yy: number; /** How far away it is. */ z: number }

/** An egg with three half axes, or a ring with two of them, as the camera sees it. */
export function disc(e: Eye, c: V3, axes: V3[]): Disc {
  const p = shown(e, c), k = e.far / p[2]; let xx = 1e-6, xy = 0, yy = 1e-6;
  for (const a of axes) { const x = (a[0] * e.turn[0][0] + a[1] * e.turn[0][1] + a[2] * e.turn[0][2]) * k, y = -(a[0] * e.turn[1][0] + a[1] * e.turn[1][1] + a[2] * e.turn[1][2]) * k, z = (a[0] * e.turn[2][0] + a[1] * e.turn[2][1] + a[2] * e.turn[2][2]) / p[2], u = x - p[0] * z, v = y - p[1] * z; xx += u * u; xy += u * v; yy += v * v; }
  return { x: p[0], y: p[1], xx, xy, yy, z: p[2] };
}
export const ball = (e: Eye, c: V3, r: number): Disc => { const p = shown(e, c), q = ((r * e.far) / p[2]) ** 2; return { x: p[0], y: p[1], xx: q, xy: 0, yy: q, z: p[2] }; };
/** How far a disc reaches in a direction, from its own middle. */
export const reach = (d: Disc, nx: number, ny: number) => Math.sqrt(Math.max(1e-9, nx * nx * d.xx + 2 * nx * ny * d.xy + ny * ny * d.yy));
/** The point of its edge that lies furthest that way. */
export function edge(d: Disc, nx: number, ny: number): V2 { const h = reach(d, nx, ny); return [d.x + (d.xx * nx + d.xy * ny) / h, d.y + (d.xy * nx + d.yy * ny) / h]; }
export function holds(d: Disc, x: number, y: number, s = 1): boolean { const det = d.xx * d.yy - d.xy * d.xy; if (det < 1e-3) return false; const u = x - d.x, v = y - d.y; return (d.yy * u * u - 2 * d.xy * u * v + d.xx * v * v) / det < s * s; }
export const roughly = (d: Disc) => Math.sqrt((d.xx + d.yy) / 2);

/** A limb in the picture: its two sides from the first disc to the last, and the round ends. */
export interface Tube { left: V2[]; right: V2[]; begin: V2[]; end: V2[]; /** All of it as one closed shape. */ all: V2[]; discs: Disc[] }
const TAU = Math.PI * 2;
function arc(d: Disc, a0: number, a1: number, n = 14): V2[] { const out: V2[] = []; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; out.push(edge(d, Math.cos(a), Math.sin(a))); } return out; }
export function tube(discs: Disc[]): Tube {
  const n = discs.length, L: V2[] = [], R: V2[] = [], la: number[] = [], ra: number[] = []; let long = 0, big = 0; for (let i = 0; i < n; i++) { big = Math.max(big, roughly(discs[i])); if (i) long += Math.hypot(discs[i].x - discs[i - 1].x, discs[i].y - discs[i - 1].y); }
  // Seen from the front end it is no more than its discs laid over each other.
  if (long < big * 0.9) { const all = heap(discs); return { left: all, right: [], begin: [], end: [], all, discs }; }
  let px = 1, py = 0; for (let i = 0; i < n; i++) {
    const a = discs[Math.max(0, i - 1)], b = discs[Math.min(n - 1, i + 1)], d = discs[i]; let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty); if (l > 1e-3) { tx /= l; ty /= l; } else { tx = px; ty = py; } px = tx; py = ty;
    for (const s of [1, -1]) { const nx = ty * s, ny = -tx * s, k = Math.max(-0.92, Math.min(0.92, -(reach(b, nx, ny) - reach(a, nx, ny)) / Math.max(1e-3, l))), c = Math.sqrt(1 - k * k), x = nx * c + tx * k, y = ny * c + ty * k; (s > 0 ? L : R).push(edge(d, x, y)); (s > 0 ? la : ra).push(Math.atan2(y, x)); }
  }
  // Where it bends, the inner side of one piece lies inside the next one.
  const keep = (p: V2, i: number) => { for (let j = 0; j < n; j++) if (Math.abs(i - j) > 1 && holds(discs[j], p[0], p[1], 0.97)) return false; return true; }, left = L.filter(keep), right = R.filter(keep);
  let b0 = la[0], b1 = ra[0]; while (b1 > b0) b1 -= TAU; while (b1 <= b0 - TAU) b1 += TAU; let e0 = la[n - 1], e1 = ra[n - 1]; while (e1 < e0) e1 += TAU; while (e1 >= e0 + TAU) e1 -= TAU;
  const begin = arc(discs[0], b1, b0).filter((p) => keep(p, 0)), end = arc(discs[n - 1], e0, e1).filter((p) => keep(p, n - 1)); return { left, right, begin, end, all: [...begin, ...left, ...end, ...right.slice().reverse()], discs };
}
/** The outline of discs that lie on a heap, as seen from their middle. */
export function heap(discs: Disc[]): V2[] {
  let m = discs[0]; for (const d of discs) if (roughly(d) > roughly(m)) m = d; const out: V2[] = [], N = 56;
  for (let i = 0; i < N; i++) { const a = (i / N) * TAU, c = Math.cos(a), s = Math.sin(a); let far = 0; for (const d of discs) { const u = d.x - m.x, v = d.y - m.y, det = d.xx * d.yy - d.xy * d.xy; if (det < 1e-3) continue; const A = (d.yy * c * c - 2 * d.xy * c * s + d.xx * s * s) / det, B = -2 * (d.yy * c * u - d.xy * (c * v + s * u) + d.xx * s * v) / det, C = (d.yy * u * u - 2 * d.xy * u * v + d.xx * v * v) / det - 1, q = B * B - 4 * A * C; if (q >= 0) far = Math.max(far, (-B + Math.sqrt(q)) / (2 * A)); } out.push([m.x + c * far, m.y + s * far]); } return out;
}
/** One smooth skin round discs that belong together, as round a head. `soft` is how far it fills what lies between them. */
export function skin(discs: Disc[], soft: number, N = 88): V2[] {
  let x = 0, y = 0; for (const d of discs) { x += d.x / discs.length; y += d.y / discs.length; } const h = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = (i / N) * TAU, c = Math.cos(a), s = Math.sin(a); let top = -1e9; const v = discs.map((d) => { const q = (d.x - x) * c + (d.y - y) * s + reach(d, c, s); if (q > top) top = q; return q; }); let sum = 0; for (const q of v) sum += Math.exp((q - top) / soft); h[i] = top + Math.log(sum) * soft; }
  return Array.from({ length: N }, (_, i): V2 => { const a = (i / N) * TAU, c = Math.cos(a), s = Math.sin(a), dh = ((h[(i + 1) % N] - h[(i + N - 1) % N]) * N) / (2 * TAU); return [x + h[i] * c - dh * s, y + h[i] * s + dh * c]; });
}

/** A smooth way through points. */
export function curve(p: V2[], per = 6, shut = false): V2[] {
  const n = p.length; if (n < 3) return p; const at = (i: number) => (shut ? p[((i % n) + n) % n] : p[Math.max(0, Math.min(n - 1, i))]), out: V2[] = [], last = shut ? n : n - 1;
  for (let i = 0; i < last; i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); for (let j = 0; j < per; j++) { const t = j / per, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)) as V2); } } if (!shut) out.push(p[n - 1]); return out;
}
export function curve3(p: V3[], per = 5): V3[] {
  const n = p.length; if (n < 3) return p; const at = (i: number) => p[Math.max(0, Math.min(n - 1, i))], out: V3[] = [];
  for (let i = 0; i < n - 1; i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); for (let j = 0; j < per; j++) { const t = j / per, t2 = t * t, t3 = t2 * t; out.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)) as V3); } } out.push(p[n - 1]); return out;
}
export function inside(s: V2[], x: number, y: number): boolean { let on = false; for (let i = 0, j = s.length - 1; i < s.length; j = i++) { const a = s[i], b = s[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on; } return on; }
/** The parts of a line for which something holds. */
export function parts(l: V2[], ok: (p: V2, i: number) => boolean, shut = false): V2[][] {
  const out: V2[][] = []; let run: V2[] = []; l.forEach((p, i) => { if (ok(p, i)) run.push(p); else { if (run.length > 1) out.push(run); run = []; } }); if (shut && run.length && out.length && ok(l[0], 0)) out[0] = [...run, ...out[0]]; else if (shut && run.length === l.length) out.push([...run, run[0]]); else if (run.length > 1) out.push(run); return out;
}
/** What two shapes have in common, when the second has no dents. */
export function common(a: V2[], b: V2[]): V2[] {
  let area = 0; for (let i = 0; i < b.length; i++) { const p = b[i], q = b[(i + 1) % b.length]; area += p[0] * q[1] - q[0] * p[1]; } const w = area > 0 ? 1 : -1; let out = a;
  for (let i = 0; i < b.length && out.length; i++) { const p = b[i], q = b[(i + 1) % b.length], ex = (q[0] - p[0]) * w, ey = (q[1] - p[1]) * w, on = (v: V2) => ex * (v[1] - p[1]) - ey * (v[0] - p[0]), next: V2[] = []; let u = out[out.length - 1], x = on(u); for (const v of out) { const y = on(v); if (x >= 0 !== y >= 0) { const t = x / (x - y); next.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); } if (y >= 0) next.push(v); u = v; x = y; } out = next; } return out;
}

/** What draws: flat colour, and a line that is as thick at its middle as at its ends unless somebody lifts the pen. */
export class Cel {
  marks: Mark[] = []; who: string; w: number; sun: Sun | null;
  constructor(who: string, w: number, sun: Sun | null = null) { this.who = who; this.w = w; this.sun = sun; }
  /** Flat colour with its shade, and a bright edge where there is one. */
  lit(p: V2[], color: string, o: { deep?: number; most?: number; flesh?: boolean; keep?: (v: V2) => boolean } = {}) {
    this.fill(p, color); const s = this.sun; if (!s || p.length < 6) return; for (const q of crescent(p, s.way, s.deep * (o.deep ?? 1), o.most, o.keep)) this.fill(q, s.tone(color, o.flesh));
    if (s.bright) for (const q of crescent(p, [-s.way[0], -s.way[1]], s.edge, 0.2, o.keep)) this.fill(q, s.bright(color));
  }
  fill(p: V2[], color: string, alpha?: number) { if (p.length > 2) this.marks.push({ polys: [p], color, who: this.who, whole: true, ...(alpha !== undefined && { alpha }) }); }
  /** `lift` 0 is even, 1 begins and ends thin, 2 only ends thin, 3 only begins thin. */
  line(l: V2[], color: string, k = 1, lift: 0 | 1 | 2 | 3 = 0, alpha?: number) {
    if (l.length < 2 || this.w * k <= 0) return; const n = l.length, press = l.map((_, i) => { if (!lift) return 1; const t = i / (n - 1); if (lift === 3) return 0.2 + 0.8 * Math.min(1, t * 1.4); return lift === 1 ? 0.3 + 0.7 * Math.min(1, Math.sin(Math.PI * t) * 1.5) : 0.25 + 0.75 * Math.min(1, (1 - t) * 2.2); });
    this.marks.push({ line: l, press, size: this.w * k, color, who: this.who, ...(alpha !== undefined && { alpha }) });
  }
}
