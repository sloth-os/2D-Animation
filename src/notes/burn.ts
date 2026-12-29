import { locate, spans } from '../engine/film.ts';
import type { Project } from '../engine/types.ts';
import { oneHour, rateOf, toTimecode } from '../deliver/timecode.ts';

/** What is written over a review copy: whose copy it is, and which picture of which shot one is looking at. */
export interface Burn { mark?: string; clock?: boolean }
export function burn(ctx: CanvasRenderingContext2D, p: Project, frame: number, w: number, h: number, b: Burn) {
  const font = 'Inter, "Helvetica Neue", Arial, "DejaVu Sans", sans-serif'; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (b.mark) {
    // Across the picture, faint, and light with a dark edge, so that it shows on any picture and cannot be cut off.
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-Math.atan2(h, w) * 0.6); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; let size = h * 0.09; do { ctx.font = `700 ${size}px ${font}`; size *= 0.92; } while (ctx.measureText(b.mark).width > w * 0.8 && size > 8);
    for (const y of [-0.32, 0, 0.32]) { ctx.globalAlpha = 0.16; ctx.strokeStyle = '#000'; ctx.lineWidth = h * 0.004; ctx.strokeText(b.mark, 0, y * h); ctx.fillStyle = '#fff'; ctx.fillText(b.mark, 0, y * h); } ctx.restore();
  }
  if (b.clock) {
    const at = locate(p, frame); if (at) { const r = rateOf(p.fps, 'film'), size = Math.max(10, h * 0.026), left = `${at.index + 1}  ${p.scenes[at.index].name}`, right = `${toTimecode(oneHour(r) + frame, r)}   ${p.job?.version || 'v1'}`; ctx.font = `600 ${size}px "DejaVu Sans Mono", Menlo, Consolas, monospace`; ctx.textBaseline = 'middle';
      const put = (t: string, x: number, align: 'left' | 'right') => { const tw = ctx.measureText(t).width + size; ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(align === 'left' ? x : x - tw, size * 0.5, tw, size * 1.7); ctx.fillStyle = '#fff'; ctx.textAlign = align; ctx.fillText(t, align === 'left' ? x + size / 2 : x - size / 2, size * 1.38, w * 0.45); }; put(left, size * 0.5, 'left'); put(right, w - size * 0.5, 'right'); }
  }
  ctx.restore();
}
/** What the review page needs to know of the film: where its scenes lie, and nothing of how it is made. */
export const cutFor = (p: Project) => spans(p).map((s, i) => ({ id: p.scenes[i].id, name: p.scenes[i].name, start: s.start, end: s.end }));
