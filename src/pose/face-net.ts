import type { Tensor, Tensor4D } from '@tensorflow/tfjs-core';
import type { Pixels } from '../engine/cutout.ts';
import type { Seen } from '../engine/face/read.ts';
import { startTensors, type PoseFiles } from './model.ts';

/**
 * Reads a face in a picture: where it is, 478 places on it, and how far each of 52 muscles is pulled. The networks are MediaPipe's Face
 * Landmarker (Google, Apache-2.0). They run on this computer, in a browser and in Node, and no picture leaves it.
 */
interface Op { t: string; out: number; a?: number | string; b?: number | string | null; w?: string; step?: number[]; pad?: 'same' | 'valid'; then?: number; size?: number[]; by?: [number, number][]; to?: number[]; axis?: number | number[]; keep?: boolean; begin?: number[]; end?: number[]; masks?: number[]; all?: (number | string)[] }
interface Net { in: number; out: number[]; ops: Op[]; data: Record<string, { at: number; shape: number[] }> }
interface File { points: number[]; names: string[]; nets: Record<'find' | 'points' | 'shapes', Net> }
type TF = typeof import('@tensorflow/tfjs-core');

/** Small numbers of 16 bits as ordinary ones. */
function wide(b: ArrayBuffer): Float32Array { const h = new Uint16Array(b), out = new Float32Array(h.length); for (let i = 0; i < h.length; i++) { const v = h[i], s = v & 0x8000 ? -1 : 1, e = (v >> 10) & 31, f = v & 1023; out[i] = e === 0 ? s * f * 2 ** -24 : e === 31 ? s * Infinity : s * (1 + f / 1024) * 2 ** (e - 15); } return out; }
/** A square that a network looks at: its middle, its side and how far it is turned. */
interface Spot { x: number; y: number; side: number; turn: number }
const S = 256;

export class FaceModel {
  readonly names: string[]; private tf: TF; private file: File; private held = new Map<Net, Map<string, Tensor>>(); private grid: [number, number][]; private spot: Spot | null = null;
  private constructor(tf: TF, file: File, numbers: Float32Array) {
    this.tf = tf; this.file = file; this.names = file.names; for (const n of Object.values(file.nets)) this.held.set(n, new Map(Object.entries(n.data).map(([k, d]) => { const size = d.shape.reduce((a, b) => a * b, 1); return [k, tf.keep(tf.tensor(numbers.slice(d.at, d.at + size), d.shape, 'float32'))]; })));
    this.grid = [[16, 2], [8, 6]].flatMap(([n, m]) => Array.from({ length: n * n }, (_, i) => Array.from({ length: m }, (): [number, number] => [((i % n) + 0.5) / n, (Math.floor(i / n) + 0.5) / n])).flat());
  }
  static async load(files: PoseFiles, graphics = false): Promise<FaceModel> { const [tf, file, bin] = await Promise.all([startTensors(files, graphics), files.json() as Promise<File>, files.weights()]); return new FaceModel(tf, file, wide(bin)); }
  /** Runs one network. */
  private async run(net: Net, input: Float32Array, shape: number[]): Promise<Float32Array[]> {
    const { tf } = this, own = this.held.get(net)!, out = tf.tidy(() => {
      const at = new Map<number, Tensor>([[net.in, tf.tensor(input, shape, 'float32')]]), get = (k: number | string | null | undefined): Tensor => (typeof k === 'string' ? own.get(k)! : at.get(k as number)!), act = (x: Tensor, n?: number) => (n === 1 ? tf.relu(x) : n === 3 ? tf.relu6(x) : x);
      for (const o of net.ops) {
        const a = o.a === undefined ? null : get(o.a), b = o.b === undefined || o.b === null ? null : get(o.b); let r: Tensor; switch (o.t) {
          case 'CONV_2D': { const x = tf.conv2d(a as Tensor4D, get(o.w) as Tensor4D, o.step as [number, number], o.pad!); r = act(b ? tf.add(x, b) : x, o.then); break; } case 'DEPTHWISE_CONV_2D': { const x = tf.depthwiseConv2d(a as Tensor4D, get(o.w) as Tensor4D, o.step as [number, number], o.pad!); r = act(b ? tf.add(x, b) : x, o.then); break; }
          case 'ADD': r = tf.add(a!, b!); break; case 'SUB': r = tf.sub(a!, b!); break; case 'MUL': r = tf.mul(a!, b!); break; case 'DIV': r = tf.div(a!, b!); break; case 'SQUARED_DIFFERENCE': r = tf.squaredDifference(a!, b!); break; case 'NEG': r = tf.neg(a!); break; case 'SQRT': r = tf.sqrt(a!); break; case 'RSQRT': r = tf.div(1, tf.sqrt(a!)); break; case 'RELU': r = tf.relu(a!); break; case 'LOGISTIC': r = tf.sigmoid(a!); break; case 'PRELU': r = tf.prelu(a!, get(o.w)); break;
          case 'MAX_POOL_2D': r = tf.maxPool(a as Tensor4D, o.size as [number, number], o.step as [number, number], o.pad!); break; case 'PAD': r = tf.pad(a!, o.by!); break; case 'RESHAPE': r = tf.reshape(a!, o.to!); break; case 'TRANSPOSE': r = tf.transpose(a!, o.to!); break; case 'MEAN': r = tf.mean(a!, o.axis as number[], o.keep); break; case 'SUM': r = tf.sum(a!, o.axis as number[], o.keep); break; case 'CONCATENATION': r = tf.concat(o.all!.map(get), o.axis as number); break;
          case 'STRIDED_SLICE': r = tf.stridedSlice(a!, o.begin!, o.end!, o.step!, ...(o.masks as [number, number, number, number, number])); break; default: throw new Error(`The face model has a step that is not known here: ${o.t}.`);
        } at.set(o.out, r);
      } return net.out.map((k) => at.get(k)!);
    }); try { return (await Promise.all(out.map((t) => t.data()))) as Float32Array[]; } finally { for (const t of out) t.dispose(); }
  }
  /** Cuts a turned square out of a picture. */
  private cut(p: Pixels, v: Spot, n: number, low: number): Float32Array {
    const out = new Float32Array(n * n * 3), c = Math.cos(v.turn), s = Math.sin(v.turn), k = v.side / n, m = Math.max(1, Math.min(4, Math.round(k))); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = (x + (i + 0.5) / m - n / 2) * k, d = (y + (j + 0.5) / m - n / 2) * k, u = v.x + a * c - d * s - 0.5, w = v.y + a * s + d * c - 0.5, u0 = Math.floor(u), w0 = Math.floor(w), fu = u - u0, fw = w - w0; for (const [q, z, t] of [[u0, w0, (1 - fu) * (1 - fw)], [u0 + 1, w0, fu * (1 - fw)], [u0, w0 + 1, (1 - fu) * fw], [u0 + 1, w0 + 1, fu * fw]]) if (q >= 0 && z >= 0 && q < p.width && z < p.height) { const o = (z * p.width + q) * 4; r += p.data[o] * t; g += p.data[o + 1] * t; b += p.data[o + 2] * t; } } const o = (y * n + x) * 3, f = (1 - low) / (255 * m * m); out[o] = r * f + low; out[o + 1] = g * f + low; out[o + 2] = b * f + low; } return out;
  }
  /** Looks for the largest face in a whole picture. */
  private async find(p: Pixels): Promise<Spot | null> {
    const side = Math.max(p.width, p.height), v: Spot = { x: p.width / 2, y: p.height / 2, side, turn: 0 }, [box, sure] = await this.run(this.file.nets.find, this.cut(p, v, 128, -1), [1, 128, 128, 3]); let best = -1, top = 0; for (let i = 0; i < 896; i++) { const c = 1 / (1 + Math.exp(-clampTo(sure[i], 100))); if (c < 0.5) continue; const size = (box[i * 16 + 2] / 128) * (0.5 + c * 0.5); if (size > top) { top = size; best = i; } } if (best < 0) return null;
    const [ax, ay] = this.grid[best], q = (n: number, a: number) => (box[best * 16 + n] / 128 + a - 0.5) * side, cx = q(0, ax) + v.x, cy = q(1, ay) + v.y, w = (box[best * 16 + 2] / 128) * side, h = (box[best * 16 + 3] / 128) * side, ex = q(6, ax) - q(4, ax), ey = q(7, ay) - q(5, ay); return { x: cx, y: cy, side: Math.max(w, h) * 1.5, turn: Math.atan2(ey, ex) };
  }
  /** Reads the face in a picture. In a video it stays with the same face; `fresh` looks everywhere again. */
  async see(p: Pixels, fresh = false): Promise<Seen | null> {
    if (fresh) this.spot = null; for (let go = 0; go < 2; go++) {
      const known = !!this.spot, v = this.spot ?? (await this.find(p)); if (!v) return null; const [l, there] = await this.run(this.file.nets.points, this.cut(p, v, S, 0), [1, S, S, 3]); if (there[0] < 0.5) { this.spot = null; if (known) continue; return null; }
      const c = Math.cos(v.turn), s = Math.sin(v.turn), k = v.side / S, at = Array.from({ length: 478 }, (_, i): [number, number, number] => { const a = (l[i * 3] - S / 2) * k, b = (l[i * 3 + 1] - S / 2) * k; return [v.x + a * c - b * s, v.y + a * s + b * c, l[i * 3 + 2] * k]; }), input = new Float32Array(this.file.points.length * 2); this.file.points.forEach((q, i) => { input[i * 2] = at[q][0]; input[i * 2 + 1] = at[q][1]; });
      const [pull] = await this.run(this.file.nets.shapes, input, [1, this.file.points.length, 2]); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const turn = Math.atan2(at[263][1] - at[33][1], at[263][0] - at[33][0]), ct = Math.cos(-turn), st = Math.sin(-turn); for (const [x, y] of at) { const a = x * ct - y * st, b = x * st + y * ct; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; } const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; this.spot = { x: mx * ct + my * st, y: -mx * st + my * ct, side: Math.max(x1 - x0, y1 - y0) * 1.5, turn };
      return { at, pull: Object.fromEntries(this.names.map((n, i) => [n, pull[i]])) };
    } return null;
  }
}
const clampTo = (v: number, m: number) => Math.max(-m, Math.min(m, v));
