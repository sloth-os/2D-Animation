import { spawn, type ChildProcess } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Readable } from 'node:stream';
import { fromWav } from '../src/engine/mix.ts';
import { quickStart } from '../src/review/facts.ts';
import { FINE_EVERY, fineSize, smallSize, type FileFacts, type Glimpse, type Kit, type Source } from '../src/review/types.ts';
import { frames, run } from './footage.ts';

/** Drawing for the review, in Node. */
export async function nodeKit(): Promise<Kit> {
  let napi: typeof import('@napi-rs/canvas');
  try { napi = await import('@napi-rs/canvas'); } catch { throw new Error('Reviewing without a browser needs the optional package @napi-rs/canvas.'); }
  return {
    canvas: (w, h) => { const canvas = napi.createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never }; },
    encode: async (canvas, quality = 0.82) => ({ data: (canvas as unknown as import('@napi-rs/canvas').Canvas).toBuffer('image/jpeg', Math.round(quality * 100)).toString('base64'), mimeType: 'image/jpeg' }),
  };
}

/** A finished video file, read with ffmpeg. */
export async function fileSource(file: string, kit: Kit): Promise<Source> {
  const about = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,duration,channels:stream_side_data=rotation:format=duration,format_name', '-of', 'json', file]));
  const v = about.streams?.find((s: any) => s.codec_type === 'video'), a = about.streams?.find((s: any) => s.codec_type === 'audio'); if (!v) throw new Error('There is no picture in this file.');
  const turned = (v.side_data_list ?? []).some((d: any) => Math.abs(d.rotation ?? 0) % 180 === 90), [n, d] = String(v.avg_frame_rate).split('/').map(Number);
  const width = turned ? v.height : v.width, height = turned ? v.width : v.height, fps = Math.min(60, Math.round((n / (d || 1)) * 1000) / 1000 || 24), seconds = Number(v.duration) || Number(about.format.duration) || 0;
  const container = /mp4|mov/.test(about.format.format_name) ? 'mp4' : /webm/.test(about.format.format_name) ? 'webm' : String(about.format.format_name).split(',')[0];
  const facts: FileFacts = { container, bytes: (await stat(file)).size, video: v.codec_name, pixels: v.pix_fmt, audio: a?.codec_name ?? null, ...(a && { audioSeconds: Number(a.duration) || undefined, channels: a.channels }), ...(container === 'mp4' && { quickStart: await quickStart(async (from, to) => { const { open } = await import('node:fs/promises'), h = await open(file); try { const b = Buffer.alloc(to - from), r = await h.read(b, 0, b.length, from); return b.subarray(0, r.bytesRead); } finally { await h.close(); } }) }) };
  const small = smallSize(width, height), fine = fineSize(width, height), every = Math.max(1, Math.round(fps * FINE_EVERY)), open = new Set<ChildProcess>();
  return {
    name: basename(file), width, height, fps, seconds, file: facts, kit, small,
    async *watch(o = {}): AsyncGenerator<Glimpse> {
      // One decoder, two outputs: every frame small, and now and then one that is finer.
      const from = o.from ?? 0, to = Math.min(o.to ?? Infinity, seconds + 1), part = from || o.to ? ['-ss', String(from), '-t', String(to - from)] : [];
      const p = spawn('ffmpeg', ['-loglevel', 'error', ...part, '-i', file, '-filter_complex', `[0:v]fps=${fps},split[a][b];[a]scale=${small.width}:${small.height}:flags=area[small];[b]select='not(mod(n\\,${every}))',scale=${fine.width}:${fine.height}[fine]`,
        '-map', '[small]', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1', '-map', '[fine]', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:3'], { stdio: ['ignore', 'pipe', 'ignore', 'pipe'] });
      p.on('error', () => {}); open.add(p);
      // The finer pictures are always taken in, so that ffmpeg never waits for one side while this waits for the other.
      const side = p.stdio[3] as Readable, waiting: Buffer[] = [], size = fine.width * fine.height; let parts: Buffer[] = [], have = 0, n = 0;
      side.on('data', (d: Buffer) => { parts.push(d); if ((have += d.length) < size) return; let all = Buffer.concat(parts, have); for (; all.length >= size; all = all.subarray(size)) waiting.push(all.subarray(0, size)); parts = [all]; have = all.length; }).on('error', () => {});
      try {
        for await (const s of frames(p, small.width * small.height * 4)) {
          o.signal?.throwIfAborted();
          const look: Glimpse = { at: from + n / fps, small: new Uint8ClampedArray(s.buffer, s.byteOffset, s.length) };
          if (n % every === 0) { for (let i = 0; !waiting.length && i < 200; i++) await new Promise((r) => setTimeout(r, i < 20 ? 1 : 10)); const grey = waiting.shift(); if (grey) look.fine = { grey, ...fine }; }
          n++; yield look;
        }
      } finally { side.destroy(); p.stdout!.destroy(); p.kill('SIGKILL'); open.delete(p); }
      if (!n) throw new Error('The video could not be read.');
    },
    sound: async () => (a ? fromWav(await bytes(['-i', file, '-vn', '-ac', String(Math.min(2, a.channels ?? 2)), '-ar', '48000', '-f', 'wav', '-c:a', 'pcm_s16le', 'pipe:1'])) : null),
    async picture(at) {
      const k = Math.min(1, 1080 / Math.min(width, height)), w = Math.round(width * k), h = Math.round(height * k);
      const raw = await bytes(['-ss', String(Math.max(0, Math.min(at, seconds - 1.5 / fps))), '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
      const c = kit.canvas(w, h), d = c.ctx.createImageData(w, h); d.data.set(raw.subarray(0, d.data.length)); c.ctx.putImageData(d, 0, 0); return { image: c.canvas, width: w, height: h };
    },
    close() { for (const p of open) p.kill('SIGKILL'); },
  };
}
function bytes(args: string[]): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-loglevel', 'error', ...args], { stdio: ['ignore', 'pipe', 'ignore'] }), out: Buffer[] = [];
    p.on('error', () => reject(new Error('ffmpeg is needed to review a file, and it is not installed.'))); p.stdout.on('data', (d) => out.push(d)); p.on('close', (code) => (code ? reject(new Error('The file could not be read.')) : resolve(new Uint8Array(Buffer.concat(out)))));
  });
}
