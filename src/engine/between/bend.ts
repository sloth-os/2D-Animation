import { ease } from '../anim.ts';
import type { Pixels } from '../cutout.ts';
import { half, type Skin } from '../rig/parts.ts';
import { lay, plainColours, type Sheet } from '../rig/draw.ts';
import type { Content, Ctx, Ease, Pose } from '../types.ts';
import { match, unlike, type Pin } from './match.ts';
import { knotsOf, onWay, wayOf, type Net, type Way } from './net.ts';

/** Where a drawing lies on its layer: left, top, width, height. */
export type Box = [number, number, number, number];
/** A net kept in the film: the squares that are used, as runs of `start, length`, and how far each knot goes, in 32nds of a square. */
export interface Packed { cell: number; at: [number, number]; cols: number; runs: number[]; to: number[] }
/** How a drawing comes out of the one before it: that one is bent towards it, this one is bent back, and they change places on the way. */
export interface Bend {
  /** Frames that the change takes. It ends when this drawing is up. */ over: number;
  ease: Ease;
  /** Film frames that each step stays: 2 is "on twos". */ hold: number;
  /** How far on the way the drawings change places, 0 to 1. */ swap: number;
  /** Places that were shown by hand, on the layer: where something is on the first drawing, and where it is on this one. */ pins: Pin[];
  /** The picture it was matched with. */ from: string;
  /** How much still jumps in the middle, 0 to 1. */ jump: number; /** The same for the worst small place, and where that is on the layer, halfway. */ worst: number; spot: [number, number];
  /** Where the two drawings lay when they were matched. */ boxes: [Box, Box];
  there: Packed; back: Packed;
}
/** Up to here nobody sees the change of drawings. */
export const CLEAN = 0.09;
/** From here on it jumps, and another drawing is needed in the middle. */
export const JUMPS = 0.17;
/** A small place that is all wrong, such as a new hand, counts even when the rest agrees. */
export const verdict = ({ jump, worst }: Pick<Bend, 'jump' | 'worst'>): 'clean' | 'look' | 'jumps' => (jump >= JUMPS ? 'jumps' : jump <= CLEAN && worst <= 0.6 ? 'clean' : 'look');

type Picture = Extract<Content, { type: 'image' }>;
export const boxOf = (q: Pick<Pose, 'x' | 'y' | 'width' | 'height'>): Box => [q.x - q.width / 2, q.y - q.height / 2, q.width, q.height];
/** All drawings of a layer in time, the first of which is there from the start. */
export function drawings(c: Picture): Pose[] { const all = c.poses ?? []; return all[0]?.frame === 0 ? all : [{ frame: 0, assetId: c.assetId, width: c.width, height: c.height, x: 0, y: 0 }, ...all]; }
/** Which two drawings a frame lies between, and how far on the way. Null while a drawing stands. */
export function bendAt(c: Picture, own: number): { from: Pose; to: Pose; bend: Bend; k: number } | null {
  if (!c.poses?.some((q) => q.bend)) return null; const all = drawings(c), i = all.findIndex((q) => q.frame > own); if (i < 1) return null; const from = all[i - 1], to = all[i], bend = to.bend; if (!bend || bend.from !== from.assetId) return null;
  const over = Math.min(bend.over, to.frame - from.frame), start = to.frame - over; if (own < start) return null; const steps = Math.max(1, Math.ceil(over / bend.hold)), k = ease(bend.ease, (Math.floor((own - start) / bend.hold) + 1) / (steps + 1)); return { from, to, bend, k };
}

function pack(net: Net, to: Float32Array, size: number, x: number, y: number, width: number): Packed {
  const cols = Math.ceil(width / net.cell), used: number[] = []; for (let s = 0; s < net.squares.length; s += 4) { const a = net.squares[s] * 2; used.push(Math.round(net.at[a + 1] / net.cell) * cols + Math.round(net.at[a] / net.cell)); }
  const runs: number[] = []; for (const u of used) if (runs.length && runs.at(-2)! + runs.at(-1)! === u) runs[runs.length - 1]++; else runs.push(u, 1);
  return { cell: net.cell / size, at: [x, y], cols, runs, to: Array.from(to, (v, i) => Math.round(((v - net.at[i]) / net.cell) * 32) + 0) };
}
const ways = new WeakMap<Packed, Way>();
function unpack(p: Packed): Way {
  let way = ways.get(p); if (way) return way; const squares: number[] = []; for (let i = 0; i < p.runs.length; i += 2) for (let q = 0; q < p.runs[i + 1]; q++) squares.push(p.runs[i] + q);
  const net = knotsOf(squares, p.cols, p.cell); for (let i = 0; i < net.at.length; i++) net.at[i] += p.at[i % 2]; way = wayOf(net, net.at.map((v, i) => v + ((p.to[i] ?? 0) / 32) * p.cell)); ways.set(p, way); return way;
}
/** How many knots a kept net has to have, to tell a broken one. */
export const knotCount = (p: Pick<Packed, 'runs' | 'cols'>) => { const seen = new Set<number>(); for (let i = 0; i < p.runs.length; i += 2) for (let q = 0; q < p.runs[i + 1]; q++) { const s = p.runs[i] + q, x = s % p.cols, y = Math.floor(s / p.cols); for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) seen.add((y + v) * (p.cols + 1) + x + u); } return seen.size; };

/** Lays a drawing on a sheet of dots, where it lies on its layer. */
function placed(p: Pixels, box: Box, [x0, y0]: readonly number[], size: number, w: number, h: number): Pixels {
  const data = new Uint8ClampedArray(w * h * 4), kx = p.width / box[2] / size, ky = p.height / box[3] / size, n = Math.max(1, Math.min(4, Math.round(Math.max(kx, ky))));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0; for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const X = Math.floor((x + (u + 0.5) / n - (box[0] - x0) * size) * kx), Y = Math.floor((y + (v + 0.5) / n - (box[1] - y0) * size) * ky); if (X < 0 || Y < 0 || X >= p.width || Y >= p.height) continue; const i = (Y * p.width + X) * 4, f = p.data[i + 3]; r += p.data[i] * f; g += p.data[i + 1] * f; b += p.data[i + 2] * f; a += f; }
    if (a) { const i = (y * w + x) * 4; data[i] = r / a; data[i + 1] = g / a; data[i + 2] = b / a; data[i + 3] = a / (n * n); }
  } return { data, width: w, height: h };
}
export type Matching = Pick<Bend, 'there' | 'back' | 'swap' | 'jump' | 'worst' | 'spot'>;
export interface Pair { a: Pixels; b: Pixels; boxes: [Box, Box]; pins: Pin[] }
/** Matches two drawings both ways, and says how much would still jump where they change places. Takes a few seconds. */
export function matchPair({ a, b, boxes, pins }: Pair, progress?: (share: number) => void): Matching {
  const [p, q] = boxes, x0 = Math.min(p[0], q[0]), y0 = Math.min(p[1], q[1]), W = Math.max(p[0] + p[2], q[0] + q[2]) - x0, H = Math.max(p[1] + p[3], q[1] + q[3]) - y0, size = Math.min(900 / Math.max(W, H), Math.max(a.width / p[2], b.width / q[2])), w = Math.max(8, Math.round(W * size)), h = Math.max(8, Math.round(H * size)), one = placed(a, p, [x0, y0], size, w, h), two = placed(b, q, [x0, y0], size, w, h);
  const on = ([x, y]: [number, number]): [number, number] => [(x - x0) * size, (y - y0) * size], held = pins.map((v) => ({ from: on(v.from), to: on(v.to) })), ab = match(one, two, held, (s) => progress?.(s / 2)), ba = match(two, one, held.map((v) => ({ from: v.to, to: v.from })), (s) => progress?.(0.5 + s / 2));
  const small = Math.min(1, 440 / Math.max(w, h)), sw = Math.ceil(w * small), sh = Math.ceil(h * small), side = (m: { net: Net; to: Float32Array }, px: Pixels) => { const way = wayOf(m.net, m.to), skin = skinsOf(px); return { tug: tugged(way), at: (k: number): Pixels => { const s: Sheet = { x: 0, y: 0, w: sw, h: sh, data: new Uint8ClampedArray(sw * sh * 4) }; lay(s, { at: m.net.at, tri: m.net.tri }, onWay(way, k).map((v) => v * small), small, skin); plainColours(s); return { data: s.data, width: sw, height: sh }; } }; }, A = side(ab, one), B = side(ba, two);
  // The drawings change places where they agree best. One that is badly pulled out of shape, such as a shirt that an arm lies on, is left early.
  let best = { cost: 1e9, swap: 0.5, off: { all: 1, worst: 1, at: [0, 0] as [number, number] } }; for (const swap of [0.5, 0.35, 0.65, 0.2, 0.8]) { const off = unlike(A.at(swap), B.at(1 - swap)), cost = off.all + off.worst * 0.1 + 1.5 * (A.tug * swap + B.tug * (1 - swap)) + Math.abs(swap - 0.5) * 0.08; if (cost < best.cost) best = { cost, swap, off }; }
  const { off, swap } = best, tidy = (v: number) => Math.round(v * 1000) / 1000;
  return { there: pack(ab.net, ab.to, size, x0, y0, w), back: pack(ba.net, ba.to, size, x0, y0, w), swap, jump: tidy(off.all), worst: tidy(off.worst), spot: [Math.round(off.at[0] / small / size + x0), Math.round(off.at[1] / small / size + y0)] };
}

/** How much of a drawing is pulled out of shape at the end of its way, 0 to 1. Turning is no pulling. */
const tugged = ({ pull }: Way) => { let all = 0; const n = pull.length / 4; for (let i = 0; i < n; i++) all += Math.min(1, Math.max(0, Math.hypot(pull[i * 4] - 1, pull[i * 4 + 1], pull[i * 4 + 2], pull[i * 4 + 3] - 1) - 0.2)); return n ? all / n : 0; };

/** A drawing made ready to be laid on a net: premultiplied, with a clear rim, and smaller copies after it. */
function skinsOf({ data, width, height }: Pixels): Skin[] {
  const w = width + 2, h = height + 2, own = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4, j = ((y + 1) * w + x + 1) * 4, a = data[i + 3] / 255; own[j] = data[i] * a; own[j + 1] = data[i + 1] * a; own[j + 2] = data[i + 2] * a; own[j + 3] = data[i + 3]; }
  // Where a figure is cut off by the edge of its picture, the rim goes on with it, so that no gap shows.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (x && y && x < w - 1 && y < h - 1) continue; const j = (y * w + x) * 4, i = (Math.min(h - 2, Math.max(1, y)) * w + Math.min(w - 2, Math.max(1, x))) * 4; for (let c = 0; c < 4; c++) own[j + c] = own[i + c]; }
  const all: Skin[] = [{ x: -1, y: -1, w, h, k: 1, data: own }]; while (all.at(-1)!.w > 48 && all.length < 5) all.push(half(all.at(-1)!)); return all;
}
const skins = new WeakMap<object, Skin[]>();

/** Draws the moment between two drawings where the context stands. False when a picture is not here. */
export function drawBend(ctx: Ctx, now: NonNullable<ReturnType<typeof bendAt>>, image: (id: string) => (CanvasImageSource & { width: number; height: number }) | null, dots: (image: CanvasImageSource, w: number, h: number) => Pixels, sheet: (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }): boolean {
  const { from, to, bend, k } = now, first = k < bend.swap, q = first ? from : to, img = image(q.assetId); if (!img) return false; let skin = skins.get(img); if (!skin) skins.set(img, (skin = skinsOf(dots(img, img.width, img.height))));
  const way = unpack(first ? bend.there : bend.back), f = first ? k : 1 - k, at = onWay(way, f), a = boxOf(from), b = boxOf(to), [was, is] = [bend.boxes[first ? 0 : 1], first ? a : b], [wasTo, isTo] = [bend.boxes[first ? 1 : 0], first ? b : a], t = ctx.getTransform(), scale = Math.sqrt(Math.abs(t.a * t.d - t.b * t.c)) * (q.width / img.width); if (!(scale > 1e-4)) return true;
  // A drawing that was moved or sized since then takes its end of the way with it.
  const go = (v: number, i: number, x: Box, y: Box) => y[i] + ((v - x[i]) * y[i + 2]) / x[i + 2], out = new Float32Array(at.length), rest = new Float32Array(at.length); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < at.length; i += 2) {
    const x = go(at[i], 0, was, is) * (1 - f) + go(at[i], 0, wasTo, isTo) * f, y = go(at[i + 1], 1, was, is) * (1 - f) + go(at[i + 1], 1, wasTo, isTo) * f, u = (out[i] = t.a * x + t.c * y + t.e), v = (out[i + 1] = t.b * x + t.d * y + t.f); if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v;
    rest[i] = ((way.net.at[i] - was[0]) / was[2]) * img.width; rest[i + 1] = ((way.net.at[i + 1] - was[1]) / was[3]) * img.height;
  }
  const canvas = ctx.canvas as { width: number; height: number } | undefined; x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(canvas?.width ?? 1e5, Math.ceil(x1)); y1 = Math.min(canvas?.height ?? 1e5, Math.ceil(y1)); const w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return true;
  const own = sheet(w, h), dotsOut = own.ctx.createImageData(w, h), s: Sheet = { x: x0, y: y0, w, h, data: dotsOut.data as Uint8ClampedArray }; lay(s, { at: rest, tri: way.net.tri }, out, scale, skin); plainColours(s);
  own.ctx.putImageData(dotsOut, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(own.canvas, x0, y0); ctx.restore(); return true;
}
