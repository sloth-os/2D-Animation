import type { Asset } from '../engine/types.ts';
import { assetFile, ending, safeName } from './kinds.ts';
import { ShelfError, type Shelf, type ShelfFile } from './shelf.ts';

/** What was seen on the server the last time a file was right there. Kept in the browser, so that nothing is sent twice. */
export interface Saved { id: string; server: string; path: string; etag: string; size: number }
/** A finished file on its way to the server: it is not part of a film, so it waits here itself. */
export interface Parcel { id: string; server: string; path: string; blob: Blob }
export interface KeeperHost {
  shelf: Shelf;
  /** Which server and folder this is. */
  server: string;
  notes: { all(): Promise<(Saved | Parcel)[]>; put(x: Saved | Parcel): Promise<unknown>; delete(id: string): Promise<unknown> };
  blobs: { get(id: string): Promise<Blob | undefined>; put(id: string, blob: Blob): Promise<unknown>; delete(id: string): Promise<unknown>; keys(): Promise<string[]> };
  /** All material of all films in this browser, the open film's first. */
  wanted(): Promise<Asset[]>;
  changed(): void;
  /** Only one tab sends at a time. Resolves false when another one is at it. */
  alone?(work: () => Promise<void>): Promise<boolean>;
  /** Told when files arrive that were missing here. */
  arrived?(ids: string[]): void;
  /** The wait before the first new try, in milliseconds. */
  pause?: number;
}
export type KeeperState = 'working' | 'saved' | 'waiting' | 'refused' | 'full';
export interface Newer { asset: Asset; file: ShelfFile }
const FOLDER: Record<Asset['kind'], string> = { image: 'Assets/Pictures', audio: 'Assets/Sounds', video: 'Assets/Videos', font: 'Assets/Letters', model: 'Assets/Characters' }, LONGEST = 300_000;
/** The studio's own files carry the id of the material, so a file is found again whatever happened on the way. */
export const keptPath = (a: Asset, id = a.id) => { const file = assetFile(a), ext = ending(file); return `${FOLDER[a.kind]}/${safeName(file.slice(0, -ext.length - 1)).slice(0, 80)} ${id}.${ext}`; };
/** Films written by a script give their material ids of their own, which two films may share. There the contents make the id. */
async function lasting(a: Asset, blob: Blob): Promise<string> {
  if (/^ast_[\w-]+$/.test(a.id)) return a.id; const b = new Uint8Array(await blob.arrayBuffer()); let x = 0x811c9dc5, y = 0x1000193;
  for (let i = 0; i < b.length; i++) { x = Math.imul(x ^ b[i], 0x01000193); y = Math.imul(y ^ (b[i] + (i & 255)), 0x5bd1e995); } return `ast-${(x >>> 0).toString(36)}${(y >>> 0).toString(36)}`;
}
export const idIn = (name: string) => / (ast[\w-]+)\.[a-z0-9]+$/i.exec(name)?.[1] ?? null;
export const isParcel = (x: Saved | Parcel): x is Parcel => 'blob' in x;
/** The name for people, without the id. */
export const shownName = (name: string) => name.replace(/ ast[\w-]+(\.[a-z0-9]+)$/i, '$1');

/**
 * Keeps the material of all films on a WebDAV server. The browser always has a copy, so work goes on when the server is away;
 * what is missing there is worked out afresh each time by comparing both sides, and not from a list that could be lost.
 */
export class Keeper {
  state: KeeperState = 'waiting'; why = ''; /** When the next try is, or 0. */ next = 0;
  total = 0; left = 0; leftBytes = 0; newer: Newer[] = [];
  /** Files the server does not take, with its reason. */
  skipped = new Map<string, { name: string; why: string }>();
  private host: KeeperHost; private saved = new Map<string, Saved>(); private parcels = new Map<string, Parcel>(); private queue: Asset[] = []; private files = new Map<string, ShelfFile>();
  private timer: ReturnType<typeof setTimeout> | undefined; private tries = 0; private running: Promise<void> | null = null; private again = false; private closed = false; private foldersMade = false; private looked = 0; private loaded: Promise<void> | null = null;
  constructor(host: KeeperHost) { this.host = host; }

  isSaved(id: string) { return this.saved.has(id); }
  isWaiting(id: string) { return !this.saved.has(id) && this.queue.some((a) => a.id === id); }
  get parcelCount() { return this.parcels.size; }
  stop() { this.closed = true; clearTimeout(this.timer); }

  private load() { return this.loaded ??= this.host.notes.all().then((all) => { for (const n of all) if (isParcel(n)) this.parcels.set(n.id, n); else if (n.server === this.host.server) this.saved.set(n.id, n); }).catch((e) => { this.loaded = null; throw e; }); }
  private async write(s: Saved) { await this.host.notes.put(s); this.saved.set(s.id, s); }

  /** Compare both sides and send what is missing. Calls that come while it runs are answered by one more round. */
  sync(): Promise<void> {
    if (this.closed) return Promise.resolve(); if (this.running) { this.again = true; return this.running; }
    clearTimeout(this.timer); this.next = 0;
    return this.running = (async () => {
      do {
        this.again = false; const alone = this.host.alone ?? (async (w: () => Promise<void>) => { await w(); return true; });
        try { if (!(await alone(() => this.round()))) { this.state = 'working'; this.why = 'Another tab is saving.'; this.later(this.host.pause ?? 5000); } }
        catch (e) { this.fell(e); }
      } while (this.again && this.state === 'saved' && !this.closed);
      this.running = null; this.host.changed();
    })();
  }
  /** Something new, or a sign that the network is back: do not wait for the next try. */
  poke() { if (this.closed) return; if (this.running) { this.again = true; return; } if (this.state === 'refused') return; void this.sync(); }
  /** The person looked at the page again: compare, but not every moment. */
  glance() { if (this.state !== 'saved' || Date.now() - this.looked > 60_000) this.poke(); }

  private fell(e: unknown) {
    const s = e instanceof ShelfError ? e : null; this.why = e instanceof Error ? e.message : 'That did not work.';
    // A wrong password stays wrong, and trying it again and again can lock the account.
    if (s?.status === 401) { this.state = 'refused'; return; }
    this.state = s?.status === 507 ? 'full' : 'waiting';
    // Longer and longer, and never all browsers at the same moment.
    this.later(Math.min(LONGEST, (this.host.pause ?? 5000) * 2 ** Math.min(this.tries++, 8)) * (0.8 + Math.random() * 0.4));
  }
  private later(ms: number) { if (this.closed) return; clearTimeout(this.timer); this.next = Date.now() + ms; this.timer = setTimeout(() => void this.sync(), ms); }

  /** Every file in the folders that matter, by path. */
  private async look(assets: Asset[]): Promise<Map<string, ShelfFile>> {
    const up = (p: string) => p.split('/').slice(0, -1).join('/'), folders = new Set(Object.values(FOLDER)), all = new Map<string, ShelfFile>();
    for (const a of assets) for (const p of [this.saved.get(a.id)?.path, a.provenance.file?.path]) if (p) folders.add(up(p));
    for (const f of folders) { let list: ShelfFile[] = []; try { list = await this.host.shelf.list(f); } catch (e) { if (!(e instanceof ShelfError && (e.status === 404 || e.status === 409))) throw e; } for (const x of list) if (!x.folder) all.set(x.path, x); }
    return all;
  }
  private find(a: Asset, files: Map<string, ShelfFile>, byId: Map<string, ShelfFile>): ShelfFile | undefined { const s = this.saved.get(a.id); return (s && files.get(s.path)) || (a.provenance.file && files.get(a.provenance.file.path)) || byId.get(a.id); }
  private ids(files: Map<string, ShelfFile>) { const out = new Map<string, ShelfFile>(); for (const f of files.values()) { const id = idIn(f.name); if (id) out.set(id, f); } return out; }

  private async round() {
    await this.load(); this.state = 'working'; this.why = ''; this.host.changed();
    const seen = new Set<string>(), wanted = (await this.host.wanted()).filter((a) => !seen.has(a.id) && seen.add(a.id)), have = new Set(await this.host.blobs.keys());
    // Known before the server answers, so that an outage shows how much is waiting.
    this.total = wanted.length; this.queue = wanted.filter((a) => have.has(a.id) && !this.saved.has(a.id) && !this.skipped.has(a.id)); this.count(); this.host.changed();
    const files = await this.look(wanted), byId = this.ids(files), queue: Asset[] = [], newer: Newer[] = []; this.files = files;
    for (const a of wanted) {
      const file = this.find(a, files, byId), s = this.saved.get(a.id);
      if (!file) { if (s) { await this.host.notes.delete(a.id); this.saved.delete(a.id); } if (have.has(a.id)) queue.push(a); continue; }
      if (s && s.path === file.path && s.etag === file.etag) continue;
      if (await this.isSame(a, file, s)) await this.write({ id: a.id, server: this.host.server, path: file.path, etag: file.etag, size: file.size }); else newer.push({ asset: a, file });
    }
    this.newer = newer; this.queue = queue.filter((a) => !this.skipped.has(a.id)); this.looked = Date.now(); this.count(); this.host.changed();
    if (this.queue.length || this.parcels.size) await this.send();
    this.tries = 0; this.state = 'saved'; this.why = '';
  }
  /** A new mark on a file can mean a new version, or only that the server was moved or restored. The contents decide. */
  private async isSame(a: Asset, file: ShelfFile, s: Saved | undefined): Promise<boolean> {
    const mine = await this.host.blobs.get(a.id); if (!mine) return true; if (mine.size !== file.size) return false;
    if (!s && idIn(file.name) === a.id) return true; // Sent before, and the answer was lost.
    const { blob } = await this.host.shelf.get(file.path, file.size), [x, y] = await Promise.all([mine.arrayBuffer(), blob.arrayBuffer()]), p = new Uint8Array(x), q = new Uint8Array(y); if (p.length !== q.length) return false; for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false; return true;
  }
  private count() { this.left = this.queue.length + this.parcels.size; this.leftBytes = this.queue.reduce((n, a) => n + a.size, 0) + [...this.parcels.values()].reduce((n, p) => n + p.blob.size, 0); }

  private async send() {
    if (!this.foldersMade) { for (const f of [...Object.values(FOLDER), 'Deliverables']) await this.host.shelf.makeFolder(f); this.foldersMade = true; }
    const work: (() => Promise<void>)[] = [...[...this.parcels.values()].map((p) => () => this.sendParcel(p)), ...this.queue.map((a) => () => this.sendAsset(a))]; let next = 0, stop: unknown = null;
    await Promise.all(Array.from({ length: Math.min(3, work.length) }, async () => {
      while (next < work.length && !stop && !this.closed) try { await work[next++](); this.tries = 0; this.count(); this.host.changed(); } catch (e) { stop ??= e; }
    }));
    if (stop) { this.foldersMade = false; throw stop; }
  }
  /** Under a passing name first, and then its own: nobody ever finds half a file under a real name. */
  private async deliver(path: string, blob: Blob, mark: string): Promise<ShelfFile | null> {
    const { shelf } = this.host, tmp = `${path.split('/').slice(0, -1).join('/')}/.${mark}.uploading`; await shelf.put(tmp, blob);
    try { await shelf.move(tmp, path); }
    catch (e) {
      if (!(e instanceof ShelfError) || e.status === 0 || e.status === 401) throw e; await shelf.remove(tmp).catch(() => {}); if (e.status === 412) return shelf.about(path);
      // Some servers behind others cannot rename, because they do not know their own address.
      if (await shelf.about(path)) return shelf.about(path); await shelf.put(path, blob);
    }
    const there = await shelf.about(path); if (!there) throw new ShelfError(0, 'The server lost a file on the way.'); if (there.size !== blob.size) { await shelf.remove(path).catch(() => {}); throw new ShelfError(0, 'A file arrived incomplete.'); } return there;
  }
  private async sendAsset(a: Asset) {
    const blob = await this.host.blobs.get(a.id), done = () => { this.queue = this.queue.filter((x) => x.id !== a.id); }; if (!blob) { done(); return; }
    const id = await lasting(a, blob), path = keptPath(a, id), known = this.files.get(path); let there: ShelfFile | null;
    try { there = known?.size === blob.size ? known : await this.deliver(path, blob, id); }
    catch (e) { if (e instanceof ShelfError && [400, 413, 414, 415, 422].includes(e.status)) { this.skipped.set(a.id, { name: a.name, why: e.message }); done(); return; } throw e; }
    if (there && there.size === blob.size) await this.write({ id: a.id, server: this.host.server, path: there.path, etag: there.etag, size: there.size }); else this.again = true; done();
  }
  private async sendParcel(p: Parcel) { await this.host.shelf.put(p.path, p.blob); const there = await this.host.shelf.about(p.path); if (there?.size !== p.blob.size) throw new ShelfError(0, 'A file arrived incomplete.'); await this.host.notes.delete(p.id); this.parcels.delete(p.id); }

  /** Save a finished file such as a video. When the server is away it waits in the browser and goes later. */
  async post(path: string, blob: Blob): Promise<{ path: string; waiting: boolean }> {
    const parcel: Parcel = { id: `out:${path}`, server: this.host.server, path, blob }; await this.load(); await this.host.notes.put(parcel); this.parcels.set(parcel.id, parcel); this.count(); this.host.changed();
    if (this.running) this.again = true; await this.sync(); if (this.parcels.has(parcel.id) && this.state === 'saved') await this.sync(); return { path, waiting: this.parcels.has(parcel.id) };
  }
  /** This material came from the server, so it is there already. */
  async adopt(id: string, file: ShelfFile) { await this.load(); await this.write({ id, server: this.host.server, path: file.path, etag: file.etag, size: file.size }); }

  /** Bring back a file that is not in the browser. */
  async fetch(a: Asset): Promise<Blob | null> {
    await this.load(); const path = this.saved.get(a.id)?.path ?? a.provenance.file?.path; let file = path ? await this.host.shelf.about(path) : null;
    if (!file) { const files = await this.look([a]); file = this.find(a, files, this.ids(files)) ?? null; } if (!file) return null;
    const { blob } = await this.host.shelf.get(file.path, file.size); if (blob.size !== file.size) throw new ShelfError(0, 'The connection broke off.');
    const typed = new Blob([blob], { type: a.mime }); await this.host.blobs.put(a.id, typed); await this.write({ id: a.id, server: this.host.server, path: file.path, etag: file.etag, size: file.size }); return typed;
  }
  /** Before the server is let go: everything that only it has comes back. Resolves to the names that could not. */
  async bringBack(progress?: (done: number, all: number) => void): Promise<string[]> {
    const have = new Set(await this.host.blobs.keys()), missing = (await this.host.wanted()).filter((a, i, all) => !have.has(a.id) && all.findIndex((x) => x.id === a.id) === i), lost: string[] = []; let n = 0; progress?.(0, missing.length);
    for (const a of missing) { if (!(await this.fetch(a))) lost.push(a.name); progress?.(++n, missing.length); } return lost;
  }
  /** Make room in the browser: let go of copies that the server certainly has. `keep` is what the open film needs. */
  async makeRoom(bytes: number, keep: Set<string>): Promise<number> {
    await this.load(); const mine = [...this.saved.values()].filter((s) => !keep.has(s.id)); if (!mine.length) return 0;
    const files = await this.look(mine.map((s) => ({ id: s.id, provenance: {} }) as Asset)); let freed = 0;
    for (const s of mine.sort((a, b) => b.size - a.size)) { if (freed >= bytes) break; const f = files.get(s.path); if (!f || f.etag !== s.etag || f.size !== s.size || !(await this.host.blobs.get(s.id))) continue; await this.host.blobs.delete(s.id); freed += s.size; }
    return freed;
  }
}
