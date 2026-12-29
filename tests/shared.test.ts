import 'fake-indexeddb/auto';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { readConfig } from '../server/config.ts';
import { House } from '../server/house/house.ts';
import { newAsset, newLayer, newProject, newScene } from '../src/engine/defaults.ts';
import { makeNote } from '../src/notes/notes.ts';
import { db, type FilmRecord } from '../src/storage/db.ts';

let server: Server, base = '', house: House, Studio: typeof import('../src/studio.ts').Studio, away = false; const jar = new Map<string, string>(), PASS = 'three wet otters';
const real = globalThis.fetch;
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'shared-')), config = readConfig({ STUDIO_HOUSE: join(dir, 'house'), STUDIO_FILES: join(dir, 'files'), STUDIO_DAV: 'off', MM_GATEWAY_URL: 'http://127.0.0.1:9' }); house = new House(config.house!); await house.open(); const app = createApp({ config, house });
  server = await new Promise<Server>((d) => { const s = createServer((q, r) => void app.handler(q, r)).listen(0, '127.0.0.1', () => d(s)); }); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const w = new Window({ url: base }); for (const k of ['window', 'document', 'location', 'history', 'HTMLElement', 'HTMLCanvasElement', 'Image', 'FontFace', 'EventSource'] as const) vi.stubGlobal(k, (w as never)[k]); vi.stubGlobal('EventSource', class { addEventListener() {} close() {} }); vi.stubGlobal('localStorage', w.localStorage);
  vi.stubGlobal('fetch', (async (url: string, init: RequestInit = {}) => { if (!String(url).startsWith('/')) return real(url, init); if (away) throw new TypeError('no network'); const r = await real(base + url, { ...init, headers: { ...(init.headers as Record<string, string>), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } }); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar.set(k, v); else jar.delete(k); } return r; }) as typeof fetch);
  ({ Studio } = await import('../src/studio.ts'));
  const { word } = await house.people.invite({ name: 'Ada', email: 'ada@fir.example', role: 'admin' }); await house.people.join(word, PASS); const bob = await house.people.invite({ name: 'Bob', email: 'bob@fir.example', role: 'maker' }); await house.people.join(bob.word, `${PASS} maker`);
});
afterAll(() => { vi.unstubAllGlobals(); server.close(); server.closeAllConnections(); });
const bob = () => house.people.byEmail('bob@fir.example')!, on = async (id: string) => (await house.films.load(id)).film;

describe('the editor in a studio with several people', () => {
  it('shows nothing before somebody signs in, and works on a film with others', async () => {
    const s = new Studio(); (s.media as unknown as { ensure: unknown }).ensure = async () => {}; await s.start(); expect(s.outside).toBe(true); await expect(s.house!.films()).rejects.toThrow(/Sign in/); await s.house!.call('POST', 'in', { email: 'ada@fir.example', password: PASS }); await s.signedIn(); expect(s.outside).toBe(false); expect(s.you!.name).toBe('Ada'); expect(s.settings.name).toBe('Ada');
    // A film of this device goes to the server with its material and versions.
    const p = newProject({ name: 'Fir' }), a = newAsset({ name: 'Hut', kind: 'image', mime: 'image/png', size: 3, provenance: { origin: 'imported' } }); p.scenes = [newScene(p, { name: 'One', duration: 24 })]; p.assets = [a]; p.scenes[0].layers = [newLayer('Hut', { type: 'image', assetId: a.id, width: 10, height: 10 }, 5, 5)]; await db.put('blobs', { id: a.id, blob: new Blob(['png'], { type: 'image/png' }) } as never); await s.open(p); await s.versions.keep({ note: 'First' }); await s.share(); expect(s.shared).toMatchObject({ mine: true, rev: 1 }); expect((await on(p.id)).name).toBe('Fir'); expect(await house.films.size(house.films.material(p.id, a.id))).toBe(3); expect((await house.films.versions(p.id)).map((v) => v.name)).toEqual(['v1']);
    // What is changed goes there by itself, with one save after the other.
    s.store.update('x', (d) => { d.name = 'Fir tree'; }); await s.saveNow(); await s.pushNow(); expect((await on(p.id)).name).toBe('Fir tree'); expect(s.shared!.rev).toBe(2); await s.pushNow(); expect(s.shared!.rev).toBe(2); expect((await db.get<FilmRecord>('films', p.id))!.shared).toEqual({ rev: 2, left: false });
    // A note of somebody else comes in, and is not part of undo.
    await house.films.say(p.id, { notes: [makeNote(p, { frame: 3, text: 'Slower', by: 'x' })] }, 'Cyd'); const past = s.store.past.length; await (s as unknown as { pulse(): Promise<void> }).pulse(); expect(s.project.notes![0]).toMatchObject({ text: 'Slower', by: 'Cyd' }); expect(s.store.past).toHaveLength(past); await s.pushNow(); expect((await house.films.said(p.id)).notes).toEqual([]);
    // Without a network it goes on here, and catches up.
    away = true; s.store.update('x', (d) => { d.name = 'Offline'; }); await s.saveNow(); await s.pushNow(); expect(s.shared!.state).toBe('away'); expect((await db.get<FilmRecord>('films', p.id))!.shared!.left).toBe(true); away = false; await (s as unknown as { pulse(): Promise<void> }).pulse(); await s.pushNow(); expect((await on(p.id)).name).toBe('Offline'); expect(s.shared!.state).toBe('saved');
    // Bob takes it over: Ada can look, and her changes are turned away with a reason.
    const film = p.id, rev = () => house.films.meta(film).then((m) => m!.rev); house.films.hold(film, bob(), 'b', true); await (s as unknown as { pulse(): Promise<void> }).pulse(); expect(s.shared!.mine).toBe(false); s.store.update('x', (d) => { d.name = 'No'; }); expect(s.project.name).toBe('Offline'); expect(s.ui.toast!.text).toMatch(/Bob has taken/); await house.films.save(film, bob(), { film: { ...(await on(film)), name: 'Bob’s' }, rev: await rev(), tab: 'b' }); await (s as unknown as { pulse(): Promise<void> }).pulse(); expect(s.project.name).toBe('Bob’s');
    await s.say({ notes: [makeNote(s.project, { frame: 1, text: 'From the side', by: 'Ada' })] }); expect(s.project.notes!.at(-1)!.text).toBe('From the side'); expect((await house.films.said(film)).notes[0].by).toBe('Ada'); house.films.let(film, 'b'); await (s as unknown as { pulse(): Promise<void> }).pulse(); expect(s.shared!.mine).toBe(true); s.store.update('x', (d) => { d.name = 'Mine again'; }); await s.pushNow(); expect((await on(film)).name).toBe('Mine again');
    // Taking it back keeps it: nobody can slip in between.
    house.films.hold(film, bob(), 'b', true); await (s as unknown as { pulse(): Promise<void> }).pulse(); expect(s.shared!.mine).toBe(false); await s.takeOver(); expect(s.shared!.mine).toBe(true); await new Promise((r) => setTimeout(r, 150)); expect(house.films.held(film)?.name).toBe('Ada'); expect(house.films.hold(film, bob(), 'b', false)).toMatchObject({ mine: false, by: 'Ada' });
    // Both changed it: nothing is written over, and what Ada did becomes a film of its own.
    away = true; s.store.update('x', (d) => { d.name = 'Ada alone'; }); await s.saveNow(); await s.pushNow(); away = false; house.films.hold(film, bob(), 'b', true); await house.films.save(film, bob(), { film: { ...(await on(film)), name: 'Bob meanwhile' }, rev: await rev(), tab: 'b' }); house.films.let(film, 'b'); await s.pushNow(); expect(s.shared!.state).toBe('clash'); expect((await on(film)).name).toBe('Bob meanwhile'); await s.openShared(film); expect(s.project.name).toBe('Bob meanwhile'); expect(s.shared).toMatchObject({ mine: true, state: 'saved' }); expect((await s.films()).map((f) => f.name)).toContain('Ada alone, my changes');
    // Another film lets go of this one, and signing out leaves nothing of the studio here but what is only here.
    await s.newFilm(); expect(s.shared).toBeNull(); expect(s.store.locked).toBeNull(); await vi.waitFor(() => expect(house.films.held(film)).toBeNull()); await s.openShared(film); await s.signOut(); expect(s.outside).toBe(true); expect(s.project.name).not.toBe('Bob meanwhile'); expect((await s.films()).some((f) => f.shared)).toBe(false); expect((await s.films()).map((f) => f.name)).toContain('Ada alone, my changes'); expect((await db.keys('blobs')).length).toBe(1);
  }, 30000);
});
