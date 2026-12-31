import { cos, hyp, sin } from './sure.ts';
/** The forms that things in a physics layer have. Every form is taken apart into convex pieces with rounded corners: a ball is one point with a wide edge, a rod two points. Metres, with y down as in the picture. */
export type V = [number, number];
/** A convex piece: points in the order in which they turn from x towards y, the normals of its sides, and how far its rounded edge reaches beyond them. */
export interface Piece { n: number; px: Float64Array; py: Float64Array; nx: Float64Array; ny: Float64Array; r: number; /** The farthest any of it lies from the middle of the thing. */ reach: number }
export type Form =
  | { form: 'ball'; r: number }
  | { form: 'box'; w: number; h: number; round?: number }
  | { form: 'rod'; long: number; r: number }
  /** An outline in the order in which it was drawn. It may be hollow or bent as one likes, but must not cross itself. */
  | { form: 'shape'; points: V[]; round?: number }
  /** A line with some thickness, for floors, bowls and tracks. */
  | { form: 'line'; points: V[]; thick: number; closed?: boolean }
  /** A wheel with teeth, which only turns others in truth where gears are joined: its teeth are for the eye. */
  | { form: 'gear'; r: number; teeth: number };

export const area = (p: V[]): number => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
const cross = (a: V, b: V, c: V) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export function pieceOf(points: V[], r: number): Piece {
  const n = points.length, px = new Float64Array(n), py = new Float64Array(n), nx = new Float64Array(n), ny = new Float64Array(n); let reach = 0;
  for (let i = 0; i < n; i++) { px[i] = points[i][0]; py[i] = points[i][1]; reach = Math.max(reach, hyp(px[i], py[i])); if (n > 1) { const q = points[(i + 1) % n], dx = q[0] - points[i][0], dy = q[1] - points[i][1], l = hyp(dx, dy) || 1; nx[i] = dy / l; ny[i] = -dx / l; } }
  return { n, px, py, nx, ny, r, reach: reach + r };
}
/** Leaves out points that lie on each other or on a straight line. */
export function tidy(p: V[], near = 1e-4): V[] {
  let out = p.filter((q, i) => { const b = p[(i + 1) % p.length]; return hyp(q[0] - b[0], q[1] - b[1]) > near; });
  for (let again = true; again && out.length > 3;) { again = false; for (let i = 0; i < out.length; i++) { const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length]; if (Math.abs(cross(a, b, c)) < near * hyp(c[0] - a[0], c[1] - a[1]) * 0.5) { out = out.filter((_, k) => k !== i); again = true; break; } } }
  return out;
}
const convex = (p: V[]): boolean => p.every((a, i) => cross(a, p[(i + 1) % p.length], p[(i + 2) % p.length]) > -1e-9);
/** Cuts an outline into convex pieces of at most eight corners: first into triangles, and then neighbours are put together while they stay convex. */
export function convexPieces(line: V[], most = 8): V[][] {
  let p = tidy(line); if (p.length < 3) return []; if (area(p) < 0) p = p.slice().reverse(); if (p.length <= most && convex(p)) return [p];
  const left = p.map((_, i) => i), cuts: number[][] = []; let guard = p.length * p.length + 10;
  while (left.length > 3 && guard-- > 0) { let best = -1, score = -Infinity;
    for (let i = 0; i < left.length; i++) { const a = p[left[(i + left.length - 1) % left.length]], b = p[left[i]], c = p[left[(i + 1) % left.length]], area2 = cross(a, b, c); if (area2 <= 1e-12) continue; let free = true; for (const k of left) { const q = p[k]; if (q === a || q === b || q === c) continue; if (cross(a, b, q) >= -1e-12 && cross(b, c, q) >= -1e-12 && cross(c, a, q) >= -1e-12) { free = false; break; } } if (!free) continue;
      // Round triangles before thin ones: a pile of slivers makes a restless body.
      const l = Math.max(hyp(b[0] - a[0], b[1] - a[1]), hyp(c[0] - b[0], c[1] - b[1]), hyp(a[0] - c[0], a[1] - c[1])), s = area2 / (l * l); if (s > score) { score = s; best = i; } }
    if (best < 0) { let thin = 0, small = Infinity; for (let i = 0; i < left.length; i++) { const a = Math.abs(cross(p[left[(i + left.length - 1) % left.length]], p[left[i]], p[left[(i + 1) % left.length]])); if (a < small) { small = a; thin = i; } } left.splice(thin, 1); continue; }
    cuts.push([left[(best + left.length - 1) % left.length], left[best], left[(best + 1) % left.length]]); left.splice(best, 1); }
  if (left.length === 3 && cross(p[left[0]], p[left[1]], p[left[2]]) > 1e-12) cuts.push(left.slice());
  for (let again = true; again;) { again = false; outer: for (let i = 0; i < cuts.length; i++) for (let j = i + 1; j < cuts.length; j++) { const a = cuts[i], b = cuts[j]; if (a.length + b.length - 2 > most) continue; for (let u = 0; u < a.length; u++) { const u2 = (u + 1) % a.length, v = b.indexOf(a[u2]); if (v < 0 || b[(v + 1) % b.length] !== a[u]) continue; const one = [...a.slice(u2), ...a.slice(0, u2)], two = [...b.slice((v + 1) % b.length), ...b.slice(0, (v + 1) % b.length)], both = [...one, ...two.slice(1, -1)]; if (!convex(both.map((k) => p[k]))) continue; cuts[i] = both; cuts.splice(j, 1); again = true; break outer; } } }
  return cuts.map((c) => tidy(c.map((k) => p[k]), 1e-6)).filter((c) => c.length > 2 && area(c) > 1e-9);
}
/** The outline that one sees, as points, with its middle where the form has it. */
export function outlineOf(f: Form, fine = 0.02): V[] {
  const arc = (x: number, y: number, r: number, a: number, b: number): V[] => { const n = Math.max(2, Math.ceil((Math.abs(b - a) * Math.sqrt(r)) / Math.sqrt(fine * 0.5) / 2)); return Array.from({ length: n + 1 }, (_, i): V => { const t = a + ((b - a) * i) / n; return [x + cos(t) * r, y + sin(t) * r]; }); };
  switch (f.form) {
    case 'ball': return arc(0, 0, f.r, 0, Math.PI * 2).slice(0, -1);
    case 'rod': return [...arc(f.long / 2, 0, f.r, -Math.PI / 2, Math.PI / 2), ...arc(-f.long / 2, 0, f.r, Math.PI / 2, Math.PI * 1.5)];
    case 'box': { const w = f.w / 2, h = f.h / 2, r = Math.min(f.round ?? 0, w, h); if (r < 1e-3) return [[-w, -h], [w, -h], [w, h], [-w, h]]; return [...arc(w - r, -h + r, r, -Math.PI / 2, 0), ...arc(w - r, h - r, r, 0, Math.PI / 2), ...arc(-w + r, h - r, r, Math.PI / 2, Math.PI), ...arc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5)]; }
    case 'gear': { const out: V[] = [], n = f.teeth, d = Math.min(0.24 * f.r, (Math.PI * f.r) / n); for (let i = 0; i < n; i++) for (const [k, r] of [[-0.29, f.r - d / 2], [-0.15, f.r + d / 2], [0.15, f.r + d / 2], [0.29, f.r - d / 2]] as const) { const a = ((i + k) / n) * Math.PI * 2; out.push([cos(a) * r, sin(a) * r]); } return out; }
    case 'shape': return f.points;
    case 'line': return f.points;
  }
}
/** The convex pieces of a form, in its own place. */
export function piecesOf(f: Form): Piece[] {
  switch (f.form) {
    case 'ball': return [pieceOf([[0, 0]], f.r)];
    case 'gear': return [pieceOf([[0, 0]], f.r - Math.min(0.12 * f.r, (Math.PI * f.r) / f.teeth / 2))];
    case 'rod': return [pieceOf([[-f.long / 2, 0], [f.long / 2, 0]], f.r)];
    case 'box': { const r = Math.min(f.round ?? 0, f.w * 0.49, f.h * 0.49), w = f.w / 2 - r, h = f.h / 2 - r; return [pieceOf([[-w, -h], [w, -h], [w, h], [-w, h]], r)]; }
    case 'shape': return convexPieces(f.points).map((p) => pieceOf(p, f.round ?? 0));
    case 'line': { const p = f.points, n = f.closed ? p.length : p.length - 1; return Array.from({ length: n }, (_, i) => pieceOf([p[i], p[(i + 1) % p.length]], f.thick / 2)); }
  }
}
/** How large it is, where its middle lies, and how hard it is to turn, for one kilogram to the square metre. */
export function massOf(f: Form): { area: number; x: number; y: number; turn: number } {
  if (f.form === 'ball' || f.form === 'gear') { const a = Math.PI * f.r * f.r; return { area: a, x: 0, y: 0, turn: (a * f.r * f.r) / 2 }; }
  const lines = f.form === 'line' ? piecesOf(f).map((q) => { const long = hyp(q.px[1] - q.px[0], q.py[1] - q.py[0]), a = long * f.thick, x = (q.px[0] + q.px[1]) / 2, y = (q.py[0] + q.py[1]) / 2; return { area: a, x, y, turn: (a * (long * long + f.thick * f.thick)) / 12 + a * (x * x + y * y) }; })
    : [ofOutline(f.form === 'shape' && area(f.points) < 0 ? f.points.slice().reverse() : outlineOf(f, 0.002))];
  const A = lines.reduce((s, l) => s + l.area, 0) || 1e-9, x = lines.reduce((s, l) => s + l.x * l.area, 0) / A, y = lines.reduce((s, l) => s + l.y * l.area, 0) / A; return { area: A, x, y, turn: Math.max(1e-12, lines.reduce((s, l) => s + l.turn, 0) - A * (x * x + y * y)) };
}
const ofOutline = (p: V[]) => { let A = 0, x = 0, y = 0, t = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = a[0] * b[1] - b[0] * a[1]; A += c / 2; x += ((a[0] + b[0]) * c) / 6; y += ((a[1] + b[1]) * c) / 6; t += (c * (a[0] * a[0] + a[0] * b[0] + b[0] * b[0] + a[1] * a[1] + a[1] * b[1] + b[1] * b[1])) / 12; } A = A || 1e-9; return { area: A, x: x / A, y: y / A, turn: t }; };
