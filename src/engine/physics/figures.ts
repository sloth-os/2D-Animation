import { figureAt } from '../hold.ts';
import { apply, contentBox, invert, localMatrix, multiply, placeOf, type Matrix } from '../render.ts';
import { LIMB_JOINTS } from '../rig/bones.ts';
import { moved } from '../rig/move.ts';
import { boneOf } from '../rig/parts.ts';
import { jointsFrom, takeOf, type Joints, type Take } from '../space/mocap.ts';
import { bent } from '../space/optics.ts';
import { cameraAt, momentsAt, readied, timeOf, type Space } from '../space/index.ts';
import { add, dot, mid, mul, on, shown, type Turn, type V3 } from '../space/vec.ts';
import { weaponOf } from '../space/wear.ts';
import type { Layer, Project, Scene } from '../types.ts';
import { GONE_AT, outer, type Crew, type Doll, type Physics } from './scene.ts';
import { momentAt, whereIs } from './draw.ts';
import { runOf } from './takes.ts';

/**
 * Figures and physics in one picture. Whoever moves by keys, poses or takes pushes what lies there: their limbs are read from every
 * frame and go through the physics as solid rods. And whoever goes limp is handed over to it from one moment on.
 */
type P2 = [number, number];
export interface Limb { /** The limb's own name, and whose it is. */ part: string; who: string; a: P2; b: P2; r: number; /** Which camera sees it: a cut is no movement. */ cut?: number; /** 1 looks to the right, -1 to the left. */ face?: number }
export const PARTS = ['trunk', 'head', 'left upper arm', 'left forearm', 'right upper arm', 'right forearm', 'left thigh', 'left shin', 'right thigh', 'right shin'] as const;
const SIDES = ['left', 'right'] as const;

/** All limbs of a layer at a frame, in dots of the film. Whoever is no figure pushes with the box they fill. */
export function limbsAt(project: Project, scene: Scene, layer: Layer, frame: number): Limb[] {
  if (frame < layer.start || (layer.end !== null && layer.end !== undefined && frame >= layer.end)) return []; const c = layer.content;
  if (c.type === 'space') return spaceLimbs(c as Space, ((frame - layer.start) / project.fps) * 24, layer.id, placeOf(project, scene, layer, frame).matrix);
  if ((c.type === 'puppet' && c.rig.kind === 'figure') || c.type === 'character') {
    const up = layer.parent ? multiply(placeOf(project, scene, layer, frame).matrix, invert(localMatrix(layer, frame))) : null, f = figureAt(project, scene, layer, frame), J = f.rig.joints, m = up ? multiply(up, f.out) : f.out, k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), at = (bone: number, p: P2): P2 => apply(m, ...(moved(f.bones[bone], p) as P2)), limb = (part: string, a: P2, b: P2, r: number): Limb => ({ part, who: layer.id, a, b, r: r * k, face: f.fx < 0 ? -1 : 1 }), far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const neck = at(1, J.neck as P2), hips = c.type === 'character' ? apply(m, 0, 0) : at(0, J.hips as P2), long = far(neck, hips) / k, all = [limb('trunk', neck, hips, long * (c.type === 'character' ? 0.3 : 0.2)), limb('head', mix(neck, at(2, J.head as P2), 0.55), at(2, J.head as P2), c.type === 'character' ? long * 0.35 : long * 0.28)];
    for (const s of SIDES) { for (const [l, up1, low] of [[`${s}Arm`, 'upper arm', 'forearm'], [`${s}Leg`, 'thigh', 'shin']] as const) { if (c.type === 'character' && l.endsWith('Leg')) continue; const [a, b, e] = LIMB_JOINTS[l as 'leftArm'].map((j) => J[j] as P2), n0 = boneOf(l as 'leftArm', 0), n1 = boneOf(l as 'leftArm', 1); if (!f.bones[n0] || !f.bones[n1]) continue; const q = at(n1, b), w = long * (l.endsWith('Arm') ? 0.09 : 0.13); all.push(limb(`${s} ${up1}`, at(n0, a), q, w), limb(`${s} ${low}`, q, at(n1, e), w * 0.85)); } } return all;
  }
  const b = contentBox(project, layer, frame); if (!b || !(b.width > 0) || !(b.height > 0)) return []; const m = placeOf(project, scene, layer, frame).matrix, { width: w, height: h } = b, r = Math.min(w, h) / 2, k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), cx = b.x + w / 2, cy = b.y + h / 2; return [{ part: 'body', who: layer.id, a: apply(m, w > h ? b.x + r : cx, w > h ? cy : b.y + r), b: apply(m, w > h ? b.x + w - r : cx, w > h ? cy : b.y + h - r), r: r * k }];
}
const mix = (a: P2, b: P2, k: number): P2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** Drawings that stay for two frames would push in jerks, so the figures are read as they move. */
const evenly = new WeakMap<Space, Space>(), even = (s: Space): Space => { if (s.hold === 1) return s; let e = evenly.get(s); if (!e) { e = { ...s, hold: 1 }; evenly.set(s, e); } return e; };
function spaceLimbs(given: Space, at24: number, layer: string, m: Matrix): Limb[] {
  const s = even(given), e = cameraAt(s, at24), box: P2 = [s.width / 2, s.height / 2], k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), all: Limb[] = [], cut = e.cut; for (const [id, q] of momentsAt(s, at24)) {
    const b = q.body, H = b.size, who = `${layer}:${id}`, face = dot(b.chestTurn[2], e.turn[0]) < 0 ? -1 : 1, spot = (p: V3): { at: P2; big: number } => { const v = shown(e, p), f: P2 = [v[0], v[1]]; return { at: apply(m, ...(e.bend ? bent(f, e.bend, box) : f)), big: (e.far / v[2]) * k }; }, limb = (part: string, a: V3, c: V3, r: number) => { const x = spot(a), y = spot(c); all.push({ part, who, a: x.at, b: y.at, r: r * H * Math.min(x.big, y.big), cut, face }); };
    limb('trunk', b.neck, b.hips, 0.08); limb('head', mid(b.neck, b.head, 0.75), b.head, 0.07); SIDES.forEach((n, i) => { const a = b.arms[i], l = b.legs[i]; limb(`${n} upper arm`, a.shoulder, a.elbow, 0.026); limb(`${n} forearm`, a.elbow, on(a.wrist, a.hand[1], 0.03 * H), 0.024); limb(`${n} thigh`, l.hip, l.knee, 0.042); limb(`${n} shin`, l.knee, on(l.ankle, l.foot[1], -0.03 * H), 0.032); limb(`${n} foot`, l.ankle, add(l.ankle, on(mul(l.foot[2], 0.09 * H), l.foot[1], -0.03 * H)), 0.02); });
    const f = s.fighters.find((x) => x.id === id); if (f) weaponOf(b, f.wear).forEach((w, i) => limb(`weapon ${i + 1}`, w.grip, w.tip, 0.009));
  } return all;
}

/** Who may push the things of a physics layer: nobody that goes along with it. */
export const mayPush = (scene: Scene, layer: Layer, l: Layer): boolean => { if (l.id === layer.id || ['group', 'physics', 'effect', 'scenery', 'image', 'video'].includes(l.content.type)) return false; for (let up: Layer | undefined = l, n = 0; up && n < 24; n++) { const at: string | null = up.parent ?? null; if (at === layer.id) return false; up = at ? scene.layers.find((x) => x.id === at) : undefined; } return true; };
const known = new WeakMap<object, { on: unknown[]; whole: Physics }>();
/** The physics of a layer with all that figures do in it. Ask for this, not for the bare content, wherever a run is wanted. */
export function wholeOf(project: Project, scene: Scene, layer: Layer): Physics {
  const c = layer.content as Physics; if (!c.meets?.length) return c; const who = c.meets.map((id) => scene.layers.find((l) => l.id === id)).filter((l): l is Layer => !!l && mayPush(scene, layer, l)); if (!who.length) return c;
  const loose = [layer, ...who].some((l) => l.parent || l.held), on: unknown[] = [project.fps, project.characters, layer.start, layer.end, layer.transform, scene.duration, ...who, loose ? scene : null], was = known.get(c); if (was && was.on.length === on.length && was.on.every((x, i) => x === on[i])) return was.whole;
  const whole = Object.freeze({ ...c, crew: crewOf(project, scene, layer, who, c) }) as Physics; if (Object.isFrozen(c)) known.set(c, { on, whole }); return whole;
}
/** Reads every limb at every frame and puts it into metres of the physics. */
function crewOf(project: Project, scene: Scene, layer: Layer, who: Layer[], c: Physics): Crew {
  const from = layer.start, last = Math.min(20000, (layer.end ?? scene.duration) - from), tracks = new Map<string, Crew['limbs'][number] & { cut: number }>(), M = c.metre, bare = { ...layer, content: c }; let back: Matrix | null = null, sum = 7; const still = Object.values(layer.transform).every((a) => typeof a === 'number' || !(a as { keys?: unknown[] }).keys?.length) && !layer.parent;
  for (let f = 0; f <= last; f++) { if (!back || !still) back = invert(placeOf(project, scene, bare as Layer, from + f).matrix); const k = Math.sqrt(Math.abs(back[0] * back[3] - back[1] * back[2])); for (const l of who) for (const q of limbsAt(project, scene, l, Math.min(from + f, scene.duration - 1))) {
    const doll = c.dolls?.find((d) => whoOf(d) === q.who); if (doll && f > Math.ceil(outer(c.slows, doll.from) * project.fps) + 1) continue; const id = `${q.who}/${q.part}`; let t = tracks.get(id); if (!t) { t = { id, who: q.who, part: q.part, r: 0, at: [], face: q.face ?? 1, cut: -1 }; tracks.set(id, t); } const a = apply(back, ...q.a), b = apply(back, ...q.b), mm = (v: number) => Math.round((v / M) * 1000); t.r = Math.max(t.r, Math.round(((q.r * k) / M) * 1000)); while (t.at.length < f * 4) t.at.push(GONE_AT, 0, 0, 0);
    const n = t.at.length, now = [mm(a[0]), mm(a[1]), mm(b[0]), mm(b[1])]; if (q.cut !== undefined && t.cut >= 0 && t.cut !== q.cut && n) t.at[n - 4] = GONE_AT; t.cut = q.cut ?? -1; t.at.push(...now);
  } }
  const limbs = [...tracks.values()].map(({ cut, ...t }) => { void cut; for (const ch of t.id) sum = (Math.imul(sum, 31) + ch.charCodeAt(0)) >>> 0; for (const v of t.at) sum = (Math.imul(sum ^ (v & 0xffff), 16777619) + (v >> 16)) >>> 0; return t; }); return { rate: project.fps, limbs, sig: `${limbs.length}.${sum}.${limbs.reduce((n, t) => n + t.at.length, 0)}` };
}
export const whoOf = (d: Pick<Doll, 'layer' | 'who'>) => (d.who ? `${d.layer}:${d.who}` : d.layer);

/** Where the floor of a physics layer has to lie so that somebody of another layer stands on it, in metres below its middle. */
export function floorUnder(project: Project, scene: Scene, layer: Layer, l: Layer, frame: number, who = ''): number | null {
  const back = invert(placeOf(project, scene, layer, layer.start).matrix), M = (layer.content as Physics).metre, all = limbsAt(project, scene, l, frame).filter((q) => (!who || q.who === `${l.id}:${who}`) && /shin|foot|trunk|body/.test(q.part)); if (!all.length) return null; return Math.max(...all.flatMap((q) => [q.a, q.b].map((v) => apply(back, v[0], v[1] + q.r)[1]))) / M;
}
/** The fall of somebody who went limp, as a movement for the fight they come from. The picture is flat and they are not: every joint keeps how far it was from the camera. */
export function fallOf(project: Project, scene: Scene, layer: Layer, doll: Doll, id: string, name: string): { take: Take; frame: number; goal: [number, number]; faces: number } | null {
  const l = scene.layers.find((x) => x.id === doll.layer); if (l?.content.type !== 'space') return null; const s = even(l.content as Space), c = wholeOf(project, scene, layer), fps = project.fps, M = c.metre, clock = (at24: number) => timeOf(s, at24).at, picture = (film: number) => ((film - l.start) / fps) * 24;
  const film0 = layer.start + outer(c.slows, doll.from) * fps, f0 = Math.ceil(clock(picture(film0)) - 0.001), end = Math.min(layer.end ?? scene.duration, l.end ?? scene.duration); if (film0 >= end - 2) return null; let p0 = picture(film0); while (clock(p0) < f0 - 1e-6 && p0 < 1e5) p0 += 0.05;
  // Every joint is hung on the limbs as they were when they were let go; a blow may hold the picture still for a moment after that.
  const q0 = picture(film0), body = momentsAt(s, q0).get(doll.who)?.body; if (!body) return null; const J = jointsFrom(body), e0 = cameraAt(s, q0), film = (at24: number) => l.start + (at24 / 24) * fps, second = (at24: number) => Math.max(0, (film(at24) - layer.start) / fps), last = (end - 1 - l.start) / fps * 24, run = runOf(c, second(last)), at = (part: string) => run.things.findIndex((q) => q.id === `${l.id}:${doll.who}/${part}`), box: P2 = [s.width / 2, s.height / 2];
  const toPhys = multiply(invert(placeOf(project, scene, layer, film(q0)).matrix), placeOf(project, scene, l, film(q0)).matrix), t0 = outer(c.slows, doll.from), m0 = momentAt(run, t0), hung = (v: V3, part: string) => { const q = shown(e0, v), f: P2 = e0.bend ? bent([q[0], q[1]], e0.bend, box) : [q[0], q[1]], a = apply(toPhys, ...f), i = at(part), w = i >= 0 ? whereIs(m0, i) : null; if (!w) return null; const x = a[0] / M - w.x, y = a[1] / M - w.y, k = Math.cos(w.a), z = Math.sin(w.a); return { i, x: k * x + z * y, y: -z * x + k * y, deep: q[2], a0: w.a }; };
  const two = <T,>(f: (i: 0 | 1) => T): [T, T] => [f(0), f(1)], limb = (i: 0 | 1, part: string) => `${SIDES[i]} ${part}`, foot = (i: 0 | 1) => (at(limb(i, 'foot')) >= 0 ? limb(i, 'foot') : limb(i, 'shin'));
  const H = { hips: hung(J.hips, 'trunk'), ribs: hung(J.ribs, 'trunk'), neck: hung(J.neck, 'trunk'), head: hung(J.head, 'head'), shoulders: two((i) => hung(J.shoulders[i], 'trunk')), elbows: two((i) => hung(J.elbows[i], limb(i, 'upper arm'))), wrists: two((i) => hung(J.wrists[i], limb(i, 'forearm'))), thighs: two((i) => hung(J.thighs[i], 'trunk')), knees: two((i) => hung(J.knees[i], limb(i, 'thigh'))), ankles: two((i) => hung(J.ankles[i], limb(i, 'shin'))), toes: two((i) => hung(J.toes[i], foot(i))) };
  if ([H.hips, H.ribs, H.neck, H.head, ...H.shoulders, ...H.elbows, ...H.wrists, ...H.thighs, ...H.knees, ...H.ankles, ...H.toes].some((h) => !h)) return null; type Hung = NonNullable<ReturnType<typeof hung>>;
  const joints: Joints[] = []; let p = p0, calm = 0, was: number[] = []; for (let k = 0; k < 24 * 30; k++) {
    while (k && clock(p) < f0 + k - 1e-6 && p < last + 1) p += 0.05; if (p > last) break; const e = cameraAt(s, p), m = momentAt(run, Math.max(t0, second(p))), back = invert(multiply(invert(placeOf(project, scene, layer, film(p)).matrix), placeOf(project, scene, l, film(p)).matrix)), R = e.turn;
    const here = (h: Hung | null): V3 => { const q = h!, w = whereIs(m, q.i), a = Math.cos(w.a), z = Math.sin(w.a), d = apply(back, (w.x + a * q.x - z * q.y) * M, (w.y + z * q.x + a * q.y) * M); let f: P2 = [d[0], d[1]]; if (e.bend) for (let n = 0; n < 6; n++) { const g = bent(f, e.bend, box); f = [f[0] + d[0] - g[0], f[1] + d[1] - g[1]]; } return add(e.at, add(mul(R[0], (f[0] / e.far) * q.deep), add(mul(R[1], (-f[1] / e.far) * q.deep), mul(R[2], q.deep)))); };
    const spin = (t: Turn | undefined, h: Hung | null): Turn => { const w = whereIs(m, h!.i).a - h!.a0, a = Math.cos(w), z = Math.sin(w); return t!.map((v): V3 => { const r = dot(v, R[0]), u = dot(v, R[1]), g = dot(v, R[2]); return add(mul(R[0], a * r + z * u), add(mul(R[1], -z * r + a * u), mul(R[2], g))); }) as unknown as Turn; };
    joints.push({ hips: here(H.hips), ribs: here(H.ribs), neck: here(H.neck), head: here(H.head), hipsTurn: spin(J.hipsTurn, H.hips), chestTurn: spin(J.chestTurn, H.neck), headTurn: spin(J.headTurn, H.head), shoulders: two((i) => here(H.shoulders[i])), elbows: two((i) => here(H.elbows[i])), wrists: two((i) => here(H.wrists[i])), thighs: two((i) => here(H.thighs[i])), knees: two((i) => here(H.knees[i])), ankles: two((i) => here(H.ankles[i])), toes: two((i) => here(H.toes[i])) });
    const j = joints[joints.length - 1], now = [j.hips, j.neck, j.head, ...j.wrists, ...j.ankles].flat(); calm = was.length && now.every((v, i) => Math.abs(v - was[i]) < body.size * 0.0015) ? calm + 1 : 0; was = now; if (calm > 24) break;
  }
  if (joints.length < 3) return null; const take = takeOf({ id, name, from: 'fall', joints, fps: 24, ground: 'keep' }), h = mid(joints[0].thighs[0], joints[0].thighs[1]); return { take, frame: readied(s).clock.film(f0), goal: [h[0], h[2]], faces: take.frames[0][3] };
}
