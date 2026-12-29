import type { Director } from '../director.ts';
import { named } from '../../src/engine/cels.ts';
import type { Grain, Stroke } from '../../src/engine/types.ts';
import { at as turned, drawn, way, type Coat, type P, type Parts, type Pose } from './fox.ts';

/** One shot of the film: everything in it is made with the studio's own tools, as an animator would press its buttons. */
export interface Brush { p: number[][]; size: number; color: string; grain?: Grain; tool?: Stroke['tool'] }
export interface Key { at: number; pose: Pose; /** How long the way into this pose takes. Without it, it is there at once. */ by?: number; every?: number; /** The paint on the tip of her tail. */ tip?: string; spacing?: 'even' | 'both_ends' | 'near_first' | 'near_last' }
type Any = Record<string, unknown>;
const FPS = 24;
const snap = (t: number) => Math.round(t * FPS) / FPS;
const r1 = (v: number) => Math.round(v * 10) / 10;
/** Even points along a brush stroke, pressed less where the brush comes down and leaves. */
const bristles = (b: Brush): number[][] => { const w = way(b.p, false, Math.max(6, b.size / 8)); return w.map(([x, y], i) => { const u = w.length < 2 ? 0.5 : i / (w.length - 1); return [r1(x), r1(y), r1(10 * (b.tool === 'fill' ? 1 : 0.62 + 0.38 * Math.min(1, Math.min(u, 1 - u) * 8))) / 10]; }); };
const asked = (b: Brush, points: number[][]) => ({ tool: b.tool ?? 'ink', color: b.color, size: b.size, ...(b.grain && { brush: b.grain }), points });

export class Shot {
  d: Director; name: string;
  constructor(d: Director, name: string) { this.d = d; this.name = name; }
  do = (tool: string, a: Any = {}) => this.d.do(tool, { scene: this.name, ...a });
  scene() { return this.d.h.store.project.scenes.find((s) => s.name === this.name)!; }
  layer(name: string) { return this.scene().layers.find((l) => l.name === name)!; }
  async add(effect: string, at: number, volume: number, o: Any = {}) { await this.do('add_sound', { effect, at: snap(Math.max(0, at)), volume, ...o }); }
  /** Brush strokes that are simply there. */
  async still(name: string, strokes: Brush[], o: Any = {}) { await this.do('draw', { name, x: 0, y: 0, ...o, drawings: [{ at: 0, strokes: strokes.map((b) => asked(b, b.tool === 'fill' ? b.p : bristles(b))) }] }); }
  /** Brush strokes that are painted one after another while we look, a new drawing every other frame. */
  async paint(name: string, strokes: Brush[], from: number, seconds: number, o: Any = {}) {
    const all = strokes.map((b) => ({ b, p: b.tool === 'fill' ? b.p : bristles(b) })), long = all.map(({ b, p }) => (b.tool === 'fill' ? 60 : Math.max(60, p.reduce((n, q, i) => n + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0)))), sum = long.reduce((a, b) => a + b, 0), n = Math.max(1, Math.round((seconds * FPS) / 2)), drawings: Any[] = [{ at: 0, strokes: [] }];
    for (let i = 1; i <= n; i++) { let left = (sum * i) / n; const now: Any[] = []; all.forEach(({ b, p }, k) => { if (left <= 0) return; const u = Math.min(1, left / long[k]); left -= long[k]; if (b.tool === 'fill') now.push(asked(b, p)); else now.push(asked(b, p.slice(0, Math.max(2, Math.ceil(p.length * u))))); }); drawings.push({ at: snap(from + (i - 1) * (2 / FPS)), strokes: now }); }
    if (from <= 0) drawings.shift(); await this.do('draw', { name, x: 0, y: 0, ...o, drawings });
  }
  /** The fox: her key drawings, painted with the bucket, and the drawings between them made by the studio. */
  async fox(name: string, x: number, y: number, size: number, keys: Key[], coat: Coat, o: Any & { pencil?: boolean; boil?: number; mirror?: boolean } = {}) {
    const { pencil, mirror, boil = 1.1, ...place } = o, sx = mirror ? -size : size, list: (Key & { hold?: boolean })[] = [];
    keys.forEach((k, i) => { if (i && k.by && snap(k.at - k.by) > snap(keys[i - 1].at)) list.push({ at: k.at - k.by, pose: keys[i - 1].pose, tip: keys[i - 1].tip, hold: true }); list.push(k); });
    const made = list.map((k) => drawn(k.pose, k.tip ? { ...coat, tip: k.tip } : coat)), names: string[] = [];
    for (const part of ['tail', 'far', 'body', 'head'] as (keyof Parts)[]) {
      const layer = `${name} ${part}`, own = list.map((k, i) => ({ k, i, s: made[i].parts[part], pour: made[i].pour[part], id: JSON.stringify([made[i].parts[part], made[i].pour[part].map((q) => q[2])]) })); names.push(layer);
      // A part that does not move is not drawn again. It needs its drawing once more only where a way begins.
      const used = own.filter((q, i) => { const last = own[i - 1], next = own[i + 1]; if (!last) return true; if (q.k.hold) return next.id !== q.id && last.id === q.id; return q.id !== last.id; });
      const shape = (s: Stroke) => ({ tool: pencil && s.color === coat.line && s.tool === 'ink' ? 'pencil' : s.tool, color: s.color, size: r1(s.size * size * (pencil && s.color === coat.line && s.tool === 'ink' ? 1.7 : 1)), points: Array.from({ length: s.points.length / 3 }, (_, i) => [r1(s.points[i * 3] * sx), r1(s.points[i * 3 + 1] * size), s.points[i * 3 + 2]]) });
      await this.do('draw', { name: layer, x, y, ...place, drawings: used.map((q) => ({ at: snap(q.k.at), strokes: q.s.map(shape) })) });
      for (const q of used) { const r = await this.do('paint_drawing', { layer, at: snap(q.k.at), gap: 7 * size, pour: q.pour.map(([px, py, color]) => ({ x: r1(px * sx), y: r1(py * size), color })) }); if (r.open?.length && process.env.LOUD) console.log(layer, q.k.at, JSON.stringify(r.open)); }
      for (let i = 1; i < used.length; i++) { const q = used[i], a = used[i - 1]; if (!q.k.by || q.k.hold) continue; const c = (this.layer(layer).content as { cels: Parameters<typeof named>[0] }).cels, names2 = named(c), at = (t: number) => names2.get(c.filter((z) => z.frame <= Math.round(t * FPS)).at(-1)!.id)!; const u = at(a.k.at), v = at(q.k.at); if (u === v || Math.round((q.k.at - a.k.at) * FPS) <= (q.k.every ?? 2)) continue; await this.do('make_inbetweens', { layer, from: u, to: v, every: q.k.every ?? 2, spacing: q.k.spacing ?? 'both_ends' }); }
      if (boil) await this.do('set_effects', { layer, living_lines: boil });
    }
    await this.do('link_layers', { group: { layers: names, name } }); return names;
  }
  /** Moves a layer or a group from where it was put. */
  async go(layer: string, keys: { at: number; dx?: number; dy?: number; rotation?: number; scale?: number; scale_x?: number; scale_y?: number; opacity?: number; ease?: string; arc?: number }[]) {
    const t = this.layer(layer).transform, x = t.x.value, y = t.y.value; await this.do('animate', { layer, keys: keys.map(({ dx, dy, at, ...k }) => ({ at: snap(at), ...(dx !== undefined && { x: x + dx }), ...(dy !== undefined && { y: y + dy }), ...k })) });
  }
  async camera(keys: { at: number; x?: number; y?: number; zoom?: number; shake?: number; ease?: string }[]) { await this.do('animate', { layer: 'camera', keys: keys.map((k) => ({ ease: 'inOut', ...k, at: snap(k.at) })) }); }
}
/** Words written with the pen would be nicer, but words that can be read come first. */
export const spray = (from: P, to: P, n: number, size: number, color: string, seed = 1): Brush[] => Array.from({ length: n }, (_, i) => { const r = (k: number) => { const s = Math.sin((i + 1) * 12.9898 * k + seed * 78.233) * 43758.5453; return s - Math.floor(s); }, u = (i + 0.5) / n, w = Math.sin(u * Math.PI) * 30 + 14; const x = from[0] + (to[0] - from[0]) * u + (r(1) - 0.5) * w * 2, y = from[1] + (to[1] - from[1]) * u + (r(2) - 0.5) * w * 2, q = turned([1, 0], r(3) * 360); return { p: [[x, y], [x + q[0] * size * 0.2, y + q[1] * size * 0.2]], size: size * (0.5 + r(4)), color }; });
