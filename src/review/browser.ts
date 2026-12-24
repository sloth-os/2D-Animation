import { videosAt } from '../engine/render.ts';
import type { Project } from '../engine/types.ts';
import { decodeAudio, type Media } from '../state/media.ts';
import { quickStart } from './facts.ts';
import { filmSource, toGrey } from './film-source.ts';
import { FINE_EVERY, fineSize, smallSize, type FileFacts, type Glimpse, type Kit, type Source } from './types.ts';

export const browserKit: Kit = {
  canvas: (w, h) => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! }; },
  encode: async (canvas, quality = 0.82) => {
    const blob = await new Promise<Blob | null>((done) => (canvas as HTMLCanvasElement).toBlob(done, 'image/jpeg', quality)); if (!blob) throw new Error('The picture could not be made.');
    const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return { data: btoa(s), mimeType: 'image/jpeg' };
  },
};
/** The film that is open in the editor. */
export const openFilm = (p: Project, media: Media, range?: { from: number; to: number }): Source => filmSource(p, browserKit, { resources: media, sound: media.sound, seek: async (f) => { await media.seek(videosAt(p, f)); media.beginFrame(); } }, range);

/** A finished video file, read in the browser: it is not sent anywhere. */
export async function videoFile(blob: Blob, name: string): Promise<Source> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) });
  try {
    const v = await input.getPrimaryVideoTrack().catch(() => null); if (!v) throw new Error('There is no picture in this file, or it is not a video that this browser can read.');
    if (!(await v.canDecode())) throw new Error(`This browser cannot play the picture in this file (${v.codec ?? 'unknown'}). Use Chrome or Edge, or run the review with "node server/main.ts review".`);
    const a = await input.getPrimaryAudioTrack().catch(() => null), stats = await v.computePacketStats(200), fps = Math.min(60, Math.round(stats.averagePacketRate * 1000) / 1000) || 24, first = await v.getFirstTimestamp(), seconds = (await v.computeDuration()) - first;
    const width = v.displayWidth, height = v.displayHeight, small = smallSize(width, height), fine = fineSize(width, height), every = Math.max(1, Math.round(fps * FINE_EVERY)), kind = (await input.getFormat()).name.toLowerCase(), container = /mp4|quicktime|mov/.test(kind) ? 'mp4' : /webm/.test(kind) ? 'webm' : kind;
    const file: FileFacts = { container, bytes: blob.size, video: v.codec === 'avc' ? 'h264' : v.codec ?? 'unknown', audio: a?.codec ?? null, ...(a && { audioSeconds: await a.computeDuration(), channels: a.numberOfChannels }), ...(container === 'mp4' && { quickStart: await quickStart(async (from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer())) }) };
    const sink = new mb.VideoSampleSink(v), k = Math.min(1, 1080 / Math.min(width, height)), large = new mb.CanvasSink(v, { width: Math.round(width * k), height: Math.round(height * k), fit: 'fill' });
    return {
      name, width, height, fps, seconds, file, kit: browserKit, small,
      async *watch(o = {}): AsyncGenerator<Glimpse> {
        const mid = browserKit.canvas(fine.width, fine.height), tiny = browserKit.canvas(small.width, small.height); tiny.ctx.imageSmoothingQuality = mid.ctx.imageSmoothingQuality = 'high'; const from = o.from ?? 0; let n = 0;
        for await (const s of sink.samples(first + from, o.to === undefined ? undefined : first + o.to)) {
          o.signal?.throwIfAborted();
          // A picture that stays longer than one frame counts as often as it is seen.
          const until = Math.max(n + 1, Math.round((s.timestamp - first - from + s.duration) * fps)); s.draw(mid.ctx, 0, 0, fine.width, fine.height); s.close(); tiny.ctx.drawImage(mid.canvas, 0, 0, small.width, small.height); const pixels = tiny.ctx.getImageData(0, 0, small.width, small.height).data;
          for (; n < Math.min(until, n + fps * 60); n++) { const look: Glimpse = { at: from + n / fps, small: pixels }; if (n % every === 0) look.fine = { grey: toGrey(mid.ctx.getImageData(0, 0, fine.width, fine.height).data), ...fine }; yield look; }
        }
      },
      sound: async () => { if (!a) return null; try { return await decodeAudio(blob); } catch { throw new Error('This browser cannot read the sound in this file.'); } },
      async picture(at) { const c = await large.getCanvas(first + Math.max(0, Math.min(at, seconds - 0.5 / fps))) ?? await large.getCanvas(first); if (!c) throw new Error('This moment could not be shown.'); return { image: c.canvas as CanvasImageSource, width: c.canvas.width, height: c.canvas.height }; },
      close: () => input.dispose(),
    };
  } catch (e) { input.dispose(); throw e; }
}
