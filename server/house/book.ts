import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

let n = 0;
/** Write beside the file and swap, so that a crash never leaves half of it. */
export async function put(file: string, data: string | Uint8Array): Promise<void> { await mkdir(dirname(file), { recursive: true, mode: 0o700 }); const part = `${file}.${process.pid}.${++n}.part`; await writeFile(part, data, { mode: 0o600 }); await rename(part, file); }
export const get = async <T,>(file: string): Promise<T | null> => { try { return JSON.parse(await readFile(file, 'utf8')) as T; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; } };
/** A small list that is held in memory and written whole. */
export class Book<T> {
  private file: string; private last: Promise<void> = Promise.resolve(); private dirty = false; data: T;
  constructor(file: string, empty: T) { this.file = file; this.data = empty; }
  async open() { this.data = (await get<T>(this.file)) ?? this.data; return this; }
  /** Save when nobody waits for it. A full disk is said in the server's own words and does not stop it. */
  later() { this.save().catch((e) => console.error('[house]', e instanceof Error ? e.message : e)); }
  save(): Promise<void> { if (this.dirty) return this.last; this.dirty = true; return (this.last = this.last.catch(() => {}).then(() => { this.dirty = false; return put(this.file, JSON.stringify(this.data, null, 1)); })); }
}
/** Work on one thing at a time, thing by thing. */
export class Turns { private queue = new Map<string, Promise<unknown>>(); do<T>(key: string, fn: () => Promise<T>): Promise<T> { const now = (this.queue.get(key) ?? Promise.resolve()).catch(() => {}).then(fn); this.queue.set(key, now); void now.catch(() => {}).then(() => { if (this.queue.get(key) === now) this.queue.delete(key); }); return now; } }
