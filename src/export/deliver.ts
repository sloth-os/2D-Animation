import { deliver, type Order, type PictureJob } from '../deliver/deliver.ts';
import { drawLeader, leaderSeconds } from '../deliver/leader.ts';
import type { DeliveryRecord } from '../deliver/papers.ts';
import { base, drops } from '../deliver/timecode.ts';
import { filmLength, spans } from '../engine/film.ts';
import { renderFilm, renderScene, videosAt } from '../engine/render.ts';
import type { Project } from '../engine/types.ts';
import { scenePsd } from '../psd/film.ts';
import type { Media } from '../state/media.ts';
import { Mov, type Sink } from './mov.ts';
import { same } from './prores.ts';
import { exportVideo } from './video.ts';

/** A folder that files are written into: one the person picked, or the browser's own until they are saved. */
export interface Folder { put(name: string): Promise<{ write(b: Uint8Array | Blob): Promise<void>; at(position: number, b: Uint8Array): Promise<void>; close(): Promise<void> }>; file(name: string): Promise<File>; picked: string | null }

export async function openFolder(handle: FileSystemDirectoryHandle, picked: string | null): Promise<Folder> {
  const find = async (name: string, create: boolean) => { const parts = name.split('/'), last = parts.pop()!; let dir = handle; for (const p of parts) dir = await dir.getDirectoryHandle(p, { create }); return dir.getFileHandle(last, { create }); };
  return {
    picked, file: async (name) => (await find(name, false)).getFile(),
    put: async (name) => {
      const w = await (await find(name, true)).createWritable(); 
      // Always said where: after a write further up, the browser would go on from there and write over the film.
      let end = 0; return { write: (b) => { const position = end; end += b instanceof Blob ? b.size : b.length; return w.write({ type: 'write', position, data: b as Uint8Array<ArrayBuffer> }); }, at: (position, b) => w.write({ type: 'write', position, data: b as Uint8Array<ArrayBuffer> }), close: () => w.close() };
    },
  };
}
/** Ask for a folder where the browser can, or else use the browser's own store, which holds more than memory does. */
export async function chooseFolder(name: string): Promise<Folder> {
  const ask = (window as { showDirectoryPicker?: (o: unknown) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  if (ask) { const top = await ask.call(window, { id: 'delivery', mode: 'readwrite' }), dir = await top.getDirectoryHandle(name, { create: true }); return openFolder(dir, `${top.name}/${name}`); }
  if (!navigator.storage?.getDirectory) throw new Error('This browser cannot keep files this large. Chrome, Edge, and new versions of Safari and Firefox can.');
  const root = await navigator.storage.getDirectory(); await root.removeEntry('delivery', { recursive: true }).catch(() => {});
  return openFolder(await root.getDirectoryHandle('delivery', { create: true }), null);
}

/** Workers that encode pictures side by side and answer in order. */
function encoders(flavour: 'prores' | 'prores4444', clear: boolean) {
  const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)), idle: Worker[] = [], waiting: ((w: Worker) => void)[] = [], all = Array.from({ length: n }, () => new Worker(new URL('./prores-worker.ts', import.meta.url), { type: 'module' })); idle.push(...all);
  const free = (w: Worker) => { const next = waiting.shift(); if (next) next(w); else idle.push(w); };
  return {
    lanes: n, end: () => all.forEach((w) => w.terminate()),
    async encode(d: ImageData): Promise<Uint8Array> {
      const w = idle.pop() ?? await new Promise<Worker>((r) => waiting.push(r));
      return new Promise((done, failed) => { w.onmessage = (e) => { free(w); if (e.data.out) done(e.data.out); else failed(new Error(e.data.why)); }; w.onerror = () => failed(new Error('A picture could not be encoded.')); w.postMessage({ data: d.data, width: d.width, height: d.height, flavour, clear }, [d.data.buffer]); });
    },
  };
}

async function prores(j: PictureJob, media: Media, sink: Sink, progress: (done: number, total: number) => void, signal?: AbortSignal) {
  const flavour = j.pictures === 'prores4444' ? 'prores4444' as const : 'prores' as const, whole = base(j.rate), lead = leaderSeconds(j.leader) * whole, total = lead + (j.scene === undefined ? filmLength(j.project) : j.project.scenes[j.scene].duration), scale = j.height / j.project.height, team = encoders(flavour, j.clear);
  const canvas = document.createElement('canvas'); canvas.width = j.width; canvas.height = j.height; const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const shot = j.scene === undefined ? 0 : spans(j.project)[j.scene].start;
  const draw = async (f: number) => { await media.seek(videosAt(j.project, shot + f)); media.beginFrame(); if (j.scene === undefined) renderFilm(ctx, j.project, f, media, { scale, transparent: j.clear }); else renderScene(ctx, j.project, j.scene, f, media, { scale, transparent: j.clear, ...(j.only && { only: { layer: j.only } }) }); };
  try {
    const mov = await Mov.open(sink, { width: j.width, height: j.height, num: j.rate.num, den: j.rate.den, fourcc: flavour === 'prores' ? 'apch' : 'ap4h', clear: j.clear, tracks: j.tracks, start: j.start, drop: drops(j.rate), frames: total }), queue: Promise<Uint8Array>[] = []; let written = 0, before: Uint32Array | null = null, last: Promise<Uint8Array> | null = null;
    const next = async () => { await mov.picture(await queue.shift()!); progress(++written, total); };
    for (let f = 0; f < total; f++) {
      signal?.throwIfAborted();
      if (f < lead) drawLeader(ctx, j.width, j.height, { leader: j.leader, frame: f, fps: whole, facts: j.slate.facts, title: j.slate.title, rate: j.rate, start: j.start });
      else await draw(f - lead);
      // Bars, a slate and drawings that are held stay the same for a while, and are encoded once.
      const picture = ctx.getImageData(0, 0, j.width, j.height), now = new Uint32Array(picture.data.buffer);
      if (!last || !before || !same(before, now)) { before = now.slice(); last = team.encode(picture); last.catch(() => {}); } queue.push(last);
      if (queue.length > team.lanes + 1) await next(); else if ((f & 3) === 0) await new Promise((r) => setTimeout(r));
    }
    while (queue.length) await next();
    await mov.close();
  } finally { team.end(); }
}

/** One moment of a scene as a layered Photoshop file. */
export async function layeredHere(p: Project, media: Media, scene: number, frame: number, height = p.height): Promise<Uint8Array> { await media.seek(videosAt(p, spans(p)[scene].start + frame)); media.beginFrame(); await new Promise((r) => setTimeout(r)); return scenePsd(p, scene, frame, media, height); }

/** Everything a destination asks for, made on this device and written into a folder. */
export function deliverHere(p: Project, media: Media, order: Order, folder: Folder, o: { progress?: (what: string, done: number, total: number) => void; signal?: AbortSignal }): Promise<DeliveryRecord> {
  return deliver(p, order, {
    sound: media.sound, progress: o.progress, signal: o.signal,
    put: async (name, bytes) => { const f = await folder.put(name); await f.write(bytes); await f.close(); },
    media,
    layered: (film, scene, frame, height) => layeredHere(film, media, scene, frame, height),
    picture: async (j, progress) => {
      const f = await folder.put(j.name);
      if (j.pictures === 'h264') await f.write(await exportVideo(j.project, media, { kind: 'mp4', height: j.height, sound: j.tracks.length > 0, pcm: j.tracks[0]?.pcm, onProgress: progress, signal: o.signal }));
      else await prores(j, media, { append: (b) => f.write(b), patch: (at, b) => f.at(at, b) }, progress, o.signal).then(() => f.write(j.mark));
      await f.close();
    },
  });
}
