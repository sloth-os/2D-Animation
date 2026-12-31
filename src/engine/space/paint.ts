import type { Make } from './optics.ts';
import { paintIn, type Painted } from './painting.ts';
import { mix } from '../motion/theme.ts';
import type { Ctx, Stroke } from '../types.ts';
import type { Line } from './mesh.ts';
import { add, ahead, around, cross, cutAway, depth, dot, hull, into, joined, len, mul, NEAR, on, shown, sub, unit, type Eye, type Turn, type V2, type V3 } from './vec.ts';

/**
 * Turns solid things into a drawing: flat colour, one tone of shadow with a clean edge, and an ink line round the outside that is
 * thicker on the dark side. Nothing here is a picture of dots, so it is sharp at every size and can be handed to an animator as lines.
 */
/** One flat piece of the drawing. `polys` are filled together, `line` is drawn with a pen of `size`. */
export type Mark = { polys: V2[][]; color: string; alpha?: number; add?: boolean; soft?: V2; who?: string; /** The rings are areas and the holes in them, as they are. */ whole?: boolean; /** How many metres away it is, for what a lens makes of it. */ z?: number; /** A line round all of its areas together, half as thick as `size`. */ rim?: { color: string; size: number }; /** Part of a painting that people stand in, in place of shapes. */ painted?: Painted } | { line: V2[]; press?: number[]; size: number; color: string; alpha?: number; add?: boolean; who?: string; z?: number };

/** A ring round a limb: its middle and two half widths. */
export interface Ring { c: V3; u: V3; v: V3 }
export interface Solid {
  /** What it belongs to: a figure, a wall. */
  who: string;
  /** For the order: a line through it. The one that is nearer where two cross lies on top. */
  axis: [V3, V3]; rank?: number; /** Among the pieces of one drawn figure this alone counts: a higher one lies on top. */ order?: number;
  color: string; shade?: string; line?: string; /** How thick its line is, 1 is ordinary, 0 is none. */ pen?: number;
  /** Rings that follow each other: a limb, a trunk, a blade. */
  rings?: Ring[];
  /** Or flat pieces with three corners or more. */
  faces?: V3[][]; /** The other side of cloth. */ back?: string;
  /** What stands out of the rings and shows in the outline: a nose. `n` is the way it points. */
  knobs?: { at: V3[]; n: V3 }[];
  /** Corners stay corners. */
  hard?: boolean;
  /** Where it grows out of another solid of the same colour there is no line. */
  weld?: { to: string; at: V3; r: number }[]; id?: string; /** It lies on this other solid and is drawn right after it. */ onto?: string;
  /** Lines drawn on it, with the way each point faces: folds, belts, an eye. */
  on?: Detail[];
  /** It is only a shape in the air: no line, no shadow, seen through. */
  glow?: number;
  /** Or round puffs that are one thing together, and the colour of their lit side. */
  balls?: { c: V3; r: number }[]; lit?: string;
  /** It is drawn already and only waits for its turn. */
  ready?: Mark[];
  /** A box round it, so that what stands before a long wall is not taken for behind it. */
  box?: { c: V3; t: Turn; h: V3 };
}
/** Something on the skin of a solid. It shows as far as it faces us. */
export interface Detail { at: V3[]; n: V3[]; fill?: string; ink?: string; size?: number; /** It is never thicker than this many metres. */ most?: number; /** A thin line that ends thin. */ taper?: boolean; shut?: boolean }

export interface Light { /** The way to the light. */ to: V3; /** Shadows are mixed with this colour, and by how much. */ shade: string; deep: number; /** Where light ends, -1 to 1: higher is more shadow. */ edge: number }
export interface Pen { color: string; size: number }

const SIDES = 20, COS = Array.from({ length: SIDES }, (_, i) => Math.cos((i / SIDES) * Math.PI * 2)), SIN = Array.from({ length: SIDES }, (_, i) => Math.sin((i / SIDES) * Math.PI * 2));
export const dark = (color: string, l: Light, k = 1) => (color[0] === '#' ? mix(color, l.shade, Math.min(1, l.deep * k)) : color);
const ringPoint = (r: Ring, a: number): V3 => { const c = Math.cos(a), s = Math.sin(a); return [r.c[0] + r.u[0] * c + r.v[0] * s, r.c[1] + r.u[1] * c + r.v[1] * s, r.c[2] + r.u[2] * c + r.v[2] * s]; };
/** Which way the skin of a ring faces at an angle. */
const ringWay = (r: Ring, a: number): V3 => { const uu = dot(r.u, r.u) || 1e-9, vv = dot(r.v, r.v) || 1e-9, c = Math.cos(a) / uu, s = Math.sin(a) / vv; return unit([r.u[0] * c + r.v[0] * s, r.u[1] * c + r.v[1] * s, r.u[2] * c + r.v[2] * s]); };

interface Flat { s: Solid; hulls: V2[][]; axis: [V3, V3]; box: [number, number, number, number]; near: number; tone?: string }

function flatten(s: Solid, e: Eye): Flat[] {
  const axis: [V3, V3] = [shown(e, s.axis[0]), shown(e, s.axis[1])], box = (h: V2[][]): Flat['box'] => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of h) for (const [x, y] of q) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; };
  if (s.ready) { const hulls = s.ready.flatMap((m) => ('polys' in m ? m.polys : [m.line])); return hulls.length ? [{ s, hulls, axis, box: box(hulls), near: Math.min(axis[0][2], axis[1][2]) }] : []; }
  if (s.balls?.length) { const round = s.balls.map((b): V2[] => { const p = shown(e, b.c), r = (b.r * e.far) / p[2]; return COS.map((c, i): V2 => [p[0] + c * r, p[1] + SIN[i] * r]); }); return [{ s, hulls: round, axis, box: box(round), near: axis[0][2] }]; }
  if (s.rings) {
    // What is small in the picture needs fewer sides.
    let big = 0; for (const r of s.rings) big = Math.max(big, Math.hypot(r.u[0], r.u[1], r.u[2]), Math.hypot(r.v[0], r.v[1], r.v[2])); const px = (big * e.far) / Math.max(NEAR, Math.min(axis[0][2], axis[1][2])), by = px < 14 ? 2 : 1;
    const pts = s.rings.map((r) => (by === 1 ? COS : COS.filter((_, i) => i % 2 === 0)).map((c, i0): V2 => { const i = i0 * by, p = shown(e, [r.c[0] + r.u[0] * c + r.v[0] * SIN[i], r.c[1] + r.u[1] * c + r.v[1] * SIN[i], r.c[2] + r.u[2] * c + r.v[2] * SIN[i]]); return [p[0], p[1]]; })), hulls: V2[][] = [];
    if (pts.length === 1) hulls.push(hull(pts[0])); const back = s.rings.map((r) => depth(e, r.c) < NEAR); for (let i = 0; i + 1 < pts.length; i++) if (!back[i] && !back[i + 1]) hulls.push(hull([...pts[i], ...pts[i + 1]])); if (px > 9 && !back.some(Boolean)) for (const k of s.knobs ?? []) { const h = hull(k.at.map((p): V2 => { const q = shown(e, p); return [q[0], q[1]]; })); if (h.length > 2) hulls.push(h); } return hulls.length ? [{ s, hulls, axis, box: box(hulls), near: Math.min(axis[0][2], axis[1][2]) }] : [];
  }
  const outs: Flat[] = [], front: V2[][] = [], behind: V2[][] = [];
  for (const f of s.faces ?? []) { const n = cross(sub(f[1], f[0]), sub(f[2], f[0])), to = dot(n, sub(e.at, f[0])) > 0; if (!to && s.back === undefined) continue; const h = ahead(e, f).map((p): V2 => { const q = shown(e, p); return [q[0], q[1]]; }), g = hull(h); if (g.length < 3) continue; (to ? front : behind).push(g); }
  if (behind.length) outs.push({ s, hulls: behind, axis, box: box(behind), near: Math.min(axis[0][2], axis[1][2]), tone: s.back }); if (front.length) outs.push({ s, hulls: front, axis, box: box(front), near: Math.min(axis[0][2], axis[1][2]) }); return outs;
}
/** How much nearer the first line is than the second at the place where they come closest in the picture. Above 0 it lies on top. */
function over(a: [V3, V3], b: [V3, V3]): number {
  const [p, p2] = a, [q, q2] = b, d1 = [p2[0] - p[0], p2[1] - p[1]], d2 = [q2[0] - q[0], q2[1] - q[1]], r = [p[0] - q[0], p[1] - q[1]], A = d1[0] ** 2 + d1[1] ** 2, E = d2[0] ** 2 + d2[1] ** 2, f = d2[0] * r[0] + d2[1] * r[1], cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v); let s = 0, t = 0;
  if (A < 1e-6) t = E < 1e-6 ? 0.5 : cl(f / E); else { const c = d1[0] * r[0] + d1[1] * r[1]; if (E < 1e-6) s = cl(-c / A); else { const k = d1[0] * d2[0] + d1[1] * d2[1], m = A * E - k * k; s = m > 1e-6 * A * E ? cl((k * f - c * E) / m) : 0.5; t = (k * s + f) / E; if (t < 0) { t = 0; s = cl(-c / A); } else if (t > 1) { t = 1; s = cl((k - c) / A); } } } if (A < 1e-6) s = 0.5;
  // Along a line in space, one over the distance is what grows evenly in the picture.
  const z = (u: V3, v: V3, k: number) => 1 / (1 / u[2] + (1 / v[2] - 1 / u[2]) * k); return z(q, q2, t) - z(p, p2, s);
}
/** Whether something stands before a box (above 0), behind it, or cannot be told by its sides alone (0). */
function beside(b: NonNullable<Solid['box']>, p: V3[], eye: V3): number {
  let behind = 0; const e = into(b.t, sub(eye, b.c)), q = p.map((x) => into(b.t, sub(x, b.c))); for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const face = b.h[i] - 0.02, all = q.every((x) => x[i] * s > face); if (!all) continue; if (e[i] * s > b.h[i]) return 1; behind = -1; } return behind;
}
const spots = (s: Solid): V3[] => (s.box ? [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => add(s.box!.c, add(add(mul(s.box!.t[0], x * s.box!.h[0]), mul(s.box!.t[1], y * s.box!.h[1])), mul(s.box!.t[2], z * s.box!.h[2])))))) : s.balls?.length ? s.balls.map((b) => b.c) : s.axis);
/** From the back to the front. What does not overlap keeps the order of its distance. */
function sorted(whole: Flat[], from: V3): Flat[] {
  const ids = new Set(whole.map((f) => f.s.id)), riders = new Map<string, Flat[]>(), list = whole.filter((f) => { if (!f.s.onto || !ids.has(f.s.onto)) return true; const r = riders.get(f.s.onto); if (r) r.push(f); else riders.set(f.s.onto, [f]); return false; }), all = list.map((f) => ({ f, z: (f.axis[0][2] + f.axis[1][2]) / 2 })).sort((a, b) => b.z - a.z).map((x) => x.f), n = all.length, under: number[][] = all.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = all[i], b = all[j]; if (a.box[0] > b.box[2] || b.box[0] > a.box[2] || a.box[1] > b.box[3] || b.box[1] > a.box[3]) continue;
    if (a.s.box && a.s.box === b.s.box) continue; if ((a.s.box || b.s.box) && a.s.who !== b.s.who) { const v = b.s.box ? beside(b.s.box, spots(a.s), from) : 0, w = a.s.box ? beside(a.s.box, spots(b.s), from) : 0, up = v > 0 || w < 0 ? 1 : v < 0 || w > 0 ? -1 : 0; if (up) { if (up > 0) under[i].push(j); else under[j].push(i); continue; } }
    if (a.s.order !== undefined && b.s.order !== undefined && a.s.who === b.s.who) { if (a.s.order > b.s.order) under[i].push(j); else under[j].push(i); continue; }
    const k = over(a.axis, b.axis), rank = a.s.who === b.s.who ? ((a.s.rank ?? 0) - (b.s.rank ?? 0)) * 0.012 : 0; if (k + rank > 0) under[i].push(j); else under[j].push(i);
  }
  const done = new Uint8Array(n), outs: Flat[] = [], visit = (i: number) => { if (done[i]) return; done[i] = 1; for (const j of under[i]) visit(j); outs.push(all[i]); const r = all[i].s.id && riders.get(all[i].s.id!); if (r) outs.push(...r); }; for (let i = 0; i < n; i++) visit(i); return outs;
}
/** The dark side of a limb, with a clean edge that follows its form. */
function shadow(rings: Ring[], e: Eye, l: Light): V2[][] {
  const arcs = rings.map((r): [number, number] | number => {
    const h: number[] = []; for (let i = 0; i < SIDES; i++) h.push(dark1((i / SIDES) * Math.PI * 2)); function dark1(a: number) { const n = ringWay(r, a); return Math.min(l.edge - dot(n, l.to), dot(n, unit(sub(e.at, ringPoint(r, a))))); }
    let best = 0; for (let i = 1; i < SIDES; i++) if (h[i] > h[best]) best = i; const top = (best / SIDES) * Math.PI * 2; if (h[best] <= 0) return top; const step = (Math.PI * 2) / SIDES, find = (dir: 1 | -1) => { let k = 0; while (k < SIDES && h[(((best + dir * (k + 1)) % SIDES) + SIDES) % SIDES] > 0) k++; const a = top + dir * k * step, u = h[(((best + dir * k) % SIDES) + SIDES) % SIDES], v = h[(((best + dir * (k + 1)) % SIDES) + SIDES) % SIDES]; return k >= SIDES ? top + dir * Math.PI : a + dir * step * (u / (u - v || 1)); };
    return [find(-1), find(1)];
  }), polys: V2[][] = [], p2 = (r: Ring, a: number): V2 => { const p = shown(e, ringPoint(r, a)); return [p[0], p[1]]; };
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = arcs[i], b = arcs[i + 1]; if (typeof a === 'number' && typeof b === 'number') continue; const N = 8, row = (arc: [number, number] | number, r: Ring, like: number): V2[] => { if (typeof arc === 'number') { const q = p2(r, arc); return Array.from({ length: N + 1 }, () => q); } let [x, y] = arc; while ((x + y) / 2 - like > Math.PI) { x -= Math.PI * 2; y -= Math.PI * 2; } while ((x + y) / 2 - like < -Math.PI) { x += Math.PI * 2; y += Math.PI * 2; } return Array.from({ length: N + 1 }, (_, k) => p2(r, x + ((y - x) * k) / N)); }, like = typeof a === 'number' ? a : (a[0] + a[1]) / 2;
    const A = row(a, rings[i], like), B = row(b, rings[i + 1], like); for (let k = 0; k < N; k++) { const q = [A[k], A[k + 1], B[k + 1], B[k]], area = (q[0][0] - q[2][0]) * (q[1][1] - q[3][1]) - (q[1][0] - q[3][0]) * (q[0][1] - q[2][1]); if (Math.abs(area) > 0.02) polys.push(area > 0 ? q : q.reverse()); }
  }
  return polys;
}
/** The world in front of a camera as a drawing, from the back to the front. */
export function draw(solids: Solid[], e: Eye, l: Light, pen: Pen, frame: [number, number], lines: Line[] = []): Mark[] {
  const [W, H] = frame, flats = solids.flatMap((s) => (Math.max(dot(sub(s.axis[0], e.at), e.turn[2]), dot(sub(s.axis[1], e.at), e.turn[2])) < 0.16 ? [] : flatten(s, e))).filter((f) => f.box[2] > -W && f.box[0] < W && f.box[3] > -H && f.box[1] < H && f.hulls.length), marks: Mark[] = [], byId = new Map<string, Flat>(); for (const f of flats) if (f.s.id) byId.set(f.s.id, f);
  // What grows out of something has no line there, whichever of the two lies on top.
  const welds = new Map<string, NonNullable<Solid['weld']>>(), tie = (a: string, w: { to: string; at: V3; r: number }) => { const l = welds.get(a); if (l) l.push(w); else welds.set(a, [w]); }; for (const s of solids) for (const w of s.weld ?? []) { tie(s.id!, w); tie(w.to, { ...w, to: s.id! }); }
  // The light as it falls in the picture, for the thickness of the line.
  const lx = dot(l.to, e.turn[0]), ly = -dot(l.to, e.turn[1]);
  // A line between two pieces that were drawn elsewhere comes when both are there.
  const wait = new Map<string, Line[]>(), here = new Set(flats.filter((f) => f.s.ready).map((f) => f.s.id!)), put = (q: Line) => marks.push(ink(thin(q.line), pen.size * q.k * Math.min(1.7, Math.max(0.35, (e.far / Math.max(0.3, q.near) / 260) ** 0.45)), pen.color, lx, ly, false, q.who)), open = new Map<Line, number>(); if (pen.size > 0) for (const q of lines) { const need = [...new Set([q.from, q.to])].filter((x) => here.has(x)); open.set(q, need.length); for (const x of need) { const w = wait.get(x); if (w) w.push(q); else wait.set(x, [q]); } }
  let from = 0, far = 0; const tag = () => { for (; from < marks.length; from++) marks[from].z ??= far; }; for (const f of sorted(flats, e.at)) {
    tag(); far = Math.max(0.12, (f.axis[0][2] + f.axis[1][2]) / 2);
    if (f.s.ready) { marks.push(...f.s.ready.map((m) => ({ ...m, z: far }))); for (const q of wait.get(f.s.id!) ?? []) { const n = open.get(q)! - 1; open.set(q, n); if (!n) put(q); } continue; }
    const s = f.s, who = s.who, color = f.tone ?? s.color, z = Math.max(0.3, (f.axis[0][2] + f.axis[1][2]) / 2), near = Math.min(1.7, Math.max(0.35, (e.far / z / 260) ** 0.45)), size = pen.size * (s.pen ?? 1) * near;
    if (s.glow !== undefined) { marks.push({ polys: f.hulls, color, alpha: s.glow, who }); continue; }
    marks.push({ polys: f.hulls, color, who });
    if (s.balls?.length) { if (s.lit) { const up: V2 = [lx, ly]; marks.push({ polys: s.balls.map((b): V2[] => { const p = shown(e, b.c), r = (b.r * e.far) / p[2]; return COS.map((c, i): V2 => [p[0] + up[0] * r * 0.24 + c * r * 0.74, p[1] + up[1] * r * 0.24 + SIN[i] * r * 0.74]); }), color: s.lit, who }); } }
    else if (s.rings && s.rings.length > 1) { const dim = shadow(s.rings, e, l); for (const k of s.knobs ?? []) if (dot(k.n, l.to) < l.edge && Math.abs(dot(k.n, unit(sub(e.at, k.at[0])))) < 0.6) { const h = hull(k.at.map((p): V2 => { const q = shown(e, p); return [q[0], q[1]]; })); if (h.length > 2) dim.push(h); } if (dim.length) marks.push({ polys: dim, color: s.shade ?? dark(color, l), who }); }
    else if (s.faces) { const dim: V2[][] = []; for (const g of s.faces) { let n = unit(cross(sub(g[1], g[0]), sub(g[2], g[0]))); const to = dot(n, sub(e.at, g[0])) > 0; if ((to ? undefined : s.back) !== f.tone || (!to && s.back === undefined)) continue; if (!to) n = mul(n, -1); if (dot(n, l.to) < l.edge) { const h = hull(g.map((p): V2 => { const q = shown(e, p); return [q[0], q[1]]; })); if (h.length > 2) dim.push(h); } } if (dim.length) marks.push({ polys: dim, color: s.shade && !f.tone ? s.shade : dark(color, l), who }); }
    if (s.on) for (const d of s.on) detail(marks, d, e, pen, near, z, who);
    if (size <= 0) continue;
    let lines = around(f.hulls); for (const w of (s.id && welds.get(s.id)) || []) { const o = byId.get(w.to); if (!o) continue; const c = shown(e, w.at), r = (w.r * e.far) / c[2] + size, ring: V2[] = []; for (let i = 0; i < SIDES; i += 2) ring.push([c[0] + COS[i] * r * 1.03, c[1] + SIN[i] * r * 1.03]); const inside = o.hulls.filter((q) => { let a = 1e9, b = 1e9, u = -1e9, v = -1e9; for (const [x, y] of q) { if (x < a) a = x; if (x > u) u = x; if (y < b) b = y; if (y > v) v = y; } return a < c[0] + r && u > c[0] - r && b < c[1] + r && v > c[1] - r; }).map((q) => common(q, ring)).filter((q) => q.length > 2); if (inside.length) lines = lines.flatMap((q) => cutAway(q, inside, 0.5)); }
    const all = joined(lines, 0.8); for (const q0 of all) { const q = thin(q0); if (q.length < 2) continue; /* A leftover no longer than the pen is wide would only be a speck. */ if (all.length > 1) { let long = 0; for (let i = 1; i < q.length; i++) long += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); if (long < size * 2.5) continue; } marks.push(ink(q, size, s.line ?? pen.color, lx, ly, !!s.hard, who)); }
  }
  tag(); return marks;
}
/** What two rounded shapes have in common. */
function common(a: V2[], b: V2[]): V2[] { let outs = a; for (let i = 0; i < b.length && outs.length; i++) { const p = b[i], q = b[(i + 1) % b.length], inn = (v: V2) => (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]) >= 0, next: V2[] = []; for (let k = 0; k < outs.length; k++) { const u = outs[k], v = outs[(k + 1) % outs.length], x = inn(u), y = inn(v); if (x) next.push(u); if (x !== y) { const A = (q[0] - p[0]) * (u[1] - p[1]) - (q[1] - p[1]) * (u[0] - p[0]), B = (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]), t = A / (A - B); next.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); } } outs = next; } return outs; }
/** A pen line: thicker away from the light, thin where it ends. */
export function ink(line: V2[], size: number, color: string, lx: number, ly: number, hard: boolean, who: string): Mark {
  const first = line[0], last = line[line.length - 1], shut = Math.hypot(first[0] - last[0], first[1] - last[1]) < 1.2, pts = straight(hard ? line : smooth(line, shut)), n = pts.length; let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; } const way = area > 0 ? 1 : -1;
  const at: number[] = [0]; for (let i = 1; i < n; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const long = at[n - 1] || 1;
  const press = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1, away = (-(dy / q) * lx + (dx / q) * ly) * way, ends = shut ? 1 : Math.min(1, 0.25 + Math.min(at[i], long - at[i]) / (size * 5)); void p; return Math.max(0.15, (0.68 + 0.32 * away) * ends); });
  return { line: pts, press, size: size * 1.5, color, who };
}
/** Leaves out points that lie closer together than anybody can see. */
export const thin = (l: V2[]): V2[] => { const outs = [l[0]]; for (let i = 1; i < l.length - 1; i++) { const a = outs[outs.length - 1]; if (Math.abs(l[i][0] - a[0]) + Math.abs(l[i][1] - a[1]) > 2.2) outs.push(l[i]); } if (l.length > 1) outs.push(l[l.length - 1]); return outs; };
/** Puts more points on long pieces, so that a pen that rounds things off keeps them straight. */
const straight = (line: V2[]): V2[] => line.flatMap((p, i) => { const q = line[i + 1]; if (!q) return [p]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return l < 24 ? [p] : [p, ...[4 / l, 0.35, 0.65, 1 - 4 / l].map((k): V2 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])]; });
/** Takes the corners off a line made of short straight pieces. */
function smooth(line: V2[], shut: boolean): V2[] {
  if (line.length < 4) return line; const outs: V2[] = [], n = line.length; if (!shut) outs.push(line[0]);
  for (let i = shut ? 0 : 1; i < (shut ? n - 1 : n - 1); i++) { const a = line[i ? i - 1 : n - 2], b = line[i], c = line[i + 1]; const turn = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])), bent = Math.min(turn, Math.PI * 2 - turn); if (bent > 1.2) outs.push(b); else { outs.push([(a[0] + b[0] * 3) / 4, (a[1] + b[1] * 3) / 4], [(c[0] + b[0] * 3) / 4, (c[1] + b[1] * 3) / 4]); } }
  if (shut) outs.push(outs[0]); else outs.push(line[n - 1]); return outs;
}
function detail(marks: Mark[], d: Detail, e: Eye, pen: Pen, near: number, z: number, who: string) {
  if (d.n.length && d.at.some((p) => depth(e, p) < NEAR * 1.5)) { const same = d.n.every((n) => n === d.n[0] || (n[0] === d.n[0][0] && n[1] === d.n[0][1] && n[2] === d.n[0][2])); if (!same) return; const at = ahead(e, d.shut ? [...d.at, d.at[0]] : d.at, true); if (at.length < 2) return; d = { ...d, at, n: at.map(() => d.n[0]), shut: false }; }
  const seen = d.at.map((p, i) => dot(d.n[i], unit(sub(e.at, p))) > 0.04), flat = d.at.map((p): V2 => { const q = shown(e, p); return [q[0], q[1]]; });
  if (d.fill) { if (seen.filter(Boolean).length < Math.max(2, d.at.length * 0.35)) return; const p = flat.filter((_, i) => seen[i]); if (p.length > 2) marks.push({ polys: [p], color: d.fill, who }); }
  if (d.ink) { let run: V2[] = []; const put = () => { if (run.length > 1) { const s = Math.min(pen.size * near * (d.size ?? 1), ((d.most ?? 1e9) * e.far) / z); marks.push({ line: run, press: run.map((_, i) => { const u = i / (run.length - 1); return d.taper ? 0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) : 0.8; }), size: s * 1.5, color: d.ink!, who }); } run = []; }; const pts = d.shut ? [...flat, flat[0]] : flat, ok = d.shut ? [...seen, seen[0]] : seen; pts.forEach((p, i) => { if (ok[i]) run.push(p); else put(); }); put(); }
}
const r1 = (v: number) => Math.round(v * 10) / 10, r2 = (v: number) => Math.round(v * 100) / 100;
/** A pen line as one filled shape. Everything goes round the same way, so that shapes which lie over each other add up. */
function ribbon(ctx: Ctx, l: V2[], press: number[] | undefined, size: number) {
  const n = l.length, left: number[] = [], right: number[] = [], shut = n > 3 && Math.hypot(l[0][0] - l[n - 1][0], l[0][1] - l[n - 1][1]) < 1.2;
  for (let i = 0; i < n; i++) {
    const p = l[i], a = l[i ? i - 1 : shut ? n - 2 : 0], b = l[i < n - 1 ? i + 1 : shut ? 1 : n - 1], w = (size * (press?.[i] ?? 1)) / 2; let ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1]; const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); if (lu > 1e-6) { ux /= lu; uy /= lu; } if (lv > 1e-6) { vx /= lv; vy /= lv; } if (lu <= 1e-6) { ux = vx; uy = vy; } if (lv <= 1e-6) { vx = ux; vy = uy; }
    const dot2 = ux * vx + uy * vy; if (dot2 < 0.6) { // A sharp corner gets a round of its own.
      left.push(p[0] - uy * w, p[1] + ux * w, p[0] - vy * w, p[1] + vx * w); right.push(p[0] + uy * w, p[1] - ux * w, p[0] + vy * w, p[1] - vx * w); ctx.moveTo(p[0] + w, p[1]); ctx.arc(p[0], p[1], w, 0, Math.PI * 2, true); continue; }
    let x = ux + vx, y = uy + vy; const m = Math.hypot(x, y) || 1, k = w / Math.max(0.5, Math.sqrt((1 + dot2) / 2)); x /= m; y /= m; left.push(p[0] - y * k, p[1] + x * k); right.push(p[0] + y * k, p[1] - x * k);
  }
  if (!shut) for (const i of [0, n - 1]) { const w = (size * (press?.[i] ?? 1)) / 2; if (w > 0.6) { ctx.moveTo(l[i][0] + w, l[i][1]); ctx.arc(l[i][0], l[i][1], w, 0, Math.PI * 2, true); } }
  ctx.moveTo(left[0], left[1]); for (let i = 2; i < left.length; i += 2) ctx.lineTo(left[i], left[i + 1]); for (let i = right.length - 2; i >= 0; i -= 2) ctx.lineTo(right[i], right[i + 1]); ctx.closePath();
}
/** Puts the drawing on a canvas. */
export function put(ctx: Ctx, marks: Mark[], make?: Make) {
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i]; if ('painted' in m && m.painted) { if (make) paintIn(ctx, m.painted, make); continue; } if (m.alpha !== undefined) { ctx.save(); ctx.globalAlpha *= m.alpha; } if (m.add) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; }
    if ('polys' in m) { ctx.beginPath(); for (const p of m.polys) { p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); } if (m.soft) { const g = ctx.createLinearGradient(0, m.soft[0], 0, m.soft[1]); g.addColorStop(0, m.color); g.addColorStop(1, m.color.slice(0, 7) + '00'); ctx.fillStyle = g; } else ctx.fillStyle = m.color; if (m.rim) { ctx.strokeStyle = m.rim.color; ctx.lineWidth = m.rim.size * 2; ctx.lineJoin = 'round'; ctx.stroke(); } ctx.fill('nonzero'); if (m.alpha === undefined && !m.soft && !m.add) { ctx.strokeStyle = m.color; ctx.lineWidth = 0.7; ctx.lineJoin = 'round'; ctx.stroke(); } }
    else { // Lines of one colour that follow each other are filled at once.
      ctx.fillStyle = m.color; ctx.beginPath(); ribbon(ctx, m.line, m.press, m.size); if (m.alpha === undefined && !m.add) for (let k = 0; k < 40 && i + 1 < marks.length; k++) { const q = marks[i + 1]; if ('polys' in q || q.color !== m.color || q.alpha !== undefined || q.add) break; ribbon(ctx, q.line, q.press, q.size); i++; } ctx.fill('nonzero'); }
    if (m.add) ctx.restore(); if (m.alpha !== undefined) ctx.restore();
  }
}
/** The drawing as strokes that an animator can take a pencil to. What lets the picture under it through does so there as well. */
export function strokes(marks: Mark[]): Stroke[] {
  const seen = (c: string, a?: number) => (a === undefined || a >= 0.995 || !/^#[0-9a-f]{6}$/i.test(c) ? c : c + Math.round(Math.max(0, a) * 255).toString(16).padStart(2, '0')), flat = (p: V2[]) => p.flatMap(([x, y]) => [r1(x), r1(y), 1]);
  return marks.flatMap((m): Stroke[] => {
    if ('painted' in m && m.painted) return [];
    if (!('polys' in m)) return [{ tool: 'ink', color: seen(m.color, m.alpha), size: Math.max(0.3, r1(m.size)), points: m.line.flatMap(([x, y], i) => [r1(x), r1(y), r2(m.press?.[i] ?? 1)]) }];
    // A colour that fades away becomes bands of it.
    if (m.whole) { const cuts: number[] = []; let n = 0; const points = m.polys.flatMap((p, i) => { if (i) cuts.push(n); n += p.length; return flat(p); }); return [{ tool: 'fill', color: seen(m.color, m.alpha), size: 1, points, ...(cuts.length && { cuts }) }]; } if (m.soft) { const [y0, y1] = m.soft, n = 12, up = y1 > y0, x0 = Math.min(...m.polys.flat().map((p) => p[0])), x1 = Math.max(...m.polys.flat().map((p) => p[0])), top = Math.min(...m.polys.flat().map((p) => p[1])), low = Math.max(...m.polys.flat().map((p) => p[1])), clip = (a: number, b: number) => [Math.max(top, Math.min(a, b)), Math.min(low, Math.max(a, b))]; return Array.from({ length: n + 1 }, (_, i): Stroke | null => { const [a, b] = i ? clip(y0 + ((y1 - y0) * (i - 1)) / n, y0 + ((y1 - y0) * i) / n) : clip(up ? top : low, y0); return b - a < 0.5 ? null : { tool: 'fill', color: seen(m.color, i ? 1 - (i - 0.5) / n : 1), size: 1, points: flat([[x0, a], [x1, a], [x1, b], [x0, b]]) }; }).filter((q): q is Stroke => !!q); }
    const rings = (m.polys.length === 1 ? [m.polys[0]] : m.who ? around(m.polys.map((p) => hull(p))) : m.polys).filter((p) => p.length > 2); if (!rings.length) return []; const outs: Stroke[] = [];
    // The line round it lies under the paint, which covers its inner half.
    if (m.rim) for (const p of rings) outs.push({ tool: 'ink', color: m.rim.color, size: Math.max(0.3, r1(m.rim.size * 2)), points: flat([...p, p[0]]) });
    // Pieces that lie apart are one stroke with many rings, as long as none lies over another.
    if (!m.who && rings.length > 1) { const cuts: number[] = []; let n = 0; const points = rings.flatMap((p, i) => { if (i) cuts.push(n); n += p.length; return flat(p); }); outs.push({ tool: 'fill', color: seen(m.color, m.alpha), size: 1, points, cuts }); } else for (const p of rings) outs.push({ tool: 'fill', color: seen(m.color, m.alpha), size: 1, points: flat(p) }); return outs;
  });
}
void add; void len; void on;
