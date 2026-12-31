import { Worker } from 'node:worker_threads';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, rmSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, freemem, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newAsset, newProject } from '../src/engine/defaults.ts';
import { filmLength, spans } from '../src/engine/film.ts';
import { fromWav, mixdown, toWav } from '../src/engine/mix.ts';
import { renderFilm, renderScene, videosAt, type Resources } from '../src/engine/render.ts';
import { bringFigure, readFigure } from '../src/engine/space/bring.ts';
import { figures } from '../src/engine/space/figure.ts';
import type { Asset, Pcm, Project } from '../src/engine/types.ts';
import { deliver, type Order, type PictureJob } from '../src/deliver/deliver.ts';
import { markFor } from '../src/deliver/rights.ts';
import { variant, variantName } from '../src/deliver/variants.ts';
import { destination } from '../src/deliver/destinations.ts';
import { fileName } from '../src/export/name.ts';
import { burn, type Burn } from '../src/notes/burn.ts';
import { base64, pageData, reviewPageParts } from '../src/notes/page.ts';
import { keepVersion, print, type Version } from '../src/notes/versions.ts';
import { drawLeader, leaderSeconds } from '../src/deliver/leader.ts';
import { toBroadcastWav } from '../src/deliver/sound.ts';
import { base, toTimecode } from '../src/deliver/timecode.ts';
import { blobToDataUri, GatewayClient } from '../src/gateway/client.ts';
import { JobQueue } from '../src/gateway/jobs.ts';
import { placeResult } from '../src/gateway/place.ts';
import { Store } from '../src/state/store.ts';
import { bringPsd, scenePsd } from '../src/psd/film.ts';
import { readPsd } from '../src/psd/read.ts';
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
import { depthInNode, faceInNode, poseInNode } from '../src/pose/node.ts';
import { nodeKit } from './review-file.ts';

type Napi = typeof import('@napi-rs/canvas');

/** The studio without a browser: opens a .2dfilm file, runs the same tools on it, and renders it with ffmpeg. */
export class Headless implements GatewayHost {
  store = new Store(newProject());
  material = new Map<string, Uint8Array>();
  /** Kept versions, which lie in the film's own file. */
  private kept: Version[] = [];
  versions: NonNullable<GatewayHost['versions']> = {
    list: async () => this.kept,
    keep: async (o) => { const { version, fresh } = await keepVersion(this.store.project, this.kept, o); if (fresh) { this.kept.push(version); this.saved = -1; } this.store.update('Name the version', (d) => { d.job = { ...d.job, version: version.name }; }); this.saved = -1; await this.flush(); return version; },
  };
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
      const { project, material, versions } = unpackFilm(new Uint8Array(await readFile(file)));
      h.material = material; h.kept = versions; h.store.load(project);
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
    await writeFile(`${this.file}.part`, packFilm(this.store.project, this.material, this.kept)); await rename(`${this.file}.part`, this.file);
  }
  /** Wait until the film on disk is up to date. */
  async flush() { if (this.later) clearTimeout(this.later); this.later = null; this.saving = this.saving.then(() => this.save()); await this.saving; }

  /** Let go of the videos that are open: their readers would keep a script from ending. */
  close() { for (const v of this.videos.values()) v.close(); }

  private async decode(a: Asset): Promise<Partial<Asset>> {
    const bytes = this.material.get(a.id)!;
    if (a.kind === 'image') { const img = await this.napi.loadImage(Buffer.from(bytes)); if (a.mime === 'image/svg+xml') { this.vectors.set(a.id, img); this.images.set(a.id, this.at(img, img.width, img.height)); } else this.images.set(a.id, img); return { width: img.width, height: img.height }; }
    if (a.kind === 'font') { if (!this.napi.GlobalFonts.register(Buffer.from(bytes), `font-${a.id}`)) throw new Error('not letters this program can read'); return {}; }
    if (a.kind === 'model') { figures.set(a.id, await readFigure(bytes, a.name, this.look)); return {}; }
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
  private async seek(frame: number, p = this.store.project) { for (const v of videosAt(p, frame)) await this.videos.get(v.assetId)?.seek(v.seconds, p.fps); }
  get media() { return this.resources; }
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
  mix: NonNullable<GatewayHost['mix']> = async (film = this.store.project) => (film.audio.length ? mixdown(film, (id) => this.sounds.get(id) ?? null) : null);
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
  private look = async (b: Uint8Array) => { const img = await this.napi.loadImage(Buffer.from(b)); return this.dots(img); };
  /** A character from a .glb or .vrm file, with the movements that came in it. */
  async character(bytes: Uint8Array, name: string) { const made = await bringFigure(bytes, name, this.look); return { asset: made.figure ? await this.add(made.figure, { name, kind: 'model', mime: made.place ? 'model/x-set' : 'model/x-figure', provenance: { origin: 'imported' }, ...(made.terms.length && { rights: { licence: made.terms.join(' ') } }) }) : null, takes: made.takes, cameras: made.cameras, terms: made.terms }; }
  /** Any drawing as its dots. */
  private dots(img: { width: number; height: number }, width = img.width, height = img.height) { const x = this.napi.createCanvas(width, height).getContext('2d'); x.drawImage(img as never, 0, 0, width, height); return x.getImageData(0, 0, width, height); }
  rigging: NonNullable<GatewayHost['rigging']> = {
    model: poseInNode, depth: depthInNode, face: faceInNode,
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

  /** A stretch of the film without sound, for whoever joins the stretches. */
  async stretch(out: string, height: number, part: { from: number; to: number }, progress?: (done: number) => void) { const p = this.store.project, even = (n: number) => Math.round(n / 2) * 2; await this.encode(p, { width: even((p.width * height) / p.height), height, rate: String(p.fps), args: ['-an', '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', ...COLOR, '-pix_fmt', 'yuv420p', out], part, progress }); }
  private async together(p: Project, o: { dir: string; wav: string; out: string; height: number; hands: number; total: number; progress?: (done: number, total: number) => void }) {
    const film = join(o.dir, 'film.2dfilm'), long = Math.max(48, Math.min(120, Math.ceil(o.total / o.hands / 4))), parts = Array.from({ length: Math.ceil(o.total / long) }, (_, i) => ({ from: i * long, to: Math.min(o.total, (i + 1) * long), out: join(o.dir, `${i}.mp4`), height: o.height })), waiting = [...parts], drawn = new Map<number, number>(); await writeFile(film, packFilm(p, this.material));
    const workers = Array.from({ length: Math.min(o.hands, parts.length) }, () => fork(fileURLToPath(new URL('./render-part.ts', import.meta.url)), [film], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }));
    try {
      await Promise.all(workers.map((w) => new Promise<void>((done, failed) => {
        let mine: (typeof parts)[number] | undefined; const next = () => { mine = waiting.shift(); if (mine) w.send(mine); else { done(); w.disconnect(); } };
        w.on('error', failed); w.on('exit', (code) => { if (mine) failed(new Error(`One of those who draw the film stopped (${code}).`)); }); w.on('message', (m: { ready?: boolean; done?: number; ended?: number; failed?: string }) => { if (m.failed) failed(new Error(m.failed)); else if (m.done !== undefined) { drawn.set(mine!.from, m.done); let sum = 0; for (const n of drawn.values()) sum += n; o.progress?.(sum, o.total); } else next(); });
      })));
    } finally { for (const w of workers) if (w.exitCode === null) w.kill(); }
    const list = join(o.dir, 'parts.txt'); await writeFile(list, parts.map((q) => `file '${q.out}'`).join('\n')); await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', o.wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', o.out], new Uint8Array());
  }

  /** Render the film to a video file. ffmpeg picks the codecs from the file name. */
  async render(out: string, height?: number, progress?: (done: number, total: number) => void, marks?: Burn) {
    const p = this.store.project, scale = (height ?? p.height) / p.height, even = (n: number) => Math.round(n / 2) * 2;
    const w = even(p.width * scale), h = even(p.height * scale), dir = await mkdtemp(join(tmpdir(), 'film-')), wav = join(dir, 'sound.wav');
    try {
      await writeFile(wav, toWav(mixdown(p, (id) => this.sounds.get(id) ?? null)));
      // Several draw a longer film side by side, each a stretch at a time, and the stretches are joined without being packed again.
      const total = filmLength(p), hands = marks || this.videos.size || !/\.(mp4|mov|m4v)$/i.test(out) || total < 144 ? 1 : Math.min(4, availableParallelism() - 1, Math.floor(freemem() / 9e8));
      if (hands > 1) { await this.together(p, { dir, wav, out, height: h, hands, total, progress }); await appendFile(out, markFor(p)); return; }
      const codec = /\.webm$/i.test(out) ? ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-c:a', 'libopus'] : ['-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];
      await this.encode(p, { width: w, height: h, rate: String(p.fps), args: ['-i', wav, ...codec, ...COLOR, '-pix_fmt', 'yuv420p', out], progress, over: marks && ((ctx, f) => burn(ctx, p, f, w, h, marks)) }); if (/\.(mp4|mov|m4v)$/i.test(out)) await appendFile(out, markFor(p));
    } finally { for (const v of this.videos.values()) v.close(); await rm(dir, { recursive: true, force: true }); }
  }
  /** A page to watch the film on and write notes, with the film in it. */
  async reviewCopy(out: string, o: { height?: number; words?: string; burn?: Burn; progress?: (done: number, total: number) => void } = {}) {
    const dir = await mkdtemp(join(tmpdir(), 'copy-')), file = join(dir, 'film.mp4'); try { await this.render(file, o.height ?? 720, o.progress, o.burn); const p = this.store.project, [head, tail] = reviewPageParts(pageData(p, await print(p), { words: o.words, old: true }), null); await writeFile(out, [head, ...base64(await readFile(file)), tail].join('')); } finally { await rm(dir, { recursive: true, force: true }); }
  }
  /** Draw every frame of a film and hand it to ffmpeg, after a leader if there is one. */
  private async encode(p: Project, o: { width: number; height: number; rate: string; args: string[]; clear?: boolean; scene?: number; only?: string; over?(ctx: CanvasRenderingContext2D, frame: number): void; before?: { frames: number; draw(ctx: CanvasRenderingContext2D, frame: number): void }; /** Only these frames of the film. */ part?: { from: number; to: number }; progress?: (done: number, total: number) => void }) {
    const film = o.part ? o.part.to - o.part.from : o.scene === undefined ? filmLength(p) : p.scenes[o.scene].duration, shot = o.part ? o.part.from : o.scene === undefined ? 0 : spans(p)[o.scene].start, options = { scale: o.height / p.height, transparent: o.clear, ...(o.only && { only: { layer: o.only } }) }, lead = o.before?.frames ?? 0, total = lead + film, canvas = this.napi.createCanvas(o.width, o.height), ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${o.width}x${o.height}`, '-r', o.rate, '-i', 'pipe:0', ...o.args], { stdio: ['pipe', 'inherit', 'inherit'] });
    const ended = new Promise<void>((resolve, reject) => { ff.on('error', () => reject(new Error('ffmpeg is needed to render a video, and it is not installed.'))); ff.on('close', (code) => (code ? reject(new Error(`ffmpeg stopped (${code}).`)) : resolve())); });
    ended.catch(() => {}); ff.stdin.on('error', () => {});
    for (let f = 0; f < total; f++) {
      if (f < lead) o.before!.draw(ctx, f); else { await this.seek(shot + f - lead, p); if (o.scene === undefined) renderFilm(ctx, p, (o.part?.from ?? 0) + f - lead, this.resources, options); else renderScene(ctx, p, o.scene, f - lead, this.resources, options); o.over?.(ctx, f - lead); }
      const data = ctx.getImageData(0, 0, o.width, o.height).data;
      if (!ff.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength))) await Promise.race([once(ff.stdin, 'drain'), ended]);
      o.progress?.(f + 1, total);
    }
    ff.stdin.end(); await ended;
  }
  /** One master file: ProRes or H.264, with its clock, its colours marked, and its sound tracks. */
  private async master(out: string, j: PictureJob, progress: (done: number, total: number) => void) {
    const dir = await mkdtemp(join(tmpdir(), 'master-')), whole = base(j.rate), before = { frames: leaderSeconds(j.leader) * whole, draw: (ctx: CanvasRenderingContext2D, frame: number) => drawLeader(ctx, j.width, j.height, { leader: j.leader, frame, fps: whole, facts: j.slate.facts, title: j.slate.title, rate: j.rate, start: j.start }) };
    try {
      const inputs: string[] = [], maps = ['-map', '0:v']; for (const [i, t] of j.tracks.entries()) { const file = join(dir, `${i}.wav`); await writeFile(file, toBroadcastWav(t.pcm, { title: t.name, start: 0, when: new Date() })); inputs.push('-i', file); maps.push('-map', `${i + 1}:a`, `-metadata:s:a:${i}`, `handler_name=${t.name}`); }
      const codec = j.pictures === 'h264' ? ['-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart+write_colr']
        : ['-c:v', 'prores_ks', '-profile:v', j.pictures === 'prores4444' ? '4' : '3', '-vendor', 'apl0', '-pix_fmt', j.pictures === 'prores4444' ? (j.clear ? 'yuva444p10le' : 'yuv444p10le') : 'yuv422p10le', ...(j.clear ? ['-alpha_bits', '16'] : []), '-c:a', 'pcm_s24le', '-movflags', '+write_colr'];
      await this.encode(j.project, { width: j.width, height: j.height, rate: `${j.rate.num}/${j.rate.den}`, clear: j.clear, scene: j.scene, only: j.only, before, progress, args: [...inputs, ...maps, ...COLOR, ...codec, '-timecode', toTimecode(j.start, j.rate), out] });
    } finally { for (const v of this.videos.values()) v.close(); await rm(dir, { recursive: true, force: true }); }
  }
  /** One moment of a scene as a layered Photoshop file. */
  async layered(scene: number, frame: number, height?: number, p = this.store.project) { await this.seek(spans(p)[scene].start + frame, p); return scenePsd(p, scene, frame, this.resources, height); }
  /** Put the layers of a Photoshop file into the film, or take over what the artist changed in it since. */
  async bring(bytes: Uint8Array, file: string, o: { how?: 'layers' | 'groups'; into?: string | null } = {}) {
    return bringPsd(readPsd(bytes), { ...o, file, name: file.replace(/\.[^.]+$/, ''), film: () => this.store.project, update: (label, fn) => this.store.update(label, fn), keep: async (q, sheet) => {
      const { width, height, data } = q.dots, c = this.napi.createCanvas(width, height), x = c.getContext('2d'), i = x.createImageData(width, height); i.data.set(data); x.putImageData(i, 0, 0); const png = new Uint8Array(c.toBuffer('image/png')), a = newAsset({ name: q.name, kind: 'image', mime: 'image/png', provenance: { origin: 'imported' }, size: png.length, sheet }); this.material.set(a.id, png); Object.assign(a, await this.decode(a)); return a;
    } });
  }
  deliverTo: NonNullable<GatewayHost['deliverTo']> = async (to, height, variants = [{ view: null, tongue: null }]) => { const p = this.store.project, folder = join(dirname(this.file), fileName(p.name, ` for ${to}`)), records = []; for (const v of variants) { const name = variantName(p, v); records.push({ variant: name, record: await this.deliver(variants.length > 1 ? join(folder, name.replace(/[^\p{L}\p{N}. -]+/gu, 'x')) : folder, { to: destination(to), height }, { project: variant(p, v) }) }); } return { folder, records }; };
  renderAny: NonNullable<GatewayHost['renderAny']> = async (film, frame, width) => { const scale = width / film.width, canvas = this.napi.createCanvas(Math.round(film.width * scale), Math.round(film.height * scale)); await this.seek(frame); renderFilm(canvas.getContext('2d') as unknown as CanvasRenderingContext2D, film, frame, this.resources, { scale }); return { data: canvas.toBuffer('image/jpeg', 82).toString('base64'), mimeType: 'image/jpeg' }; };
  /** Everything a destination asks for, in a folder. */
  async deliver(dir: string, order: Order, o: { progress?: (what: string, done: number, total: number) => void; project?: Project } = {}) {
    const put = async (name: string) => { const file = join(dir, name); await mkdir(dirname(file), { recursive: true }); return file; };
    return deliver(o.project ?? this.store.project, order, { media: this.resources, layered: async (film, scene, frame, height) => this.layered(scene, frame, height, film), sound: (id) => this.sounds.get(id) ?? null, put: async (name, bytes) => writeFile(await put(name), bytes), picture: async (j, progress) => { const out = await put(j.name); await this.master(out, j, progress); await appendFile(out, j.mark); }, progress: o.progress });
  }
}
/** Television's colours, worked out as such and marked as such, so that no player has to guess. */
const COLOR = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];

function ffmpeg(args: string[], input: Uint8Array): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-loglevel', 'error', ...args], { stdio: ['pipe', 'pipe', 'inherit'] }), out: Buffer[] = [];
    ff.on('error', () => reject(new Error('ffmpeg is needed to read this sound, and it is not installed.')));
    ff.stdout.on('data', (d) => out.push(d)); ff.on('close', (code) => (code ? reject(new Error('the sound could not be read')) : resolve(new Uint8Array(Buffer.concat(out)))));
    ff.stdin.on('error', () => {}); ff.stdin.end(input);
  });
}
