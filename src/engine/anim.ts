import type { Anim, Ease, Key } from './types.ts';

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const TAU = Math.PI * 2;

export function ease(kind: Ease, t: number): number {
  switch (kind) {
    case 'hold': return t >= 1 ? 1 : 0;
    case 'in': return t * t * t;
    case 'out': return 1 - (1 - t) ** 3;
    case 'inOut': return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case 'back': { const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; }
    case 'bounce': {
      const n = 7.5625, d = 2.75;
      if (t < 1 / d) return n * t * t;
      if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
      if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
      return n * (t -= 2.625 / d) * t + 0.984375;
    }
    case 'elastic':
      return t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1;
    // Fast away and a long, soft landing, as interfaces move.
    case 'expo': return t >= 1 ? 1 : 1 - 2 ** (-10 * t);
    // A damped spring that settles by the end, with one small overshoot.
    case 'spring': return t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6.5 * t) * (Math.cos(8.4 * t) + 0.77 * Math.sin(8.4 * t));
    default: return t;
  }
}

/** Value of an animated number at a frame. Keys are kept sorted by frame. */
export function sample(anim: Anim, frame: number): number {
  const keys = anim.keys;
  if (!keys.length) return anim.value;
  const first = keys[0], last = keys[keys.length - 1];
  if (frame <= first.frame) return first.value;
  if (frame >= last.frame) return last.value;
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].frame <= frame) lo = mid; else hi = mid;
  }
  const a = keys[lo], b = keys[hi];
  return lerp(a.value, b.value, ease(a.ease, (frame - a.frame) / (b.frame - a.frame)));
}

export const anim = (value: number, keys: Key[] = []): Anim => ({ value, keys });

/** Add or replace the key at a frame, keeping order. Mutates (call inside a store update). */
export function setKey(target: Anim, frame: number, value: number, kind: Ease = 'inOut') {
  frame = Math.max(0, Math.round(frame));
  const i = target.keys.findIndex((k) => k.frame >= frame);
  const key = { frame, value, ease: kind };
  if (i < 0) target.keys.push(key);
  else if (target.keys[i].frame === frame) target.keys[i] = key;
  else target.keys.splice(i, 0, key);
}

/** Change a value the way an animator expects: on the key when animated, otherwise the base value. */
export function setValue(target: Anim, frame: number, value: number, autoKey: boolean) {
  if (autoKey || target.keys.length) {
    const existing = target.keys.find((k) => k.frame === Math.round(frame));
    setKey(target, frame, value, existing?.ease ?? 'inOut');
  } else target.value = value;
}

export function removeKey(target: Anim, frame: number, current?: number) {
  const removed = target.keys.find((k) => k.frame === frame);
  target.keys = target.keys.filter((k) => k.frame !== frame);
  if (!target.keys.length && removed) target.value = current ?? removed.value;
}

/** Small, fast, seedable random numbers, so every render of a frame is identical. */
export function random(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lighten (amount > 0) or darken (amount < 0) a #rgb or #rrggbb colour. Other colours pass through. */
export function shade(color: string, amount: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const target = amount > 0 ? 255 : 0, k = Math.abs(amount);
  return '#' + [0, 2, 4].map((i) =>
    Math.round(lerp(parseInt(hex.slice(i, i + 2), 16), target, k)).toString(16).padStart(2, '0')).join('');
}
