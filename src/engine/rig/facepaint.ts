import { clamp } from '../anim.ts';
import type { Pixels } from '../cutout.ts';
import type { Rig } from './bones.ts';
import { eyeball, type Eyeball } from './eyes.ts';
import { distanceTo } from './mask.ts';
import type { Look } from './look.ts';
import type { Part, Skin } from './parts.ts';

/** What the face shows at a moment: the look, and how the mouth speaks. */
export interface Shown extends Omit<Look, 'turn' | 'nod'> { round: number }
interface Eye { ball: Eyeball; /** The iris without lids over it. */ iris: Float32Array; side: number; /** Upper and lower lid for each column of the box, or -1. */ top: Float32Array; low: Float32Array; lid: number[]; under: number[]; line: number[]; /** How far a shut lid covers a place outside of the opening. */ cover: Float32Array; /** Grain of the fur or skin over the eye, for the lid. */ grain: Float32Array }
interface Ready { eyes: (Eye | null)[]; box: [number, number, number, number]; kept: Map<string, Skin[]> }

const lum = (c: ArrayLike<number>) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
/** Takes the eyes of a drawing apart once, so that they can look about. */
function ready(body: Part, rig: Rig): Ready {
  const s = body.skin[0], p: Pixels = { data: s.data as Uint8ClampedArray, width: s.w, height: s.h }, get = (x: number, y: number) => { const i = (Math.max(0, Math.min(s.h - 1, Math.round(y))) * s.w + Math.max(0, Math.min(s.w - 1, Math.round(x)))) * 4; return [s.data[i], s.data[i + 1], s.data[i + 2]]; };
  const eyes = rig.eyes.map((e): Eye | null => {
    const at: [number, number] = [e.at[0] - s.x, e.at[1] - s.y], ball = eyeball(p, at, e.size); if (!ball || Math.hypot(ball.at[0] - at[0], ball.at[1] - at[1]) > e.size * 0.9) return null;
    const { iris, open, x: bx, y: by, w, h } = ball, R = iris.r * 1.12, side = Math.ceil(R) * 2 + 3, c = side / 2, patch = new Float32Array(side * side * 4), shows = (x: number, y: number) => { const u = Math.round(x) - bx, v = Math.round(y) - by; return u >= 0 && v >= 0 && u < w && v < h ? open[v * w + u] : 0; };
    // Where a lid hides the iris, its other half stands in.
    const mean = [0, 0, 0]; let n = 0; for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy); if (d > R + 1) continue; let sx = iris.at[0] + dx, sy = iris.at[1] + dy; if (shows(sx, sy) < 0.85) { for (const [a, b] of [[dx, -dy], [-dx, dy], [-dx, -dy]]) if (shows(iris.at[0] + a, iris.at[1] + b) > 0.85) { sx = iris.at[0] + a; sy = iris.at[1] + b; break; } } const q = get(sx, sy), i = (y * side + x) * 4; patch[i] = q[0]; patch[i + 1] = q[1]; patch[i + 2] = q[2]; patch[i + 3] = clamp(R - 0.2 - d, 0, 1); if (d < R * 0.8) { for (let z = 0; z < 3; z++) mean[z] += q[z]; n++; } }
    const top = new Float32Array(w).fill(-1), low = new Float32Array(w).fill(-1); for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (open[y * w + x] > 0.5) { if (top[x] < 0) top[x] = y; low[x] = y; }
    for (const line of [top, low]) { const was = line.slice(), r = Math.max(1, Math.round(ball.half[0] * 0.14)); for (let x = 0; x < w; x++) { if (was[x] < 0) continue; let sum = 0, m = 0; for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) if (was[u] >= 0) { sum += was[u]; m++; } line[x] = sum / m; } }
    // The lid has the colour of what is round the eye, beyond the line that is drawn along its rim.
    const [ax, ay] = ball.at, [hx, hy] = ball.half, take = (up: number) => { const list: number[][] = []; for (let u = -0.6; u <= 0.6; u += 0.15) for (const f of [0.28, 0.4, 0.52]) list.push(get(ax + u * hx, ay + up * (hy + f * Math.max(hx, hy)))); list.sort((a, b) => lum(a) - lum(b)); const m = list.slice(list.length >> 1, (list.length >> 1) + 6); return [0, 1, 2].map((z) => m.reduce((a, q) => a + q[z], 0) / m.length); };
    const from = ay - hy - 0.55 * Math.max(hx, hy), band = Math.max(3, Math.round(Math.max(hx, hy) * 0.3)), grain = new Float32Array(w * band); { const g = Array.from({ length: w * band }, (_, i) => lum(get(bx + (i % w), from + ((i / w) | 0)))); for (let i = 0; i < g.length; i++) { const x = i % w, y = (i / w) | 0; let m = 0, k = 0; for (let v = Math.max(0, y - 2); v <= Math.min(band - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) { m += g[v * w + u]; k++; } grain[i] = band < 6 ? 0 : Math.abs(g[i] - m / k) > 16 ? 0 : (g[i] - m / k) * 0.6; } }
    const shape = new Uint8Array(w * h), lash = Math.max(1.5, Math.max(hx, hy) * 0.2); for (let i = 0; i < shape.length; i++) shape[i] = open[i] > 0.5 ? 1 : 0; const cover = distanceTo(shape, w, h).map((d) => 1 - clamp((d - lash * 0.7) / (lash * 0.7), 0, 1));
    const lid = take(-1), under = take(1), dark = lum(lid) < 95; return { ball, iris: patch, side, top, low, lid, under, line: dark ? lid.map((v) => v * 0.55 + 104) : lid.map((v, z) => v * 0.22 + [18, 10, 10][z]), cover, grain };
  });
  const f = rig.face, all: number[][] = rig.eyes.map((e) => [e.at[0] - e.size * 3.6, e.at[1] - e.size * 4.2, e.at[0] + e.size * 3.6, e.at[1] + e.size * 2.6]); if (rig.mouth) all.push([rig.mouth.at[0] - rig.mouth.size * 1.2, rig.mouth.at[1] - rig.mouth.size * 0.9, rig.mouth.at[0] + rig.mouth.size * 1.2, rig.mouth.at[1] + rig.mouth.size * 1.3]); if (f) all.push([f.at[0], f.at[1], f.at[0], f.at[1]]);
  const edge = (q: number, most: number) => Math.max(0, Math.min(most, Math.round(q))), low = (i: number) => Math.min(...all.map((a) => a[i])), high = (i: number) => Math.max(...all.map((a) => a[i])); return { eyes, box: [edge(low(0) - s.x, s.w), edge(low(1) - s.y, s.h), edge(high(2) - s.x, s.w), edge(high(3) - s.y, s.h)], kept: new Map() };
}

const store = new WeakMap<Part, Map<string, Ready>>(), step = (v: number, n: number) => Math.round(v * n) / n;
/** The picture of the body with the face as it looks now. What does not change is not painted again. */
export function paintFace(body: Part, rig: Rig, l: Shown): Skin[] {
  const f = { x: step(l.x, 8), y: step(l.y, 8), lids: step(l.lids, 6), brows: step(l.brows, 6), frown: step(l.frown, 6), smile: step(l.smile, 6), open: rig.mouth ? step(clamp(l.open, 0, 1), 6) : 0, joy: step(l.joy, 4), round: step(l.round, 2) }; if (!rig.eyes.length) f.x = f.y = f.brows = f.frown = f.joy = 0, f.lids = 1; if (!f.open) f.round = 0; if (!rig.mouth) f.smile = 0; if (f.lids > 0.6) f.joy = 0;
  if (!f.x && !f.y && f.lids === 1 && !f.brows && !f.frown && !f.smile && !f.open) return body.skin; let of = store.get(body); if (!of) store.set(body, (of = new Map())); const marks = JSON.stringify([rig.eyes, rig.mouth, rig.face]); let r = of.get(marks); if (!r) { of.clear(); of.set(marks, (r = ready(body, rig))); }
  const key = Object.values(f).join(' '), had = r.kept.get(key); if (had) return had; const s = body.skin[0], [x0, y0, x1, y1] = r.box, w = x1 - x0, h = y1 - y0; if (w < 2 || h < 2) return body.skin;
  const work = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) work[y * w * 4 + x] = s.data[((y + y0) * s.w + x0) * 4 + x]; rig.eyes.forEach((e, i) => { const eye = r.eyes[i]; if (eye) look(work, w, h, x0, y0, eye, f); else if (f.lids < 1) press(work, w, h, e.at[0] - s.x - x0, e.at[1] - s.y - y0, e.size, 1 - f.lids); });
  if (f.open && rig.mouth) speak(work, w, h, rig.mouth.at[0] - s.x - x0, rig.mouth.at[1] - s.y - y0, rig.mouth.size, f.open, f.round, f.smile); const made = pull(work, w, h, rig, s.x + x0, s.y + y0, f);
  const first: Skin = { ...s, data: new Uint8ClampedArray(s.data) }; for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) first.data[((y + y0) * s.w + x0) * 4 + x] = made[y * w * 4 + x]; const skins = [first];
  // The smaller copies follow, only where something changed.
  for (let n = 1; n < body.skin.length; n++) { const up = skins[n - 1], b = body.skin[n], data = new Uint8ClampedArray(b.data), k = 2 ** n, X0 = Math.max(0, Math.floor(x0 / k) - 1), Y0 = Math.max(0, Math.floor(y0 / k) - 1), X1 = Math.min(b.w, Math.ceil(x1 / k) + 1), Y1 = Math.min(b.h, Math.ceil(y1 / k) + 1), at = (x: number, y: number, c: number) => (x < up.w && y < up.h ? up.data[(y * up.w + x) * 4 + c] : 0); for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) for (let c = 0; c < 4; c++) data[(y * b.w + x) * 4 + c] = (at(2 * x, 2 * y, c) + at(2 * x + 1, 2 * y, c) + at(2 * x, 2 * y + 1, c) + at(2 * x + 1, 2 * y + 1, c)) / 4; skins.push({ ...b, data }); }
  if (r.kept.size > 24) r.kept.delete(r.kept.keys().next().value!); r.kept.set(key, skins); return skins;
}

/** One eye: the iris goes where it looks, and the lids come over it. */
function look(d: Float32Array, W: number, H: number, x0: number, y0: number, e: Eye, f: { x: number; y: number; lids: number; joy: number }) {
  const { ball } = e, { w, h, open, iris } = ball, [hx, hy] = ball.half, moves = f.x || f.y, c = e.side / 2, shut = clamp(1 - f.lids, 0, 1), meet = 0.93 - 0.45 * f.joy, thick = Math.max(1, hx * 0.12);
  // From where it is drawn, the iris goes nearly to the corner of the eye.
  const goes = (v: number, now: number, middle: number, half: number) => { const far = Math.max(half * 0.2, half - iris.r * 0.62), to = middle + v * far; return v > 0 ? Math.max(0, to - now) * Math.min(1, v * 1.6) : Math.min(0, to - now) * Math.min(1, -v * 1.6); }, ix = iris.at[0] + goes(f.x, iris.at[0], ball.at[0], hx), iy = iris.at[1] + goes(f.y, iris.at[1], ball.at[1], hy * 0.8);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = open[y * w + x], u = x + ball.x - x0, v = y + ball.y - y0; if (u < 0 || v < 0 || u >= W || v >= H) continue; const o = (v * W + u) * 4;
    if (a > 0 && moves) {
      const px = x + ball.x, py = y + ball.y, shade = 1 - 0.16 * clamp((e.top[x] >= 0 ? 1 - (y - e.top[x]) / (hy * 0.7) : 0), 0, 1), away = clamp((Math.hypot(px - iris.at[0], py - iris.at[1]) / iris.r - 1.12) / 0.16, 0, 1), dx = px - ix + c - 0.5, dy = py - iy + c - 0.5, sx = Math.floor(dx), sy = Math.floor(dy), g = dx - sx, q = dy - sy; let k = 0; const col = [0, 0, 0];
      for (const [i, j, z] of [[sx, sy, (1 - g) * (1 - q)], [sx + 1, sy, g * (1 - q)], [sx, sy + 1, (1 - g) * q], [sx + 1, sy + 1, g * q]]) if (i >= 0 && j >= 0 && i < e.side && j < e.side) { const n = (j * e.side + i) * 4, m = e.iris[n + 3] * z; k += m; col[0] += e.iris[n] * m; col[1] += e.iris[n + 1] * m; col[2] += e.iris[n + 2] * m; }
      for (let z = 0; z < 3; z++) { const plate = d[o + z] * away + ball.white[z] * shade * (1 - away), to = plate * (1 - k) + col[z]; d[o + z] = d[o + z] * (1 - a) + to * a; }
    }
    // A shut lid also takes the line round the eye with it.
    if (shut > 0.6 && a < 1) { const k = e.cover[y * w + x] * clamp((shut - 0.6) / 0.3, 0, 1) * (1 - a), down = clamp((y + ball.y - ball.at[1]) / hy, 0, 1) * 0.5; if (k > 0) for (let z = 0; z < 3; z++) d[o + z] = d[o + z] * (1 - k) + (e.lid[z] * (1 - down) + e.under[z] * down) * k; }
    if (shut > 0 && e.top[x] >= 0) {
      // Both lids end in one line. In joy the lower one comes up to meet it in an arch.
      const t = e.top[x] - 1 - Math.max(hx, hy) * 0.17 * clamp(shut * 1.6, 0, 1), b = e.low[x] + 1.5 + Math.max(hx, hy) * 0.07, side = clamp((x + ball.x - ball.at[0]) / hx, -1, 1), full = t + (b - t) * meet - f.joy * (1 - side * side) * hy * 0.35, edge = t + (full - t) * shut, floor = b + (full - b) * shut * (f.joy > 0 ? 1 : 0.35), in1 = clamp(y - t + 0.5, 0, 1) * clamp(edge - y + 0.5, 0, 1), in2 = clamp(b - y + 0.5, 0, 1) * clamp(y - Math.max(floor, edge) + 0.5, 0, 1), on = clamp(thick * (0.55 + 0.45 * (1 - side * side)) - Math.abs(y - edge) + 0.5, 0, 1) * clamp(shut * 4, 0, 1) * clamp(y - t + 1, 0, 1);
      const band = e.grain.length / w, fold = Math.abs((y % (2 * band)) - band) % band, g = e.grain[Math.min(band - 1, Math.floor(fold)) * w + x], down = clamp((y - edge) / Math.max(1, b - edge), 0, 1) * (0.35 + 0.65 * (1 - f.joy)); for (let z = 0; z < 3; z++) d[o + z] = (d[o + z] * (1 - in1) + (e.lid[z] + g) * in1) * (1 - in2) + (e.lid[z] * (1 - down) + e.under[z] * down + g) * in2; for (let z = 0; z < 3; z++) d[o + z] = d[o + z] * (1 - on) + e.line[z] * on;
    }
  }
}
/** An eye that is only a dot or a slit is pressed flat, with the fur or skin above and below it. */
function press(d: Float32Array, W: number, H: number, cx: number, cy: number, size: number, shut: number) {
  const was = d.slice(), rx = size * 1.5, ry = size * 1.45; for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(H - 1, cy + ry); y++) for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(W - 1, cx + rx); x++) { const edge = Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2)) * ry, v = y - cy; if (edge < 1 || Math.abs(v) > edge) continue; const u = Math.abs(v) / edge, flat = 0.06 + 0.94 * (1 - shut), from = u < flat * 0.7 ? u / flat : 0.7 + ((u - flat * 0.7) / (1 - flat * 0.7)) * 0.3, sy = clamp(cy + Math.sign(v) * from * edge, 0, H - 1.001), y0 = sy | 0, g = sy - y0; for (let c = 0; c < 4; c++) d[(y * W + x) * 4 + c] = was[(y0 * W + x) * 4 + c] * (1 - g) + was[((y0 + 1) * W + x) * 4 + c] * g; }
}
/** An open mouth: it hangs from the line that is drawn, with a tongue in it. */
function speak(d: Float32Array, W: number, H: number, cx: number, cy: number, size: number, open: number, round: number, smile: number) {
  const rx = size * (0.5 - 0.2 * round + 0.05 * Math.max(0, smile)), up = size * 0.1 * round * open, deep = size * (0.12 + 0.42 * open + 0.08 * round), line = Math.max(0.8, size * 0.055);
  for (let y = Math.max(0, Math.floor(cy - up - line * 2)); y <= Math.min(H - 1, cy + deep + line * 2); y++) for (let x = Math.max(0, Math.floor(cx - rx - line * 2)); x <= Math.min(W - 1, cx + rx + line * 2); x++) {
    const u = (x - cx) / rx, i = (y * W + x) * 4; if (!d[i + 3]) continue; const arch = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u))), top = cy - up * arch - size * (0.07 + 0.05 * Math.max(0, smile)) * u * u, low = Math.max(top, cy + deep * arch - size * 0.07 * u * u), side = (1 - Math.abs(u)) * rx, gap = Math.min(y - top, low - y, side * 1.2), a = clamp(gap + line * (y - top < low - y ? 0.55 : 1) + 0.5, 0, 1); if (a <= 0) continue;
    const inner = clamp(gap + 0.5, 0, 1), tongue = clamp(0.5 + (y - (cy + deep * (0.62 + 0.3 * u * u))) / Math.max(1, size * 0.03), 0, 1) * inner, c = [40 + 72 * inner + 100 * tongue, 24 + 2 * inner + 66 * tongue, 32 + 2 * inner + 60 * tongue], full = d[i + 3] / 255; for (let q = 0; q < 3; q++) d[i + q] = d[i + q] * (1 - a) + c[q] * a * full;
  }
}
/** Brows, cheeks and corners of the mouth are pulled, each with the skin round it. */
function pull(d: Float32Array, W: number, H: number, rig: Rig, x0: number, y0: number, f: { lids: number; brows: number; frown: number; smile: number; open: number }): Float32Array {
  const list: { x: number; y: number; sx: number; sy: number; dx: number; dy: number; grow: number }[] = [], mx = rig.eyes.length > 1 ? (rig.eyes[0].at[0] + rig.eyes[1].at[0]) / 2 : rig.face?.nose[0] ?? 0;
  for (const e of rig.eyes) {
    const s = e.size, x = e.at[0] - x0, y = e.at[1] - y0, inner = rig.eyes.length > 1 ? Math.sign(mx - e.at[0]) || 1 : 1; if (f.brows) list.push({ x, y: y - s * 1.9, sx: s * 1.5, sy: s * 0.75, dx: 0, dy: -f.brows * s * 0.6, grow: 0 }); if (f.lids > 1) list.push({ x, y, sx: s * 1.05, sy: s * 1.05, dx: 0, dy: 0, grow: (f.lids - 1) * 0.42 });
    if (f.frown) list.push({ x: x + inner * s * 0.95, y: y - s * 1.55, sx: s * 0.8, sy: s * 0.75, dx: inner * Math.max(0, f.frown) * s * 0.16, dy: f.frown * s * 0.62, grow: 0 }, { x: x - inner * s * 1.0, y: y - s * 1.5, sx: s * 0.8, sy: s * 0.75, dx: 0, dy: -f.frown * s * 0.3, grow: 0 });
  }
  if (rig.mouth) { const m = rig.mouth, s = m.size, x = m.at[0] - x0, y = m.at[1] - y0; if (f.smile) for (const side of [-1, 1]) list.push({ x: x + side * s * 0.52, y, sx: s * 0.27, sy: s * 0.3, dx: side * f.smile * s * 0.05, dy: -f.smile * s * 0.2, grow: 0 }); if (f.open) list.push({ x, y: y + s * 0.75, sx: s * 0.6, sy: s * 0.4, dx: 0, dy: f.open * s * 0.16, grow: 0 }); }
  if (!list.length) return d; const out = new Float32Array(d.length), gx = list.map((g) => Float32Array.from({ length: W }, (_, x) => Math.exp(-(((x - g.x) / g.sx) ** 2) * 0.7))), gy = list.map((g) => Float32Array.from({ length: H }, (_, y) => Math.exp(-(((y - g.y) / g.sy) ** 2) * 0.7)));
  // The pull dies away before the edge of the part that is painted, so that nothing tears there.
  const fade = (v: number, n: number) => clamp(Math.min(v, n - 1 - v) / Math.max(2, n * 0.04), 0, 1);
  for (let y = 0; y < H; y++) { const on = list.map((_, i) => i).filter((i) => gy[i][y] > 0.004), fy = fade(y, H); for (let x = 0; x < W; x++) { let dx = 0, dy = 0; for (const i of on) { const g = gx[i][x] * gy[i][y]; if (g < 0.004) continue; const l = list[i]; dx += l.dx * g; dy += l.dy * g; if (l.grow) { const k = (l.grow * g) / (1 + l.grow * g); dx += (x - l.x) * k; dy += (y - l.y) * k; } } const o = (y * W + x) * 4; if (!dx && !dy) { for (let c = 0; c < 4; c++) out[o + c] = d[o + c]; continue; } const k = fy * fade(x, W), u = clamp(x - dx * k, 0, W - 1.001), v = clamp(y - dy * k, 0, H - 1.001), a = u | 0, b = v | 0, p = u - a, q = v - b, i = (b * W + a) * 4, j = i + W * 4; for (let c = 0; c < 4; c++) out[o + c] = (d[i + c] * (1 - p) + d[i + 4 + c] * p) * (1 - q) + (d[j + c] * (1 - p) + d[j + 4 + c] * p) * q; } }
  return out;
}
