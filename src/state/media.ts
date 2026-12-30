import type { Resources } from '../engine/render.ts';
import { Sharp } from '../engine/sharp.ts';
import { figures } from '../engine/space/figure.ts';
import type { Asset, Pcm, Project } from '../engine/types.ts';
import { db, type StoredBlob } from '../storage/db.ts';

/** Decoded pictures, sounds and videos for the open film, and the sheets the renderer draws on. */
export class Media implements Resources {
  private images = new Map<string, ImageBitmap>();
  /** Vector pictures as they are, to be drawn at any size. */
  private vectors = new Map<string, HTMLImageElement>();
  private sharp = new Sharp<ImageBitmap | HTMLCanvasElement>();
  private sounds = new Map<string, Pcm>();
  private videos = new Map<string, HTMLVideoElement>();
  private fonts = new Map<string, FontFace>();
  private figures = new Set<string>();
  private urls = new Map<string, string>();
  private loading = new Map<string, Promise<void>>();
  private listeners = new Set<() => void>();
  private pool: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] = [];
  private used = 0;
  failed = new Map<string, string>();
  /** Brings material that is not in this browser from where else it is kept. */
  absent: ((asset: Asset) => Promise<Blob | null>) | null = null;

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private changed() { for (const fn of [...this.listeners]) fn(); }

  /** Sheets are reused from frame to frame. Call this before drawing each frame. */
  beginFrame() { this.used = 0; }
  createCanvas(width: number, height: number) {
    let own = this.pool[this.used];
    if (!own) { const canvas = document.createElement('canvas'); own = { canvas, ctx: canvas.getContext('2d')! }; this.pool.push(own); }
    this.used++;
    if (own.canvas.width !== width || own.canvas.height !== height) { own.canvas.width = width; own.canvas.height = height; }
    else { own.ctx.setTransform(1, 0, 0, 1, 0, 0); own.ctx.globalAlpha = 1; own.ctx.globalCompositeOperation = 'source-over'; own.ctx.clearRect(0, 0, width, height); }
    return own;
  }
  image(id: string, across?: number): ImageBitmap | HTMLCanvasElement | null {
    const base = this.images.get(id) ?? null, vector = this.vectors.get(id); if (!base || !vector || !across) return base;
    return this.sharp.at(id, base, across, (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(vector, 0, 0, w, h); return c; });
  }
  sound = (id: string): Pcm | null => this.sounds.get(id) ?? null;
  video(id: string, _seconds: number) { const v = this.videos.get(id); return v && v.readyState >= 2 ? v : null; }

  /** Bring every video to its moment and wait: exact, for export and stills. */
  async seek(list: { assetId: string; seconds: number }[]) {
    await Promise.all(list.map(({ assetId, seconds }) => {
      const v = this.videos.get(assetId);
      if (!v) return;
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - seconds) < 0.002 && !v.seeking && v.readyState >= 2) return;
      return new Promise<void>((resolve) => {
        const done = () => { clearTimeout(t); v.removeEventListener('seeked', done); resolve(); }, t = setTimeout(done, 4000);
        v.addEventListener('seeked', done); v.currentTime = seconds;
      });
    }));
  }
  /** Keep videos roughly in time while the film plays. */
  follow(list: { assetId: string; seconds: number; retimed?: boolean }[], filming: boolean) {
    const wanted = new Map(list.map((x) => [x.assetId, x]));
    for (const [id, v] of this.videos) {
      const x = wanted.get(id);
      if (!x) { if (!v.paused) v.pause(); continue; }
      // A shot with its own timing is shown picture by picture.
      const t = x.seconds, playing = filming && !x.retimed;
      if (Math.abs(v.currentTime - t) > (playing ? 0.2 : 0.01) && !v.seeking) v.currentTime = t;
      if (playing && v.paused) void v.play().catch(() => {}); else if (!playing && !v.paused) v.pause();
    }
  }

  /** How many pictures and videos can be drawn now: a preview made with fewer is out of date. */
  get pictures() { return this.images.size + this.videos.size + this.figures.size; }
  /** Is this material here and decoded? It can come later, from the server. */
  has(id: string) { return this.images.has(id) || this.sounds.has(id) || this.videos.has(id) || this.fonts.has(id) || this.figures.has(id); }
  async load(project: Project) { await Promise.all(project.assets.map((a) => this.ensure(a))); }
  ensure(asset: Asset): Promise<void> {
    if (this.has(asset.id)) return Promise.resolve();
    let work = this.loading.get(asset.id);
    if (!work) {
      work = (async () => {
        try {
          const blob = (await db.get<StoredBlob>('blobs', asset.id))?.blob ?? await this.absent?.(asset);
          if (!blob) throw new Error('not on this device');
          await this.decode(asset, blob); this.failed.delete(asset.id);
        } catch (error) { this.failed.set(asset.id, error instanceof Error ? error.message : String(error)); }
        this.loading.delete(asset.id); this.changed();
      })();
      this.loading.set(asset.id, work);
    }
    return work;
  }
  private async decode(asset: Asset, blob: Blob) {
    if (asset.kind === 'image') { if (blob.type === 'image/svg+xml') this.vectors.set(asset.id, await openVector(blob)); this.images.set(asset.id, await decodeImage(blob)); }
    else if (asset.kind === 'font') { const f = new FontFace(`font-${asset.id}`, await blob.arrayBuffer()); await f.load(); document.fonts.add(f); this.fonts.set(asset.id, f); }
    else if (asset.kind === 'model') { const [{ readFigure }, { lookHere }] = await Promise.all([import('../engine/space/bring.ts'), import('../engine/space/dots.ts')]); figures.set(asset.id, await readFigure(new Uint8Array(await blob.arrayBuffer()), asset.name, lookHere)); this.figures.add(asset.id); }
    else if (asset.kind === 'audio') this.sounds.set(asset.id, await decodeAudio(blob));
    else {
      const url = URL.createObjectURL(blob); this.urls.set(asset.id, url);
      const v = await openVideo(url); this.videos.set(asset.id, v);
      v.addEventListener('seeked', () => this.changed());
    }
  }
  /** Address of stored material for the page (thumbnails, audio players). */
  async url(id: string): Promise<string | null> {
    if (!this.urls.has(id)) { const stored = await db.get<StoredBlob>('blobs', id); if (!stored) return null; if (!this.urls.has(id)) this.urls.set(id, URL.createObjectURL(stored.blob)); }
    return this.urls.get(id)!;
  }
  /** Forget everything when another film opens. */
  clear() {
    for (const f of this.fonts.values()) document.fonts.delete(f); this.fonts.clear(); for (const id of this.figures) figures.drop(id); this.figures.clear();
    for (const b of this.images.values()) b.close?.();
    for (const v of this.videos.values()) { v.pause(); v.removeAttribute('src'); v.load(); }
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.images.clear(); this.vectors.clear(); this.sharp.clear(); this.sounds.clear(); this.videos.clear(); this.urls.clear(); this.failed.clear();
  }
}

async function decodeImage(blob: Blob): Promise<ImageBitmap> {
  if (blob.type !== 'image/svg+xml') return createImageBitmap(blob);
  const img = await openVector(blob), w = img.naturalWidth || 1024, h = img.naturalHeight || 1024, k = Math.max(1, 1024 / Math.max(w, h)), canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return createImageBitmap(canvas);
}
/** Browsers only decode SVG through an <img>, where its scripts and outside links do not run. */
async function openVector(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}
let decoder: OfflineAudioContext | null = null;
export async function decodeAudio(blob: Blob): Promise<Pcm> {
  decoder ??= new OfflineAudioContext(2, 1, 48000);
  const buffer = await decoder.decodeAudioData(await blob.arrayBuffer());
  return { sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i).slice()) };
}
function openVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadeddata = () => resolve(v); v.onerror = () => reject(new Error('This browser cannot play the video.'));
    v.src = url; v.load();
  });
}

/** What a file is, from its contents. File names and types can be wrong. */
export async function measure(blob: Blob, kind: Asset['kind']): Promise<Pick<Asset, 'width' | 'height' | 'seconds'>> {
  if (kind === 'image') { const b = await decodeImage(blob); const size = { width: b.width, height: b.height }; b.close?.(); return size; }
  if (kind === 'audio') { const p = await decodeAudio(blob); return { seconds: p.channels[0].length / p.sampleRate }; }
  if (kind === 'font') { await new FontFace('probe', await blob.arrayBuffer()).load(); return {}; }
  if (kind === 'model') return {};
  const url = URL.createObjectURL(blob);
  try { const v = await openVideo(url); return { width: v.videoWidth, height: v.videoHeight, seconds: v.duration }; } finally { URL.revokeObjectURL(url); }
}
export function kindOf(mime: string, name = ''): Asset['kind'] | null {
  const type = mime.split('/')[0];
  if (type === 'image' || type === 'audio' || type === 'video' || type === 'font' || type === 'model') return type;
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'].includes(ext) ? 'image' : ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'opus', 'aac'].includes(ext) ? 'audio' : ['mp4', 'webm', 'mov', 'm4v'].includes(ext) ? 'video' : ['ttf', 'otf', 'woff', 'woff2'].includes(ext) ? 'font' : ['glb', 'vrm', 'figure', 'set'].includes(ext) ? 'model' : null;
}
