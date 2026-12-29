/**
 * The fox, as a hand would draw her: every pose is drawn anew as lines, part by part, the way cels lie on each other.
 * Places are dots from the ground between her feet, she looks to the right. What lies between two poses is drawn by the studio.
 */
import type { Stroke } from '../../src/engine/types.ts';
import { spline } from '../../src/engine/strokes.ts';

export type P = [number, number];
export interface Pose {
  hip: P; shoulder: P; /** Near hind, near fore, far hind, far fore: where the paw stands, and how far its toes hang (degrees). */
  feet: [number, number, number?][]; head: P; turn?: number; look?: P; eye?: 'open' | 'shut' | 'happy' | 'wide' | 'sad'; mouth?: 'rest' | 'smile' | 'open' | 'flat'; ears?: number; tail: P[]; fat?: number; /** Where the head looks: 1 to the right, -1 back over her shoulder, and between them on its way round. */ face?: number;
}
export const INK = '#3a2630', COAT = '#f07f3c', CREAM = '#fff3dc', SOCK = '#5b3440', EARS = '#b9505a', FAR = '#c9602f';
export interface Coat { line: string; coat: string; cream: string; sock: string; ear: string; far: string; tip: string }
export const RED: Coat = { line: INK, coat: COAT, cream: CREAM, sock: SOCK, ear: EARS, far: FAR, tip: CREAM };
export const BLUE: Coat = { line: '#24304d', coat: '#5b8fc4', cream: '#f3f6ff', sock: '#2f4470', ear: '#8c6fae', far: '#42709f', tip: '#f3f6ff' };

const r1 = (v: number) => Math.round(v * 10) / 10, rad = Math.PI / 180;
export const at = (p: P, deg: number, by: P = [0, 0]): P => { const c = Math.cos(deg * rad), s = Math.sin(deg * rad); return [by[0] + p[0] * c - p[1] * s, by[1] + p[0] * s + p[1] * c]; };
/** A way through points. A point with a third number of 1 is a corner. */
export function way(pts: number[][], closed = false, step = 5): P[] {
  const n = pts.length, runs: number[][][] = [], first = closed ? Math.max(0, pts.findIndex((p) => p[2])) : 0, all = closed ? [...pts.slice(first), ...pts.slice(0, first), pts[first]] : pts, round = closed && !pts.some((p) => p[2]);
  let run: number[][] = []; all.forEach((p, i) => { run.push(p); if (p[2] && i && i < all.length - 1) { runs.push(run); run = [p]; } }); runs.push(run); void n;
  const out: P[] = []; for (const q of runs) { for (let i = 0; i < q.length - 1; i++) { const p0 = q[i - 1] ?? (round ? q[q.length - 2] : [2 * q[0][0] - q[1][0], 2 * q[0][1] - q[1][1]]), p1 = q[i], p2 = q[i + 1], p3 = q[i + 2] ?? (round ? q[1] : [2 * q[q.length - 1][0] - q[q.length - 2][0], 2 * q[q.length - 1][1] - q[q.length - 2][1]]), k = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step)); for (let j = 0; j < k; j++) { const u = j / k, f = (a: number) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * u + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * u * u + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * u * u * u); out.push([f(0), f(1)]); } } }
  out.push([all[all.length - 1][0], all[all.length - 1][1]]); return out;
}
/** A line of ink: thin where the pen comes down and leaves, full between. */
export const ink = (p: P[], color: string, size = 6, thin = 0.35, tool: Stroke['tool'] = 'ink'): Stroke => ({ tool, color, size, points: p.flatMap(([x, y], i) => { const u = p.length < 2 ? 0.5 : i / (p.length - 1), w = thin + (1 - thin) * Math.min(1, Math.min(u, 1 - u) * 5); return [r1(x), r1(y), Math.round(w * 100) / 100]; }) });
/** A closed line that swells a little below, as a pen does. */
export const ring = (p: P[], color: string, size = 6): Stroke => { const ys = p.map((q) => q[1]), lo = Math.min(...ys), hi = Math.max(...ys); return { tool: 'ink', color, size, points: p.flatMap(([x, y]) => [r1(x), r1(y), Math.round((0.72 + (0.28 * (y - lo)) / (hi - lo || 1)) * 100) / 100]) }; };
export const spot = (p: P[], color: string): Stroke => ({ tool: 'fill', color, size: 1, points: p.flatMap(([x, y]) => [r1(x), r1(y), 1]) });
export const oval = (x: number, y: number, a: number, b: number, turn = 0): P[] => Array.from({ length: 21 }, (_, i) => at([Math.cos((i / 20) * Math.PI * 2) * a, Math.sin((i / 20) * Math.PI * 2) * b], turn, [x, y]));
void spline;

/** The outline round several thick limbs together, found on a fine grid. */
type Limb = [number, number, number][];
export function around(limbs: Limb[], start: P, grid = 2): P[] {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const l of limbs) for (const [x, y, r] of l) { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); } x0 -= 12; y0 -= 12; const w = Math.ceil((x1 - x0 + 12) / grid), h = Math.ceil((y1 - y0 + 12) / grid);
  // How far a place is from the skin. Limbs that meet flow into each other a little.
  const F = new Float32Array(w * h).fill(1e3), soft = 7; for (const l of limbs) { const one = new Float32Array(w * h).fill(1e3); for (let i = 0; i < l.length - 1; i++) { const [ax, ay, ar] = l[i], [bx, by, br] = l[i + 1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1; for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) { const px = x0 + k * grid, py = y0 + j * grid, u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)), d = Math.hypot(px - ax - dx * u, py - ay - dy * u) - (ar + (br - ar) * u), q = j * w + k; if (d < one[q]) one[q] = d; } } for (let q = 0; q < F.length; q++) { const a = F[q], b = one[q], m = Math.max(0, soft - Math.abs(a - b)) / soft; F[q] = Math.min(a, b) - m * m * soft * 0.25; } }
  const v = (i: number, j: number) => F[j * w + i], next = new Map<string, [string, P]>(), pt = (i: number, j: number, i2: number, j2: number): P => { const a = v(i, j), b = v(i2, j2), t = a / (a - b); return [x0 + (i + (i2 - i) * t) * grid, y0 + (j + (j2 - j) * t) * grid]; };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const c = (v(i, j) < 0 ? 1 : 0) | (v(i + 1, j) < 0 ? 2 : 0) | (v(i + 1, j + 1) < 0 ? 4 : 0) | (v(i, j + 1) < 0 ? 8 : 0); if (!c || c === 15) continue; const e = { t: [`${i},${j},h`, pt(i, j, i + 1, j)], b: [`${i},${j + 1},h`, pt(i, j + 1, i + 1, j + 1)], l: [`${i},${j},v`, pt(i, j, i, j + 1)], r: [`${i + 1},${j},v`, pt(i + 1, j, i + 1, j + 1)] } as Record<string, [string, P]>, go = ({ 1: ['lt'], 2: ['tr'], 3: ['lr'], 4: ['rb'], 5: ['lt', 'rb'], 6: ['tb'], 7: ['lb'], 8: ['bl'], 9: ['bt'], 10: ['tr', 'bl'], 11: ['br'], 12: ['rl'], 13: ['rt'], 14: ['tl'] } as Record<number, string[]>)[c]; for (const g of go) next.set(e[g[0]][0], e[g[1]]), next.set(`@${e[g[0]][0]}`, [e[g[0]][0], e[g[0]][1]]); }
  let best: P[] = []; const seen = new Set<string>(); for (const k of next.keys()) { if (k[0] === '@' || seen.has(k)) continue; const loop: P[] = []; let q = k; while (!seen.has(q) && next.has(q)) { seen.add(q); loop.push(next.get(`@${q}`)![1]); q = next.get(q)![0]; } if (loop.length > best.length) best = loop; }
  // Even steps, a little smoothed, begun at the place nearest to the start.
  const len = [0]; for (let i = 1; i <= best.length; i++) { const a = best[i - 1], b = best[i % best.length]; len.push(len[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])); } const m = Math.max(12, Math.round(len[len.length - 1] / 6)); let out: P[] = [], i = 0; for (let k = 0; k < m; k++) { const s = (k / m) * len[len.length - 1]; while (len[i + 1] < s) i++; const u = (s - len[i]) / (len[i + 1] - len[i] || 1), a = best[i], b = best[(i + 1) % best.length]; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  for (let r = 0; r < 2; r++) out = out.map((p, k) => { const a = out[(k + m - 1) % m], b = out[(k + 1) % m]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  let k0 = 0, far = 1e9; out.forEach((p, k) => { const d = Math.hypot(p[0] - start[0], p[1] - start[1]); if (d < far) { far = d; k0 = k; } }); out = [...out.slice(k0), ...out.slice(0, k0)]; return [...out, out[0]];
}
/** Where a leg of two bones bends. */
function knee(a: P, b: P, l1: number, l2: number, side: number): P { const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.max(1, Math.min(l1 + l2 - 0.5, Math.hypot(dx, dy))), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)) * side, q = Math.hypot(dx, dy) || 1; return [a[0] + (dx / q) * x - (dy / q) * y, a[1] + (dy / q) * x + (dx / q) * y]; }
const hind = (hip: P, [x, y, hang = 0]: [number, number, number?], k = 1): { limb: Limb; hock: P; paw: P } => { const hock = at([-20, -32], hang, [x, y - 8]), kn = knee(hip, hock, 62, 52, -1), toe = at([15, 1], hang, [x, y - 8]); return { limb: [[hip[0], hip[1], 38 * k], [kn[0], kn[1], 21 * k], [hock[0], hock[1], 11 * k], [x - 4, y - 9, 10 * k], [toe[0], toe[1], 9.5 * k]], hock, paw: [x, y - 8] }; };
const fore = (sh: P, [x, y, hang = 0]: [number, number, number?], k = 1): { limb: Limb; hock: P; paw: P } => { const wr = at([-5, -26], hang, [x, y - 8]), el = knee(sh, wr, 50, 46, 1), toe = at([13, 1], hang, [x, y - 8]); return { limb: [[sh[0], sh[1], 27 * k], [el[0], el[1], 15 * k], [wr[0], wr[1], 10.5 * k], [x, y - 9, 10 * k], [toe[0], toe[1], 9.5 * k]], hock: wr, paw: [x, y - 8] }; };
/** A line across a leg where the sock begins, in the colour of the coat, so that nobody sees it as a line. */
const sock = (l: { limb: Limb; hock: P; paw: P }, up: number): P[] => { const a = l.limb[2], b = l.limb[1], c = [a[0] + (b[0] - a[0]) * up, a[1] + (b[1] - a[1]) * up], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, w = a[2] + (b[2] - a[2]) * up - 1, n: P = [-dy / d, dx / d]; return way([[c[0] - n[0] * w, c[1] - n[1] * w], [c[0] + (dx / d) * 7, c[1] + (dy / d) * 7], [c[0] + n[0] * w, c[1] + n[1] * w]]); };

/** The same line with its ends set down on the outline that it divides. */
const onto = (l: P[], skin: P[]): P[] => { const a = l[0], z = l[l.length - 1], d: P = [z[0] - a[0], z[1] - a[1]], mid: P = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2], near = (p: P, side: number): P => { let best = p, far = 1e9; for (const q of skin) { if (((q[0] - mid[0]) * d[0] + (q[1] - mid[1]) * d[1]) * side <= 0) continue; const n = Math.hypot(q[0] - p[0], q[1] - p[1]); if (n < far) { far = n; best = q; } } return best; }; return [near(a, -1), ...l.slice(1, -1), near(z, 1)]; };
export interface Parts { tail: Stroke[]; far: Stroke[]; body: Stroke[]; head: Stroke[] }
/** Where to pour which colour, for each part. */
export type Pour = [number, number, string][];
export function drawn(q: Pose, c: Coat = RED): { parts: Parts; pour: Record<keyof Parts, Pour>; tip: P } {
  const [nh, nf, fh, ff] = q.feet, fat = q.fat ?? 1, H = hind(q.hip, nh), F = fore(q.shoulder, nf), H2 = hind([q.hip[0] + 6, q.hip[1] + 4], fh, 0.92), F2 = fore([q.shoulder[0] + 4, q.shoulder[1] + 2], ff, 0.92), mid: P = [(q.hip[0] + q.shoulder[0]) / 2, (q.hip[1] + q.shoulder[1]) / 2 + 4];
  const neck: P = [q.head[0] - 26 * (q.face ?? 1), q.head[1] + 26], torso: Limb = [[q.hip[0], q.hip[1], 40 * fat], [mid[0], mid[1], 38 * fat], [q.shoulder[0], q.shoulder[1], 38 * fat], [neck[0], neck[1], 27]];
  const skin = around([torso, H.limb, F.limb], [q.hip[0] - 40, q.hip[1] - 8]);
  const low2 = q.hip[1] > -70, s1 = low2 ? way([[nh[0] - 14, nh[1] - 24], [nh[0] - 8, nh[1] - 12], [nh[0] - 14, nh[1] + 1]]) : q.hip[1] > -96 ? way([[nh[0] - 36, nh[1] - 30], [nh[0] - 8, nh[1] - 26], [nh[0] + 20, nh[1] - 17]]) : sock(H, 0.25), s2 = sock(F, 0.35), front: P = [q.shoulder[0] + 38, q.shoulder[1] - 4], bibTop: P = [q.head[0] + 1, q.head[1] + 30], bib = way([[bibTop[0] - 14, bibTop[1] - 16], [q.shoulder[0] + 14, q.shoulder[1] - 26], [q.shoulder[0] + 10, q.shoulder[1] + 14], [q.shoulder[0] + 20, q.shoulder[1] + 30]]); void front;
  const thigh = way([[q.hip[0] + 8, q.hip[1] - 26], [q.hip[0] + 36, q.hip[1] + 4], [H.limb[1][0] + 19, H.limb[1][1] + 2]]);
  // The borders of the colours come first, so that the ink lies over their ends.
  const body = [ink(onto(s1, skin), c.sock, 3, 0.8), ink(onto(s2, skin), c.sock, 3, 0.8), ink(onto(bib, skin), c.coat, 3, 0.8), ring(skin, c.line), ink(thigh, c.line, 5, 0.1)];
  const skins = [around([H2.limb], [q.hip[0], q.hip[1] - 34]), around([F2.limb], [q.shoulder[0], q.shoulder[1] - 24])], s3 = sock(H2, 0.25), s4 = sock(F2, 0.35), far = [ink(onto(s3, skins[0]), c.sock, 3, 0.8), ink(onto(s4, skins[1]), c.sock, 3, 0.8), ring(skins[0], c.line, 5.5), ring(skins[1], c.line, 5.5)];
  const mean = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], low = (l: { limb: Limb }) => mean([l.limb[2][0], l.limb[2][1]], [l.limb[3][0], l.limb[3][1]]), high = (l: { limb: Limb }): P => [l.limb[0][0], l.limb[0][1]];
  // The tail: a soft shape round a bent middle, thin at the root, full, and pointed.
  const mids = way(q.tail.map((p) => [...p]), false, 6), n = mids.length, wide = (u: number) => (u < 0.62 ? 9 + 27 * Math.sin((u / 0.62) * Math.PI * 0.5) : 36 * Math.cos(((u - 0.62) / 0.38) * Math.PI * 0.5) ** 0.75), L: P[] = [], R: P[] = [], norm = (i: number): P => { const a = mids[Math.max(0, i - 2)], b = mids[Math.min(n - 1, i + 2)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; };
  for (let i = 0; i < n; i++) { const u = i / (n - 1), w = wide(u), m = norm(i); L.push([mids[i][0] + m[0] * w, mids[i][1] + m[1] * w]); R.push([mids[i][0] - m[0] * w, mids[i][1] - m[1] * w]); }
  const tailRing = [...L, ...R.reverse()], k = Math.round((n - 1) * 0.68), m = norm(k), W = wide(k / (n - 1)) - 1, back = Math.round((n - 1) * 0.58), front2 = Math.round((n - 1) * 0.76), zig = way([[mids[k][0] + m[0] * W, mids[k][1] + m[1] * W], [mids[front2][0] + m[0] * W * 0.45, mids[front2][1] + m[1] * W * 0.45, 1], [mids[back][0] + m[0] * W * 0.1, mids[back][1] + m[1] * W * 0.1, 1], [mids[front2][0] - m[0] * W * 0.35, mids[front2][1] - m[1] * W * 0.35, 1], [mids[k][0] - m[0] * W, mids[k][1] - m[1] * W]], false, 5);
  const tail = [ink(onto(zig, tailRing), c.coat, 3, 0.8), ring([...tailRing, tailRing[0]], c.line)], tipIn = mids[Math.round((n - 1) * 0.88)], tailIn = mids[Math.round((n - 1) * 0.35)];
  // The head, in its own place, then turned.
  const face = q.face ?? 1, T = (p: number[]): number[] => { const v = at([p[0] * face, p[1]], (q.turn ?? 0) * Math.sign(face), q.head); return p[2] ? [...v, 1] : v; }, e = q.ears ?? 0, ear = (p: P, by: P): number[] => { const v = at([p[0] - by[0], p[1] - by[1]], -e, by); return T([v[0], v[1], 1]); }, far2 = way([T([12, -52]), T([22, -78]), ear([44, -116], [30, -56]), T([54, -74]), T([54, -36])], false);
  const skull = way([T([-42, -44, 1]), T([-52, -78]), ear([-44, -124], [-20, -56]), T([-10, -92]), T([12, -58, 1]), T([36, -50]), T([56, -26]), T([78, -4]), T([106, 6]), T([110, 18]), ...(q.mouth === 'open' ? [T([96, 28, 1]), T([84, 50]), T([58, 56]), T([32, 54])] : [T([92, 30]), T([62, 40]), T([32, 48])]), T([8, 58]), T([-22, 70, 1]), T([-28, 54, 1]), T([-58, 52, 1]), T([-54, 32, 1]), T([-74, 14, 1]), T([-64, -10]), T([-56, -30])], true);
  const cheek = way([T([88, 1]), T([64, 7]), T([44, 22]), T([18, 22]), T([-10, 12]), T([-34, 26]), T([-50, 42])]), inner = way([T([-32, -62, 1]), ear([-39, -104], [-20, -56]), T([-10, -68, 1]), T([-20, -57])], true);
  const ears1 = (u: number): P => { const v = ear([-20 - 23 * u, -56 - 64 * u], [-20, -56]); return [v[0], v[1]]; };
  const [lx, ly] = q.look ?? [0, 0], eye = q.eye ?? 'open', E = (p: P[]) => p.map((v) => T(v) as P), eyes: Stroke[] = eye === 'open' || eye === 'wide' || eye === 'sad' ? [spot(E(oval(38 + lx * 0.6, -10 + ly * 0.6, eye === 'wide' ? 11 : 9, eye === 'wide' ? 16 : eye === 'sad' ? 11 : 13)), c.line), spot(E(oval(41 + lx, -15 + ly, 3.4, 4.2)), '#ffffff')] : [];
  const lids: Stroke[] = eye === 'shut' ? [ink(way([T([24, -8]), T([38, -2]), T([52, -8])]), c.line, 5.5)] : eye === 'happy' ? [ink(way([T([24, -4]), T([38, -16]), T([52, -4])]), c.line, 5.5)] : [ink(way(eye === 'sad' ? [T([22, -26]), T([34, -36]), T([46, -42])] : eye === 'wide' ? [T([28, -40]), T([40, -46]), T([54, -42])] : [T([26, -34]), T([38, -39]), T([52, -35])]), c.line, 4.5, 0.2)];
  const mo = q.mouth ?? 'rest', mouth = ink(way(mo === 'smile' ? [T([96, 26]), T([76, 32]), T([54, 28]), T([44, 16])] : mo === 'flat' ? [T([94, 28]), T([76, 32]), T([58, 36])] : mo === 'open' ? [T([92, 28]), T([72, 34]), T([54, 34])] : [T([95, 27]), T([76, 32]), T([56, 30])]), c.line, 4.5, 0.2), gape: Stroke[] = mo === 'open' ? [spot(way([T([92, 30, 1]), T([80, 46]), T([64, 49]), T([52, 34, 1]), T([72, 35])], true), '#8c3040')] : [];
  const head = [ink(onto(cheek, skull), c.coat, 3, 0.8), ink(inner, c.ear, 3, 0.8), ring(far2, c.line, 5.5), ring(skull, c.line), ...lids, mouth, ...gape, ...eyes, spot(E(oval(105, 9, 9.5, 8, 15)), c.line)], I = (x: number, y: number): P => T([x, y]) as P;
  return {
    parts: { tail, far, body, head }, tip: mids[n - 1],
    pour: {
      tail: [[...tailIn, c.coat], [...tipIn, c.tip]], far: [[...high(H2), c.far], [...low(H2), c.sock], [...high(F2), c.far], [...low(F2), c.sock]],
      body: [[...mid, c.coat], [H.limb[1][0] - 6, H.limb[1][1], c.coat], ...(low2 ? [[nh[0], nh[1] - 9, c.sock]] as Pour : [[nh[0], nh[1] - 9, c.sock]] as Pour), [...low(F), c.sock], [q.shoulder[0] + 26, q.shoulder[1] - 2, c.cream]],
      head: [[...I(38, -78), c.far], [...I(0, -20), c.coat], [...ears1(0.88), c.coat], [...I(40, 34), c.cream], [...I(84, 15), c.cream], [...ears1(0.4), c.ear]],
    },
  };
}

/** Poses that come back. */
export const STAND: Pose = { hip: [-62, -112], shoulder: [52, -114], feet: [[-66, 0], [58, 0], [-40, -4], [78, -4]], head: [98, -196], tail: [[-92, -122], [-140, -128], [-184, -168], [-196, -236]] };
export const SIT: Pose = { hip: [-34, -46], shoulder: [22, -128], feet: [[4, 0], [46, 0], [26, -3], [62, -3]], head: [52, -214], tail: [[-66, -30], [-116, -22], [-168, -38], [-196, -84]] };

/** A walk, by how far it is through one round (0 to 1). Every foot is on the ground for six parts of ten, and the paw hangs while it swings. */
export function walk(u: number, base: Pose = STAND, long = 34): Pose {
  const foot = (x: number, off: number, y = 0): [number, number, number] => { const v = (((u + off) % 1) + 1) % 1; if (v < 0.6) return [r1(x + long * (1 - (2 * v) / 0.6)), y, 0]; const w = (v - 0.6) / 0.4; return [r1(x - long * Math.cos(w * Math.PI)), r1(y - 26 * Math.sin(w * Math.PI)), r1(48 * Math.sin(w * Math.PI) * (1 - w * 0.6))]; };
  const bob = Math.sin(u * Math.PI * 4) * 4, sway = Math.sin(u * Math.PI * 2);
  return { ...base, hip: [base.hip[0], base.hip[1] - bob], shoulder: [base.shoulder[0], base.shoulder[1] + bob], head: [base.head[0], base.head[1] + bob * 0.8], turn: (base.turn ?? 0) + sway * 2.5, ears: (base.ears ?? 0) - bob, feet: [foot(-68, 0), foot(62, 0.75), foot(-50, 0.5, -4), foot(78, 0.25, -4)], tail: base.tail.map(([x, y], i) => [x + sway * i * 2, y + Math.sin(u * Math.PI * 4 - i * 0.9) * i * 5] as P) };
}

export const PAPER = '#f8f2e4', GRAPHITE = '#5d5862';
/** Not painted yet: only pencil, and the paper she is drawn on. */
export const PENCIL: Coat = { line: GRAPHITE, coat: PAPER, cream: PAPER, sock: PAPER, ear: PAPER, far: PAPER, tip: PAPER };
export const wet = (c: Coat, tip: string): Coat => ({ ...c, tip });
/** She ducks before a leap, flies, and lands. */
export const DUCK: Pose = { ...STAND, hip: [-60, -88], shoulder: [48, -80], head: [92, -146], turn: 6, ears: 14, tail: [[-92, -98], [-142, -84], [-190, -92], [-226, -128]] };
export const LEAP: Pose = { ...STAND, hip: [-58, -118], shoulder: [54, -142], feet: [[-112, -24, 66], [116, -78, 24], [-92, -32, 66], [134, -88, 24]], head: [110, -218], turn: -8, eye: 'happy', mouth: 'smile', tail: [[-88, -122], [-138, -108], [-190, -100], [-240, -116]] };
