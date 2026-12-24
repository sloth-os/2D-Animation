import { filmLength } from '../engine/film.ts';
import { mixdown, type AudioLookup } from '../engine/mix.ts';
import { renderFilm, type Resources } from '../engine/render.ts';
import type { Project } from '../engine/types.ts';
import { FINE_EVERY, fineSize, smallSize, type Glimpse, type Kit, type Source } from './types.ts';

/** The open film as it stands, drawn frame by frame: nothing has to be exported first. */
export function filmSource(project: Project, kit: Kit, media: { resources: Resources; sound: AudioLookup; seek(frame: number): Promise<void> }, range?: { from: number; to: number }): Source {
  const p = project, first = range?.from ?? 0, last = range?.to ?? filmLength(p), small = smallSize(p.width, p.height), fine = fineSize(p.width, p.height), every = Math.max(1, Math.round(p.fps * FINE_EVERY));
  const draw = async (f: number, w: number, h: number, on = kit.canvas(w, h)) => { await media.seek(f); on.ctx.setTransform(1, 0, 0, 1, 0, 0); renderFilm(on.ctx, p, f, media.resources, { scale: h / p.height }); return on; };
  return {
    name: p.name, width: p.width, height: p.height, fps: p.fps, seconds: (last - first) / p.fps, file: null, kit, small,
    async *watch(o = {}): AsyncGenerator<Glimpse> {
      const large = kit.canvas(fine.width, fine.height), tiny = kit.canvas(small.width, small.height); tiny.ctx.imageSmoothingQuality = 'high';
      for (let f = first; f < last; f++) {
        o.signal?.throwIfAborted();
        await draw(f, fine.width, fine.height, large); tiny.ctx.drawImage(large.canvas, 0, 0, small.width, small.height);
        const look: Glimpse = { at: (f - first) / p.fps, small: tiny.ctx.getImageData(0, 0, small.width, small.height).data };
        if ((f - first) % every === 0) look.fine = { grey: toGrey(large.ctx.getImageData(0, 0, fine.width, fine.height).data), ...fine };
        yield look;
      }
    },
    sound: async () => (p.audio.length ? mixdown(p, media.sound, first, last) : null),
    async picture(at) { const h = Math.min(p.height, 1080), w = Math.round((p.width * h) / p.height), c = await draw(Math.min(last - 1, first + Math.round(at * p.fps)), w, h); return { image: c.canvas, width: w, height: h }; },
  };
}
export function toGrey(rgba: Uint8ClampedArray): Uint8Array { const out = new Uint8Array(rgba.length / 4); for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (rgba[j] * 54 + rgba[j + 1] * 183 + rgba[j + 2] * 19) >> 8; return out; }
