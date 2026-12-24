import { createCanvas, Path2D, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import { vectorize } from '../src/engine/vectorize.ts';

/**
 * Many drawings out of one: a layer cut out of a drawing is bent a little for every new drawing, with nothing bought.
 * It is done in two ways that take the same moves, so that they can be compared: on vectors, where every point of every
 * outline is moved and the shapes are drawn again at any size, and on pixels, which are pulled along and sampled.
 */
/** How far a point of the layer has moved, both in pixels of the layer. */
export type Bend = (x: number, y: number) => [number, number];

interface Shape { from: [number, number]; to: Float64Array; ends: Uint8Array; fill: string }
interface Fade { x1: number; y1: number; x2: number; y2: number; a: string; b: string }
/** A layer as shapes, with points close enough together that a bend shows as a curve and not as a corner. */
export class Shapes {
  shapes: Shape[] = []; fades = new Map<string, Fade>(); k: number; count: number;
  constructor(c: Canvas, detail = 3, step = 14) {
    const { width, height } = c, v = vectorize({ data: c.getContext('2d').getImageData(0, 0, width, height).data as Uint8ClampedArray, width, height }, { detail }), size = /viewBox="0 0 (\d+)/.exec(v.svg)!; this.k = width / Number(size[1]); this.count = v.shapes;
    for (const m of v.svg.matchAll(/<linearGradient id="(\w+)"[^>]*x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"[^>]*><stop stop-color="([^"]+)"\/><stop offset="1" stop-color="([^"]+)"/g)) this.fades.set(m[1], { x1: +m[2] * this.k, y1: +m[3] * this.k, x2: +m[4] * this.k, y2: +m[5] * this.k, a: m[6], b: m[7] });
    for (const m of v.svg.matchAll(/<path d="([^"]+)" fill="([^"]+)"/g)) this.shapes.push(this.read(m[1], m[2], step));
  }
  /** Paths here are one closed run of relative lines and curves. Lines become curves, and long pieces are halved until they are short. */
  private read(d: string, fill: string, step: number): Shape {
    const t = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g)!, to: number[] = [], ends: number[] = [], k = this.k; let i = 0, x = 0, y = 0, way = '', first: [number, number] = [0, 0]; const num = () => Number(t[i++]) * k;
    const add = (p: number[]) => { const long = Math.hypot(p[6] - p[0], p[7] - p[1]); if (long > step) { const mid = (a: number, b: number) => (a + b) / 2, h = [0, 1].map((q) => { const a = mid(p[q], p[2 + q]), b = mid(p[2 + q], p[4 + q]), c = mid(p[4 + q], p[6 + q]), e = mid(a, b), f = mid(b, c); return [a, b, c, e, f, mid(e, f)]; }); add([p[0], p[1], h[0][0], h[1][0], h[0][3], h[1][3], h[0][5], h[1][5]]); add([h[0][5], h[1][5], h[0][4], h[1][4], h[0][2], h[1][2], p[6], p[7]]); } else { to.push(...p.slice(2)); ends.push(1); } };
    while (i < t.length) {
      if (/[a-zA-Z]/.test(t[i])) way = t[i++];
      if (way === 'z') break;
      if (way === 'M') { x = num(); y = num(); first = [x, y]; } else if (way === 'l') { const a = x + num(), b = y + num(); add([x, y, x + (a - x) / 3, y + (b - y) / 3, x + ((a - x) * 2) / 3, y + ((b - y) * 2) / 3, a, b]); x = a; y = b; } else if (way === 'c') { const p = [x, y]; for (let q = 0; q < 6; q++) p.push((q % 2 ? y : x) + num()); add(p); x = p[6]; y = p[7]; } else throw new Error(`A path holds "${way}", which is not read here.`);
    }
    if (Math.hypot(first[0] - x, first[1] - y) > 0.01) add([x, y, x + (first[0] - x) / 3, y + (first[1] - y) / 3, x + ((first[0] - x) * 2) / 3, y + ((first[1] - y) * 2) / 3, ...first]);
    return { from: first, to: Float64Array.from(to), ends: Uint8Array.from(ends), fill };
  }
  /** Draw the bent layer, `scale` times as large: outlines are as sharp there as they were. */
  draw(x: SKRSContext2D, bend: Bend, scale = 1) {
    x.lineWidth = 0.3 * scale; x.lineJoin = 'round';
    const at = (a: number, b: number): [number, number] => { const [dx, dy] = bend(a, b); return [(a + dx) * scale, (b + dy) * scale]; };
    for (const s of this.shapes) {
      const p = new Path2D(); p.moveTo(...at(...s.from)); for (let i = 0; i < s.to.length; i += 6) p.bezierCurveTo(...at(s.to[i], s.to[i + 1]), ...at(s.to[i + 2], s.to[i + 3]), ...at(s.to[i + 4], s.to[i + 5])); p.closePath();
      const f = this.fades.get(/url\(#(\w+)\)/.exec(s.fill)?.[1] ?? ''); let paint: string | ReturnType<SKRSContext2D['createLinearGradient']> = s.fill;
      if (f) { const g = x.createLinearGradient(...at(f.x1, f.y1), ...at(f.x2, f.y2)); g.addColorStop(0, f.a); g.addColorStop(1, f.b); paint = g; }
      x.fillStyle = paint as string; x.strokeStyle = paint as string; x.fill(p); x.stroke(p);
    }
  }
}

/** The same with pixels: for each point of the new drawing, where it came from. */
export class Pulled {
  d: Uint8ClampedArray; w: number; h: number; box: [number, number, number, number];
  constructor(c: Canvas) {
    this.w = c.width; this.h = c.height; this.d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data as Uint8ClampedArray;
    let [a, b, e, f] = [this.w, this.h, 0, 0]; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.d[(y * this.w + x) * 4 + 3]) { a = Math.min(a, x); b = Math.min(b, y); e = Math.max(e, x); f = Math.max(f, y); } this.box = [a, b, e, f];
  }
  draw(x: SKRSContext2D, bend: Bend, scale = 1, reach = 60) {
    const { d, w, h } = this, x0 = Math.max(0, this.box[0] - reach), y0 = Math.max(0, this.box[1] - reach), W = Math.round((Math.min(w, this.box[2] + reach) - x0) * scale), H = Math.round((Math.min(h, this.box[3] + reach) - y0) * scale), c = createCanvas(W, H), to = c.getContext('2d'), out = to.createImageData(W, H), o = out.data;
    // The way back is looked for on a coarse net and read between its knots. Where a bend is steep, as in a blink, it is walked in small steps.
    const net = 3, nx = Math.ceil(W / net) + 2, ny = Math.ceil(H / net) + 2, back = new Float32Array(nx * ny * 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const px = x0 + (i * net) / scale, py = y0 + (j * net) / scale; let sx = px, sy = py; for (let turn = 0; turn < 90; turn++) { const [dx, dy] = bend(sx, sy), a = px - dx - sx, b = py - dy - sy, part = turn < 6 ? 1 : 0.4; if (turn === 6) { sx = px; sy = py; continue; } sx += a * part; sy += b * part; if (Math.abs(a) + Math.abs(b) < 0.04) break; } back[(j * nx + i) * 2] = sx; back[(j * nx + i) * 2 + 1] = sy; }
    for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) {
      const i = Math.floor(q / net), j = Math.floor(y / net), u = q / net - i, v = y / net - j, n = (j * nx + i) * 2, m = n + nx * 2, sx = (back[n] * (1 - u) + back[n + 2] * u) * (1 - v) + (back[m] * (1 - u) + back[m + 2] * u) * v, sy = (back[n + 1] * (1 - u) + back[n + 3] * u) * (1 - v) + (back[m + 1] * (1 - u) + back[m + 3] * u) * v;
      const a = Math.floor(sx), b = Math.floor(sy); if (a < 0 || b < 0 || a > w - 1 || b > h - 1) continue; const fx = sx - a, fy = sy - b, p = (y * W + q) * 4; let r = 0, g = 0, l = 0, al = 0;
      for (const [k, f] of [[(b * w + a) * 4, (1 - fx) * (1 - fy)], [(b * w + Math.min(w - 1, a + 1)) * 4, fx * (1 - fy)], [(Math.min(h - 1, b + 1) * w + a) * 4, (1 - fx) * fy], [(Math.min(h - 1, b + 1) * w + Math.min(w - 1, a + 1)) * 4, fx * fy]]) { const z = f * d[k + 3]; r += d[k] * z; g += d[k + 1] * z; l += d[k + 2] * z; al += z; }
      if (al > 0) { o[p] = r / al; o[p + 1] = g / al; o[p + 2] = l / al; o[p + 3] = al; }
    }
    to.putImageData(out, 0, 0); x.drawImage(c, Math.round(x0 * scale), Math.round(y0 * scale));
  }
}
