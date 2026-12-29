import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Config } from '../config.ts';
import type { Headless } from '../headless.ts';
import { Locks, parent, readIf, type Lock } from './locks.ts';
import { DiskShelf, FilmShelf, isJunk, MemoryShelf, Refused, STARTED, type Entry, type Shelf } from './shelves.ts';
import { BadXml, esc, parseXml, type Node } from '../../src/storage/xml.ts';

const PREFIX = '/dav', D = 'DAV:', ALLOW = 'OPTIONS, GET, HEAD, PUT, DELETE, MKCOL, COPY, MOVE, PROPFIND, PROPPATCH, LOCK, UNLOCK';
const LIVE = ['resourcetype', 'displayname', 'getcontentlength', 'getcontenttype', 'getlastmodified', 'creationdate', 'getetag', 'supportedlock', 'lockdiscovery'], ASKED = ['quota-available-bytes', 'quota-used-bytes'];
type Path = string[];
const str = (p: Path) => `/${p.join('/')}`;

/** May this server hand out files at all? Without a password only to this computer. */
export function davState(c: Pick<Config, 'host' | 'davPassword' | 'davOff'>): { on: boolean; why: string } {
  if (c.davOff) return { on: false, why: 'Switched off with STUDIO_DAV=off.' };
  if (!c.davPassword && !['127.0.0.1', '::1', 'localhost'].includes(c.host)) return { on: false, why: 'This server can be reached from other computers, so the asset folder needs a password first: set STUDIO_DAV_PASSWORD.' };
  return { on: true, why: '' };
}

/** The studio's files as a network folder (WebDAV, RFC 4918, classes 1 and 2), for Finder, Explorer, phones and other programs. */
export class Dav {
  private config: Config; private shelves: Map<string, Shelf>; private junk = new MemoryShelf(); private locks = new Locks();
  /** Properties that programs leave on files, by path. They last as long as the server runs. */
  private props = new Map<string, Map<string, { ns: string; name: string; raw: string }>>(); private failures: number[] = [];
  constructor(config: Config, film?: Headless | null) {
    this.config = config; const hidden = join(config.files, '.studio');
    const assets = new DiskShelf(join(config.files, 'Assets'), join(hidden, 'assets')), deliverables = new DiskShelf(join(config.files, 'Deliverables'), join(hidden, 'deliverables'));
    this.shelves = new Map<string, Shelf>([['Assets', assets], ['Deliverables', deliverables], ...(film ? [['Film', new FilmShelf(film)] as [string, Shelf]] : [])]);
    void Promise.all([assets.sweep(), deliverables.sweep()]).catch(() => {});
  }

  /** `known`: whoever asks is signed in to the studio already, and needs no other password. */
  async handle(req: IncomingMessage, res: ServerResponse, known = false): Promise<void> {
    const state = davState(this.config); res.setHeader('x-content-type-options', 'nosniff');
    if (!state.on && !(known && !this.config.davOff)) { this.text(res, 403, state.why); return; }
    const method = req.method ?? 'GET';
    if (method === 'OPTIONS') { res.writeHead(200, { dav: '1, 2', 'ms-author-via': 'DAV', allow: ALLOW, 'content-length': 0 }).end(); return; }
    if (!known && !(await this.allowed(req, res))) return;
    try { await this.route(method, req, res); }
    catch (e) {
      const code = (e as NodeJS.ErrnoException).code, status = e instanceof Refused ? e.status : e instanceof BadXml ? 400 : code === 'ENOENT' ? 404 : code === 'ENOSPC' ? 507 : code === 'EACCES' || code === 'EPERM' ? 403 : code === 'ENAMETOOLONG' ? 414 : 500;
      if (status === 500 && !req.destroyed) console.error('[dav]', e); if (res.headersSent) { res.destroy(); return; }
      // Whatever is still being sent is not wanted any more.
      if (!req.complete) res.setHeader('connection', 'close'); req.resume();
      this.text(res, status, e instanceof Refused ? e.message : status === 500 ? 'The studio server could not do that.' : 'That did not work.');
    }
  }
  private text(res: ServerResponse, status: number, text: string) { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(text) }).end(text); }

  private async allowed(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const want = this.config.davPassword; if (!want) return true;
    const now = Date.now(), [user, ...rest] = Buffer.from(/^Basic\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '', 'base64').toString('utf8').split(':'), hash = (s: string) => createHash('sha256').update(s).digest();
    const right = timingSafeEqual(hash(rest.join(':')), hash(want)), name = timingSafeEqual(hash(user), hash(this.config.davUser)); this.failures = this.failures.filter((t) => now - t < 60_000);
    if (right && name && this.failures.length < 60) return true;
    // Guessing is made slow; a program that has not been asked for a password yet is not guessing.
    if (req.headers.authorization) { this.failures.push(now); await new Promise((r) => setTimeout(r, 500)); }
    req.resume(); res.setHeader('www-authenticate', 'Basic realm="2D Animation Studio", charset="UTF-8"'); this.text(res, this.failures.length >= 60 ? 429 : 401, this.failures.length >= 60 ? 'Too many wrong passwords. Wait a minute.' : 'A name and a password are needed.'); return false;
  }

  /** Names in an address, checked one by one: nothing may climb out, and nothing may hide a slash. */
  private path(pathname: string): Path {
    if (pathname !== PREFIX && !pathname.startsWith(`${PREFIX}/`)) throw new Refused(502, 'This address is not in the studio’s folder.');
    return pathname.slice(PREFIX.length).split('/').filter(Boolean).map((raw) => {
      let name: string; try { name = decodeURIComponent(raw).normalize('NFC'); } catch { throw new Refused(400, 'This address is not valid.'); }
      if (name === '.' || name === '..' || /[/\\\u0000-\u001f\u007f]/.test(name) || Buffer.byteLength(name) > 255 || (process.platform === 'win32' && /[:*?"<>|]|[. ]$/.test(name))) throw new Refused(400, 'This name cannot be used.');
      return name;
    });
  }
  private shelf(p: Path): { shelf: Shelf; rest: Path } | null { if (p.some(isJunk)) return p.length > 1 && this.shelves.has(p[0]) ? { shelf: this.junk, rest: p } : null; const s = this.shelves.get(p[0]); return s ? { shelf: s, rest: p.slice(1) } : null; }
  private need(p: Path) { const s = this.shelf(p); if (!s || !s.rest.length || (s.shelf !== this.junk && p.length < 2)) throw new Refused(403, 'Only Assets, Deliverables and the film’s material can be changed.'); return s; }
  private async stat(p: Path): Promise<Entry | null> { if (!p.length) return { name: '', folder: true, size: 0, modified: STARTED, created: STARTED, type: 'httpd/unix-directory', etag: '"root"' }; const s = this.shelf(p); if (!s) return null; const e = await s.shelf.stat(s.rest); return e && p.length === 1 ? { ...e, name: p[0] } : e; }
  private async list(p: Path): Promise<Entry[]> { if (!p.length) return (await Promise.all([...this.shelves.keys()].map((n) => this.stat([n])))).filter((e) => e !== null); const s = this.shelf(p); return s ? s.shelf.list(s.rest) : []; }
  private href(p: Path, folder: boolean) { return `${PREFIX}${p.map((n) => `/${encodeURIComponent(n).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`).join('')}${folder ? '/' : ''}`; }
  private async parentThere(p: Path) { const up = p.slice(0, -1); if (p.some(isJunk) && up.length === 1) return; const e = await this.stat(up); if (!e?.folder) throw new Refused(409, 'The folder for it does not exist.'); }

  private async route(method: string, req: IncomingMessage, res: ServerResponse) {
    // A "#" never belongs in a request; guessing what was meant could delete the wrong thing.
    if (req.url?.includes('#')) throw new Refused(400, 'This address is not valid.');
    const p = this.path(new URL(req.url ?? '/', 'http://studio').pathname);
    if (['PUT', 'DELETE', 'MKCOL', 'MOVE', 'COPY', 'PROPPATCH', 'LOCK'].includes(method) && !this.config.davWrite) throw new Refused(403, 'This folder can only be read.');
    switch (method) {
      case 'GET': case 'HEAD': return this.get(p, req, res);
      case 'PROPFIND': return this.propfind(p, req, res);
      case 'PROPPATCH': return this.proppatch(p, req, res);
      case 'PUT': return this.put(p, req, res);
      case 'DELETE': {
        this.need(p); const e = await this.stat(p); if (!e) throw new Refused(404, 'There is no such file.'); if (e.folder && (req.headers.depth ?? 'infinity') !== 'infinity') throw new Refused(400, 'A folder is deleted with all that is in it.');
        await this.open(req, [p], true, true); await this.remove(p); res.writeHead(204).end(); return;
      }
      case 'MKCOL': {
        const s = this.need(p); if (Number(req.headers['content-length']) > 0 || req.headers['transfer-encoding']) { req.resume(); throw new Refused(415, 'A new folder takes no content.'); }
        if (await this.stat(p)) throw new Refused(405, 'This name is taken.'); await this.parentThere(p); await this.open(req, [p], true); await this.ready(p); await s.shelf.makeFolder(s.rest); res.writeHead(201, { 'content-length': 0 }).end(); return;
      }
      case 'COPY': case 'MOVE': return this.transfer(method === 'MOVE', p, req, res);
      case 'LOCK': return this.lock(p, req, res);
      case 'UNLOCK': { const token = /^<?([^>]+)>?$/.exec(String(req.headers['lock-token'] ?? '').trim())?.[1]; if (!token) throw new Refused(400, 'Which lock?'); if (!this.locks.remove(token, str(p))) throw new Refused(409, 'There is no such lock here.'); res.writeHead(204).end(); return; }
      default: res.setHeader('allow', ALLOW); throw new Refused(405, 'This cannot be done here.');
    }
  }
  /** Assets and Deliverables are made on disk the first time something goes into them. */
  private async ready(p: Path) { const s = this.shelf([p[0]]); if (s?.shelf instanceof DiskShelf) await s.shelf.makeRoot(); }
  private async remove(p: Path) { const s = this.need(p); await s.shelf.remove(s.rest); const at = str(p); this.locks.forget(at); for (const k of [...this.props.keys()]) if (k === at || k.startsWith(`${at}/`)) this.props.delete(k); }

  private async body(req: IncomingMessage, limit = 256 * 1024): Promise<string> { const parts: Buffer[] = []; let n = 0; for await (const b of req) { if ((n += b.length) > limit) throw new Refused(413, 'That is too long.'); parts.push(b); } return Buffer.concat(parts).toString('utf8').replace(/^\ufeff/, ''); }

  /**
   * Is this change free to happen? Checks the If header, and that whoever asks holds every lock in the way:
   * on the thing itself, on what is under it (`deep`), and on its folder when a name comes or goes (`names`).
   */
  private async open(req: IncomingMessage, paths: Path[], names = false, deep = false) {
    const held = new Set<string>(), header = req.headers.if;
    if (typeof header === 'string') {
      const lists = readIf(header); if (!lists) throw new Refused(400, 'The If header is not valid.'); let good = false;
      for (const l of lists) {
        let at = paths[0]; if (l.tag) { try { at = this.path(new URL(l.tag, 'http://studio').pathname); } catch { continue; } }
        const e = await this.stat(at), locks = this.locks.on(str(at)); let all = true;
        for (const c of l.list) { if (c.token && !c.not) held.add(c.token); if ((c.token ? locks.some((x) => x.token === c.token) : !!e && e.etag === c.etag) === c.not) all = false; }
        good ||= all;
      }
      if (!good) throw new Refused(412, 'The file has changed, or the lock is gone.');
    }
    const match = req.headers['if-match'], none = req.headers['if-none-match'];
    if (match || none) { const e = await this.stat(paths[0]), tags = (h: string) => h.split(',').map((x) => x.trim()); if (match && !(e && (match === '*' || tags(match).includes(e.etag)))) throw new Refused(412, 'The file has changed.'); if (none && e && (none === '*' || tags(none).includes(e.etag))) throw new Refused(412, 'The file is there already.'); }
    for (const p of paths) {
      const at = str(p), inWay: Lock[] = [...this.locks.on(at), ...(deep ? this.locks.under(at) : []), ...(names && !(await this.stat(p) && !deep) ? this.locks.on(parent(at)).filter((l) => l.path === parent(at) || l.deep) : [])];
      if (inWay.some((l) => !held.has(l.token) && !inWay.some((o) => o.shared && l.shared && o.path === l.path && held.has(o.token)))) throw new Refused(423, 'Another program is working on this.');
    }
  }

  private async get(p: Path, req: IncomingMessage, res: ServerResponse) {
    const e = await this.stat(p); if (!e) throw new Refused(404, 'There is no such file.');
    if (e.folder) {
      if (!new URL(req.url!, 'http://studio').pathname.endsWith('/')) { res.writeHead(301, { location: this.href(p, true), 'content-length': 0 }).end(); return; }
      const all = await this.list(p), page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(p.at(-1) ?? 'Studio files')}</title><style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui;margin:2rem auto;max-width:44rem;padding:0 1rem}</style><h1>${esc(p.at(-1) ?? 'Studio files')}</h1><ul>${p.length ? `<li><a href="${this.href(p.slice(0, -1), true)}">Back</a></li>` : ''}${all.map((x) => `<li><a href="${this.href([...p, x.name], x.folder)}">${esc(x.name)}${x.folder ? '/' : ''}</a></li>`).join('')}</ul>`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(page), 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }).end(req.method === 'HEAD' ? undefined : page); return;
    }
    // A file is data, whatever it says it is: pages in here may show pictures, and may not run anything.
    const head: Record<string, string | number> = { 'content-type': e.type, etag: e.etag, 'last-modified': e.modified.toUTCString(), 'accept-ranges': 'bytes', 'cache-control': 'private, no-cache', 'content-security-policy': "sandbox; default-src 'none'; img-src data:; media-src 'self'; style-src 'unsafe-inline'" };
    const none = req.headers['if-none-match'], since = Date.parse(String(req.headers['if-modified-since'] ?? '')); if (none ? none.split(',').some((t) => t.trim() === e.etag || t.trim() === '*') : since >= Math.floor(e.modified.getTime() / 1000) * 1000) { res.writeHead(304, { etag: e.etag }).end(); return; }
    let range: { start: number; end: number } | undefined; const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? ''), still = !req.headers['if-range'] || req.headers['if-range'] === e.etag;
    if (m && (m[1] || m[2]) && still) { const start = m[1] ? Number(m[1]) : Math.max(0, e.size - Number(m[2])), end = m[1] && m[2] ? Math.min(Number(m[2]), e.size - 1) : e.size - 1; if (start > end || start >= e.size) { res.writeHead(416, { 'content-range': `bytes */${e.size}`, 'content-length': 0 }).end(); return; } range = { start, end }; }
    if (range) head['content-range'] = `bytes ${range.start}-${range.end}/${e.size}`; head['content-length'] = range ? range.end - range.start + 1 : e.size; res.writeHead(range ? 206 : 200, head);
    if (req.method === 'HEAD') { res.end(); return; } const s = this.shelf(p)!; if (!e.size) { res.end(); return; } await pipeline(await s.shelf.read(s.rest, range), res).catch(() => {});
  }

  private async put(p: Path, req: IncomingMessage, res: ServerResponse) {
    const s = this.need(p); if (req.headers['content-range']) throw new Refused(400, 'Send the whole file.');
    const old = await this.stat(p); if (old?.folder) throw new Refused(405, 'There is a folder of this name.'); await this.parentThere(p); await this.open(req, [p], true); await this.ready(p);
    const time = Number(req.headers['x-oc-mtime']), modified = time > 0 && time < 1e11 ? new Date(time * 1000) : undefined; await s.shelf.write(s.rest, req, modified);
    const now = await this.stat(p); res.writeHead(old ? 204 : 201, { ...(now && { etag: now.etag }), ...(modified && { 'x-oc-mtime': 'accepted' }), ...(!old && { 'content-length': 0 }) }).end();
  }

  private async transfer(move: boolean, from: Path, req: IncomingMessage, res: ServerResponse) {
    const target = String(req.headers.destination ?? ''); if (!target) throw new Refused(400, 'Where to?'); let url: URL; try { url = new URL(target, `http://${req.headers.host}`); } catch { throw new Refused(400, 'This address is not valid.'); }
    if (url.host.toLowerCase() !== String(req.headers['x-forwarded-host'] ?? req.headers.host).toLowerCase()) throw new Refused(502, 'Files can only move inside this folder.');
    const to = this.path(url.pathname), depth = req.headers.depth ?? 'infinity', a = str(from), b = str(to); if (!['0', 'infinity'].includes(String(depth)) || (move && depth === '0')) throw new Refused(400, 'This depth is not possible.');
    const e = await this.stat(from); if (!e) throw new Refused(404, 'There is no such file.'); if (move) this.need(from); this.need(to); if (from.length < 2) throw new Refused(403, 'Copy what is in this folder instead.');
    if (a === b || b.startsWith(`${a}/`) || a.startsWith(`${b}/`)) throw new Refused(403, 'It cannot go into itself.'); await this.parentThere(to);
    const old = await this.stat(to); if (old && String(req.headers.overwrite ?? 'T').toUpperCase() === 'F') throw new Refused(412, 'There is one of this name already.');
    await this.open(req, move ? [from, to] : [to], true, true); await this.ready(to);
    const s = this.shelf(from)!, t = this.shelf(to)!, film = t.shelf instanceof FilmShelf;
    // On the film's shelf an older file has to stay until the new one has taken its place.
    if (old && !(film && !old.folder && !e.folder)) await this.remove(to);
    if (move && s.shelf === t.shelf) await s.shelf.move(s.rest, t.rest); else { await this.copy(from, to, e, depth === '0'); if (move) await s.shelf.remove(s.rest); }
    const kept = [...this.props].filter(([k]) => k === a || k.startsWith(`${a}/`)); for (const k of [...this.props.keys()]) if (k === b || k.startsWith(`${b}/`)) this.props.delete(k);
    for (const [k, v] of kept) { this.props.set(b + k.slice(a.length), new Map(v)); if (move) this.props.delete(k); } if (move) this.locks.forget(a);
    res.writeHead(old ? 204 : 201, old ? {} : { 'content-length': 0 }).end();
  }
  private async copy(from: Path, to: Path, e: Entry, alone: boolean) {
    const s = this.shelf(from)!, t = this.need(to);
    if (!e.folder) { await t.shelf.write(t.rest, e.size ? await s.shelf.read(s.rest) : Readable.from([Buffer.alloc(0)]), e.modified); return; }
    await t.shelf.makeFolder(t.rest); if (!alone) for (const x of await s.shelf.list(s.rest)) await this.copy([...from, x.name], [...to, x.name], x, false);
  }

  private async propfind(p: Path, req: IncomingMessage, res: ServerResponse) {
    const depth = String(req.headers.depth ?? 'infinity'), text = await this.body(req); let want: { ns: string; name: string }[] | null = null, names = false;
    if (text.trim()) { const x = parseXml(text); if (x.ns !== D || x.name !== 'propfind') throw new BadXml(); const list = x.children.find((c) => c.ns === D && c.name === 'prop'); names = x.children.some((c) => c.ns === D && c.name === 'propname'); if (list) want = list.children.slice(0, 200); }
    const e = await this.stat(p); if (!e) throw new Refused(404, 'There is no such file.');
    if (depth !== '0' && depth !== '1') { this.xml(res, 403, `<D:error xmlns:D="DAV:"><D:propfind-finite-depth/></D:error>`); return; }
    const out = [await this.about(p, e, want, names)]; if (depth === '1' && e.folder) for (const x of await this.list(p)) out.push(await this.about([...p, x.name], x, want, names));
    this.xml(res, 207, `<D:multistatus xmlns:D="DAV:">${out.join('')}</D:multistatus>`);
  }
  private xml(res: ServerResponse, status: number, xml: string, more: Record<string, string> = {}) { const text = `<?xml version="1.0" encoding="utf-8"?>\n${xml}`; res.writeHead(status, { 'content-type': 'application/xml; charset=utf-8', 'content-length': Buffer.byteLength(text), 'cache-control': 'no-store', ...more }).end(text); }
  private async about(p: Path, e: Entry, want: { ns: string; name: string }[] | null, names: boolean): Promise<string> {
    const own = this.props.get(str(p)), good: string[] = [], missing: string[] = [], tag = (n: { ns: string; name: string }) => (n.ns === D ? `<D:${n.name}/>` : n.ns ? `<x:${n.name} xmlns:x="${esc(n.ns)}"/>` : `<${n.name}/>`);
    for (const n of want ?? [...LIVE.map((name) => ({ ns: D, name })), ...(own ? [...own.values()] : [])]) {
      if (names) { if (n.ns !== D || (await this.live(p, e, n.name)) !== null) good.push(tag(n)); continue; }
      const value = n.ns === D && [...LIVE, ...ASKED].includes(n.name) ? await this.live(p, e, n.name) : (own?.get(`${n.ns} ${n.name}`)?.raw ?? null);
      if (value !== null) good.push(value); else if (want) missing.push(tag(n));
    }
    const stat = (list: string[], status: string) => (list.length ? `<D:propstat><D:prop>${list.join('')}</D:prop><D:status>HTTP/1.1 ${status}</D:status></D:propstat>` : '');
    return `<D:response><D:href>${esc(this.href(p, e.folder))}</D:href>${stat(good, '200 OK') || (missing.length ? '' : stat([' '], '200 OK'))}${stat(missing, '404 Not Found')}</D:response>`;
  }
  private async live(p: Path, e: Entry, name: string): Promise<string | null> {
    const el = (v: string) => `<D:${name}>${v}</D:${name}>`;
    switch (name) {
      case 'resourcetype': return e.folder ? el('<D:collection/>') : `<D:${name}/>`;
      case 'displayname': return el(esc(p.at(-1) ?? 'Studio files'));
      case 'getcontentlength': return e.folder ? null : el(String(e.size));
      case 'getcontenttype': return el(esc(e.type));
      case 'getlastmodified': return el(e.modified.toUTCString());
      case 'creationdate': return el(e.created.toISOString().replace(/\.\d+Z$/, 'Z'));
      case 'getetag': return el(esc(e.etag));
      case 'supportedlock': return el(['exclusive', 'shared'].map((s) => `<D:lockentry><D:lockscope><D:${s}/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry>`).join(''));
      case 'lockdiscovery': return el(this.locks.on(str(p)).map((l) => this.active(l)).join(''));
      case 'quota-available-bytes': case 'quota-used-bytes': { if (!e.folder || !p.length) return null; const s = await this.shelf(p)?.shelf.space?.(); return s ? el(String(name === 'quota-used-bytes' ? s.used : s.free)) : null; }
    }
    return null;
  }
  private active(l: Lock) { return `<D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:${l.shared ? 'shared' : 'exclusive'}/></D:lockscope><D:depth>${l.deep ? 'infinity' : '0'}</D:depth>${l.owner}<D:timeout>Second-${Math.max(1, Math.round((l.until - Date.now()) / 1000))}</D:timeout><D:locktoken><D:href>${l.token}</D:href></D:locktoken><D:lockroot><D:href>${esc(this.href(l.path.split('/').filter(Boolean), false))}</D:href></D:lockroot></D:activelock>`; }

  private async proppatch(p: Path, req: IncomingMessage, res: ServerResponse) {
    this.need(p); const text = await this.body(req), x = parseXml(text), e = await this.stat(p); if (!e) throw new Refused(404, 'There is no such file.'); if (x.ns !== D || x.name !== 'propertyupdate') throw new BadXml(); await this.open(req, [p]);
    const steps = x.children.filter((c) => c.ns === D && ['set', 'remove'].includes(c.name)).flatMap((c) => c.children.filter((y) => y.ns === D && y.name === 'prop').flatMap((y) => y.children.map((n) => ({ set: c.name === 'set', n }))));
    const locked = (n: Node) => n.ns === D && [...LIVE, ...ASKED].includes(n.name) && n.name !== 'displayname', bad = steps.some((s) => locked(s.n)) || steps.length > 200, name = (n: Node) => (n.ns === D ? `<D:${n.name}/>` : n.ns ? `<x:${n.name} xmlns:x="${esc(n.ns)}"/>` : `<${n.name}/>`);
    if (!bad) {
      const at = str(p), own = this.props.get(at) ?? new Map<string, { ns: string; name: string; raw: string }>();
      for (const { set, n } of steps) { const key = `${n.ns} ${n.name}`; if (!set) { own.delete(key); continue; } own.set(key, { ns: n.ns, name: n.name, raw: n.raw }); if (n.name === 'Win32LastModifiedTime') { const t = new Date(n.text.trim()), s = this.shelf(p)!; if (!Number.isNaN(t.getTime()) && !e.folder) await s.shelf.touch?.(s.rest, t); } }
      this.props.delete(at); if (own.size) this.props.set(at, own); if (this.props.size > 20_000) this.props.delete(this.props.keys().next().value!);
    }
    const group = (list: Node[], status: string) => (list.length ? `<D:propstat><D:prop>${list.map(name).join('')}</D:prop><D:status>HTTP/1.1 ${status}</D:status></D:propstat>` : ''), all = steps.map((s) => s.n);
    this.xml(res, 207, `<D:multistatus xmlns:D="DAV:"><D:response><D:href>${esc(this.href(p, e.folder))}</D:href>${bad ? group(all.filter(locked), '403 Forbidden') + group(all.filter((n) => !locked(n)), '424 Failed Dependency') : group(all, '200 OK')}</D:response></D:multistatus>`);
  }

  private async lock(p: Path, req: IncomingMessage, res: ServerResponse) {
    const s = this.need(p), at = str(p), text = await this.body(req), wish = /Second-(\d+)/i.exec(String(req.headers.timeout ?? '')), seconds = Math.min(3600, Math.max(30, Number(wish?.[1] ?? 600) || 600));
    const say = (l: Lock, status: number) => this.xml(res, status, `<D:prop xmlns:D="DAV:"><D:lockdiscovery>${this.active(l)}</D:lockdiscovery></D:prop>`, status === 200 && !text.trim() ? {} : { 'lock-token': `<${l.token}>` });
    if (!text.trim()) { const tokens = (readIf(String(req.headers.if ?? '')) ?? []).flatMap((l) => l.list.map((c) => c.token)), mine = this.locks.on(at).find((l) => tokens.includes(l.token)); if (!mine) throw new Refused(412, 'There is no such lock here.'); say(this.locks.refresh(mine, seconds), 200); return; }
    const x = parseXml(text), part = (n: string) => x.children.find((c) => c.ns === D && c.name === n), owner = part('owner'), depth = String(req.headers.depth ?? 'infinity'); if (x.ns !== D || x.name !== 'lockinfo' || !['0', 'infinity'].includes(depth)) throw new Refused(400, 'This lock is not possible.');
    const old = await this.stat(p); if (!old) { await this.parentThere(p); await this.open(req, [p], true); }
    const lock = this.locks.add({ path: at, deep: depth !== '0', shared: !!part('lockscope')?.children.some((c) => c.ns === D && c.name === 'shared'), owner: owner ? owner.raw.slice(0, 2000) : '', seconds }); if (!lock) throw new Refused(423, 'Another program is working on this.');
    // Locking a name that is not there yet reserves it with an empty file.
    if (!old) try { await this.ready(p); await s.shelf.write(s.rest, Readable.from([Buffer.alloc(0)])); } catch (e) { this.locks.remove(lock.token, at); throw e; }
    say(lock, old ? 200 : 201);
  }
}
