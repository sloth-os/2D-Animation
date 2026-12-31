import type { GraphModel } from '@tensorflow/tfjs-converter';
import type { Pixels } from '../engine/cutout.ts';
import { SPOTS, type Spot } from '../engine/rig/find.ts';

/**
 * Finds the joints of a person, or of a drawn figure that stands like one, with MoveNet Thunder (Google, Apache-2.0).
 * It runs on this computer, in a browser and in Node. Nothing is sent anywhere, and nothing is loaded until it is first asked.
 */
export const SIDE = 256;
export interface PoseFiles { json(): Promise<unknown>; weights(): Promise<ArrayBuffer>; /** Where the WebAssembly files are. */ wasm: string | Record<string, string> }
/** Which part of a picture the model looks at, in its pixels. It is squeezed into a square. */
export interface View { x: number; y: number; width: number; height: number; flip?: boolean }

const MIRROR = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];
/** Is there a real graphics card? Where the processor only plays one, it finds joints faster without. */
function drawsFast(): boolean {
  try { const g = document.createElement('canvas').getContext('webgl2'), info = g?.getExtension('WEBGL_debug_renderer_info'); if (!g) return false; const name = String(g.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name); } catch { return false; }
}
/** Gets the graphics card or the processor of this computer ready to run a model. */
export async function startTensors(files: Pick<PoseFiles, 'wasm'>, graphics = false): Promise<typeof import('@tensorflow/tfjs-core')> {
  const [tf, { setWasmPaths }] = await Promise.all([import('@tensorflow/tfjs-core'), import('@tensorflow/tfjs-backend-wasm')]);
  let ready = false;
  // The graphics card is several times faster, which counts for videos. Where there is none, the processor does it.
  if (graphics && drawsFast()) try { await import('@tensorflow/tfjs-backend-webgl'); ready = await tf.setBackend('webgl'); if (ready) await tf.ready(); } catch { ready = false; }
  if (!ready) { setWasmPaths(files.wasm as string); if (!(await tf.setBackend('wasm'))) throw new Error('This browser cannot run the pose model.'); await tf.ready(); } return tf;
}
/** Opens a model that looks at pictures, on the graphics card or the processor of this computer. */
export async function openModel(files: PoseFiles, graphics = false): Promise<{ tf: typeof import('@tensorflow/tfjs-core'); model: GraphModel }> {
  const [tf, { loadGraphModel }] = await Promise.all([startTensors(files, graphics), import('@tensorflow/tfjs-converter')]);
  const [json, weightData] = await Promise.all([files.json() as Promise<{ modelTopology: object; weightsManifest: { weights: never[] }[]; format: string; signature: object }>, files.weights()]);
  return { tf, model: await loadGraphModel({ load: async () => ({ modelTopology: json.modelTopology, weightSpecs: json.weightsManifest.flatMap((w) => w.weights), weightData, format: json.format, signature: json.signature }) as never }) };
  }
export class PoseModel {
  readonly backend: string; private tf: typeof import('@tensorflow/tfjs-core'); private model: GraphModel;
  private constructor(tf: typeof import('@tensorflow/tfjs-core'), model: GraphModel) { this.tf = tf; this.model = model; this.backend = tf.getBackend(); }

  static async load(files: PoseFiles, graphics = false): Promise<PoseModel> { const { tf, model } = await openModel(files, graphics); return new PoseModel(tf, model); }
  /** Looks at one square of 256 by 256 dots, red, green and blue. Places come back as 0 to 1 across the square. */
  async look(rgb: Int32Array): Promise<Spot[]> {
    const { tf } = this, input = tf.tensor4d(rgb, [1, SIDE, SIDE, 3], 'int32'), out = this.model.execute(input) as import('@tensorflow/tfjs-core').Tensor, v = await out.data(); input.dispose(); out.dispose();
    return SPOTS.map((_, i) => [v[i * 3 + 1], v[i * 3], v[i * 3 + 2]] as Spot);
  }
  /** Looks at part of a picture. */
  async view(p: Pixels, view: View): Promise<Spot[]> {
    const spots = await this.look(square(p, view)); if (view.flip) { const f = MIRROR.map((j) => [1 - spots[j][0], spots[j][1], spots[j][2]] as Spot); return f.map(([x, y, s]) => [view.x + x * view.width, view.y + y * view.height, s]); }
    return spots.map(([x, y, s]) => [view.x + x * view.width, view.y + y * view.height, s]);
  }
  /**
   * Looks at a drawing several times: as it is, mirrored, squeezed until a stout figure has the build of a person, and without the
   * top of a very large head. A person is what the model knows. What the surest looks agree on counts.
   */
  async figure(p: Pixels): Promise<Spot[]> {
    const small = reduced(p, 512), k = p.width / small.width, box = filled(small), side = Math.max(box.width, box.height) * 1.12, cx = box.x + box.width / 2, cy = box.y + box.height / 2, looks: Spot[][] = [], stout = box.width / box.height;
    const look = async (squeeze: number, from: number) => { const high = side * (1 - from), top = cy - side / 2 + side * from; for (const flip of [false, true]) looks.push(await this.view(small, { x: cx - high / squeeze / 2, y: top, width: high / squeeze, height: high, flip })); };
    for (const q of stout > 0.6 ? [1, 0.8, 0.65, 0.5] : [1, 0.8]) await look(q, 0); await look(stout > 0.6 ? 0.7 : 1, 0.24);
    return agree(looks, box.height).map(([x, y, sure]) => [x * k, y * k, sure]);
  }
}
const LIMB_SPOTS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
/** How sure a look is of the body as a whole. */
export const sureness = (l: Spot[]) => LIMB_SPOTS.reduce((n, i) => n + l[i][2], 0) / LIMB_SPOTS.length;
/** What several looks at one figure say together. A look that took left for right is turned round first, and the surest looks weigh most. */
export function agree(looks: Spot[][], size: number): Spot[] {
  const by = looks.map((l) => ({ l, s: sureness(l) })).sort((a, b) => b.s - a.s), best = by[0].l, off = (l: Spot[]) => LIMB_SPOTS.reduce((n, i) => n + Math.min(size * 0.3, Math.hypot(l[i][0] - best[i][0], l[i][1] - best[i][1])), 0), R = size * 0.06;
  const all = by.map(({ l, s }) => { const turned = MIRROR.map((j) => l[j]); return { l: off(turned) < off(l) * 0.8 ? turned : l, w: s ** 2 + 1e-6 }; });
  return SPOTS.map((_, j) => {
    const pull = (a: Spot, b: Spot) => Math.exp(-(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) / R ** 2)); let top = all[0].l[j], most = -1; for (const a of all) { const n = all.reduce((t, b) => t + b.w * b.l[j][2] * pull(a.l[j], b.l[j]), 0); if (n > most) { most = n; top = a.l[j]; } }
    let x = 0, y = 0, w = 0, sure = 0; for (const b of all) { const q = b.w * (b.l[j][2] + 1e-3) * pull(top, b.l[j]); x += b.l[j][0] * q; y += b.l[j][1] * q; w += q; sure = Math.max(sure, b.l[j][2] * pull(top, b.l[j])); } return [x / w, y / w, sure];
  });
}
/** The part of a picture that is not clear. */
export function filled({ data, width, height }: Pixels): View { let l = width, r = -1, t = height, b = -1; for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 40) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } return r < 0 ? { x: 0, y: 0, width, height } : { x: l, y: t, width: r + 1 - l, height: b + 1 - t }; }
/** A smaller copy, so that looking many times is quick. */
export function reduced(p: Pixels, most: number): Pixels {
  const n = Math.ceil(Math.max(p.width, p.height) / most); if (n < 2) return p; const width = Math.ceil(p.width / n), height = Math.ceil(p.height / n), data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { let r = 0, g = 0, b = 0, a = 0, c = 0; for (let v = y * n; v < Math.min(p.height, y * n + n); v++) for (let u = x * n; u < Math.min(p.width, x * n + n); u++) { const i = (v * p.width + u) * 4, q = p.data[i + 3]; r += p.data[i] * q; g += p.data[i + 1] * q; b += p.data[i + 2] * q; a += q; c++; } const i = (y * width + x) * 4; if (a) { data[i] = r / a; data[i + 1] = g / a; data[i + 2] = b / a; data[i + 3] = a / c; } }
  return { data, width, height };
}
/** Part of a picture as a square for the model, on plain grey where it is clear or beyond its edge. */
export function square(p: Pixels, v: View): Int32Array {
  const out = new Int32Array(SIDE * SIDE * 3), sx = v.width / SIDE, sy = v.height / SIDE, nx = Math.max(1, Math.min(6, Math.round(sx))), ny = Math.max(1, Math.min(6, Math.round(sy)));
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    let r = 0, g = 0, b = 0; for (let q = 0; q < ny; q++) for (let o = 0; o < nx; o++) { const u = Math.floor(v.x + (x + (o + 0.5) / nx) * sx), w = Math.floor(v.y + (y + (q + 0.5) / ny) * sy); if (u < 0 || w < 0 || u >= p.width || w >= p.height) { r += 205; g += 210; b += 218; continue; } const i = (w * p.width + u) * 4, a = p.data[i + 3] / 255; r += p.data[i] * a + 205 * (1 - a); g += p.data[i + 1] * a + 210 * (1 - a); b += p.data[i + 2] * a + 218 * (1 - a); }
    const i = (y * SIDE + (v.flip ? SIDE - 1 - x : x)) * 3, n = nx * ny; out[i] = r / n; out[i + 1] = g / n; out[i + 2] = b / n;
  }
  return out;
}
