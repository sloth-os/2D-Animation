import { clamp, lerp } from '../anim.ts';
import { mix } from '../motion/theme.ts';
import { put, type Mark } from '../space/paint.ts';
import { hull } from '../space/vec.ts';
import type { Ctx } from '../types.ts';
import { browForm, eyeForm, type EyeShape } from './forms.ts';
import { hairOf, type Hair } from './hair.ts';
import type { Look, Sign } from './look.ts';
import { bent, oval, Pad } from './pad.ts';
import { signOf, wet } from './signs.ts';
import { Eye3, Face3, NOSES, outlineOf, type Bones, type Nose, type Skull, type Snout, type V2, type V3 } from './skull.ts';

/** How a drawn head looks. It is drawn from these words alone, from every side. */
export interface HeadLook {
  skin: string; hair: string; eyes: string; /** Painted lips. */ lips: string | null; bones: Bones; nose: Nose; snout?: Snout;
  eye: { style: EyeStyle; size: number; tall: number; slant: number; gap: number; lashes: number }; brow: { thick: number; arch: number; color?: string }; mouth: { size: number };
  hairStyle: Hair; ears: Ears; beard: Beard; glasses: string | null; hat?: { kind: Hat; color: string }; freckles: boolean; /** 0 is young, 1 is old: folds and hollows. */ age: number;
  /** How strong the shadows are, 0 for flat colour. */ shade: number; /** How thick the lines are, 1 is usual. */ line: number; ink?: string;
}
export const EYE_STYLES = ['anime', 'cartoon', 'real', 'dot'] as const; export type EyeStyle = (typeof EYE_STYLES)[number];
export const EARS = ['human', 'pointed', 'cat', 'dog', 'bear', 'rabbit', 'none'] as const; export type Ears = (typeof EARS)[number];
export const HATS = ['hat', 'cap', 'crown', 'band'] as const; export type Hat = (typeof HATS)[number];
export const BEARDS = ['none', 'stubble', 'moustache', 'goatee', 'full'] as const; export type Beard = (typeof BEARDS)[number];
export const PLAIN_HEAD: HeadLook = { skin: '#f2c4a0', hair: '#4a2c20', eyes: '#4d7fb8', lips: null, bones: { wide: 0, jaw: 0, chin: 0, cheeks: 0, back: 0 }, nose: 'button', eye: { style: 'anime', size: 1, tall: 0, slant: 0, gap: 0, lashes: 0.5 }, brow: { thick: 1, arch: 0 }, mouth: { size: 1 }, hairStyle: 'tousled', ears: 'human', beard: 'none', glasses: null, freckles: false, age: 0, shade: 1, line: 1 };

/** Where to draw it: the middle of the head, how high it is, and what the frame is. */
export interface HeadAt {
  x: number; y: number; tall: number; sec: number; sign?: { sign: Sign; since: number } | null; /** Which way the body stands, in degrees: the head turns on top of that. */ yaw?: number; /** Or the whole view, for a head in a scene with a camera. */ eye?: Eye3;
  /** How the head turned a moment ago, so that hair comes after it: degrees a second across and down. */ swing?: V2; /** Which half to draw: hair behind the neck, or everything else. Both without it. */ layer?: 'back' | 'front'; who?: string;
  /** The way to the light in the picture (right, up, to us), and what a colour is in the shadow. */ light?: V3; dark?: (color: string, k?: number) => string; /** Colour and width of the pen. */ pen?: { color: string; size: number };
}
const SHAPES: Record<EyeStyle, EyeShape> = { anime: { tall: 0.86, slant: 0.1, iris: 0.9, sharp: 0.55 }, cartoon: { tall: 0.98, slant: 0, iris: 0.56, sharp: 0.1 }, real: { tall: 0.46, slant: 0.12, iris: 1.02, sharp: 0.85 }, dot: { tall: 0.85, slant: 0, iris: 0.7, sharp: 0 } };

export function skullOf(h: HeadLook): Skull { const half = 0.09 * h.eye.size * (h.eye.style === 'cartoon' ? 0.98 : 1), n = h.snout; return { bones: h.bones, nose: h.nose, ...(n && { snout: n }), mouth: { y: n ? n.high - 0.095 : -0.305 - 0.008 * h.bones.chin, half: (n ? 0.092 : 0.09) * h.mouth.size }, eye: { x: 0.152 + 0.03 * h.eye.gap, y: -0.066 + (n ? 0.06 : 0), half } }; }
const wrap = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180, US = (n: number, a = -1, b = 1) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), U16 = US(16), U24 = US(24), thin = (t: number) => Math.sin(Math.PI * clamp(t * 0.94 + 0.03, 0, 1)) ** 0.6;

/** Draws a head on a canvas. */
export function drawHead(ctx: Ctx, h: HeadLook, l: Look, at: HeadAt) { put(ctx, headMarks(h, l, at)); }

/** What the parts of a head share while it is drawn. */
interface Work { pad: Pad; h: HeadLook; l: Look; f: Face3; eye: Eye3; P: (p: V3) => V2; /** The same, but never past the outline of the head. */ Q: (p: V3) => V2; near: (p: V3) => number; T: number; W: number; ink: string; skin: string; dim: string; crease: string; yaw: number; way: number; aside: number; sec: number }

/** A head from any side, with whatever its face does, as areas and lines. */
export function headMarks(h: HeadLook, l: Look, at: HeadAt): Mark[] {
  const T = at.tall, eye = at.eye ?? Eye3.of(wrap(l.turn + (at.yaw ?? 0)), l.nod, l.tilt), s = skullOf(h), f = new Face3(s, l), onPage = ([x, y]: readonly number[]): V2 => [at.x + x * T, at.y + y * T], P = (p: V3): V2 => onPage(eye.see(p)), near = (p: V3) => eye.turn(p)[2], W = (at.pen ? at.pen.size : T * 0.0125) * h.line, ink = h.ink ?? at.pen?.color ?? mix(mix(h.skin, '#1a0d1c', 0.86), '#1a0d1c', 0.3), skin = l.blush < 0 ? mix(h.skin, '#b9c4d8', -l.blush * 0.42) : h.skin;
  const tone = at.dark ?? ((c: string, k = 1) => mix(c, mix('#7a3a5a', c, 0.25), 0.34 * h.shade * k)), dim = tone(skin), hairDim = at.dark ? at.dark(h.hair) : mix(h.hair, '#170d22', 0.3 * h.shade), yaw = eye.yaw, way = Math.sign(yaw) || 1, aside = clamp(Math.abs(yaw) / 75, 0, 1), away = Math.abs(yaw) > 97 || Math.abs(eye.pitch) > 78, pad = new Pad(at.who);
  const hair = hairOf(h, f, eye, at.swing ?? [0, 0], at.sec, at.light), hairInk = at.pen && at.dark ? mix(ink, h.hair, 0.25) : mix(h.hair, '#120a18', 0.62), page = (list: V2[][]) => list.map((p) => p.map(onPage)); if (at.layer !== 'front') pad.rim(page(hair.back), mix(h.hair, hairDim, 0.95), hairInk, W); if (at.layer === 'back') return pad.marks;
  // The head itself: one outline from whichever side it is seen.
  const grid: V3[][] = [], ROW = 44, COL = 56; for (let j = 0; j <= ROW; j++) { const y = -0.5 + (j / ROW) ** 0.92, r: V3[] = []; for (let i = 0; i < COL; i++) r.push(eye.turn(f.at((i / COL) * 360 - 180, Math.min(0.5, y)))); grid.push(r); } const rim = outlineOf(grid), n = rim.length / 2, lo = rim[n - 1][1], hi = rim[0][1], edge = rim.map((p) => onPage(eye.lean(p)));
  const Q = (p: V3): V2 => { const q = eye.turn(p), i = clamp(Math.round(((hi - q[1]) / (hi - lo || 1)) * (n - 1)), 0, n - 1) || 0; return onPage(eye.lean([clamp(q[0], rim[2 * n - 1 - i][0], rim[i][0]), q[1]])); };
  const w: Work = { pad, h, l, f, eye, P, Q, near, T, W, ink, skin, dim, crease: mix(skin, ink, 0.55), yaw, way, aside, sec: at.sec }; ears(w, false); pad.rim([edge], skin, ink, W);
  if (h.shade > 0) {
    const L = at.light ?? [-0.42, 0.5, 0.76], cut = at.light ? 0.02 : 0.2, d = grid.map((r, j) => r.map((_, i) => { const a = r[(i + 1) % COL], b = r[(i + COL - 1) % COL], c = grid[Math.min(ROW, j + 1)][i], e = grid[Math.max(0, j - 1)][i], ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - e[0], vy = c[1] - e[1], vz = c[2] - e[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = Math.hypot(nx, ny, nz) || 1; return (nx * L[0] + ny * L[1] + nz * L[2]) / q - cut; })), all: V2[][] = [], V = (p: readonly number[]): V2 => onPage(eye.lean(p));
    for (let j = 0; j < ROW; j++) for (let i = 0; i < COL; i++) { const k = (i + 1) % COL, q: [V3, number][] = [[grid[j][i], d[j][i]], [grid[j][k], d[j][k]], [grid[j + 1][k], d[j + 1][k]], [grid[j + 1][i], d[j + 1][i]]], [a, b, c] = [q[0][0], q[1][0], q[2][0]]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0 || q.every((x) => x[1] >= 0)) continue; const out: V2[] = []; for (let m = 0; m < 4; m++) { const [p0, d0] = q[m], [p1, d1] = q[(m + 1) % 4]; if (d0 < 0) out.push(V(p0)); if (d0 < 0 !== d1 < 0) { const t = d0 / (d0 - d1); out.push(V([lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t)])); } } if (out.length > 2) all.push(out); } pad.fill(all, dim);
  }
  if (!away) {
    if (h.shade > 0) shadeOfHair(w, hair.fringe); skinMarks(w); if (h.snout) snoutOf(w); else nose(w); for (const side of [-1, 1] as const) { const closer = side === -way || Math.abs(yaw) < 1; if (Math.abs(yaw) > 56 && !closer) continue; oneEye(w, side, closer); } mouth(w); if (h.beard !== 'none') beard(w);
  }
  ears(w, true); pad.rim(page(hair.over), h.hair, hairInk, W); if (h.shade > 0) { pad.fill(page(hair.dark), hairDim); if (!at.dark) pad.fill(page(hair.light), mix(h.hair, '#fff0dc', 0.2)); } for (const q of page(hair.lines)) pad.brush(q, (t) => W * 0.85 * Math.min(1, t * 2.2), hairInk);
  if (!away) { for (const side of [-1, 1] as const) { const closer = side === -way || Math.abs(yaw) < 1; if (Math.abs(yaw) > 66 && !closer) continue; brow(w, side, closer); } if (h.glasses) glasses(w, h.glasses); wet(pad, l, f, P, T, W, at.sec, s.eye, yaw); }
  if (h.hat) hatOf(w, h.hat); if (at.sign) signOf(pad, at.sign.sign, at.sign.since, at.sec, { x: at.x, y: at.y, tall: T, top: P([0, 0.5, 0]), near: P([way > 0 ? -0.24 : 0.24, 0.3, 0.2]) }); return pad.marks;
}

/** Hair throws its shadow on the brow: the ends of the locks once more, a little lower, but only where there is skin. */
function shadeOfHair({ pad, dim, P, f }: Work, fringe: { deg: number; low: number }[]) { if (fringe.length < 2) return; const pts = fringe.slice().sort((a, b) => a.deg - b.deg), top = pts.map((q) => P(f.at(q.deg, 0.4, 1.002))), low = pts.map((q) => P(f.at(q.deg, q.low, 1.002))); pad.fill([...top, ...low.reverse()], dim); }
/** Colour in the cheeks, folds, freckles and the marks of years. */
function skinMarks({ pad, h, l, f, Q, T, W, dim, crease }: Work) {
  const red = mix(h.skin, '#e5344f', 0.62), s = f.s, old = h.age;
  if (l.blush > 0.05) for (const side of [-1, 1]) { const ring = (k: number): V2[] => Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2; return Q(f.on(side * (0.205 + Math.cos(a) * 0.082 * k), s.eye.y - 0.125 + Math.sin(a) * 0.045 * k, 0.003)); }); for (const [k, a] of [[1.12, 0.14], [0.92, 0.18], [0.7, 0.22], [0.45, 0.24]]) pad.fill(ring(k), red, a * clamp(l.blush, 0, 1)); if (l.blush > 0.6) for (const d of [-0.026, 0, 0.026]) pad.brush([Q(f.on(side * 0.205 + d + 0.012, s.eye.y - 0.103)), Q(f.on(side * 0.205 + d - 0.012, s.eye.y - 0.147))], (t) => W * 0.55 * thin(t), mix(red, '#8a1030', 0.3), 0.75); }
  if (l.blush < -0.3) for (const [y, a] of [[0.05, 0.12], [0.13, 0.14], [0.21, 0.16], [0.29, 0.16]]) pad.fill([...US(14).map((u) => Q(f.on(u * 0.4, y, 0.002))), ...US(14, 1, -1).map((u) => Q(f.on(u * 0.36, 0.42, 0.002)))], '#46547f', a * -l.blush);
  if (h.freckles) for (const side of [-1, 1]) for (let i = 0; i < 7; i++) { const q = Q(f.on(side * (0.12 + 0.13 * ((i * 0.618) % 1)), s.eye.y - 0.1 - 0.05 * ((i * 0.37) % 1), 0.002)); pad.fill(oval(q[0], q[1], T * 0.0055, T * 0.0055, 0, 8), mix(h.skin, '#a5532f', 0.55)); }
  for (const side of [-1, 1] as const) {
    // From the wing of the nose round the corner of the mouth.
    const m = f.m, k = clamp(m.fold[side < 0 ? 0 : 1] + old * 0.5, 0, 1); if (k > 0.08 && !s.snout) { const nw = NOSES[h.nose], cx = side * (m.wide + 0.3) * s.mouth.half + m.x * s.mouth.half, cy = s.mouth.y - m.line(side) * s.mouth.half - 0.006; pad.brush(US(9, 0.12, 1).map((t) => Q(f.on(lerp(side * nw.wide * 1.25, cx, t ** 0.62), lerp(nw.high + 0.006, cy, t), 0.002))), (t) => W * 0.95 * (0.4 + 0.6 * k) * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)), crease, 0.75 * k); }
    const bag = clamp(old * 0.7 + l.squint * 0.6 + (l.shine < -0.4 ? 0.35 : 0) + l.joy * 0.2 - 0.12, 0, 1); if (bag > 0.05) pad.brush(US(8, -0.75, 0.6).map((u) => Q(f.on(side * (s.eye.x + u * s.eye.half * 0.95), s.eye.y - s.eye.half * (1.02 - 0.25 * l.squint) - 0.018 * (1 - u * u), 0.004))), (t) => W * 0.7 * thin(t), crease, 0.7 * bag);
    if (l.sneer > 0.15 && !s.snout) for (const q of [0, 1]) pad.brush(US(5, 0, 1).map((t) => Q(f.on(side * (0.022 + 0.026 * t), s.eye.y - 0.02 - q * 0.024 - 0.048 * t * (1 - t), 0.004))), (t) => W * 0.7 * thin(t), crease, l.sneer * 0.9);
  }
  const raise = clamp(l.brows * 1.1 - 0.42 + old * 0.6 + l.pinch * Math.max(0, -l.frown) * 0.8, 0, 1); if (raise > 0.08) for (const [i, y] of [0.215, 0.255].entries()) pad.brush(US(10).map((u) => Q(f.on(u * (0.14 - 0.03 * i), y + 0.012 * Math.cos(u * 3) + (l.frown < -0.3 ? 0.03 * (1 - Math.abs(u)) : 0), 0.002))), (t) => W * 0.7 * thin(t), crease, raise * 0.75);
  const knot = clamp(l.pinch * 0.75 + Math.max(0, l.frown) * 0.55 - 0.25, 0, 1); if (knot > 0.05) for (const side of [-1, 1]) pad.brush(US(5, 0, 1).map((t) => Q(f.on(side * (0.02 + 0.012 * Math.sin(t * 3) - l.pinch * 0.004), s.eye.y + 0.1 + 0.065 * t - Math.max(0, l.frown) * 0.012, 0.004))), (t) => W * 0.95 * thin(t), crease, knot);
  const hollow = clamp(Math.max(-l.puff - 0.1, (old - 0.5) * 1.4, -h.bones.cheeks - 0.2), 0, 1); if (hollow > 0.1) for (const side of [-1, 1]) pad.fill([...US(6, 0, 1).map((t) => Q(f.on(side * lerp(0.3, 0.17, t), lerp(-0.12, -0.33, t), 0.001))), ...US(6, 1, 0).map((t) => Q(f.on(side * (lerp(0.3, 0.17, t) + 0.035 * Math.sin(t * Math.PI)), lerp(-0.12, -0.33, t) - 0.02 * Math.sin(t * Math.PI), 0.001)))], dim, hollow * 0.8);
}
/** Where something that stands out hides what is behind it there is a line, just as on an outline. */
function ridge({ f, eye, P, way }: Work, from: number, to: number, reach: number): V2[] { const out: V2[] = []; for (const y of US(24, from, to)) { let best = -1e9, bx = 0, first = 0, last = 0; US(26, -0.07, reach).forEach((x, i) => { const v = eye.turn(f.on(way * x, y))[0] * way; if (!i) first = v; last = v; if (v > best) { best = v; bx = x; } }); if (best > first + 0.0006 && best > last + 0.0016) out.push(P(f.on(way * bx, y))); } return out; }
/** The nose is its lower edge from the front, and more and more its whole side as the head turns. */
function nose(w: Work) {
  const { pad, h, l, f, Q, W, ink, dim, yaw, way } = w, n = NOSES[h.nose], y1 = n.high + 0.012 * l.sneer, wide = n.wide * (1 + 0.25 * l.sneer + 0.08 * Math.max(0, l.smile)), turn = clamp(Math.abs(yaw) / 30, 0, 1);
  if (h.shade > 0 && Math.abs(yaw) < 80) pad.fill([Q(f.on(0.004, y1 + 0.055, 0.002)), Q(f.on(wide * 0.9, y1 - 0.004, 0.002)), Q(f.on(wide * 0.3, y1 - 0.034, 0)), Q(f.on(-wide * 0.35, y1 - 0.034, 0)), Q(f.on(0, y1 - 0.008, 0.004))], dim);
  const rim = ridge(w, 0.02, y1 - 0.022, 0.1); if (rim.length > 5 && Math.abs(yaw) < 84) pad.brush(rim, (t) => W * 1.15 * clamp(t * 1.6 + 0.12, 0, 1), ink);
  if (Math.abs(yaw) < 72) { const pts = US(10).map((u) => Q(f.on(u * wide * 0.62 + way * wide * 0.22 * turn, y1 - 0.02 - 0.012 * (1 - u * u) + 0.006 * n.up, 0.002))); pad.brush(h.nose === 'button' ? pts.slice(2, 9) : pts, (t) => W * 1.05 * thin(t), ink, 0.95); }
  if (h.nose !== 'button' || Math.abs(yaw) > 50 || l.sneer > 0.3) for (const side of Math.abs(yaw) < 15 ? [-1, 1] : [-way]) pad.brush(US(7, 0, 1).map((t) => Q(f.on(side * (wide * (0.98 + 0.12 * Math.sin(t * Math.PI))), y1 + 0.022 - 0.036 * t, 0.003))), (t) => W * 0.85 * thin(t), ink, 0.8);
}
/** An animal's snout: its rim against the far cheek, a nose at its tip and the line down to the mouth. */
function snoutOf(w: Work) {
  const { pad, h, f, P, Q, T, W, ink, yaw } = w, q = h.snout!, y1 = q.high + 0.028; pad.fill(US(28, 0, 2).map((a) => Q(f.on(Math.cos(a * Math.PI) * q.wide * 1.22, q.high - 0.03 + Math.sin(a * Math.PI) * 0.105, 0.001))), mix(h.skin, '#ffffff', 0.42)); const rim = ridge(w, q.high + 0.12, f.s.mouth.y - 0.02, q.wide * 1.7); if (rim.length > 4 && Math.abs(yaw) < 84) pad.brush(rim, (t) => W * 1.2 * thin(t), ink);
  const cat = h.ears === 'cat', nw = (0.05 + 0.02 * q.wide) * (cat ? 0.72 : 1);
  // Whiskers go out past the cheeks, and those on the far side are lost behind them.
  if (cat) for (const side of [-1, 1]) if (side * yaw < 52) for (const i of [-1, 0, 1]) { const a = f.on(side * q.wide * 0.86, q.high - 0.035 + i * 0.022, 0.004), far = 0.235 - Math.abs(i) * 0.02; pad.brush(US(8, 0, 1).map((t) => P([a[0] + side * far * t, a[1] + (i * 0.055 + 0.02) * -t * -1 - 0.05 * t * t, a[2] - 0.05 * t])), (t) => W * 0.62 * (1 - 0.85 * t), mix(ink, h.skin, 0.25), 0.9); }
  pad.rim([US(24, 0, 2).map((a): V2 => { const c = Math.cos(a * Math.PI), s = Math.sin(a * Math.PI); return P(f.on(c * nw * (1 - 0.22 * Math.max(0, -s)), y1 + s * 0.031, 0.012)); })], mix('#2c1c26', h.skin, 0.12), ink, W * 0.5); const g = P(f.on(-nw * 0.3, y1 + 0.014, 0.014)); pad.fill(oval(g[0], g[1], T * 0.012, T * 0.006, -0.3), '#ffffff', 0.75);
  pad.brush(US(6, 0, 1).map((t) => P(f.on(0, lerp(y1 - 0.028, f.s.mouth.y - f.m.top(0) * f.s.mouth.half, t), 0.002))), () => W * 0.9, ink);
}

/** A place on the plate of an eye, which comes round to us as the head turns, the way it is drawn by hand. */
const eyePlate = ({ f, P, Q, aside }: Work, side: number, closer: boolean, free = false) => { const { x, y, half } = f.s.eye, z0 = f.front(side * x, y) + 0.012, slope = closer ? lerp(0.42, 1.02, aside) : lerp(0.42, 0.12, aside), see = free ? P : Q; return (u: number, v: number, out = 0): V2 => see([side * (x + u * half), y - v * half, z0 - slope * u * half + 0.01 * (1 - u * u) + out]); };
function oneEye(w: Work, side: -1 | 1, closer: boolean) {
  const { pad, h, l, T, W, ink, skin, dim, crease, aside, sec } = w, st = SHAPES[h.eye.style], shape = { ...st, tall: st.tall * (1 + 0.35 * h.eye.tall), slant: st.slant + h.eye.slant }, e = eyeForm(l, side, shape), at = eyePlate(w, side, closer), out = eyePlate(w, side, closer, true), top = U16.map((u) => at(u, e.top(u))), low = U16.map((u) => at(u, e.low(u))), gap = Math.max(...U16.map((u) => e.low(u) - e.top(u))), dark = mix(ink, '#120810', 0.4), lash = (h.eye.style === 'anime' ? 2.3 : h.eye.style === 'real' ? 1.5 : 1.35) * (0.85 + 0.45 * h.eye.lashes);
  if (h.eye.style === 'dot') { const c = at(e.iris.x * 0.35, e.iris.y * 0.5), rx = T * 0.024 * h.eye.size * (1 - 0.35 * aside), ry = T * 0.036 * h.eye.size * (1 + 0.35 * h.eye.tall) * Math.min(1.35, e.open); if (e.open < 0.16 || e.arch > 0.5) pad.brush(U16.map((u) => at(u * 0.55, e.low(u) + (e.arch > 0.5 ? -0.25 * (1 - u * u) : 0))), (t) => W * 1.5 * thin(t), dark); else { pad.fill(oval(c[0], c[1], rx, ry), dark); pad.fill(oval(c[0] + rx * 0.3, c[1] - ry * 0.4, rx * 0.34), '#ffffff'); } return; }
  if (gap > 0.05) {
    const hole = [...top, ...low.slice().reverse()], inn = (u: number, v: number): V2 => { const q = clamp(u, -0.995, 0.995); return at(q, clamp(v, e.top(q), Math.max(e.top(q), e.low(q)))); }, band = (a: (u: number) => number, b: (u: number) => number) => [...U16.map((u) => inn(u, a(u))), ...U16.slice().reverse().map((u) => inn(u, b(u)))]; pad.fill(hole, l.tears > 0.5 ? '#fdeeee' : '#fdfdfc'); pad.fill(band((u) => e.top(u), (u) => e.top(u) + 0.2 * Math.min(1, gap)), '#5c5682', 0.3);
    const { x, y, r } = e.iris, tall = h.eye.style === 'anime' ? 1.12 : 1, base = h.eyes, R = (k: number, ky = 1, ox = 0, oy = 0, n = 26): V2[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return inn(x + ox * side + Math.cos(a) * r * k * (h.eye.style === 'anime' ? 0.78 : 1), y + oy + Math.sin(a) * r * k * ky); }), rim = mix(base, '#0b0714', 0.75), iris = R(1, tall);
    pad.rim([iris], base, rim, W * 0.45); // The upper half lies in the shade of the lid, the lower one glows.
    pad.fill(iris.map((p, i) => { const a = (i / 26) * Math.PI * 2; return Math.sin(a) > 0.12 ? inn(x + Math.cos(a) * r * (h.eye.style === 'anime' ? 0.78 : 1), y + 0.12 * r) : p; }), mix(base, '#0b0714', 0.5), 0.8); pad.fill(R(0.8, 0.42 * tall, 0, 0.56 * r * tall), mix(base, '#ffffff', 0.38), 0.75); pad.fill(R(e.pupil, tall), '#0d0813');
    if (l.shine > -0.55) { const k = e.shine; pad.fill(R(0.32 * k, 1.1, -0.34 * r * side, -0.42 * r, 14), '#ffffff'); pad.fill(R(0.15 * k, 1, 0.36 * r * side, 0.42 * r, 12), '#ffffff'); if (l.shine > 0.5) { const q = (l.shine - 0.5) * 2; pad.fill(R(0.2 * q + Math.sin(sec * 9 + side) * 0.03, 1.3, 0.05 * r * side, 0.62 * r, 12), '#ffffff', 0.75); } }
    if (e.water > 0.1) pad.fill(band((u) => lerp(e.low(u), e.top(u), 0.2 + 0.13 * e.water + 0.03 * Math.sin(u * 9 + sec * 8)), (u) => e.low(u)), '#cde8ff', 0.55 * e.water);
    if (h.eye.style !== 'cartoon' || l.squint > 0.3) pad.brush(U16.slice(4, 16).map((u) => at(u, e.low(u))), (t) => W * (0.65 + 0.5 * l.squint) * thin(t), dark, 0.85); else pad.line(hole, W * 0.9, ink, 1, true);
    const fold = clamp(1 - Math.abs(e.open - 0.95) * 1.2 - Math.max(0, l.frown) * 0.6, 0, 1); if (h.eye.style !== 'cartoon') { if (fold > 0.05) pad.brush(U16.slice(2, 15).map((u) => at(u, e.crease(u))), (t) => W * 0.75 * thin(t), crease, 0.8 * fold); } else if (e.open < 0.93) pad.rim([[...U16.map((u) => at(u * 1.02, Math.min(e.top(u), -shape.tall * 0.98 * Math.max(0, 1 - Math.abs(u) ** 2.4) ** 0.62))), ...top.slice().reverse()]], mix(skin, dim, 0.7), ink, W * 0.45);
  }
  // The upper lid is one stroke that swells outwards and ends in a tip, and shut it lies along the lower one.
  pad.brush([...U24.map((u) => out(u, Math.min(e.low(u), e.top(u)))), ...(h.eye.lashes > 0.25 && h.eye.style !== 'cartoon' ? [out(1.1, lerp(e.top(1), e.top(0.8), 0.5) - 0.07 * h.eye.lashes)] : [])], (t) => W * lash * (0.35 + 0.75 * t) * (t > 0.97 ? 0.35 : 1) * Math.min(1, t * 7 + 0.2) * (gap > 0.05 ? 1 : 0.8), dark);
  if (h.eye.lashes > 0.6) for (const [i, u] of [0.62, 0.82, 0.98].entries()) { const a = out(u, Math.min(e.low(u), e.top(u))), down = gap < 0.05 && e.arch < 0.4 ? 1 : -1, b = out(u + 0.13 + 0.05 * i, Math.min(e.low(u), e.top(u)) + down * (0.2 - 0.03 * i) * h.eye.lashes); pad.brush([a, [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.12, (a[1] + b[1]) / 2], b], (t) => W * 1.25 * (1 - t), dark); }
}
function brow({ pad, h, l, f, P, T, aside }: Work, side: -1 | 1, closer: boolean) {
  const real = h.eye.style === 'real', b = browForm(l, side, { high: (h.eye.style === 'cartoon' ? 1.42 : 1.36) + 0.3 * h.eye.tall * (real ? 0.5 : 1) - (real ? 0.32 : 0), arch: 0.12 + 0.14 * h.brow.arch }), { x, y, half } = f.s.eye, slope = closer ? lerp(0.5, 0.95, aside) : lerp(0.5, 0.3, aside), thick = T * 0.019 * h.brow.thick;
  pad.brush(US(14).map((u): V2 => { const bx = b.x(u) * half, y0 = y - b.y(u) * half; return P([side * (x + bx), y0, f.front(side * x, Math.min(0.3, y0)) + 0.014 - slope * bx * 0.8]); }), (t) => thick * (t < 0.12 ? 0.55 + t * 3.75 : 1 - 0.78 * ((t - 0.12) / 0.88) ** 1.5) * (1 + 0.12 * l.pinch), h.brow.color ?? mix(h.hair, '#1a0f1c', 0.35));
}
function mouth({ pad, h, l, f, Q, P, W, ink, skin, crease, yaw, way }: Work) {
  const m = f.m, { y, half } = f.s.mouth, over = clamp((Math.abs(yaw) - 38) / 45, 0, 1), at = (u: number, v: number, out = 0.004): V2 => Q(f.on((m.x + u * m.wide) * half, y - v * half, out)), from = way > 0 ? -1 : lerp(-1, 0.1, over), to = way > 0 ? lerp(1, -0.1, over) : 1, us = US(26, from, to).map((u) => clamp(u, -1, 1)), back = us.slice().reverse(), lipC = h.lips ?? mix(skin, '#b8434a', 0.34), painted = !!h.lips, band = (a: (u: number) => number, b: (u: number) => number) => [...us.map((u) => at(u, clamp(a(u), m.top(u), m.low(u)))), ...back.map((u) => at(u, clamp(b(u), m.top(u), m.low(u))))];
  if (painted || h.eye.style === 'real') { const k = painted ? 0.2 : 0.14, a = painted ? 1 : 0.7; pad.fill([...us.map((u) => at(u, m.top(u) - k * m.upperLip * (1 - u ** 4) * (1 - 0.32 * Math.exp(-((u * 7) ** 2))))), ...back.map((u) => at(u, m.top(u)))], lipC, a); pad.fill([...us.map((u) => at(u, m.low(u))), ...back.map((u) => at(u, m.low(u) + 0.27 * (painted ? 1 : 0.8) * m.lowerLip * (1 - u ** 2) ** 0.7))], lipC, a); }
  if (m.gap > 0.045) {
    const hole = [...us.map((u) => at(u, m.top(u))), ...back.map((u) => at(u, m.low(u)))]; pad.fill(hole, '#4b1222'); pad.fill(band((u) => m.tongue(u), (u) => m.low(u)), '#d8606c'); if (m.gap > 0.6 && over < 0.6) pad.brush([at(0, m.tongue(0) + 0.06), at(0, m.low(0) - 0.04)], (t) => W * 0.8 * thin(t), '#a63c4c', 0.7);
    pad.fill(band((u) => m.top(u), (u) => m.upperTeeth(u)), '#fffdf6'); if (Math.max(...us.map((u) => m.low(u) - m.lowerTeeth(u))) > 0.015) pad.fill(band((u) => m.lowerTeeth(u), (u) => m.low(u)), '#f4efe2');
    if (m.shut > 0.3) { const soft = mix(ink, '#ffffff', 0.25); pad.brush(us.map((u) => at(u, m.upperTeeth(u))), () => W * 0.7 * m.shut, soft); if (l.lower > 0.3 || l.wide > 0.5) for (const u of [-0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72]) if (u > from && u < to) pad.brush([at(u, m.top(u)), at(u, m.low(u))], () => W * 0.35, mix(ink, '#ffffff', 0.45), 0.7 * m.shut); }
    pad.fill(band((u) => m.top(u), (u) => m.top(u) + 0.07), '#3c0a28', 0.28); pad.line(hole, W * 0.95, ink, 1, true);
    if (m.out > 0.02) { const wide = 0.42, d = 0.62 * m.out, t = US(14, 0, 1).map((a): V2 => { const g = a * Math.PI; return P(f.on((m.x + Math.cos(Math.PI - g) * wide) * half, y - (m.low(0) * 0.7 + Math.sin(g) * d) * half, 0.03)); }); pad.fill(t, '#e27682'); pad.line(t, W * 0.9, ink); pad.brush([at(0, m.low(0) * 0.8, 0.032), at(0, m.low(0) * 0.7 + d * 0.62, 0.032)], (q) => W * 0.7 * thin(q), '#b54556'); }
  } else pad.brush(us.map((u) => at(u, m.line(u) - (l.bite > 0.5 ? 0.05 : 0))), (t) => W * (1.35 - 0.3 * l.press) * (0.45 + 0.55 * thin(t)), ink);
  // Corners, dimples, and the shade under the lower lip.
  for (const s of [-1, 1]) if ((way > 0 ? s < 0 : s > 0) || over < 0.5) { const k = clamp((s < 0 ? m.fold[0] : m.fold[1]) + Math.abs(l.smile) * 0.3 - 0.1, 0, 1); if (k > 0.05) pad.brush(US(5).map((q) => at(s * (1.03 + 0.05 * (1 - q * q)), m.line(s) + q * 0.13 * (0.5 + k))), (t) => W * 0.9 * thin(t) * k, ink); }
  if (over < 0.85) { const v = m.low(0) + 0.42 + 0.1 * m.lowerLip; pad.brush(US(8, -0.3, 0.3).map((u) => at(u, v + 0.05 * (1 - (u / 0.3) ** 2), 0.003)), (t) => W * 0.85 * thin(t), crease, 0.35 + 0.5 * clamp(-l.lower + l.press * 0.4, 0, 1)); }
  if (l.puff > 0.3) for (const s of [-1, 1]) if (s === -way || over < 0.4) pad.brush(US(7).map((q) => Q(f.on(s * (0.23 + 0.03 * (1 - q * q)), y + 0.05 + q * 0.07, 0.004))), (t) => W * 0.9 * thin(t), crease, l.puff);
}
const EAR: V2[] = [[0.018, -0.075], [0.03, -0.02], [0.028, 0.04], [0.012, 0.078], [-0.024, 0.092], [-0.056, 0.07], [-0.066, 0.02], [-0.05, -0.035], [-0.026, -0.07], [-0.004, -0.09]], TIP = [0, 0, 0, 0.06, 0.12, 0.042, 0, 0, 0, 0];
/** Points on a closed curve through some places. */
const loop = (p: V2[], n = 3): V2[] => p.flatMap((b, i) => { const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], d = p[(i + 2) % p.length]; return Array.from({ length: n }, (_, k): V2 => { const t = k / n; return [0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)) as V2; }); });
const PLAN: Record<string, V2[]> = { bear: [[-0.1, -0.02], [-0.115, 0.1], [-0.05, 0.175], [0.045, 0.175], [0.11, 0.095], [0.1, -0.03]], rabbit: [[-0.05, -0.02], [-0.085, 0.22], [-0.055, 0.5], [0.005, 0.6], [0.06, 0.48], [0.08, 0.2], [0.05, -0.03]], dog: [[-0.07, 0.03], [0.02, 0.06], [0.1, 0.0], [0.145, -0.14], [0.105, -0.29], [0.03, -0.3], [-0.03, -0.19], [-0.065, -0.06]] }, CAT = bent([-0.105, -0.03, -0.1, 0.09, -0.045, 0.22, 0.0, 0.27, 0.05, 0.22, 0.1, 0.09, 0.11, -0.05]);
function ears({ pad, h, f, eye, P, near, skin, dim, ink, W }: Work, front: boolean) {
  if (h.ears === 'none') return; const human = h.ears === 'human' || h.ears === 'pointed', inner = mix(h.skin, '#f09aa6', 0.62);
  for (const side of [-1, 1] as const) {
    if (human) {
      const o = f.at(side * 97, -0.055, 1), over = eye.turn([o[0] * 1.5, o[1], o[2]])[2] - eye.turn(o)[2] > 0.04; if (over !== front) continue; const ring = (k: number): V2[] => loop(EAR.map(([z, y], i): V2 => [z, y + (h.ears === 'pointed' ? TIP[i] : 0)])).map(([z, y]) => P([o[0] + side * (0.012 - z * k * 0.85), o[1] + y * k, o[2] + z * k * 0.8 + 0.01])); pad.rim([ring(1)], skin, ink, W); if (over) { pad.fill(ring(0.62), mix(skin, dim, 0.9)); pad.brush(ring(0.7).slice(6, 24), (t) => W * 0.8 * thin(t), ink, 0.8); } continue; }
    // An animal's ears stand on the head and turn with it.
    const dog = h.ears === 'dog', base = f.at(side * (dog ? 78 : 52), dog ? 0.27 : 0.35, 0.96); if (near(base) > (dog ? -0.02 : -0.1) !== front) continue; const shape = h.ears === 'cat' ? CAT : loop(PLAN[h.ears], 5), ear = (k: number, dy: number) => shape.map(([x, y]) => P([base[0] + side * (x * k * 0.92 + (dog ? 0.02 : 0)), base[1] + y * k + dy, base[2] - Math.abs(x) * 0.25 - (dog ? 0 : y * 0.12)])); pad.rim([ear(1, 0)], dog ? mix(h.skin, '#3a2030', 0.32) : skin, ink, W); if (!dog) { const wide = Math.max(...shape.map(([x]) => Math.abs(x))) * 0.94; if (front) pad.fill([[-wide, 0.012], [wide, 0.012], [wide * 0.9, -0.075], [-wide * 0.9, -0.075]].map(([x, y]) => P([base[0] + side * x * 0.92, base[1] + y, base[2] - Math.abs(x) * 0.25 - y * 0.12])), skin); pad.fill(ear(0.62, h.ears === 'rabbit' ? 0.09 : 0.03), inner); }
  }
}
function beard({ pad, h, f, P, W, yaw }: Work) {
  const { y, half } = f.s.mouth, m = f.m, stub = h.beard === 'stubble', color = mix(h.hair, h.skin, stub ? 0.72 : 0.06), hairInk = mix(h.hair, '#120a18', 0.62), up = y + 0.075, w = Math.max(0.8, m.wide) * half * 1.35;
  if (h.beard !== 'goatee' && !stub && Math.abs(yaw) < 100) for (const s of [-1, 1]) if (s * yaw < 58) pad.rim([[...US(8, 0, 1).map((t) => P(f.on(s * t * w, up - 0.012 - 0.03 * t * t - 0.012 * t, 0.012))), ...US(8, 1, 0).map((t) => P(f.on(s * t * w, up - 0.046 - 0.03 * t * t - 0.014 * Math.sin(t * 3), 0.014)))]], color, hairInk, W * 0.7);
  if (h.beard === 'moustache') return; if (Math.abs(yaw) > 172) return; const goat = h.beard === 'goatee', far = goat ? 19 : 97, hang = stub ? 0 : goat ? 0.075 : 0.1, grow = stub ? 1.004 : 1.05, /* Only the part that is turned to us: past the edge of the face the other half is out of sight. */ lo = clamp(-88 - yaw, -far, far), hi = clamp(88 - yaw, -far, far), ds = US(34, lo, hi), under = y - 0.052 - m.low(0) * half; if (hi - lo < 2) return;
  // It grows from ear to ear below the cheeks, goes round the mouth, and hangs from the jaw.
  const top = (d: number) => { const a = Math.abs(d); return a < 17 || goat ? under + (goat ? 0.012 * Math.min(1, a / 14) : 0) : a < 24 ? lerp(under, y + 0.035, (a - 17) / 7) : lerp(y + 0.035, -0.03, ((a - 24) / 73) ** 1.02); }, low = (d: number): V3 => { const a = Math.abs(d) / 97, q = f.at(d, lerp(-0.485, -0.17, a ** 3.2), grow); return [q[0], q[1] - hang * (1 - (Math.abs(d) / far) ** 2) * (1 + 0.12 * Math.sin(d * 0.9)), q[2]]; }, p = [...ds.map((d) => P(f.at(d, top(d), grow))), ...ds.slice().reverse().map((d) => P(low(d)))]; if (stub) pad.fill(p, color, 0.45); else pad.rim([p], color, hairInk, W * 0.8);
}
/** Something worn on the head, round it on every side. */
function hatOf({ pad, eye, P, W, ink, h }: Work, hat: NonNullable<HeadLook['hat']>) {
  const off = h.hairStyle === 'bald' ? 0.02 : 0.075, ring = (y: number, rx: number, rz: number, z = -0.045): V3[] => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return [Math.sin(a) * rx, y + (hat.kind === 'crown' ? 0 : 0.05 * Math.cos(a)), Math.cos(a) * rz + z]; }), page = (r: V3[]) => r.map(P), wide = 0.375 + off, deep = 0.4 + off, dark = mix(hat.color, '#170d22', 0.3), round = (list: V3[][]) => hull(list.flatMap(page)), facing = (r: V3[]) => r.map((p, i) => ({ p, z: eye.turn(p)[2] - eye.turn([0, p[1], -0.045])[2], i })), front = (r: V3[]) => { const q = facing(r), s = q.findIndex((x, i) => x.z >= 0 && q[(i + 39) % 40].z < 0); return s < 0 ? r : Array.from({ length: 40 }, (_, i) => q[(s + i) % 40]).filter((x) => x.z >= 0).map((x) => x.p); };
  if (hat.kind === 'crown') { const low = ring(0.27, wide, deep), up = (k: number) => ring(0.27, wide * 1.04, deep * 1.04).map(([x, , z], i): V3 => [x, 0.27 + (i % 8 === 4 ? 0.3 : i % 4 === 0 ? 0.12 : 0.2) * k, z]); pad.rim([page(up(1))], dark, ink, W); const a = front(low), b = front(up(1)); pad.rim([[...page(a), ...page(b).reverse()]], hat.color, ink, W); pad.fill([...page(a), ...page(a.map(([x, y, z]): V3 => [x, y + 0.05, z])).reverse()], mix(hat.color, '#ffffff', 0.3), 0.8); return; }
  if (hat.kind === 'band') { const a = front(ring(0.17, wide * 1.01, deep * 1.01)), b = front(ring(0.27, wide * 1.0, deep * 1.0)); pad.rim([[...page(a), ...page(b).reverse()]], hat.color, ink, W); return; }
  const under = eye.pitch < -14, dome = () => { const p = round([ring(0.22, wide, deep), ring(0.42, wide * 0.98, deep * 0.97), ring(0.56, wide * 0.8, deep * 0.78), ring(0.61, wide * 0.4, deep * 0.4)]); pad.rim([p], hat.color, ink, W); const c = front(ring(0.23, wide * 1.005, deep * 1.005)), d = front(ring(0.31, wide, deep)); if (hat.kind === 'hat') pad.fill([...page(c), ...page(d).reverse()], dark); }, brim = () => { if (hat.kind === 'cap') { const r: V3[] = US(16).map((u) => { const a = u * 1.05; return [Math.sin(a) * wide * 1.02, 0.235 - 0.03 * Math.cos(a), Math.cos(a) * (deep + 0.24 * Math.cos(u * 1.4)) - 0.045]; }), back: V3[] = US(16, 1, -1).map((u) => { const a = u * 1.05; return [Math.sin(a) * wide, 0.25, Math.cos(a) * deep - 0.045]; }); if (Math.abs(eye.yaw) < 120) pad.rim([page([...r, ...back])], dark, ink, W); } else pad.rim([page(ring(0.21, wide + 0.21, deep + 0.21))], mix(hat.color, dark, 0.35), ink, W); };
  if (under) { dome(); brim(); } else { brim(); dome(); }
}
function glasses(w: Work, color: string) {
  const { pad, f, P, W, way, yaw } = w, s = f.s; for (const side of [-1, 1] as const) { const closer = side === -way || Math.abs(yaw) < 1; if (Math.abs(yaw) > 66 && !closer) continue; const at = eyePlate(w, side, closer, true), ring = Array.from({ length: 30 }, (_, i): V2 => { const a = (i / 30) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); return at(Math.sign(c) * Math.abs(c) ** 0.8 * 1.36, Math.sign(q) * Math.abs(q) ** 0.8 * 1.22 + 0.06, 0.045); }); pad.fill(ring, '#d2ebff', 0.16); pad.line(ring, W * 1.7, color, 1, true); if (closer) pad.line([at(1.36, -0.05, 0.03), P(f.at(side * 92, s.eye.y + 0.02, 1.01))], W * 1.7, color); }
  if (Math.abs(yaw) < 66) { const a = eyePlate(w, -1, way > 0, true)(-1.36, 0, 0.045), b = eyePlate(w, 1, way < 0, true)(-1.36, 0, 0.045), c = P([0, s.eye.y + 0.03, f.front(0, s.eye.y) + 0.05]); pad.line(US(8, 0, 1).map((t): V2 => [0, 1].map((q) => (1 - t) ** 2 * a[q] + 2 * t * (1 - t) * c[q] + t * t * b[q]) as V2), W * 1.7, color); }
}
