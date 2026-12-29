import type { Anim, Ease, Key } from './types.ts';

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const TAU = Math.PI * 2;

/** Where a curve with two handles is at a time: the x of the curve is time and its y is the way. */
export function bezier([x1, y1, x2, y2]: readonly [number, number, number, number], t: number): number {
  if (t <= 0) return 0; if (t >= 1) return 1;
  const at = (a: number, b: number, u: number) => 3 * (1 - u) * (1 - u) * u * a + 3 * (1 - u) * u * u * b + u * u * u; let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 28; i++) { const x = at(x1, x2, u); if (Math.abs(x - t) < 1e-6) break; if (x < t) lo = u; else hi = u; u = (lo + hi) / 2; }
  return at(y1, y2, u);
}
/** The curve that a key without its own handles starts from, and the ones that stand for the named ways of moving. */
export const CURVES: Partial<Record<Ease, [number, number, number, number]>> = { linear: [0.33, 0.33, 0.67, 0.67], in: [0.6, 0, 0.85, 0.35], out: [0.15, 0.65, 0.4, 1], inOut: [0.65, 0, 0.35, 1], back: [0.34, 1.56, 0.64, 1], expo: [0.16, 1, 0.3, 1], spring: [0.3, 1.3, 0.5, 1], curve: [0.42, 0, 0.58, 1] };
export function ease(kind: Ease, t: number, curve?: readonly [number, number, number, number]): number {
  switch (kind) {
    case 'curve': return bezier(curve ?? CURVES.curve!, t);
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
  const k = ease(a.ease, (frame - a.frame) / (b.frame - a.frame), a.curve);
  if (a.out === undefined && b.in === undefined) return lerp(a.value, b.value, k);
  // The way itself is bent, by the handles at its two ends. Beyond an end it goes on straight.
  const third = (b.value - a.value) / 3, p = a.value + (a.out ?? third), q = b.value + (b.in ?? -third), u = clamp(k, 0, 1), v = 1 - u, y = v * v * v * a.value + 3 * v * v * u * p + 3 * v * u * u * q + u * u * u * b.value;
  return k > 1 ? y + (k - 1) * 3 * (b.value - q) : k < 0 ? y + k * 3 * (p - a.value) : y;
}

export const anim = (value: number, keys: Key[] = []): Anim => ({ value, keys });

/** Add or replace the key at a frame, keeping order. Mutates (call inside a store update). */
export function setKey(target: Anim, frame: number, value: number, kind: Ease = 'inOut') {
  frame = Math.max(0, Math.round(frame));
  const i = target.keys.findIndex((k) => k.frame >= frame);
  const key: Key = { frame, value, ease: kind };
  if (i < 0) target.keys.push(key);
  // What a key already has, its curve and its handles, stays with it.
  else if (target.keys[i].frame === frame) { const old = target.keys[i]; target.keys[i] = { ...(old.out !== undefined && { out: old.out }), ...(old.in !== undefined && { in: old.in }), ...(kind === 'curve' && { curve: old.curve ?? CURVES.curve }), ...key }; }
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
