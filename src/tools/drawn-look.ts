import { LEGS, SHOES, SLEEVES, TOPS, type CelLook } from '../engine/cel/body.ts';
import { CELS, cleanCel } from '../engine/cel/clean.ts';
import { CUTS, EARS } from '../engine/cel/head.ts';
import type { Fighter } from '../engine/space/act.ts';
import { S, type Schema } from './schema.ts';

type Any = Record<string, any>;
const hue = (d?: string): Schema => ({ type: 'string', pattern: '^#[0-9a-fA-F]{6}$', ...(d && { description: d }) }), colour = (d: string): Schema => ({ type: 'string', pattern: '^(#[0-9a-fA-F]{6}|none)$', description: `${d}. none takes it away` });
/** How a person looks who is drawn like in an animated film: few thin lines, flat colours, clothes and hair that hang and swing. */
export const DRAWN = S.obj({
  like: S.one([...Object.keys(CELS), 'none'], `A ready person to start from: ${Object.entries(CELS).map(([k, v]) => `${k} is a ${v.label[0].toLowerCase()}${v.label.slice(1)}`).join(', ')}. none goes back to our older, hard shaded figures`),
  skin: hue(), hair: hue(), eyes: hue(), brows: hue(), age: S.num('0 a small child with big eyes, 0.5 a teenager, 1 grown up', 0, 1), face_width: S.num('-1 slim, 1 broad', -1, 1), eye_size: S.num(undefined, 0.5, 1.6), eye_slant: S.num('1 the outer corners up, -1 down', -1, 1), brow_thickness: S.num(undefined, 0, 3), nose: S.num('How much nose, 0 to 2', 0, 2), blush: S.num(undefined, 0, 1),
  hair_cut: S.one(CUTS), wildness: S.num('How wild the hair is', 0, 1), hair_tie: colour('The band in the hair'), ears: S.one(EARS), ears_inside: colour('The inside of animal ears'), mark: S.one(['none', 'dot', 'stripes', 'flame'], 'A mark on the face'), mark_colour: hue(),
  top: S.one(TOPS), top_colour: hue(), trim: hue('Cuffs, collar and edges'), inner: hue('What shows at the neck'), sleeves: S.one(SLEEVES), length: S.num('How far the top hangs below the hips: 0 ends there, 1 reaches the ground', 0, 1), legs: S.one(LEGS), leg_colour: hue(), shoes: S.one(SHOES), shoe_colour: hue(), sole: hue(),
  sash: colour('A sash round the waist with two ends that fly'), cape: colour('A cape'), bag: colour('A satchel'), scarf: colour('A long scarf'), gloves: colour('Gloves'), tail: S.one(['none', 'fox', 'thin']), tail_colour: hue(), tail_tip: hue(), shoulders: S.num('0.8 narrow, 1.2 broad', 0.7, 1.4), stout: S.num('1 is ordinary', 0.7, 1.8), light_colour: colour('The light of the place that lies over all of them, such as blue at night'), light: S.num('How much of it', 0, 1),
  shade: S.num('A second, darker flat colour on the side away from the light of the scene, and what the hair throws on the face: 0 is none, 0.5 as in most drawn films, 1 deep as at night', 0, 1), edge_light: colour('A thin bright edge towards the light, such as from a lamp or a low sun behind somebody'), edge_strength: S.num('How strong that edge is', 0, 1),
});
const off = (o: Any, k: string, v: unknown) => { if (v === undefined || v === null) return; if (v === 'none' || v === '') delete o[k]; else o[k] = v; }, set = (o: Any, k: string, v: unknown) => { if (v !== undefined && v !== null) o[k] = v; };
/** Dress somebody as told, from what they wear now or from a ready person. */
export function drawnAs(a: Any, had: CelLook | undefined, from: string): CelLook | undefined {
  if (a.like === 'none') return; const c: Any = JSON.parse(JSON.stringify(a.like || !had ? CELS[a.like ?? from].cel : had)), h = c.head, w = c.wear;
  for (const k of ['skin', 'hair', 'eyes', 'age', 'nose', 'blush', 'ears'] as const) set(h, k, a[k]); set(h, 'wide', a.face_width); set(h, 'cut', a.hair_cut); set(h, 'wild', a.wildness); set(h.eye, 'size', a.eye_size); set(h.eye, 'slant', a.eye_slant); set(h.brow, 'thick', a.brow_thickness); set(h.brow, 'color', a.brows); off(h, 'tie', a.hair_tie); off(h, 'earIn', a.ears_inside);
  if (a.mark === 'none') delete h.mark; else if (a.mark || a.mark_colour) h.mark = { kind: a.mark ?? h.mark?.kind ?? 'dot', color: a.mark_colour ?? h.mark?.color ?? '#c23b3b' };
  set(w, 'top', a.top); set(w, 'color', a.top_colour); set(w, 'trim', a.trim); set(w, 'inner', a.inner); set(w, 'sleeve', a.sleeves); set(w, 'long', a.length); set(w, 'legs', a.legs); set(w, 'bottom', a.leg_colour); set(w, 'shoes', a.shoes); set(w, 'shoe', a.shoe_colour); set(w, 'sole', a.sole); for (const k of ['sash', 'cape', 'bag', 'scarf', 'gloves'] as const) off(w, k, a[k]);
  if (a.tail === 'none') delete w.tail; else if (a.tail || a.tail_colour || a.tail_tip) w.tail = { kind: a.tail ?? w.tail?.kind ?? 'fox', color: a.tail_colour ?? w.tail?.color ?? h.hair, tip: a.tail_tip ?? w.tail?.tip ?? '#fbf3e2' };
  set(c, 'shoulders', a.shoulders); set(c, 'stout', a.stout); if (a.light_colour === 'none' || a.light === 0) delete c.air; else if (a.light_colour || a.light != null) c.air = { color: a.light_colour ?? c.air?.color ?? '#5b74b8', much: a.light ?? c.air?.much ?? 0.3 };
  const lit = { shade: c.lit?.shade ?? 0, rim: c.lit?.rim }; set(lit, 'shade', a.shade); if (a.edge_light === 'none' || a.edge_strength === 0) delete lit.rim; else if (a.edge_light || a.edge_strength != null) lit.rim = { color: a.edge_light ?? lit.rim?.color ?? '#fff0c8', much: a.edge_strength ?? lit.rim?.much ?? 0.7 }; if (lit.shade > 0 || lit.rim) c.lit = lit; else delete c.lit;
  return cleanCel(c);
}
const READY = ['courier', 'runner', 'swordsman', 'foxchild', 'deergirl', 'bellboy', 'bunsister', 'smith'];
/** Put the look on a fighter: a ready person brings its own height and build, unless those were given too. */
export function dressDrawn(f: Fighter, a: Any, i: number, build: Partial<Fighter['build']> = {}): Fighter {
  if (!a.drawn) return f; const from = READY[i % READY.length], cel = drawnAs(a.drawn, f.cel, from), { cel: _, ...rest } = f; void _; if (!cel) return rest; const key = a.drawn.like ?? (f.cel ? '' : from); return { ...rest, cel, ...(key && { build: { ...CELS[key].build, ...build } }) };
}
