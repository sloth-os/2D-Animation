import { clamp, ease, lerp } from '../anim.ts';
import type { Ease } from '../types.ts';
import { smooth, type Face, type Point, type Rig } from './bones.ts';
import type { Act } from './move.ts';
import type { Part } from './parts.ts';

/** What a face does. Everything is 0 as drawn, but `lids`, which are 1. */
export interface Look {
  /** Degrees that the head turns towards the right of the picture, and nods down. */ turn: number; nod: number;
  /** Where the eyes look, -1 to 1: to the right of the picture, and down. */ x: number; y: number;
  /** 0 shuts the eyes, 1 is as drawn, 1.5 is wide with surprise. */ lids: number;
  /** Brows up, or down below 0. */ brows: number; /** The inner ends of the brows down, as in anger, or up below 0, as in sorrow. */ frown: number;
  /** Corners of the mouth up, or down below 0. */ smile: number; /** 0 to 1. */ open: number; /** Eyes that shut upwards, as in joy, 0 to 1. */ joy: number;
}
export const PLAIN: Look = { turn: 0, nod: 0, x: 0, y: 0, lids: 1, brows: 0, frown: 0, smile: 0, open: 0, joy: 0 };
export const LOOK_KEYS = Object.keys(PLAIN) as (keyof Look)[];
export const LOOK_LIMITS: Record<keyof Look, [number, number]> = { turn: [-40, 40], nod: [-30, 30], x: [-1, 1], y: [-1, 1], lids: [0, 1.5], brows: [-1, 1], frown: [-1, 1], smile: [-1, 1], open: [0, 1], joy: [0, 1] };
/** From a frame on, the face goes over to a look and keeps it. */
export interface FaceKey { frame: number; /** Frames that it takes. */ over: number; ease: Ease; look: Look }

/** Ready-made faces. */
export const MOODS = {
  plain: {}, happy: { smile: 0.8, brows: 0.25, lids: 0.95 }, joyful: { smile: 1, joy: 1, lids: 0, brows: 0.45, open: 0.45 }, sad: { smile: -0.7, frown: -0.9, brows: 0.1, lids: 0.72, y: 0.35, nod: 6 }, angry: { smile: -0.55, frown: 1, brows: -0.45, lids: 0.8 },
  surprised: { lids: 1.45, brows: 1, open: 0.55 }, scared: { lids: 1.4, brows: 0.75, frown: -0.8, smile: -0.5, open: 0.2 }, worried: { frown: -0.8, brows: 0.3, smile: -0.35 }, sleepy: { lids: 0.35, brows: 0.15, nod: 7 }, asleep: { lids: 0, nod: 12 }, sly: { lids: 0.55, smile: 0.6, frown: 0.45, x: 0.5 }, thoughtful: { x: 0.6, y: -0.7, brows: 0.3, frown: 0.2 }, proud: { smile: 0.55, lids: 0.6, nod: -9, brows: 0.35 },
} as const satisfies Record<string, Partial<Look>>;
export type Mood = keyof typeof MOODS;

/** What the face does by itself in an act, so that a nod is a nod and not a tilt. */
export function lookOf(act: Act | string, t: number): Partial<Look> {
  const S = Math.sin, soft = smooth(0, 0.35, t); switch (act) {
    case 'nod': { const n = Math.max(0, S(t * 6)) ** 1.5; return { nod: 17 * n, smile: 0.2 * soft }; }
    case 'no': return { turn: S(t * 7) * 19, x: S(t * 7) * -0.25, frown: 0.25 * soft };
    case 'look': { const k = (t / 4) % 1, to = k < 0.1 ? smooth(0, 0.1, k) : k < 0.45 ? 1 : k < 0.6 ? 1 - 2 * smooth(0.45, 0.6, k) : k < 0.9 ? -1 : -1 + smooth(0.9, 1, k), eyes = k < 0.06 ? smooth(0, 0.06, k) : k < 0.42 ? 1 : k < 0.52 ? 1 - 2 * smooth(0.42, 0.52, k) : k < 0.87 ? -1 : -1 + smooth(0.87, 0.95, k); return { turn: to * 26, x: eyes * 0.6, brows: 0.25 * soft }; }
    case 'talk': return { turn: S(t * 1.3) * 7 + S(t * 2.9) * 2, nod: S(t * 3.7) * 3.5, brows: Math.max(0, S(t * 1.9)) * 0.4 };
    case 'laugh': return { nod: -8 + S(t * 17) * 1.5, joy: soft, lids: 1 - soft, smile: 0.9 * soft, open: soft * (0.55 + 0.25 * S(t * 17)), brows: 0.4 * soft };
    case 'cheer': return { smile: 0.9 * soft, open: 0.55 * soft, brows: 0.6 * soft, nod: -6 * soft }; case 'clap': case 'dance': return { smile: 0.7 * soft, brows: 0.2 * soft, turn: act === 'dance' ? S(t * 5.2 - 0.4) * 9 : S(t * 2) * 5 }; case 'wave': return { smile: 0.7 * soft, brows: 0.35 * soft, turn: S(t * 1.4) * 5 };
    case 'sad': return { smile: -0.6 * soft, frown: -0.9 * soft, lids: 1 - 0.3 * soft, nod: 12 * soft, y: 0.4 * soft }; case 'think': return { x: 0.55 * soft, y: -0.65 * soft, frown: 0.25 * soft, brows: 0.2 * soft, turn: 8 * soft, nod: -5 * soft }; case 'shrug': { const k = S(clamp((t % 2.2) / 1.3, 0, 1) * Math.PI) ** 0.7; return { brows: 0.8 * k, smile: -0.35 * k, frown: -0.3 * k }; }
    case 'shiver': return { frown: -0.6 * soft, smile: -0.5 * soft, lids: 1 - 0.25 * soft }; case 'punch': case 'kick': return { frown: 0.9 * soft, brows: -0.3 * soft, smile: -0.3 * soft }; case 'bow': return { nod: 14 * S(clamp((t % 3) / 2.2, 0, 1) * Math.PI) ** 0.6 }; default: return {};
  }
}
const fit = (l: Look): Look => Object.fromEntries(LOOK_KEYS.map((k) => [k, clamp(l[k], ...LOOK_LIMITS[k])])) as unknown as Look;
/** Two looks at once: what is set by hand comes on top of what an act does. */
export const joined = (a: Look, b: Partial<Look>): Look => fit(Object.fromEntries(LOOK_KEYS.map((k) => [k, k === 'lids' ? a.lids * (b.lids ?? 1) : k === 'open' || k === 'joy' ? Math.max(a[k], b[k] ?? 0) : a[k] + (b[k] ?? 0)])) as unknown as Look);
export const mixLook = (a: Look, b: Look, k: number): Look => Object.fromEntries(LOOK_KEYS.map((q) => [q, lerp(a[q], b[q], k)])) as unknown as Look;
/** What was set by hand for a moment. The eyes arrive before the head does, and a large turn takes a blink with it. */
export function lookAt(keys: FaceKey[], frame: number, blinks: boolean): Look {
  let now = PLAIN; for (let i = 0; i < keys.length && keys[i].frame <= frame; i++) {
    const k = keys[i], end = Math.min(frame, keys[i + 1]?.frame ?? Infinity), t = k.over > 0 ? clamp((end - k.frame) / k.over, 0, 1) : 1, e = ease(k.ease, t), early = ease('out', clamp(t * 1.9, 0, 1)), was = now; now = mixLook(was, k.look, e); now.x = lerp(was.x, k.look.x, early); now.y = lerp(was.y, k.look.y, early); if (blinks && Math.abs(k.look.turn - was.turn) > 12 && t < 1 && was.lids > 0.4 && k.look.lids > 0.4) now.lids *= 1 - Math.sin(clamp((t - 0.12) / 0.6, 0, 1) * Math.PI) ** 0.8;
  } return now;
}

/** Sets a look that has arrived at a frame. What is not given stays as it was. */
export function setLook(keys: FaceKey[], own: number, fps: number, change: Partial<Look>) {
  const had = keys.find((k) => k.frame + k.over === own); if (had) { had.look = fit({ ...had.look, ...change }); return; }
  const before = keys.filter((k) => k.frame < own).at(-1), start = Math.max(0, before ? before.frame + Math.min(before.over, own - before.frame - 1) : 0), over = Math.max(0, Math.min(Math.round(fps * 0.3), own - start)), key: FaceKey = { frame: own - over, over, ease: 'inOut', look: fit({ ...(before?.look ?? PLAIN), ...change }) }, i = keys.findIndex((k) => k.frame > key.frame); if (i < 0) keys.push(key); else keys.splice(i, 0, key);
}

/** How far a drawn face is turned already, sideways and down, as angles. */
export const drawnTurn = (f: Face): Point => [Math.asin(clamp((f.nose[0] - f.at[0]) / (f.size[0] * 1.15), -0.95, 0.95)), Math.asin(clamp((f.nose[1] - f.at[1]) / (f.size[1] * 1.3) - 0.12, -0.9, 0.9))];
/**
 * Where a place of the head goes when the head turns and nods. The head is taken for a round body with a snout: its middle is nearest to
 * us and goes furthest, its rim stays, the far cheek narrows, and ears, which sit behind, go the other way.
 */
export function turnPlace(f: Face, x: number, y: number, turn: number, nod: number, own = drawnTurn(f)): Point {
  const [rx, ry] = f.size, u = (x - f.at[0]) / rx, v = (y - f.at[1]) / ry, q = u * u + v * v, e = Math.sqrt(q), rad = Math.PI / 180, t = turn * rad, n = nod * rad, z = q < 1 ? 1 - q : -0.34 * smooth(1, 1.9, e) * smooth(0.1, 0.5, -v),
    // Beyond a point the far cheek would fold over itself, so large turns go slower.
    s = 0.5 * Math.tanh(Math.sin(t) * 2), sn = 0.5 * Math.tanh(Math.sin(n) * 2), out = 0.92 * z, near = ((x - f.nose[0]) / (rx * 0.36)) ** 2 + ((y - f.nose[1]) / (ry * 0.36)) ** 2, snout = 0.3 * Math.exp(-near);
  return [rx * (out * s + snout * (Math.sin(own[0] + t) - Math.sin(own[0]))), ry * (out * sn * 0.85 + snout * (Math.sin(own[1] + n) - Math.sin(own[1]))) - v * ry * 0.09 * s * clamp(u, -1, 1) * Math.max(0, z)];
}
/** How far each knot of a part goes with the head, or null when it stays. */
export function turnPart(part: Part, rig: Rig, l: Pick<Look, 'turn' | 'nod'>, on: (tail: number) => boolean): Float32Array | null {
  const f = rig.face; if (!f || (Math.abs(l.turn) < 0.05 && Math.abs(l.nod) < 0.05)) return null; const tail = /^tail(\d+)$/.exec(part.name); if (part.name !== 'body' && !(tail && on(Number(tail[1])))) return null;
  const n = part.at.length / 2, out = new Float32Array(n * 2), own = drawnTurn(f); for (let i = 0; i < n; i++) { let w = 0; for (let q = i * 4; q < i * 4 + 4; q++) if (part.pull[q] && (part.bone[q] === 2 || (tail && part.bone[q] > 12))) w += part.pull[q]; if (w < 0.01) continue; const [x, y] = turnPlace(f, part.at[i * 2], part.at[i * 2 + 1], l.turn, l.nod, own); out[i * 2] = x * w; out[i * 2 + 1] = y * w; } return out;
}
