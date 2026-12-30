import type { GraphModel } from '@tensorflow/tfjs-converter';
import type { Pixels } from '../engine/cutout.ts';
import type { Joints } from '../engine/space/mocap.ts';
import { add, cross, dot, len, mid, mul, on, sub, unit, type Turn, type V3 } from '../engine/space/vec.ts';
import { openModel, sureness, type PoseFiles, type PoseModel } from './model.ts';
import { Follower } from './record.ts';

/**
 * Sees a person in depth: where every joint is to the side, up and towards the camera, with BlazePose (Google, Apache-2.0). It runs on
 * this computer. MoveNet finds the person first; from then on each look says itself where to look next.
 */
const N = 39, S = 256;
/** A square round the person that may be turned, so that somebody who leans or flies is upright in it. */
interface Spot3 { x: number; y: number; side: number; turn: number }
export interface Seen3 { /** Metres from the middle of the hips: right in the picture, up, towards the camera. */ p: V3[]; /** The same places in the picture. */ at: [number, number][]; sure: number[]; there: number }
export class DepthModel {
  readonly backend: string; private tf: typeof import('@tensorflow/tfjs-core'); private model: GraphModel;
  private constructor(tf: typeof import('@tensorflow/tfjs-core'), model: GraphModel) { this.tf = tf; this.model = model; this.backend = tf.getBackend(); }
  static async load(files: PoseFiles, graphics = false) { const { tf, model } = await openModel(files, graphics); return new DepthModel(tf, model); }
  async look(p: Pixels, v: Spot3): Promise<Seen3> {
    const { tf } = this, c = Math.cos(v.turn), s = Math.sin(v.turn), k = v.side / S, rgb = new Float32Array(S * S * 3), n = Math.max(1, Math.min(4, Math.round(k))); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u0 = (x + (i + 0.5) / n - S / 2) * k, w0 = (y + (j + 0.5) / n - S / 2) * k, u = Math.floor(v.x + u0 * c - w0 * s), w = Math.floor(v.y + u0 * s + w0 * c); if (u < 0 || w < 0 || u >= p.width || w >= p.height) continue; const o = (w * p.width + u) * 4, a = p.data[o + 3] / 255; r += p.data[o] * a + 210 * (1 - a); g += p.data[o + 1] * a + 210 * (1 - a); b += p.data[o + 2] * a + 210 * (1 - a); } const o = (y * S + x) * 3, q = n * n * 255; rgb[o] = r / q; rgb[o + 1] = g / q; rgb[o + 2] = b / q; }
    const input = tf.tensor4d(rgb, [1, S, S, 3], 'float32'), [a, b, d] = this.model.execute(input, ['Identity_2:0', 'Identity_4:0', 'Identity_3:0']) as import('@tensorflow/tfjs-core').Tensor[], [l, m, there] = await Promise.all([a.data(), b.data(), d.data()]); for (const t of [input, a, b, d]) t.dispose(); const sig = (x: number) => 1 / (1 + Math.exp(-x));
    return { there: there[0], sure: Array.from({ length: N }, (_, i) => Math.min(sig(l[i * 5 + 3]), sig(l[i * 5 + 4]))), at: Array.from({ length: N }, (_, i): [number, number] => { const u = (l[i * 5] - S / 2) * k, w = (l[i * 5 + 1] - S / 2) * k; return [v.x + u * c - w * s, v.y + u * s + w * c]; }), p: Array.from({ length: N }, (_, i): V3 => { const x = m[i * 3], y = m[i * 3 + 1]; return [x * c - y * s, -(x * s + y * c), -m[i * 3 + 2]]; }) };
  }
}
/** Where to look next, from two places that the model gives for this: the hips, and how far the body reaches from there and which way is up. */
const nextOf = (q: Seen3): Spot3 => { const [hx, hy] = q.at[33], [ux, uy] = q.at[34], dx = ux - hx, dy = uy - hy; return { x: hx, y: hy, side: Math.hypot(dx, dy) * 2.5, turn: Math.atan2(dx, -dy) }; };
/** Follows one person through a video, in depth. */
export class DepthFollower {
  private spot: Spot3 | null = null; private first: Follower; private model: DepthModel; constructor(model: DepthModel, finder: PoseModel) { this.model = model; this.first = new Follower(finder); }
  async see(p: Pixels): Promise<Seen3 | null> {
    if (this.spot) { const q = await this.model.look(p, this.spot); if (q.there > 0.5) { this.spot = nextOf(q); return q; } this.spot = null; }
    const flat = await this.first.see(p); if (sureness(flat) < 0.14) return null; const mean = (a: number, b: number): [number, number] => [(flat[a][0] + flat[b][0]) / 2, (flat[a][1] + flat[b][1]) / 2], h = mean(11, 12), n = mean(5, 6), far = Math.max(...flat.filter((q) => q[2] > 0.12).map((q) => Math.hypot(q[0] - h[0], q[1] - h[1]))); let v: Spot3 = { x: h[0], y: h[1], side: far * 2.6, turn: Math.atan2(n[0] - h[0], -(n[1] - h[1])) }; let q = await this.model.look(p, v); if (q.there < 0.5) return null;
    // The first square is a guess; the second look is at the right one.
    v = nextOf(q); q = await this.model.look(p, v); if (q.there < 0.5) return null; this.spot = nextOf(q); return q;
  }
}
/** What was seen, as the joints of a body that goes about in a room. `size` is that of the picture. */
export function jointsSeen(seen: (Seen3 | null)[], fps: number, size: { width: number; height: number }): Joints[] {
  const good = seen.filter((q): q is Seen3 => !!q); if (good.length < 2 || good.length < seen.length * 0.35) throw new Error('No person could be followed in this video. It works best with one whole person, from head to feet, who fills much of the picture.');
  // How large a metre is in each picture says how far away the person is.
  const F = 1.15 * Math.max(size.width, size.height), KEYS = [11, 12, 23, 24, 25, 26, 27, 28, 13, 14, 15, 16], place = (q: Seen3): V3 => { let w = 0, mx = 0, my = 0, ux = 0, uy = 0; for (const i of KEYS) { const s = q.sure[i] + 0.01; w += s; mx += q.p[i][0] * s; my += -q.p[i][1] * s; ux += q.at[i][0] * s; uy += q.at[i][1] * s; } mx /= w; my /= w; ux /= w; uy /= w; let a = 0, b = 0; for (const i of KEYS) { const s = q.sure[i] + 0.01, x = q.p[i][0] - mx, y = -q.p[i][1] - my; a += s * (x * (q.at[i][0] - ux) + y * (q.at[i][1] - uy)); b += s * (x * x + y * y); } const k = Math.max(1, a / (b || 1)); return [(ux - k * mx - size.width / 2) / k, -(uy - k * my - size.height / 2) / k, -F / k]; };
  const at = seen.map((q) => (q ? { q, h: place(q) } : null)), T = seen.length, soft = (get: (i: number) => { v: V3; w: number } | null, sec: number): V3[] => { const s = Math.max(0.35, fps * sec), R = Math.ceil(s * 5); return Array.from({ length: T }, (_, i) => { let n = 0; const o: V3 = [0, 0, 0]; for (let j = Math.max(0, i - R); j <= Math.min(T - 1, i + R); j++) { const g = get(j); if (!g) continue; const k = (Math.exp(-((j - i) ** 2) / (2 * s * s)) + 1e-6) * g.w; for (const c of [0, 1, 2]) o[c] += g.v[c] * k; n += k; } return n ? (o.map((x) => x / n) as V3) : o; }); };
  const root = soft((i) => at[i] && { v: at[i]!.h, w: 1 }, 0.05), deep = soft((i) => at[i] && { v: at[i]!.h, w: 1 }, 0.3), home = deep[0][2], long = (k: number) => ([15, 16, 27, 28, 31, 32].includes(k) ? 0.032 : 0.042), net = Array.from({ length: 33 }, (_, k) => soft((i) => at[i] && { v: at[i]!.q.p[k], w: 0.02 + at[i]!.q.sure[k] }, long(k)));
  // Places to the side and up are read best from the picture itself. How deep they lie is what the model says.
  const flat = Array.from({ length: 33 }, (_, k) => soft((i) => { const q = at[i]; if (!q) return null; const m = -q.h[2] / F; return { v: [(q.q.at[k][0] - size.width / 2) * m - q.h[0], -(q.q.at[k][1] - size.height / 2) * m - q.h[1], 0], w: 0.02 + q.q.sure[k] }; }, long(k))), LIMBS = new Set([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32]), tracks = net.map((l, k) => l.map((v, i): V3 => (LIMBS.has(k) ? [flat[k][i][0], flat[k][i][1], v[2]] : v)));
  const list = Array.from({ length: T }, (_, i): Joints => {
    const base: V3 = [root[i][0], root[i][1], deep[i][2] - home], P = (k: number) => add(tracks[k][i], base), M = (a: number, b: number) => mid(P(a), P(b)), hips = M(23, 24), sh = M(11, 12), up = unit(sub(sh, hips)), frame = (left: V3, y: V3): Turn => { const x = unit(sub(left, mul(y, dot(left, y))), [1, 0, 0]); return [x, y, cross(x, y)]; }, hipsTurn = frame(sub(P(23), P(24)), up), chestTurn = frame(sub(P(11), P(12)), up), ears = M(7, 8), look = unit(sub(P(0), ears)), hx = unit(sub(P(7), P(8))), hz0 = sub(look, mul(hx, dot(look, hx))), tilt = unit(hz0, chestTurn[2]), hy = cross(tilt, hx);
    // A nose stands a little lower than the ears when somebody looks straight on.
    const a = 0.2, z = unit(add(mul(tilt, Math.cos(a)), mul(hy, Math.sin(a)))), headTurn: Turn = [hx, cross(z, hx), z], trunk = len(sub(sh, hips)), neck = on(sh, up, trunk * 0.09), palm = (w: number, index: number, little: number): V3 => { const d = unit(sub(M(index, little), P(w))), across = sub(P(index), P(little)); return unit(sub(across, mul(d, dot(across, d))), [0, 1, 0]); };
    return { hips, neck, ribs: mid(hips, neck, 0.38), head: on(ears, headTurn[1], trunk * 0.02), hipsTurn, chestTurn, headTurn, shoulders: [P(11), P(12)], elbows: [P(13), P(14)], wrists: [P(15), P(16)], thighs: [P(23), P(24)], knees: [P(25), P(26)], ankles: [P(27), P(28)], toes: [P(31), P(32)], hold: [palm(15, 19, 17), palm(16, 20, 18)] };
  });
  return list;
}
/** Copies what a person does in a run of pictures, as the joints of a body in a room. */
export async function copyInDepth(eye: DepthFollower, pictures: AsyncIterable<Pixels>, fps: number, o: { signal?: AbortSignal; progress?: (n: number) => void } = {}): Promise<Joints[]> {
  const seen: (Seen3 | null)[] = []; let size = { width: 1, height: 1 }; for await (const p of pictures) { o.signal?.throwIfAborted(); size = { width: p.width, height: p.height }; seen.push(await eye.see(p)); o.progress?.(seen.length); if (seen.length >= fps * 30) break; } return jointsSeen(seen, fps, size);
}
