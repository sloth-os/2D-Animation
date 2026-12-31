import type { Mark } from '../space/paint.ts';
import type { V2 } from './skull.ts';

/** Takes down a drawing as plain areas and lines, so that a head can be put on a canvas, stand in a scene with a camera, or be handed to an animator. */
export class Pad {
  readonly marks: Mark[] = []; private who?: string;
  constructor(who?: string) { this.who = who; }
  private put(m: Mark) { this.marks.push(this.who ? { ...m, who: this.who } : m); }
  fill(p: V2[] | V2[][], color: string, alpha = 1) { const polys = (typeof p[0]?.[0] === 'number' ? [p as V2[]] : (p as V2[][])).filter((q) => q.length > 2); if (polys.length && alpha > 0.004) this.put({ polys, color, ...(alpha < 0.996 && { alpha }) }); }
  /** Areas that are one thing, with a line round all of them together. */
  rim(polys: V2[][], color: string, ink: string, size: number) { const p = polys.filter((q) => q.length > 2); if (p.length) this.put({ polys: p, color, rim: { color: ink, size } }); }
  line(p: V2[], size: number, color: string, alpha = 1, shut = false) { if (p.length > 1 && alpha > 0.004) this.put({ line: shut ? [...p, p[0]] : p, size, color, ...(alpha < 0.996 && { alpha }) }); }
  /** A line that swells and thins as a brush makes it: `w` is its width at each place, from 0 to 1 along it. */
  brush(p: V2[], w: (t: number) => number, color: string, alpha = 1) { if (p.length < 2) return; const l: V2[] = [], r: V2[] = []; for (let i = 0; i < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, h = w(i / (p.length - 1)) / 2; l.push([p[i][0] - (dy / d) * h, p[i][1] + (dx / d) * h]); r.push([p[i][0] + (dy / d) * h, p[i][1] - (dx / d) * h]); } this.fill([...l, ...r.reverse()], color, alpha); }
  /** A colour that fades away from one height to another. */
  fade(p: V2[], color: string, from: number, to: number) { if (p.length > 2) this.put({ polys: [p], color, soft: [from, to] }); }
}
export const oval = (x: number, y: number, rx: number, ry = rx, turn = 0, n = 20): V2[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a) * rx, s = Math.sin(a) * ry; return [x + c * Math.cos(turn) - s * Math.sin(turn), y + c * Math.sin(turn) + s * Math.cos(turn)]; });
/** Points along a curve with two handles, one after another: start, then three places for each piece. */
export const bent = (p: number[], n = 9): V2[] => { const out: V2[] = [[p[0], p[1]]]; for (let i = 2; i + 5 < p.length + 1; i += 6) { const [ax, ay] = out[out.length - 1], [bx, by, cx, cy, dx, dy] = p.slice(i, i + 6); for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; out.push([a * ax + b * bx + c * cx + d * dx, a * ay + b * by + c * cy + d * dy]); } } return out; };
/** A shape in its own small measure, put down somewhere: moved, turned and made as big as `k`. */
export const laid = (p: V2[], x: number, y: number, k: number, turn = 0): V2[] => { const c = Math.cos(turn) * k, s = Math.sin(turn) * k; return p.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]); };
