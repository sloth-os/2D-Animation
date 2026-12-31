import { renderScene, textFont, type Resources } from '../render.ts';
import type { Layer, Project, Scene } from '../types.ts';
import { rings } from './draw.ts';
import { area, type V } from './shape.ts';

/** The true outline of a layer: it is drawn by itself, and the edge of what can be seen is followed. So a letter O rolls and an L lies on its side. */
function thinned(p: V[], eps: number): V[] {
  const keep = new Uint8Array(p.length), go = (a: number, b: number) => { let far = 0, at = -1; const [x, y] = p[a], dx = p[b][0] - x, dy = p[b][1] - y, l = Math.hypot(dx, dy) || 1e-9; for (let i = a + 1; i < b; i++) { const d = l < 1e-6 ? Math.hypot(p[i][0] - x, p[i][1] - y) : Math.abs((p[i][0] - x) * dy - (p[i][1] - y) * dx) / l; if (d > far) { far = d; at = i; } } if (far > eps) { keep[at] = 1; go(a, at); go(at, b); } };
  let half = 0, most = 0; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > most) { most = d; half = i; } } keep[0] = keep[half] = 1; const q = [...p, p[0]]; p = q; go(0, half); go(half, q.length - 1); return q.slice(0, -1).filter((_, i) => keep[i]);
}
/** Every ring round what a layer shows, the holes too, in its own dots: the largest comes first. */
export function contours(project: Project, scene: Scene, layer: Layer, frame: number, res: Resources, detail = 0.008, points = 48): V[][] {
  const W = project.width, H = project.height, flat = { value: 0, keys: [] }, one = { value: 1, keys: [] }, alone: Layer = { ...layer, id: 'alone', parent: undefined, rides: undefined, held: undefined, mask: undefined, start: 0, end: null, visible: true, motion: undefined, transform: { ...layer.transform, x: { value: W / 2, keys: [] }, y: { value: H / 2, keys: [] }, scaleX: one, scaleY: one, rotation: flat, opacity: one } } as Layer;
  const view: Scene = { ...scene, layers: [alone] }, p: Project = { ...project, scenes: [view] }, small = Math.min(1, 960 / W), draw = (k: number) => { const w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), c = res.createCanvas(w, h); renderScene(c.ctx, p, 0, Math.max(0, frame - layer.start), res, { scale: k, transparent: true, ignoreCamera: true, only: { layer: 'alone', bare: true } }); return { w, h, d: c.ctx.getImageData(0, 0, w, h).data }; };
  let k = small, g = draw(k), l = g.w, t = g.h, r = -1, b = -1; const see = () => { l = g.w; t = g.h; r = b = -1; for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.d[(y * g.w + x) * 4 + 3] > 60) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } }; see(); if (r < 0) return [];
  if (Math.max(r - l, b - t) < 70 && k < 1) { k = 1; g = draw(k); see(); if (r < 0) return []; }
  const w = r - l + 5, h = b - t + 5, f = new Float32Array(w * h); for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) f[(y - t + 2) * w + x - l + 2] = g.d[(y * g.w + x) * 4 + 3];
  const all: V[][] = []; for (const q of rings(f, w, h, 110)) { const v: V[] = []; for (let i = 0; i + 1 < q.length; i += 2) v.push([(q[i] + l - 2 + 0.5) / k - W / 2, (q[i + 1] + t - 2 + 0.5) / k - H / 2]); if (v.length > 2) all.push(v); } const size = Math.max(r - l, b - t) / k, most = Math.max(...all.map((v) => Math.abs(area(v))), 0);
  return all.sort((a, z) => Math.abs(area(z)) - Math.abs(area(a))).filter((v) => Math.abs(area(v)) > Math.max(1, most * 0.002)).map((v) => { let out = thinned(v, size * detail); for (let e = detail; out.length > points && e < 0.1; ) { e *= 1.4; out = thinned(v, size * e); } return out; }).filter((v) => v.length > 2);
}
/** The largest ring round what a layer shows, or null when it shows nothing. */
export function silhouette(project: Project, scene: Scene, layer: Layer, frame: number, res: Resources, detail = 0.008): V[] | null { return contours(project, scene, layer, frame, res, detail)[0] ?? null; }
/** Where each letter of a line stands: the middle of it from the middle of the layer, and how wide it is. */
export function lettersOf(layer: Layer, res: Resources): { x: number; wide: number }[] | null {
  const c = layer.content; if (c.type !== 'text' || c.text.includes('\n') || c.width) return null; const { ctx } = res.createCanvas(8, 8); ctx.font = textFont(c); const w = (s: string) => ctx.measureText(s).width, all = w(c.text), from = c.align === 'center' ? -all / 2 : c.align === 'right' ? -all : 0; if (!(all > 0)) return null; let n = 0; const out = [...c.text].map((ch) => { const a = w(c.text.slice(0, n)); n += ch.length; const b = w(c.text.slice(0, n)); return { x: from + (a + b) / 2, wide: b - a }; }); return out;
}
