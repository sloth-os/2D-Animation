import { parseXml, type Node } from './xml.ts';

/** A folder on a WebDAV server, as the editor uses it: the studio's own, or one of the person's choice. */
export interface ShelfFile { path: string; name: string; folder: boolean; size: number; modified: number; etag: string; type: string }
export class ShelfError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
  /** The network or the server is down for now: the same thing may work later. */
  get passing() { return this.status === 0 || this.status === 408 || this.status === 425 || this.status === 429 || (this.status >= 500 && this.status !== 507 && this.status !== 501); }
}
const WHY: Record<number, string> = { 401: 'The server does not accept this name and password.', 403: 'The server does not allow this in this folder.', 404: 'This file is not there any more.', 405: 'This address does not speak WebDAV.', 409: 'The folder for it is not there.', 412: 'There is a file of this name already.', 413: 'The server does not take files this large.', 423: 'Another program is working on this file.', 429: 'The server asks for a pause.', 507: 'The server’s disk is full.' };
/** Where requests go. A page may not call every server itself, so they can also go through the studio's server. */
export interface Place {
  /** The address to fetch. */
  base: string;
  /** The folder's path at the far end, which its answers repeat. */
  root: string;
  headers?: Record<string, string>;
  /** Names the target of a move. */
  target?: (path: string) => Record<string, string>;
  /** False for a server of its own, so that the browser never asks for a password by itself. */
  own?: boolean;
}
export const encodePath = (path: string) => path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
const PROPS = '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/><D:getcontentlength/><D:getetag/><D:getlastmodified/><D:getcontenttype/></D:prop></D:propfind>';
const plain = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const trim = (s: string) => s.replace(/^\/+|\/+$/g, '');

export class Shelf {
  private place: Place; private http: typeof fetch;
  constructor(place: Place | string = '/dav/', http: typeof fetch = (...a) => fetch(...a)) { this.place = typeof place === 'string' ? { base: place, root: place, own: true } : place; this.place.base = this.place.base.replace(/\/*$/, ''); this.http = http; }
  private async call(method: string, path: string, init: RequestInit & { folder?: boolean; wait?: number } = {}): Promise<Response> {
    const { folder, wait = 30_000, ...rest } = init, url = `${this.place.base}/${encodePath(path)}`; let r: Response;
    try { r = await this.http(folder ? url.replace(/\/*$/, '/') : url, { ...rest, method, cache: 'no-store', headers: { ...this.place.headers, ...rest.headers as Record<string, string> }, signal: AbortSignal.timeout(wait), ...(!this.place.own && { credentials: 'omit' }) }); }
    catch { throw new ShelfError(0, 'The server does not answer.'); }
    if (r.ok) return r;
    const text = /text\/plain/.test(r.headers.get('content-type') ?? '') ? (await r.text().catch(() => '')).trim().slice(0, 200) : ''; await r.body?.cancel().catch(() => {});
    if (r.status === 401 && r.headers.get('x-studio-auth') === 'digest') throw new ShelfError(401, 'This server only takes Digest sign-in, which the studio does not speak. Allow Basic sign-in over https there.');
    throw new ShelfError(r.status, (r.status === 401 ? '' : text) || WHY[r.status] || (r.status >= 500 ? `The server is in trouble (${r.status}).` : `The server answered ${r.status}.`));
  }
  private async find(path: string, depth: '0' | '1'): Promise<ShelfFile[]> {
    const r = await this.call('PROPFIND', path, { folder: depth === '1', headers: { depth, 'content-type': 'application/xml; charset=utf-8' }, body: PROPS });
    let doc: Node; try { doc = parseXml((await r.text()).replace(/^\ufeff/, '')); } catch { throw new ShelfError(405, WHY[405]); }
    if (doc.ns !== 'DAV:' || doc.name !== 'multistatus') throw new ShelfError(405, WHY[405]);
    const dav = (n: Node | undefined, name: string) => n?.children.find((c) => c.ns === 'DAV:' && c.name === name), root = trim(plain(this.place.root)); const out: ShelfFile[] = [];
    for (const e of doc.children.filter((c) => c.name === 'response')) {
      const full = trim(plain(new URL(dav(e, 'href')?.text.trim() ?? '', 'http://studio').pathname)); if (root && full !== root && !full.startsWith(`${root}/`)) continue;
      const at = trim(full.slice(root.length)), props = e.children.filter((c) => c.name === 'propstat' && !/ (4|5)\d\d /.test(`${dav(c, 'status')?.text ?? ''} `)).flatMap((c) => dav(c, 'prop')?.children ?? []), text = (name: string) => props.find((x) => x.ns === 'DAV:' && x.name === name)?.text.trim() ?? '';
      const size = Number(text('getcontentlength')) || 0, when = text('getlastmodified');
      out.push({ path: at, name: at.split('/').at(-1)!, folder: !!props.find((x) => x.name === 'resourcetype')?.children.some((x) => x.name === 'collection'), size, modified: Date.parse(when) || 0, etag: text('getetag') || `${when}|${size}`, type: text('getcontenttype') });
    }
    return out;
  }
  async list(path: string): Promise<ShelfFile[]> { const clean = trim(path); return (await this.find(clean, '1')).filter((f) => f.path !== clean).sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name)); }
  async about(path: string): Promise<ShelfFile | null> { try { return (await this.find(path, '0'))[0] ?? null; } catch (e) { if (e instanceof ShelfError && e.status === 404) return null; throw e; } }
  async get(path: string, size = 0): Promise<{ blob: Blob; etag: string }> { const r = await this.call('GET', path, { wait: patience(size) }); try { return { blob: await r.blob(), etag: r.headers.get('etag') ?? '' }; } catch { throw new ShelfError(0, 'The connection broke off.'); } }
  /** Save a file. With `fresh`, one that is there already is never replaced: the new one gets a number. */
  async put(path: string, blob: Blob, fresh = false): Promise<{ path: string; etag: string }> {
    for (let i = 1; ; i++) {
      const to = i === 1 ? path : path.replace(/(\.[^./]+(?:\.(?:html|json))?)?$/, ` ${i}$1`);
      try { const r = await this.call('PUT', to, { body: blob, wait: patience(blob.size), headers: { 'content-type': blob.type || 'application/octet-stream', ...(fresh && { 'if-none-match': '*' }) } }); return { path: to, etag: r.headers.get('etag') ?? '' }; }
      catch (e) { if (!(fresh && e instanceof ShelfError && e.status === 412 && i < 100)) throw e; }
    }
  }
  /** Give a file its name, unless something has that name already. */
  async move(from: string, to: string) { await this.call('MOVE', from, { headers: { overwrite: 'F', ...(this.place.target?.(to) ?? { destination: new URL(`${this.place.base}/${encodePath(to)}`, globalThis.location?.href).href }) } }); }
  async remove(path: string) { try { await this.call('DELETE', path); } catch (e) { if (!(e instanceof ShelfError && e.status === 404)) throw e; } }
  /** Make the folder that the address names. The one above it has to be there. */
  async makeRoot() { await this.call('MKCOL', '', { folder: true }); }
  /** Make a folder, and those above it, where they are missing. */
  async makeFolder(path: string) {
    const parts = trim(path).split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) {
      const at = parts.slice(0, i).join('/');
      try { await this.call('MKCOL', at, { folder: true }); } catch (e) { if (!(e instanceof ShelfError) || e.passing || e.status === 401) throw e; const there = await this.about(at); if (!there?.folder) throw e; }
    }
  }
}
/** How long a file of this size may take: a minute, and more for slow lines (from 20 kB a second). */
const patience = (bytes: number) => Math.min(2e9, Math.ceil(60_000 + bytes / 20));
