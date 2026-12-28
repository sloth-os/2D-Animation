import { backdrop, cutOut, type Pixels } from '../engine/cutout.ts';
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
const isGreen = (t: Wanted) => ['tree', 'pine', 'bush'].includes(t.kind) || t.colors.some(green);
/** Which drawings are needed, sheet by sheet. Green things get sheets of their own, and what is lit and put out stays side by side. */
export function planSheets(things: Wanted[]): Wanted[][] {
  const out: Wanted[][] = [];
  for (const some of [things.filter((t) => !isGreen(t)), things.filter(isGreen)]) {
    const units = some.map((t) => (drawable(t.kind)!.lit ? [{ ...t, lit: false }, { ...t, lit: true }] : [t])), n = Math.ceil(units.flat().length / MOST); if (!n) continue; const sheets: Wanted[][] = Array.from({ length: n }, () => []);
    for (const u of units.sort((a, b) => b.length - a.length)) { const least = sheets.reduce((a, b) => (b.length < a.length ? b : a)); if (least.length + u.length > MOST) sheets.push([...u]); else least.push(...u); } out.push(...sheets);
  }
  return out;
}
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
/** What a picture model is asked for, so that the sheet can be cut apart. */
export function thingsPrompt(all: Wanted[], style: string): string {
  const back = all.some(isGreen) ? 'pure magenta background (#FF00FF)' : 'pure green background (#00FF00)', n = all.length, top = n > 3 ? Math.ceil(n / 2) : n;
  const one = (t: Wanted, i: number) => { const d = drawable(t.kind)!, state = d.lit && (t.lit ? d.lit.say : d.lit.out), named = PROPS[t.kind].parts.map((p, k) => `${p} ${colorWord(t.colors[k] ?? PROPS[t.kind].colors[k])}`).join(', '); return `${i + 1}. ${t.kind === 'campfire' ? `${state}.` : `${d.say[0].toUpperCase()}${d.say.slice(1)}; ${t.look || named}.${state ? ` ${state}.${t.lit ? ` It is exactly the same thing as drawing ${i}, the same size and shape; only its light differs.` : ''}` : ''}`}`; };
  return `${n === 1 ? 'One loose thing' : `Exactly ${NUMBER[n]} loose things`} for a cut-out animation, drawn on one perfectly even, flat, ${back} with nothing else on it: no floor, no shadow, no glow on the background, no light of its colour on the things, no frame, no writing, no numbers, no people. ${n > 3 ? `Two rows: ${NUMBER[top]} in the top row, ${NUMBER[n - top]} in the bottom row.` : 'All in one row.'} Each stands alone, whole, upright and large in its own space, with very wide clear gaps between them. A broad empty margin runs all round: every thing is there down to its feet, and none is cut off by the edge. ${top > 1 ? `${n > 3 ? 'Top row' : 'From left to right'}: ` : ''}${all.slice(0, top).map(one).join(' ')}${n > 3 ? ` Bottom row: ${all.slice(top).map((t, i) => one(t, i + top)).join(' ')}` : ''} ${style ? `${style} ` : ''}Flat colours and thin dark outlines, like the world in Picture 1, whose drawing style they share. Nothing of the place in Picture 1 is shown.`;
}
/** Cuts a sheet of things apart, in the order they are read, and fits each drawing into the box of the thing it stands for. */
export async function makeThings(b: Bench, sheet: string, all: Wanted[]): Promise<{ things: DrawnThing[]; notes: string[] }> {
  const notes: string[] = [], pixels = await b.rigging.pixels(sheet); let raw = pixels.data; if (hasBackdrop(pixels)) { if (!isPlain(pixels)) throw new Error('The sheet of things has no plain backdrop, so nothing can be cut out of it. Have it drawn again.'); const [r, g, b] = backdrop(pixels); cutOut(pixels); raw = pixels.data.slice();
    // Nothing green stands on a green sheet, so what is greener than anything else there is light from the backdrop.
    if (g > Math.max(r, b) + 60) for (let i = 0; i < pixels.data.length; i += 4) pixels.data[i + 1] = Math.min(pixels.data[i + 1], Math.max(pixels.data[i], pixels.data[i + 2])); }
  const found = inRows(figures(pixels, 0.05), pixels.width); if (found.length !== all.length) throw new Error(`The sheet holds ${found.length} drawings that stand apart, and it needs ${all.length}. Have it drawn again, with wide clear gaps.`);
  for (const [i, dots] of found.entries()) { const w = pixels.width, far = w * (pixels.height - 3); let n = 0; for (const d of dots) if (d < 3 * w || d >= far || d % w < 3 || d % w > w - 4) n++; if (n > 12) throw new Error(`The edge of the sheet cuts off the ${PROPS[all[i].kind].label.toLowerCase()}. Have it drawn again, with a broad margin all round.`); }
  // Now and then a thing fades into its backdrop, as if that shone on it.
  for (const [i, dots] of found.entries()) { let n = 0; for (const d of dots) { const [r, g, b] = [raw[d * 4], raw[d * 4 + 1], raw[d * 4 + 2]]; if (raw[d * 4 + 3] > 200 && g > r + 4 && g > b * 1.8 && g > 60) n++; } if (n > dots.length * 0.008 && !all[i].lit && !isGreen(all[i])) throw new Error(`The green of the backdrop runs into the ${PROPS[all[i].kind].label.toLowerCase()}. Have it drawn again.`); }
  const things = new Map<string, DrawnThing>(), loose: (Wanted & { part: ThingPart })[] = [];
  for (const [i, t] of all.entries()) {
    const made = await b.repaint(sheet, `${PROPS[t.kind].label}${t.lit === undefined ? '' : t.kind === 'campfire' ? (t.lit ? ', flame' : ', wood') : t.lit ? ', lit' : ', out'}`, (p) => { p.data.set(pixels.data); const mate = t.lit && t.kind !== 'campfire' ? all.findIndex((q) => !q.lit && q.kind === t.kind && q.colors.join() === t.colors.join()) : -1; return (mate < 0 ? null : inOutline(p, found[i], found[mate])) ?? onlyFigure(p, found[i]); }), cut: Pixels = await b.rigging.pixels(made.id);
    const { part, note } = place(cut, t); if (note) notes.push(note); loose.push({ ...t, part: { ...part, assetId: made.id } });
  }
  for (const t of loose.filter((q) => !q.lit)) things.set(`${t.kind} ${t.colors.join(' ')}`, { kind: t.kind, colors: t.colors, look: t.part });
  for (const t of loose.filter((q) => q.lit)) { const mate = things.get(`${t.kind} ${t.colors.join(' ')}`); if (!mate) throw new Error(`There is a ${PROPS[t.kind].label.toLowerCase()} with its light on, but none with it off.`); mate.lit = t.part; }
  for (const t of things.values()) if (drawable(t.kind)!.lit && !t.lit) throw new Error(`The ${PROPS[t.kind].label.toLowerCase()} needs a second drawing with its light on.`);
  return { things: [...things.values()], notes };
}
/** A lamp that shines throws light on the backdrop, which cannot be cut out cleanly. The same lamp beside it, put out, says where it ends. Null when the two are not alike. */
function inOutline(p: Pixels, lit: number[], out: number[]): { x: number; y: number; width: number; height: number } | null {
  const w = p.width, solid = (i: number) => p.data[i * 4 + 3], foot = (dots: number[]) => { let low = 0; for (const d of dots) if (solid(d) > 150) low = Math.max(low, (d / w) | 0); let l = w, r = 0; for (const d of dots) if (((d / w) | 0) > low - 12 && solid(d) > 150) { l = Math.min(l, d % w); r = Math.max(r, d % w); } return { x: (l + r) / 2, y: low, wide: r - l + 1 }; }, a = foot(out), b = foot(lit), shape = out.filter((d) => solid(d) > 150);
  let best = { k: 1, dx: 0, well: 0 }; for (let k = 0.92; k < 1.081; k += 0.01) for (const dx of [-4, -2, 0, 2, 4]) { let hit = 0, n = 0; for (let j = 0; j < shape.length; j += 7) { const d = shape[j], x = Math.round(b.x + dx + ((d % w) - a.x) * k), y = Math.round(b.y + (((d / w) | 0) - a.y) * k); n++; if (x >= 0 && x < w && y >= 0 && y < p.height && solid(y * w + x) > 150) hit++; } const well = hit / (n || 1) + k * 0.02; if (well > best.well) best = { k, dx, well }; }
  if (best.well < 0.95) return null; const { k, dx } = best, keep = new Uint8Array(w * p.height); for (const d of out) keep[d] = solid(d); let x0 = w, x1 = 0, y0 = p.height, y1 = 0;
  const all = new Uint8Array(w * p.height); for (const d of lit) all[d] = 1; for (let i = 0; i < all.length; i++) { const x = i % w, y = (i / w) | 0, u = Math.round(a.x + (x - b.x - dx) / k), v = Math.round(a.y + (y - b.y) / k), most = all[i] && u >= 0 && u < w && v >= 0 && v < p.height ? keep[v * w + u] : 0; p.data[i * 4 + 3] = Math.min(p.data[i * 4 + 3], most); if (most > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); return { x: x0, y: y0, width: Math.min(w, x1 + 5) - x0, height: Math.min(p.height, y1 + 5) - y0 };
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
