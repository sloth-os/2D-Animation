import { zipSync, strToU8 } from 'fflate';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { clipStart, filmLength, spans } from '../engine/film.ts';
import { mixdown, toWav } from '../engine/mix.ts';
import { renderFilm, videosAt } from '../engine/render.ts';
import type { Project } from '../engine/types.ts';
import type { Media } from '../state/media.ts';

export interface RunOptions { height: number; onProgress?: (done: number, total: number) => void; signal?: AbortSignal }

async function* frames(p: Project, media: Media, height: number, step: number, signal?: AbortSignal, transparent = false) {
  const canvas = document.createElement('canvas'), scale = height / p.height;
  canvas.width = Math.round(p.width * scale); canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!, total = filmLength(p);
  for (let f = 0; f < total; f += step) {
    signal?.throwIfAborted();
    await media.seek(videosAt(p, f)); media.beginFrame(); renderFilm(ctx, p, f, media, { scale, transparent });
    yield { frame: f, canvas, ctx, total };
    await new Promise((r) => setTimeout(r));
  }
}
/** An animated GIF, at no more than 15 pictures a second: GIF has no sound and grows fast. */
export async function exportGif(p: Project, media: Media, o: RunOptions): Promise<Blob> {
  const step = Math.max(1, Math.round(p.fps / 15)), gif = GIFEncoder();
  for await (const { frame, canvas, ctx, total } of frames(p, media, o.height, step, o.signal)) {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height), palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), canvas.width, canvas.height, { palette, delay: Math.round((step * 1000) / p.fps) });
    o.onProgress?.(Math.min(total, frame + step), total);
  }
  gif.finish();
  return new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
}
/** Every frame as a numbered PNG, with the sound and subtitles beside them, for another editing program. */
export async function exportFrames(p: Project, media: Media, o: RunOptions & { transparent: boolean }): Promise<Blob> {
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  for await (const { frame, canvas, total } of frames(p, media, o.height, 1, o.signal, o.transparent)) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('A frame could not be saved.');
    files[`frames/${String(frame + 1).padStart(5, '0')}.png`] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
    o.onProgress?.(frame + 1, total);
  }
  if (p.audio.length) files['sound.wav'] = [toWav(mixdown(p, media.sound)), { level: 0 }];
  const srt = subtitles(p); if (srt) files['subtitles.srt'] = [strToU8(srt), { level: 0 }];
  return new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}
export const exportSound = (p: Project, media: Media) => new Blob([toWav(mixdown(p, media.sound))], { type: 'audio/wav' });

/** The spoken lines as SubRip subtitles. */
export function subtitles(p: Project): string {
  const all = spans(p), time = (frame: number) => { const ms = Math.round((frame / p.fps) * 1000), n = (v: number, w = 2) => String(v).padStart(w, '0'); return `${n(Math.floor(ms / 3600000))}:${n(Math.floor(ms / 60000) % 60)}:${n(Math.floor(ms / 1000) % 60)},${n(ms % 1000, 3)}`; };
  return p.audio.filter((c) => c.track === 'dialogue' && c.text.trim()).map((c) => ({ c, at: clipStart(p, c, all) })).filter((x) => x.at !== null).sort((a, b) => a.at! - b.at!)
    .map(({ c, at }, i) => `${i + 1}\n${time(at!)} --> ${time(at! + c.duration)}\n${c.text.trim()}\n`).join('\n');
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export const fileName = (film: string, ext: string) => `${film.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'film'}${ext}`;
