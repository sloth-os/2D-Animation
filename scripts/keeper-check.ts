/**
 * Saves material on a real WebDAV server the way the editor does: tries the folder, sends files with awkward names, breaks the
 * line in the middle, catches up, reads everything back, and sees a change made there. Through the studio's relay, and straight.
 *
 * Run: node scripts/keeper-check.ts http://localhost:8080/remote.php/dav/files/admin/Studio/ NAME PASSWORD
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/app.ts';
import { readConfig } from '../server/config.ts';
import { newAsset } from '../src/engine/defaults.ts';
import type { Asset } from '../src/engine/types.ts';
import { Keeper, type Parcel, type Saved } from '../src/storage/keeper.ts';
import { NO_STORE, placeFor, tryStore, type StoreSettings } from '../src/storage/remote.ts';
import { Shelf } from '../src/storage/shelf.ts';

const [url, user = '', secret = ''] = process.argv.slice(2), store: StoreSettings = { ...NO_STORE, where: 'webdav', url, user, secret, auth: user ? 'basic' : 'none' };
const fail = (text: string): never => { console.error(`Failed: ${text}`); process.exit(1); };
let cut = false; const app = createApp({ config: readConfig({}) }), relay: Server = createServer((q, r) => { if (cut) { q.once('data', () => q.socket.destroy()); if (q.method !== 'PUT') q.socket.destroy(); } else void app.handler(q, r); });
await new Promise<void>((done) => { relay.listen(0, '127.0.0.1', () => done()); }); const at = `http://127.0.0.1:${(relay.address() as AddressInfo).port}`;
for (const [way, shelf] of [['through the relay', new Shelf(placeFor(store, { set: null, any: true, hosts: [] }, null), ((u: string, i: RequestInit) => fetch(at + u, i)) as typeof fetch)], ['straight', new Shelf(placeFor(store, null, null))]] as const) {
  await tryStore(shelf, false).catch((e) => fail(`${way}: ${e.message}`));
  const names = ['hero', 'Büro & 猫', 'a#b %20 + c', 'big', "it's (2)"], items = names.map((name, i) => { const blob = new Blob([new Uint8Array(name === 'big' ? 30_000_000 : 5000 + i).fill(i + 65)], { type: 'image/png' }); return { a: newAsset({ name, kind: 'image', mime: 'image/png', size: blob.size, provenance: { origin: 'imported' } }), blob }; });
  const blobs = new Map(items.map((x) => [x.a.id, x.blob])), notes = new Map<string, Saved | Parcel>(), wanted: Asset[] = items.map((x) => x.a);
  const open = () => new Keeper({ shelf, server: url, pause: 300, notes: { all: async () => [...notes.values()], put: async (x) => notes.set(x.id, x), delete: async (id) => notes.delete(id) }, blobs: { get: async (id) => blobs.get(id), put: async (id, b) => blobs.set(id, b), delete: async (id) => blobs.delete(id), keys: async () => [...blobs.keys()] }, wanted: async () => wanted, changed: () => {} });
  let k = open(); if (way !== 'straight') { setTimeout(() => { cut = true; }, 60); await k.sync(); cut = true; console.log(`  after the cut: ${k.state}, ${k.left} to go`); setTimeout(() => { cut = false; }, 500); for (let i = 0; i < 200 && k.state !== 'saved'; i++) await new Promise((r) => setTimeout(r, 100)); } else await k.sync();
  if (k.state !== 'saved' || k.left || k.newer.length || wanted.some((a) => !k.isSaved(a.id))) fail(`${way}: ${k.state} ${k.why} ${k.left} to go, ${k.newer.length} newer`);
  const list = await shelf.list('Assets/Pictures'), mine = wanted.filter((a) => list.filter((f) => f.name.includes(a.id)).length === 1); if (mine.length !== names.length) fail(`${way}: the names there are ${list.map((f) => f.name).join(', ')}`);
  // Another computer, with nothing but the film.
  notes.clear(); blobs.clear(); k.stop(); k = open(); if ((await k.bringBack()).length) fail(`${way}: files were lost`); for (const x of items) if (!Buffer.from(await blobs.get(x.a.id)!.arrayBuffer()).equals(Buffer.from(await x.blob.arrayBuffer()))) fail(`${way}: ${x.a.name} came back different`);
  const file = list.find((f) => f.name.includes(wanted[0].id))!; await shelf.put(file.path, new Blob(['changed by somebody'])); await k.sync(); if (k.newer.length !== 1) fail(`${way}: a change there was not seen`);
  if ((await k.post('Deliverables/film é.mp4', new Blob(['video']))).waiting) fail(`${way}: a finished video did not arrive`); k.stop(); for (const f of list) await shelf.remove(f.path); console.log(`  ${way}: saved, caught up, read back, and saw a change.`);
}
relay.close(); relay.closeAllConnections(); process.exit(0);
