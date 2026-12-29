import type { Draft } from 'immer';
import { TREATMENTS } from '../engine/action.ts';
import { sample } from '../engine/anim.ts';
import { newLayer, newScene } from '../engine/defaults.ts';
import { holderOf } from '../engine/hold.ts';
import { mixer } from '../engine/motion/theme.ts';
import { groupOf, isShown, localMatrix, renderScene, type Resources } from '../engine/render.ts';
import type { Asset, Blend, Layer, Project, Scene } from '../engine/types.ts';
import { swapAsset } from '../state/swap.ts';
import type { Dots, Psd } from './read.ts';
import { markOfDots, pieces, type Piece } from './sheets.ts';
import { trimmed, writePsd, type Sheet } from './write.ts';

/** The layers of a scene that have a picture of their own. A group has none beside its layers. What somebody holds is drawn with them, and a change of the whole picture is no layer. */
export const plates = (s: Scene, frame?: number): Layer[] => s.layers.filter((l) => l.content.type !== 'group' && !(l.content.type === 'prop' && TREATMENTS.includes(l.content.kind)) && (frame === undefined || (isShown({ ...l, visible: true }, frame) && !(l.held && holderOf(s, l, frame)))));

/** Whether every group a layer is in is shown. */
const seen = (s: Scene, l: Layer): boolean => { const g = groupOf(s, l); return !g || (g.visible && seen(s, g)); };
/** One moment of a scene as a Photoshop file: every layer by itself, as the camera sees it. Videos have to be at their moment already. */
export function scenePsd(p: Project, index: number, frame: number, res: Resources, height = p.height): Uint8Array {
  const s = p.scenes[index], scale = height / p.height, w = Math.round(p.width * scale), h = Math.round(p.height * scale), draw = (only?: { layer: string; bare: boolean }): Dots => { const c = res.createCanvas(w, h); renderScene(c.ctx, p, index, frame, res, { scale, transparent: !!only, captions: false, only }); return c.ctx.getImageData(0, 0, w, h); };
  const solid = (color: string): Dots => { const c = res.createCanvas(w, h); c.ctx.fillStyle = color; c.ctx.fillRect(0, 0, w, h); return c.ctx.getImageData(0, 0, w, h); };
  const sheets: Sheet[] = [{ name: 'Paper', dots: solid(mixer(p, s)(s.background)) }]; for (const l of plates(s, frame)) { const t = trimmed(draw({ layer: l.id, bare: true })); if (t) sheets.push({ name: l.name, visible: l.visible && seen(s, l), opacity: sample(l.transform.opacity, frame), blend: l.blend, ...t }); }
  return writePsd({ width: w, height: h, sheets, whole: draw() });
}

/** Puts the picture of a piece where the material lies. The film gets it only once all of them are there. */
export type Keep = (piece: Piece, sheet: NonNullable<Asset['sheet']>) => Promise<Asset>;
export interface Brought { scene?: string; placed: number; changed: string[]; fresh: string[]; gone: string[]; same: number; odd: string[] }
/** Which pieces of a file the film holds already. The pieces of a file are found again by its name. */
export const known = (p: Project, file: string) => p.assets.filter((a) => a.sheet?.file === file);
const middle = (b: readonly number[]) => [b[0] + b[2] / 2, b[1] + b[3] / 2];
/** Put the pieces of a layered file into the film: as a scene, or, when the film has pieces of this file already, only what the artist changed. Movement, order and names in the film stay. */
export async function bringPsd(doc: Psd, o: { file: string; name: string; how?: 'layers' | 'groups'; into?: string | null; film: () => Project; update: (label: string, fn: (d: Draft<Project>) => void) => void; keep: Keep }): Promise<Brought> {
  const old = known(o.film(), o.file), how = o.how ?? (old.length && !old.some((a) => a.sheet!.path.includes('/')) && doc.nodes.some((n) => n.children) ? 'groups' : 'layers'), { pieces: list, odd } = pieces(doc, how); if (!list.length) throw new Error('There is nothing to see in this file.');
  const fit = (p: Project) => Math.min(p.width / doc.width, p.height / doc.height), made: { piece: Piece; asset: Asset }[] = [], out: Brought = { placed: 0, changed: [], fresh: [], gone: [], same: 0, odd };
  for (const piece of list) { const mark = markOfDots(piece.dots), had = old.find((a) => a.sheet!.path === piece.path), box: [number, number, number, number] = [piece.x, piece.y, piece.dots.width, piece.dots.height]; if (had && had.sheet!.mark === mark && had.sheet!.box.join() === box.join()) { out.same++; continue; } made.push({ piece, asset: await o.keep(piece, { file: o.file, path: piece.path, box, of: [doc.width, doc.height], mark }) }); }
  const layer = (d: Pick<Project, 'width' | 'height'>, { piece: q, asset }: (typeof made)[number], k: number) => { const l = newLayer(q.name, { type: 'image', assetId: asset.id, width: Math.max(1, q.dots.width * k), height: Math.max(1, q.dots.height * k) }, d.width / 2 + (q.x + q.dots.width / 2 - doc.width / 2) * k, d.height / 2 + (q.y + q.dots.height / 2 - doc.height / 2) * k, { visible: q.visible, blend: q.blend as Blend }); l.transform.opacity.value = Math.round(q.opacity * 100) / 100; return l; };
  if (!old.length) {
    let id = o.into ?? null; o.update(`Bring in ${o.name}`, (d) => { let s = d.scenes.find((x) => x.id === id); if (!s) { d.scenes.push(newScene(d, { name: o.name })); s = d.scenes.at(-1)!; id = s.id; } for (const m of made) d.assets.push(m.asset); const k = fit(d as Project); for (const m of made) s.layers.push(layer(d as Project, m, k) as Draft<Layer>); }); return { ...out, scene: id!, placed: made.length, fresh: made.map((m) => m.piece.name) };
  }
  o.update(`New version of ${o.name}`, (d) => {
    for (const m of made) {
      const was = old.find((a) => a.sheet!.path === m.piece.path); if (was) {
        out.changed.push(m.piece.name); const a = was.sheet!, b = m.asset.sheet!, move = [middle(b.box)[0] / b.of[0] - middle(a.box)[0] / a.of[0], middle(b.box)[1] / b.of[1] - middle(a.box)[1] / a.of[1]];
        for (const s of d.scenes) for (const l of s.layers) if (l.content.type === 'image' && l.content.assetId === was.id) {
          // One dot of the file is as large in the film as before, and what did not move in the file does not move in the film.
          const c = l.content, kx = c.width / (a.box[2] / a.of[0]), ky = c.height / (a.box[3] / a.of[1]), [ma, mb, mc, md] = localMatrix(l as Layer, 0), dx = move[0] * kx, dy = move[1] * ky, go = [ma * dx + mc * dy, mb * dx + md * dy]; c.width = Math.max(1, (b.box[2] / b.of[0]) * kx); c.height = Math.max(1, (b.box[3] / b.of[1]) * ky); c.assetId = m.asset.id; for (const [i, axis] of (['x', 'y'] as const).entries()) { l.transform[axis].value += go[i]; for (const k of l.transform[axis].keys) k.value += go[i]; }
        }
        swapAsset(d, was, m.asset); continue;
      }
      out.fresh.push(m.piece.name); d.assets.push(m.asset); const at = list.indexOf(m.piece), uses = (s: Draft<Scene>, path: string) => s.layers.findIndex((l) => l.content.type === 'image' && d.assets.find((a) => a.id === (l.content as { assetId: string }).assetId)?.sheet?.path === path), s = d.scenes.find((x) => list.some((q) => q !== m.piece && uses(x, q.path) >= 0)); if (!s) continue;
      let i = -1; for (let j = at - 1; j >= 0 && i < 0; j--) i = uses(s, list[j].path); if (i < 0) { for (let j = at + 1; j < list.length && i < 0; j++) i = uses(s, list[j].path); i -= 1; } s.layers.splice(i + 1, 0, layer(d as Project, m, fit(d as Project)) as Draft<Layer>); out.placed++;
    }
  });
  out.gone = old.filter((a) => !list.some((q) => q.path === a.sheet!.path)).map((a) => a.name); return out;
}
/** What came of it, in a sentence. */
export function told(b: Brought, file: string): string {
  const n = (k: number, what: string) => `${k} ${what}${k === 1 ? '' : 's'}`, parts = b.scene ? [`${n(b.placed, 'layer')} from ${file}`] : [b.changed.length || b.fresh.length ? '' : `Nothing in ${file} is new`, b.changed.length ? `${n(b.changed.length, 'layer')} of ${file} ${b.changed.length === 1 ? 'has' : 'have'} a new picture` : '', b.fresh.length ? `${n(b.fresh.length, 'layer')} came in new` : '', b.gone.length ? `${b.gone.slice(0, 3).join(', ')} ${b.gone.length === 1 ? 'is' : 'are'} no longer in the file, and ${b.gone.length === 1 ? 'stays' : 'stay'} in the film` : ''].filter(Boolean);
  return `${parts.join('. ')}.${b.odd.length ? ` To look at: ${b.odd.slice(0, 3).join('; ')}${b.odd.length > 3 ? `, and ${b.odd.length - 3} more` : ''}.` : ''}`;
}
