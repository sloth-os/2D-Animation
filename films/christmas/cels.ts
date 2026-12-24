/**
 * The drawings of a shot in the order of time, cut off their wall and laid over each other, ready to be lit.
 *   node films/christmas/cels.ts --shots a,b --out DIR [--sheet DIR]    writes them, and with --sheet an overview of each shot
 */
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cutOut } from '../../src/engine/cutout.ts';
import { SHOTS, sheetName } from './shots.ts';

const here = dirname(fileURLToPath(import.meta.url));
/** One drawing: which main pose it starts from, how far it is on the way to the next, and where a flame burns in it. */
export interface Cel { file: string; pose: number; way: number; lamps: [number, number, number][] }
type Rgba = { d: Uint8ClampedArray; w: number; h: number };

/** Rims of the next drawing, lines between them and crumbs are not part of a figure. */
export function drop({ d, w, h }: Rgba, least = 40) {
  // The outermost dots may belong to the neighbour, so they repeat what lies just inside.
  const E = 5; for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, a = Math.max(E, Math.min(w - 1 - E, x)), b = Math.max(E, Math.min(h - 1 - E, y)); if (a === x && b === y) continue; const q = (b * w + a) * 4; for (let k = 0; k < 4; k++) d[i * 4 + k] = d[q + k]; }
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || d[i * 4 + 3] < 30) continue; const all = [i]; seen[i] = 1; let l = w, r = 0, t = h, b = 0;
    for (let k = 0; k < all.length; k++) { const p = all[k], x = p % w, y = (p / w) | 0; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !seen[q] && d[q * 4 + 3] >= 30) { seen[q] = 1; all.push(q); } }
    const sliver = ((l === 0 || r === w - 1) && r - l < w * 0.03) || ((t === 0 || b === h - 1) && b - t < h * 0.03);
    if (all.length < least || sliver) for (const p of all) d[p * 4 + 3] = 0;
  }
}
/** Pale or dark lines that the model has left between two drawings become wall again. */
function gutters({ d, w, h }: Rgba) {
  const wall = (i: number) => d[i * 4] - d[i * 4 + 1] > 90 && d[i * 4 + 2] - d[i * 4 + 1] > 70, edge = (at: (line: number, i: number) => number, length: number, most: number) => {
    let deep = -1; for (let line = 0; line < most; line++) { let odd = 0; for (let i = 0; i < length; i++) if (!wall(at(line, i))) odd++; if (odd > length * 0.85) deep = line; }
    // A line counts only when the wall begins again behind it.
    if (deep < 0 || deep > most - 3) return; for (let line = 0; line <= deep + 2; line++) for (let i = 0; i < length; i++) { const q = at(line, i) * 4, from = at(deep + 3, i) * 4; for (let k = 0; k < 4; k++) d[q + k] = d[from + k]; }
  }, m = Math.round(w / 40);
  edge((q, i) => i * w + q, h, m); edge((q, i) => i * w + w - 1 - q, h, m); edge((q, i) => q * w + i, w, m); edge((q, i) => (h - 1 - q) * w + i, w, m);
}
/** The colour of the wall, also where snow or a table fills most of the edge. */
function wallOf({ d, w, h }: Rgba): [number, number, number] { const all: number[][] = [[], [], []]; for (let i = 0; i < w * h; i += 7) { const q = i * 4; if (d[q] > 170 && d[q + 1] < 110 && d[q + 2] > 130) for (let k = 0; k < 3; k++) all[k].push(d[q + k]); } return all.map((v) => v.sort((a, b) => a - b)[v.length >> 1] ?? 255) as [number, number, number]; }
/** Flames and lit glass are drawn in pure cyan. They are found by it, and then get their own colour. */
function flames({ d, w, h }: Rgba): [number, number, number][] {
  const hit = new Uint8Array(w * h), out: [number, number, number][] = []; for (let i = 0; i < w * h; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; if (d[i * 4 + 3] > 100 && Math.min(g, b) - r > 70 && Math.min(g, b) > 165 && Math.abs(g - b) < 90) hit[i] = 1; }
  const seen = new Uint8Array(w * h), near = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!hit[i] || seen[i]) continue; const all = [i]; seen[i] = 1; let x = 0, y = 0; for (let k = 0; k < all.length; k++) { const p = all[k]; x += p % w; y += (p / w) | 0; for (const q of [p - 1, p + 1, p - w, p + w]) if (q >= 0 && q < w * h && hit[q] && !seen[q]) { seen[q] = 1; all.push(q); } }
    if (all.length < 12) continue; out.push([x / all.length, y / all.length, Math.sqrt(all.length)]); for (const p of all) near[p] = 1;
  }
  // Only round a flame: a teal hat stays teal.
  for (let turn = 0; turn < 4; turn++) { const was = near.slice(); for (let i = w; i < w * (h - 1); i++) if (was[i - 1] || was[i + 1] || was[i - w] || was[i + w]) near[i] = 1; }
  for (let i = 0; i < w * h; i++) { if (!near[i]) continue; const q = i * 4, r = d[q], g = d[q + 1], b = d[q + 2], k = Math.min(1, Math.max(0, (Math.min(g, b) - r - 24) / 60)); if (k && Math.abs(g - b) < 80 && d[q + 3]) { d[q] = r + (255 - r) * k; d[q + 1] = g + (226 - g) * k; d[q + 2] = b + (150 - b) * k; } }
  return out.sort((a, b) => b[2] - a[2]);
}

const grey = (c: Canvas, w: number, h: number) => { const s = createCanvas(w, h), x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#7c5a8c'; x.fillRect(0, 0, w, h); x.drawImage(c, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, v = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) v[i * 3 + k] = d[i * 4 + k]; return v; };
/** How `b` has to be moved and stretched so that most of it lies over `a`: what moves is looked away from. Returns [size, dx, dy] in parts of the picture. */
export function over(a: Canvas, b: Canvas): [number, number, number] {
  let m: [number, number, number] = [1, 0, 0];
  for (const w of [134, 268]) {
    const h = Math.round((w * a.height) / a.width), p = grey(a, w, h), q = grey(b, w, h);
    for (let turn = 0; turn < 16; turn++) {
      const A = Array.from({ length: 3 }, () => new Float64Array(4)); let step = 0;
      for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
        const u = x / w - 0.5, t = y / h - 0.5, X = (m[0] * u + m[1] + 0.5) * w, Y = (m[0] * t + m[2] + 0.5) * h, i = Math.floor(X), j = Math.floor(Y); if (i < 1 || j < 1 || i > w - 3 || j > h - 3) continue; const fx = X - i, fy = Y - j;
        for (let c = 0; c < 3; c++) {
          const at = (n: number) => { const o = (j * w + i + n) * 3 + c; return (q[o] * (1 - fx) + q[o + 3] * fx) * (1 - fy) + (q[o + w * 3] * (1 - fx) + q[o + w * 3 + 3] * fx) * fy; }, r = p[(y * w + x) * 3 + c] - at(0), gx = ((at(1) - at(-1)) / 2) * w, gy = ((at(w) - at(-w)) / 2) * h; if (Math.abs(gx) + Math.abs(gy) < 60) continue;
          const k = 1 / (1 + (r / 16) ** 2) ** 2, g = [gx * u + gy * t, gx, gy]; for (let e = 0; e < 3; e++) { for (let f = 0; f < 3; f++) A[e][f] += k * g[e] * g[f]; A[e][3] += k * g[e] * r; }
        }
      }
      for (let e = 0; e < 3; e++) { A[e][e] = A[e][e] * 1.001 + 1e-6; for (let f = 0; f < 3; f++) if (f !== e) { const z = A[f][e] / A[e][e]; for (let c = e; c < 4; c++) A[f][c] -= z * A[e][c]; } }
      m = m.map((v, e) => { const s = A[e][3] / A[e][e]; step = Math.max(step, Math.abs(s)); return v + s; }) as typeof m; if (step < 2e-5) break;
    }
  }
  return m;
}
/** Where a point of a lies in b is m, so b is drawn the other way round. */
const moved = (b: Canvas, m: [number, number, number]) => { const c = createCanvas(b.width, b.height), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.translate(b.width / 2, b.height / 2); x.scale(1 / m[0], 1 / m[0]); x.translate(-b.width * (0.5 + m[1]), -b.height * (0.5 + m[2])); x.drawImage(b, 0, 0); return c; };

/** The paint of `b` mixed anew, so that what lies over the same place of `a` has the same colour: a model never mixes a colour twice alike. */
export function paint(a: Canvas, b: Canvas) {
  const w = 268, h = 151, get = (c: Canvas) => { const s = createCanvas(w, h), x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; }, p = get(a), q = get(b), terms = (r: number, g: number, l: number) => [1, r, g, l, r * r, g * g, l * l, r * g, g * l, r * l], n = 10;
  const known = new Float32Array(512), slot = (r: number, g: number, l: number) => [r, g, l].map((v) => Math.min(6.999, Math.max(0, v * 7)));
  let M: number[][] = [0, 1, 2].map((c) => terms(0, 0, 0).map((_, i) => (i === c + 1 ? 1 : 0)));
  const mix = (r: number, g: number, l: number) => { const t = terms(r, g, l); return M.map((m) => m.reduce((s, v, i) => s + v * t[i], 0)); };
  for (let turn = 0; turn < 6; turn++) {
    const A = Array.from({ length: n }, () => new Float64Array(n + 3)), wide = turn < 2 ? 0.2 : 0.09;
    for (let i = 0; i < w * h; i++) { const k = i * 4; if (p[k + 3] < 250 || q[k + 3] < 250) continue; const [r, g, l] = [q[k] / 255, q[k + 1] / 255, q[k + 2] / 255], now = mix(r, g, l), off = Math.hypot(now[0] - p[k] / 255, now[1] - p[k + 1] / 255, now[2] - p[k + 2] / 255), v = 1 / (1 + (off / wide) ** 2) ** 2, t = terms(r, g, l); for (let e = 0; e < n; e++) { for (let f = 0; f < n; f++) A[e][f] += v * t[e] * t[f]; for (let c = 0; c < 3; c++) A[e][n + c] += (v * t[e] * p[k + c]) / 255; } }
      if (turn === 5) for (let i = 0; i < w * h; i++) { const k = i * 4; if (p[k + 3] < 250 || q[k + 3] < 250) continue; const c = [q[k] / 255, q[k + 1] / 255, q[k + 2] / 255], v = mix(c[0], c[1], c[2]); if (Math.hypot(v[0] - p[k] / 255, v[1] - p[k + 1] / 255, v[2] - p[k + 2] / 255) > 0.14) continue; const o = slot(c[0], c[1], c[2]).map(Math.round); known[o[0] * 64 + o[1] * 8 + o[2]]++; }
    // Where there is little to go by, a colour stays what it was.
    for (let e = 0; e < n; e++) { const hold = e > 3 ? 14 : 3; A[e][e] += hold; for (let c = 0; c < 3; c++) if (e === c + 1) A[e][n + c] += hold; }
    for (let e = 0; e < n; e++) for (let f = 0; f < n; f++) if (f !== e) { const z = A[f][e] / A[e][e]; for (let c = e; c < n + 3; c++) A[f][c] -= z * A[e][c]; }
    M = [0, 1, 2].map((c) => A.map((row, e) => row[n + c] / row[e]));
  }
  const x = b.getContext('2d'), I = x.getImageData(0, 0, b.width, b.height), d = I.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) {
    // A colour that only this drawing has, like blue mittens, is left as it is.
    const o = slot(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255), f = o.map(Math.floor); let sure = 0; for (let e = 0; e < 8; e++) { const u = [e & 1, (e >> 1) & 1, e >> 2], k = u.reduce((a, b, c) => a * (b ? o[c] - f[c] : 1 - o[c] + f[c]), 1); sure += k * Math.min(1, known[(f[0] + u[0]) * 64 + (f[1] + u[1]) * 8 + f[2] + u[2]] / 25); }
    const v = mix(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255); for (let c = 0; c < 3; c++) d[i + c] += (v[c] * 255 - d[i + c]) * sure;
  } x.putImageData(I, 0, 0);
}

export async function cels(id: string, dir: string, material = join(here, 'material')): Promise<Cel[]> {
  const shot = SHOTS[id], n = shot.sheets.length, raw: { c: Canvas; pose: number; way: number; lamps: [number, number, number][] }[] = [];
  for (const [i] of shot.sheets.entries()) for (const [ext, way] of [['', 0], ['-q', 0.25], ['-h', 0.5], ['-t', 0.75]] as const) {
    const file = join(material, `${sheetName(id, i + 1, ext)}.webp`); if (!existsSync(file)) continue; const im = await loadImage(file), w = Math.round(im.width / 2), h = Math.round(im.height / 2);
    for (let k = 0; k < 4; k++) {
      const pose = i * 4 + k; if (way && pose === n * 4 - 1 && !shot.loop) continue;
      const c = createCanvas(w, h), x = c.getContext('2d'); x.drawImage(im, -(k % 2) * w, -Math.floor(k / 2) * h); const I = x.getImageData(0, 0, w, h), px = { d: I.data as Uint8ClampedArray, w, h }; gutters(px); cutOut(I as never, wallOf(px)); drop(px); const lamps = flames(px); x.putImageData(I, 0, 0); raw.push({ c, pose, way, lamps });
    }
  }
  raw.sort((a, b) => a.pose + a.way - b.pose - b.way);
  // The main poses stay where they were drawn. A drawing between two of them is laid where both agree on what has not moved.
  const keys = raw.filter((r) => !r.way), log: string[] = [], out: Cel[] = []; mkdirSync(dir, { recursive: true });
  for (const k of keys.slice(1)) paint(keys[0].c, k.c);
  for (const [i, r] of raw.entries()) {
    let c = r.c; if (r.way) {
      const a = over(keys[r.pose].c, r.c), b = over(keys[(r.pose + 1) % keys.length].c, r.c), m = a.map((v, k) => v * (1 - r.way) + b[k] * r.way) as typeof a, far = Math.max(Math.abs(m[0] - 1), Math.abs(m[1]), Math.abs(m[2])); log.push(`${r.pose + r.way}:${((m[0] - 1) * 100).toFixed(1)}%,${(m[1] * 1920).toFixed(0)},${(m[2] * 1080).toFixed(0)}`);
      if (far < 0.08) { c = moved(r.c, m); r.lamps = r.lamps.map(([x, y, s]) => [((x / c.width - 0.5 - m[1]) / m[0] + 0.5) * c.width, ((y / c.height - 0.5 - m[2]) / m[0] + 0.5) * c.height, s]); }
    }
    if (r.way) paint(keys[r.way > 0.5 ? (r.pose + 1) % keys.length : r.pose].c, c);
    const file = join(dir, `${id}-${String(i).padStart(2, '0')}.png`); writeFileSync(file, c.toBuffer('image/png')); out.push({ file, pose: r.pose, way: r.way, lamps: r.lamps.map((l) => l.map((v) => Math.round(v * 10) / 10) as [number, number, number]) });
  }
  writeFileSync(join(dir, `${id}.json`), JSON.stringify(out)); if (log.length) console.log(id, log.join(' ')); return out;
}
export const readCels = (id: string, dir: string): Cel[] => JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), dir = value('out') ?? '/tmp/xcels';
  for (const id of value('shots')?.split(',') ?? Object.keys(SHOTS)) {
    const all = await cels(id, dir); if (!value('sheet') || !all.length) continue;
    const W = 400, H = 225, row = all.some((c) => c.way) ? 4 * (all.some((c) => c.way === 0.25) ? 1 : 1) : 4, s = createCanvas(row * W, Math.ceil(all.length / row) * H), x = s.getContext('2d'); x.fillStyle = '#5b6b86'; x.fillRect(0, 0, s.width, s.height); x.font = '16px sans-serif'; mkdirSync(value('sheet')!, { recursive: true });
    for (const [i, c] of all.entries()) { const px = (i % row) * W, py = Math.floor(i / row) * H; x.drawImage(await loadImage(c.file), px, py, W - 3, H - 3); x.fillStyle = c.way ? '#dfe6f2' : '#ffd866'; x.fillText(String(c.pose + 1 + c.way), px + 6, py + 18); for (const [a, b] of c.lamps) { x.strokeStyle = '#ff3b30'; x.strokeRect(px + (a / 1072) * W - 5, py + (b / 603) * H - 5, 10, 10); } }
    writeFileSync(join(value('sheet')!, `${id}.jpg`), s.toBuffer('image/jpeg', 86));
  }
}
