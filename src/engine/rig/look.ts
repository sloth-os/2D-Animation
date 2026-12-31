import { clamp } from '../anim.ts';
import { fit as fitAll, LOOK_LIMITS as ALL, PLAIN, type FaceKey, type Look } from '../face/look.ts';
export { lookAt } from '../face/act.ts';
export { joined, LOOK_KEYS, mixLook, MOODS, PLAIN, type FaceKey, type Look, type Mood } from '../face/look.ts';
import { smooth, type Face, type Point, type Rig } from './bones.ts';
import type { Act } from './move.ts';
import type { Part } from './parts.ts';

/** A face that comes from one picture can turn only so far. */
export const LOOK_LIMITS: typeof ALL = { ...ALL, turn: [-40, 40], nod: [-30, 30] };
const fit = (l: Look): Look => { const q = fitAll(l); return { ...q, turn: clamp(q.turn, ...LOOK_LIMITS.turn), nod: clamp(q.nod, ...LOOK_LIMITS.nod) }; };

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
/** Sets a look that has arrived at a frame. What is not given stays as it was. */
export function setLook(keys: FaceKey[], own: number, fps: number, change: Partial<Look>) {
  const had = keys.find((k) => k.frame + k.over === own); if (had) { had.look = fit({ ...had.look, ...change }); return; }
  const before = keys.filter((k) => k.frame < own).at(-1), start = Math.max(0, before ? before.frame + Math.min(before.over, own - before.frame - 1) : 0), over = Math.max(0, Math.min(Math.round(fps * 0.3), own - start)), key: FaceKey = { frame: own - over, over, ease: 'inOut', flow: 0.5, look: fit({ ...(before?.look ?? PLAIN), ...change }) }, i = keys.findIndex((k) => k.frame > key.frame); if (i < 0) keys.push(key); else keys.splice(i, 0, key);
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
  const f = rig.face; l = { turn: clamp(l.turn, -42, 42), nod: clamp(l.nod, -32, 32) }; if (!f || (Math.abs(l.turn) < 0.05 && Math.abs(l.nod) < 0.05)) return null; const tail = /^tail(\d+)$/.exec(part.name); if (part.name !== 'body' && !(tail && on(Number(tail[1])))) return null;
  const n = part.at.length / 2, out = new Float32Array(n * 2), own = drawnTurn(f); for (let i = 0; i < n; i++) { let w = 0; for (let q = i * 4; q < i * 4 + 4; q++) if (part.pull[q] && (part.bone[q] === 2 || (tail && part.bone[q] > 12))) w += part.pull[q]; if (w < 0.01) continue; const [x, y] = turnPlace(f, part.at[i * 2], part.at[i * 2 + 1], l.turn, l.nod, own); out[i * 2] = x * w; out[i * 2 + 1] = y * w; } return out;
}
