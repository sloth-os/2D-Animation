import { clamp } from '../anim.ts';
import { mix } from '../motion/theme.ts';
import type { Light } from '../space/paint.ts';
import { dot, hull, sub, unit, type Eye, type V2, type V3 } from '../space/vec.ts';
import { common } from './shape.ts';

/** How somebody is lit: a second, darker flat colour on the side away from the light, and if wanted a thin bright edge towards it. */
export interface CelLit { /** How dark the shade is, 0 to 1. */ shade: number; /** The colour of a bright edge, and how strong it is. */ rim?: { color: string; much: number } }
/** The light as it falls in the picture on one figure. */
export interface Sun { /** Where shade lies, as a way in the picture. */ way: V2; /** How wide shade lies on something large, in dots. */ deep: number; /** How wide the bright edge is. */ edge: number; tone: (color: string, flesh?: boolean) => string; bright: ((color: string) => string) | null }

const times = (a: string, b: string) => '#' + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) * parseInt(b.slice(i, i + 2), 16)) / 255).toString(16).padStart(2, '0')).join('');
/** `tall` is the height of the head in metres. */
export function sunOn(lit: CelLit | undefined, l: Light, e: Eye, at: V3, tall: number): Sun | null {
  if (!lit || (lit.shade <= 0.01 && !lit.rim)) return null; const x = -dot(l.to, e.turn[0]), y = dot(l.to, e.turn[1]), k = Math.hypot(x, y), view = unit(sub(e.at, at)), behind = clamp(-dot(l.to, view), 0, 1), z = Math.max(0.2, dot(sub(at, e.at), e.turn[2])), px = (tall * e.far) / z;
  const tint = mix('#ffffff', l.shade, clamp(lit.shade * (0.42 + 0.5 * l.deep), 0, 0.85)), rim = lit.rim;
  return { way: k < 0.02 ? [0, 1] : [x / k, y / k], deep: lit.shade <= 0.01 ? 0 : px * (0.05 + 0.07 * k + 0.1 * behind), edge: px * (0.012 + 0.02 * behind), tone: (c, flesh) => { if (c[0] !== '#') return c; const t = times(c, tint); return flesh ? mix(t, '#e8785e', 0.3) : t; }, bright: rim && rim.much > 0.01 ? (c) => (c[0] === '#' ? mix(c, rim.color, clamp(rim.much * (0.55 + 0.45 * behind), 0, 1)) : c) : null };
}

/** The part of a shape along its side towards `way`, as wide as `deep`, never more than a share of it, and narrow where the side turns away. */
export function crescent(p: V2[], way: V2, deep: number, most = 0.42, keep?: (v: V2) => boolean): V2[][] {
  const q = p.filter((v, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(v[0] - b[0], v[1] - b[1]) > 0.05; }), n = q.length; if (n < 6 || deep < 0.5) return [];
  let area = 0; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; } const s = area > 0 ? 1 : -1, at = (i: number) => q[((i % n) + n) % n];
  let w = q.map((_, i) => { const a = at(i - 2), b = at(i + 2), dx = b[0] - a[0], dy = b[1] - a[1], k = Math.hypot(dx, dy) || 1, f = ((dy * way[0] - dx * way[1]) / k) * s; return f <= 0 || (keep && !keep(q[i])) ? 0 : Math.sqrt(Math.min(1, f * 1.15)); });
  if (!w.some((x) => x > 0)) return []; for (let r = 0; r < 2; r++) w = w.map((x, i) => (x === 0 ? 0 : (w[(i + n - 1) % n] + x * 2 + w[(i + 1) % n]) / 4));
  // How far it goes through the shape to its other side.
  const through = (v: V2): number => { let t = 1e9; const ox = v[0] - way[0] * 0.05, oy = v[1] - way[1] * 0.05; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], det = -way[0] * -ey + way[1] * -ex; if (Math.abs(det) < 1e-9) continue; const rx = a[0] - ox, ry = a[1] - oy, u = (rx * -ey + ry * ex) / det, g = (-way[0] * ry + way[1] * rx) / det; if (u > 0.1 && g >= 0 && g <= 1 && u < t) t = u; } return t > 1e8 ? 0 : t; };
  let d = q.map((v, i) => (w[i] ? Math.min(deep * w[i], most * through(v)) : 0)); for (let r = 0; r < 3; r++) d = d.map((x, i) => (w[i] ? (d[(i + n - 1) % n] + x * 2 + d[(i + 1) % n]) / 4 : 0));
  const out: V2[][] = [], start = w.findIndex((x, i) => x > 0 && !w[(i + n - 1) % n]); if (start < 0) return [];
  for (let c = 0, i = start; c < n; ) { if (!w[i % n]) { i++; c++; continue; } const run: number[] = []; while (c < n && w[i % n]) { run.push(i % n); i++; c++; } const wide = Math.max(...run.map((j) => d[j])); let long = 0; for (let j = 1; j < run.length; j++) long += Math.hypot(q[run[j]][0] - q[run[j - 1]][0], q[run[j]][1] - q[run[j - 1]][1]); /* A short, fat piece looks like a spot. */ if (run.length > 2 && wide > 0.7 && long > wide * 2.8) out.push([...run.map((j) => q[j]), ...run.slice().reverse().map((j): V2 => [q[j][0] - way[0] * d[j], q[j][1] - way[1] * d[j]])]); }
  return out;
}
/** What hair throws on a face: every tuft again, a little further down and away from the light, as far as the face goes. */
export function thrown(tufts: V2[][], face: V2[], by: V2): V2[][] { const whole = hull(face); return tufts.map((t) => common(t.map(([x, y]): V2 => [x + by[0], y + by[1]]), whole)).filter((t) => t.length > 2); }
