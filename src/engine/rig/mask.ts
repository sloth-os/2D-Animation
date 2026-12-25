import type { Pixels } from '../cutout.ts';
import type { Point } from './bones.ts';

/** A small copy of a drawing to think with: which dots belong to it, and what they look like. */
export interface Small { w: number; h: number; /** Small dots per dot of the drawing. */ k: number; inside: Uint8Array; rgb: Float32Array }
export function shrink(p: Pixels, most = 640): Small {
  const k = Math.min(1, most / Math.max(p.width, p.height)), w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k)), inside = new Uint8Array(w * h), rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x / k), x1 = Math.min(p.width, Math.max(x0 + 1, Math.floor((x + 1) / k))), y0 = Math.floor(y / k), y1 = Math.min(p.height, Math.max(y0 + 1, Math.floor((y + 1) / k))); let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * p.width + u) * 4, q = p.data[i + 3]; r += p.data[i] * q; g += p.data[i + 1] * q; b += p.data[i + 2] * q; a += q; n++; }
    const i = y * w + x; if (a > 110 * n) inside[i] = 1; if (a) { rgb[i * 3] = r / a; rgb[i * 3 + 1] = g / a; rgb[i * 3 + 2] = b / a; }
  }
  return { w, h, k, inside, rgb };
}

/** How far each dot is from the nearest one that `zero` names. Two sweeps, right to a few hundredths. `rim` counts the edge of the picture too. */
function distance(w: number, h: number, zero: (i: number) => boolean, rim: boolean): Float32Array {
  const d = new Float32Array(w * h), D = Math.SQRT2, off = rim ? 0 : 1e9, at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? off : d[y * w + x]); for (let i = 0; i < d.length; i++) d[i] = zero(i) ? 0 : 1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D); }
  return d;
}
/** For each dot of a shape, how far its edge is. */
export const depth = (inside: Uint8Array, w: number, h: number) => distance(w, h, (i) => !inside[i], true);
/** For each dot, how far the shape is. */
export const distanceTo = (inside: Uint8Array, w: number, h: number) => distance(w, h, (i) => !!inside[i], false);
/** Thin things taken off a shape: what a disc of radius `r` cannot reach from inside. */
export function without(inside: Uint8Array, w: number, h: number, r: number): Uint8Array { const deep = depth(inside, w, h), core = new Uint8Array(w * h); for (let i = 0; i < core.length; i++) core[i] = deep[i] >= r ? 1 : 0; const back = distanceTo(core, w, h), out = new Uint8Array(w * h); for (let i = 0; i < out.length; i++) out[i] = inside[i] && back[i] <= r + 0.5 ? 1 : 0; return out; }
/** Gaps in a shape filled: every dot that a disc of radius `r` outside of it cannot reach. */
export function closed(inside: Uint8Array, w: number, h: number, r: number): Uint8Array { const away = distanceTo(inside, w, h), wide = new Uint8Array(w * h); for (let i = 0; i < wide.length; i++) wide[i] = away[i] <= r ? 1 : 0; const out = distance(w, h, (i) => !wide[i], false), made = new Uint8Array(w * h); for (let i = 0; i < made.length; i++) made[i] = inside[i] || out[i] > r ? 1 : 0; return made; }

/** Pieces of a shape that hang together, largest first. */
export function pieces(inside: Uint8Array, w: number, h: number): number[][] {
  const seen = new Uint8Array(w * h), out: number[][] = [];
  for (let i = 0; i < seen.length; i++) { if (!inside[i] || seen[i]) continue; const all = [i]; seen[i] = 1; for (let q = 0; q < all.length; q++) { const p = all[q], x = p % w; for (const j of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (j >= 0 && j < seen.length && inside[j] && !seen[j]) { seen[j] = 1; all.push(j); } } out.push(all); }
  return out.sort((a, b) => b.length - a.length);
}

/** The nearest dot well inside the shape. */
export function inward(at: Point, deep: Float32Array, w: number, h: number, least = 1.5): Point {
  const x = Math.round(at[0]), y = Math.round(at[1]); if (x >= 0 && y >= 0 && x < w && y < h && deep[y * w + x] >= least) return at; let best = 1e9, out = at;
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) if (deep[v * w + u] >= least) { const d = (u - at[0]) ** 2 + (v - at[1]) ** 2; if (d < best) { best = d; out = [u, v]; } } return out;
}

/** Spreads labels from seeds over a shape, always along the cheapest way. `price` is what a step into a dot costs for a label. */
export function spread(seeds: Int8Array, inside: Uint8Array, w: number, h: number, price: (from: number, to: number, label: number) => number): { label: Int8Array; cost: Float32Array } {
  const label = new Int8Array(w * h).fill(-1), cost = new Float32Array(w * h).fill(1e9), STEP = 0.25, wheel: number[][] = Array.from({ length: 1024 }, () => []); let left = 0;
  const put = (i: number, c: number, l: number) => { if (c >= cost[i]) return; cost[i] = c; label[i] = l; wheel[Math.floor(c / STEP) & 1023].push(i); left++; };
  for (let i = 0; i < seeds.length; i++) if (seeds[i] >= 0) put(i, 0, seeds[i]);
  const done = new Uint8Array(w * h);
  for (let t = 0; left > 0; t++) { const list = wheel[t & 1023]; for (let q = 0; q < list.length; q++) { const i = list[q]; left--; if (done[i]) continue; done[i] = 1; const x = i % w, y = (i / w) | 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { if ((!u && !v) || x + u < 0 || x + u >= w || y + v < 0 || y + v >= h) continue; const j = i + v * w + u; if (inside[j] && !done[j]) put(j, cost[i] + Math.min(240, (u && v ? Math.SQRT2 : 1) * price(i, j, label[i])), label[i]); } } list.length = 0; }
  return { label, cost };
}
