import { createCanvas } from '@napi-rs/canvas';
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { readConfig } from '../server/config.ts';
import { davState } from '../server/dav/dav.ts';
import { BadXml, parseXml } from '../src/storage/xml.ts';
import { Headless } from '../server/headless.ts';
import { runTool, allTools } from '../src/tools/registry.ts';

let dir = '', film: Headless, open: Server, closed: Server, base = '', safe = '';
const png = (color: string, w = 40, h = 20) => { const c = createCanvas(w, h), x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, w, h); return new Uint8Array(c.toBuffer('image/png')); };
const up = (env: Record<string, string>, f?: Headless) => new Promise<Server>((done) => { const app = createApp({ config: readConfig({ STUDIO_FILES: join(dir, 'files'), ...env }), film: f }), s = createServer((q, r) => void app.handler(q, r).then((ok) => ok || r.writeHead(404).end())).listen(0, '127.0.0.1', () => done(s)); });
const at = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}/dav`;
const dav = (method: string, path: string, headers: Record<string, string> = {}, body?: BodyInit) => fetch(base + path, { method, headers, body });
const names = async (path: string) => [...(await (await dav('PROPFIND', path, { depth: '1' })).text()).matchAll(/<D:href>([^<]+)<\/D:href><D:propstat>/g)].map((m) => decodeURIComponent(m[1]));
const move = (from: string, to: string, more = {}) => dav('MOVE', from, { destination: base + to, ...more });
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dav-')); film = await Headless.open(join(dir, 'a.2dfilm')); open = await up({}, film); closed = await up({ STUDIO_DAV_PASSWORD: 'pä:ss' }); base = at(open); safe = at(closed);
});
afterAll(async () => { await film.flush(); for (const s of [open, closed]) { s.close(); s.closeAllConnections(); } await rm(dir, { recursive: true, force: true }); });

describe('the asset folder', () => {
  it('says what it can do, and shows its folders', async () => {
    const o = await dav('OPTIONS', '/'); expect(o.headers.get('dav')).toBe('1, 2'); expect(o.headers.get('ms-author-via')).toBe('DAV');
    expect(await names('/')).toEqual(['/dav/', '/dav/Assets/', '/dav/Deliverables/', '/dav/Film/']); expect((await dav('PROPFIND', '/', { depth: 'infinity' })).status).toBe(403);
    expect((await fetch(`${base.replace('/dav', '')}/`, { method: 'PROPFIND', headers: { depth: '0' } })).status).toBe(207);
  });
  it('keeps files, with names in any language, and gives parts of them', async () => {
    expect((await dav('PUT', '/Assets/Büro%20%26%20猫.txt', {}, 'hello world')).status).toBe(201); expect(await names('/Assets')).toContain('/dav/Assets/Büro & 猫.txt');
    const r = await dav('GET', '/Assets/Büro%20%26%20猫.txt', { range: 'bytes=6-' }); expect(r.status).toBe(206); expect(await r.text()).toBe('world'); expect(r.headers.get('content-security-policy')).toMatch(/^sandbox/);
    const tag = r.headers.get('etag')!; expect((await dav('GET', '/Assets/Büro%20%26%20猫.txt', { 'if-none-match': tag })).status).toBe(304); expect((await dav('PUT', '/Assets/Büro%20%26%20猫.txt', { 'if-match': '"other"' }, 'x')).status).toBe(412);
    expect((await dav('PUT', '/Assets/none/a.txt', {}, 'x')).status).toBe(409); expect((await dav('PUT', '/loose.txt', {}, 'x')).status).toBe(403);
  });
  it('keeps the old file when an upload breaks off', async () => {
    await dav('PUT', '/Assets/big.txt', {}, 'the old one'); const u = new URL(`${base}/Assets/big.txt`);
    await new Promise<void>((done) => { const r = request(u, { method: 'PUT', headers: { 'content-length': 1000 } }); r.on('error', () => done()); r.write('half'); setTimeout(() => r.destroy(new Error('gone')), 60); });
    await new Promise((r) => setTimeout(r, 80)); expect(await (await dav('GET', '/Assets/big.txt')).text()).toBe('the old one'); expect(await readdir(join(dir, 'files/.studio/assets/parts'))).toEqual([]);
  });
  it('moves, copies, and keeps what is deleted for a while', async () => {
    await dav('MKCOL', '/Assets/a'); await dav('PUT', '/Assets/a/1.txt', {}, 'one'); expect((await dav('COPY', '/Assets/a', { destination: `${base}/Deliverables/b` })).status).toBe(201); expect(await (await dav('GET', '/Deliverables/b/1.txt')).text()).toBe('one');
    expect((await move('/Assets/a', '/Assets/a/inside')).status).toBe(403); expect((await dav('MOVE', '/Assets/a', { destination: 'http://elsewhere/dav/Assets/x' })).status).toBe(502); expect((await move('/Assets/a', '/Deliverables/b', { overwrite: 'F' })).status).toBe(412); expect((await move('/Assets/a', '/Assets/c')).status).toBe(201);
    expect((await dav('DELETE', '/Assets/c')).status).toBe(204); expect((await dav('GET', '/Assets/c/1.txt')).status).toBe(404); const [bin] = await readdir(join(dir, 'files/.studio/assets/deleted')); expect(await readFile(join(dir, 'files/.studio/assets/deleted', bin, 'c/1.txt'), 'utf8')).toBe('one');
  });
  it('locks a file for one program at a time', async () => {
    const info = '<?xml version="1.0"?><d:lockinfo xmlns:d="DAV:"><d:lockscope><d:exclusive/></d:lockscope><d:locktype><d:write/></d:locktype><d:owner>me</d:owner></d:lockinfo>';
    const l = await dav('LOCK', '/Assets/new.psd', { timeout: 'Second-90', depth: '0' }, info), token = l.headers.get('lock-token')!; expect(l.status).toBe(201); expect((await dav('PUT', '/Assets/new.psd', {}, 'x')).status).toBe(423); expect((await dav('DELETE', '/Assets/new.psd')).status).toBe(423); expect((await dav('LOCK', '/Assets/new.psd', {}, info)).status).toBe(423);
    expect((await dav('PUT', '/Assets/new.psd', { if: `(${token})` }, 'x')).status).toBe(204); expect((await dav('UNLOCK', '/Assets/new.psd', { 'lock-token': token.slice(1, -1) })).status).toBe(204); expect((await dav('PUT', '/Assets/new.psd', {}, 'y')).status).toBe(204);
  });
  it('keeps Finder’s crumbs out of the folder', async () => {
    for (const n of ['._a.png', '.DS_Store']) { expect((await dav('PUT', `/Assets/${n}`, {}, 'x')).status).toBe(201); expect(await (await dav('GET', `/Assets/${n}`)).text()).toBe('x'); }
    expect((await names('/Assets')).join()).not.toMatch(/DS_Store|\._/); expect(await readdir(join(dir, 'files/Assets'))).not.toContain('.DS_Store');
  });
  it('does not lead out of itself', async () => {
    const raw = (path: string) => new Promise<number>((done, no) => { const u = new URL(base); request({ host: u.hostname, port: u.port, path, headers: { host: u.host } }, (r) => { r.resume(); done(r.statusCode!); }).on('error', no).end(); });
    for (const p of ['/dav/Assets/..%2f..%2fa.2dfilm', '/dav/Assets/%5c..', '/dav/Assets/a%00', '/dav/Assets/%ff', '/dav/Assets/a#b']) expect(await raw(p), p).toBe(400); for (const p of ['/dav/Assets/%2e%2e/%2e%2e/a.2dfilm', '/dav/.studio/', '/dav/files']) expect(await raw(p), p).toBe(404);
    await writeFile(join(dir, 'secret.txt'), 's'); await symlink(dir, join(dir, 'files/Assets/link')); expect((await dav('GET', '/Assets/link/secret.txt')).status).toBe(404); expect((await dav('PUT', '/Assets/link/x.txt', {}, 'x')).status).toBe(409); expect(await names('/Assets')).not.toContain('/dav/Assets/link/');
    expect((await dav('PROPFIND', '/', { depth: '0' }, '<!DOCTYPE a [<!ENTITY b SYSTEM "file:///etc/passwd">]><a>&b;</a>')).status).toBe(400); expect(() => parseXml('<a><b></a></b>')).toThrow(BadXml);
    // A long text of beginnings is refused as fast as a short one.
    const t0 = performance.now(); for (const bad of ['<', '<a', '<!--', '<a b="', '<?', '<a '.padEnd(30)]) expect(() => parseXml(bad.repeat(Math.floor(262144 / bad.length)))).toThrow(BadXml); expect(performance.now() - t0).toBeLessThan(2000);
    expect(await new Promise((done) => request(`${base}/`, { headers: { origin: 'https://evil.example' } }, (r) => { r.resume(); done(r.statusCode); }).end())).toBe(403);
  });
  it('wants a password when other computers can reach it', async () => {
    expect(davState(readConfig({ HOST: '0.0.0.0' })).on).toBe(false); expect(davState(readConfig({ HOST: '0.0.0.0', STUDIO_DAV_PASSWORD: 'x' })).on).toBe(true); expect(davState(readConfig({ STUDIO_DAV: 'off' })).on).toBe(false);
    const go = (who?: string) => fetch(`${safe}/`, { method: 'PROPFIND', headers: { depth: '0', ...(who && { authorization: `Basic ${Buffer.from(who).toString('base64')}` }) } }).then((r) => r.status); expect(await go()).toBe(401); expect(await go('studio:nope')).toBe(401); expect(await go('other:pä:ss')).toBe(401); expect(await go('studio:pä:ss')).toBe(207);
  });
});

describe('the film’s own material as files', () => {
  const place = async () => { const a = film.store.project.assets.find((x) => x.name === 'hero')!; await runTool(allTools, 'add_media', { scene: 1, asset: a.id }, film); return a; };
  const used = () => JSON.stringify(film.store.project.scenes);
  it('takes a new picture, and swaps in a new version wherever it shows', async () => {
    expect((await dav('PUT', '/Film/Pictures/hero.png', {}, png('red'))).status).toBe(201); const a = await place(); expect(used()).toContain(a.id);
    expect((await dav('PUT', '/Film/Pictures/hero.png', {}, png('blue', 40, 40))).status).toBe(204); const b = film.store.project.assets.find((x) => x.name === 'hero')!; expect(b.id).not.toBe(a.id); expect(used()).toContain(b.id); expect(used()).not.toContain(a.id);
    const c = film.store.project.scenes[0].layers.at(-1)!.content as { width: number; height: number }; expect(c.height).toBe(c.width); film.store.undo(); expect(used()).toContain(a.id); film.store.redo();
  });
  it('understands how programs really save', async () => {
    // Write aside, move the old one away, move the new one in, delete the old one.
    await dav('PUT', '/Film/Pictures/hero.png.tmp', {}, png('green')); expect((await move('/Film/Pictures/hero.png', '/Film/Pictures/hero.png~')).status).toBe(201); expect(await names('/Film/Pictures')).not.toContain('/dav/Film/Pictures/hero.png'); expect((await move('/Film/Pictures/hero.png.tmp', '/Film/Pictures/hero.png')).status).toBe(201); expect((await dav('DELETE', '/Film/Pictures/hero.png~')).status).toBe(204);
    const now = film.store.project.assets.filter((x) => x.name === 'hero'); expect(now).toHaveLength(1); expect(used()).toContain(now[0].id); expect(Buffer.from(film.material.get(now[0].id)!).equals(Buffer.from(png('green')))).toBe(true);
    // Finder replaces by deleting first, and Windows writes an empty file before the real one.
    await dav('DELETE', '/Film/Pictures/hero.png'); await dav('PUT', '/Film/Pictures/hero.png', {}, ''); expect((await dav('PUT', '/Film/Pictures/hero.png', {}, png('pink'))).status).toBe(204); expect(used()).toContain(film.store.project.assets.find((x) => x.name === 'hero')!.id);
  });
  it('refuses what does not belong there', async () => {
    expect((await dav('PUT', '/Film/Sounds/hero.png', {}, png('red'))).status).toBe(415); expect((await dav('PUT', '/Film/Pictures/bad.png', {}, 'not a picture')).status).toBe(415); expect((await dav('MKCOL', '/Film/Pictures/more')).status).toBe(403); expect((await dav('PUT', '/Film/x.png', {}, png('red'))).status).toBe(403); expect(film.material.size).toBe(new Set(film.material.keys()).size);
  });
  it('takes files from the asset folder, and renames', async () => {
    await dav('PUT', '/Assets/tree.png', {}, png('lime')); expect((await dav('COPY', '/Assets/tree.png', { destination: `${base}/Film/Pictures/tree.png` })).status).toBe(201); expect((await move('/Film/Pictures/tree.png', '/Film/Pictures/oak.png')).status).toBe(201); expect(film.store.project.assets.some((a) => a.name === 'oak')).toBe(true); expect((await dav('DELETE', '/Film/Pictures/oak.png')).status).toBe(204); expect(film.store.project.assets.some((a) => a.name === 'oak')).toBe(false);
  });
});
