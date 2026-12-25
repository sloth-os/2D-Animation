import type { Pixels } from '../cutout.ts';
import { netOver, stiffen, type Net } from './net.ts';

/** A smaller copy of a drawing for comparing: colour laid on a tone that no drawing has much of, and how full each dot is. */
interface Small { w: number; h: number; k: number; d: Float32Array }
const WALL = [120, 200, 120];
function smaller({ data, width, height }: Pixels, k: number): Small {
  const w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k)), d = new Float32Array(w * h * 4), n = new Float32Array(w * h);
  for (let y = 0; y < height; y++) { const v = Math.min(h - 1, (y * k) | 0); for (let x = 0; x < width; x++) { const o = v * w + Math.min(w - 1, (x * k) | 0), i = (y * width + x) * 4, a = data[i + 3] / 255; n[o]++; for (let c = 0; c < 3; c++) d[o * 4 + c] += data[i + c] * a + WALL[c] * (1 - a); d[o * 4 + 3] += a * 160; } }
  for (let o = 0; o < w * h; o++) for (let c = 0; c < 4; c++) d[o * 4 + c] /= n[o] || 1; return { w, h, k, d };
}
/** Which knots lie where the drawing is cut off by the edge of its picture, in both drawings. They only slide along that edge, so that no gap opens. 1: left or right, 2: top or bottom. */
function edges(net: Net, a: Pixels, b: Pixels): Uint8Array {
  const out = new Uint8Array(net.at.length / 2), { width: w, height: h } = a, full = (p: Pixels, x: number, y: number, dx: number, dy: number) => { let n = 0, all = 0; for (let i = -net.cell; i <= net.cell; i++) for (const in_ of [1, 4]) { const u = x + dx * i + (dy ? (x < w / 2 ? in_ : -in_) : 0), v = y + dy * i + (dx ? (y < h / 2 ? in_ : -in_) : 0); if (u < 0 || v < 0 || u >= p.width || v >= p.height) continue; all++; if (p.data[(Math.round(v) * p.width + Math.round(u)) * 4 + 3] > 128) n++; } return all > 0 && n > all * 0.3; };
  for (let i = 0; i < out.length; i++) { const x = net.at[i * 2], y = net.at[i * 2 + 1]; for (const [on, edge] of [[x <= 0, 0], [x >= w - 1, w - 1]] as const) if (on && full(a, edge, y, 0, 1) && any(b, edge, true)) out[i] |= 1; for (const [on, edge] of [[y <= 0, 0], [y >= h - 1, h - 1]] as const) if (on && full(a, x, edge, 1, 0) && any(b, edge, false)) out[i] |= 2; }
  return out;
  function any(p: Pixels, edge: number, side: boolean) { let n = 0; const long = side ? p.height : p.width; for (let i = 0; i < long; i++) { const q = side ? i * p.width + Math.min(p.width - 2, Math.max(1, edge)) : Math.min(p.height - 2, Math.max(1, edge)) * p.width + i; if (p.data[q * 4 + 3] > 128) n++; } return n > long * 0.03; }
}
/** A place on the first drawing, and where the same place is on the second: set by hand where a paw or a foot goes further than can be guessed. */
export interface Pin { from: [number, number]; to: [number, number] }
/** What a matching has found: the net over the first drawing, and where its knots belong on the second. */
export interface Matched { net: Net; to: Float32Array }
/** Where on `b` every knot of a net over `a` belongs. Blocks round the knots look for their like nearby, and after every look the net is made stiff again, softer each time. */
export function match(a: Pixels, b: Pixels, pins: Pin[] = [], progress?: (share: number) => void): Matched {
  const net = netOver(a), n = net.at.length / 2, to = net.at.slice(), big = Math.max(a.width, a.height), before = new Float32Array(n * 2), rim = edges(net, a, b), co = new Float32Array(n), si = new Float32Array(n), LOOKS = [[90, 26, 4, 4, 90, 24], [150, 26, 3, 5, 40, 12], [280, 16, 2, 6, 16, 5], [560, 8, 2, 7, 5, 2]] as const; const held = pins.map((p) => { const near: number[] = [], far = (q: number) => Math.hypot(net.at[q * 2] - p.from[0], net.at[q * 2 + 1] - p.from[1]); let i = 0; for (let q = 0; q < n; q++) { if (far(q) < far(i)) i = q; if (far(q) < net.cell * 1.7) near.push(q); } return { near: near.length ? near : [i], p }; });
  // A pin takes a small patch with it, which may turn but not stretch.
  const pull = (f: number) => { for (const { near, p } of held) { let c = 0, s = 0; for (const q of near) { const u = net.at[q * 2] - p.from[0], v = net.at[q * 2 + 1] - p.from[1]; for (const r of near) { const x = to[q * 2] - to[r * 2], y = to[q * 2 + 1] - to[r * 2 + 1], U = u - net.at[r * 2] + p.from[0], V = v - net.at[r * 2 + 1] + p.from[1]; c += U * x + V * y; s += U * y - V * x; } } const l = Math.hypot(c, s); if (l < 1e-6) { c = 1; s = 0; } else { c /= l; s /= l; } for (const q of near) { const u = net.at[q * 2] - p.from[0], v = net.at[q * 2 + 1] - p.from[1], x = p.from[0] + (p.to[0] - p.from[0]) * f, y = p.from[1] + (p.to[1] - p.from[1]) * f; to[q * 2] = x + c * u - s * v; to[q * 2 + 1] = y + s * u + c * v; } } };
  let done = 0;
  // What is pinned goes there first, a little at a time, and pulls along what hangs on it.
  if (held.length) for (let r = 1; r <= 60; r++) { pull(Math.min(1, r / 40)); stiffen(net, to, 5, 0.4); }
  for (const [side, rounds, reach, wide, from, till] of LOOKS) {
    const k = Math.min(1, side / big), A = smaller(a, k), B = smaller(b, k), grid: number[] = [], shifts: number[] = [], thin = wide > 4 ? 2 : 1; for (let v = -wide; v <= wide; v += thin) for (let u = -wide; u <= wide; u += thin) grid.push(u, v);
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) shifts.push(x, y); const order = Array.from({ length: shifts.length / 2 }, (_, i) => i).sort((p, q) => Math.hypot(shifts[p * 2], shifts[p * 2 + 1]) - Math.hypot(shifts[q * 2], shifts[q * 2 + 1]));
    // Far dots first: they tell soonest that a place is wrong.
    const m = grid.length / 2, turned = new Float32Array(m * 2), mine = new Int32Array(m), WAY = [WALL[0], WALL[1], WALL[2], 0];
    for (let round = 0; round < rounds; round++) {
      const f = round / Math.max(1, rounds - 1); before.set(to); co.fill(0); si.fill(0); let gone = 0;
      // The turn of the net round each knot, so that a block that has turned is compared turned.
      for (let s = 0; s < net.squares.length; s += 4) { const p = net.squares[s], q = net.squares[s + 1], r = net.squares[s + 2], t = net.squares[s + 3], c = -to[p * 2] + to[q * 2] - to[r * 2] + to[t * 2] - to[p * 2 + 1] - to[q * 2 + 1] + to[r * 2 + 1] + to[t * 2 + 1], z = -to[p * 2 + 1] + to[q * 2 + 1] - to[r * 2 + 1] + to[t * 2 + 1] + to[p * 2] + to[q * 2] - to[r * 2] - to[t * 2]; co[p] += c; co[q] += c; co[r] += c; co[t] += c; si[p] += z; si[q] += z; si[r] += z; si[t] += z; }
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(co[i], si[i]) || 1, c = co[i] / l, z = si[i] / l, ax = net.at[i * 2] * k, ay = net.at[i * 2 + 1] * k, bx = before[i * 2] * k, by = before[i * 2 + 1] * k; let best = 1e12, stay = 0, mx = 0, my = 0;
        for (let g = 0; g < m; g++) { const u = grid[g * 2], v = grid[g * 2 + 1], x = Math.round(ax + u), y = Math.round(ay + v); mine[g] = x >= 0 && y >= 0 && x < A.w && y < A.h ? (y * A.w + x) * 4 : -1; turned[g * 2] = bx + u * c - v * z; turned[g * 2 + 1] = by + u * z + v * c; }
        for (const o of order) {
          const dx = shifts[o * 2], dy = shifts[o * 2 + 1], far = dx * dx + dy * dy, extra = 6 * far, times = 1 + 0.012 * far, most = (best - extra) / times; let cost = 0;
          for (let g = 0; g < m && cost < most; g++) {
            const X = Math.round(turned[g * 2] + dx), Y = Math.round(turned[g * 2 + 1] + dy), p = mine[g], q = X >= 0 && Y >= 0 && X < B.w && Y < B.h ? (Y * B.w + X) * 4 : -1; if (p < 0 && q < 0) continue; let off = 0;
            if (p >= 0 && q >= 0) off = Math.abs(A.d[p] - B.d[q]) + Math.abs(A.d[p + 1] - B.d[q + 1]) + Math.abs(A.d[p + 2] - B.d[q + 2]) + Math.abs(A.d[p + 3] - B.d[q + 3]); else { const d = p < 0 ? B.d : A.d, e = p < 0 ? q : p; off = Math.abs(d[e] - WAY[0]) + Math.abs(d[e + 1] - WAY[1]) + Math.abs(d[e + 2] - WAY[2]) + d[e + 3]; } cost += off < 260 ? off : 260;
          }
          // Staying is a little cheaper, so that a plain patch does not wander.
          cost = cost * times + extra; if (!far) stay = cost; if (cost < best) { best = cost; mx = dx; my = dy; }
        }
        if (best < stay * 0.985) { to[i * 2] += mx / k; to[i * 2 + 1] += my / k; }
      }
      const step = held.length ? 2 : 4, stiff = Math.round(from + (till - from) * f), hold = () => { for (let i = 0; i < n; i++) { if (rim[i] & 1) to[i * 2] = net.at[i * 2]; if (rim[i] & 2) to[i * 2 + 1] = net.at[i * 2 + 1]; } if (held.length) pull(1); };
      for (let r = 0; r < stiff; r += step) { hold(); stiffen(net, to, Math.min(step, stiff - r), 0.25); } hold();
      for (let i = 0; i < n * 2; i++) gone = Math.max(gone, Math.abs(to[i] - before[i])); progress?.((done + (round + 1) / rounds) / LOOKS.length); if (gone * k < 0.12 && f > 0.5) break;
    } done++;
  }
  return { net, to };
}

/**
 * How much of two pictures of the same size does not agree. `all` is the share of all that is drawn on either, 0 to 1. `worst` is the
 * share of the worst small place, and `at` is where that is, in dots. A little shift of a line is no fault.
 */
export function unlike(a: Pixels, b: Pixels): { all: number; worst: number; at: [number, number] } {
  const k = Math.min(1, 220 / Math.max(a.width, a.height)), A = smaller(a, k), B = smaller(b, k), S = 6, cols = Math.ceil(A.w / S), rows = Math.ceil(A.h / S), bad = new Float32Array(cols * rows); let all = 0, off = 0;
  for (let y = 1; y < A.h - 1; y++) for (let x = 1; x < A.w - 1; x++) {
    const p = (y * A.w + x) * 4; if (A.d[p + 3] < 40 && B.d[p + 3] < 40) continue; all++; let least = 1e9, back = 1e9;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const q = p + (v * A.w + u) * 4; let d = 0, e = 0; for (let c = 0; c < 4; c++) { d += Math.abs(A.d[p + c] - B.d[q + c]); e += Math.abs(B.d[p + c] - A.d[q + c]); } if (d < least) least = d; if (e < back) back = e; }
    const f = Math.min(1, Math.max(0, Math.max(least, back) - 45) / 110); off += f; bad[Math.floor(y / S) * cols + Math.floor(x / S)] += f;
  }
  let worst = 0, at: [number, number] = [0, 0]; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { let n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (x + u >= 0 && y + v >= 0 && x + u < cols && y + v < rows) n += bad[(y + v) * cols + x + u]; if (n > worst) { worst = n; at = [((x + 0.5) * S) / k, ((y + 0.5) * S) / k]; } }
  return { all: all ? off / all : 0, worst: worst / (9 * S * S), at };
}
