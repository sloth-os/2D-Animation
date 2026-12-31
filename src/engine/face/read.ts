import { clamp, lerp } from '../anim.ts';
import { fit, LOOK_KEYS, PLAIN, type FaceKey, type Look } from './look.ts';

/** A real face as it was read: places on it in dots of the picture (and how near they are, small is near), and how far each muscle is pulled, 0 to 1. */
export interface Seen { at: [number, number, number][]; pull: Record<string, number> }
export interface ReadHow { /** The figure does what you see in a mirror. Without it, what is on the right of the picture stays on the right. */ mirror?: boolean; /** Stronger or weaker than it was played, 1 as it was. */ much?: number; /** Whether the head goes along. */ head?: boolean }

/** How a head is turned, in degrees: to the right of the picture, down, and leaning over to the right. */
export function headTurn(at: Seen['at']): [number, number, number] {
  const sub = (a: number, b: number) => [0, 1, 2].map((i) => at[a][i] - at[b][i]), unit = (v: number[]) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], X = unit(sub(263, 33)), y0 = sub(152, 10), Y = unit(y0.map((v, i) => v - X[i] * dot(y0, X))), Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]], f = Z.map((v) => -v), deg = 180 / Math.PI;
  return [Math.asin(clamp(f[0], -1, 1)) * deg, Math.atan2(f[1], -f[2]) * deg - 4, Math.atan2(X[1], X[0]) * deg];
}
/** What the muscles of a real face are in the words of ours. `rest` is how that person looks when they do nothing. */
export function lookFrom(s: Seen, how: ReadHow = {}, rest?: Record<string, number>): Look {
  // Left is the person's own left, which is on the right of the picture.
  const p = (n: string) => { const v = s.pull[n] ?? 0, r = Math.min(0.6, rest?.[n] ?? 0); return clamp((v - r) / (1 - r), 0, 1); }, L = (n: string) => p(`${n}Left`), R = (n: string) => p(`${n}Right`), both = (n: string) => (L(n) + R(n)) / 2, by = (n: string) => L(n) - R(n), soft = (v: number, a: number, b: number) => clamp((v - a) / (b - a), 0, 1);
  const shutL = soft(L('eyeBlink'), 0.12, 0.62), shutR = soft(R('eyeBlink'), 0.12, 0.62), smile = soft(both('mouthSmile'), 0.05, 0.95), sad = soft(both('mouthFrown') + p('mouthShrugLower') * 0.5, 0.06, 0.75), open = soft(p('jawOpen') * 1.05 - p('mouthClose') * 0.8, 0.03, 0.72), up = soft(p('browInnerUp'), 0.08, 0.75), outer = both('browOuterUp'), down = soft(both('browDown') * (1 - 0.55 * smile), 0.25, 0.95), glad = clamp((both('cheekSquint') + smile - 0.7) * 2.2, 0, 1), most = Math.max(shutL, shutR), least = Math.min(shutL, shutR), [turn, nod, tilt] = headTurn(s.at), m = how.much ?? 1, k = how.mirror ? -1 : 1, h = how.head === false ? 0 : 1;
  const l: Partial<Look> = { lids: 1 - least + soft(both('eyeWide'), 0.05, 0.6) * 0.5, lidsBy: clamp(shutL - shutR, -1, 1) * (most > 0.4 ? 1 : 0), joy: least > 0.55 ? glad : 0, squint: clamp(both('eyeSquint') * 0.9 + both('cheekSquint') * 0.6 - 0.12, 0, 1), x: clamp((L('eyeLookOut') - L('eyeLookIn') + R('eyeLookIn') - R('eyeLookOut')) * 0.95, -1, 1), y: clamp((both('eyeLookDown') * (1 - least) - both('eyeLookUp')) * 1.3, -1, 1),
    brows: clamp(outer * 1.1 + up * 0.55 - down * 0.7, -1, 1), browsBy: clamp((by('browOuterUp') - by('browDown') * 0.6) * 1.1, -1, 1), frown: clamp(down * 1.1 - Math.max(0, up - outer * 0.8) * 1.15, -1, 1), pinch: clamp(down * 0.7 + Math.max(0, up - outer) * 0.3, 0, 1), sneer: soft(both('noseSneer'), 0.05, 0.6), puff: soft(p('cheekPuff'), 0.1, 0.7), smile: clamp(smile - sad, -1, 1), smileBy: clamp(by('mouthSmile') - by('mouthFrown'), -1, 1), open, jaw: 0, slide: clamp((p('jawLeft') + p('mouthLeft') - p('jawRight') - p('mouthRight')) * 0.9, -1, 1),
    wide: clamp(both('mouthStretch') * 0.9 + both('mouthDimple') * 0.3 - soft(p('mouthPucker'), 0.25, 0.95), -1, 1), round: clamp(soft(p('mouthFunnel'), 0.05, 0.6) + soft(p('mouthPucker'), 0.35, 1) * 0.5, 0, 1), upper: soft(both('mouthUpperUp'), 0.1, 0.9), lower: clamp(soft(both('mouthLowerDown'), 0.05, 0.6) - p('mouthShrugLower') * 0.7, -1, 1), press: open < 0.12 ? soft(both('mouthPress') + (p('mouthRollLower') + p('mouthRollUpper')) * 0.4, 0.12, 0.7) : 0, bite: open < 0.3 ? soft(p('mouthRollLower') - p('mouthRollUpper'), 0.25, 0.8) : 0, teeth: open < 0.25 ? clamp(smile * 0.4 + both('mouthStretch') - 0.3, 0, 1) * soft(both('mouthUpperUp') + both('mouthLowerDown'), 0.15, 0.6) : 0 };
  const out: Partial<Look> = {}; for (const q of LOOK_KEYS) { const v = l[q]; if (v !== undefined) out[q] = PLAIN[q] + (v - PLAIN[q]) * (q === 'x' || q === 'y' ? 1 : m); } if (h) { out.turn = turn; out.nod = nod; out.tilt = tilt; } if (k < 0) for (const q of ['turn', 'tilt', 'x', 'browsBy', 'lidsBy', 'smileBy', 'slide'] as const) out[q] = -(out[q] ?? 0); return fit(out);
}

/** Takes the trembling out of what was read and lets quick moves through, such as a blink. */
export class Steady { private was: number[] | null = null; private speed: number[] = []; next(l: Look, dt: number): Look { const v = LOOK_KEYS.map((k) => l[k]); if (!this.was) { this.was = v; this.speed = v.map(() => 0); return l; } const out = v.map((x, i) => { const big = LOOK_KEYS[i] === 'turn' || LOOK_KEYS[i] === 'nod' || LOOK_KEYS[i] === 'tilt' ? 40 : 1, d = (x - this.was![i]) / dt / big; this.speed[i] = lerp(this.speed[i], d, 0.5); const cut = 1.6 + 5.5 * Math.abs(this.speed[i]), a = 1 / (1 + 1 / (2 * Math.PI * cut * dt)); return this.was![i] + (x - this.was![i]) * a; }); this.was = out; return Object.fromEntries(LOOK_KEYS.map((k, i) => [k, out[i]])) as unknown as Look; } }

const SIZE: Partial<Record<keyof Look, number>> = { turn: 45, nod: 35, tilt: 35, lids: 0.75, open: 0.7, x: 1.2, y: 1.2 };
const apart = (a: Look, b: Look) => { let s = 0; for (const k of LOOK_KEYS) { const d = (a[k] - b[k]) / (SIZE[k] ?? 1); s = Math.max(s, Math.abs(d)); } return s; };
/**
 * Turns a look for every frame into as few keys as tell the same story. `detail` is 1 for everything that was played, and towards 0 only
 * the poses are left, as an animator would have drawn them, with a blend from each to the next.
 */
export function keysFrom(looks: readonly (Look | null)[], detail = 0.75, at = 0): FaceKey[] {
  const all: Look[] = []; let last: Look | null = looks.find((l) => l) ?? null; if (!last) return []; for (const l of looks) { last = l ?? last; all.push(last); } const most = lerp(0.42, 0.045, clamp(detail, 0, 1)), keep = new Set<number>([0, all.length - 1]), split = (a: number, b: number) => { if (b - a < 2) return; let far = 0, best = -1; for (let i = a + 1; i < b; i++) { const t = (i - a) / (b - a), m = Object.fromEntries(LOOK_KEYS.map((k) => [k, lerp(all[a][k], all[b][k], t)])) as unknown as Look, d = apart(all[i], m); if (d > far) { far = d; best = i; } } if (far > most) { keep.add(best); split(a, best); split(best, b); } }; split(0, all.length - 1);
  const marks = [...keep].sort((a, b) => a - b), held = detail < 0.4; return marks.map((f, i): FaceKey => { const before = i ? marks[i - 1] : f, gap = f - before, over = held ? Math.min(gap, 7) : gap; return { frame: at + f - over, over, ease: held ? 'inOut' : 'linear', flow: held ? 0.5 : 0, look: fit(all[f]) }; });
}
