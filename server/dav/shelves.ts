import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, readdir, realpath, rename, rm, stat, statfs, utimes } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Asset } from '../../src/engine/types.ts';
import { isUsed } from '../../src/state/swap.ts';
import { assetFile, ending, kindOfName, TYPES } from '../../src/storage/kinds.ts';
import type { Headless } from '../headless.ts';

export interface Entry { name: string; folder: boolean; size: number; modified: Date; created: Date; type: string; etag: string }
/** A folder tree that WebDAV can show. Paths are lists of names, already checked. */
export interface Shelf {
  stat(path: string[]): Promise<Entry | null>;
  list(path: string[]): Promise<Entry[]>;
  read(path: string[], range?: { start: number; end: number }): Promise<Readable>;
  write(path: string[], body: Readable, modified?: Date): Promise<void>;
  makeFolder(path: string[]): Promise<void>;
  remove(path: string[]): Promise<void>;
  /** Rename inside this shelf; the target does not exist. */
  move(from: string[], to: string[]): Promise<void>;
  touch?(path: string[], modified: Date): Promise<void>;
  space?(): Promise<{ free: number; used: number } | null>;
}
/** An answer that is a refusal, with a sentence a person can use. */
export class Refused extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
const MORE: Record<string, string> = { html: 'text/html; charset=utf-8', json: 'application/json', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', srt: 'application/x-subrip', vtt: 'text/vtt', pdf: 'application/pdf', zip: 'application/zip', '2dfilm': 'application/zip', psd: 'image/vnd.adobe.photoshop' };
export const typeOf = (name: string) => (Object.hasOwn(TYPES, ending(name)) ? TYPES[ending(name)] : Object.hasOwn(MORE, ending(name)) ? MORE[ending(name)] : 'application/octet-stream');
/** Little files that Finder, Explorer and editors leave everywhere. They are kept in memory only and never listed. */
export const isJunk = (name: string) => /^(\._.*|\.DS_Store|\.Spotlight-V100|\.Trashes|\.fseventsd|\.TemporaryItems|\.apdisk|\.hidden|\.metadata_never_index.*|\.VolumeIcon\.icns|\.ql_disablethumbnails|\.ql_disablecache|Thumbs\.db|desktop\.ini|autorun\.inf|folder\.(jpg|gif)|\.~lock\..*#|~\$.*)$/i.test(name);

/** The date of folders that are not on a disk. */
export const STARTED = new Date();
const KEEP = 30 * 24 * 3600_000;
/** A real folder on this computer's disk. */
export class DiskShelf implements Shelf {
  private root: string; private store: string;
  /** `store` is where unfinished uploads and deleted files are kept: on the same disk, and never shown. */
  constructor(root: string, store: string) { this.root = root; this.store = store; }
  /** Links are never followed: they could lead out of the folder. */
  private async at(path: string[]): Promise<string> {
    const file = join(this.root, ...path), folder = path.length ? join(file, '..') : file, base = await realpath(this.root).catch(() => null), real = await realpath(folder).catch(() => null);
    if (base && real && real !== base && !real.startsWith(base + sep)) throw new Refused(403, 'This leads out of the folder.');
    return file;
  }
  private entry(name: string, s: import('node:fs').Stats): Entry { const folder = s.isDirectory(); return { name, folder, size: folder ? 0 : s.size, modified: s.mtime, created: s.birthtimeMs ? s.birthtime : s.mtime, type: folder ? 'httpd/unix-directory' : typeOf(name), etag: `"${s.ino.toString(36)}-${s.size.toString(36)}-${Math.round(s.mtimeMs * 1000).toString(36)}"` }; }
  async stat(path: string[]) {
    let file; try { file = await this.at(path); } catch { return null; }
    const s = await lstat(file).catch(() => null); if (!s) return path.length ? null : { name: '', folder: true, size: 0, modified: STARTED, created: STARTED, type: 'httpd/unix-directory', etag: '"empty"' };
    return s.isFile() || s.isDirectory() ? this.entry(path.at(-1) ?? '', s) : null;
  }
  async list(path: string[]) {
    const folder = await this.at(path), names = await readdir(folder).catch(() => [] as string[]), out: Entry[] = [];
    for (const name of names) { if (isJunk(name)) continue; const s = await lstat(join(folder, name)).catch(() => null); if (s && (s.isFile() || s.isDirectory())) out.push(this.entry(name, s)); }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  async read(path: string[], range?: { start: number; end: number }) { return createReadStream(await this.at(path), range); }
  async write(path: string[], body: Readable, modified?: Date) {
    const file = await this.at(path), part = join(this.store, 'parts', randomUUID()); await mkdir(join(this.store, 'parts'), { recursive: true });
    // Whoever reads the old file meanwhile sees all of it, and an upload that breaks off leaves it as it was.
    try { await pipeline(body, createWriteStream(part)); if (modified) await utimes(part, modified, modified); await rename(part, file); }
    catch (e) { await rm(part, { force: true }); if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw new Refused(507, 'The disk is full.'); throw e; }
  }
  async makeRoot() { await mkdir(this.root, { recursive: true }); }
  async makeFolder(path: string[]) { if (path.length) await mkdir(await this.at(path)); }
  /** Deleted things stay a month in a hidden folder, because a network folder has no bin of its own. */
  async remove(path: string[]) { const file = await this.at(path), bin = join(this.store, 'deleted', `${Date.now()}-${randomUUID().slice(0, 8)}`); await mkdir(bin, { recursive: true }); await rename(file, join(bin, path.at(-1)!)); }
  async sweep() {
    for (const name of await readdir(join(this.store, 'deleted')).catch(() => [] as string[])) if (/^\d{13}-[\da-f]{8}$/.test(name) && Date.now() - parseInt(name, 10) > KEEP) await rm(join(this.store, 'deleted', name), { recursive: true, force: true });
    for (const name of await readdir(join(this.store, 'parts')).catch(() => [] as string[])) { const f = join(this.store, 'parts', name), s = await stat(f).catch(() => null); if (s && Date.now() - s.mtimeMs > 24 * 3600_000) await rm(f, { force: true }); }
  }
  async move(from: string[], to: string[]) { await rename(await this.at(from), await this.at(to)); }
  async touch(path: string[], modified: Date) { await utimes(await this.at(path), modified, modified); }
  async space() { const s = await statfs(this.root).catch(() => null); return s ? { free: s.bavail * s.bsize, used: (s.blocks - s.bfree) * s.bsize } : null; }
}

/** Files in memory: the leftovers of other programs. Small, and gone after a restart. */
export class MemoryShelf implements Shelf {
  private files = new Map<string, { bytes: Buffer | null; modified: Date }>(); private limit: number;
  constructor(limit = 32 * 1024 * 1024) { this.limit = limit; }
  private key(p: string[]) { return p.join('/'); }
  async stat(p: string[]) { const f = this.files.get(this.key(p)); return f ? { name: p.at(-1)!, folder: !f.bytes, size: f.bytes?.length ?? 0, modified: f.modified, created: f.modified, type: f.bytes ? 'application/octet-stream' : 'httpd/unix-directory', etag: `"m${f.modified.getTime().toString(36)}-${f.bytes?.length ?? 0}"` } : null; }
  async list(p: string[]) { const under = `${this.key(p)}/`, out: Entry[] = []; for (const k of this.files.keys()) if (k.startsWith(under) && !k.slice(under.length).includes('/')) out.push((await this.stat(k.split('/')))!); return out; }
  async read(p: string[], range?: { start: number; end: number }) { const b = this.files.get(this.key(p))?.bytes; if (!b) throw new Refused(404, 'There is no such file.'); return Readable.from([range ? b.subarray(range.start, range.end + 1) : b]); }
  async write(p: string[], body: Readable, modified = new Date()) {
    const bytes = await collect(body, this.limit); this.files.delete(this.key(p)); this.files.set(this.key(p), { bytes, modified });
    let all = 0; for (const f of this.files.values()) all += f.bytes?.length ?? 0; for (const [k, f] of this.files) { if (all <= this.limit && this.files.size < 4000) break; if (k !== this.key(p)) { all -= f.bytes?.length ?? 0; this.files.delete(k); } }
  }
  async makeFolder(p: string[]) { this.files.set(this.key(p), { bytes: null, modified: new Date() }); }
  async remove(p: string[]) { const k = this.key(p); for (const x of [...this.files.keys()]) if (x === k || x.startsWith(`${k}/`)) this.files.delete(x); }
  async move(from: string[], to: string[]) { const a = this.key(from), b = this.key(to); for (const [k, f] of [...this.files]) if (k === a || k.startsWith(`${a}/`)) { this.files.delete(k); this.files.set(b + k.slice(a.length), f); } }
}
export async function collect(body: Readable, limit: number): Promise<Buffer> { const parts: Buffer[] = []; let n = 0; for await (const p of body) { if ((n += p.length) > limit) throw new Refused(413, 'This file is too large for this folder.'); parts.push(p); } return Buffer.concat(parts); }

const FOLDERS: Record<string, Asset['kind']> = { Pictures: 'image', Sounds: 'audio', Videos: 'video' }, GRACE = 60_000, LARGEST = 512 * 1024 * 1024;
/**
 * The material of the open film as folders of files. Saving over a file puts the new version wherever the film shows the old one.
 * Programs save in roundabout ways (write a temporary file, move the old one away, move the new one in), so a file that is
 * moved away or deleted while the film uses it is only hidden for a minute: the next file of that name takes its place.
 */
export class FilmShelf implements Shelf {
  private film: Headless; private waiting = new MemoryShelf(LARGEST); private hidden = new Map<string, number>();
  constructor(film: Headless) { this.film = film; }
  private assets(folder: string, all = false): Map<string, Asset> {
    const out = new Map<string, Asset>();
    for (const a of this.film.store.project.assets) { if (a.kind !== FOLDERS[folder] || !this.film.material.has(a.id)) continue; let name = assetFile(a); for (let i = 2; out.has(name); i++) name = assetFile(a).replace(/(\.[^.]+)$/, ` (${i})$1`); out.set(name, a); }
    if (!all) for (const [name, a] of out) if ((this.hidden.get(a.id) ?? 0) > Date.now()) out.delete(name);
    return out;
  }
  private folder(p: string[]) { if (!Object.hasOwn(FOLDERS, p[0])) throw new Refused(403, 'Put material into Pictures, Sounds or Videos.'); if (p.length > 2) throw new Refused(403, 'These folders have no folders inside.'); return p[0]; }
  private about(name: string, a: Asset): Entry { const at = new Date(a.createdAt), when = Number.isNaN(at.getTime()) ? new Date(0) : at; return { name, folder: false, size: this.film.material.get(a.id)!.length, modified: when, created: when, type: a.mime.split(';')[0], etag: `"${a.id}"` }; }
  private box(name: string): Entry { return { name, folder: true, size: 0, modified: STARTED, created: STARTED, type: 'httpd/unix-directory', etag: '"film"' }; }
  async stat(p: string[]) {
    if (!p.length) return this.box(''); if (p.length > 2 || !Object.hasOwn(FOLDERS, p[0])) return null; if (p.length === 1) return this.box(p[0]);
    const w = await this.waiting.stat(p); if (w) return w; const a = this.assets(p[0]).get(p[1]); return a ? this.about(p[1], a) : null;
  }
  async list(p: string[]) { return p.length ? [...this.assets(p[0])].map(([name, a]) => this.about(name, a)) : Object.keys(FOLDERS).map((n) => this.box(n)); }
  async read(p: string[], range?: { start: number; end: number }) {
    if (await this.waiting.stat(p)) return this.waiting.read(p, range);
    const a = this.assets(p[0]).get(p[1]); if (!a) throw new Refused(404, 'There is no such file.'); const b = Buffer.from(this.film.material.get(a.id)!); return Readable.from([range ? b.subarray(range.start, range.end + 1) : b]);
  }
  async write(p: string[], body: Readable) {
    const folder = this.folder(p); if (p.length < 2) throw new Refused(403, 'Put material into Pictures, Sounds or Videos.');
    const bytes = await collect(body, LARGEST), kind = kindOfName(p[1]);
    // An empty file is a promise of one, and a strange ending is a program's temporary file: both wait in memory.
    if (!bytes.length || !kind) { await this.waiting.write(p, Readable.from([bytes])); return; }
    if (kind !== FOLDERS[folder]) throw new Refused(415, `This does not belong in ${folder}.`);
    const old = this.assets(folder, true).get(p[1]), name = p[1].replace(/\.[^.]+$/, '');
    if (old && Buffer.compare(bytes, this.film.material.get(old.id)!) === 0) this.hidden.delete(old.id);
    else {
      try { if (old) await this.film.replace(old.id, new Uint8Array(bytes), TYPES[ending(p[1])]); else await this.film.add(new Uint8Array(bytes), { name, kind, mime: TYPES[ending(p[1])], provenance: { origin: 'imported' } }); }
      catch { throw new Refused(415, 'The studio cannot read this file.'); }
      await this.film.flush();
    }
    await this.waiting.remove(p);
  }
  async makeFolder() { throw new Refused(403, 'The film’s material has no folders of its own.'); }
  async remove(p: string[]) {
    if (p.length < 2) throw new Refused(403, 'This folder belongs to the film.'); if (await this.waiting.stat(p)) { await this.waiting.remove(p); return; }
    const a = this.assets(p[0]).get(p[1]); if (!a) return;
    if (isUsed(this.film.store.project, a.id)) { this.hidden.set(a.id, Date.now() + GRACE); return; }
    this.film.store.update(`Remove ${a.name}`, (d) => { d.assets = d.assets.filter((x) => x.id !== a.id); }); await this.film.flush();
  }
  async move(from: string[], to: string[]) {
    if (from.length < 2 || this.folder(to) !== from[0] || to.length < 2) throw new Refused(403, 'Material stays in its own folder.');
    if (await this.waiting.stat(from)) { const body = await this.waiting.read(from); if (kindOfName(to[1])) { await this.write(to, body); await this.waiting.remove(from); } else await this.waiting.move(from, to); return; }
    const a = this.assets(from[0]).get(from[1]); if (!a) throw new Refused(404, 'There is no such file.');
    if (!kindOfName(to[1])) { await this.waiting.write(to, await this.read(from)); this.hidden.set(a.id, Date.now() + GRACE); return; }
    if (TYPES[ending(to[1])] !== TYPES[ending(from[1])]) throw new Refused(415, 'A new ending does not change what is in the file.');
    this.film.store.update(`Rename ${a.name}`, (d) => { const x = d.assets.find((y) => y.id === a.id); if (x) x.name = to[1].replace(/\.[^.]+$/, ''); }); await this.film.flush();
  }
}
