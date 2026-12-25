import type { Pixels } from '../cutout.ts';

/** A net of squares over everything that is drawn. Its knots are numbered from 0, and every square has four of them. */
export interface Net {
  /** Side of a square, in dots of the drawing. */ cell: number;
  /** Where the knots lie on the drawing, x and y by turns. */ at: Float32Array;
  /** The knots of each square: top left, top right, bottom left, bottom right. */ squares: Int32Array;
  /** Two triangles for each square. */ tri: Uint32Array;
}

/** Lays a net over a drawing. Squares with nothing in them are left out, so an arm and the body beside it do not hang together. */
export function netOver({ data, width: w, height: h }: Pixels, cell = Math.max(6, Math.round(Math.max(w, h) / 48))): Net {
  const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell), used = new Uint8Array(cols * rows);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) used[((y / cell) | 0) * cols + ((x / cell) | 0)] = 1;
  const squares: number[] = []; for (let i = 0; i < used.length; i++) if (used[i]) squares.push(i); return knotsOf(squares, cols, cell);
}
/** The knots and triangles of a net, from the numbers of its squares, counted row by row with `cols` in a row. */
export function knotsOf(used: number[], cols: number, cell: number): Net {
  const knot = new Map<number, number>(), at: number[] = [], squares: number[] = [], tri: number[] = [], take = (x: number, y: number) => { const i = y * (cols + 1) + x; let k = knot.get(i); if (k === undefined) { knot.set(i, (k = at.length / 2)); at.push(x * cell, y * cell); } return k; };
  for (const s of used) { const x = s % cols, y = Math.floor(s / cols), a = take(x, y), b = take(x + 1, y), c = take(x, y + 1), d = take(x + 1, y + 1); squares.push(a, b, c, d); if ((x + y) % 2) tri.push(a, b, c, b, d, c); else tri.push(a, b, d, a, d, c); }
  return { cell, at: Float32Array.from(at), squares: Int32Array.from(squares), tri: Uint32Array.from(tri) };
}

/** Moves every knot to where the squares round it would have it, if they could only turn and not change their shape. More rounds make the net stiffer. */
export function stiffen(net: Net, now: Float32Array, rounds: number, give = 0) {
  const { squares, at, cell } = net, n = at.length / 2, sum = new Float32Array(n * 2), count = new Float32Array(n), half = cell / 2;
  for (let r = 0; r < rounds; r++) {
    sum.fill(0); count.fill(0);
    for (let s = 0; s < squares.length; s += 4) {
      const a = squares[s] * 2, b = squares[s + 1] * 2, c = squares[s + 2] * 2, d = squares[s + 3] * 2, mx = (now[a] + now[b] + now[c] + now[d]) / 4, my = (now[a + 1] + now[b + 1] + now[c + 1] + now[d + 1]) / 4;
      // The corners lie at (-1,-1), (1,-1), (-1,1), (1,1): the best turn follows from their sums.
      let co = -now[a] + now[b] - now[c] + now[d] - now[a + 1] - now[b + 1] + now[c + 1] + now[d + 1], si = -now[a + 1] + now[b + 1] - now[c + 1] + now[d + 1] + now[a] + now[b] - now[c] - now[d]; const l = Math.hypot(co, si) || 1, size = half * (1 + give * (l / (8 * half) - 1)); co = (co / l) * size; si = (si / l) * size;
      sum[a] += mx - co + si; sum[a + 1] += my - si - co; sum[b] += mx + co + si; sum[b + 1] += my + si - co; sum[c] += mx - co - si; sum[c + 1] += my - si + co; sum[d] += mx + co - si; sum[d + 1] += my + si + co; count[a / 2]++; count[b / 2]++; count[c / 2]++; count[d / 2]++;
    }
    for (let i = 0; i < n; i++) { now[i * 2] = sum[i * 2] / count[i]; now[i * 2 + 1] = sum[i * 2 + 1] / count[i]; }
  }
}

/** How a net goes from where it lies to where it ends: every triangle turns and stretches evenly, so an arm swings on an arc and does not shrink on its way. */
export interface Way { net: Net; to: Float32Array; turn: Float32Array; pull: Float32Array; edges: { from: Uint32Array; ends: Uint32Array; first: Uint32Array } }
export function wayOf(net: Net, to: Float32Array): Way {
  const { tri, at } = net, t = tri.length / 3, turn = new Float32Array(t), pull = new Float32Array(t * 4);
  for (let i = 0; i < t; i++) {
    const [a, b, c] = [tri[i * 3] * 2, tri[i * 3 + 1] * 2, tri[i * 3 + 2] * 2], x1 = at[b] - at[a], y1 = at[b + 1] - at[a + 1], x2 = at[c] - at[a], y2 = at[c + 1] - at[a + 1], det = x1 * y2 - x2 * y1, u1 = to[b] - to[a], v1 = to[b + 1] - to[a + 1], u2 = to[c] - to[a], v2 = to[c + 1] - to[a + 1];
    const m00 = (u1 * y2 - u2 * y1) / det, m01 = (u2 * x1 - u1 * x2) / det, m10 = (v1 * y2 - v2 * y1) / det, m11 = (v2 * x1 - v1 * x2) / det, w = Math.atan2(m10 - m01, m00 + m11), co = Math.cos(w), si = Math.sin(w);
    turn[i] = w; pull[i * 4] = co * m00 + si * m10; pull[i * 4 + 1] = co * m01 + si * m11; pull[i * 4 + 2] = -si * m00 + co * m10; pull[i * 4 + 3] = -si * m01 + co * m11;
  }
  const n = at.length / 2, near: Set<number>[] = Array.from({ length: n }, () => new Set()); for (let i = 0; i < tri.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { near[tri[i + a]].add(tri[i + b]); near[tri[i + b]].add(tri[i + a]); }
  const first = new Uint32Array(n + 1), ends: number[] = []; near.forEach((s, i) => { ends.push(...s); first[i + 1] = ends.length; }); return { net, to, turn, pull, edges: { from: new Uint32Array(0), ends: Uint32Array.from(ends), first } };
}
/** The knots at a part `k` of the way, 0 to 1. */
export function onWay(way: Way, k: number): Float32Array {
  const { net: { at, tri }, to, turn, pull } = way, n = at.length / 2, x = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) x[i] = at[i] + (to[i] - at[i]) * k; if (k === 0 || k === 1) return x;
  // Wanted sides of all triangles, and the knots that fit them best: a few dozen rounds of conjugate gradients.
  const b = new Float64Array(n * 2), diag = new Float64Array(n), HOLD = 0.004, { ends, first } = way.edges, weight = new Float64Array(ends.length), slot = (p: number, q: number) => { for (let e = first[p]; e < first[p + 1]; e++) if (ends[e] === q) return e; return -1; };
  for (let i = 0; i < turn.length; i++) {
    const w = turn[i] * k, co = Math.cos(w), si = Math.sin(w), s00 = 1 + (pull[i * 4] - 1) * k, s01 = pull[i * 4 + 1] * k, s10 = pull[i * 4 + 2] * k, s11 = 1 + (pull[i * 4 + 3] - 1) * k, m00 = co * s00 - si * s10, m01 = co * s01 - si * s11, m10 = si * s00 + co * s10, m11 = si * s01 + co * s11;
    for (let e = 0; e < 3; e++) { const p = tri[i * 3 + e], q = tri[i * 3 + ((e + 1) % 3)], dx = at[q * 2] - at[p * 2], dy = at[q * 2 + 1] - at[p * 2 + 1], u = m00 * dx + m01 * dy, v = m10 * dx + m11 * dy; b[p * 2] -= u; b[p * 2 + 1] -= v; b[q * 2] += u; b[q * 2 + 1] += v; diag[p]++; diag[q]++; weight[slot(p, q)]++; weight[slot(q, p)]++; }
  }
  for (let i = 0; i < n; i++) { diag[i] += HOLD; b[i * 2] += HOLD * x[i * 2]; b[i * 2 + 1] += HOLD * x[i * 2 + 1]; }
  const times = (v: Float64Array, out: Float64Array) => { for (let i = 0; i < n; i++) { let u = diag[i] * v[i * 2], w = diag[i] * v[i * 2 + 1]; for (let e = first[i]; e < first[i + 1]; e++) { u -= weight[e] * v[ends[e] * 2]; w -= weight[e] * v[ends[e] * 2 + 1]; } out[i * 2] = u; out[i * 2 + 1] = w; } };
  const y = Float64Array.from(x), r = new Float64Array(n * 2), ap = new Float64Array(n * 2); times(y, r); for (let i = 0; i < n * 2; i++) r[i] = b[i] - r[i]; const z = r.map((v, i) => v / diag[i >> 1]), p = Float64Array.from(z); let rz = 0; for (let i = 0; i < n * 2; i++) rz += r[i] * z[i];
  for (let round = 0; round < 90 && rz > 1e-3; round++) { times(p, ap); let pap = 0; for (let i = 0; i < n * 2; i++) pap += p[i] * ap[i]; if (pap <= 0) break; const a = rz / pap; for (let i = 0; i < n * 2; i++) { y[i] += a * p[i]; r[i] -= a * ap[i]; z[i] = r[i] / diag[i >> 1]; } let next = 0; for (let i = 0; i < n * 2; i++) next += r[i] * z[i]; const g = next / rz; rz = next; for (let i = 0; i < n * 2; i++) p[i] = z[i] + g * p[i]; }
  return Float32Array.from(y);
}
