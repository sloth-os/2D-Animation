import type { Shot } from './camera.ts';
import { cameraAt, momentsAt, readied, timeOf, type Space } from './index.ts';
import { momentOf } from './act.ts';
import { frameOf } from './rails.ts';
import { weaponOf } from './wear.ts';
import { homeOf } from './painting.ts';
import { add, dot, eye, mid, mul, on, shown, sub, turned, type Eye, type V2, type V3 } from './vec.ts';

/** What a shot has to say so that its camera stands somewhere else on the map. A camera that follows somebody keeps following them, from there. */
export function movedTo(s: Space, q: Shot, frame: number, to: V2): Partial<Shot> {
  const r1 = (v: number) => Math.round(v * 100) / 100; if (q.path?.length) { const t = frame - q.frame, base = q.along ? middleOf(s, q, frame) : [0, 0, 0], i = q.path.reduce((b, p, k) => (Math.abs(p.t - t) < Math.abs(q.path![b].t - t) ? k : b), 0); return { path: q.path.map((p, k) => (k === i ? { ...p, at: [r1(to[0] - base[0]), p.at[1], r1(to[1] - base[2])] as V3 } : p)) }; }
  if (q.view === 'free') return { at: [r1(to[0]), q.at?.[1] ?? 1.4, r1(to[1])] }; if (['rail', 'eyes', 'strapped', 'fist', 'top'].includes(q.view)) return {};
  // How a view stands to them can depend on where it is, so it is looked at again after each step.
  const m = middleOf(s, q, frame), at = s.shots.findIndex((x) => x.id === q.id); let { round, near } = q; for (let i = 0; i < 4; i++) { const now = { ...s, shake: 0, shots: s.shots.map((x, k) => (k === at ? { ...x, round, near, stay: true } : x)) }, e = cameraAt(now, frame, readied(s)), a = [e.at[0] - m[0], e.at[2] - m[2]], b = [to[0] - m[0], to[1] - m[2]], was = Math.hypot(a[0], a[1]), far = Math.max(0.2, Math.hypot(b[0], b[1])); let turn = ((Math.atan2(b[0], b[1]) - Math.atan2(a[0], a[1])) * 180) / Math.PI; while (turn > 180) turn -= 360; while (turn < -180) turn += 360; if (Math.abs(turn) < 0.5 && Math.abs(was / far - 1) < 0.01) break; round = Math.round(round + turn); near = Math.max(0.15, Math.min(6, Math.round(near * (was / far) * 100) / 100)); } while (round > 180) round -= 360; while (round < -180) round += 360; return { round, near, stay: true };
}
const quiet = new WeakMap<object, Space>(); const still = (s: Space): Space => { let q = quiet.get(s); if (!q) quiet.set(s, (q = Object.freeze({ ...s, shake: 0 }))); return q; };
/** The middle of whom a shot follows. */
export function middleOf(s: Space, q: Shot, frame: number): V3 { const all = momentsAt(s, frame), who = q.on ? [q.on, ...(q.with ? [q.with] : [])] : [...all.keys()], ps = who.map((id) => all.get(id)?.body.hips).filter((p): p is V3 => !!p); return ps.length ? mul(ps.reduce((a, b) => add(a, b)), 1 / ps.length) : [0, 1, 0]; }
/** What a map from above shows of a moment, in metres: across, and towards the viewer. */
export interface Plan { people: { id: string; name: string; color: string; at: V2; faces: V2; way: V2[] }[]; things: { name: string; line: V2[] }[]; camera: { at: V2; ahead: V2; half: number; way: V2[]; stops: V2[] }; painter?: V2; box: [number, number, number, number] }
export function planOf(s: Space, q: Shot | undefined, until: number, frame: number): Plan {
  const c = still(s), r = readied(c), f0 = q?.frame ?? 0, f1 = Math.max(f0 + 1, Math.min(until, f0 + 24 * 60)), step = Math.max(2, (f1 - f0) / 40), eyes: Eye[] = [], paths = new Map<string, V2[]>(s.fighters.map((f) => [f.id, []])); for (let f = f0; f < f1; f += step) { eyes.push(cameraAt(c, f, r)); const { at } = timeOf(c, f, r); for (const [id, t] of r.fight.tracks) { const p = momentOf(t, r.fixes, at).body.hips; paths.get(id)?.push([p[0], p[2]]); } }
  const now = cameraAt(c, frame, r), all = momentsAt(c, frame), square = (x: { at: V3; size: V3; turn: number }): V2[] => { const a = (x.turn * Math.PI) / 180; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]): V2 => { const p = (u * x.size[0]) / 2, z = (v * x.size[2]) / 2; return [x.at[0] + p * Math.cos(a) + z * Math.sin(a), x.at[2] - p * Math.sin(a) + z * Math.cos(a)]; }); };
  const people = s.fighters.map((f) => { const b = all.get(f.id)!.body; return { id: f.id, name: f.name, color: f.wear.top[0] === '#' ? f.wear.top : '#c86', at: [b.hips[0], b.hips[2]] as V2, faces: [b.chestTurn[2][0], b.chestTurn[2][2]] as V2, way: paths.get(f.id)! }; }), things = [...s.things, ...r.walls].map((t) => ({ name: t.name, line: square(t) })), stops = (q?.path ?? []).map((p): V2 => { const m = q!.along ? middleOf(s, q!, frame) : [0, 0, 0]; return [p.at[0] + m[0], p.at[2] + m[2]]; }), way = eyes.map((e): V2 => [e.at[0], e.at[2]]), at: V2 = [now.at[0], now.at[2]], h = s.painting ? homeOf(s.painting).at : null;
  const near = [...people.flatMap((p) => [p.at, ...p.way]), ...way, ...stops, at].filter((p) => Math.abs(p[0]) < 60 && Math.abs(p[1]) < 60), xs = near.map((p) => p[0]), zs = near.map((p) => p[1]), x0 = Math.min(-2, ...xs) - 1, x1 = Math.max(2, ...xs) + 1, z0 = Math.min(-2, ...zs) - 1, z1 = Math.max(2, ...zs) + 1; return { people, things, camera: { at, ahead: [now.turn[2][0], now.turn[2][2]], half: Math.atan(s.width / 2 / now.far), way, stops }, ...(h && { painter: [h[0], h[2]] as V2 }), box: [x0, z0, x1 - x0, z1 - z0] };
}

/** Somebody holds the camera. It has a weight: it starts and stops softly, whatever the hand does. */
export class Operator {
  at: V3; yaw: number; pitch: number; lens: number; lean = 0; /** 0 follows the hand at once, 1 is a heavy film camera. */ weight = 0.5;
  private speed: V3 = [0, 0, 0]; private aim: { yaw: number; pitch: number; lens: number }; frames: number[][] = [];
  constructor(e: Eye, height: number) { const f = e.turn[2]; this.at = [...e.at]; this.yaw = Math.atan2(f[0], -f[2]); this.pitch = Math.asin(Math.max(-1, Math.min(1, f[1]))); this.lens = (e.far * 24) / height; this.aim = { yaw: this.yaw, pitch: this.pitch, lens: this.lens }; }
  /** Turns it: radians to the right and up. */
  look(yaw: number, pitch: number) { this.aim.yaw += yaw; this.aim.pitch = Math.max(-1.5, Math.min(1.5, this.aim.pitch + pitch)); }
  /** Points it somewhere, as a phone that is held up does. */
  point(yaw: number, pitch: number) { let d = yaw - this.aim.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; this.aim.yaw += d; this.aim.pitch = Math.max(-1.5, Math.min(1.5, pitch)); }
  zoom(k: number) { this.aim.lens = Math.max(10, Math.min(200, this.aim.lens * k)); }
  /** Goes on for some seconds: how much to the right, up and ahead, each from -1 to 1. */
  go(dt: number, [right, up, ahead]: V3, pace = 2.4) {
    const soft = 0.02 + this.weight * 0.3, k = 1 - Math.exp(-dt / soft), c = Math.cos(this.yaw), s = Math.sin(this.yaw), want: V3 = [(right * c + ahead * s) * pace, up * pace * 0.7, (right * s - ahead * c) * pace]; this.speed = this.speed.map((v, i) => v + (want[i] - v) * k) as V3; this.at = add(this.at, mul(this.speed, dt)); if (this.at[1] < 0.12) { this.at[1] = 0.12; this.speed[1] = Math.max(0, this.speed[1]); }
    const t = 1 - Math.exp(-dt / (0.015 + this.weight * 0.16)); this.yaw += (this.aim.yaw - this.yaw) * t; this.pitch += (this.aim.pitch - this.pitch) * t; this.lens += (this.aim.lens - this.lens) * t;
  }
  get ahead(): V3 { const c = Math.cos(this.pitch); return [Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c]; }
  eye(height: number): Eye { return eye(this.at, add(this.at, this.ahead), this.lens, this.lean, height); }
  /** Keeps where it is now as the next frame. */
  keep() { const f = this.ahead, a = (this.lean * Math.PI) / 180, e = eye(this.at, add(this.at, f), this.lens, 0, 24); this.frames.push(frameOf(this.at, f, add(mul(e.turn[1], Math.cos(a)), mul(e.turn[0], -Math.sin(a))), this.lens)); }
}
/** A moment as simple forms, quick enough to be drawn sixty times a second while somebody holds the camera. */
export function rehearse(g: CanvasRenderingContext2D, s: Space, e: Eye, frame: number, w: number, h: number) {
  const k = w / s.width, X = (p: V3): V3 => { const q = shown(e, p); return [w / 2 + q[0] * k, h / 2 + q[1] * k, q[2]]; }, deep = (p: V3) => dot(sub(p, e.at), e.turn[2]), line = (a: V3, b: V3, color: string, wide: number) => { let za = deep(a), zb = deep(b); if (za < 0.1 && zb < 0.1) return; if (za < 0.1) { a = mid(a, b, (0.11 - za) / (zb - za)); za = 0.11; } if (zb < 0.1) { b = mid(b, a, (0.11 - zb) / (za - zb)); zb = 0.11; } const p = X(a), q = X(b); g.strokeStyle = color; g.lineWidth = Math.max(0.6, wide > 0 ? (wide * e.far * k * 2) / (za + zb) : -wide); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
  const level = X(add(e.at, [e.turn[2][0] * 500, 0, e.turn[2][2] * 500]))[1]; g.fillStyle = '#c3d4dc'; g.fillRect(0, 0, w, h); g.fillStyle = '#8f9a8c'; if (level < h) g.fillRect(0, Math.max(0, level), w, h); g.lineCap = 'round';
  for (let i = -12; i <= 12; i++) { const c = i % 5 ? '#7d887a' : '#64705f'; line([i, 0, -12], [i, 0, 12], c, -1); line([-12, 0, i], [12, 0, i], c, -1); }
  const r = readied(s), boxes = [...s.things, ...r.walls].filter((t) => deep([t.at[0], t.at[1] + t.size[1] / 2, t.at[2]]) > -4); for (const t of boxes) { const T = turned(t.turn), c = (u: number, v: number, n: number): V3 => add(add(add(t.at, mul(T[0], (u * t.size[0]) / 2)), [0, v * t.size[1], 0]), mul(T[2], (n * t.size[2]) / 2)); for (const v of [0, 1]) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) line(c(a[0], v, a[1]), c(b[0], v, b[1]), '#4d5a63', -1.4); for (const u of [-1, 1]) for (const n of [-1, 1]) line(c(u, 0, n), c(u, 1, n), '#4d5a63', -1.4); }
  const all = [...momentsAt(s, frame)].map(([id, m]) => ({ f: s.fighters.find((x) => x.id === id)!, b: m.body })).sort((a, b) => deep(b.b.hips) - deep(a.b.hips)); for (const { f, b } of all) { const H = b.size, hue = (c: string, d: string) => (c[0] === '#' ? c : d), top = hue(f.wear.top, '#c86a4a'), low = hue(f.wear.bottom, '#4a5a8a'), skin = hue(f.wear.skin, '#e0ac86'), bones: [V3, V3, string, number][] = [[b.hips, b.ribs, top, 0.17], [b.ribs, b.neck, top, 0.2], [b.neck, b.head, skin, 0.06]]; b.legs.forEach((l) => bones.push([l.hip, l.knee, low, 0.09], [l.knee, l.ankle, low, 0.065])); b.arms.forEach((a) => bones.push([a.shoulder, a.elbow, top, 0.055], [a.elbow, a.wrist, skin, 0.045])); for (const v of weaponOf(b, f.wear)) bones.push([v.grip, v.tip, '#5a6470', 0.02]); bones.sort((x, y) => deep(mid(y[0], y[1])) - deep(mid(x[0], x[1]))); for (const [p, q, c, wide] of bones) { line(p, q, '#1d1a24', wide * H + 0.02); line(p, q, c, wide * H); } if (deep(b.head) > 0.12) { const p = X(b.head), rad = ((b.headTall / 2) * e.far * k) / p[2]; g.beginPath(); g.arc(p[0], p[1], rad, 0, Math.PI * 2); g.fillStyle = skin; g.fill(); g.strokeStyle = '#1d1a24'; g.lineWidth = Math.max(1, rad * 0.08); g.stroke(); const n = X(on(b.head, b.headTurn[2], b.headTall * 0.52)); if (dot(b.headTurn[2], sub(e.at, b.head)) > 0) { g.beginPath(); g.arc(n[0], n[1], rad * 0.16, 0, Math.PI * 2); g.fillStyle = '#1d1a24'; g.fill(); } } }
}
