import { clamp, lerp } from '../anim.ts';
import { spotsOf, areasOf, pour, under } from '../pour.ts';
import { within } from '../lines.ts';
import { even, isLine, lineOf, ringsOf, simplify, strokesBounds, widthOf } from '../strokes.ts';
import type { Stroke } from '../types.ts';

/**
 * In-between drawings of vector lines. Which line became which is worked out from where lines lie, how they bend and how what is around
 * them moved; then every line is turned and bent from the one drawing into the other along an arc, as a hand would do it, and lines that
 * met go on meeting. The ideas are those of "BetweenIT" (Whited, Noris, Simmons, Sumner, Gross and Rossignac, 2010), found again here for
 * drawings whose lines need not be cut in the same places. What comes out are lines like any others, that can be changed by hand.
 */
type P = Float64Array;
/** One line, or several drawn one after another that are one line on the other drawing. */
interface Piece { of: number[]; /** Points at even steps, and how firmly the pen was pressed at each. */ p: P; press: P; /** The same line in fine steps, as x, y and press, with its corners exactly where they are. */ fine: P; /** Which of the fine steps are corners. */ corners: number[]; long: number; closed: boolean; wide: number }
export interface Pair { a: number[]; b: number[]; /** 0 is certainly right, 1 is a guess. */ doubt: number }
export interface Twin { pairs: Pair[]; /** Lines that are on one drawing only. */ gone: number[]; come: number[] }
interface Matched extends Pair { from: Piece; to: Piece; /** How much it says about its neighbours: a line that would fit in two places says little. */ word?: number }

const N = 48, FINE = 4, TAU = Math.PI * 2, wrap = (a: number) => a - TAU * Math.round(a / TAU);
function pieceOf(strokes: Stroke[], of: number[], flips: boolean[] = []): Piece {
  const line: number[] = []; let wide = 0; of.forEach((i, k) => { const s = strokes[i], w = widthOf(s), c = lineOf(s.points).c; wide = Math.max(wide, w); if (flips[k]) for (let q = c.length - 3; q >= 0; q -= 3) line.push(c[q], c[q + 1], c[q + 2] * w); else for (let q = 0; q < c.length; q += 3) line.push(c[q], c[q + 1], c[q + 2] * w); });
  const long = length(line), dense = line.length > 3 ? even(line, Math.max(1e-3, long / (N - 1))) : line, p = new Float64Array(N * 2), press = new Float64Array(N), m = dense.length / 3;
  for (let i = 0; i < N; i++) { const u = (i / (N - 1)) * (m - 1), k = Math.min(m - 2, Math.floor(u)), t = u - Math.max(0, k), A = Math.max(0, k) * 3, B = Math.min(m - 1, Math.max(0, k) + 1) * 3; p[i * 2] = lerp(dense[A], dense[B], t); p[i * 2 + 1] = lerp(dense[A + 1], dense[B + 1], t); press[i] = lerp(dense[A + 2], dense[B + 2], t); }
  return { of, p, press, ...fineOf(line, long), long, closed: long > 12 && Math.hypot(p[0] - p[N * 2 - 2], p[1] - p[N * 2 - 1]) < Math.max(3, long * 0.03), wide };
}
/** The line in steps of a few dots. A corner stays the point it is, so that an ear does not go round on its way. */
function fineOf(line: number[], long: number): { fine: P; corners: number[] } {
  const F = Math.round(clamp(long / FINE, N, 400)), d = line.length > 3 ? even(line, Math.max(1e-3, long / (F - 1))) : line, m = d.length / 3, fine = new Float64Array(F * 3), corners: number[] = []; for (let i = 0; i < F; i++) { const u = Math.min(m - 1, Math.round((i / (F - 1)) * (m - 1))) * 3; fine[i * 3] = d[u]; fine[i * 3 + 1] = d[u + 1]; fine[i * 3 + 2] = d[u + 2]; }
  const n = line.length / 3, far = [0]; for (let i = 1; i < n; i++) far.push(far[i - 1] + Math.hypot(line[i * 3] - line[i * 3 - 3], line[i * 3 + 1] - line[i * 3 - 2])); if (long < 24) return { fine, corners };
  // How much a line turns within a few dots: a pen that goes round is slower than one that stops and sets off again.
  const reach = Math.max(3, Math.min(8, long / 24)), sharp = new Float64Array(n); for (let i = 1, a = 0, b = 0; i < n - 1; i++) { while (far[i] - far[a + 1] > reach) a++; b = Math.max(b, i + 1); while (b < n - 1 && far[b] - far[i] < reach) b++; if (far[i] < reach || long - far[i] < reach) continue; sharp[i] = wrap(Math.atan2(line[b * 3 + 1] - line[i * 3 + 1], line[b * 3] - line[i * 3]) - Math.atan2(line[i * 3 + 1] - line[a * 3 + 1], line[i * 3] - line[a * 3])); }
  for (let i = 1; i < n - 1; i++) { const v = Math.abs(sharp[i]); if (v < 0.85) continue; let top = true; for (let k = i - 1; k > 0 && far[i] - far[k] < reach * 1.5; k--) if (Math.abs(sharp[k]) >= v) top = false; for (let k = i + 1; k < n && far[k] - far[i] < reach * 1.5; k++) if (Math.abs(sharp[k]) > v) top = false; if (!top) continue; const k = clamp(Math.round((far[i] / long) * (F - 1)), 1, F - 2); if (corners[corners.length - 1] === k) continue; corners.push(k); fine[k * 3] = line[i * 3]; fine[k * 3 + 1] = line[i * 3 + 1]; }
  return { fine, corners };
}
const length = (c: ArrayLike<number>) => { let l = 0; for (let i = 3; i < c.length; i += 3) l += Math.hypot(c[i] - c[i - 3], c[i + 1] - c[i - 2]); return l; };
const back = (q: Piece): Piece => { const p = new Float64Array(N * 2), press = new Float64Array(N); for (let i = 0; i < N; i++) { p[i * 2] = q.p[(N - 1 - i) * 2]; p[i * 2 + 1] = q.p[(N - 1 - i) * 2 + 1]; press[i] = q.press[N - 1 - i]; } const F = q.fine.length / 3, fine = new Float64Array(F * 3); for (let i = 0; i < F; i++) for (let k = 0; k < 3; k++) fine[i * 3 + k] = q.fine[(F - 1 - i) * 3 + k]; return { ...q, p, press, fine, corners: q.corners.map((c) => F - 1 - c).reverse() }; };
const turnedOn = (q: Piece, by: number): Piece => { const p = new Float64Array(N * 2), press = new Float64Array(N); for (let i = 0; i < N; i++) { const k = i === N - 1 ? by % (N - 1) : (i + by) % (N - 1); p[i * 2] = q.p[k * 2]; p[i * 2 + 1] = q.p[k * 2 + 1]; press[i] = q.press[k]; } const F = q.fine.length / 3, on = Math.round(((by % (N - 1)) / (N - 1)) * (F - 1)), fine = new Float64Array(F * 3); for (let i = 0; i < F; i++) for (let k = 0; k < 3; k++) fine[i * 3 + k] = q.fine[((i + on) % (F - 1)) * 3 + k]; return { ...q, p, press, fine, corners: q.corners.map((c) => (c - on + F - 1) % (F - 1)).filter((c) => c > 0).sort((x, y) => x - y) }; };

/** A turn, a growth and a shift that leads from one set of points as nearly as can be to another. */
interface Move { c: number; s: number; x: number; y: number }
const STAY: Move = { c: 1, s: 0, x: 0, y: 0 };
const go = (m: Move, x: number, y: number): [number, number] => [m.c * x - m.s * y + m.x, m.s * x + m.c * y + m.y];
function fit(from: ArrayLike<number>, to: ArrayLike<number>, weight?: ArrayLike<number>, rigid = false): Move {
  let n = 0, ax = 0, ay = 0, bx = 0, by = 0; const m = from.length / 2; for (let i = 0; i < m; i++) { const w = weight ? weight[i] : 1; n += w; ax += from[i * 2] * w; ay += from[i * 2 + 1] * w; bx += to[i * 2] * w; by += to[i * 2 + 1] * w; } if (!(n > 0)) return STAY; ax /= n; ay /= n; bx /= n; by /= n;
  let c = 0, s = 0, q = 0; for (let i = 0; i < m; i++) { const w = weight ? weight[i] : 1, x = from[i * 2] - ax, y = from[i * 2 + 1] - ay, u = to[i * 2] - bx, v = to[i * 2 + 1] - by; c += (x * u + y * v) * w; s += (x * v - y * u) * w; q += (x * x + y * y) * w; } if (q < 1e-9) return { c: 1, s: 0, x: bx - ax, y: by - ay };
  c /= q; s /= q; if (rigid) { const l = Math.hypot(c, s) || 1; c /= l; s /= l; } return { c, s, x: bx - (c * ax - s * ay), y: by - (s * ax + c * ay) };
}
/** A part of a move: along the arc around the point that stays where it is, and straight when there is none near. */
function part(m: Move, t: number, x: number, y: number): [number, number] {
  const turn = Math.atan2(m.s, m.c), grow = Math.hypot(m.c, m.s), d = (1 - m.c) ** 2 + m.s ** 2, [fx, fy] = go(m, x, y); if (d < 1e-5) return [lerp(x, fx, t), lerp(y, fy, t)];
  const cx = ((1 - m.c) * m.x - m.s * m.y) / d, cy = (m.s * m.x + (1 - m.c) * m.y) / d, k = grow ** t, a = turn * t, c = Math.cos(a) * k, s = Math.sin(a) * k; return [cx + c * (x - cx) - s * (y - cy), cy + s * (x - cx) + c * (y - cy)];
}
const off = (a: P, b: P, m: Move) => { let sum = 0; for (let i = 0; i < N; i++) { const [x, y] = go(m, a[i * 2], a[i * 2 + 1]); sum += Math.hypot(x - b[i * 2], y - b[i * 2 + 1]); } return sum / N; };

/** How badly one line fits another when what is around it moved as `move` says, and which way round it fits best. */
function compare(a: Piece, b: Piece, move: Move, unit: number): { cost: number; to: Piece } {
  const ways = [b, back(b)], tries = a.closed && b.closed ? ways.flatMap((w) => Array.from({ length: 12 }, (_, i) => turnedOn(w, Math.round((i * (N - 1)) / 12)))) : ways; let best = { cost: Infinity, to: b };
  for (const to of tries) {
    const place = off(a.p, to.p, move) / unit, own = fit(a.p, to.p), bend = off(a.p, to.p, own) / Math.max(4, b.long * 0.5), turn = Math.abs(wrap(Math.atan2(own.s, own.c) - Math.atan2(move.s, move.c))), size = Math.abs(Math.log(((a.long + 4) / (b.long + 4)) / (Math.hypot(move.c, move.s) || 1)));
    // A dot has no direction, and a closed ring hardly any.
    const cost = place * 2.4 + bend * 1.1 + size * 0.35 + turn * 0.16 * clamp(a.long / 40, 0, 1) * (a.closed ? 0.3 : 1) + Math.abs(Math.log((a.wide + 1) / (b.wide + 1))) * 0.1; if (cost < best.cost) best = { cost, to };
  }
  if (a.closed && b.closed) { // The best of twelve starts, made finer.
    for (const by of [-2, -1, 1, 2]) { const to = turnedOn(best.to, (N - 1 + by) % (N - 1)), place = off(a.p, to.p, fit(a.p, best.to.p)); if (place < off(a.p, best.to.p, fit(a.p, best.to.p)) * 0.98) best = { cost: best.cost, to }; } }
  if (a.closed !== b.closed) best.cost += 0.12; return best;
}
/** The cheapest way to give every row one column of its own (after Kuhn and Munkres). */
function assign(cost: number[][], limit: number): number[] {
  const n = cost.length, m = cost[0]?.length ?? 0, k = Math.max(n, m), at = (i: number, j: number) => (i < n && j < m ? Math.min(cost[i][j], limit) : limit), u = new Float64Array(k + 1), v = new Float64Array(k + 1), p = new Int32Array(k + 1), way = new Int32Array(k + 1);
  for (let i = 1; i <= k; i++) { p[0] = i; let j0 = 0; const least = new Float64Array(k + 1).fill(Infinity), used = new Uint8Array(k + 1); do { used[j0] = 1; const i0 = p[j0]; let d = Infinity, j1 = 0; for (let j = 1; j <= k; j++) if (!used[j]) { const c = at(i0 - 1, j - 1) - u[i0] - v[j]; if (c < least[j]) { least[j] = c; way[j] = j0; } if (least[j] < d) { d = least[j]; j1 = j; } } for (let j = 0; j <= k; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else least[j] -= d; j0 = j1; } while (p[j0]); do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0); }
  const out = new Array<number>(n).fill(-1); for (let j = 1; j <= k; j++) if (p[j] - 1 < n && p[j] > 0 && j - 1 < m && cost[p[j] - 1][j - 1] < limit) out[p[j] - 1] = j - 1; return out;
}
/** How what lies near a line moved, from the lines around it that are known. */
function around(at: Piece, known: Matched[], unit: number, own?: Matched, whole: Move = STAY, held?: (a: number) => boolean): Move {
  if (!known.length) return whole; let cx = 0, cy = 0; for (let i = 0; i < N; i++) { cx += at.p[i * 2] / N; cy += at.p[i * 2 + 1] / N; }
  const from: number[] = [], to: number[] = [], weight: number[] = [], soft = (unit * 0.05) ** 2;
  for (const k of known) for (let i = 0; i < N; i += k === own ? 3 : 6) { const x = k.from.p[i * 2], y = k.from.p[i * 2 + 1], d = (x - cx) ** 2 + (y - cy) ** 2; from.push(x, y); to.push(k.to.p[i * 2], k.to.p[i * 2 + 1]); weight.push((k === own ? 3 : 1) * (held?.(k.a[0]) ? 9 : 1) * (k.word ?? 1) * (1.05 - k.doubt) * (0.3 + Math.min(1, k.from.long / 60)) * (soft / (d + soft)) ** 1.5); }
  // The whole drawing has a small say too, or a single short line would decide where its neighbours turn.
  for (const [x, y] of [[cx - unit, cy], [cx + unit, cy], [cx, cy - unit], [cx, cy + unit]]) { from.push(x, y); to.push(...go(whole, x, y)); weight.push(0.0004); }
  return fit(from, to, weight);
}

/** Which lines touch which: with an end on an end or on the side of another. */
function touching(ps: Piece[]): Set<number>[] {
  const out = ps.map(() => new Set<number>()); ps.forEach((a, i) => { for (const e of [0, N - 1]) ps.forEach((b, j) => { if (i === j || out[i].has(j)) return; const near = Math.max(5, (a.wide + b.wide) * 0.75), x = a.p[e * 2], y = a.p[e * 2 + 1]; for (let k = 0; k < N; k++) if (Math.hypot(b.p[k * 2] - x, b.p[k * 2 + 1] - y) < near + b.long / N / 2) { out[i].add(j); out[j].add(i); break; } }); }); return out;
}
const known = new WeakMap<Stroke[], WeakMap<Stroke[], { told: string; out: Matched[] }>>();
/** Finds which line of one drawing became which line of the other. `told` are pairs that somebody has pointed out: they stand. */
function match(A: Stroke[], B: Stroke[], told: [number, number][] = []): Matched[] {
  const key = JSON.stringify(told), old = known.get(A)?.get(B); if (old?.told === key) return old.out;
  const ia = A.flatMap((s, i) => (isLine(s) ? [i] : [])), ib = B.flatMap((s, i) => (isLine(s) ? [i] : [])), ba = strokesBounds(ia.map((i) => A[i])), bb = strokesBounds(ib.map((i) => B[i])); let a = ia.map((i) => pieceOf(A, [i])), b = ib.map((i) => pieceOf(B, [i])), out: Matched[] = [];
  if (ba && bb) {
    const unit = Math.max(20, Math.hypot(bb.width, bb.height)), grow = clamp(Math.hypot(bb.width, bb.height) / Math.max(1, Math.hypot(ba.width, ba.height)), 0.6, 1.7), set = new Map(told), taken = new Set(set.values()), first: Move = { c: grow, s: 0, x: bb.x + bb.width / 2 - grow * (ba.x + ba.width / 2), y: bb.y + bb.height / 2 - grow * (ba.y + ba.height / 2) }, lone = (p: Piece) => p.of.length === 1 && !set.has(p.of[0]), free = (p: Piece) => p.of.length === 1 && !taken.has(p.of[0]);
    // Often a drawing is a copy of the one before with lines moved, and then the order in which they were drawn is a good hint.
    const hint = ia.length === ib.length ? 0.05 : 0.015; let moves = a.map(() => first), to = new Map<number, number>();
    for (let round = 0; round < 8; round++) {
      const ta = touching(a), tb = touching(b), said = a.map((p) => { const w = p.of.map((x) => set.get(x)).find((x) => x !== undefined); return w === undefined ? -1 : b.findIndex((q) => q.of.includes(w)); }), claimed = new Set(said.filter((x) => x >= 0));
      const seen: { cost: number; to: Piece }[][] = a.map((p, i) => b.map((q, j) => {
        if (said[i] >= 0) return said[i] === j ? { ...compare(p, q, moves[i], unit), cost: 0 } : { cost: Infinity, to: q }; if (claimed.has(j)) return { cost: Infinity, to: q };
        // A hand hangs on an arm: what touched a line goes on touching what became of it.
        const c = compare(p, q, moves[i], unit), kin = [...ta[i]].filter((n) => to.has(n)), kept = kin.filter((n) => tb[j].has(to.get(n)!) || to.get(n) === j).length; return { cost: c.cost + hint * Math.min(4, Math.abs(p.of[0] - q.of[0])) + (kin.length ? 0.3 * (1 - kept / kin.length) : 0), to: c.to };
      }));
      if (round < 4) {
        // One line here may have been drawn in two goes there. Two that run on into each other are taken as one when that fits much better.
        const best = (list: number[]) => Math.min(...list, 9), next = joinable(b, free).map(([q, j, k]) => { let gain = 0; a.forEach((p, i) => { if (said[i] >= 0) return; const c = compare(p, q, moves[i], unit).cost, now = best(seen[i].map((x) => x.cost)); if (c < 0.7) gain = Math.max(gain, now - c - 0.06); }); return { q, j, k, gain }; }).sort((x, y) => y.gain - x.gain)[0], back_ = joinable(a, lone).map(([q, j, k]) => { let gain = 0; b.forEach((p, i) => { if (claimed.has(i)) return; const c = compare(q, p, moves[j], unit).cost, now = best(seen.map((r) => r[i].cost)); if (c < 0.7) gain = Math.max(gain, now - c - 0.06); }); return { q, j, k, gain }; }).sort((x, y) => y.gain - x.gain)[0];
        const one = next?.gain > 0 && next.gain >= (back_?.gain ?? 0) ? next : null, two = !one && back_?.gain > 0 ? back_ : null; if (one || two) { if (one) b = [...b.filter((_, i) => i !== one.j && i !== one.k), one.q]; if (two) { moves = [...moves.filter((_, i) => i !== two.j && i !== two.k), moves[two.j]]; a = [...a.filter((_, i) => i !== two.j && i !== two.k), two.q]; } to = new Map(); round--; continue; }
      }
      const pick = assign(seen.map((r) => r.map((c) => Math.min(c.cost, 99))), [1.6, 1.4, 1.2, 1.05, 0.95, 0.9, 0.9, 0.9][round]); out = pick.flatMap((j, i) => { if (j < 0) return []; const own = seen[i][j].cost, other = Math.min(...seen[i].filter((_, k) => k !== j).map((c) => c.cost), ...seen.filter((_, k) => k !== i).map((r) => r[j].cost)); return [{ a: a[i].of, b: b[j].of, doubt: clamp(own / 0.9, 0, 1), from: a[i], to: seen[i][j].to, word: said[i] >= 0 ? 3 : clamp((other - own) / 0.25, 0.08, 1) }]; });
      to = new Map(pick.flatMap((j, i): [number, number][] => (j < 0 ? [] : [[i, j]]))); const row = new Map(a.map((p, i) => [p.of[0], i])), whole = out.length ? fit(out.flatMap((k) => [...k.from.p]), out.flatMap((k) => [...k.to.p]), out.flatMap((k) => new Array(N).fill((k.word ?? 1) * (1.02 - k.doubt) * Math.min(1, k.from.long / 60 + 0.2)))) : first; moves = a.map((p, i) => around(p, out.filter((k) => round > 2 || k.a[0] !== p.of[0]), unit, undefined, whole, (n) => ta[i].has(row.get(n)!)));
    }
    out = swung(a, b, out, (p) => p.of.some((x) => set.has(x))); out = mended(A, B, out, ia, ib, unit);
  }
  const m = known.get(A) ?? new WeakMap(); if (Object.isFrozen(A) && Object.isFrozen(B)) { m.set(B, { told: key, out }); known.set(A, m); } return out;
}
/** What is left over, or doubtful, may be a limb that swung far: all of it together is tried in every place where one of its lines would fit. */
function swung(a: Piece[], b: Piece[], pairs: Matched[], told: (p: Piece) => boolean): Matched[] {
  for (let turn = 0; turn < 3; turn++) {
    const sure = pairs.filter((k) => k.doubt < 0.5 || told(k.from)), la = a.filter((p) => !sure.some((k) => k.a[0] === p.of[0])), lb = b.filter((q) => !sure.some((k) => k.b[0] === q.of[0])); if (la.length < 2 || lb.length < 2 || la.length * lb.length > 900) return pairs;
    const ta = touching(a), tb = touching(b), near = (from: Piece, all: Piece[], left: Piece[], touch: Set<number>[]) => { const i = all.indexOf(from); return left.filter((p) => p === from || touch[i].has(all.indexOf(p)) || [...touch[i]].some((n) => touch[n].has(all.indexOf(p)))); };
    let best: { score: number; list: Matched[] } | null = null; const size = Math.max(...lb.map((q) => q.long)) * 1.4;
    for (const p of la) for (const q0 of lb) for (const q of [q0, back(q0)]) {
      if (p.long < 14 || q.long < 14 || Math.max(p.long / q.long, q.long / p.long) > 1.8) continue; const m = fit(p.p, q.p), grow = Math.hypot(m.c, m.s); if (grow < 0.55 || grow > 1.8) continue; const bend = off(p.p, q.p, m) / q.long; if (bend > 0.16) continue;
      const ka = near(p, a, la, ta), kb = near(q0, b, lb, tb), costs = ka.map((x) => kb.map((y) => compare(x, y, m, size))), pick = assign(costs.map((r) => r.map((c) => c.cost)), 0.75), list = pick.flatMap((j, i): Matched[] => (j < 0 ? [] : [{ a: ka[i].of, b: kb[j].of, doubt: clamp(costs[i][j].cost / 0.9, 0, 1), from: ka[i], to: costs[i][j].to }])); if (list.length < 2) continue;
      const got = list.reduce((n, k) => n + k.from.long * (0.75 - k.doubt * 0.9), 0), score = got / Math.max(1, ka.reduce((n, x) => n + x.long, 0), kb.reduce((n, x) => n + x.long, 0)) - Math.abs(Math.atan2(m.s, m.c)) * 0.04 - Math.abs(Math.log(grow)) * 0.3; if (score > 0.3 && (!best || score > best.score)) best = { score, list };
    }
    if (!best) return pairs; const { list } = best as { list: Matched[] }; pairs = [...pairs.filter((k) => !list.some((x) => x.a[0] === k.a[0] || x.b[0] === k.b[0])), ...list.map((k) => ({ ...k, doubt: Math.min(k.doubt, 0.45) }))];
  }
  return pairs;
}
/** Lines that run on into each other without a corner, taken as one. */
function joinable(ps: Piece[], free: (p: Piece) => boolean): [Piece, number, number][] {
  const out: [Piece, number, number][] = [], way = (p: P, i: number, j: number) => Math.atan2(p[j * 2 + 1] - p[i * 2 + 1], p[j * 2] - p[i * 2]);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { if (!free(ps[i]) || !free(ps[j]) || ps[i].closed || ps[j].closed) continue; for (const x of [ps[i], back(ps[i])]) for (const y of [ps[j], back(ps[j])]) { const near = Math.max(5, (x.wide + y.wide) * 0.8), gap = Math.hypot(x.p[N * 2 - 2] - y.p[0], x.p[N * 2 - 1] - y.p[1]); if (gap > near || Math.abs(wrap(way(x.p, N - 7, N - 1) - way(y.p, 0, 6))) > 0.75) continue; const line: number[] = []; for (const q of [x, y]) line.push(...q.fine); out.push([resample(line, [...x.of, ...y.of], Math.max(x.wide, y.wide)), i, j]); } }
  return out;
}
/** A line that was drawn in one go on one drawing and in two on the other: the piece left over is put to the end it goes on from, when both together fit better. */
function mended(A: Stroke[], B: Stroke[], pairs: Matched[], ia: number[], ib: number[], unit: number): Matched[] {
  for (const [side, own, all] of [['b', B, ib], ['a', A, ia]] as const) for (let going = true; going;) {
    going = false; const used = new Set(pairs.flatMap((p) => p[side])); let best: { k: number; next: Matched; gain: number } | null = null;
    for (const i of all) { if (used.has(i)) continue; const u = pieceOf(own, [i]), near = Math.max(6, u.wide * 1.5, unit * 0.02);
      pairs.forEach((k, at) => { const mine = side === 'b' ? k.to : k.from, other = side === 'b' ? k.from : k.to; if (mine.closed) return;
        for (const [end, flip] of [[1, false], [1, true], [0, false], [0, true]] as [number, boolean][]) {
          const q = flip ? back(u) : u, [x, y] = end ? [mine.p[N * 2 - 2] - q.p[0], mine.p[N * 2 - 1] - q.p[1]] : [mine.p[0] - q.p[N * 2 - 2], mine.p[1] - q.p[N * 2 - 1]]; if (Math.hypot(x, y) > near) continue;
          const joined: number[] = []; const put = (z: Piece) => { joined.push(...z.fine); }; if (end) { put(mine); put(q); } else { put(q); put(mine); }
          const sheet = resample(joined, [...(end ? k[side] : [i]), ...(end ? [i] : k[side])], Math.max(mine.wide, u.wide)), pa = side === 'b' ? other : sheet, pb = side === 'b' ? sheet : other, move = around(pa, pairs.filter((_, n) => n !== at), unit, undefined, fit(pa.p, pb.p)), was = compare(k.from, k.to, move, unit).cost, now = compare(pa, pb, move, unit), gain = was - now.cost;
          if (gain > 0.03 && (!best || gain > best.gain)) best = { k: at, gain, next: { a: side === 'a' ? sheet.of : k.a, b: side === 'b' ? sheet.of : k.b, doubt: clamp(now.cost / 0.9, 0, 1), from: pa, to: now.to } };
        } }); }
    if (best) { const found = best as { k: number; next: Matched; gain: number }; pairs = pairs.map((p, n) => (n === found.k ? found.next : p)); going = true; }
  }
  return pairs;
}
function resample(line: number[], of: number[], wide: number): Piece { const long = length(line), d = even(line, Math.max(1e-3, long / (N - 1))), m = d.length / 3, p = new Float64Array(N * 2), press = new Float64Array(N); for (let i = 0; i < N; i++) { const u = Math.min(m - 1, Math.round((i / (N - 1)) * (m - 1))); p[i * 2] = d[u * 3]; p[i * 2 + 1] = d[u * 3 + 1]; press[i] = d[u * 3 + 2]; } return { of, p, press, ...fineOf(line, long), long, closed: long > 12 && Math.hypot(p[0] - p[N * 2 - 2], p[1] - p[N * 2 - 1]) < Math.max(3, long * 0.03), wide }; }

export function twin(A: Stroke[], B: Stroke[], told?: [number, number][]): Twin {
  const pairs = match(A, B, told), a = new Set(pairs.flatMap((p) => p.a)), b = new Set(pairs.flatMap((p) => p.b));
  return { pairs: pairs.map(({ a, b, doubt }) => ({ a, b, doubt: Math.round(doubt * 100) / 100 })), gone: A.flatMap((s, i) => (isLine(s) && !a.has(i) ? [i] : [])), come: B.flatMap((s, i) => (isLine(s) && !b.has(i) ? [i] : [])) };
}

/** Which place of one line lies at which place of the other: bends are laid on bends, and what lies between them is stretched evenly. */
function along(a: Piece, b: Piece): { a: P; b: P; pa: P; pb: P } {
  const way = (p: P) => { const w = new Float64Array(N); for (let i = 0; i < N; i++) { const q = Math.max(0, i - 1), r = Math.min(N - 1, i + 1); w[i] = Math.atan2(p[r * 2 + 1] - p[q * 2 + 1], p[r * 2] - p[q * 2]); if (i) w[i] = w[i - 1] + wrap(w[i] - w[i - 1]); } return w; }, wa = way(a.p), wb = way(b.p);
  let shift = 0; for (let i = 0; i < N; i++) shift += (wb[i] - wa[i]) / N; const cost = new Float64Array(N * N).fill(Infinity), from = new Int8Array(N * N), one = (i: number, j: number) => Math.min(2, Math.abs(wb[j] - wa[i] - shift)) ** 2 + ((i - j) / N) ** 2 * 7;
  const steps: [number, number][] = [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1]]; cost[0] = one(0, 0);
  for (let i = 1; i < N; i++) for (let j = Math.max(1, i - 16); j < Math.min(N, i + 17); j++) steps.forEach(([u, v], k) => { if (i < u || j < v) return; const c = cost[(i - u) * N + j - v] + one(i, j) * ((u + v) / 2) + (k ? 0.012 : 0); if (c < cost[i * N + j]) { cost[i * N + j] = c; from[i * N + j] = k; } });
  const path: [number, number][] = []; let i = N - 1, j = N - 1; while (i > 0 || j > 0) { path.push([i, j]); if (i <= 0 || j <= 0) break; const [u, v] = steps[from[i * N + j]]; i -= u; j -= v; } path.push([0, 0]); path.reverse();
  // The way from a place on the one to a place on the other, both from 0 to 1. A corner goes to the corner that lies there on the other drawing.
  const E = N - 1, map: [number, number][] = path.map(([x, y]) => [x / E, y / E]), Fa = a.fine.length / 3 - 1, Fb = b.fine.length / 3 - 1, to = (list: [number, number][], u: number) => { let k = 0; while (k < list.length - 2 && list[k + 1][0] < u) k++; const [x0, y0] = list[k], [x1, y1] = list[k + 1]; return lerp(y0, y1, clamp((u - x0) / (x1 - x0 || 1), 0, 1)); };
  const bendAt = (q: P, k: number) => { const m = q.length / 3, i = Math.max(0, k - 2) * 3, j = Math.min(m - 1, k + 2) * 3; return wrap(Math.atan2(q[j + 1] - q[k * 3 + 1], q[j] - q[k * 3]) - Math.atan2(q[k * 3 + 1] - q[i + 1], q[k * 3] - q[i])); }, sets: { x: number; y: number; d: number }[] = [];
  for (const x of a.corners) for (const y of b.corners) { const d = Math.abs(to(map, x / Fa) - y / Fb), p = bendAt(a.fine, x), q = bendAt(b.fine, y); if (d < Math.max(0.035, 3 / E) && p * q > 0) sets.push({ x: x / Fa, y: y / Fb, d: d + Math.abs(p - q) * 0.01 }); }
  sets.sort((p, q) => p.d - q.d); const pins: { x: number; y: number }[] = []; for (const q of sets) if (pins.every((p) => (p.x - q.x) * (p.y - q.y) > 0)) pins.push(q); pins.sort((p, q) => p.x - q.x);
  const M = Math.round(clamp(Math.max(a.long, b.long) / FINE, N, 220)), us = Float64Array.from({ length: M }, (_, i) => i / (M - 1)); for (const { x, y } of pins) { const k = clamp(Math.round(((x + y) / 2) * (M - 1)), 1, M - 2); us[k] = -1 - pins.findIndex((p) => p.x === x); }
  const knots: { k: number; x: number; y: number }[] = [{ k: 0, x: 0, y: 0 }]; for (let k = 1; k < M - 1; k++) if (us[k] < 0) { const p = pins[-1 - us[k]]; knots.push({ k, x: p.x, y: p.y }); } knots.push({ k: M - 1, x: 1, y: 1 });
  const out = { a: new Float64Array(M * 2), b: new Float64Array(M * 2), pa: new Float64Array(M), pb: new Float64Array(M) }, get = (p: P, u: number, k: number) => { const m = p.length / 3 - 1, v = clamp(u, 0, 1) * m, q = Math.min(m - 1, Math.floor(v + 1e-9)); return lerp(p[q * 3 + k], p[q * 3 + 3 + k], clamp(v - q, 0, 1)); };
  // Between two corners both lines are gone through together, as the bends between them lie on each other.
  for (let s = 0; s < knots.length - 1; s++) { const A = knots[s], B = knots[s + 1], y0 = to(map, A.x), y1 = to(map, B.x), both = (x: number) => { const f = (x - A.x) / (B.x - A.x || 1); return clamp(to(map, x) + lerp(A.y - y0, B.y - y1, f), Math.min(A.y, B.y), Math.max(A.y, B.y)); }, fine = 24, sum = [0], xs = [A.x]; for (let i = 1; i <= fine; i++) { const x = lerp(A.x, B.x, i / fine); xs.push(x); sum.push(sum[i - 1] + (x - xs[i - 1]) + Math.abs(both(x) - both(xs[i - 1]))); }
    for (let k = A.k, i = 0; k <= B.k; k++) { const v = ((k - A.k) / (B.k - A.k || 1)) * sum[fine]; while (i < fine - 1 && sum[i + 1] < v) i++; const x = k === B.k ? B.x : lerp(xs[i], xs[i + 1], (v - sum[i]) / (sum[i + 1] - sum[i] || 1)), y = k === A.k ? A.y : k === B.k ? B.y : both(x); out.a[k * 2] = get(a.fine, x, 0); out.a[k * 2 + 1] = get(a.fine, x, 1); out.b[k * 2] = get(b.fine, y, 0); out.b[k * 2 + 1] = get(b.fine, y, 1); out.pa[k] = get(a.fine, x, 2); out.pb[k] = get(b.fine, y, 2); } }
  return out;
}

interface Way { k: Matched; a: P; b: P; pa: P; pb: P; move: Move; /** Edges as angle and length on both. */ ta: P; tb: P; la: P; lb: P }
/** Where an end of a line rests: with other ends, or on the side of another line. */
interface Rest { group: { w: number; end: 0 | 1 }[]; on?: { w: number; ua: number; ub: number; oa: [number, number]; ob: [number, number] } }
const ways = new WeakMap<Matched[], { ways: Way[]; rests: Rest[][] }>();
function prepare(pairs: Matched[], unit: number): { ways: Way[]; rests: Rest[][] } {
  const old = ways.get(pairs); if (old) return old;
  const list = pairs.map((k): Way => {
    const m = along(k.from, k.to), own = fit(m.a, m.b), wide = around(k.from, pairs, unit, k, own), sa = Math.atan2(wide.s, wide.c), edges = (p: P) => { const N = p.length / 2, t = new Float64Array(N), l = new Float64Array(N); for (let i = 1; i < N; i++) { const x = p[i * 2] - p[i * 2 - 2], y = p[i * 2 + 1] - p[i * 2 - 1]; l[i] = Math.hypot(x, y); t[i] = l[i] > 1e-6 ? Math.atan2(y, x) : t[i - 1]; if (i > 1) t[i] = t[i - 1] + wrap(t[i] - t[i - 1]); } return [t, l]; }, [ta, la] = edges(m.a), [tb, lb] = edges(m.b);
    // The turn from the one to the other is the one that the drawing around it makes, not a whole turn more or less.
    const N = ta.length; let mean = 0, sum = 0; for (let i = 1; i < N; i++) { mean += (tb[i] - ta[i]) * (la[i] + lb[i]); sum += la[i] + lb[i]; } mean /= sum || 1; const full = TAU * Math.round((mean - sa) / TAU); for (let i = 0; i < N; i++) tb[i] -= full;
    return { k, ...m, move: wide, ta, tb, la, lb };
  });
  const near = (w: Way) => Math.max(3.5, w.k.from.wide * 0.8, w.k.to.wide * 0.8), end = (p: P, e: 0 | 1): [number, number] => (e ? [p[p.length - 2], p[p.length - 1]] : [p[0], p[1]]);
  const on = (p: P, x: number, y: number) => { const N = p.length / 2; let best = { u: 0, d: Infinity, x: 0, y: 0 }; for (let i = 0; i < N - 1; i++) { const ax = p[i * 2], ay = p[i * 2 + 1], dx = p[i * 2 + 2] - ax, dy = p[i * 2 + 3] - ay, l = dx * dx + dy * dy, t = l ? clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0, qx = ax + dx * t, qy = ay + dy * t, d = Math.hypot(x - qx, y - qy); if (d < best.d) best = { u: i + t, d, x: qx, y: qy }; } return best; };
  const rests = list.map((w, i) => ([0, 1] as const).map((e): Rest => {
    const a = end(w.a, e), b = end(w.b, e), group: Rest['group'] = [{ w: i, end: e }];
    list.forEach((v, j) => { for (const f of [0, 1] as const) { if (i === j && e === f) continue; const c = end(v.a, f), d = end(v.b, f), r = Math.max(near(w), near(v)); if (Math.hypot(a[0] - c[0], a[1] - c[1]) < r && Math.hypot(b[0] - d[0], b[1] - d[1]) < r) group.push({ w: j, end: f }); } });
    if (group.length > 1) return { group }; let best: Rest['on'], least = Infinity;
    list.forEach((v, j) => { if (i === j) return; const c = on(v.a, ...a), d = on(v.b, ...b), r = Math.max(near(w), near(v)); if (c.d < r && d.d < r && c.d + d.d < least && c.u > 0.6 && c.u < v.a.length / 2 - 1.6) { least = c.d + d.d; best = { w: j, ua: c.u, ub: d.u, oa: [a[0] - c.x, a[1] - c.y], ob: [b[0] - d.x, b[1] - d.y] }; } });
    return { group, on: best };
  }));
  const out = { ways: list, rests }; ways.set(pairs, out); return out;
}
/** All matched lines at a part of the way. */
function lines(prep: { ways: Way[]; rests: Rest[][] }, t: number): P[] {
  const { ways: list, rests } = prep, ends = list.map((w) => [0, w.a.length / 2 - 1].map((i): [number, number] => { const [x, y] = part(w.move, t, w.a[i * 2], w.a[i * 2 + 1]), [fx, fy] = go(w.move, w.a[i * 2], w.a[i * 2 + 1]); return [x + (w.b[i * 2] - fx) * t, y + (w.b[i * 2 + 1] - fy) * t]; })), spot = (w: number, e: 0 | 1, p: 'a' | 'b'): [number, number] => { const q = list[w][p]; return e ? [q[q.length - 2], q[q.length - 1]] : [q[0], q[1]]; };
  const target = list.map((_, i) => ([0, 1] as const).map((e): [number, number] => { const { group } = rests[i][e]; if (group.length < 2) return ends[i][e]; let x = 0, y = 0, ax = 0, ay = 0, bx = 0, by = 0; for (const g of group) { const p = ends[g.w][g.end], a = spot(g.w, g.end, 'a'), b = spot(g.w, g.end, 'b'); x += p[0]; y += p[1]; ax += a[0]; ay += a[1]; bx += b[0]; by += b[1]; } const n = group.length, a = spot(i, e, 'a'), b = spot(i, e, 'b'); return [x / n + lerp(a[0] - ax / n, b[0] - bx / n, t), y / n + lerp(a[1] - ay / n, b[1] - by / n, t)]; }));
  const shape = (w: Way, from: [number, number], to: [number, number]): P => {
    const N = w.a.length / 2, p = new Float64Array(N * 2), far = new Float64Array(N); for (let i = 1; i < N; i++) { const l = lerp(w.la[i], w.lb[i], t), a = lerp(w.ta[i], w.tb[i], t); p[i * 2] = p[i * 2 - 2] + Math.cos(a) * l; p[i * 2 + 1] = p[i * 2 - 1] + Math.sin(a) * l; far[i] = far[i - 1] + l; }
    // The ends go where they have to, and what they are off is spread along the line.
    const ex = to[0] - from[0] - p[N * 2 - 2], ey = to[1] - from[1] - p[N * 2 - 1], all = far[N - 1] || 1; for (let i = 0; i < N; i++) { const k = far[i] / all; p[i * 2] += from[0] + ex * k; p[i * 2 + 1] += from[1] + ey * k; } return p;
  };
  // A ring has no ends to go by: it goes where its middle goes.
  const ring = (w: Way): P => { const N = w.a.length / 2, p = shape(w, [0, 0], [0, 0]); let ax = 0, ay = 0, bx = 0, by = 0, px = 0, py = 0; for (let i = 0; i < N; i++) { ax += w.a[i * 2] / N; ay += w.a[i * 2 + 1] / N; bx += w.b[i * 2] / N; by += w.b[i * 2 + 1] / N; px += p[i * 2] / N; py += p[i * 2 + 1] / N; } const [x, y] = part(w.move, t, ax, ay), [fx, fy] = go(w.move, ax, ay); for (let i = 0; i < N; i++) { p[i * 2] += x + (bx - fx) * t - px; p[i * 2 + 1] += y + (by - fy) * t - py; } return p; };
  const loop = (i: number) => list[i].k.from.closed && list[i].k.to.closed && rests[i].every((r) => r.group.every((g) => g.w === i)); let out = list.map((w, i) => (loop(i) ? ring(w) : shape(w, target[i][0], target[i][1])));
  // What rests on the side of another line goes where that line went.
  for (let pass = 0; pass < 2; pass++) if (rests.some((r) => r.some((e) => e.on))) out = out.map((p, i) => { const [a, b] = rests[i]; if ((!a.on && !b.on) || loop(i)) return p; const put = (r: Rest, was: [number, number]): [number, number] => { if (!r.on) return was; const q = out[r.on.w], N = q.length / 2, u = lerp(r.on.ua, r.on.ub, t), k = Math.min(N - 2, Math.floor(u)); return [lerp(q[k * 2], q[k * 2 + 2], u - k) + lerp(r.on.oa[0], r.on.ob[0], t), lerp(q[k * 2 + 1], q[k * 2 + 3], u - k) + lerp(r.on.oa[1], r.on.ob[1], t)]; }; return shape(list[i], put(a, target[i][0]), put(b, target[i][1])); });
  return out;
}
/** Where any point of a drawing goes when its lines go somewhere: the lines near it decide (after Schaefer, McPhail and Warren). */
export function field(from: ArrayLike<number>, to: ArrayLike<number>, soft = 9): (x: number, y: number) => [number, number] {
  const n = from.length / 2, w = new Float64Array(n); return (x, y) => { if (!n) return [x, y]; for (let i = 0; i < n; i++) w[i] = 1 / ((from[i * 2] - x) ** 2 + (from[i * 2 + 1] - y) ** 2 + soft) ** 1.3; return go(fit(from, to, w), x, y); };
}
const thin = (ps: P[]) => { const step = Math.max(2, Math.ceil(ps.reduce((n, p) => n + p.length / 2, 0) / 700)), out: number[] = []; for (const p of ps) for (let i = 0; i < p.length / 2; i += step) out.push(p[i * 2], p[i * 2 + 1]); return out; };

/** The drawing at a part of the way from one drawing to another: 0 is the first, 1 the second. */
export function tween(A: Stroke[], B: Stroke[], t: number, told?: [number, number][]): Stroke[] {
  if (t <= 0) return A; if (t >= 1) return B; const pairs = match(A, B, told), bounds = strokesBounds([...A, ...B]), unit = bounds ? Math.max(20, Math.hypot(bounds.width, bounds.height)) : 100, prep = prepare(pairs, unit), now = lines(prep, t), out: { at: number; s: Stroke }[] = [];
  const style = (a: Stroke, b: Stroke): Pick<Stroke, 'tool' | 'color' | 'grain'> => { const q = t < 0.5 ? a : b; return { tool: q.tool, color: q.color, ...(q.grain && { grain: q.grain }) }; };
  prep.ways.forEach((w, i) => {
    const a = A[w.k.a[0]], b = B[w.k.b[0]], look = style(a, b), base = { ...look, size: 1, points: [] as number[] }, N = w.pa.length, wide = Array.from({ length: N }, (_, k) => lerp(w.pa[k], w.pb[k], t)), most = Math.max(0.01, ...wide), tool = widthOf(base), points: number[] = [];
    for (let k = 0; k < N; k++) points.push(now[i][k * 2], now[i][k * 2 + 1], wide[k] / most); out.push({ at: lerp(w.k.a[0] / A.length, w.k.b[0] / B.length, t), s: { ...base, size: Math.round((most / tool) * 100) / 100, points: simplify(points, 0.3) } });
  });
  // A line that is on one drawing only slides out of sight, or comes out, as when it goes behind something: it follows what is around it and runs out from its free end.
  const flow = (side: 'a' | 'b') => field(thin(prep.ways.map((w) => w[side])), thin(now)); let fa: ReturnType<typeof field> | null = null, fb: ReturnType<typeof field> | null = null;
  const lone = (S: Stroke[], side: 'a' | 'b', stay: number) => { const used = new Set(pairs.flatMap((p) => p[side])); S.forEach((s, i) => {
    if (!isLine(s) || used.has(i) || stay <= 0.02) return; const f = side === 'a' ? (fa ??= flow('a')) : (fb ??= flow('b')), c = even(lineOf(s.points).c, 6), n = c.length / 3, touch = (x: number, y: number) => prep.ways.some((w) => { const p = w[side]; for (let k = 0; k < p.length / 2; k++) if (Math.hypot(p[k * 2] - x, p[k * 2 + 1] - y) < Math.max(4, widthOf(s))) return true; return false; }), first = touch(c[0], c[1]), last = touch(c[n * 3 - 3], c[n * 3 - 2]);
    const keep = Math.max(1, Math.round(n * stay)), from = first && !last ? 0 : last && !first ? n - keep : Math.floor((n - keep) / 2), points: number[] = []; for (let k = from; k < Math.min(n, from + keep); k++) { const [x, y] = f(c[k * 3], c[k * 3 + 1]); points.push(x, y, c[k * 3 + 2]); } if (points.length >= 6) out.push({ at: i / S.length, s: { ...s, points: simplify(points, 0.3) } });
  }); };
  lone(A, 'a', 1 - t); lone(B, 'b', t); const drawn = out.sort((x, y) => x.at - y.at).map((q) => q.s);
  const a = A.filter((s) => s.tool === 'fill'), b = B.filter((s) => s.tool === 'fill'); if (!a.length && !b.length) return drawn;
  const there = thin(now), gap = Math.max(10, ...[...a, ...b].map((s) => s.gap ?? 0)), poured = a.some((s) => s.seed) || b.some((s) => s.seed), loose = (t <= 0.5 && a.length) || !b.length ? a : b, f = loose === a ? (fa ??= field(thin(prep.ways.map((w) => w.a)), there)) : (fb ??= field(thin(prep.ways.map((w) => w.b)), there));
  // What was painted by hand, around no line, goes along with the lines near it.
  const top = new Set(spotsOf(loose === a ? A : B)), spots: Stroke[] = []; let done = drawn; for (const s of loose) if (!s.seed) { const points = s.points.slice(); for (let i = 0; i < points.length; i += 3) [points[i], points[i + 1]] = f(points[i], points[i + 1]).map((v) => Math.round(v * 10) / 10); if (top.has(s)) spots.push({ ...s, points }); else done = under(done, { ...s, points }); }
  return [...(poured ? colored(done, gap, [{ fills: a.filter((s) => s.seed), f: a.length ? (fa ??= flow('a')) : f, weight: 1 - t }, { fills: b.filter((s) => s.seed), f: b.length ? (fb ??= flow('b')) : f, weight: t }]).strokes : done), ...spots];
}
const whole = (s: Stroke) => { let a = 0; ringsOf(s).forEach((r) => { let q = 0; for (let i = 0, j = r.length - 3; i < r.length; j = i, i += 3) q += r[j] * r[i + 1] - r[i] * r[j + 1]; a += q / 2; }); return a; };

type Flow = ReturnType<typeof field>;
/** Paints the closed areas of a drawing. Every painted area of the drawings it came from tells where it went, and the colour that fills most of an area gets it. */
function colored(strokes: Stroke[], gap: number, from: { fills: Stroke[]; f: Flow; weight: number }[]): { strokes: Stroke[]; painted: number; left: number } {
  const lines = Object.freeze(strokes.filter(isLine)) as Stroke[], { areas, at } = areasOf(lines, gap), votes = areas.map(() => new Map<string, number>()), pots = new Map<string, { s: Stroke; order: number }>();
  const all = from.reduce((n, q) => n + (q.fills.length ? q.weight : 0), 0) || 1;
  for (const { fills, f, weight: part } of from) fills.forEach((s, order) => {
    const weight = part / all; if (weight <= 0) return; const key = `${s.color} ${s.grain ?? ''}`, box = strokesBounds([s])!; if (!pots.has(key)) pots.set(key, { s, order });
    // Places all over the painted area say where they went. The one it was poured at counts most. A small area shouts as loud as a large one for what it covers.
    const spots: [number, number, number][] = s.seed ? [[...s.seed, 6]] : []; for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) { const px = box.x + ((x + 0.5) / 15) * box.width, py = box.y + ((y + 0.5) / 15) * box.height; if (within(s, px, py)) spots.push([px, py, 1]); }
    const sum = spots.reduce((n, q) => n + q[2], 0), size = Math.sqrt(Math.abs(whole(s))); for (const [x, y, w] of spots) { const k = at(...f(x, y)); if (k >= 0) votes[k].set(key, (votes[k].get(key) ?? 0) + (w / sum) * weight * Math.min(1, size / Math.sqrt(areas[k].area)) * (size / 40 + 1)); }
  });
  const pick = votes.map((v) => { const best = [...v].sort((a, b) => b[1] - a[1])[0]; return best && best[1] > 0.06 ? best[0] : null; });
  let out = strokes, painted = 0, left = 0; const jobs = areas.flatMap((a, k) => (pick[k] ? [{ ...a, key: pick[k]! }] : (left++, []))).sort((x, y) => pots.get(x.key)!.order - pots.get(y.key)!.order);
  for (const j of jobs) { const p = pour(lines, j.x, j.y, gap); if (typeof p === 'string') { left++; continue; } const { cuts: _, ...rest } = pots.get(j.key)!.s; out = under(out, { ...rest, seed: [Math.round(j.x * 10) / 10, Math.round(j.y * 10) / 10], gap, points: p.points, ...(p.cuts.length && { cuts: p.cuts }) }); painted++; }
  return { strokes: out, painted, left };
}
/** Paints a drawing as another one is painted: every closed area gets the colour of the area it came from. */
export function carried(A: Stroke[], B: Stroke[], gap: number, told?: [number, number][]): { strokes: Stroke[]; painted: number; left: number } {
  const mine = new Set(spotsOf(A)), fills = A.filter((s) => s.tool === 'fill' && !mine.has(s)), lines = [...B.filter((s) => s.tool !== 'fill'), ...spotsOf(B)]; if (!fills.length) return { strokes: B, painted: 0, left: 0 }; const pairs = match(A, B, told), prep = pairs.length ? prepare(pairs, 100) : null;
  return colored(lines, gap, [{ fills, f: prep ? field(thin(prep.ways.map((w) => w.a)), thin(prep.ways.map((w) => w.b))) : (x, y) => [x, y], weight: 1 }]);
}
