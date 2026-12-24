import type { Project } from '../engine/types.ts';

/** Films, material and settings kept in this browser with IndexedDB. Nothing here leaves the device. */
export interface FilmRecord { id: string; name: string; updatedAt: number; seconds: number; scenes: number; poster?: string; project: Project }
export interface StoredBlob { id: string; blob: Blob }

const NAME = '2d-animation-studio', VERSION = 1;
export type StoreName = 'films' | 'blobs' | 'jobs' | 'settings';
let opened: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION), wait = setTimeout(() => { opened = null; reject(new Error('The browser’s storage does not answer.')); }, 5000);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of ['films', 'blobs', 'jobs']) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    request.onsuccess = () => { clearTimeout(wait); request.result.onversionchange = () => { request.result.close(); opened = null; }; resolve(request.result); };
    request.onerror = () => { clearTimeout(wait); opened = null; reject(request.error); };
  });
}
async function run<T>(name: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode), request = fn(tx.objectStore(name));
    // A write is safe only once its transaction completes.
    tx.oncomplete = () => resolve(request ? request.result : (undefined as T));
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('The browser could not save.'));
  });
}
export const db = {
  get: <T>(name: StoreName, key: string) => run<T | undefined>(name, 'readonly', (s) => s.get(key)),
  all: <T>(name: StoreName) => run<T[]>(name, 'readonly', (s) => s.getAll()),
  put: (name: Exclude<StoreName, 'settings'>, value: { id: string }) => run(name, 'readwrite', (s) => s.put(value)),
  set: (key: string, value: unknown) => run('settings', 'readwrite', (s) => s.put(value, key)),
  delete: (name: StoreName, key: string) => run(name, 'readwrite', (s) => s.delete(key)),
  keys: (name: StoreName) => run<IDBValidKey[]>(name, 'readonly', (s) => s.getAllKeys()),
};

/** Remove material that no saved film uses any more. */
export async function sweepBlobs(keep: Iterable<string> = []): Promise<number> {
  const used = new Set(keep);
  for (const film of await db.all<FilmRecord>('films')) for (const a of film.project.assets) used.add(a.id);
  const stale = (await db.keys('blobs')).filter((k) => !used.has(String(k)));
  for (const k of stale) await db.delete('blobs', String(k));
  return stale.length;
}
