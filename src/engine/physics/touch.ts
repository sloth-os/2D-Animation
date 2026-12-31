import type { Piece } from './shape.ts';

/** Where two pieces touch, or will within the next moment. The normal goes from the first to the second. */
export interface Touch { nx: number; ny: number; n: number; x: Float64Array; y: Float64Array; gap: Float64Array; id: Int32Array }
export const newTouch = (): Touch => ({ nx: 0, ny: 0, n: 0, x: new Float64Array(2), y: new Float64Array(2), gap: new Float64Array(2), id: new Int32Array(2) });
/** A piece where it is in the world. The same arrays are used again and again. */
export interface Put { n: number; px: Float64Array; py: Float64Array; nx: Float64Array; ny: Float64Array; r: number }
export const newPut = (most = 32): Put => ({ n: 0, px: new Float64Array(most), py: new Float64Array(most), nx: new Float64Array(most), ny: new Float64Array(most), r: 0 });
export function put(p: Piece, x: number, y: number, c: number, s: number, out: Put): Put {
  const n = p.n; out.n = n; out.r = p.r; for (let i = 0; i < n; i++) { const a = p.px[i], b = p.py[i]; out.px[i] = x + c * a - s * b; out.py[i] = y + s * a + c * b; const u = p.nx[i], v = p.ny[i]; out.nx[i] = c * u - s * v; out.ny[i] = s * u + c * v; } return out;
}
const SLOP = 0.0005;
const one = (t: Touch, nx: number, ny: number, x: number, y: number, gap: number, id: number) => { t.nx = nx; t.ny = ny; t.n = 1; t.x[0] = x; t.y[0] = y; t.gap[0] = gap; t.id[0] = id; };

/** Finds where two pieces touch when they are nearer than `margin`. */
export function touch(A: Put, B: Put, margin: number, t: Touch): void {
  t.n = 0; if (A.n === 1 && B.n === 1) { const dx = B.px[0] - A.px[0], dy = B.py[0] - A.py[0], d = Math.sqrt(dx * dx + dy * dy), gap = d - A.r - B.r; if (gap > margin) return; const nx = d > 1e-12 ? dx / d : 0, ny = d > 1e-12 ? dy / d : -1; one(t, nx, ny, A.px[0] + nx * (A.r + gap / 2), A.py[0] + ny * (A.r + gap / 2), gap, 0); return; }
  if (B.n === 1) { ball(A, B, margin, t); return; }
  if (A.n === 1) { ball(B, A, margin, t); t.nx = -t.nx; t.ny = -t.ny; return; }
  if (A.n === 2 && B.n === 2) { if (rods(A, B, margin, t)) return; }
  sides(A, B, margin, t);
}
/** A ball against a piece with sides. */
function ball(A: Put, B: Put, margin: number, t: Touch): void {
  const x = B.px[0], y = B.py[0], R = A.r + B.r; let side = 0, far = -Infinity; for (let i = 0; i < A.n; i++) { const s = (x - A.px[i]) * A.nx[i] + (y - A.py[i]) * A.ny[i]; if (s > far) { far = s; side = i; } } if (far - R > margin) return;
  const j = (side + 1) % A.n, ax = A.px[side], ay = A.py[side], bx = A.px[j], by = A.py[j], u = (x - ax) * (bx - ax) + (y - ay) * (by - ay), v = (x - bx) * (ax - bx) + (y - by) * (ay - by);
  if ((u < 0 || v < 0) && far > 1e-9) { const cx = u < 0 ? ax : bx, cy = u < 0 ? ay : by, dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy); if (d - R > margin) return; const nx = dx / d, ny = dy / d, gap = d - R; one(t, nx, ny, cx + nx * (A.r + gap / 2), cy + ny * (A.r + gap / 2), gap, (u < 0 ? side : j) + 64); return; }
  const nx = A.nx[side], ny = A.ny[side], gap = far - R; one(t, nx, ny, x - nx * (B.r + gap / 2), y - ny * (B.r + gap / 2), gap, side);
}
const near = { d2: 0, s: 0, t: 0, ax: 0, ay: 0, bx: 0, by: 0 };
/** The nearest points of two straight lines. */
function between(p1x: number, p1y: number, q1x: number, q1y: number, p2x: number, p2y: number, q2x: number, q2y: number): void {
  const d1x = q1x - p1x, d1y = q1y - p1y, d2x = q2x - p2x, d2y = q2y - p2y, rx = p1x - p2x, ry = p1y - p2y, a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry, c = d1x * rx + d1y * ry, b = d1x * d2x + d1y * d2y, D = a * e - b * b; let s = D > 1e-12 * a * e ? Math.min(1, Math.max(0, (b * f - c * e) / D)) : 0, u = e > 0 ? (b * s + f) / e : 0; if (u < 0) { u = 0; s = a > 0 ? Math.min(1, Math.max(0, -c / a)) : 0; } else if (u > 1) { u = 1; s = a > 0 ? Math.min(1, Math.max(0, (b - c) / a)) : 0; }
  near.s = s; near.t = u; near.ax = p1x + d1x * s; near.ay = p1y + d1y * s; near.bx = p2x + d2x * u; near.by = p2y + d2y * u; { const x = near.ax - near.bx, y = near.ay - near.by; near.d2 = x * x + y * y; }
}
/** Two rods. False when they lie side by side or cross, which the sides know better. */
function rods(A: Put, B: Put, margin: number, t: Touch): boolean {
  between(A.px[0], A.py[0], A.px[1], A.py[1], B.px[0], B.py[0], B.px[1], B.py[1]); const d = Math.sqrt(near.d2), R = A.r + B.r; if (d - R > margin) return true; if (d < 1e-6) return false;
  const nx = (near.bx - near.ax) / d, ny = (near.by - near.ay) / d, flat = Math.abs(nx * A.nx[0] + ny * A.ny[0]) > 0.995 && Math.abs(nx * B.nx[0] + ny * B.ny[0]) > 0.98; if (flat) return false; const gap = d - R; one(t, nx, ny, near.ax + nx * (A.r + gap / 2), near.ay + ny * (A.r + gap / 2), gap, (near.s <= 0 ? 0 : near.s >= 1 ? 1 : 2) * 4 + (near.t <= 0 ? 0 : near.t >= 1 ? 1 : 2) + 128); return true;
}
let bestSide = 0; const farthest = (A: Put, B: Put): number => { let far = -Infinity; for (let i = 0; i < A.n; i++) { const nx = A.nx[i], ny = A.ny[i], ax = A.px[i], ay = A.py[i]; let low = Infinity; for (let j = 0; j < B.n; j++) { const s = (B.px[j] - ax) * nx + (B.py[j] - ay) * ny; if (s < low) low = s; } if (low > far) { far = low; bestSide = i; } } return far; };
const facing = (B: Put, nx: number, ny: number): number => { let low = Infinity, at = 0; for (let i = 0; i < B.n; i++) { const d = B.nx[i] * nx + B.ny[i] * ny; if (d < low) { low = d; at = i; } } return at; };
function sides(A: Put, B: Put, margin: number, t: Touch): void {
  const R = A.r + B.r, sA = farthest(A, B), eA = bestSide, sB = farthest(B, A), eB = bestSide; if (Math.max(sA, sB) - R > margin) return; const flip = sB > sA + 0.1 * SLOP, i1 = flip ? facing(A, B.nx[eB], B.ny[eB]) : eA, i2 = flip ? eB : facing(B, A.nx[eA], A.ny[eA]);
  // Apart by more than their round edges allow: only a corner may be near, and then the way between the corners counts.
  if (Math.max(sA, sB) > 0.1 * SLOP) { const a2 = (i1 + 1) % A.n, b2 = (i2 + 1) % B.n; between(A.px[i1], A.py[i1], A.px[a2], A.py[a2], B.px[i2], B.py[i2], B.px[b2], B.py[b2]); if ((near.s === 0 || near.s === 1) && (near.t === 0 || near.t === 1)) { const d = Math.sqrt(near.d2); if (d - R > margin) return; if (d > 1e-9) { const nx = (near.bx - near.ax) / d, ny = (near.by - near.ay) / d, gap = d - R; one(t, nx, ny, near.ax + nx * (A.r + gap / 2), near.ay + ny * (A.r + gap / 2), gap, ((near.s ? a2 : i1) << 6) | (near.t ? b2 : i2) | 8192); return; } } }
  clip(A, B, i1, i2, flip, margin, t);
}
/** Lays the side of one along the side of the other, and keeps the two ends that they share. */
function clip(A: Put, B: Put, i1: number, i2: number, flip: boolean, margin: number, t: Touch): void {
  const P = flip ? B : A, Q = flip ? A : B, a = flip ? i2 : i1, a2 = (a + 1) % P.n, b = flip ? i1 : i2, b2 = (b + 1) % Q.n, nx = P.nx[a], ny = P.ny[a], tx = -ny, ty = nx, ox = P.px[a], oy = P.py[a], hi = (P.px[a2] - ox) * tx + (P.py[a2] - oy) * ty, lx = Q.px[b2], ly = Q.py[b2], ux = Q.px[b], uy = Q.py[b], u2 = (ux - ox) * tx + (uy - oy) * ty, l2 = (lx - ox) * tx + (ly - oy) * ty;
  if (u2 < 0 || hi < l2) return; const span = u2 - l2; let vx = lx, vy = ly, wx = ux, wy = uy; if (l2 < 0 && span > 1e-9) { const k = (0 - l2) / span; vx = lx + (ux - lx) * k; vy = ly + (uy - ly) * k; } if (u2 > hi && span > 1e-9) { const k = (hi - l2) / span; wx = lx + (ux - lx) * k; wy = ly + (uy - ly) * k; }
  const s1 = (vx - ox) * nx + (vy - oy) * ny, s2 = (wx - ox) * nx + (wy - oy) * ny, R = P.r + Q.r, sign = flip ? -1 : 1; t.nx = nx * sign; t.ny = ny * sign; t.n = 0;
  for (let k = 0; k < 2; k++) { const s = k ? s2 : s1, gap = s - R; if (gap > margin) continue; const x = k ? wx : vx, y = k ? wy : vy, m = (P.r - Q.r - s) / 2, i = t.n++; t.x[i] = x + nx * m; t.y[i] = y + ny * m; t.gap[i] = gap; t.id[i] = flip ? ((k ? b : b2) << 6) | (k ? a2 : a) | 4096 : ((k ? a2 : a) << 6) | (k ? b : b2); }
}
