import { createCanvas, type Canvas } from '@napi-rs/canvas';

/**
 * Light for flat drawings. A cut-out drawing is read as a relief: the whole figure swells towards the viewer, and so does
 * every part that lines close off (an arm, a fold, a cheek). Then it is lit in layers, as painters do it: the colour of the
 * air, a main light with a warm edge where it turns into shadow, light thrown back from the ground, a rim, and the dark
 * where parts meet. The lights may move and flicker from frame to frame; the drawing stays as it is.
 */
export type Colour = [number, number, number];
export interface Lamp { x: number; y: number; z: number; color: Colour; power: number; reach?: number }
export interface Mood {
  /** The air: what shadows look like. */ air: Colour;
  /** Lights with a place, in pixels of the picture. `z` is how far they stand in front of the drawing, below 0 behind it. */ lamps: Lamp[];
  /** Light from afar, like the moon: where it comes from. */ sky?: { from: [number, number, number]; color: Colour; power: number };
  /** Thrown back by snow or a floor. */ bounce?: Colour;
  /** A bright edge on the side of `from`. */ rim?: { from: [number, number]; color: Colour; power: number; width?: number };
  /** How dark the dents are, 0 to 1. */ dents?: number; /** How much of the brush shows, 0 to 1. */ brush?: number;
  /** Red wool keeps this much of its own colour in the dark. */ red?: number;
}
export interface Relief { w: number; h: number; color: Uint8ClampedArray; nx: Float32Array; ny: Float32Array; nz: Float32Array; dent: Float32Array; edge: Float32Array; brush: Float32Array }

/** Three box blurs, which is as good as a round one. */
function soft(v: Float32Array, w: number, h: number, r: number) {
  r = Math.max(1, Math.round(r)); let a = v, b = new Float32Array(v.length); const n = 2 * r + 1;
  for (let turn = 0; turn < 3; turn++) {
    const c = new Float32Array(v.length);
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { b[o + x] = s / n; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { c[y * w + x] = s / n; s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
    a = c; b = new Float32Array(v.length);
  }
  return a;
}
/** How far each point is from the nearest one where `wall` is set (two passes, close enough to round). */
function away(wall: (i: number) => boolean, w: number, h: number) {
  const d = new Float32Array(w * h), q = Math.SQRT2; for (let i = 0; i < d.length; i++) d[i] = wall(i) ? 0 : 1e6;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let m = d[i]; if (!m) continue; if (x) m = Math.min(m, d[i - 1] + 1); if (y) { m = Math.min(m, d[i - w] + 1); if (x) m = Math.min(m, d[i - w - 1] + q); if (x < w - 1) m = Math.min(m, d[i - w + 1] + q); } d[i] = m; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let m = d[i]; if (!m) continue; if (x < w - 1) m = Math.min(m, d[i + 1] + 1); if (y < h - 1) { m = Math.min(m, d[i + w] + 1); if (x < w - 1) m = Math.min(m, d[i + w + 1] + q); if (x) m = Math.min(m, d[i + w - 1] + q); } d[i] = m; }
  return d;
}

/** Read the shape of a drawing on clear film. `size` is about how tall the figure is, in pixels. */
export function relief(c: Canvas, size = c.height): Relief {
  const w = c.width, h = c.height, n = w * h, color = c.getContext('2d').getImageData(0, 0, w, h).data as Uint8ClampedArray, inside = new Float32Array(n), grey = new Float32Array(n);
  for (let i = 0; i < n; i++) { inside[i] = color[i * 4 + 3] / 255; grey[i] = (0.3 * color[i * 4] + 0.59 * color[i * 4 + 1] + 0.11 * color[i * 4 + 2]) * inside[i]; }
  // A line is a thin run of dots that are darker than what lies around them. A dark patch is not a line.
  const fine = soft(grey, w, h, size / 500), near = soft(grey, w, h, size / 130), wide = soft(inside, w, h, size / 130), line = new Float32Array(n);
  for (let i = 0; i < n; i++) line[i] = Math.max(0, near[i] / Math.max(0.05, wide[i]) - fine[i]) / 255 * (inside[i] > 0.9 ? 1 : 0);
  // Stitches, whiskers and wrinkles are short. Only a line that runs on parts one shape from another.
  const wall = new Uint8Array(n), seen = new Uint8Array(n), least = size * 0.11;
  for (let i = 0; i < n; i++) {
    if (seen[i] || line[i] <= 0.09) continue; const run = [i]; seen[i] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let k = 0; k < run.length; k++) { const p = run[k], x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const q of [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1]) if (q >= 0 && q < n && !seen[q] && line[q] > 0.09) { seen[q] = 1; run.push(q); } }
    if (Math.hypot(x1 - x0, y1 - y0) > least) for (const p of run) wall[p] = 1;
  }
  const out = away((i) => inside[i] < 0.5, w, h), part = away((i) => inside[i] < 0.5 || !!wall[i], w, h), dome = (d: number, r: number) => { const t = Math.min(1, d / r); return Math.sqrt(t * (2 - t)) * r; };
  const body = size * 0.16, limb = size * 0.05; let height = new Float32Array(n); for (let i = 0; i < n; i++) height[i] = dome(out[i], body) * 0.75 + dome(part[i], limb) * 0.5;
  const big = soft(height, w, h, size / 70), small = soft(height, w, h, size / 200), under = soft(height, w, h, size / 30);
  const r: Relief = { w, h, color, nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n), dent: new Float32Array(n), edge: out, brush: strokes(w, h, size) };
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!inside[i]) continue;
    const gx = (big[i + 1] - big[i - 1]) * 0.4 + (small[i + 1] - small[i - 1]) * 0.12, gy = (big[i + w] - big[i - w]) * 0.4 + (small[i + w] - small[i - w]) * 0.12, l = 1 / Math.hypot(gx, gy, 0.62);
    r.nx[i] = -gx * l; r.ny[i] = -gy * l; r.nz[i] = 0.62 * l; r.dent[i] = Math.min(1, Math.max(0, (under[i] - small[i]) / (size * 0.016)));
  }
  return r;
}
/** Slanted strokes of a dry brush. They belong to the drawing, so they go where it goes. */
function strokes(w: number, h: number, size: number) {
  const v = new Float32Array(w * h), k = 260 / size, rnd = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, t = y - j, a = u * u * (3 - 2 * u), b = t * t * (3 - 2 * t); return (rnd(i, j) * (1 - a) + rnd(i + 1, j) * a) * (1 - b) + (rnd(i, j + 1) * (1 - a) + rnd(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (x * 0.82 + y * 0.57) * k, b = (y * 0.82 - x * 0.57) * k; v[y * w + x] = (noise(a * 0.09, b * 0.75) - 0.5) * 0.9 + (noise(a * 0.3, b * 1.9 + 40) - 0.5) * 0.5; } return v;
}

/** The drawing in this light. `at` is where its top left corner lies in the picture, `scale` how much larger it is shown there. */
export function lit(r: Relief, m: Mood, at: [number, number] = [0, 0], scale = 1): Canvas {
  const { w, h, color } = r, c = createCanvas(w, h), x2 = c.getContext('2d'), I = x2.createImageData(w, h), o = I.data, brush = m.brush ?? 0.5, dents = m.dents ?? 0.6, step = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map((q) => q / l); }, sky = m.sky && unit(m.sky.from), rimFrom = m.rim && unit([...m.rim.from, 0]), rimWide = (m.rim?.width ?? 7) / scale;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, q = i * 4, a = color[q + 3]; if (!a) continue;
    const nx = r.nx[i], ny = r.ny[i], nz = r.nz[i], b = r.brush[i] * brush, dent = 1 - r.dent[i] * dents, sum = [m.air[0] * (0.82 + 0.18 * -ny + b * 0.1) * dent, m.air[1] * (0.82 + 0.18 * -ny + b * 0.1) * dent, m.air[2] * (0.84 + 0.16 * -ny + b * 0.1) * dent];
    const shine = (d: number, tint: Colour, power: number) => { const on = step(-0.12, 0.42, d + b * 0.34) * (0.72 + 0.28 * Math.max(0, d)) * power * (0.55 + 0.45 * dent), turn = step(-0.2, 0.08, d + b * 0.3) * (1 - step(0.08, 0.42, d + b * 0.3)) * power * 0.26; sum[0] += tint[0] * on + turn * tint[0]; sum[1] += tint[1] * on + turn * tint[1] * 0.38; sum[2] += tint[2] * on + turn * tint[2] * 0.16; };
    for (const l of m.lamps) { const dx = l.x - (at[0] + x * scale), dy = l.y - (at[1] + y * scale), far = Math.hypot(dx, dy, l.z), k = l.reach ?? 700; shine((nx * dx + ny * dy + nz * l.z) / far, l.color, l.power / (1 + (far / k) ** 2)); }
    if (sky) shine(nx * sky[0] + ny * sky[1] + nz * sky[2], m.sky!.color, m.sky!.power);
    if (m.bounce) { const d = Math.max(0, ny * 0.8 + 0.1) * dent; for (let k = 0; k < 3; k++) sum[k] += m.bounce[k] * d; }
    // Bright paint gives way softly, so that white fur in full light still shows its shape.
    let edge = 0; if (rimFrom) edge = step(0.25, 0.8, nx * rimFrom[0] + ny * rimFrom[1]) * (1 - step(rimWide * 0.5, rimWide * 1.6, r.edge[i] + b * 3)) * m.rim!.power;
    const red = m.red && color[q] - color[q + 1] > 85 && color[q + 2] >= color[q + 1] - 6 && color[q + 1] < 70 ? m.red : 0;
    for (let k = 0; k < 3; k++) { const v = (color[q + k] / 255) * Math.max(sum[k], red) + (edge ? edge * m.rim!.color[k] * (0.45 + color[q + k] / 460) : 0); o[q + k] = 255 * (v < 0.7 ? v : 0.7 + 0.3 * (1 - Math.exp(-(v - 0.7) / 0.3))); }
    o[q + 3] = a;
  }
  x2.putImageData(I, 0, 0); return c;
}
