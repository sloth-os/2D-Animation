import { clamp } from './anim.ts';
import { alpha } from './motion/theme.ts';
import { PROPS } from './props.ts';
import type { Content, Ctx, Project } from './types.ts';

/**
 * Things of the prop box that somebody has drawn: a chair, a present, a lamp. The film keeps one drawing for each kind and its colours,
 * and it fills the same box as the built-in one. So whatever holds it, sits on it, or lights it and puts it out goes on as before.
 */
type Prop = Extract<Content, { type: 'prop' }>;
/** A picture and the place it takes: left, top, width and height in parts of the box, counted from its middle. */
export interface ThingPart { assetId: string; box: [number, number, number, number] }
export interface DrawnThing { kind: string; colors: string[]; look: ThingPart; /** The same thing with its light on. For a fire, the flame by itself. */ lit?: ThingPart }

interface Drawable {
  /** What the picture model is told, after the colours. */ say: string;
  /** What the built-in one fills: left, top, right and bottom, in parts of the box from its middle. */ box: [number, number, number, number];
  /** How far down people sit on it. */ seat?: number;
  lit?: { say: string; out: string; box: [number, number, number, number]; /** Where the light is, and how far it reaches in widths of the box. */ at: [number, number]; far: number; /** Which of its colours is the light. */ color: number };
}
const ALL: [number, number, number, number] = [-0.5, -0.5, 0.5, 0.5];
/** What can be drawn. Things that move by themselves, like a bird or a flag, stay with the code. */
export const DRAWABLE: Record<string, Drawable> = {
  gift: { say: 'a wrapped present seen from the front, a cube with a flat lid and a large ribbon bow on top', box: [-0.48, -0.47, 0.48, 0.5] },
  chair: { say: 'an empty wooden chair seen exactly from the side, its upright back at the LEFT and its flat seat reaching to the RIGHT, the seat exactly halfway up, one leg at each end', box: [-0.45, -0.5, 0.45, 0.5], seat: 0.02 },
  table: { say: 'an empty table seen exactly from the side, with a flat level top and nothing on it', box: [-0.5, -0.46, 0.5, 0.5] },
  bed: { say: 'an empty made bed seen exactly from the side, its pillow at the LEFT', box: ALL },
  rock: { say: 'a large rock, broader than high, with a broad flat top to sit on and a level bottom', box: ALL },
  fence: { say: 'a straight piece of a low fence seen from the front', box: ALL },
  mug: { say: 'a mug seen from the side, its handle at the RIGHT', box: [-0.46, -0.36, 0.46, 0.47] },
  book: { say: 'an open book seen from the front, standing upright, its pages blank', box: [-0.5, -0.45, 0.5, 0.5] },
  letter: { say: 'the back of ONE closed envelope, seen flat from the front, one and a half times as wide as high, its flap closed with a round wax seal, with no writing on it', box: [-0.48, -0.46, 0.48, 0.46] },
  basket: { say: 'a round wicker basket seen from the side, filled with loaves of bread, with one high arched handle to carry it by at its very top', box: [-0.46, -0.33, 0.46, 0.48] },
  candy_cane: { say: 'a candy cane, upright, its hook bent to the LEFT', box: [-0.36, -0.5, 0.36, 0.47] },
  umbrella: { say: 'an open umbrella, upright, seen from the side, its thin handle straight down from the middle', box: [-0.47, -0.47, 0.47, 0.48] },
  tree: { say: 'a whole broad-leaved tree with its trunk, without ground', box: ALL }, pine: { say: 'a whole pine tree with a short trunk, without ground', box: ALL }, bush: { say: 'a round bush without ground', box: ALL },
  house: { say: 'a small whole house seen from the front, with a pointed roof, a door and windows, without ground', box: [-0.48, -0.5, 0.48, 0.5] },
  floor_lamp: { say: 'a floor lamp for a room, upright: a round foot, a thin post and a cloth shade on top', box: [-0.42, -0.47, 0.42, 0.5], lit: { say: 'switched ON: the shade is warm and bright from inside', out: 'switched OFF: the shade is dull', box: [-0.42, -0.47, 0.42, 0.5], at: [0, -0.36], far: 1.9, color: 1 } },
  street_lamp: { say: 'a street lamp, upright: a slim iron post with one glass lamp on top', box: [-0.4, -0.5, 0.4, 0.5], lit: { say: 'switched ON: its glass is warm and bright', out: 'switched OFF: its glass is grey', box: [-0.4, -0.5, 0.4, 0.5], at: [0, -0.4], far: 1.8, color: 0 } },
  lantern: { say: 'a hand lantern, upright, with a ring to hold it by at its very top', box: [-0.43, -0.46, 0.43, 0.48], lit: { say: 'LIT: a small flame inside, its glass warm and bright', out: 'NOT LIT: no flame inside, its glass grey', box: [-0.43, -0.46, 0.43, 0.48], at: [0, 0.16], far: 1.6, color: 1 } },
  campfire: { say: 'the wood of a campfire', box: [-0.48, 0.2, 0.48, 0.52], lit: { say: 'ONE CAMPFIRE FLAME alone, without any wood under it: orange outside and yellow inside, with pointed tongues, as high as it is wide or a little higher', out: 'ONLY A LOW HEAP OF CROSSED LOGS, twice as wide as high, with no fire and no smoke', box: [-0.33, -0.52, 0.33, 0.42], at: [0, 0.08], far: 1.15, color: 1 } },
};
const own = (kind: string) => (kind === 'lamp' ? 'street_lamp' : kind);
export const drawable = (kind: string): Drawable | undefined => (Object.hasOwn(DRAWABLE, own(kind)) ? DRAWABLE[own(kind)] : undefined);
export const colorsOf = (c: { kind: string; colors: string[] }) => PROPS[c.kind].colors.map((v, i) => (c.colors[i] || v).toLowerCase());
/** Things of one kind in the same colours are the same thing, wherever they are. */
export const thingKey = (c: { kind: string; colors: string[] }) => `${own(c.kind)} ${colorsOf(c).join(' ')}`;
/** The drawing that a thing in the film shows: that of its own colours, or else another of its kind. */
export function drawnThing(p: Pick<Project, 'things'>, c: { kind: string; colors: string[] }): DrawnThing | undefined {
  if (!p.things?.length || !PROPS[c.kind]) return undefined; const all = p.things.filter((t) => own(t.kind) === own(c.kind)); return all.length < 2 ? all[0] : (all.find((t) => thingKey(t) === thingKey(c)) ?? all[0]);
}
/** What stands about in the film and has no drawing yet, each thing once, with the names it goes by. */
export function undrawn(p: Project): { kind: string; colors: string[]; names: string[] }[] {
  const all = new Map<string, { kind: string; colors: string[]; names: string[] }>(), has = new Set((p.things ?? []).map(thingKey));
  for (const s of p.scenes) for (const l of s.layers) { const c = l.content; if (c.type !== 'prop' || !l.visible || !drawable(c.kind)) continue; const key = thingKey(c); if (has.has(key)) continue; const q = all.get(key) ?? { kind: own(c.kind), colors: colorsOf(c), names: [] }; if (!q.names.includes(l.name)) q.names.push(l.name); all.set(key, q); }
  return [...all.values()];
}

/** Draws a drawn thing into its box of `w` by `h`. False when its picture is not there, so that the built-in one can stand in. */
export function drawThing(ctx: Ctx, d: DrawnThing, c: Prop, image: (id: string, across?: number) => CanvasImageSource | null, now: { t: number; on: number; seed: number; tint: (color: string) => string }): boolean {
  const { width: w, height: h } = c, m = ctx.getTransform?.(), k = m ? Math.hypot(m.a, m.b) : 1, light = drawable(d.kind)?.lit, { t, on } = now;
  const get = (q: ThingPart) => image(q.assetId, q.box[2] * w * k), put = (q: ThingPart, im: CanvasImageSource) => ctx.drawImage(im, q.box[0] * w, q.box[1] * h, q.box[2] * w, q.box[3] * h);
  const look = get(d.look), lit = d.lit && get(d.lit); if (!look || (d.lit && !lit)) return false;
  if (light && on > 0.01) {
    const [x, y] = [light.at[0] * w, light.at[1] * h], far = light.far * Math.min(w, h) * (1 + Math.sin(t * 9 + now.seed) * 0.02 + Math.sin(t * 23) * 0.012), shine = now.tint(colorsOf(c)[light.color]), g = ctx.createRadialGradient(x, y, 0, x, y, far);
    for (const [at, a] of [[0, 0.5], [0.4, 0.2], [1, 0]]) g.addColorStop(at, alpha(shine, a * on)); ctx.save(); ctx.fillStyle = g; ctx.fillRect(x - far, y - far, far * 2, far * 2); ctx.restore();
  }
  if (own(d.kind) === 'campfire') { if (lit && on > 0.02) flame(ctx, d.lit!, lit, w, h, t, on, now.seed); put(d.look, look); return true; }
  if (!lit || on < 0.99) put(d.look, look); if (lit && on > 0.01) { ctx.save(); ctx.globalAlpha *= on; put(d.lit!, lit); ctx.restore(); } return true;
}
/** A flame stands on its foot and licks upwards: the higher, the more it sways. */
function flame(ctx: Ctx, q: ThingPart, im: CanvasImageSource, w: number, h: number, t: number, on: number, seed: number) {
  const [x, y, a, b] = [q.box[0] * w, q.box[1] * h, q.box[2] * w, q.box[3] * h], foot = y + b, { width: iw, height: ih } = im as unknown as { width: number; height: number }, n = 28, tall = b * clamp(on, 0, 1) * (1 + Math.sin(t * 8.3 + seed) * 0.05 + Math.sin(t * 13.7) * 0.035), wide = a * (0.55 + 0.45 * on);
  for (let i = 0; i < n; i++) { const up = 1 - (i + 0.5) / n, off = a * up ** 1.4 * (Math.sin(t * 6.1 - up * 4.2 + seed) * 0.075 + Math.sin(t * 10.7 - up * 7) * 0.04), slim = 1 + Math.sin(t * 9.3 - up * 6) * 0.05 * up, top = (i / n) * ih, more = Math.min(ih - top, ih / n + 1); ctx.drawImage(im, 0, top, iw, more, x + a / 2 - (wide * slim) / 2 + off, foot - tall * (1 - i / n), wide * slim, (tall * more) / ih + 0.4); }
}
