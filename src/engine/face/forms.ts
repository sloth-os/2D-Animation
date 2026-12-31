import { clamp, lerp } from '../anim.ts';
import type { Look } from './look.ts';

/**
 * The shapes of a face, worked out once for every kind of figure. A form is a set of curves over `u`, which runs from -1 at the left
 * end to 1 at the right one, with y down. A drawn head turns them into lines, a puppet into dots of its own picture.
 */
export interface MouthForm {
  /** Half as wide as the mouth is now, where 1 is half of it at rest, and how far its middle has gone aside. */ wide: number; x: number;
  /** The line where the lips meet, the opening above and below it, all in the same measure. */ line(u: number): number; top(u: number): number; low(u: number): number;
  /** How far it is open, in that measure. Under 0.05 it is a line. */ gap: number;
  /** Down to here the upper teeth show, and up to here the lower ones. */ upperTeeth(u: number): number; lowerTeeth(u: number): number; /** Teeth that meet show the line between them. */ shut: number;
  /** The upper edge of the tongue. */ tongue(u: number): number; /** How far the tongue comes out over the lip, 0 to 1. */ out: number;
  /** Lips: how thick they show, 0 when they are pressed or drawn in. */ upperLip: number; lowerLip: number; /** How far the chin has gone down. */ chin: number;
  /** Folds from the nose to the corners and next to them, 0 to 1 for the left and the right side. */ fold: [number, number];
}
/** Works a line out once for each place that it is asked for: the parts of a mouth ask for the same places again and again. */
const once = (f: (u: number) => number) => { const had = new Map<number, number>(); return (u: number): number => { let v = had.get(u); if (v === undefined) { v = f(u); had.set(u, v); } return v; }; };
export function mouthForm(l: Look): MouthForm {
  const o = clamp(l.open, 0, 1) * (1 - l.press), r = l.round, sm = (s: number) => clamp(l.smile + s * l.smileBy * 0.75, -1.15, 1.15), rise = (s: number) => sm(s) * (sm(s) > 0 ? 0.58 : 0.5), pucker = Math.max(0, -l.wide);
  const wide = Math.max(0.24, (1 + 0.3 * Math.max(0, l.wide) - 0.42 * pucker) * (1 - 0.4 * r) * (1 + 0.3 * Math.max(0, l.smile) + 0.04 * Math.max(0, -l.smile)) * (1 - 0.1 * o * (1 - Math.max(0, l.wide))) * (1 - 0.08 * l.press) - 0.06 * Math.max(0, -l.puff)), x = l.slide * 0.22, tense = clamp(l.lower * 0.7 + l.upper * 0.5 + l.teeth * 0.6 - r, 0, 1);
  // The corners rise or fall, and the middle goes a little the other way, so that a smile is a bow and no bent stick.
  const line = once((u) => { const s = u < 0 ? -1 : 1, a = Math.abs(u) ** 1.7, h = rise(s); return -h * a + (rise(-1) + rise(1)) * 0.17 + (l.lower < 0 ? l.lower * 0.13 * (1 - u * u) : 0) + Math.sin((u + 1) * 7) * l.tremble * 0.028 * (1 - u * u); });
  // Tense lips make a box, soft ones a bow, round ones a ring.
  const p = lerp(2, 3.6, tense), arch = (u: number, k: number) => Math.max(0, 1 - Math.min(1, Math.abs(u)) ** k) ** (1 / lerp(k, 1.75, 0.35)), glad = clamp(l.smile, 0, 1), down = o * (1.62 + 0.3 * r + 0.3 * glad) + Math.max(0, l.lower) * 0.16 * Math.min(1, o * 5), up = o * (0.28 + 0.4 * r - 0.14 * glad) + l.upper * 0.24 * Math.min(1, o * 5 + 0.15), gap = down + up;
  const top = once((u) => line(u) - up * arch(u, lerp(p, 2.2, r)) - (l.upper > 0.3 ? (l.upper - 0.3) * 0.1 * Math.cos(u * 5) * (1 - u * u) * Math.min(1, o * 4) : 0)), low = once((u) => Math.max(top(u), line(u) + down * arch(u, lerp(p, 2, r))));
  const show = clamp(0.2 + 0.55 * Math.max(0, l.wide) + 0.45 * glad + 0.8 * l.upper + l.bite - 0.75 * r + 0.25 * o - 0.3 * Math.max(0, -l.smile), 0, 1), height = 0.4 * show, shut = clamp((l.teeth - 0.55) / 0.35, 0, 1);
  const upperTeeth = (u: number) => { const a = top(u), b = low(u), full = Math.min(b, a + height * (1 - 0.35 * u * u) * Math.min(1, gap * 3)); return lerp(full, lerp(a, b, 0.56), shut); }, lowShow = clamp(l.lower * 0.9 + 0.35 * Math.max(0, l.wide) - 0.5 * r + (l.teeth > 0.2 ? 0.25 : 0), 0, 1) * Math.min(1, o * 2.5);
  const lowerTeeth = (u: number) => { const a = upperTeeth(u), b = low(u); return lerp(Math.max(a, b - 0.26 * lowShow * (1 - 0.4 * u * u)), Math.min(b, a + 0.012), shut); }, lift = l.tongue <= 0.66 ? clamp(l.tongue / 0.55, 0, 1) : 1 - clamp((l.tongue - 0.66) / 0.3, 0, 1) * 0.55, out = clamp((l.tongue - 0.72) / 0.28, 0, 1);
  const tongue = (u: number) => { const a = upperTeeth(u), b = low(u), rest = b - (b - a) * (0.36 + 0.16 * o) * (1 - u * u * 0.85) * (1 - 0.12 * Math.exp(-((u * 6) ** 2))); return lerp(rest, a + (b - a) * 0.12, lift * (1 - u * u)); };
  const chin = clamp(o * 0.8 + l.jaw * 0.55, -0.2, 1.3), firm = 1 - l.press; return { wide, x, line, top, low, gap: o < 0.012 ? 0 : gap, upperTeeth, lowerTeeth, shut, tongue, out, upperLip: firm * (1 - 0.55 * Math.max(0, l.wide) - 0.3 * glad + 0.25 * r + 0.2 * pucker) * (1 - l.bite * 0.2), lowerLip: firm * (1 - l.bite) * (1 - 0.35 * Math.max(0, l.wide) + 0.3 * r + 0.3 * pucker + 0.25 * Math.max(0, -l.lower)), chin, fold: [-1, 1].map((s) => clamp(Math.max(0, sm(s)) * 0.75 + l.sneer * 0.8 + l.wide * 0.3 * o + Math.max(0, -sm(s)) * 0.3 - 0.25, 0, 1)) as [number, number] };
}

export interface EyeShape { /** How high an eye at rest is against its width. */ tall: number; /** The outer corner lies higher, or lower below 0. */ slant: number; /** Iris against the height of the eye at rest. */ iris: number; /** 0 is a round eye, 1 one with sharp corners. */ sharp: number }
export interface EyeForm {
  /** 1 is wide open for a face at rest. */ open: number; top(u: number): number; low(u: number): number; /** Where the lid folds over an open eye. */ crease(u: number): number;
  /** In halves of the width of the eye. */ iris: { x: number; y: number; r: number }; pupil: number; shine: number; water: number; /** 0 to 1: shut to an arch, as in joy. */ arch: number;
}
/** One eye. `side` is -1 for the one on the left of the picture; `u` runs from the nose outwards. */
export function eyeForm(l: Look, side: -1 | 1, s: EyeShape): EyeForm {
  const by = l.lidsBy * side, own = by > 0 ? l.lids * (1 - by) : l.lids * (1 + 0.12 * -by), open = clamp(own, 0, 1.5), H = s.tall, slantAt = (u: number) => -s.slant * u * 0.28 - (l.frown < 0 ? l.frown * 0 : 0), pow = lerp(2.4, 1.5, s.sharp), arc = once((u) => Math.max(0, 1 - Math.abs(u) ** pow) ** lerp(0.62, 0.8, s.sharp));
  // An angry brow presses on the inner half of the lid, a sad one lets the outer half hang.
  const lean = (u: number) => (l.frown > 0 ? l.frown * 0.34 * clamp(0.55 - u * 0.6, 0, 1) : -l.frown * 0.24 * clamp(0.35 + u * 0.75, 0, 1)) * Math.min(1, open), arch = clamp(l.joy * (1 - open * 0.8), 0, 1), /* The upper lid goes along with the eye: it sinks when somebody looks down. */ follow = l.y > 0 ? 1 - 0.5 * l.y : 1 - 0.07 * l.y, up = (open <= 1 ? open : 1 + (open - 1) * 0.55) * follow, meet = lerp(0.62, -0.42, arch);
  const base = (u: number) => slantAt(u) - 0, full = (u: number) => base(u) - H * 0.98 * arc(u) * up * (1 - lean(u)) + (1 - Math.min(1, open)) * H * meet * arc(u) * 0.92, squint = clamp(l.squint + arch * 0.25, 0, 1);
  const under = (u: number) => base(u) + H * 0.86 * arc(u) * (open > 1 ? 1 + (open - 1) * 0.3 : 1) * (1 - 0.62 * squint * (1 - 0.35 * u * u)) , shut = (u: number) => base(u) + H * meet * arc(u) * 0.92, k = clamp(open * 1.4, 0, 1);
  const low = (u: number) => lerp(shut(u), under(u), k), top = (u: number) => Math.min(low(u), full(u)), r = s.tall * s.iris * (1 + 0.02 * l.pupils), reach = Math.max(0.1, 1 - r * 0.62), gx = l.x * side - l.focus * 0.55;
  return { open, top, low, crease: (u) => base(u) - H * 0.98 * arc(u) * Math.max(up, 0.45) * 1.02 - H * (0.2 + 0.1 * l.brows) , iris: { x: clamp(gx, -1.1, 1.1) * reach * 0.86, y: l.y * H * (l.y > 0 ? 0.56 : 0.42) + H * 0.02, r: open > 1.2 ? r * (1 - (open - 1.2) * 0.35) : r }, pupil: clamp(0.5 + 0.24 * l.pupils - (l.pupils < 0 ? -l.pupils * 0.08 : 0), 0.16, 0.8), shine: clamp(0.75 + 0.6 * l.shine, 0, 1.4), water: clamp(l.tears * 1.4, 0, 1), arch };
}
/** A brow, from the nose outwards: `u` is -1 at the inner end. Heights are above the middle of the eye, in halves of its width. */
export interface BrowForm { x(u: number): number; y(u: number): number; /** Wrinkles between the brows and over them, 0 to 1. */ knot: number; furrow: number }
export function browForm(l: Look, side: -1 | 1, o: { high: number; arch: number }): BrowForm {
  const raise = clamp(l.brows + l.browsBy * side * 0.75, -1.2, 1.35), f = l.frown, inner = (1 - 0) * (raise * 0.56 - f * (f > 0 ? 0.62 : 0.72)), outer = raise * 0.46 + f * (f > 0 ? 0.36 : 0.26), pinch = l.pinch * 0.3 + Math.max(0, f) * 0.16;
  return { x: (u) => u * 1.12 + 0.08 - pinch * clamp(0.5 - u * 0.5, 0, 1), y: (u) => { const t = (u + 1) / 2, peak = Math.sin(clamp(t * 0.92 + 0.14, 0, 1) * Math.PI) * (o.arch + 0.22 * Math.max(0, raise) - (f > 0 ? 0.1 * f : 0)); return -(Math.max(-0.12, o.high + lerp(inner, outer, t * t * (3 - 2 * t))) + peak - 0.16 * t * t); }, knot: clamp(l.pinch * 0.8 + Math.max(0, f) * 0.6 - 0.2, 0, 1), furrow: clamp(raise * 0.9 - 0.3 + l.pinch * Math.max(0, -f) * 0.8, 0, 1) };
}
