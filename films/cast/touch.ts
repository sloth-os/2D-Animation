/**
 * Small touch-ups of the sheets, done here and not bought. The bodies came with a white oval where the arm goes on, and the arms with
 * a white cap at the shoulder. Both get the colour of the cloth round them, and keep their paper grain.
 */
import type { Pixels } from '../../src/engine/cutout.ts';

type RGB = [number, number, number];
const at = (p: Pixels, x: number, y: number): RGB => { const i = (y * p.width + x) * 4; return [p.data[i], p.data[i + 1], p.data[i + 2]]; };
const off = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function mean(p: Pixels, x: number, y: number, r = 7): RGB { const s: RGB = [0, 0, 0]; let n = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const c = at(p, x + u, y + v); for (let q = 0; q < 3; q++) s[q] += c[q]; n++; } return s.map((v) => v / n) as RGB; }

/** Fills the plain patch round a place with the colour at another place. `within` is how unlike the patch a dot may be, `rim` how far the edge is painted over. */
export function recolour(p: Pixels, from: [number, number], to: [number, number], within: number, rim = 0) {
  const [x0, y0] = from.map(Math.round), a = mean(p, x0, y0), b = mean(p, ...(to.map(Math.round) as [number, number])), { width: w, height: h } = p, seen = new Uint8Array(w * h), all = [y0 * w + x0]; seen[all[0]] = 1;
  for (let i = 0; i < all.length; i++) { const q = all[i], x = q % w, y = (q / w) | 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + u, Y = y + v, j = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || seen[j] || off(at(p, X, Y), a) > within) continue; seen[j] = 1; all.push(j); } }
  if (all.length > w * h * 0.03) throw new Error('The patch ran over its edge.'); const edge = new Set<number>(); let front = all; for (let r = 0; r < rim; r++) { const next: number[] = []; for (const q of front) for (const j of [q - 1, q + 1, q - w, q + w]) if (!seen[j]) { seen[j] = 2; edge.add(j); next.push(j); } front = next; }
  for (const q of all) for (let c = 0; c < 3; c++) p.data[q * 4 + c] = b[c] + (p.data[q * 4 + c] - a[c]) * 0.8; for (const q of edge) for (let c = 0; c < 3; c++) p.data[q * 4 + c] = b[c];
  return all.length;
}
