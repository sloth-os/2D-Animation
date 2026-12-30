import { figures, type Figure } from './figure.ts';
import { fine } from './mesh.ts';
import { paintings, type Pixels } from './painting.ts';
import { putSpace, spaceAt, type Space } from './index.ts';

/** Pictures of an action layer are drawn beside the page, so that it plays smoothly the first time too. */
let space: Space | null = null, scale = 1;
self.onmessage = (e: MessageEvent<{ space?: Space; scale?: number; frame?: number; job: number; figures?: [string, Figure][]; paintings?: [string, Pixels][] }>) => {
  const m = e.data; for (const [id, f] of m.figures ?? []) figures.set(id, f); for (const [id, q] of m.paintings ?? []) paintings.set(id, q); if (m.space) space = Object.freeze(m.space); if (m.scale) scale = m.scale; if (m.frame === undefined || !space) return; fine.rows = Math.min(1440, Math.max(420, space.height * scale * 1.35));
  try {
    const w = Math.max(2, Math.round(space.width * scale)), h = Math.max(2, Math.round(space.height * scale)), sheet = new OffscreenCanvas(w, h), ctx = sheet.getContext('2d')!; ctx.setTransform(w / space.width, 0, 0, h / space.height, w / 2, h / 2);
    putSpace(ctx as unknown as CanvasRenderingContext2D, spaceAt(space, m.frame), (a, b) => { const c = new OffscreenCanvas(Math.max(1, a), Math.max(1, b)); return { canvas: c, ctx: c.getContext('2d') as unknown as CanvasRenderingContext2D }; }); const picture = sheet.transferToImageBitmap(); (self as unknown as { postMessage(x: unknown, t: Transferable[]): void }).postMessage({ job: m.job, frame: m.frame, picture }, [picture]);
  } catch (error) { postMessage({ job: m.job, frame: m.frame, error: error instanceof Error ? error.message : String(error) }); }
};
