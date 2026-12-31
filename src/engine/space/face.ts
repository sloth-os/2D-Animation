import { clamp } from '../anim.ts';
import { alive, blinksNear, lookAt, signAt, voiced, type Speech } from '../face/act.ts';
import { headMarks, type HeadLook } from '../face/head.ts';
import { fit, joined, MOODS, PLAIN, type FaceKey, type Look, type Mood } from '../face/look.ts';
import { Eye3, type V3 as W3 } from '../face/skull.ts';
import { SPAN, type Body, type FaceKind, type Grip } from './body.ts';
import { bow, handGoes, type HandsNow } from '../face/hands.ts';
import { dark, type Light, type Pen, type Solid } from './paint.ts';
import { add, bend, cross, dot, len, mul, on, shown, sub, unit, type Eye, type V3 } from './vec.ts';

/** What the faces of a fight are in the words that every face knows. */
const KINDS: Record<FaceKind, Partial<Look>> = { calm: {}, angry: { ...MOODS.angry, pinch: 0.5, press: 0.3 }, shout: { ...MOODS.furious, open: 0.9 }, hurt: MOODS.hurt, smirk: { ...MOODS.sly, x: 0, smileBy: 0.5 }, shut: { lids: 0 }, wide: MOODS.shocked };
/** What somebody's face does at a frame: what the fight asks for, what was set by hand, what is said, and the small things of life. Frames are 24 a second. */
export function lookIn(kind: FaceKind, keys: readonly FaceKey[] | undefined, frame: number, seed: number, said: Speech | null): Look {
  const own = keys?.length ? lookAt(keys, frame, true) : PLAIN, l = joined(own, kind === 'calm' ? {} : KINDS[kind]); return voiced(alive(l, frame / 24, seed, 1, !!said?.mouth, blinksNear(keys, frame)), said);
}
export const moodOf = (m: Mood, more: Partial<Look> = {}): Look => fit({ ...(MOODS[m] as Partial<Look>), ...more });
export { signAt };

/** The arms of somebody whose hands go to their face. A hand that holds a weapon stays with it. */
export function withHands(b: Body, now: HandsNow | null, l: Look, armed: [boolean, boolean], long = SPAN): { body: Body; grips: [Grip | null, Grip | null] } {
  if (!now) return { body: b, grips: [null, null] }; const H = b.size, T = b.headTall * 1.06, head = turned(b.headTurn as [V3, V3, V3], l), c = on(b.head, b.headTurn[1], 0.01 * T), grips: [Grip | null, Grip | null] = [null, null], lead = armed[1] ? 0 : 1;
  const arms = b.arms.map((a, i) => {
    if (armed[i]) return a; const side = i ? -1 : 1; let wrist = a.wrist, hand = a.hand, pole = a.pole; const goes = handGoes(now, i === lead); if (!goes.length) return a;
    for (const { spot: q, much } of goes) {
      const ways = q.of === 'head' ? head : q.of === 'chest' ? b.chestTurn : b.hipsTurn, unitLong = q.of === 'head' ? T : H, from = q.of === 'head' ? c : q.of === 'chest' ? b.neck : b.hips, put = (v: V3): V3 => add(add(mul(ways[0], v[0] * side), mul(ways[1], v[1])), mul(ways[2], v[2])), y = unit(put(q.way)), p0 = put(q.palm), z = unit(sub(p0, mul(y, dot(p0, y)))), there = sub(add(from, mul(put(q.at), unitLong)), mul(y, 0.055 * H * 1.16));
      // Skin on skin: the palm lies on the face and does not go into it.
      wrist = bow(wrist, there, much, b.chestTurn[2], q.of === 'head' ? 0.07 * H : 0.04 * H); const m = (k: 0 | 1 | 2, v: V3) => add(mul(hand[k], 1 - much), mul(v, much)), y1 = unit(m(1, y), y), z1 = m(2, z), z2 = unit(sub(z1, mul(y1, dot(z1, y1))), z); hand = [cross(y1, z2), y1, z2]; pole = add(mul(pole, 1 - much), mul(add(add(mul(b.chestTurn[0], q.out[0] * side), mul(b.chestTurn[1], q.out[1])), mul(b.chestTurn[2], q.out[2])), much)); if (much > 0.45) grips[i] = q.grip;
    }
    const upper = len(sub(a.elbow, a.shoulder)) || long.upper * H, fore = len(sub(a.wrist, a.elbow)) || long.fore * H, r = bend(a.shoulder, wrist, upper, fore, pole); return { ...a, pole, elbow: r.joint, wrist: r.end, hand };
  }) as Body['arms'];
  return { body: { ...b, arms }, grips };
}
/** Hair that hangs below the head. */
const HANGS = new Set<string>(['long', 'wavy', 'ponytail', 'twintails', 'side', 'curly']);
/** The ways of a head turned on its neck: + is to its own left, down, and over to its left. */
export function turned([x, y, z]: readonly [V3, V3, V3], l: Look): [V3, V3, V3] { const r = Math.PI / 180, spin = (a: V3, b: V3, k: number): [V3, V3] => { const c = Math.cos(k), s = Math.sin(k); return [add(mul(a, c), mul(b, -s)), add(mul(b, c), mul(a, s))]; }; const [x1, z1] = spin(x, z, l.turn * r), [z2, y1] = spin(z1, y, l.nod * r), [x2, y2] = [x1, y1], [y3, x3] = spin(y2, x2, -l.tilt * r); return [x3, y3, z2]; }

/** The drawn head of a figure in a scene, seen by the camera: hair behind it and the head itself, each waiting for its turn among all the rest. */
export function headSolids(b: Body, h: HeadLook, l: Look, who: string, e: Eye, light: Light, pen: Pen, sec: number, o: { swing?: [number, number]; sign?: ReturnType<typeof signAt> } = {}): Solid[] {
  const T = b.headTall * 1.06, c = on(b.head, b.headTurn[1], 0.01 * T), p = shown(e, c); if (p[2] < b.headTall * 0.7) return []; const z = unit(sub(e.at, c)), flat = (v: V3): V3 => sub(v, mul(z, dot(v, z))), x = unit(flat(e.turn[0])), y = unit(sub(flat(e.turn[1]), mul(x, dot(flat(e.turn[1]), x)))), see = (v: V3): W3 => [dot(v, x), dot(v, y), dot(v, z)], ways = turned(b.headTurn as [V3, V3, V3], l), tall = (T * e.far) / p[2], eye = new Eye3([see(ways[0]), see(ways[1]), see(ways[2])], clamp(T / p[2], 0, 0.4));
  const at = { x: p[0], y: p[1], tall, sec, eye, who, light: see(light.to), dark: (q: string, k = 1) => dark(q, light, k), pen: { color: pen.color, size: clamp(pen.size * Math.min(1.7, Math.max(0.35, (e.far / p[2] / 260) ** 0.45)), tall * 0.0065, tall * 0.0145) }, swing: o.swing, sign: o.sign }, mark = (layer: 'back' | 'front') => headMarks(h, l, { ...at, layer }), back = mark('back'), up = b.headTurn[1], out: Solid[] = [];
  if (back.length) out.push({ who, id: `${who}:hair`, axis: [sub(on(c, up, (HANGS.has(h.hairStyle) ? -0.95 : -0.35) * T), mul(z, 0.42 * T)), sub(on(c, up, 0.35 * T), mul(z, 0.42 * T))], rank: 0, color: h.hair, ready: back }); out.push({ who, id: `${who}:head`, axis: [add(on(c, up, -0.32 * T), mul(z, 0.06 * T)), add(on(c, up, 0.3 * T), mul(z, 0.06 * T))], rank: 5, color: h.skin, ready: mark('front') }); return out;
}
