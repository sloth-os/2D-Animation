import { clamp, lerp } from '../anim.ts';
import type { Look } from './look.ts';
import { mouthForm, type MouthForm } from './forms.ts';

export type V3 = [number, number, number];
export type V2 = [number, number];
/** How a head is built. Each is 0 for an ordinary one, -1 to 1. */
export interface Bones { /** Broad or narrow. */ wide: number; /** A strong jaw, or a fine one. */ jaw: number; /** A long chin, or a short one. */ chin: number; /** Round cheeks, or hollow ones. */ cheeks: number; /** How far the back of the head stands out. */ back: number }
export const NOSES = { button: { long: 0.052, high: -0.145, wide: 0.05, up: 0.35, ridge: 0.25 }, straight: { long: 0.085, high: -0.165, wide: 0.044, up: 0, ridge: 0.7 }, long: { long: 0.125, high: -0.19, wide: 0.046, up: -0.12, ridge: 0.85 }, hook: { long: 0.118, high: -0.185, wide: 0.05, up: -0.3, ridge: 1.15 }, wide: { long: 0.075, high: -0.16, wide: 0.075, up: 0.1, ridge: 0.45 } } as const;
export type Nose = keyof typeof NOSES;
/** An animal has a snout in place of a nose: how far it stands out and how broad it is. */
export interface Snout { long: number; wide: number; high: number }
export interface Skull { bones: Bones; nose: Nose; snout?: Snout; /** Middle of the mouth, half its width at rest. */ mouth: { y: number; half: number }; eye: { x: number; y: number; half: number } }

/** Heights over the skull with how wide it is there, how far the face stands out and how far the back does. The chin is at -0.5, the crown at 0.5. */
const ROWS: [number, number, number, number][] = [[-0.5, 0.055, 0.262, -0.17], [-0.475, 0.118, 0.292, -0.13], [-0.43, 0.19, 0.305, -0.05], [-0.36, 0.258, 0.31, 0.05], [-0.27, 0.312, 0.314, 0.17], [-0.17, 0.35, 0.318, 0.28], [-0.05, 0.372, 0.312, 0.37], [0.06, 0.382, 0.33, 0.42], [0.17, 0.38, 0.345, 0.44], [0.28, 0.352, 0.32, 0.42], [0.38, 0.288, 0.255, 0.345], [0.45, 0.2, 0.17, 0.24], [0.485, 0.115, 0.095, 0.14], [0.5, 0.004, 0.004, 0.004]];
function row(y: number, c: 1 | 2 | 3): number { const n = ROWS.length; let i = 0; while (i < n - 2 && ROWS[i + 1][0] < y) i++; const a = ROWS[Math.max(0, i - 1)], b = ROWS[i], d = ROWS[i + 1], e = ROWS[Math.min(n - 1, i + 2)], h = d[0] - b[0], t = clamp((y - b[0]) / h, 0, 1), m0 = i ? (d[c] - a[c]) / (d[0] - a[0]) : (d[c] - b[c]) / h, m1 = i < n - 2 ? (e[c] - b[c]) / (e[0] - b[0]) : (d[c] - b[c]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[c] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * d[c] + (t3 - t2) * h * m1; }
/** The chin lies well before the ears, so the rows down there have their middle further to the front. */
const centre = (y: number) => 0.2 * clamp((-0.25 - y) / 0.25, 0, 1) ** 1.7;
const soft = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, bump = (v: number, w: number) => { const q = v / w, e = q * q; return e > 30 ? 0 : Math.exp(-e); };

/** The skin of a head with a face on it, as a body that can be seen from every side. */
export class Face3 {
  readonly s: Skull; readonly l: Look; readonly m: MouthForm; private drop: number; private side: number; private kept = new Map<number, [number, number, number]>();
  constructor(s: Skull, l: Look) { this.s = s; this.l = l; this.m = mouthForm(l); this.drop = this.m.chin * 0.105; this.side = l.slide * 0.045; }
  /** How far a height goes down when the jaw opens. */
  private lower(y: number) { return this.s.bones.chin * 0.055 * soft(-0.2, -0.5, y) + this.drop * soft(-0.25, -0.44, y) - (this.l.press * 0.006 + Math.max(0, -this.l.jaw) * 0.02) * soft(-0.3, -0.44, y); }
  private rows(y: number): [number, number, number] {
    const q = Math.round(y * 2000), had = this.kept.get(q); if (had) return had; const { bones: b } = this.s, l = this.l, jaw = soft(-0.12, -0.42, y) * soft(-0.52, -0.46, y), cheek = bump(y + 0.2, 0.11), grin = Math.max(0, l.smile) * bump(y + 0.19, 0.08) * 0.012;
    const w = row(y, 1) * (1 + b.wide * (b.wide > 0 ? 0.2 : 0.12)) + b.jaw * 0.055 * jaw + b.cheeks * 0.03 * cheek + l.puff * 0.055 * bump(y + 0.27, 0.1) + grin - 0.012 * this.m.chin * jaw, f = row(y, 2) + b.chin * 0.03 * bump(y + 0.45, 0.05) + l.puff * 0.012 * cheek, k = row(y, 3) * (1 + b.back * 0.14); const out: [number, number, number] = [Math.max(0.003, w), f, k]; this.kept.set(q, out); return out;
  }
  /** How far the face stands out at a place of its front. */
  front(x: number, y: number): number {
    const [w, f] = this.rows(y), { s, l, m } = this, sn = clamp(x / w, -0.999, 0.999), ax = Math.abs(x), flat = Math.sqrt(1 - sn * sn) ** 0.86, c = centre(y); let z = c + (f - c) * flat;
    // The hollow of the eyes, the ridge over them, the cheeks and the chin.
    const eyes = bump(y - s.eye.y, 0.06), ridges = bump(y - 0.085, 0.04), cheeks = bump(y + 0.14 - 0.03 * Math.max(0, l.smile), 0.065), chin = bump(y + 0.452, 0.034); if (eyes) z -= 0.024 * bump(ax - s.eye.x * 0.95, 0.075) * eyes; if (ridges) z += 0.016 * bump(ax - 0.1, 0.11) * ridges; if (cheeks) z += (0.012 + 0.014 * Math.max(0, l.smile) + 0.012 * l.squint) * bump(ax - 0.19, 0.075) * cheeks; if (chin) z += 0.02 * bump(x, 0.075) * chin;
    if (s.snout) { const q = s.snout, up = bump(y - q.high, y > q.high ? 0.085 : 0.12), a = bump(ax, q.wide) * up; z += q.long * a; }
    else if (y < 0.05 && ax < NOSES[s.nose].wide * 8) { const n = NOSES[s.nose], y1 = n.high, t = clamp((0.05 - y) / (0.05 - y1), 0, 1), ridge = t ** lerp(2.4, 1.05, clamp(n.ridge, 0, 1)) + (n.ridge > 1 ? 0.35 * bump(t - 0.5, 0.2) : 0), under = y < y1 ? soft(y1 - 0.034 - 0.012 * Math.max(0, n.up), y1, y) : 1; z += n.long * ridge * under * bump(x, n.wide * (0.62 + 0.55 * t)) + 0.014 * bump(ax - n.wide * 0.95, 0.018) * bump(y - y1, 0.02); }
    // Lips, and the opening between them.
    const h = s.mouth.half, u = (x - m.x * h) / (h * m.wide), v = (s.mouth.y - y) / h; if (Math.abs(u) < 1.25 && v > -1.2 && v < 2.4) { const e = Math.max(0, 1 - Math.min(1, Math.abs(u)) ** 2), t = m.top(u), b = m.low(u), out = 0.013 + 0.032 * l.round + 0.014 * Math.max(0, -l.wide); z += out * e * (0.8 * m.upperLip * bump(v - (t - 0.13), 0.17) + m.lowerLip * bump(v - (b + 0.17), 0.2)) - 0.013 * e * l.press * bump(v - t, 0.2); if (m.gap && v > t && v < b) z -= 0.07 * e * Math.min(1, (v - t) / 0.12, (b - v) / 0.12); }
    return z;
  }
  /** A place of the head, by the angle from its front and its height. */
  at(deg: number, y: number, grow = 1): V3 { const r = (deg * Math.PI) / 180, [w, , b] = this.rows(y), x = w * Math.sin(r), c = Math.cos(r), m = centre(y), z = c >= 0 ? this.front(x, y) : m + (b + m) * c; return [x * grow + this.side * soft(-0.25, -0.44, y), (y + 0.02) * grow - 0.02 - this.lower(y), z * grow]; }
  /** A place on the front, for something drawn on it. It goes with the jaw when `jaw` is on. */
  on(x: number, y: number, out = 0, jaw = false): V3 { let y0 = y; if (!jaw) for (let i = 0; i < 3; i++) y0 = y + this.lower(y0); const [w] = this.rows(clamp(y0, -0.5, 0.5)), q = clamp(x, -w * 0.995, w * 0.995); return [q + this.side * soft(-0.25, -0.44, y0), jaw ? y - this.lower(y) : y, this.front(q, clamp(y0, -0.5, 0.5)) + out]; }
}

const RAD = Math.PI / 180;
/** Where a head is seen from: how its own three ways (to its left, up, forward) lie in the picture (right, up, to us). */
export class Eye3 {
  /** Degrees that it is turned away from us and that it nods, before it leans over. */ readonly yaw: number; readonly pitch: number; readonly roll: number; private m: V3[]; private a: [number, number]; private near: number;
  constructor(ways: [V3, V3, V3], near = 0.1) {
    const [, up] = ways, roll = Math.hypot(up[0], up[1]) < 0.05 ? 0 : Math.atan2(up[0], up[1]), c = Math.cos(roll), s = Math.sin(roll), back = ([x, y, z]: V3): V3 => [x * c - y * s, x * s + y * c, z]; this.m = ways.map(back); const f = this.m[2]; this.roll = roll / RAD; this.a = [s, c]; this.yaw = Math.atan2(f[0], Math.abs(f[2]) < 1e-9 && Math.abs(f[0]) < 1e-9 ? 1 : f[2]) / RAD; this.pitch = Math.asin(clamp(-f[1], -1, 1)) / RAD; this.near = near;
  }
  static of(yaw: number, pitch: number, roll: number): Eye3 { const s = Math.sin(yaw * RAD), c = Math.cos(yaw * RAD), sp = Math.sin(pitch * RAD), cp = Math.cos(pitch * RAD), sr = Math.sin(roll * RAD), cr = Math.cos(roll * RAD), lean = ([x, y, z]: V3): V3 => [x * cr + y * sr, y * cr - x * sr, z]; return new Eye3([lean([c, s * sp, -s * cp]), lean([0, cp, sp]), lean([s, -c * sp, c * cp])]); }
  /** Turned about the top of the neck, before it leans over. The third number is how near it is. */
  turn([x, y, z]: V3): V3 { const [a, b, c] = this.m, z0 = z + 0.06, y0 = y + 0.4, X = x * a[0] + y0 * b[0] + z0 * c[0], Y = x * a[1] + y0 * b[1] + z0 * c[1], Z = x * a[2] + y0 * b[2] + z0 * c[2], k = 1 + Z * this.near; return [X * k, Y * k - 0.4, Z]; }
  lean([x, y]: readonly number[]): V2 { const [s, c] = this.a, y0 = y + 0.4; return [x * c + y0 * s, -(y0 * c - x * s) + 0.4]; }
  see(p: V3): V2 { return this.lean(this.turn(p)); }
}

/** The outline of a body seen from somewhere, from its rows of places: the left and the right edge at each height. */
export function outlineOf(grid: V3[][], steps = 150): V2[] {
  let lo = 1e9, hi = -1e9; for (const r of grid) for (const p of r) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; } const n = steps, h = (hi - lo) / n, l = new Float64Array(n + 1).fill(1e9), r = new Float64Array(n + 1).fill(-1e9);
  const edge = (a: V3, b: V3) => { if (a[1] > b[1]) { const t = a; a = b; b = t; } const i0 = Math.ceil((a[1] - lo) / h - 1e-9), i1 = Math.floor((b[1] - lo) / h + 1e-9); for (let i = Math.max(0, i0); i <= Math.min(n, i1); i++) { const y = lo + i * h, t = b[1] - a[1] < 1e-9 ? 0 : (y - a[1]) / (b[1] - a[1]), x = a[0] + (b[0] - a[0]) * clamp(t, 0, 1); if (x < l[i]) l[i] = x; if (x > r[i]) r[i] = x; } if (b[1] - a[1] < 1e-9) return; };
  for (let j = 0; j < grid.length; j++) { const a = grid[j], b = grid[j + 1]; for (let i = 0; i < a.length; i++) { edge(a[i], a[(i + 1) % a.length]); if (b) { edge(a[i], b[i]); edge(a[i], b[(i + 1) % a.length]); } } } const right: V2[] = [], left: V2[] = []; for (let i = 0; i <= n; i++) if (l[i] <= r[i]) { right.push([r[i], lo + i * h]); left.push([l[i], lo + i * h]); } return [...right.reverse(), ...left];
}
