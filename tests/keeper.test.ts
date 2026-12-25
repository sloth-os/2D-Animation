import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { readConfig } from '../server/config.ts';
import { newAsset } from '../src/engine/defaults.ts';
import type { Asset } from '../src/engine/types.ts';
import { idIn, Keeper, keptPath, shownName, type Parcel, type Saved } from '../src/storage/keeper.ts';
import { cleanAddress, locked, NO_STORE, placeFor, readable, serverKey, tryStore, type StoreSettings } from '../src/storage/remote.ts';
import { Shelf, ShelfError } from '../src/storage/shelf.ts';

let dir = '', far: Server, near: Server, farAt = '', nearAt = '', n = 0;
/** What goes wrong at the far server, by method: a status, or a broken line. */
let trouble: ((method: string, path: string) => number | 'cut' | 'lost' | null) | null = null, asked: string[] = [];
const listen = (s: Server) => new Promise<string>((done) => { s.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)); });
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'keeper-')); const files = createApp({ config: readConfig({ STUDIO_FILES: join(dir, 'far'), STUDIO_DAV_PASSWORD: 'pä ss' }) });
  far = createServer((q, r) => {
    asked.push(`${q.method} ${decodeURIComponent(q.url!)}`); const t = trouble?.(q.method!, decodeURIComponent(q.url!));
    if (t === 'cut') { q.once('data', () => q.socket.destroy()); if (q.method !== 'PUT') q.socket.destroy(); return; } if (typeof t === 'number') { q.resume(); r.writeHead(t).end(); return; }
    // The work is done, and the answer never arrives.
    if (t === 'lost') { r.writeHead = (() => { q.socket.destroy(); return r; }) as never; }
    void files.handler(q, r);
  }); farAt = await listen(far);
  const app = createApp({ config: readConfig({ STUDIO_FILES: join(dir, 'near') }) }); near = createServer((q, r) => void app.handler(q, r)); nearAt = await listen(near);
});
afterAll(async () => { for (const s of [far, near]) { s.close(); s.closeAllConnections(); } await rm(dir, { recursive: true, force: true }); });
beforeEach(() => { trouble = null; asked = []; });

const store = (more: Partial<StoreSettings> = {}): StoreSettings => ({ ...NO_STORE, where: 'webdav', url: `${farAt}/dav/Assets/room${n}/`, user: 'studio', secret: 'pä ss', ...more });
const straight = (s = store()) => new Shelf(placeFor(s, null, null));
/** The same through the studio's own server, as a page does it. */
const relayed = (s = store()) => new Shelf(placeFor(s, { set: null, any: true, hosts: [] }, null), ((u: string, i: RequestInit) => fetch(nearAt + u, i)) as typeof fetch);
const asset = (name: string, bytes: Uint8Array<ArrayBuffer> | string, more: Partial<Asset> = {}) => { const blob = new Blob([bytes], { type: 'image/png' }); return { blob, a: { ...newAsset({ name, kind: 'image', mime: 'image/png', size: blob.size, provenance: { origin: 'imported' } }), ...more } }; };
/** A browser, with its storage. */
function browser(shelf: Shelf, items: ReturnType<typeof asset>[] = [], pause = 20) {
  const blobs = new Map(items.map((x) => [x.a.id, x.blob])), notes = new Map<string, Saved | Parcel>(), wanted = items.map((x) => x.a), states: string[] = [];
  const open = () => new Keeper({ shelf, server: 's', pause, notes: { all: async () => [...notes.values()], put: async (x) => notes.set(x.id, x), delete: async (id) => notes.delete(id) }, blobs: { get: async (id) => blobs.get(id), put: async (id, b) => blobs.set(id, b), delete: async (id) => blobs.delete(id), keys: async () => [...blobs.keys()] }, wanted: async () => wanted, changed: () => { if (states.at(-1) !== keeper.state) states.push(keeper.state); } });
  let keeper = open(); return { get keeper() { return keeper; }, blobs, notes, wanted, states, add(x: ReturnType<typeof asset>) { blobs.set(x.a.id, x.blob); wanted.push(x.a); }, reload() { keeper.stop(); keeper = open(); return keeper; } };
}
const until = async (ok: () => boolean, ms = 4000) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > ms) throw new Error('It never happened.'); await new Promise((r) => setTimeout(r, 10)); } };
const there = async (folder = 'Assets/Pictures') => (await readdir(join(dir, 'far/Assets', `room${n}`, folder)).catch(() => [] as string[])).sort();
const fresh = async () => { n++; await tryStore(straight(), false); };

describe('the way to somebody’s server', () => {
  it('takes an address as people write it, and says what is wrong with it', () => {
    expect(cleanAddress('cloud.example.com/dav').href).toBe('https://cloud.example.com/dav/'); expect(cleanAddress('davs://x.org/a b/').href).toBe('https://x.org/a%20b/'); for (const bad of ['', 'ftp://x', 'https://me:pw@x.org/', 'http://']) expect(() => cleanAddress(bad), bad).toThrow();
    expect(readable(store({ url: 'http://nas.lan/dav' }))).toBe(true); expect(readable(store({ url: 'https://nas.lan/dav' }))).toBe(false); expect(readable(store({ url: 'http://localhost/dav' }))).toBe(false); expect(locked(store({ secret: '' }))).toBe(true); expect(locked(store({ secret: '', auth: 'none' }))).toBe(false); expect(serverKey(store(), null)).not.toContain('pä ss');
  });
  it('goes through the studio’s server where that may pass requests on, and says so where nothing can', () => {
    const s = store({ url: 'http://nas.lan/dav/' }), page = { origin: 'https://studio.example', protocol: 'https:' }; expect(placeFor(s, { set: null, any: true, hosts: [] }, page).base).toBe('/dav-out'); expect(placeFor(s, { set: null, any: false, hosts: ['nas.lan'] }, page).base).toBe('/dav-out');
    expect(() => placeFor(s, null, page)).toThrow(/https/); expect(placeFor({ ...s, url: 'https://nas.lan/dav/' }, null, page).base).toBe('https://nas.lan/dav/'); expect(placeFor(store({ url: 'https://studio.example/dav/' }), { set: null, any: true, hosts: [] }, page).base).toBe('https://studio.example/dav/');
  });
  it('tries the folder for real, straight and through the relay', async () => {
    n++; for (const make of [straight, relayed]) { await tryStore(make(), false); expect(await there()).toEqual([]); expect(await there('Assets')).toEqual(['Pictures', 'Sounds', 'Videos']); }
    for (const make of [straight, relayed]) { await expect(tryStore(make(store({ secret: 'wrong' })), false)).rejects.toMatchObject({ status: 401, message: expect.stringMatching(/name and password/) }); await expect(tryStore(make(store({ url: `${farAt}/studio/info` })), false)).rejects.toThrow(/WebDAV|not allowed|no such/i); await expect(tryStore(make(store({ url: 'http://127.0.0.1:9/' })), false)).rejects.toMatchObject({ passing: true }); }
  });
  it('relays to nowhere it should not, and never shows what it holds', async () => {
    const go = (path: string, headers: Record<string, string>, base = nearAt, method = 'GET') => fetch(base + path, { method, headers }).then(async (r) => [r.status, await r.text()] as const);
    for (const bad of ['http://169.254.169.254/', 'file:///etc/passwd', 'http://a:b@x/', 'nonsense']) expect((await go('/dav-out/x', { 'x-studio-webdav': bad }))[0], bad).toBeGreaterThanOrEqual(400); expect((await go('/dav-out/a%2f..%2fb', { 'x-studio-webdav': `${farAt}/dav/` }))[0]).toBe(400); expect((await go('/dav-out/x', { 'x-studio-webdav': `${farAt}/dav/` }, nearAt, 'POST'))[0]).toBe(405); expect((await go('/dav-out/x', { origin: 'https://evil.example', 'x-studio-webdav': `${farAt}/dav/` }))[0]).toBe(403);
    // Open to other computers: only the listed hosts, or the address it holds itself.
    const app = createApp({ config: readConfig({ HOST: '0.0.0.0', STUDIO_FILES: join(dir, 'c'), STUDIO_WEBDAV_URL: `${farAt}/dav/Assets`, STUDIO_WEBDAV_USER: 'studio', STUDIO_WEBDAV_PASSWORD: 'pä ss' }) }), s = createServer((q, r) => void app.handler(q, r)), at = await listen(s);
    expect((await go('/dav-out/x', { 'x-studio-webdav': `${farAt}/dav/` }, at))[0]).toBe(403); const info = (await go('/studio/info', {}, at))[1]; expect(info).toContain('"any":false'); expect(info).not.toContain('pä ss');
    const own = new Shelf(placeFor({ ...NO_STORE, where: 'server' }, JSON.parse(info).webdav, null), ((u: string, i: RequestInit) => fetch(at + u, i)) as typeof fetch); expect((await own.about(''))?.folder).toBe(true); s.close(); s.closeAllConnections();
  });
});

describe('keeping material on the server', () => {
  it('saves everything once, under names people can read', async () => {
    await fresh(); const x = asset('Hero: “blue”', 'one'), b = browser(relayed(), [x, asset('Tree', 'two')]); await b.keeper.sync(); expect(b.keeper.state).toBe('saved'); expect(await there()).toHaveLength(2); expect((await there()).every((f) => idIn(f))).toBe(true); expect(shownName((await there())[1])).toBe('Tree.png');
    asked = []; await b.keeper.sync(); expect(asked.some((r) => r.startsWith('PUT'))).toBe(false); expect(b.keeper.isSaved(x.a.id)).toBe(true); expect(await readFile(join(dir, 'far/Assets', `room${n}`, keptPath(x.a)), 'utf8')).toBe('one');
  });
  it('waits out an outage, and catches up by itself', async () => {
    await fresh(); const b = browser(straight(), [asset('a', '1')]); trouble = () => 'cut'; await b.keeper.sync(); expect(b.keeper.state).toBe('waiting'); expect(b.keeper.why).toMatch(/does not answer/); expect(b.keeper.next).toBeGreaterThan(Date.now() - 50);
    b.add(asset('b', '2')); b.add(asset('c', '3')); trouble = () => 503; await b.keeper.sync(); expect(b.keeper.state).toBe('waiting'); expect(b.keeper.left).toBe(3); expect(b.keeper.isWaiting(b.wanted[2].id)).toBe(true); trouble = null; await until(() => b.keeper.state === 'saved'); expect(await there()).toHaveLength(3); expect(b.keeper.left).toBe(0);
  });
  it('goes on after the line breaks in the middle, and leaves no halves', async () => {
    await fresh(); const items = Array.from({ length: 8 }, (_, i) => asset(`p${i}`, new Uint8Array(200_000).fill(i))), b = browser(straight(), items); let puts = 0; trouble = (m) => (m === 'PUT' && ++puts === 4 ? 'cut' : null); await b.keeper.sync(); expect(b.keeper.state).toBe('waiting'); const some = (await there()).filter((f) => !f.startsWith('.')); expect(some.length).toBeLessThan(8);
    // The page is closed and opened again while the server is still away. Nothing is forgotten, and nothing is sent twice.
    b.reload(); trouble = null; asked = []; await b.keeper.sync(); expect(b.keeper.state).toBe('saved'); expect(asked.filter((r) => r.startsWith('PUT'))).toHaveLength(8 - some.length); const all = await there(); expect(all.filter((f) => !f.startsWith('.'))).toHaveLength(8); for (const x of items) expect((await readFile(join(dir, 'far/Assets', `room${n}`, keptPath(x.a)))).length).toBe(200_000);
  });
  it('notices that a file arrived although the answer was lost', async () => {
    await fresh(); const b = browser(straight(), [asset('a', 'only once')]); let once = 0; trouble = (m) => (m === 'MOVE' && !once++ ? 'lost' : null); await b.keeper.sync(); expect(b.keeper.state).toBe('waiting'); await until(() => b.keeper.state === 'saved'); expect((await there()).filter((f) => !f.startsWith('.'))).toHaveLength(1);
  });
  it('sends again what the server lost, and takes a restored server for what it is', async () => {
    await fresh(); const x = asset('a', 'same'), y = asset('b', 'gone'), b = browser(straight(), [x, y]); await b.keeper.sync(); const at = (z: typeof x) => join(dir, 'far/Assets', `room${n}`, keptPath(z.a)); await rm(at(y)); await utimes(at(x), new Date(1e12), new Date(1e12)); await b.keeper.sync(); expect(await readFile(at(y), 'utf8')).toBe('gone'); expect(b.keeper.newer).toEqual([]); expect(b.keeper.state).toBe('saved');
  });
  it('offers what somebody changed there, and never writes over it', async () => {
    await fresh(); const x = asset('a', 'mine'), b = browser(straight(), [x]); await b.keeper.sync(); const at = join(dir, 'far/Assets', `room${n}`, keptPath(x.a)); await writeFile(at, 'THEIRS'); await b.keeper.sync(); expect(b.keeper.newer.map((k) => k.asset.id)).toEqual([x.a.id]); expect(await readFile(at, 'utf8')).toBe('THEIRS'); expect(b.keeper.state).toBe('saved');
    // Of the same length, so only the contents tell.
    await writeFile(at, 'mine'); await b.keeper.sync(); expect(b.keeper.newer).toEqual([]); await writeFile(at, 'MINE'); await b.keeper.sync(); expect(b.keeper.newer).toHaveLength(1);
    const swapped = asset('a', 'MINE', { provenance: { origin: 'imported', file: { path: keptPath(x.a), etag: '' } } }); await b.keeper.adopt(swapped.a.id, b.keeper.newer[0].file); b.blobs.set(swapped.a.id, swapped.blob); b.wanted.splice(0, 1, swapped.a); asked = []; await b.keeper.sync(); expect(b.keeper.newer).toEqual([]); expect(asked.some((r) => /^(PUT|MOVE)/.test(r))).toBe(false);
  });
  it('stops at a wrong password, and passes over a file the server does not take', async () => {
    await fresh(); const b = browser(straight(store({ secret: 'wrong' })), [asset('a', '1')]); await b.keeper.sync(); expect(b.keeper.state).toBe('refused'); asked = []; b.keeper.poke(); await new Promise((r) => setTimeout(r, 80)); expect(asked).toEqual([]);
    const c = browser(straight(), [asset('big', '1'), asset('ok', '2')]); trouble = (m, p) => (m === 'PUT' && p.includes(c.wanted[0].id) ? 413 : null); await c.keeper.sync(); expect(c.keeper.state).toBe('saved'); expect(c.keeper.skipped.size).toBe(1); expect(c.keeper.isSaved(c.wanted[1].id)).toBe(true); trouble = (m) => (m === 'PUT' ? 507 : null); c.add(asset('z', '3')); await c.keeper.sync(); expect(c.keeper.state).toBe('full'); c.keeper.stop();
  });
  it('still saves where the server cannot rename', async () => { await fresh(); const b = browser(straight(), [asset('a', '1')]); trouble = (m) => (m === 'MOVE' ? 502 : null); await b.keeper.sync(); expect(b.keeper.state).toBe('saved'); expect(await there()).toHaveLength(1); });
  it('keeps two films apart whose scripts gave their material the same id', async () => {
    await fresh(); const x = asset('camp', 'day', { id: 'camp' }), y = asset('camp', 'night', { id: 'camp' }); const a = browser(straight(), [x]), b = browser(straight(), [y]); await a.keeper.sync(); await b.keeper.sync(); expect(await there()).toHaveLength(2); expect(b.keeper.newer).toEqual([]);
  });
  it('brings back what the browser does not have, makes room only for what is safe, and waits with finished videos', async () => {
    await fresh(); const x = asset('a', 'alpha'), y = asset('b', 'beta'), b = browser(relayed(), [x, y]); await b.keeper.sync(); b.notes.clear(); b.blobs.clear(); b.reload(); expect(await (await b.keeper.fetch(x.a))!.text()).toBe('alpha'); expect(await b.keeper.bringBack()).toEqual([]); expect(b.blobs.size).toBe(2);
    await writeFile(join(dir, 'far/Assets', `room${n}`, keptPath(y.a)), 'changed there'); expect(await b.keeper.makeRoom(1e9, new Set())).toBe(5); expect([...b.blobs.keys()]).toEqual([y.a.id]); expect(await b.keeper.makeRoom(1e9, new Set([x.a.id]))).toBe(0);
    trouble = () => 'cut'; const p = await b.keeper.post('Deliverables/film.mp4', new Blob(['video'])); expect(p.waiting).toBe(true); expect(b.keeper.parcelCount).toBe(1); await expect(b.keeper.makeRoom(1e9, new Set())).rejects.toThrow(ShelfError); b.reload(); trouble = null; await b.keeper.sync(); expect(await there('Deliverables')).toEqual(['film.mp4']); expect(b.notes.has('out:Deliverables/film.mp4')).toBe(false); b.keeper.stop();
  });
  it('sends from one tab at a time', async () => {
    await fresh(); const x = asset('a', '1'); let held = true, k: Keeper; const blobs = new Map([[x.a.id, x.blob]]), notes = new Map<string, Saved | Parcel>(); k = new Keeper({ shelf: straight(), server: 's', pause: 20, notes: { all: async () => [...notes.values()], put: async (v) => notes.set(v.id, v), delete: async (id) => notes.delete(id) }, blobs: { get: async (id) => blobs.get(id), put: async () => {}, delete: async () => {}, keys: async () => [...blobs.keys()] }, wanted: async () => [x.a], changed: () => {}, alone: async (w) => { if (held) return false; await w(); return true; } });
    await k.sync(); expect(await there()).toEqual([]); held = false; await until(() => k.state === 'saved'); expect(await there()).toHaveLength(1);
  });
});
