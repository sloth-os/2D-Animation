import { filmLength } from '../engine/film.ts';
import { markFor } from '../deliver/rights.ts';
import { mixdown } from '../engine/mix.ts';
import { renderFilm, videosAt } from '../engine/render.ts';
import type { Pcm, Project } from '../engine/types.ts';
import type { Media } from '../state/media.ts';

export type VideoKind = 'mp4' | 'webm';
export interface ExportOptions {
  kind: VideoKind;
  height: number;
  from?: number; to?: number;
  sound: boolean;
  /** The finished sound, when it has been mixed for a destination. */
  pcm?: Pcm;
  /** Something written over each picture, such as whose copy it is. */
  over?: (ctx: CanvasRenderingContext2D, frame: number, width: number, height: number) => void;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}
export interface Capability { kind: VideoKind; video: string; audio: string | null }

const VIDEO = { mp4: ['avc', 'hevc', 'av1', 'vp9'], webm: ['vp9', 'av1', 'vp8'] } as const, AUDIO = { mp4: ['aac', 'opus'], webm: ['opus', 'vorbis'] } as const;
const sizeFor = (p: Project, height: number) => { const even = (n: number) => Math.max(2, Math.round(n / 2) * 2); return { width: even((p.width * height) / p.height), height: even(height) }; };

const cut = (pcm: Pcm, from: number, to: number): Pcm => ({ sampleRate: pcm.sampleRate, channels: pcm.channels.map((c) => c.slice(Math.round(from * pcm.sampleRate), Math.round(to * pcm.sampleRate))) });

/** What this browser can encode at this size. Empty when it has no WebCodecs encoder. */
export async function capabilities(p: Project, height: number): Promise<Capability[]> {
  if (typeof VideoEncoder === 'undefined') return [];
  const { getFirstEncodableVideoCodec, getFirstEncodableAudioCodec } = await import('mediabunny'), out: Capability[] = [], size = sizeFor(p, height);
  for (const kind of ['mp4', 'webm'] as const) {
    const video = await getFirstEncodableVideoCodec([...VIDEO[kind]], size).catch(() => null);
    if (video) out.push({ kind, video, audio: typeof AudioEncoder === 'undefined' ? null : await getFirstEncodableAudioCodec([...AUDIO[kind]], { numberOfChannels: 2, sampleRate: 48000 }).catch(() => null) });
  }
  return out;
}

/** Render every frame and encode it. Frame by frame, not in real time, so nothing is dropped on a slow computer. */
export async function exportVideo(p: Project, media: Media, o: ExportOptions): Promise<Blob> {
  const mb = await import('mediabunny'), can = (await capabilities(p, o.height)).find((c) => c.kind === o.kind);
  if (!can) return recordVideo(p, media, o);
  if (o.sound && p.audio.length && !can.audio) throw new Error('This browser cannot encode sound into this kind of file. Choose the other kind, or export without sound.');
  const from = o.from ?? 0, to = o.to ?? filmLength(p), total = to - from, size = sizeFor(p, o.height), scale = size.height / p.height;
  const canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: false })!, target = new mb.BufferTarget();
  const output = new mb.Output({ format: o.kind === 'mp4' ? new mb.Mp4OutputFormat({ fastStart: 'in-memory' }) : new mb.WebMOutputFormat(), target });
  const video = new mb.CanvasSource(canvas, { codec: can.video as never, quality: mb.QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: p.fps });
  const sound = o.sound && p.audio.length && can.audio ? new mb.AudioBufferSource({ codec: can.audio as never, bitrate: 192_000 }) : null;
  if (sound) output.addAudioTrack(sound);
  try {
    await output.start();
    let heard = from;
    for (let f = from; f < to; f++) {
      o.signal?.throwIfAborted();
      if (sound && f >= heard) {
        // Sound goes in a second ahead of the picture, so the file is interleaved and memory stays small.
        const end = Math.min(to, heard + p.fps * 2), pcm = o.pcm ? cut(o.pcm, heard / p.fps, end / p.fps) : mixdown(p, media.sound, heard, end), n = pcm.channels[0].length, buffer = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: pcm.sampleRate });
        pcm.channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i)); await sound.add(buffer); heard = end;
      }
      await media.seek(videosAt(p, f)); media.beginFrame(); renderFilm(ctx, p, f, media, { scale }); o.over?.(ctx, f, size.width, size.height);
      await video.add((f - from) / p.fps, 1 / p.fps);
      o.onProgress?.(f - from + 1, total);
      // Let the page breathe: the progress bar and the Stop button need it.
      if ((f & 3) === 0) await new Promise((r) => setTimeout(r));
    }
    await output.finalize();
  } catch (error) { await output.cancel().catch(() => {}); throw error; }
  return new Blob(o.kind === 'mp4' ? [target.buffer!, markFor(p)] : [target.buffer!], { type: o.kind === 'mp4' ? 'video/mp4' : 'video/webm' });
}

/** For browsers without a WebCodecs encoder: play the film once and record it, in real time. */
async function recordVideo(p: Project, media: Media, o: ExportOptions): Promise<Blob> {
  const types = o.kind === 'mp4' ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'] : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = typeof MediaRecorder === 'undefined' ? undefined : types.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error(`This browser cannot make ${o.kind === 'mp4' ? 'an MP4' : 'a WebM'} file. Try the other kind, or export the frames.`);
  const from = o.from ?? 0, to = o.to ?? filmLength(p), size = sizeFor(p, o.height), scale = size.height / p.height, canvas = document.createElement('canvas');
  canvas.width = size.width; canvas.height = size.height;
  const ctx = canvas.getContext('2d')!, stream = canvas.captureStream(p.fps), audio = new AudioContext({ sampleRate: 48000 }), dest = audio.createMediaStreamDestination(), source = audio.createBufferSource();
  if (o.sound && p.audio.length) {
    const pcm = o.pcm ? cut(o.pcm, from / p.fps, to / p.fps) : mixdown(p, media.sound, from, to), buffer = audio.createBuffer(2, pcm.channels[0].length, 48000);
    pcm.channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i)); source.buffer = buffer; source.connect(dest); stream.addTrack(dest.stream.getAudioTracks()[0]);
  }
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 }), parts: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
  try {
    renderFilm(ctx, p, from, media, { scale }); await audio.resume(); recorder.start(1000);
    const t0 = audio.currentTime + 0.05; if (source.buffer) source.start(t0);
    for (;;) {
      o.signal?.throwIfAborted();
      await new Promise((r) => requestAnimationFrame(r));
      const f = from + Math.max(0, Math.floor((audio.currentTime - t0) * p.fps));
      if (f >= to) break;
      media.follow(videosAt(p, f), true); media.beginFrame(); renderFilm(ctx, p, f, media, { scale }); o.over?.(ctx, f, size.width, size.height); o.onProgress?.(f - from + 1, to - from);
    }
  } finally { if (recorder.state !== 'inactive') recorder.stop(); await stopped; await audio.close(); }
  return new Blob(parts, { type: mime.split(';')[0] });
}
