import { clamp, ease, lerp, sample } from './anim.ts';
import { isAnimal } from './animal.ts';
import { actorAt, type Actor, type Busy } from './character.ts';
import { DEFAULT_LOOK } from './defaults.ts';
import { PROPS } from './props.ts';
import { apply, contentBox, invert, isShown, localMatrix, multiply, type Matrix } from './render.ts';
import { add, along, angle, dist, LIMB_JOINTS, mid, near, sub, tall, type Point, type Rig } from './rig/bones.ts';
import { mainArm, moved, type Turned } from './rig/move.ts';
import { boneOf } from './rig/parts.ts';
import { bonesFor, heldFrame, type Puppet } from './rig/puppet.ts';
import { dress, handOn, headOn, yawAt, type CastSet, type Dressed } from './rig/set.ts';
import type { Layer, Project, Scene } from './types.ts';

/**
 * Hands that hold things. Any layer can be held: a picture, a drawn object, even another figure. While it is held it goes where the hand
 * goes, and the arm is bent so that the hand is where the thing has to be. Before it is taken, and after it is put down, it lies where
 * its own place says. Nothing of this is drawn: arms reach for things, pass them on and put them down by themselves.
 * Figures with a skeleton hold things, and so do the characters of the library. Those bend down for what lies low, and an animal among
 * them takes things in its mouth.
 *
 * Lengths are in pixels of the film before the camera, unless a line says otherwise.
 */
export type Side = 'left' | 'right';
/** Where a figure keeps what it holds: hanging down, before the body, held out, raised, or at the mouth. */
export const CARRIES = ['low', 'front', 'out', 'high', 'mouth'] as const;
export type Carry = (typeof CARRIES)[number];
/** How a held thing turns: it stays as it stands, it hangs and swings, or it turns with the hand. */
export const HANGS = ['level', 'swing', 'hand'] as const;
/** From a frame of the scene on, a figure holds the layer, or nobody does. `over` is how long the hand takes to come, and then to go. */
export interface HoldKey { frame: number; over: number; /** The layer of the figure. */ by: string | null; hand: Side | 'both'; way: Carry; /** A hand of its set. */ fingers?: string }
export interface Held { /** Where it is held, in parts of its width and height. */ grip: Point; turn: (typeof HANGS)[number]; keys: HoldKey[] }

type Limb = 'leftArm' | 'rightArm';
const crossed = (l: Limb): Limb => (l === 'leftArm' ? 'rightArm' : 'leftArm'), soft = (t: number) => ease('inOut', clamp(t, 0, 1)), between = (a: Point, b: Point, k: number): Point => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

/** What a figure has to do with one thing at a moment. */
interface Task { item: Layer; k: HoldKey; prev?: HoldKey; next?: HoldKey; /** How far its arm is given to it, 0 to 1. */ w: number; /** It has it now. */ has: boolean }
/** Whether a layer is somebody who can hold things. */
export const canHold = (l: Layer | undefined): l is Layer => l?.content.type === 'puppet' || l?.content.type === 'character';
const lookOf = (project: Project, l: Layer) => { const c = l.content; return (c.type === 'character' && project.characters.find((x) => x.id === c.characterId)?.look) || DEFAULT_LOOK; };
/** Whether somebody has no hands, and takes things in the mouth. */
export const byMouth = (project: Project, l: Layer) => l.content.type === 'character' && isAnimal(lookOf(project, l));
/** The frame of the scene whose drawing of a figure is up. Drawings may stay for two frames. */
const drawnAt = (l: Layer, frame: number) => (l.content.type === 'puppet' ? l.start + heldFrame(l.content, Math.max(0, frame - l.start)) : frame);
const holder = (scene: Scene, k: HoldKey | undefined, frame: number) => { const l = k?.by ? scene.layers.find((x) => x.id === k.by) : undefined; return canHold(l) && isShown(l, frame) ? l : undefined; };
/** The same hand goes on holding it. */
const goesOn = (a?: HoldKey, b?: HoldKey) => !!a && !!b && a.by !== null && a.by === b.by && a.hand === b.hand;
const comes = (k: HoldKey, prev?: HoldKey) => (prev || k.frame > 0 ? k.over : 0);
function tasksOf(scene: Scene, by: Layer, frame: number): Task[] {
  const out: Task[] = []; for (const item of scene.layers) if (item.held && item.id !== by.id) item.held.keys.forEach((k, i, all) => {
    if (k.by !== by.id) return; const prev = all[i - 1], next = all[i + 1], from = comes(k, prev), to = next?.over ?? 0, has = frame >= k.frame && (!next || frame < next.frame);
    const w = has ? 1 : frame < k.frame ? (goesOn(prev, k) || !from ? 0 : soft(1 - (k.frame - frame) / from)) : goesOn(k, next) || !to ? 0 : soft(1 - (frame - next!.frame) / to); if (w > 0) out.push({ item, k, prev, next, w, has });
  }); return out.sort((a, b) => a.w - b.w);
}

/** A figure at a moment, with its bones in dots of its drawing. */
export interface Body { layer: Layer; /** A character of the library, and how it is bent for what it holds. */ actor?: Actor; stoop?: number; nod?: Point; /** It holds with its mouth. */ mouthed?: boolean; set?: CastSet; d?: Dressed; rig: Rig; bones: Turned[]; /** From dots of the drawing to the film. */ out: Matrix; flip: boolean; /** The way it faces on the drawing: right above 0. */ fx: number; /** 1 to us, -1 away. */ fz: number }
const hashed = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
/** The hand of the set that fits a way of holding. */
const fingers = (set: CastSet | undefined, k: HoldKey) => { const has = (n?: string) => !!n && !!set?.pieces.some((q) => q.for === 'hand' && q.name === n); return [k.fingers, k.hand === 'both' ? 'flat' : 'fist', 'fist', 'grip', 'relaxed'].find(has); };
/** A character of the library as if it had a skeleton: its near arm is the right one, because it faces right. For an animal the arm goes from its shoulder to its mouth. */
function cast(project: Project, layer: Layer, frame: number, stoop = 0): Body {
  const c = layer.content as Extract<Layer['content'], { type: 'character' }>, look = lookOf(project, layer), actor = actorAt({ look, drawn: !!project.characters.find((x) => x.id === c.characterId)?.drawn, facing: c.facing, actions: c.actions, fps: project.fps, frame }, stoop), { mouth, neck, arms } = actor, flip = c.facing === 'left', none: Point = [0, 0], near = arms?.near ?? [neck, mid(neck, mouth), mouth], far = arms?.far ?? near;
  const joints = { head: mouth, neck: arms ? neck : [0, neck[1]] as Point, hips: none, leftShoulder: far[0], leftElbow: far[1], leftHand: far[2], rightShoulder: near[0], rightElbow: near[1], rightHand: near[2], leftHip: none, leftKnee: none, leftFoot: none, rightHip: none, rightKnee: none, rightFoot: none };
  const rig: Rig = { size: [1, 1], kind: 'figure', facing: 'right', joints, behind: arms ? ['leftArm'] : [], still: arms ? [] : ['leftArm'], tails: [], eyes: [], mouth: { at: mouth, size: 1 } }, here = (at: Point): Turned => ({ turn: 0, from: at, to: at, grow: 1, axis: [0, 1] });
  const bones = Array.from({ length: Math.max(boneOf('leftArm', 1), boneOf('rightArm', 1)) + 1 }, () => here(none)); bones[1] = bones[2] = here(joints.neck); for (const l of ['leftArm', 'rightArm'] as const) for (const e of [0, 1] as const) bones[boneOf(l, e)] = here(joints[LIMB_JOINTS[l][e]]);
  return { layer, actor, stoop, mouthed: !arms, rig, bones, out: multiply(localMatrix(layer, frame), actor.out), flip: flip && !!arms, fx: 0.9, fz: 0.4 };
}
function plain(project: Project, layer: Layer, frame: number, tasks: Task[], stoop = 0): Body {
  if (layer.content.type === 'character') return cast(project, layer, frame, stoop); const c = layer.content as Puppet, own = heldFrame(c, Math.max(0, frame - layer.start)), m = localMatrix(layer, frame), set = c.set ? project.sets?.find((s) => s.id === c.set) : undefined, motions = project.motions ?? [], busy: Side[] = tasks.filter((t) => t.w > 0.5).flatMap((t) => (t.k.hand === 'both' ? (['left', 'right'] as const) : [t.k.hand]));
  const still = (r: Rig, l: Limb[]): Rig => (l.length ? { ...r, still: [...r.still, ...l] } : r);
  if (!set) {
    const [w, h] = c.rig.size, kx = c.width / w, ky = c.height / h, side = c.rig.facing === 'front' ? 0 : 0.9, one = (r: Rig) => bonesFor({ ...c, rig: r }, own, project.fps, motions, stoop ? { down: stoop, side } : undefined), limbs = busy.map((b): Limb => `${b}Arm`), free = one(c.rig), bones = limbs.length ? one(still(c.rig, limbs)) : free;
    for (const l of limbs) for (const e of [0, 1] as const) bones[boneOf(l, e)] = free[boneOf(l, e)]; return { layer, rig: c.rig, bones, out: multiply(m, [kx, 0, 0, ky, -c.width / 2, -c.height / 2]), flip: false, fx: c.rig.facing === 'left' ? -0.9 : c.rig.facing === 'right' ? 0.9 : 0, fz: c.rig.facing === 'front' ? 1 : 0.4 };
  }
  const wear: Partial<Record<Side, string>> = {}; for (const t of tasks) if (t.has) { const name = fingers(set, t.k); if (name) for (const s of t.k.hand === 'both' ? (['left', 'right'] as const) : [t.k.hand]) wear[s] = name; }
  const one = (b: Side[]) => dress(c, set, own, project.fps, motions, hashed(layer.id) % 10, { busy: b, hands: wear, stoop }), free = one([]), d = busy.length ? one(busy) : free; for (const b of busy) { const l: Limb = d.flip ? crossed(`${b}Arm`) : `${b}Arm`; for (const e of [0, 1] as const) d.bones[boneOf(l, e)] = free.bones[boneOf(l, e)]; }
  const yaw = (yawAt(c.turns ?? [], own) * Math.PI) / 180; return { layer, set, d, rig: d.view.rig, bones: d.bones, out: multiply(m, d.place as unknown as Matrix), flip: d.flip, fx: Math.sin(yaw) * (d.flip ? -1 : 1), fz: Math.cos(yaw) };
}
const twoHanded = (b: Body, k: HoldKey) => k.hand === 'both' && !b.mouthed;
const limbOf = (b: Body, side: Side | 'both'): Limb => (b.mouthed || side === 'both' ? 'rightArm' : b.flip ? crossed(`${side}Arm`) : `${side}Arm`);

/** The middle of a hand, where it is drawn. */
function palm(b: Body, l: Limb): Point {
  const J = b.rig.joints, [, e, h] = LIMB_JOINTS[l].map((j) => J[j]), worn = b.d?.hands.find((q) => q.limb === l), w = b.d?.view.wrists?.[l]; if (!w) return h; if (!worn) return along(w.at, angle(e, w.at), (w.wide / b.d!.view.scale) * 0.5);
  const { piece } = worn, a = ((piece.way ?? 0) * Math.PI) / 180, [pw, ph] = piece.size, far: Point = [pw / 2 + (Math.sin(a) * pw) / 2, ph / 2 - (Math.cos(a) * ph) / 2]; return apply(handOn(b.d!.view, l, piece, worn.flip) as unknown as Matrix, ...mid(piece.at, far, 0.5));
}
const armLength = (b: Body, l: Limb) => { const [a, e] = LIMB_JOINTS[l].map((j) => b.rig.joints[j]); return dist(a, e) + dist(e, palm(b, l)); };
const shoulder = (b: Body, l: Limb): Point => b.bones[boneOf(l, 0)].to, palmNow = (b: Body, l: Limb) => moved(b.bones[boneOf(l, 1)], palm(b, l)), middle = (b: Body) => (moved(b.bones[1], b.rig.joints.neck)[0] + b.bones[0].to[0]) / 2;
const sizeOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** Bends an arm so that its hand comes to a place of the drawing. An arm gives a little, but not more. */
function reach(b: Body, l: Limb, to: Point, most = 1.08): [Turned, Turned] {
  const [a, e, h] = LIMB_JOINTS[l].map((j) => b.rig.joints[j]), p = palm(b, l), from = shoulder(b, l), l1 = dist(a, e), l2 = dist(e, p), far = dist(from, to), grow = clamp(far / (l1 + l2), 1, most), q1 = l1 * grow, q2 = l2 * grow, d = clamp(far, Math.abs(q1 - q2) + 0.01, q1 + q2 - 0.01), way = angle(from, to), open = Math.acos(clamp((q1 * q1 + d * d - q2 * q2) / (2 * q1 * d), -1, 1));
  // The elbow hangs: of two ways to bend, the lower one. Where both are as low, it goes out from the body, or behind a figure seen from the side.
  const out = Math.abs(b.fx) > 0.8 ? -Math.sign(b.fx) : Math.sign(from[0] - middle(b)) || 1, [x, y] = [way + open, way - open].map((v) => along(from, v, q1)), turn = x[1] - y[1] + (x[0] - y[0]) * out * 0.35 >= 0 ? way + open : way - open, hand = along(from, way, d);
  const axis = (u: Point, v: Point): Point => { const n = dist(u, v) || 1; return [(v[0] - u[0]) / n, (v[1] - u[1]) / n]; }, upper: Turned = { turn: near(turn - angle(a, e)), from: a, to: from, grow, axis: axis(a, e) }, elbow = moved(upper, e); return [upper, { turn: near(angle(elbow, hand) - angle(e, p)), from: e, to: elbow, grow, axis: axis(e, h) }];
}

/** Where the mouth of a figure is, on its drawing. */
function mouthOf(b: Body): Point {
  const on = (p: Point) => moved(b.bones[2], p), r = b.rig, h = b.d?.head; if (h) { const [w, t] = h.piece.size, s = Math.sin((h.piece.yaw * Math.PI) / 180); return on(apply(headOn(b.d!.view, h.piece, h.flip) as unknown as Matrix, w * (0.5 + s * 0.36), t * 0.66)); }
  if (r.mouth) return on(r.mouth.at); if (r.face) return on([r.face.nose[0], r.face.nose[1] + r.face.size[1] * 0.25]); const n = r.joints.neck, t = r.joints.head; return on([lerp(n[0], t[0], 0.3) + b.fx * dist(n, t) * 0.4, lerp(n[1], t[1], 0.3)]);
}
/** Where a figure keeps a thing, in dots of its drawing: the middle of its hand, or the middle of the thing between both hands. `high` is how high that is. */
function kept(b: Body, k: HoldKey, act: Body, high: number): Point {
  if (b.mouthed) { const n = armLength(b, 'rightArm'), [x, y] = { low: [0.05, 0.5], front: [0, 0], out: [0.25, 0.05], high: [-0.1, -0.35], mouth: [0, 0] }[k.way]; return add(mouthOf(b), [x * n, y * n]); }
  const flat = Math.abs(b.fz), c = middle(b); if (k.hand === 'both') { const L = (armLength(b, 'leftArm') + armLength(b, 'rightArm')) / 2, y = (shoulder(b, 'leftArm')[1] + shoulder(b, 'rightArm')[1]) / 2, [x, down] = { low: [0.45, 0.85], front: [0.55, 0.62], out: [0.85, 0.35], high: [0.1, -1.04], mouth: [0.55, 0.2] }[k.way]; if (b.actor && k.way === 'high') return [c, b.actor.crown + 10 - high / 2]; return [c + b.fx * x * L, y + down * L - (k.way === 'high' ? high * 0.25 : 0)]; }
  const l = limbOf(b, k.hand), L = armLength(b, l), s = shoulder(b, l), out = Math.sign(s[0] - c) || 1; switch (k.way) {
    // What hangs down goes along with the arm as it walks, but less.
    case 'low': return between([s[0] + out * 0.14 * L * flat + b.fx * 0.05 * L, s[1] + 0.95 * L], add(s, [palmNow(act, l)[0] - shoulder(act, l)[0], palmNow(act, l)[1] - shoulder(act, l)[1]]), 0.4);
    case 'front': return [c + (s[0] - c) * (0.75 * flat) + b.fx * 0.5 * L, s[1] + 0.6 * L];
    case 'out': return [s[0] + (Math.abs(b.fx) > 0.3 ? Math.sign(b.fx) : out) * 0.88 * L, s[1] + 0.25 * L];
    // The far arm of a character has to come out from behind its large head.
    case 'high': if (b.actor && out < 0) return [s[0] + 0.88 * L, s[1] - 0.46 * L]; return [s[0] + (out * 0.5 * flat + b.fx * 0.5) * L, s[1] - 0.78 * L];
    case 'mouth': return mouthOf(b);
  }
}

/** How far figures go down is worked out once for each time a thing changes hands. */
type Need = { down: number; /** How far its hands are from it even so. */ short: number };
const needs = new WeakMap<Scene, { project: Project; of: Map<string, Need> }>();
/** Works out one moment of a scene: every figure once, and everything it holds. */
class Moment {
  private bodies = new Map<string, Body>(); private posed = new Map<string, Body>(); project: Project; scene: Scene; frame: number;
  constructor(project: Project, scene: Scene, frame: number) { this.project = project; this.scene = scene; this.frame = frame; }
  /** Hands move with the drawings of their figure, which may stay for two frames. */
  at(layer: Layer) { return drawnAt(layer, this.frame); }
  tasks(layer: Layer) { return tasksOf(this.scene, layer, this.at(layer)); }
  body(layer: Layer): Body { let b = this.bodies.get(layer.id); if (!b) this.bodies.set(layer.id, (b = plain(this.project, layer, this.frame, this.tasks(layer)))); return b; }
  /** The middle of a thing while it rests. */
  private rest(item: Layer, k: HoldKey): Point { const b = contentBox(this.project, item, k.frame); return apply(localMatrix(item, k.frame), ...(b ? ([b.x + b.width / 2, b.y + b.height / 2] as const) : ([0, 0] as const))); }
  /** From the middle of a thing to another place on it, in parts of its box. */
  off(item: Layer, [u, v]: Point, lean = 0): Point { const m = localMatrix(item, this.frame), b = contentBox(this.project, item, this.frame), x = (b?.width ?? 0) * (u - 0.5), y = (b?.height ?? 0) * (v - 0.5), p: Point = [m[0] * x + m[2] * y, m[1] * x + m[3] * y], a = (lean * Math.PI) / 180; return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)]; }
  /** Where a hand takes a thing: on the side from which it comes. */
  grip(item: Layer, k: HoldKey, by: Layer): Point {
    const [u, v] = item.held!.grip, b = this.body(by); if (item.held!.turn !== 'level') return [u, v]; if (Math.abs(u - 0.5) < 0.15) return b.mouthed && Math.abs(v - 0.5) < 0.15 ? [u, 0.06] : [u, v]; const sign = Math.sign(b.out[0]) || 1, from = Math.abs(b.fx) > 0.3 ? -Math.sign(b.fx) * sign : twoHanded(b, k) ? 0 : Math.sign(shoulder(b, limbOf(b, k.hand))[0] - middle(b)) * sign; return from && Math.sign(u - 0.5) !== from ? [1 - u, v] : [u, v];
  }
  /** Where a thing changes hands, or lies when it is taken or put down. */
  private change(item: Layer, a: HoldKey | undefined, z: HoldKey): Point {
    const p = holder(this.scene, a, this.frame), q = holder(this.scene, z, this.frame); if (!p || !q) return this.rest(item, z);
    const spot = (l: Layer, k: HoldKey): [Point, number] => { const b = this.body(l), limb = limbOf(b, k.hand), s = twoHanded(b, k) ? mid(shoulder(b, 'leftArm'), shoulder(b, 'rightArm')) : shoulder(b, limb); return [apply(b.out, ...s), armLength(b, limb) * sizeOf(b.out)]; }, [s1, l1] = spot(p, a!), [s2, l2] = spot(q, z), at = between(s1, s2, l1 / (l1 + l2));
    if (p !== q) return [at[0], at[1] + 0.25 * Math.min(l1, l2)]; const b = this.body(p); return [at[0] + b.fx * (b.out[0] < 0 ? -1 : 1) * 0.5 * l1, at[1] + 0.55 * l1];
  }
  /** The way of a held thing: where its middle should be, and how far it leans to a mouth. */
  aim(t: Pick<Task, 'item' | 'k' | 'prev' | 'next'>, by: Layer): { at: Point; lean: number } {
    const { item, k, prev, next } = t, f = this.at(by), b = this.body(by), faces = b.fx * (Math.sign(b.out[0]) || 1), blend = (x: { at: Point; lean: number }, y: { at: Point; lean: number }, w: number) => ({ at: between(x.at, y.at, w), lean: lerp(x.lean, y.lean, w) });
    const way = (q: HoldKey) => { const bites = q.way === 'mouth' && !twoHanded(b, q) && !b.mouthed, lean = bites ? -faces * 24 : 0, m = localMatrix(item, this.frame), high = ((contentBox(this.project, item, this.frame)?.height ?? 0) * Math.hypot(m[2], m[3])) / sizeOf(b.out), spot = apply(b.out, ...kept(b, q, b, high)); return { at: twoHanded(b, q) ? spot : sub(spot, this.off(item, bites ? [0.5 - faces * 0.36, 0.02] : this.grip(item, q, by), lean)), lean }; };
    if (f < k.frame) return { at: this.change(item, prev, k), lean: 0 }; if (next && f >= next.frame) return { at: this.change(item, k, next), lean: 0 };
    const into = comes(k, prev); let now = way(k); if (into && f < k.frame + into) now = blend(goesOn(prev, k) ? way(prev!) : { at: this.change(item, prev, k), lean: 0 }, now, soft((f - k.frame) / into));
    if (next && !goesOn(k, next) && next.over && f > next.frame - next.over) now = blend(now, { at: this.change(item, k, next), lean: 0 }, soft(1 - (next.frame - f) / next.over)); return now;
  }
  /** Where each hand has to be for a thing: at its grip, or at both sides of it. */
  goals(t: Pick<Task, 'item' | 'k' | 'prev' | 'next'>, by: Layer): [Limb, Point][] {
    const b = this.body(by), aim = this.aim(t, by); if (!twoHanded(b, t.k)) return [[limbOf(b, t.k.hand), add(aim.at, this.off(t.item, this.grip(t.item, t.k, by), aim.lean))]];
    const box = contentBox(this.project, t.item, this.frame), m = localMatrix(t.item, this.frame), w = (box?.width ?? 0) * Math.hypot(m[0], m[1]), h = (box?.height ?? 0) * Math.hypot(m[2], m[3]), flat = Math.abs(b.fz), limbs: Limb[] = ['leftArm', 'rightArm'], x = limbs.map((l) => apply(b.out, ...shoulder(b, l))[0]);
    // Hands that lift something from the ground take it a little higher, so that their fingers stay above it.
    const J = b.rig.joints, ground = b.actor ? Infinity : apply(b.out, J.neck[0], Math.max(J.leftFoot[1], J.rightFoot[1]) - tall(b.rig) * 0.035)[1];
    return limbs.map((l, i) => [l, [aim.at[0] + (x[i] >= x[1 - i] ? 1 : -1) * w * (0.08 + 0.4 * flat), Math.max(aim.at[1] - h * 0.4, Math.min(ground, aim.at[1] + h * (0.42 - 0.22 * flat)))]]);
  }
  /** How far a figure bends down now: as far as the moment asks for at which a thing changes hands, and evenly on the way there and back. */
  private stoop(layer: Layer, tasks: Task[]): number {
    const f = this.at(layer); let most = 0; for (const { item, k, prev, next, w, has } of tasks) {
      const into = comes(k, prev), over = next?.over ?? 0; if (!goesOn(prev, k)) { const near = f < k.frame ? w : into && has ? soft(1 - (f - k.frame) / into) : 0; if (near > 0.001) most = Math.max(most, near * this.need(layer, item, k.frame).down); }
      if (next && !goesOn(k, next)) { const near = f >= next.frame ? w : over ? soft(1 - (next.frame - f) / over) : 0; if (near > 0.001) most = Math.max(most, near * this.need(layer, item, next.frame).down); }
    } return most;
  }
  /** How far down it has to go for a thing at the frame at which it takes it or gives it away: as little as will do. */
  need(layer: Layer, item: Layer, frame: number): Need {
    const kept = Object.isFrozen(this.scene) && Object.isFrozen(this.project), all = kept ? needs.get(this.scene) : undefined, key = `${layer.id} ${item.id} ${frame}`; if (all?.project === this.project && all.of.has(key)) return all.of.get(key)!;
    const mo = new Moment(this.project, this.scene, frame), tasks = mo.tasks(layer), t = tasks.filter((x) => x.item.id === item.id).at(-1); let best = 0, least = 0; if (t) {
      const goals = mo.goals(t, layer), short = (s: number) => { const b = s ? plain(this.project, layer, frame, tasks, s) : mo.body(layer), back = invert(b.out); return Math.max(...goals.map(([l, to]) => { const p = apply(back, ...to); return Math.max(0, b.mouthed ? dist(b.actor!.to(p).mouth, p) : dist(shoulder(b, l), p) - armLength(b, l) * 1.02) * sizeOf(b.out); })); };
      least = short(0); if (least >= 0.5) { for (let i = 1; i <= 10 && least >= 0.5; i++) { const m = short(i / 10); if (m < least - 0.5) { best = i / 10; least = m; } } if (least < 0.5) { let lo = best - 0.1, hi = best; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (short(m) < 0.5) hi = m; else lo = m; } best = hi; } }
    }
    if (kept) { const to = all?.project === this.project ? all : { project: this.project, of: new Map<string, Need>() }; to.of.set(key, { down: best, short: least }); needs.set(this.scene, to); } return { down: best, short: least };
  }
  /** The figure with its arms at what it holds. */
  pose(layer: Layer): Body {
    const had = this.posed.get(layer.id); if (had) return had; const tasks = this.tasks(layer), free = this.body(layer); if (!tasks.length) return free; const down = this.stoop(layer, tasks), b = down ? plain(this.project, layer, this.frame, tasks, down) : free, bones = [...b.bones], back = invert(b.out), done: Body = { ...b, bones, ...(b.d && { d: { ...b.d, bones } }) };
    for (const t of tasks) for (const [l, to] of this.goals(t, layer)) {
      if (b.mouthed) { const { nod, mouth } = b.actor!.to(apply(back, ...to)), q = boneOf(l, 1); done.nod = [nod[0] * t.w, nod[1] * t.w]; const now = t.w >= 1 ? mouth : b.actor!.to(between(b.actor!.mouth, mouth, t.w)).mouth; bones[q] = { ...bones[q], from: b.rig.joints.rightHand, to: now }; continue; }
      if (b.rig.still.includes(l)) continue; reach(b, l, apply(back, ...to), b.actor && t.k.way === 'high' && twoHanded(b, t.k) ? 1.6 : 1.08).forEach((g, e) => { const q = boneOf(l, e as 0 | 1), had = bones[q]; bones[q] = t.w >= 1 ? g : { ...g, turn: had.turn + near(g.turn - had.turn) * t.w, grow: lerp(had.grow, g.grow, t.w) }; });
      const q = boneOf(l, 1); bones[q] = { ...bones[q], to: moved(bones[boneOf(l, 0)], b.rig.joints[LIMB_JOINTS[l][1]]) };
    }
    // A hand that is free to hang does not go through the ground.
    if (down && !b.actor) { done.stoop = down; const J = b.rig.joints, low = Math.max(J.leftFoot[1], J.rightFoot[1]) - tall(b.rig) * 0.05; for (const l of ['leftArm', 'rightArm'] as const) { if (b.rig.still.includes(l) || tasks.some((t) => t.w > 0.5 && (twoHanded(b, t.k) || limbOf(b, t.k.hand) === l))) continue; const at = palmNow(done, l); if (at[1] > low) reach(b, l, [at[0], low]).forEach((g, e) => { bones[boneOf(l, e as 0 | 1)] = g; }); } }
    this.posed.set(layer.id, done); return done;
  }
}
const moments = new WeakMap<Scene, { project: Project; frame: number; moment: Moment }>();
/** One moment is asked about many times while it is drawn. */
function momentOf(project: Project, scene: Scene, frame: number): Moment { const had = moments.get(scene); if (had && had.project === project && had.frame === frame && Object.isFrozen(scene)) return had.moment; const moment = new Moment(project, scene, frame); if (Object.isFrozen(scene)) moments.set(scene, { project, frame, moment }); return moment; }

const nowOf = (item: Layer, frame: number) => { const all = item.held?.keys ?? []; let i = -1; while (i + 1 < all.length && all[i + 1].frame <= frame) i++; return i < 0 ? null : { item, k: all[i], prev: all[i - 1] as HoldKey | undefined, next: all[i + 1] as HoldKey | undefined }; };
/** Who holds a layer at a frame of the scene. Drawings that stay for two frames take a thing with the next drawing. */
export function holderOf(scene: Scene, item: Layer, frame: number): Layer | null {
  if (!item.held) return null; const all = item.held.keys; for (let i = all.length - 1; i >= 0; i--) { const by = holder(scene, all[i], frame), at = by ? drawnAt(by, frame) : frame; if (at < all[i].frame) continue; if (by && by.id !== item.id && !(by.held && nowOf(by, frame)?.k.by === item.id)) return by; return null; } return null;
}
/** Where a held layer is, before the camera, and who has it. Null while it lies by itself. */
export function heldAt(project: Project, scene: Scene, item: Layer, frame: number): { by: Layer; matrix: Matrix; /** How far it is from where it should be. */ miss: number } | null {
  const by = holderOf(scene, item, frame); if (!by) return null; const mo = momentOf(project, scene, frame), f = mo.at(by), t = nowOf(item, f); if (!t) return null; const { k, prev, next } = t, aim = mo.aim(t, by), b = mo.pose(by), both = twoHanded(b, k), spot = (m: Moment): Point => { const q = m.pose(by); return apply(q.out, ...palmNow(q, limbOf(q, k.hand))); };
  // At both ends of the hold it is exactly where it lay or where the other hand is, also when an arm was too short for it.
  const into = comes(k, prev), ends = Math.max(into && !goesOn(prev, k) ? 1 - soft((f - k.frame) / into) : 0, next?.over && !goesOn(k, next) ? soft(1 - (next.frame - f) / next.over) : 0), hand = both ? aim.at : spot(mo), way = mo.grip(item, k, by), goal = both ? aim.at : add(aim.at, mo.off(item, way, aim.lean)), at = both ? aim.at : between(hand, goal, ends);
  const m = localMatrix(item, frame), own = sample(item.transform.rotation, frame); let turn = own + aim.lean; if (item.held!.turn !== 'level' && !both) {
    const l = limbOf(b, k.hand), [, e] = LIMB_JOINTS[l], elbow = apply(b.out, ...moved(b.bones[boneOf(l, 1)], b.rig.joints[e])), fore = angle(elbow, hand), high = (contentBox(project, item, frame)?.height ?? 100) * Math.hypot(m[2], m[3]);
    const across = (contentBox(project, item, frame)?.width ?? 0) * Math.hypot(m[0], m[1]) < high ? Math.sign(b.fx) * (Math.sign(b.out[0]) || 1) * 80 : 0, free = item.held!.turn === 'hand' ? b.mouthed ? across : (Math.sign(fore) || 1) * (90 - (Math.abs(near(fore)) * 180) / Math.PI) * 0.6 : swing(hand, (back) => spot(new Moment(project, scene, Math.max(by.start, frame - back))), Math.max(20, high)) + Math.sin((f / project.fps) * 2.3) * 2; turn = own + free * (1 - ends);
  }
  const a = (turn * Math.PI) / 180, sx = Math.hypot(m[0], m[1]) * Math.sign(m[0] * m[3] - m[1] * m[2] || 1), sy = Math.hypot(m[2], m[3]), box = contentBox(project, item, frame), [u, v] = both ? [0.5, 0.5] : way, g: Point = box ? [box.x + box.width * u, box.y + box.height * v] : [0, 0], base: Matrix = [Math.cos(a) * sx, Math.sin(a) * sx, -Math.sin(a) * sy, Math.cos(a) * sy, 0, 0], o = apply(base, ...g);
  return { by, matrix: [base[0], base[1], base[2], base[3], at[0] - o[0], at[1] - o[1]], miss: Math.max(...mo.goals(t, by).map(([l, to]) => dist(apply(b.out, ...palmNow(b, l)), to))) };
}
/** What hangs stays behind when its hand sets off, and swings on when it stops. Going evenly it hangs straight. In degrees. */
function swing(now: Point, was: (back: number) => Point, high: number) { const a = was(4), b = was(8); return clamp(((now[0] - 2 * a[0] + b[0]) / high) * 26, -22, 22); }
/** Whether a figure has a hand on anything at a frame, so that it has to be posed with `figureAt`. */
export const isBusy = (scene: Scene, layer: Layer, frame: number) => scene.layers.some((l) => l.held?.keys.some((k) => k.by === layer.id)) && new Moment({} as Project, scene, frame).tasks(layer).length > 0;
/** A figure with its arms at what it holds, and the layers it has in its hands, each with the arm in front of which it is drawn. */
export function figureAt(project: Project, scene: Scene, layer: Layer, frame: number): Body & { holds: { item: Layer; limb: Limb | null; front: boolean; side?: 'behind' | 'before'; /** Lifted over a head that is in front of it. */ over?: boolean }[] } {
  const mo = momentOf(project, scene, frame), b = mo.pose(layer), holds = scene.layers.filter((l) => l.held && isShown(l, frame) && holderOf(scene, l, frame)?.id === layer.id).map((item) => { const k = nowOf(item, mo.at(layer))!.k; const limb = twoHanded(b, k) ? null : limbOf(b, k.hand), close = k.way === 'front' || k.way === 'mouth', over = !!b.actor && !limb && k.way === 'high';
    // From behind, what is before a figure is hidden by it. Turned a little, the far arm comes round to the front.
    const side = b.fz < -0.3 && (close || !limb) ? 'behind' as const : b.fz > 0.3 && close && limb && b.rig.behind.includes(limb) ? 'before' as const : undefined; return { item, limb, front: !b.actor && k.fingers === 'offer', ...(side && { side }), ...(over && { over }) }; }); return { ...b, holds };
}
/** What `drawCharacter` has to know about a character that has something in its hands. `draw` puts one thing on the picture. */
export function busyWith(project: Project, scene: Scene, layer: Layer, frame: number, draw: (item: Layer) => void): Busy | null {
  if (!isBusy(scene, layer, frame)) return null; const f = figureAt(project, scene, layer, frame), arms: Busy['arms'] = {}, name = (l: Limb) => (l === 'rightArm' ? 'near' : 'far') as 'near' | 'far';
  if (!f.mouthed) for (const l of ['leftArm', 'rightArm'] as const) arms[name(l)] = [f.bones[boneOf(l, 1)].to, palmNow(f, l)]; return { arms, stoop: f.stoop ?? 0, nod: f.nod ?? [0, 0], holds: f.holds.map((h) => ({ arm: h.limb && name(h.limb), before: h.side === 'before', over: !!h.over, draw: () => draw(h.item) })) };
}
/** The hand of a figure that is nearest to us at a frame, and is free. What is raised or held out is seen best in the one farther off. */
export const freeHand = (...now: Parameters<typeof freeHands>): Side => freeHands(...now)[0];
/** Both hands of a figure, the better one first, and only those that are free. When none is, the one that would be best. */
export function freeHands(project: Project, scene: Scene, layer: Layer, frame: number, item?: string, way: Carry = 'front'): Side[] {
  const mo = new Moment(project, scene, frame), b = mo.body(layer), taken = mo.tasks(layer).filter((t) => t.has && t.item.id !== item).map((t) => t.k.hand), limb = (['rightArm', 'leftArm'] as const).filter((l) => !b.rig.behind.includes(l) && !b.rig.still.includes(l)), side: Side = (limb.length === 1 && way !== 'high' && way !== 'out' ? limb[0] : mainArm(b.rig)) === limbOf(b, 'left') ? 'left' : 'right', other: Side = side === 'left' ? 'right' : 'left'; const free = (s: Side) => !taken.includes(s) && !b.rig.still.includes(limbOf(b, s)); const all = [side, other].filter(free); return all.length ? all : [side];
}

/** What it costs a figure to take a thing or give it away at the frame of one of its keys: how far it bends, and how far its hands still are from it. */
export const strain = (project: Project, scene: Scene, layer: Layer, item: Layer, frame: number): Need => new Moment(project, scene, frame).need(layer, scene.layers.find((l) => l.id === item.id) ?? item, frame);

/** How a thing is held when nobody says: a lantern by its ring, a mug by its handle, and what is not known in the middle. */
export function usual(l: Layer): Held & { both?: boolean } { const own = l.content.type === 'prop' ? PROPS[l.content.kind]?.held : undefined; return { grip: own?.grip ?? [0.5, 0.5], turn: own?.turn ?? 'level', keys: [], ...(own?.both && { both: true }) }; }
/** Puts a key into its place. Two of them for the same moment are one. */
export function putHold(all: HoldKey[], key: HoldKey) { const i = all.findIndex((x) => x.frame >= key.frame); if (i < 0) all.push(key); else all.splice(i, all[i].frame === key.frame ? 1 : 0, key); }
/** Where an arm is too short for what it is told to take, pass on or put down. */
export function shortArms(project: Project, scene: Scene, item: Layer): { frame: number; who: string; by: number }[] {
  const out: { frame: number; who: string; by: number }[] = [], look = (frame: number, at: number) => { if (at < 0 || at >= scene.duration) return; const h = heldAt(project, scene, item, at); if (h && h.miss > project.height * 0.02 && !out.some((x) => x.frame === frame && x.who === h.by.name)) out.push({ frame, who: h.by.name, by: Math.round(h.miss) }); };
  item.held?.keys.forEach((k, i, all) => { const next = all[i + 1]; if (k.by && k.frame > 0) look(k.frame, k.frame + 1); if (k.by && next && next.by !== k.by) look(next.frame, next.frame - 1); }); return out;
}
