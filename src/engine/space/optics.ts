import { soften, type Sheet } from '../effects.ts';
import type { Glass } from './camera.ts';
import { put, type Mark } from './paint.ts';
import { dot, NEAR, on, sub, type Eye, type V2, type V3 } from './vec.ts';

type Ctx = CanvasRenderingContext2D;
export type Make = (w: number, h: number) => Sheet;
/** How far away everything in the picture is that does not belong to somebody: one over the metres, on a coarse grid whose middle is the middle of the picture. */
export interface Deep { w: number; h: number; /** Dots of the film to a step of the grid. */ step: number; near: Float32Array }
/** What the lens does to a picture that is drawn already. */
export interface Optics { eye: Eye; /** The camera as the shutter opens, and as it closes. */ from?: Eye; to?: Eye; glass: Glass; deep: Deep; /** Half the picture. */ box: [number, number]; tall: number; /** How far somebody goes while the shutter is open, in metres. */ goes: Map<string, V3> }
const all = new WeakMap<object, Optics>();
export const withOptics = (marks: Mark[], o: Optics | null): Mark[] => { if (o) all.set(marks, o); return marks; };
export const opticsOf = (marks: Mark[]): Optics | undefined => all.get(marks);

/** Bent as a wide lens bends: what is in the middle comes towards us, and straight lines bow round it. The corners stay where they are. */
export function bent(p: V2, k: number, box: [number, number]): V2 { const R = box[0] ** 2 + box[1] ** 2, r = Math.min(1.5625, (p[0] * p[0] + p[1] * p[1]) / R), q = k * 0.6, g = (1 + q) / (1 + q * r); return [p[0] * g, p[1] * g]; }
/** And back again. */
export function straight(p: V2, k: number, box: [number, number]): V2 { let q: V2 = [...p]; for (let i = 0; i < 12; i++) { const b = bent(q, k, box); q = [q[0] + (p[0] - b[0]) * 0.8, q[1] + (p[1] - b[1]) * 0.8]; } return q; }
/** Every shape and line of a picture through a bent lens. Long sides get points between, so that they can bow. */
const inside = (poly: V2[], X: number, Y: number): V2[] => { if (poly.every(([x, y]) => Math.abs(x) <= X && Math.abs(y) <= Y)) return poly; let a = poly; for (const [i, side, m] of [[0, 1, X], [0, -1, X], [1, 1, Y], [1, -1, Y]] as const) { const b: V2[] = [], d = (p: V2) => m - p[i] * side; a.forEach((p, n) => { const q = a[(n + 1) % a.length], u = d(p), v = d(q); if (u >= 0) b.push(p); if (u >= 0 !== v >= 0) { const w = u / (u - v); b.push([p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w]); } }); a = b; } return a; };
export function bend(marks: Mark[], k: number, box: [number, number]): Mark[] {
  const most = box[1] / 9, cut = (a: V2[], shut: boolean): V2[] => { const outs: V2[] = []; for (let i = 0; i < a.length; i++) { const p = a[i], q = a[i + 1] ?? (shut ? a[0] : null); outs.push(bent(p, k, box)); if (!q) continue; const n = Math.min(24, Math.floor(Math.hypot(q[0] - p[0], q[1] - p[1]) / most)); for (let j = 1; j <= n; j++) outs.push(bent([p[0] + ((q[0] - p[0]) * j) / (n + 1), p[1] + ((q[1] - p[1]) * j) / (n + 1)], k, box)); } return outs; };
  return marks.map((m) => { if ('polys' in m) return { ...m, polys: m.polys.map((p) => cut(inside(p, box[0] * 1.4, box[1] * 1.4), true)), ...(m.soft && { soft: [bent([0, m.soft[0]], k, box)[1], bent([0, m.soft[1]], k, box)[1]] as V2 }) }; const line: V2[] = [], press: number[] = []; m.line.forEach((p, i) => { const q = m.line[i + 1]; line.push(bent(p, k, box)); if (m.press) press.push(m.press[i]); if (!q) return; const n = Math.min(24, Math.floor(Math.hypot(q[0] - p[0], q[1] - p[1]) / most)); for (let j = 1; j <= n; j++) { const u = j / (n + 1); line.push(bent([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], k, box)); if (m.press) press.push(m.press[i] + ((m.press[i + 1] ?? m.press[i]) - m.press[i]) * u); } }); return { ...m, line, ...(m.press && { press }) }; });
}
/** How near the bare ground is at a place of the picture. The sky is endlessly far. */
export const groundAt = (e: Eye, X: number, Y: number): number => { const dy = (e.turn[0][1] * X - e.turn[1][1] * Y) / e.far + e.turn[2][1]; return dy < -1e-5 ? Math.min(1 / NEAR, -dy / Math.max(0.02, e.at[1])) : 0; };
/** The grid of a place that was built, and of whatever else says how near it is at a place of the picture. */
export function gridOf(box: [number, number], step: number, near: (x: number, y: number) => number): Deep { const w = Math.ceil((2 * box[0]) / step) + 1, h = Math.ceil((2 * box[1]) / step) + 1, a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = near((x - (w - 1) / 2) * step, (y - (h - 1) / 2) * step); return { w, h, step, near: a }; }
/** How wide a point of light becomes that is so far away, in dots of the film. */
function wide(o: Optics, near: number): number { const g = o.glass.sharp; if (!g) return 0; const f = o.glass.lens / 1000, s = Math.max(g.z, f * 2); return Math.min(0.09, ((f * f) / (g.open * (s - f)) / 0.024) * Math.abs(1 - s * near)) * o.tall; }
/** Where the picture of something that far away goes while the shutter is open: how much larger, turned, and moved. */
interface Drift { k: number; a: number; x: number; y: number }
function drift(o: Optics, e: Eye, near: number, by?: V3): Drift {
  const z = near > 1e-4 ? 1 / near : 1e4, c = on(o.eye.at, o.eye.turn[2], z), side = on(c, o.eye.turn[0], z * 0.4), at = (p: V3): V2 => { const d = sub(by ? [p[0] + by[0], p[1] + by[1], p[2] + by[2]] : p, e.at), q = Math.max(NEAR, dot(d, e.turn[2])), k = e.far / q; return [dot(d, e.turn[0]) * k, -dot(d, e.turn[1]) * k]; }, p = at(c), q = at(side), vx = q[0] - p[0], vy = q[1] - p[1], was = o.eye.far * 0.4; return { k: Math.hypot(vx, vy) / was, a: Math.atan2(vy, vx), x: p[0], y: p[1] };
}

/** Paints a picture as a lens would have it. What is sharp stays drawn; the rest is softened by how far away it is, and smeared by how the camera goes. */
export function putThrough(ctx: Ctx, marks: Mark[], o: Optics, make: Make): void {
  const moving = !!o.from && !!o.to && (o.glass.smear ?? 0) > 0, t = ctx.getTransform(), k = Math.hypot(t.a, t.b), W = o.box[0], H = o.box[1], rim = Math.ceil((moving ? 0.22 : 0.06) * H * k), w = Math.ceil(2 * W * k) + 2 * rim, h = Math.ceil(2 * H * k) + 2 * rim, sheet = (): Sheet => { const s = make(w, h); s.ctx.setTransform(k, 0, 0, k, w / 2, h / 2); return s; }, bare = (s: Sheet) => { s.ctx.setTransform(1, 0, 0, 1, 0, 0); return s; };
  const lay = (to: Ctx, s: CanvasImageSource) => { to.save(); to.scale(1 / k, 1 / k); to.drawImage(s, -w / 2, -h / 2); to.restore(); };
  /** A picture that is that far away, as it looks while the shutter is open. */
  const smeared = (from: CanvasImageSource, near: number, by?: V3, full = false): CanvasImageSource => {
    if (!moving) return from; const a = drift(o, o.from!, near, by && ([-by[0] / 2, -by[1] / 2, -by[2] / 2] as V3)), b = drift(o, o.to!, near, by && ([by[0] / 2, by[1] / 2, by[2] / 2] as V3)), far = Math.hypot(b.x - a.x, b.y - a.y) + (Math.abs(b.k - a.k) + Math.abs(b.a - a.a)) * Math.hypot(W, H) * 0.7; if (far * k < 1.6) return from; const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mk = (a.k + b.k) / 2, ma = (a.a + b.a) / 2;
    // One over the other, each with its share, so that all count the same in the end. A long way is gone in two rounds, first the small steps and then the large ones, or its stamps would show.
    const n = Math.max(3, Math.min(400, Math.ceil((far * k) / 2.5))), big = n > 14 ? Math.ceil(Math.sqrt(n)) : 1, small = Math.ceil(n / big), round = (what: CanvasImageSource, m: number, u0: number, u1: number): Sheet => { const s = make(w, h), q = s.ctx; q.globalAlpha = 1 / m; q.globalCompositeOperation = 'lighter'; for (let i = 0; i < m; i++) { const u = m > 1 ? u0 + ((u1 - u0) * i) / (m - 1) : 0.5, x = a.x + (b.x - a.x) * u - mx, y = a.y + (b.y - a.y) * u - my, z = (a.k + (b.k - a.k) * u) / mk, r = a.a + (b.a - a.a) * u - ma, c = Math.cos(r) * z, g = Math.sin(r) * z; q.setTransform(c, g, -g, c, w / 2 + x * k, h / 2 + y * k); q.drawImage(what, -w / 2, -h / 2); } return s; }, part = 0.5 / big, one = round(from, small, 0.5 - part, 0.5 + part), s = big > 1 ? round(one.canvas, big, part, 1 - part) : one, q = s.ctx; q.globalAlpha = 1; q.globalCompositeOperation = 'source-over'; if (full) { q.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < 4; i++) { const c = make(w, h); c.ctx.drawImage(s.canvas, 0, 0); q.drawImage(c.canvas, 0, 0); } } return s.canvas;
  };
  let first = marks.findIndex((m) => m.z !== undefined); if (first < 0) first = marks.length; const world = marks.slice(0, first), D = o.deep;
  if (world.length) {
    let base: CanvasImageSource = (() => { const s = sheet(); put(s.ctx, world, make); return bare(s).canvas; })(); let most = 0, least = Infinity, n0 = Infinity, n1 = 0; for (const v of D.near) { const c = wide(o, v); if (c > most) most = c; if (c < least) least = c; if (v < n0) n0 = v; if (v > n1) n1 = v; }
    /** One picture over another, as far as a value on the grid says. */
    const over = (under: CanvasImageSource, top: CanvasImageSource, share: (near: number) => number): CanvasImageSource => {
      const m = make(D.w, D.h), image = m.ctx.getImageData(0, 0, D.w, D.h); let any = false; for (let i = 0; i < D.near.length; i++) { const v = Math.max(0, Math.min(1, share(D.near[i]))); if (v > 0) any = true; image.data[i * 4 + 3] = Math.round(v * 255); } if (!any) return under; m.ctx.putImageData(image, 0, 0); const s = make(w, h); s.ctx.imageSmoothingEnabled = true; const sw = D.w * D.step * k, sh = D.h * D.step * k; s.ctx.drawImage(m.canvas, w / 2 - sw / 2, h / 2 - sh / 2, sw, sh); s.ctx.globalCompositeOperation = 'source-in'; s.ctx.drawImage(top, 0, 0); const both = make(w, h); both.ctx.drawImage(under, 0, 0); both.ctx.drawImage(s.canvas, 0, 0); return both.canvas; };
    if (moving) { // Near things rush past faster than far ones: three distances, and a share of each between them.
      const mids = n1 - n0 < 1e-3 ? [n0] : [n0, n0 + Math.min(n1 - n0, 1 / 3) * 0.35, n0 + Math.min(n1 - n0, 0.7)], pics = mids.map((v) => smeared(base, v, undefined, true)); if (pics.some((p) => p !== base)) { let now = pics[0]; for (let i = 1; i < mids.length; i++) if (pics[i] !== pics[i - 1]) now = over(now, pics[i], (v) => (v - mids[i - 1]) / (mids[i] - mids[i - 1])); base = now; } }
    if (most * k > 0.9) { const steps = [0]; for (const v of [0.0022, 0.0055, 0.013, 0.03, 0.06]) if (v * o.tall < most * 1.6) steps.push(v * o.tall); /* Where all of it is soft, nobody sees the sharper ones that would lie under it, so they are not made. */ const sharp = base, pic = (i: number): CanvasImageSource => (steps[i] ? soften(sharp, (steps[i] / 2) * 0.6 * k, w, h, make).canvas : sharp); let i0 = 0; while (i0 + 1 < steps.length && steps[i0 + 1] <= least) i0++; let now = pic(i0); for (let i = i0 + 1; i < steps.length && steps[i - 1] < most; i++) now = over(now, pic(i), (v) => (wide(o, v) - steps[i - 1]) / (steps[i] - steps[i - 1])); base = now; }
    lay(ctx, base);
  }
  // Who is there, from the back to the front. What is equally soft and moves alike is painted together.
  const soft = (m: Mark): number => { if (m.z === undefined) return 0; const c = wide(o, 1 / Math.max(NEAR, m.z)) * k; return c < 1.1 ? 0 : 2 ** (Math.round(Math.log2(c) * 1.5) / 1.5); }; let i = first;
  while (i < marks.length) { const m = marks[i], c = soft(m), who = m.who, z = m.z; let j = i + 1; while (j < marks.length && soft(marks[j]) === c && (!moving || (marks[j].who === who && (marks[j].z === undefined) === (z === undefined)))) j++; const part = marks.slice(i, j); i = j; if (z === undefined || (!c && !moving)) { put(ctx, part, make); continue; } const by = moving ? o.goes.get(who ?? '') : undefined; if (!c && moving) { const near = 1 / z, a = drift(o, o.from!, near, by && ([-by[0] / 2, -by[1] / 2, -by[2] / 2] as V3)), b = drift(o, o.to!, near, by && ([by[0] / 2, by[1] / 2, by[2] / 2] as V3)); if ((Math.hypot(b.x - a.x, b.y - a.y) + (Math.abs(b.k - a.k) + Math.abs(b.a - a.a)) * Math.hypot(W, H) * 0.4) * k < 3) { put(ctx, part, make); continue; } } const s = sheet(); put(s.ctx, part, make); let pic: CanvasImageSource = bare(s).canvas; pic = smeared(pic, 1 / z, by); if (c) pic = soften(pic, (c / 2) * 0.6, w, h, make).canvas; lay(ctx, pic); }
}
/** A picture as its camera shows it, or as it is drawn when nothing was asked of the lens. */
export function putSpace(ctx: Ctx, marks: Mark[], make?: Make): void { const o = make && all.get(marks); if (o) putThrough(ctx, marks, o, make!); else put(ctx, marks, make); }
