import type { Part, Skin } from './parts.ts';
import type { Turned } from './move.ts';

/** Where the knots of a net have gone. Turns are mixed as half turns, so that an elbow keeps its thickness when it bends. */
export function bend(part: Part, bones: Turned[], m: readonly number[], turned: Float32Array | null = null, /** Nothing goes through the ground: what comes below it, such as the hem of a coat, bunches up on it. The line of the ground, and how high it bunches. */ floor?: [number, number]): Float32Array {
  const n = part.at.length / 2, out = new Float32Array(n * 2), half = bones.map((b) => { const hs = Math.sin(b.turn / 2), hc = Math.cos(b.turn / 2), s = Math.sin(b.turn), c = Math.cos(b.turn), [x, y] = b.from, tx = b.to[0] - (x * c + y * s), ty = b.to[1] - (-x * s + y * c); return { hs, hc, dy: ty * hc + tx * hs, dx: tx * hc - ty * hs, b }; });
  for (let i = 0; i < n; i++) {
    let x = part.at[i * 2] + (turned ? turned[i * 2] : 0), y = part.at[i * 2 + 1] + (turned ? turned[i * 2 + 1] : 0), gx = 0, gy = 0, hs = 0, hc = 0, dx = 0, dy = 0;
    for (let q = i * 4; q < i * 4 + 4; q++) { const w = part.pull[q]; if (!w) continue; const h = half[part.bone[q]]; if (!h) continue; hs += h.hs * w; hc += h.hc * w; dx += h.dx * w; dy += h.dy * w; if (h.b.grow !== 1) { const a = h.b.axis, l = ((x - h.b.from[0]) * a[0] + (y - h.b.from[1]) * a[1]) * (h.b.grow - 1) * w; gx += a[0] * l; gy += a[1] * l; } }
    x += gx; y += gy; const r = Math.hypot(hs, hc) || 1; hs /= r; hc /= r; dx /= r; dy /= r; const s = 2 * hs * hc, c = hc * hc - hs * hs, u = x * c + y * s + dx * hc + dy * hs; let v = -x * s + y * c + dy * hc - dx * hs; if (floor) { const from = Math.max(floor[0] - floor[1], part.at[i * 2 + 1]), room = Math.max(0.5, floor[0] - from); if (v > from) v = from + room * (1 - Math.exp((from - v) / room)); } out[i * 2] = m[0] * u + m[2] * v + m[4]; out[i * 2 + 1] = m[1] * u + m[3] * v + m[5];
  }
  return out;
}

/** A sheet of premultiplied dots, placed at `x`, `y` of the picture it belongs to. */
export interface Sheet { x: number; y: number; w: number; h: number; data: Uint8ClampedArray }
/** Lays a bent part over a sheet. Triangles that share a side never touch the same dot twice, so no seams show. */
export function lay(to: Sheet, part: Pick<Part, 'at' | 'tri'>, at: Float32Array, scale: number, skins: Skin[]) {
  let level = 0; while (level + 1 < skins.length && skins[level + 1].k >= scale * 0.92) level++; const s = skins[level], src = s.data, sw = s.w, d = to.data, W = to.w;
  for (let t = 0; t < part.tri.length; t += 3) {
    const a = part.tri[t], b = part.tri[t + 1], c = part.tri[t + 2], x0 = at[a * 2] - to.x, y0 = at[a * 2 + 1] - to.y, x1 = at[b * 2] - to.x, y1 = at[b * 2 + 1] - to.y, x2 = at[c * 2] - to.x, y2 = at[c * 2 + 1] - to.y, det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(det) < 1e-6) continue;
    const u0 = (part.at[a * 2] - s.x) * s.k, v0 = (part.at[a * 2 + 1] - s.y) * s.k, ua = (part.at[b * 2] - part.at[a * 2]) * s.k, va = (part.at[b * 2 + 1] - part.at[a * 2 + 1]) * s.k, ub = (part.at[c * 2] - part.at[a * 2]) * s.k, vb = (part.at[c * 2 + 1] - part.at[a * 2 + 1]) * s.k;
    const ux = (ua * (y2 - y0) - ub * (y1 - y0)) / det, uy = (ub * (x1 - x0) - ua * (x2 - x0)) / det, vx = (va * (y2 - y0) - vb * (y1 - y0)) / det, vy = (vb * (x1 - x0) - va * (x2 - x0)) / det, top = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), low = Math.min(to.h - 1, Math.ceil(Math.max(y0, y1, y2) - 0.5) - 1);
    for (let y = top; y <= low; y++) {
      const p = y + 0.5; let l = 1e9, r = -1e9; if (y0 <= p !== y1 <= p) { const x = x0 + ((x1 - x0) * (p - y0)) / (y1 - y0); if (x < l) l = x; if (x > r) r = x; } if (y1 <= p !== y2 <= p) { const x = x1 + ((x2 - x1) * (p - y1)) / (y2 - y1); if (x < l) l = x; if (x > r) r = x; } if (y2 <= p !== y0 <= p) { const x = x2 + ((x0 - x2) * (p - y2)) / (y0 - y2); if (x < l) l = x; if (x > r) r = x; }
      const from = Math.max(0, Math.ceil(l - 0.5)), end = Math.min(W - 1, Math.ceil(r - 0.5) - 1); let u = u0 + (from + 0.5 - x0) * ux + (p - y0) * uy - 0.5, v = v0 + (from + 0.5 - x0) * vx + (p - y0) * vy - 0.5, o = (y * W + from) * 4;
      for (let x = from; x <= end; x++, u += ux, v += vx, o += 4) {
        const ui = Math.floor(u), vi = Math.floor(v); if (ui < 0 || vi < 0 || ui >= sw - 1 || vi >= s.h - 1) continue; const i = (vi * sw + ui) * 4, f = u - ui, g = v - vi, w00 = (1 - f) * (1 - g), w10 = f * (1 - g), w01 = (1 - f) * g, w11 = f * g, j = i + sw * 4, al = src[i + 3] * w00 + src[i + 7] * w10 + src[j + 3] * w01 + src[j + 7] * w11; if (al < 0.4) continue; const keep = 1 - al / 255;
        d[o] = src[i] * w00 + src[i + 4] * w10 + src[j] * w01 + src[j + 4] * w11 + d[o] * keep; d[o + 1] = src[i + 1] * w00 + src[i + 5] * w10 + src[j + 1] * w01 + src[j + 5] * w11 + d[o + 1] * keep; d[o + 2] = src[i + 2] * w00 + src[i + 6] * w10 + src[j + 2] * w01 + src[j + 6] * w11 + d[o + 2] * keep; d[o + 3] = al + d[o + 3] * keep;
      }
    }
  }
}
/** Undoes the premultiplying, for `putImageData`. */
export function plainColours(s: Sheet) { const d = s.data; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (a && a < 255) { d[i] = (d[i] * 255) / a; d[i + 1] = (d[i + 1] * 255) / a; d[i + 2] = (d[i + 2] * 255) / a; } } }
