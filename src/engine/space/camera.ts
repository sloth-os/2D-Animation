import { clamp, ease, lerp, random } from '../anim.ts';
import { floorOf, footing, momentOf, placedAt, warped } from './act.ts';
import type { Moment } from './act.ts';
import { spotOf, type Spot } from './body.ts';
import { hidden, readied, type Ready, type Space } from './index.ts';
import { add, cross, dot, eye, len, mid, mul, on, shown, sub, unit, type Eye, type V2, type V3 } from './vec.ts';
import { weaponOf } from './wear.ts';

const FPS = 24;
/** Frames in which a whip pan leaves a shot, and lands in the next. */
const OUT = 4, IN = 6;
/** Where the camera stands to what happens. Each view keeps to its side of the fight, so that left stays left. */
export const VIEWS = ['side', 'wide', 'front', 'over', 'close', 'low', 'high', 'chase', 'top', 'free', 'eyes', 'strapped', 'fist', 'rail'] as const;
export type ViewKind = (typeof VIEWS)[number];
export interface Shot {
  id: string; frame: number; view: ViewKind; /** Whom it follows. Without it, everybody who is still on their feet. */ on?: string; /** Those two, and nobody else. */ with?: string; /** What it looks at on that figure. */ spot?: Spot;
  /** The lens in millimetres: 18 is wide and wild, 35 ordinary, 85 flat and close. */ lens: number;
  /** Degrees round what it looks at, beside its usual place; metres higher; and how near, 1 is usual. */ round: number; high: number; near: number; /** Degrees that the horizon leans. */ lean: number;
  /** While it lasts: degrees a second round, how much nearer by its end, and metres it rises. */ orbit: number; push: number; rise: number;
  /** How many frames it takes to come here from the shot before. 0 is a cut. */ glide: number;
  /** For a free view: where it stands and what it looks at. */ at?: V3; look?: V3;
  /** How much of somebody fills the picture, whatever the view. */ size?: Size; /** Where in the picture it keeps them, from -1 to 1 to the right and up. 'thirds' leaves room before the face or before the way they go. */ put?: V2 | 'thirds';
  /** It stays where it was put, even when somebody or something gets in the way. Otherwise it steps aside. */ stay?: boolean;
  /** The lens by its end, for a zoom. With `hold` the camera goes back or forth as it zooms, so that they stay as large while the place swells or shrinks behind them. */ zoom?: number; hold?: boolean;
  /** Degrees it leans by its end, and degrees it goes round them by its end. */ leanTo?: number; arc?: number;
  /** What changes until its end begins after `wait` frames, takes `over` frames, and goes at this pace. */ wait?: number; over?: number; pace?: Pace;
  /** Who holds it, how much of that, and how many frames they lag behind what happens. */ hand?: Hand; sway?: number; lag?: number;
  /** It comes in on a whip pan this way, and the shot before goes out on it. */ whip?: Way;
  /** A way through the space that it flies along. Without `along` the places are in the space, with it they go with whom it follows. */ path?: Stop[]; along?: boolean;
  /** What is sharp. Without it everything is. */ focus?: Focus; /** How far the lens bends straight lines, 0 to 1. */ bend?: number; /** How long the shutter stays open, 0 to 1 of a frame. */ smear?: number;
  /** A way that a camera really went, see `rails` of the space. */ rail?: string;
}
/** How large somebody is in the picture, by where it cuts them. */
export const SIZES = { distant: 4.6, full: 1.24, knees: 0.84, waist: 0.58, chest: 0.37, face: 0.225, eyes: 0.085 } as const;
export type Size = keyof typeof SIZES;
export const PACES = { even: (k: number) => k, soft: (k: number) => k * k * k * (k * (k * 6 - 15) + 10), in: (k: number) => k * k * k, out: (k: number) => 1 - (1 - k) ** 3, snap: (k: number) => 1 - (1 - k) ** 5 };
export type Pace = keyof typeof PACES;
/** Who holds the camera: how far it wanders in metres, how far it turns in degrees, how often in a second, how far it lags, and how hard it steps. */
export const HANDS = { steady: { move: 0.03, turn: 0.22, beat: 0.32, lag: 3, step: 0 }, handheld: { move: 0.035, turn: 0.65, beat: 0.75, lag: 3, step: 0 }, shoulder: { move: 0.06, turn: 1.15, beat: 1.05, lag: 4, step: 0.012 }, running: { move: 0.08, turn: 1.7, beat: 1.5, lag: 4, step: 0.06 }, drone: { move: 0.16, turn: 0.35, beat: 0.17, lag: 8, step: 0 } } as const;
export type Hand = keyof typeof HANDS;
export const WAYS = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] } as const;
export type Way = keyof typeof WAYS;
/** A place on the way of a flown camera, so many frames after the shot begins. It looks at a place or at somebody. */
export interface Stop { t: number; at: V3; look?: V3; on?: string; spot?: Spot; lens?: number; lean?: number }
/** What is sharp: somebody, or whatever is so many metres away. `open` is the f-number: 1.4 leaves little sharp, 11 nearly everything. With `to` the focus wanders there. */
export interface Focus { on?: string; metres?: number; open: number; to?: { on?: string; metres?: number }; wait?: number; over?: number }
/** A camera as it really went, frame by frame: where it was, what it looked at, its lens and its lean. */
export interface Rail { id: string; name: string; frames: number[][] }
export const newShot = (o: Partial<Shot> = {}): Shot => ({ id: '', frame: 0, view: 'side', lens: 35, round: 0, high: 0, near: 1, lean: 0, orbit: 0, push: 0, rise: 0, glide: 0, ...o });

/** Views that find their place by themselves. */
type Own = 'free' | 'eyes' | 'strapped' | 'fist' | 'rail';
interface View { at: V3; look: V3; lens: number; roll: number }
/** How far what changes in a shot has come. */
const gone = (q: Shot, frame: number, until: number): number => { const wait = q.wait ?? 0, over = q.over ?? Math.max(1, until - q.frame - wait); return PACES[q.pace ?? 'even'](clamp((frame - q.frame - wait) / Math.max(1, over), 0, 1)); };

/** Wandering that never repeats and has no corners, from -1 to 1. The same moment always gives the same. */
function wander(seed: number, t: number): number {
  let sum = 0; for (const [o, k] of [[1, 0.62], [2.13, 0.27], [4.7, 0.11]] as const) { const x = t * o + seed * 7.31, i = Math.floor(x), u = x - i, w = u * u * u * (u * (u * 6 - 15) + 10), at = (n: number) => { let h = Math.imul(n ^ (seed * 374761393 + Math.round(o * 100)), 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; }; sum += lerp(at(i), at(i + 1), w) * k; } return sum * 1.35;
}
const seedOf = (id: string) => { let h = 17; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) % 9973; };
/** The camera's own right and up. */
const axesOf = (v: View): { f: V3; r: V3; u: V3; d: number } => { const w = sub(v.look, v.at), d = len(w), f = unit(w, [0, 0, -1]); let r = cross(f, [0, 1, 0]); r = len(r) < 1e-4 ? [1, 0, 0] : unit(r); return { f, r, u: cross(r, f), d }; };
/** Turned where it stands: degrees to the right, and up. */
function swung2(v: View, yaw: number, pitch: number): View { const { f, r, u, d } = axesOf(v), a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180, w = add(add(mul(f, Math.cos(a) * Math.cos(b)), mul(r, Math.sin(a) * Math.cos(b))), mul(u, Math.sin(b))); return { ...v, look: on(v.at, w, Math.max(d, 0.1)) }; }
const swung = (v: View, way: Way, deg: number): View => swung2(v, WAYS[way][0] * deg, WAYS[way][1] * deg * 0.7);
/** The camera in somebody's hands. */
function held(s: Space, r: Ready, q: Shot, until: number, frame: number, v: View): View {
  if (!q.hand) return v; const h = HANDS[q.hand], k = q.sway ?? 1, t = (frame / FPS) * h.beat, n = seedOf(q.id + q.hand), w = (i: number) => wander(n + i * 101, t), { f, r: right, u, d } = axesOf(v), near = Math.min(1, d / 2.5), beat = (frame / FPS) * 2.6; let at = add(v.at, add(add(mul(right, w(1) * h.move * k * near), mul(u, w(2) * h.move * 0.8 * k * near)), mul(f, w(3) * h.move * 0.5 * k * near))), look = v.look, roll = v.roll + w(6) * h.turn * 0.55 * k;
  if (h.step) { const y = Math.abs(Math.sin(Math.PI * beat)) * h.step * k; at = add(at, [0, y, 0]); look = add(look, [0, y * 0.6, 0]); roll += Math.sin(Math.PI * beat) * h.step * 14 * k; }
  // What flies leans into its turns.
  if (q.hand === 'drone') { const a = framed(s, r, q, until, Math.max(q.frame, frame - 3)), b = framed(s, r, q, until, frame + 3), x = unit(sub(a.look, a.at)), y = unit(sub(b.look, b.at)); roll += clamp((x[0] * y[2] - x[2] * y[0]) * 150, -14, 14) * k; }
  const out = swung2({ ...v, at, look, roll }, w(4) * h.turn * k * Math.min(1.4, 35 / v.lens + 0.3), w(5) * h.turn * 0.8 * k * Math.min(1.4, 35 / v.lens + 0.3)); if (out.at[1] < 0.12) out.at[1] = 0.12; return out;
}
/** Looks past them, so that they stand elsewhere than in the middle. */
function asideOf(put: NonNullable<Shot['put']>, S: ReturnType<typeof subject>, at: V3, look: V3, lens: number, aspect: number): V3 {
  const { r, u, d } = axesOf({ at, look, lens, roll: 0 }), half = 12 / lens; let x = 0, y = 0;
  if (put === 'thirds') { const go = Math.hypot(S.v[0], S.v[2]), k = clamp((go - 0.15) / 0.5, 0, 1), way = add(mul(S.face, 1 - k), mul(unit([S.v[0], 0, S.v[2]], S.face), k)); x = -0.31 * Math.tanh(2.4 * dot(way, r)); y = 0; } else [x, y] = put;
  return add(look, add(mul(r, -x * half * aspect * d), mul(u, -y * half * d)));
}
/** A camera on somebody's body: before their eyes, strapped before the chest and looking back, or behind the fist that strikes. */
function mounted(r: Ready, q: Shot, frame: number, lens: number): { at: V3; look: V3 } {
  const track = r.fight.tracks.get(q.on ?? '') ?? [...r.fight.tracks.values()][0]; if (!track) return { at: [0, 1.4, 4], look: [0, 1, 0] }; void lens; let at: V3 = [0, 0, 0], look: V3 = [0, 0, 0]; const foe = [...r.fight.tracks.values()].find((t) => t.fighter.id === q.with) ?? [...r.fight.tracks.values()].find((t) => t !== track), ks = [0.25, 0.5, 0.25];
  ks.forEach((k, i) => { const f = warped(r.fight.stops, Math.max(0, r.clock.own(frame + (i - 1) * 1.6))), b = momentOf(track, r.fixes, f).body, H = b.size, T = b.headTall, other = foe && momentOf(foe, r.fixes, f).body; let a: V3, l: V3;
    if (q.view === 'eyes') { a = on(on(b.head, b.headTurn[2], 0.3 * T), b.headTurn[1], -0.02 * T); const ahead = on(a, b.headTurn[2], 3); l = other ? mid(ahead, mid(other.head, other.hips, 0.35), 0.6) : ahead; }
    else if (q.view === 'strapped') { a = on(on(b.neck, b.chestTurn[2], 0.5 * H), b.chestTurn[1], -0.04 * H); l = mid(b.neck, b.head, 0.55); }
    else { const w = weaponOf(b, track.fighter.wear)[0], arm = b.arms[1], own = unit(w ? sub(w.tip, w.grip) : sub(arm.wrist, arm.elbow)), to = other ? unit(sub(mid(other.neck, other.hips, 0.2), arm.wrist)) : own, way = unit(add(mul(own, 0.35), to), to), up = unit(sub([0, 1, 0], mul(way, way[1])), [0, 0, 1]); a = on(on(arm.wrist, way, -0.34 * H), up, 0.13 * H); l = other ? mid(on(arm.wrist, way, H), other.neck, 0.7) : on(arm.wrist, way, H); }
    at = add(at, mul(a, k)); look = add(look, mul(l, k)); });
  return { at, look };
}
/** Past somebody's shoulder at the other one, who is as large as was asked for. The one in front stays at the edge of the picture. */
function shoulder(s: Space, r: Ready, q: Shot, frame: number, lens: number, round: number): { at: V3; look: V3 } | null {
  const near = r.fight.tracks.get(q.on ?? ''), far = r.fight.tracks.get(q.with ?? '') ?? [...r.fight.tracks.values()].find((t) => t !== near); if (!near || !far || !q.size) return null; let a: V3 = [0, 0, 0], b: V3 = [0, 0, 0], H = 1.75; const late = q.lag ?? (q.hand ? HANDS[q.hand].lag : 0), n = 4; let sum = 0;
  for (let i = -n; i <= n; i++) { const k = 1 - Math.abs(i) / (n + 1), f = warped(r.fight.stops, Math.max(0, r.clock.own(frame - late * 0.6 + i * 2.5))), x = momentOf(near, r.fixes, f).body, y = momentOf(far, r.fixes, f).body; a = add(a, mul(x.head, k)); b = add(b, mul(cutAt(y, q.size), k)); H = y.size; sum += k; } a = mul(a, 1 / sum); b = mul(b, 1 / sum);
  const flat: V3 = [a[0] - b[0], 0, a[2] - b[2]], apart = Math.max(0.6, len(flat)), D = Math.max(apart + 0.42 * H, (SIZES[q.size] * H * lens) / 24), half = (12 / lens) * (s.width / s.height), side = q.round < 0 ? -1 : 1; let t = 0; for (let i = 0; i < 6; i++) t = Math.asin(clamp((0.74 * half * (D - apart * Math.cos(t))) / apart, -0.9, 0.9)); const w = Math.atan2(flat[0], flat[2]) + side * t + (round * Math.PI) / 180, at: V3 = [b[0] + Math.sin(w) * D, a[1] + 0.05 * H + q.high, b[2] + Math.cos(w) * D], axis = unit(sub(b, at)), right = unit(cross(axis, [0, 1, 0])); return { at, look: on(b, right, -side * 0.24 * half * D) };
}
/** Between places in time, without a corner at any of them. */
function curve(ts: number[], ps: V3[], t: number): V3 {
  const n = ts.length; if (n === 1 || t <= ts[0]) return ps[0]; if (t >= ts[n - 1]) return ps[n - 1]; let i = 0; while (ts[i + 1] < t) i++; const h = ts[i + 1] - ts[i] || 1, u = (t - ts[i]) / h, way = (j: number): V3 => (j <= 0 || j >= n - 1 ? [0, 0, 0] : mul(add(mul(sub(ps[j], ps[j - 1]), (ts[j + 1] - ts[j]) / (ts[j] - ts[j - 1] || 1)), mul(sub(ps[j + 1], ps[j]), (ts[j] - ts[j - 1]) / (ts[j + 1] - ts[j] || 1))), 1 / (ts[j + 1] - ts[j - 1] || 1))), a = way(i), b = way(i + 1), u2 = u * u, u3 = u2 * u;
  return add(add(mul(ps[i], 2 * u3 - 3 * u2 + 1), mul(a, (u3 - 2 * u2 + u) * h)), add(mul(ps[i + 1], -2 * u3 + 3 * u2), mul(b, (u3 - u2) * h)));
}
/** How high the ground is under somebody who runs over roofs: evened out, and as high as the roofs on both sides while they fly over a gap. */
function grounds(s: Space, r: Ready, q: Shot, frame: number): number { if (!s.levels?.length) return 0; const who = [...r.fight.tracks.values()].filter((t) => t.fighter.id === q.on || t.fighter.id === q.with), floor = floorOf(s.levels); let y = 0, n = 0; for (let i = -6; i <= 6; i++) { const k = 1 - Math.abs(i) / 7, f = warped(r.fight.stops, Math.max(0, r.clock.own(frame + i * 3))); for (const t of who) { const h = momentOf(t, r.fixes, f).body.hips; if (!s.painting?.raised || footing(s.levels, h[0], h[2])) { y += floor(h[0], h[2]) * k; n += k; } } } return n ? y / n : 0; }
/** Along the way it flies. */
function flown(s: Space, r: Ready, q: Shot, frame: number): View {
  const P = q.path!, t = frame - q.frame, S = q.along || !P.some((p) => p.look || p.on) ? subject(s, r, q, frame) : null, base: V3 = q.along && S ? [S.c[0], grounds(s, r, q, frame), S.c[2]] : [0, 0, 0], ts = P.map((p) => p.t); let i = 0; while (i + 1 < P.length && P[i + 1].t <= t) i++; const j = Math.min(P.length - 1, i + 1), u = j === i ? 0 : PACES.soft(clamp((t - P[i].t) / (P[j].t - P[i].t || 1), 0, 1)), target = (p: Stop): V3 => { if (p.on) return subject(s, r, { ...q, view: 'side', on: p.on, with: undefined, spot: p.spot ?? 'chest', size: undefined }, frame).c; return p.look ? add(base, p.look) : S ? S.c : [0, 1, 0]; };
  const fixed = P.every((p) => p.look && !p.on), look = fixed ? add(base, curve(ts, P.map((p) => p.look!), t)) : mid(target(P[i]), target(P[j]), u), at = add(base, curve(ts, P.map((p) => p.at), t)), lens = (p: Stop) => p.lens ?? q.lens; if (at[1] < 0.12) at[1] = 0.12; const v: View = { at, look, lens: lens(P[i]) * (lens(P[j]) / lens(P[i])) ** u, roll: lerp(P[i].lean ?? q.lean, P[j].lean ?? q.lean, u) };
  return q.put && S ? { ...v, look: asideOf(q.put, S, v.at, v.look, v.lens, s.width / s.height) } : v;
}
/** A way that a camera really went. */
function railed(s: Space, q: Shot, frame: number): View {
  const rail = s.rails?.find((x) => x.id === q.rail) ?? s.rails?.[0]; if (!rail?.frames.length) return { at: [0, 1.4, 6], look: [0, 1, 0], lens: q.lens, roll: q.lean }; const t = clamp(frame - q.frame, 0, rail.frames.length - 1), i = Math.floor(t), a = rail.frames[i], b = rail.frames[Math.min(rail.frames.length - 1, i + 1)], x = (n: number) => lerp(a[n], b[n], t - i); return { at: [x(0), x(1), x(2)], look: [x(3), x(4), x(5)], lens: x(6), roll: x(7) };
}
/** What the glass of the camera does to the picture: what is sharp and how much else is not, how far it bends lines, and how long it looks. */
export interface Glass { lens: number; sharp?: { z: number; open: number }; bend?: number; smear?: number }
function glassOf(s: Space, r: Ready, v: ReturnType<typeof filmed>, frame: number): Glass {
  const q = v.shot, g: Glass = { lens: v.lens }, whip = !!q.whip && frame < q.frame + IN && q !== s.shots[0], leaves = s.shots.find((x) => x.whip && frame > x.frame - OUT && frame < x.frame); if (q.bend) g.bend = q.bend; if (whip || leaves) g.smear = Math.max(0.9, q.smear ?? 0); else if (q.smear) g.smear = q.smear;
  if (q.focus) { const F = q.focus, f = warped(r.fight.stops, r.clock.own(frame)), way = unit(sub(v.look, v.at)), far = (x: { on?: string; metres?: number }) => { if (x.metres) return x.metres; const t = r.fight.tracks.get(x.on ?? q.on ?? ''), p = t ? momentOf(t, r.fixes, f).body.head : v.look, z = dot(sub(p, v.at), way); return z > 0.3 ? z : 0; }, a = far(F) || Math.max(0.3, len(sub(v.look, v.at))); let z = a; if (F.to) { const b = far(F.to) || a, k = PACES.soft(clamp((frame - q.frame - (F.wait ?? 0)) / Math.max(1, F.over ?? 18), 0, 1)); z = 1 / lerp(1 / a, 1 / b, k); } g.sharp = { z, open: F.open }; }
  return g;
}
/** The middle of the picture on somebody who is shown so large. */
function cutAt(b: Moment['body'], size: Size): V3 { switch (size) { case 'eyes': return on(b.head, b.headTurn[1], -0.05 * b.headTall); case 'face': return on(b.head, b.headTurn[1], -0.02 * b.headTall); case 'chest': return mid(b.neck, b.head, 0.35); case 'waist': return mid(b.hips, b.head, 0.62); case 'knees': return mid(b.hips, b.neck, 0.42); default: return b.hips; } }
/** Where those the camera follows are, evened out over a third of a second so that it glides. */
export function subject(s: Space, r: Ready, shot: Shot, frame: number): { c: V3; wide: number; tall: number; line: V3; face: V3; v: V3; high: number; ends: { p: V3; k: number; n: number }[] } {
  const all = [...r.fight.tracks.values()], own0 = r.clock.own(shot.frame), up = all.filter((t) => { const k = placedAt(t, own0); return !(k.key.flat && !k.next && own0 - k.key.f > 8); }), who = shot.on ? all.filter((t) => t.fighter.id === shot.on || t.fighter.id === shot.with) : up.length ? up : all, two2 = !!shot.on && !shot.with, /** Two people that are cut at the waist or nearer: the heads count, not the feet. */ close2 = !!shot.on && !!shot.with && shot.view !== 'over' && !!shot.size && SIZES[shot.size] < 1, ends: { p: V3; k: number; n: number }[] = [], n = 5, far = shot.view === 'close' ? 3 : 7; let c: V3 = [0, 0, 0], wide = 0, tall = 0, sum = 0; const face: V3 = [0, 0, 0]; if (!who.length) return { c: [0, 1, 0], wide: 2, tall: 1.8, line: [1, 0, 0], face: [0, 0, 1], v: [0, 0, 0], high: 1.75, ends };
  // Somebody who holds the camera sees where things go a little late, and catches up.
  const late = shot.lag ?? (shot.hand ? HANDS[shot.hand].lag : 0), reach = late ? (i: number) => ((i - n) / n) * late * 1.6 + (i / n) * 2 : (i: number) => (i / n) * far; let v0: V3 | null = null, v1: V3 = [0, 0, 0], high = 0;
  for (let i = -n; i <= n; i++) { const f = warped(r.fight.stops, Math.max(0, r.clock.own(frame) + reach(i))), k = 1 - Math.abs(i) / (n + 1), ps = who.map((t) => momentOf(t, r.fixes, f).body), at = ps.map((b) => ((two2 || close2) && shot.size && !shot.spot ? cutAt(b, shot.size) : two2 ? spotOf(b, shot.spot ?? (shot.view === 'close' ? 'head' : 'chest')) : spotOf(b, 'middle'))), m = at.reduce((x, y) => add(x, mul(y, 1 / at.length)), [0, 0, 0] as V3); let d = 0, h = 0; for (const p of at) { d = Math.max(d, Math.hypot(p[0] - m[0], p[2] - m[2]) * 2); h = Math.max(h, Math.abs(p[1] - m[1]) * 2); } v0 ??= m; v1 = m; high += (ps.reduce((q, b) => q + b.size, 0) / ps.length) * k; c = add(c, mul(m, k)); wide += d * k; tall += h * k; sum += k; if (!two2) for (const b of ps) ends.push({ p: on(b.head, b.headTurn[1], b.headTall * 0.62), k, n: i }, { p: b.legs[0].ankle, k, n: i }, { p: b.legs[1].ankle, k, n: i }, { p: b.arms[0].wrist, k, n: i }, { p: b.arms[1].wrist, k, n: i }); for (const b of ps) { const z = b.headTurn[2]; face[0] += z[0] * k; face[2] += z[2] * k; } }
  // The line between the two at the start of the shot: the camera stays on one side of it.
  const at0 = (shot.on && shot.with ? [all.find((t) => t.fighter.id === shot.on)!, ...who.filter((t) => t.fighter.id !== shot.on)] : who.length > 1 ? who : all).map((t) => momentOf(t, [], warped(r.fight.stops, r.clock.own(shot.frame))).body.hips), first = s.fighters.map((f): V3 => [f.at[0], 0, f.at[1]]), base = first.length > 1 ? sub(first[1], first[0]) : [1, 0, 0] as V3, two = at0.length > 1 ? sub(at0[1], at0[0]) : base; let line = unit([two[0], 0, two[2]], unit([base[0], 0, base[2]], [1, 0, 0]));
  // Who runs along with somebody is late only where they change their pace, not all the way.
  let lead: V3 = [0, 0, 0]; if (late) { const spot = (f: number) => { const o = warped(r.fight.stops, Math.max(0, r.clock.own(f))); return mul(who.map((t) => momentOf(t, [], o).body.hips).reduce((x, y) => add(x, y), [0, 0, 0] as V3), 1 / who.length); }, long = Math.max(10, late * 2), v = sub(spot(frame), spot(frame - long)), behind = [...Array(2 * n + 1)].reduce((a: number, _, j) => a - reach(j - n) * (1 - Math.abs(j - n) / (n + 1)), 0) / sum; lead = mul([v[0], 0, v[2]], behind / long); for (const e of ends) e.p = add(e.p, lead); }
  return { c: add(mul(c, 1 / sum), lead), wide: wide / sum, tall: tall / sum, line, face: unit([face[0], 0, face[2]], [0, 0, 1]), v: v0 ? sub(v1, v0) : [0, 0, 0], high: high / sum, ends };
}
function framed(s: Space, r: Ready, shot: Shot, until: number, frame: number): { at: V3; look: V3; lens: number; roll: number } {
  // Over a shoulder it looks at the other one, and does not swing round when somebody spins.
  if (shot.view === 'over' && shot.on && !shot.with && s.fighters.length === 2) shot = { ...shot, with: s.fighters.find((f) => f.id !== shot.on)!.id };
  if (shot.stay || ['free', 'top', 'eyes', 'strapped', 'fist', 'rail'].includes(shot.view) || shot.path?.length) return viewed(s, r, shot, until, frame, 0); const key = JSON.stringify(shot); let step = r.aside.get(key);
  if (step === undefined) { step = 0; const tests = [0.04, 0.3, 0.6, 0.95].map((k) => shot.frame + (Math.min(until, shot.frame + 60) - shot.frame) * k); let best = 99; for (const d of [0, 18, -18, 36, -36, 58, -58, 85, -85, 115, -115]) { const n = tests.filter((f) => { const v = viewed(s, r, shot, until, f, d); return hidden(s, r, shot, f, v.at, v.look); }).length; if (n < best) { best = n; step = d; } if (!n) break; } r.aside.set(key, step); }
  return viewed(s, r, shot, until, frame, step);
}
function viewed(s: Space, r: Ready, shot: Shot, until: number, frame: number, aside: number): { at: V3; look: V3; lens: number; roll: number } {
  const sec = (frame - shot.frame) / FPS, k = gone(shot, frame, until), lean = lerp(shot.lean, shot.leanTo ?? shot.lean, k), lens = shot.zoom ? shot.lens * (shot.zoom / shot.lens) ** k : shot.lens, round = shot.orbit * sec + (shot.arc ?? 0) * k; if (shot.path?.length) return flown(s, r, shot, frame); if (shot.view === 'rail') return railed(s, shot, frame); if (shot.view === 'eyes' || shot.view === 'strapped' || shot.view === 'fist') return { ...mounted(r, shot, frame, lens), lens, roll: 0 }; if (shot.view === 'over' && shot.size) { const v = shoulder(s, r, shot, frame, shot.hold ? lens : shot.lens, round); if (v) return { ...v, at: [v.at[0], v.at[1] + shot.rise * k, v.at[2]], lens, roll: lean }; } if (shot.view === 'free') { const a = shot.at ?? [0, 1.4, 6], l = shot.look ?? [0, 1, 0], near = (1 - shot.push * k * 0.8) * (shot.hold ? lens / shot.lens : 1), d = sub(a, l), c = Math.cos((round * Math.PI) / 180), q = Math.sin((round * Math.PI) / 180); return { at: add(l, [(d[0] * c + d[2] * q) * near, d[1] * near + shot.rise * k, (-d[0] * q + d[2] * c) * near]), look: l, lens, roll: lean }; }
  const S = subject(s, r, shot, frame), aspect = s.width / s.height, home = s.fighters.length > 1 ? unit([s.fighters[1].at[0] - s.fighters[0].at[0], 0, s.fighters[1].at[1] - s.fighters[0].at[1]], [1, 0, 0]) : [1, 0, 0] as V3, side: V3 = [-S.line[2], 0, S.line[0]], back = side[0] * -home[2] + side[2] * home[0] < 0 ? mul(side, -1) : side;
  // Of the two sides of the line, the camera keeps to the one it began on.
  const V: Record<Exclude<ViewKind, Own>, { way: V3; up: number; size: number; look: number }> = {
    side: { way: back, up: 0.1, size: 2.3, look: 0 }, wide: { way: unit(add(back, mul(S.line, -0.35))), up: 0.9, size: 4.6, look: 0.1 }, front: { way: S.face, up: 0.05, size: 1.9, look: 0 }, over: { way: unit(add(mul(shot.on && shot.with ? S.line : S.face, -1), mul(back, 0.55))), up: 0.45, size: 1.7, look: 0.1 }, close: { way: unit(add(S.face, mul(back, 0.45))), up: 0, size: 0.62, look: 0 },
    low: { way: unit(add(back, mul(S.line, 0.4))), up: -0.72, size: 2.1, look: 0.15 }, high: { way: unit(add(back, mul(S.line, 0.3))), up: 2.8, size: 3.2, look: -0.1 }, chase: { way: mul(S.face, -1), up: 0.55, size: 2.5, look: 0.1 }, top: { way: mul(back, 0.2), up: 5, size: 3.8, look: 0 } }, q = V[shot.view as Exclude<ViewKind, Own>];
  const own = shot.size ? SIZES[shot.size] * S.high : q.size, near2 = shot.size ? own < S.high : shot.view === 'close', H = own + (near2 ? (shot.on && shot.with && shot.view !== 'over' ? S.tall * 1.15 : 0) : S.tall), W = S.wide + (near2 ? 0.5 * Math.min(1, own) : own * 0.55), past = shot.view === 'over' && !!shot.with, need = Math.max(past ? H * 0.74 : H, ((past ? W * 0.5 : W) / aspect) * 1.02) / shot.near / (1 + shot.push * k), dist = (need * (shot.hold ? lens : shot.lens)) / 24, ang = ((shot.round + aside + round) * Math.PI) / 180, c = Math.cos(ang), g = Math.sin(ang), w = q.way, way: V3 = [w[0] * c + w[2] * g, 0, -w[0] * g + w[2] * c], look = add(S.c, [0, shot.size ? 0 : q.look, 0]);
  const at = add(look, mul(shot.view === 'top' ? unit([way[0], 1, way[2]]) : way, dist)); at[1] = Math.max(0.12, look[1] + q.up * (shot.view === 'top' ? 0 : (near2 && shot.size ? Math.min(0.5, dist / 4) : Math.max(0.5, Math.min(2, dist / 4)))) + shot.high + shot.rise * k + (shot.view === 'top' ? dist - 0.5 : 0)); // Nobody who matters is cut off: where they do not fit, it stands further back. Evened out like all the rest.
  if (S.ends.length && shot.view !== 'top' && !near2) { const e = eye(at, look, shot.hold ? lens : shot.lens, lean, s.height), by = new Map<number, { m: number; k: number }>(); for (const q of S.ends) { const p = shown(e, q.p), m = p[2] < 0.3 ? 2.2 : Math.max(Math.abs(p[0]) / (s.width * 0.44), Math.abs(p[1]) / (s.height * 0.45)), was = by.get(q.n); if (!was || was.m < m) by.set(q.n, { m, k: q.k }); } let sum = 0, all = 0; for (const { m, k } of by.values()) { sum += Math.min(3, Math.max(1, m)) * k; all += k; } const back = (sum / all) ** 1.1 * (past ? 0.82 : 1); // Who stands before the camera may be cut off at the waist.
    if (back > 1.001) { const y = at[1]; for (const i of [0, 1, 2] as const) at[i] = look[i] + (at[i] - look[i]) * back; if (at[1] < 0.12) at[1] = Math.min(0.12, y); } }
  return { at, look: shot.put ? asideOf(shot.put, S, at, look, lens, aspect) : look, lens, roll: lean };
}
/** The shot that is on at a frame. */
export function shotAt(s: Space, frame: number): Shot | undefined { let i = 0; while (i + 1 < s.shots.length && s.shots[i + 1].frame <= frame) i++; return s.shots[i]; }
/** Where the camera is before anything shakes it: in the shot that is on, or on its way from the one before. */
export function filmed(s: Space, r: Ready, frame: number): { at: V3; look: V3; lens: number; roll: number; cut: number; shot: Shot; until: number } {
  const shots = s.shots.length ? s.shots : [newShot({ id: 'auto' })]; let i = 0; while (i + 1 < shots.length && shots[i + 1].frame <= frame) i++; const q = shots[i], end = shots[i + 1]?.frame ?? (r.last - q.frame >= 24 ? r.last : q.frame + 96); let v = framed(s, r, q, end, Math.max(frame, q.frame));
  if (q.glide > 0 && i > 0 && frame < q.frame + q.glide) { const o = framed(s, r, shots[i - 1], q.frame, frame), k = ease('inOut', clamp((frame - q.frame) / q.glide, 0, 1)), look = mid(o.look, v.look, k), a = sub(o.at, o.look), b = sub(v.at, v.look), d = mul(unit(add(mul(unit(a), 1 - k), mul(unit(b), k)), unit(b)), lerp(len(a), len(b), k)); v = { at: add(look, d), look, lens: lerp(o.lens, v.lens, k), roll: lerp(o.roll, v.roll, k) }; if (v.at[1] < 0.12) v.at[1] = 0.12; }
  v = held(s, r, q, end, frame, v); // A whip pan leaves the one shot and lands in the next, and nobody sees the cut between them.
  const next = shots[i + 1]; if (next?.whip && frame > next.frame - OUT) v = swung(v, next.whip, 62 * ((frame - next.frame + OUT) / OUT) ** 2.2); if (q.whip && i > 0 && frame < q.frame + IN) v = swung(v, q.whip, -58 * (1 - (frame - q.frame) / IN) ** 2.6);
  return { ...v, cut: q.frame, shot: q, until: end };
}
/** The camera at a frame, shaken by what lands. */
export function cameraAt(s: Space, frame: number, r = readied(s)): Eye & Glass & { cut: number } {
  const v = filmed(s, r, frame); let power = 0; for (const e of r.fight.events) { const age = frame - r.clock.film(e.f); if (age < 0 || age > 14) continue; const w = e.kind === 'hit' ? Math.max(0, e.power - 0.4) : e.kind === 'slam' || e.kind === 'splat' || e.kind === 'crash' ? e.power * 1.3 : e.kind === 'block' ? e.power * 0.4 : 0; power += w * Math.exp(-age / 3.2); } const aura = r.fight.events.some((e) => e.kind === 'aura' && r.clock.own(frame) >= e.f && r.clock.own(frame) < (e.until ?? e.f)); if (aura) power += 0.35;
  const d = len(sub(v.at, v.look)), a = Math.min(2.4, power) * s.shake * d * 0.028 * (35 / v.lens), rnd = random(Math.round(frame) * 7919 + 11), j: V3 = [(rnd() - 0.5) * a, (rnd() - 0.5) * a, (rnd() - 0.5) * a]; return { ...eye(add(v.at, mul(j, 0.3)), add(v.look, j), v.lens, v.roll + (rnd() - 0.5) * Math.min(2, power) * s.shake * 1.6, s.height), cut: v.cut, ...glassOf(s, r, v, frame) };
}

