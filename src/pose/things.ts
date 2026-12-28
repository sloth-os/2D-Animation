import { cutOut, type Pixels } from '../engine/cutout.ts';
import { clamp } from '../engine/anim.ts';
import { rowsOf } from '../engine/rig/set.ts';
import { PROPS } from '../engine/props.ts';
import { drawable, type DrawnThing, type ThingPart } from '../engine/things.ts';
import { figures, hasBackdrop, isPlain, onlyFigure } from './rigging.ts';
import { inRows, type Bench } from './setting.ts';

/** One drawing on a sheet of things. */
export interface Wanted { kind: string; colors: string[]; /** With its light on; for a fire, the flame. */ lit?: boolean; /** What it looks like, in words. */ look?: string }
const clean = (v: number) => Math.round(v * 1e5) / 1e5, MOST = 8;
const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), green = (hex: string) => { const [r, g, b] = parts(hex); return g > r + 14 && g > b + 14; };

/** A colour in words, since a picture model may write a number down. */
export function colorWord(hex: string): string {
  const [r, g, b] = parts(/^#[0-9a-f]{6}/i.test(hex) ? hex : '#888888'), most = Math.max(r, g, b), least = Math.min(r, g, b), light = (most + least) / 510, range = most - least, vivid = range / (255 * (1 - Math.abs(2 * light - 1)) || 1);
  if (light > 0.94) return 'white'; if (light < 0.1) return 'black'; if (range < 22 || vivid < 0.1) return light > 0.7 ? 'light grey' : light < 0.35 ? 'dark grey' : 'grey';
  const hue = ((most === r ? ((g - b) / range + 6) % 6 : most === g ? (b - r) / range + 2 : (r - g) / range + 4) * 60) % 360, warm = hue >= 15 && hue < 65;
  if (warm && light > 0.74) return 'cream'; if (warm && hue < 48 && light < 0.5 && vivid < 0.72) return light < 0.26 ? 'dark brown' : light > 0.42 ? 'light brown' : 'brown';
  const name = ([[14, 'red'], [40, 'orange'], [66, 'golden yellow'], [90, 'yellow-green'], [160, 'green'], [195, 'teal'], [250, 'blue'], [290, 'purple'], [340, 'pink'], [361, 'red']] as const).find(([end]) => hue < end)![1]; return light > 0.75 ? `pale ${name}` : light < 0.3 ? `dark ${name}` : name;
}
/** Which drawings are needed, sheet by sheet. Green things get sheets of their own, and what is lit and put out stays side by side. */
export function planSheets(things: Wanted[]): Wanted[][] {
  const out: Wanted[][] = [], isGreen = (t: Wanted) => ['tree', 'pine', 'bush'].includes(t.kind) || t.colors.some(green);
  for (const some of [things.filter((t) => !isGreen(t)), things.filter(isGreen)]) {
    const units = some.map((t) => (drawable(t.kind)!.lit ? [{ ...t, lit: false }, { ...t, lit: true }] : [t])), n = Math.ceil(units.flat().length / MOST); if (!n) continue; const sheets: Wanted[][] = Array.from({ length: n }, () => []);
    for (const u of units.sort((a, b) => b.length - a.length)) { const least = sheets.reduce((a, b) => (b.length < a.length ? b : a)); if (least.length + u.length > MOST) sheets.push([...u]); else least.push(...u); } out.push(...sheets);
  }
  return out;
}
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
/** What a picture model is asked for, so that the sheet can be cut apart. */
export function thingsPrompt(all: Wanted[], style: string): string {
  const back = all.some((t) => ['tree', 'pine', 'bush'].includes(t.kind) || t.colors.some(green)) ? 'pure magenta background (#FF00FF)' : 'pure green background (#00FF00)', n = all.length, top = n > 3 ? Math.ceil(n / 2) : n;
  const one = (t: Wanted, i: number) => { const d = drawable(t.kind)!, state = d.lit && (t.lit ? d.lit.say : d.lit.out), named = PROPS[t.kind].parts.map((p, k) => `${p} ${colorWord(t.colors[k] ?? PROPS[t.kind].colors[k])}`).join(', '); return `${i + 1}. ${t.kind === 'campfire' ? `${state}.` : `${d.say[0].toUpperCase()}${d.say.slice(1)}; ${t.look || named}.${state ? ` ${state}.${t.lit ? ` It is exactly the same thing as drawing ${i}, the same size and shape; only its light differs.` : ''}` : ''}`}`; };
  return `${n === 1 ? 'One loose thing' : `Exactly ${NUMBER[n]} loose things`} for a cut-out animation, drawn on one perfectly even, flat, ${back} with nothing else on it: no floor, no shadow, no glow on the background, no frame, no writing, no numbers, no people. ${n > 3 ? `Two rows: ${NUMBER[top]} in the top row, ${NUMBER[n - top]} in the bottom row.` : 'All in one row.'} Each stands alone, whole, upright and large in its own space, with very wide clear gaps between them, so that none touches another or the edge. ${top > 1 ? `${n > 3 ? 'Top row' : 'From left to right'}: ` : ''}${all.slice(0, top).map(one).join(' ')}${n > 3 ? ` Bottom row: ${all.slice(top).map((t, i) => one(t, i + top)).join(' ')}` : ''} ${style ? `${style} ` : ''}Flat colours and thin dark outlines, like the world in Picture 1, whose drawing style they share. Nothing of the place in Picture 1 is shown.`;
}
/** Cuts a sheet of things apart, in the order they are read, and fits each drawing into the box of the thing it stands for. */
export async function makeThings(b: Bench, sheet: string, all: Wanted[]): Promise<{ things: DrawnThing[]; notes: string[] }> {
  const notes: string[] = [], pixels = await b.rigging.pixels(sheet); if (hasBackdrop(pixels)) { if (!isPlain(pixels)) throw new Error('The sheet of things has no plain backdrop, so nothing can be cut out of it. Have it drawn again.'); cutOut(pixels); }
  const found = inRows(figures(pixels, 0.05), pixels.width); if (found.length !== all.length) throw new Error(`The sheet holds ${found.length} drawings that stand apart, and it needs ${all.length}. Have it drawn again, with wide clear gaps.`);
  const things = new Map<string, DrawnThing>(), loose: (Wanted & { part: ThingPart })[] = [];
  for (const [i, t] of all.entries()) {
    const made = await b.repaint(sheet, `${PROPS[t.kind].label}${t.lit === undefined ? '' : t.kind === 'campfire' ? (t.lit ? ', flame' : ', wood') : t.lit ? ', lit' : ', out'}`, (p) => { p.data.set(pixels.data); return onlyFigure(p, found[i]); }), cut: Pixels = await b.rigging.pixels(made.id);
    const { part, note } = place(cut, t); if (note) notes.push(note); loose.push({ ...t, part: { ...part, assetId: made.id } });
  }
  for (const t of loose.filter((q) => !q.lit)) things.set(`${t.kind} ${t.colors.join(' ')}`, { kind: t.kind, colors: t.colors, look: t.part });
  for (const t of loose.filter((q) => q.lit)) { const mate = things.get(`${t.kind} ${t.colors.join(' ')}`); if (!mate) throw new Error(`There is a ${PROPS[t.kind].label.toLowerCase()} with its light on, but none with it off.`); mate.lit = t.part; }
  for (const t of things.values()) if (drawable(t.kind)!.lit && !t.lit) throw new Error(`The ${PROPS[t.kind].label.toLowerCase()} needs a second drawing with its light on.`);
  return { things: [...things.values()], notes };
}
/** Where a drawing goes in the box: on the same foot as the built-in thing and as high, with its own width as far as that fits. */
function place(p: Pixels, t: Wanted): { part: Omit<ThingPart, 'assetId'>; note?: string } {
  const d = drawable(t.kind)!, [w, h] = PROPS[t.kind].size, [l, u, r, z] = t.lit && d.lit ? d.lit.box : d.box, { l: left, r: right, top, low } = rowsOf(p), name = PROPS[t.kind].label.toLowerCase(); let x0 = p.width, x1 = 0; for (let y = top; y <= low; y++) if (left[y] >= 0) { x0 = Math.min(x0, left[y]); x1 = Math.max(x1, right[y]); }
  const wide = x1 - x0 + 1, high = low - top + 1; let ky = ((z - u) * h) / high, note: string | undefined;
  if (d.seat !== undefined) {
    // Whoever sits on it does so at one height: its seat goes there, and its back is as high as it was drawn.
    let seat = top; while (seat < low && !(left[seat] >= 0 && right[seat] - left[seat] > wide * 0.72)) seat++; const at = (seat - top) / high; if (at > 0.25 && at < 0.78) ky = ((z - d.seat) * h) / (low - seat + 1); else note = `The seat of the ${name} was not found. See whether whoever sits on it does so at the right height.`;
  }
  const full = ((r - l) * w) / wide, kx = clamp(full, ky * 0.82, ky * 1.22); if (full < ky * 0.6 || full > ky * 1.7) note ??= `The ${name} was drawn ${full < ky ? 'much broader' : 'much slimmer'} than the one it stands for. Look at it in a scene.`;
  const mid = ((l + r) / 2) * w, foot = z * h; return { part: { box: [clean((mid - ((x0 + x1 + 1) / 2) * kx) / w), clean((foot - (low + 1) * ky) / h), clean((p.width * kx) / w), clean((p.height * ky) / h)] }, note };
}
