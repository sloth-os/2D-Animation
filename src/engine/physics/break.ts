import { area, type V } from './shape.ts';
import { cos, dice, hyp, sin } from './sure.ts';

/** Keeps the part of an outline that lies on one side of a line. */
function cutBy(p: V[], ax: number, ay: number, nx: number, ny: number): V[] {
  const out: V[] = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], da = (a[0] - ax) * nx + (a[1] - ay) * ny, db = (b[0] - ax) * nx + (b[1] - ay) * ny; if (da <= 0) out.push(a); if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out;
}
/** Breaks an outline into pieces: small ones where it was hit, larger ones farther off, as glass and stone do. `long` lays them along one way, as wood splinters. */
export function shatter(outline: V[], hit: V, many: number, seed: number, long = 1, way: V = [1, 0]): V[][] {
  const rnd = dice(seed), whole = Math.abs(area(outline)), size = Math.sqrt(whole), spots: V[] = []; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of outline) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const inside = (x: number, y: number) => { let c = false; for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) { const a = outline[i], b = outline[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  for (let k = 0, guard = 0; k < many && guard < many * 40; guard++) { let x, y; if (k < many * 0.55) { const a = rnd() * 6.283185307, r = size * 0.55 * rnd() * rnd() + size * 0.02; x = hit[0] + cos(a) * r; y = hit[1] + sin(a) * r; } else { x = x0 + rnd() * (x1 - x0); y = y0 + rnd() * (y1 - y0); } if (!inside(x, y) || spots.some((s) => hyp(s[0] - x, s[1] - y) < size * 0.035)) continue; spots.push([x, y]); k++; }
  if (spots.length < 2) return [outline]; const line = area(outline) < 0 ? outline.slice().reverse() : outline, [wx, wy] = way, out: V[][] = [];
  for (let i = 0; i < spots.length; i++) { let p = line; const a = spots[i]; for (let j = 0; j < spots.length && p.length > 2; j++) { if (j === i) continue; const b = spots[j]; let dx = b[0] - a[0], dy = b[1] - a[1]; if (long !== 1) { const u = (dx * wx + dy * wy) / (long * long), v = -dx * wy + dy * wx; dx = u * wx - v * wy; dy = u * wy + v * wx; } p = cutBy(p, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dx, dy); } if (p.length > 2 && area(p) > whole * 0.0004) out.push(p); }
  return out;
}
