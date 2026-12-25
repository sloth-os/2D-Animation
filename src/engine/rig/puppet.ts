import { clamp } from '../anim.ts';
import type { Pixels } from '../cutout.ts';
import type { Content, Ctx } from '../types.ts';
import { tall, type Rig } from './bones.ts';
import { bend, lay, plainColours, type Sheet } from './draw.ts';
import { follow, mixStance, amplify, poseBetween, solve, stanceAt, stanceOf, type Act, type Motion, type Stance, type Turned } from './move.ts';
import { cutParts, type Part, type Parts, type Skin } from './parts.ts';

export type Puppet = Extract<Content, { type: 'puppet' }>;

/** The stance of a puppet at a frame of its layer, before anything set by hand. */
export function stanceFor(c: Puppet, own: number, fps: number, motions: Motion[]): Stance {
  let i = -1; while (i + 1 < c.acts.length && c.acts[i + 1].frame <= own) i++;
  const at = (n: number): Stance => { const a = c.acts[n]; if (!a) return stanceOf('still', 0, c.rig); const t = Math.max(0, own - a.frame) / fps * a.speed, m = motions.find((x) => x.id === a.act); return amplify(m ? stanceAt(m, t, c.rig) : stanceOf(a.act as Act, t, c.rig), a.strength); };
  let s = at(i); const over = fps * 0.28; if (i > 0 && own - c.acts[i].frame < over) { const k = (own - c.acts[i].frame) / over; s = mixStance(at(i - 1), s, k * k * (3 - 2 * k)); }
  if (c.life > 0 && c.rig.kind === 'figure') { const b = stanceOf('breathe', own / fps, c.rig); s = { ...s, long: s.long * (1 + (b.long - 1) * c.life * 0.8), head: s.head + b.head * c.life * 0.5, x: s.x + b.x * c.life * 0.6 }; } return s;
}
/** Every bone of a puppet at a frame of its layer. */
export function bonesFor(c: Puppet, own: number, fps: number, motions: Motion[]): Turned[] {
  const one = (f: number) => solve(c.rig, stanceFor(c, f, fps, motions), poseBetween(c.poses, f)), now = one(own); return c.rig.tails.length ? follow(c.rig, now, one(Math.max(0, own - fps * 0.13)), own / fps, c.life) : now;
}
/** The frame whose drawing is up: with `hold` 2 each drawing stays for two frames, as in drawn animation. */
export const heldFrame = (c: Puppet, own: number) => Math.max(0, Math.floor(own / Math.max(1, c.hold)) * Math.max(1, c.hold));

const cut = new WeakMap<object, Map<string, Parts>>();
/** A drawing cut into its parts. It takes a second the first time, and is kept for as long as the picture is. */
export function partsOf(picture: object, rig: Rig, pixels: () => Pixels): Parts {
  let all = cut.get(picture); if (!all) cut.set(picture, (all = new Map())); const key = JSON.stringify([rig.joints, rig.behind, rig.still, rig.tails.map((t) => [t.base, t.tip]), rig.kind]); let one = all.get(key);
  if (!one) { if (all.size > 2) all.delete(all.keys().next().value!); one = cutParts(pixels(), rig); all.set(key, one); } return one;
}

/** The face at a moment: how far the eyes are shut, and how far and how round the mouth is open. */
export interface PuppetFace { shut: number; open: number; round: number }
/** Eyes that shut and a mouth that speaks, painted into a copy of the body's picture. */
function faced(body: Part, rig: Rig, f: PuppetFace): Skin[] {
  const shut = rig.eyes.length ? Math.round(f.shut * 3) / 3 : 0, open = rig.mouth ? Math.round(clamp(f.open, 0, 1) * 5) / 5 : 0, round = Math.round(f.round * 2) / 2; if (!shut && !open) return body.skin;
  const store = body as Part & { faces?: Map<string, Skin[]> }, key = `${shut} ${open} ${round} ${JSON.stringify([rig.eyes, rig.mouth])}`, had = (store.faces ??= new Map()).get(key); if (had) return had;
  const skins = body.skin.map((s) => {
    const data = new Uint8ClampedArray(s.data), at = (x: number, y: number) => [(x - s.x) * s.k, (y - s.y) * s.k];
    if (shut) for (const e of rig.eyes) {
      // The eye is pressed flat: the fur or skin above and below it comes with it.
      const [cx, cy] = at(...e.at), rx = e.size * 1.5 * s.k, ry = e.size * 1.45 * s.k; for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(s.h - 1, cy + ry); y++) for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(s.w - 1, cx + rx); x++) { const q = ((x - cx) / rx) ** 2, edge = Math.sqrt(Math.max(0, 1 - q)) * ry, v = y - cy; if (edge < 1 || Math.abs(v) > edge) continue; const u = Math.abs(v) / edge, flat = 0.06 + 0.94 * (1 - shut), from = u < flat * 0.7 ? (u / flat) * 1 : 0.7 + ((u - flat * 0.7) / (1 - flat * 0.7)) * 0.3, sy = clamp(cy + Math.sign(v) * from * edge, 0, s.h - 1.001), y0 = sy | 0, g = sy - y0; for (let c = 0; c < 4; c++) data[(y * s.w + x) * 4 + c] = s.data[(y0 * s.w + x) * 4 + c] * (1 - g) + s.data[((y0 + 1) * s.w + x) * 4 + c] * g; }
    }
    if (open && rig.mouth) {
      const m = rig.mouth, [cx, cy] = at(...m.at), rx = m.size * (0.62 - 0.24 * round) * s.k, ry = m.size * (0.1 + 0.42 * open + 0.1 * round * open) * s.k, line = Math.max(0.8 * s.k, m.size * 0.07 * s.k), my = cy + ry * 0.7;
      for (let y = Math.max(0, Math.floor(my - ry - line * 2)); y <= Math.min(s.h - 1, my + ry + line * 2); y++) for (let x = Math.max(0, Math.floor(cx - rx - line * 2)); x <= Math.min(s.w - 1, cx + rx + line * 2); x++) { const v = (y - my) / ry, d = (Math.hypot((x - cx) / rx, v < 0 ? v * 1.25 : v) - 1) * Math.min(rx, ry), a = clamp(0.5 - (d - line), 0, 1), i = (y * s.w + x) * 4; if (a <= 0 || !data[i + 3]) continue; const inner = clamp(0.5 - d, 0, 1), tongue = clamp((v - 0.35) * 3, 0, 1) * inner, c = [40 + 62 * inner + 98 * tongue, 26 - 2 * inner + 66 * tongue, 34 - 2 * inner + 62 * tongue]; for (let q = 0; q < 3; q++) data[i + q] = data[i + q] * (1 - a) + (c[q] * a * data[i + 3]) / 255; }
    }
    return { ...s, data };
  });
  if (store.faces!.size > 24) store.faces!.clear(); store.faces!.set(key, skins); return skins;
}

/** Draws a puppet where the context stands. The figure is bent and coloured dot by dot, the same way in a browser and in Node. */
export function drawPuppet(ctx: Ctx, c: Puppet, parts: Parts, bones: Turned[], face: PuppetFace, sheet: (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }) {
  const t = ctx.getTransform(), kx = c.width / c.rig.size[0], ky = c.height / c.rig.size[1], m = [t.a * kx, t.b * kx, t.c * ky, t.d * ky, t.e - (t.a * c.width) / 2 - (t.c * c.height) / 2, t.f - (t.b * c.width) / 2 - (t.d * c.height) / 2], scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); if (scale < 1e-4) return;
  const canvas = ctx.canvas as { width: number; height: number } | undefined, cw = canvas?.width ?? 1e5, ch = canvas?.height ?? 1e5, behind = (p: Part) => (p.name.startsWith('tail') ? 0 : (c.rig.behind as string[]).includes(p.name) ? 1 : p.name === 'body' ? 2 : 3), order = parts.parts.map((part) => ({ part, at: bend(part, bones, m) })).sort((a, b) => behind(a.part) - behind(b.part));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const { at } of order) for (let i = 0; i < at.length; i += 2) { if (at[i] < x0) x0 = at[i]; if (at[i] > x1) x1 = at[i]; if (at[i + 1] < y0) y0 = at[i + 1]; if (at[i + 1] > y1) y1 = at[i + 1]; }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(cw, Math.ceil(x1)); y1 = Math.min(ch, Math.ceil(y1)); const w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return;
  const own = sheet(w, h), image = own.ctx.createImageData(w, h), to: Sheet = { x: x0, y: y0, w, h, data: image.data as Uint8ClampedArray }; for (const { part, at } of order) lay(to, part, at, scale, part.name === 'body' ? faced(part, c.rig, face) : part.skin); plainColours(to);
  own.ctx.putImageData(image, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(own.canvas, x0, y0); ctx.restore();
}
/** Which joint, if any, is at a place of the drawing. */
export function jointAt(rig: Rig, at: readonly [number, number], within = tall(rig) * 0.035) { let best: string | null = null, far = within; for (const [k, p] of Object.entries(rig.joints)) { const d = Math.hypot(p[0] - at[0], p[1] - at[1]); if (d < far) { far = d; best = k; } } return best; }
