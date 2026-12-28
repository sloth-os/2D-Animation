import { cutOut, type Pixels } from '../engine/cutout.ts';
import { clamp } from '../engine/anim.ts';
import { boneSizes } from '../engine/character.ts';
import { HEADS, type Drawn, type DrawnPart } from '../engine/drawn.ts';
import { rowsOf } from '../engine/rig/set.ts';
import type { Look } from '../engine/types.ts';
import { figures, hasBackdrop, isPlain, onlyFigure } from './rigging.ts';
import { inRows, type Bench } from './setting.ts';

const clean = (v: number) => Math.round(v * 1e5) / 1e5;
/** Cuts a sheet of eight heads and a sheet with a body, an arm and a leg apart, and fits them to the bones of the built-in puppet. */
export async function makeDrawn(b: Bench, name: string, look: Look, sheets: { heads: string; parts: string }): Promise<{ drawn: Drawn; notes: string[] }> {
  const notes: string[] = [], bones = boneSizes(look), read = async (id: string, count: number, what: string) => {
    const pixels = await b.rigging.pixels(id); if (hasBackdrop(pixels)) { if (!isPlain(pixels)) throw new Error(`The sheet with the ${what} has no plain backdrop, so nothing can be cut out of it. Have it drawn again.`); cutOut(pixels); }
    const all = inRows(figures(pixels), pixels.width); if (all.length !== count) throw new Error(`The sheet with the ${what} holds ${all.length} drawings that stand apart, and it needs ${count}. Have it drawn again, with wide clear gaps.`); return { pixels, all };
  };
  const cut = async (id: string, s: Awaited<ReturnType<typeof read>>, n: number, part: string, dark = 1) => { const made = await b.repaint(id, `${name}, ${part}`, (p) => { p.data.set(s.pixels.data); if (dark < 1) for (let i = 0; i < p.data.length; i += 4) { p.data[i] *= dark; p.data[i + 1] *= dark; p.data[i + 2] *= dark; } return onlyFigure(p, s.all[n]); }), pixels: Pixels = await b.rigging.pixels(made.id); return { id: made.id, pixels, rows: rowsOf(pixels) }; };
  type Cut = Awaited<ReturnType<typeof cut>>;
  /** The middle and the usual width of a drawing between two heights, given as shares of it. */
  const span = ({ rows: { l, r, top, low } }: Cut, from: number, to: number) => { const all: [number, number][] = []; for (let y = Math.round(top + (low - top) * from); y <= top + (low - top) * to; y++) if (l[y] >= 0) all.push([(l[y] + r[y]) / 2, r[y] - l[y] + 1]); const mid = (k: 0 | 1) => all.map((q) => q[k]).sort((a, z) => a - z)[all.length >> 1] ?? 1; return { x: mid(0), wide: mid(1) }; };
  const part = (c: Cut, at: [number, number], scale: [number, number]): DrawnPart => ({ assetId: c.id, size: [c.pixels.width, c.pixels.height], at: [clean(at[0]), clean(at[1])], scale: [clean(scale[0]), clean(scale[1])] });

  const faces = await read(sheets.heads, HEADS.length, 'heads'), limbs = await read(sheets.parts, 3, 'body, arm and leg');
  const heads = {} as Drawn['heads']; let size = 0;
  for (const [i, n] of HEADS.entries()) {
    // All heads of a sheet are one size. The lower half has no ears, and tells how large it is.
    const c = await cut(sheets.heads, faces, i, `head ${n.replace('_', ' ')}`), low = span(c, 0.62, 0.86); size ||= 120 / low.wide; heads[n] = part(c, [low.x, c.rows.low], [size, size]); heads[n]!.at[1] = clean(c.rows.low - 5 / size);
    if (Math.abs(low.wide * size - 120) > 22) notes.push(`The head "${n}" has another size than the others.`);
  }
  // Which is which: the body is the widest for its height, and the leg has a foot that sticks out.
  const three = [0, 1, 2].map((i) => limbs.all[i]), shape = three.map((dots) => { let l = 1e9, r = 0, t = 1e9, z = 0; for (const d of dots) { const x = d % limbs.pixels.width, y = (d / limbs.pixels.width) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); z = Math.max(z, y); } return dots.length / (z + 1 - t) ** 2; }), at = shape.indexOf(Math.max(...shape)), rest = [0, 1, 2].filter((i) => i !== at);
  const pair = [await cut(sheets.parts, limbs, rest[0], 'arm'), await cut(sheets.parts, limbs, rest[1], 'leg')], body = await cut(sheets.parts, limbs, at, 'body'), [arm, leg] = pair, hip = span(body, 0.75, 0.95), broad = span(body, 0.12, 0.6);
  const by = (bones.trunk + 16) / (body.rows.low - body.rows.top + 1), bx = clamp(by, (bones.wide * 66) / broad.wide, (bones.wide * 84) / broad.wide); if (Math.max(bx / by, by / bx) > 1.35) notes.push('The body was drawn in other proportions than its build has, and is stretched.');
  const limb = (c: Cut, over: number, length: number, past: number, most: number): DrawnPart => { const k = (over + length + past) / (c.rows.low - c.rows.top + 1), { x, wide } = span(c, 0.1, 0.55); return part(c, [x, c.rows.top + over / k], [clamp(k, 0, most / wide), k]); };
  const near = { arm: limb(arm, 12, bones.arm, 15, 40 * bones.wide), leg: limb(leg, 14, bones.leg, 11, 38 * bones.wide) };
  const far = { arm: (await cut(sheets.parts, limbs, rest[0], 'far arm', 0.84)).id, leg: (await cut(sheets.parts, limbs, rest[1], 'far leg', 0.84)).id };
  return { drawn: { heads, body: part(body, [(hip.x + broad.x) / 2, body.rows.top + (bones.trunk + 6) / by], [bx, by]), ...near, farArm: { ...structuredClone(near.arm), assetId: far.arm }, farLeg: { ...structuredClone(near.leg), assetId: far.leg } }, notes };
}

/** What a picture model is asked for, so that the sheets can be cut apart and fitted. */
export function sheetPrompts(c: { name: string; description: string; look: Look }, style: string) {
  const l = c.look, green = [l.skin, l.top, l.bottom, l.shoes, l.hair].some((v) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)); return g > r + 14 && g > b + 14; }), back = green ? 'pure magenta background (#FF00FF)' : 'pure green background (#00FF00)';
  const who = `${c.name}, ${l.species === 'person' ? '' : `a ${l.species} that stands upright like a person, `}${c.description}`, line = `${style ? `${style} ` : ''}Flat colours and thin dark outlines, like the world in Picture 1, whose drawing style it shares. Nothing of the place in Picture 1 is shown.`;
  const plain = `on one perfectly even, flat, ${back} with nothing else on it: no floor, no shadow, no frame, no writing, no numbers`;
  return {
    heads: `Eight heads of the same character for a cut-out animation: ${who}. They are drawn ${plain}, in two rows of four, all exactly the same size and upright, with wide clear gaps between them, so that none touches another or the edge. Only heads: each is whole, with everything that belongs on top of it, and ends cleanly at its bottom where the neck would begin, with no neck, no collar and no shoulders. All eight look three-quarters to the RIGHT of the picture. Only the faces differ. Top row: 1. calm, eyes open, mouth shut. 2. the same calm face in the middle of a word, eyes open, mouth half open. 3. happy, a broad smile with the mouth shut, eyes open. 4. the same happy face speaking, mouth wide open. Bottom row: 5. sad, brows up in the middle, mouth shut with its corners down. 6. the same sad face in the middle of a word, mouth half open. 7. amazed, eyes wide open, mouth a small round o. 8. calm, both eyes shut, mouth shut. ${line}`,
    parts: `Picture 2 shows the heads of one character: ${who}. Draw three parts of a jointed cut-out paper puppet of the same character, in the same colours and line, ${plain}. The three stand side by side in one row, upright, all about equally tall and nearly as tall as the picture, with very wide clear gaps between them. 1. Left: the BODY from the collar to the hips with its clothes, seen three-quarters to the RIGHT of the picture, with NO HEAD, NO NECK, NO ARMS, NO SLEEVES AND NO LEGS: smooth and closed at the shoulders and at the bottom, with no holes, no cuts and no stumps. 2. Middle: ONE ARM by itself with its sleeve, hanging exactly straight down and not bent, with a smooth round shoulder at the top and the relaxed hand at the bottom, its fingers pointing down. 3. Right: ONE LEG by itself with trousers and shoe, exactly straight and upright, seen from the side, with a smooth round top and the foot pointing to the RIGHT. ${line}`,
  };
}
