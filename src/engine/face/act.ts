import { clamp, ease, lerp } from '../anim.ts';
import type { MouthCue } from '../types.ts';
import { fit, mixLook, PLAIN, type FaceKey, type Look, type Sign } from './look.ts';
import { mouthOf, spoken, type Manner, type Mouth } from './speech.ts';

const rnd = (n: number) => { const v = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return v - Math.floor(v); }, soft = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** When each part of the face goes in a change that runs over it: the eyes first, then the brows, then the mouth, and the head carries it out. */
const WHEN: Record<string, [number, number]> = { eyes: [0, 0.4], lids: [0.02, 0.55], brows: [0.06, 0.62], nose: [0.18, 0.8], mouth: [0.24, 0.92], head: [0.08, 1], skin: [0.3, 1] };
const PART: Record<keyof Look, string> = { turn: 'head', nod: 'head', tilt: 'head', x: 'eyes', y: 'eyes', focus: 'eyes', pupils: 'lids', lids: 'lids', lidsBy: 'lids', squint: 'nose', joy: 'lids', brows: 'brows', browsBy: 'brows', frown: 'brows', pinch: 'brows', sneer: 'nose', puff: 'mouth', smile: 'mouth', smileBy: 'mouth', open: 'mouth', jaw: 'mouth', slide: 'mouth', wide: 'mouth', round: 'mouth', upper: 'mouth', lower: 'mouth', press: 'mouth', bite: 'mouth', teeth: 'mouth', tongue: 'mouth', tremble: 'mouth', tears: 'skin', blush: 'skin', sweat: 'skin', shine: 'lids' };
const LOOKS = Object.keys(PART) as (keyof Look)[];

/** Does a change take a blink along? A large turn of the head or a long way for the eyes does, but not twice within a second, or it looks like fluttering. */
function shuts(keys: readonly FaceKey[], i: number): boolean {
  const large = (j: number) => { const k = keys[j], was = j ? keys[j - 1].look : PLAIN, to = k.look; return !k.take && k.over > 0 && (was.lids ?? 1) > 0.4 && (to.lids ?? 1) > 0.4 && (Math.abs(to.turn - was.turn) > 12 || (k.flow !== undefined && Math.hypot(to.x - was.x, to.y - was.y) > 0.85)); }; if (!large(i)) return false; for (let j = i - 1; j >= 0 && keys[i].frame - keys[j].frame < 24; j--) if (large(j)) return false; return true;
}
/** Whether a change blinks close to a frame, so that the eyes need no blink of their own there. */
export function blinksNear(keys: readonly FaceKey[] | undefined, frame: number, fps = 24): boolean { if (!keys) return false; for (let i = 0; i < keys.length; i++) { const d = frame - keys[i].frame; if (d > fps * 0.9) continue; if (d < -fps * 0.7) break; if (shuts(keys, i)) return true; } return false; }

/** What was set by hand for a moment. The eyes arrive before the head does, and a large turn takes a blink with it. */
export function lookAt(keys: readonly FaceKey[], frame: number, blinks: boolean, fps = 24): Look {
  let now: Look = PLAIN; for (let i = 0; i < keys.length && keys[i].frame <= frame; i++) {
    const k = keys[i], next = keys[i + 1]?.frame ?? Infinity, end = Math.min(frame, next), t = k.over > 0 ? clamp((end - k.frame) / k.over, 0, 1) : 1, was = now, to = k.look.tilt === undefined ? { ...PLAIN, ...k.look } : k.look;
    if (k.flow === undefined) { const early = ease('out', clamp(t * 1.9, 0, 1)); now = mixLook(was, to, ease(k.ease, t)); now.x = lerp(was.x, to.x, early); now.y = lerp(was.y, to.y, early); }
    else if (t >= 1 && !k.take) now = to; else { now = { ...to }; for (const q of LOOKS) { const [a, b] = WHEN[PART[q]], f = k.flow, u = clamp((t - a * f) / Math.max(0.05, lerp(1, b, f) - a * f), 0, 1); now[q] = lerp(was[q], to[q], PART[q] === 'eyes' && f > 0 ? ease('out', u) : ease(k.ease, u)); } }
    // Before a start the face draws together, and goes a little too far when it lets go.
    if (k.take && next > frame) { const since = (frame - k.frame) / fps, long = Math.max(k.over / fps, 0.12), g = k.take * Math.sin(clamp(since / (long * 0.55), 0, 1) * Math.PI) ** 1.2, after = (frame - k.frame - k.over) / fps, over = after >= -0.02 ? k.take * 0.3 * Math.exp(-Math.max(0, after) * 9) * Math.cos(Math.max(0, after) * 17) : 0; now = { ...now }; if (over) for (const q of LOOKS) if (PART[q] !== 'eyes' && PART[q] !== 'skin') now[q] += (to[q] - was[q]) * over; now.lids *= 1 - Math.min(1, g * 1.15); now.brows -= g * 0.75; now.squint = Math.max(now.squint, g * 0.8); now.open *= 1 - g; now.press = Math.max(now.press, g * 0.5); now.nod += g * 7; now = fit(now); }
    if (blinks && t < 1 && shuts(keys, i)) now = { ...now, lids: now.lids * (1 - Math.sin(clamp((t - (k.flow === undefined ? 0.12 : 0.05)) / 0.6, 0, 1) * Math.PI) ** 0.8) };
  } return now;
}
/** The sign that hangs over the head at a frame, and for how many frames it has. */
export function signAt(keys: readonly FaceKey[], frame: number): { sign: Sign; since: number } | null { let k: FaceKey | null = null; for (const q of keys) if (q.frame <= frame) k = q; return k?.sign && k.sign !== 'none' ? { sign: k.sign, since: frame - k.frame } : null; }

/** How far a blink has the eyes shut, 0 to 1. They fall quickly and open slowly, now and then twice, and never like a clock. */
export function blinkAt(sec: number, seed: number, rate = 1): number {
  if (rate <= 0) return 0; const slot = 3.4 / rate, n = Math.floor(sec / slot); let most = 0; for (const i of [n - 1, n]) { const r = rnd(i * 7.13 + seed * 3.77), at = (i + 0.12 + r * 0.72) * slot, twice = rnd(i * 3.31 + seed * 9.1) > 0.84; for (const a of twice ? [at, at + 0.3] : [at]) { const t = sec - a; if (t < 0 || t > 0.29) continue; most = Math.max(most, t < 0.075 ? soft(t / 0.075) : t < 0.115 ? 1 : 1 - soft((t - 0.115) / 0.17)); } } return most;
}
/** What a living face does by itself: it blinks as often as it feels, the eyes dart about while they rest on something, and lids go with them. */
export function alive(l: Look, sec: number, seed: number, life: number, speaks = false, blinked = false): Look {
  if (life <= 0) return l; const out = { ...l }, k = Math.min(1.5, life), calm = clamp(l.lids, 0, 1);
  if (calm > 0.25 && !l.joy && !blinked) { const nervous = l.sweat + l.tears * 0.6 + Math.max(0, -l.frown) * 0.35 + (speaks ? 0.35 : 0) - (l.lids > 1.2 ? 0.75 : 0) - l.pinch * Math.max(0, l.frown) * 0.5; out.lids *= 1 - blinkAt(sec, seed, clamp((0.9 + nervous * 0.8) * Math.min(1.2, k), 0.12, 2.2)); }
  if (calm > 0.3) { const beat = Math.floor(sec * 1.35 + rnd(seed) * 3), a = rnd(beat * 1.7 + seed), hold = rnd(beat * 5.9 + seed) > 0.42 ? 1 : 0; out.x += hold * (a - 0.5) * 0.16 * k; out.y += hold * (rnd(beat * 2.9 + seed * 2) - 0.5) * 0.1 * k; }
  // The upper lid rests on the iris, so it goes where the eye goes.
  if (out.lids > 0.05) out.lids = clamp(out.lids * (1 - 0.08 * Math.max(0, out.y)) + 0.07 * Math.max(0, -out.y) * calm, 0, 1.5);
  if (l.tremble) { const w = l.tremble * 0.13; out.lower += Math.sin(sec * 61) * w; out.smile += Math.sin(sec * 47 + 1) * w * 0.7; out.wide += Math.sin(sec * 53 + 2) * w * 0.5; } return out;
}
/** Where the voice leans on a word: brows and head go with it, 0 to 1. */
export function stressAt(cues: readonly MouthCue[], t: number): number { let most = 0; for (let i = 0; i < cues.length; i++) { const c = cues[i]; if (c.t > t + 0.12) break; if ((c.k ?? 0) < 1.02 || c.t < t - 0.6) continue; const d = t - c.t; most = Math.max(most, ((c.k ?? 1) - 0.9) * 2 * (d < 0 ? soft(1 + d / 0.12) : Math.exp(-d * 5))); } return clamp(most, 0, 1); }

/** A line at a moment: what the mouth does, and what of it goes through the rest of the face. */
export interface Speech { open: number; round: number; mouth: Mouth | null; stress: number }
export function speechAt(cues: readonly MouthCue[], t: number, fps: number, plain: { open: number; round: number }, manner?: Manner): Speech { return { ...plain, mouth: cues.some((c) => c.s) ? mouthOf(cues, t, manner, fps) : null, stress: stressAt(cues, t) }; }
/** The whole face: what it feels, and what it says at the same time. */
export function voiced(l: Look, s: Speech | null, life = 1): Look {
  if (!s) return l; if (!s.mouth) return { ...l, open: Math.max(l.open, s.open), round: Math.max(l.round, s.round) }; const out = spoken(l, s.mouth), k = s.stress * Math.min(1, life); return k ? { ...out, brows: clamp(out.brows + k * (l.frown > 0.4 ? -0.15 : 0.3), -1, 1), nod: out.nod + k * 3.5 } : out;
}
