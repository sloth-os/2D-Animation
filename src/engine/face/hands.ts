import { clamp, ease, lerp } from '../anim.ts';
import type { FaceKey, Mood } from './look.ts';
import type { V3 } from './skull.ts';

/** What hands do with a face. */
export const HANDS = ['none', 'mouth', 'cheeks', 'chin', 'tear', 'brow', 'eyes', 'heart', 'scratch', 'ear', 'shush', 'please', 'shrug', 'fists', 'hips'] as const;
export type Hands = (typeof HANDS)[number];
export const HAND_WORDS: Record<Hands, string> = { none: 'As they are', mouth: 'Over the mouth', cheeks: 'On both cheeks', chin: 'On the chin', tear: 'Wipes a tear', brow: 'On the forehead', eyes: 'Over the eyes', heart: 'On the heart', scratch: 'Scratches the head', ear: 'Behind the ear', shush: 'A finger on the lips', please: 'Folded, please', shrug: 'Shrugs', fists: 'Two fists', hips: 'On the hips' };

/** Where one hand is: `x` goes to its own side, `y` up, `z` to the front. On the head in heights of the head from its middle, on the chest and the hips in heights of the body. */
export interface HandSpot { of: 'head' | 'chest' | 'hips'; /** The middle of the hand. */ at: V3; /** Where the fingers point, and where the palm looks. */ way: V3; palm: V3; grip: 'open' | 'fist' | 'grab' | 'blade' | 'point'; /** Where the elbow goes. */ out: V3; /** How it moves while it is there. */ move?: (sec: number) => V3 }
const s = Math.sin, DOWN: V3 = [0.55, -1, 0.1];
/** The hand that does it, and the other one when it takes both. */
export const SPOTS: Record<Exclude<Hands, 'none'>, { one: HandSpot; both?: boolean }> = {
  mouth: { one: { of: 'head', at: [0.04, -0.33, 0.4], way: [-1, 0.22, 0.1], palm: [0, 0.1, -1], grip: 'open', out: DOWN } },
  cheeks: { both: true, one: { of: 'head', at: [0.35, -0.27, 0.2], way: [0.12, 1, -0.12], palm: [-1, 0.1, -0.35], grip: 'open', out: [0.8, -1, 0.2] } },
  chin: { one: { of: 'head', at: [0.06, -0.5, 0.36], way: [-0.35, 0.95, -0.1], palm: [-0.3, 0.2, -1], grip: 'grab', out: [0.35, -1, 0.1], move: (t) => [0, 0.012 * s(t * 2.1), 0] } },
  tear: { one: { of: 'head', at: [0.17, -0.08, 0.37], way: [-0.7, 0.7, 0.1], palm: [0.1, 0, -1], grip: 'fist', out: DOWN, move: (t) => [0.05 * s(t * 5.2), 0.02 * s(t * 5.2), 0] } },
  brow: { one: { of: 'head', at: [0.02, 0.15, 0.4], way: [-0.75, 0.75, -0.05], palm: [0, -0.1, -1], grip: 'open', out: [0.9, -0.8, 0.2] } },
  eyes: { both: true, one: { of: 'head', at: [0.14, 0.02, 0.38], way: [-0.35, 1, 0], palm: [-0.1, 0, -1], grip: 'open', out: [0.9, -0.9, 0.2] } },
  heart: { one: { of: 'chest', at: [-0.03, -0.085, 0.072], way: [-1, 0.32, 0.05], palm: [0, 0, -1], grip: 'open', out: [0.9, -0.7, 0.2] } },
  scratch: { one: { of: 'head', at: [0.3, 0.4, -0.02], way: [-0.8, 0.35, -0.25], palm: [-0.5, -1, 0], grip: 'grab', out: [1, 0.1, 0.1], move: (t) => [0.03 * s(t * 15), 0, 0.035 * s(t * 15 + 1)] } },
  ear: { one: { of: 'head', at: [0.43, 0.02, 0.06], way: [0.1, 1, 0.15], palm: [-0.35, 0, 1], grip: 'open', out: [1, -0.8, 0] } },
  shush: { one: { of: 'head', at: [0.02, -0.54, 0.42], way: [-0.06, 1, 0], palm: [-1, 0, -0.35], grip: 'point', out: DOWN } },
  please: { both: true, one: { of: 'chest', at: [0.013, -0.045, 0.2], way: [-0.06, 1, 0.12], palm: [-1, 0, 0], grip: 'open', out: [1, -0.6, 0], move: (t) => [0, 0.006 * s(t * 8), 0] } },
  shrug: { both: true, one: { of: 'chest', at: [0.25, -0.1, 0.13], way: [0.85, 0.15, 0.5], palm: [0, 1, 0.1], grip: 'open', out: [0.35, -1, -0.35] } },
  fists: { both: true, one: { of: 'chest', at: [0.13, -0.035, 0.15], way: [-0.15, 1, 0.25], palm: [-0.6, 0, -1], grip: 'fist', out: [0.7, -1, 0], move: (t) => [0, 0.009 * s(t * 17), 0] } },
  hips: { both: true, one: { of: 'hips', at: [0.105, 0.05, 0.035], way: [-0.55, -0.55, 0.65], palm: [-1, 0.1, -0.4], grip: 'open', out: [1, 0.1, -0.35] } },
};
/** What the hands do by themselves when somebody feels something strongly. Many feelings leave them where they are. */
export const MOOD_HANDS: Partial<Record<Mood, Hands>> = { shocked: 'mouth', terrified: 'cheeks', amazed: 'cheeks', moved: 'heart', loving: 'heart', relieved: 'heart', thoughtful: 'chin', doubtful: 'chin', grieving: 'eyes', crying: 'tear', guilty: 'scratch', embarrassed: 'scratch', annoyed: 'brow', confused: 'shrug', pleading: 'please', excited: 'fists', furious: 'fists', raging: 'fists', stubborn: 'hips' };

/** What the hands do at a frame: they come from one thing to the next, and `k` says how far. */
export interface HandsNow { from: Hands; to: Hands; k: number; /** Seconds since it began. */ sec: number }
export function handsAt(keys: readonly FaceKey[] | undefined, frame: number, fps = 24): HandsNow | null {
  if (!keys?.some((q) => q.hands && q.hands !== 'none')) return null;
  let to: Hands = 'none', from: Hands = 'none', since = -1e9, over = 1; for (const q of keys) { if (q.frame > frame) break; const h = q.hands ?? 'none'; if (h !== to) { from = to; to = h; since = q.frame; /* A moment that takes no time is there at once, as when a scene opens. */ over = q.over ? Math.max(q.over, fps * (h === 'none' ? 0.45 : 0.32)) : 0; } }
  const k = over ? clamp((frame - since) / over, 0, 1) : 1; return to === 'none' && (k >= 1 || from === 'none') ? null : { from, to, k: ease(to === 'none' ? 'inOut' : 'out', k), sec: Math.max(0, frame - since) / fps };
}
export interface HandGoes { spot: HandSpot; /** How much of the way from where it would be without this. */ much: number }
/** One hand: `lead` does what one hand does. Between two gestures it goes over by where it would have been. */
export function handGoes(now: HandsNow, lead: boolean): HandGoes[] {
  const one = (h: Hands, much: number): HandGoes[] => { if (h === 'none' || much <= 0.001) return []; const q = SPOTS[h]; if (!lead && !q.both) return []; const m = q.one.move?.(now.sec) ?? [0, 0, 0], k = clamp(now.sec * 2.5 - 0.6, 0, 1); return [{ spot: m[0] || m[1] || m[2] ? { ...q.one, at: [q.one.at[0] + m[0] * k, q.one.at[1] + m[1] * k, q.one.at[2] + m[2] * k] } : q.one, much }]; };
  return [...one(now.from, 1 - now.k), ...one(now.to, now.k)];
}
/** A place on the way, a little further out than straight, so that no hand goes through a face. */
export const bow = (free: V3, there: V3, k: number, front: V3, size: number): V3 => { const b = s(Math.PI * k) * size; return [0, 1, 2].map((i) => lerp(free[i], there[i], k) + front[i] * b) as V3; };
