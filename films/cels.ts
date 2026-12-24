import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';

/**
 * Drawings bought several to a picture, made ready to play one after another. Each is laid exactly over the others, for a
 * model never puts a place down twice in quite the same spot. What stays the same in most of them is the painted
 * background, and it is taken once for all, so that only the figures move and the mountains do not shiver.
 */
type Grey = { v: Float32Array; w: number; h: number };
const grey = (c: Canvas, w: number, h: number): Grey => {
  const s = createCanvas(w, h), x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, v = new Float32Array(w * h); for (let i = 0; i < v.length; i++) v[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]; return { v, w, h };
};

/** The drawings of a sheet, read left to right, then the row below. A white rim that the model has left round one is cut off. */
export async function cut(sheet: Uint8Array, columns = 2, rows = 2): Promise<Canvas[]> {
  const im = await loadImage(Buffer.from(sheet)), w = Math.round(im.width / columns), h = Math.round(im.height / rows), most = Math.round(w / 45);
  return Array.from({ length: columns * rows }, (_, k) => {
    const c = createCanvas(w, h), x = c.getContext('2d'); x.drawImage(im, (k % columns) * (im.width / columns), Math.floor(k / columns) * (im.height / rows), im.width / columns, im.height / rows, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, white = (i: number) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 210;
    // How many lines from an edge are white for most of their length.
    const rim = (at: (line: number, i: number) => number, length: number) => { let n = 0; for (let line = 0; line < most; line++) { let hits = 0; for (let i = 0; i < length; i++) if (white(at(line, i))) hits++; if (hits > length * 0.8) n = line + 2; } return n; };
    const l = rim((q, i) => i * w + q, h), r = rim((q, i) => i * w + w - 1 - q, h), t = rim((q, i) => q * w + i, w), b = rim((q, i) => (h - 1 - q) * w + i, w); if (!(l + r + t + b)) return c;
    const clean = createCanvas(w, h), y = clean.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, l, t, w - l - r, h - t - b, 0, 0, w, h); return clean;
  });
}

/** How `b` has to be moved, turned and stretched to lie over `a` (Lucas and Kanade), looking away from whatever does not fit: the figures. */
function fit(a: Canvas, b: Canvas): number[] {
  let m = [1, 0, 0, 0, 1, 0]; // Where a point of a lies in b: x' = m0 x + m1 y + m2, y' = m3 x + m4 y + m5, both from 0 to 1.
  for (const w of [134, 268, 536]) {
    const h = Math.round((w * a.height) / a.width), p = grey(a, w, h), q = grey(b, w, h);
    for (let turn = 0; turn < 14; turn++) {
      const A = Array.from({ length: 6 }, () => new Float64Array(7)); let move = 0;
      for (let y = 2; y < h - 2; y += 1) for (let x = 2; x < w - 2; x += 1) {
        const u = x / w, t = y / h, X = (m[0] * u + m[1] * t + m[2]) * w, Y = (m[3] * u + m[4] * t + m[5]) * h, i = Math.floor(X), j = Math.floor(Y); if (i < 1 || j < 1 || i > w - 3 || j > h - 3) continue;
        const fx = X - i, fy = Y - j, at = (n: number) => { const o = j * w + i + n; return (q.v[o] * (1 - fx) + q.v[o + 1] * fx) * (1 - fy) + (q.v[o + w] * (1 - fx) + q.v[o + w + 1] * fx) * fy; };
        const r = p.v[y * w + x] - at(0), k = 1 / (1 + (r / 9) ** 2) ** 2, gx = ((at(1) - at(-1)) / 2) * w, gy = ((at(w) - at(-w)) / 2) * h, g = [gx * u, gx * t, gx, gy * u, gy * t, gy];
        for (let e = 0; e < 6; e++) { for (let f = 0; f < 6; f++) A[e][f] += k * g[e] * g[f]; A[e][6] += k * g[e] * r; }
      }
      for (let e = 0; e < 6; e++) { A[e][e] *= 1.0001; for (let f = 0; f < 6; f++) if (f !== e) { const z = A[f][e] / A[e][e]; for (let c = e; c < 7; c++) A[f][c] -= z * A[e][c]; } }
      m = m.map((v, e) => { const s = A[e][6] / A[e][e]; move = Math.max(move, Math.abs(s)); return v + s; }); if (move < 2e-5) break;
    }
  }
  return m;
}
function laid(b: Canvas, m: number[], w: number, h: number) {
  const c = createCanvas(w, h), x = c.getContext('2d'), det = m[0] * m[4] - m[1] * m[3]; x.imageSmoothingQuality = 'high';
  // Edges that the move leaves open are filled from the drawing itself, unmoved.
  x.drawImage(b, 0, 0, w, h); const i = [m[4] / det, -m[1] / det, -m[3] / det, m[0] / det], e = -(i[0] * m[2] + i[1] * m[5]), f = -(i[2] * m[2] + i[3] * m[5]);
  x.setTransform(i[0], (i[2] * h) / w, (i[1] * w) / h, i[3], e * w, f * h); x.drawImage(b, 0, 0, w, h); return c;
}

/** Lay all drawings over each other, find the background they share, and give each back with that background behind its figures. */
export function settle(cels: Canvas[], width = 1920, height = 1080, o: { steady?: boolean } = {}) {
  const moves = cels.map((c, i) => (i ? fit(cels[0], c) : [1, 0, 0, 0, 1, 0])), flat = cels.map((c, i) => laid(c, moves[i], width, height)), data = flat.map((c) => c.getContext('2d').getImageData(0, 0, width, height).data);
  const plate = createCanvas(width, height), px = plate.getContext('2d'), P = px.createImageData(width, height), n = cels.length, row = new Uint8Array(n);
  for (let i = 0; i < P.data.length; i++) { if (i % 4 === 3) { P.data[i] = 255; continue; } for (let k = 0; k < n; k++) row[k] = data[k][i]; row.sort(); P.data[i] = (row[(n - 1) >> 1] + row[n >> 1]) / 2; }
  px.putImageData(P, 0, 0);
  const drift = moves.map((m) => Math.round(Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, t]) => Math.hypot((m[0] * u + m[1] * t + m[2] - u) * width, (m[3] * u + m[4] * t + m[5] - t) * height))) * 10) / 10);
  if (o.steady === false) return { cels: flat, plate, drift };
  const small = [Math.round(width / 6), Math.round(height / 6)] as const, back = grey6(plate, ...small), all = flat.map((c) => grey6(c, ...small));
  // Where most drawings do not agree, the shared background holds bits of figures, and each drawing keeps its own.
  const sure = back.map((v, i) => { let same = 0; for (const c of all) if (Math.abs(c[i] - v) < 14) same++; return same / n; });
  return { plate, drift, cels: flat.map((c, order) => {
    // The figures are where a drawing differs from the background for more than a speck. Their outline is widened, so no ink is cut.
    const now = all[order], [w, h] = small, raw = new Float32Array(w * h); for (let i = 0; i < raw.length; i++) raw[i] = Math.min(1, Math.max(0, (Math.max(Math.abs(now[i * 3] - back[i * 3]), Math.abs(now[i * 3 + 1] - back[i * 3 + 1]), Math.abs(now[i * 3 + 2] - back[i * 3 + 2])) - 14) / 14));
    for (let i = 0; i < raw.length; i++) if (Math.min(sure[i * 3], sure[i * 3 + 1], sure[i * 3 + 2]) < 0.6) raw[i] = 1;
    const kept = blobs(raw, w, 60), wide = spread(kept, w, h, 3), mask = createCanvas(w, h), mx = mask.getContext('2d'), M = mx.createImageData(w, h); for (let i = 0; i < wide.length; i++) M.data[i * 4 + 3] = wide[i] * 255; mx.putImageData(M, 0, 0);
    const figures = createCanvas(width, height), f = figures.getContext('2d'); f.drawImage(c, 0, 0); f.globalCompositeOperation = 'destination-in'; f.imageSmoothingQuality = 'high'; f.drawImage(mask, 0, 0, width, height);
    const done = createCanvas(width, height), d = done.getContext('2d'); d.drawImage(plate, 0, 0); d.drawImage(figures, 0, 0); return done;
  }) };
}
const grey6 = (c: Canvas, w: number, h: number) => { const s = createCanvas(w, h), x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, v = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) v[i * 3 + k] = d[i * 4 + k]; return v; };
/** Only what hangs together over `least` points stays. */
function blobs(v: Float32Array, w: number, least: number) {
  const out = new Float32Array(v.length), seen = new Uint8Array(v.length);
  for (let s = 0; s < v.length; s++) { if (seen[s] || v[s] < 0.35) continue; const all = [s]; seen[s] = 1; for (let i = 0; i < all.length; i++) { const p = all[i], x = p % w; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < v.length && !seen[q] && v[q] >= 0.35) { seen[q] = 1; all.push(q); } } if (all.length >= least) for (const p of all) out[p] = 1; }
  return out;
}
/** Wider by r points, holes closed, with a soft rim. */
function spread(v: Float32Array, w: number, h: number, r: number) {
  const at = (f: (m: number, x: number) => number, a: Float32Array, start: number, R: number) => { const b = new Float32Array(a.length), c = new Float32Array(a.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = start; for (let k = -R; k <= R; k++) m = f(m, a[y * w + Math.max(0, Math.min(w - 1, x + k))]); b[y * w + x] = m; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = start; for (let k = -R; k <= R; k++) m = f(m, b[Math.max(0, Math.min(h - 1, y + k)) * w + x]); c[y * w + x] = m; } return c; };
  const shut = filled(at(Math.min, at(Math.max, v, 0, r + 4), 1, 4), w, h), soft = at((m, x) => m + x, shut, 0, 1); return soft.map((x) => x / 9);
}
/** What a figure encloses belongs to it. */
function filled(v: Float32Array, w: number, h: number) {
  const open = new Uint8Array(v.length), all: number[] = []; const go = (p: number) => { if (!open[p] && v[p] < 0.5) { open[p] = 1; all.push(p); } };
  for (let x = 0; x < w; x++) { go(x); go((h - 1) * w + x); } for (let y = 0; y < h; y++) { go(y * w); go(y * w + w - 1); }
  for (let i = 0; i < all.length; i++) { const p = all[i], x = p % w; if (x) go(p - 1); if (x < w - 1) go(p + 1); if (p >= w) go(p - w); if (p < v.length - w) go(p + w); }
  return v.map((_, p) => (open[p] ? 0 : 1));
}
