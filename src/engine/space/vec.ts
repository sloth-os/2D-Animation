/** Places and directions in a space of metres: x to the right, y up, z towards us. Someone who faces us has their own left at +x. */
export type V3 = [number, number, number];
export type V2 = [number, number];
/** Three directions of a body: its left, its up and its front. */
export type Turn = [V3, V3, V3];

export const RAD = Math.PI / 180;
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const on = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3, or: V3 = [0, 1, 0]): V3 => { const l = len(a); return l < 1e-9 ? or : [a[0] / l, a[1] / l, a[2] / l]; };
export const mid = (a: V3, b: V3, t = 0.5): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const PLAIN: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** What lies at `p` in a body's own directions, out in the world. */
export const out = (t: Turn, p: V3): V3 => [t[0][0] * p[0] + t[1][0] * p[1] + t[2][0] * p[2], t[0][1] * p[0] + t[1][1] * p[1] + t[2][1] * p[2], t[0][2] * p[0] + t[1][2] * p[1] + t[2][2] * p[2]];
/** And the other way round. */
export const into = (t: Turn, p: V3): V3 => [dot(t[0], p), dot(t[1], p), dot(t[2], p)];
export const both = (a: Turn, b: Turn): Turn => [out(a, b[0]), out(a, b[1]), out(a, b[2])];
/** Degrees: yaw turns to the own left, pitch bows to the front, roll leans to the own right. */
export function turned(yaw: number, pitch = 0, roll = 0): Turn {
  const a = yaw * RAD, b = pitch * RAD, c = roll * RAD, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  // Ry * Rx * Rz, by columns.
  return [[ca * cc + sa * sb * sc, cb * sc, -sa * cc + ca * sb * sc], [-ca * sc + sa * sb * cc, cb * cc, sa * sc + ca * sb * cc], [sa * cb, -sb, ca * cb]];
}
/** Directions round a bone from `a` to `b`: up lies along it, and its front looks as near to `front` as it can. */
export function along(a: V3, b: V3, front: V3): Turn { const y = unit(sub(b, a)); let z = sub(front, mul(y, dot(front, y))); if (len(z) < 1e-3) { const o: V3 = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]; z = sub(o, mul(y, dot(o, y))); } z = unit(z); return [cross(y, z), y, z]; }
/** Where a limb of two bones bends when its end is to be at `to`. It cannot reach further than it is long, so the end comes back as well. */
export function bend(from: V3, to: V3, l1: number, l2: number, side: V3): { joint: V3; end: V3 } {
  let d = sub(to, from), n = len(d); const most = (l1 + l2) * 0.999, least = Math.abs(l1 - l2) + 0.02 * (l1 + l2); if (n < 1e-6) { d = [0, -1, 0]; n = 1; } const u = mul(d, 1 / n), r = Math.min(most, Math.max(least, n)), end = on(from, u, r);
  const x = (l1 * l1 - l2 * l2 + r * r) / (2 * r), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); let p = sub(side, mul(u, dot(side, u))); if (len(p) < 1e-4) { const o: V3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]; p = sub(o, mul(u, dot(o, u))); }
  return { joint: on(on(from, u, x), unit(p), h), end };
}

/** A camera in the space, as a picture with its middle at 0, 0. `far` is how many dots one metre takes at one metre away. */
export interface Eye { at: V3; turn: Turn; far: number }
export function eye(at: V3, look: V3, lens: number, roll: number, height: number): Eye {
  const f = unit(sub(look, at), [0, 0, -1]); let r = cross(f, [0, 1, 0]); if (len(r) < 1e-4) r = [1, 0, 0]; r = unit(r); let u = cross(r, f); const c = Math.cos(roll * RAD), s = Math.sin(roll * RAD), r2 = add(mul(r, c), mul(u, s)); u = sub(mul(u, c), mul(r, s));
  // A lens in millimetres on the 24 mm high picture of a photo camera.
  return { at, turn: [r2, u, f], far: (height * lens) / 24 };
}
export const NEAR = 0.12;
/** Where a place shows, and how far away it is. What lies behind the camera is held just before it. */
export function shown(e: Eye, p: V3): V3 { const d = sub(p, e.at), z = Math.max(NEAR, dot(d, e.turn[2])), k = e.far / z; return [dot(d, e.turn[0]) * k, -dot(d, e.turn[1]) * k, z]; }
export const depth = (e: Eye, p: V3) => dot(sub(p, e.at), e.turn[2]);

/** The part of a flat shape, or of an open line, that lies before the camera. */
export function ahead(e: Eye, pts: V3[], open = false): V3[] {
  const z = pts.map((p) => depth(e, p) - NEAR * 1.5); if (z.every((v) => v >= 0)) return pts; const outs: V3[] = []; pts.forEach((p, i) => { const j = (i + 1) % pts.length, q = pts[j], a = z[i], b = z[j]; if (a >= 0) outs.push(p); if (a >= 0 !== b >= 0 && !(open && j === 0)) outs.push(on(p, sub(q, p), a / (a - b))); }); return outs;
}

/** The line round a crowd of points, turning the same way as the numbers of a clock. */
export function hull(points: V2[]): V2[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p; const side = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (list: V2[]) => { const h: V2[] = []; for (const q of list) { while (h.length > 1 && side(h[h.length - 2], h[h.length - 1], q) <= 1e-9) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}
/** The sides of a rounded shape, ready to be asked what lies inside: for each its way and its distance, and a box round all of it. */
interface Sides { n: Float64Array; x0: number; y0: number; x1: number; y1: number }
const sides = new WeakMap<V2[], Sides>();
function sidesOf(shape: V2[]): Sides {
  const known = sides.get(shape); if (known) return known; const c = shape.length, n = new Float64Array(c * 3); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < c; i++) { const p = shape[i], q = shape[i + 1 === c ? 0 : i + 1], ex = q[0] - p[0], ey = q[1] - p[1], l = Math.sqrt(ex * ex + ey * ey) || 1; n[i * 3] = -ey / l; n[i * 3 + 1] = ex / l; n[i * 3 + 2] = (ey * p[0] - ex * p[1]) / l; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const s = { n, x0, y0, x1, y1 }; sides.set(shape, s); return s;
}
/** What is left of lines when what lies inside some rounded shapes is taken away. */
export function cutAway(line: V2[], shapes: V2[][], slack: number | number[] = 0): V2[][] {
  const all: Sides[] = [], room: number[] = []; for (let i = 0; i < shapes.length; i++) if (shapes[i].length > 2) { all.push(sidesOf(shapes[i])); room.push(typeof slack === 'number' ? slack : slack[i]); }
  const outs: V2[][] = [], from: number[] = [], to: number[] = []; let run: V2[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], ax = a[0], ay = a[1], bx = b[0], by = b[1], lx = ax < bx ? ax : bx, hx = ax < bx ? bx : ax, ly = ay < by ? ay : by, hy = ay < by ? by : ay; let m = 0;
    for (let j = 0; j < all.length; j++) {
      const s = all[j]; if (hx < s.x0 || lx > s.x1 || hy < s.y0 || ly > s.y1) continue; const n = s.n, k = room[j]; let lo = 0, hi = 1, on = true;
      for (let e = 0; e < n.length; e += 3) { const u = n[e] * ax + n[e + 1] * ay + n[e + 2] + k, v = n[e] * bx + n[e + 1] * by + n[e + 2] + k; if (u <= 0) { if (v <= 0) { on = false; break; } const t = u / (u - v); if (t > lo) lo = t; } else if (v <= 0) { const t = u / (u - v); if (t < hi) hi = t; } else continue; if (lo >= hi) { on = false; break; } }
      if (on) { from[m] = lo; to[m] = hi; m++; }
    }
    if (!m) { if (!run.length) run.push(a); run.push(b); continue; }
    for (let x = 1; x < m; x++) { const f = from[x], t = to[x]; let y = x - 1; while (y >= 0 && from[y] > f) { from[y + 1] = from[y]; to[y + 1] = to[y]; y--; } from[y + 1] = f; to[y + 1] = t; }
    let t = 0; const at = (k: number): V2 => [ax + (bx - ax) * k, ay + (by - ay) * k];
    for (let x = 0; x < m; x++) { if (from[x] > t + 1e-6) { if (!run.length || t > 0) { if (run.length > 1) outs.push(run); run = [at(t)]; } run.push(at(from[x])); } if (run.length > 1) outs.push(run); run = []; if (to[x] > t) t = to[x]; if (t >= 1) break; }
    if (t < 1 - 1e-6) { run = [at(t), b]; } else run = [];
  }
  if (run.length > 1) outs.push(run); return outs;
}
/** The outer line of several rounded shapes that lie over each other or side by side, as one or more lines. */
export function around(shapes: V2[][]): V2[][] {
  // A side that two shapes share is no side of the whole.
  const spot = (a: V2) => (Math.round(a[0] * 8) + 65536) * 131072 + Math.round(a[1] * 8) + 65536, key = (a: V2, b: V2) => spot(a) * 7 + spot(b) * 1.0000001, edges = new Set<number>(), many = shapes.length > 1; if (many) for (const s of shapes) for (let i = 0; i < s.length; i++) edges.add(key(s[i], s[(i + 1) % s.length]));
  const boxes = shapes.map((s) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of s) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; }), bits: V2[][] = [];
  shapes.forEach((s, i) => {
    if (s.length < 3) return; const near = shapes.map((_, j) => j).filter((j) => j !== i && shapes[j].length > 2 && boxes[i][0] <= boxes[j][2] && boxes[j][0] <= boxes[i][2] && boxes[i][1] <= boxes[j][3] && boxes[j][1] <= boxes[i][3]), others = near.map((j) => shapes[j]), slack = near.map((j) => (j < i ? 1e-3 : -1e-3)); let run: V2[] = []; const runs: V2[][] = [], put = () => { if (run.length > 1) runs.push(run); run = []; };
    for (let k = 0; k < s.length; k++) { const a = s[k], b = s[(k + 1) % s.length]; if (many && edges.has(key(b, a))) { put(); continue; } if (!run.length) run.push(a); run.push(b); } put();
    if (!others.length) bits.push(...runs); else for (const l of runs) bits.push(...cutAway(l, others, slack));
  });
  return joined(bits);
}
/** Lines whose ends meet become one line. */
export function joined(bits: V2[][], near = 0.6): V2[][] {
  const left = bits.map((b) => b.slice()), done: V2[][] = [], meet = (a: V2, b: V2) => Math.abs(a[0] - b[0]) < near && Math.abs(a[1] - b[1]) < near;
  while (left.length) { let l = left.shift()!, go = true; while (go) { go = false; for (let i = 0; i < left.length; i++) { const b = left[i]; if (meet(l[l.length - 1], b[0])) l = [...l, ...b.slice(1)]; else if (meet(l[0], b[b.length - 1])) l = [...b, ...l.slice(1)]; else if (meet(l[l.length - 1], b[b.length - 1])) l = [...l, ...b.reverse().slice(1)]; else if (meet(l[0], b[0])) l = [...b.reverse(), ...l.slice(1)]; else continue; left.splice(i, 1); go = true; break; } } done.push(l); }
  return done;
}
