import { clamp } from '../anim.ts';
import { alive, blinksNear, lookAt, signAt, voiced, type Speech } from '../face/act.ts';
import { headMarks, type HeadLook } from '../face/head.ts';
import { fit, joined, MOODS, PLAIN, type FaceKey, type Look, type Mood } from '../face/look.ts';
import { Eye3, type V3 as W3 } from '../face/skull.ts';
import type { Body, FaceKind } from './body.ts';
import { dark, type Light, type Pen, type Solid } from './paint.ts';
import { add, dot, mul, on, shown, sub, unit, type Eye, type V3 } from './vec.ts';

/** What the faces of a fight are in the words that every face knows. */
const KINDS: Record<FaceKind, Partial<Look>> = { calm: {}, angry: { ...MOODS.angry, pinch: 0.5, press: 0.3 }, shout: { ...MOODS.furious, open: 0.9 }, hurt: MOODS.hurt, smirk: { ...MOODS.sly, x: 0, smileBy: 0.5 }, shut: { lids: 0 }, wide: MOODS.shocked };
/** What somebody's face does at a frame: what the fight asks for, what was set by hand, what is said, and the small things of life. Frames are 24 a second. */
export function lookIn(kind: FaceKind, keys: readonly FaceKey[] | undefined, frame: number, seed: number, said: Speech | null): Look {
  const own = keys?.length ? lookAt(keys, frame, true) : PLAIN, l = joined(own, kind === 'calm' ? {} : KINDS[kind]); return voiced(alive(l, frame / 24, seed, 1, !!said?.mouth, blinksNear(keys, frame)), said);
}
export const moodOf = (m: Mood, more: Partial<Look> = {}): Look => fit({ ...(MOODS[m] as Partial<Look>), ...more });
export { signAt };

/** Hair that hangs below the head. */
const HANGS = new Set<string>(['long', 'wavy', 'ponytail', 'twintails', 'side', 'curly']);
/** The ways of a head turned on its neck: + is to its own left, down, and over to its left. */
function turned([x, y, z]: readonly [V3, V3, V3], l: Look): [V3, V3, V3] { const r = Math.PI / 180, spin = (a: V3, b: V3, k: number): [V3, V3] => { const c = Math.cos(k), s = Math.sin(k); return [add(mul(a, c), mul(b, -s)), add(mul(b, c), mul(a, s))]; }; const [x1, z1] = spin(x, z, l.turn * r), [z2, y1] = spin(z1, y, l.nod * r), [x2, y2] = [x1, y1], [y3, x3] = spin(y2, x2, -l.tilt * r); return [x3, y3, z2]; }

/** The drawn head of a figure in a scene, seen by the camera: hair behind it and the head itself, each waiting for its turn among all the rest. */
export function headSolids(b: Body, h: HeadLook, l: Look, who: string, e: Eye, light: Light, pen: Pen, sec: number, o: { swing?: [number, number]; sign?: ReturnType<typeof signAt> } = {}): Solid[] {
  const T = b.headTall * 1.06, c = on(b.head, b.headTurn[1], 0.01 * T), p = shown(e, c); if (p[2] < b.headTall * 0.7) return []; const z = unit(sub(e.at, c)), flat = (v: V3): V3 => sub(v, mul(z, dot(v, z))), x = unit(flat(e.turn[0])), y = unit(sub(flat(e.turn[1]), mul(x, dot(flat(e.turn[1]), x)))), see = (v: V3): W3 => [dot(v, x), dot(v, y), dot(v, z)], ways = turned(b.headTurn as [V3, V3, V3], l), tall = (T * e.far) / p[2], eye = new Eye3([see(ways[0]), see(ways[1]), see(ways[2])], clamp(T / p[2], 0, 0.4));
  const at = { x: p[0], y: p[1], tall, sec, eye, who, light: see(light.to), dark: (q: string, k = 1) => dark(q, light, k), pen: { color: pen.color, size: clamp(pen.size * Math.min(1.7, Math.max(0.35, (e.far / p[2] / 260) ** 0.45)), tall * 0.0065, tall * 0.0145) }, swing: o.swing, sign: o.sign }, mark = (layer: 'back' | 'front') => headMarks(h, l, { ...at, layer }), back = mark('back'), up = b.headTurn[1], out: Solid[] = [];
  if (back.length) out.push({ who, id: `${who}:hair`, axis: [sub(on(c, up, (HANGS.has(h.hairStyle) ? -0.95 : -0.35) * T), mul(z, 0.42 * T)), sub(on(c, up, 0.35 * T), mul(z, 0.42 * T))], rank: 0, color: h.hair, ready: back }); out.push({ who, id: `${who}:head`, axis: [add(on(c, up, -0.32 * T), mul(z, 0.06 * T)), add(on(c, up, 0.3 * T), mul(z, 0.06 * T))], rank: 5, color: h.skin, ready: mark('front') }); return out;
}
