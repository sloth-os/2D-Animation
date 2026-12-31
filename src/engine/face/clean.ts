import { HANDS } from './hands.ts';
import { clamp } from '../anim.ts';
import { EASES, type HairStyle, type Look as CastLook } from '../types.ts';
import { HAIRS } from './hair.ts';
import { BEARDS, EARS, EYE_STYLES, HATS, PLAIN_HEAD, type HeadLook } from './head.ts';
import { LOOK_KEYS, LOOK_LIMITS, PLAIN, SIGNS, type FaceKey, type Look } from './look.ts';
import { NOSES, type Nose } from './skull.ts';

type Any = Record<string, unknown>;
const obj = (v: unknown): Any => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Any) : {}), num = (v: unknown, d: number, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d), one = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d), color = (v: unknown, d: string) => (typeof v === 'string' && /^(#[0-9a-f]{6}|@[\w-]{1,48})$/i.test(v) ? v : d);
/** A look as it is kept: whatever is missing or wrong is as at rest. */
export const cleanLook = (v: unknown, most: Partial<typeof LOOK_LIMITS> = {}): Look => { const l = obj(v); return Object.fromEntries(LOOK_KEYS.map((k) => [k, num(l[k], PLAIN[k], ...(most[k] ?? LOOK_LIMITS[k]))])) as unknown as Look; };
/** The keys of a face, in order, one for each frame. */
export function cleanLooks(v: unknown, most?: Partial<typeof LOOK_LIMITS>): FaceKey[] {
  const seen = new Map<number, FaceKey>(); for (const x of Array.isArray(v) ? v.slice(0, 20000) : []) { const o = obj(x); if (typeof o.frame !== 'number' || !Number.isFinite(o.frame)) continue; const frame = Math.round(clamp(o.frame, 0, 1e7)); seen.set(frame, { frame, over: Math.round(num(o.over, 6, 0, 1e5)), ease: one(o.ease, EASES, 'inOut'), look: cleanLook(o.look, most), ...(typeof o.flow === 'number' && { flow: num(o.flow, 0.5, 0, 1) }), ...(typeof o.take === 'number' && o.take > 0 && { take: num(o.take, 0, 0, 1) }), ...(typeof o.sign === 'string' && { sign: one(o.sign, SIGNS, 'none') }), ...(typeof o.hands === 'string' && one(o.hands, HANDS, 'none') !== 'none' && { hands: one(o.hands, HANDS, 'none') }) }); } return [...seen.values()].sort((a, b) => a.frame - b.frame);
}
/** A drawn head as it is kept. */
export function cleanHead(v: unknown): HeadLook {
  const o = obj(v), d = PLAIN_HEAD, b = obj(o.bones), e = obj(o.eye), w = obj(o.brow), m = obj(o.mouth), s = o.snout ? obj(o.snout) : null, half = (x: unknown) => num(x, 0, -1, 1);
  return { skin: color(o.skin, d.skin), hair: color(o.hair, d.hair), eyes: color(o.eyes, d.eyes), lips: o.lips ? color(o.lips, '#c0504f') : null, bones: { wide: half(b.wide), jaw: half(b.jaw), chin: half(b.chin), cheeks: half(b.cheeks), back: half(b.back) }, nose: one(o.nose, Object.keys(NOSES) as Nose[], d.nose), ...(s && { snout: { long: num(s.long, 0.13, 0, 0.35), wide: num(s.wide, 0.13, 0.06, 0.26), high: num(s.high, -0.16, -0.26, -0.05) } }),
    eye: { style: one(e.style, EYE_STYLES, d.eye.style), size: num(e.size, 1, 0.5, 1.7), tall: half(e.tall), slant: half(e.slant), gap: half(e.gap), lashes: num(e.lashes, 0.5, 0, 1) }, brow: { thick: num(w.thick, 1, 0.2, 3), arch: half(w.arch), ...(typeof w.color === 'string' && { color: color(w.color, d.hair) }) }, mouth: { size: num(m.size, 1, 0.5, 1.8) },
    hairStyle: one(o.hairStyle, HAIRS, d.hairStyle), ears: one(o.ears, EARS, d.ears), beard: one(o.beard, BEARDS, 'none'), glasses: o.glasses ? color(o.glasses, '#2a2433') : null, ...(o.hat ? { hat: { kind: one(obj(o.hat).kind, HATS, 'hat'), color: color(obj(o.hat).color, '#c0504f') } } : {}), freckles: o.freckles === true, age: num(o.age, 0, 0, 1), shade: num(o.shade, 1, 0, 1), line: num(o.line, 1, 0.2, 3), ...(typeof o.ink === 'string' && { ink: color(o.ink, '#2a2433') }) };
}

/** Heads to start from. Everything about them can be changed. */
type Part = Partial<Omit<HeadLook, 'bones' | 'eye' | 'brow' | 'mouth'>> & { bones?: Partial<HeadLook['bones']>; eye?: Partial<HeadLook['eye']>; brow?: Partial<HeadLook['brow']>; mouth?: Partial<HeadLook['mouth']> };
export const headOf = (p: Part, base: HeadLook = PLAIN_HEAD): HeadLook => ({ ...base, ...p, bones: { ...base.bones, ...p.bones }, eye: { ...base.eye, ...p.eye }, brow: { ...base.brow, ...p.brow }, mouth: { ...base.mouth, ...p.mouth } });
export const HEADS: Record<string, { label: string; head: HeadLook }> = Object.fromEntries(Object.entries({
  boy: ['Boy', {}], girl: ['Girl', { hair: '#7b3b2a', hairStyle: 'ponytail', eyes: '#3f8f6b', eye: { lashes: 0.75, size: 1.08 }, bones: { jaw: -0.45, cheeks: 0.3 }, brow: { thick: 0.75, arch: 0.4 } }],
  woman: ['Woman', { hair: '#2b2433', hairStyle: 'wavy', eyes: '#6a4a9c', lips: '#b8404f', nose: 'straight', eye: { style: 'real', size: 1.02, lashes: 0.9, slant: 0.12 }, bones: { jaw: -0.5, chin: 0.1, wide: -0.3 }, brow: { thick: 0.7, arch: 0.7 }, mouth: { size: 1.05 } }],
  hero: ['Hero', { hair: '#c98a35', hairStyle: 'side', nose: 'straight', eye: { size: 0.9, lashes: 0.3, tall: -0.1 }, bones: { jaw: 0.55, chin: 0.4, wide: 0.1 }, brow: { thick: 1.5 }, mouth: { size: 1.15 } }],
  villain: ['Villain', { skin: '#e3c3ae', hair: '#1f1a2b', hairStyle: 'slick', eyes: '#a63a3a', nose: 'hook', beard: 'goatee', eye: { style: 'real', size: 0.98, slant: 0.35, lashes: 0.4 }, bones: { jaw: 0.1, chin: 0.8, wide: -0.4, cheeks: -0.7 }, brow: { thick: 1.3, arch: 0.6 }, mouth: { size: 1.15 }, age: 0.35 }],
  elder: ['Old man', { skin: '#eac0a0', hair: '#e9e6e2', hairStyle: 'short', eyes: '#6b7f8f', nose: 'wide', beard: 'full', eye: { style: 'real', size: 0.95, tall: 0.1, lashes: 0.15 }, bones: { wide: 0.1, cheeks: -0.3 }, brow: { thick: 2.1, color: '#d9d5cf' }, age: 1 }],
  granny: ['Old woman', { skin: '#efc9ac', hair: '#cfcbd2', hairStyle: 'bun', eyes: '#577a72', nose: 'button', glasses: '#7a4a35', eye: { style: 'cartoon', size: 0.85, lashes: 0.3 }, bones: { jaw: -0.2, cheeks: 0.4, chin: -0.3 }, brow: { thick: 0.7, color: '#b9b3bd' }, age: 0.85 }],
  scholar: ['Scholar', { hair: '#3a2a22', hairStyle: 'curly', eyes: '#5b4636', glasses: '#2a2433', skin: '#b9794f', nose: 'wide', eye: { size: 0.95, lashes: 0.35 }, bones: { wide: 0.1 }, brow: { thick: 1.3 } }],
  cartoon: ['Cartoon', { hair: '#d1563a', hairStyle: 'spiky', eyes: '#3f7fd0', nose: 'button', freckles: true, eye: { style: 'cartoon', size: 1.2, lashes: 0 }, bones: { cheeks: 0.7, jaw: -0.3, wide: 0.4 }, mouth: { size: 1.35 }, brow: { thick: 1.4 } }],
  cat: ['Cat', { skin: '#e2954f', hair: '#b8672e', eyes: '#5aa04c', ears: 'cat', hairStyle: 'bald', snout: { long: 0.07, wide: 0.1, high: -0.15 }, eye: { size: 1.22, tall: 0.3, slant: 0.3, lashes: 0.15, gap: 0.35 }, bones: { wide: 0.6, jaw: -0.2, cheeks: 0.9, chin: -0.8 }, brow: { thick: 0.7 } }],
  dog: ['Dog', { skin: '#c99a63', hair: '#8a5a35', eyes: '#6b4226', ears: 'dog', hairStyle: 'tuft', snout: { long: 0.19, wide: 0.13, high: -0.16 }, eye: { style: 'cartoon', size: 0.95, lashes: 0 }, bones: { wide: 0.3, cheeks: 0.3 }, brow: { thick: 1.1 } }],
  bear: ['Bear', { skin: '#8d5b3b', hair: '#6b4029', eyes: '#3a2a22', ears: 'bear', hairStyle: 'tuft', snout: { long: 0.13, wide: 0.15, high: -0.16 }, eye: { style: 'cartoon', size: 0.78, lashes: 0, gap: 0.2 }, bones: { wide: 0.9, jaw: 0.6, cheeks: 0.7 }, brow: { thick: 1.3 } }],
  rabbit: ['Rabbit', { skin: '#f1ece6', hair: '#d9d0c6', eyes: '#c24f6c', ears: 'rabbit', hairStyle: 'tuft', snout: { long: 0.06, wide: 0.1, high: -0.15 }, eye: { size: 1.12, lashes: 0.6 }, bones: { jaw: -0.3, cheeks: 0.7, chin: -0.5 }, brow: { thick: 0.7, color: '#a89b8c' } }],
} as Record<string, [string, Part]>).map(([k, [label, p]]) => [k, { label, head: headOf(p) }]));

const CUT: Record<HairStyle, HeadLook['hairStyle']> = { none: 'bald', short: 'tousled', long: 'long', bob: 'bob', curly: 'curly', spiky: 'spiky', bun: 'bun' };
/** Whether a character can have a full head: a robot, a donkey and a rooster keep their own, and so does whoever goes on all fours. */
export const canHaveHead = (l: Pick<CastLook, 'species' | 'stance'>) => ['person', 'cat', 'dog', 'bear', 'rabbit'].includes(l.species) && !(l.stance === 'fours' && l.species !== 'person');
/** The head that fits a character of the cast: its colours, its hair and what it wears. */
export function headForLook(l: CastLook): HeadLook {
  const animal = ['cat', 'dog', 'bear', 'rabbit'].includes(l.species), child = l.build === 'child', base = animal ? HEADS[l.species].head : headOf({ hairStyle: CUT[l.hairStyle], bones: child ? { cheeks: 0.5, chin: -0.4, jaw: -0.3 } : {}, eye: child ? { size: 1.15 } : {} }), wears = l.accessory === 'hat' || l.accessory === 'crown' ? { kind: l.accessory, color: hex(l.accessoryColor, '#c0504f') } : null;
  return { ...base, skin: hex(l.skin, base.skin), hair: hex(l.hair, base.hair), ...(l.beard && !animal && { beard: 'full' as const }), ...(l.accessory === 'glasses' && { glasses: hex(l.accessoryColor, '#2a2433') }), ...(wears && { hat: wears }) };
}
const hex = (c: string, d: string) => (/^(#[0-9a-f]{6}|@)/i.test(c) ? c : d);
