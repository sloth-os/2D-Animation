import { Worker } from 'node:worker_threads';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newAsset, newProject } from '../src/engine/defaults.ts';
import { filmLength, spans } from '../src/engine/film.ts';
import { fromWav, mixdown, toWav } from '../src/engine/mix.ts';
import { renderFilm, renderScene, videosAt, type Resources } from '../src/engine/render.ts';
import type { Asset, Pcm } from '../src/engine/types.ts';
import { blobToDataUri, GatewayClient } from '../src/gateway/client.ts';
import { JobQueue } from '../src/gateway/jobs.ts';
import { placeResult } from '../src/gateway/place.ts';
import { Store } from '../src/state/store.ts';
import { swapAsset } from '../src/state/swap.ts';
import { packFilm, unpackFilm } from '../src/storage/package.ts';
import type { GatewayHost } from '../src/tools/gateway-tools.ts';
import type { ToolImage } from '../src/tools/film-tools.ts';
import { Sharp } from '../src/engine/sharp.ts';
import { vectorize } from '../src/engine/vectorize.ts';
import { filmSource } from '../src/review/film-source.ts';
import { reviewForAgent } from '../src/review/tool.ts';
import type { Sight } from '../src/review/find.ts';
import type { Kit, Source } from '../src/review/types.ts';
import { Footage } from './footage.ts';
import { poseInNode } from '../src/pose/node.ts';
import { nodeKit } from './review-file.ts';

type Napi = typeof import('@napi-rs/canvas');

/** The studio without a browser: opens a .2dfilm file, runs the same tools on it, and renders it with ffmpeg. */
export class Headless implements GatewayHost {
  store = new Store(newProject());
  material = new Map<string, Uint8Array>();
  jobs: JobQueue;
  private client: GatewayClient | null;
  private images = new Map<string, unknown>();
  /** Vector pictures as they are, to be drawn at any size. */
  private vectors = new Map<string, unknown>();
  private sharp = new Sharp<{ width: number; height: number }>();
  private sounds = new Map<string, Pcm>();
  private videos = new Map<string, Footage>();
  /** Where videos are unpacked: ffmpeg has to jump about in them, which it cannot do in a pipe. */
  private shelf: Promise<string> | null = null;
  private file: string;
  private napi: Napi;
  private saving: Promise<void> = Promise.resolve();
  private constructor(file: string, napi: Napi, gateway?: { url: string; key: string }) {
    this.file = file; this.napi = napi;
    this.client = gateway?.url ? new GatewayClient({ baseUrl: gateway.url, key: gateway.key }) : null;
    this.jobs = new JobQueue({
      client: () => this.client, film: () => this.store.project,
      save: async (blob, meta) => this.add(new Uint8Array(await blob.arrayBuffer()), { ...meta, mime: blob.type }),
      finished: (job, assets) => placeResult(this.store, job, assets, (id) => this.sounds.get(id) ?? null),
    });
  }
  static async open(file: string, gateway?: { url: string; key: string }): Promise<Headless> {
    let napi: Napi;
    try { napi = await import('@napi-rs/canvas'); } catch { throw new Error('Rendering without a browser needs the optional package @napi-rs/canvas.'); }
    const h = new Headless(file, napi, gateway);
    await h.ready();
    if (existsSync(file)) {
      const { project, material } = unpackFilm(new Uint8Array(await readFile(file)));
      h.material = material; h.store.load(project);
      for (const a of project.assets) if (material.has(a.id)) await h.decode(a).catch((e) => console.error(`"${a.name}" could not be read: ${e.message}`));
    }
    // A burst of changes is written once.
    h.store.subscribe(() => { h.later ??= setTimeout(() => { h.later = null; h.saving = h.saving.then(() => h.save()).catch((e) => console.error('The film could not be saved:', e.message)); }, 150); });
    return h;
  }
  /** Add a picture, sound or video to the film's material. */
  async add(bytes: Uint8Array, meta: Omit<Parameters<typeof newAsset>[0], 'size'>) {
    const asset = newAsset({ ...meta, size: bytes.length });
    this.material.set(asset.id, bytes); try { Object.assign(asset, await this.decode(asset)); } catch (e) { this.material.delete(asset.id); throw e; }
    this.store.update(`Add ${asset.name}`, (d) => { d.assets.push(asset); });
    return asset;
  }
  /** A new version of some material, wherever the film shows or plays the old one. Undo brings the old one back. */
  async replace(id: string, bytes: Uint8Array, mime: string) {
    const old = this.store.project.assets.find((a) => a.id === id); if (!old) throw new Error(`There is no material "${id}".`);
    const fresh = newAsset({ name: old.name, kind: old.kind, mime, provenance: { origin: 'imported' }, size: bytes.length }); this.material.set(fresh.id, bytes);
    try { Object.assign(fresh, await this.decode(fresh)); } catch (e) { this.material.delete(fresh.id); throw e; }
    this.store.update(`New version of ${old.name}`, (d) => swapAsset(d, old, fresh)); return fresh;
  }
  sound(id: string) { return this.sounds.get(id) ?? null; }
  private later: ReturnType<typeof setTimeout> | null = null;
  private saved = -1;
  private async save() {
    if (this.saved === this.store.version) return;
    this.saved = this.store.version;
    // Write beside the film and swap, so a crash never leaves half a film.
    await writeFile(`${this.file}.part`, packFilm(this.store.project, this.material)); await rename(`${this.file}.part`, this.file);
  }
  /** Wait until the film on disk is up to date. */
  async flush() { if (this.later) clearTimeout(this.later); this.later = null; this.saving = this.saving.then(() => this.save()); await this.saving; }

  /** Let go of the videos that are open: their readers would keep a script from ending. */
  close() { for (const v of this.videos.values()) v.close(); }

  private async decode(a: Asset): Promise<Partial<Asset>> {
    const bytes = this.material.get(a.id)!;
    if (a.kind === 'image') { const img = await this.napi.loadImage(Buffer.from(bytes)); if (a.mime === 'image/svg+xml') { this.vectors.set(a.id, img); this.images.set(a.id, this.at(img, img.width, img.height)); } else this.images.set(a.id, img); return { width: img.width, height: img.height }; }
    if (a.kind === 'audio') { const pcm = fromWav(bytes) ?? fromWav(await ffmpeg(['-i', 'pipe:0', '-f', 'wav', '-c:a', 'pcm_s16le', 'pipe:1'], bytes)); if (!pcm) throw new Error('not a sound'); this.sounds.set(a.id, pcm); return { seconds: pcm.channels[0].length / pcm.sampleRate }; }
    return this.addVideo(a.id, bytes);
  }
  private at(vector: unknown, width: number, height: number) { const c = this.napi.createCanvas(width, height); c.getContext('2d').drawImage(vector as never, 0, 0, width, height); return c; }
  private async addVideo(id: string, bytes: Uint8Array) {
    this.shelf ??= mkdtemp(join(tmpdir(), 'studio-')).then((dir) => { process.once('exit', () => rmSync(dir, { recursive: true, force: true })); return dir; });
    const file = join(await this.shelf, id); await writeFile(file, bytes);
    const video = await Footage.open(file, (w, h) => this.napi.createCanvas(w, h));
    this.videos.get(id)?.close(); this.videos.set(id, video);
    return { width: video.width, height: video.height, seconds: video.seconds };
  }
  /** Bring every video in the picture to its moment, as an export in the browser does. */
  private async seek(frame: number) { for (const v of videosAt(this.store.project, frame)) await this.videos.get(v.assetId)?.seek(v.seconds, this.store.project.fps); }
  resources: Resources = {
    createCanvas: (w, h) => { const canvas = this.napi.createCanvas(w, h); return { canvas: canvas as unknown as CanvasImageSource, ctx: canvas.getContext('2d') as unknown as CanvasRenderingContext2D }; },
    image: (id, across) => {
      const base = this.images.get(id) as { width: number; height: number } | undefined, vector = this.vectors.get(id);
      return ((base && vector && across ? this.sharp.at(id, base, across, (w, h) => this.at(vector, w, h)) : base) as unknown as CanvasImageSource) ?? null;
    },
    video: (id) => (this.videos.get(id)?.picture as unknown as CanvasImageSource) ?? null,
  };
  async renderFrame(index: number, frame: number, width: number): Promise<ToolImage> {
    const p = this.store.project, scale = width / p.width, canvas = this.napi.createCanvas(Math.round(p.width * scale), Math.round(p.height * scale));
    await this.seek(spans(p)[index].start + frame);
    renderScene(canvas.getContext('2d') as unknown as CanvasRenderingContext2D, p, index, frame, this.resources, { scale });
    return { data: canvas.toBuffer('image/jpeg', 80).toString('base64'), mimeType: 'image/jpeg' };
  }
  /** The film, ready to be reviewed: drawn afresh, with nothing exported. */
  async source(range?: { from: number; to: number }): Promise<Source> { return filmSource(this.store.project, await nodeKit(), { resources: this.resources, sound: (id) => this.sounds.get(id) ?? null, seek: (f) => this.seek(f) }, range); }
  mix: NonNullable<GatewayHost['mix']> = async () => (this.store.project.audio.length ? mixdown(this.store.project, (id) => this.sounds.get(id) ?? null) : null);
  review: NonNullable<GatewayHost['review']> = async (o) => reviewForAgent(await this.source(o.to === undefined ? undefined : { from: o.from ?? 0, to: o.to }), { project: o.to === undefined ? this.store.project : undefined, look: o.look });
  private kit: Kit | null = null;
  /** The pictures of the material, for a model that looks at them. */
  async ready() { this.kit ??= await nodeKit(); return this; }
  get sight(): Sight { const kit = this.kit!; return { kit, image: (id) => { const img = this.images.get(id) as { width: number; height: number } | undefined; return img ? { image: img as never, width: img.width, height: img.height } : null; } }; }
  repaint: NonNullable<GatewayHost['repaint']> = async (id, name, painter) => {
    const old = this.store.project.assets.find((x) => x.id === id), img = this.images.get(id) as { width: number; height: number } | undefined; if (!old || !img) throw new Error(`There is no picture "${id}".`);
    const c = this.napi.createCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img as never, 0, 0); const data = x.getImageData(0, 0, img.width, img.height), part = painter(data as never) ?? { x: 0, y: 0, width: img.width, height: img.height }; x.putImageData(data, 0, 0);
    const out = this.napi.createCanvas(part.width, part.height); out.getContext('2d').drawImage(c, part.x, part.y, part.width, part.height, 0, 0, part.width, part.height);
    return this.add(new Uint8Array(out.toBuffer('image/png')), { name, kind: 'image', mime: 'image/png', provenance: { ...old.provenance } });
  };
  /** Any drawing as its dots. */
  private dots(img: { width: number; height: number }, width = img.width, height = img.height) { const x = this.napi.createCanvas(width, height).getContext('2d'); x.drawImage(img as never, 0, 0, width, height); return x.getImageData(0, 0, width, height); }
  rigging: NonNullable<GatewayHost['rigging']> = {
    model: poseInNode,
    pixels: async (id) => { const img = this.images.get(id) as { width: number; height: number } | undefined; if (!img) throw new Error(`There is no picture "${id}".`); return this.dots(img); },
    pictures: (id, from, to, fps) => this.pictures(id, from, to, fps),
  };
  private async *pictures(id: string, from: number, to: number | undefined, fps: number) {
    if (!this.videos.has(id)) throw new Error(`There is no video "${id}".`);
    // A reader of its own, so that the film's pictures stay where they are.
    const v = await Footage.open(join(await this.shelf!, id), (w, h) => this.napi.createCanvas(w, h)), n = Math.max(1, Math.floor((Math.min(to ?? Infinity, v.seconds) - from) * fps)), k = Math.min(1, 640 / Math.max(v.width, v.height));
    try { for (let i = 0; i < n; i++) { await v.seek(from + i / fps, fps); yield this.dots(v.picture as never, Math.round(v.width * k), Math.round(v.height * k)); } } finally { v.close(); }
  }
  match: NonNullable<GatewayHost['match']> = (pair) => new Promise((done, failed) => { const w = new Worker(new URL('./match-worker.ts', import.meta.url), { workerData: pair }); w.once('message', (made) => { done(made); void w.terminate(); }); w.once('error', failed); });
  vectorize: NonNullable<GatewayHost['vectorize']> = async (id, name, options) => {
    const old = this.store.project.assets.find((x) => x.id === id), img = this.images.get(id) as { width: number; height: number } | undefined; if (!old || !img) throw new Error(`There is no picture "${id}".`);
    const c = this.napi.createCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img as never, 0, 0); const v = vectorize(x.getImageData(0, 0, img.width, img.height) as never, options);
    return { ...(await this.add(new TextEncoder().encode(v.svg), { name, kind: 'image', mime: 'image/svg+xml', provenance: { ...old.provenance } })), shapes: v.shapes };
  };
  gateway() { return this.client; }
  prefers: GatewayHost['prefers'];
  async assetUri(id: string) {
    const a = this.store.project.assets.find((x) => x.id === id), bytes = a && this.material.get(id);
    if (!a || !bytes) throw new Error(`There is no material "${id}".`);
    // Picture and video models read pixels only.
    if (this.vectors.has(id)) return `data:image/png;base64,${(this.images.get(id) as import('@napi-rs/canvas').Canvas).toBuffer('image/png').toString('base64')}`;
    return blobToDataUri(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: a.mime }));
  }

  /** Render the film to a video file. ffmpeg picks the codecs from the file name. */
  async render(out: string, height?: number, progress?: (done: number, total: number) => void) {
    const p = this.store.project, total = filmLength(p), scale = (height ?? p.height) / p.height, even = (n: number) => Math.round(n / 2) * 2;
    const w = even(p.width * scale), h = even(p.height * scale), dir = await mkdtemp(join(tmpdir(), 'film-')), wav = join(dir, 'sound.wav');
    try {
      await writeFile(wav, toWav(mixdown(p, (id) => this.sounds.get(id) ?? null)));
      const codec = /\.webm$/i.test(out) ? ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-c:a', 'libopus'] : ['-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(p.fps), '-i', 'pipe:0', '-i', wav, ...codec, '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
      const ended = new Promise<void>((resolve, reject) => { ff.on('error', () => reject(new Error('ffmpeg is needed to render a video, and it is not installed.'))); ff.on('close', (code) => (code ? reject(new Error(`ffmpeg stopped (${code}).`)) : resolve())); });
      ended.catch(() => {}); ff.stdin.on('error', () => {});
      const canvas = this.napi.createCanvas(w, h), ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
      for (let f = 0; f < total; f++) {
        await this.seek(f); renderFilm(ctx, p, f, this.resources, { scale: h / p.height });
        const data = ctx.getImageData(0, 0, w, h).data;
        if (!ff.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength))) await Promise.race([once(ff.stdin, 'drain'), ended]);
        progress?.(f + 1, total);
      }
      ff.stdin.end(); await ended;
    } finally { for (const v of this.videos.values()) v.close(); await rm(dir, { recursive: true, force: true }); }
  }
}

function ffmpeg(args: string[], input: Uint8Array): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-loglevel', 'error', ...args], { stdio: ['pipe', 'pipe', 'inherit'] }), out: Buffer[] = [];
    ff.on('error', () => reject(new Error('ffmpeg is needed to read this sound, and it is not installed.')));
    ff.stdout.on('data', (d) => out.push(d)); ff.on('close', (code) => (code ? reject(new Error('the sound could not be read')) : resolve(new Uint8Array(Buffer.concat(out)))));
    ff.stdin.on('error', () => {}); ff.stdin.end(input);
  });
}
