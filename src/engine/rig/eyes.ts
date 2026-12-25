import type { Pixels } from '../cutout.ts';
import type { Point } from './bones.ts';
import { pieces } from './mask.ts';

/** An eye taken apart: what the lids leave open, and the iris in it as a disc. */
export interface Eyeball { /** Box in the drawing. */ x: number; y: number; w: number; h: number; /** How far each dot belongs to the opening, 0 to 1. */ open: Float32Array; iris: { at: Point; r: number }; /** Middle and half size of the opening. */ at: Point; half: Point; /** Colour of the white. */ white: [number, number, number]; /** How well a dark disc on white was seen. */ sure: number }

/** Finds the white and the iris round a place. Null when no white shows: a dot, a bead, or an eye that is shut. */
export function eyeball(p: Pixels, at: Point, size: number): Eyeball | null {
  const R = size * 1.7, x0 = Math.max(0, Math.floor(at[0] - R)), y0 = Math.max(0, Math.floor(at[1] - R)), x1 = Math.min(p.width - 1, Math.ceil(at[0] + R)), y1 = Math.min(p.height - 1, Math.ceil(at[1] + R)), w = x1 - x0 + 1, h = y1 - y0 + 1; if (w < 5 || h < 5) return null;
  const lum = new Float32Array(w * h), bright: number[] = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * p.width + x + x0) * 4; lum[y * w + x] = p.data[i + 3] < 128 ? -1 : p.data[i] * 0.3 + p.data[i + 1] * 0.59 + p.data[i + 2] * 0.11; if (Math.hypot(x + x0 - at[0], y + y0 - at[1]) < size) bright.push(lum[y * w + x]); }
  bright.sort((a, b) => a - b); const top = bright[Math.floor(bright.length * 0.96)] ?? 0, low = bright[Math.floor(bright.length * 0.06)] ?? 0; if (top < 118 || top - low < 55) return null; const least = low + (top - low) * 0.66, hot = new Uint8Array(w * h);
  for (let i = 0; i < hot.length; i++) { const q = ((((i / w) | 0) + y0) * p.width + (i % w) + x0) * 4, c = Math.max(p.data[q], p.data[q + 1], p.data[q + 2]) - Math.min(p.data[q], p.data[q + 1], p.data[q + 2]); if (lum[i] >= least && c < 60) hot[i] = 1; }
  // White that goes on beyond the eye is fur or skin.
  for (const q of pieces(hot, w, h)) if (q.some((i) => { const x = i % w, y = (i / w) | 0; return x < 1 || y < 1 || x > w - 2 || y > h - 2; })) for (const i of q) hot[i] = 0;
  // A glint in the iris is white too, but small. It waits until the iris is known.
  const spotsOf = pieces(hot, w, h), glints = spotsOf.filter((q) => q.length < spotsOf[0].length * 0.3); for (const q of glints) for (const i of q) hot[i] = 0;
  // The iris is the disc that meets the white all along its rim.
  let best = { x: 0, y: 0, r: 0, s: -1 }; const ways = Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * 6.2832), Math.sin((i / 24) * 6.2832)] as const), get = (m: ArrayLike<number>, x: number, y: number) => { const u = Math.round(x), v = Math.round(y); return u < 0 || v < 0 || u >= w || v >= h ? -1 : m[v * w + u]; };
  const same = (ax: number, ay: number, bx: number, by: number) => { const i = ((Math.round(ay) + y0) * p.width + Math.round(ax) + x0) * 4, j = ((Math.round(by) + y0) * p.width + Math.round(bx) + x0) * 4; return Math.hypot(p.data[i] - p.data[j], p.data[i + 1] - p.data[j + 1], p.data[i + 2] - p.data[j + 2]) < 34; };
  const cx = at[0] - x0, cy = at[1] - y0, step = Math.max(0.5, size / 14);
  const judge = (x: number, y: number, r: number) => {
    let rim = 0, edge = 0, over = 0, dark = 0, n = 0, l = 0, q = 0; for (const [a, b] of ways) { const ox = x + a * r * 1.17, oy = y + b * r * 1.17, ux = x + a * r * 0.84, uy = y + b * r * 0.84, o = get(hot, ox, oy), i = get(hot, ux, uy), z = get(lum, x + a * r * 0.6, y + b * r * 0.6); if (o > 0) { rim++; if (i === 0) { edge++; if (a > 0.2) q++; if (a < -0.2) l++; } } if (i > 0) over++; if (o === 0 && i === 0 && same(ox, oy, ux, uy)) edge -= 0.55; if (z >= 0) { dark += z; n++; } } if (rim < 4 || n < 14) return;
    // One glint may lie on the rim.
    edge -= Math.max(0, over - 2) * 1.2; const s = edge / 24 + (edge / rim) * 0.25 + ((least - dark / n) / 255) * 0.5 + (l && q ? 0.1 : 0) + (r / size) * 0.12; if (s > best.s) best = { x, y, r, s };
  };
  for (let r = size * 0.24; r < size * 0.95; r *= 1.15) for (let y = cy - size * 0.75; y <= cy + size * 0.75; y += step * 1.7) for (let x = cx - size * 0.75; x <= cx + size * 0.75; x += step * 1.7) judge(x, y, r);
  const rough = best; for (const f of [0.9, 0.95, 1, 1.05, 1.1]) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) judge(rough.x + x * step * 0.6, rough.y + y * step * 0.6, rough.r * f);
  if (best.s < 0.25) return null; for (const q of glints) { let x = 0, y = 0; for (const i of q) { x += (i % w) / q.length; y += ((i / w) | 0) / q.length; } if (Math.hypot(x - best.x, y - best.y) > best.r * 0.95) for (const i of q) hot[i] = 1; } let spots = 0; const pts: Point[] = [], reach = new Uint8Array(w * h), todo: number[] = []; for (const [a, b] of ways) { const x = Math.round(best.x + a * best.r * 1.17), y = Math.round(best.y + b * best.r * 1.17), i = y * w + x; if (x >= 0 && y >= 0 && x < w && y < h && hot[i] && !reach[i]) { reach[i] = 1; todo.push(i); } }
  for (let q = 0; q < todo.length; q++) { const i = todo[q], x = i % w; if (Math.hypot(x - best.x, ((i / w) | 0) - best.y) > best.r) spots++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < hot.length && hot[j] && !reach[j]) { reach[j] = 1; todo.push(j); } } if (spots < Math.max(6, best.r * best.r * 0.22)) return null;
  let r = 0, g = 0, b = 0, n = 0; for (const i of todo) { const x = i % w, y = (i / w) | 0; pts.push([x, y]); if (Math.hypot(x - best.x, y - best.y) < best.r * 1.12) continue; const o = ((y + y0) * p.width + x + x0) * 4; r += p.data[o]; g += p.data[o + 1]; b += p.data[o + 2]; n++; } if (!n) return null;
  // The opening is what lies between the whites, and as much of the iris as shows above and below them.
  for (const [a, c] of ways) for (const f of [0.5, 0.75, 0.92]) { const x = best.x + a * best.r * f, y = best.y + c * best.r * f; let clear = true; for (let q = 0.2; q <= 1; q += 0.1) { const l = get(lum, best.x + (x - best.x) * q, best.y + (y - best.y) * q); if (l < 0) clear = false; } if (clear && (Math.abs(c) < 0.75 || get(lum, x, y) > low + 14)) pts.push([x, y]); }
  const hull = around(pts), open = new Float32Array(w * h), soft = Math.max(0.8, best.r * 0.1); let l = w, t = h, q1 = 0, m = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let d = -1e9; for (let i = 0; i < hull.length; i++) { const [ax, ay] = hull[i], [bx, by] = hull[(i + 1) % hull.length], e = Math.hypot(bx - ax, by - ay) || 1; d = Math.max(d, ((by - ay) * (x - ax) - (bx - ax) * (y - ay)) / e); } const v = Math.max(0, Math.min(1, 0.5 + (soft * 0.6 - d) / soft)); if (v <= 0) continue; open[y * w + x] = v; if (v > 0.5) { if (x < l) l = x; if (x > q1) q1 = x; if (y < t) t = y; if (y > m) m = y; } }
  return { x: x0, y: y0, w, h, open, iris: { at: [best.x + x0, best.y + y0], r: best.r }, at: [(l + q1) / 2 + x0, (t + m) / 2 + y0], half: [Math.max(1, (q1 - l) / 2), Math.max(1, (m - t) / 2)], white: [r / n, g / n, b / n], sure: best.s };
}
/** The hull of some points, so that a point outside of a side has a positive distance to it. */
function around(pts: Point[]): Point[] { const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (list: Point[]) => { const out: Point[] = []; for (const p of list) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } out.pop(); return out; }; return [...half(s), ...half(s.reverse())]; }
