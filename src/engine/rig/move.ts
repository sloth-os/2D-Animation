import { clamp, ease, lerp, TAU } from '../anim.ts';
import type { Ease } from '../types.ts';
import { add, along, angle, dist, LIMB_JOINTS, mid, near, smooth, sub, tall, type Limb, type Point, type Rig } from './bones.ts';
import { BONES, boneOf } from './parts.ts';

/** What a puppet can do by itself. The words are the ones people and agents use. */
export const ACTS = ['still', 'breathe', 'talk', 'nod', 'no', 'look', 'wave', 'point', 'cheer', 'clap', 'think', 'shrug', 'laugh', 'sad', 'bow', 'walk', 'run', 'jump', 'dance', 'shiver', 'punch', 'kick', 'sway', 'float', 'hop'] as const;
export type Act = (typeof ACTS)[number];
/** Turns are in radians: a bone that hangs down swings to the right of the picture with a positive one. */
export interface Stance {
  /** Shift of the hips, in heights of the figure. */ x: number; y: number;
  lean: number; bow: number; head: number; /** Length of the trunk, 1 as drawn. */ long: number;
  /** Upper and lower half of each limb, as turns from how they are drawn. For the legs they come on top of where the feet stand. */
  leftArm: [number, number]; rightArm: [number, number]; leftLeg: [number, number]; rightLeg: [number, number];
  /** Shift of each foot, in heights of the figure, and its own turn. */ leftFoot: [number, number, number]; rightFoot: [number, number, number];
  /** 1 when the legs follow their turns freely and the lower foot sets the ground, 0 when the feet stand where they are put. */ free: number;
  /** How long arms and legs look, 1 as drawn: one that points at the camera looks shorter. */ reach: [number, number, number, number];
}
export const REST: Stance = { x: 0, y: 0, lean: 0, bow: 0, head: 0, long: 1, leftArm: [0, 0], rightArm: [0, 0], leftLeg: [0, 0], rightLeg: [0, 0], leftFoot: [0, 0, 0], rightFoot: [0, 0, 0], free: 0, reach: [1, 1, 1, 1] };
const each = (a: Stance, b: Stance, f: (x: number, y: number) => number): Stance => Object.fromEntries(Object.entries(a).map(([k, v]) => { const w = (b as unknown as Record<string, number | number[]>)[k]; return [k, Array.isArray(v) ? v.map((q, i) => f(q, (w as number[])[i])) : f(v, w as number)]; })) as unknown as Stance;
export const mixStance = (a: Stance, b: Stance, k: number) => each(a, b, (x, y) => lerp(x, y, k));
/** The same movement, larger or smaller. */
export const amplify = (s: Stance, k: number): Stance => ({ ...each(REST, s, (x, y) => x + (y - x) * k), free: s.free });

/** Going down for something that lies low, 0 to 1. `side` is how far the figure is seen from the side: 1 there, 0 from the front. */
export interface Stoop { down: number; side: number }
/** Bends a stance down. Seen from the side the back leans over and the knees give; from the front the trunk looks shorter instead. */
export function stooped(s: Stance, rig: Rig, { down: k, side }: Stoop): Stance {
  if (k <= 0) return s; const way = rig.facing === 'left' ? -1 : rig.facing === 'right' ? 1 : 0, leg = (dist(rig.joints.leftHip, rig.joints.leftFoot) + dist(rig.joints.rightHip, rig.joints.rightFoot)) / 2 / tall(rig), over = way * side * k, flat = 1 - side * side;
  return { ...s, x: s.x - over * 0.05, y: lerp(s.y, Math.max(s.y, 0) + leg * 0.56, k), lean: s.lean - over * 0.3, bow: s.bow - over * 0.62, head: s.head + over * 0.24, long: s.long * (1 - 0.28 * flat * k), free: s.free * (1 - k) };
}

/** A movement copied from a video, as stances at a steady rate. */
export interface Motion { id: string; name: string; fps: number; /** Stance numbers in the order of `pack`, three decimals. */ frames: number[][]; /** Which way the person faced. */ facing: Rig['facing']; /** Begins again at its end, as a walk does. Otherwise the last pose stays. */ loop: boolean }
/** Recorded in absolute angles, so that a figure that is drawn in another pose still takes the pose of the person. */
export const RECORDED = ['x', 'y', 'spine', 'head', 'leftUpper', 'leftFore', 'rightUpper', 'rightFore', 'leftThigh', 'leftShin', 'rightThigh', 'rightShin', 'leftReach', 'rightReach', 'leftStride', 'rightStride'] as const;

/** What an act needs to know about a figure: how it is drawn, and which way is out or forward for its arms. */
function maker(rig: Rig) {
  const J = rig.joints, way = rig.facing === 'left' ? -1 : 1, front = rig.facing === 'front', open = front || Math.abs(J.leftShoulder[0] - J.rightShoulder[0]) > dist(J.neck, J.hips) * 0.5, out = (l: 'leftArm' | 'rightArm') => (open ? Math.sign(J[LIMB_JOINTS[l][0]][0] - J.neck[0]) || (l === 'leftArm' ? 1 : -1) : way);
  const s: Stance = structuredClone(REST), own = (l: Limb): [number, number] => { const [a, b, c] = LIMB_JOINTS[l].map((j) => J[j]); return [angle(a, b), angle(b, c)]; };
  /** Brings an arm to an angle, 0 hanging and growing outward or forward, with the forearm bent by `bend` towards the same side. */
  const arm = (l: 'leftArm' | 'rightArm', up: number, bend: number, k = 1) => { if (rig.still.includes(l)) return; const o = out(l), [a, b] = own(l); let u = near(a * o); if (u < -1.2) u += TAU; const low = near(b * o - a * o); s[l] = [(up - u) * k * o, (up - u + bend - low) * k * o]; };
  /** Adds to an arm as it is drawn. */
  const swing = (l: 'leftArm' | 'rightArm', upper: number, fore = upper) => { s[l] = [s[l][0] + upper * out(l), s[l][1] + fore * out(l)]; };
  // The arm that is seen best does what one arm does.
  const axis = (p: Point) => Math.abs(p[0] - (J.neck[0] + J.hips[0]) / 2), free = (l: 'leftArm' | 'rightArm') => (rig.still.includes(l) ? -1e9 : 0) + (open ? J[LIMB_JOINTS[l][2]][1] : axis(J[LIMB_JOINTS[l][2]])), main: 'leftArm' | 'rightArm' = free('rightArm') >= free('leftArm') - tall(rig) * 0.02 ? 'rightArm' : 'leftArm';
  return { s, way, front, open, arm, swing, main, other: (main === 'leftArm' ? 'rightArm' : 'leftArm') as 'leftArm' | 'rightArm' };
}

/** The arm that waves and points. */
export const mainArm = (rig: Rig) => maker(rig).main;

/** Where a figure is after `t` seconds of an act. Every act loops. */
export function stanceOf(act: Act, t: number, rig: Rig): Stance {
  const { s, way, front, open, arm, swing, main, other } = maker(rig), S = Math.sin, C = Math.cos, both = ['leftArm', 'rightArm'] as const, leg = Math.min(0.5, (dist(rig.joints.leftHip, rig.joints.leftFoot) + dist(rig.joints.rightHip, rig.joints.rightFoot)) / 2 / tall(rig));
  switch (act) {
    case 'still': break;
    case 'breathe': { const b = S(t * 1.9); s.long = 1 + b * 0.012; s.head = S(t * 0.85) * 0.022; for (const l of both) swing(l, 0.02 + b * 0.02, 0.03 + b * 0.028); s.x = S(t * 0.6) * 0.003; break; }
    case 'talk': { s.head = way * (S(t * 3.1) * 0.035 + S(t * 5.3) * 0.02); s.lean = way * S(t * 1.6) * 0.022; s.long = 1 + S(t * 3.3) * 0.008; const up = 0.5 + 0.5 * S(t * 1.3), beat = S(t * 4.6) * 0.16; arm(main, 0.45 + up * 0.25, (open ? 0.75 : 1.15) + beat, 0.75 * smooth(0, 0.4, t) * (0.55 + 0.45 * up)); swing(other, S(t * 2.1) * 0.05, S(t * 2.6) * 0.1); break; }
    case 'nod': { const n = Math.max(0, S(t * 6)) ** 1.5; s.head = -way * 0.13 * n; s.y = 0.004 * n; s.lean = -way * 0.02 * n; break; }
    case 'no': s.head = S(t * 7) * 0.07; s.x = S(t * 7) * 0.002; s.lean = S(t * 7 + 1) * 0.012; break;
    case 'look': { const k = (t / 4) % 1, to = k < 0.1 ? smooth(0, 0.1, k) : k < 0.45 ? 1 : k < 0.6 ? 1 - 2 * smooth(0.45, 0.6, k) : k < 0.9 ? -1 : -1 + smooth(0.9, 1, k); s.head = -to * 0.13; s.lean = -to * 0.03; s.x = to * 0.006; s.long = 1 + S(t * 1.9) * 0.008; break; }
    case 'wave': { const k = smooth(0, 0.35, t); arm(main, 2.35, 0.35 + S(t * 9) * 0.42 * k, k); s.head = (main === 'leftArm' ? 1 : -1) * 0.05 * k; s.lean = -0.02 * k * way; s.long = 1 + S(t * 4.5) * 0.008; break; }
    case 'point': { const k = ease('back', clamp(t / 0.3, 0, 1)); arm(main, 1.5, 0.02 + S(t * 2) * 0.015, k); s.lean = way * (front ? 0 : 0.05) * k; s.head = way * 0.02 * k; break; }
    case 'cheer': { const up = Math.abs(S(t * 5.4)), k = smooth(0, 0.25, t); for (const l of both) arm(l, 2.6 + S(t * 10.8) * 0.12, 0.3, k); s.y = -0.055 * up * k; s.leftFoot = [0, -0.055 * up * k, 0]; s.rightFoot = [0, -0.055 * up * k, 0]; s.long = 1 + (0.03 * up - 0.025) * k; break; }
    case 'clap': { const k = smooth(0, 0.25, t), c = Math.abs(S(t * 8)); for (const l of both) arm(l, 0.55 + c * 0.16, open ? -1.9 + c * 0.55 : 1.1 - c * 0.2, k * 0.9); s.head = S(t * 4) * 0.02; break; }
    case 'think': { const k = smooth(0, 0.5, t); arm(main, 0.35, open ? -2.5 : 2.1, k); arm(other, 0.2, open ? -1.5 : 1.2, k * 0.6); s.head = (main === 'leftArm' ? -1 : 1) * (0.07 + S(t * 0.9) * 0.025) * k; break; }
    case 'shrug': { const k = S(clamp((t % 2.2) / 1.3, 0, 1) * Math.PI) ** 0.7; for (const l of both) arm(l, 0.55, open ? 1.15 : 0.9, k); s.head = 0.09 * k; s.long = 1 + 0.02 * k; break; }
    case 'laugh': { const h = S(t * 17) * (0.6 + 0.4 * S(t * 2.3)); s.long = 1 + h * 0.014; s.head = -way * (0.09 + h * 0.018); s.lean = -way * (0.05 + S(t * 2.3) * 0.02); for (const l of both) swing(l, 0.08 + h * 0.03, 0.12 + h * 0.05); break; }
    case 'sad': { const k = smooth(0, 0.8, t), b = S(t * 1.4); s.head = -way * (0.2 + b * 0.015) * k; s.bow = -way * 0.09 * k; s.long = 1 - (0.03 - b * 0.006) * k; s.y = 0.006 * k; for (const l of both) arm(l, 0.02, 0.02, k * 0.6); if (front) s.head = 0.07 * k; break; }
    case 'bow': { const k = S(clamp((t % 3) / 2.2, 0, 1) * Math.PI) ** 0.6; s.lean = -way * (front ? 0.05 : 0.32) * k; s.bow = -way * (front ? 0.03 : 0.25) * k; s.head = -way * (front ? 0.05 : 0.2) * k; s.long = 1 - (front ? 0.13 : 0.02) * k; break; }
    case 'walk': case 'run': {
      const run = act === 'run', beat = run ? 1.45 : 0.95, w = t * beat, go = (k: number): [number, number, number] => {
        const p = ((k % 1) + 1) % 1, on = run ? 0.4 : 0.6; if (front) { const up = p > on ? S(((p - on) / (1 - on)) * Math.PI) : 0; return [0, -up * leg * (run ? 0.42 : 0.24), 0]; }
        const wide = leg * (run ? 0.62 : 0.42); if (p < on) return [way * wide * (0.5 - p / on), 0, 0]; const q = (p - on) / (1 - on); return [way * wide * (-0.5 + smooth(0, 1, q)), -S(q * Math.PI) * leg * (run ? 0.38 : 0.17), way * S(q * Math.PI) * -0.4 * (1 - q)]; };
      s.leftFoot = go(w); s.rightFoot = go(w + 0.5); const c = C(w * TAU);
      if (front) { s.x = S(w * TAU + 0.6) * 0.012; s.lean = S(w * TAU + 0.6) * 0.03; s.head = -S(w * TAU + 0.6) * 0.03; swing('leftArm', c * 0.12, c * 0.2); swing('rightArm', -c * 0.12, -c * 0.2); }
      else if (open) { const a = run ? 0.4 : 0.2; swing('leftArm', c * a, c * a * 1.5); swing('rightArm', -c * a, -c * a * 1.5); s.lean = -way * (run ? 0.1 : 0.03); s.head = way * S(w * TAU * 2) * 0.02; }
      else { const a = run ? 0.75 : 0.42, bend = run ? 1.35 : 0.28; arm('leftArm', -c * a, bend + Math.max(0, -c) * 0.25); arm('rightArm', c * a, bend + Math.max(0, c) * 0.25); s.lean = -way * (run ? 0.16 : 0.035); s.head = way * (run ? 0.1 : 0.02) + way * S(w * TAU * 2) * 0.015; }
      const dip = S(w * TAU * 2 + 0.7); s.y = (run ? -0.022 : 0.004) + dip * (run ? 0.022 : 0.009); s.long = 1 - dip * 0.008; break;
    }
    case 'jump': case 'hop': { const small = act === 'hop' ? 0.35 : 1, k = (t * (act === 'hop' ? 1.7 : 0.85)) % 1, air = clamp((k - 0.28) / 0.44, 0, 1), up = 4 * air * (1 - air) * 0.3 * small, low = k < 0.28 ? S((k / 0.28) * Math.PI) : k > 0.72 ? S(((k - 0.72) / 0.28) * Math.PI) * 0.8 : 0; s.y = low * leg * 0.24 * small - up; s.leftFoot = [0, -up, 0]; s.rightFoot = [0, -up, 0]; s.long = 1 - low * 0.07 * small + (air > 0 && air < 0.5 ? 0.03 * small : 0); for (const l of both) arm(l, lerp(0.1, 2.2, Math.min(1, up / 0.2)) - low * 0.5, 0.25, small); s.lean = -way * low * (front ? 0 : 0.12) * small; break; }
    case 'dance': { const w = t * 5.2, k = smooth(0, 0.3, t); s.x = S(w) * 0.03 * k; s.lean = -S(w) * 0.09 * k; s.head = S(w) * 0.12 * k; s.y = 0.012 * Math.abs(C(w)) * k; s.leftFoot = [0, -Math.max(0, S(w)) * 0.03 * k, 0]; s.rightFoot = [0, -Math.max(0, -S(w)) * 0.03 * k, 0]; arm('leftArm', 1.1 + S(w) * 0.6, 0.95, k * 0.9); arm('rightArm', 1.1 - S(w) * 0.6, 0.95, k * 0.9); break; }
    case 'shiver': { const h = S(t * 55) * 0.5 + S(t * 71) * 0.5; s.x = h * 0.0035; s.head = h * 0.012; s.long = 0.985; for (const l of both) swing(l, -0.04 + h * 0.02, -0.06 - h * 0.03); break; }
    case 'punch': { const k = (t * 1.35) % 1, back = S(clamp(k / 0.3, 0, 1) * Math.PI * 0.5) * (1 - smooth(0.3, 0.36, k)), hit = smooth(0.3, 0.37, k) * (1 - smooth(0.55, 0.95, k)); arm(main, 0.5 - back * 1.1 + hit * 1.05, 1.9 - hit * 1.85, Math.max(back, hit, 0.35)); arm(other, 0.6, 1.9, 0.6); s.lean = way * (0.1 * back - 0.16 * hit); s.x = way * (-0.012 * back + 0.04 * hit); s.head = way * 0.06 * hit; break; }
    case 'kick': { const k = (t * 1.0) % 1, back = S(clamp(k / 0.3, 0, 1) * Math.PI) * 0.6, hit = smooth(0.26, 0.38, k) * (1 - smooth(0.55, 0.9, k)), l = way > 0 ? 'rightFoot' : 'leftFoot'; s[l] = [way * (hit * leg * 0.95 - back * leg * 0.3), -hit * leg * 0.72 - back * leg * 0.12, way * hit * 0.7]; s.lean = way * hit * 0.16; s.x = -way * hit * 0.02; for (const a of both) swing(a, hit * 0.4, hit * 0.7); break; }
    case 'sway': s.lean = S(t * 1.3) * 0.05; s.bow = S(t * 1.3 - 0.5) * 0.05; s.head = S(t * 1.3 - 1) * 0.06; break;
    case 'float': s.y = S(t * 1.7) * 0.022 - 0.02; s.leftFoot = [0, s.y, S(t * 1.7) * 0.06]; s.rightFoot = [0, s.y, S(t * 1.7) * 0.06]; s.lean = S(t * 1.1) * 0.03; for (const l of both) swing(l, 0.12 + S(t * 1.7 + 0.8) * 0.08); break;
  }
  return s;
}

/** The stance of a copied movement at a moment, for the build and the drawn pose of this figure. */
export function stanceAt(m: Motion, t: number, rig: Rig): Stance {
  if (!m.frames.length) return REST; const n = m.frames.length, at = m.loop ? (Math.max(0, t) * m.fps) % n : Math.min(n - 1, Math.max(0, t) * m.fps), i = Math.min(n - 1, Math.floor(at)), a = m.frames[i], b = m.frames[m.loop ? (i + 1) % n : Math.min(n - 1, i + 1)], k = at - i, turned = rig.facing !== 'front' && m.facing !== 'front' && rig.facing !== m.facing, flip = turned ? -1 : 1;
  const v = (n: (typeof RECORDED)[number]) => { const q = RECORDED.indexOf(n), wave = /spine|head|Upper|Fore|Thigh|Shin/.test(n); return wave ? a[q] + near(b[q] - a[q]) * k : lerp(a[q], b[q], k); }, J = rig.joints, s = structuredClone(REST);
  // Facing the other way, a mirrored left arm is a right arm.
  const from = (l: 'left' | 'right') => (turned ? (l === 'left' ? 'right' : 'left') : l), to = (l: Limb, half: 0 | 1, target: number) => { const c = LIMB_JOINTS[l].map((j) => J[j]), own = angle(c[half], c[half + 1]); return near(target * flip - own); };
  s.x = v('x') * flip; s.y = v('y'); s.lean = near(v('spine') * flip - near(angle(J.hips, J.neck) - Math.PI)) * 0.9; s.head = near(v('head') * flip); s.free = 1;
  (['left', 'right'] as const).forEach((l, n) => { const o = from(l); s[`${l}Arm`] = [to(`${l}Arm`, 0, v(`${o}Upper`)), to(`${l}Arm`, 1, v(`${o}Fore`))]; s[`${l}Leg`] = [to(`${l}Leg`, 0, v(`${o}Thigh`)), to(`${l}Leg`, 1, v(`${o}Shin`))]; s.reach[n] = v(`${o}Reach`); s.reach[n + 2] = v(`${o}Stride`); });
  return s;
}

/** A pose set by hand on top of whatever the puppet does: turns by bone, and a shift of the hips in heights of the figure. */
export interface PoseKey { frame: number; ease: Ease; turns: Partial<Record<(typeof BONES)[number], number>>; hips?: Point }
export function poseBetween(keys: PoseKey[], frame: number): { turns: number[]; hips: Point } {
  const read = (k: PoseKey | undefined) => ({ turns: BONES.map((b) => k?.turns[b] ?? 0), hips: (k?.hips ?? [0, 0]) as Point }); if (!keys.length) return read(undefined);
  let i = -1; while (i + 1 < keys.length && keys[i + 1].frame <= frame) i++; if (i < 0) return read(keys[0]); const a = read(keys[i]), next = keys[i + 1]; if (!next) return a;
  const b = read(next), k = ease(keys[i].ease, (frame - keys[i].frame) / Math.max(1, next.frame - keys[i].frame)); return { turns: a.turns.map((v, q) => lerp(v, b.turns[q], k)), hips: [lerp(a.hips[0], b.hips[0], k), lerp(a.hips[1], b.hips[1], k)] };
}

/** Where a bone has gone: everything on it turns round `from`, which has moved to `to`. `grow` stretches it along `axis`. */
export interface Turned { turn: number; from: Point; to: Point; grow: number; axis: Point }
const turnPoint = (p: Point, a: number): Point => [p[0] * Math.cos(a) + p[1] * Math.sin(a), -p[0] * Math.sin(a) + p[1] * Math.cos(a)];
export const moved = (b: Turned, p: Point): Point => { const d = sub(p, b.from), q = (d[0] * b.axis[0] + d[1] * b.axis[1]) * (b.grow - 1); return add(b.to, turnPoint([d[0] + b.axis[0] * q, d[1] + b.axis[1] * q], b.turn)); };

/** Puts every bone in its place for a stance. `extra` are turns set by hand. */
export function solve(rig: Rig, s: Stance, extra?: { turns: number[]; hips: Point }): Turned[] {
  const J = rig.joints, H = tall(rig), more = (i: number) => extra?.turns[i] ?? 0, out: Turned[] = [], unit = (a: Point, b: Point): Point => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const hips = add(J.hips, [(s.x + (extra?.hips[0] ?? 0)) * H, (s.y + (extra?.hips[1] ?? 0)) * H]), waist = mid(J.hips, J.neck, 0.42), up = unit(J.hips, J.neck);
  out[0] = { turn: s.lean * 0.45 + more(0), from: J.hips, to: hips, grow: s.long, axis: up }; out[1] = { turn: s.lean + s.bow + more(1) + more(0), from: waist, to: moved(out[0], waist), grow: s.long, axis: up };
  out[2] = { turn: out[1].turn + s.head + more(2), from: J.neck, to: moved(out[1], J.neck), grow: 1, axis: up };
  const place = (l: Limb, half: 0 | 1 | 2, b: Turned) => { out[boneOf(l, half)] = b; };
  for (const l of ['leftArm', 'rightArm'] as const) { const [a, b] = LIMB_JOINTS[l].map((j) => J[j]), c = J[LIMB_JOINTS[l][2]], g = s.reach[l === 'leftArm' ? 0 : 1], t1 = out[1].turn * 0.8 + s[l][0] + more(boneOf(l, 0)), one: Turned = { turn: t1, from: a, to: moved(out[1], a), grow: g, axis: unit(a, b) }; place(l, 0, one); place(l, 1, { turn: out[1].turn * 0.8 + s[l][1] + more(boneOf(l, 0)) + more(boneOf(l, 1)), from: b, to: moved(one, b), grow: g, axis: unit(b, c) }); }
  // With free legs the lower foot stands on the ground, less what the person was off it.
  let ground = 0; if (s.free > 0) { const low = (l: 'leftLeg' | 'rightLeg', n: number) => { const [a, b, c] = LIMB_JOINTS[l].map((j) => J[j]), g = s.reach[n], h = moved(out[0], a), k = along(h, angle(a, b) + s[l][0], dist(a, b) * g); return along(k, angle(b, c) + s[l][1], dist(b, c) * g)[1] - c[1]; }; ground = Math.max(low('leftLeg', 2), low('rightLeg', 3)) - s.y * H; for (const b of out) if (b) b.to = [b.to[0], b.to[1] - ground * s.free]; }
  (['leftLeg', 'rightLeg'] as const).forEach((l, n) => {
    const [a, b, c] = LIMB_JOINTS[l].map((j) => J[j]), h = moved(out[0], a), f = s[l === 'leftLeg' ? 'leftFoot' : 'rightFoot'], l1 = dist(a, b), l2 = dist(b, c), own1 = angle(a, b), own2 = angle(b, c); let t1 = s[l][0], t2 = s[l][1], g = s.reach[n + 2];
    if (s.free < 1) {
      // The foot stays where it is put, and the knee bends to the side it is drawn bent to, or forward.
      const want = add(c, [f[0] * H, f[1] * H]), way = rig.facing === 'left' ? -1 : 1, bent = near(own2 - own1), side = Math.abs(bent) > 0.06 || rig.facing === 'front' ? (Math.abs(bent) > 0.02 ? -Math.sign(bent) : Math.sign(a[0] - J.hips[0]) || 1) : way; let d = Math.max(1, dist(h, want)); const most = l1 + l2, stretch = d > most ? Math.min(1.1, d / most) : 1; d = Math.min(d, most * stretch); const q1 = l1 * stretch, q2 = l2 * stretch, x = clamp((q1 * q1 + d * d - q2 * q2) / (2 * q1 * d), -1, 1), to = angle(h, want), a1 = to + Math.acos(x) * side, knee = along(h, a1, q1), foot = along(h, to, d);
      let i1 = near(a1 - own1), i2 = near(angle(knee, foot) - own2); if (rig.facing === 'front' || most < H * 0.3) { i1 = i2 = near(to - angle(a, c)); g = 1; const k = clamp(dist(h, want) / (dist(a, c) || 1), 0.4, 1.1); t1 = i1 + s[l][0]; t2 = i2 + s[l][1]; set(l, h, a, b, c, t1, t2, k, f[2]); return; } t1 = lerp(i1 + s[l][0], t1, s.free); t2 = lerp(i2 + s[l][1], t2, s.free); g = lerp(stretch, g, s.free);
    }
    set(l, h, a, b, c, t1, t2, g, f[2]);
  });
  function set(l: Limb, h: Point, a: Point, b: Point, c: Point, t1: number, t2: number, g: number, roll: number) {
    const e1 = more(boneOf(l, 0)), e2 = more(boneOf(l, 1)), thigh: Turned = { turn: t1 + e1, from: a, to: h, grow: g, axis: unit(a, b) }, shin: Turned = { turn: t2 + e1 + e2, from: b, to: moved(thigh, b), grow: g, axis: unit(b, c) }; place(l, 0, thigh); place(l, 1, shin);
    place(l, 2, { turn: roll + shin.turn * 0.25 + more(boneOf(l, 2)), from: c, to: moved(shin, c), grow: 1, axis: unit(b, c) });
  }
  return out;
}

/** Tails, ears and scarf ends follow late: they swing against the way their base moves, and a little by themselves. */
export function follow(rig: Rig, now: Turned[], before: Turned[], t: number, life: number): Turned[] {
  const H = tall(rig), J = rig.joints; rig.tails.forEach((q, i) => {
    const up = ((q.base[0] - J.neck[0]) * (J.head[0] - J.neck[0]) + (q.base[1] - J.neck[1]) * (J.head[1] - J.neck[1])) / (dist(J.neck, J.head) || 1), on = up > -dist(J.neck, J.head) * 0.12 ? 2 : dist(q.base, J.neck) < dist(q.base, J.hips) ? 1 : 0, to = moved(now[on], q.base), was = moved(before[on], q.base), way = angle(q.base, q.tip) + now[on].turn, drift: Point = [(was[0] - to[0]) / H, (was[1] - to[1]) / H];
    // What the air does to it as it is pulled along, taken across its length.
    const push = drift[0] * Math.cos(way) - drift[1] * Math.sin(way); now[BONES.length + i] = { turn: now[on].turn + q.loose * (clamp((before[on].turn - now[on].turn) * 1.1 + push * 3.2, -0.9, 0.9) + life * 0.06 * Math.sin(t * 2.3 + i * 1.7)), from: q.base, to, grow: 1, axis: [0, 1] };
  }); return now;
}
