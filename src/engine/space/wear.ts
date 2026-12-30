import { clamp, lerp } from '../anim.ts';
import { mix } from '../motion/theme.ts';
import type { Body, FaceKind, Grip } from './body.ts';
import type { Detail, Ring, Solid } from './paint.ts';
import { add, along, cross, dot, len, mid, mul, on, out, sub, unit, type Turn, type V3 } from './vec.ts';

const PLAIN_TURN: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** What a fighter looks like. Every colour may be a pot of the film's palette. */
export const TOPS = ['gi', 'jacket', 'coat', 'shirt', 'vest', 'bare', 'armour'] as const;
export const SLEEVES = ['none', 'short', 'long', 'wide'] as const;
export const TROUSERS = ['slim', 'loose', 'wide', 'shorts'] as const;
export const SHOES = ['boots', 'shoes', 'wraps', 'bare'] as const;
export const HAIRS = ['spiky', 'short', 'ponytail', 'long', 'topknot', 'bald', 'hood'] as const;
export const WEAPONS = ['none', 'sword', 'greatsword', 'staff', 'spear', 'daggers'] as const;
export type Weapon = (typeof WEAPONS)[number];
export interface Wear {
  skin: string; hair: string; eyes: string; top: string; bottom: string; shoes: string; accent: string;
  style: (typeof TOPS)[number]; sleeves: (typeof SLEEVES)[number]; trousers: (typeof TROUSERS)[number]; shoe: (typeof SHOES)[number]; hairStyle: (typeof HAIRS)[number];
  weapon: Weapon; metal: string; belt: boolean; scarf: boolean; gloves: boolean; headband: boolean; mask: boolean;
}
export const PLAIN_WEAR: Wear = { skin: '#f0b98d', hair: '#2b2233', eyes: '#3a5bd0', top: '#e4572e', bottom: '#2f3e63', shoes: '#1f2233', accent: '#f6c945', style: 'gi', sleeves: 'short', trousers: 'loose', shoe: 'shoes', hairStyle: 'spiky', weapon: 'none', metal: '#cfd8e6', belt: true, scarf: false, gloves: false, headband: false, mask: false };

/** Something loose: where it hangs, which way it wants to go and how long its links are. */
export interface Strand { id: string; root: V3; /** Which way it would lie by itself. */ way: V3; links: number; long: number; /** How much it keeps to its own way: 0 is a ribbon, 1 is stiff hair. */ stiff: number; heavy: number }

const ringAt = (c: V3, t: Turn, u: number, v: number): Ring => ({ c, u: mul(t[0], u), v: mul(t[2], v) });
/** A limb from `a` to `b`: how thick it is at places along it, side and front. */
function limb(a: V3, b: V3, front: V3, shape: [number, number, number?][]): Ring[] { const t = along(a, b, front); return shape.map(([k, u, v]) => ringAt(mid(a, b, k), t, u, v ?? u)); }

/** The head as rings from the chin to the crown: height, half width, half depth, and how far to the front, all in heads. */
const HEAD: [number, number, number, number][] = [[-0.5, 0.075, 0.06, 0.2], [-0.45, 0.15, 0.13, 0.15], [-0.32, 0.265, 0.25, 0.075], [-0.1, 0.345, 0.37, 0.02], [0.12, 0.37, 0.42, -0.02], [0.3, 0.33, 0.385, -0.035], [0.42, 0.225, 0.265, -0.035], [0.5, 0.06, 0.08, -0.035]];
/** Between the rings that are given, a smooth way through all of them. */
export function fine(r: Ring[], by = 3): Ring[] {
  if (r.length < 3) return r; const outs: Ring[] = [], c = (a: V3, b: V3, d: V3, e: V3, t: number): V3 => { const t2 = t * t, t3 = t2 * t; return [0, 1, 2].map((i) => { const m0 = (d[i] - a[i]) / 2, m1 = (e[i] - b[i]) / 2; return (2 * t3 - 3 * t2 + 1) * b[i] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * d[i] + (t3 - t2) * m1; }) as V3; };
  for (let i = 0; i + 1 < r.length; i++) { const a = r[Math.max(0, i - 1)], b = r[i], d = r[i + 1], e = r[Math.min(r.length - 1, i + 2)], gap = len(sub(d.c, b.c)), n = gap < len(b.u) * 0.35 ? 1 : by; for (let j = 0; j < n; j++) { const t = j / n; outs.push(j ? { c: c(a.c, b.c, d.c, e.c, t), u: c(a.u, b.u, d.u, e.u, t), v: c(a.v, b.v, d.v, e.v, t) } : b); } } outs.push(r[r.length - 1]); return outs;
}
const SKULL = (() => { const T = PLAIN_TURN, rings = fine(HEAD.map(([y, u, v, z]) => ({ c: [0, y, z] as V3, u: mul(T[0], u), v: mul(T[2], v) })), 3); return rings.map((r): [number, number, number, number] => [r.c[1], len(r.u), len(r.v), r.c[2]]); })();
/** A place on the head: degrees from the nose to the own left, and height in heads. */
function onHead(b: Body, deg: number, y: number, grow = 1): { p: V3; n: V3 } {
  let i = 0; while (i < SKULL.length - 2 && SKULL[i + 1][0] < y) i++; const a = SKULL[i], c = SKULL[i + 1], k = clamp((y - a[0]) / (c[0] - a[0]), 0, 1), s = k, u = lerp(a[1], c[1], s), v = lerp(a[2], c[2], s), f = lerp(a[3], c[3], k), r = (deg * Math.PI) / 180, x = Math.sin(r), z = Math.cos(r), T = b.headTall, slope = ((a[1] + a[2]) - (c[1] + c[2])) / 2 / (c[0] - a[0]);
  return { p: add(b.head, out(b.headTurn, [x * u * grow * T, (y + (grow - 1) * 0.5 * Math.max(0, y)) * T, (z * v * grow + f) * T])), n: unit(out(b.headTurn, [x / u, clamp(slope, -4, 4) / ((u + v) / 2) * 0.5, z / v])) };
}

/** Everything about a figure that hangs loose. */
export function strandsOf(b: Body, w: Wear): Strand[] {
  const H = b.size, list: Strand[] = [], T = b.headTall, back = mul(b.chestTurn[2], -1), hd = (d: V3) => unit(out(b.headTurn, d));
  if (w.scarf) for (const s of [1, -1]) list.push({ id: `scarf${s}`, root: add(b.neck, out(b.chestTurn, [s * 0.018 * H, 0.012 * H, -0.05 * H])), way: unit(add(back, [0, -0.35, 0])), links: 9, long: 0.052 * H * (s > 0 ? 1 : 0.85), stiff: 0.05, heavy: 0.5 });
  if (w.belt) for (const s of [1, -1]) list.push({ id: `belt${s}`, root: add(b.hips, out(b.hipsTurn, [0.02 * H + s * 0.008 * H, 0.04 * H, 0.056 * H])), way: unit(out(b.hipsTurn, [s * 0.25, -1, 0.2])), links: 4, long: 0.036 * H * (s > 0 ? 1 : 0.85), stiff: 0.06, heavy: 0.9 });
  if (w.headband) for (const s of [1, -1]) list.push({ id: `band${s}`, root: onHead(b, 180 + s * 4, 0.16, 1.1).p, way: hd([s * 0.3, -0.5, -1]), links: 5, long: 0.04 * H * (s > 0 ? 1 : 0.8), stiff: 0.05, heavy: 0.5 });
  if (w.hairStyle === 'ponytail') list.push({ id: 'pony', root: onHead(b, 180, 0.34, 1.12).p, way: hd([0, -0.55, -1]), links: 6, long: 0.3 * T, stiff: 0.1, heavy: 0.8 });
  if (w.hairStyle === 'long') for (const a of [118, 150, 180, 210, 242]) list.push({ id: `lock${a}`, root: onHead(b, a, 0.05, 1.08).p, way: hd([Math.sin((a * Math.PI) / 180) * 0.25, -1, -0.25]), links: 6, long: 0.27 * T, stiff: 0.12, heavy: 1 });
  if (w.style === 'coat' || w.style === 'gi' || w.style === 'jacket') { const coat = w.style === 'coat', n = coat ? 3 : 1, a0 = coat ? 55 : 32; for (const s of [1, -1]) for (let i = 0; i < (coat ? 5 : 4); i++) { const a = ((a0 + (i * (180 - a0 - (coat ? 4 : 0))) / (coat ? 4 : 3)) * s * Math.PI) / 180; if (!coat && w.style === 'jacket') break; list.push({ id: `skirt${s}_${i}`, root: add(b.hips, out(b.hipsTurn, [Math.sin(a) * 0.07 * H * broad(b), 0.038 * H, Math.cos(a) * 0.055 * H * broad(b)])), way: unit(out(b.hipsTurn, [Math.sin(a) * (coat ? 0.35 : 0.42), -1, Math.cos(a) * (coat ? 0.35 : 0.42)])), links: coat ? 5 : 2, long: (coat ? 0.068 : 0.05) * H, stiff: coat ? 0.1 : 0.45, heavy: 1 }); } void n; }
  return list;
}
const broad = (b: Body) => dot(sub(b.arms[0].shoulder, b.arms[1].shoulder), b.chestTurn[0]) / (0.2 * b.size);

/** Where the weapon is: its grip, its tip, and the flat of it. */
export function weaponOf(b: Body, w: Wear): { grip: V3; tip: V3; tail: V3; flat: V3 }[] {
  const H = b.size, long = { none: 0, sword: 0.5, greatsword: 0.72, staff: 0.55, spear: 0.72, daggers: 0.2 }[w.weapon], tail = { none: 0, sword: 0.07, greatsword: 0.12, staff: 0.5, spear: 0.42, daggers: 0.035 }[w.weapon]; if (!long) return [];
  const one = (i: 0 | 1, way: V3) => { const a = b.arms[i], c = on(a.wrist, a.hand[1], 0.028 * H); return { grip: c, tip: on(c, way, long * H), tail: on(c, way, -tail * H), flat: unit(cross(way, a.hand[0]), a.hand[2]) }; };
  return w.weapon === 'daggers' ? [one(1, unit(add(mul(b.blade, 1), mul(b.arms[1].hand[1], 0.6)))), one(0, unit(add(mul(b.blade, 0.4), b.arms[0].hand[1])))] : [one(1, b.blade)];
}

export interface Mood { face: FaceKind; grips: [Grip, Grip]; /** Where the eyes look, -1 to 1 to the own left and up. */ look?: [number, number]; blink?: boolean }

/** The figure as solid pieces, ready to be drawn. */
export function dress(b: Body, w: Wear, who: string, hung: Map<string, V3[]>, mood: Mood): Solid[] {
  const H = b.size, k = broad(b), list: Solid[] = [], id = (s: string) => `${who}:${s}`, put = (name: string, s: Omit<Solid, 'who' | 'id'>) => { list.push({ who, id: id(name), ...s }); }, T0 = b.hipsTurn, T1 = b.chestTurn;
  const bare = w.style === 'bare', topColor = bare ? w.skin : w.top, sleeve = w.style === 'vest' || bare ? 'none' : w.sleeves, legColor = w.trousers === 'shorts' ? w.skin : w.bottom;
  // The trunk.
  const up = (t: Turn, c: V3, y: number, z = 0): V3 => add(c, out(t, [0, y * H, z * H])), TM: Turn = [unit(mid(T0[0], T1[0])), unit(mid(T0[1], T1[1])), unit(mid(T0[2], T1[2]))], waist = mid(up(T0, b.hips, 0.075), b.ribs, 0.5);
  put('pelvis', { axis: [up(T0, b.hips, -0.03), up(T0, b.hips, 0.045)], rank: 1, color: w.bottom, rings: [ringAt(up(T0, b.hips, -0.052), T0, 0.05 * H * k, 0.042 * H * k), ringAt(up(T0, b.hips, -0.01), T0, 0.077 * H * k, 0.057 * H * k), ringAt(up(T0, b.hips, 0.045), T0, 0.066 * H * k, 0.048 * H * k)] });
  const trunk = [ringAt(up(T0, b.hips, 0.035), T0, 0.069 * H * k, 0.05 * H * k), ringAt(waist, TM, 0.063 * H * k, 0.047 * H * k), ringAt(up(T1, b.ribs, 0.045), T1, 0.077 * H * k, 0.056 * H * k), ringAt(up(T1, b.ribs, 0.115), T1, 0.092 * H * k, 0.064 * H * k), ringAt(up(T1, b.ribs, 0.165), T1, 0.09 * H * k, 0.052 * H * k), ringAt(up(T1, b.ribs, 0.205, -0.006), T1, 0.044 * H * k, 0.036 * H * k)];
  const skinAt = (deg: number, t: number, grow = 1.01): { p: V3; n: V3 } => { const f = clamp(t, 0, 0.999) * (trunk.length - 1), i = Math.floor(f), q = f - i, A = trunk[i], B = trunk[i + 1], r = (deg * Math.PI) / 180, c = mid(A.c, B.c, q), u = mid(A.u, B.u, q), v = mid(A.v, B.v, q); return { p: on(on(c, u, Math.sin(r) * grow), v, Math.cos(r) * grow), n: unit(add(mul(unit(u), Math.sin(r) / len(u)), mul(unit(v), Math.cos(r) / len(v)))) }; };
  const way = (pts: [number, number][], o: Omit<Detail, 'at' | 'n'>, fine = 5): Detail => { const q: [number, number][] = []; pts.forEach((p, i) => { if (!i) { q.push(p); return; } const a = pts[i - 1]; for (let j = 1; j <= fine; j++) q.push([lerp(a[0], p[0], j / fine), lerp(a[1], p[1], j / fine)]); }); const s = q.map(([d, t]) => skinAt(d, t)); return { at: s.map((x) => x.p), n: s.map((x) => x.n), ...o }; }, lineInk = mix(topColor, '#0c0a18', 0.72), chest: Detail[] = [];
  if (w.style === 'gi' || w.style === 'coat') { chest.push(way([[0, 0.98], [38, 0.98], [6, 0.56], [-4, 0.5], [-38, 0.98], [0, 0.98]], { fill: w.style === 'coat' ? mix(w.accent, '#ffffff', 0.1) : w.skin }, 6)); chest.push(way([[40, 1], [6, 0.56], [-26, 0.02]], { ink: lineInk, size: 1.1 })); chest.push(way([[-40, 1], [2, 0.5]], { ink: lineInk, size: 1.1 })); }
  if (w.style === 'jacket') { chest.push(way([[4, 0], [4, 0.96]], { ink: w.accent, size: 2 })); chest.push(way([[60, 0.62], [60, 0.4]], { ink: lineInk, size: 0.8 })); chest.push(way([[-150, 0.7], [-180, 0.62], [-210, 0.7]], { ink: w.accent, size: 2.4 })); }
  if (w.style === 'armour') { chest.push(way([[-70, 0.5], [0, 0.42], [70, 0.5]], { ink: lineInk, size: 1.2 })); chest.push(way([[-62, 0.86], [0, 0.78], [62, 0.86]], { ink: w.accent, size: 2 })); chest.push(way([[0, 0.78], [0, 0.12]], { ink: lineInk, size: 1 })); }
  if (bare) { chest.push(way([[-52, 0.6], [-14, 0.56], [0, 0.62], [14, 0.56], [52, 0.6]], { ink: lineInk, size: 0.8, taper: true })); chest.push(way([[0, 0.5], [0, 0.14]], { ink: lineInk, size: 0.6, most: 0.00126, taper: true })); for (const t of [0.42, 0.3]) chest.push(way([[-22, t], [22, t]], { ink: lineInk, size: 0.5, taper: true })); }
  if (w.style === 'shirt' || w.style === 'vest') chest.push(way([[-44, 0.985], [-20, 0.9], [0, 0.88], [20, 0.9], [44, 0.985]], { ink: lineInk, size: 0.9 }));
  put('trunk', { axis: [up(T0, b.hips, 0.05), up(T1, b.ribs, 0.17)], rank: 3, color: topColor, rings: trunk, on: chest });
  if (w.belt) { const y = (d: number) => up(T0, b.hips, d); put('belt', { axis: [y(0.03), y(0.058)], rank: 5, color: w.accent, pen: 0.9, rings: [ringAt(y(0.028), T0, 0.074 * H * k, 0.056 * H * k), ringAt(y(0.058), T0, 0.071 * H * k, 0.054 * H * k)] }); }
  // Neck and head.
  put('neck', { axis: [on(b.neck, T1[1], -0.01 * H), b.head], rank: 2, color: w.skin, rings: limb(on(b.neck, T1[1], -0.02 * H), on(b.head, b.headTurn[1], -0.2 * b.headTall), T1[2], [[0, 0.032 * H * Math.sqrt(k)], [1, 0.029 * H * Math.sqrt(k)]]) });
  head(b, w, who, id, list, hung, mood);
  if (w.scarf) put('scarf', { axis: [on(b.neck, T1[1], -0.008 * H), on(b.neck, T1[1], 0.03 * H)], rank: 7, color: w.accent, rings: [ringAt(on(b.neck, T1[1], -0.02 * H), T1, 0.062 * H, 0.056 * H), ringAt(on(b.neck, T1[1], 0.008 * H), T1, 0.066 * H, 0.06 * H), ringAt(on(b.neck, T1[1], 0.03 * H), T1, 0.05 * H, 0.046 * H)] });
  // Arms and what they hold.
  b.arms.forEach((a, i) => {
    const s = i ? 'r' : 'l', m = Math.sqrt(k), cloth = sleeve !== 'none', armK = w.style === 'armour' ? 1.18 : 1, f = a.hand[2], wide = sleeve === 'wide', long = sleeve === 'long' || wide, fold = (p: V3, q: V3, at: number, r: number, color: string): Detail => { const t = along(p, q, f), c = mid(p, q, at), pts = Array.from({ length: 7 }, (_, j) => { const g = -1.1 + (j / 6) * 2.2; return { p: add(c, add(mul(t[0], Math.sin(g) * r), mul(t[2], Math.cos(g) * r))), n: add(mul(t[0], Math.sin(g)), mul(t[2], Math.cos(g))) }; }); return { at: pts.map((x) => x.p), n: pts.map((x) => x.n), ink: mix(color, '#0c0a18', 0.72), size: 0.7, taper: true }; };
    const uc = cloth ? topColor : w.skin, fc = long ? topColor : w.gloves ? w.accent : w.skin;
    put(`upper_${s}`, { axis: [mid(a.shoulder, a.elbow, 0.12), a.elbow], rank: 3.4, color: uc, rings: limb(a.shoulder, a.elbow, f, [[-0.17, 0.014 * H * m], [-0.08, 0.027 * H * m * armK], [0.08, 0.0355 * H * m * armK], [0.4, 0.033 * H * m], [0.75, 0.0285 * H * m], [1.02, 0.026 * H * m]]), weld: [...(uc === topColor ? [{ to: id('trunk'), at: mid(a.shoulder, a.elbow, 0.03), r: 0.06 * H * k }] : [])] });
    if (sleeve === 'short') put(`cuff_${s}`, { axis: [mid(a.shoulder, a.elbow, 0.15), mid(a.shoulder, a.elbow, 0.62)], rank: 3.8, color: topColor, rings: limb(a.shoulder, a.elbow, f, [[-0.17, 0.017 * H * m], [-0.08, 0.029 * H * m], [0.1, 0.0385 * H * m], [0.62, 0.043 * H * m]]), weld: [{ to: id('trunk'), at: mid(a.shoulder, a.elbow, 0.03), r: 0.062 * H * k }] });
    put(`fore_${s}`, { axis: [a.elbow, a.wrist], rank: 3.6, color: fc, rings: limb(a.elbow, a.wrist, f, wide ? [[-0.04, 0.028 * H * m], [0.5, 0.036 * H], [0.98, 0.05 * H, 0.044 * H]] : [[-0.05, 0.0255 * H * m], [0.22, 0.0295 * H * m, 0.028 * H * m], [0.65, 0.022 * H * m], [1, 0.0175 * H * m]]), weld: fc === uc && sleeve !== 'short' ? [{ to: id(`upper_${s}`), at: a.elbow, r: 0.036 * H * m }] : [], on: long ? [fold(a.elbow, a.wrist, 0.1, 0.029 * H * m, topColor), fold(a.elbow, a.wrist, 0.2, 0.029 * H * m, topColor)] : [] });
    hand(b, w, i as 0 | 1, id, who, list, mood.grips[i], fc);
  });
  // Legs.
  b.legs.forEach((l, i) => {
    const s = i ? 'r' : 'l', m = Math.sqrt(k), f = l.foot[2], K = w.trousers === 'wide' ? 1.45 : w.trousers === 'loose' ? 1.16 : 1, front = unit(add(sub(l.knee, mid(l.hip, l.ankle)), mul(b.hipsTurn[2], 0.05 * H)), b.hipsTurn[2]), boots = w.shoe === 'boots';
    put(`thigh_${s}`, { axis: [mid(l.hip, l.knee, 0.1), l.knee], rank: 0.6, color: w.bottom, rings: limb(l.hip, l.knee, front, [[-0.06, 0.042 * H * m], [0.1, 0.053 * H * m, 0.055 * H * m], [0.5, 0.046 * H * m * Math.sqrt(K)], [0.85, 0.036 * H * m * K], [1.03, 0.0335 * H * m * K]]), weld: [{ to: id('pelvis'), at: l.hip, r: 0.075 * H * k }] });
    const cuffs = w.trousers === 'wide' ? 0.055 : w.trousers === 'loose' ? 0.034 : 0.0215, short = w.trousers === 'shorts', calf = limb(l.knee, l.ankle, front, short ? [[-0.05, 0.031 * H * m], [0.25, 0.036 * H * m, 0.038 * H * m], [0.6, 0.027 * H * m], [1, 0.0195 * H * m]] : [[-0.05, 0.033 * H * m * K], [0.26, 0.037 * H * m * K, 0.0385 * H * m * K], [0.62, 0.029 * H * m * K], [boots && K < 1.3 ? 0.72 : 0.93, cuffs * H * m]]);
    put(`calf_${s}`, { axis: [l.knee, l.ankle], rank: 0.4, color: short ? w.skin : legColor, rings: calf, weld: short ? [] : [{ to: id(`thigh_${s}`), at: l.knee, r: 0.045 * H * m * K }] });
    const shoeColor = w.shoe === 'bare' ? w.skin : w.shoe === 'wraps' ? mix(w.skin, '#ffffff', 0.55) : w.shoes, F = l.foot, at = (y: number, z: number): V3 => add(l.ankle, add(mul(F[1], y * H), mul(F[2], z * H))), ring = (y: number, z: number, u: number, v: number): Ring => ({ c: at(y, z), u: mul(F[0], u * H), v: mul(F[1], v * H) });
    if (boots) put(`boot_${s}`, { axis: [mid(l.knee, l.ankle, 0.45), l.ankle], rank: 0.5, color: shoeColor, rings: limb(l.knee, l.ankle, front, [[0.42, 0.037 * H * m], [0.5, 0.0365 * H * m], [0.8, 0.0265 * H * m], [1.04, 0.0245 * H * m]]) });
    else put(`ankle_${s}`, { axis: [mid(l.knee, l.ankle, 0.8), l.ankle], rank: 0.3, color: w.shoe === 'shoes' ? w.skin : shoeColor, pen: 0.8, rings: limb(l.knee, l.ankle, front, [[0.75, 0.021 * H * m], [1.05, 0.02 * H * m]]) });
    put(`foot_${s}`, { axis: [at(-0.01, -0.02), at(-0.026, 0.085)], rank: 0.5, color: shoeColor, rings: [ring(-0.016, -0.034, 0.014, 0.018), ring(-0.012, -0.022, 0.023, 0.028), ring(-0.013, 0.022, 0.025, 0.031), ring(-0.024, 0.07, 0.03, 0.02), ring(-0.03, 0.1, 0.022, 0.0135), ring(-0.032, 0.113, 0.01, 0.009)], weld: [{ to: id(boots ? `boot_${s}` : `ankle_${s}`), at: l.ankle, r: 0.034 * H }].slice(0, boots || w.shoe !== 'shoes' ? 1 : 0) }); void f;
  });
  // What hangs loose.
  const ribbon = (name: string, key: string, color: string, wide: number, tip: number, rank: number, face: V3) => { const p = hung.get(key); if (!p || p.length < 2) return; const faces: V3[][] = [], side = (i: number) => { const d = unit(sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)])); return mul(unit(cross(d, face), T1[0]), lerp(wide, tip, i / (p.length - 1)) * H); }; for (let i = 0; i + 1 < p.length; i++) { const a = side(i), c = side(i + 1); faces.push([sub(p[i], a), add(p[i], a), add(p[i + 1], c)], [sub(p[i], a), add(p[i + 1], c), sub(p[i + 1], c)]); } put(name, { axis: [p[0], p[p.length - 1]], rank, color, back: dim(color), faces, pen: 0.8 }); };
  if (w.scarf) for (const s of [1, -1]) ribbon(`scarf${s}`, `scarf${s}`, w.accent, 0.021, 0.034, 4, T1[2]);
  if (w.belt) for (const s of [1, -1]) ribbon(`beltend${s}`, `belt${s}`, w.accent, 0.012, 0.014, 6, T0[2]);
  if (w.headband) for (const s of [1, -1]) ribbon(`bandend${s}`, `band${s}`, w.accent, 0.01, 0.013, 4, b.headTurn[2]);
  for (const s of [1, -1]) { const all = Array.from({ length: 5 }, (_, i) => hung.get(`skirt${s}_${i}`)).filter((x): x is V3[] => !!x); for (let i = 0; i + 1 < all.length; i++) { const a = all[i], c = all[i + 1], faces: V3[][] = []; for (let j = 0; j + 1 < a.length; j++) { const q = s > 0 ? [a[j], a[j + 1], c[j + 1], c[j]] : [a[j], c[j], c[j + 1], a[j + 1]]; faces.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); } put(`skirt${s}_${i}`, { axis: [mid(a[0], c[0]), mid(a[a.length - 1], c[c.length - 1])], rank: 2.6, color: topColor, back: dim(topColor), faces, weld: [{ to: id(`skirt${s}_${i - 1}`), at: mid(a[0], a[a.length - 1]), r: 0.3 * H }].slice(0, i ? 1 : 0) }); } }
  for (const q of list) if (q.rings && q.rings.length > 2 && !q.hard && !q.id!.endsWith(':head')) q.rings = fine(q.rings); return list;
}
const dim = (c: string) => (c[0] === '#' ? mix(c, '#141026', 0.34) : c);

function hand(b: Body, w: Wear, i: 0 | 1, id: (s: string) => string, who: string, list: Solid[], grip: Grip, fore: string) {
  const H = b.size * 1.16, a = b.arms[i], t = a.hand, s = i ? 'r' : 'l', color = w.gloves ? w.accent : w.skin, m = i ? 1 : -1, armed = w.weapon !== 'none' && (i === 1 || w.weapon === 'daggers' || ['staff', 'spear', 'greatsword'].includes(w.weapon)), g = armed ? 'fist' : grip, at = (x: number, y: number, z: number): V3 => add(a.wrist, out(t, [x * H * m, y * H, z * H])), ring = (y: number, z: number, u: number, v: number): Ring => ringAt(at(0, y, z), t, u * H, v * H), weld = color === fore ? [{ to: id(`fore_${s}`), at: a.wrist, r: 0.022 * H }] : [];
  if (g === 'fist' || g === 'grab') {
    const line = (y0: number, y1: number, x: number): Detail => ({ at: [at(x, y0, 0.0215), at(x, y1, 0.0195)], n: [t[2], add(t[2], mul(t[1], 0.6))], ink: mix(color, '#0c0a18', 0.72), size: 0.55 });
    list.push({ who, id: id(`hand_${s}`), axis: [a.wrist, at(0, 0.05, 0)], rank: 3.9, color, rings: [ring(-0.004, 0, 0.0165, 0.0155), ring(0.012, 0, 0.0235, 0.018), ring(0.036, 0.001, 0.0265, 0.0215), ring(0.052, 0, 0.022, 0.0175)], weld, on: [line(0.03, 0.053, -0.012), line(0.03, 0.054, 0), line(0.03, 0.053, 0.012)] });
    list.push({ who, id: id(`thumb_${s}`), axis: [at(-0.02, 0.014, 0.012), at(-0.004, 0.04, 0.026)], rank: 4.1, color, pen: 0.7, rings: limb(at(-0.022, 0.012, 0.008), at(0.0, 0.036, 0.0245), t[2], [[0, 0.0085 * H], [0.6, 0.009 * H], [1, 0.0065 * H]]), weld: [{ to: id(`hand_${s}`), at: at(-0.02, 0.012, 0.008), r: 0.012 * H }] });
  } else {
    const flat = g === 'blade' ? 0.017 : 0.0225, tip = g === 'blade' ? 0.008 : 0.014, line = (x: number): Detail => ({ at: [at(x, 0.05, 0.008), at(x * 0.95, 0.088, 0.006)], n: [t[2], t[2]], ink: mix(color, '#0c0a18', 0.72), size: 0.5 }), back = (x: number): Detail => ({ at: [at(x, 0.05, -0.008), at(x * 0.95, 0.088, -0.006)], n: [mul(t[2], -1), mul(t[2], -1)], ink: mix(color, '#0c0a18', 0.72), size: 0.5 });
    list.push({ who, id: id(`hand_${s}`), axis: [a.wrist, at(0, 0.09, 0)], rank: 3.9, color, rings: [ring(-0.004, 0, 0.0165, 0.0145), ring(0.02, 0, 0.0235, 0.0105), ring(0.05, 0, flat + 0.002, 0.0085), ring(0.085, 0.002, flat, 0.006), ring(0.1, 0.003, tip, 0.004)], weld, on: g === 'open' ? [line(-0.011), line(0), line(0.011), back(-0.011), back(0), back(0.011)] : [line(0), back(0)] });
    list.push({ who, id: id(`thumb_${s}`), axis: [at(-0.02, 0.014, 0), at(-0.036, 0.05, 0.008)], rank: 4, color, pen: 0.8, rings: limb(at(-0.016, 0.01, 0), at(g === 'blade' ? -0.022 : -0.038, 0.052, 0.008), t[2], [[0, 0.0095 * H], [0.55, 0.0085 * H], [1, 0.005 * H]]), weld: [{ to: id(`hand_${s}`), at: at(-0.018, 0.014, 0), r: 0.014 * H }] });
  }
  if (i === 1 || w.weapon === 'daggers') { const arms = weaponOf(b, w), q = w.weapon === 'daggers' ? arms[i === 1 ? 0 : 1] : arms[0]; if (q) weapon(q, w, b.size, id(`weapon_${s}`), who, list); }
}
function weapon(q: { grip: V3; tip: V3; tail: V3; flat: V3 }, w: Wear, H: number, id: string, who: string, list: Solid[]) {
  const d = unit(sub(q.tip, q.grip)), t = along(q.grip, q.tip, q.flat), long = len(sub(q.tip, q.grip)), at = (k: number) => on(q.grip, d, k * H), r = (k: number, u: number, v: number): Ring => ringAt(at(k), t, u * H, v * H), wood = mix(w.accent, '#3a2418', 0.62);
  if (w.weapon === 'staff' || w.weapon === 'spear') { list.push({ who, id, axis: [q.tail, q.tip], rank: 3.7, color: wood, rings: [ringAt(q.tail, t, 0.009 * H, 0.009 * H), ringAt(q.tip, t, 0.009 * H, 0.009 * H)] }); if (w.weapon === 'spear') { const T = long / H; list.push({ who, id: `${id}t`, axis: [at(T), at(T + 0.13)], rank: 3.8, color: w.metal, hard: true, rings: [r(T, 0.007, 0.007), r(T + 0.03, 0.026, 0.005), r(T + 0.13, 0.001, 0.001)] }); } return; }
  const big = w.weapon === 'greatsword', wide = big ? 0.036 : w.weapon === 'daggers' ? 0.013 : 0.0135, L = long / H;
  list.push({ who, id: `${id}h`, axis: [q.tail, q.grip], rank: 3.7, color: wood, rings: [ringAt(q.tail, t, 0.0105 * H, 0.0095 * H), r(0.035, 0.0095, 0.0085)] });
  list.push({ who, id: `${id}g`, axis: [at(0.035), at(0.045)], rank: 4.2, color: w.accent, rings: [r(0.036, big ? 0.06 : 0.03, big ? 0.014 : 0.026), r(0.046, big ? 0.06 : 0.03, big ? 0.014 : 0.026)] });
  const line: Detail = { at: [on(at(0.06), t[2], 0.004 * H), on(at(L * 0.9), t[2], 0.004 * H)], n: [t[2], t[2]], ink: mix(w.metal, '#0c0a18', 0.45), size: 0.6 }, line2: Detail = { ...line, at: line.at.map((p) => on(p, t[2], -0.008 * H)), n: [mul(t[2], -1), mul(t[2], -1)] };
  list.push({ who, id, axis: [at(0.05), q.tip], rank: 3.8, color: w.metal, hard: true, pen: 0.85, rings: [r(0.045, wide, 0.0035), r(L * 0.88, wide * (big ? 1.05 : 0.9), 0.003), r(L, 0.0015, 0.001)], on: [line, line2] });
}

function head(b: Body, w: Wear, who: string, id: (s: string) => string, list: Solid[], hung: Map<string, V3[]>, mood: Mood) {
  const T = b.headTall, tr = b.headTurn, ink = mix(w.skin, '#0c0a18', 0.82), hairInk = mix(w.hair, '#05040c', 0.6), axis: [V3, V3] = [on(b.head, tr[1], -0.3 * T), on(b.head, tr[1], 0.3 * T)], on_: Detail[] = [], P = (pts: [number, number][], grow = 1.012) => { const s = pts.map(([d, y]) => onHead(b, d, y, grow)); return { at: s.map((x) => x.p), n: s.map((x) => x.n) }; };
  const f = mood.face, eye = { calm: [0.07, 0.085, 0.055, 0.17, 0], angry: [0.03, 0.075, 0.068, 0.115, -0.075], shout: [0.035, 0.085, 0.08, 0.125, -0.08], hurt: [0.0, 0.0, 0.0, 0.14, 0.05], smirk: [0.045, 0.06, 0.05, 0.13, -0.03], shut: [0, 0, 0, 0.13, -0.01], wide: [0.1, 0.115, 0.09, 0.21, 0.03] }[f], Y = -0.07, shut = mood.blink || f === 'shut' || f === 'hurt', [lx, ly] = mood.look ?? [0, 0];
  if (!w.mask) on_.push({ ...P([[1, -0.17], [4, -0.215], [-2, -0.225]]), ink, size: 0.65, most: 0.00136, taper: true });
  for (const s of [1, -1]) {
    const c = 24, wd = 13.5, top = (u: number) => Y + (u < 0 ? lerp(eye[1], eye[0], -u) : lerp(eye[1], eye[2], u)) * (1 - 0.18 * u * u), low = (u: number) => Y - 0.06 * (1 - u * u) - 0.012 * (1 - Math.abs(u)), us = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
    if (shut) { const g = f === 'hurt' ? -1 : 1; on_.push({ ...P(us.map((u): [number, number] => [s * (c + u * wd), Y - 0.01 - g * 0.03 * (1 - u * u)])), ink, size: 1.5, most: 0.00315, taper: true }); if (f === 'hurt') on_.push({ ...P([[s * (c - wd), Y + 0.045], [s * (c - wd * 0.3), Y - 0.0]]), ink, size: 1, most: 0.0021, taper: true }); }
    else {
      on_.push({ ...P([...us.map((u): [number, number] => [s * (c + u * wd), top(u)]), ...us.slice().reverse().map((u): [number, number] => [s * (c + u * wd), low(u)])]), fill: '#fdfdff' });
      const ix = c + s * lx * 5 - 1.5, rx = f === 'wide' ? 5 : 7, ry = f === 'wide' ? 0.05 : 0.075, disc = (kx: number, ky: number, ox = 0, oy = 0) => P(Array.from({ length: 14 }, (_, i): [number, number] => { const g = (i / 14) * Math.PI * 2, d = ix + ox + Math.cos(g) * rx * kx, u = clamp((d - c) / wd, -1, 1); return [s * d, clamp(Y + 0.012 + ly * 0.03 + oy + Math.sin(g) * ry * ky, low(u), top(u))]; }), 1.018);
      on_.push({ ...disc(1, 1), fill: w.eyes }); on_.push({ ...disc(0.55, 0.6), fill: '#0d0b16' }); on_.push({ ...disc(0.28, 0.24, s * 2.2, 0.026), fill: '#ffffff' });
      on_.push({ ...P(us.map((u): [number, number] => [s * (c + u * wd * 1.06), top(u) + 0.004])), ink, size: 1.9, most: 0.00399, taper: true }); on_.push({ ...P([-0.3, 0, 0.35, 0.8].map((u): [number, number] => [s * (c + u * wd), low(u)])), ink, size: 0.6, most: 0.00126, taper: true });
    }
    on_.push({ ...P([-1.05, -0.4, 0.3, 1.2].map((u): [number, number] => [s * (c + u * wd), Y + eye[3] + (u < 0 ? eye[4] * -u : 0) - (u > 0.3 ? 0.03 * u : 0)]), 1.03), ink: mix(w.hair, '#0c0a18', 0.5), size: 2.3, most: 0.00483, taper: true });
  }
  if (w.mask) { const row = [-78, -50, -25, 0, 25, 50, 78]; on_.push({ ...P([...row.map((d): [number, number] => [d, -0.2 + Math.abs(d) * 0.0012]), ...row.slice().reverse().map((d): [number, number] => [d, -0.49 + Math.abs(d) * 0.0018])], 1.03), fill: w.accent }); on_.push({ ...P(row.map((d): [number, number] => [d, -0.2 + Math.abs(d) * 0.0012]), 1.03), ink, size: 0.9 }); }
  else {
    const M = -0.33, open = f === 'shout' ? 0.095 : f === 'hurt' ? 0.05 : f === 'wide' ? 0.04 : 0;
    if (open) { const wd = f === 'wide' ? 8 : 17, us = [-1, -0.6, -0.2, 0.2, 0.6, 1], a = us.map((u): [number, number] => [u * wd, M + 0.022 - Math.abs(u) * 0.006]), c = us.slice().reverse().map((u): [number, number] => [u * wd * 0.86, M - open * (1 - u * u * 0.55)]); on_.push({ ...P([...a, ...c]), fill: '#7c1f33', ink, size: 0.9, shut: true }); on_.push({ ...P([...a, ...us.slice().reverse().map((u): [number, number] => [u * wd * 0.93, M + 0.0 - Math.abs(u) * 0.004])], 1.016), fill: '#ffffff' }); }
    else on_.push({ ...P(f === 'smirk' ? [[-10, M], [2, M - 0.008], [16, M + 0.026]] : f === 'angry' ? [[-13, M - 0.012], [-4, M + 0.004], [6, M + 0.004], [14, M - 0.014]] : [[-9, M], [0, M - 0.004], [9, M]]), ink, size: 1, most: 0.0021, taper: true });
  }
  list.push({ who, id: id('head'), axis, rank: 5, color: w.skin, rings: SKULL.map(([y, u, v, z]) => ringAt(add(b.head, out(tr, [0, y * T, z * T])), tr, u * T, v * T)), weld: [{ to: id('neck'), at: on(b.head, tr[1], -0.4 * T), r: 0.14 * T }].slice(0, 0), on: on_ });
  if (w.hairStyle !== 'hood') for (const s of [1, -1]) { const e = onHead(b, s * 96, -0.09, 1.02), up = tr[1], fr = tr[2], sd = mul(tr[0], s), q = (x: number, y: number, z: number): V3 => add(e.p, add(mul(fr, x * T), add(mul(up, y * T), mul(sd, z * T)))), pts: V3[] = [q(0.03, -0.09, 0), q(0.055, 0.0, 0.01), q(0.03, 0.075, 0.03), q(-0.045, 0.085, 0.06), q(-0.075, 0.02, 0.06), q(-0.04, -0.06, 0.03)]; list.push({ who, id: id(`ear${s}`), axis: [q(0, -0.05, 0.03), q(0, 0.05, 0.03)], rank: 7, color: w.skin, back: dim(w.skin), pen: 0.75, faces: [s > 0 ? pts.slice().reverse() : pts] }); }
  if (w.hairStyle === 'bald') { if (w.headband) band(b, w, who, id, list, axis); return; }
  const hood = w.hairStyle === 'hood', color = hood ? w.top : w.hair, line = (d: number) => { const a = Math.abs(((d + 540) % 360) - 180); return hood ? (a < 62 ? lerp(0.26, 0.05, a / 62) : a < 78 ? lerp(0.05, -0.34, (a - 62) / 16) : -0.46) : a < 55 ? lerp(0.27, 0.19, a / 55) : a < 78 ? lerp(0.19, 0.02, (a - 55) / 23) : a < 92 ? lerp(0.02, -0.06, (a - 78) / 14) : a < 112 ? lerp(-0.06, -0.34, (a - 92) / 20) : -0.36; }, grow = hood ? 1.16 : 1.075, N = 24, rows = 6, faces: V3[][] = [];
  for (let i = 0; i < N; i++) { const d0 = (i / N) * 360, d1 = ((i + 1) / N) * 360; for (let j = 0; j < rows; j++) { const p = (d: number, q: number) => onHead(b, d, lerp(line(d), 0.5, 1 - (1 - q / rows) ** 1.7), grow).p, a = p(d0, j), c = p(d1, j), e = p(d1, j + 1), g = p(d0, j + 1); faces.push([a, c, e, g]); } }
  list.push({ who, id: id('cap'), axis, rank: 6, color, line: hood ? undefined : hairInk, faces });
  if (hood) return;
  // Locks: where on the head, how long, which way they go beside straight out, and how broad.
  const locks: [number, number, number, V3, number][] = w.hairStyle === 'spiky' ? [[0, 0.44, 0.52, [0.15, 0.9, -0.2], 0.16], [35, 0.38, 0.55, [0.4, 0.75, -0.3], 0.16], [-35, 0.38, 0.5, [-0.4, 0.75, -0.3], 0.16], [75, 0.26, 0.52, [0.5, 0.35, -0.5], 0.15], [-75, 0.26, 0.55, [-0.5, 0.35, -0.5], 0.15], [180, 0.4, 0.55, [0, 0.6, -0.7], 0.17], [140, 0.3, 0.58, [0.3, 0.3, -0.7], 0.16], [-140, 0.3, 0.58, [-0.3, 0.3, -0.7], 0.16], [180, 0.08, 0.5, [0, -0.1, -0.7], 0.16], [125, 0.0, 0.42, [0.3, -0.3, -0.6], 0.14], [-125, 0.0, 0.42, [-0.3, -0.3, -0.6], 0.14], [100, 0.12, 0.36, [0.5, -0.2, -0.5], 0.12], [-100, 0.12, 0.36, [-0.5, -0.2, -0.5], 0.12]] : w.hairStyle === 'topknot' ? [[180, 0.47, 0.4, [0, 1, -0.5], 0.13]] : w.hairStyle === 'short' ? [[60, 0.36, 0.2, [0.5, 0.2, -0.4], 0.17], [-60, 0.36, 0.2, [-0.5, 0.2, -0.4], 0.17], [180, 0.1, 0.22, [0, -0.7, -0.3], 0.2], [140, 0.0, 0.2, [0.3, -0.8, -0.2], 0.17], [-140, 0.0, 0.2, [-0.3, -0.8, -0.2], 0.17]] : [];
  if (w.hairStyle !== 'topknot') locks.push(...([[0, 0.3, 0.3, [0.35, -1.5, 0.2], 0.1], [20, 0.31, 0.34, [0.5, -1.5, 0.1], 0.1], [-20, 0.31, 0.28, [-0.1, -1.5, 0.2], 0.1], [42, 0.28, 0.36, [0.5, -1.6, 0], 0.095], [-42, 0.28, 0.34, [-0.4, -1.6, 0], 0.095], [66, 0.2, 0.4, [0.3, -1.8, 0], 0.085], [-66, 0.2, 0.4, [-0.3, -1.8, 0], 0.085]] as typeof locks));
  locks.forEach(([deg, y, long, bias, wide], i) => { const a = onHead(b, deg, y, 1.0), d = unit(add(a.n, out(tr, bias))), L = long * T, tip = add(on(a.p, d, L), out(tr, [0, i > 12 || y < 0.33 ? -0.02 * T : 0, 0])), bendTo = on(mid(a.p, tip, 0.55), a.n, 0.09 * L), flat = a.n; list.push({ who, id: id(`lock${i}`), axis: [on(a.p, a.n, 0.03 * T), tip], rank: 8, color, line: hairInk, pen: 0.85, rings: [ringAt(a.p, along(a.p, bendTo, flat), wide * T, wide * 0.62 * T), ringAt(bendTo, along(a.p, tip, flat), wide * 0.72 * T, wide * 0.42 * T), ringAt(tip, along(bendTo, tip, flat), 0.004 * T, 0.004 * T)], weld: [{ to: id('cap'), at: a.p, r: wide * 1.15 * T }], hard: true }); });
  for (const key of ['pony', 'lock118', 'lock150', 'lock180', 'lock210', 'lock242']) { const p = hung.get(key); if (!p) continue; const n = p.length, wide = key === 'pony' ? 0.13 : 0.17; list.push({ who, id: id(key), axis: [p[0], p[n - 1]], rank: 4, color, line: hairInk, rings: p.map((c, i) => { const u = i / (n - 1), q = along(p[Math.max(0, i - 1)], p[Math.min(n - 1, i + 1)], tr[2]), r = wide * T * (key === 'pony' ? (0.45 + 1.1 * Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.12))) * (1 - u * 0.4) : 1 - 0.85 * u ** 2.2); return ringAt(c, q, Math.max(0.004 * T, u > 0.99 ? 0.01 * T : r), Math.max(0.004 * T, u > 0.99 ? 0.01 * T : r * 0.6)); }), weld: [{ to: id('cap'), at: p[0], r: wide * 1.3 * T }] }); }
  if (w.headband) band(b, w, who, id, list, axis);
}
function band(b: Body, w: Wear, who: string, id: (s: string) => string, list: Solid[], axis: [V3, V3]) { const faces: V3[][] = [], N = 20; for (let i = 0; i < N; i++) { const p = (d: number, y: number) => onHead(b, d, y, 1.1).p, d0 = (i / N) * 360, d1 = ((i + 1) / N) * 360; faces.push([p(d0, 0.12), p(d1, 0.12), p(d1, 0.225), p(d0, 0.225)]); } list.push({ who, id: id('band'), axis, rank: 7.5, color: w.accent, pen: 0.8, faces }); }
