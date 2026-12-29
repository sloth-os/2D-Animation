import { clamp, random } from './anim.ts';
import type { Cel, Ctx, Grain, Stroke } from './types.ts';

/** The cel on show at a frame of the layer, or null before the first one. Cels are kept sorted. */
export function celAt(cels: Cel[], frame: number): Cel | null {
  let found: Cel | null = null;
  for (const cel of cels) { if (cel.frame <= frame) found = cel; else break; }
  return found;
}
/** The strokes a cel shows: its own, or those of the drawing it shows again. */
export function strokesOf(cels: Cel[], cel: Cel | null | undefined): Stroke[] {
  if (!cel) return [];
  return cel.like ? cels.find((c) => c.id === cel.like && !c.like)?.strokes ?? cel.strokes : cel.strokes;
}
/** The cel whose strokes these are, for changing them. */
export const sourceOf = <C extends Cel>(cels: C[], cel: C): C => (cel.like ? cels.find((c) => c.id === cel.like && !c.like) ?? cel : cel);

const WIDTH = { pencil: 0.45, ink: 1, marker: 1.8, eraser: 1.6, fill: 1 } as const;
/** How wide a stroke is at full pressure. */
export const widthOf = (s: Pick<Stroke, 'tool' | 'size'>) => s.size * WIDTH[s.tool];
export const isLine = (s: Stroke) => s.tool === 'pencil' || s.tool === 'ink' || s.tool === 'marker';

const turnOf = (ax: number, ay: number, bx: number, by: number) => Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
/** Is there a corner here, rather than a place where a curve is tight? */
const isCorner = (turn: number, a: number, b: number) => (turn > 0.95 && Math.min(a, b) > 8) || turn > 1.75;

/**
 * A line through its points as the hand drew it: smooth where it bends and sharp at corners. The points come back closer together
 * where it turns, as x, y, pressure. `at` tells, for each of them, how far along the given points it lies. Without `corners` it is smooth everywhere.
 */
export function spline(p: ArrayLike<number>, closed = false, at?: number[], corners = true): number[] {
  const n = p.length / 3, out: number[] = [];
  if (n < 3) { for (let i = 0; i < p.length; i++) out.push(p[i]); at?.push(...Array.from({ length: n }, (_, i) => i)); return out; }
  const segs = closed ? n : n - 1, id = (i: number) => (closed ? (i + n) % n : i), len: number[] = [], dx: number[] = [], dy: number[] = [];
  for (let i = 0; i < segs; i++) { const a = i * 3, b = id(i + 1) * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], l = Math.hypot(x, y) || 1e-6; len.push(l); dx.push(x / l); dy.push(y / l); }
  // The way the line goes when it leaves a point, and when it comes to it. At a corner these are two ways.
  const outX: number[] = [], outY: number[] = [], inX: number[] = [], inY: number[] = [], done: boolean[] = [], arm: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = closed ? (i - 1 + n) % n : i - 1, b = i;
    if (a < 0 || b >= segs || corners && isCorner(turnOf(dx[a], dy[a], dx[b], dy[b]), len[a], len[b])) { done.push(false); arm.push(Infinity); outX.push(0); outY.push(0); inX.push(0); inY.push(0); continue; }
    // A short piece beside a long one tells only how the line goes there, not how all of the long one bends.
    arm.push(Math.min(len[a], len[b]) * 3); const k = len[a] / (len[a] + len[b]), x = dx[a] * (1 - k) + dx[b] * k, y = dy[a] * (1 - k) + dy[b] * k;
    done.push(true); outX.push(x); outY.push(y); inX.push(x); inY.push(y);
  }
  for (let i = 0; i < segs; i++) {
    const a = i, b = id(i + 1);
    // An end or a corner takes the way that makes the piece beside it an even bend.
    const x0 = done[a] ? outX[a] : done[b] ? 1.5 * dx[i] - 0.5 * inX[b] : dx[i], y0 = done[a] ? outY[a] : done[b] ? 1.5 * dy[i] - 0.5 * inY[b] : dy[i];
    const x1 = done[b] ? inX[b] : done[a] ? 1.5 * dx[i] - 0.5 * outX[a] : dx[i], y1 = done[b] ? inY[b] : done[a] ? 1.5 * dy[i] - 0.5 * outY[a] : dy[i];
    const bend = turnOf(x0, y0, dx[i], dy[i]) + turnOf(dx[i], dy[i], x1, y1), k = clamp(Math.ceil(Math.max(bend / 0.14, Math.sqrt(bend * len[i]) / 1.6)), 1, 24), l = len[i], l0 = Math.min(l, arm[a]), l1 = Math.min(l, arm[b]), A = a * 3, B = b * 3;
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2;
      out.push(h0 * p[A] + h1 * l0 * x0 + h2 * p[B] + h3 * l1 * x1, h0 * p[A + 1] + h1 * l0 * y0 + h2 * p[B + 1] + h3 * l1 * y1, p[A + 2] + (p[B + 2] - p[A + 2]) * (t2 * (3 - 2 * t))); at?.push(i + t);
    }
  }
  if (!closed) { out.push(p[n * 3 - 3], p[n * 3 - 2], p[n * 3 - 1]); at?.push(n - 1); }
  return out;
}

const drawnLines = new WeakMap<number[], { c: number[]; at: number[] }>();
/** The smooth line through the points of a stroke, and where along them each of its places lies. Kept while the stroke does not change. */
export function lineOf(points: number[]): { c: number[]; at: number[] } {
  const known = drawnLines.get(points); if (known) return known; const at: number[] = [], line = { c: spline(points, false, at), at }; if (Object.isFrozen(points)) drawnLines.set(points, line); return line;
}
/** The outline of a stroke: closed rings of x, y, and round spots of x, y, radius. All turn the same way round, so that where they overlap they stay one. */
export interface Ink { rings: number[][]; spots: number[]; evenodd: boolean }
const inks = new WeakMap<Stroke, Ink>();
/** The rings of a painted area: the outside, and the holes in it. */
export function ringsOf(s: Stroke): number[][] {
  const starts = [0, ...(s.cuts ?? [])], n = s.points.length / 3;
  return starts.map((a, i) => s.points.slice(a * 3, (starts[i + 1] ?? n) * 3)).filter((r) => r.length >= 9);
}
export function inkOf(s: Stroke): Ink {
  const known = inks.get(s); if (known) return known;
  const ink: Ink = { rings: [], spots: [], evenodd: s.tool === 'fill' };
  // What was poured already follows the lines closely. A shape drawn by hand is as smooth as a line.
  if (s.tool === 'fill') for (const r of ringsOf(s)) { const line = s.seed ? r : spline(r, true), ring: number[] = []; for (let i = 0; i < line.length; i += 3) ring.push(line[i], line[i + 1]); ink.rings.push(ring); }
  else if (s.grain === 'dry') hairs(spline(s.points), widthOf(s) / 2, ink);
  else if (s.grain) ribbon(even(spline(s.points), Math.max(1.4, widthOf(s) * 0.09)), widthOf(s) / 2, ink, ROUGH[s.grain]);
  else ribbon(lineOf(s.points).c, widthOf(s) / 2, ink, 0);
  if (Object.isFrozen(s)) inks.set(s, ink);
  return ink;
}
/** The same line with a point at every `step`. */
export function even(c: ArrayLike<number>, step: number): number[] {
  const n = c.length / 3; if (n < 2) return Array.from(c); let whole = 0; const far = [0]; for (let i = 1; i < n; i++) far.push(whole += Math.hypot(c[i * 3] - c[i * 3 - 3], c[i * 3 + 1] - c[i * 3 - 2]));
  const k = Math.max(1, Math.min(4000, Math.round(whole / step))), out: number[] = []; let i = 1;
  for (let j = 0; j <= k; j++) { const d = (whole * j) / k; while (i < n - 1 && far[i] < d) i++; const t = clamp((d - far[i - 1]) / (far[i] - far[i - 1] || 1), 0, 1); for (let q = 0; q < 3; q++) out.push(c[i * 3 - 3 + q] + (c[i * 3 + q] - c[i * 3 - 3 + q]) * t); }
  return out;
}
/** The band a pen leaves whose tip changes its width along the way. */
function ribbon(c: number[], half: number, ink: Ink, rough: number) {
  const n = c.length / 3, r = random(Math.round(c[0] * 7 + c[1] * 13 + n * 31) + 7);
  let near = 0; const radius = (i: number) => { const v = Math.max(0.15, half * c[i * 3 + 2]); if (!rough) return v; near = near * 0.6 + (r() - 0.5) * 0.7; return Math.max(0.15, v * (1 + near * rough)); };
  if (n === 1) { ink.spots.push(c[0], c[1], radius(0) || 0.5); return; }
  const rad = Array.from({ length: n }, (_, i) => radius(i)), len: number[] = [], dx: number[] = [], dy: number[] = [];
  for (let i = 0; i < n - 1; i++) { const x = c[i * 3 + 3] - c[i * 3], y = c[i * 3 + 4] - c[i * 3 + 1], l = Math.hypot(x, y); len.push(l); dx.push(l ? x / l : 1); dy.push(l ? y / l : 0); }
  let left: number[] = [], right: number[] = [];
  const side = (i: number, x: number, y: number, k = 1) => { left.push(c[i * 3] - y * rad[i] * k, c[i * 3 + 1] + x * rad[i] * k); right.push(c[i * 3] + y * rad[i] * k, c[i * 3 + 1] - x * rad[i] * k); };
  const close = () => { if (left.length > 2) { const ring = left; for (let i = right.length - 2; i >= 0; i -= 2) ring.push(right[i], right[i + 1]); ink.rings.push(ring); } left = []; right = []; };
  ink.spots.push(c[0], c[1], rad[0]); side(0, dx[0], dy[0]);
  for (let i = 1; i < n - 1; i++) {
    const turn = turnOf(dx[i - 1], dy[i - 1], dx[i], dy[i]);
    // Where it turns within its own width the band would fold over, so there it is put together from two bands and a round spot.
    if (turn > 0.5 || rad[i] * Math.tan(turn / 2) > Math.min(len[i - 1], len[i]) * 0.9) { side(i, dx[i - 1], dy[i - 1]); close(); ink.spots.push(c[i * 3], c[i * 3 + 1], rad[i]); side(i, dx[i], dy[i]); }
    else { const x = dx[i - 1] + dx[i], y = dy[i - 1] + dy[i], l = Math.hypot(x, y) || 1; side(i, x / l, y / l, 1 / Math.max(0.5, Math.cos(turn / 2))); }
  }
  side(n - 1, dx[n - 2], dy[n - 2]); close(); ink.spots.push(c[n * 3 - 3], c[n * 3 - 2], rad[n - 1]);
}

/** A brush with little paint left: every hair draws its own thin line beside the others, and now and then lifts. */
function hairs(c: number[], half: number, ink: Ink) {
  const n = c.length / 3; if (n < 2) { ribbon(c, half, ink, 0.4); return; }
  const r = random(Math.round(c[0] * 7 + c[1] * 13 + n * 31) + 3), count = Math.round(clamp(half * 1.1, 5, 34)), thin = (half / count) * 1.5, step: number[] = [0]; for (let i = 1; i < n; i++) step.push(step[i - 1] + Math.hypot(c[i * 3] - c[i * 3 - 3], c[i * 3 + 1] - c[i * 3 - 2]));
  const wide = (i: number) => { const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, x = c[b] - c[a], y = c[b + 1] - c[a + 1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; };
  for (let h = 0; h < count; h++) {
    const off = ((h + 0.5) / count) * 2 - 1 + (r() - 0.5) / count, wet = 0.3 + r() * 0.85 - Math.abs(off) * 0.25, own = 0.6 + r() * 0.8, phase = r() * 9, begin = r() * half * 0.7, over = step[n - 1] - r() * half * 1.2; let line: number[] = [];
    const flush = () => { if (line.length >= 6) ribbon(line, thin * own, ink, 0.25); line = []; };
    for (let i = 0; i < n; i++) { const far = step[i], dry = wet + Math.sin(far / (half * 2.6) + phase) * 0.35 - (far / (step[n - 1] || 1)) * 0.55 + (c[i * 3 + 2] - 0.5) * 0.5; if (dry < 0.12 || far < begin || far > over) { flush(); continue; } const [x, y] = wide(i), o = off * half * c[i * 3 + 2]; line.push(c[i * 3] + x * o, c[i * 3 + 1] + y * o, clamp(0.45 + dry, 0.3, 1.1)); }
    flush();
  }
}

const paths = new WeakMap<Ink, Path2D>();
function lay(to: Ctx | Path2D, ink: Ink) {
  for (const r of ink.rings) { to.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) to.lineTo(r[i], r[i + 1]); to.closePath(); }
  // The bands go round one way on the screen: left side out, right side back. The spots go the same way.
  for (let i = 0; i < ink.spots.length; i += 3) { const [x, y, r] = [ink.spots[i], ink.spots[i + 1], ink.spots[i + 2]]; to.moveTo(x + r, y); to.arc(x, y, r, 0, Math.PI * 2, true); }
}
function put(ctx: Ctx, ink: Ink) {
  const rule = ink.evenodd ? 'evenodd' : 'nonzero';
  if (typeof Path2D === 'undefined') { ctx.beginPath(); lay(ctx, ink); ctx.fill(rule); return; }
  let path = paths.get(ink); if (!path) { path = new Path2D(); lay(path, ink); paths.set(ink, path); }
  ctx.fill(path, rule);
}

export type Make = (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx };
/** What a colour such as @accent, or a pot of the film's palette, stands for. */
export type Mixer = (color: string) => string;

/** How uneven the edge of each brush is. */
const ROUGH: Record<Grain, number> = { chalk: 0.5, charcoal: 0.7, dry: 0.4, water: 0.16 };
const TILE = 192, tiles = new Map<string, CanvasImageSource>();
/** A piece of paper seen through one colour: how each brush leaves it. The same everywhere, so that a picture never changes. */
function tile(grain: Grain, color: string, make: Make): CanvasImageSource {
  const key = `${grain} ${color}`, known = tiles.get(key); if (known) return known;
  const { canvas, ctx } = make(TILE, TILE), r = random({ chalk: 11, charcoal: 23, dry: 37, water: 53 }[grain]);
  // Soft noise of a few sizes, that goes on without a seam where one piece meets the next.
  const layer = (cell: number) => { const n = TILE / cell, dots = Float32Array.from({ length: n * n }, () => r()), at = (x: number, y: number) => dots[(y % n) * n + (x % n)], ease = (t: number) => t * t * (3 - 2 * t); return (x: number, y: number) => { const u = x / cell, v = y / cell, i = Math.floor(u), j = Math.floor(v), a = ease(u - i), b = ease(v - j); return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
  const fine = layer(1.5), small = layer(3), middle = layer(12), large = layer(48), image = ctx.createImageData(TILE, TILE);
  const seen: Record<Grain, (x: number, y: number) => number> = {
    chalk: (x, y) => 0.98 - 1.7 * Math.max(0, fine(x, y) * 0.55 + small(x, y) * 0.35 + middle(x, y) * 0.1 - 0.5) ** 0.8,
    charcoal: (x, y) => 0.92 - 2.2 * Math.max(0, small(x, y) * 0.5 + fine(x, y) * 0.3 + middle(x, y) * 0.2 - 0.42) ** 0.9,
    dry: (x, y) => 0.8 + 0.2 * fine(x, y), water: (x, y) => 0.3 + 0.28 * large(x, y) + 0.12 * middle(x, y) + 0.04 * fine(x, y),
  };
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) image.data[(y * TILE + x) * 4 + 3] = Math.round(clamp(seen[grain](x, y), 0, 1) * 255);
  ctx.putImageData(image, 0, 0); ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = color; ctx.fillRect(0, 0, TILE, TILE);
  if (tiles.size > 200) tiles.clear(); tiles.set(key, canvas); return canvas;
}

export function drawStroke(ctx: Ctx, stroke: Stroke, tint?: string, mix?: Mixer, make?: Make) {
  const { points: p, tool, size } = stroke, n = p.length / 3;
  if (!n) return;
  ctx.save();
  if (tool === 'eraser') ctx.globalCompositeOperation = 'destination-out';
  else if (tool === 'marker') ctx.globalAlpha *= 0.55;
  else if (tool === 'pencil') ctx.globalAlpha *= 0.85;
  const color = tool === 'eraser' ? '#000' : tint ?? (mix ? mix(stroke.color) : stroke.color); ctx.fillStyle = color;
  if (stroke.grain && make && !tint && tool !== 'eraser') { const pattern = ctx.createPattern(tile(stroke.grain, color, make), 'repeat'); if (pattern) ctx.fillStyle = pattern; }
  const ink = inkOf(stroke); put(ctx, ink);
  // Water carries the colour to the edge of the wet place and leaves it there.
  if (stroke.grain === 'water' && !tint && tool !== 'eraser') { ctx.globalAlpha *= 0.3; ctx.strokeStyle = color; ctx.lineWidth = Math.max(0.6, size * 0.05); for (const r of ink.rings) { ctx.beginPath(); ctx.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) ctx.lineTo(r[i], r[i + 1]); ctx.closePath(); ctx.stroke(); } }
  ctx.restore();
}

/** Drop points that add nothing (Ramer–Douglas–Peucker), so long strokes stay light, and round to 0.1px. */
export function simplify(points: number[], tolerance = 0.6): number[] {
  const n = points.length / 3;
  const round = (v: number) => Math.round(v * 10) / 10;
  if (n <= 2) return points.map((v, i) => (i % 3 === 2 ? Math.round(v * 100) / 100 : round(v)));
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = points[a * 3], ay = points[a * 3 + 1], ap = points[a * 3 + 2];
    const dx = points[b * 3] - ax, dy = points[b * 3 + 1] - ay, dp = points[b * 3 + 2] - ap, len2 = dx * dx + dy * dy;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = points[i * 3] - ax, py = points[i * 3 + 1] - ay;
      const t = len2 ? clamp((px * dx + py * dy) / len2, 0, 1) : 0;
      const off = Math.hypot(px - t * dx, py - t * dy) + Math.abs(points[i * 3 + 2] - (ap + dp * t)) * 4;
      if (off > worst) { worst = off; at = i; }
    }
    if (worst > tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(round(points[i * 3]), round(points[i * 3 + 1]), Math.round(points[i * 3 + 2] * 100) / 100);
  return out;
}

/** Takes the shake out of what a hand drew: every point goes to the middle of its neighbours within `reach`. The ends stay. */
export function smooth(points: number[], reach: number): number[] {
  const n = points.length / 3; if (n < 4 || reach <= 0) return points;
  const far = [0]; for (let i = 1; i < n; i++) far.push(far[i - 1] + Math.hypot(points[i * 3] - points[i * 3 - 3], points[i * 3 + 1] - points[i * 3 - 2]));
  const out = points.slice(), whole = far[n - 1];
  for (let i = 1; i < n - 1; i++) {
    // Near an end the window narrows, so that the ends do not shrink.
    const w = Math.min(reach, far[i], whole - far[i]) || 1e-6; let x = 0, y = 0, p = 0, sum = 0;
    for (const way of [-1, 1]) for (let j = way < 0 ? i : i + 1; j >= 0 && j < n; j += way) { const d = Math.abs(far[j] - far[i]) / w; if (d > 1) break; const k = (1 - d * d) ** 2 * ((far[Math.min(n - 1, j + 1)] - far[Math.max(0, j - 1)]) / 2 + 1e-6); x += points[j * 3] * k; y += points[j * 3 + 1] * k; p += points[j * 3 + 2] * k; sum += k; }
    if (sum) { out[i * 3] = x / sum; out[i * 3 + 1] = y / sum; out[i * 3 + 2] = p / sum; }
  }
  return out;
}
/** Lets a stroke begin and end thin, over a part of its length. */
export function taper(points: number[], start: number, end: number): number[] {
  const n = points.length / 3; if (n < 2 || (!start && !end)) return points;
  let whole = 0; const far = [0]; for (let i = 1; i < n; i++) far.push(whole += Math.hypot(points[i * 3] - points[i * 3 - 3], points[i * 3 + 1] - points[i * 3 - 2]));
  // A straight line of two points has nothing between its ends to be full there.
  if (n < 6 && whole > 4) { const more: number[] = []; for (let k = 0; k <= 10; k++) { const d = (whole * k) / 10; let i = 1; while (i < n - 1 && far[i] < d) i++; const t = clamp((d - far[i - 1]) / (far[i] - far[i - 1] || 1), 0, 1); for (let q = 0; q < 3; q++) more.push(points[i * 3 - 3 + q] + (points[i * 3 + q] - points[i * 3 - 3 + q]) * t); } return taper(more, start, end); }
  const out = points.slice(), k = (d: number, over: number) => (over > 0 ? Math.sin((clamp(d / (whole * over), 0, 1) * Math.PI) / 2) : 1);
  for (let i = 0; i < n; i++) out[i * 3 + 2] = Math.max(0.06, points[i * 3 + 2] * k(far[i], start) * k(whole - far[i], end));
  return out;
}

export function strokesBounds(strokes: Stroke[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) if (s.tool !== 'eraser') { const r = s.tool === 'fill' ? 0 : widthOf(s) / 2; for (let i = 0; i < s.points.length; i += 3) {
    x0 = Math.min(x0, s.points[i] - r); x1 = Math.max(x1, s.points[i] + r);
    y0 = Math.min(y0, s.points[i + 1] - r); y1 = Math.max(y1, s.points[i + 1] + r);
  } }
  return x0 === Infinity ? null : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
