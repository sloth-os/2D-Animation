import type { Pixels } from '../cutout.ts';
import type { Content, Ctx } from '../types.ts';
import { isArm, tall, type Limb, type Rig } from './bones.ts';
import { bend, lay, plainColours, type Sheet } from './draw.ts';
import { follow, mixStance, amplify, poseBetween, solve, stanceAt, stanceOf, stooped, type Act, type Motion, type Stance, type Stoop, type Turned } from './move.ts';
import { brushed, cutParts, inHead, refit, type Part, type Parts } from './parts.ts';
import { paintFace } from './facepaint.ts';
import { alive, blinksNear } from '../face/act.ts';
import { joined, lookAt, lookOf, mixLook, PLAIN, turnPart, type Look } from './look.ts';

export type Puppet = Extract<Content, { type: 'puppet' }>;

/** With a face these acts turn and nod the head, and hardly tip it. */
const TURNS = new Set(['nod', 'no', 'look']);
/** The stance of a puppet at a frame of its layer, before anything set by hand. */
export function stanceFor(c: Puppet, own: number, fps: number, motions: Motion[]): Stance {
  let i = -1; while (i + 1 < c.acts.length && c.acts[i + 1].frame <= own) i++;
  const at = (n: number): Stance => { const a = c.acts[n]; if (!a) return stanceOf('still', 0, c.rig); const t = Math.max(0, own - a.frame) / fps * a.speed, m = motions.find((x) => x.id === a.act); const s = m ? stanceAt(m, t, c.rig) : stanceOf(a.act as Act, t, c.rig); return amplify(c.rig.face && TURNS.has(a.act) ? { ...s, head: s.head * 0.25 } : s, a.strength); };
  let s = at(i); const over = fps * 0.28; if (i > 0 && own - c.acts[i].frame < over) { const k = (own - c.acts[i].frame) / over; s = mixStance(at(i - 1), s, k * k * (3 - 2 * k)); }
  if (c.life > 0 && c.rig.kind === 'figure') { const b = stanceOf('breathe', own / fps, c.rig); s = { ...s, long: s.long * (1 + (b.long - 1) * c.life * 0.8), head: s.head + b.head * c.life * 0.5, x: s.x + b.x * c.life * 0.6 }; } return s;
}
/** Every bone of a puppet at a frame of its layer. */
export function bonesFor(c: Puppet, own: number, fps: number, motions: Motion[], stoop?: Stoop): Turned[] {
  const one = (f: number) => solve(c.rig, stoop ? stooped(stanceFor(c, f, fps, motions), c.rig, stoop) : stanceFor(c, f, fps, motions), poseBetween(c.poses, f)), now = one(own); return c.rig.tails.length ? follow(c.rig, now, one(Math.max(0, own - fps * 0.13)), own / fps, c.life) : now;
}
/** The frame whose drawing is up: with `hold` 2 each drawing stays for two frames, as in drawn animation. */
export const heldFrame = (c: Puppet, own: number) => Math.max(0, Math.floor(own / Math.max(1, c.hold)) * Math.max(1, c.hold));

const cut = new WeakMap<object, Map<string, Parts>>();
/** A drawing cut into its parts. It takes a second the first time, and is kept for as long as the picture is. */
export function partsOf(picture: object, rig: Rig, pixels: () => Pixels): Parts {
  let all = cut.get(picture); if (!all) cut.set(picture, (all = new Map())); const key = JSON.stringify([rig.joints, rig.behind, rig.still, rig.tails.map((t) => [t.base, t.tip]), rig.kind, rig.face?.at, rig.face?.size]); let one = all.get(key);
  if (!one) { if (all.size > 2) all.delete(all.keys().next().value!); one = cutParts(pixels(), { ...rig, dabs: [] }); all.set(key, one); } return one;
}

const fitted = new WeakMap<Parts, { key: string; base: Parts; dabs: string; parts: Parts }>();
/** The parts with their nets fitted to the face and to what the weight brush changed. */
export function fit(cut: Parts, rig: Rig): Parts { if (!rig.face && !rig.dabs?.length) return cut; const key = JSON.stringify(rig.face), dabs = JSON.stringify(rig.dabs), had = fitted.get(cut); if (had?.key === key && had.dabs === dabs) return had.parts; const base = had?.key === key ? had.base : refit(cut, rig), parts = brushed(base, rig.dabs ?? []); fitted.set(cut, { key, base, dabs, parts }); return parts; }

/** The face at a moment: the look, and how a mouth that speaks is open. */
export interface PuppetFace { look: Look; open: number; round: number }
/** What the face does at a frame: what goes with the act, what was set by hand, and the small looks about of something alive. */
export function faceFor(c: Puppet, own: number, fps: number, seed = 0): Look {
  const sec = own / fps, lives = c.life > 0 && !!c.rig.face; let i = -1; while (i + 1 < c.acts.length && c.acts[i + 1].frame <= own) i++;
  const act = (n: number): Look => { const a = c.acts[n]; if (!a || !c.rig.face) return PLAIN; const l = lookOf(a.act, (Math.max(0, own - a.frame) / fps) * a.speed), k = Math.min(1.5, a.strength); return joined(PLAIN, Object.fromEntries(Object.entries(l).map(([q, v]) => [q, q === 'lids' ? 1 + (v - 1) * k : v * k]))); };
  let from = act(i); const over = fps * 0.28; if (i > 0 && own - c.acts[i].frame < over) { const k = (own - c.acts[i].frame) / over; from = mixLook(act(i - 1), from, k * k * (3 - 2 * k)); }
  let l = joined(lookAt(c.looks ?? [], own, c.life > 0), from);
  // The eyes wander off now and then while nobody told them where to look.
  if (lives && !l.x && !l.y) { const beat = Math.floor(sec / 1.9 + seed * 0.31), r = (n: number) => { const v = Math.sin((beat + seed * 7.7) * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); }; if (r(0) > 0.55) l = { ...l, x: (r(1) - 0.5) * 0.7 * Math.min(1, c.life), y: (r(2) - 0.5) * 0.3 * Math.min(1, c.life) }; }
  return alive(l, sec, seed, c.life, false, blinksNear(c.looks, own));
}

type Order = { part: Part; at: Float32Array }[];
/** The parts of a puppet from back to front, with their knots where they are now. */
export function placed(c: Puppet, parts: Parts, bones: Turned[], look: Look, m: readonly number[], down = false): Order {
  const floor: [number, number] | undefined = down ? [Math.max(...parts.parts.map((p) => p.skin[0].y + p.skin[0].h / p.skin[0].k)), tall(c.rig) * 0.06] : undefined;
  const behind = (p: Part) => (p.name.startsWith('tail') ? 0 : (c.rig.behind as string[]).includes(p.name) ? 1 : p.name === 'body' ? 2 : 3), onHead = (tail: number) => { const t = c.rig.tails[tail]; return !!t && !!c.rig.face && inHead(c.rig.face, ...t.base) > 0.5; };
  return fit(parts, c.rig).parts.map((part) => ({ part, at: bend(part, bones, m, turnPart(part, c.rig, look, onHead), floor) })).sort((a, b) => behind(a.part) - behind(b.part));
}
/** Which place of the drawing lies under a place of the bent figure. `only` names the part to look on first. */
export function under(order: Order, x: number, y: number, only?: string): { part: string; at: [number, number] } | null {
  for (const { part, at } of [...order].reverse().sort((a, b) => Number(b.part.name === only) - Number(a.part.name === only))) for (let t = part.tri.length - 3; t >= 0; t -= 3) {
    const [a, b, c] = [part.tri[t], part.tri[t + 1], part.tri[t + 2]], x0 = at[a * 2], y0 = at[a * 2 + 1], ux = at[b * 2] - x0, uy = at[b * 2 + 1] - y0, vx = at[c * 2] - x0, vy = at[c * 2 + 1] - y0, det = ux * vy - vx * uy; if (Math.abs(det) < 1e-9) continue; const p = ((x - x0) * vy - vx * (y - y0)) / det, q = (ux * (y - y0) - (x - x0) * uy) / det; if (p < -1e-6 || q < -1e-6 || p + q > 1.000001) continue;
    const r = part.at, px = r[a * 2] + (r[b * 2] - r[a * 2]) * p + (r[c * 2] - r[a * 2]) * q, py = r[a * 2 + 1] + (r[b * 2 + 1] - r[a * 2 + 1]) * p + (r[c * 2 + 1] - r[a * 2 + 1]) * q, s = part.skin[0], i = (Math.min(s.h - 1, Math.max(0, Math.round(py - s.y))) * s.w + Math.min(s.w - 1, Math.max(0, Math.round(px - s.x)))) * 4 + 3; if (s.data[i] < 60 && part.name !== only) continue; return { part: part.name, at: [px, py] };
  } return null;
}
/** Shows how much each place follows a bone, in the colours from cold to warm, over the figure as it stands. */
export function drawWeights(ctx: Ctx, order: Order, bone: number, part?: string) {
  const STEPS = 8; for (const q of order) { if (part && q.part.name !== part) continue; const { tri, pull, bone: of } = q.part, at = q.at, sets: number[][] = Array.from({ length: STEPS + 1 }, () => []), w = (k: number) => { let s = 0; for (let i = k * 4; i < k * 4 + 4; i++) if (of[i] === bone) s += pull[i]; return s; };
    for (let t = 0; t < tri.length; t += 3) sets[Math.round(((w(tri[t]) + w(tri[t + 1]) + w(tri[t + 2])) / 3) * STEPS)].push(t);
    sets.forEach((list, i) => { if (!list.length) return; ctx.fillStyle = `hsl(${230 - (i / STEPS) * 215} 90% ${46 + (i / STEPS) * 8}% / ${i ? 0.62 : 0.3})`; ctx.beginPath(); for (const t of list) { const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]]; ctx.moveTo(at[a * 2], at[a * 2 + 1]); ctx.lineTo(at[b * 2], at[b * 2 + 1]); ctx.lineTo(at[c * 2], at[c * 2 + 1]); ctx.closePath(); } ctx.fill(); }); }
}

/** Draws a puppet where the context stands. The figure is bent and coloured dot by dot, the same way in a browser and in Node. */
export function drawPuppet(ctx: Ctx, c: Puppet, parts: Parts, bones: Turned[], face: PuppetFace, sheet: (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }, holds: Hold[] = [], down = false) {
  const t = ctx.getTransform(), kx = c.width / c.rig.size[0], ky = c.height / c.rig.size[1], m = [t.a * kx, t.b * kx, t.c * ky, t.d * ky, t.e - (t.a * c.width) / 2 - (t.c * c.height) / 2, t.f - (t.b * c.width) / 2 - (t.d * c.height) / 2], scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); if (scale < 1e-4) return;
  const out: Parameters<typeof compose>[1] = [], first = new Set(holds.filter((h) => !h.limb)), before = () => { for (const h of first) out.push(h); first.clear(); };
  for (const { part, at } of around(placed(c, parts, bones, face.look, m, down), holds)) {
    if (isArm(part.name as Limb) && !c.rig.behind.includes(part.name as Limb)) before(); const mine = holds.filter((h) => h.limb === part.name); for (const h of mine) if (!h.front) out.push(h);
    out.push({ part, at, scale, skin: part.name === 'body' ? paintFace(part, c.rig, { ...face.look, open: Math.max(face.look.open, face.open), round: Math.max(face.look.round, face.round) }) : part.skin }); for (const h of mine) if (h.front) out.push(h);
  }
  before(); compose(ctx, out, sheet);
}
/** Something a figure holds, drawn between its parts: behind the hand of `limb`, or before both arms. */
export interface Hold { limb: Limb | null; front: boolean; /** The arms that hold it change to the other side of the body: behind it, or before it. */ side?: 'behind' | 'before'; draw: () => void }
/** The parts in the order they are drawn, with the arms that hold something on the right side of the body. */
export function around<T extends { part: Part }>(order: T[], holds: Hold[]): T[] {
  if (!holds.some((h) => h.side)) return order; const at = (q: T) => holds.find((h) => h.side && (h.limb ? h.limb === q.part.name : isArm(q.part.name as Limb)))?.side; return [...order.filter((q) => at(q) === 'behind'), ...order.filter((q) => !at(q)), ...order.filter((q) => at(q) === 'before')];
}
interface Laid { part: Part; at: Float32Array; /** Dots of the film for a dot of the part. */ scale: number; skin: Part['skin'] }
/** Lays bent parts over each other, the first at the back, and puts the picture where the context stands. What is held is drawn in its turn. */
export function compose(ctx: Ctx, order: (Laid | Hold)[], sheet: (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }) {
  let run: Laid[] = []; for (const q of order) if ('draw' in q) { press(ctx, run, sheet); run = []; ctx.save(); q.draw(); ctx.restore(); } else run.push(q); press(ctx, run, sheet);
}
function press(ctx: Ctx, order: Laid[], sheet: (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }) {
  const canvas = ctx.canvas as { width: number; height: number } | undefined, cw = canvas?.width ?? 1e5, ch = canvas?.height ?? 1e5;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const { at } of order) for (let i = 0; i < at.length; i += 2) { if (at[i] < x0) x0 = at[i]; if (at[i] > x1) x1 = at[i]; if (at[i + 1] < y0) y0 = at[i + 1]; if (at[i + 1] > y1) y1 = at[i + 1]; }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(cw, Math.ceil(x1)); y1 = Math.min(ch, Math.ceil(y1)); const w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return;
  const own = sheet(w, h), image = own.ctx.createImageData(w, h), to: Sheet = { x: x0, y: y0, w, h, data: image.data as Uint8ClampedArray }; for (const { part, at, scale, skin } of order) lay(to, part, at, scale, skin); plainColours(to);
  own.ctx.putImageData(image, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(own.canvas, x0, y0); ctx.restore();
}
/** Which joint, if any, is at a place of the drawing. */
export function jointAt(rig: Rig, at: readonly [number, number], within = tall(rig) * 0.035) { let best: string | null = null, far = within; for (const [k, p] of Object.entries(rig.joints)) { const d = Math.hypot(p[0] - at[0], p[1] - at[1]); if (d < far) { far = d; best = k; } } return best; }
